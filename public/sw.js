const CACHE_PREFIX = "tarneeb-cache-v";
const CACHE_VERSION = "__TAR_NEEB_CACHE_VERSION__";
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION.startsWith("__TAR_NEEB_") ? "1" : CACHE_VERSION}`;
const PRECACHE_MANIFEST_URL = "/precache-manifest.json";
const SHELL_URL = "/index.html";
const STATIC_ASSET_PATTERN = /\.(?:aac|css|flac|gif|ico|jpe?g|js|json|m4a|map|mp3|mp4|ogg|png|svg|ttf|wasm|wav|webm|webmanifest|webp|woff2?|xml)$/i;
const NETWORK_ONLY_PREFIXES = ["/api", "/trpc", "/ws", "/rtc", "/admin"];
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

const CRITICAL_SHELL_ASSETS = new Set([
  "/_expo/.routes.json",
  "/icons/icon-192.webp",
  "/icons/icon-192.png",
  "/icons/apple-touch-icon.png",
  "/manifest.webmanifest",
  "/favicon.ico",
]);

const TAB_ROUTE_BUNDLE_PATTERN = /^\/_expo\/static\/js\/web\/(?:stats|rules|settings|account)-[a-f0-9]+\.js$/i;

function isTabRouteBundle(path) {
  return TAB_ROUTE_BUNDLE_PATTERN.test(path);
}

function isCriticalBootAsset(path) {
  if (CRITICAL_SHELL_ASSETS.has(path)) return true;
  if (path.startsWith("/_expo/static/css/") && path.endsWith(".css")) return true;
  if (isTabRouteBundle(path)) return true;
  return false;
}

function isCacheableStaticAsset(url) {
  if (!isSafeStaticAsset(url)) return false;
  if (url.pathname === "/sw.js" || url.pathname === PRECACHE_MANIFEST_URL) return false;
  return true;
}

function extractCriticalAssetsFromShellHtml(html) {
  if (typeof html !== "string" || !html) return [];
  const found = new Set();
  const pattern = /(?:src|href)=["'](\/_expo\/static\/(?:js|css)\/[^"']+\.(?:js|css))["']/gi;
  let match = pattern.exec(html);
  while (match) {
    found.add(match[1]);
    match = pattern.exec(html);
  }
  return [...found];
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
  let htmlText = "";
  try {
    htmlText = await response.clone().text();
  } catch {
    htmlText = "";
  }
  await cache.put(SHELL_URL, response);

  const requiredCoreSet = new Set(extractCriticalAssetsFromShellHtml(htmlText));
  const criticalSet = new Set(requiredCoreSet);
  for (const path of precacheAssetUrls) {
    if (isCriticalBootAsset(path)) criticalSet.add(path);
  }

  await Promise.all(
    [...criticalSet].map(async (path) => {
      const isRequiredCoreBundle = requiredCoreSet.has(path) || (path.startsWith("/_expo/static/css/") && path.endsWith(".css"));
      try {
        if (await cache.match(path)) return;
        const assetResponse = await fetch(
          new Request(path, { cache: "default", credentials: "same-origin" }),
        );
        if (assetResponse.status === 200) {
          await cache.put(path, assetResponse);
        } else if (isRequiredCoreBundle) {
          throw new Error(`Unable to precache critical bundle: ${path}`);
        }
      } catch (error) {
        if (isRequiredCoreBundle) throw error;
      }
    }),
  );
}

function shouldPrecacheInBackground(path) {
  if (path.includes("/@expo-google-fonts/noto-sans-arabic/")) return false;
  if (path === "/icons/icon-512.png" || path === "/icons/maskable-512.png") return false;
  if (path.includes("/sounds/majlis-ambience.")) return false;
  if (path.startsWith("/workers/")) return false;
  if (/@[234]x\.png$/i.test(path)) return false;
  if (/\.map$/i.test(path)) return false;
  return true;
}

function isConstrainedConnection() {
  if (typeof navigator === "undefined" || !navigator.connection) return false;
  if (navigator.connection.saveData) return true;
  const effectiveType = navigator.connection.effectiveType;
  return effectiveType === "2g" || effectiveType === "slow-2g";
}

let backgroundPrecacheRunning = false;
let lastPrecacheStatus = { status: "idle", cached: 0, total: 0 };

function getBackgroundTargetPaths() {
  const targets = [];
  for (const path of precacheAssetUrls) {
    if (shouldPrecacheInBackground(path)) targets.push(path);
  }
  return targets;
}

async function broadcastPrecacheStatus(snapshot) {
  lastPrecacheStatus = snapshot;
  if (!self.clients || typeof self.clients.matchAll !== "function") return;
  try {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) {
      if (client && typeof client.postMessage === "function") {
        client.postMessage({ type: "PRECACHE_STATUS", ...snapshot });
      }
    }
  } catch {
    // تجاهل فشل إشعار النوافذ
  }
}

async function computePrecacheStatus() {
  if (precacheAssetUrls.size === 0) {
    precacheAssetUrls = new Set(await loadPrecacheManifest());
  }
  const targets = getBackgroundTargetPaths();
  const cache = await caches.open(CACHE_NAME);
  if (targets.length === 0) {
    const hasShell = Boolean((await cache.match(SHELL_URL)) || (await cache.match("/")));
    if (typeof cache.keys === "function") {
      try {
        const keys = await cache.keys();
        const count = keys.length;
        return {
          status: backgroundPrecacheRunning ? "caching" : hasShell && count > 0 ? "ready" : "idle",
          cached: count,
          total: count,
        };
      } catch {
        // نكمل بالبديل الآمن
      }
    }
    return {
      status: backgroundPrecacheRunning ? "caching" : hasShell ? "ready" : "idle",
      cached: hasShell ? 1 : 0,
      total: hasShell ? 1 : 0,
    };
  }
  let cached = 0;
  for (const path of targets) {
    if (await cache.match(path)) cached += 1;
  }
  const total = targets.length;
  const status =
    cached >= total
      ? "ready"
      : backgroundPrecacheRunning
        ? "caching"
        : cached > 0
          ? "partial"
          : "idle";
  return { status, cached, total };
}

function precacheAssetsInBackground(options = {}) {
  const force = Boolean(options && options.force);
  if (backgroundPrecache) {
    if (backgroundPrecacheRunning || !force || lastPrecacheStatus.status === "ready") {
      return backgroundPrecache;
    }
  }
  backgroundPrecacheRunning = true;
  backgroundPrecache = (async () => {
    try {
      if (!force && isConstrainedConnection()) {
        return;
      }
      if (precacheAssetUrls.size === 0) {
        precacheAssetUrls = new Set(await loadPrecacheManifest());
      }
      const targets = getBackgroundTargetPaths();
      const total = targets.length;
      if (total === 0) {
        await broadcastPrecacheStatus({ status: "idle", cached: 0, total: 0 });
        return;
      }
      const cache = await caches.open(CACHE_NAME);
      let cached = 0;
      let checked = 0;
      await broadcastPrecacheStatus({ status: "caching", cached: 0, total });
      for (const path of targets) {
        try {
          if (await cache.match(path)) {
            cached += 1;
          } else {
            const response = await fetch(
              new Request(path, { cache: "default", credentials: "same-origin", priority: "low" }),
            );
            if (response.status === 200) {
              await cache.put(path, response);
              cached += 1;
            }
          }
        } catch {
          // نكمل بقية الملفات عند تعثر ملف واحد
        }
        checked += 1;
        if (checked % 12 === 0 && checked < total) {
          await broadcastPrecacheStatus({ status: "caching", cached, total });
        }
      }
      const finalStatus = cached >= total ? "ready" : cached > 0 ? "partial" : "idle";
      await broadcastPrecacheStatus({ status: finalStatus, cached, total });
    } finally {
      backgroundPrecacheRunning = false;
    }
  })().catch(() => undefined);
  return backgroundPrecache;
}

async function getCachedShell() {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(SHELL_URL)) || (await cache.match("/"));
}

async function staleWhileRevalidateNavigation(event, request) {
  const cachedShell = await getCachedShell();
  const networkPromise = fetch(request)
    .then(async (response) => {
      if (response && response.status === 200) {
        const contentType = response.headers?.get?.("content-type") ?? "";
        if (!contentType || contentType.includes("text/html")) {
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(SHELL_URL, response.clone());
          } catch {
            // لا نُفشل التصفح إذا تعذر تحديث الكاش في الخلفية
          }
        }
      }
      return response;
    })
    .catch(() => null);

  if (cachedShell) {
    if (event && typeof event.waitUntil === "function") {
      event.waitUntil(networkPromise);
    }
    return cachedShell;
  }

  const networkResponse = await networkPromise;
  return networkResponse || Response.error();
}

async function buildRangeResponseFromCached(cached, rangeHeader) {
  try {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!match) return null;
    const buffer = await cached.clone().arrayBuffer();
    const total = buffer.byteLength;
    if (total === 0) return null;
    const rawStart = match[1];
    const rawEnd = match[2];
    let start;
    let end;
    if (rawStart === "" && rawEnd !== "") {
      const suffixLength = Number(rawEnd);
      if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
      start = Math.max(0, total - suffixLength);
      end = total - 1;
    } else {
      start = rawStart === "" ? 0 : Number(rawStart);
      end = rawEnd === "" ? total - 1 : Math.min(total - 1, Number(rawEnd));
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
      return new Response(null, {
        status: 416,
        statusText: "Range Not Satisfiable",
        headers: { "Content-Range": `bytes */${total}` },
      });
    }
    const slice = buffer.slice(start, end + 1);
    const headers = new Headers(cached.headers);
    headers.set("Accept-Ranges", "bytes");
    headers.set("Content-Range", `bytes ${start}-${end}/${total}`);
    headers.set("Content-Length", String(slice.byteLength));
    return new Response(slice, {
      status: 206,
      statusText: "Partial Content",
      headers,
    });
  } catch {
    return null;
  }
}

async function cacheFirstStaticAsset(event, request, url) {
  const cache = await caches.open(CACHE_NAME);
  const rangeHeader = request.headers && typeof request.headers.get === "function" ? request.headers.get("range") : null;
  if (rangeHeader) {
    const cachedFull = (await cache.match(url.pathname)) || (await cache.match(request));
    if (cachedFull && cachedFull.status === 200) {
      const ranged = await buildRangeResponseFromCached(cachedFull, rangeHeader);
      if (ranged) return ranged;
    }
    // طلبات Range للوسائط (مثل .mp3 / .wav) تعيد 206 Partial Content ولا يجوز تمريرها لـ cache.put
    return fetch(request);
  }
  const cached = (await cache.match(request)) || (await cache.match(url.pathname));
  if (cached) return cached;
  const response = await fetch(request);
  if (response.status === 200) {
    try {
      const clone = response.clone();
      const cacheWrite = cache.put(url.pathname, clone).catch(() => undefined);
      if (event && typeof event.waitUntil === "function") {
        event.waitUntil(cacheWrite);
      }
    } catch {
      // لا يُسقط فشل التخزين المؤقت استجابة الشبكة الصالحة
    }
  }
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    loadPrecacheManifest()
      .then((assets) => {
        precacheAssetUrls = new Set(assets);
      })
      .then(precacheShell),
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
    event.waitUntil(precacheAssetsInBackground({ force: Boolean(event.data.force) }));
  }
  if (event.data && event.data.type === "GET_PRECACHE_STATUS") {
    const replyTarget = (event.ports && event.ports[0]) || event.source;
    event.waitUntil(
      computePrecacheStatus()
        .then((snapshot) => {
          if (replyTarget && typeof replyTarget.postMessage === "function") {
            replyTarget.postMessage(snapshot);
          }
        })
        .catch(() => undefined),
    );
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
    event.respondWith(staleWhileRevalidateNavigation(event, request));
    return;
  }
  if (isCacheableStaticAsset(url)) {
    event.respondWith(cacheFirstStaticAsset(event, request, url));
  }
});
