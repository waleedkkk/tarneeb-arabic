import {
  ROOM_PROTOCOL_NAME,
  ROOM_PROTOCOL_VERSION,
  parseRoomEnvelope,
  serializeRoomEnvelope,
  type RoomEnvelope,
  type RoomRole,
} from "./protocol-v2";
import type {
  RoomPeer,
  RoomTransport,
  RoomTransportError,
  RoomTransportHandlers,
  RoomTransportStatus,
} from "./room-transport";

export interface BrowserWebSocketLike {
  readonly readyState: number;
  readonly bufferedAmount?: number;
  binaryType?: string;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event?: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event?: unknown) => void) | null;
  onclose: ((event?: { code?: number; reason?: string } | unknown) => void) | null;
}

export interface WebSocketRoomTransportOptions {
  url: string;
  roomId: string;
  peerId: string;
  role: RoomRole;
  socketFactory?: (url: string) => BrowserWebSocketLike;
  maxMessageBytes?: number;
  connectTimeoutMs?: number;
  maxReconnectAttempts?: number;
  reconnectBaseDelayMs?: number;
  maxReconnectDelayMs?: number;
  handlers?: RoomTransportHandlers;
}

const DEFAULT_MAX_MESSAGE_BYTES = 256 * 1024;
const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RECONNECT_ATTEMPTS = 5;
const DEFAULT_RECONNECT_BASE_DELAY_MS = 500;
const DEFAULT_MAX_RECONNECT_DELAY_MS = 8_000;

function decodeBinary(value: ArrayBuffer | ArrayBufferView): string {
  const bytes = value instanceof ArrayBuffer
    ? new Uint8Array(value)
    : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return new TextDecoder().decode(bytes);
}

function decodeMessage(value: unknown): Promise<string> {
  if (typeof value === "string") return Promise.resolve(value);
  if (value instanceof ArrayBuffer) return Promise.resolve(decodeBinary(value));
  if (ArrayBuffer.isView(value)) return Promise.resolve(decodeBinary(value));
  if (typeof Blob !== "undefined" && value instanceof Blob) return value.text();
  return Promise.reject(new Error("Unsupported WebSocket payload"));
}

function defaultSocketFactory(url: string): BrowserWebSocketLike {
  if (typeof WebSocket !== "function") throw new Error("WebSocket is not available");
  return new WebSocket(url) as unknown as BrowserWebSocketLike;
}

export class WebSocketRoomTransport implements RoomTransport {
  readonly roomId: string;
  readonly peerId: string;
  readonly role: RoomRole;
  status: RoomTransportStatus = "idle";

  private readonly url: string;
  private readonly socketFactory: (url: string) => BrowserWebSocketLike;
  private readonly maxMessageBytes: number;
  private readonly connectTimeoutMs: number;
  private readonly maxReconnectAttempts: number;
  private readonly reconnectBaseDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private handlers: RoomTransportHandlers;
  private socket: BrowserWebSocketLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private manuallyClosed = false;
  private connectResolve: (() => void) | null = null;
  private connectReject: ((error: Error) => void) | null = null;

  constructor(options: WebSocketRoomTransportOptions) {
    let url: URL;
    try {
      url = new URL(options.url);
    } catch {
      throw new Error("WebSocket URL is invalid");
    }
    if (url.protocol !== "wss:" || url.username || url.password) {
      throw new Error("WebSocket transport requires a WSS URL");
    }
    this.url = url.toString();
    this.roomId = options.roomId;
    this.peerId = options.peerId;
    this.role = options.role;
    this.socketFactory = options.socketFactory ?? defaultSocketFactory;
    this.maxMessageBytes = options.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES;
    this.connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? DEFAULT_MAX_RECONNECT_ATTEMPTS;
    this.reconnectBaseDelayMs = options.reconnectBaseDelayMs ?? DEFAULT_RECONNECT_BASE_DELAY_MS;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? DEFAULT_MAX_RECONNECT_DELAY_MS;
    this.handlers = options.handlers ?? {};
  }

  setHandlers(handlers: RoomTransportHandlers): void {
    this.handlers = handlers;
  }

  async connect(): Promise<void> {
    this.manuallyClosed = false;
    if (this.socket && (this.socket.readyState === 0 || this.socket.readyState === 1)) return;
    this.setStatus("connecting");
    await this.openSocket();
  }

  close(): void {
    this.manuallyClosed = true;
    this.clearReconnectTimer();
    this.clearConnectTimer();
    this.connectReject?.(new Error("WebSocket transport closed"));
    this.connectResolve = null;
    this.connectReject = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close(1000, "room closed");
    this.setStatus("closed");
    this.handlers.onClose?.();
  }

  getPeers(): readonly RoomPeer[] {
    return [];
  }

