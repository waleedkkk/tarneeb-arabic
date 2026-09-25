import {
  LAN_ROOM_GATEWAY_PATH,
  ROOM_GATEWAY_PEER_ID,
  RoomPeerIdSchema,
  makeRoomEnvelope,
  type RoomEnvelope,
} from "./protocol-v2";
import { RoomDescriptorSchema, parseRoomDescriptor, type RoomDescriptor } from "./room-descriptor";
import type { RoomPeer, RoomTransport, RoomTransportError, RoomTransportHandlers, RoomTransportStatus } from "./room-transport";
import { WebSocketRoomTransport, type BrowserWebSocketLike } from "./websocket-transport";

const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RECONNECT_ATTEMPTS = 5;
const DEFAULT_RECONNECT_BASE_DELAY_MS = 500;
const DEFAULT_RECONNECT_MAX_DELAY_MS = 8_000;

export interface BrowserLanGuestTransportOptions {
  descriptor: string | RoomDescriptor;
  peerId: string;
  playerName: string;
  socketFactory?: (url: string) => BrowserWebSocketLike;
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

export class BrowserLanGuestTransport implements RoomTransport {
  readonly roomId: string;
  readonly peerId: string;
  readonly role = "guest" as const;
  readonly managesHandshake = true;
  status: RoomTransportStatus = "idle";

  private readonly playerName: string;
  private readonly secret: string;
  private readonly delegate: WebSocketRoomTransport;
  private readonly welcomeTimeoutMs: number;
  private handlers: RoomTransportHandlers;
  private sequence = 0;
  private authenticated = false;
  private opened = false;
  private authenticationWaiter: AuthenticationWaiter | null = null;

  constructor(options: BrowserLanGuestTransportOptions) {
    const descriptor = resolveDescriptor(options.descriptor);
    if (!RoomPeerIdSchema.safeParse(options.peerId).success) throw new Error("LAN guest peer identity is invalid");
    this.roomId = descriptor.roomId;
    this.peerId = options.peerId;
    this.playerName = options.playerName.trim() || "لاعب";
    this.secret = descriptor.secret;
    this.welcomeTimeoutMs = options.welcomeTimeoutMs ?? options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    this.handlers = options.handlers ?? {};
    this.delegate = new WebSocketRoomTransport({
      url: descriptor.signalingUrl,
      roomId: descriptor.roomId,
      peerId: options.peerId,
      role: "guest",
      socketFactory: options.socketFactory,
      maxMessageBytes: options.maxMessageBytes,
      connectTimeoutMs: options.connectTimeoutMs,
      maxReconnectAttempts: options.maxReconnectAttempts ?? DEFAULT_MAX_RECONNECT_ATTEMPTS,
      reconnectBaseDelayMs: options.reconnectBaseDelayMs ?? DEFAULT_RECONNECT_BASE_DELAY_MS,
      maxReconnectDelayMs: options.maxReconnectDelayMs ?? DEFAULT_RECONNECT_MAX_DELAY_MS,
      handlers: {
        onReady: () => this.sendHello(),
        onMessage: (envelope) => this.receive(envelope),
        onError: (error) => this.handleError(error),
        onStatus: (status) => {
          if (!this.authenticated && status !== "ready") this.setStatus(status);
        },
        onClose: () => {
          if (this.status === "closed") return;
          this.setStatus("error");
          this.handlers.onClose?.();
        },
      },
    });
  }

  setHandlers(handlers: RoomTransportHandlers): void {
    this.handlers = handlers;
  }

