// RightsRail service worker — offline multi-page app shell.
// Cache ONLY page shells + static assets. Never cache API responses
// (rights/claims/payout data must never be served stale).
const CACHE = 'rightsrail-shell-v1.1.2';
const SHELL = [
  '/', '/dashboard', '/works', '/works/new', '/works/_detail',
  '/claims', '/claims/new', '/payouts', '/setlists', '/reports', '/integrations',
  '/settings', '/profile', '/notifications', '/help', '/install', '/offline',
  '/about', '/contact', '/privacy', '/terms',
  '/styles.css?v=1.1.2', '/manifest.webmanifest', '/logo.svg', '/favicon.svg',
  '/js/install-core.js', '/js/shared.js', '/js/landing.js', '/js/dashboard.js',
  '/js/works.js', '/js/work-new.js', '/js/work-detail.js', '/js/claims.js',
  '/js/claim-new.js', '/js/payouts.js', '/js/setlists.js', '/js/reports.js',
  '/js/integrations.js',
  '/js/settings.js', '/js/profile.js', '/js/notifications.js', '/js/help.js',
  '/js/install.js', '/js/contact.js', '/js/page.js',
  '/icons/icon-192.png', '/icons/icon-512.png', '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png', '/icons/favicon-32.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u)=>fetch(u,{cache:'reload'}).then((r)=>{if(r.ok)return c.put(u,r)}).catch(()=>{})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(fetch(e.request).catch(() => new Response(
      JSON.stringify({ error: 'offline — change not saved, please retry when connected' }),
      { status: 503, headers: { 'content-type': 'application/json' } })));
    return;
  }
  if (e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request)
      .then((r) => {
        if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copy)); }
        return r;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(url.pathname)) ||
          (/^\/works\/[^/]+$/.test(url.pathname) && await cache.match('/works/_detail')) ||
          cache.match('/offline');
      }));
    return;
  }
  // CSS/JS: network-first so a style fix reaches installed PWAs on the
  // next load instead of serving stale cached CSS (gold-button bug).
  if (/\.(css|js)$/.test(url.pathname)) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(e.request).then((hit) => {
    const net = fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => hit);
    return hit || net;
  }));
});
