/* Tarneeb PWA service worker — conservative, installability-focused.
 *
 * Goals: installable + standalone experience + fast static loads.
 * NOT goals: full offline gameplay. The game already works offline locally;
 * this worker never fabricates or replays game/network state.
 *
 * Safety rules (hard):
 * - Only GET, same-origin requests are ever considered.
 * - NEVER cache: WebSocket upgrades, /api/*, /trpc/*, sockets, HMR/hot-update,
 *   POST/PUT/DELETE, cross-origin requests.
 * - Strategy is network-first: the network always wins when reachable, so a
 *   stale match state can never be served.
 */
const CACHE_VERSION = "tarneeb-cache-v1";

// Static file types worth keeping for faster repeat loads.
const CACHEABLE_STATIC = /\.(?:js|css|png|jpe?g|svg|gif|webp|ico|woff2?|ttf|otf|json|webmanifest)$/i;

// Dynamic/network paths that must always bypass the cache entirely.
const NETWORK_ONLY_PATHS = ["api/", "trpc", "socket", "sockjs", "__expo", "hot-update"];

self.addEventListener("install", (event) => {
  // Activate the new worker promptly so updates (new CACHE_VERSION) apply.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheable(request) {
  if (request.method !== "GET") return false;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return false;
  }
  if (url.origin !== self.location.origin) return false;
  if (request.headers.get("upgrade") === "websocket") return false;
  const path = url.pathname.toLowerCase();
  for (const blocked of NETWORK_ONLY_PATHS) {
    if (path.includes(blocked)) return false;
  }
  // Navigations are served network-first without caching (never replay app HTML).
  if (request.mode === "navigate") return false;
  return CACHEABLE_STATIC.test(path);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (!isCacheable(request)) return; // Let the browser handle it normally.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          event.waitUntil(
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)),
          );
        }
        return response;
      })
      .catch(() => caches.match(request)),
  );
});
