import {
  parseRtcServerMessage,
  ROOM_PROTOCOL_VERSION,
  type RtcServerMessage,
  type RtcSignal,
} from "./protocol-v2";
import { WebRtcRoomTransport, type WebRtcTransportOptions } from "./webrtc-transport";
import { isAllowedRtcSignalingUrl } from "./room-descriptor";

export interface RtcSignalingSocketLike {
  readonly readyState: number;
  binaryType?: string;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event?: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event?: unknown) => void) | null;
  onclose: ((event?: unknown) => void) | null;
}

export interface RtcSignalingClientOptions {
  signalingUrl: string;
  roomId: string;
  peerId: string;
  role: "host" | "guest";
  socketFactory?: (url: string) => RtcSignalingSocketLike;
  maxMessageBytes?: number;
  connectTimeoutMs?: number;
  onMessage?: (message: RtcServerMessage) => void;
  onStatus?: (status: "connecting" | "connected" | "closed" | "error") => void;
  onError?: (error: { code: string; message: string }) => void;
}

const DEFAULT_MAX_MESSAGE_BYTES = 1_100_000;
const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;

function defaultSocketFactory(url: string): RtcSignalingSocketLike {
  if (typeof WebSocket !== "function") throw new Error("WebSocket is not available");
  return new WebSocket(url) as unknown as RtcSignalingSocketLike;
}

function decodeMessage(value: unknown): Promise<string> {
  if (typeof value === "string") return Promise.resolve(value);
  if (value instanceof ArrayBuffer) return Promise.resolve(new TextDecoder().decode(new Uint8Array(value)));
  if (ArrayBuffer.isView(value)) return Promise.resolve(new TextDecoder().decode(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)));
  if (typeof Blob !== "undefined" && value instanceof Blob) return value.text();
  return Promise.reject(new Error("Unsupported signaling payload"));
}

export class RtcSignalingClient {
  private readonly options: RtcSignalingClientOptions;
  private readonly url: string;
  private readonly socketFactory: (url: string) => RtcSignalingSocketLike;
  private socket: RtcSignalingSocketLike | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectResolve: (() => void) | null = null;
  private connectReject: ((error: Error) => void) | null = null;
  private closed = false;

  constructor(options: RtcSignalingClientOptions) {
    let url: URL;
    try {
      url = new URL(options.signalingUrl);
    } catch {
      throw new Error("Signaling URL is invalid");
    }
    if (!isAllowedRtcSignalingUrl(url.toString())) {
      throw new Error("Signaling requires a WSS URL");
    }
    this.options = options;
    this.url = url.toString();
    this.socketFactory = options.socketFactory ?? defaultSocketFactory;
  }

  async connect(): Promise<void> {
    this.closed = false;
    this.options.onStatus?.("connecting");
    let socket: RtcSignalingSocketLike;
    try {
      socket = this.socketFactory(this.url);
    } catch (error) {
      this.options.onStatus?.("error");
      this.options.onError?.({ code: "CONNECT_FAILED", message: "Unable to open signaling" });
      throw error instanceof Error ? error : new Error("Unable to open signaling");
    }
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        if (this.connectTimer) clearTimeout(this.connectTimer);
        this.connectTimer = null;
        if (error) {
          this.connectReject = null;
          this.connectResolve = null;
          reject(error);
        } else {
          this.connectResolve = null;
          this.connectReject = null;
          resolve();
        }
      };
      this.connectResolve = () => finish();
      this.connectReject = (error) => finish(error);
      this.connectTimer = setTimeout(() => {
        const error = new Error("Signaling connection timed out");
        this.options.onError?.({ code: "CONNECT_TIMEOUT", message: "Signaling connection timed out" });
        try { socket.close(); } catch { return; }
        finish(error);
      }, this.options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS);
      socket.onopen = () => {
        this.options.onStatus?.("connected");
        finish();
      };
      socket.onmessage = (event) => { void this.receive(event.data); };
      socket.onerror = () => this.options.onError?.({ code: "SOCKET_ERROR", message: "Signaling connection error" });
      socket.onclose = () => {
        this.socket = null;
        if (!settled) finish(new Error("Signaling connection closed"));
        if (!this.closed) this.options.onStatus?.("error");
      };
    });
  }

  send(signal: RtcSignal): boolean {
    const socket = this.socket;
    if (!socket || socket.readyState !== 1) {
      this.options.onError?.({ code: "NOT_READY", message: "Signaling is not ready" });
      return false;
    }
    const encoded = JSON.stringify(signal);
    if (new TextEncoder().encode(encoded).byteLength > (this.options.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES)) {
      this.options.onError?.({ code: "MESSAGE_TOO_LARGE", message: "Signaling message is too large" });
      return false;
    }
    try {
      socket.send(encoded);
      return true;
    } catch {
      this.options.onError?.({ code: "SEND_FAILED", message: "Unable to send signaling message" });
      return false;
    }
  }

  close(): void {
    this.closed = true;
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
    this.connectResolve = null;
    this.connectReject = null;
    this.socket?.close(1000, "room closed");
    this.socket = null;
    this.options.onStatus?.("closed");
  }

  private async receive(raw: unknown): Promise<void> {
    let text: string;
    try {
      text = await decodeMessage(raw);
    } catch {
      this.options.onError?.({ code: "MALFORMED_MESSAGE", message: "Signaling payload is not text" });
      return;
    }
    if (new TextEncoder().encode(text).byteLength > (this.options.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES)) {
      this.options.onError?.({ code: "MESSAGE_TOO_LARGE", message: "Signaling message is too large" });
      return;
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      this.options.onError?.({ code: "MALFORMED_MESSAGE", message: "Signaling message is invalid JSON" });
      return;
    }
    const message = parseRtcServerMessage(value);
    if (!message || !("version" in message) || message.version !== ROOM_PROTOCOL_VERSION) {
      this.options.onError?.({ code: "MALFORMED_MESSAGE", message: "Signaling message failed validation" });
      return;
    }
    if (message.type === "error") this.options.onError?.({ code: message.code, message: message.message });
    this.options.onMessage?.(message);
  }
}

export interface RtcRoomConnectionOptions extends RtcSignalingClientOptions {
  secret: string;
  transportOptions?: Omit<WebRtcTransportOptions, "roomId" | "peerId" | "role" | "sendSignal" | "secret" | "onSignal">;
}

export interface RtcRoomConnection {
  signaling: RtcSignalingClient;
  transport: WebRtcRoomTransport;
  connect: () => Promise<void>;
  close: () => void;
  restartIce: (peerId?: string) => Promise<boolean>;
}

export function createRtcRoomConnection(options: RtcRoomConnectionOptions): RtcRoomConnection {
  let transport: WebRtcRoomTransport;
  const signaling = new RtcSignalingClient({
    ...options,
    onMessage: (message) => {
      void transport.handleSignal(message);
      options.onMessage?.(message);
    },
  });
  transport = new WebRtcRoomTransport({
    ...options.transportOptions,
    roomId: options.roomId,
    peerId: options.peerId,
    role: options.role,
    secret: options.secret,
    sendSignal: (signal) => signaling.send(signal),
    onSignal: () => undefined,
  });
  return {
    signaling,
    transport,
    connect: async () => {
      await signaling.connect();
      await transport.connect();
    },
    close: () => {
      transport.close();
      signaling.close();
    },
    restartIce: (peerId) => transport.restartIce(peerId),
  };
}
