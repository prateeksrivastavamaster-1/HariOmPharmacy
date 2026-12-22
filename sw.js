const CACHE_NAME = "hariom-pharmacy-shell-v1";
const APP_SHELL = [
  "./index.html",
  "./shop.html",
  "./category.html",
  "./categories.html",
  "./product.html",
  "./saved.html",
  "./orders.html",
  "./about.html",
  "./help.html",
  "./contact.html",
  "./tools.html",
  "./prescription.html",
  "./manifest.webmanifest",
  "./assets/css/style.css",
  "./assets/js/app.js",
  "./assets/js/db.js",
  "./assets/js/products.js",
  "./assets/images/favicon.png",
  "./assets/images/hariom-pharmacy-logo.png",
  "./assets/images/pharmacy-storefront.svg",
  "./assets/images/pwa-icon-192.png",
  "./assets/images/pwa-icon-512.png",
  "./assets/images/pwa-icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith("hariom-pharmacy-shell-") && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cachedResponse = await cache.match(request);
      if (cachedResponse) return cachedResponse;
      if (request.mode === "navigate") {
        const home = new URL("./index.html", self.registration.scope);
        const cachedHome = await cache.match(home.href);
        if (cachedHome) return cachedHome;
      }
      throw error;
    }
  })());
});
