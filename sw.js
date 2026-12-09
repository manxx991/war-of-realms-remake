// Retirement shim. The previous Vite build shipped a cache-first service
// worker (wor-remake-*). This build has no offline cache, so any client that
// still holds the old worker gets it unregistered and its caches cleared.
// Remove this file once the old worker is gone from active clients.
const OLD_CACHE_PREFIX = "wor-remake-";

self.addEventListener("install", () => {
  // Do not cache anything; skip waiting so this shim activates at once.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(OLD_CACHE_PREFIX)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  // Never answer from a cache: pass every request straight to the network so
  // clients that were pinned to stale HTML recover on the next reload.
});
