import {
  RtcServerMessageSchema,
  RtcSignalSchema,
  makeRtcSignal,
  parseRoomEnvelope,
  serializedRoomEnvelopeBytes,
  type RtcServerMessage,
  type RtcSignal,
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

export interface RtcSessionDescriptionLike {
  type: "offer" | "answer" | "pranswer" | "rollback";
  sdp: string;
}

export interface RtcIceCandidateLike {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
  toJSON?: () => RtcIceCandidateLike;
}

export interface RtcDataChannelLike {
  readyState: string;
  ordered?: boolean;
  maxRetransmits?: number | null;
  bufferedAmount?: number;
  binaryType?: string;
  send(data: string): void;
  close(): void;
  onopen: ((event?: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event?: unknown) => void) | null;
}

export interface RtcPeerConnectionLike {
  createDataChannel(label: string, options?: { ordered?: boolean }): RtcDataChannelLike;
  createOffer(options?: { iceRestart?: boolean }): Promise<RtcSessionDescriptionLike>;
  createAnswer(): Promise<RtcSessionDescriptionLike>;
  setLocalDescription(description: RtcSessionDescriptionLike): Promise<void>;
  setRemoteDescription(description: RtcSessionDescriptionLike): Promise<void>;
  addIceCandidate(candidate: RtcIceCandidateLike): Promise<void>;
  close(): void;
  restartIce?: () => void;
  /** للمصافحة اليدوية non-trickle: قراءة SDP الكامل بعد اكتمال الجمع. */
  localDescription?: RtcSessionDescriptionLike | null;
  iceGatheringState?: string;
  onicegatheringstatechange?: (() => void) | null;
  onicecandidate: ((event: { candidate: RtcIceCandidateLike | null }) => void) | null;
  ondatachannel: ((event: { channel: RtcDataChannelLike }) => void) | null;
  onconnectionstatechange: (() => void) | null;
  connectionState?: string;
}

export interface WebRtcTransportOptions {
  roomId: string;
  peerId: string;
  role: RoomRole;
  secret: string;
  sendSignal: (signal: RtcSignal) => void;
  onSignal: (signal: RtcSignal | RtcServerMessage) => void;
  createPeerConnection?: (configuration?: RTCConfiguration) => RtcPeerConnectionLike;
  rtcConfiguration?: RTCConfiguration;
  maxMessageBytes?: number;
  connectTimeoutMs?: number;
  iceGatheringTimeoutMs?: number;
  handlers?: RoomTransportHandlers;
}

interface PeerEntry {
  peerId: string;
  connection: RtcPeerConnectionLike;
  channel: RtcDataChannelLike | null;
  remoteDescriptionSet: boolean;
  pendingCandidates: RtcIceCandidateLike[];
  iceTimer: ReturnType<typeof setTimeout> | null;
}

const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_MESSAGE_BYTES = 256 * 1024;

function candidateData(candidate: RtcIceCandidateLike): RtcIceCandidateLike {
  return typeof candidate.toJSON === "function" ? candidate.toJSON() : candidate;
}

function candidateMessage(candidate: RtcIceCandidateLike): RtcIceCandidateLike {
  const value = candidateData(candidate);
  return {
    candidate: value.candidate,
    sdpMid: value.sdpMid,
    sdpMLineIndex: value.sdpMLineIndex,
    usernameFragment: value.usernameFragment,
  };
}

function defaultPeerConnectionFactory(): RtcPeerConnectionLike {
  if (typeof RTCPeerConnection !== "function") throw new Error("WebRTC is not available");
  return new RTCPeerConnection() as unknown as RtcPeerConnectionLike;
}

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
  return Promise.reject(new Error("Unsupported data channel payload"));
}

export class WebRtcRoomTransport implements RoomTransport {
  readonly roomId: string;
  readonly peerId: string;
  readonly role: RoomRole;
  status: RoomTransportStatus = "idle";

