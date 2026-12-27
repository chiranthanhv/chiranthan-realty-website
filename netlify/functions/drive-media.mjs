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
// Files are PRIVATE by default. Public only when share public=true explicitly.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const BRANDS = {
  'chiranthan-realty': 'Chiranthan Realty',
  slv: 'SLV Developers',
};
export const PROJECTS = ['MySthala', 'MyScape', 'MyDhama', 'MyVista', 'SLV Enclave', 'General'];
export const CATEGORIES = ['Projects', 'Reels', 'Brochures', 'Website'];
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const MAX_SIZE = 2 * 1024 * 1024 * 1024; // 2 GB per file via resumable upload
export const ALLOWED = /^(image\/(jpeg|png|webp|gif|avif|heic)|video\/(mp4|quicktime|webm)|application\/pdf)$/;

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  body: JSON.stringify(body),
});
const fail = (code, error) => json(code, { ok: false, error });
export const isDriveConfigured = (env) =>
  Boolean(env.GOOGLE_DRIVE_CLIENT_ID && env.GOOGLE_DRIVE_CLIENT_SECRET &&
    env.GOOGLE_DRIVE_REFRESH_TOKEN && env.CRM_API_SECRET);

const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};
export function verifyToken(token, env, now = Date.now()) {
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
let cachedToken = null; // {accessToken, exp}
export async function accessToken(env, fetchFn = fetch, now = Date.now()) {
  if (cachedToken && cachedToken.exp > now + 60000) return cachedToken.accessToken;
  const res = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_DRIVE_CLIENT_ID,
      client_secret: env.GOOGLE_DRIVE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_DRIVE_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw Object.assign(new Error('drive_auth_failed'), { status: 502 });
  cachedToken = { accessToken: data.access_token, exp: now + (data.expires_in || 3600) * 1000 };
  return cachedToken.accessToken;
}
export const _resetToken = () => { cachedToken = null; };

async function drive(env, fetchFn, path, { method = 'GET', body, headers = {} } = {}) {
  const token = await accessToken(env, fetchFn);
  const res = await fetchFn(`https://www.googleapis.com/drive/v3/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || 'drive_error'), { status: res.status });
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
export async function ensureTree(env, fetchFn, brand) {
  const rootParent = env.GOOGLE_DRIVE_ROOT_FOLDER_ID || 'root';
  const brandId = await ensureFolder(env, fetchFn, BRANDS[brand], rootParent);
  const tree = { brand: brandId, categories: {}, projects: {} };
  for (const cat of CATEGORIES) tree.categories[cat] = await ensureFolder(env, fetchFn, cat, brandId);
  for (const p of PROJECTS) tree.projects[p] = await ensureFolder(env, fetchFn, p, tree.categories.Projects);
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

export function validateUpload({ name, mimeType, size }) {
  if (!name || String(name).length > 200) return 'bad_name';
  if (!ALLOWED.test(mimeType || '')) return 'file_type_not_allowed';
  if (!Number(size) || Number(size) > MAX_SIZE) return 'file_too_large';
  return null;
}

export async function handler(event, deps = {}) {
  const env = deps.env || process.env;
  const fetchFn = deps.fetchFn || fetch;
  const params = event.queryStringParameters || {};
  const action = params.action || 'health';
  if (action === 'health') return json(200, { ok: true, service: 'drive-media', configured: isDriveConfigured(env) });
  if (!isDriveConfigured(env)) return fail(503, 'drive_not_configured');
  const auth = event.headers?.authorization || event.headers?.Authorization || '';
  if (!verifyToken(auth.replace(/^Bearer\s+/i, ''), env)) return fail(401, 'unauthorized');
  let body = {};
  try { body = event.body ? JSON.parse(event.body) : {}; } catch { return fail(400, 'bad_json'); }
  const brand = body.brand || params.brand;
  if (brand && !BRANDS[brand]) return fail(400, 'bad_brand');
  try {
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
            thumbnail: f.thumbnailUrl, shared: f.shared,
          })),
        });
      }
      return json(200, { ok: true, brand, folderId, files });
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
    return fail(e.status && e.status < 500 ? e.status : 502, e.message || 'drive_error');
  }
}
