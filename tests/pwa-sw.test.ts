import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const origin = "https://tarneeb.test";
const source = readFileSync(join(process.cwd(), "public", "sw.js"), "utf8");

type WaitEvent = { waitUntil: (promise: Promise<unknown>) => void };
type ServiceWorkerListener = (event: WaitEvent) => void | Promise<void>;

function requestKey(input: string | { url: string }) {
  return new URL(typeof input === "string" ? input : input.url, origin).href;
}

function createWorker(
  entries: Record<string, Response> = {},
  fetchImplementation = vi.fn(),
  options: {
    cachePut?: (input: string | { url: string }, response: Response) => Promise<void>;
    navigator?: { connection?: { saveData?: boolean } };
  } = {},
) {
  const stores = new Map<string, Map<string, Response>>();
  const deleted: string[] = [];
  const listeners = new Map<string, ServiceWorkerListener>();
  const defaultPut = async (input: string | { url: string }, response: Response) => {
    if (response.status === 206) {
      throw new TypeError("Failed to execute 'put' on 'Cache': Partial response (status code 206) is unsupported");
    }
    const store = stores.get("tarneeb-cache-v1") ?? new Map<string, Response>();
    store.set(requestKey(input), response);
    stores.set("tarneeb-cache-v1", store);
  };
  const cache = {
    match: vi.fn(async (input: string | { url: string }) => stores.get("tarneeb-cache-v1")?.get(requestKey(input))),
    put: vi.fn(options.cachePut ?? defaultPut),
  };
  for (const [path, response] of Object.entries(entries)) {
    const store = stores.get("tarneeb-cache-v1") ?? new Map<string, Response>();
    store.set(new URL(path, origin).href, response);
    stores.set("tarneeb-cache-v1", store);
  }
  const caches = {
    keys: vi.fn(async () => [...stores.keys()]),
    open: vi.fn(async () => cache),
    delete: vi.fn(async (key: string) => {
      deleted.push(key);
      return stores.delete(key);
    }),
  };
  const self = {
    location: { origin },
    clients: { claim: vi.fn(async () => undefined) },
    skipWaiting: vi.fn(async () => undefined),
    addEventListener: (type: string, listener: ServiceWorkerListener) => listeners.set(type, listener),
  };
  class ScopedRequest extends Request {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(typeof input === "string" ? new URL(input, origin).href : input, init);
    }
  }
  const sandbox: Record<string, unknown> = {
    self,
    caches,
    fetch: fetchImplementation,
    URL,
    Request: ScopedRequest,
    Response,
    Headers,
  };
  if (options.navigator) sandbox.navigator = options.navigator;
  runInNewContext(source, sandbox);
  return { caches, cache, deleted, fetchImplementation, listeners, self, stores };
}

function dispatchFetch(
  worker: ReturnType<typeof createWorker>,
  request: { url: string; method?: string; mode?: string; destination?: string; headers?: Headers },
  waits: Promise<unknown>[] = [],
) {
  let responsePromise: Promise<Response> | undefined;
  worker.listeners.get("fetch")?.({
    request: { method: "GET", destination: "", headers: new Headers(), ...request },
    respondWith(value: Promise<Response>) {
      responsePromise = Promise.resolve(value);
    },
    waitUntil(promise: Promise<unknown>) {
      waits.push(promise);
    },
  } as unknown as WaitEvent);
  return responsePromise;
}

async function dispatchInstall(worker: ReturnType<typeof createWorker>) {
  const waits: Promise<unknown>[] = [];
  await worker.listeners.get("install")?.({
    waitUntil(promise: Promise<unknown>) {
      waits.push(promise);
    },
  });
  await Promise.all(waits);
}

async function dispatchMessage(worker: ReturnType<typeof createWorker>, data: unknown) {
  const waits: Promise<unknown>[] = [];
  await worker.listeners.get("message")?.({
    data,
    waitUntil(promise: Promise<unknown>) {
      waits.push(promise);
    },
  } as unknown as WaitEvent);
  await Promise.all(waits);
}

