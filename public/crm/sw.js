// CR · SLV CRM service worker v13 — self-healing after deploys.
// Old cached HTML pointing at a deleted hashed asset must never blank-screen:
// stale asset responses trigger a client reload to fresh HTML.
const CACHE = 'cr-slv-crm-v13';
const BASE = new URL('./', self.location.href).pathname;
const SHELL = ['', 'index.html', 'manifest.webmanifest',
  '/.netlify/functions/crm-icon?name=icon-192.png',
  '/.netlify/functions/crm-icon?name=icon-512.png',
  '/.netlify/functions/crm-icon?name=apple-touch-icon.png',
].map((p) => (p.startsWith('/') ? p : BASE + p));

const OFFLINE_HTML = '<!doctype html><html lang="en"><head><meta charset="UTF-8"/>' +
  '<meta name="viewport" content="width=device-width, initial-scale=1"/>' +
  '<title>CR · SLV CRM</title></head>' +
  '<body style="margin:0;background:#0c0c0c;color:#f5f0e6;font-family:sans-serif">' +
  '<div style="min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center">' +
  '<div style="font-family:Georgia,serif;font-size:30px;color:#c9a86a">CR · SLV CRM</div>' +
  '<p>You are offline and no saved copy is on this phone yet. Connect to the internet and reload.</p>' +
  '<button onclick="location.reload()" style="border:1px solid #c9a86a;background:#c9a86a;color:#0c0c0c;font-size:16px;font-weight:600;padding:13px 22px;border-radius:12px;min-height:48px">Reload</button>' +
  '</div></body></html>';

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // Cache each shell file independently: one missing icon must not stop
      // the whole service worker (and offline JSON shell) from installing.
      .then((c) => Promise.allSettled(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function notifyStaleAsset() {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: 'crm-stale-asset' });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/functions/')) return;

  // Navigations: network-first, bypass HTTP cache so HTML always matches the
  // latest deploy; fall back to saved JSON shell, then an offline page.
  if (e.request.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const fresh = await fetch(e.request, { cache: 'no-store' });
        if (fresh.ok) {
          const copy = fresh.clone();
          caches.open(CACHE).then((c) => c.put(BASE + 'index.html', copy));
          return fresh;
        }
        throw new Error('HTTP ' + fresh.status);
      } catch {
        const cached = await caches.match(BASE + 'index.html');
        return cached || new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=UTF-8' } });
      }
    })());
    return;
  }

  const isAsset = url.pathname.includes('/assets/') || /\.(?:js|css)$/.test(url.pathname);
  e.respondWith((async () => {
    const hit = await caches.match(e.request);
    if (hit) return hit;
    const res = await fetch(e.request);
    const type = res.headers.get('content-type') || '';
    // SPA redirect returned HTML for a missing hashed asset: the page HTML is
    // stale. Refresh cached HTML and tell the page to reload once.
    if (isAsset && type.includes('text/html')) {
      try {
        const fresh = await fetch(BASE + 'index.html', { cache: 'no-store' });
        if (fresh.ok) {
          const cache = await caches.open(CACHE);
          await cache.put(BASE + 'index.html', fresh.clone());
        }
      } catch { /* offline: watchdog recovery will show */ }
      notifyStaleAsset();
      return new Response('Stale asset', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    }
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  })());
});
