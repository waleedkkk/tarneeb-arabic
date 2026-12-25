import { createHash, randomBytes as secureRandomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, Server } from "http";
import type { Duplex } from "stream";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import {
  LAN_ROOM_GATEWAY_PATH,
  ROOM_GATEWAY_PEER_ID,
  ROOM_MAX_MESSAGE_BYTES,
  RoomAuthSecretSchema,
  RoomEnvelopeSchema,
  RoomIdSchema,
  RoomPeerIdSchema,
  makeRoomEnvelope,
  type RoomEnvelope,
  type RoomRole,
} from "../../lib/tarneeb/network/protocol-v2";
import { serializeRoomDescriptor, type RoomDescriptor } from "../../lib/tarneeb/network/room-descriptor";
import { ShortCodeDirectory } from "./short-code-directory";

const DEFAULT_ROOM_TTL_MS = 30 * 60_000;
const DEFAULT_AUTH_TIMEOUT_MS = 10_000;
const DEFAULT_RATE_WINDOW_MS = 1_000;
const DEFAULT_RATE_LIMIT = 60;
const DEFAULT_MAX_CONNECTIONS = 1_000;
const DEFAULT_MAX_ROOMS = 10_000;
const MAX_GUESTS = 3;

export const LAN_ROOM_ERROR_CODES = {
  AUTH_REQUIRED: "AUTH_REQUIRED",
  AUTH_TIMEOUT: "AUTH_TIMEOUT",
  DUPLICATE_PEER: "DUPLICATE_PEER",
  FORBIDDEN_MESSAGE: "FORBIDDEN_MESSAGE",
  HELLO_REQUIRED: "HELLO_REQUIRED",
  HOST_ID_MISMATCH: "HOST_ID_MISMATCH",
  HOST_REQUIRED: "HOST_REQUIRED",
  IDENTITY_MISMATCH: "IDENTITY_MISMATCH",
  INVALID_MESSAGE: "INVALID_MESSAGE",
  INVALID_SECRET: "INVALID_SECRET",
  MESSAGE_TOO_LARGE: "MESSAGE_TOO_LARGE",
  NOT_AUTHENTICATED: "NOT_AUTHENTICATED",
  RATE_LIMITED: "RATE_LIMITED",
  ROOM_EXPIRED: "ROOM_EXPIRED",
  ROOM_FULL: "ROOM_FULL",
  ROOM_NOT_FOUND: "ROOM_NOT_FOUND",
  ROOM_CLOSED: "ROOM_CLOSED",
  SERVER_BUSY: "SERVER_BUSY",
} as const;

export type LanRoomErrorCode = (typeof LAN_ROOM_ERROR_CODES)[keyof typeof LAN_ROOM_ERROR_CODES];

const LAN_ROOM_ERROR_MESSAGES: Record<LanRoomErrorCode, string> = {
  AUTH_REQUIRED: "Room authentication is required",
  AUTH_TIMEOUT: "Room authentication timed out",
  DUPLICATE_PEER: "Peer is already connected",
  FORBIDDEN_MESSAGE: "Room message is not allowed for this role",
  HELLO_REQUIRED: "Authenticated hello is required first",
  HOST_ID_MISMATCH: "Host identity does not match",
  HOST_REQUIRED: "Room host is not connected",
  IDENTITY_MISMATCH: "Room identity does not match the authenticated peer",
  INVALID_MESSAGE: "Room envelope failed validation",
  INVALID_SECRET: "Room credential is invalid",
  MESSAGE_TOO_LARGE: "Room message exceeds the size limit",
  NOT_AUTHENTICATED: "Authenticate before sending room messages",
  RATE_LIMITED: "Room message rate limit exceeded",
  ROOM_EXPIRED: "Room registration has expired",
  ROOM_FULL: "Room is full",
  ROOM_NOT_FOUND: "Room registration was not found",
  ROOM_CLOSED: "تم إغلاق الغرفة من إدارة اللعبة.",
  SERVER_BUSY: "Room gateway is at capacity",
};

export type LanRoomAuthenticationFailure = Extract<LanRoomErrorCode,
  "AUTH_REQUIRED" | "DUPLICATE_PEER" | "HOST_ID_MISMATCH" | "HOST_REQUIRED" | "INVALID_SECRET" | "ROOM_EXPIRED" | "ROOM_FULL" | "ROOM_NOT_FOUND">;