  private readonly options: Required<Pick<WebRtcTransportOptions, "secret" | "sendSignal" | "onSignal" | "maxMessageBytes" | "connectTimeoutMs" | "iceGatheringTimeoutMs">> & Omit<WebRtcTransportOptions, "secret" | "sendSignal" | "onSignal" | "maxMessageBytes" | "connectTimeoutMs" | "iceGatheringTimeoutMs">;
  private handlers: RoomTransportHandlers;
  private readonly peers = new Map<string, PeerEntry>();
  private closed = false;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectResolve: (() => void) | null = null;
  private connectReject: ((error: Error) => void) | null = null;

  constructor(options: WebRtcTransportOptions) {
    this.roomId = options.roomId;
    this.peerId = options.peerId;
    this.role = options.role;
    this.options = {
      ...options,
      maxMessageBytes: options.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES,
      connectTimeoutMs: options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS,
      iceGatheringTimeoutMs: options.iceGatheringTimeoutMs ?? 5_000,
    };
    this.handlers = options.handlers ?? {};
  }

  setHandlers(handlers: RoomTransportHandlers): void {
    this.handlers = handlers;
  }

  async connect(): Promise<void> {
    if (this.closed) throw new Error("WebRTC transport is closed");
    if (this.status === "ready" || this.status === "connected") return;
    this.setStatus("connecting");
    try {
      this.options.sendSignal(makeRtcSignal({
        type: "join",
        roomId: this.roomId,
        peerId: this.peerId,
        role: this.role,
        secret: this.options.secret,
      }));
    } catch (error) {
      this.setStatus("error");
      this.emitError("SIGNAL_SEND_FAILED", error instanceof Error ? error.message : "Unable to send signaling");
      throw error instanceof Error ? error : new Error("Unable to send signaling");
    }
    if (this.role === "host") {
      this.setStatus("connected");
      this.handlers.onOpen?.();
      return;
    }
    await new Promise<void>((resolve, reject) => {
      this.connectResolve = resolve;
      this.connectReject = reject;
      this.connectTimer = setTimeout(() => {
        this.connectTimer = null;
        const error = new Error("WebRTC data channel connection timed out");
        this.emitError("CONNECT_TIMEOUT", error.message);
        this.close();
        reject(error);
      }, this.options.connectTimeoutMs);
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearConnectTimer();
    if (this.connectReject) this.rejectConnect(new Error("WebRTC transport closed"));
    for (const peer of this.peers.values()) {
      try {
        this.options.sendSignal(makeRtcSignal({
          type: "leave",
          roomId: this.roomId,
          peerId: this.peerId,
          toPeerId: peer.peerId,
        }));
      } catch {
        this.emitError("SIGNAL_SEND_FAILED", "Unable to send leave signal");
      }
      this.closePeer(peer.peerId);
    }
    this.setStatus("closed");
    this.handlers.onClose?.();
  }

  getPeers(): readonly RoomPeer[] {
    return Array.from(this.peers.values()).map((peer) => ({ id: peer.peerId, role: "guest" }));
  }

  send(message: RoomEnvelope): boolean {
    return this.sendToPeers(Array.from(this.peers.values()), message);
  }

  sendTo(peerId: string, message: RoomEnvelope): boolean {
    const peer = this.peers.get(peerId);
    return peer ? this.sendToPeers([peer], message) : false;
  }

  private sendToPeers(peers: PeerEntry[], message: RoomEnvelope): boolean {
    if (this.closed) return false;
    let encoded: string;
    try {
      encoded = JSON.stringify(message);
      const bytes = serializedRoomEnvelopeBytes(message);
      if (bytes > this.options.maxMessageBytes) {
        this.emitError("MESSAGE_TOO_LARGE", "Room message exceeds the size limit");
        return false;
      }
    } catch {
      this.emitError("MALFORMED_MESSAGE", "Room message failed validation");
      return false;
    }
    let delivered = false;
    for (const peer of peers) {
      if (!peer.channel || peer.channel.readyState !== "open") continue;
      if (peer.channel.ordered === false || (peer.channel.maxRetransmits !== undefined && peer.channel.maxRetransmits !== null)) {
        this.emitError("UNRELIABLE_CHANNEL", "Room data channel is not reliable");
        return false;
      }
      if ((peer.channel.bufferedAmount ?? 0) > this.options.maxMessageBytes) {
        this.emitError("CHANNEL_BACKPRESSURE", "Room data channel is backpressured");
        return false;
      }
      try {
        peer.channel.send(encoded);
        delivered = true;
      } catch {
        this.emitError("SEND_FAILED", "Unable to send room message");
      }
    }
    return delivered;
  }

  async restartIce(peerId?: string): Promise<boolean> {
    const targets = peerId ? [this.peers.get(peerId)].filter((peer): peer is PeerEntry => Boolean(peer)) : Array.from(this.peers.values());
    if (targets.length === 0) return false;
    let restarted = false;
    for (const peer of targets) {
      try {
        peer.connection.restartIce?.();
        if (this.role === "host") {
          const offer = await peer.connection.createOffer({ iceRestart: true });
          await peer.connection.setLocalDescription(offer);
          this.options.sendSignal(makeRtcSignal({
            type: "offer",
            roomId: this.roomId,
            peerId: this.peerId,
            toPeerId: peer.peerId,
            description: offer,
          }));
        }
        restarted = true;
      } catch {
        this.emitError("ICE_RESTART_FAILED", "Unable to restart ICE");
      }
    }
    return restarted;
  }

  private setStatus(status: RoomTransportStatus): void {
    this.status = status;
    this.handlers.onStatus?.(status);
  }

  private emitError(code: string, message: string): void {
    this.handlers.onError?.({ code, message });
  }

  private clearConnectTimer(): void {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
  }

  private settleConnect(): void {
    this.clearConnectTimer();
    const resolve = this.connectResolve;
    this.connectResolve = null;
    this.connectReject = null;
    if (resolve) resolve();
  }

  private rejectConnect(error: Error): void {
    this.clearConnectTimer();
    const reject = this.connectReject;
    this.connectResolve = null;
    this.connectReject = null;
    reject?.(error);
  }

  private createPeer(remotePeerId: string): PeerEntry {
    const existing = this.peers.get(remotePeerId);
    if (existing) return existing;
    const factory = this.options.createPeerConnection ?? defaultPeerConnectionFactory;
    const connection = factory(this.options.rtcConfiguration);
    const entry: PeerEntry = {
      peerId: remotePeerId,
      connection,
      channel: null,
      remoteDescriptionSet: false,
      pendingCandidates: [],
      iceTimer: null,
    };
    connection.onicecandidate = (event) => {
      if (!event.candidate) return;
      this.options.sendSignal(makeRtcSignal({
        type: "ice",
        roomId: this.roomId,
        peerId: this.peerId,
        toPeerId: remotePeerId,
        candidate: candidateMessage(event.candidate),
      }));
    };
    connection.ondatachannel = (event) => this.bindDataChannel(entry, event.channel);
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === "connected" && entry.iceTimer) {
        clearTimeout(entry.iceTimer);
        entry.iceTimer = null;
      }
      if (connection.connectionState === "failed") {
        this.handlers.onIceRestartRequired?.(remotePeerId);
        this.emitError("ICE_FAILED", "WebRTC ICE connection failed");
      }
      if (connection.connectionState === "closed") this.closePeer(remotePeerId);
    };
    this.peers.set(remotePeerId, entry);
    this.handlers.onPeerJoin?.({ id: remotePeerId, role: "guest" });
    if (this.role === "host") {
      this.bindDataChannel(entry, connection.createDataChannel("tarneeb-room-v2", { ordered: true }));
    }
    return entry;
  }

