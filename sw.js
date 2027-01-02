/* Sinanla Finans: hizmet çalışanı.
   Veri dosyalarına dokunmaz (her zaman ağdan, güncel gelir). Yalnızca sayfa açılışında ağ yoksa
   son açılan ana sayfayı gösterir; böylece site ana ekrandan bir uygulama gibi açılır. */
const C = 'pvx-shell-v2';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => c.add(new Request('/', { cache: 'reload' }))).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  const ana = u.pathname === '/' || u.pathname === '/index.html';
  if (!ana && !/^\/(piyasalar|araclar|hisse|fon)\/[^/]+$|^\/(fonlar|kripto|portfoy)$/.test(u.pathname)) return;
  if (/\.html$/.test(u.pathname) && !ana) return;
  e.respondWith(fetch(r).then(res => {
    if (res.ok && ana) { const cp = res.clone(); caches.open(C).then(c => c.put('/', cp)).catch(() => {}); }
    return res;
  }).catch(() => caches.match('/').then(m => m || Response.error())));
});
