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
import { RoomManager } from "./room-manager";
import { MatchManager } from "./match-manager";
import { WsRateLimiter } from "./ws-rate-limiter";
import {
  normalizeClientMessage,
  PROTOCOL_VERSION,
} from "../../lib/tarneeb/network-protocol";
import type { ServerMessage } from "../../lib/tarneeb/network-protocol";
import type { Seat } from "../../lib/tarneeb/types";

// ────────────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────────────

interface SocketMeta {
  socketId: string;
  /**
   * دورة حياة المقبس الصريحة:
   * - "new": متصل ولم يُصادَق بعد (يُسمح بـ hello/reconnect فقط).
   * - "joined": انضم لغرفة (يُسمح بالنوايا).
   * - "closed": انتهى (أُبطل باستبدال أو أُغلق).
   */
  state: "new" | "joined" | "closed";
  /** Set after a successful "hello" or "reconnect" */
  playerId?: string;
  seat?: Seat;
  roomId?: string;
  /** Remote IP captured at connection (for aggregate rate limiting). */
  ip?: string;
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
  private readonly rooms: RoomManager;
  private readonly matches: MatchManager;

  /** Maps socketId → SocketMeta */
  private readonly meta = new Map<string, SocketMeta>();
  /** Maps socketId → WebSocket */
  private readonly sockets = new Map<string, WebSocket>();
  /** Maps roomId → Set of socketIds in that room */
  private readonly roomSockets = new Map<string, Set<string>>();
  /**
   * المقبس الموثوق لكل مقعد (roomId:seat → socketId). عند إعادة اتصال
   * صالحة يُبطل القديم ويحل الجديد محله — لا مقبسان فعّالان لمقعد واحد أبدًا.
   */
  private readonly seatSockets = new Map<string, string>();

  /** Heartbeat interval handle */
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;

  /** Per-socket rate limiter: max 30 messages/second */
  private readonly rateLimiter = new WsRateLimiter({ windowMs: 1_000, maxMessages: 30 });

  /**
   * حدود تجميعية متساهلة (منع إساءة بلا خنق اللعب الطبيعي):
   * IP مشترك (NAT منزلي) 100/ث، لاعب واحد 60/ث، غرفة كاملة 300/ث.
   */
  private static readonly IP_RATE_LIMIT = 100;
  private static readonly PLAYER_RATE_LIMIT = 60;
  private static readonly ROOM_RATE_LIMIT = 300;

