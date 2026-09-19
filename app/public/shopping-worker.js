// Only public, static shell assets are cached. Never cache authenticated HTML or RPC responses.
const CACHE = "famplan-shopping-shell-v1";
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(["/shopping-offline.html", "/shopping-offline.js"]))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;
  if (event.request.mode === "navigate" && url.pathname === "/app/shopping") {
    event.respondWith(fetch(event.request).catch(() => caches.match("/shopping-offline.html")));
  } else if (url.pathname === "/shopping-offline.js") {
    event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
  }
});
