import {
  advanceTrick,
  createHomeState,
  createNetworkRound,
  playCard,
  selectTrump,
  submitBid,
} from "../engine";
import { rotateSeat, stateForViewer } from "../local-room-utils";
import {
  assignBotPersonas,
  canStartFlexibleRoom,
  createFlexibleLobby,
  partnerSeat,
  registerNetworkCustomPartner,
  toNetworkPlayerConfig,
  unregisterNetworkCustomPartner,
  virtualMember,
  type CustomBotAssignment,
  type PartnerChoicePayload,
} from "../local-room-plan";
import {
  makeRoomEnvelope,
  type RoomEnvelope,
  type RoomMessage,
  type RoomRole,
} from "./protocol-v2";
import type { RoomTransport, RoomTransportHandlers, RoomTransportStatus } from "./room-transport";
import { IntentPayloadSchema, MatchStateSchema, type IntentPayload } from "../network-protocol";
import type { LocalRoomMember, MatchState, Seat } from "../types";
import {
  DEFAULT_CHAT_MODERATION,
  FriendChatRateLimiter,
  RoomChatPayloadSchema,
  filterBlockedChatWords,
  type ChatModerationSettings,
  type RoomChatPayload,
} from "../room-chat";

export interface RoomSessionOptions {
  roomId: string;
  peerId: string;
  role: RoomRole;
  playerName: string;
  transport: RoomTransport;
  localSeat?: Seat;
  initialMembers?: LocalRoomMember[];
  onMembersChange?: (members: LocalRoomMember[]) => void;
  onStateChange?: (state: MatchState) => void;
  onChatMessage?: (message: { speakerSeat: Seat; text: string; emoji: string }) => void;
  onStatusChange?: (status: "active" | "ended") => void;
  onTransportStatusChange?: (status: RoomTransportStatus) => void;
  onError?: (message: string) => void;
  /**
   * إشراف دردشة الأصدقاء (الدفعة 3): قيم ثابتة أو دالة جالبة تُقرأ لحظة
   * كل رسالة (فالسياقات تمرّر مرجعًا حيًا لإعداد الإدارة البعيد).
   * بلا أي منهما تُستخدم الافتراضيات الآمنة.
   */
  chatModeration?: ChatModerationSettings;
  getChatModeration?: () => ChatModerationSettings;
  /**
   * إيقاف دردشة الأصدقاء من لوحة الإدارة (الدفعة 1): بلا جالب يُفترض
   * أن الدردشة مفعّلة (توافق خلفي مع الجلسات القديمة والاختبارات).
   */
  getRoomChatEnabled?: () => boolean;
}

export class RoomSession {
  readonly roomId: string;
  readonly peerId: string;
  readonly role: RoomRole;
  readonly transport: RoomTransport;

  private readonly playerName: string;
  private readonly options: RoomSessionOptions;
  private readonly peerSeats = new Map<string, Seat>();
  /** اختيارات الشركاء المخصصين المحسومة (المفتاح: مقعد البشري) — تُطبَّق لحظة البدء فقط. */
  private readonly partnerChoices = new Map<Seat, CustomBotAssignment>();
  /**
   * محدد سرعة الدردشة: يُعاد إنشاؤه عند تغيّر قيم الإشراف (المفتاح هو
   * الزوج minInterval/maxPerWindow) حتى يتبع إعداد الإدارة الحي.
   */
  private chatLimiter = new FriendChatRateLimiter();
  private chatLimiterKey = "";
  private members: LocalRoomMember[];
  private localSeat: Seat;
  private state: MatchState;
  private sequence = 0;
  private started = false;
  private closed = false;

  constructor(options: RoomSessionOptions) {
    this.options = options;
    this.roomId = options.roomId;
    this.peerId = options.peerId;
    this.role = options.role;
    this.transport = options.transport;
    this.playerName = options.playerName.trim() || "لاعب";
    this.localSeat = options.localSeat ?? (options.role === "host" ? 0 : 1);
    this.members = options.initialMembers ? [...options.initialMembers] : createFlexibleLobby(this.playerName);
    this.state = createHomeState({ matchId: `match-${options.roomId}` });
    this.state.matchMode = "localRoom";
    this.state.roomId = options.roomId;
  }

  get currentState(): MatchState {
    return this.state;
  }

  get currentMembers(): LocalRoomMember[] {
    return [...this.members].sort((left, right) => left.seat - right.seat);
  }

  get localPlayerSeat(): Seat {
    return this.localSeat;
  }

  async connect(beforeTransportConnect?: () => Promise<void>): Promise<void> {
    this.closed = false;
    this.transport.setHandlers(this.handlers());
    if (beforeTransportConnect) await beforeTransportConnect();
    await this.transport.connect();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.chatLimiter.clear();
    this.options.onStatusChange?.("ended");
    this.transport.close();
  }

