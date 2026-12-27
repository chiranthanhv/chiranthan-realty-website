// CRM API — Netlify Function backed by MongoDB Atlas (free M0 works).
// Source of truth: ~/workspace/crm-pwa/server/crm-api.mjs
// Deployed copy: chiranthan-realty-site/netlify/functions/crm-api.mjs (keep identical).
//
// Environment variables (Netlify site settings, scope: Functions — NEVER commit values):
//   MONGODB_URI      Atlas connection string for db user (db name in URI is ignored;
//                    this code always uses database "chiranthan_crm").
//   CRM_API_SECRET   Long random secret used to HMAC-sign session tokens (>= 32 chars).
//   CRM_PIN_HASH     Preferred PIN storage. Format: scrypt:<saltHex>:<hashHex>
//                    (generate with server/hash-pin.mjs). Also accepted:
//                    sha256:<salt>:<hex> or a bare sha256 hex of the PIN.
//   CRM_ADMIN_PIN    Alternative to CRM_PIN_HASH: the PIN itself, env-only.
//                    Set ONE of CRM_PIN_HASH / CRM_ADMIN_PIN (hash preferred).
//
// Endpoints (same-origin only; /api/crm-api redirects to this function):
//   GET    ?action=health                         -> { ok, configured } (no data)
//   POST   ?action=auth        { pin }            -> { ok, token, expiresAt }
//   GET    ?action=sync&brand=<brand>             -> full brand state + tombstones
//   POST   ?action=sync        { brand, changes, deletes }  bulk upsert/delete (LWW)
//   POST   ?action=import      { brands: { <brand>: {...} } } bulk import local data
//   GET    ?action=export[&brand=<brand>]         -> backup JSON (all brands if omitted)
//   GET    ?action=items&brand=&entity=           -> list one entity
//   POST|PUT ?action=item&brand=&entity=  { item }-> upsert one item (LWW)
//   DELETE ?action=item&brand=&entity=&id=&updatedAt= -> tombstone one item
// All except health/auth need header: Authorization: Bearer <token>.
// Entities: leads, visits, tasks, sites, activity (+ settings via sync/import/export).
// Collections: leads, site_visits, tasks, projects (sites), activity, settings.
// Conflict rule: last-write-wins by item updatedAt (documented; single-owner CRM).
import { createHmac, createHash, scryptSync, timingSafeEqual } from 'node:crypto';

export const DB_NAME = 'chiranthan_crm';
export const BRANDS = ['chiranthan-realty', 'slv'];
export const ENTITY_COLLECTIONS = {
  leads: 'leads', visits: 'site_visits', tasks: 'tasks',
  sites: 'projects', activity: 'activity', settings: 'settings',
};
const ENTITIES = Object.keys(ENTITY_COLLECTIONS);
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // short-lived session: 8 hours
const MAX_BODY = 1024 * 1024;            // 1 MiB payload cap (bulk import)
const MAX_ITEMS_PER_ENTITY = 1000;
const MAX_ITEM_BYTES = 64 * 1024;

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  body: JSON.stringify(body),
});
const fail = (code, error) => json(code, { ok: false, error });

// ---- config / auth ---------------------------------------------------------
export const isConfigured = (env) =>
  Boolean(env.MONGODB_URI && env.CRM_API_SECRET && env.CRM_API_SECRET.length >= 16 &&
    (env.CRM_PIN_HASH || env.CRM_ADMIN_PIN));

const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

