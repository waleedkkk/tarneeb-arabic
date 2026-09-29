import { createHash, randomBytes as secureRandomBytes } from "node:crypto";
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
  participants: Map<string, SignalingParticipant>;
}

export type SignalingJoinResult =
  | { ok: true; room: SignalingRoom; participant: SignalingParticipant }
  | { ok: false; code: "ROOM_NOT_FOUND" | "INVALID_SECRET" | "ROOM_FULL" | "DUPLICATE_PEER" | "HOST_REQUIRED" };

export interface RtcSignalingStoreOptions {
  roomTtlMs?: number;
  now?: () => number;
}

export class RtcSignalingStore {
  private readonly rooms = new Map<string, SignalingRoom>();
  private readonly roomTtlMs: number;
  private readonly now: () => number;

  constructor(options: RtcSignalingStoreOptions = {}) {
    this.roomTtlMs = options.roomTtlMs ?? DEFAULT_ROOM_TTL_MS;
    this.now = options.now ?? Date.now;
  }

  get roomCount(): number {
    this.cleanup();
    return this.rooms.size;
  }

  join(roomId: string, peerId: string, role: "host" | "guest", secret: string, socketId: string): SignalingJoinResult {
    this.cleanup();
    const existing = this.rooms.get(roomId);
    const secretHash = hashSecret(secret);
    if (!existing) {
      if (role !== "host") return { ok: false, code: "HOST_REQUIRED" };
      const room: SignalingRoom = {
        roomId,
        secretHash,
        expiresAt: this.now() + this.roomTtlMs,
        hostPeerId: peerId,
        participants: new Map(),
      };
      const participant: SignalingParticipant = { peerId, role, socketId };
      room.participants.set(peerId, participant);
      this.rooms.set(roomId, room);
      return { ok: true, room, participant };
    }
    if (existing.secretHash !== secretHash) return { ok: false, code: "INVALID_SECRET" };
    if (existing.participants.has(peerId)) return { ok: false, code: "DUPLICATE_PEER" };
    if (role === "host") return { ok: false, code: "ROOM_NOT_FOUND" };
    if (existing.participants.size >= MAX_ROOM_PARTICIPANTS) return { ok: false, code: "ROOM_FULL" };
    const participant: SignalingParticipant = { peerId, role, socketId };
    existing.participants.set(peerId, participant);
    existing.expiresAt = this.now() + this.roomTtlMs;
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

export interface CreateRtcRoomRegistrationOptions {
  signalingUrl: string;
  roomId?: string;
  hostPeerId?: string;
  secret?: string;
  /** دليل رموز اختياري: عند تمريره يُصدر رمز دعوة للواصف (null عند الامتلاء). */
  directory?: ShortCodeDirectory;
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
    joinCode: options.directory ? options.directory.issue(descriptor) : null,
  };
}

export interface RtcSignalingServerOptions extends RtcSignalingStoreOptions {
  path?: string;
  maxMessageBytes?: number;
  cleanupIntervalMs?: number;
  store?: RtcSignalingStore;
}

interface SocketMeta {
  roomId: string | null;
  peerId: string | null;
}

export class RtcSignalingServer {
  private readonly wss: WebSocketServer;
  private readonly httpServer: Server;
  private readonly path: string;
  private readonly upgradeHandler: (request: IncomingMessage, socket: Duplex, head: Buffer) => void;
  private readonly store: RtcSignalingStore;
  private readonly maxMessageBytes: number;
  private readonly cleanupTimer: ReturnType<typeof setInterval>;
  private readonly socketIds = new Map<WebSocket, string>();
  private readonly metas = new WeakMap<WebSocket, SocketMeta>();
  private nextSocketId = 0;
  private destroyed = false;

  constructor(httpServer: Server, options: RtcSignalingServerOptions = {}) {
    this.store = options.store ?? new RtcSignalingStore(options);
    this.maxMessageBytes = options.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES;
    this.httpServer = httpServer;
    this.path = options.path ?? RTC_SIGNALING_PATH;
    this.wss = new WebSocketServer({ noServer: true });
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
    this.wss.close();
  }

  getStore(): RtcSignalingStore {
    return this.store;
  }

  private onConnection(socket: WebSocket): void {
    const socketId = `rtc-${++this.nextSocketId}`;
    this.socketIds.set(socket, socketId);
    this.metas.set(socket, { roomId: null, peerId: null });
    socket.on("message", (data, isBinary) => this.onMessage(socket, socketId, data, isBinary));
    socket.on("close", () => this.onClose(socket));
  }

  private onMessage(socket: WebSocket, socketId: string, data: RawData, isBinary: boolean): void {
    if (this.destroyed) return;
    const byteLength = isBinary
      ? (Array.isArray(data) ? data.reduce((total, item) => total + item.byteLength, 0) : data.byteLength)
      : Buffer.byteLength(data.toString());
    if (byteLength > this.maxMessageBytes) {
      this.sendError(socket, "MESSAGE_TOO_LARGE", "Signaling message is too large");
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
      const result = this.store.join(message.roomId, message.peerId, message.role, message.secret, socketId);
      if (!result.ok) {
        this.sendError(socket, result.code, signalingErrorMessage(result.code));
        return;
      }
      meta.roomId = message.roomId;
      meta.peerId = message.peerId;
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
