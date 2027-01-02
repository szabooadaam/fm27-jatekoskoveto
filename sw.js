/* Offline működés: ha van net, a friss fájl jön, net nélkül (vagy 4 mp után) a tárolt példány.
 * Csak a saját gyorsítótárát törli, mert a github.io címen más appok is osztoznak rajta. */
const PREFIX = 'jatekoskoveto-';
const VERSION = PREFIX + '25';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Saira+Condensed:wght@600;700&display=swap';
const FILES = ['./', './index.html', './manifest.webmanifest', './css/app.css', './js/app.js', './data/meresek.json', './data/scout.json', './data/szemelyisegek.json', './data/rejtett.json',
  './fonts/inter-latin-wght-normal.woff2', './fonts/inter-latin-ext-wght-normal.woff2',
  './icons/icon-32.png', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];

// a címbetű nélkül is működik az app, ezért ennek a hibája nem állítja meg a telepítést
async function fonts(c) {
  try {
    const res = await fetch(FONT_CSS); if (!res.ok) return;
    const css = await res.clone().text(); await c.put(FONT_CSS, res);
    await c.addAll(Array.from(css.matchAll(/url\((https:[^)]+)\)/g), (m) => m[1]));
  } catch (e) { /* nincs betűtípus */ }
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(async (c) => { await c.addAll(FILES.map((u) => new Request(u, { cache: 'reload' }))); await fonts(c); }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const cached = () => caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: url.origin === location.origin, ignoreVary: true }));
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(cached().then((hit) => hit || fetch(e.request)));
    return;
  }
  if (url.origin !== location.origin) return;
  const net = fetch(e.request, { cache: 'no-store' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  });
  net.catch(() => { /* lent kezeljük */ });
  e.respondWith(Promise.race([net, new Promise((r) => { setTimeout(r, 4000); })]).catch(() => null).then((res) => (res && res.ok ? res : cached().then((hit) => hit || res || net))));
});
