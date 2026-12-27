// Google Drive media CRUD — Netlify Function for CRM PWA Media tab.
// Source: ~/workspace/crm-pwa/server/drive-media.mjs
// Deployed copy: chiranthan-realty-site/netlify/functions/drive-media.mjs (identical).
//
// Env (Netlify, Functions scope, NEVER commit values):
//   GOOGLE_DRIVE_CLIENT_ID / GOOGLE_DRIVE_CLIENT_SECRET / GOOGLE_DRIVE_REFRESH_TOKEN
//     OAuth2 for hvchiranthan@gmail.com Drive, scope drive.file (app-created files)
//     or drive (full, needed to manage pre-existing folders). Refresh token only.
//   GOOGLE_DRIVE_ROOT_FOLDER_ID  optional existing root folder id
//   CRM_API_SECRET               same secret as crm-api (PIN session tokens)
//
// Endpoints (/api/drive-media), all except health need Bearer CRM session token:
//   GET  ?action=health
//   GET  ?action=folders&brand=            ensure + return folder tree ids
//   GET  ?action=list&brand=&folder=&q=&type=image|video|all
//   POST ?action=upload-session {brand,project,category,name,mimeType,size}
//        -> resumable upload URL; browser PUTs file directly to Google (large videos OK)
//   POST ?action=rename {fileId,name}
//   POST ?action=move {fileId,brand,project,category}
//   POST ?action=trash {fileId}            Drive trash (recoverable), never permanent
//   POST ?action=share {fileId,public}     public=anyone-with-link reader (website use)
//   GET  ?action=registry&brand=           website media registry entries
//   GET  ?action=preview&fileId=&variant=thumb|full
//        Authenticated binary proxy. Private Drive thumbnailLink /
//        drive.google.com/thumbnail / uc?export=view URLs need a Google
//        login, so <img> on iOS shows a broken-image "?". The browser
//        fetches preview bytes with the CRM session Bearer token instead
//        and renders an object URL; Drive OAuth stays server-side.
// Files are PRIVATE by default. Public only when share public=true explicitly.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const DRIVE_MEDIA_VERSION = 'drive-media-v3-preview-proxy';