export function verifyPin(pin, env) {
  if (!/^\d{4,12}$/.test(String(pin || ''))) return false;
  if (env.CRM_PIN_HASH) {
    const parts = String(env.CRM_PIN_HASH).trim().split(':');
    try {
      if (parts[0] === 'scrypt' && parts.length === 3) {
        const derived = scryptSync(String(pin), Buffer.from(parts[1], 'hex'), 64).toString('hex');
        return safeEqual(derived, parts[2]);
      }
      if (parts[0] === 'sha256' && parts.length === 3) {
        return safeEqual(createHash('sha256').update(`${parts[1]}:${pin}`).digest('hex'), parts[2]);
      }
      if (/^[a-f0-9]{64}$/i.test(parts[0]) && parts.length === 1) {
        return safeEqual(createHash('sha256').update(String(pin)).digest('hex'), parts[0].toLowerCase());
      }
    } catch { return false; }
    return false;
  }
  if (env.CRM_ADMIN_PIN) return safeEqual(String(pin), String(env.CRM_ADMIN_PIN));
  return false;
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');
export function signToken(env, now = Date.now()) {
  const payload = { sub: 'crm-admin', iat: now, exp: now + TOKEN_TTL_MS };
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac('sha256', env.CRM_API_SECRET).update(body).digest('base64url');
  return { token: `${body}.${sig}`, expiresAt: new Date(payload.exp).toISOString() };
}
export function verifyToken(token, env, now = Date.now()) {
  if (!token || !env.CRM_API_SECRET) return false;
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return false;
  const expected = createHmac('sha256', env.CRM_API_SECRET).update(body).digest('base64url');
  if (!safeEqual(sig, expected)) return false;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.sub === 'crm-admin' && Number(payload.exp) > now;
  } catch { return false; }
}

// ---- rate limiting (in-memory, per function instance) ----------------------
const rateBuckets = new Map();
export function rateLimited(key, limit, windowMs, now = Date.now()) {
  const hits = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) { rateBuckets.set(key, hits); return true; }
  hits.push(now); rateBuckets.set(key, hits);
  if (rateBuckets.size > 5000) rateBuckets.clear();
  return false;
}
export const _resetRateLimits = () => rateBuckets.clear();

// ---- Mongo connection (cached across warm invocations) ---------------------
let cachedClient = null; let indexesDone = false;
export async function getDb(env, deps = {}) {
  if (deps.getDb) return deps.getDb(env);
  if (!cachedClient) {
    const { MongoClient } = await import('mongodb');
    cachedClient = new MongoClient(env.MONGODB_URI, {
      maxPoolSize: 5, serverSelectionTimeoutMS: 8000, connectTimeoutMS: 8000,
    });
    await cachedClient.connect();
  }
  const db = cachedClient.db(DB_NAME);
  if (!indexesDone) {
    indexesDone = true;
    for (const name of Object.values(ENTITY_COLLECTIONS)) {
      db.collection(name).createIndex({ brand: 1, updatedAt: -1 }).catch(() => {});
    }
  }
  return db;
}

// ---- validation / sanitising ----------------------------------------------
const ID_RE = /^[A-Za-z0-9._-]{1,128}$/;
function sanitize(value, depth = 0) {
  if (depth > 8) return null;
  if (Array.isArray(value)) return value.slice(0, 500).map((v) => sanitize(v, depth + 1));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype' || k.startsWith('$')) continue;
      out[k.slice(0, 80)] = sanitize(v, depth + 1);
    }
    return out;
  }
  if (typeof value === 'string') return value.slice(0, 20000);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
  return null;
}
export function validateItem(entity, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const item = sanitize(raw);
  if (!ID_RE.test(String(item.id || ''))) return null;
  if (JSON.stringify(item).length > MAX_ITEM_BYTES) return null;
  item.updatedAt = validIso(item.updatedAt) || item.at && validIso(item.at) || new Date().toISOString();
  if (entity === 'leads') {
    if (item.phone && !/^[6-9]\d{9}$/.test(String(item.phone).replace(/\D/g, '').slice(-10))) return null;
    if (item.name != null && typeof item.name !== 'string') return null;
  }
  return item;
}
const validIso = (s) => (typeof s === 'string' && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null);
const docId = (brand, entity, id) => `${brand}:${entity}:${id}`;

