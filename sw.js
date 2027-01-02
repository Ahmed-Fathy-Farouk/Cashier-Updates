/* files of a version never change: from the phone first. The first page: from the internet, or the phone's copy when there is none. */
'use strict';
const SHELL = ['./', 'index.html', 'boot.js', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open('cashier-shell').then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  const rel = u.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (/latest\.json$|files\.json$/.test(rel)) return;
  const m = /^v\/(\d+)\//.exec(rel);
  if (m) { e.respondWith(caches.open('cashier-v' + m[1]).then(c => c.match(u.pathname, { ignoreSearch: true }).then(r => r || fetch(e.request)))); return; }
  e.respondWith((async () => {
    const c = await caches.open('cashier-shell');
    try {
      const r = await Promise.race([fetch(e.request, { cache: 'no-cache' }), new Promise((x, no) => setTimeout(no, 3500))]);
      if (r.ok) c.put(u.pathname, r.clone()); return r;
    } catch (x) { return (await c.match(u.pathname, { ignoreSearch: true })) || (await c.match('./')) || Response.error(); }
  })());
});
