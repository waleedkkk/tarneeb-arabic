import {
  parseRoomEnvelope,
  serializedRoomEnvelopeBytes,
  type RoomEnvelope,
  type RoomRole,
} from "./protocol-v2";
import type {
  RoomPeer,
  RoomTransport,
  RoomTransportHandlers,
  RoomTransportStatus,
} from "./room-transport";
import { decodeManualRtcPayload, encodeManualRtcPayload } from "./manual-rtc-signaling";
import type { RtcDataChannelLike, RtcPeerConnectionLike } from "./webrtc-transport";

export interface ManualRtcTransportOptions {
  roomId: string;
  peerId: string;
  role: RoomRole;
  /** سر الغرفة — يُسلَّم عبر QR ويُتحقق عند القبول (نفس ثقة مفتاح TCP). */
  secret: string;
  createConnection?: () => RtcPeerConnectionLike;
  iceGatheringTimeoutMs?: number;
  connectTimeoutMs?: number;
  maxMessageBytes?: number;
  handlers?: RoomTransportHandlers;
}

const DATA_CHANNEL_LABEL = "tarneeb-room-v2";
const DEFAULT_ICE_GATHERING_TIMEOUT_MS = 5_000;
const DEFAULT_CONNECT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_MESSAGE_BYTES = 1_100_000;

interface ManualPeerEntry {
  peerId: string;
  connection: RtcPeerConnectionLike;
  channel: RtcDataChannelLike | null;
  opened: boolean;
  watchdog: ReturnType<typeof setTimeout> | null;
}

function defaultConnectionFactory(): RtcPeerConnectionLike {
  // بلا iceServers عمدًا: مرشحات host فقط (عناوين LAN) — تعمل دون STUN/إنترنت.
  if (typeof RTCPeerConnection !== "function") throw new Error("WebRTC is not available");
  return new RTCPeerConnection() as unknown as RtcPeerConnectionLike;
}

/**
 * نقل WebRTC بمصافحة يدوية (QR) دون أي خادم: offer ← QR ← answer ← QR.
 * non-trickle: يُنتظر اكتمال جمع ICE قبل التصدير فتكفي مسحة واحدة لكل اتجاه.
 * يطبق واجهة RoomTransport فيعمل فوق RoomSession الحالية دون تغييرها.
 * ملاحظة: كل عرض مخصص لضيف واحد — لضيف ثانٍ يُنشأ عرض جديد.
 */
export class ManualRtcRoomTransport implements RoomTransport {
  readonly roomId: string;
  readonly peerId: string;
  readonly role: RoomRole;
  status: RoomTransportStatus = "idle";

  private readonly options: Required<Pick<ManualRtcTransportOptions, "secret" | "iceGatheringTimeoutMs" | "connectTimeoutMs" | "maxMessageBytes">> & Omit<ManualRtcTransportOptions, "secret" | "iceGatheringTimeoutMs" | "connectTimeoutMs" | "maxMessageBytes" | "handlers">;
  private handlers: RoomTransportHandlers;
  private readonly peers = new Map<string, ManualPeerEntry>();
  private pendingOffer: { connection: RtcPeerConnectionLike; channel: RtcDataChannelLike } | null = null;
  private closed = false;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectResolve: (() => void) | null = null;
  private connectReject: ((error: Error) => void) | null = null;

  constructor(options: ManualRtcTransportOptions) {
    this.roomId = options.roomId;
    this.peerId = options.peerId;
    this.role = options.role;
    this.options = {
      ...options,
      iceGatheringTimeoutMs: options.iceGatheringTimeoutMs ?? DEFAULT_ICE_GATHERING_TIMEOUT_MS,
      connectTimeoutMs: options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS,
      maxMessageBytes: options.maxMessageBytes ?? DEFAULT_MAX_MESSAGE_BYTES,
    };
    this.handlers = options.handlers ?? {};
  }

  setHandlers(handlers: RoomTransportHandlers): void {
    this.handlers = handlers;
  }

