// Service worker del gestionale: serve solo a renderlo installabile e a mostrare l'ultima versione salvata se manca la rete.
// Sempre prima la rete (così ogni aggiornamento arriva subito); Firebase e Google non passano di qui.
const CACHE = "gestionale-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", ev => {
  ev.waitUntil(caches.keys().then(n => Promise.all(n.filter(x => x.startsWith("gestionale-") && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", ev => {
  const req = ev.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;   // Firebase, Google, CDN: direttamente in rete
  ev.respondWith(fetch(req).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(req, c)).catch(() => {}); }
    return r;
  }).catch(() => caches.match(req).then(r => r || (req.mode === "navigate" ? caches.match("./") : undefined))));
});
