// Website Control publish API — Netlify Function.
// Source of truth: ~/workspace/crm-pwa/server/website-publish.mjs
// Deployed copy: chiranthan-realty-site/netlify/functions/website-publish.mjs
// (imports ./crm-api.mjs for the shared PIN session token; keep both together).
//
// Environment variables (Netlify, scope Functions — NEVER commit values):
//   GITHUB_TOKEN     Fine-grained PAT, Contents: Read and write, ONLY the two
//                    website repos (chiranthan-realty-website, slv-website).
//   CRM_API_SECRET   Same secret as crm-api (session token verification).
//   MONGODB_URI      Optional: draft sync + publish audit log (chiranthan_crm).
//   GITHUB_OWNER     Optional, default "chiranthanhv".
//
// Endpoints (/api/website-publish redirects here; Bearer CRM session except health):
//   GET  ?action=health                  -> { ok, configured, mongoConfigured, brands }
//   GET  ?action=content&brand=          -> current JSON files (data URIs stripped)
//   POST ?action=publish { brand, ops, message? } -> single GitHub commit
//   GET  ?action=status&brand=           -> latest commit + live site reachable
//   POST ?action=rollback { brand, inverseOps, ofCommit } -> inverse commit
//   POST ?action=draft-save { brand, draft, baseline } / GET ?action=draft&brand=
//   GET  ?action=audit&brand=            -> recent publish audit entries (Mongo)
// Safety: file allowlist per brand, op validation, MyDhama price + Prithvi
// rules re-checked on the final JSON, never a fake publish — without
// GITHUB_TOKEN, publish returns 501 with the export-patch instruction.
import { verifyToken, rateLimited, getDb } from './crm-api.mjs';

export const BRAND_REPOS = {
  'chiranthan-realty': { repo: 'chiranthan-realty-website', url: 'https://chiranthanrealty.venthancs.com' },
  slv: { repo: 'slv-website', url: 'https://slv.venthancs.com' },
};
export const ALLOWED_FILES = {
  'chiranthan-realty': [
    'src/data/site.json', 'src/data/hero.json', 'src/data/seo.json',
    'src/data/projects.json', 'src/data/faq.json', 'src/data/chatbot.json',
    'src/data/media.json', 'src/data/cms.json', 'blog/posts.json',
  ],
  slv: [
    'astro/src/data/site.json', 'astro/src/data/hero.json', 'astro/src/data/seo.json',
    'astro/src/data/projects.json', 'astro/src/data/faq.json', 'astro/src/data/chatbot.json',
    'astro/src/data/media.json', 'astro/src/data/cms.json', 'astro/public/blog/posts.json',
  ],
};
const MAX_OPS = 300;
const MAX_BODY = 2 * 1024 * 1024;

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  body: JSON.stringify(body),
});
const fail = (code, error, extra = {}) => json(code, { ok: false, error, ...extra });

export const isConfigured = (env) => Boolean(env.GITHUB_TOKEN && env.CRM_API_SECRET);

// ---- op validation / application (pure, tested with mocks) ------------------
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export function validateOps(brandId, ops) {
  const errors = [];
  if (!BRAND_REPOS[brandId]) return [`Unknown brand: ${brandId}`];
  if (!Array.isArray(ops) || ops.length === 0) return ['No changes to publish.'];
  if (ops.length > MAX_OPS) return [`Too many changes in one publish (max ${MAX_OPS}).`];
  const allowed = new Set(ALLOWED_FILES[brandId]);
  for (const op of ops) {
    if (!op || typeof op !== 'object') { errors.push('Invalid change entry.'); continue; }
    if (!allowed.has(op.file)) errors.push(`File not allowed for ${brandId}: ${op.file}`);
    if (!['set', 'reorderProjects', 'upsertBlog', 'deleteBlog'].includes(op.type)) {
      errors.push(`Unknown change type: ${op.type}`);
    }
    if (op.type === 'set') {
      if (!Array.isArray(op.path) || op.path.length === 0 || op.path.length > 6) errors.push('Set change needs a valid path.');
      else if (op.path.some((k) => BAD_KEYS.has(String(k)) || String(k).startsWith('$'))) errors.push('Set path contains a blocked key.');
      if (JSON.stringify(op.value ?? null).length > 200000) errors.push('A value is too large to publish.');
    }
    if (op.type === 'upsertBlog') {
      const p = op.post || {};
      if (!/^[a-z0-9-]+$/.test(p.slug || '')) errors.push(`Blog slug invalid: ${p.slug}`);
      if (!String(p.title || '').trim()) errors.push('Blog title is empty.');
    }
    if (/prithvi/i.test(JSON.stringify(op))) errors.push('Prithvi Enclave does not exist — remove that change.');
  }
  return errors;
}