export type LanRoomRegistrationFailure = Extract<LanRoomErrorCode,
  "HOST_ID_MISMATCH" | "INVALID_MESSAGE" | "INVALID_SECRET" | "ROOM_EXPIRED" | "ROOM_FULL" | "SERVER_BUSY">;

export interface LanRoomRegistrationInput {
  roomId: string;
  hostPeerId: string;
  secret: string;
}

type LanRoomSeat = 0 | 1 | 2 | 3;

export interface LanRoomParticipant {
  peerId: string;
  role: RoomRole;
  seat: LanRoomSeat;
  socketId: string;
}

export type LanRoomRegistrationResult =
  | { ok: true; roomId: string; hostPeerId: string; expiresAt: number }
  | { ok: false; code: LanRoomRegistrationFailure };

export type LanRoomAuthenticationResult =
  | { ok: true; participant: LanRoomParticipant; expiresAt: number }
  | { ok: false; code: LanRoomAuthenticationFailure };

export interface LanRoomStoreOptions {
  roomTtlMs?: number;
  maxRooms?: number;
  now?: () => number;
}

interface LanRoomRecord {
  roomId: string;
  hostPeerId: string;
  secretHash: string;
  expiresAt: number;
  /** لحظة إنشاء السجل (للعرض الإداري فقط — لا تُرسل لأي عميل). */
  createdAt: number;
  /** لحظة آخر نشاط (مصادقة/لمس) — تُجدَّد مع expiresAt. */
  lastActivityAt: number;
  participants: Map<string, LanRoomParticipant>;
}