  async connect(): Promise<void> {
    if (this.closed) throw new Error("النقل اليدوي مغلق.");
    if (this.status === "ready" || this.status === "connected") return;
    this.setStatus("connecting");
    if (this.role === "host") {
      this.setStatus("connected");
      this.handlers.onOpen?.();
      return;
    }
    if (this.isAnyChannelOpen()) return;
    await new Promise<void>((resolve, reject) => {
      this.connectResolve = resolve;
      this.connectReject = reject;
      this.connectTimer = setTimeout(() => {
        this.connectTimer = null;
        const error = new Error("انتهت مهلة فتح قناة البيانات.");
        this.emitError("CHANNEL_TIMEOUT", error.message);
        this.close();
        reject(error);
      }, this.options.connectTimeoutMs);
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearConnectTimer();
    if (this.pendingOffer) {
      try { this.pendingOffer.connection.close(); } catch { /* ignore */ }
      this.pendingOffer = null;
    }
    for (const peerId of this.peers.keys()) this.dropPeer(peerId);
    this.setStatus("closed");
    this.handlers.onClose?.();
  }

  getPeers(): readonly RoomPeer[] {
    return Array.from(this.peers.values()).map((peer) => ({
      id: peer.peerId,
      role: this.role === "host" ? "guest" : "host",
    }));
  }

  send(message: RoomEnvelope): boolean {
    return this.sendToPeers(Array.from(this.peers.values()), message);
  }

  sendTo(peerId: string, message: RoomEnvelope): boolean {
    const peer = this.peers.get(peerId);
    return peer ? this.sendToPeers([peer], message) : false;
  }

  /**
   * المضيف: ينشئ عرضًا جديدًا ويعيده حمولة QR. كل استدعاء يلغي العرض
   * المعلق السابق (عرض واحد لضيف واحد).
   */
  async createOfferPayload(): Promise<string> {
    this.throwIfHost("إنشاء العرض للمضيف فقط.");
    this.throwIfClosed();
    if (!this.options.secret) throw new Error("سر الغرفة مفقود — أنشئ الغرفة من جديد.");
    if (this.pendingOffer) {
      try { this.pendingOffer.connection.close(); } catch { /* ignore */ }
      this.pendingOffer = null;
    }
    const connection = this.createConnection();
    try {
      const channel = connection.createDataChannel(DATA_CHANNEL_LABEL, { ordered: true });
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      await this.waitForGatheringComplete(connection);
      const sdp = connection.localDescription?.sdp;
      if (!sdp) throw new Error("تعذر قراءة وصف الاتصال.");
      this.pendingOffer = { connection, channel };
      return encodeManualRtcPayload({
        kind: "offer",
        sdp,
        roomId: this.roomId,
        peerId: this.peerId,
        secret: this.options.secret,
      });
    } catch (error) {
      this.pendingOffer = null;
      try { connection.close(); } catch { /* ignore */ }
      throw error instanceof Error ? error : new Error("تعذر إنشاء العرض.");
    }
  }

  /** المضيف: يقبل جواب الضيف (يتحقق من السر والغرفة) ويربط القناة. */
  async acceptAnswerPayload(payload: string): Promise<void> {
    this.throwIfHost("قبول الجواب للمضيف فقط.");
    this.throwIfClosed();
    let decoded;
    try {
      decoded = decodeManualRtcPayload(payload);
    } catch (error) {
      this.emitError("INVALID_PAYLOAD", error instanceof Error ? error.message : "رمز غير صالح.");
      throw error;
    }
    if (decoded.kind !== "answer") throw new Error("الحمولة ليست جوابًا.");
    if (decoded.roomId !== this.roomId) throw new Error("الجواب لغرفة مختلفة.");
    if (decoded.secret !== this.options.secret) {
      this.emitError("INVALID_SECRET", "سر الضيف غير متطابق.");
      throw new Error("سر الضيف غير متطابق.");
    }
    const pending = this.pendingOffer;
    if (!pending) throw new Error("لا عرض معلق — أنشئ رمز دعوة جديدًا.");
    this.pendingOffer = null;
    await pending.connection.setRemoteDescription({ type: "answer", sdp: decoded.sdp });
    const entry: ManualPeerEntry = { peerId: decoded.peerId, connection: pending.connection, channel: null, opened: false, watchdog: null };
    this.peers.set(decoded.peerId, entry);
    this.bindChannel(entry, pending.channel);
    this.armChannelWatchdog(decoded.peerId);
  }

  /**
   * الضيف: يقبل عرض المضيف ويعيد حمولة الجواب (QR). يُستدعى بعد بناء النقل
   * بقيم roomId/secret المقروءة من نفس الرمز (يُتحقق من تطابقهما).
   */
  async acceptOfferPayload(payload: string): Promise<string> {
    if (this.role !== "guest") throw new Error("قبول العرض للضيف فقط.");
    this.throwIfClosed();
    let decoded;
    try {
      decoded = decodeManualRtcPayload(payload);
    } catch (error) {
      this.emitError("INVALID_PAYLOAD", error instanceof Error ? error.message : "رمز غير صالح.");
      throw error;
    }
    if (decoded.kind !== "offer") throw new Error("الحمولة ليست عرضًا.");
    if (decoded.roomId !== this.roomId) throw new Error("العرض لغرفة مختلفة.");
    if (decoded.secret !== this.options.secret || !this.options.secret) {
      this.emitError("INVALID_SECRET", "سر الدعوة غير متطابق.");
      throw new Error("سر الدعوة غير متطابق.");
    }
    const connection = this.createConnection();
    // القيد قبل الاستيراد: حدث ondatachannel قد يسبق continuation الـawait
    // في المتصفحات الحقيقية كما في fakes.
    const entry: ManualPeerEntry = { peerId: decoded.peerId, connection, channel: null, opened: false, watchdog: null };
    this.peers.set(decoded.peerId, entry);
    connection.ondatachannel = (event) => this.bindGuestChannel(decoded.peerId, event.channel);
    await connection.setRemoteDescription({ type: "offer", sdp: decoded.sdp });
    const answer = await connection.createAnswer();
    await connection.setLocalDescription(answer);
    await this.waitForGatheringComplete(connection);
    const sdp = connection.localDescription?.sdp;
    if (!sdp) {
      this.peers.delete(decoded.peerId);
      try { connection.close(); } catch { /* ignore */ }
      throw new Error("تعذر قراءة وصف الاتصال.");
    }
    this.armChannelWatchdog(decoded.peerId);
    return encodeManualRtcPayload({
      kind: "answer",
      sdp,
      roomId: this.roomId,
      peerId: this.peerId,
      secret: this.options.secret,
    });
  }

  private createConnection(): RtcPeerConnectionLike {
    const factory = this.options.createConnection ?? defaultConnectionFactory;
    return factory();
  }

  private bindGuestChannel(hostPeerId: string, channel: RtcDataChannelLike): void {
    const entry = this.peers.get(hostPeerId);
    if (!entry || entry.channel) return;
    entry.channel = channel;
    this.bindChannel(entry, channel);
    if (channel.readyState === "open") this.handleChannelOpen(hostPeerId);
  }

  private bindChannel(entry: ManualPeerEntry, channel: RtcDataChannelLike): void {
    entry.channel = channel;
    channel.onmessage = (event) => this.receive(event.data);
    channel.onopen = () => this.handleChannelOpen(entry.peerId);
    channel.onclose = () => this.dropPeer(entry.peerId);
    channel.onerror = () => this.emitError("CHANNEL_ERROR", "خطأ في قناة البيانات.");
    if (channel.readyState === "open") this.handleChannelOpen(entry.peerId);
  }

  private handleChannelOpen(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry || entry.opened || this.closed) {
      if (entry?.opened) this.resolveConnect();
      return;
    }
    entry.opened = true;
    if (entry.watchdog) {
      clearTimeout(entry.watchdog);
      entry.watchdog = null;
    }
    this.setStatus("connected");
    this.handlers.onPeerJoin?.({ id: peerId, role: this.role === "host" ? "guest" : "host" });
    this.handlers.onPeerReady?.({ id: peerId, role: this.role === "host" ? "guest" : "host" });
    if (this.role === "guest") this.handlers.onReady?.();
    this.resolveConnect();
  }

  private armChannelWatchdog(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    if (entry.watchdog) clearTimeout(entry.watchdog);
    entry.watchdog = setTimeout(() => {
      const current = this.peers.get(peerId);
      if (!current || current.opened) return;
      this.emitError("CHANNEL_TIMEOUT", "انتهت مهلة فتح قناة البيانات.");
      this.dropPeer(peerId);
    }, this.options.connectTimeoutMs);
  }

  private dropPeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);
    if (entry.watchdog) clearTimeout(entry.watchdog);
    try { entry.channel?.close(); } catch { /* ignore */ }
    try { entry.connection.close(); } catch { /* ignore */ }
    this.handlers.onPeerLeave?.({ id: peerId, role: this.role === "host" ? "guest" : "host" });
  }

  private sendToPeers(peers: ManualPeerEntry[], message: RoomEnvelope): boolean {
    if (this.closed) return false;
    let encoded: string;
    try {
      encoded = JSON.stringify(message);
      if (serializedRoomEnvelopeBytes(message) > this.options.maxMessageBytes) {
        this.emitError("MESSAGE_TOO_LARGE", "حجم الرسالة يتجاوز الحد.");
        return false;
      }
    } catch {
      this.emitError("MALFORMED_MESSAGE", "تعذر ترميز الرسالة.");
      return false;
    }
    let delivered = false;
    for (const peer of peers) {
      const channel = peer.channel;
      if (!channel || channel.readyState !== "open") continue;
      if (channel.ordered === false || (channel.maxRetransmits !== undefined && channel.maxRetransmits !== null)) {
        this.emitError("UNRELIABLE_CHANNEL", "القناة غير موثوقة.");
        return false;
      }
      if ((channel.bufferedAmount ?? 0) > this.options.maxMessageBytes) {
        this.emitError("CHANNEL_BACKPRESSURE", "القناة مثقلة.");
        return false;
      }
      try {
        channel.send(encoded);
        delivered = true;
      } catch {
        this.emitError("SEND_FAILED", "تعذر الإرسال.");
      }
    }
    return delivered;
  }

  private receive(raw: unknown): void {
    if (this.closed) return;
    let text: string;
    if (typeof raw === "string") text = raw;
    else return;
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      this.emitError("MALFORMED_MESSAGE", "رسالة غير صالحة.");
      return;
    }
    const envelope = parseRoomEnvelope(value);
    if (!envelope || envelope.roomId !== this.roomId || envelope.senderId === this.peerId) return;
    this.handlers.onMessage?.(envelope);
  }

  private async waitForGatheringComplete(connection: RtcPeerConnectionLike): Promise<void> {
    if (connection.iceGatheringState === "complete") return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        connection.onicegatheringstatechange = null;
        this.emitError("GATHERING_TIMEOUT", "انتهت مهلة جمع عناوين الشبكة.");
        reject(new Error("انتهت مهلة جمع عناوين الشبكة."));
      }, this.options.iceGatheringTimeoutMs);
      connection.onicegatheringstatechange = () => {
        if (connection.iceGatheringState === "complete") {
          clearTimeout(timer);
          connection.onicegatheringstatechange = null;
          resolve();
        }
      };
      if (connection.iceGatheringState === "complete") {
        clearTimeout(timer);
        connection.onicegatheringstatechange = null;
        resolve();
      }
    });
  }

  private isAnyChannelOpen(): boolean {
    return Array.from(this.peers.values()).some((peer) => peer.opened);
  }

  private resolveConnect(): void {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    this.connectResolve?.();
    this.connectResolve = null;
    this.connectReject = null;
  }

  private clearConnectTimer(): void {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    this.connectResolve = null;
    this.connectReject = null;
  }

  private throwIfClosed(): void {
    if (this.closed) throw new Error("النقل اليدوي مغلق.");
  }

  private throwIfHost(message: string): void {
    if (this.role !== "host") throw new Error(message);
  }

  private setStatus(status: RoomTransportStatus): void {
    this.status = status;
    this.handlers.onStatus?.(status);
  }

  private emitError(code: string, message: string): void {
    this.handlers.onError?.({ code, message });
  }
}
