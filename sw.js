const CACHE = "wor-remake-75813e514ed73b27";
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const response = await fetch("/offline-manifest.json", {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Offline manifest unavailable");
      const manifest = await response.json();
      const shell = manifest.files.filter(
        (path) =>
          path === "/" ||
          path === "/index.html" ||
          /\.(js|css|woff2?|svg|webmanifest)$/.test(path),
      );
      const cache = await caches.open(CACHE);
      await cache.addAll([...shell, "/offline-manifest.json"]);
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("wor-remake-") && key !== CACHE)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_UPDATE") {
    self.skipWaiting();
    return;
  }
  if (event.data?.type !== "DOWNLOAD_OFFLINE") return;
  const port = event.ports[0];
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE);
        const response = await cache.match("/offline-manifest.json");
        if (!response)
          throw new Error(
            "Manifest offline tidak tersedia. Muat ulang saat online.",
          );
        const manifest = await response.json();
        let done = 0;
        for (const url of manifest.files) {
          if (!(await cache.match(url))) {
            const asset = await fetch(url);
            if (!asset.ok)
              throw new Error(
                `Gagal mengunduh ${url}. Periksa koneksi dan coba lagi.`,
              );
            await cache.put(url, asset);
          }
          port.postMessage({ done: ++done, total: manifest.files.length });
        }
        port.postMessage({ complete: true });
      } catch (error) {
        port.postMessage({
          error:
            error.message || "Unduhan gagal. Ruang penyimpanan mungkin penuh.",
        });
      }
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin)
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // The cache contains only versioned public game files; dev preview may add Vary: Origin.
      const cached = await cache.match(event.request, { ignoreVary: true });
      if (cached) return cached;
      try {
        const response = await fetch(event.request);
        if (response.ok && url.pathname.startsWith("/assets/"))
          await cache.put(event.request, response.clone());
        return response;
      } catch {
        if (event.request.mode === "navigate")
          return (await cache.match("/index.html")) || Response.error();
        return Response.error();
      }
    })(),
  );
});