function secretHash(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function secretMatches(secret: string, expectedHash: string): boolean {
  const actual = Buffer.from(secretHash(secret), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export class LanRoomStore {
  private readonly rooms = new Map<string, LanRoomRecord>();
  private readonly roomTtlMs: number;
  private readonly maxRooms: number;
  private readonly now: () => number;
  /**
   * خطّاف إغلاق المقابس (يسجّله LanRoomGateway في بانيه) — انظر RoomManager.
   */
  private socketCloser: ((roomId: string, message: string) => void) | null = null;

  constructor(options: LanRoomStoreOptions = {}) {
    this.roomTtlMs = options.roomTtlMs ?? DEFAULT_ROOM_TTL_MS;
    this.maxRooms = options.maxRooms ?? DEFAULT_MAX_ROOMS;
    this.now = options.now ?? Date.now;
  }

  setSocketCloser(closer: ((roomId: string, message: string) => void) | null): void {
    this.socketCloser = closer;
  }

  get roomCount(): number {
    this.cleanup();
    return this.rooms.size;
  }

  /**
   * سرد الغرف النشطة للوحة الإدارة (الدفعة 3): بلا أسرار — لا secretHash
   * ولا رموز؛ الطور "active" حين يكون المضيف متصلاً و"waiting" قبل ذلك.
   */
  listActiveRooms(): import("./active-rooms").ActiveRoomSummary[] {
    this.cleanup();
    return Array.from(this.rooms.values()).map((room) => ({
      id: room.roomId,
      kind: "lan" as const,
      playerCount: room.participants.size,
      phase: Array.from(room.participants.values()).some((participant) => participant.role === "host")
        ? "active"
        : "waiting",
      createdAt: room.createdAt,
      lastActivityAt: room.lastActivityAt,
    }));
  }

  /**
   * إغلاق إداري آمن: يغلق مقابس الغرفة أولاً (عبر الخطّاف المسجّل) ثم
   * يحذف سجلها. يعيد false إن لم تكن الغرفة موجودة.
   */
  forceCloseRoom(roomId: string, message: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    this.socketCloser?.(roomId, message);
    this.rooms.delete(roomId);
    return true;
  }

  /** هل سجل الغرفة ما زال معروفًا (حتى بلا مشاركين)؟ يُستخدم لبوابة الحل. */
  has(roomId: string): boolean {
    this.cleanup();
    return this.rooms.has(roomId);
  }

  register(input: LanRoomRegistrationInput): LanRoomRegistrationResult {
    this.cleanup();
    if (!RoomIdSchema.safeParse(input.roomId).success || input.roomId === ROOM_GATEWAY_PEER_ID) {
      return { ok: false, code: "INVALID_MESSAGE" };
    }
    if (!RoomPeerIdSchema.safeParse(input.hostPeerId).success || input.hostPeerId === ROOM_GATEWAY_PEER_ID) {
      return { ok: false, code: "HOST_ID_MISMATCH" };
    }
    if (!RoomAuthSecretSchema.safeParse(input.secret).success) {
      return { ok: false, code: "INVALID_SECRET" };
    }
    if (this.rooms.has(input.roomId)) return { ok: false, code: "ROOM_FULL" };
    if (this.rooms.size >= this.maxRooms) return { ok: false, code: "SERVER_BUSY" };
    const now = this.now();
    const expiresAt = now + this.roomTtlMs;
    this.rooms.set(input.roomId, {
      roomId: input.roomId,
      hostPeerId: input.hostPeerId,
      secretHash: secretHash(input.secret),
      expiresAt,
      createdAt: now,
      lastActivityAt: now,
      participants: new Map(),
    });
    return { ok: true, roomId: input.roomId, hostPeerId: input.hostPeerId, expiresAt };
  }

  authenticate(
    roomId: string,
    peerId: string,
    role: RoomRole,
    secret: string,
    socketId: string,
  ): LanRoomAuthenticationResult {
    this.cleanup();
    const room = this.rooms.get(roomId);
    if (!room) return { ok: false, code: "ROOM_NOT_FOUND" };
    if (!secretMatches(secret, room.secretHash)) return { ok: false, code: "INVALID_SECRET" };
    if (role === "host" && peerId !== room.hostPeerId) return { ok: false, code: "HOST_ID_MISMATCH" };
    if (room.participants.has(peerId)) return { ok: false, code: "DUPLICATE_PEER" };
    if (role === "guest") {
      const hostConnected = Array.from(room.participants.values()).some((participant) => participant.role === "host");
      if (!hostConnected) return { ok: false, code: "HOST_REQUIRED" };
      const guestCount = Array.from(room.participants.values()).filter((participant) => participant.role === "guest").length;
      if (guestCount >= MAX_GUESTS) return { ok: false, code: "ROOM_FULL" };
    }
    const seat = role === "host" ? 0 : this.nextGuestSeat(room);
    const participant: LanRoomParticipant = { peerId, role, seat, socketId };
    room.participants.set(peerId, participant);
    room.expiresAt = this.now() + this.roomTtlMs;
    room.lastActivityAt = this.now();
    return { ok: true, participant, expiresAt: room.expiresAt };
  }

  participants(roomId: string): LanRoomParticipant[] {
    this.cleanup();
    return Array.from(this.rooms.get(roomId)?.participants.values() ?? []);
  }

  touch(roomId: string): boolean {
    this.cleanup();
    const room = this.rooms.get(roomId);
    if (!room) return false;
    room.expiresAt = this.now() + this.roomTtlMs;
    room.lastActivityAt = this.now();
    return true;
  }

  leave(roomId: string, peerId: string, socketId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room || room.participants.get(peerId)?.socketId !== socketId) return false;
    room.participants.delete(peerId);
    return true;
  }

  leaveSocket(socketId: string): Array<{ roomId: string; peerId: string; role: RoomRole }> {
    const left: Array<{ roomId: string; peerId: string; role: RoomRole }> = [];
    for (const room of this.rooms.values()) {
      for (const participant of room.participants.values()) {
        if (participant.socketId !== socketId) continue;
        room.participants.delete(participant.peerId);
        left.push({ roomId: room.roomId, peerId: participant.peerId, role: participant.role });
      }
    }
    return left;
  }

  private nextGuestSeat(room: LanRoomRecord): LanRoomSeat {
    const occupied = new Set<number>(Array.from(room.participants.values()).map((participant) => participant.seat));
    for (let seat = 1; seat <= MAX_GUESTS; seat += 1) {
      if (!occupied.has(seat)) return seat as LanRoomSeat;
    }
    return MAX_GUESTS as LanRoomSeat;
  }

  private cleanup(): void {
    const now = this.now();
    for (const [roomId, room] of this.rooms) {
      if (room.expiresAt <= now) this.rooms.delete(roomId);
    }
  }
}

export interface CreateLanRoomRegistrationOptions {
  gatewayUrl: string;
  roomId?: string;
  hostPeerId?: string;
  randomBytes?: (size: number) => Buffer;
  /** دليل رموز اختياري: عند تمريره يُصدر رمز دعوة للواصف (null عند الامتلاء). */
  shortCodes?: ShortCodeDirectory;
  /** عمر رمز الدعوة بالمللي ثانية (يتجاوز الافتراضي حيًا من لوحة الإدارة). */
  shortCodeTtlMs?: number;
}

export interface LanRoomRegistration {
  roomId: string;
  hostPeerId: string;
  secret: string;
  expiresAt: number;
  descriptor: RoomDescriptor;
  /** رمز الدعوة الرقمي (6 خانات) أو null عند غياب الدليل/امتلائه. */
  joinCode: string | null;
}

export function createLanRoomRegistration(
  store: LanRoomStore,
  options: CreateLanRoomRegistrationOptions,
): LanRoomRegistration {
  let gatewayUrl: URL;
  try {
    gatewayUrl = new URL(options.gatewayUrl);
  } catch {
    throw new Error("LAN room gateway URL is invalid");
  }
  if (
    gatewayUrl.protocol !== "wss:" ||
    gatewayUrl.username ||
    gatewayUrl.password ||
    gatewayUrl.search ||
    gatewayUrl.hash ||
    gatewayUrl.pathname !== LAN_ROOM_GATEWAY_PATH
  ) {
    throw new Error("LAN room gateway requires a clean WSS /ws/lan/v2 URL");
  }
  const randomBytes = options.randomBytes ?? secureRandomBytes;
  const roomId = options.roomId ?? `room-${randomBytes(12).toString("base64url")}`;
  const hostPeerId = options.hostPeerId ?? `host-${randomBytes(12).toString("base64url")}`;
  const secret = randomBytes(32).toString("base64url");
  const result = store.register({ roomId, hostPeerId, secret });
  if (!result.ok) throw new Error(`LAN room registration failed: ${result.code}`);
  const descriptor: RoomDescriptor = {
    protocol: "tarneeb-room",
    version: 2,
    roomId,
    signalingUrl: gatewayUrl.toString(),
    secret,
    hostPeerId,
  };
  return {
    roomId,
    hostPeerId,
    secret,
    expiresAt: result.expiresAt,
    descriptor,
    joinCode: options.shortCodes ? options.shortCodes.issue(descriptor, options.shortCodeTtlMs) : null,
  };
}

interface SocketMeta {
  roomId: string | null;
  peerId: string | null;
  role: RoomRole | null;
  authenticated: boolean;
  windowStartedAt: number;
  messageCount: number;
  authTimer: ReturnType<typeof setTimeout> | null;
}

export interface LanRoomGatewayOptions extends LanRoomStoreOptions {
  path?: string;
  maxMessageBytes?: number;
  authTimeoutMs?: number;
  rateWindowMs?: number;
  rateLimit?: number;
  maxConnections?: number;
  cleanupIntervalMs?: number;
  store?: LanRoomStore;
}

export class LanRoomGateway {
  private readonly wss: WebSocketServer;
  private readonly httpServer: Server;
  private readonly path: string;
  private readonly upgradeHandler: (request: IncomingMessage, socket: Duplex, head: Buffer) => void;
  private readonly store: LanRoomStore;
  private readonly metas = new WeakMap<WebSocket, SocketMeta>();
  private readonly socketIds = new WeakMap<WebSocket, string>();
  private readonly sockets = new Set<WebSocket>();
  private readonly maxMessageBytes: number;
  private readonly authTimeoutMs: number;
  private readonly rateWindowMs: number;
  private readonly rateLimit: number;
  private readonly maxConnections: number;
  private readonly cleanupTimer: ReturnType<typeof setInterval>;
  private nextSocketId = 0;
  private destroyed = false;

  constructor(httpServer: Server, options: LanRoomGatewayOptions = {}) {
    this.store = options.store ?? new LanRoomStore(options);
    // الإغلاق الإداري (الدفعة 3): يغلق المخزن مقابس الغرفة عبر هذا
    // الخطّاف قبل حذف سجلها.
    this.store.setSocketCloser((roomId, message) => this.closeRoomSockets(roomId, message));
    this.httpServer = httpServer;
    this.path = options.path ?? LAN_ROOM_GATEWAY_PATH;
    this.maxMessageBytes = Math.max(1, options.maxMessageBytes ?? ROOM_MAX_MESSAGE_BYTES);
    this.authTimeoutMs = Math.max(1, options.authTimeoutMs ?? DEFAULT_AUTH_TIMEOUT_MS);
    this.rateWindowMs = Math.max(1, options.rateWindowMs ?? DEFAULT_RATE_WINDOW_MS);
    this.rateLimit = Math.max(1, options.rateLimit ?? DEFAULT_RATE_LIMIT);
    this.maxConnections = Math.max(1, options.maxConnections ?? DEFAULT_MAX_CONNECTIONS);
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: this.maxMessageBytes + 1_024,
      perMessageDeflate: false,
    });
    this.upgradeHandler = (request, socket, head) => {
      const pathname = request.url?.split("?", 1)[0] ?? "";
      if (pathname !== this.path) return;
      this.wss.handleUpgrade(request, socket, head, (webSocket) => this.onConnection(webSocket));
    };
    httpServer.on("upgrade", this.upgradeHandler);
    this.cleanupTimer = setInterval(() => {
      void this.store.roomCount;
    }, Math.max(1, options.cleanupIntervalMs ?? 30_000));
  }

  getStore(): LanRoomStore {
    return this.store;
  }

  /**
   * يغلق كل مقابس غرفة برسالة خطأ عربية (ROOM_CLOSED) ثم يقطع الاتصال.
   * يُستدعى من LanRoomStore.forceCloseRoom قبل حذف السجل؛ معالج onClose
   * ينظّف المشاركين بعدها (السجل محذوف أصلاً فينتهي بلا أثر).
   * يعيد عدد المقابس التي أُغلقت.
   */
  closeRoomSockets(roomId: string, message: string): number {
    void message;
    let closed = 0;
    for (const socket of Array.from(this.sockets)) {
      const meta = this.metas.get(socket);
      if (!meta || meta.roomId !== roomId) continue;
      this.sendError(socket, roomId, LAN_ROOM_ERROR_CODES.ROOM_CLOSED);
      try {
        socket.close(1008, LAN_ROOM_ERROR_CODES.ROOM_CLOSED);
      } catch {
        // المقبس مغلق أصلاً — ينظّفه onClose.
      }
      closed += 1;
    }
    return closed;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    clearInterval(this.cleanupTimer);
    this.httpServer.removeListener("upgrade", this.upgradeHandler);
    for (const socket of this.sockets) {
      const meta = this.metas.get(socket);
      if (meta?.authTimer) clearTimeout(meta.authTimer);
      socket.terminate();
    }
    this.sockets.clear();
    this.wss.close();
  }

  private onConnection(socket: WebSocket): void {
    if (this.destroyed || this.sockets.size >= this.maxConnections) {
      this.sendError(socket, ROOM_GATEWAY_PEER_ID, LAN_ROOM_ERROR_CODES.SERVER_BUSY);
      socket.close(1013, LAN_ROOM_ERROR_CODES.SERVER_BUSY);
      return;
    }
    const socketId = `lan-${++this.nextSocketId}`;
    const now = Date.now();
    const meta: SocketMeta = {
      roomId: null,
      peerId: null,
      role: null,
      authenticated: false,
      windowStartedAt: now,
      messageCount: 0,
      authTimer: null,
    };
    meta.authTimer = setTimeout(() => {
      if (meta.authenticated || this.destroyed) return;
      this.sendError(socket, ROOM_GATEWAY_PEER_ID, LAN_ROOM_ERROR_CODES.AUTH_TIMEOUT);
      socket.close(1008, LAN_ROOM_ERROR_CODES.AUTH_TIMEOUT);
    }, this.authTimeoutMs);
    this.sockets.add(socket);
    this.metas.set(socket, meta);
    this.socketIds.set(socket, socketId);
    socket.on("message", (data, isBinary) => this.onMessage(socket, data, isBinary));
    socket.on("close", () => this.onClose(socket));
    socket.on("error", () => undefined);
  }

  private onMessage(socket: WebSocket, data: RawData, isBinary: boolean): void {
    if (this.destroyed) return;
    if (rawByteLength(data) > this.maxMessageBytes) {
      this.reject(socket, ROOM_GATEWAY_PEER_ID, LAN_ROOM_ERROR_CODES.MESSAGE_TOO_LARGE, 1009);
      return;
    }
    if (isBinary) {
      this.reject(socket, ROOM_GATEWAY_PEER_ID, LAN_ROOM_ERROR_CODES.INVALID_MESSAGE);
      return;
    }
    const meta = this.metas.get(socket);
    if (!meta || !this.allowRate(meta)) {
      this.reject(socket, meta?.roomId ?? ROOM_GATEWAY_PEER_ID, LAN_ROOM_ERROR_CODES.RATE_LIMITED);
      return;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(data.toString());
    } catch {
      this.reject(socket, meta.roomId ?? ROOM_GATEWAY_PEER_ID, LAN_ROOM_ERROR_CODES.INVALID_MESSAGE);
      return;
    }
    const parsed = RoomEnvelopeSchema.safeParse(raw);
    if (!parsed.success) {
      this.reject(socket, meta.roomId ?? ROOM_GATEWAY_PEER_ID, LAN_ROOM_ERROR_CODES.INVALID_MESSAGE);
      return;
    }
    if (!meta.authenticated) {
      this.authenticate(socket, meta, parsed.data);
      return;
    }
    this.relay(socket, meta, parsed.data);
  }

  private authenticate(socket: WebSocket, meta: SocketMeta, envelope: RoomEnvelope): void {
    if (envelope.message.type !== "hello") {
      this.reject(socket, envelope.roomId, LAN_ROOM_ERROR_CODES.HELLO_REQUIRED);
      return;
    }
    if (envelope.message.peerId !== envelope.senderId || !envelope.message.secret) {
      this.reject(socket, envelope.roomId, LAN_ROOM_ERROR_CODES.IDENTITY_MISMATCH);
      return;
    }
    const socketId = this.socketIds.get(socket);
    if (!socketId) return;
    const result = this.store.authenticate(
      envelope.roomId,
      envelope.senderId,
      envelope.message.role,
      envelope.message.secret,
      socketId,
    );
    if (!result.ok) {
      this.reject(socket, envelope.roomId, result.code);
      return;
    }
    meta.roomId = envelope.roomId;
    meta.peerId = result.participant.peerId;
    meta.role = result.participant.role;
    meta.authenticated = true;
    if (meta.authTimer) clearTimeout(meta.authTimer);
    meta.authTimer = null;
    this.send(socket, makeRoomEnvelope(envelope.roomId, ROOM_GATEWAY_PEER_ID, 0, {
      type: "welcome",
      peerId: result.participant.peerId,
      role: result.participant.role,
      seat: result.participant.seat,
    }));
    if (result.participant.role === "guest") this.sendParticipantEvent(envelope.roomId, result.participant, "peer_joined");
  }

  private relay(socket: WebSocket, meta: SocketMeta, envelope: RoomEnvelope): void {
    if (!meta.roomId || !meta.peerId || !meta.role || envelope.roomId !== meta.roomId || envelope.senderId !== meta.peerId) {
      this.reject(socket, meta.roomId ?? ROOM_GATEWAY_PEER_ID, LAN_ROOM_ERROR_CODES.IDENTITY_MISMATCH);
      return;
    }
    if (!this.store.touch(meta.roomId)) {
      this.reject(socket, meta.roomId, LAN_ROOM_ERROR_CODES.ROOM_EXPIRED);
      return;
    }
    if (envelope.message.type === "hello") {
      this.reject(socket, meta.roomId, LAN_ROOM_ERROR_CODES.DUPLICATE_PEER);
      return;
    }
    const allowed = meta.role === "host"
      ? envelope.message.type === "welcome" || envelope.message.type === "room_state" || envelope.message.type === "game_state" || envelope.message.type === "ping" || envelope.message.type === "pong" || envelope.message.type === "error" || envelope.message.type === "chat" || envelope.message.type === "kicked"
      : envelope.message.type === "intent" || envelope.message.type === "ping" || envelope.message.type === "pong" || envelope.message.type === "chat";
    if (!allowed) {
      this.reject(socket, meta.roomId, LAN_ROOM_ERROR_CODES.FORBIDDEN_MESSAGE);
      return;
    }
    const participants = this.store.participants(meta.roomId).filter((participant) => participant.socketId !== this.socketIds.get(socket));
    // رسائل الضيف (نية/دردشة) تذهب للمضيف فقط — هو من يعيد بثّها بعد
    // الفلترة وتدوير المقاعد؛ تمريرها المباشر للضيوف الآخرين بلا مقعد
    // متكلم سيُتجاهل عندهم أصلًا، فلا فائدة منه.
    const targets = meta.role === "guest" && (envelope.message.type === "intent" || envelope.message.type === "chat")
      ? participants.filter((participant) => participant.role === "host")
      : participants;
    for (const participant of targets) this.sendBySocketId(participant.socketId, envelope);
  }

  private allowRate(meta: SocketMeta): boolean {
    const now = Date.now();
    if (now - meta.windowStartedAt >= this.rateWindowMs) {
      meta.windowStartedAt = now;
      meta.messageCount = 0;
    }
    meta.messageCount += 1;
    return meta.messageCount <= this.rateLimit;
  }

  private onClose(socket: WebSocket): void {
    this.sockets.delete(socket);
    const meta = this.metas.get(socket);
    if (meta?.authTimer) clearTimeout(meta.authTimer);
    const left = this.store.leaveSocket(this.socketIds.get(socket) ?? "");
    if (!meta?.authenticated || !meta.roomId || !meta.peerId || !meta.role) return;
    const identity = { roomId: meta.roomId, peerId: meta.peerId, role: meta.role };
    if (!left.some((participant) => participant.roomId === identity.roomId && participant.peerId === identity.peerId && participant.role === identity.role)) return;
    if (identity.role === "guest") this.sendParticipantEvent(identity.roomId, identity, "peer_left");
    else this.sendHostLeft(identity.roomId, identity.peerId);
  }

  private sendParticipantEvent(
    roomId: string,
    participant: { peerId: string; role: RoomRole },
    type: "peer_joined" | "peer_left",
  ): void {
    for (const target of this.store.participants(roomId)) {
      if (target.role !== "host" || target.peerId === participant.peerId) continue;
      this.sendBySocketId(target.socketId, makeRoomEnvelope(roomId, ROOM_GATEWAY_PEER_ID, 0, type === "peer_joined"
        ? { type, peerId: participant.peerId, role: participant.role }
        : { type, peerId: participant.peerId }));
    }
  }

  private sendHostLeft(roomId: string, hostPeerId: string): void {
    for (const target of this.store.participants(roomId)) {
      if (target.role !== "guest") continue;
      this.sendBySocketId(target.socketId, makeRoomEnvelope(roomId, ROOM_GATEWAY_PEER_ID, 0, {
        type: "peer_left",
        peerId: hostPeerId,
      }));
    }
  }

  private reject(socket: WebSocket, roomId: string, code: LanRoomErrorCode, closeCode = 1008): void {
    this.sendError(socket, roomId, code);
    socket.close(closeCode, code);
  }

  private sendError(socket: WebSocket, roomId: string, code: LanRoomErrorCode): void {
    const safeRoomId = RoomIdSchema.safeParse(roomId).success ? roomId : ROOM_GATEWAY_PEER_ID;
    this.send(socket, makeRoomEnvelope(safeRoomId, ROOM_GATEWAY_PEER_ID, 0, {
      type: "error",
      code,
      message: LAN_ROOM_ERROR_MESSAGES[code],
    }));
  }

  private send(socket: WebSocket, envelope: RoomEnvelope): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(envelope));
  }

  private sendBySocketId(socketId: string, envelope: RoomEnvelope): void {
    for (const socket of this.sockets) {
      if (this.socketIds.get(socket) === socketId) {
        this.send(socket, envelope);
        return;
      }
    }
  }
}

export function lanRoomErrorMessage(code: LanRoomErrorCode): string {
  return LAN_ROOM_ERROR_MESSAGES[code];
}

export function safeLanRoomError(code: string): { code: LanRoomErrorCode; message: string } {
  const safeCode = LAN_ROOM_ERROR_CODES[code as keyof typeof LAN_ROOM_ERROR_CODES] ?? "INVALID_MESSAGE";
  return { code: safeCode, message: LAN_ROOM_ERROR_MESSAGES[safeCode] };
}

function rawByteLength(data: RawData): number {
  if (Array.isArray(data)) return data.reduce((total, item) => total + item.byteLength, 0);
  if (data instanceof ArrayBuffer) return data.byteLength;
  return data.byteLength;
}

export const lanRoomStore = new LanRoomStore();

export { serializeRoomDescriptor };
