import {
  LAN_ROOM_GATEWAY_PATH,
  ROOM_GATEWAY_PEER_ID,
  RoomPeerIdSchema,
  makeRoomEnvelope,
  parseRoomEnvelope,
  serializeRoomEnvelope,
  type RoomEnvelope,
} from "./protocol-v2";
import { RoomDescriptorSchema, parseRoomDescriptor, type RoomDescriptor } from "./room-descriptor";
import type { RoomPeer, RoomTransport, RoomTransportError, RoomTransportHandlers, RoomTransportStatus } from "./room-transport";

const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RECONNECT_ATTEMPTS = 5;
const DEFAULT_RECONNECT_BASE_DELAY_MS = 500;
const DEFAULT_RECONNECT_MAX_DELAY_MS = 8_000;

export interface NativeWebSocketLike {
  readonly readyState: number;
  binaryType?: string;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event?: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event?: unknown) => void) | null;
  onclose: ((event?: unknown) => void) | null;
}

export interface NativeLanHostTransportOptions {
  descriptor: string | RoomDescriptor;
  peerId: string;
  playerName: string;
  socketFactory?: (url: string) => NativeWebSocketLike;
  maxMessageBytes?: number;
  connectTimeoutMs?: number;
  welcomeTimeoutMs?: number;
  maxReconnectAttempts?: number;
  reconnectBaseDelayMs?: number;
  maxReconnectDelayMs?: number;
  handlers?: RoomTransportHandlers;
}

