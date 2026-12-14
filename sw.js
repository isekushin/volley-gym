// Минимальный service worker: кэш файлов сайта, чтобы страница открывалась без сети.
const CACHE = "zal-v4";
const FILES = ["./", "index.html", "style.css", "config.js", "data.js", "cal.js", "media.js", "body.js", "diary.js", "app.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const u = new URL(req.url);
  // чужие адреса (googleapis.com, accounts.google.com и любые другие) не перехватываем и не кэшируем: токены и расписание не попадают в кэш
  if (req.method !== "GET" || u.origin !== self.location.origin || /(^|\.)(googleapis|google)\.com$/.test(u.hostname)) return;
  // сначала сеть (чтобы обновления доходили), при отсутствии сети — кэш
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match("index.html")))
  );
});
