import express from "express";
import { createServer, request as httpRequest, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocket } from "ws";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as envModule from "../server/_core/env";
import * as sdkModule from "../server/_core/sdk";
import * as storageProxyModule from "../server/_core/storageProxy";
import { MatchManager } from "../server/game/match-manager";
import { RoomManager } from "../server/game/room-manager";
import { WsTransport } from "../server/game/ws-transport";

const servers: Server[] = [];
const transports: WsTransport[] = [];
const sockets: WebSocket[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const ws of sockets.splice(0)) {
    try {
      ws.terminate();
    } catch {
      // safe cleanup
    }
  }
  for (const transport of transports.splice(0)) {
    transport.destroy();
  }
  for (const server of servers.splice(0)) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

async function startHttpServer(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  return (server.address() as AddressInfo).port;
}

function connectWs(port: number, headers?: Record<string, string>): Promise<{ ws: WebSocket; log: Array<Record<string, unknown>> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
    const log: Array<Record<string, unknown>> = [];
    const timer = setTimeout(() => reject(new Error("ws connect timeout")), 2_000);
    ws.on("message", (data) => {
      try {
        log.push(JSON.parse(data.toString()) as Record<string, unknown>);
      } catch {
        // ignore non-JSON
      }
    });
    ws.once("open", () => {
      clearTimeout(timer);
      sockets.push(ws);
      resolve({ ws, log });
    });
    ws.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function waitForLog(
  log: Array<Record<string, unknown>>,
  predicate: (entry: Record<string, unknown>) => boolean,
  timeoutMs = 2_000,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const match = log.find(predicate);
    if (match) return match;
    if (Date.now() > deadline) throw new Error("timeout waiting for ws message");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function rawHttpGet(port: number, rawPath: string): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: "127.0.0.1", port, path: rawPath, method: "GET" },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function fakeReq(remoteAddress: string | undefined, xff?: string | string[]): IncomingMessage {
  return {
    socket: { remoteAddress },
    headers: xff !== undefined ? { "x-forwarded-for": xff } : {},
  } as unknown as IncomingMessage;
}

describe("client-ip resolution and WsTransport proxy trust", () => {
  it("ignores X-Forwarded-For when trustedProxyCidrs is empty and strips ::ffff: prefix", async () => {
    const { resolveClientIp } = await import("../server/_core/client-ip");
    expect(resolveClientIp(fakeReq("::ffff:198.51.100.5", "1.2.3.4"), [])).toBe("198.51.100.5");
  });

  it("ignores X-Forwarded-For when remote peer is not in trustedProxyCidrs", async () => {
    const { resolveClientIp } = await import("../server/_core/client-ip");
    expect(resolveClientIp(fakeReq("203.0.113.9", "198.51.100.42"), ["172.20.0.0/16"])).toBe("203.0.113.9");
  });

  it("resolves real client IP right-to-left for trusted IPv4-mapped and IPv6 proxies", async () => {
    const { resolveClientIp } = await import("../server/_core/client-ip");
    expect(resolveClientIp(fakeReq("::ffff:172.20.0.1", "198.51.100.20"), ["172.20.0.0/16"])).toBe("198.51.100.20");
    expect(resolveClientIp(fakeReq("::1", "2001:db8::10"), ["::1/128"])).toBe("2001:db8::10");
  });

  it("defeats left-side X-Forwarded-For spoofing and walks multiple trusted hops", async () => {
    const { resolveClientIp } = await import("../server/_core/client-ip");
    expect(resolveClientIp(fakeReq("172.20.0.1", "9.9.9.9, 198.51.100.20"), ["172.20.0.1/32"])).toBe("198.51.100.20");
    expect(
      resolveClientIp(
        fakeReq("172.20.0.1", "9.9.9.9, 198.51.100.20, 10.0.0.5"),
        ["10.0.0.0/8", "172.20.0.1/32"],
      ),
    ).toBe("198.51.100.20");
  });

  it("falls back safely to remoteAddress on malformed X-Forwarded-For entries", async () => {
    const { resolveClientIp } = await import("../server/_core/client-ip");
    expect(resolveClientIp(fakeReq("172.20.0.1", "not-an-ip"), ["172.20.0.1/32"])).toBe("172.20.0.1");
    expect(resolveClientIp(fakeReq("172.20.0.1", "198.51.100.20, bad-hop"), ["172.20.0.1/32"])).toBe("172.20.0.1");
  });

  it("isolates IP rate-limit buckets behind a trusted proxy in WsTransport", async () => {
    const server = createServer();
    const port = await startHttpServer(server);
    const transport = new WsTransport(server, new RoomManager(), new MatchManager(), "/ws", {
      windowMs: 60_000,
      trustedProxyCidrs: ["127.0.0.1/32"],
    } as ConstructorParameters<typeof WsTransport>[4]);
    transports.push(transport);

    // Flood 101 pings across 4 sockets sharing X-Forwarded-For: 198.51.100.10
    const floodClients = await Promise.all([
      connectWs(port, { "x-forwarded-for": "198.51.100.10" }),
      connectWs(port, { "x-forwarded-for": "198.51.100.10" }),
      connectWs(port, { "x-forwarded-for": "198.51.100.10" }),
      connectWs(port, { "x-forwarded-for": "198.51.100.10" }),
    ]);

    for (let i = 0; i < 101; i += 1) {
      const client = floodClients[i % floodClients.length];
      client.ws.send(JSON.stringify({ type: "ping", timestamp: i }));
    }

    const deadline = Date.now() + 2_000;
    let limited: Record<string, unknown> | undefined;
    while (!limited && Date.now() <= deadline) {
      for (const client of floodClients) {
        const hit = client.log.find((m) => m.type === "error" && m.code === "RATE_LIMITED");
        if (hit) {
          limited = hit;
          break;
        }
      }
      if (!limited) await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(limited?.code).toBe("RATE_LIMITED");

    // Different real client IP behind the same proxy must NOT be blocked
    const otherClient = await connectWs(port, { "x-forwarded-for": "198.51.100.20" });
    otherClient.ws.send(JSON.stringify({ type: "ping", timestamp: 999 }));
    const pong = await waitForLog(otherClient.log, (m) => m.type === "pong" && m.timestamp === 999);
    expect(pong).toMatchObject({ type: "pong", timestamp: 999 });
  });

  it("does not allow spoofing X-Forwarded-For to bypass IP rate limit when trustedProxyCidrs is empty", async () => {
    const server = createServer();
    const port = await startHttpServer(server);
    const transport = new WsTransport(server, new RoomManager(), new MatchManager(), "/ws", {
      windowMs: 60_000,
      trustedProxyCidrs: [],
    } as ConstructorParameters<typeof WsTransport>[4]);
    transports.push(transport);

    const clients = await Promise.all([
      connectWs(port, { "x-forwarded-for": "198.51.100.1" }),
      connectWs(port, { "x-forwarded-for": "198.51.100.2" }),
      connectWs(port, { "x-forwarded-for": "198.51.100.3" }),
      connectWs(port, { "x-forwarded-for": "198.51.100.4" }),
    ]);

    for (let i = 0; i < 100; i += 1) {
      clients[i % clients.length].ws.send(JSON.stringify({ type: "ping", timestamp: i }));
    }
    await Promise.all(clients.map((c) => waitForLog(c.log, () => c.log.length >= 25)));

    const fifth = await connectWs(port, { "x-forwarded-for": "198.51.100.5" });
    fifth.ws.send(JSON.stringify({ type: "ping", timestamp: 1000 }));
    const limited = await waitForLog(fifth.log, (m) => m.type === "error" && m.code === "RATE_LIMITED");
    expect(limited.code).toBe("RATE_LIMITED");
  });
});

describe("JWT_SECRET validation in env and SDKServer", () => {
  const strongSecret = "a".repeat(32);

  it("rejects signSession with empty, whitespace, or short secret", async () => {
    const SDKServer = (sdkModule as Record<string, unknown>).SDKServer as
      | (new (client?: undefined, getCookieSecret?: () => string) => typeof sdkModule.sdk)
      | undefined;
    expect(SDKServer).toBeDefined();

    for (const weak of ["", "   ", "too-short-secret"]) {
      const instance = new SDKServer!(undefined, () => weak);
      await expect(
        instance.signSession({ openId: "u1", appId: "tarneeb", name: "Ali" }),
      ).rejects.toThrow(/JWT_SECRET/);
    }
  });

  it("returns null from verifySession when secret is empty or shorter than 32 bytes", async () => {
    const SDKServer = (sdkModule as Record<string, unknown>).SDKServer as
      | (new (client?: undefined, getCookieSecret?: () => string) => typeof sdkModule.sdk)
      | undefined;
    expect(SDKServer).toBeDefined();

    const signer = new SDKServer!(undefined, () => strongSecret);
    const token = await signer.signSession({ openId: "u1", appId: "tarneeb", name: "Ali" });

    for (const weak of ["", "   ", "short"]) {
      const verifier = new SDKServer!(undefined, () => weak);
      await expect(verifier.verifySession(token)).resolves.toBeNull();
    }
  });

  it("signs and verifies a valid session when secret is at least 32 bytes", async () => {
    const SDKServer = (sdkModule as Record<string, unknown>).SDKServer as
      | (new (client?: undefined, getCookieSecret?: () => string) => typeof sdkModule.sdk)
      | undefined;
    expect(SDKServer).toBeDefined();

    const instance = new SDKServer!(undefined, () => strongSecret);
    const token = await instance.signSession({ openId: "u1", appId: "tarneeb", name: "Ali" });
    await expect(instance.verifySession(token)).resolves.toEqual({
      openId: "u1",
      appId: "tarneeb",
      name: "Ali",
      tv: 1,
    });
  });

  it("assertServerSecurityConfig enforces JWT_SECRET when OAuth or a secret is configured", () => {
    const assertServerSecurityConfig = (envModule as Record<string, unknown>).assertServerSecurityConfig as
      | ((env: Partial<typeof envModule.ENV>) => void)
      | undefined;
    expect(assertServerSecurityConfig).toBeDefined();

    const baseEnv = { ...envModule.ENV, oAuthServerUrl: "", cookieSecret: "" };
    expect(() => assertServerSecurityConfig!(baseEnv)).not.toThrow();
    expect(() => assertServerSecurityConfig!({ ...baseEnv, oAuthServerUrl: "https://oauth.example", cookieSecret: "" })).toThrow(/JWT_SECRET/);
    expect(() => assertServerSecurityConfig!({ ...baseEnv, oAuthServerUrl: "https://oauth.example", cookieSecret: "short" })).toThrow(/JWT_SECRET/);
    expect(() => assertServerSecurityConfig!({ ...baseEnv, cookieSecret: "short" })).toThrow(/JWT_SECRET/);
    expect(() => assertServerSecurityConfig!({ ...baseEnv, oAuthServerUrl: "https://oauth.example", cookieSecret: strongSecret })).not.toThrow();
  });
});

describe("storageProxy authentication, key sanitization, and redirect checks", () => {
  async function createStorageApp(options: {
    authenticated?: boolean;
    forgeUrl?: string;
    forgeKey?: string;
    fetchImpl?: typeof fetch;
  }) {
    const fetchMock = options.fetchImpl ?? vi.fn<typeof fetch>();
    const app = express();
    (storageProxyModule.registerStorageProxy as (
      app: express.Express,
      opts?: Record<string, unknown>,
    ) => void)(app, {
      authenticate: async () => {
        if (options.authenticated === false) throw new Error("unauthenticated");
        return { id: 1 };
      },
      getForgeConfig: () => ({
        url: options.forgeUrl ?? "https://forge.example.com",
        key: options.forgeKey ?? "test-forge-key",
      }),
      fetchImpl: fetchMock,
    });
    const server = createServer(app);
    const port = await startHttpServer(server);
    return { port, fetchMock };
  }

  it("rejects unauthenticated requests with 401 without calling Forge", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const { port } = await createStorageApp({ authenticated: false, fetchImpl });

    const res = await rawHttpGet(port, "/manus-storage/avatars/user_1234.png");
    expect(res.status).toBe(401);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    "../secret",
    "a/..",
    "a/%2e%2e/b",
    "a/%252e%252e/b",
    "a\\b",
    "bad%20key",
    `a/${"x".repeat(260)}`,
  ])("rejects invalid or traversal storage key %s with 400 without calling Forge", async (badKey) => {
    const fetchImpl = vi.fn<typeof fetch>();
    const { port } = await createStorageApp({ authenticated: true, fetchImpl });

    const res = await rawHttpGet(port, `/manus-storage/${badKey}`);
    expect(res.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sanitizeStorageKey rejects literal whitespace", () => {
    expect(storageProxyModule.sanitizeStorageKey("bad key")).toBeNull();
  });

  it("returns 503 when Forge storage configuration is missing", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const { port } = await createStorageApp({ authenticated: true, forgeUrl: "", forgeKey: "", fetchImpl });

    const res = await rawHttpGet(port, "/manus-storage/avatars/user_1234.png");
    expect(res.status).toBe(503);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    "http://insecure.example/x",
    "javascript:alert(1)",
    "https://user:pass@host/x",
  ])("rejects unsafe redirect URL %s from Forge with 502", async (unsafeUrl) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ url: unsafeUrl }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const { port } = await createStorageApp({ authenticated: true, fetchImpl });

    const res = await rawHttpGet(port, "/manus-storage/avatars/user_1234.png");
    expect(res.status).toBe(502);
  });

  it("redirects 307 with no-store for authenticated valid key and safe HTTPS URL", async () => {
    const signedUrl = "https://cdn.example.com/signed";
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ url: signedUrl }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const { port } = await createStorageApp({ authenticated: true, fetchImpl });

    const res = await rawHttpGet(port, "/manus-storage/avatars/user_1234.png");
    expect(res.status).toBe(307);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers.location).toBe(signedUrl);
  });
});