  sendIntent(requestId: string, intent: unknown): boolean {
    const parsed = IntentPayloadSchema.safeParse(intent);
    if (!parsed.success) {
      this.options.onError?.("Invalid room intent");
      return false;
    }
    if (this.role === "host") {
      this.handleIntent(this.localSeat, parsed.data);
      return true;
    }
    return this.send({
      type: "intent",
      requestId,
      intent: parsed.data,
    });
  }

  sendChat(text: string, emoji: string): boolean {
    // بوابة الإدارة (الدفعة 1) على مستوى الجلسة: الـchips والواجهة قد
    // تتجاوزها، لكن الإرسال نفسه يُرفض هنا فلا تغادر الرسالة الجهاز.
    if (!this.isRoomChatEnabled()) return false;
    const moderation = this.currentModeration();
    const filtered = filterBlockedChatWords(text, moderation.blockedWords);
    if (!filtered.allowed) return false;
    const parsed = RoomChatPayloadSchema.safeParse({ type: "chat", text: filtered.sanitized, emoji });
    if (!parsed.success) return false;
    if (!this.chatLimiterFor(moderation).allow(this.peerId).ok) return false;
    if (this.role === "host") {
      this.broadcastChat(this.localSeat, parsed.data);
      return true;
    }
    return this.send(parsed.data);
  }

  /**
   * طرد ضيف من الغرفة (المضيف فقط): يرسل إشعار الطرد للضيف، ثم يحوّل
   * مقعده إلى بوت افتراضي ويبثّ التشكيل الجديد — نفس تحويل الانقطاع
   * في onPeerLeave، لكن بإرادة المضيف لا بانقطاع الشبكة.
   */
  kickPeer(peerId: string): boolean {
    if (this.role !== "host" || this.closed) return false;
    const seat = this.peerSeats.get(peerId);
    if (seat === undefined) return false;
    this.sendTo(peerId, { type: "kicked", reason: "أخرجك مضيف الغرفة." });
    this.peerSeats.delete(peerId);
    const previous = this.partnerChoices.get(seat);
    if (previous) unregisterNetworkCustomPartner(previous.personaId);
    this.partnerChoices.delete(seat);
    this.members = this.members.map((item) => item.seat === seat ? virtualMember(seat, item.personaId) : item);
    this.publishMembers();
    return true;
  }

  /** طرد بالمقعد — يجد peerId المقعد ثم يطرده (المضيف فقط). */
  kickSeat(seat: Seat): boolean {
    if (this.role !== "host" || this.closed) return false;
    for (const [peerId, peerSeat] of this.peerSeats.entries()) {
      if (peerSeat === seat) return this.kickPeer(peerId);
    }
    return false;
  }

  /** إعداد الإشراف الحالي (الجالب الحي أولاً، ثم الثابت، ثم الافتراضي). */
  private currentModeration(): ChatModerationSettings {
    return this.options.getChatModeration?.() ?? this.options.chatModeration ?? DEFAULT_CHAT_MODERATION;
  }

  /** بوابة دردشة الأصدقاء الإدارية — مفعّلة افتراضيًا عند غياب الجالب. */
  private isRoomChatEnabled(): boolean {
    return this.options.getRoomChatEnabled?.() ?? true;
  }

  /** محدد السرعة المطابق لإعداد الإشراف الحالي (يُعاد بناؤه عند تغيّره). */
  private chatLimiterFor(moderation: ChatModerationSettings): FriendChatRateLimiter {
    const key = `${moderation.friendChatMinIntervalMs}:${moderation.friendChatMaxPerWindow}`;
    if (this.chatLimiterKey !== key) {
      this.chatLimiter = new FriendChatRateLimiter({
        minIntervalMs: moderation.friendChatMinIntervalMs,
        maxPerWindow: moderation.friendChatMaxPerWindow,
      });
      this.chatLimiterKey = key;
    }
    return this.chatLimiter;
  }

  /**
   * يثبّت اختيار الشريك لمقعد بشري (المضيف نفسه أو ضيف عبر intent).
   * التسجيل في سجل المضيف فوري، لكن الإسناد للمقعد المقابل يحدث في startMatch.
   */
  setPartnerChoice(seat: Seat, choice: PartnerChoicePayload): boolean {
    if (this.state.phase !== "home") return false;
    const member = this.members.find((item) => item.seat === seat);
    if (!member || member.isVirtual) return false;
    const previous = this.partnerChoices.get(seat);
    if (previous) unregisterNetworkCustomPartner(previous.personaId);
    const assigned = registerNetworkCustomPartner(seat, choice);
    if (assigned) this.partnerChoices.set(seat, assigned);
    else this.partnerChoices.delete(seat);
    return true;
  }

