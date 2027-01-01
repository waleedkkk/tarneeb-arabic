/**
 * WebSocket Transport Layer
 * --------------------------
 * Wires a WebSocket.Server to RoomManager + GameSession.
 * Each connected client goes through: hello → welcome → game_state updates.
 *
 * Design principles:
 *  - Stateless per-message handling (no mutable closure per socket)
 *  - All game logic stays in GameSession (authoritative)
 *  - This file only does: parse → route → respond
 */

import { WebSocketServer, WebSocket } from "ws";
import type { IncomingMessage, Server } from "http";
import type { Duplex } from "stream";
import { RoomManager, type GameRoom } from "./room-manager";
import { MatchManager } from "./match-manager";
import { WsRateLimiter, type RateLimiterOptions } from "./ws-rate-limiter";
import { resolveClientIp } from "../_core/client-ip";
import {
  normalizeClientMessage,
  PROTOCOL_VERSION,
  sanitizeOnlineMatchState,
  sanitizeOnlineRoomMembers,
} from "../../lib/tarneeb/network-protocol";
import type { ServerMessage } from "../../lib/tarneeb/network-protocol";
import type { MatchState, Seat } from "../../lib/tarneeb/types";
import { verifyGuestToken } from "./guest-token";
import type { ServerMatchRunner } from "./server-match-runner";
import type { SimulatedIdentity } from "./simulated-player-pool";
import type { OnlineMatchCompletedEvent } from "../seasons-db";
import {
  ServerRoomChatCoordinator,
  type BotSeatDescriptor,
  type ChatBroadcastMessage,
  type RoomChatMoment,
} from "./server-room-chat";

export interface VerifiedWsUser {
  id: string;
  name?: string;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
  chatMutedUntil?: Date | string | null;
  chatMuteReason?: string | null;
}

export interface WsTransportOptions extends RateLimiterOptions {
  trustedProxyCidrs?: readonly string[];
  matchRunner?: ServerMatchRunner;
  onRoomUpdated?: (roomId: string) => void;
  onBotReleased?: (botIds: string[]) => void;
  onOnlineMatchCompleted?: (event: OnlineMatchCompletedEvent) => void | Promise<unknown>;
  /** Acquires a realistic simulated player identity for open/reserved seats when a lobby match starts early. */
  acquireBotForSeat?: (room: GameRoom, seat: Seat) => SimulatedIdentity | null;
  guestSecret?: string;
  authenticateUpgrade?: (req: IncomingMessage) => Promise<VerifiedWsUser | null>;
  /** Injectable toggle controlling simulated player chat replies (default true). */
  getBotChatEnabled?: () => boolean;
  /** Injectable blocked-words list from admin moderation settings. */
  getBlockedWords?: () => readonly string[];
  /** Injectable living-lobby and guest access gates from admin config. */
  getLobbyGates?: () => { livingLobbyEnabled: boolean; allowGuestLobby: boolean };
  /** Grace period (ms) before closing/leaving a waiting room when its host disconnects briefly. */
  waitingHostGraceMs?: number;
  /** Optional custom chat coordinator instance (for tests or shared semantic classifier). */
  chatCoordinator?: ServerRoomChatCoordinator;
}

// ────────────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────────────

interface SocketMeta {
  socketId: string;
  state: "new" | "joined" | "closed";
  playerId?: string;
  verifiedUser?: VerifiedWsUser | null;
  seat?: Seat;
  roomId?: string;
  ip: string;
  isAlive: boolean;
}

// ────────────────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────────────────

let _socketIdCounter = 0;
function nextSocketId(): string {
  return `sock-${Date.now()}-${++_socketIdCounter}`;
}

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function sendError(ws: WebSocket, message: string, requestId?: string, code = "ERROR"): void {
  send(ws, { type: "error", code, message, requestId });
}

// ────────────────────────────────────────────────────────────────────────────
// WsTransport
// ────────────────────────────────────────────────────────────────────────────

export class WsTransport {
  private readonly wss: WebSocketServer;
  private readonly httpServer: Server;
  private readonly path: string;
  private readonly upgradeHandler: (request: IncomingMessage, socket: Duplex, head: Buffer) => void;
  private readonly rooms: RoomManager;
  private readonly matches: MatchManager;
  private readonly trustedProxyCidrs: readonly string[];
  private readonly matchRunner?: ServerMatchRunner;
  private readonly onRoomUpdated?: (roomId: string) => void;
  private readonly onBotReleased?: (botIds: string[]) => void;
  private readonly onOnlineMatchCompleted?: (event: OnlineMatchCompletedEvent) => void | Promise<unknown>;
  private readonly acquireBotForSeat?: (room: GameRoom, seat: Seat) => SimulatedIdentity | null;
  private readonly guestSecret?: string;
  private readonly authenticateUpgrade?: (req: IncomingMessage) => Promise<VerifiedWsUser | null>;
  private readonly getBotChatEnabled: () => boolean;
  private readonly getLobbyGates: () => { livingLobbyEnabled: boolean; allowGuestLobby: boolean };
  private readonly waitingHostGraceMs: number;
  private readonly waitingHostGraceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly chatCoordinator: ServerRoomChatCoordinator;
  private readonly lastChatMomentKeyByRoom = new Map<string, string>();
  private readonly rematchVotesByRoom = new Map<string, Set<Seat>>();
  private readonly rematchBotTimersByRoom = new Map<string, ReturnType<typeof setTimeout>[]>();

  /** Maps socketId → SocketMeta */
  private readonly meta = new Map<string, SocketMeta>();
  /** Maps socketId → WebSocket */
  private readonly sockets = new Map<string, WebSocket>();
  /** Maps roomId → Set of socketIds in that room */
  private readonly roomSockets = new Map<string, Set<string>>();
  private readonly seatSockets = new Map<string, string>();

  /** Heartbeat interval handle */
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;

  /** Per-socket rate limiter: max 30 messages/second (injectable so tests can widen the window and stay deterministic) */
  private readonly rateLimiter: WsRateLimiter;