function setPath(obj, path, value) {
  let cur = obj;
  for (let i = 0; i < path.length - 1; i++) {
    const k = path[i];
    if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = typeof path[i + 1] === 'number' ? [] : {};
    cur = cur[k];
  }
  const last = path[path.length - 1];
  const prev = cur[last];
  if (value === null && last === 'blogFeaturedSlug') cur[last] = '';
  else cur[last] = value;
  return prev;
}
const getPath = (obj, path) => path.reduce((c, k) => (c == null ? undefined : c[k]), obj);

// Apply ops to { file: parsedJson } -> { files: changedFiles, inverseOps }
export function applyOps(files, ops) {
  const changed = {};
  const inverseOps = [];
  const touch = (file) => {
    if (!changed[file]) changed[file] = structuredClone(files[file] ?? {});
    return changed[file];
  };
  for (const op of ops) {
    const doc = touch(op.file);
    if (op.type === 'set') {
      const prev = getPath(doc, op.path);
      setPath(doc, op.path, structuredClone(op.value));
      inverseOps.unshift({ type: 'set', file: op.file, path: op.path, value: prev ?? null, label: `Rollback: ${op.label || op.path.join('.')}` });
    } else if (op.type === 'reorderProjects') {
      const prevOrder = (doc.projects || []).map((p) => p.id);
      const byId = Object.fromEntries((doc.projects || []).map((p) => [p.id, p]));
      const ordered = op.order.map((id) => byId[id]).filter(Boolean);
      const rest = (doc.projects || []).filter((p) => !op.order.includes(p.id));
      doc.projects = [...ordered, ...rest];
      inverseOps.unshift({ type: 'reorderProjects', file: op.file, order: prevOrder, label: 'Rollback: project order' });
    } else if (op.type === 'upsertBlog') {
      doc.posts = doc.posts || [];
      const i = doc.posts.findIndex((p) => p.slug === op.post.slug);
      const prev = i >= 0 ? structuredClone(doc.posts[i]) : null;
      const bodySections = op.post.bodyText?.trim()
        ? op.post.bodyText.split(/\n{2,}/).map((para, n) => ({
            heading: n === 0 ? 'Overview' : `Part ${n + 1}`,
            html: `<p>${para.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`,
          }))
        : null;
      const post = {
        ...(prev || {}), slug: op.post.slug, title: op.post.title,
        category: op.post.category || prev?.category || 'Guides',
        keywords: op.post.keywords || prev?.keywords || [],
        meta: op.post.meta || prev?.meta || op.post.excerpt || '',
        date: op.post.date || prev?.date || new Date().toISOString().slice(0, 10),
        readingTime: prev?.readingTime || '4 min read',
        excerpt: op.post.excerpt || prev?.excerpt || '',
        sections: bodySections || prev?.sections || [{ heading: 'Overview', html: `<p>${(op.post.excerpt || '').replace(/</g, '&lt;')}</p>` }],
        faq: prev?.faq || [], cta: prev?.cta || { label: 'Talk to us', text: 'Questions? Message us on WhatsApp.' },
      };
      if (i >= 0) doc.posts[i] = post; else doc.posts.unshift(post);
      doc.updated = new Date().toISOString().slice(0, 10);
      inverseOps.unshift(prev
        ? { type: 'upsertBlog', file: op.file, label: `Rollback blog: ${prev.title}`,
            post: { slug: prev.slug, title: prev.title, excerpt: prev.excerpt, category: prev.category,
              keywords: prev.keywords, meta: prev.meta, date: prev.date, bodyText: '' },
            _restoreSections: prev.sections }
        : { type: 'deleteBlog', file: op.file, slug: op.post.slug, label: `Rollback new blog: ${op.post.title}` });
    } else if (op.type === 'deleteBlog') {
      const prev = (doc.posts || []).find((p) => p.slug === op.slug);
      doc.posts = (doc.posts || []).filter((p) => p.slug !== op.slug);
      doc.updated = new Date().toISOString().slice(0, 10);
      if (prev) inverseOps.unshift({ type: 'upsertBlog', file: op.file, label: `Restore blog: ${prev.title}`,
        post: { slug: prev.slug, title: prev.title, excerpt: prev.excerpt, category: prev.category,
          keywords: prev.keywords, meta: prev.meta, date: prev.date, bodyText: '' },
        _restoreSections: prev.sections });
    }
    if (op._restoreSections && op.type === 'upsertBlog') {
      const p = (doc.posts || []).find((x) => x.slug === op.post.slug);
      if (p) p.sections = op._restoreSections;
    }
  }
  return { changed, inverseOps };
}