export const BRANDS = {
  'chiranthan-realty': 'Chiranthan Realty',
  slv: 'SLV Developers',
};
export const PROJECTS = ['MySthala', 'MyScape', 'MyDhama', 'MyVista', 'SLV Enclave', 'General'];
export const CATEGORIES = ['Projects', 'Reels', 'Brochures', 'Website'];
const FOLDER_MIME = 'application/vnd.google-apps.folder';
// Folders created 2026-12-27 via Muse's Drive connector. Under the CRM's
// drive.file OAuth scope these are NOT visible (app only sees files it created),
// so they are tried first and, if inaccessible, an app-owned tree with the
// same names is created on first use and cached. Env overrides root ids:
// GOOGLE_DRIVE_CR_ROOT_ID / GOOGLE_DRIVE_SLV_ROOT_ID.
export const KNOWN_FOLDERS = {
  'chiranthan-realty': { brand:'1nzznCttwQmKCZHcu5UKzGi_3xeW7KCvt',
    categories:{ Projects:'1JpedyOXpzpkzpALPmvWJqJ-CVHiA0jfu', General:'19IfTsYR10Rjyvddfd5_lyzsXqgaRz2_q',
      Reels:'1l6XYOYpz4-8Z3hr_NU_Od24q0YeD8RQV', Brochures:'161JQA16ExogvU8PwCX2GfL3Wg2NQV20y', Website:'1UsjzGpaWTlUvGvX_fVEvfUehBh9-i7N_' },
    projects:{ MySthala:'1sYRHSHCYF505vqvAYLlMmGj904V9G-Bb', MyScape:'1_reC3SEYkoxZC6WivQ2tZ9dNIiJrRNIC',
      MyDhama:'1Iy-zpHiZzJJ5KQa39U-cP3U1NdVngcF0', MyVista:'1-3HPaLtIleCucuN3tiCx5ZTxpmi74dbJ',
      'SLV Enclave':'1qeF9KP2BmwrxqI4H-D6Tekz_0J5PNeBo', General:'19IfTsYR10Rjyvddfd5_lyzsXqgaRz2_q' } },
  slv: { brand:'1tnH6NYk8ZK_G_bhA-Vgl4az-7P9WD1Vk',
    categories:{ Projects:'1sk79GnU37Tg2-NgOidEq7ePIId6ojeiH', General:'13cKpgfLCxx_GizuFBQGcWuGmKu7lknca',
      Reels:'1fMzKwHtPz7nR9Z6N7bdG25ThEW5R8clk', Brochures:'1A9w_K7ij05r1ZkIWOxZvWfCEpThmsBPk', Website:'1J7C24pD9ZpenZE7Py0cESnKo-VqRYjYx' },
    projects:{ MySthala:'1EfX3gZbSlv_yFWxrvkypyQhE5LDWcc_k', MyScape:'1M365G56tKHHBAwvjl8TDlMraKUqGX19b',
      MyDhama:'13i0v7pHPOvFb8KqUxVDJ-7nIER0O_hPx', MyVista:'1DnlKqTBPMHwBNtyEWmr3jz1ltZH5B5dO',
      'SLV Enclave':'1UGyoSlq8yxG2GEJlxbc5oTu9ZMIFls5_', General:'13cKpgfLCxx_GizuFBQGcWuGmKu7lknca' } },
};
const MAX_SIZE = 2 * 1024 * 1024 * 1024; // 2 GB per file via resumable upload
export const ALLOWED = /^(image\/(jpeg|png|webp|gif|avif|heic)|video\/(mp4|quicktime|webm)|application\/pdf)$/;

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  body: JSON.stringify(body),
});
const fail = (code, error, extra = {}) => json(code, { ok: false, error, ...extra });
// Netlify env values pasted/typed in a browser can pick up surrounding
// quotes, trailing newlines or stray spaces. Google OAuth values never
// contain whitespace, so strip it all; other secrets only get trimmed.
export function cleanEnvValue(value, { stripAllWhitespace = false } = {}) {
  if (value == null) return value;
  let v = String(value).trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    v = v.slice(1, -1).trim();
  }
  return stripAllWhitespace ? v.replace(/\s+/g, '') : v;
}
const OAUTH_KEYS = ['GOOGLE_DRIVE_CLIENT_ID', 'GOOGLE_DRIVE_CLIENT_SECRET', 'GOOGLE_DRIVE_REFRESH_TOKEN'];
export function normalizeEnv(env = {}) {
  const out = { ...env };
  for (const k of OAUTH_KEYS) if (k in out) out[k] = cleanEnvValue(out[k], { stripAllWhitespace: true });
  for (const k of ['CRM_API_SECRET', 'GOOGLE_DRIVE_ROOT_FOLDER_ID', 'GOOGLE_DRIVE_CR_ROOT_ID', 'GOOGLE_DRIVE_SLV_ROOT_ID']) {
    if (k in out) out[k] = cleanEnvValue(out[k]);
  }
  return out;
}
// Safe diagnostics: booleans/lengths/shape only, never values. Shape checks
// catch swapped, truncated or wrongly-copied env vars after OAuth reconnects.
export function envDiagnostics(rawEnv = {}) {
  const env = normalizeEnv(rawEnv);
  const shape = (k, re) => Boolean(env[k] && re.test(env[k]));
  return {
    version: DRIVE_MEDIA_VERSION,
    configured: isDriveConfigured(env),
    whitespaceOrQuotesStripped: [...OAUTH_KEYS, 'CRM_API_SECRET'].some(
      (k) => rawEnv[k] != null && String(rawEnv[k]) !== env[k]),
    lengths: Object.fromEntries([...OAUTH_KEYS, 'CRM_API_SECRET'].map((k) => [k, env[k] ? env[k].length : 0])),
    shapeOk: {
      clientId: shape('GOOGLE_DRIVE_CLIENT_ID', /\.apps\.googleusercontent\.com$/),
      clientSecret: shape('GOOGLE_DRIVE_CLIENT_SECRET', /^GOCSPX-/),
      refreshToken: shape('GOOGLE_DRIVE_REFRESH_TOKEN', /^1\/\//),
    },
    // Non-reversible fingerprint so browser recheck can confirm the deployed
    // function sees the same trio that was entered, without revealing values.
    fingerprint: createHash('sha256')
      .update(OAUTH_KEYS.map((k) => env[k] || '').join('|')).digest('hex').slice(0, 12),
  };
}
export const isDriveConfigured = (env) => {
  const e = normalizeEnv(env || {});
  return Boolean(e.GOOGLE_DRIVE_CLIENT_ID && e.GOOGLE_DRIVE_CLIENT_SECRET &&
    e.GOOGLE_DRIVE_REFRESH_TOKEN && e.CRM_API_SECRET);
};

const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};
export function verifyToken(token, rawEnv, now = Date.now()) {
  const env = normalizeEnv(rawEnv || {});
  if (!token || !env.CRM_API_SECRET) return false;
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return false;
  const expected = createHmac('sha256', env.CRM_API_SECRET).update(body).digest('base64url');
  if (!safeEqual(sig, expected)) return false;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p.sub === 'crm-admin' && Number(p.exp) > now;
  } catch { return false; }
}