  constructor(
    httpServer: Server,
    rooms: RoomManager,
    matches: MatchManager,
    path = "/ws",
  ) {
    this.rooms = rooms;
    this.matches = matches;

    this.wss = new WebSocketServer({ server: httpServer, path });
    this.wss.on("connection", (ws, req) => this.onConnection(ws, req));

    // Heartbeat every 30 s to detect dead connections
    this.heartbeatInterval = setInterval(() => this.heartbeat(), 30_000);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Connection lifecycle
  // ──────────────────────────────────────────────────────────────────────────

  private onConnection(ws: WebSocket, req: IncomingMessage): void {
    const socketId = nextSocketId();
    const ip = req.socket?.remoteAddress ?? undefined;
    const m: SocketMeta = { socketId, state: "new", ip, isAlive: true };
    this.meta.set(socketId, m);
    this.sockets.set(socketId, ws);

    ws.on("pong", () => {
      const meta = this.meta.get(socketId);
      if (meta) meta.isAlive = true;
    });

    ws.on("message", (data) => {
      // Rate limit check
      if (!this.rateLimiter.check(socketId)) {
        sendError(ws, "طلبات كثيرة جداً. أبطئ قليلاً.", undefined, "RATE_LIMITED");
        // Terminate after 5 violations
        if (this.rateLimiter.violations(socketId) >= 5) {
          ws.terminate();
        }
        return;
      }
      let raw: unknown;
      try {
        raw = JSON.parse(data.toString());
      } catch {
        sendError(ws, "رسالة JSON غير صالحة.", undefined, "PARSE_ERROR");
        return;
      }
      try {
        this.onMessage(socketId, ws, raw);
      } catch (error) {
        // خطأ معالج داخلي: يُسجَّل بصدق بدل إخفائه كخطأ تحليل.
        console.error(`[ws] handler failed for ${socketId}:`, error instanceof Error ? error.message : error);
        sendError(ws, "خطأ داخلي أثناء المعالجة.", undefined, "INTERNAL_ERROR");
      }
    });

    ws.on("close", () => this.onClose(socketId));
    ws.on("error", (err) => {
      console.error(`[ws] socket ${socketId} error:`, err.message);
    });
  }

  private onClose(socketId: string): void {
    const m = this.meta.get(socketId);
    // Superseded sockets (replaced by a reconnect) must NOT mark the player
    // as disconnected — they are stale artifacts, not real departures.
    if (m?.state !== "closed") {
      if (m?.roomId && m.seat !== undefined && m.playerId) {
        const session = this.matches.getSession(m.roomId);
        session?.disconnectPlayer(m.seat);
        this.rooms.markSeatDisconnected(m.roomId, m.playerId);
        // Notify others in the room
        this.broadcastRoomState(m.roomId, socketId);
      }
    }

    // Clean up
    if (m?.roomId) {
      this.roomSockets.get(m.roomId)?.delete(socketId);
    }
    this.rateLimiter.remove(socketId);
    this.meta.delete(socketId);
    this.sockets.delete(socketId);
  }

  /**
   * ينهي مقبسًا قديمًا حل محله مقبس أحدث لنفس المقعد: يُعلَّم مغلقًا أولًا
   * حتى يتجاهله onClose، ثم يُنهى اتصاله وتُنظَّف خرائطه.
   */
  private invalidateSocket(socketId: string): void {
    const m = this.meta.get(socketId);
    if (m) m.state = "closed";
    const ws = this.sockets.get(socketId);
    if (m?.roomId) {
      this.roomSockets.get(m.roomId)?.delete(socketId);
    }
    this.rateLimiter.remove(socketId);
    this.meta.delete(socketId);
    this.sockets.delete(socketId);
    try {
      ws?.terminate();
    } catch {
      // التجاهل آمن: المقبس ميت غالبًا أصلًا.
    }
  }

  /** مفتاح خريطة المقبس الموثوق لمقعد داخل غرفة. */
  private seatKey(roomId: string, seat: Seat): string {
    return `${roomId}:${seat}`;
  }

  /**
   * يربط مقبسًا بمقعد كلاعب موثوق وحيد له: أي مقبس سابق لنفس المقعد
   * يُبطل فورًا (BUG-10). يُستدعى بعد كل hello/reconnect ناجح.
   */
  private attachAuthoritativeSocket(roomId: string, seat: Seat, socketId: string): void {
    const key = this.seatKey(roomId, seat);
    const previous = this.seatSockets.get(key);
    if (previous && previous !== socketId) {
      this.invalidateSocket(previous);
    }
    this.seatSockets.set(key, socketId);
  }

  /** هل هذا المقبس هو الموثوق الحالي لمقعده؟ (BUG-19) */
  private isAuthoritativeSocket(meta: SocketMeta): boolean {
    if (meta.state !== "joined" || !meta.roomId || meta.seat === undefined) return false;
    return this.seatSockets.get(this.seatKey(meta.roomId, meta.seat)) === meta.socketId;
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

    // حدود تجميعية (IP/لاعب/غرفة) فوق حد المقبس: تمنع الالتفاف بمقابس
    // متعددة دون خنق اللعب الطبيعي. حد المقبس وحده يبقى سبب الإنهاء.
    const meta = this.meta.get(socketId);
    if (meta) {
      const scoped: Array<{ key: string; maxMessages: number }> = [];
      if (meta.ip) scoped.push({ key: `ip:${meta.ip}`, maxMessages: WsTransport.IP_RATE_LIMIT });
      if (meta.playerId) scoped.push({ key: `player:${meta.playerId}`, maxMessages: WsTransport.PLAYER_RATE_LIMIT });
      if (meta.roomId) scoped.push({ key: `room:${meta.roomId}`, maxMessages: WsTransport.ROOM_RATE_LIMIT });
      if (scoped.length > 0 && !this.rateLimiter.checkScoped(scoped)) {
        sendError(ws, "طلبات كثيرة جداً. أبطئ قليلاً.", undefined, "RATE_LIMITED");
        return;
      }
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
    const m = this.meta.get(socketId);
    if (!m || m.state === "closed") return;

    // Duplicate hello: same room → idempotent re-welcome (identity kept);
    // different room → explicit reject (identity must never switch silently).
    if (m.state === "joined") {
      const joinedRoomId = m.roomId;
      const joinedSeat = m.seat;
      const joinedPlayerId = m.playerId;
      if (joinedRoomId === undefined || joinedSeat === undefined || !joinedPlayerId) {
        sendError(ws, "حالة الاتصال غير مكتملة.", undefined, "DUPLICATE_HELLO");
        return;
      }
      const sameRoom = joinedRoomId === msg.roomId
        || this.rooms.getRoomByCode(msg.roomId)?.roomId === joinedRoomId
        || this.rooms.getRoom(msg.roomId)?.roomId === joinedRoomId;
      if (!sameRoom) {
        sendError(ws, "هذا الاتصال منضم لغرفة أخرى بالفعل.", undefined, "DUPLICATE_HELLO");
        return;
      }
      const session = this.matches.getSession(joinedRoomId);
      const playerSession = session?.getSession(joinedSeat);
      if (!session || !playerSession) {
        sendError(ws, "الجلسة غير موجودة.", undefined, "SESSION_NOT_FOUND");
        return;
      }
      send(ws, {
        type: "welcome",
        sequence: session.sequence,
        seat: joinedSeat,
        playerId: joinedPlayerId,
        reconnectToken: playerSession.reconnectToken,
        roomId: joinedRoomId,
      });
      return;
    }

    // Version guard
    if (msg.version !== PROTOCOL_VERSION) {
      sendError(ws, `إصدار البروتوكول غير متوافق. المطلوب: ${PROTOCOL_VERSION}`, undefined, "VERSION_MISMATCH");
      return;
    }

    // Try to find room by join code
    const room = this.rooms.getRoomByCode(msg.roomId) ?? this.rooms.getRoom(msg.roomId);
    if (!room) {
      sendError(ws, "غرفة اللعب غير موجودة.", undefined, "ROOM_NOT_FOUND");
      return;
    }

    // Room credential check: identity (roomId/code) AND secret (key) required.
    if (!this.rooms.verifyRoomKey(room, msg.key)) {
      sendError(ws, "مفتاح الغرفة غير صالح.", undefined, "INVALID_KEY");
      return;
    }

    // Hello carrying a reconnect token is a rejoin, not a new seat (BUG-08).
    if (msg.reconnectToken) {
      this.attachWithToken(socketId, ws, room.roomId, msg.reconnectToken);
      return;
    }

    const playerId = `player-${socketId}`;
    const joinResult = this.rooms.joinRoom(room.joinCode, playerId, msg.name, msg.key);
    if (!joinResult.success || joinResult.seat === undefined) {
      sendError(ws, joinResult.error ?? "تعذر الانضمام للغرفة.", undefined, "JOIN_FAILED");
      return;
    }

    // Update socket meta
    m.playerId = playerId;
    m.seat = joinResult.seat;
    m.roomId = room.roomId;
    m.state = "joined";

    // Track socket in room + mark authoritative for the seat
    if (!this.roomSockets.has(room.roomId)) {
      this.roomSockets.set(room.roomId, new Set());
    }
    this.roomSockets.get(room.roomId)!.add(socketId);
    this.attachAuthoritativeSocket(room.roomId, joinResult.seat, socketId);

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

  /**
   * مسار إعادة الانضمام المشترك (hello مع توكن أو رسالة reconnect):
   * يستعيد نفس المقعد والهوية ويُبطل أي مقبس أقدم.
   */
  private attachWithToken(socketId: string, ws: WebSocket, roomId: string, reconnectToken: string): void {
    const m = this.meta.get(socketId);
    if (!m || m.state === "closed") return;
    const session = this.matches.getSession(roomId);
    if (!session) {
      sendError(ws, "الجلسة غير موجودة أو انتهت.", undefined, "SESSION_NOT_FOUND");
      return;
    }
    const ps = session.getAllSessions().find((s) => s.reconnectToken === reconnectToken);
    if (!ps) {
      sendError(ws, "رمز إعادة الاتصال غير صالح.", undefined, "RECONNECT_FAILED");
      return;
    }
    const result = session.reconnectPlayer(ps.seat, reconnectToken);
    if (!result.success) {
      sendError(ws, result.error ?? "فشلت إعادة الاتصال.", undefined, "RECONNECT_FAILED");
      return;
    }
    this.rooms.reconnectSeat(roomId, ps.playerId);

    m.playerId = ps.playerId;
    m.seat = ps.seat;
    m.roomId = roomId;
    m.state = "joined";

    if (!this.roomSockets.has(roomId)) {
      this.roomSockets.set(roomId, new Set());
    }
    this.roomSockets.get(roomId)!.add(socketId);
    this.attachAuthoritativeSocket(roomId, ps.seat, socketId);

    if (result.viewerState) {
      send(ws, {
        type: "game_state",
        sequence: session.sequence,
        state: result.viewerState,
      });
    }

    this.broadcastRoomState(roomId);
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
    const m = this.meta.get(socketId);
    if (!m || m.state !== "new") {
      sendError(ws, "إعادة الاتصال مسموحة من اتصال جديد فقط.", undefined, "DUPLICATE_HELLO");
      return;
    }
    this.attachWithToken(socketId, ws, msg.roomId, msg.reconnectToken);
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

    // ربط الهوية الكامل: مقبس موثوق + غرفة + مقعد + لاعب الجلسة + اتصال حي.
    // أي مقبس قديم/غريب يُرفض هنا حتى لو حمل مقعدًا صحيحًا.
    const m = this.meta.get(socketId);
    if (!m || m.state !== "joined" || !m.roomId || m.seat === undefined || !m.playerId) {
      sendError(ws, "يجب الانضمام للغرفة أولاً.", msg.requestId, "NOT_JOINED");
      return;
    }
    if (!this.isAuthoritativeSocket(m)) {
      sendError(ws, "هذا الاتصال لم يعد موثوقًا لهذا المقعد.", msg.requestId, "STALE_SOCKET");
      return;
    }

    const session = this.matches.getSession(m.roomId);
    if (!session) {
      sendError(ws, "الجلسة غير موجودة.", msg.requestId, "SESSION_NOT_FOUND");
      return;
    }
    const playerSession = session.getSession(m.seat);
    if (!playerSession || playerSession.playerId !== m.playerId || !playerSession.connected) {
      sendError(ws, "جلسة اللاعب غير صالحة أو منقطعة.", msg.requestId, "STALE_SOCKET");
      return;
    }

    const roomId = m.roomId;
    const seat = m.seat;

    // Special: "ready" intent starts the game if host and only from pre-game.
    if (msg.intent.type === "ready") {
      const room = this.rooms.getRoom(roomId);
      if (!room) {
        sendError(ws, "الغرفة غير موجودة.", msg.requestId, "ROOM_NOT_FOUND");
        return;
      }
      if (room.hostPlayerId !== m.playerId) {
        sendError(ws, "فقط المضيف يمكنه بدء اللعبة.", msg.requestId, "NOT_HOST");
        return;
      }
      if (room.status !== "waiting" || session.state.phase !== "home") {
        sendError(ws, "المباراة بدأت بالفعل ولا يمكن إعادة بدئها.", msg.requestId, "NOT_STARTABLE");
        return;
      }
      if (!this.rooms.canStart(roomId)) {
        sendError(ws, "يجب أن يكون هناك لاعبان على الأقل لبدء اللعبة.", msg.requestId, "NOT_READY");
        return;
      }

      // Build player configs from room seats
      const playerConfigs = Object.fromEntries(
        ([0, 1, 2, 3] as Seat[]).map((s) => {
          const member = room.seats[s];
          return [s, {
            name: member?.name ?? `لاعب ${s + 1}`,
            isHuman: !(member?.isVirtual ?? true),
            personaId: member?.personaId,
          }];
        }),
      ) as Parameters<typeof session.startMatch>[0];

      session.startMatch(playerConfigs);
      this.rooms.getRoom(roomId)!.status = "in_game";
      return; // onStateChange callback will broadcast
    }

    // Host seat resolves from the room's host identity (usually seat 0).
    const hostRoom = this.rooms.getRoom(roomId);
    const hostSeat = ([0, 1, 2, 3] as Seat[]).find(
      (s) => hostRoom?.seats[s]?.playerId === hostRoom?.hostPlayerId,
    ) ?? null;
    const result = session.handleIntent(seat, msg.intent, msg.requestId, { hostSeat });
    if (!result.success) {
      const code = result.error === "تقديم اللمّة من صلاحية المضيف فقط." || result.error === "بدء الجولة من صلاحية المضيف فقط."
        ? "NOT_HOST"
        : "INVALID_INTENT";
      sendError(ws, result.error ?? "حركة غير صالحة.", msg.requestId, code);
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
    this.sweepExpiredSeats();
  }

  /**
   * يُعيد المقاعد المنقطعة المنتهية المهلة إلى بوتاتها الاحتياطية.
   * يُستدعى دوريًا مع نبض الخادم — لا يمس المقاعد ضمن المهلة أبدًا.
   */
  private sweepExpiredSeats(): void {
    // الوصول للغرف عبر المقابس المعروفة (لا كشف شامل متاح بـRoomManager).
    const roomIds = new Set<string>();
    for (const meta of this.meta.values()) {
      if (meta.roomId) roomIds.add(meta.roomId);
    }
    for (const roomId of roomIds) {
      const room = this.rooms.getRoom(roomId);
      const session = this.matches.getSession(roomId);
      if (!room || !session) continue;
      let changed = false;
      for (const seat of [0, 1, 2, 3] as Seat[]) {
        const member = room.seats[seat];
        if (!member || member.isVirtual || member.presence !== "reconnectable") continue;
        if (session.isReconnectExpired(seat)) {
          this.rooms.leaveRoom(roomId, member.playerId);
          changed = true;
        }
      }
      if (changed) this.broadcastRoomState(roomId);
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
    this.rateLimiter.destroy();
    this.wss.close();
  }
}
