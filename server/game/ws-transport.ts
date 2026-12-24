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
import { RoomManager } from "./room-manager";
import { MatchManager } from "./match-manager";
import { WsRateLimiter, type RateLimiterOptions } from "./ws-rate-limiter";
import { resolveClientIp } from "../_core/client-ip";
import {
  normalizeClientMessage,
  PROTOCOL_VERSION,
} from "../../lib/tarneeb/network-protocol";
import type { ServerMessage } from "../../lib/tarneeb/network-protocol";
import type { Seat } from "../../lib/tarneeb/types";

export interface WsTransportOptions extends RateLimiterOptions {
  trustedProxyCidrs?: readonly string[];
}

// ────────────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────────────

interface SocketMeta {
  socketId: string;
  state: "new" | "joined" | "closed";
  playerId?: string;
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
    const { trustedProxyCidrs = [], ...rateLimiterOptions } = options ?? {};
    this.trustedProxyCidrs = trustedProxyCidrs;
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
      this.wss.handleUpgrade(request, socket, head, (ws) => this.onConnection(ws, request));
    };
    httpServer.on("upgrade", this.upgradeHandler);

    // Heartbeat every 30 s to detect dead connections
    this.heartbeatInterval = setInterval(() => this.heartbeat(), 30_000);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Connection lifecycle
  // ──────────────────────────────────────────────────────────────────────────

  private onConnection(ws: WebSocket, req: IncomingMessage): void {
    const socketId = nextSocketId();
    const m: SocketMeta = {
      socketId,
      state: "new",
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
    if (m.roomId && m.seat !== undefined) {
      const seatKey = `${m.roomId}:${m.seat}`;
      if (this.seatSockets.get(seatKey) === socketId) {
        this.seatSockets.delete(seatKey);
        this.matches.getSession(m.roomId)?.disconnectPlayer(m.seat);
        this.rooms.markSeatDisconnected(m.roomId, m.playerId ?? "");
        this.broadcastRoomState(m.roomId, socketId);
      }
    }
    if (m.roomId) this.roomSockets.get(m.roomId)?.delete(socketId);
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

    const joinResult = this.rooms.joinRoom(room.joinCode, `player-${socketId}`, msg.name, msg.key);
    if (!joinResult.success || joinResult.seat === undefined) {
      sendError(ws, joinResult.error ?? "تعذر الانضمام للغرفة.", undefined, "JOIN_FAILED");
      return;
    }

    // Update socket meta
    const m = meta;
    m.state = "joined";
    m.playerId = `player-${socketId}`;
    m.seat = joinResult.seat;
    m.roomId = room.roomId;
    const seatKey = `${room.roomId}:${joinResult.seat}`;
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
    const session = this.matches.getOrCreateSession(room.roomId, {
      targetScore: room.settings.targetScore,
      ruleset: room.settings.ruleset,
      turnTimerSeconds: room.settings.turnTimerSeconds,
      onStateChange: (state) => this.broadcastGameState(room.roomId),
    });

    const playerSession = session.joinSeat(joinResult.seat, msg.name, m.playerId);

    // Welcome response
    send(ws, {
      type: "welcome",
      sequence: session.sequence,
      seat: joinResult.seat,
      playerId: m.playerId,
      reconnectToken: playerSession.reconnectToken,
      roomId: room.roomId,
    });

    // Broadcast updated room state to all in room
    this.broadcastRoomState(room.roomId);

    // If game is already in progress, send current state to new joiner
    if (session.state.phase !== "home") {
      send(ws, {
        type: "game_state",
        sequence: session.sequence,
        state: session.getViewerState(joinResult.seat),
      });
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

    const result = session.reconnectPlayer(ps.seat, msg.reconnectToken);
    if (!result.success) {
      sendError(ws, result.error ?? "فشلت إعادة الاتصال.", undefined, "RECONNECT_FAILED");
      return;
    }

    // Update socket meta
    const m = this.meta.get(socketId)!;
    m.state = "joined";
    m.playerId = msg.playerId;
    m.seat = ps.seat;
    m.roomId = msg.roomId;
    this.rooms.reconnectSeat(msg.roomId, msg.playerId);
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
        state: result.viewerState,
      });
    }

    this.broadcastRoomState(msg.roomId);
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

    // Special: "ready" intent starts the game if host
    if (msg.intent.type === "ready") {
      const room = this.rooms.getRoom(m.roomId);
      if (!room) {
        sendError(ws, "الغرفة غير موجودة.", msg.requestId, "ROOM_NOT_FOUND");
        return;
      }
      if (room.hostPlayerId !== m.playerId) {
        sendError(ws, "فقط المضيف يمكنه بدء اللعبة.", msg.requestId, "NOT_HOST");
        return;
      }
      if (!this.rooms.canStart(m.roomId)) {
        sendError(ws, "يجب أن يكون هناك لاعبان على الأقل لبدء اللعبة.", msg.requestId, "NOT_READY");
        return;
      }
      if (session.state.phase !== "home") {
        sendError(ws, "المباراة بدأت بالفعل.", msg.requestId, "NOT_STARTABLE");
        return;
      }

      // Build player configs from room seats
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
      this.rooms.getRoom(m.roomId)!.status = "in_game";
      return; // onStateChange callback will broadcast
    }

    if ((msg.intent.type === "nextTrick" || msg.intent.type === "nextRound") && this.rooms.getRoom(m.roomId)?.hostPlayerId !== m.playerId) {
      sendError(ws, "تقديم اللعب من صلاحية المضيف فقط.", msg.requestId, "NOT_HOST");
      return;
    }
    const room = this.rooms.getRoom(m.roomId);
    const hostSeat = room
      ? ([0, 1, 2, 3] as Seat[]).find((seat) => room.seats[seat]?.playerId === room.hostPlayerId) ?? null
      : null;
    const result = session.handleIntent(m.seat, msg.intent, msg.requestId, { hostSeat });
    if (!result.success) {
      sendError(ws, result.error ?? "حركة غير صالحة.", msg.requestId, "INVALID_INTENT");
    }
    // onStateChange callback broadcasts to all players automatically
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Broadcast helpers
  // ──────────────────────────────────────────────────────────────────────────

  /** Sends room_state to every socket in the room. */
  private broadcastRoomState(roomId: string, excludeSocketId?: string): void {
    const room = this.rooms.getRoom(roomId);
    if (!room) return;

    const socketIds = this.roomSockets.get(roomId);
    if (!socketIds) return;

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

    const canStart = this.rooms.canStart(roomId);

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

  /** Sends each player their own sanitized game_state. */
  private broadcastGameState(roomId: string): void {
    const session = this.matches.getSession(roomId);
    if (!session) return;

    const socketIds = this.roomSockets.get(roomId);
    if (!socketIds) return;

    for (const sid of socketIds) {
      const m = this.meta.get(sid);
      const ws = this.sockets.get(sid);
      if (!ws || m?.seat === undefined) continue;

      send(ws, {
        type: "game_state",
        sequence: session.sequence,
        state: session.getViewerState(m.seat),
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

  // ──────────────────────────────────────────────────────────────────────────
  // Shutdown
  // ──────────────────────────────────────────────────────────────────────────

  destroy(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    this.rateLimiter.destroy();
    this.httpServer.removeListener("upgrade", this.upgradeHandler);
    this.wss.close();
  }
}