interface AuthenticationWaiter {
  resolve: () => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class NativeLanHostTransport implements RoomTransport {
  readonly roomId: string;
  readonly peerId: string;
  readonly role = "host" as const;
  readonly managesHandshake = true;
  status: RoomTransportStatus = "idle";

  private readonly playerName: string;
  private readonly secret: string;
  private readonly url: string;
  private readonly socketFactory: (url: string) => NativeWebSocketLike;
  private readonly maxMessageBytes: number;
  private readonly welcomeTimeoutMs: number;
  private readonly maxReconnectAttempts: number;
  private readonly reconnectBaseDelayMs: number;
  private readonly reconnectMaxDelayMs: number;
  private handlers: RoomTransportHandlers;
  private socket: NativeWebSocketLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private authenticationWaiter: AuthenticationWaiter | null = null;
  private reconnectAttempt = 0;
  private sequence = 0;
  private authenticated = false;
  private opened = false;
  private manuallyClosed = false;

  constructor(options: NativeLanHostTransportOptions) {
    const descriptor = resolveDescriptor(options.descriptor);
    if (!RoomPeerIdSchema.safeParse(options.peerId).success) throw new Error("LAN host peer identity is invalid");
    this.roomId = descriptor.roomId;
    this.peerId = options.peerId;
    this.playerName = options.playerName.trim() || "مضيف";
    this.secret = descriptor.secret;
    this.url = descriptor.signalingUrl;
    this.socketFactory = options.socketFactory ?? defaultSocketFactory;
    this.maxMessageBytes = options.maxMessageBytes ?? 256 * 1024;
    this.welcomeTimeoutMs = options.welcomeTimeoutMs ?? options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? DEFAULT_MAX_RECONNECT_ATTEMPTS;
    this.reconnectBaseDelayMs = options.reconnectBaseDelayMs ?? DEFAULT_RECONNECT_BASE_DELAY_MS;
    this.reconnectMaxDelayMs = options.maxReconnectDelayMs ?? DEFAULT_RECONNECT_MAX_DELAY_MS;
    this.handlers = options.handlers ?? {};
  }

  setHandlers(handlers: RoomTransportHandlers): void {
    this.handlers = handlers;
  }

  async connect(): Promise<void> {
    if (this.status === "ready") return;
    this.manuallyClosed = false;
    const authenticated = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.authenticationWaiter = null;
        reject(new Error("LAN room welcome timed out"));
      }, this.welcomeTimeoutMs);
      this.authenticationWaiter = { resolve, reject, timer };
    });
    this.setStatus("connecting");
    try {
      this.openSocket();
      await authenticated;
    } catch (error) {
      const failure = error instanceof Error ? error : new Error("Unable to authenticate LAN host");
      this.rejectAuthentication(failure);
      this.close();
      throw failure;
    }
  }

  close(): void {
    this.manuallyClosed = true;
    this.clearReconnectTimer();
    this.rejectAuthentication(new Error("LAN host transport closed"));
    const socket = this.socket;
    this.socket = null;
    try {
      socket?.close(1000, "room closed");
    } catch {
      this.emitError("SOCKET_CLOSE_FAILED", "Unable to close LAN room socket");
    }
    this.setStatus("closed");
    this.handlers.onClose?.();
  }

  getPeers(): readonly RoomPeer[] {
    return [];
  }

  send(envelope: RoomEnvelope): boolean {
    const socket = this.socket;
    if (!this.authenticated || envelope.roomId !== this.roomId || envelope.senderId !== this.peerId) {
      this.emitError("IDENTITY_MISMATCH", "LAN room envelope identity does not match");
      return false;
    }
    if (!socket || socket.readyState !== 1) {
      this.emitError("NOT_READY", "LAN host socket is not open");
      return false;
    }
    try {
      const encoded = serializeRoomEnvelope(envelope);
      if (new TextEncoder().encode(encoded).byteLength > this.maxMessageBytes) {
        this.emitError("MESSAGE_TOO_LARGE", "LAN room message exceeds the size limit");
        return false;
      }
      socket.send(encoded);
      return true;
    } catch {
      this.emitError("SEND_FAILED", "Unable to send LAN room message");
      return false;
    }
  }

  private openSocket(): void {
    let socket: NativeWebSocketLike;
    try {
      socket = this.socketFactory(this.url);
    } catch (error) {
      this.rejectAuthentication(error instanceof Error ? error : new Error("Unable to create LAN room socket"));
      return;
    }
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    socket.onopen = () => {
      if (this.socket !== socket || this.manuallyClosed) return;
      this.setStatus("connected");
      this.sendHello();
    };
    socket.onmessage = (event) => {
      if (this.socket === socket) void this.receive(event.data);
    };
    socket.onerror = () => this.emitError("SOCKET_ERROR", "LAN host socket error");
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (!this.authenticated) this.rejectAuthentication(new Error("LAN host socket closed before welcome"));
      if (!this.manuallyClosed) this.scheduleReconnect();
    };
  }

  private sendHello(): void {
    try {
      const socket = this.socket;
      if (!socket || socket.readyState !== 1) throw new Error("LAN host socket is not open");
      const hello = makeRoomEnvelope(this.roomId, this.peerId, this.sequence++, {
        type: "hello",
        role: "host",
        name: this.playerName,
        peerId: this.peerId,
        secret: this.secret,
      });
      const encoded = JSON.stringify(hello);
      if (new TextEncoder().encode(encoded).byteLength > this.maxMessageBytes) throw new Error("LAN room hello exceeds the size limit");
      socket.send(encoded);
    } catch (error) {
      const failure = error instanceof Error ? error : new Error("Unable to send LAN room authentication");
      this.emitError("AUTH_SEND_FAILED", failure.message);
      this.rejectAuthentication(failure);
      this.close();
    }
  }

  private async receive(raw: unknown): Promise<void> {
    let text: string;
    try {
      text = decodeMessage(raw);
    } catch {
      this.emitError("MALFORMED_MESSAGE", "LAN room message is not valid text");
      return;
    }
    if (new TextEncoder().encode(text).byteLength > this.maxMessageBytes) {
      this.emitError("MESSAGE_TOO_LARGE", "LAN room message exceeds the size limit");
      return;
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      this.emitError("MALFORMED_MESSAGE", "LAN room message is not valid JSON");
      return;
    }
    const envelope = parseEnvelope(value);
    if (!envelope || envelope.roomId !== this.roomId || envelope.senderId === this.peerId) {
      this.emitError("MALFORMED_MESSAGE", "LAN room message failed validation");
      return;
    }
    if (envelope.message.type === "welcome") {
      const valid = envelope.senderId === ROOM_GATEWAY_PEER_ID
        && envelope.message.peerId === this.peerId
        && envelope.message.role === "host"
        && envelope.message.seat === 0;
      if (!valid) {
        const error = new Error("LAN room welcome identity is invalid");
        this.emitError("AUTH_FAILED", error.message);
        this.rejectAuthentication(error);
        this.close();
        return;
      }
      const firstConnection = !this.opened;
      this.opened = true;
      this.authenticated = true;
      this.reconnectAttempt = 0;
      this.setStatus("ready");
      if (firstConnection) this.handlers.onOpen?.();
      this.handlers.onReady?.();
      this.resolveAuthentication();
    } else if (envelope.message.type === "error" && !this.authenticated) {
      this.emitError(envelope.message.code, envelope.message.message);
      this.rejectAuthentication(new Error(envelope.message.message));
      this.close();
      return;
    }
    if (envelope.message.type === "peer_joined") {
      this.handlers.onPeerReady?.({ id: envelope.message.peerId, role: envelope.message.role });
    } else if (envelope.message.type === "peer_left") {
      this.handlers.onPeerLeave?.({ id: envelope.message.peerId, role: "guest" });
    }
    this.handlers.onMessage?.(envelope);
  }

  private scheduleReconnect(): void {
    if (this.manuallyClosed || this.reconnectTimer) return;
    if (this.reconnectAttempt >= this.maxReconnectAttempts) {
      this.setStatus("error");
      this.emitError("RECONNECT_EXHAUSTED", "LAN host reconnect limit reached");
      this.handlers.onClose?.();
      return;
    }
    const attempt = this.reconnectAttempt++;
    const delay = Math.min(this.reconnectMaxDelayMs, this.reconnectBaseDelayMs * 2 ** attempt);
    this.setStatus("connecting");
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private resolveAuthentication(): void {
    const waiter = this.authenticationWaiter;
    if (!waiter) return;
    this.authenticationWaiter = null;
    clearTimeout(waiter.timer);
    waiter.resolve();
  }

  private rejectAuthentication(error: Error): void {
    const waiter = this.authenticationWaiter;
    if (!waiter) return;
    this.authenticationWaiter = null;
    clearTimeout(waiter.timer);
    waiter.reject(error);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private setStatus(status: RoomTransportStatus): void {
    this.status = status;
    this.handlers.onStatus?.(status);
  }

  private emitError(error: RoomTransportError | string, message?: string): void {
    if (typeof error === "string") this.handlers.onError?.({ code: error, message: message ?? "LAN host transport error" });
    else this.handlers.onError?.(error);
  }
}

export function createNativeLanHostTransport(options: NativeLanHostTransportOptions): NativeLanHostTransport {
  return new NativeLanHostTransport(options);
}

function resolveDescriptor(value: string | RoomDescriptor): RoomDescriptor {
  const parsed = typeof value === "string" ? parseRoomDescriptor(value).descriptor : RoomDescriptorSchema.parse(value);
  if (!parsed) throw new Error("LAN room descriptor is invalid");
  const url = new URL(parsed.signalingUrl);
  if (url.protocol !== "wss:" || url.username || url.password || url.pathname !== LAN_ROOM_GATEWAY_PATH) {
    throw new Error("LAN host transport requires a WSS /ws/lan/v2 URL");
  }
  return parsed;
}

function defaultSocketFactory(url: string): NativeWebSocketLike {
  if (typeof WebSocket !== "function") throw new Error("WebSocket is not available");
  return new WebSocket(url) as unknown as NativeWebSocketLike;
}

function decodeMessage(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(value));
  if (ArrayBuffer.isView(value)) return new TextDecoder().decode(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  if (typeof Blob !== "undefined" && value instanceof Blob) throw new Error("Unsupported LAN room payload");
  throw new Error("Unsupported LAN room payload");
}

function parseEnvelope(value: unknown): RoomEnvelope | null {
  return parseRoomEnvelope(value);
}
