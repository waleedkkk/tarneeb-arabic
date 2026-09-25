const CACHE_PREFIX = "tarneeb-cache-v";
const CACHE_VERSION = "__TAR_NEEB_CACHE_VERSION__";
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION.startsWith("__TAR_NEEB_") ? "1" : CACHE_VERSION}`;
const PRECACHE_MANIFEST_URL = "/precache-manifest.json";
const SHELL_URL = "/index.html";
const STATIC_ASSET_PATTERN = /\.(?:aac|css|flac|gif|ico|jpe?g|js|json|m4a|map|mp3|mp4|ogg|png|svg|ttf|wasm|webm|webmanifest|webp|woff2?|xml)$/i;
const NETWORK_ONLY_PREFIXES = ["/api", "/trpc", "/ws", "/rtc"];
let precacheAssetUrls = new Set();
let backgroundPrecache;

function getRequestUrl(request) {
  try {
    const url = new URL(request.url);
    return url.origin === self.location.origin ? url : null;
  } catch {
    return null;
  }
}

function isNetworkOnlyPath(pathname) {
  return NETWORK_ONLY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function isNavigationRequest(request) {
  return request.mode === "navigate" || request.destination === "document";
}

function isSafeStaticAsset(url) {
  return (
    url.origin === self.location.origin &&
    !isNetworkOnlyPath(url.pathname) &&
    STATIC_ASSET_PATTERN.test(url.pathname)
  );
}

function isHashedStaticAsset(url) {
  if (precacheAssetUrls.has(url.pathname)) return true;
  if (!STATIC_ASSET_PATTERN.test(url.pathname)) return false;
  if (!url.pathname.startsWith("/_expo/static/") && !url.pathname.startsWith("/assets/")) return false;
  const filename = url.pathname.slice(url.pathname.lastIndexOf("/") + 1);
  return /[.-][a-zA-Z0-9_-]{8,}\.[^.]+$/.test(filename);
}

async function loadPrecacheManifest() {
  try {
    const response = await fetch(new Request(PRECACHE_MANIFEST_URL, { cache: "no-store" }));
    if (!response.ok) return [];
    const manifest = await response.json();
    if (manifest.version !== CACHE_VERSION || !Array.isArray(manifest.assets)) return [];
    return manifest.assets.flatMap((path) => {
      try {
        const url = new URL(path, self.location.origin);
        return isSafeStaticAsset(url) ? [url.pathname] : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

async function precacheShell() {
  const cache = await caches.open(CACHE_NAME);
  const response = await fetch(new Request(SHELL_URL, { cache: "reload", credentials: "same-origin" }));
  if (!response.ok) throw new Error("Unable to precache the application shell");
  await cache.put(SHELL_URL, response);
}

function precacheAssetsInBackground() {
  if (backgroundPrecache) return backgroundPrecache;
  backgroundPrecache = (async () => {
    const cache = await caches.open(CACHE_NAME);
    for (const path of precacheAssetUrls) {
      try {
        if (await cache.match(path)) continue;
        const response = await fetch(new Request(path, { cache: "reload", credentials: "same-origin" }));
        if (response.ok) await cache.put(path, response);
      } catch {
        continue;
      }
    }
  })().catch(() => undefined);
  return backgroundPrecache;
}

async function getCachedShell() {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(SHELL_URL)) || (await cache.match("/"));
}

async function networkFirstNavigation(request) {
  try {
    return await fetch(request);
  } catch {
    return (await getCachedShell()) || Response.error();
  }
}

async function cacheFirstStaticAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    loadPrecacheManifest()
      .then((assets) => {
        precacheAssetUrls = new Set(assets);
      })
      .then(precacheShell)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "PRECACHE_ASSETS") {
    event.waitUntil(precacheAssetsInBackground());
  }
  if (event.data && event.data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (!request || request.method !== "GET") return;
  const url = getRequestUrl(request);
  if (!url || isNetworkOnlyPath(url.pathname)) return;
  if (request.headers && request.headers.get("upgrade")?.toLowerCase() === "websocket") return;
  if (isNavigationRequest(request)) {
    event.respondWith(networkFirstNavigation(request));
    return;
  }
  if (isHashedStaticAsset(url)) {
    event.respondWith(cacheFirstStaticAsset(request));
  }
});