// Final-JSON safety rules (checked after ops are applied, before commit).
export function validateFinalFiles(files) {
  const errors = [];
  for (const [file, doc] of Object.entries(files)) {
    if (/prithvi/i.test(JSON.stringify(doc))) errors.push(`${file}: Prithvi Enclave mention blocked.`);
    if (file.endsWith('projects.json')) {
      for (const p of doc.projects || []) {
        if (p.id === 'mydhama') {
          if (p.pricePerSqft != null && Number(p.pricePerSqft) > 0) errors.push('MyDhāma price must never be published.');
          if (p.priceVisibility === 'public') errors.push('MyDhāma price visibility must stay enquiry.');
          if (/(₹|rs\.?)\s?[\d,]+/i.test(`${p.priceLabel || ''} ${p.priceNote || ''}`)) errors.push('MyDhāma price label contains a figure.');
        }
      }
    }
    if (file.endsWith('site.json')) {
      const phone = String(doc.contact?.phoneNational || doc.contact?.phoneRaw || '').replace(/\D/g, '');
      if (phone && !/^[6-9]\d{9}$/.test(phone.slice(-10))) errors.push('Contact phone is not a valid 10-digit mobile.');
    }
    if (file.endsWith('posts.json')) {
      const seen = new Set();
      for (const p of doc.posts || []) {
        if (seen.has(p.slug)) errors.push(`Duplicate blog slug: ${p.slug}`);
        seen.add(p.slug);
      }
    }
  }
  return errors;
}

// Strip huge data URIs when sending current content to the CRM.
export function stripDataUris(value) {
  if (typeof value === 'string') return value.startsWith('data:') && value.length > 200 ? '' : value;
  if (Array.isArray(value)) return value.map(stripDataUris);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stripDataUris(v)]));
  }
  return value;
}

// ---- GitHub API -------------------------------------------------------------
function gh(env, fetchImpl, path, options = {}) {
  return fetchImpl(`https://api.github.com${path}`, {
    ...options,
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'content-type': 'application/json',
      'user-agent': 'chiranthan-crm-website-control',
      ...(options.headers || {}),
    },
  });
}
const owner = (env) => env.GITHUB_OWNER || 'chiranthanhv';

export async function fetchRepoFiles(env, fetchImpl, brandId) {
  const repo = BRAND_REPOS[brandId].repo;
  const files = {};
  for (const file of ALLOWED_FILES[brandId]) {
    const res = await gh(env, fetchImpl,
      `/repos/${owner(env)}/${repo}/contents/${file.split('/').map(encodeURIComponent).join('/')}?ref=main`);
    if (res.status === 404) { files[file] = {}; continue; } // e.g. cms.json before first publish
    if (!res.ok) throw new Error(`GitHub read failed for ${file} (${res.status})`);
    const data = await res.json();
    files[file] = JSON.parse(Buffer.from(data.content, 'base64').toString('utf8'));
  }
  return files;
}