  private bindDataChannel(entry: PeerEntry, channel: RtcDataChannelLike): void {
    if (channel.ordered === false || (channel.maxRetransmits !== undefined && channel.maxRetransmits !== null)) {
      this.emitError("UNRELIABLE_CHANNEL", "Room data channel is not reliable");
      this.closePeer(entry.peerId);
      return;
    }
    entry.channel = channel;
    channel.binaryType = "arraybuffer";
    channel.onopen = () => {
      this.setStatus("ready");
      this.handlers.onReady?.();
      this.handlers.onPeerReady?.({ id: entry.peerId, role: "guest" });
      if (this.role === "guest") this.settleConnect();
    };
    channel.onmessage = (event) => {
      void this.receive(entry, event.data);
    };
    channel.onerror = () => this.emitError("CHANNEL_ERROR", "WebRTC data channel error");
    channel.onclose = () => this.closePeer(entry.peerId);
  }

  private async receive(entry: PeerEntry, raw: unknown): Promise<void> {
    let text: string;
    try {
      text = await decodeMessage(raw);
    } catch {
      this.emitError("MALFORMED_MESSAGE", "Room message is not valid text");
      this.closePeer(entry.peerId);
      return;
    }
    if (new TextEncoder().encode(text).byteLength > this.options.maxMessageBytes) {
      this.emitError("MESSAGE_TOO_LARGE", "Room message exceeds the size limit");
      this.closePeer(entry.peerId);
      return;
    }
    let rawMessage: unknown;
    try {
      rawMessage = JSON.parse(text);
    } catch {
      this.emitError("MALFORMED_MESSAGE", "Room message is not valid JSON");
      this.closePeer(entry.peerId);
      return;
    }
    const message = parseRoomEnvelope(rawMessage);
    if (!message || message.roomId !== this.roomId || message.senderId === this.peerId) {
      this.emitError("MALFORMED_MESSAGE", "Room message failed validation");
      this.closePeer(entry.peerId);
      return;
    }
    this.handlers.onMessage?.(message);
  }

