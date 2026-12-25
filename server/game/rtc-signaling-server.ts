import { createHash, randomBytes as secureRandomBytes, timingSafeEqual } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import type { RawData } from "ws";
import type { IncomingMessage, Server } from "http";
import type { Duplex } from "stream";
import {
  ROOM_PROTOCOL_VERSION,
  RtcClientSignalSchema,
  RtcServerMessageSchema,
  type RtcServerMessage,
  type RtcSignal,
} from "../../lib/tarneeb/network/protocol-v2";
import type { RoomDescriptor } from "../../lib/tarneeb/network/room-descriptor";
import type { ShortCodeDirectory } from "./short-code-directory";

export const RTC_SIGNALING_PATH = "/ws/rtc/v2";
const DEFAULT_ROOM_TTL_MS = 30 * 60_000;
const DEFAULT_MAX_MESSAGE_BYTES = 1_100_000;
const DEFAULT_MAX_ROOMS = 10_000;
const DEFAULT_MAX_CONNECTIONS = 1_000;
const DEFAULT_RATE_WINDOW_MS = 1_000;
const DEFAULT_RATE_LIMIT = 60;
const DEFAULT_AUTH_TIMEOUT_MS = 10_000;
const MAX_ROOM_PARTICIPANTS = 4;

interface SignalingParticipant {
  peerId: string;
  role: "host" | "guest";
  socketId: string;
}

interface SignalingRoom {
  roomId: string;
  secretHash: string;
  expiresAt: number;
  hostPeerId: string;
  /** لحظة إنشاء السجل (للعرض الإداري فقط — لا تُرسل لأي عميل). */
  createdAt: number;
  /** لحظة آخر نشاط (انضمام/مغادرة) — تُجدَّد مع expiresAt. */
  lastActivityAt: number;
  participants: Map<string, SignalingParticipant>;
}

export type SignalingJoinResult =
  | { ok: true; room: SignalingRoom; participant: SignalingParticipant }
  | { ok: false; code: "ROOM_NOT_FOUND" | "INVALID_SECRET" | "ROOM_FULL" | "DUPLICATE_PEER" | "HOST_REQUIRED" | "SERVER_BUSY" };

export interface RtcSignalingStoreOptions {
  roomTtlMs?: number;
  maxRooms?: number;
  now?: () => number;
}

export class RtcSignalingStore {
  private readonly rooms = new Map<string, SignalingRoom>();
  private readonly roomTtlMs: number;
  private readonly maxRooms: number;
  private readonly now: () => number;
  /**
   * خطّاف إغلاق المقابس (يسجّله RtcSignalingServer في بانيه) — انظر RoomManager.
   */
  private socketCloser: ((roomId: string, message: string) => void) | null = null;