async function dispatchActivate(worker: ReturnType<typeof createWorker>) {
  const waits: Promise<unknown>[] = [];
  await worker.listeners.get("activate")?.({
    waitUntil(promise: Promise<unknown>) {
      waits.push(promise);
    },
  });
  await Promise.all(waits);
}

describe("PWA service worker policy", () => {
  it("precaches a versioned app cache and only removes old app-owned caches", async () => {
    const worker = createWorker();
    worker.stores.set("unrelated-app-v9", new Map());
    worker.stores.set("tarneeb-cache-v0", new Map());
    worker.stores.set("tarneeb-cache-v1", new Map());
    await dispatchActivate(worker);
    expect(worker.deleted).toEqual(["tarneeb-cache-v0"]);
    expect(worker.caches.delete).toHaveBeenCalledTimes(1);
  });

  it("bypasses dynamic, non-GET, cross-origin, and WebSocket requests", () => {
    const worker = createWorker();
    for (const request of [
      { url: `${origin}/api/health`, mode: "cors" },
      { url: `${origin}/trpc/game`, mode: "cors" },
      { url: `${origin}/ws`, mode: "websocket" },
      { url: `${origin}/rtc`, mode: "cors" },
      { url: `${origin}/assets/app-12345678.js`, method: "POST" },
      { url: "https://cdn.example/app-12345678.js" },
    ]) {
      expect(dispatchFetch(worker, request)).toBeUndefined();
    }
    expect(worker.fetchImplementation).not.toHaveBeenCalled();
  });

  it("uses stale-while-revalidate navigation for instant cached opens and background refresh", async () => {
    const shell = new Response("<html>shell</html>", { headers: { "Content-Type": "text/html" } });
    let resolveNetwork!: (value: Response) => void;
    const pendingNetwork = new Promise<Response>((resolve) => {
      resolveNetwork = resolve;
    });
    const fetchImplementation = vi.fn(() => pendingNetwork);
    const worker = createWorker({ "/index.html": shell }, fetchImplementation as never);
    const waits: Promise<unknown>[] = [];
    const response = await dispatchFetch(worker, { url: `${origin}/settings`, mode: "navigate" }, waits);
    expect(fetchImplementation).toHaveBeenCalledOnce();
    expect(await response?.text()).toBe("<html>shell</html>");
    expect(waits).toHaveLength(1);
    resolveNetwork(new Response("<html>fresh-shell</html>", { status: 200, headers: { "Content-Type": "text/html" } }));
    await Promise.all(waits);
    expect(await (await worker.cache.match("/index.html"))?.text()).toBe("<html>fresh-shell</html>");
  });

  it("serves cached hashed static assets without touching the network", async () => {
    const asset = new Response("cached asset");
    const worker = createWorker({ "/assets/app-12345678.js": asset });
    const response = await dispatchFetch(worker, { url: `${origin}/assets/app-12345678.js` });
    expect(response).toBe(asset);
    expect(worker.fetchImplementation).not.toHaveBeenCalled();
  });

  it("returns uncached 200 static assets immediately without awaiting cache.put and tracks write in waitUntil", async () => {
    let finishPut!: () => void;
    const pendingPut = new Promise<void>((resolve) => {
      finishPut = resolve;
    });
    const fetchImplementation = vi.fn(async () => new Response("bundle-body", { status: 200 }));
    const worker = createWorker({}, fetchImplementation as never, {
      cachePut: () => pendingPut,
    });
    const waits: Promise<unknown>[] = [];
    const response = await dispatchFetch(
      worker,
      { url: `${origin}/_expo/static/js/web/entry-12345678.js` },
      waits,
    );
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe("bundle-body");
    expect(worker.cache.put).toHaveBeenCalledOnce();
    expect(waits).toHaveLength(1);
    finishPut();
    await Promise.all(waits);
  });

  it("does not call skipWaiting unconditionally on install but honors SKIP_WAITING message", async () => {
    const fetchImplementation = vi.fn(async (req: Request) => {
      if (req.url.endsWith("/precache-manifest.json")) {
        return new Response(JSON.stringify({ version: "__TAR_NEEB_CACHE_VERSION__", assets: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("<html>shell</html>", { status: 200 });
    });
    const worker = createWorker({}, fetchImplementation as never);
    await dispatchInstall(worker);
    expect(worker.self.skipWaiting).not.toHaveBeenCalled();

    await dispatchMessage(worker, { type: "SKIP_WAITING" });
    expect(worker.self.skipWaiting).toHaveBeenCalledOnce();
  });

  it("skips heavy optional assets and uses cache default with low priority in background precache", async () => {
    const manifestAssets = [
      "/assets/node_modules/@expo-google-fonts/noto-sans-arabic/400Regular/NotoSansArabic_400Regular.12345678.ttf",
      "/icons/icon-512.png",
      "/icons/maskable-512.png",
      "/assets/assets/sounds/majlis-ambience.12345678.mp3",
      "/workers/tarneeb-training.worker.js",
      "/assets/node_modules/@react-navigation/elements/close-icon@2x.png",
      "/assets/app.12345678.js.map",
      "/assets/assets/fonts/IBMPlexSansArabic_400Regular.12345678.ttf",
    ];
    const requested: Request[] = [];
    const fetchImplementation = vi.fn(async (req: Request) => {
      if (req.url.endsWith("/precache-manifest.json")) {
        return new Response(JSON.stringify({ version: "__TAR_NEEB_CACHE_VERSION__", assets: manifestAssets }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      requested.push(req);
      return new Response("ok", { status: 200 });
    });
    const worker = createWorker({}, fetchImplementation as never);
    await dispatchMessage(worker, { type: "PRECACHE_ASSETS" });
    expect(requested.map((req) => new URL(req.url).pathname)).toEqual([
      "/assets/assets/fonts/IBMPlexSansArabic_400Regular.12345678.ttf",
    ]);
    expect(requested[0].cache).toBe("default");
    expect(source).toContain('priority: "low"');
    expect(source).not.toContain('cache: "reload", credentials: "same-origin", priority: "low"');
  });

  it("skips background precaching when Save-Data is enabled", async () => {
    const fetchImplementation = vi.fn(async () => new Response("ok", { status: 200 }));
    const worker = createWorker({}, fetchImplementation as never, {
      navigator: { connection: { saveData: true } },
    });
    await dispatchMessage(worker, { type: "PRECACHE_ASSETS" });
    expect(fetchImplementation).not.toHaveBeenCalled();
  });

  it("passes uncached audio Range requests straight through without crashing cache.put on 206", async () => {
    const partial = new Response("abcd", {
      status: 206,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Range": "bytes 0-3/10",
        "Accept-Ranges": "bytes",
      },
    });
    const fetchImplementation = vi.fn(async () => partial);
    const worker = createWorker({}, fetchImplementation as never);
    const response = await dispatchFetch(worker, {
      url: `${origin}/assets/assets/sounds/card-place.12345678.mp3`,
      headers: new Headers({ Range: "bytes=0-" }),
    });
    expect(fetchImplementation).toHaveBeenCalledOnce();
    expect(worker.cache.put).not.toHaveBeenCalled();
    expect(response?.status).toBe(206);
    expect(await response?.text()).toBe("abcd");
  });

  it("slices a cached full 200 audio asset into a valid 206 Partial Content response", async () => {
    const fullAudio = new Response("0123456789", {
      status: 200,
      headers: { "Content-Type": "audio/mpeg" },
    });
    const worker = createWorker({ "/assets/assets/sounds/card-place.12345678.mp3": fullAudio });
    const response = await dispatchFetch(worker, {
      url: `${origin}/assets/assets/sounds/card-place.12345678.mp3`,
      headers: new Headers({ Range: "bytes=2-5" }),
    });
    expect(worker.fetchImplementation).not.toHaveBeenCalled();
    expect(response?.status).toBe(206);
    expect(response?.headers.get("Content-Range")).toBe("bytes 2-5/10");
    expect(await response?.text()).toBe("2345");
  });

  it("keeps static background precache separate from shell activation", () => {
    expect(source).toContain("PRECACHE_MANIFEST_URL");
    expect(source).toContain(".then(precacheShell)");
    expect(source).toContain("PRECACHE_ASSETS");
    expect(source).toContain("backgroundPrecache");
  });

  it("atomically precaches critical boot bundles and shell assets during install without heavy assets", async () => {
    const manifestAssets = [
      "/_expo/.routes.json",
      "/_expo/static/css/web-12345678.css",
      "/_expo/static/js/web/entry-12345678.js",
      "/icons/icon-192.png",
      "/manifest.webmanifest",
      "/icons/icon-512.png",
      "/assets/assets/sounds/card-place.12345678.mp3",
      "/assets/assets/fonts/IBMPlexSansArabic_400Regular.12345678.ttf",
    ];
    const requestedPaths: string[] = [];
    const fetchImplementation = vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname;
      requestedPaths.push(path);
      if (path === "/precache-manifest.json") {
        return new Response(JSON.stringify({ version: "__TAR_NEEB_CACHE_VERSION__", assets: manifestAssets }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (path === "/index.html") {
        return new Response(
          '<html><head><link rel="stylesheet" href="/_expo/static/css/web-12345678.css"></head><body><script src="/_expo/static/js/web/entry-12345678.js" defer></script></body></html>',
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      return new Response(`body:${path}`, { status: 200 });
    });
    const worker = createWorker({}, fetchImplementation as never);
    await dispatchInstall(worker);

    const cachedKeys = [...(worker.stores.get("tarneeb-cache-v1")?.keys() ?? [])].map((href) => new URL(href).pathname);
    for (const critical of [
      "/index.html",
      "/_expo/.routes.json",
      "/_expo/static/css/web-12345678.css",
      "/_expo/static/js/web/entry-12345678.js",
      "/icons/icon-192.png",
      "/manifest.webmanifest",
    ]) {
      expect(cachedKeys).toContain(critical);
    }
    expect(requestedPaths).not.toContain("/icons/icon-512.png");
    expect(requestedPaths).not.toContain("/assets/assets/sounds/card-place.12345678.mp3");
    expect(requestedPaths).not.toContain("/assets/assets/fonts/IBMPlexSansArabic_400Regular.12345678.ttf");
  });

  it("rejects install when a critical /_expo/static bundle fails so the previous cache stays intact", async () => {
    const fetchImplementation = vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname;
      if (path === "/precache-manifest.json") {
        return new Response(
          JSON.stringify({ version: "__TAR_NEEB_CACHE_VERSION__", assets: ["/_expo/static/js/web/entry-99999999.js"] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (path === "/index.html") {
        return new Response(
          '<html><body><script src="/_expo/static/js/web/entry-99999999.js" defer></script></body></html>',
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      return new Response("not found", { status: 404 });
    });
    const worker = createWorker({}, fetchImplementation as never);
    await expect(dispatchInstall(worker)).rejects.toThrow("Unable to precache critical bundle");
  });

  it("serves non-hashed icons, manifest, routes, and core JS offline after a cold worker wake", async () => {
    const icon = new Response("icon-bytes", { status: 200 });
    const manifest = new Response('{"name":"طرنيب"}', { status: 200 });
    const routes = new Response('{"routes":[]}', { status: 200 });
    const entry = new Response("console.log('entry');", { status: 200 });
    const worker = createWorker({
      "/icons/icon-192.png": icon,
      "/manifest.webmanifest": manifest,
      "/_expo/.routes.json": routes,
      "/_expo/static/js/web/entry-12345678.js": entry,
    });

    expect(await dispatchFetch(worker, { url: `${origin}/icons/icon-192.png` })).toBe(icon);
    expect(await dispatchFetch(worker, { url: `${origin}/manifest.webmanifest` })).toBe(manifest);
    expect(await dispatchFetch(worker, { url: `${origin}/_expo/.routes.json` })).toBe(routes);
    expect(await dispatchFetch(worker, { url: `${origin}/_expo/static/js/web/entry-12345678.js` })).toBe(entry);
    expect(worker.fetchImplementation).not.toHaveBeenCalled();
  });

  it("bypasses /sw.js and /precache-manifest.json so updates always check the network", () => {
    const worker = createWorker();
    expect(dispatchFetch(worker, { url: `${origin}/sw.js` })).toBeUndefined();
    expect(dispatchFetch(worker, { url: `${origin}/precache-manifest.json` })).toBeUndefined();
    expect(worker.fetchImplementation).not.toHaveBeenCalled();
  });

  it("allows forced PRECACHE_ASSETS even with Save-Data and reports status via GET_PRECACHE_STATUS", async () => {
    const manifestAssets = [
      "/assets/assets/fonts/IBMPlexSansArabic_400Regular.12345678.woff2",
      "/assets/assets/sounds/card-place.12345678.mp3",
      "/icons/icon-512.png",
    ];
    const fetchImplementation = vi.fn(async (req: Request) => {
      if (req.url.endsWith("/precache-manifest.json")) {
        return new Response(JSON.stringify({ version: "__TAR_NEEB_CACHE_VERSION__", assets: manifestAssets }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("asset-ok", { status: 200 });
    });
    const worker = createWorker({}, fetchImplementation as never, {
      navigator: { connection: { saveData: true } },
    });
    const broadcastMessages: unknown[] = [];
    (worker.self.clients as unknown as { matchAll: () => Promise<{ postMessage: (msg: unknown) => void }[]> }).matchAll =
      vi.fn(async () => [{ postMessage: (msg: unknown) => broadcastMessages.push(msg) }]);

    // Default idle precache respects Save-Data and does not fetch
    await dispatchMessage(worker, { type: "PRECACHE_ASSETS" });
    expect(fetchImplementation).not.toHaveBeenCalled();

    // Explicit forced precache (on install or Settings button) runs and completes
    await dispatchMessage(worker, { type: "PRECACHE_ASSETS", force: true });
    expect(broadcastMessages.some((m) => (m as { status?: string }).status === "ready")).toBe(true);

    // GET_PRECACHE_STATUS replies via port with exact cached/total count (excluding deferred icon-512)
    const reply = vi.fn();
    const waits: Promise<unknown>[] = [];
    await worker.listeners.get("message")?.({
      data: { type: "GET_PRECACHE_STATUS" },
      ports: [{ postMessage: reply }],
      waitUntil(promise: Promise<unknown>) {
        waits.push(promise);
      },
    } as unknown as WaitEvent);
    await Promise.all(waits);
    expect(reply).toHaveBeenCalledWith({ status: "ready", cached: 2, total: 2 });
  });

  it("eagerly caches lightweight tab route JS chunks during install while tolerating secondary tab chunk failures", async () => {
    const manifestAssets = [
      "/_expo/static/js/web/entry-12345678.js",
      "/_expo/static/js/web/stats-abcdef12.js",
      "/_expo/static/js/web/rules-abcdef12.js",
      "/_expo/static/js/web/settings-abcdef12.js",
      "/_expo/static/js/web/account-abcdef12.js",
      "/assets/assets/sounds/card-place.12345678.mp3",
    ];
    const fetchImplementation = vi.fn(async (req: Request) => {
      const path = new URL(req.url).pathname;
      if (path === "/precache-manifest.json") {
        return new Response(JSON.stringify({ version: "__TAR_NEEB_CACHE_VERSION__", assets: manifestAssets }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (path === "/index.html") {
        return new Response('<html><body><script src="/_expo/static/js/web/entry-12345678.js" defer></script></body></html>', {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      }
      if (path.includes("account-abcdef12.js")) {
        return new Response("temporary error", { status: 503 });
      }
      return new Response(`body:${path}`, { status: 200 });
    });
    const worker = createWorker({}, fetchImplementation as never);
    await dispatchInstall(worker);

    const cachedKeys = [...(worker.stores.get("tarneeb-cache-v1")?.keys() ?? [])].map((href) => new URL(href).pathname);
    expect(cachedKeys).toContain("/_expo/static/js/web/entry-12345678.js");
    expect(cachedKeys).toContain("/_expo/static/js/web/stats-abcdef12.js");
    expect(cachedKeys).toContain("/_expo/static/js/web/rules-abcdef12.js");
    expect(cachedKeys).toContain("/_expo/static/js/web/settings-abcdef12.js");
    expect(cachedKeys).not.toContain("/_expo/static/js/web/account-abcdef12.js");
    expect(cachedKeys).not.toContain("/assets/assets/sounds/card-place.12345678.mp3");
  });
});
