// Service worker: fa funzionare l'app anche senza internet.
// Quando cambi il codice, aumenta VERSION.
const VERSION = 'v73';
const CACHE = 'journal-' + VERSION;
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'assets/scene/desk-clear.webp', 'assets/scene/nb-month.webp', 'assets/scene/el-month.webp', 'assets/scene/nb-year.webp', 'assets/scene/el-year.webp', 'assets/scene/nb-hoek.webp', 'assets/scene/el-hoek.webp', 'assets/scene/nb-dreams.webp', 'assets/scene/el-dreams.webp', 'assets/scene/pen-black.webp', 'assets/scene/pen-green.webp', 'assets/scene/pen-red.webp', 'assets/scene/pen-eraser.webp', 'assets/scene/sh-black.webp', 'assets/scene/sh-green.webp', 'assets/scene/sh-red.webp', 'assets/scene/sh-eraser.webp', 'assets/scene/case-open.webp', 'assets/scene/tool-m1.webp', 'assets/scene/tool-m2.webp', 'assets/scene/tool-m3.webp', 'assets/scene/tool-m4.webp', 'assets/scene/tool-m5.webp', 'assets/scene/tool-ok.webp', 'assets/scene/tool-no.webp', 'assets/fonts/gaegu-acc-400.woff2', 'assets/fonts/gaegu-acc-700.woff2', 'assets/fonts/nanum-acc.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// File dell'app: prima la rete (così arrivano subito gli aggiornamenti), se offline la copia salvata.
// Font esterni: prima la copia salvata.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url), same = url.origin === self.location.origin;
  // esterni: si tengono in copia solo i font; Google Drive e login vanno sempre in rete (mai dalla copia)
  if (!same && !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    if (same){
      try { const r = await fetch(e.request, {cache: 'no-cache'}); if (r.ok) c.put(e.request, r.clone()); return r; }
      catch { return (await c.match(e.request, {ignoreSearch: true})) || (await c.match('index.html')); }
    }
    const hit = await c.match(e.request);
    if (hit) return hit;
    const r = await fetch(e.request); if (r && (r.ok || r.type === 'opaque')) c.put(e.request, r.clone()); return r;
  }));
});