  constructor(options: RtcSignalingStoreOptions = {}) {
    this.roomTtlMs = options.roomTtlMs ?? DEFAULT_ROOM_TTL_MS;
    this.maxRooms = Math.max(1, options.maxRooms ?? DEFAULT_MAX_ROOMS);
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
      kind: "rtc" as const,
      playerCount: room.participants.size,
      phase: Array.from(room.participants.values()).some((participant) => participant.peerId === room.hostPeerId)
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

  join(roomId: string, peerId: string, role: "host" | "guest", secret: string, socketId: string): SignalingJoinResult {
    this.cleanup();
    const existing = this.rooms.get(roomId);
    if (!existing) {
      if (role !== "host") return { ok: false, code: "HOST_REQUIRED" };
      if (this.rooms.size >= this.maxRooms) return { ok: false, code: "SERVER_BUSY" };
      const now = this.now();
      const room: SignalingRoom = {
        roomId,
        secretHash: hashSecret(secret),
        expiresAt: now + this.roomTtlMs,
        hostPeerId: peerId,
        createdAt: now,
        lastActivityAt: now,
        participants: new Map(),
      };
      const participant: SignalingParticipant = { peerId, role, socketId };
      room.participants.set(peerId, participant);
      this.rooms.set(roomId, room);
      return { ok: true, room, participant };
    }
    if (!secretMatches(secret, existing.secretHash)) return { ok: false, code: "INVALID_SECRET" };
    if (existing.participants.has(peerId)) return { ok: false, code: "DUPLICATE_PEER" };
    if (role === "host") return { ok: false, code: "ROOM_NOT_FOUND" };
    if (existing.participants.size >= MAX_ROOM_PARTICIPANTS) return { ok: false, code: "ROOM_FULL" };
    const participant: SignalingParticipant = { peerId, role, socketId };
    existing.participants.set(peerId, participant);
    existing.expiresAt = this.now() + this.roomTtlMs;
    existing.lastActivityAt = this.now();
    return { ok: true, room: existing, participant };
  }

  get(roomId: string): SignalingRoom | null {
    this.cleanup();
    return this.rooms.get(roomId) ?? null;
  }

  hasPeer(roomId: string, peerId: string, socketId: string): boolean {
    return this.get(roomId)?.participants.get(peerId)?.socketId === socketId;
  }

  participants(roomId: string): SignalingParticipant[] {
    return Array.from(this.get(roomId)?.participants.values() ?? []);
  }

  leave(roomId: string, peerId: string, socketId: string): boolean {
    const room = this.get(roomId);
    if (!room || room.participants.get(peerId)?.socketId !== socketId) return false;
    room.participants.delete(peerId);
    if (room.participants.size === 0 || room.hostPeerId === peerId) {
      this.rooms.delete(roomId);
      return true;
    }
    room.expiresAt = this.now() + this.roomTtlMs;
    room.lastActivityAt = this.now();
    return true;
  }

  leaveSocket(socketId: string): Array<{ roomId: string; peerId: string }> {
    const left: Array<{ roomId: string; peerId: string }> = [];
    for (const room of Array.from(this.rooms.values())) {
      for (const participant of Array.from(room.participants.values())) {
        if (participant.socketId === socketId) {
          room.participants.delete(participant.peerId);
          left.push({ roomId: room.roomId, peerId: participant.peerId });
        }
      }
      if (room.participants.size === 0 || !Array.from(room.participants.values()).some((participant) => participant.peerId === room.hostPeerId)) {
        this.rooms.delete(room.roomId);
      }
    }
    return left;
  }

  private cleanup(): void {
    const now = this.now();
    for (const [roomId, room] of this.rooms) {
      if (room.expiresAt <= now || room.participants.size === 0) this.rooms.delete(roomId);
    }
  }
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function secretMatches(secret: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashSecret(secret), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export interface CreateRtcRoomRegistrationOptions {
  signalingUrl: string;
  roomId?: string;
  hostPeerId?: string;
  secret?: string;
  /** دليل رموز اختياري: عند تمريره يُصدر رمز دعوة للواصف (null عند الامتلاء). */
  directory?: ShortCodeDirectory;
  /** عمر رمز الدعوة بالمللي ثانية (يتجاوز الافتراضي حيًا من لوحة الإدارة). */
  shortCodeTtlMs?: number;
}

export interface RtcRoomRegistration {
  roomId: string;
  hostPeerId: string;
  secret: string;
  descriptor: RoomDescriptor;
  /** رمز الدعوة الرقمي (6 خانات) أو null عند غياب الدليل/امتلائه. */
  joinCode: string | null;
}

/**
 * إصدار غرفة RTC من السيرفر (يوازي `createLanRoomRegistration`): يولّد
 * الهوية والسر والرمز معًا. مخزن الإشارة ينشئ الغرفة ضمنيًا عند انضمام
 * المضيف — لا تسجيل مسبق لازم، والدليل وحده يربط الرمز بالواصف.
 */
export function createRtcRoomRegistration(options: CreateRtcRoomRegistrationOptions): RtcRoomRegistration {
  let signalingUrl: URL;
  try {
    signalingUrl = new URL(options.signalingUrl);
  } catch {
    throw new Error("RTC signaling URL is invalid");
  }
  if (
    signalingUrl.protocol !== "wss:" ||
    signalingUrl.username ||
    signalingUrl.password ||
    signalingUrl.search ||
    signalingUrl.hash ||
    signalingUrl.pathname !== RTC_SIGNALING_PATH
  ) {
    throw new Error("RTC signaling requires a clean WSS /ws/rtc/v2 URL");
  }
  const roomId = options.roomId ?? `room-${secureRandomBytes(12).toString("base64url")}`;
  const hostPeerId = options.hostPeerId ?? `host-${secureRandomBytes(12).toString("base64url")}`;
  const secret = options.secret ?? secureRandomBytes(32).toString("base64url");
  const descriptor: RoomDescriptor = {
    protocol: "tarneeb-room",
    version: ROOM_PROTOCOL_VERSION,
    roomId,
    signalingUrl: signalingUrl.toString(),
    secret,
    hostPeerId,
  };
  return {
    roomId,
    hostPeerId,
    secret,
    descriptor,
    joinCode: options.directory ? options.directory.issue(descriptor, options.shortCodeTtlMs) : null,
  };
}

export interface RtcSignalingServerOptions extends RtcSignalingStoreOptions {
  path?: string;
  maxMessageBytes?: number;
  maxConnections?: number;
  rateWindowMs?: number;
  rateLimit?: number;
  authTimeoutMs?: number;
  cleanupIntervalMs?: number;
  store?: RtcSignalingStore;
}

interface SocketMeta {
  roomId: string | null;
  peerId: string | null;
  windowStartedAt: number;
  messageCount: number;
  authTimer: ReturnType<typeof setTimeout> | null;
}

export class RtcSignalingServer {
  private readonly wss: WebSocketServer;
  private readonly httpServer: Server;
  private readonly path: string;
  private readonly upgradeHandler: (request: IncomingMessage, socket: Duplex, head: Buffer) => void;
  private readonly store: RtcSignalingStore;
  private readonly maxMessageBytes: number;
  private readonly maxConnections: number;
  private readonly rateWindowMs: number;
  private readonly rateLimit: number;
  private readonly authTimeoutMs: number;
  private readonly cleanupTimer: ReturnType<typeof setInterval>;
  private readonly socketIds = new Map<WebSocket, string>();
  private readonly metas = new WeakMap<WebSocket, SocketMeta>();
  private nextSocketId = 0;
  private destroyed = false;

  constructor(httpServer: Server, options: RtcSignalingServerOptions = {}) {
    this.store = options.store ?? new RtcSignalingStore(options);
    // الإغلاق الإداري (الدفعة 3): يغلق المخزن مقابس الغرفة عبر هذا
    // الخطّاف قبل حذف سجلها.
    this.store.setSocketCloser((roomId, message) => this.closeRoomSockets(roomId, message));
    this.maxMessageBytes = Math.max(1, options.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES);
    this.maxConnections = Math.max(1, options.maxConnections ?? DEFAULT_MAX_CONNECTIONS);
    this.rateWindowMs = Math.max(1, options.rateWindowMs ?? DEFAULT_RATE_WINDOW_MS);
    this.rateLimit = Math.max(1, options.rateLimit ?? DEFAULT_RATE_LIMIT);
    this.authTimeoutMs = Math.max(1, options.authTimeoutMs ?? DEFAULT_AUTH_TIMEOUT_MS);
    this.httpServer = httpServer;
    this.path = options.path ?? RTC_SIGNALING_PATH;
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
    const cleanupIntervalMs = options.cleanupIntervalMs ?? 30_000;
    this.cleanupTimer = setInterval(() => {
      void this.store.roomCount;
    }, cleanupIntervalMs);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    clearInterval(this.cleanupTimer);
    this.httpServer.removeListener("upgrade", this.upgradeHandler);
    for (const socket of this.socketIds.keys()) {
      const meta = this.metas.get(socket);
      if (meta?.authTimer) {
        clearTimeout(meta.authTimer);
        meta.authTimer = null;
      }
      socket.terminate();
    }
    this.socketIds.clear();
    this.wss.close();
  }

  getStore(): RtcSignalingStore {
    return this.store;
  }

  get roomCount(): number {
    return this.store.roomCount;
  }

  /** سرد الغرف النشطة للوحة الإدارة (الدفعة 3) — يفوَّض للمخزن. */
  listActiveRooms(): import("./active-rooms").ActiveRoomSummary[] {
    return this.store.listActiveRooms();
  }

  /** إغلاق إداري آمن (الدفعة 3) — يفوَّض للمخزن (يغلق المقابس أولاً). */
  forceCloseRoom(roomId: string, message: string): boolean {
    return this.store.forceCloseRoom(roomId, message);
  }

  /**
   * يغلق كل مقابس غرفة برسالة خطأ عربية (ROOM_CLOSED) ثم يقطع الاتصال.
   * يُستدعى من RtcSignalingStore.forceCloseRoom قبل حذف السجل؛ معالج
   * onClose ينظّف المشاركين بعدها (السجل محذوف أصلاً فينتهي بلا أثر).
   * يعيد عدد المقابس التي أُغلقت.
   */
  closeRoomSockets(roomId: string, message: string): number {
    let closed = 0;
    for (const socket of Array.from(this.socketIds.keys())) {
      const meta = this.metas.get(socket);
      if (!meta || meta.roomId !== roomId) continue;
      this.send(socket, { type: "error", version: 2, code: "ROOM_CLOSED", message });
      try {
        socket.close(1008, "ROOM_CLOSED");
      } catch {
        // المقبس مغلق أصلاً — ينظّفه onClose.
      }
      closed += 1;
    }
    return closed;
  }

  private onConnection(socket: WebSocket): void {
    if (this.destroyed || this.socketIds.size >= this.maxConnections) {
      this.sendError(socket, "SERVER_BUSY", signalingErrorMessage("SERVER_BUSY"));
      socket.close(1013, "SERVER_BUSY");
      return;
    }
    const socketId = `rtc-${++this.nextSocketId}`;
    const meta: SocketMeta = {
      roomId: null,
      peerId: null,
      windowStartedAt: Date.now(),
      messageCount: 0,
      authTimer: null,
    };
    meta.authTimer = setTimeout(() => {
      if (meta.roomId || this.destroyed) return;
      this.sendError(socket, "AUTH_TIMEOUT", signalingErrorMessage("AUTH_TIMEOUT"));
      socket.close(1008, "AUTH_TIMEOUT");
    }, this.authTimeoutMs);
    this.socketIds.set(socket, socketId);
    this.metas.set(socket, meta);
    socket.on("message", (data, isBinary) => this.onMessage(socket, socketId, data, isBinary));
    socket.on("close", () => this.onClose(socket));
    socket.on("error", () => undefined);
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

  private onMessage(socket: WebSocket, socketId: string, data: RawData, isBinary: boolean): void {
    if (this.destroyed) return;
    if (rawByteLength(data) > this.maxMessageBytes) {
      this.sendError(socket, "MESSAGE_TOO_LARGE", signalingErrorMessage("MESSAGE_TOO_LARGE"));
      return;
    }
    const meta = this.metas.get(socket);
    if (!meta || !this.allowRate(meta)) {
      this.sendError(socket, "RATE_LIMITED", signalingErrorMessage("RATE_LIMITED"));
      socket.close(1008, "RATE_LIMITED");
      return;
    }
    if (isBinary) {
      this.sendError(socket, "INVALID_MESSAGE", "Signaling messages must be JSON text");
      return;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(data.toString());
    } catch {
      this.sendError(socket, "INVALID_MESSAGE", "Signaling message is invalid");
      return;
    }
    const parsed = RtcClientSignalSchema.safeParse(raw);
    if (!parsed.success) {
      this.sendError(socket, "INVALID_MESSAGE", "Signaling message failed validation");
      return;
    }
    this.route(socket, socketId, parsed.data);
  }

  private route(socket: WebSocket, socketId: string, message: RtcSignal): void {
    const meta = this.metas.get(socket);
    if (!meta) return;
    if (message.type === "join") {
      if (meta.roomId !== null) {
        this.sendError(socket, "DUPLICATE_PEER", signalingErrorMessage("DUPLICATE_PEER"));
        return;
      }
      const result = this.store.join(message.roomId, message.peerId, message.role, message.secret, socketId);
      if (!result.ok) {
        this.sendError(socket, result.code, signalingErrorMessage(result.code));
        return;
      }
      meta.roomId = message.roomId;
      meta.peerId = message.peerId;
      if (meta.authTimer) {
        clearTimeout(meta.authTimer);
        meta.authTimer = null;
      }
      this.send(socket, {
        type: "joined",
        version: 2,
        roomId: message.roomId,
        peerId: message.peerId,
        role: message.role,
        hostPeerId: result.room.hostPeerId,
      });
      if (message.role === "guest") {
        this.broadcast(message.roomId, {
          type: "peer_joined",
          version: 2,
          roomId: message.roomId,
          peerId: message.peerId,
          role: message.role,
        }, socketId);
      }
      return;
    }
    if (!meta.roomId || !meta.peerId || !this.store.hasPeer(meta.roomId, meta.peerId, socketId) || message.roomId !== meta.roomId || message.peerId !== meta.peerId) {
      this.sendError(socket, "NOT_JOINED", "Join a room before signaling");
      return;
    }
    if (message.type === "leave") {
      const roomId = meta.roomId;
      const peerId = meta.peerId;
      this.store.leave(roomId, peerId, socketId);
      this.broadcast(roomId, { type: "peer_left", version: 2, roomId, peerId }, socketId);
      meta.roomId = null;
      meta.peerId = null;
      return;
    }
    if (message.type !== "offer" && message.type !== "answer" && message.type !== "ice") {
      this.sendError(socket, "INVALID_MESSAGE", "Signaling message type is not relayable");
      return;
    }
    if (message.toPeerId === message.peerId) {
      this.sendError(socket, "INVALID_TARGET", "Signaling target must be another peer");
      return;
    }
    const target = this.store.get(message.roomId)?.participants.get(message.toPeerId);
    if (!target || target.socketId === socketId) {
      this.sendError(socket, "PEER_NOT_FOUND", "Signaling target is not connected");
      return;
    }
    for (const participant of this.store.participants(message.roomId)) {
      if (participant.peerId !== target.peerId) continue;
      this.sendBySocketId(participant.socketId, {
        type: "signal",
        version: 2,
        roomId: message.roomId,
        fromPeerId: message.peerId,
        toPeerId: message.toPeerId,
        signal: message,
      });
    }
  }

  private onClose(socket: WebSocket): void {
    const socketId = this.socketIds.get(socket);
    this.socketIds.delete(socket);
    const meta = this.metas.get(socket);
    if (meta?.authTimer) {
      clearTimeout(meta.authTimer);
      meta.authTimer = null;
    }
    if (!socketId || !meta?.roomId || !meta.peerId) return;
    const roomId = meta.roomId;
    const peerId = meta.peerId;
    this.store.leaveSocket(socketId);
    this.broadcast(roomId, { type: "peer_left", version: 2, roomId, peerId });
    meta.roomId = null;
    meta.peerId = null;
  }

  private sendError(socket: WebSocket, code: string, message: string): void {
    this.send(socket, { type: "error", version: 2, code, message });
  }

  private send(socket: WebSocket, message: RtcServerMessage): void {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(message));
  }

  private sendBySocketId(socketId: string, message: RtcServerMessage): void {
    for (const [socket, id] of this.socketIds.entries()) {
      if (id === socketId) {
        this.send(socket, message);
        return;
      }
    }
  }

  private broadcast(roomId: string, message: RtcServerMessage, exceptSocketId?: string): void {
    const room = this.store.get(roomId);
    if (!room) return;
    for (const participant of room.participants.values()) {
      if (participant.socketId === exceptSocketId) continue;
      this.sendBySocketId(participant.socketId, message);
    }
  }
}

function rawByteLength(data: RawData): number {
  if (Array.isArray(data)) return data.reduce((total, item) => total + item.byteLength, 0);
  if (data instanceof ArrayBuffer) return data.byteLength;
  return data.byteLength;
}

function signalingErrorMessage(code: string): string {
  switch (code) {
    case "ROOM_NOT_FOUND":
      return "Room could not be created";
    case "INVALID_SECRET":
      return "Room credential is invalid";
    case "ROOM_FULL":
      return "Room is full";
    case "DUPLICATE_PEER":
      return "Peer is already connected";
    case "HOST_REQUIRED":
      return "Host has not joined";
    case "SERVER_BUSY":
      return "Signaling server is at capacity";
    case "RATE_LIMITED":
      return "Signaling message rate limit exceeded";
    case "AUTH_TIMEOUT":
      return "Signaling join timed out";
    case "MESSAGE_TOO_LARGE":
      return "Signaling message is too large";
    default:
      return "Signaling request was rejected";
  }
}

export function parseRtcClientSignal(raw: unknown): RtcSignal | null {
  const parsed = RtcClientSignalSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function safeRtcServerError(code: string): Extract<RtcServerMessage, { type: "error" }> {
  const safeCode = /^[A-Z0-9_]{1,64}$/.test(code) ? code : "SIGNALING_ERROR";
  return RtcServerMessageSchema.parse({
    type: "error",
    version: 2,
    code: safeCode,
    message: signalingErrorMessage(safeCode),
  }) as Extract<RtcServerMessage, { type: "error" }>;
}