export async function commitFiles(env, fetchImpl, brandId, changed, message) {
  const repo = BRAND_REPOS[brandId].repo;
  const base = `/repos/${owner(env)}/${repo}`;
  const refRes = await gh(env, fetchImpl, `${base}/git/ref/heads/main`);
  if (!refRes.ok) throw new Error(`GitHub branch read failed (${refRes.status})`);
  const headSha = (await refRes.json()).object.sha;
  const commitRes = await gh(env, fetchImpl, `${base}/git/commits/${headSha}`);
  if (!commitRes.ok) throw new Error(`GitHub commit read failed (${commitRes.status})`);
  const baseTree = (await commitRes.json()).tree.sha;
  const tree = [];
  for (const [file, doc] of Object.entries(changed)) {
    const blobRes = await gh(env, fetchImpl, `${base}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content: JSON.stringify(doc, null, 1) + '\n', encoding: 'utf-8' }),
    });
    if (!blobRes.ok) throw new Error(`GitHub blob failed for ${file} (${blobRes.status})`);
    tree.push({ path: file, mode: '100644', type: 'blob', sha: (await blobRes.json()).sha });
  }
  const treeRes = await gh(env, fetchImpl, `${base}/git/trees`, {
    method: 'POST', body: JSON.stringify({ base_tree: baseTree, tree }),
  });
  if (!treeRes.ok) throw new Error(`GitHub tree failed (${treeRes.status})`);
  const newTree = (await treeRes.json()).sha;
  const newCommitRes = await gh(env, fetchImpl, `${base}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message, tree: newTree, parents: [headSha] }),
  });
  if (!newCommitRes.ok) throw new Error(`GitHub commit failed (${newCommitRes.status})`);
  const commitSha = (await newCommitRes.json()).sha;
  const updateRes = await gh(env, fetchImpl, `${base}/git/refs/heads/main`, {
    method: 'PATCH', body: JSON.stringify({ sha: commitSha }),
  });
  if (!updateRes.ok) throw new Error(`GitHub ref update failed (${updateRes.status}) — nothing was published to main.`);
  return { commitSha, previousCommitSha: headSha };
}