  async connect(): Promise<void> {
    if (this.status === "ready") return;
    const authenticated = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error("LAN room welcome timed out");
        this.authenticationWaiter = null;
        reject(error);
      }, this.welcomeTimeoutMs);
      this.authenticationWaiter = { resolve, reject, timer };
    });
    this.setStatus("connecting");
    try {
      await this.delegate.connect();
      if (!this.authenticated) await authenticated;
    } catch (error) {
      const failure = error instanceof Error ? error : new Error("Unable to join LAN room");
      this.rejectAuthentication(failure);
      this.delegate.close();
      this.setStatus("error");
      throw failure;
    }
  }

  close(): void {
    this.rejectAuthentication(new Error("LAN room transport closed"));
    this.setStatus("closed");
    this.delegate.close();
    this.handlers.onClose?.();
  }

  getPeers(): readonly RoomPeer[] {
    return [];
  }

  send(envelope: RoomEnvelope): boolean {
    if (!this.authenticated || envelope.roomId !== this.roomId || envelope.senderId !== this.peerId) {
      this.emitError("IDENTITY_MISMATCH", "LAN room envelope identity does not match");
      return false;
    }
    return this.delegate.send(envelope);
  }

  private sendHello(): void {
    if (this.status === "closed") return;
    try {
      const sent = this.delegate.send(makeRoomEnvelope(this.roomId, this.peerId, this.sequence++, {
        type: "hello",
        role: "guest",
        name: this.playerName,
        peerId: this.peerId,
        secret: this.secret,
      }));
      if (!sent) throw new Error("Unable to send LAN room authentication");
    } catch {
      const error = new Error("Unable to send LAN room authentication");
      this.emitError("AUTH_SEND_FAILED", error.message);
      this.rejectAuthentication(error);
      this.close();
    }
  }

  private receive(envelope: RoomEnvelope): void {
    if (envelope.message.type === "welcome") {
      const valid = envelope.senderId === ROOM_GATEWAY_PEER_ID
        && envelope.message.peerId === this.peerId
        && envelope.message.role === "guest"
        && envelope.message.seat >= 1
        && envelope.message.seat <= 3;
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
      this.setStatus("ready");
      if (firstConnection) this.handlers.onOpen?.();
      this.handlers.onReady?.();
      this.resolveAuthentication();
      this.handlers.onMessage?.(envelope);
      return;
    }
    if (envelope.message.type === "error" && !this.authenticated) {
      this.emitError(envelope.message.code, envelope.message.message);
      this.rejectAuthentication(new Error(envelope.message.message));
      this.close();
      return;
    }
    this.dispatchPeerEvent(envelope);
    this.handlers.onMessage?.(envelope);
  }

  private dispatchPeerEvent(envelope: RoomEnvelope): void {
    if (envelope.message.type === "peer_joined") {
      this.handlers.onPeerJoin?.({ id: envelope.message.peerId, role: envelope.message.role });
      return;
    }
    if (envelope.message.type === "peer_left") {
      this.handlers.onPeerLeave?.({ id: envelope.message.peerId, role: "host" });
    }
  }

  private handleError(error: RoomTransportError): void {
    this.emitError(error.code, error.message);
    if (!this.authenticated) this.rejectAuthentication(new Error(error.message));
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

  private setStatus(status: RoomTransportStatus): void {
    this.status = status;
    this.handlers.onStatus?.(status);
  }

  private emitError(code: string, message: string): void {
    this.handlers.onError?.({ code, message });
  }
}

export function createBrowserLanGuestTransport(options: BrowserLanGuestTransportOptions): BrowserLanGuestTransport {
  return new BrowserLanGuestTransport(options);
}

function resolveDescriptor(value: string | RoomDescriptor): RoomDescriptor {
  const parsed = typeof value === "string" ? parseRoomDescriptor(value).descriptor : RoomDescriptorSchema.parse(value);
  if (!parsed) throw new Error("LAN room descriptor is invalid");
  const url = new URL(parsed.signalingUrl);
  if (url.protocol !== "wss:" || url.username || url.password || url.pathname !== LAN_ROOM_GATEWAY_PATH) {
    throw new Error("LAN room transport requires a WSS /ws/lan/v2 URL");
  }
  return parsed;
}
