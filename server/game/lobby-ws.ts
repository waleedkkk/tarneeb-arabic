import { randomBytes } from "node:crypto";
import type { Express, Request } from "express";
import type { IncomingMessage, Server } from "http";
import type { Duplex } from "stream";
import { WebSocket, WebSocketServer } from "ws";
import { sanitizeOnlineRoomMembers } from "../../lib/tarneeb/network-protocol";
import { parseRegisteredUserIdFromLobbyPlayerId } from "../../shared/friends-runtime";
import type { GameAdminConfig } from "../../shared/game-admin-config";
import { resolveClientIp } from "../_core/client-ip";
import { isRoomLimitReached } from "./active-rooms";
import { mintGuestToken, verifyGuestToken } from "./guest-token";
import { createHttpRateLimiter } from "./http-rate-limit";
import {
  DEFAULT_BOT_INVITE_ACCEPT_RATE_PCT,
  LobbyInviteManager,
  type BotJoinedGreetingEvent,
} from "./lobby-invites";
import type { LobbySimulator, PublicLobbyRoomSummary } from "./lobby-simulator";
import type { RoomManager } from "./room-manager";
import type { SimulatedPlayerPool } from "./simulated-player-pool";

export const LOBBY_WS_PATH = "/ws/lobby";

export interface PublicLobbyPlayer {
  id: string;
  name: string;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
  status: "available";
}

export interface LobbySnapshotPayload {
  rooms: PublicLobbyRoomSummary[];
  availablePlayers: PublicLobbyPlayer[];
  onlineCount: number;
  timestamp: number;
}

export interface VerifiedUpgradeUser {
  id: string;
  name: string;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
}

export interface LobbyWsServerOptions {
  roomManager: RoomManager;
  lobbySimulator: LobbySimulator;
  playerPool: SimulatedPlayerPool;
  path?: string;
  trustedProxyCidrs?: readonly string[];
  guestSecret?: string;
  simInviteAcceptDelayMs?: readonly [number, number];
  getBotInviteAcceptRatePct?: () => number | Promise<number>;
  getLobbyGates?: () => { livingLobbyEnabled: boolean; allowGuestLobby: boolean };
  authenticateUpgrade?: (req: IncomingMessage) => Promise<VerifiedUpgradeUser | null>;
  onRoomStateChanged?: (roomId: string) => void;
  onBotJoinedGreeting?: (event: BotJoinedGreetingEvent) => void;
}

interface LobbyClientMeta {
  socketId: string;
  playerId?: string;
  verifiedUser?: VerifiedUpgradeUser | null;
  name?: string;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
  ip: string;
  isAlive: boolean;
}

export interface LobbyHttpDeps {
  roomManager: RoomManager;
  lobbySimulator: LobbySimulator;
  playerPool: SimulatedPlayerPool;
  lobbyWs?: LobbyWsServer;
  getAdminConfig: () => Promise<GameAdminConfig>;
  countRealActiveRooms: () => number;
  authenticateUser: (req: Request) => Promise<{
    id: string;
    name: string;
    avatarKey?: string;
    gender?: "male" | "female";
    level?: number;
    title?: string;
  } | null>;
  guestSecret?: string;
}

interface ResolvedLobbyCaller {
  kind: "user" | "guest";
  playerId: string;
  name: string;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
}

let _lobbySocketCounter = 0;

function extractBearerOrGuestToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header === "string" && header.toLowerCase().startsWith("bearer ")) {
    const token = header.slice(7).trim();
    if (token.length > 0) return token;
  }
  const custom = req.headers["x-guest-token"];
  if (typeof custom === "string" && custom.trim().length > 0) {
    return custom.trim();
  }
  if (req.body && typeof req.body === "object" && typeof req.body.guestToken === "string") {
    const bodyToken = req.body.guestToken.trim();
    if (bodyToken.length > 0) return bodyToken;
  }
  return null;
}