  private armIceTimeout(entry: PeerEntry): void {
    if (entry.iceTimer) clearTimeout(entry.iceTimer);
    entry.iceTimer = setTimeout(() => {
      entry.iceTimer = null;
      if (entry.connection.connectionState !== "connected") {
        this.emitError("ICE_GATHERING_TIMEOUT", "WebRTC ICE gathering timed out");
        this.handlers.onIceRestartRequired?.(entry.peerId);
      }
    }, this.options.iceGatheringTimeoutMs);
  }

  private closePeer(remotePeerId: string): void {
    const peer = this.peers.get(remotePeerId);
    if (!peer) return;
    this.peers.delete(remotePeerId);
    if (peer.iceTimer) clearTimeout(peer.iceTimer);
    peer.iceTimer = null;
    try {
      peer.channel?.close();
    } catch {
      this.emitError("CHANNEL_CLOSE_FAILED", "Unable to close WebRTC data channel");
    }
    try {
      peer.connection.close();
    } catch {
      this.emitError("PEER_CLOSE_FAILED", "Unable to close WebRTC peer connection");
    }
    this.handlers.onPeerLeave?.({ id: remotePeerId, role: "guest" });
  }

  async handleSignal(raw: RtcSignal | RtcServerMessage): Promise<void> {
    this.options.onSignal(raw);
    await this.processSignal(raw);
  }

  private async processSignal(raw: RtcSignal | RtcServerMessage): Promise<void> {
    const signal = RtcSignalSchema.safeParse(raw);
    if (signal.success) {
      await this.handleClientSignal(signal.data);
      return;
    }
    const serverMessage = RtcServerMessageSchema.safeParse(raw);
    if (!serverMessage.success) {
      this.emitError("MALFORMED_SIGNALING", "Signaling message failed validation");
      return;
    }
    const message = serverMessage.data;
    switch (message.type) {
      case "joined":
        if (message.peerId === this.peerId && this.role === "guest") this.emitStatusForJoin(message.hostPeerId);
        return;
      case "peer_joined":
        if (this.role === "host" && message.peerId !== this.peerId) await this.startOffer(message.peerId);
        return;
      case "peer_left":
        this.closePeer(message.peerId);
        return;
      case "signal":
        await this.handleClientSignal(message.signal);
        return;
      case "error":
        this.emitError(message.code, message.message);
        return;
      case "pong":
        return;
    }
  }

