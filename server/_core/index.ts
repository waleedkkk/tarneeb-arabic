import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerLocalAuthRoutes } from "./local-auth";
import { registerStorageProxy } from "./storageProxy";
import { registerMediaRoutes } from "../media-storage";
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
import { countActiveRooms } from "../admin-db";
import { isRoomLimitReached } from "../game/active-rooms";
import { registerLiveRoomInfrastructure } from "../game/room-registry";
import { sdk } from "./sdk";
import { createCorsMiddleware, parseCorsAllowedOrigins } from "./cors";
import { assertServerSecurityConfig, ENV } from "./env";
import { buildPublicWssUrl } from "./public-url";
import { getGameAdminConfig } from "../admin-db";
import { DEFAULT_GAME_ADMIN_CONFIG } from "../../shared/game-admin-config";
import { SimulatedPlayerPool } from "../game/simulated-player-pool";
import { LobbySimulator } from "../game/lobby-simulator";
import { ServerMatchRunner } from "../game/server-match-runner";
import { LOBBY_WS_PATH, LobbyWsServer, registerLobbyHttpRoutes } from "../game/lobby-ws";
import { getPlayerProfile, getPlayerProgress, pingDatabase } from "../db";
import { levelFromXp } from "../../lib/tarneeb/progression/xp";
import { PLAYER_TITLE_DEFS } from "../../lib/tarneeb/player-titles";
import { ServerRoomChatCoordinator } from "../game/server-room-chat";
import { serverChatSemanticClassifier } from "../chat-semantic-classifier";
import { recordOnlineMatchElo } from "../seasons-db";
import { GameSession } from "../../lib/tarneeb/game-session";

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
/**
 * دليل رموز الدعوة القصيرة لغرف WSS-LAN — يُعاد إنشاؤه عند الإقلاع بعمر
 * من إعداد الإدارة (limits.shortCodeTtlMinutes، الدفعة 3).
 */
let lanShortCodes = new ShortCodeDirectory();
const lanCodeResolveAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });
/** دليل رموز غرف RTC + حدود صارمة (الإصدار بلا دخول — حد إنشاء أشد). */
let rtcShortCodes = new ShortCodeDirectory();
const rtcCodeResolveAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });
const rtcRoomCreateAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });

async function startServer() {
  assertServerSecurityConfig(ENV);
  const app = express();
  const trustedProxyCidrs = ENV.trustedProxyCidrs.split(",").map((value: string) => value.trim()).filter(Boolean);
  app.set("trust proxy", trustedProxyCidrs.length > 0 ? trustedProxyCidrs : false);
  const server = createServer(app);

  const adminConfigAtStartup = await getGameAdminConfig();
  let liveLobbyConfig = adminConfigAtStartup;
  const playerPool = new SimulatedPlayerPool();
  const resolveVerifiedWsUser = async (req: import("http").IncomingMessage) => {
    try {
      const user = await sdk.authenticateRequest(req as express.Request);
      if (!user) return null;
      const [profile, progress] = await Promise.all([
        getPlayerProfile(user.id).catch(() => undefined),
        getPlayerProgress(user.id).catch(() => undefined),
      ]);
      const resolvedTitleLabel = profile?.titleKey
        ? PLAYER_TITLE_DEFS.find((t) => t.key === profile.titleKey)?.label
        : undefined;
      return {
        id: `u_${user.id}`,
        name: profile?.name?.trim() || user.name?.trim() || "لاعب",
        ...(profile?.avatarKey ? { avatarKey: profile.avatarKey } : {}),
        ...(progress ? { level: levelFromXp(progress.totalXp).level } : {}),
        ...(resolvedTitleLabel ? { title: resolvedTitleLabel } : {}),
        chatMutedUntil: user.chatMutedUntil ?? null,
        chatMuteReason: user.chatMuteReason ?? null,
      };
    } catch {
      return null;
    }
  };
  const chatCoordinator = new ServerRoomChatCoordinator({
    getBlockedWords: () => liveLobbyConfig.moderation.blockedWords,
    semanticClassifier: serverChatSemanticClassifier,
    getSemanticConfig: () => liveLobbyConfig.content.chatLexicon,
  });
  let wsTransportRef: WsTransport | null = null;
  const matchRunner = new ServerMatchRunner({
    createSession: (roomId, prevSession) =>
      new GameSession({
        matchId: `match-${roomId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        roomId,
        targetScore: prevSession.targetScore,
        ruleset: prevSession.ruleset,
        turnTimerSeconds: prevSession.turnTimerSeconds,
        onStateChange: (state) => {
          if (wsTransportRef) {
            wsTransportRef.notifyLobbyStateChange(roomId, state);
          } else {
            matchRunner.onStateChange(roomId, state);
          }
        },
      }),
    onSessionReplaced: (roomId, newSession) => {
      matchManager.replaceSession(roomId, newSession);
    },
    onIdleCleanup: (roomId) => {
      wsTransportRef?.cleanupRoomChat(roomId);
      const closingRoom = roomManager.getRoom(roomId);
      if (closingRoom?.mode === "lobby") {
        for (const seat of [0, 1, 2, 3] as const) {
          const member = closingRoom.seats[seat];
          if (member && member.isVirtual && member.playerId) {
            playerPool.release(member.playerId);
          }
        }
      }
      matchManager.endMatch(roomId);
      roomManager.closeRoom(roomId);
      lobbyWsRef?.broadcastSnapshot();
    },
  });
  let lobbyWsRef: LobbyWsServer | null = null;
  const wsTransport = new WsTransport(server, roomManager, matchManager, "/ws", {
    trustedProxyCidrs,
    matchRunner,
    authenticateUpgrade: resolveVerifiedWsUser,
    getBotChatEnabled: () => liveLobbyConfig.lobbySimulation.botChatEnabled,
    getBlockedWords: () => liveLobbyConfig.moderation.blockedWords,
    getLobbyGates: () => ({
      livingLobbyEnabled: liveLobbyConfig.features.livingLobbyEnabled,
      allowGuestLobby: liveLobbyConfig.lobbySimulation.allowGuestLobby,
    }),
    chatCoordinator,
    onRoomUpdated: () => lobbyWsRef?.broadcastSnapshot(),
    onBotReleased: (ids) => ids.forEach((id) => playerPool.release(id)),
    onOnlineMatchCompleted: (event) => recordOnlineMatchElo(event),
    acquireBotForSeat: (room) => {
      const usedAvatars = new Set<string>();
      for (const seat of [0, 1, 2, 3] as const) {
        const avatarKey = room.seats[seat]?.avatarKey;
        if (avatarKey) usedAvatars.add(avatarKey);
      }
      return playerPool.acquire({ excludeAvatarKeys: usedAvatars, avoidActiveAvatars: true });
    },
  });
  wsTransportRef = wsTransport;
  const lobbySimulator = new LobbySimulator({
    roomManager,
    playerPool,
    config: adminConfigAtStartup.lobbySimulation,
    onAutoStart: (room) => {
      wsTransport.startLobbyMatch(room.roomId);
    },
    onRoomStateChanged: (roomId) => {
      wsTransport.notifyRoomState(roomId);
    },
    hasPendingInvites: (roomId) => lobbyWsRef?.hasPendingInvites(roomId) ?? false,
    getLiveMatchProgress: (roomId) => {
      const state = matchManager.getSession(roomId)?.state;
      return state && state.phase !== "home"
        ? { round: state.round, scores: [state.scores[0], state.scores[1]] }
        : null;
    },
  });
  const lobbyWs = new LobbyWsServer(server, {
    roomManager,
    lobbySimulator,
    playerPool,
    path: LOBBY_WS_PATH,
    trustedProxyCidrs,
    authenticateUpgrade: resolveVerifiedWsUser,
    getBotInviteAcceptRatePct: () => liveLobbyConfig.lobbySimulation.botInviteAcceptRatePct,
    getLobbyGates: () => ({
      livingLobbyEnabled: liveLobbyConfig.features.livingLobbyEnabled,
      allowGuestLobby: liveLobbyConfig.lobbySimulation.allowGuestLobby,
    }),
    onRoomStateChanged: (roomId) => wsTransportRef?.notifyRoomState(roomId),
    onBotJoinedGreeting: (event) => {
      wsTransportRef?.sendBotGreeting(event.roomId, event.seat, event.botName, event.greeting);
    },
  });
  lobbyWsRef = lobbyWs;
  if (adminConfigAtStartup.features.livingLobbyEnabled) {
    lobbySimulator.start();
  }
  const rtcSignalingServer = new RtcSignalingServer(server);
  const _lanRoomGateway = new LanRoomGateway(server, { store: lanRoomStore });

  // البنية الحية للغرف (الدفعة 3): يسجَّل مديرو الغرف والبوابات هنا
  // فتصل إليهم دوال الإدارة (سرد/إغلاق/عدّ) دون استيراد دائري.
  // عمر رموز الدعوة القصيرة يُقرأ من إعداد الإدارة (fail-open للافتراضي
  // 30 دقيقة عند غياب قاعدة البيانات).
  const shortCodeTtlMs = adminConfigAtStartup.limits.shortCodeTtlMinutes * 60_000;
  lanShortCodes = new ShortCodeDirectory({ ttlMs: shortCodeTtlMs });
  rtcShortCodes = new ShortCodeDirectory({ ttlMs: shortCodeTtlMs });
  registerLiveRoomInfrastructure({
    roomManager,
    rtcServer: rtcSignalingServer,
    lanShortCodes,
    rtcShortCodes,
    lobbySimulator,
    onLobbyConfigUpdated: (next) => {
      liveLobbyConfig = next;
    },
    getOnlineUserIds: () => lobbyWs.getConnectedUserIds(),
  });

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.use(createCorsMiddleware(parseCorsAllowedOrigins(ENV.corsAllowedOrigins)));

  app.use("/api/admin/media/upload", express.json({ limit: "20mb" }));
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "2mb", extended: true }));

  registerStorageProxy(app);
  registerMediaRoutes(app);
  registerOAuthRoutes(app);
  registerLocalAuthRoutes(app);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.get("/api/ready", async (_req, res) => {
    const dbOk = await pingDatabase();
    res.status(dbOk ? 200 : 503).json({
      ok: dbOk,
      db: dbOk ? "ok" : "unavailable",
      timestamp: Date.now(),
    });
  });

  app.get("/api/boot-theme.js", async (_req, res) => {
    let cfg = DEFAULT_GAME_ADMIN_CONFIG;
    try {
      cfg = await getGameAdminConfig();
    } catch {
      // Fall back safely to default config when DB is temporarily unavailable.
    }
    const payload = {
      defaultAppTheme: cfg.defaults.appTheme,
      allowPlayerSwitch: cfg.ui.appThemePolicy.allowPlayerSwitch,
      enabledThemes: cfg.ui.appThemePolicy.enabledThemes,
    };
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res
      .status(200)
      .send(
        `window.__TAR_NEEB_SERVER_THEME__=${JSON.stringify(payload)};if(typeof window.__TAR_NEEB_APPLY_BOOT_THEME__==="function"){window.__TAR_NEEB_APPLY_BOOT_THEME__(window.__TAR_NEEB_SERVER_THEME__);}`,
      );
  });

  app.post("/api/lan/rooms", async (req, res) => {
    try {
      await sdk.authenticateRequest(req);
    } catch {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
    const adminConfig = await getGameAdminConfig();
    if (!adminConfig.features.networkRoomsEnabled) {
      res.status(503).json({ error: "تم إيقاف الغرف الشبكية مؤقتًا من لوحة الإدارة." });
      return;
    }
    if (isRoomLimitReached(countActiveRooms(), adminConfig.limits.maxConcurrentRooms)) {
      res.status(503).json({ error: "بلغت الغرف النشطة الحد الأقصى حاليًا، حاول بعد قليل." });
      return;
    }
    const gatewayUrl = buildPublicWssUrl(ENV.publicServerUrl, "/ws/lan/v2");
    if (!gatewayUrl) {
      res.status(503).json({ error: "Public HTTPS server URL is not configured" });
      return;
    }
    try {
      res.json(createLanRoomRegistration(lanRoomStore, {
        gatewayUrl,
        shortCodes: lanShortCodes,
        shortCodeTtlMs: adminConfig.limits.shortCodeTtlMinutes * 60_000,
      }));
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

  app.post("/api/rtc/rooms", async (req, res) => {
    if (!rtcRoomCreateAllowed(req.ip ?? "unknown")) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "Too many requests" });
      return;
    }
    const adminConfig = await getGameAdminConfig();
    if (!adminConfig.features.networkRoomsEnabled) {
      res.status(503).json({ error: "تم إيقاف الغرف الشبكية مؤقتًا من لوحة الإدارة." });
      return;
    }
    if (isRoomLimitReached(countActiveRooms(), adminConfig.limits.maxConcurrentRooms)) {
      res.status(503).json({ error: "بلغت الغرف النشطة الحد الأقصى حاليًا، حاول بعد قليل." });
      return;
    }
    const signalingUrl = buildPublicWssUrl(ENV.publicServerUrl, RTC_SIGNALING_PATH);
    if (!signalingUrl) {
      res.status(503).json({ error: "Public HTTPS server URL is not configured" });
      return;
    }
    try {
      res.json(createRtcRoomRegistration({
        signalingUrl,
        directory: rtcShortCodes,
        shortCodeTtlMs: adminConfig.limits.shortCodeTtlMinutes * 60_000,
      }));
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

  registerLobbyHttpRoutes(app, {
    roomManager,
    lobbySimulator,
    playerPool,
    lobbyWs,
    getAdminConfig: getGameAdminConfig,
    countRealActiveRooms: () => countActiveRooms(),
    authenticateUser: resolveVerifiedWsUser,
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
    console.log(`[lobby] Living lobby endpoint: ws://localhost:${port}${LOBBY_WS_PATH}`);
    console.log(`[rtc] WebRTC signaling endpoint: ws://localhost:${port}${RTC_SIGNALING_PATH}`);
    console.log(`[lan] WSS room gateway endpoint: wss://localhost:${port}/ws/lan/v2`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[api] received ${signal}; closing servers gracefully`);
    const forceExit = setTimeout(() => {
      console.error("[api] graceful shutdown timed out; forcing exit");
      process.exit(1);
    }, 8_000);
    forceExit.unref?.();

    try {
      lobbySimulator.stop();
    } catch {
      // Best-effort cleanup
    }
    try {
      wsTransport.destroy();
    } catch {
      // Best-effort cleanup
    }
    try {
      lobbyWs.destroy();
    } catch {
      // Best-effort cleanup
    }
    try {
      rtcSignalingServer.destroy();
    } catch {
      // Best-effort cleanup
    }
    try {
      _lanRoomGateway.destroy();
    } catch {
      // Best-effort cleanup
    }
    try {
      void serverChatSemanticClassifier.dispose().catch(() => undefined);
    } catch {
      // Best-effort cleanup
    }
    server.close(() => {
      clearTimeout(forceExit);
      process.exit(0);
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

startServer().catch(console.error);