async function resolveCaller(
  req: Request,
  deps: LobbyHttpDeps,
): Promise<ResolvedLobbyCaller | null> {
  try {
    const user = await deps.authenticateUser(req);
    if (user) {
      return {
        kind: "user",
        playerId: user.id,
        name: user.name.trim().slice(0, 30) || "لاعب",
        ...(user.avatarKey ? { avatarKey: user.avatarKey } : {}),
        ...(user.gender ? { gender: user.gender } : {}),
        ...(typeof user.level === "number" ? { level: user.level } : {}),
        ...(user.title ? { title: user.title } : {}),
      };
    }
  } catch {
    // Fallback to guest token check below
  }

  const token = extractBearerOrGuestToken(req);
  if (!token) return null;
  const guest = verifyGuestToken(token, deps.guestSecret);
  if (!guest) return null;
  return {
    kind: "guest",
    playerId: guest.playerId,
    name: guest.name,
    ...(guest.avatarKey ? { avatarKey: guest.avatarKey } : {}),
  };
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export class LobbyWsServer {
  private readonly wss: WebSocketServer;
  private readonly httpServer: Server;
  private readonly path: string;
  private readonly roomManager: RoomManager;
  private readonly lobbySimulator: LobbySimulator;
  private readonly playerPool: SimulatedPlayerPool;
  private readonly trustedProxyCidrs: readonly string[];
  private readonly guestSecret?: string;
  private readonly getBotInviteAcceptRatePct?: () => number | Promise<number>;
  private readonly getLobbyGates: () => { livingLobbyEnabled: boolean; allowGuestLobby: boolean };
  private readonly authenticateUpgrade?: (req: IncomingMessage) => Promise<VerifiedUpgradeUser | null>;
  private readonly onRoomStateChanged?: (roomId: string) => void;
  private readonly inviteManager: LobbyInviteManager;
  private readonly upgradeHandler: (req: IncomingMessage, socket: Duplex, head: Buffer) => void;
  private readonly unsubscribeSimulator: () => void;

  private readonly clients = new Map<string, WebSocket>();
  private readonly meta = new Map<string, LobbyClientMeta>();
  private readonly playerSockets = new Map<string, Set<string>>();
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private destroyed = false;

  constructor(httpServer: Server, options: LobbyWsServerOptions) {
    this.httpServer = httpServer;
    this.path = options.path ?? LOBBY_WS_PATH;
    this.roomManager = options.roomManager;
    this.lobbySimulator = options.lobbySimulator;
    this.playerPool = options.playerPool;
    this.trustedProxyCidrs = options.trustedProxyCidrs ?? [];
    this.guestSecret = options.guestSecret;
    this.getBotInviteAcceptRatePct = options.getBotInviteAcceptRatePct;
    this.getLobbyGates =
      options.getLobbyGates ?? (() => ({ livingLobbyEnabled: true, allowGuestLobby: true }));
    this.authenticateUpgrade = options.authenticateUpgrade;
    this.onRoomStateChanged = options.onRoomStateChanged;

    this.inviteManager = new LobbyInviteManager({
      roomManager: this.roomManager,
      lobbySimulator: this.lobbySimulator,
      playerPool: this.playerPool,
      simInviteAcceptDelayMs: options.simInviteAcceptDelayMs,
      defaultAcceptRatePct: DEFAULT_BOT_INVITE_ACCEPT_RATE_PCT,
      isHumanOnline: (playerId) => {
        const sockets = this.playerSockets.get(playerId);
        return Boolean(sockets && sockets.size > 0);
      },
      onHumanInviteReceived: (targetPlayerId, payload) => {
        const targetSocketIds = this.playerSockets.get(targetPlayerId);
        if (!targetSocketIds) return;
        for (const targetSid of targetSocketIds) {
          const targetWs = this.clients.get(targetSid);
          if (targetWs) {
            sendJson(targetWs, {
              type: "invite_received",
              ...payload,
            });
          }
        }
      },
      onInviteResponse: (fromPlayerId, payload) => {
        const senderSocketIds = this.playerSockets.get(fromPlayerId);
        if (!senderSocketIds) return;
        for (const senderSid of senderSocketIds) {
          const senderWs = this.clients.get(senderSid);
          if (senderWs) {
            sendJson(senderWs, {
              type: "invite_response",
              ...payload,
            });
          }
        }
      },
      onBotJoinedRoom: (roomId) => {
        this.onRoomStateChanged?.(roomId);
      },
      onBotJoinedGreeting: options.onBotJoinedGreeting,
      onSnapshotDirty: () => {
        this.broadcastSnapshot();
      },
    });

    this.wss = new WebSocketServer({ noServer: true });
    this.upgradeHandler = (req, socket, head) => {
      const pathname = req.url?.split("?", 1)[0] ?? "";
      if (pathname !== this.path) return;
      if (this.authenticateUpgrade) {
        void this.authenticateUpgrade(req)
          .catch(() => null)
          .then((verifiedUser) => {
            if (socket.destroyed) return;
            this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, req, verifiedUser));
          });
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onConnection(ws, req, null));
    };
    httpServer.on("upgrade", this.upgradeHandler);

    this.unsubscribeSimulator = this.lobbySimulator.onUpdate(() => {
      this.broadcastSnapshot();
    });

    this.heartbeatInterval = setInterval(() => this.heartbeat(), 30_000);
    this.heartbeatInterval.unref?.();
  }

  private onConnection(
    ws: WebSocket,
    req: IncomingMessage,
    verifiedUser: VerifiedUpgradeUser | null = null,
  ): void {
    const socketId = `lobby-${Date.now()}-${++_lobbySocketCounter}`;
    this.clients.set(socketId, ws);
    this.meta.set(socketId, {
      socketId,
      verifiedUser,
      ip: resolveClientIp(req, this.trustedProxyCidrs),
      isAlive: true,
    });

    ws.on("pong", () => {
      const m = this.meta.get(socketId);
      if (m) m.isAlive = true;
    });

    ws.on("message", (data) => {
      try {
        const raw = JSON.parse(data.toString());
        if (raw && typeof raw === "object") {
          this.onMessage(socketId, ws, raw as Record<string, unknown>);
        }
      } catch {
        sendJson(ws, { type: "error", code: "PARSE_ERROR", message: "رسالة JSON غير صالحة." });
      }
    });

    ws.on("close", () => this.onClose(socketId));
    ws.on("error", () => this.onClose(socketId));
  }

  private onClose(socketId: string): void {
    const m = this.meta.get(socketId);
    if (m?.playerId) {
      const set = this.playerSockets.get(m.playerId);
      if (set) {
        set.delete(socketId);
        if (set.size === 0) this.playerSockets.delete(m.playerId);
      }
    }
    this.meta.delete(socketId);
    this.clients.delete(socketId);
  }

  private registerPresence(
    socketId: string,
    player: {
      playerId: string;
      name: string;
      avatarKey?: string;
      gender?: "male" | "female";
      level?: number;
      title?: string;
    },
  ): void {
    const m = this.meta.get(socketId);
    if (!m) return;
    if (m.playerId && m.playerId !== player.playerId) {
      const oldSockets = this.playerSockets.get(m.playerId);
      if (oldSockets) {
        oldSockets.delete(socketId);
        if (oldSockets.size === 0) this.playerSockets.delete(m.playerId);
      }
    }
    m.playerId = player.playerId;
    m.name = player.name.trim().slice(0, 30) || "لاعب";
    if (player.avatarKey) m.avatarKey = player.avatarKey;
    if (player.gender) m.gender = player.gender;
    if (typeof player.level === "number") m.level = player.level;
    if (player.title) m.title = player.title;

    let sockets = this.playerSockets.get(player.playerId);
    if (!sockets) {
      sockets = new Set();
      this.playerSockets.set(player.playerId, sockets);
    }
    sockets.add(socketId);
  }

  private onMessage(socketId: string, ws: WebSocket, msg: Record<string, unknown>): void {
    const type = msg.type;

    if (type === "ping") {
      sendJson(ws, { type: "pong", timestamp: typeof msg.timestamp === "number" ? msg.timestamp : Date.now() });
      return;
    }

    if (type === "lobby_hello") {
      const gates = this.getLobbyGates();
      if (!gates.livingLobbyEnabled) {
        sendJson(ws, {
          type: "error",
          code: "LOBBY_DISABLED",
          message: "الردهة الحية موقوفة مؤقتًا من لوحة الإدارة.",
        });
        ws.close(1008, "LOBBY_DISABLED");
        return;
      }
      const m = this.meta.get(socketId);
      const guestToken = typeof msg.guestToken === "string" ? msg.guestToken : null;
      const guest = guestToken ? verifyGuestToken(guestToken, this.guestSecret) : null;
      if (guest && !gates.allowGuestLobby) {
        sendJson(ws, {
          type: "error",
          code: "GUESTS_DISABLED",
          message: "دخول الضيوف إلى الردهة غير متاح حاليًا.",
        });
        ws.close(1008, "GUESTS_DISABLED");
        return;
      }
      if (guest) {
        this.registerPresence(socketId, {
          playerId: guest.playerId,
          name: guest.name,
          avatarKey: guest.avatarKey,
        });
      } else if (m?.verifiedUser) {
        this.registerPresence(socketId, {
          playerId: m.verifiedUser.id,
          name: m.verifiedUser.name,
          avatarKey: m.verifiedUser.avatarKey,
          gender: m.verifiedUser.gender,
          level: m.verifiedUser.level,
          title: m.verifiedUser.title,
        });
      } else {
        // Never trust client-supplied playerId when unauthenticated.
        // Assign an unprivileged ephemeral ID that cannot match u_* or g_* hosts.
        const rawName = typeof msg.name === "string" ? msg.name.trim().slice(0, 30) : "";
        if (rawName) {
          const ephemeralId = `anon_${randomBytes(6).toString("hex")}`;
          this.registerPresence(socketId, {
            playerId: ephemeralId,
            name: rawName,
          });
        }
      }
      sendJson(ws, { type: "lobby_snapshot", ...this.buildSnapshot() });
      this.broadcastSnapshot(socketId);
      return;
    }

    if (type === "lobby_snapshot") {
      sendJson(ws, { type: "lobby_snapshot", ...this.buildSnapshot() });
      return;
    }

    if (type === "invite_player") {
      this.handleInvitePlayer(socketId, ws, msg);
      return;
    }

    if (type === "invite_response") {
      this.handleInviteResponse(socketId, msg);
      return;
    }
  }

  private handleInvitePlayer(socketId: string, ws: WebSocket, msg: Record<string, unknown>): void {
    const sender = this.meta.get(socketId);
    const targetPlayerId = typeof msg.targetPlayerId === "string" ? msg.targetPlayerId : "";
    const roomId = typeof msg.roomId === "string" ? msg.roomId : "";
    if (!sender?.playerId || !targetPlayerId || !roomId) {
      sendJson(ws, { type: "error", code: "INVALID_INVITE", message: "بيانات الدعوة غير مكتملة." });
      return;
    }

    const room = this.roomManager.getRoom(roomId);
    if (!room || room.mode !== "lobby" || room.status !== "waiting") {
      sendJson(ws, { type: "error", code: "ROOM_NOT_FOUND", message: "الغرفة غير متاحة للدعوة." });
      return;
    }

    const dispatch = (acceptRatePct?: number) => {
      if (this.destroyed) return;
      const result = this.inviteManager.sendInvite({
        fromPlayer: {
          playerId: sender.playerId!,
          name: sender.name ?? "لاعب",
        },
        room,
        targetPlayerId,
        ...(acceptRatePct !== undefined ? { acceptRatePct } : {}),
      });
      if (!result.ok) {
        if (result.code === "TARGET_UNAVAILABLE") {
          sendJson(ws, {
            type: "invite_response",
            targetPlayerId,
            roomId,
            accepted: false,
            reason: "unavailable",
            ...(result.error ? { message: result.error } : {}),
          });
          return;
        }
        sendJson(ws, {
          type: "error",
          code: result.code ?? "INVALID_INVITE",
          message: result.error ?? "تعذر إرسال الدعوة.",
          targetPlayerId,
          roomId,
          ...(typeof result.retryAfterMs === "number" ? { retryAfterMs: result.retryAfterMs } : {}),
        });
      }
    };

    if (!this.getBotInviteAcceptRatePct) {
      dispatch();
      return;
    }
    const maybeRate = this.getBotInviteAcceptRatePct();
    if (typeof maybeRate === "number") {
      dispatch(maybeRate);
      return;
    }
    void maybeRate
      .then((rate) => {
        if (this.destroyed) return;
        dispatch(rate);
      })
      .catch(() => {
        if (this.destroyed) return;
        dispatch(DEFAULT_BOT_INVITE_ACCEPT_RATE_PCT);
      });
  }

  private handleInviteResponse(socketId: string, msg: Record<string, unknown>): void {
    const sender = this.meta.get(socketId);
    const senderWs = this.clients.get(socketId);
    const inviteId = typeof msg.inviteId === "string" ? msg.inviteId.trim() : "";
    const accepted = typeof msg.accept === "boolean" ? msg.accept : Boolean(msg.accepted);
    if (!sender?.playerId) return;

    if (!inviteId) {
      if (senderWs) {
        sendJson(senderWs, {
          type: "error",
          code: "INVALID_INVITE",
          message: "معرّف الدعوة مطلوب.",
        });
      }
      return;
    }

    const result = this.inviteManager.respondInvite({
      inviteId,
      targetPlayerId: sender.playerId,
      accept: accepted,
      targetName: sender.name ?? "لاعب",
    });
    if (!result.ok) {
      if (senderWs) {
        sendJson(senderWs, {
          type: "error",
          code: result.code ?? "INVITE_NOT_FOUND",
          message: result.error ?? "الدعوة غير موجودة أو منتهية.",
          inviteId,
        });
      }
      return;
    }
    if (result.joinTicket && senderWs) {
      sendJson(senderWs, {
        type: "invite_ticket",
        inviteId,
        roomId: result.joinTicket.roomId,
        joinKey: result.joinTicket.joinKey,
      });
    }
  }

  hasPendingInvites(roomId: string): boolean {
    return this.inviteManager.hasPendingInvitesForRoom(roomId);
  }

  /** يعيد معرّفات الحسابات المسجّلة المتصلة حاليًا عبر /ws/lobby دون كشف الضيوف أو غيرهم. */
  getConnectedUserIds(): Set<number> {
    const ids = new Set<number>();
    for (const [playerId, sockets] of this.playerSockets.entries()) {
      if (sockets.size === 0) continue;
      const userId = parseRegisteredUserIdFromLobbyPlayerId(playerId);
      if (userId !== null) ids.add(userId);
    }
    return ids;
  }

  buildSnapshot(): LobbySnapshotPayload {
    const rooms = this.lobbySimulator.getPublicRooms();
    const seatedPlayerIds = new Set<string>();
    for (const room of this.roomManager.getLobbyRooms()) {
      if (room.status === "finished") continue;
      for (const seat of [0, 1, 2, 3] as const) {
        const member = room.seats[seat];
        if (member && member.presence !== "reserved" && member.playerId) {
          seatedPlayerIds.add(member.playerId);
        }
      }
    }

    const seenIds = new Set<string>();
    const availablePlayers: PublicLobbyPlayer[] = [];

    // 1. Real connected players on /ws/lobby who are NOT currently seated in a room
    for (const m of this.meta.values()) {
      if (!m.playerId || !m.name || seenIds.has(m.playerId) || seatedPlayerIds.has(m.playerId)) continue;
      seenIds.add(m.playerId);
      const entry: PublicLobbyPlayer = {
        id: m.playerId,
        name: m.name,
        status: "available",
      };
      if (m.avatarKey) entry.avatarKey = m.avatarKey;
      if (m.gender) entry.gender = m.gender;
      if (typeof m.level === "number") entry.level = m.level;
      if (m.title) entry.title = m.title;
      availablePlayers.push(entry);
    }

    // 2. Simulated available players (zero bot-leak: no personaId, no isVirtual, no bot-*)
    for (const sim of this.lobbySimulator.getAvailableSimulatedPlayers()) {
      if (seenIds.has(sim.publicId) || seatedPlayerIds.has(sim.publicId)) continue;
      seenIds.add(sim.publicId);
      availablePlayers.push({
        id: sim.publicId,
        name: sim.name,
        avatarKey: sim.avatarKey,
        gender: sim.gender,
        level: sim.level,
        title: sim.title,
        status: "available",
      });
    }

    const seatedCount = rooms.reduce((sum, r) => sum + r.occupiedCount, 0);
    return {
      rooms,
      availablePlayers,
      onlineCount: availablePlayers.length + seatedCount,
      timestamp: Date.now(),
    };
  }

  broadcastSnapshot(excludeSocketId?: string): void {
    if (this.clients.size === 0) return;
    const payload = { type: "lobby_snapshot", ...this.buildSnapshot() };
    const serialized = JSON.stringify(payload);
    for (const [sid, ws] of this.clients) {
      if (sid === excludeSocketId) continue;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }

  private heartbeat(): void {
    for (const [socketId, ws] of this.clients) {
      const m = this.meta.get(socketId);
      if (!m) continue;
      if (!m.isAlive) {
        ws.terminate();
        this.onClose(socketId);
        continue;
      }
      m.isAlive = false;
      ws.ping();
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.unsubscribeSimulator();
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    this.inviteManager.destroy();
    this.httpServer.removeListener("upgrade", this.upgradeHandler);
    this.wss.close();
  }
}

export function registerLobbyHttpRoutes(app: Express, deps: LobbyHttpDeps): void {
  const createRoomAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 5 });
  const joinRoomAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 20 });
  const resolveAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });
  const guestSessionAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });

  app.post("/api/lobby/guest-session", async (req, res) => {
    if (!guestSessionAllowed(req.ip ?? "unknown")) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "طلبات كثيرة جدًا، حاول بعد قليل." });
      return;
    }
    const adminConfig = await deps.getAdminConfig();
    if (!adminConfig.features.livingLobbyEnabled) {
      res.status(503).json({ error: "الردهة الحية موقوفة مؤقتًا من لوحة الإدارة." });
      return;
    }
    if (!adminConfig.lobbySimulation.allowGuestLobby) {
      res.status(403).json({ error: "دخول الضيوف إلى الردهة غير متاح حاليًا." });
      return;
    }
    const rawName = typeof req.body?.name === "string" ? req.body.name : "";
    const avatarKey = typeof req.body?.avatarKey === "string" ? req.body.avatarKey : undefined;
    try {
      const { token, identity } = mintGuestToken({ name: rawName, avatarKey }, deps.guestSecret);
      res.status(200).json({
        token,
        player: {
          id: identity.playerId,
          name: identity.name,
          ...(identity.avatarKey ? { avatarKey: identity.avatarKey } : {}),
          issuedAt: identity.issuedAt,
        },
      });
    } catch {
      res.status(503).json({ error: "تعذر إنشاء جلسة الضيف حاليًا." });
    }
  });

  app.get("/api/lobby/snapshot", async (_req, res) => {
    const adminConfig = await deps.getAdminConfig();
    if (!adminConfig.features.livingLobbyEnabled) {
      res.status(503).json({ error: "الردهة الحية موقوفة مؤقتًا من لوحة الإدارة." });
      return;
    }
    if (deps.lobbyWs) {
      res.status(200).json(deps.lobbyWs.buildSnapshot());
      return;
    }
    const rooms = deps.lobbySimulator.getPublicRooms();
    const availablePlayers: PublicLobbyPlayer[] = deps.lobbySimulator
      .getAvailableSimulatedPlayers()
      .map((sim) => ({
        id: sim.publicId,
        name: sim.name,
        avatarKey: sim.avatarKey,
        gender: sim.gender,
        level: sim.level,
        title: sim.title,
        status: "available" as const,
      }));
    const seatedCount = rooms.reduce((sum, r) => sum + r.occupiedCount, 0);
    res.status(200).json({
      rooms,
      availablePlayers,
      onlineCount: availablePlayers.length + seatedCount,
      timestamp: Date.now(),
    });
  });

  app.post("/api/lobby/rooms", async (req, res) => {
    if (!createRoomAllowed(req.ip ?? "unknown")) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "تجاوزت الحد المسموح لإنشاء الغرف، حاول بعد دقيقة." });
      return;
    }

    const adminConfig = await deps.getAdminConfig();
    if (!adminConfig.features.livingLobbyEnabled) {
      res.status(503).json({ error: "الردهة الحية موقوفة مؤقتًا من لوحة الإدارة." });
      return;
    }

    const caller = await resolveCaller(req, deps);
    if (!caller) {
      res.status(401).json({ error: "يرجى تسجيل الدخول أو بدء جلسة ضيف." });
      return;
    }
    if (caller.kind === "guest" && !adminConfig.lobbySimulation.allowGuestLobby) {
      res.status(403).json({ error: "دخول الضيوف إلى الردهة غير متاح حاليًا." });
      return;
    }

    if (isRoomLimitReached(deps.countRealActiveRooms(), adminConfig.limits.maxConcurrentRooms)) {
      res.status(503).json({ error: "بلغت الغرف النشطة الحد الأقصى حاليًا، حاول بعد قليل." });
      return;
    }

    const visibility = req.body?.visibility === "private" ? "private" : "public";
    const rawTarget = req.body?.targetScore;
    const targetScore: 31 | 41 | 61 = rawTarget === 41 || rawTarget === 61 ? rawTarget : 31;
    const title = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 30) : undefined;
    const avatarKey = typeof req.body?.avatarKey === "string" ? req.body.avatarKey.slice(0, 64) : caller.avatarKey;
    const gender = req.body?.gender === "male" || req.body?.gender === "female" ? req.body.gender : caller.gender;
    const level =
      caller.kind === "user"
        ? caller.level
        : typeof req.body?.level === "number" && Number.isFinite(req.body.level)
          ? Math.min(100, Math.max(1, Math.round(req.body.level)))
          : caller.level;
    const profileTitle = typeof req.body?.profileTitle === "string" ? req.body.profileTitle.slice(0, 64) : caller.title;

    const room = deps.roomManager.createLobbyRoom({
      hostPlayerId: caller.playerId,
      hostName: caller.name,
      hostProfile: {
        avatarKey,
        gender,
        level,
        title: profileTitle,
      },
      title,
      visibility,
      targetScore,
    });

    deps.lobbyWs?.broadcastSnapshot();

    res.status(201).json({
      roomId: room.roomId,
      joinCode: room.joinCode,
      roomKey: room.roomKey,
      visibility: room.visibility,
      title: room.title,
      targetScore: room.settings.targetScore,
      status: room.status,
      wsPath: "/ws",
    });
  });

  app.post("/api/lobby/rooms/:roomId/join", async (req, res) => {
    if (!joinRoomAllowed(req.ip ?? "unknown")) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "طلبات انضمام كثيرة جدًا، حاول بعد دقيقة." });
      return;
    }

    const adminConfig = await deps.getAdminConfig();
    if (!adminConfig.features.livingLobbyEnabled) {
      res.status(503).json({ error: "الردهة الحية موقوفة مؤقتًا من لوحة الإدارة." });
      return;
    }

    const caller = await resolveCaller(req, deps);
    if (!caller) {
      res.status(401).json({ error: "يرجى تسجيل الدخول أو بدء جلسة ضيف." });
      return;
    }
    if (caller.kind === "guest" && !adminConfig.lobbySimulation.allowGuestLobby) {
      res.status(403).json({ error: "دخول الضيوف إلى الردهة غير متاح حاليًا." });
      return;
    }

    const roomId = req.params.roomId;
    const providedKey = typeof req.body?.key === "string" ? req.body.key : undefined;
    const existing = deps.roomManager.getRoom(roomId);

    if (existing && existing.mode === "lobby") {
      if (existing.visibility === "private" && !deps.roomManager.verifyRoomKey(existing, providedKey ?? "")) {
        res.status(403).json({ error: "مفتاح الغرفة غير صالح.", requiresKey: true });
        return;
      }
      const joinResult = deps.roomManager.joinLobbyRoom(
        existing,
        {
          playerId: caller.playerId,
          name: caller.name,
          avatarKey: caller.avatarKey,
          gender: caller.gender,
          level: caller.level,
          title: caller.title,
        },
        {
          key: providedKey,
          bypassKeyForPublic: existing.visibility === "public",
        },
      );
      if (!joinResult.success || joinResult.seat === undefined) {
        res.status(409).json({ error: joinResult.error ?? "تعذر الانضمام للغرفة." });
        return;
      }
      if (joinResult.displacedBotId) {
        deps.playerPool.release(joinResult.displacedBotId);
      }
      deps.lobbyWs?.broadcastSnapshot();
      res.status(200).json({
        roomId: existing.roomId,
        joinCode: existing.joinCode,
        roomKey: existing.roomKey,
        seat: joinResult.seat,
        wsPath: "/ws",
      });
      return;
    }

    // Attempt seamless upgrade of an open simulated room into a real lobby room
    if (isRoomLimitReached(deps.countRealActiveRooms(), adminConfig.limits.maxConcurrentRooms)) {
      res.status(503).json({ error: "بلغت الغرف النشطة الحد الأقصى حاليًا، حاول بعد قليل." });
      return;
    }
    const upgraded = deps.lobbySimulator.upgradeSimulatedRoomForHuman(roomId, {
      playerId: caller.playerId,
      name: caller.name,
      avatarKey: caller.avatarKey,
      gender: caller.gender,
      level: caller.level,
      title: caller.title,
    });
    if (!upgraded) {
      res.status(404).json({ error: "الغرفة غير موجودة أو بدأت المباراة." });
      return;
    }
    deps.lobbyWs?.broadcastSnapshot();
    res.status(200).json({
      roomId: upgraded.room.roomId,
      joinCode: upgraded.room.joinCode,
      roomKey: upgraded.room.roomKey,
      seat: upgraded.seat,
      wsPath: "/ws",
    });
  });

  app.get("/api/lobby/resolve/:code", async (req, res) => {
    if (!resolveAllowed(req.ip ?? "unknown")) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "طلبات كثيرة جدًا، حاول بعد قليل." });
      return;
    }
    const adminConfig = await deps.getAdminConfig();
    if (!adminConfig.features.livingLobbyEnabled) {
      res.status(503).json({ error: "الردهة الحية موقوفة مؤقتًا من لوحة الإدارة." });
      return;
    }
    const room = deps.roomManager.getRoomByCode(req.params.code);
    if (!room || room.mode !== "lobby" || room.status === "finished") {
      res.status(404).json({ error: "رمز الغرفة غير صحيح." });
      return;
    }
    if (room.visibility === "private") {
      const providedKey = typeof req.query.k === "string" ? req.query.k : "";
      if (!deps.roomManager.verifyRoomKey(room, providedKey)) {
        res.status(200).json({
          requiresKey: true,
          roomId: room.roomId,
          visibility: "private",
        });
        return;
      }
    }
    res.status(200).json({
      requiresKey: false,
      roomId: room.roomId,
      joinCode: room.joinCode,
      roomKey: room.roomKey,
      visibility: room.visibility ?? "public",
      title: room.title ?? "مجلس طرنيب",
      targetScore: room.settings.targetScore,
      status: room.status,
      seats: sanitizeOnlineRoomMembers(room),
    });
  });
}