  startMatch(): boolean {
    if (this.role !== "host" || this.started || !canStartFlexibleRoom(this.members)) return false;
    this.members = assignBotPersonas(this.members, this.partnerChoices);
    this.publishMembers();
    this.state = createNetworkRound(this.state, toNetworkPlayerConfig(this.members), true, {
      roomId: this.roomId,
      matchId: this.state.matchId,
    });
    this.started = true;
    this.options.onStatusChange?.("active");
    this.broadcastState();
    this.options.onStateChange?.(this.state);
    return true;
  }

  setVirtualPersona(seat: Seat, personaId: NonNullable<LocalRoomMember["personaId"]>): boolean {
    if (this.role !== "host" || this.state.phase !== "home") return false;
    const member = this.members.find((item) => item.seat === seat);
    if (!member || !member.isVirtual) return false;
    this.members = this.members.map((item) => item.seat === seat ? { ...item, personaId } : item);
    this.publishMembers();
    return true;
  }

  private handlers(): RoomTransportHandlers {
    return {
      onReady: () => {
        if (this.role === "guest" && !this.transport.managesHandshake) {
          this.send({ type: "hello", role: "guest", name: this.playerName, peerId: this.peerId });
        }
      },
      onPeerReady: (peer) => {
        if (this.role === "host") this.sendTo(peer.id, { type: "hello", role: "host", name: this.playerName, peerId: this.peerId });
      },
      onPeerLeave: (peer) => {
        if (this.role === "guest") {
          this.options.onError?.("HOST_CLOSED");
          return;
        }
        const seat = this.peerSeats.get(peer.id);
        if (seat === undefined) return;
        this.peerSeats.delete(peer.id);
        const previous = this.partnerChoices.get(seat);
        if (previous) unregisterNetworkCustomPartner(previous.personaId);
        this.partnerChoices.delete(seat);
        const member = this.members.find((item) => item.seat === seat);
        if (!member) return;
        this.members = this.members.map((item) => item.seat === seat ? virtualMember(seat, item.personaId) : item);
        this.publishMembers();
      },
      onMessage: (message) => this.receive(message),
      onError: (error) => this.options.onError?.(error.message),
      onStatus: (status) => this.options.onTransportStatusChange?.(status),
    };
  }

  private receive(envelope: RoomEnvelope): void {
    if (this.closed || envelope.roomId !== this.roomId || envelope.senderId === this.peerId) return;
    const message = envelope.message;
    if (this.role === "host") {
      this.receiveHostMessage(envelope.senderId, message);
    } else {
      this.receiveGuestMessage(message);
    }
  }

  private receiveHostMessage(senderId: string, message: RoomMessage): void {
    if (message.type === "hello" && message.peerId === senderId) {
      const knownSeat = this.peerSeats.get(senderId);
      const seat = knownSeat ?? this.availableSeat();
      if (seat === null) return;
      this.peerSeats.set(senderId, seat);
      this.members = this.members.map((member) => member.seat === seat
        ? { seat, name: message.name, connected: true, isVirtual: false }
        : member);
      this.publishMembers();
      this.sendTo(senderId, { type: "welcome", peerId: this.peerId, role: "host", seat });
      if (this.started) this.sendStateTo(senderId);
      return;
    }
    if (message.type === "intent") {
      const seat = this.peerSeats.get(senderId);
      if (seat !== undefined) this.handleIntent(seat, message.intent);
      return;
    }
    if (message.type === "chat") {
      // بوابة الإدارة على المضيف: عميل معدَّل لا يستطيع تجاوز إيقاف
      // الدردشة بإرسال مباشر — المضيف يسقط الرسالة ولا يبثّها.
      if (!this.isRoomChatEnabled()) return;
      const seat = this.peerSeats.get(senderId);
      if (seat === undefined) return;
      const moderation = this.currentModeration();
      const filtered = filterBlockedChatWords(message.text, moderation.blockedWords);
      if (!filtered.allowed) return;
      const parsed = RoomChatPayloadSchema.safeParse({ type: "chat", text: filtered.sanitized, emoji: message.emoji });
      if (!parsed.success) return;
      if (!this.chatLimiterFor(moderation).allow(senderId).ok) return;
      this.broadcastChat(seat, parsed.data, senderId);
    }
  }