// ---- handler ----------------------------------------------------------------
export function createHandler(deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  return async function handler(event) {
    const env = deps.env || process.env;
    const params = event.queryStringParameters || {};
    const action = params.action || 'health';
    const method = event.httpMethod || 'GET';
    const ip = event.headers?.['x-forwarded-for'] || 'unknown';

    if (action === 'health') {
      return json(200, {
        ok: true, service: 'website-publish', configured: isConfigured(env),
        mongoConfigured: Boolean(env.MONGODB_URI),
        brands: Object.entries(BRAND_REPOS).map(([id, b]) => ({ id, repo: b.repo, url: b.url })),
        setup: isConfigured(env) ? null
          : 'Set GITHUB_TOKEN (fine-grained PAT, Contents read/write on both website repos) in Netlify env, then redeploy. Until then use Export patch in CRM.',
      });
    }

    const auth = (event.headers?.authorization || event.headers?.Authorization || '').replace(/^Bearer\s+/i, '');
    if (!verifyToken(auth, env)) return fail(401, 'CRM server login needed. Unlock with your server PIN first.');
    if (rateLimited(`website:${ip}`, 60, 60_000)) return fail(429, 'Too many requests — wait a minute.');

    let body = {};
    if (method === 'POST') {
      if ((event.body || '').length > MAX_BODY) return fail(413, 'Request too large.');
      try { body = JSON.parse(event.body || '{}'); } catch { return fail(400, 'Invalid JSON body.'); }
    }
    const brandId = body.brand || params.brand;

    try {
      if (action === 'content') {
        if (!BRAND_REPOS[brandId]) return fail(400, 'Unknown brand.');
        if (!isConfigured(env)) return fail(501, 'GitHub publishing not configured yet — CRM is using the bundled snapshot. Set GITHUB_TOKEN in Netlify to refresh from GitHub.', { configured: false });
        const files = await fetchRepoFiles(env, fetchImpl, brandId);
        const keyed = {};
        const names = ['site', 'hero', 'seo', 'projects', 'faq', 'chatbot', 'media', 'cms', 'blog'];
        ALLOWED_FILES[brandId].forEach((file, i) => { keyed[names[i]] = stripDataUris(files[file]); });
        return json(200, { ok: true, brand: brandId, files: keyed });
      }

      if (action === 'publish' || action === 'rollback') {
        const ops = action === 'publish' ? body.ops : body.inverseOps;
        const errors = validateOps(brandId, ops);
        if (errors.length) return fail(422, errors.join(' '), { errors });
        if (!isConfigured(env)) {
          return fail(501, 'Publishing is not connected yet. Set GITHUB_TOKEN in Netlify env (fine-grained PAT, Contents read/write on both website repos), redeploy, then publish again. Your draft is saved — or use Export patch.', { configured: false });
        }
        const current = await fetchRepoFiles(env, fetchImpl, brandId);
        const { changed, inverseOps } = applyOps(current, ops);
        const finalErrors = validateFinalFiles(changed);
        if (finalErrors.length) return fail(422, finalErrors.join(' '), { errors: finalErrors });
        const summary = ops.map((o) => o.label).filter(Boolean).slice(0, 12);
        const message = (body.message || `Website Control: ${summary.join('; ') || 'content update'}`).slice(0, 240);
        const { commitSha, previousCommitSha } = await commitFiles(env, fetchImpl, brandId, changed, message);
        const audit = {
          id: `pub-${Date.now()}`, brand: brandId, action, commitSha, previousCommitSha,
          summary, inverseOps, at: new Date().toISOString(),
          repo: BRAND_REPOS[brandId].repo,
          commitUrl: `https://github.com/${owner(env)}/${BRAND_REPOS[brandId].repo}/commit/${commitSha}`,
        };
        if (env.MONGODB_URI) {
          try {
            const db = await getDb(env, deps);
            await db.collection('website_audit').insertOne({ ...audit });
          } catch { /* audit is best-effort; publish already succeeded */ }
        }
        return json(200, {
          ok: true, published: true, audit,
          note: 'Committed to GitHub main. Netlify auto-deploys the website from this commit (usually 1–3 minutes).',
        });
      }

      if (action === 'status') {
        if (!BRAND_REPOS[brandId]) return fail(400, 'Unknown brand.');
        let latestCommit = null, siteReachable = false, siteStatus = null;
        if (isConfigured(env)) {
          const res = await gh(env, fetchImpl,
            `/repos/${owner(env)}/${BRAND_REPOS[brandId].repo}/commits/main`);
          if (res.ok) {
            const c = await res.json();
            latestCommit = { sha: c.sha, message: c.commit?.message, at: c.commit?.author?.date, url: c.html_url };
          }
        }
        try {
          const res = await fetchImpl(BRAND_REPOS[brandId].url, { method: 'HEAD' });
          siteReachable = res.ok; siteStatus = res.status;
        } catch { siteReachable = false; }
        return json(200, { ok: true, brand: brandId, latestCommit, siteReachable, siteStatus, url: BRAND_REPOS[brandId].url });
      }

      if (action === 'draft-save' || action === 'draft' || action === 'audit') {
        if (!env.MONGODB_URI) return fail(501, 'MongoDB not configured — drafts stay on this device. Set MONGODB_URI in Netlify for draft sync.', { mongoConfigured: false });
        const db = await getDb(env, deps);
        if (action === 'draft-save') {
          if (!BRAND_REPOS[brandId]) return fail(400, 'Unknown brand.');
          await db.collection('website_drafts').updateOne(
            { brand: brandId },
            { $set: { brand: brandId, draft: body.draft, baseline: body.baseline, updatedAt: new Date().toISOString() } },
            { upsert: true });
          return json(200, { ok: true, saved: true });
        }
        if (action === 'draft') {
          const doc = await db.collection('website_drafts').findOne({ brand: brandId });
          return json(200, { ok: true, draft: doc?.draft || null, baseline: doc?.baseline || null, updatedAt: doc?.updatedAt || null });
        }
        const entries = await db.collection('website_audit')
          .find({ brand: brandId }).sort({ at: -1 }).limit(20).toArray();
        return json(200, { ok: true, entries: entries.map(({ _id, ...rest }) => rest) });
      }

      return fail(400, `Unknown action: ${action}`);
    } catch (err) {
      return fail(502, `Website publish failed: ${err.message}. Nothing was faked — check GitHub token permissions and retry.`);
    }
  };
}

export const handler = createHandler();