// ---- Google OAuth + Drive REST (fetch injectable for tests) ----------------
let cachedToken = null; // {accessToken, exp, fingerprint}
export async function accessToken(rawEnv, fetchFn = fetch, now = Date.now()) {
  const env = normalizeEnv(rawEnv || {});
  const fingerprint = envDiagnostics(env).fingerprint;
  // Key the cache to the credential trio: after an env rotation a warm
  // function instance must not keep serving a token from the old trio.
  if (cachedToken && cachedToken.fingerprint === fingerprint && cachedToken.exp > now + 60000) {
    return cachedToken.accessToken;
  }
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res; let data = {};
    try {
      res = await fetchFn('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.GOOGLE_DRIVE_CLIENT_ID || '',
          client_secret: env.GOOGLE_DRIVE_CLIENT_SECRET || '',
          refresh_token: env.GOOGLE_DRIVE_REFRESH_TOKEN || '',
          grant_type: 'refresh_token',
        }).toString(),
      });
      data = await res.json().catch(() => ({}));
    } catch (e) {
      lastError = Object.assign(new Error('drive_auth_failed'),
        { status: 502, code: 'drive_auth_failed', detail: 'network_error', googleError: 'network_error' });
      continue; // transient: retry once
    }
    if (res.ok && data.access_token) {
      cachedToken = { accessToken: data.access_token, fingerprint,
        exp: now + (data.expires_in || 3600) * 1000 };
      return cachedToken.accessToken;
    }
    // Preserve Google's exact error code (invalid_grant = token revoked/
    // mismatched client, invalid_client = wrong id/secret pair, ...).
    const googleError = String(data.error || `http_${res.status}`).slice(0, 80);
    lastError = Object.assign(new Error('drive_auth_failed'),
      { status: 502, code: 'drive_auth_failed', detail: googleError, googleError,
        httpStatus: res.status,
        googleErrorDescription: String(data.error_description || '').slice(0, 160) || null });
    if (res.status < 500) break; // 4xx will not fix itself; 5xx retries once
  }
  cachedToken = null;
  throw lastError;
}
export const _resetToken = () => { cachedToken = null; };

