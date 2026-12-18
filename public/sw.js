// SETS. · service worker: abre sin conexión y muestra los avisos.
const CACHE = 'sets-v3';
const SHELL = ['/', '/app.css', '/app.js', '/manifest.webmanifest', '/icons/icon-180.png', '/icons/icon-192.png', '/img/u1.jpg', '/img/u2.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // 'sets-media' guarda las fotos y vídeos: no se borra al actualizar
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'sets-media').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // primero la red (para tener siempre la última versión); sin conexión, la copia guardada
  if (req.mode === 'navigate' || url.pathname === '/app.js' || url.pathname === '/app.css') {
    const key = req.mode === 'navigate' ? '/' : url.pathname;
    e.respondWith(fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(key, c)); } return r; }).catch(() => caches.match(key)));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; })));
});
self.addEventListener('push', e => {
  e.waitUntil(
    fetch('/api/push/pending', { credentials: 'include', cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).catch(() => null)
      .then(d => {
        const items = d && d.items && d.items.length ? d.items : [{ title: 'SETS.', body: 'Hoy toca entrenar 💪', tag: 'generic' }];
        return Promise.all(items.slice(0, 3).map(it => self.registration.showNotification(it.title, {
          body: it.body, tag: it.tag || undefined, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: it.url || '/' }
        })));
      })
  );
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ('focus' in c) { c.navigate(target).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(target);
  }));
});