  private receiveGuestMessage(message: RoomMessage): void {
    if (message.type === "kicked") {
      // طرد من المضيف: بلّغ الواجهة برسالة واضحة وأغلق الجلسة فورًا
      // (دون إعادة اتصال — close() يوقف النقل).
      this.options.onError?.("KICKED_BY_HOST");
      this.close();
      return;
    }
    if (message.type === "welcome") {
      this.localSeat = message.seat;
      this.options.onStateChange?.(this.state);
      return;
    }
    if (message.type === "room_state") {
      this.members = message.members.map((member) => ({ ...member }));
      this.options.onMembersChange?.(this.currentMembers);
      return;
    }
    if (message.type === "game_state") {
      const parsed = MatchStateSchema.safeParse(message.state);
      if (!parsed.success) {
        this.options.onError?.("Invalid game state received");
        return;
      }
      this.state = parsed.data;
      this.started = this.state.phase !== "home";
      this.options.onStateChange?.(this.state);
      return;
    }
    if (message.type === "chat" && message.speakerSeat !== undefined) {
      const filtered = filterBlockedChatWords(message.text, this.currentModeration().blockedWords);
      if (!filtered.allowed) return;
      this.options.onChatMessage?.({ speakerSeat: message.speakerSeat, text: filtered.sanitized, emoji: message.emoji });
    }
  }

  private availableSeat(): Seat | null {
    const member = this.members.find((item) => item.isVirtual);
    return member?.seat ?? null;
  }

  private handleIntent(seat: Seat, intent: IntentPayload): void {
    let nextState = this.state;
    switch (intent.type) {
      case "ready":
        if (seat === 0) this.startMatch();
        return;
      case "bid":
        nextState = submitBid(this.state, seat, intent.bid);
        break;
      case "trump":
        nextState = selectTrump(this.state, seat, intent.suit);
        break;
      case "playCard":
        nextState = playCard(this.state, seat, intent.cardId);
        break;
      case "nextTrick":
        if (seat === 0) nextState = advanceTrick(this.state);
        break;
      case "nextRound":
        if (seat === 0) {
          nextState = createNetworkRound(this.state, toNetworkPlayerConfig(this.members), false, {
            roomId: this.roomId,
            matchId: this.state.matchId,
          });
        }
        break;
      case "virtualPersona": {
        if (this.state.phase !== "home") return;
        const virtualSeat = partnerSeat(seat);
        const member = this.members.find((item) => item.seat === virtualSeat);
        if (!member?.isVirtual) return;
        this.members = this.members.map((item) => item.seat === virtualSeat ? virtualMember(virtualSeat, intent.personaId) : item);
        this.publishMembers();
        return;
      }
      case "partnerChoice": {
        this.setPartnerChoice(seat, {
          useCustom: intent.useCustom,
          partnerId: intent.partnerId,
          name: intent.name,
          genome: intent.genome,
        });
        return;
      }
    }
    if (nextState === this.state) return;
    this.state = nextState;
    this.started = this.state.phase !== "home";
    this.broadcastState();
    this.options.onStateChange?.(this.state);
  }

  private publishMembers(): void {
    this.options.onMembersChange?.(this.currentMembers);
    this.send({
      type: "room_state",
      sequence: this.state.sequence,
      members: this.members,
      canStart: canStartFlexibleRoom(this.members),
    });
  }

  private broadcastState(): void {
    if (!this.started) return;
    for (const peerId of this.peerSeats.keys()) this.sendStateTo(peerId);
  }

  private broadcastChat(speakerSeat: Seat, message: RoomChatPayload, excludedPeerId?: string): void {
    if (speakerSeat !== this.localSeat) {
      this.options.onChatMessage?.({
        speakerSeat: rotateSeat(speakerSeat, this.localSeat),
        text: message.text,
        emoji: message.emoji,
      });
    }
    for (const [peerId, viewerSeat] of this.peerSeats.entries()) {
      if (peerId === excludedPeerId) continue;
      this.sendTo(peerId, { ...message, speakerSeat: rotateSeat(speakerSeat, viewerSeat) });
    }
  }

  private sendStateTo(peerId: string): void {
    if (!this.started) return;
    const seat = this.peerSeats.get(peerId);
    if (seat === undefined) return;
    this.sendTo(peerId, {
      type: "game_state",
      sequence: this.state.sequence,
      state: stateForViewer(this.state, seat),
    });
  }

  private send(message: RoomMessage): boolean {
    return this.transport.send(this.envelope(message));
  }

  private sendTo(peerId: string, message: RoomMessage): boolean {
    const envelope = this.envelope(message);
    return this.transport.sendTo ? this.transport.sendTo(peerId, envelope) : this.transport.send(envelope);
  }

  private envelope(message: RoomMessage): RoomEnvelope {
    return makeRoomEnvelope(this.roomId, this.peerId, this.sequence++, message);
  }
}

export function createRoomSession(options: RoomSessionOptions): RoomSession {
  return new RoomSession(options);
}