async function drive(env, fetchFn, path, { method = 'GET', body, headers = {} } = {}, retry = true) {
  const token = await accessToken(env, fetchFn);
  const res = await fetchFn(`https://www.googleapis.com/drive/v3/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && retry) { cachedToken = null; return drive(env, fetchFn, path, { method, body, headers }, false); }
  if (!res.ok) {
    const code = res.status === 401 ? 'drive_auth_failed' : res.status === 403 ? 'drive_forbidden'
      : res.status === 404 ? 'drive_not_found' : 'drive_error';
    throw Object.assign(new Error(code), { status: res.status < 500 ? res.status : 502, code,
      detail: String(data?.error?.errors?.[0]?.reason || data?.error?.status || res.status).slice(0, 80) });
  }
  return data;
}
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export async function ensureFolder(env, fetchFn, name, parentId) {
  const q = `name='${esc(name)}' and mimeType='${FOLDER_MIME}' and '${parentId}' in parents and trashed=false`;
  const found = await drive(env, fetchFn,
    `files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`);
  if (found.files?.[0]) return found.files[0].id;
  const created = await drive(env, fetchFn, 'files?fields=id,name', {
    method: 'POST', body: { name, mimeType: FOLDER_MIME, parents: [parentId] },
  });
  return created.id;
}

// Folder tree: <Brand>/{Projects/<Project>,Reels,Brochures,Website}
// Cached per warm function instance: re-discovering 11 folders on every list
// was slow and could time out. Known connector folders are used when the
// OAuth scope can see them; under drive.file they 404, so an app-owned tree
// with identical names is created once and reused.
const treeCache = new Map();
export const _resetTree = () => treeCache.clear();
export async function ensureTree(env, fetchFn, brand) {
  if (treeCache.has(brand)) return treeCache.get(brand);
  const known = KNOWN_FOLDERS[brand];
  const envRoot = brand === 'slv' ? env.GOOGLE_DRIVE_SLV_ROOT_ID : env.GOOGLE_DRIVE_CR_ROOT_ID;
  if (known && !env.GOOGLE_DRIVE_ROOT_FOLDER_ID) {
    try {
      await drive(env, fetchFn, `files/${envRoot || known.brand}?fields=id,name,mimeType`);
      const tree = { brand: envRoot || known.brand, categories: { ...known.categories },
        projects: { ...known.projects }, source: 'known-folders' };
      treeCache.set(brand, tree); return tree;
    } catch (e) {
      if (e.code !== 'drive_not_found' && e.code !== 'drive_forbidden') throw e;
      // drive.file scope cannot see connector-created folders: fall through.
    }
  }
  const rootParent = env.GOOGLE_DRIVE_ROOT_FOLDER_ID || 'root';
  const brandId = await ensureFolder(env, fetchFn, BRANDS[brand], rootParent);
  const tree = { brand: brandId, categories: {}, projects: {}, source: 'app-owned' };
  await Promise.all(CATEGORIES.map(async (cat) => {
    tree.categories[cat] = await ensureFolder(env, fetchFn, cat, brandId);
  }));
  await Promise.all(PROJECTS.map(async (proj) => {
    tree.projects[proj] = proj === 'General' && tree.categories.General
      ? tree.categories.General
      : await ensureFolder(env, fetchFn, proj, tree.categories.Projects);
  }));
  treeCache.set(brand, tree);
  return tree;
}
export function folderFor(tree, { project, category }) {
  if (category && category !== 'Projects' && tree.categories[category]) return tree.categories[category];
  return tree.projects[project] || tree.projects.General;
}

const FILE_FIELDS = 'id,name,mimeType,size,modifiedTime,createdTime,parents,webViewLink,thumbnailLink,md5Checksum,shared';
export const toMedia = (f, brand) => ({
  id: f.id, name: f.name, mimeType: f.mimeType,
  type: f.mimeType?.startsWith('video/') ? 'video' : f.mimeType === 'application/pdf' ? 'pdf' : 'image',
  size: Number(f.size || 0), modifiedTime: f.modifiedTime, createdTime: f.createdTime,
  parents: f.parents || [], webViewLink: f.webViewLink,
  thumbnail: f.thumbnailLink || null, md5: f.md5Checksum || null, shared: Boolean(f.shared),
  brand,
  publicUrl: `https://drive.google.com/uc?export=view&id=${f.id}`,
  thumbnailUrl: `https://drive.google.com/thumbnail?id=${f.id}&sz=w800`,
});