// ---- storage operations (db is injectable for tests) -----------------------
async function upsertItem(db, brand, entity, item) {
  const col = db.collection(ENTITY_COLLECTIONS[entity]);
  const _id = docId(brand, entity, item.id);
  const existing = await col.findOne({ _id });
  // Last-write-wins: a strictly newer stored copy beats an older incoming one.
  if (existing && existing.updatedAt > item.updatedAt) return 'skipped_newer_on_server';
  await col.updateOne({ _id }, {
    $set: { _id, id: item.id, brand, entity, data: item, updatedAt: item.updatedAt, deleted: false },
  }, { upsert: true });
  return 'applied';
}
async function deleteItem(db, brand, entity, id, updatedAt) {
  const col = db.collection(ENTITY_COLLECTIONS[entity]);
  const _id = docId(brand, entity, id);
  const existing = await col.findOne({ _id });
  if (existing && existing.updatedAt > updatedAt) return 'skipped_newer_on_server';
  await col.updateOne({ _id }, {
    $set: { _id, id, brand, entity, data: existing?.data || { id }, updatedAt, deleted: true },
  }, { upsert: true });
  return 'applied';
}
async function readBrand(db, brand) {
  const out = { brand, leads: [], visits: [], tasks: [], sites: [], activity: [], settings: null,
    deleted: { leads: [], visits: [], tasks: [], sites: [], activity: [] } };
  for (const entity of ENTITIES) {
    const docs = await db.collection(ENTITY_COLLECTIONS[entity]).find({ brand }).toArray();
    for (const doc of docs) {
      if (entity === 'settings') {
        if (doc.id === 'settings' && !doc.deleted) out.settings = doc.data;
        continue;
      }
      if (doc.deleted) out.deleted[entity].push({ id: doc.id, updatedAt: doc.updatedAt });
      else if (doc.data) out[entity].push(doc.data);
    }
  }
  for (const entity of ['leads', 'visits', 'tasks', 'sites', 'activity']) {
    out[entity].sort((a, b) => String(b.updatedAt || b.at || '').localeCompare(String(a.updatedAt || a.at || '')));
  }
  return out;
}
async function audit(db, brand, text) {
  const now = new Date().toISOString();
  const id = `audit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    await upsertItem(db, brand, 'activity', { id, text, at: now, updatedAt: now, source: 'server' });
  } catch { /* audit must never break the request */ }
}

// Normalise a PWA brand payload: sites may arrive as {projectId: [site...]} or flat array.
export function flattenBrandPayload(payload = {}) {
  const out = { leads: [], visits: [], tasks: [], sites: [], activity: [], settings: payload.settings || null };
  for (const entity of ['leads', 'visits', 'tasks', 'activity']) {
    if (Array.isArray(payload[entity])) out[entity] = payload[entity].slice(0, MAX_ITEMS_PER_ENTITY);
  }
  if (Array.isArray(payload.sites)) out.sites = payload.sites.slice(0, MAX_ITEMS_PER_ENTITY);
  else if (payload.sites && typeof payload.sites === 'object') {
    for (const [projectId, sites] of Object.entries(payload.sites)) {
      if (Array.isArray(sites)) for (const s of sites) out.sites.push({ ...s, projectId: s.projectId || projectId });
    }
    out.sites = out.sites.slice(0, MAX_ITEMS_PER_ENTITY);
  }
  return out;
}

async function applyChanges(db, brand, changes = {}, deletes = {}) {
  let applied = 0, skipped = 0, invalid = 0;
  const flat = flattenBrandPayload(changes);
  for (const entity of ['leads', 'visits', 'tasks', 'sites', 'activity']) {
    for (const raw of flat[entity]) {
      const item = validateItem(entity, raw);
      if (!item) { invalid++; continue; }
      (await upsertItem(db, brand, entity, item)) === 'applied' ? applied++ : skipped++;
    }
    const dels = Array.isArray(deletes[entity]) ? deletes[entity].slice(0, MAX_ITEMS_PER_ENTITY) : [];
    for (const d of dels) {
      const id = typeof d === 'string' ? d : d?.id;
      const at = validIso(typeof d === 'object' ? d?.updatedAt : null) || new Date().toISOString();
      if (!ID_RE.test(String(id || ''))) { invalid++; continue; }
      (await deleteItem(db, brand, entity, id, at)) === 'applied' ? applied++ : skipped++;
    }
  }
  if (flat.settings && typeof flat.settings === 'object') {
    const item = validateItem('settings', { id: 'settings', ...sanitize(flat.settings),
      updatedAt: flat.settings.updatedAt || new Date().toISOString() });
    if (item) (await upsertItem(db, brand, 'settings', item)) === 'applied' ? applied++ : skipped++;
  }
  return { applied, skipped, invalid };
}

// ---- chat lead save (used by chat-lead.mjs) --------------------------------
export function chatLeadDoc(conversation, now = new Date().toISOString()) {
  const lead = conversation.lead || {};
  const brand = conversation.sourceSite === 'slv-developers' ? 'slv' : 'chiranthan-realty';
  const userText = (conversation.messages || []).filter((m) => m.role === 'user')
    .map((m) => String(m.text || '')).join(' · ').slice(0, 1000);
  return {
    brand,
    item: {
      id: `chat-${String(conversation.id || now).replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 100)}`,
      name: String(lead.name || '').slice(0, 120),
      phone: String(lead.phone || '').replace(/\D/g, '').slice(-10),
      email: lead.consent && lead.email ? String(lead.email).slice(0, 120) : null,
      projectId: lead.projectId || null,
      budget: lead.budget ?? null,
      size: lead.size || null,
      visitDate: lead.visitDate || null,
      visitTime: lead.visitTime || null,
      message: userText,
      notes: '',
      source: 'website-chatbot',
      status: 'new',
      nextFollowUp: null,
      consent: Boolean(lead.consent),
      conversationId: conversation.id || null,
      sourceSite: conversation.sourceSite,
      pageUrl: String(conversation.pageUrl || '').slice(0, 300),
      transcriptSummary: userText,
      messageCount: (conversation.messages || []).length,
      createdAt: conversation.createdAt || now,
      updatedAt: now,
    },
  };
}
export async function saveChatLeadToMongo(conversation, env, deps = {}) {
  if (!env.MONGODB_URI) return { saved: false, reason: 'not_configured' };
  try {
    const db = await getDb(env, deps);
    const { brand, item } = chatLeadDoc(conversation);
    await upsertItem(db, brand, 'leads', validateItem('leads', item) || item);
    await audit(db, brand, `Website chat lead saved${item.name ? `: ${item.name}` : ''}`);
    return { saved: true, brand };
  } catch {
    return { saved: false, reason: 'mongo_failed' }; // email path must still work
  }
}

// ---- handler ---------------------------------------------------------------
function sameOriginOk(event) {
  const origin = event.headers?.origin || event.headers?.Origin;
  if (!origin) return true; // non-browser / same-origin GET without Origin
  try {
    const host = new URL(origin).host;
    const reqHost = event.headers?.host || event.headers?.Host || '';
    return host === reqHost || host.startsWith('localhost') || host.startsWith('127.0.0.1');
  } catch { return false; }
}

export async function handler(event, context, deps = {}) {
  const env = deps.env || process.env;
  const params = event.queryStringParameters || {};
  const action = params.action || (event.path?.endsWith('/crm-health') ? 'health' : 'health');
  if (!sameOriginOk(event)) return fail(403, 'cross_origin_not_allowed');

  if (action === 'health' && event.httpMethod === 'GET') {
    return json(200, { ok: true, configured: isConfigured(env) });
  }

  const ip = event.headers?.['x-nf-client-connection-ip'] || event.headers?.['x-forwarded-for'] || 'unknown';
  if (action === 'auth') {
    if (event.httpMethod !== 'POST') return fail(405, 'method_not_allowed');
    if (rateLimited(`auth:${ip}`, 10, 10 * 60 * 1000)) return fail(429, 'rate_limited');
    if (!isConfigured(env)) return fail(503, 'not_configured');
    let body; try { body = JSON.parse(event.body || '{}'); } catch { return fail(400, 'invalid_json'); }
    if (!verifyPin(body.pin, env)) return fail(401, 'invalid_pin');
    const { token, expiresAt } = signToken(env);
    return json(200, { ok: true, token, expiresAt });
  }

  if (!isConfigured(env)) return fail(503, 'not_configured');
  if (rateLimited(`api:${ip}`, 300, 5 * 60 * 1000)) return fail(429, 'rate_limited');
  const auth = event.headers?.authorization || event.headers?.Authorization || '';
  if (!verifyToken(auth.replace(/^Bearer\s+/i, ''), env)) return fail(401, 'unauthorized');
  if ((event.body || '').length > MAX_BODY) return fail(413, 'too_large');

  let body = {};
  if (event.body) { try { body = JSON.parse(event.body); } catch { return fail(400, 'invalid_json'); } }
  const brand = params.brand || body.brand;
  const needBrand = () => BRANDS.includes(brand);

  try {
    const db = await getDb(env, deps);
    if (action === 'sync' && event.httpMethod === 'GET') {
      if (!needBrand()) return fail(400, 'bad_brand');
      return json(200, { ok: true, state: await readBrand(db, brand), serverTime: new Date().toISOString() });
    }
    if (action === 'sync' && event.httpMethod === 'POST') {
      if (!needBrand()) return fail(400, 'bad_brand');
      const result = await applyChanges(db, brand, body.changes || {}, body.deletes || {});
      return json(200, { ok: true, ...result, state: await readBrand(db, brand), serverTime: new Date().toISOString() });
    }
    if (action === 'import' && event.httpMethod === 'POST') {
      const brands = body.brands && typeof body.brands === 'object' ? body.brands
        : (needBrand() ? { [brand]: body.data || body } : null);
      if (!brands) return fail(400, 'bad_brand');
      const summary = {};
      for (const [b, payload] of Object.entries(brands)) {
        if (!BRANDS.includes(b)) continue;
        summary[b] = await applyChanges(db, b, payload || {}, {});
        await audit(db, b, `Local CRM data imported (${summary[b].applied} item(s))`);
      }
      if (body.settings) {
        for (const b of Object.keys(summary)) {
          await applyChanges(db, b, { settings: body.settings }, {});
        }
      }
      return json(200, { ok: true, summary });
    }
    if (action === 'export' && event.httpMethod === 'GET') {
      const brands = brand ? (needBrand() ? [brand] : null) : BRANDS;
      if (!brands) return fail(400, 'bad_brand');
      const out = { version: 1, exportedAt: new Date().toISOString(), brands: {} };
      for (const b of brands) {
        const s = await readBrand(db, b);
        const sites = {};
        for (const site of s.sites) { const p = site.projectId || 'unknown'; (sites[p] ||= []).push(site); }
        out.brands[b] = { leads: s.leads, visits: s.visits, tasks: s.tasks, activity: s.activity, sites };
        if (s.settings) out.settings = s.settings;
      }
      return json(200, { ok: true, backup: out });
    }
    if (action === 'items' && event.httpMethod === 'GET') {
      if (!needBrand() || !ENTITIES.includes(params.entity)) return fail(400, 'bad_brand_or_entity');
      const state = await readBrand(db, brand);
      return json(200, { ok: true, brand, entity: params.entity,
        items: params.entity === 'settings' ? (state.settings ? [state.settings] : []) : state[params.entity] });
    }
    if (action === 'item' && ['POST', 'PUT'].includes(event.httpMethod)) {
      if (!needBrand() || !ENTITIES.includes(params.entity)) return fail(400, 'bad_brand_or_entity');
      const item = validateItem(params.entity, body.item || body);
      if (!item) return fail(400, 'invalid_item');
      const result = await upsertItem(db, brand, params.entity, item);
      return json(200, { ok: true, result, item });
    }
    if (action === 'item' && event.httpMethod === 'DELETE') {
      if (!needBrand() || !ENTITIES.includes(params.entity) || !ID_RE.test(params.id || '')) {
        return fail(400, 'bad_brand_entity_or_id');
      }
      const result = await deleteItem(db, brand, params.entity, params.id,
        validIso(params.updatedAt) || new Date().toISOString());
      return json(200, { ok: true, result });
    }
    return fail(404, 'unknown_action');
  } catch {
    return fail(502, 'database_unavailable'); // never leak driver errors / URIs
  }
}