  constructor(
    httpServer: Server,
    rooms: RoomManager,
    matches: MatchManager,
    path = "/ws",
    options?: WsTransportOptions,
  ) {
    const {
      trustedProxyCidrs = [],
      matchRunner,
      onRoomUpdated,
      onBotReleased,
      onOnlineMatchCompleted,
      acquireBotForSeat,
      guestSecret,
      authenticateUpgrade,
      getBotChatEnabled,
      getBlockedWords,
      getLobbyGates,
      waitingHostGraceMs = 20_000,
      chatCoordinator,
      ...rateLimiterOptions
    } = options ?? {};
    this.trustedProxyCidrs = trustedProxyCidrs;
    this.matchRunner = matchRunner;
    this.onRoomUpdated = onRoomUpdated;
    this.onBotReleased = onBotReleased;
    this.onOnlineMatchCompleted = onOnlineMatchCompleted;
    this.acquireBotForSeat = acquireBotForSeat;
    this.guestSecret = guestSecret;
    this.authenticateUpgrade = authenticateUpgrade;
    this.waitingHostGraceMs = Math.max(0, waitingHostGraceMs);
    this.getBotChatEnabled = getBotChatEnabled ?? (() => true);
    this.getLobbyGates =
      getLobbyGates ?? (() => ({ livingLobbyEnabled: true, allowGuestLobby: true }));
    this.chatCoordinator =
      chatCoordinator ??
      new ServerRoomChatCoordinator({
        getBlockedWords,
      });
    this.rateLimiter = new WsRateLimiter({ windowMs: 1_000, maxMessages: 30, ...rateLimiterOptions });
    this.rooms = rooms;
    this.matches = matches;
    // الإغلاق الإداري (الدفعة 3): يغلق RoomManager مقابس الغرفة عبر هذا
    // الخطّاف قبل حذفها، فتصل رسالة الإغلاق العربية للاعبين المتصلين.
    rooms.setSocketCloser((roomId, message) => this.closeRoomSockets(roomId, message));
    this.httpServer = httpServer;
    this.path = path;
    this.wss = new WebSocketServer({ noServer: true });
    this.upgradeHandler = (request, socket, head) => {
      const pathname = request.url?.split("?", 1)[0] ?? "";
      if (pathname !== this.path) return;
      if (this.authenticateUpgrade) {
        void this.authenticateUpgrade(request)
          .catch(() => null)
          .then((verifiedUser) => {
            if (socket.destroyed) return;
            this.wss.handleUpgrade(request, socket, head, (ws) => this.onConnection(ws, request, verifiedUser));
          });
        return;
      }
      this.wss.handleUpgrade(request, socket, head, (ws) => this.onConnection(ws, request, null));
    };
    httpServer.on("upgrade", this.upgradeHandler);

    // Heartbeat every 30 s to detect dead connections
    this.heartbeatInterval = setInterval(() => this.heartbeat(), 30_000);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Connection lifecycle
  // ──────────────────────────────────────────────────────────────────────────

  private onConnection(
    ws: WebSocket,
    req: IncomingMessage,
    verifiedUser: VerifiedWsUser | null = null,
  ): void {
    const socketId = nextSocketId();
    const m: SocketMeta = {
      socketId,
      state: "new",
      verifiedUser,
      ip: resolveClientIp(req, this.trustedProxyCidrs),
      isAlive: true,
    };
    this.meta.set(socketId, m);
    this.sockets.set(socketId, ws);

    ws.on("pong", () => {
      const meta = this.meta.get(socketId);
      if (meta) meta.isAlive = true;
    });

    ws.on("message", (data) => {
      try {
        const meta = this.meta.get(socketId);
        const entries = [
          { key: `socket:${socketId}`, maxMessages: 30 },
          { key: `ip:${meta?.ip ?? "unknown"}`, maxMessages: 100 },
        ];
        if (meta?.playerId) entries.push({ key: `player:${meta.playerId}`, maxMessages: 60 });
        if (meta?.roomId) entries.push({ key: `room:${meta.roomId}`, maxMessages: 300 });
        if (meta && !this.rateLimiter.checkScoped(entries)) {
          sendError(ws, "طلبات كثيرة جداً. أبطئ قليلاً.", undefined, "RATE_LIMITED");
          if (this.rateLimiter.violations(`socket:${socketId}`) >= 5) ws.terminate();
          return;
        }
        const raw = JSON.parse(data.toString());
        this.onMessage(socketId, ws, raw);
      } catch {
        sendError(ws, "رسالة JSON غير صالحة.", undefined, "PARSE_ERROR");
      }
    });

    ws.on("close", () => this.onClose(socketId));
    ws.on("error", (err) => {
      console.error(`[ws] socket ${socketId} error:`, err.message);
    });
  }

  private onClose(socketId: string): void {
    const m = this.meta.get(socketId);
    if (!m) return;
    m.state = "closed";
    if (m.roomId) this.roomSockets.get(m.roomId)?.delete(socketId);
    if (m.roomId && m.seat !== undefined) {
      const seatKey = `${m.roomId}:${m.seat}`;
      if (this.seatSockets.get(seatKey) === socketId) {
        this.seatSockets.delete(seatKey);
        const room = this.rooms.getRoom(m.roomId);
        if (room?.mode === "lobby") {
          if (room.status === "waiting") {
            const isHost = room.hostPlayerId === m.playerId;
            if (isHost && this.waitingHostGraceMs > 0 && m.playerId) {
              const roomId = m.roomId;
              const hostId = m.playerId;
              this.rooms.markSeatDisconnected(roomId, hostId);
              this.clearWaitingHostGrace(roomId);
              const timer = setTimeout(() => {
                this.waitingHostGraceTimers.delete(roomId);
                const latestRoom = this.rooms.getRoom(roomId);
                if (!latestRoom || latestRoom.mode !== "lobby" || latestRoom.status !== "waiting") return;
                const hostMember = ([0, 1, 2, 3] as Seat[])
                  .map((s) => latestRoom.seats[s])
                  .find((member) => member && !member.isVirtual && member.playerId === hostId);
                if (!hostMember || hostMember.isConnected) return;
                const left = this.rooms.leaveLobbyRoom(roomId, hostId);
                if (left.releasedBotIds.length > 0) {
                  this.onBotReleased?.(left.releasedBotIds);
                }
                if (left.roomClosed) {
                  this.clearRematchState(roomId);
                  this.matchRunner?.detachRoom(roomId);
                  this.cleanupRoomChat(roomId);
                } else {
                  this.broadcastRoomState(roomId);
                }
                this.onRoomUpdated?.(roomId);
              }, this.waitingHostGraceMs);
              timer.unref?.();
              this.waitingHostGraceTimers.set(roomId, timer);
              this.broadcastRoomState(roomId, socketId);
              this.onRoomUpdated?.(roomId);
            } else {
              const left = this.rooms.leaveLobbyRoom(m.roomId, m.playerId ?? "");
              if (left.releasedBotIds.length > 0) {
                this.onBotReleased?.(left.releasedBotIds);
              }
              if (left.roomClosed) {
                this.clearRematchState(m.roomId);
                this.clearWaitingHostGrace(m.roomId);
                this.matchRunner?.detachRoom(m.roomId);
                this.cleanupRoomChat(m.roomId);
              } else {
                this.broadcastRoomState(m.roomId, socketId);
              }
              this.onRoomUpdated?.(m.roomId);
            }
          } else {
            this.matches.getSession(m.roomId)?.disconnectPlayer(m.seat);
            this.rooms.markSeatDisconnected(m.roomId, m.playerId ?? "");
            if (room.status === "finished") {
              this.rematchVotesByRoom.get(m.roomId)?.delete(m.seat);
            }
            if (room.hostPlayerId === m.playerId) {
              this.rooms.migrateHostIfNeeded(m.roomId);
            }
            this.matchRunner?.handlePlayerDisconnect(m.roomId, m.seat);
            const hasRemainingHuman = ([0, 1, 2, 3] as Seat[]).some((seat) => {
              const member = room.seats[seat];
              return member !== null && !member.isVirtual && member.presence === "human" && member.isConnected;
            });
            if (!hasRemainingHuman) {
              this.matchRunner?.scheduleIdleCleanup(m.roomId, 30_000);
            }
            this.broadcastRoomState(m.roomId, socketId);
          }
        } else {
          this.matches.getSession(m.roomId)?.disconnectPlayer(m.seat);
          this.rooms.markSeatDisconnected(m.roomId, m.playerId ?? "");
          this.broadcastRoomState(m.roomId, socketId);
        }
      }
    }
    this.rateLimiter.remove(`socket:${socketId}`);
    this.meta.delete(socketId);
    this.sockets.delete(socketId);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Message routing
  // ──────────────────────────────────────────────────────────────────────────

  private onMessage(socketId: string, ws: WebSocket, raw: unknown): void {
    const msg = normalizeClientMessage(raw);
    if (!msg) {
      sendError(ws, "نوع رسالة غير معروف.", undefined, "UNKNOWN_MESSAGE");
      return;
    }

    switch (msg.type) {
      case "ping":
        send(ws, { type: "pong", timestamp: msg.timestamp });
        return;

      case "hello":
        this.handleHello(socketId, ws, msg);
        return;

      case "reconnect":
        this.handleReconnect(socketId, ws, msg);
        return;

      case "intent":
        this.handleIntent(socketId, ws, msg);
        return;

      case "chat_send":
        this.handleChatSend(socketId, ws, msg);
        return;
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // hello: join or create a room
  // ──────────────────────────────────────────────────────────────────────────

  private handleHello(
    socketId: string,
    ws: WebSocket,
    msg: Extract<ReturnType<typeof normalizeClientMessage>, { type: "hello" }>,
  ): void {
    if (!msg) return;

    // Version guard
    if (msg.version !== PROTOCOL_VERSION) {
      sendError(ws, `إصدار البروتوكول غير متوافق. المطلوب: ${PROTOCOL_VERSION}`, undefined, "VERSION_MISMATCH");
      return;
    }

    const meta = this.meta.get(socketId);
    if (!meta) return;
    const room = this.rooms.getRoomByCode(msg.roomId) ?? this.rooms.getRoom(msg.roomId);
    if (!room) {
      sendError(ws, "غرفة اللعب غير موجودة.", undefined, "ROOM_NOT_FOUND");
      return;
    }
    if (meta.state === "joined") {
      if (meta.roomId !== room.roomId || meta.seat === undefined) {
        sendError(ws, "هذا المقبس مرتبط بغرفة أخرى.", undefined, "DUPLICATE_HELLO");
        return;
      }
      const existing = this.matches.getSession(room.roomId)?.getSession(meta.seat);
      if (existing) {
        send(ws, {
          type: "welcome",
          sequence: this.matches.getSession(room.roomId)?.sequence ?? 0,
          seat: meta.seat,
          playerId: existing.playerId,
          reconnectToken: existing.reconnectToken,
          roomId: room.roomId,
        });
      }
      return;
    }
    if (typeof msg.key !== "string" || !this.rooms.verifyRoomKey(room, msg.key)) {
      sendError(ws, "مفتاح الغرفة غير صالح.", undefined, "INVALID_KEY");
      return;
    }

    const isLobby = room.mode === "lobby";
    if (isLobby) {
      const gates = this.getLobbyGates();
      if (!gates.livingLobbyEnabled) {
        sendError(ws, "الردهة الحية موقوفة مؤقتًا من لوحة الإدارة.", undefined, "LOBBY_DISABLED");
        ws.close(1008, "LOBBY_DISABLED");
        return;
      }
    }
    const guestIdentity = isLobby && msg.guestToken ? verifyGuestToken(msg.guestToken, this.guestSecret) : null;
    if (isLobby && guestIdentity && !this.getLobbyGates().allowGuestLobby) {
      sendError(ws, "دخول الضيوف إلى الردهة غير متاح حاليًا.", undefined, "GUESTS_DISABLED");
      ws.close(1008, "GUESTS_DISABLED");
      return;
    }
    const verifiedUser = isLobby && !guestIdentity ? meta.verifiedUser ?? null : null;
    const playerId = guestIdentity
      ? guestIdentity.playerId
      : verifiedUser
        ? verifiedUser.id
        : `player-${socketId}`;
    const displayName = guestIdentity
      ? guestIdentity.name
      : verifiedUser?.name?.trim() || msg.name;

    let seat: Seat;
    if (isLobby) {
      const joinResult = this.rooms.joinLobbyRoom(
        room,
        {
          playerId,
          name: displayName,
          avatarKey: guestIdentity?.avatarKey ?? verifiedUser?.avatarKey,
          gender: verifiedUser?.gender,
          level: verifiedUser?.level,
          title: verifiedUser?.title,
        },
        { key: msg.key, bypassKeyForPublic: false },
      );
      if (!joinResult.success || joinResult.seat === undefined) {
        sendError(ws, joinResult.error ?? "تعذر الانضمام للغرفة.", undefined, "JOIN_FAILED");
        return;
      }
      if (joinResult.displacedBotId) {
        this.onBotReleased?.([joinResult.displacedBotId]);
      }
      if (playerId === room.hostPlayerId) {
        this.clearWaitingHostGrace(room.roomId);
      }
      seat = joinResult.seat;
    } else {
      const joinResult = this.rooms.joinRoom(room.joinCode, playerId, displayName, msg.key);
      if (!joinResult.success || joinResult.seat === undefined) {
        sendError(ws, joinResult.error ?? "تعذر الانضمام للغرفة.", undefined, "JOIN_FAILED");
        return;
      }
      seat = joinResult.seat;
    }

    // Update socket meta
    const m = meta;
    m.state = "joined";
    m.playerId = playerId;
    m.seat = seat;
    m.roomId = room.roomId;
    const seatKey = `${room.roomId}:${seat}`;
    const previousSocketId = this.seatSockets.get(seatKey);
    if (previousSocketId && previousSocketId !== socketId) {
      this.sockets.get(previousSocketId)?.close(4000, "seat replaced");
    }
    this.seatSockets.set(seatKey, socketId);

    // Track socket in room
    if (!this.roomSockets.has(room.roomId)) {
      this.roomSockets.set(room.roomId, new Set());
    }
    this.roomSockets.get(room.roomId)!.add(socketId);

    // Register player in GameSession
    const existingSession = this.matches.getSession(room.roomId);
    const session = this.matches.getOrCreateSession(room.roomId, {
      targetScore: room.settings.targetScore,
      ruleset: room.settings.ruleset,
      turnTimerSeconds: room.settings.turnTimerSeconds,
      onStateChange: (state) => {
        if (this.rooms.getRoom(room.roomId)?.mode === "lobby") {
          this.notifyLobbyStateChange(room.roomId, state);
        } else {
          this.broadcastGameState(room.roomId);
        }
      },
    });
    if (isLobby && !existingSession) {
      this.matchRunner?.attachRoom(room.roomId, session);
    }

    const playerSession = session.joinSeat(seat, displayName, m.playerId);

    // Welcome response
    send(ws, {
      type: "welcome",
      sequence: session.sequence,
      seat,
      playerId: m.playerId,
      reconnectToken: playerSession.reconnectToken,
      roomId: room.roomId,
    });

    // Broadcast updated room state to all in room
    this.broadcastRoomState(room.roomId);
    if (isLobby) {
      this.onRoomUpdated?.(room.roomId);
    }

    // If game is already in progress, send current state to new joiner
    if (session.state.phase !== "home") {
      const viewerState = session.getViewerState(seat);
      send(ws, {
        type: "game_state",
        sequence: session.sequence,
        state: isLobby ? sanitizeOnlineMatchState(viewerState, room.seats, seat) : viewerState,
      });
    }

    if (isLobby) {
      this.replayChatHistory(ws, room.roomId);
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // reconnect: restore a disconnected player's seat
  // ──────────────────────────────────────────────────────────────────────────

  private handleReconnect(
    socketId: string,
    ws: WebSocket,
    msg: Extract<ReturnType<typeof normalizeClientMessage>, { type: "reconnect" }>,
  ): void {
    if (!msg) return;

    const session = this.matches.getSession(msg.roomId);
    if (!session) {
      sendError(ws, "الجلسة غير موجودة أو انتهت.", undefined, "SESSION_NOT_FOUND");
      return;
    }

    // Find the seat that has this playerId + reconnectToken
    const playerSessions = session.getAllSessions();
    const ps = playerSessions.find((s) => s.playerId === msg.playerId);
    if (!ps) {
      sendError(ws, "اللاعب غير موجود في هذه الجلسة.", undefined, "PLAYER_NOT_FOUND");
      return;
    }

    const room = this.rooms.getRoom(msg.roomId);
    if (room?.mode === "lobby") {
      const member = room.seats[ps.seat];
      if (!member || member.isVirtual || member.playerId !== msg.playerId || member.presence !== "reconnectable") {
        sendError(ws, "انتهت صلاحية المقعد، يرجى الانضمام مجددًا.", undefined, "RECONNECT_FAILED");
        return;
      }
    }

    const result = session.reconnectPlayer(ps.seat, msg.reconnectToken);
    if (!result.success) {
      sendError(ws, result.error ?? "فشلت إعادة الاتصال.", undefined, "RECONNECT_FAILED");
      return;
    }

    const reconnectedSeat = this.rooms.reconnectSeat(msg.roomId, msg.playerId);
    if (room?.mode === "lobby" && reconnectedSeat === null) {
      session.disconnectPlayer(ps.seat);
      sendError(ws, "انتهت صلاحية المقعد، يرجى الانضمام مجددًا.", undefined, "RECONNECT_FAILED");
      return;
    }
    if (room?.mode === "lobby" && msg.playerId === room.hostPlayerId) {
      this.clearWaitingHostGrace(msg.roomId);
    }

    // Update socket meta
    const m = this.meta.get(socketId)!;
    m.state = "joined";
    m.playerId = msg.playerId;
    m.seat = ps.seat;
    m.roomId = msg.roomId;
    if (room?.mode === "lobby") {
      this.matchRunner?.handlePlayerReconnect(msg.roomId, ps.seat);
    }
    const seatKey = `${msg.roomId}:${ps.seat}`;
    const previousSocketId = this.seatSockets.get(seatKey);
    if (previousSocketId && previousSocketId !== socketId) {
      this.sockets.get(previousSocketId)?.close(4000, "seat replaced");
    }
    this.seatSockets.set(seatKey, socketId);

    if (!this.roomSockets.has(msg.roomId)) {
      this.roomSockets.set(msg.roomId, new Set());
    }
    this.roomSockets.get(msg.roomId)!.add(socketId);

    // Send current game state
    if (result.viewerState) {
      send(ws, {
        type: "game_state",
        sequence: session.sequence,
        state:
          room?.mode === "lobby"
            ? sanitizeOnlineMatchState(result.viewerState, room.seats, ps.seat)
            : result.viewerState,
      });
    }

    this.broadcastRoomState(msg.roomId);
    if (room?.mode === "lobby") {
      this.replayChatHistory(ws, msg.roomId);
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // intent: player action
  // ──────────────────────────────────────────────────────────────────────────

  private handleIntent(
    socketId: string,
    ws: WebSocket,
    msg: Extract<ReturnType<typeof normalizeClientMessage>, { type: "intent" }>,
  ): void {
    if (!msg) return;

    const m = this.meta.get(socketId);
    if (!m || m.state !== "joined" || !m.roomId || m.seat === undefined) {
      sendError(ws, "يجب الانضمام للغرفة أولاً.", msg.requestId, "NOT_JOINED");
      return;
    }

    const session = this.matches.getSession(m.roomId);
    if (!session) {
      sendError(ws, "الجلسة غير موجودة.", msg.requestId, "SESSION_NOT_FOUND");
      return;
    }

    const room = this.rooms.getRoom(m.roomId);

    // Special: "ready" intent starts the game if host
    if (msg.intent.type === "ready") {
      if (!room) {
        sendError(ws, "الغرفة غير موجودة.", msg.requestId, "ROOM_NOT_FOUND");
        return;
      }
      if (room.hostPlayerId !== m.playerId) {
        sendError(ws, "فقط المضيف يمكنه بدء اللعبة.", msg.requestId, "NOT_HOST");
        return;
      }
      if (!this.rooms.canStart(m.roomId)) {
        sendError(
          ws,
          room.mode === "lobby"
            ? "يجب وجود لاعب واحد على الأقل لبدء اللعبة."
            : "يجب أن يكون هناك لاعبان على الأقل لبدء اللعبة.",
          msg.requestId,
          "NOT_READY",
        );
        return;
      }
      if (session.state.phase !== "home") {
        sendError(ws, "المباراة بدأت بالفعل.", msg.requestId, "NOT_STARTABLE");
        return;
      }

      if (room.mode === "lobby") {
        this.startLobbyMatch(m.roomId);
        return;
      }

      // Build player configs from room seats (legacy mode)
      const playerConfigs = Object.fromEntries(
        ([0, 1, 2, 3] as Seat[]).map((seat) => {
          const member = room.seats[seat];
          return [seat, {
            name: member?.name ?? `لاعب ${seat + 1}`,
            isHuman: !(member?.isVirtual ?? true),
            personaId: member?.personaId,
          }];
        }),
      ) as Parameters<typeof session.startMatch>[0];

      session.startMatch(playerConfigs);
      room.status = "in_game";
      return; // onStateChange callback will broadcast
    }

    if (room?.mode === "lobby") {
      if (msg.intent.type === "reserveSeat") {
        const res = this.rooms.setSeatReserved(m.roomId, m.playerId ?? "", msg.intent.seat, msg.intent.reserved);
        if (!res.success) {
          sendError(ws, res.error ?? "تعذر تعديل حجز المقعد.", msg.requestId, "RESERVE_FAILED");
          return;
        }
        this.broadcastRoomState(m.roomId);
        this.onRoomUpdated?.(m.roomId);
        return;
      }

      if (msg.intent.type === "swapSeat") {
        const { fromSeat, toSeat } = msg.intent;
        const sidA = this.seatSockets.get(`${m.roomId}:${fromSeat}`);
        const sidB = this.seatSockets.get(`${m.roomId}:${toSeat}`);
        const res = this.rooms.swapLobbySeats(m.roomId, m.playerId ?? "", fromSeat, toSeat);
        if (!res.success) {
          sendError(ws, res.error ?? "تعذر تبديل المقاعد.", msg.requestId, "SWAP_FAILED");
          return;
        }
        if (fromSeat !== toSeat) {
          this.seatSockets.delete(`${m.roomId}:${fromSeat}`);
          this.seatSockets.delete(`${m.roomId}:${toSeat}`);
          if (sidA) {
            this.seatSockets.set(`${m.roomId}:${toSeat}`, sidA);
            const metaA = this.meta.get(sidA);
            if (metaA) metaA.seat = toSeat;
          }
          if (sidB) {
            this.seatSockets.set(`${m.roomId}:${fromSeat}`, sidB);
            const metaB = this.meta.get(sidB);
            if (metaB) metaB.seat = fromSeat;
          }
          session.leaveSeat(fromSeat);
          session.leaveSeat(toSeat);
          for (const targetSeat of [fromSeat, toSeat] as Seat[]) {
            const member = room.seats[targetSeat];
            if (!member || member.presence === "reserved" || member.isVirtual) continue;
            const seatSession = session.joinSeat(targetSeat, member.name, member.playerId);
            const targetSid = this.seatSockets.get(`${m.roomId}:${targetSeat}`);
            const targetWs = targetSid ? this.sockets.get(targetSid) : undefined;
            if (targetWs) {
              send(targetWs, {
                type: "welcome",
                sequence: session.sequence,
                seat: targetSeat,
                playerId: seatSession.playerId,
                reconnectToken: seatSession.reconnectToken,
                roomId: m.roomId,
              });
            }
          }
        }
        this.broadcastRoomState(m.roomId);
        this.onRoomUpdated?.(m.roomId);
        return;
      }

      if (msg.intent.type === "kickSeat") {
        const targetSeat = msg.intent.seat;
        const res = this.rooms.kickLobbySeat(m.roomId, m.playerId ?? "", targetSeat);
        if (!res.success) {
          sendError(ws, res.error ?? "تعذر إخراج اللاعب.", msg.requestId, "KICK_FAILED");
          return;
        }
        if (res.releasedBotIds.length > 0) {
          this.onBotReleased?.(res.releasedBotIds);
        }
        session.leaveSeat(targetSeat);
        if (res.kickedPlayerId) {
          const seatKey = `${m.roomId}:${targetSeat}`;
          const targetSid = this.seatSockets.get(seatKey);
          this.seatSockets.delete(seatKey);
          if (targetSid) {
            this.roomSockets.get(m.roomId)?.delete(targetSid);
            const targetMeta = this.meta.get(targetSid);
            const targetWs = this.sockets.get(targetSid);
            if (targetMeta) {
              targetMeta.state = "closed";
              targetMeta.roomId = undefined;
              targetMeta.seat = undefined;
            }
            if (targetWs) {
              sendError(targetWs, "تم إخراجك من الغرفة بواسطة المضيف.", undefined, "KICKED");
              try {
                targetWs.close(4001, "KICKED");
              } catch {
                // المقبس مغلق أصلًا.
              }
            }
          }
        }
        this.broadcastRoomState(m.roomId);
        this.onRoomUpdated?.(m.roomId);
        return;
      }

      if (msg.intent.type === "readyNextRound") {
        this.matchRunner?.markHumanReadyNextRound(m.roomId, m.seat);
        return;
      }

      if (msg.intent.type === "rematchVote") {
        if (room.status !== "finished") {
          sendError(ws, "لا يمكن التصويت قبل انتهاء المباراة.", msg.requestId, "REMATCH_UNAVAILABLE");
          return;
        }
        let votes = this.rematchVotesByRoom.get(m.roomId);
        if (!votes) {
          votes = new Set<Seat>();
          this.rematchVotesByRoom.set(m.roomId, votes);
        }
        if (msg.intent.vote) {
          votes.add(m.seat);
        } else {
          votes.delete(m.seat);
        }
        const connectedHumans = ([0, 1, 2, 3] as Seat[]).filter((seat) => {
          const member = room.seats[seat];
          return member !== null && !member.isVirtual && member.presence === "human" && member.isConnected;
        });
        if (connectedHumans.length > 0 && connectedHumans.every((seat) => votes!.has(seat))) {
          if (!this.executeLobbyRematch(m.roomId)) {
            sendError(ws, "لا يمكن إعادة المباراة قبل اكتمالها.", msg.requestId, "REMATCH_UNAVAILABLE");
          }
          return;
        }
        this.broadcastRoomState(m.roomId);
        return;
      }

      if (msg.intent.type === "rematch") {
        if (room.hostPlayerId !== m.playerId) {
          sendError(ws, "إعادة المباراة من صلاحية المضيف فقط.", msg.requestId, "NOT_HOST");
          return;
        }
        if (!this.executeLobbyRematch(m.roomId)) {
          sendError(ws, "لا يمكن إعادة المباراة قبل اكتمالها.", msg.requestId, "REMATCH_UNAVAILABLE");
        }
        return;
      }
    }

    if ((msg.intent.type === "nextTrick" || msg.intent.type === "nextRound") && room?.hostPlayerId !== m.playerId) {
      sendError(ws, "تقديم اللعب من صلاحية المضيف فقط.", msg.requestId, "NOT_HOST");
      return;
    }
    const hostSeat = room
      ? ([0, 1, 2, 3] as Seat[]).find((seat) => room.seats[seat]?.playerId === room.hostPlayerId) ?? null
      : null;
    const result = session.handleIntent(m.seat, msg.intent, msg.requestId, { hostSeat });
    if (!result.success) {
      sendError(ws, result.error ?? "حركة غير صالحة.", msg.requestId, "INVALID_INTENT");
    }
    // onStateChange callback broadcasts to all players automatically
  }

  private clearRematchState(roomId: string): void {
    const timers = this.rematchBotTimersByRoom.get(roomId);
    if (timers) {
      for (const timer of timers) {
        clearTimeout(timer);
      }
      this.rematchBotTimersByRoom.delete(roomId);
    }
    this.rematchVotesByRoom.delete(roomId);
  }

  private scheduleBotRematchVotes(roomId: string): void {
    const room = this.rooms.getRoom(roomId);
    if (!room || room.mode !== "lobby" || room.status !== "finished") return;
    const botSeats = this.getBotSeatDescriptors(roomId);
    if (botSeats.length === 0) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (const bot of botSeats) {
      const delayMs = 900 + Math.floor(Math.random() * 1300);
      const timer = setTimeout(() => {
        const latestRoom = this.rooms.getRoom(roomId);
        if (!latestRoom || latestRoom.status !== "finished") return;
        let votes = this.rematchVotesByRoom.get(roomId);
        if (!votes) {
          votes = new Set<Seat>();
          this.rematchVotesByRoom.set(roomId, votes);
        }
        votes.add(bot.seat);
        this.broadcastRoomState(roomId);
      }, delayMs);
      timer.unref?.();
      timers.push(timer);
    }
    this.rematchBotTimersByRoom.set(roomId, timers);
  }

  private executeLobbyRematch(roomId: string): boolean {
    const room = this.rooms.getRoom(roomId);
    if (!room || room.mode !== "lobby") return false;
    this.clearRematchState(roomId);
    const fresh = this.matchRunner?.rematch(roomId);
    if (!fresh) return false;
    if (this.matches.getSession(roomId) !== fresh) {
      this.matches.replaceSession(roomId, fresh);
    }
    room.status = "in_game";
    room.updatedAt = Date.now();
    // Push fresh welcome with updated reconnectToken for each seated socket in the room.
    const socketIds = this.roomSockets.get(roomId);
    if (socketIds) {
      for (const sid of socketIds) {
        const clientMeta = this.meta.get(sid);
        const clientWs = this.sockets.get(sid);
        if (!clientWs || clientMeta?.seat === undefined) continue;
        const seatSession = fresh.getSession(clientMeta.seat);
        if (seatSession) {
          send(clientWs, {
            type: "welcome",
            sequence: fresh.sequence,
            seat: clientMeta.seat,
            playerId: seatSession.playerId,
            reconnectToken: seatSession.reconnectToken,
            roomId,
          });
        }
      }
    }
    this.broadcastRoomState(roomId);
    this.broadcastGameState(roomId);
    this.onRoomUpdated?.(roomId);
    return true;
  }

  private getBotSeatDescriptors(roomId: string): BotSeatDescriptor[] {
    const room = this.rooms.getRoom(roomId);
    if (!room) return [];
    const bots: BotSeatDescriptor[] = [];
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      const member = room.seats[seat];
      if (member && member.isVirtual && member.presence === "bot") {
        bots.push({
          seat,
          name: member.name,
          personaId: member.personaId,
        });
      }
    }
    return bots;
  }

  private broadcastChatMessage(roomId: string, chat: ChatBroadcastMessage): boolean {
    const socketIds = this.roomSockets.get(roomId);
    if (!socketIds || socketIds.size === 0) return false;
    const cleanPayload: ServerMessage = {
      type: "chat_message",
      id: chat.id,
      seat: chat.seat,
      senderName: chat.senderName,
      ...(chat.text ? { text: chat.text } : {}),
      ...(chat.emoteId ? { emoteId: chat.emoteId } : {}),
      timestamp: chat.timestamp,
    };
    let sentCount = 0;
    for (const sid of socketIds) {
      const target = this.sockets.get(sid);
      if (target) {
        send(target, cleanPayload);
        sentCount += 1;
      }
    }
    return sentCount > 0;
  }

  /**
   * Broadcasts a sanitized greeting from an invited simulated player joining a lobby room.
   */
  public sendBotGreeting(roomId: string, seat: Seat, botName: string, greeting?: string): boolean {
    if (!this.getBotChatEnabled()) return false;
    const room = this.rooms.getRoom(roomId);
    if (!room || room.mode !== "lobby") return false;
    const message = this.chatCoordinator.createBotGreetingMessage(roomId, seat, botName, greeting);
    if (!message) return false;
    return this.broadcastChatMessage(roomId, message);
  }

  /**
   * Clears per-room chat history, cooldowns, moment deduplication, and pending bot timers.
   */
  public cleanupRoomChat(roomId: string): void {
    this.lastChatMomentKeyByRoom.delete(roomId);
    this.chatCoordinator.destroyRoom(roomId);
  }

  private handleChatSend(
    socketId: string,
    ws: WebSocket,
    msg: Extract<ReturnType<typeof normalizeClientMessage>, { type: "chat_send" }>,
  ): void {
    if (!msg) return;
    const m = this.meta.get(socketId);
    if (!m || m.state !== "joined" || !m.roomId || m.seat === undefined) {
      sendError(ws, "يجب الانضمام للغرفة أولاً.", msg.requestId, "NOT_JOINED");
      return;
    }
    const room = this.rooms.getRoom(m.roomId);
    const socketIds = this.roomSockets.get(m.roomId);
    if (!room || !socketIds) return;

    const mutedUntilRaw = m.verifiedUser?.chatMutedUntil;
    if (mutedUntilRaw) {
      const mutedUntilMs = mutedUntilRaw instanceof Date ? mutedUntilRaw.getTime() : new Date(mutedUntilRaw).getTime();
      if (Number.isFinite(mutedUntilMs) && mutedUntilMs > Date.now()) {
        const reason = m.verifiedUser?.chatMuteReason?.trim();
        sendError(
          ws,
          reason ? `المحادثة مكتومة من الإدارة: ${reason}` : "المحادثة مكتومة مؤقتًا من الإدارة.",
          msg.requestId,
          "CHAT_MUTED",
        );
        return;
      }
    }

    const senderName = room.seats[m.seat]?.name || `لاعب ${m.seat + 1}`;
    const isLobby = room.mode === "lobby";
    const botSeats = isLobby ? this.getBotSeatDescriptors(m.roomId) : [];
    const botChatEnabled = isLobby ? this.getBotChatEnabled() : false;
    const session = this.matches.getSession(m.roomId);
    const seatNames: Partial<Record<Seat, string>> = {};
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      const member = room.seats[seat];
      if (member && member.presence !== "reserved" && member.name) {
        seatNames[seat] = member.name;
      }
    }

    const result = this.chatCoordinator.handleHumanMessage(
      m.roomId,
      m.seat,
      senderName,
      msg.text,
      msg.emoteId,
      botSeats,
      botChatEnabled,
      {
        senderKey: m.playerId ?? `seat:${m.seat}`,
        matchState: session && session.state.phase !== "home" ? session.state : undefined,
        seatNames,
      },
    );

    if (!result.broadcast) {
      if (result.error) {
        sendError(ws, result.error, msg.requestId, result.errorCode ?? "CHAT_ERROR");
      }
      return;
    }

    this.broadcastChatMessage(m.roomId, result.broadcast);

    const roomId = m.roomId;
    const senderSeat = m.seat;
    let cancelPendingFallback: (() => void) | null = null;
    let fallbackFired = false;

    if (result.scheduledBotReply) {
      cancelPendingFallback = this.chatCoordinator.scheduleReply(roomId, result.scheduledBotReply, (replyMsg) => {
        fallbackFired = true;
        if (!this.rooms.getRoom(roomId)) return;
        this.broadcastChatMessage(roomId, replyMsg);
      });
    }

    const shouldTrySemantic =
      isLobby &&
      botChatEnabled &&
      botSeats.length > 0 &&
      Boolean(result.broadcast.text) &&
      !result.broadcast.emoteId &&
      (!result.scheduledBotReply || result.scheduledBotReply.intent === "fallback");

    if (shouldTrySemantic && result.broadcast.text) {
      const matchState = session && session.state.phase !== "home" ? session.state : undefined;
      void this.chatCoordinator
        .classifyWithSemanticFallback(result.broadcast.text)
        .then((semantic) => {
          if (!semantic?.intent || fallbackFired || !this.rooms.getRoom(roomId)) return;
          const upgraded = this.chatCoordinator.buildReplyForSemanticIntent(
            roomId,
            semantic.intent,
            senderSeat,
            result.broadcast!.senderName,
            this.getBotSeatDescriptors(roomId),
            this.getBotChatEnabled(),
            { matchState, seatNames, ignoreCooldown: Boolean(cancelPendingFallback) },
          );
          if (!upgraded) return;
          cancelPendingFallback?.();
          this.chatCoordinator.scheduleReply(roomId, upgraded, (replyMsg) => {
            if (!this.rooms.getRoom(roomId)) return;
            this.broadcastChatMessage(roomId, replyMsg);
          });
        })
        .catch(() => undefined);
    }
  }

  /**
   * يبدأ مباراة غرفة الردهة الحية (سواء بطلب المضيف أو بالعد التنازلي التلقائي من LobbySimulator).
   */
  public startLobbyMatch(roomId: string): boolean {
    const room = this.rooms.getRoom(roomId);
    if (!room || room.mode !== "lobby") return false;

    const existingSession = this.matches.getSession(roomId);
    const session = this.matches.getOrCreateSession(roomId, {
      targetScore: room.settings.targetScore,
      ruleset: room.settings.ruleset,
      turnTimerSeconds: room.settings.turnTimerSeconds,
      onStateChange: (state) => {
        if (this.rooms.getRoom(roomId)?.mode === "lobby") {
          this.notifyLobbyStateChange(roomId, state);
        } else {
          this.broadcastGameState(roomId);
        }
      },
    });
    if (!existingSession) {
      this.matchRunner?.attachRoom(roomId, session);
    }
    if (session.state.phase !== "home") {
      return false;
    }

    if (this.acquireBotForSeat) {
      for (const seat of [0, 1, 2, 3] as Seat[]) {
        const existingMember = room.seats[seat];
        if (existingMember !== null && existingMember.presence !== "reserved") continue;
        if (existingMember?.presence === "reserved") {
          room.seats[seat] = null;
        }
        const bot = this.acquireBotForSeat(room, seat);
        if (bot) {
          const claimed = this.rooms.addBotToSeat(roomId, bot, { seat, invited: false });
          if (claimed === null) {
            this.onBotReleased?.([bot.publicId]);
          }
        }
      }
    }

    const playerConfigs = Object.fromEntries(
      ([0, 1, 2, 3] as Seat[]).map((seat) => {
        const member = room.seats[seat];
        const isOccupied = member !== null && member.presence !== "reserved";
        const isHuman = isOccupied && !member.isVirtual;
        return [seat, {
          name: isOccupied && member.name ? member.name : `لاعب ${seat + 1}`,
          isHuman,
          personaId: member?.personaId,
        }];
      }),
    ) as Parameters<typeof session.startMatch>[0];

    for (const seat of [0, 1, 2, 3] as Seat[]) {
      const member = room.seats[seat];
      if (member && member.presence !== "reserved" && !session.getSession(seat)) {
        session.joinSeat(seat, member.name, member.playerId);
      }
    }

    room.status = "in_game";
    room.autoStartAt = null;
    room.autoFillNextAt = null;
    session.startMatch(playerConfigs);
    this.broadcastRoomState(roomId);
    this.onRoomUpdated?.(roomId);
    return true;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Broadcast helpers
  // ──────────────────────────────────────────────────────────────────────────

  /**
   * Sends online_room_state (zero bot-leak, Ruling #1) for lobby rooms,
   * or legacy room_state untouched for all non-lobby rooms.
   */
  private broadcastRoomState(roomId: string, excludeSocketId?: string): void {
    const room = this.rooms.getRoom(roomId);
    if (!room) return;

    const socketIds = this.roomSockets.get(roomId);
    if (!socketIds) return;

    const canStart = this.rooms.canStart(roomId);

    if (room.mode === "lobby") {
      const hostSeat =
        ([0, 1, 2, 3] as Seat[]).find((seat) => room.seats[seat]?.playerId === room.hostPlayerId) ?? null;
      const onlineMembers = sanitizeOnlineRoomMembers(room);
      const onlineMsg: ServerMessage = {
        type: "online_room_state",
        sequence: 0,
        roomId,
        title: room.title,
        visibility: room.visibility,
        targetScore: room.settings.targetScore,
        status: room.status,
        hostSeat,
        autoStartAt: room.autoStartAt ?? null,
        members: onlineMembers,
        canStart,
        ...(room.status === "finished"
          ? {
              rematchVotes: Array.from(this.rematchVotesByRoom.get(roomId) ?? []).sort((a, b) => a - b),
            }
          : {}),
      };
      for (const sid of socketIds) {
        if (sid === excludeSocketId) continue;
        const ws = this.sockets.get(sid);
        if (ws) send(ws, onlineMsg);
      }
      return;
    }

    const members = ([0, 1, 2, 3] as Seat[]).map((seat) => {
      const s = room.seats[seat];
      return {
        seat,
        name: s?.name ?? `لاعب ${seat + 1}`,
        connected: s?.isConnected ?? false,
        isVirtual: s?.isVirtual ?? true,
        personaId: s?.personaId,
      };
    });

    for (const sid of socketIds) {
      if (sid === excludeSocketId) continue;
      const ws = this.sockets.get(sid);
      if (ws) {
        send(ws, {
          type: "room_state",
          sequence: 0,
          roomId,
          members,
          canStart,
        });
      }
    }
  }

  /** Re-broadcasts current room state for a room (e.g. when an invited player joins). */
  public notifyRoomState(roomId: string): void {
    this.broadcastRoomState(roomId);
  }

  /** Re-broadcasts current game state for a room (used after rematch swaps sessions). */
  public notifyGameState(roomId: string): void {
    this.broadcastGameState(roomId);
  }

  private maybeScheduleMatchMomentChat(roomId: string, state: MatchState): void {
    if (!this.getBotChatEnabled()) return;
    const botSeats = this.getBotSeatDescriptors(roomId);
    if (botSeats.length === 0) return;

    let moment: RoomChatMoment | null = null;
    let momentKey: string | null = null;
    let preferredSeat: Seat | undefined;

    if (state.status === "completed") {
      moment = "match_win";
      momentKey = `${state.matchId}:completed`;
      const winningTeam = state.scores[0] >= state.scores[1] ? 0 : 1;
      preferredSeat = botSeats.find((b) => b.seat % 2 === winningTeam)?.seat;
    } else if (state.phase === "roundResult" && state.roundSummary) {
      moment = state.roundSummary.madeContract ? "contract_made" : "contract_broken";
      momentKey = `${state.matchId}:round:${state.round}`;
      preferredSeat = botSeats.find((b) => b.seat % 2 === state.roundSummary!.bidderTeam)?.seat;
    } else if (state.phase === "trickResult" && state.lastTrick) {
      const trump = state.bidding.trumpSuit;
      if (
        trump &&
        state.lastTrick.leadSuit !== trump &&
        state.lastTrick.plays.some((p) => p.card.suit === trump)
      ) {
        moment = "trump_cut";
        momentKey = `${state.matchId}:r${state.round}:t${state.matchLog.tricks.length}`;
        preferredSeat = botSeats.find((b) => b.seat === state.lastTrick!.winnerId)?.seat;
      }
    }

    if (!moment || !momentKey) return;
    if (this.lastChatMomentKeyByRoom.get(roomId) === momentKey) return;

    const scheduled = this.chatCoordinator.handleMatchMoment(roomId, moment, botSeats, true, {
      matchState: state,
      preferredSeat,
    });
    if (!scheduled) return;

    this.lastChatMomentKeyByRoom.set(roomId, momentKey);
    this.chatCoordinator.scheduleReply(roomId, scheduled, (replyMsg) => {
      if (!this.rooms.getRoom(roomId)) return;
      this.broadcastChatMessage(roomId, replyMsg);
    });
  }

  /** Handles lobby state updates including transitioning completed matches to room.status="finished". */
  public notifyLobbyStateChange(roomId: string, state: MatchState): void {
    const room = this.rooms.getRoom(roomId);
    if (room?.mode === "lobby" && state.status === "completed" && room.status !== "finished") {
      this.clearRematchState(roomId);
      room.status = "finished";
      room.updatedAt = Date.now();
      this.broadcastRoomState(roomId);
      this.scheduleBotRematchVotes(roomId);
      this.onRoomUpdated?.(roomId);
      if (this.onOnlineMatchCompleted) {
        const winnerTeam: 0 | 1 = state.scores[0] >= state.scores[1] ? 0 : 1;
        const seats = ([0, 1, 2, 3] as Seat[]).flatMap((seat) => {
          const member = room.seats[seat];
          if (!member) return [];
          return [{
            seat,
            playerId: member.playerId,
            isVirtual: member.isVirtual,
            presence: member.presence,
          }];
        });
        void Promise.resolve(
          this.onOnlineMatchCompleted({
            roomId,
            matchId: state.matchId,
            winnerTeam,
            scores: [state.scores[0], state.scores[1]],
            seats,
          }),
        ).catch(() => undefined);
      }
    }
    this.broadcastGameState(roomId);
    if (room?.mode === "lobby") {
      this.maybeScheduleMatchMomentChat(roomId, state);
      this.matchRunner?.onStateChange(roomId, state);
    }
  }

  /** Sends each player their own sanitized game_state. */
  private broadcastGameState(roomId: string): void {
    const session = this.matches.getSession(roomId);
    if (!session) return;

    const socketIds = this.roomSockets.get(roomId);
    if (!socketIds) return;

    const room = this.rooms.getRoom(roomId);
    const isLobby = room?.mode === "lobby";

    for (const sid of socketIds) {
      const m = this.meta.get(sid);
      const ws = this.sockets.get(sid);
      if (!ws || m?.seat === undefined) continue;

      const viewerState = session.getViewerState(m.seat);
      send(ws, {
        type: "game_state",
        sequence: session.sequence,
        state: isLobby && room ? sanitizeOnlineMatchState(viewerState, room.seats, m.seat) : viewerState,
      });
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Heartbeat (keep-alive)
  // ──────────────────────────────────────────────────────────────────────────

  private heartbeat(): void {
    for (const [socketId, ws] of this.sockets) {
      const m = this.meta.get(socketId);
      if (!m) continue;

      if (!m.isAlive) {
        // No pong received → terminate
        ws.terminate();
        this.onClose(socketId);
        continue;
      }

      m.isAlive = false;
      ws.ping();
    }
  }

  /**
   * يغلق كل مقابس غرفة برسالة خطأ عربية ثم يقطع الاتصال (1008).
   * يُستدعى من RoomManager.forceCloseRoom قبل حذف الغرفة؛ معالج
   * onClose ينظّف المقاعد بعدها (الغرفة محذوفة أصلاً فينتهي بلا أثر).
   * يعيد عدد المقابس التي أُغلقت.
   */
  closeRoomSockets(roomId: string, message: string): number {
    this.clearRematchState(roomId);
    this.cleanupRoomChat(roomId);
    const socketIds = this.roomSockets.get(roomId);
    if (!socketIds || socketIds.size === 0) return 0;
    let closed = 0;
    for (const socketId of Array.from(socketIds)) {
      const ws = this.sockets.get(socketId);
      if (!ws) continue;
      sendError(ws, message, undefined, "ROOM_CLOSED");
      try {
        ws.close(1008, "ROOM_CLOSED");
      } catch {
        // المقبس مغلق أصلاً — ينظّفه onClose.
      }
      closed += 1;
    }
    return closed;
  }

  private clearWaitingHostGrace(roomId: string): void {
    const timer = this.waitingHostGraceTimers.get(roomId);
    if (!timer) return;
    clearTimeout(timer);
    this.waitingHostGraceTimers.delete(roomId);
  }

  private replayChatHistory(ws: WebSocket, roomId: string): void {
    const history = this.chatCoordinator.getRoomHistory(roomId);
    for (const chat of history) {
      const payload: ServerMessage = {
        type: "chat_message",
        id: chat.id,
        seat: chat.seat,
        senderName: chat.senderName,
        ...(chat.text ? { text: chat.text } : {}),
        ...(chat.emoteId ? { emoteId: chat.emoteId } : {}),
        timestamp: chat.timestamp,
      };
      send(ws, payload);
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Shutdown
  // ──────────────────────────────────────────────────────────────────────────

  destroy(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    for (const timer of this.waitingHostGraceTimers.values()) {
      clearTimeout(timer);
    }
    this.waitingHostGraceTimers.clear();
    for (const timers of this.rematchBotTimersByRoom.values()) {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    }
    this.rematchBotTimersByRoom.clear();
    this.rematchVotesByRoom.clear();
    this.lastChatMomentKeyByRoom.clear();
    this.chatCoordinator.destroy();
    this.rateLimiter.destroy();
    this.httpServer.removeListener("upgrade", this.upgradeHandler);
    this.wss.close();
  }
}
