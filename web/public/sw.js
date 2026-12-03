/* Cyber Suraksha 2.0 service worker (owner: Pratham, citizen PWA).
 *
 * - Precaches the citizen pages plus the JS/CSS they reference, so the app
 *   opens and works offline (the in-browser mock needs no network).
 * - Pages: network first, falling back to the cache, then to /offline.
 * - /_next/static and icons: cache first (file names are content-hashed).
 * - OCR engine and language data (CDN): cache first after the first use.
 * - API calls, POSTs and anything else: never cached, always the network.
 *
 * Bump VERSION to force clients onto a new cache.
 */
const VERSION = "v3";
const PAGES = `pages-${VERSION}`;
const ASSETS = `assets-${VERSION}`;
const OCR = `ocr-${VERSION}`;

const PRECACHE_PAGES = ["/", "/report", "/check", "/track", "/offline"];
const PRECACHE_FILES = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
];
const OCR_HOSTS = ["cdn.jsdelivr.net", "unpkg.com", "tessdata.projectnaptha.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const pages = await caches.open(PAGES);
      const assets = await caches.open(ASSETS);
      const statics = new Set();
      for (const url of PRECACHE_PAGES) {
        try {
          const res = await fetch(url, { cache: "reload" });
          if (!res.ok) continue;
          await pages.put(url, res.clone());
          // Also cache every JS/CSS chunk the page references.
          const html = await res.text();
          // Next lists some chunks as "/_next/static/..." and page chunks in its
          // inline data as "static/chunks/..." (no prefix); catch both.
          for (const m of html.matchAll(/(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\s\\]+/g)) {
            statics.add(m[0].startsWith("/_next/") ? m[0] : `/_next/${m[0]}`);
          }
        } catch {
          /* offline during install: skip */
        }
      }
      await Promise.all(
        [...statics, ...PRECACHE_FILES].map((u) => assets.add(u).catch(() => undefined)),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = [PAGES, ASSETS, OCR];
      for (const key of await caches.keys()) if (!keep.includes(key)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

// The page sends the URLs it already loaded, so nothing fetched before the
// worker took control is missing offline.
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  if (data.type === "CACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(ASSETS).then((c) =>
        Promise.all(
          data.urls
            .filter((u) => typeof u === "string" && new URL(u, self.location.origin).origin === self.location.origin)
            .filter((u) => new URL(u, self.location.origin).pathname.startsWith("/_next/static/"))
            .map((u) => c.match(u).then((hit) => hit || c.add(u).catch(() => undefined))),
        ),
      ),
    );
  }
});

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") cache.put(req, res.clone());
  return res;
}

async function pageNetworkFirst(req) {
  const cache = await caches.open(PAGES);
  const url = new URL(req.url);
  try {
    const res = await fetch(req);
    if (res.ok && !url.search) cache.put(url.pathname, res.clone());
    return res;
  } catch {
    return (
      (await cache.match(url.pathname)) ||
      (await cache.match(req, { ignoreSearch: true })) ||
      (await cache.match("/offline")) ||
      new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } })
    );
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === "navigate") return event.respondWith(pageNetworkFirst(req));
    if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname === "/manifest.webmanifest") {
      return event.respondWith(cacheFirst(req, ASSETS));
    }
    return; // RSC payloads, API routes etc.: network only
  }

  if (OCR_HOSTS.includes(url.hostname)) return event.respondWith(cacheFirst(req, OCR));
  // Everything else (including the FastAPI back end) goes straight to the network.
});
