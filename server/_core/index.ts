import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { RoomManager } from "../game/room-manager";
import { MatchManager } from "../game/match-manager";
import { WsTransport } from "../game/ws-transport";
import { createRtcRoomRegistration, RtcSignalingServer, RTC_SIGNALING_PATH } from "../game/rtc-signaling-server";
import { createLanRoomRegistration, LanRoomGateway, lanRoomStore } from "../game/lan-room-gateway";
import { ShortCodeDirectory } from "../game/short-code-directory";
import { createHttpRateLimiter } from "../game/http-rate-limit";
import { handleResolveByCode } from "../game/short-code-http";
import { sdk } from "./sdk";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

// Singleton managers (shared across all connections)
const roomManager = new RoomManager();
const matchManager = new MatchManager();
/** دليل رموز الدعوة القصيرة لغرف WSS-LAN (TTL يطابق الغرف نفسها). */
const lanShortCodes = new ShortCodeDirectory();
const lanCodeResolveAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });
/** دليل رموز غرف RTC + حدود صارمة (الإصدار بلا دخول — حد إنشاء أشد). */
const rtcShortCodes = new ShortCodeDirectory();
const rtcCodeResolveAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });
const rtcRoomCreateAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });

async function startServer() {
  const app = express();
  app.set("trust proxy", true);
  const server = createServer(app);

  const _wsTransport = new WsTransport(server, roomManager, matchManager, "/ws");
  const _rtcSignalingServer = new RtcSignalingServer(server);
  const _lanRoomGateway = new LanRoomGateway(server, { store: lanRoomStore });

  // Enable CORS for all routes - reflect the request origin to support credentials
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.header("Access-Control-Allow-Origin", origin);
    }
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.header(
      "Access-Control-Allow-Headers",
      "Origin, X-Requested-With, Content-Type, Accept, Authorization",
    );
    res.header("Access-Control-Allow-Credentials", "true");

    // Handle preflight requests
    if (req.method === "OPTIONS") {
      res.sendStatus(200);
      return;
    }
    next();
  });

  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  registerStorageProxy(app);
  registerOAuthRoutes(app);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.post("/api/lan/rooms", async (req, res) => {
    try {
      await sdk.authenticateRequest(req);
    } catch {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const forwardedProto = req.header("x-forwarded-proto")?.split(",")[0]?.trim();
    const protocol = forwardedProto === "https" || req.protocol === "https" ? "https" : null;
    const forwardedHost = req.header("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || req.get("host");
    if (!protocol || !host) {
      res.status(400).json({ error: "A trusted HTTPS host is required" });
      return;
    }
    let gatewayUrl: string;
    try {
      const parsed = new URL(`wss://${host}/ws/lan/v2`);
      if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/ws/lan/v2") throw new Error("invalid host");
      gatewayUrl = parsed.toString();
    } catch {
      res.status(400).json({ error: "A trusted HTTPS host is required" });
      return;
    }
    try {
      res.json(createLanRoomRegistration(lanRoomStore, { gatewayUrl, shortCodes: lanShortCodes }));
    } catch {
      res.status(503).json({ error: "LAN room gateway is unavailable" });
    }
  });

  app.get("/api/lan/rooms/by-code/:code", (req, res) => {
    const result = handleResolveByCode(
      lanShortCodes,
      lanCodeResolveAllowed,
      req.params.code,
      req.ip ?? "unknown",
      (roomId) => lanRoomStore.has(roomId),
    );
    if (result.status === 429) res.setHeader("Retry-After", String(result.retryAfter ?? 60));
    res.status(result.status).json(result.body);
  });

  app.post("/api/rtc/rooms", (req, res) => {
    if (!rtcRoomCreateAllowed(req.ip ?? "unknown")) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "Too many requests" });
      return;
    }
    const forwardedProto = req.header("x-forwarded-proto")?.split(",")[0]?.trim();
    const protocol = forwardedProto === "https" || req.protocol === "https" ? "https" : null;
    const forwardedHost = req.header("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || req.get("host");
    if (!protocol || !host) {
      res.status(400).json({ error: "A trusted HTTPS host is required" });
      return;
    }
    let signalingUrl: string;
    try {
      const parsed = new URL(`wss://${host}${RTC_SIGNALING_PATH}`);
      if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== RTC_SIGNALING_PATH) throw new Error("invalid host");
      signalingUrl = parsed.toString();
    } catch {
      res.status(400).json({ error: "A trusted HTTPS host is required" });
      return;
    }
    try {
      res.json(createRtcRoomRegistration({ signalingUrl, directory: rtcShortCodes }));
    } catch {
      res.status(503).json({ error: "RTC signaling is unavailable" });
    }
  });

  app.get("/api/rtc/rooms/by-code/:code", (req, res) => {
    // بلا فحص حياة: غرف RTC تُنشأ ضمنيًا عند انضمام المضيف عبر WS، فأي
    // فحص هنا سيفشل قبل اتصاله دائمًا. رمز ميت يحل لواصف ميت ويفشل
    // الانضمام مغلقًا (ROOM_NOT_FOUND/HOST_REQUIRED) — بحد TTL نفسه.
    const result = handleResolveByCode(rtcShortCodes, rtcCodeResolveAllowed, req.params.code, req.ip ?? "unknown");
    if (result.status === 429) res.setHeader("Retry-After", String(result.retryAfter ?? 60));
    res.status(result.status).json(result.body);
  });

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`[api] server listening on port ${port}`);
    console.log(`[ws]  WebSocket endpoint: ws://localhost:${port}/ws`);
     console.log(`[rtc] WebRTC signaling endpoint: ws://localhost:${port}${RTC_SIGNALING_PATH}`);
     console.log(`[lan] WSS room gateway endpoint: wss://localhost:${port}/ws/lan/v2`);
  });
}

startServer().catch(console.error);