export async function listMedia(env, fetchFn, { brand, folderId, q = '', type = 'all' }) {
  const parts = [`'${folderId}' in parents`, 'trashed=false', `mimeType!='${FOLDER_MIME}'`];
  if (q) parts.push(`name contains '${esc(q)}'`);
  if (type === 'image') parts.push("mimeType contains 'image/'");
  if (type === 'video') parts.push("mimeType contains 'video/'");
  const data = await drive(env, fetchFn,
    `files?q=${encodeURIComponent(parts.join(' and '))}&fields=files(${FILE_FIELDS})&orderBy=modifiedTime desc&pageSize=200`);
  return (data.files || []).map((f) => toMedia(f, brand));
}

// ---- Authenticated preview proxy -------------------------------------------
// Netlify Functions return binary as base64 with isBase64Encoded. Response
// size is bounded by the platform, so full-variant video relies on Range
// requests from the client fetch; thumbnails/posters are small JPEGs.
export const isValidFileId = (id) => /^[A-Za-z0-9_-]{10,128}$/.test(String(id || ''));
// thumbnailLink ends with =s220 (or =s220-c); ask Google for a bigger render.
export function sizedThumbnail(link, width) {
  if (!link) return null;
  return /=s\d+(-c)?$/.test(link) ? link.replace(/=s\d+(-c)?$/, `=w${width}`) : link;
}
async function driveRaw(env, fetchFn, url, { headers = {} } = {}, retry = true) {
  const token = await accessToken(env, fetchFn);
  const res = await fetchFn(url, { headers: { authorization: `Bearer ${token}`, ...headers } });
  if (res.status === 401 && retry) { cachedToken = null; return driveRaw(env, fetchFn, url, { headers }, false); }
  return res;
}
const headerOf = (res, name) => {
  try { return res.headers?.get?.(name) || null; } catch { return null; }
};
async function binaryResponse(res, { contentType, cacheControl, etag, filename } = {}) {
  const buf = Buffer.from(await res.arrayBuffer());
  const headers = {
    'content-type': contentType || headerOf(res, 'content-type') || 'application/octet-stream',
    'content-length': String(buf.length),
    'cache-control': cacheControl || 'private, max-age=3600',
    'x-content-type-options': 'nosniff',
    'accept-ranges': 'bytes',
  };
  const range = headerOf(res, 'content-range');
  if (range) headers['content-range'] = range;
  if (etag) headers.etag = `"${etag}"`;
  if (filename) {
    const safe = String(filename).replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'media';
    headers['content-disposition'] = `inline; filename="${safe}"`;
  }
  return { statusCode: res.status === 206 ? 206 : 200, headers,
    body: buf.toString('base64'), isBase64Encoded: true };
}
export async function previewMedia(env, fetchFn, { fileId, variant = 'thumb', range } = {}) {
  if (!isValidFileId(fileId)) return fail(400, 'bad_file_id');
  const meta = await drive(env, fetchFn,
    `files/${fileId}?fields=id,name,mimeType,size,thumbnailLink,md5Checksum,trashed`);
  if (meta.trashed) return fail(404, 'drive_not_found');
  const mime = meta.mimeType || 'application/octet-stream';
  const etag = meta.md5Checksum || null;
  // Thumbnail/poster: Drive's rendered JPEG (works for image, video, PDF,
  // and converts HEIC). Fetched server-side with OAuth, never hot-linked.
  const thumb = async (width) => {
    const link = sizedThumbnail(meta.thumbnailLink, width);
    if (!link) return null;
    const res = await driveRaw(env, fetchFn, link);
    const ct = headerOf(res, 'content-type') || '';
    if (!res.ok || !ct.startsWith('image/')) return null;
    return binaryResponse(res, { contentType: ct, etag: etag ? `${etag}-w${width}` : null });
  };
  if (variant !== 'full') {
    const t = await thumb(800);
    if (t) return t;
    if (!mime.startsWith('image/')) return fail(404, 'preview_unavailable');
    // Image with no thumbnail yet (just uploaded): stream the original.
  } else if (mime === 'image/heic' || mime === 'image/heif') {
    // Browsers other than Safari cannot decode HEIC in <img>; the large
    // Drive-rendered JPEG is the viewable full preview.
    const t = await thumb(1600);
    if (t) return t;
  }
  const res = await driveRaw(env, fetchFn,
    `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
    { headers: range ? { range } : {} });
  if (!res.ok && res.status !== 206) {
    const code = res.status === 404 ? 'drive_not_found'
      : res.status === 403 ? 'drive_forbidden' : 'drive_error';
    return fail(res.status < 500 ? res.status : 502, code);
  }
  return binaryResponse(res, { contentType: mime, etag, filename: meta.name });
}

export function validateUpload({ name, mimeType, size }) {
  if (!name || String(name).length > 200) return 'bad_name';
  if (!ALLOWED.test(mimeType || '')) return 'file_type_not_allowed';
  if (!Number(size) || Number(size) > MAX_SIZE) return 'file_too_large';
  return null;
}

export async function handler(event, deps = {}) {
  const rawEnv = deps.env || process.env;
  const env = normalizeEnv(rawEnv);
  const fetchFn = deps.fetchFn || fetch;
  const params = event.queryStringParameters || {};
  const action = params.action || 'health';
  if (action === 'health') {
    const d = envDiagnostics(rawEnv);
    return json(200, { ok: true, service: 'drive-media', configured: d.configured,
      version: d.version, whitespaceOrQuotesStripped: d.whitespaceOrQuotesStripped,
      shapeOk: d.shapeOk, fingerprint: d.fingerprint });
  }
  if (!isDriveConfigured(env)) return fail(503, 'drive_not_configured');
  const auth = event.headers?.authorization || event.headers?.Authorization || '';
  if (!verifyToken(auth.replace(/^Bearer\s+/i, ''), env)) {
    // CRM session problem, distinct from Drive OAuth failure below.
    return action === 'diagnose'
      ? json(401, { ok: false, error: 'session_expired',
          stages: { configured: true, session: false }, env: envDiagnostics(rawEnv) })
      : fail(401, 'session_expired');
  }
  let body = {};
  try { body = event.body ? JSON.parse(event.body) : {}; } catch { return fail(400, 'bad_json'); }
  const brand = body.brand || params.brand;
  if (brand && !BRANDS[brand]) return fail(400, 'bad_brand');
  try {
    if (action === 'diagnose') {
      const stages = { configured: true, session: true };
      try { await accessToken(env, fetchFn); stages.tokenRefresh = true; }
      catch (e) { return json(200, { ok: false, stages, error: e.code || 'drive_auth_failed',
        detail: e.detail || null, googleError: e.googleError || e.detail || null,
        httpStatus: e.httpStatus || null,
        googleErrorDescription: e.googleErrorDescription || null,
        env: envDiagnostics(rawEnv) }); }
      const tree = await ensureTree(env, fetchFn, brand || 'chiranthan-realty');
      stages.folderSource = tree.source; stages.brandFolder = tree.brand;
      const files = await listMedia(env, fetchFn, { brand: brand || 'chiranthan-realty',
        folderId: folderFor(tree, { project: 'General', category: 'Projects' }) });
      stages.listOk = true; stages.fileCount = files.length;
      return json(200, { ok: true, stages, env: envDiagnostics(rawEnv) });
    }
    if (action === 'preview') {
      const range = event.headers?.range || event.headers?.Range || null;
      return previewMedia(env, fetchFn,
        { fileId: params.fileId, variant: params.variant || 'thumb', range });
    }
    if (action === 'folders') {
      const tree = await ensureTree(env, fetchFn, brand);
      return json(200, { ok: true, brand, tree, projects: PROJECTS, categories: CATEGORIES });
    }
    if (action === 'list' || action === 'registry') {
      const tree = await ensureTree(env, fetchFn, brand);
      const folderId = params.folder || folderFor(tree, params);
      const files = await listMedia(env, fetchFn, { brand, folderId, q: params.q, type: params.type });
      if (action === 'registry') {
        return json(200, {
          ok: true, brand,
          media: files.map((f) => ({
            driveFileId: f.id, brand, project: params.project || 'General',
            type: f.type, title: f.name, publicUrl: f.shared ? f.publicUrl : null,
            // Private thumbnail URLs need a Google login and render broken
            // on the public website; only shared files get a thumbnail.
            thumbnail: f.shared ? f.thumbnailUrl : null, shared: f.shared,
          })),
        });
      }
      return json(200, { ok: true, brand, folderId, folderSource: tree.source, files });
    }
    if (action === 'upload-session') {
      const bad = validateUpload(body);
      if (bad) return fail(400, bad);
      const tree = await ensureTree(env, fetchFn, brand);
      const parent = folderFor(tree, body);
      const token = await accessToken(env, fetchFn);
      const res = await fetchFn(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=' + FILE_FIELDS,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`, 'content-type': 'application/json',
            'x-upload-content-type': body.mimeType, 'x-upload-content-length': String(body.size),
          },
          body: JSON.stringify({ name: body.name, parents: [parent] }),
        });
      const uploadUrl = res.headers.get('location');
      if (!res.ok || !uploadUrl) return fail(502, 'upload_session_failed');
      return json(200, { ok: true, uploadUrl, folderId: parent });
    }
    if (action === 'rename') {
      if (!body.fileId || !body.name) return fail(400, 'missing_fields');
      const f = await drive(env, fetchFn, `files/${body.fileId}?fields=${FILE_FIELDS}`,
        { method: 'PATCH', body: { name: String(body.name).slice(0, 200) } });
      return json(200, { ok: true, file: toMedia(f, brand) });
    }
    if (action === 'move') {
      if (!body.fileId) return fail(400, 'missing_fields');
      const tree = await ensureTree(env, fetchFn, brand);
      const dest = folderFor(tree, body);
      const cur = await drive(env, fetchFn, `files/${body.fileId}?fields=parents`);
      const f = await drive(env, fetchFn,
        `files/${body.fileId}?addParents=${dest}&removeParents=${(cur.parents || []).join(',')}&fields=${FILE_FIELDS}`,
        { method: 'PATCH', body: {} });
      return json(200, { ok: true, file: toMedia(f, brand), folderId: dest });
    }
    if (action === 'trash') {
      if (!body.fileId) return fail(400, 'missing_fields');
      await drive(env, fetchFn, `files/${body.fileId}`, { method: 'PATCH', body: { trashed: true } });
      return json(200, { ok: true, trashed: body.fileId, note: 'In Drive trash, recoverable for 30 days' });
    }
    if (action === 'share') {
      if (!body.fileId) return fail(400, 'missing_fields');
      if (body.public) {
        await drive(env, fetchFn, `files/${body.fileId}/permissions`, {
          method: 'POST', body: { type: 'anyone', role: 'reader' },
        });
      } else {
        const perms = await drive(env, fetchFn, `files/${body.fileId}/permissions?fields=permissions(id,type)`);
        for (const p of perms.permissions || []) {
          if (p.type === 'anyone') {
            await drive(env, fetchFn, `files/${body.fileId}/permissions/${p.id}`, { method: 'DELETE' });
          }
        }
      }
      const f = await drive(env, fetchFn, `files/${body.fileId}?fields=${FILE_FIELDS}`);
      return json(200, { ok: true, file: toMedia(f, brand), public: Boolean(body.public) });
    }
    return fail(400, 'bad_action');
  } catch (e) {
    return fail(e.status && e.status < 500 ? e.status : 502, e.code || e.message || 'drive_error',
      { ...(e.detail ? { detail: e.detail } : {}),
        ...(e.googleError ? { googleError: e.googleError } : {}),
        ...(e.httpStatus ? { httpStatus: e.httpStatus } : {}) });
  }
}