  send(message: RoomEnvelope): boolean {
    let encoded: string;
    try {
      encoded = serializeRoomEnvelope(message);
    } catch {
      this.emitError("MALFORMED_MESSAGE", "Room message failed validation");
      return false;
    }
    if (new TextEncoder().encode(encoded).byteLength > this.maxMessageBytes) {
      this.emitError("MESSAGE_TOO_LARGE", "Room message exceeds the size limit");
      return false;
    }
    const socket = this.socket;
    if (!socket || socket.readyState !== 1) {
      this.emitError("NOT_READY", "WebSocket is not open");
      return false;
    }
    if ((socket.bufferedAmount ?? 0) > this.maxMessageBytes) {
      this.emitError("CHANNEL_BACKPRESSURE", "WebSocket is backpressured");
      return false;
    }
    try {
      socket.send(encoded);
      return true;
    } catch {
      this.emitError("SEND_FAILED", "Unable to send room message");
      return false;
    }
  }

  private async openSocket(): Promise<void> {
    let socket: BrowserWebSocketLike;
    try {
      socket = this.socketFactory(this.url);
    } catch (error) {
      const failure = error instanceof Error ? error : new Error("Unable to create WebSocket");
      this.emitError("CONNECT_FAILED", failure.message);
      throw failure;
    }
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      this.connectResolve = () => {
        if (settled) return;
        settled = true;
        this.clearConnectTimer();
        resolve();
      };
      this.connectReject = (error) => {
        if (settled) return;
        settled = true;
        this.clearConnectTimer();
        reject(error);
      };
      this.connectTimer = setTimeout(() => {
        const error = new Error("WebSocket connection timed out");
        this.emitError("CONNECT_TIMEOUT", error.message);
        this.connectReject?.(error);
        try {
          socket.close();
        } catch {
          this.emitError("SOCKET_CLOSE_FAILED", "Unable to close timed out WebSocket");
        }
        if (!this.manuallyClosed) this.scheduleReconnect();
      }, this.connectTimeoutMs);
      socket.onopen = () => {
        this.reconnectAttempt = 0;
        this.setStatus("connected");
        this.handlers.onOpen?.();
        this.handlers.onReady?.();
        this.connectResolve?.();
      };
      socket.onmessage = (event) => {
        void this.receive(event.data);
      };
      socket.onerror = () => this.emitError("SOCKET_ERROR", "WebSocket connection error");
      socket.onclose = () => {
        this.socket = null;
        this.clearConnectTimer();
        this.connectReject?.(new Error("WebSocket connection closed"));
        if (this.manuallyClosed) return;
        this.scheduleReconnect();
      };
    });
  }

  private scheduleReconnect(): void {
    if (this.manuallyClosed || this.reconnectTimer) return;
    if (this.reconnectAttempt >= this.maxReconnectAttempts) {
      this.setStatus("error");
      this.emitError("RECONNECT_EXHAUSTED", "WebSocket reconnect limit reached");
      this.handlers.onClose?.();
      return;
    }
    const attempt = this.reconnectAttempt++;
    const delay = Math.min(this.maxReconnectDelayMs, this.reconnectBaseDelayMs * 2 ** attempt);
    this.setStatus("connecting");
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.openSocket().catch((error) => {
        this.emitError("RECONNECT_FAILED", error instanceof Error ? error.message : "WebSocket reconnect failed");
        this.scheduleReconnect();
      });
    }, delay);
  }

  private async receive(raw: unknown): Promise<void> {
    let text: string;
    try {
      text = await decodeMessage(raw);
    } catch {
      this.emitError("MALFORMED_MESSAGE", "Room message is not valid text");
      return;
    }
    if (new TextEncoder().encode(text).byteLength > this.maxMessageBytes) {
      this.emitError("MESSAGE_TOO_LARGE", "Room message exceeds the size limit");
      return;
    }
    let rawMessage: unknown;
    try {
      rawMessage = JSON.parse(text);
    } catch {
      this.emitError("MALFORMED_MESSAGE", "Room message is not valid JSON");
      return;
    }
    const message = parseRoomEnvelope(rawMessage);
    if (!message || message.protocol !== ROOM_PROTOCOL_NAME || message.version !== ROOM_PROTOCOL_VERSION || message.roomId !== this.roomId || message.senderId === this.peerId) {
      this.emitError("MALFORMED_MESSAGE", "Room message failed validation");
      return;
    }
    this.handlers.onMessage?.(message);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private clearConnectTimer(): void {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
  }

  private setStatus(status: RoomTransportStatus): void {
    this.status = status;
    this.handlers.onStatus?.(status);
  }

  private emitError(code: string, message: string): void {
    this.handlers.onError?.({ code, message });
  }
}