  private emitStatusForJoin(hostPeerId: string): void {
    if (!hostPeerId || hostPeerId === this.peerId) return;
    this.createPeer(hostPeerId);
  }

  private async handleClientSignal(signal: RtcSignal): Promise<void> {
    if (signal.roomId !== this.roomId) {
      this.emitError("SIGNAL_ROOM_MISMATCH", "Signaling room does not match");
      return;
    }
    switch (signal.type) {
      case "join":
        if (this.role === "host" && signal.peerId !== this.peerId) await this.startOffer(signal.peerId);
        return;
      case "leave":
        if (signal.toPeerId === this.peerId || signal.peerId === this.peerId) this.closePeer(signal.peerId);
        return;
      case "offer":
        if (this.role !== "guest") return;
        await this.acceptOffer(signal.peerId, signal.description);
        return;
      case "answer":
        if (this.role !== "host") return;
        await this.acceptAnswer(signal.peerId, signal.description);
        return;
      case "ice":
        await this.acceptIce(signal.peerId, signal.candidate);
        return;
    }
  }

  private async startOffer(remotePeerId: string): Promise<void> {
    const entry = this.createPeer(remotePeerId);
    try {
      const offer = await entry.connection.createOffer();
      await entry.connection.setLocalDescription(offer);
      this.armIceTimeout(entry);
      this.options.sendSignal(makeRtcSignal({
        type: "offer",
        roomId: this.roomId,
        peerId: this.peerId,
        toPeerId: remotePeerId,
        description: offer,
      }));
    } catch {
      this.emitError("OFFER_FAILED", "Unable to create WebRTC offer");
      this.closePeer(remotePeerId);
    }
  }

  private async acceptOffer(remotePeerId: string, description: RtcSessionDescriptionLike): Promise<void> {
    const entry = this.createPeer(remotePeerId);
    try {
      await entry.connection.setRemoteDescription(description);
      entry.remoteDescriptionSet = true;
      await this.flushCandidates(entry);
      const answer = await entry.connection.createAnswer();
      await entry.connection.setLocalDescription(answer);
      this.armIceTimeout(entry);
      this.options.sendSignal(makeRtcSignal({
        type: "answer",
        roomId: this.roomId,
        peerId: this.peerId,
        toPeerId: remotePeerId,
        description: answer,
      }));
    } catch {
      this.emitError("ANSWER_FAILED", "Unable to answer WebRTC offer");
      this.closePeer(remotePeerId);
    }
  }

  private async acceptAnswer(remotePeerId: string, description: RtcSessionDescriptionLike): Promise<void> {
    const entry = this.peers.get(remotePeerId) ?? this.createPeer(remotePeerId);
    try {
      await entry.connection.setRemoteDescription(description);
      entry.remoteDescriptionSet = true;
      await this.flushCandidates(entry);
    } catch {
      this.emitError("ANSWER_FAILED", "Unable to accept WebRTC answer");
      this.closePeer(remotePeerId);
    }
  }

  private async acceptIce(remotePeerId: string, candidate: RtcIceCandidateLike): Promise<void> {
    const entry = this.peers.get(remotePeerId) ?? this.createPeer(remotePeerId);
    if (!entry.remoteDescriptionSet) {
      entry.pendingCandidates.push(candidate);
      return;
    }
    try {
      await entry.connection.addIceCandidate(candidate);
    } catch {
      this.emitError("ICE_CANDIDATE_FAILED", "Unable to add WebRTC ICE candidate");
    }
  }

  private async flushCandidates(entry: PeerEntry): Promise<void> {
    const pending = entry.pendingCandidates.splice(0);
    for (const candidate of pending) {
      await entry.connection.addIceCandidate(candidate);
    }
  }
}
