import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { useGame } from "./game-context";
import { canStartFlexibleRoom, partnerSeat } from "./local-room-plan";
import { getCustomPersona } from "./personas";
import { analyzeHumanDecision, appendPlayStyleDecision } from "./play-style-memory";
import { chooseRtcDescriptor, isShortCode, resolveShortCode, SHORT_CODE_REQUEST_TIMEOUT_MS } from "./network/short-code";
import { recordDiagnostic } from "./diagnostics";
import { createRtcRoomConnection, type RtcRoomConnection } from "./network/rtc-signaling-client";
import { ManualRtcRoomTransport } from "./network/manual-rtc-transport";
import { decodeManualRtcPayload } from "./network/manual-rtc-signaling";
import { parseRoomDescriptor, RoomDescriptorSchema, serializeRoomDescriptor, type RoomDescriptor } from "./network/room-descriptor";
import { createRoomSession, type RoomSession } from "./network/room-session";
import { useRemoteGameConfig } from "./remote-config";
import { usePlayerAccountLive } from "./player-account-live";
import { resolveEffectiveActivePartnerId } from "./member-perks";
import { parseRoomChatPayload } from "./room-chat";
import type { RoomChatMessage } from "./local-room-context";
import type { RoomRole } from "./network/protocol-v2";
import type { RoomTransportStatus } from "./network/room-transport";
import type { AiPersonaId, LocalRoomMember, Seat, Suit } from "./types";

export type RtcRoomStatus = "idle" | "hosting" | "joining" | "ready" | "playing" | "error";
export type RtcRoomRole = RoomRole | null;

export interface RtcRoomContextValue {
  supported: boolean;
  supportMessage: string | null;
  status: RtcRoomStatus;
  statusMessage: string;
  role: RtcRoomRole;
  localSeat: Seat;
  roomId: string | null;
  members: LocalRoomMember[];
  roomQrData: string | null;
  error: string | null;
  isActive: boolean;
  latestChatMessage: RoomChatMessage | null;
  createRtcRoom: (name: string) => Promise<void>;
  joinRtcRoom: (descriptor: string, name: string) => Promise<void>;
  leaveRtcRoom: () => Promise<void>;
  startRtcMatch: () => void;
  setRtcVirtualPersona: (seat: Seat, personaId: AiPersonaId) => void;
  joinRtcRoomDescriptor: (descriptor: RoomDescriptor, name: string) => Promise<void>;
  /** غرفة يدوية دون إنترنت (QR مزدوج): ينشئ المضيف رمز عرض. */
  createManualRoom: (name: string) => Promise<void>;
  /** الضيف: يقبل رمز العرض ويُخرج رمز الجواب للعرض. */
  joinManualOffer: (offerText: string, name: string) => Promise<void>;
  /** المضيف: يقبل رمز جواب الضيف لإتمام الاتصال. */
  acceptManualAnswer: (answerText: string) => Promise<void>;
  /** المضيف: رمز عرض جديد للضيف التالي دون قطع المتصلين. */
  refreshManualOffer: () => Promise<void>;
  /** رمز العرض اليدوي المعروض حاليًا (null خارج المسار اليدوي). */
  manualOfferPayload: string | null;
  /** رمز الجواب اليدوي المعروض حاليًا (null خارج المسار اليدوي). */
  manualAnswerPayload: string | null;
  /** رمز الدعوة الرقمي لغرفة RTC المُنشأة هنا (null للضيف أو المولدة محليًا). */
  rtcJoinCode: string | null;
  /** اختيار الشريك لهذا الجهاز: مخصص (من الإعدادات) أو عشوائي — الافتراضي عشوائي. */
  rtcPartnerChoice: "custom" | "random";
  rtcCustomPartnerName: string | null;
  setRtcPartnerChoice: (useCustom: boolean) => void;
  requestBid: (bid: number | null) => void;
  requestTrump: (suit: Suit | null) => void;
  requestCard: (cardId: string) => void;
  requestNextTrick: () => void;
  requestNextRound: () => void;
  sendChat: (text: string, emoji: string) => boolean;
  /** طرد لاعب بشري من الغرفة (المضيف فقط) — يحل مقعده بوت افتراضي. */
  kickPlayer: (seat: Seat) => boolean;
}

const RtcRoomContext = createContext<RtcRoomContextValue | null>(null);
const RTC_PATH = "/ws/rtc/v2";

function isLocalhost(hostname: string): boolean {
  return hostname.toLowerCase() === "localhost";
}

export function isAllowedRtcSignalingUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.protocol === "wss:") return true;
    return url.protocol === "ws:" && isLocalhost(url.hostname);
  } catch {
    return false;
  }
}

export function signalingUrlForOrigin(origin: string): string {
  const url = new URL(origin);
  if (url.protocol === "https:") url.protocol = "wss:";
  else if (url.protocol === "http:" && isLocalhost(url.hostname)) url.protocol = "ws:";
  else throw new Error("WebRTC signaling requires HTTPS or local HTTP localhost");
  url.pathname = RTC_PATH;
  url.search = "";
  url.hash = "";
  return url.toString();
}

function browserWindow(): (Window & typeof globalThis) | null {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return null;
  return window;
}

export function getRtcRoomSupport(): { supported: boolean; message: string | null } {
  const currentWindow = browserWindow();
  if (!currentWindow) return { supported: false, message: "غرفة WebRTC متاحة داخل تطبيق الويب الآمن فقط." };
  if (!currentWindow.isSecureContext) return { supported: false, message: "يلزم سياق آمن لتشغيل WebRTC. افتح التطبيق عبر HTTPS." };
  if (typeof currentWindow.RTCPeerConnection !== "function") {
    return { supported: false, message: "هذا المتصفح لا يدعم WebRTC أو قناة البيانات المطلوبة." };
  }
  if (typeof currentWindow.WebSocket !== "function") return { supported: false, message: "هذا المتصفح لا يدعم قناة الاتصال الآمنة بإشارة WebRTC." };
  if (!currentWindow.crypto?.getRandomValues) return { supported: false, message: "المتصفح لا يوفر مولّد أسرار عشوائية صالحًا لغرفة WebRTC." };
  return { supported: true, message: null };
}

function randomToken(byteLength: number): string {
  const values = new Uint8Array(byteLength);
  if (!globalThis.crypto?.getRandomValues) throw new Error("Secure random generation is unavailable");
  globalThis.crypto.getRandomValues(values);
  return Array.from(values, (value) => value.toString(16).padStart(2, "0")).join("");
}

function createDescriptor(): RoomDescriptor {
  const currentWindow = browserWindow();
  if (!currentWindow) throw new Error("Secure browser context is unavailable");
  return {
    protocol: "tarneeb-room",
    version: 2,
    roomId: randomToken(24),
    signalingUrl: signalingUrlForOrigin(currentWindow.location.origin),
    secret: randomToken(32),
  };
}

function statusText(status: RtcRoomStatus): string {
  switch (status) {
    case "hosting": return "جارٍ تجهيز غرفة WebRTC للمضيف.";
    case "joining": return "جارٍ الاتصال بمضيف الغرفة عبر WebRTC.";
    case "ready": return "قناة البيانات جاهزة ويمكن اللعب.";
    case "playing": return "المباراة متصلة عبر WebRTC.";
    case "error": return "تعذر الاتصال بغرفة WebRTC.";
    default: return "غرفة WebRTC غير نشطة.";
  }
}

function errorText(code: string, fallback: string): string {
  switch (code) {
    case "ICE_FAILED":
    case "ICE_GATHERING_TIMEOUT":
    case "ICE_CANDIDATE_FAILED":
    case "CHANNEL_ERROR":
    case "CONNECT_TIMEOUT":
      return "قد تمنع عزل نقاط الوصول في الشبكة اتصالات WebRTC. جرّب شبكة تسمح بالوصول بين الأجهزة أو أعد تشغيل الشبكة.";
    case "ROOM_NOT_FOUND":
    case "PEER_NOT_FOUND":
    case "HOST_REQUIRED":
    case "NOT_JOINED":
    case "HOST_CLOSED":
      return "أُغلقت غرفة المضيف أو لم يعد متاحًا. اطلب رمز دعوة جديدًا ثم حاول مجددًا.";
    case "KICKED_BY_HOST":
      return "أخرجك مضيف الغرفة.";
    case "UNSUPPORTED_BROWSER":
    case "WEBRTC_UNAVAILABLE":
      return "المتصفح لا يدعم WebRTC الآمن. جرّب متصفحًا حديثًا عبر HTTPS.";
    case "INVALID_SECRET":
    case "ROOM_FULL":
    case "DUPLICATE_PEER":
      return "رمز الدعوة غير صالح أو الغرفة ممتلئة. اطلب رمزًا جديدًا من المضيف.";
    default:
      return fallback || "تعذر الاتصال بغرفة WebRTC. حاول مجددًا.";
  }
}

export function RtcRoomProvider({ children }: { children: React.ReactNode }) {
  const game = useGame();
  const remoteConfig = useRemoteGameConfig();
  /**
   * إشراف الدردشة الحي من لوحة الإدارة (الدفعة 3): مرجع يُحدَّث مع كل
   * إعداد بعيد جديد، وتقرأه الجلسة لحظة كل رسالة عبر الجالب.
   */
  const chatModerationRef = useRef(remoteConfig.config.moderation);
  useEffect(() => {
    chatModerationRef.current = remoteConfig.config.moderation;
  }, [remoteConfig.config.moderation]);
  /** بوابة دردشة الأصدقاء الإدارية (الدفعة 1) — مرجع حي كالإشراف أعلاه. */
  const roomChatEnabledRef = useRef(remoteConfig.config.features.roomChatEnabled);
  useEffect(() => {
    roomChatEnabledRef.current = remoteConfig.config.features.roomChatEnabled;
  }, [remoteConfig.config.features.roomChatEnabled]);
  const [support] = useState(() => getRtcRoomSupport());
  const [status, setStatus] = useState<RtcRoomStatus>("idle");
  const [statusMessage, setStatusMessage] = useState("غرفة WebRTC غير نشطة.");
  const [role, setRole] = useState<RtcRoomRole>(null);
  const [localSeat, setLocalSeat] = useState<Seat>(0);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [members, setMembers] = useState<LocalRoomMember[]>([]);
  const [roomQrData, setRoomQrData] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { userRole } = usePlayerAccountLive();
  const effectiveActivePartnerId = resolveEffectiveActivePartnerId(game.settings.activePartnerId, userRole);
  const [rtcPartnerChoice, setRtcPartnerChoiceState] = useState<"custom" | "random">("random");
  const rtcCustomPartnerName = getCustomPersona(effectiveActivePartnerId)?.name ?? null;
  const [rtcJoinCode, setRtcJoinCode] = useState<string | null>(null);
  const connectionRef = useRef<RtcRoomConnection | null>(null);
  const manualTransportRef = useRef<ManualRtcRoomTransport | null>(null);
  const [manualOfferPayload, setManualOfferPayload] = useState<string | null>(null);
  const [manualAnswerPayload, setManualAnswerPayload] = useState<string | null>(null);
  const [latestChatMessage, setLatestChatMessage] = useState<RoomChatMessage | null>(null);
  const sessionRef = useRef<RoomSession | null>(null);
  const leavingRef = useRef(false);

  const publishChatMessage = useCallback((speakerSeat: Seat, text: string, emoji: string) => {
    setLatestChatMessage({ id: `${Date.now()}-${randomToken(6)}`, speakerSeat, text, emoji });
  }, []);

  const setConnectionError = useCallback((code: string, fallback: string) => {
    const message = errorText(code, fallback);
    setError(message);
    setStatus("error");
    setStatusMessage(message);
    void recordDiagnostic({ kind: "network", message });
  }, []);

  const closeConnection = useCallback(() => {
    leavingRef.current = true;
    sessionRef.current?.close();
    connectionRef.current?.close();
    manualTransportRef.current?.close();
    sessionRef.current = null;
    connectionRef.current = null;
    manualTransportRef.current = null;
    setLatestChatMessage(null);
  }, []);

  const setTransportStatus = useCallback((nextStatus: RoomTransportStatus) => {
    if (leavingRef.current) return;
    if (nextStatus === "connecting") {
      setStatus("joining");
      setStatusMessage("تم ربط الإشارة، وجارٍ فتح قناة بيانات WebRTC.");
      return;
    }
    if (nextStatus === "connected") {
      setStatus("joining");
      setStatusMessage("تم الاتصال بالخادم، وبانتظار اللاعب أو فتح قناة البيانات.");
      return;
    }
    if (nextStatus === "ready") {
      setStatus("ready");
      setStatusMessage("قناة بيانات WebRTC جاهزة.");
      return;
    }
    if (nextStatus === "error") {
      setStatus("error");
      setStatusMessage("تعذر فتح قناة بيانات WebRTC.");
      return;
    }
    if (nextStatus === "closed" && sessionRef.current) {
      setConnectionError("HOST_CLOSED", "أُغلقت غرفة المضيف.");
    }
  }, [setConnectionError]);

  const connectDescriptor = useCallback(async (descriptor: RoomDescriptor, nextRole: RoomRole, name: string) => {
    if (!support.supported) {
      setError(support.message ?? "المتصفح لا يدعم WebRTC الآمن.");
      setStatus("error");
      setStatusMessage(support.message ?? "المتصفح لا يدعم WebRTC الآمن.");
      return;
    }
    const currentWindow = browserWindow();
    if (!currentWindow || !currentWindow.isSecureContext) {
      setConnectionError("UNSUPPORTED_BROWSER", "يلزم سياق آمن لتشغيل WebRTC.");
      return;
    }
    if (descriptor.signalingUrl.startsWith("ws:") && currentWindow.location.hostname.toLowerCase() !== "localhost") {
      setConnectionError("SIGNALING_INSECURE", "يجب استخدام WSS خارج localhost.");
      return;
    }
    closeConnection();
    leavingRef.current = false;
    setError(null);
    setRtcPartnerChoiceState("random");
    setRtcJoinCode(null);
    setRole(nextRole);
    setStatus(nextRole === "host" ? "hosting" : "joining");
    setStatusMessage(nextRole === "host" ? statusText("hosting") : statusText("joining"));
    setRoomId(descriptor.roomId);
    setRoomQrData(nextRole === "host" ? serializeRoomDescriptor(descriptor) : null);
    const peerId = randomToken(16);
    const connection = createRtcRoomConnection({
      signalingUrl: descriptor.signalingUrl,
      roomId: descriptor.roomId,
      peerId,
      role: nextRole,
      secret: descriptor.secret,
      onStatus: (nextStatus) => {
        if (leavingRef.current) return;
        if (nextStatus === "connecting") {
          setStatus("joining");
          setStatusMessage("جارٍ الاتصال بخادم إشارة WebRTC.");
        } else if (nextStatus === "connected") {
          setStatusMessage("تم الاتصال بخادم الإشارة، وجارٍ تجهيز قناة البيانات.");
        } else if (nextStatus === "error") {
          setConnectionError("SIGNALING_ERROR", "تعذر الاتصال بخادم الإشارة.");
        } else if (nextStatus === "closed" && sessionRef.current && !leavingRef.current) {
          setConnectionError("HOST_CLOSED", "أُغلقت غرفة المضيف.");
        }
      },
      onError: ({ code, message }) => setConnectionError(code, message),
    });
    const session = createRoomSession({
      roomId: descriptor.roomId,
      peerId,
      role: nextRole,
      playerName: name.trim() || (nextRole === "host" ? "المضيف" : "لاعب"),
      transport: connection.transport,
      onMembersChange: (nextMembers) => {
        setMembers(nextMembers);
        if (nextRole === "guest" && canStartFlexibleRoom(nextMembers)) setStatus("ready");
      },
      onStateChange: (nextState) => {
        setLocalSeat(session.localPlayerSeat);
        game.applyNetworkState(nextState, false);
      },
      onChatMessage: (message) => publishChatMessage(message.speakerSeat, message.text, message.emoji),
      onStatusChange: (nextStatus) => {
        if (nextStatus === "active") {
          setStatus("playing");
          setStatusMessage(statusText("playing"));
        } else if (!leavingRef.current) {
          setStatus("error");
          setStatusMessage("انتهت جلسة الغرفة.");
        }
      },
      onTransportStatusChange: setTransportStatus,
      onError: (message) => {
        if (!leavingRef.current) setConnectionError(message === "HOST_CLOSED" ? "HOST_CLOSED" : message === "KICKED_BY_HOST" ? "KICKED_BY_HOST" : "SESSION_ERROR", message);
      },
      getChatModeration: () => chatModerationRef.current,
      getRoomChatEnabled: () => roomChatEnabledRef.current,
    });
    connectionRef.current = connection;
    sessionRef.current = session;
    setLocalSeat(session.localPlayerSeat);
    setMembers(session.currentMembers);
    try {
      await session.connect(() => connection.connect());
      if (nextRole === "host" && session.currentMembers.length === 4) setStatus("hosting");
    } catch (cause) {
      if (!leavingRef.current) setConnectionError("SESSION_ERROR", cause instanceof Error ? cause.message : "تعذر فتح جلسة WebRTC.");
    }
  }, [closeConnection, game, publishChatMessage, setConnectionError, setTransportStatus, support.message, support.supported]);

  /**
   * إصدار غرفة RTC: يفضل واصف السيرفر (مع رمز دعوة)، ويعود للمولد محليًا
   * عند تعذر الوصول — يحافظ على سلوك عدم الاتصال الحالي.
   */
  const requestRtcRoom = useCallback(async (): Promise<{ descriptor: RoomDescriptor; joinCode: string | null }> => {
    const fallback = createDescriptor();
    const currentWindow = browserWindow();
    if (!currentWindow) return { descriptor: fallback, joinCode: null };
    try {
      const response = await fetch(`${currentWindow.location.origin}/api/rtc/rooms`, {
        method: "POST",
        signal: AbortSignal.timeout(SHORT_CODE_REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) return { descriptor: fallback, joinCode: null };
      const payload = await response.json() as { descriptor?: unknown; joinCode?: unknown };
      const parsed = RoomDescriptorSchema.safeParse(payload.descriptor);
      if (!parsed.success) return { descriptor: fallback, joinCode: null };
      if (new URL(parsed.data.signalingUrl).pathname !== RTC_PATH) return { descriptor: fallback, joinCode: null };
      const joinCode = typeof payload.joinCode === "string" && isShortCode(payload.joinCode) ? payload.joinCode.trim() : null;
      return { descriptor: chooseRtcDescriptor(parsed.data, fallback), joinCode };
    } catch {
      return { descriptor: fallback, joinCode: null };
    }
  }, []);

  const createRtcRoom = useCallback(async (name: string) => {
    try {
      const issued = await requestRtcRoom();
      // التثبيت بعد الاتصال: connectDescriptor ينظف الحالة القديمة أولًا.
      // (عند فشل مبكر تُعرض شاشة خطأ لا الردهة، فيبقى الرمز مخفيًا.)
      await connectDescriptor(issued.descriptor, "host", name);
      setRtcJoinCode(issued.joinCode);
    } catch (cause) {
      setConnectionError("DESCRIPTOR_ERROR", cause instanceof Error ? cause.message : "تعذر إنشاء رمز الدعوة.");
    }
  }, [connectDescriptor, requestRtcRoom, setConnectionError]);

  const joinRtcRoomDescriptor = useCallback(async (descriptor: RoomDescriptor, name: string) => {
    await connectDescriptor(descriptor, "guest", name);
  }, [connectDescriptor]);

  const joinRtcRoom = useCallback(async (value: string, name: string) => {
    if (isShortCode(value)) {
      const currentWindow = browserWindow();
      const base = currentWindow ? currentWindow.location.origin : "";
      const resolved = base ? await resolveShortCode(base, "rtc", value) : null;
      if (!resolved) {
        setError("الرمز غير صحيح أو انتهت الغرفة.");
        setStatus("error");
        setStatusMessage("تعذر العثور على الغرفة بهذا الرمز.");
        return;
      }
      await connectDescriptor(resolved, "guest", name);
      return;
    }
    const parsed = parseRoomDescriptor(value);
    if (!parsed.descriptor) {
      setError("رمز الدعوة غير صالح. امسح رمز QR كاملًا أو الصق الوصف الذي يعرضه المضيف.");
      setStatus("error");
      setStatusMessage("تعذر قراءة رمز الدعوة.");
      return;
    }
    await connectDescriptor(parsed.descriptor, "guest", name);
  }, [connectDescriptor]);

  /**
   * يربط جلسة فوق النقل اليدوي — مرآة توصيل connectDescriptor للمسار الخلفي،
   * دون مساسه. رسائل الحالة هنا بلا ذكر خادم (لا يوجد خادم أصلًا).
   */
  const attachManualSession = useCallback(async (
    transport: ManualRtcRoomTransport,
    nextRole: RoomRole,
    name: string,
    peerId: string,
    nextRoomId: string,
    beforeConnect?: () => Promise<void>,
  ) => {
    const session = createRoomSession({
      roomId: nextRoomId,
      peerId,
      role: nextRole,
      playerName: name.trim() || (nextRole === "host" ? "المضيف" : "لاعب"),
      transport,
      onMembersChange: (nextMembers) => {
        setMembers(nextMembers);
        if (nextRole === "guest" && canStartFlexibleRoom(nextMembers)) setStatus("ready");
      },
      onStateChange: (nextState) => {
        setLocalSeat(session.localPlayerSeat);
        game.applyNetworkState(nextState, false);
      },
      onChatMessage: (message) => publishChatMessage(message.speakerSeat, message.text, message.emoji),
      onStatusChange: (nextStatus) => {
        if (nextStatus === "active") {
          setStatus("playing");
          setStatusMessage(statusText("playing"));
        } else if (!leavingRef.current) {
          setStatus("error");
          setStatusMessage("انتهت جلسة الغرفة.");
        }
      },
      onTransportStatusChange: (nextStatus) => {
        if (nextStatus === "connected") {
          setStatus("joining");
          setStatusMessage(nextRole === "host" ? "القناة المباشرة جاهزة — بانتظار انضمام الضيوف." : "القناة المباشرة جاهزة.");
          return;
        }
        setTransportStatus(nextStatus);
      },
      onError: (message) => {
        if (!leavingRef.current) setConnectionError(message === "HOST_CLOSED" ? "HOST_CLOSED" : message === "KICKED_BY_HOST" ? "KICKED_BY_HOST" : "SESSION_ERROR", message);
      },
      getChatModeration: () => chatModerationRef.current,
      getRoomChatEnabled: () => roomChatEnabledRef.current,
    });
    manualTransportRef.current = transport;
    sessionRef.current = session;
    setLocalSeat(session.localPlayerSeat);
    setMembers(session.currentMembers);
    await session.connect(beforeConnect);
  }, [game, publishChatMessage, setTransportStatus]);

  const createManualRoom = useCallback(async (name: string) => {
    if (!support.supported) {
      setError(support.message ?? "المتصفح لا يدعم WebRTC الآمن.");
      setStatus("error");
      setStatusMessage(support.message ?? "المتصفح لا يدعم WebRTC الآمن.");
      return;
    }
    closeConnection();
    leavingRef.current = false;
    setError(null);
    setManualOfferPayload(null);
    setManualAnswerPayload(null);
    setRtcPartnerChoiceState("random");
    setRtcJoinCode(null);
    setRole("host");
    setStatus("hosting");
    setStatusMessage("جارٍ إنشاء رمز الدعوة دون إنترنت.");
    const roomId = randomToken(24);
    const secret = randomToken(32);
    const peerId = randomToken(16);
    setRoomId(roomId);
    try {
      const transport = new ManualRtcRoomTransport({ roomId, peerId, role: "host", secret });
      await attachManualSession(transport, "host", name, peerId, roomId);
      const offer = await transport.createOfferPayload();
      setManualOfferPayload(offer);
      setStatusMessage("امسح الضيف رمز الدعوة، ثم امسح جوابه من جهازك للدخول.");
    } catch (cause) {
      if (!leavingRef.current) setConnectionError("MANUAL_ROOM_ERROR", cause instanceof Error ? cause.message : "تعذر إنشاء الغرفة اليدوية.");
    }
  }, [attachManualSession, closeConnection, setConnectionError, support.message, support.supported]);

  const joinManualOffer = useCallback(async (offerText: string, name: string) => {
    if (!support.supported) {
      setError(support.message ?? "المتصفح لا يدعم WebRTC الآمن.");
      setStatus("error");
      setStatusMessage(support.message ?? "المتصفح لا يدعم WebRTC الآمن.");
      return;
    }
    let offer;
    try {
      offer = decodeManualRtcPayload(offerText);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "رمز الدعوة غير صالح.";
      setError(message);
      setStatus("error");
      setStatusMessage(message);
      return;
    }
    if (offer.kind !== "offer") {
      setError("الرمز ليس عرض دعوة — امسح رمز العرض من جهاز المضيف.");
      setStatus("error");
      setStatusMessage("الرمز ليس عرض دعوة.");
      return;
    }
    closeConnection();
    leavingRef.current = false;
    setError(null);
    setManualOfferPayload(null);
    setManualAnswerPayload(null);
    setRtcPartnerChoiceState("random");
    setRtcJoinCode(null);
    setRole("guest");
    setStatus("joining");
    setStatusMessage("جارٍ تجهيز رمز الجواب دون إنترنت.");
    setRoomId(offer.roomId);
    const peerId = randomToken(16);
    try {
      const transport = new ManualRtcRoomTransport({ roomId: offer.roomId, peerId, role: "guest", secret: offer.secret });
      await attachManualSession(transport, "guest", name, peerId, offer.roomId, async () => {
        const answer = await transport.acceptOfferPayload(offerText);
        setManualAnswerPayload(answer);
        setStatusMessage("اعرض رمز الجواب على المضيف ليمسحه للدخول.");
      });
    } catch (cause) {
      if (!leavingRef.current) setConnectionError("MANUAL_ROOM_ERROR", cause instanceof Error ? cause.message : "تعذر الانضمام اليدوي.");
    }
  }, [attachManualSession, closeConnection, setConnectionError, support.message, support.supported]);

  const acceptManualAnswer = useCallback(async (answerText: string) => {    const transport = manualTransportRef.current;
    if (!transport || transport.role !== "host") {
      setError("لا عرض معلق — أنشئ رمز دعوة أولًا.");
      setStatus("error");
      return;
    }
    try {
      await transport.acceptAnswerPayload(answerText);
      setStatusMessage("تم قبول الجواب — بانتظار فتح القناة المباشرة.");
    } catch (cause) {
      if (!leavingRef.current) setConnectionError("MANUAL_ROOM_ERROR", cause instanceof Error ? cause.message : "تعذر قبول الجواب.");
    }
  }, [setConnectionError]);

  const refreshManualOffer = useCallback(async () => {
    const transport = manualTransportRef.current;
    if (!transport || transport.role !== "host") return;
    try {
      const offer = await transport.createOfferPayload();
      setManualOfferPayload(offer);
      setStatusMessage("رمز جديد جاهز — ليمسحه الضيف التالي ثم تمسح جوابه.");
    } catch (cause) {
      if (!leavingRef.current) setConnectionError("MANUAL_ROOM_ERROR", cause instanceof Error ? cause.message : "تعذر إنشاء رمز جديد.");
    }
  }, [setConnectionError]);

  const leaveRtcRoom = useCallback(async () => {
    closeConnection();
    setRtcPartnerChoiceState("random");
    setRtcJoinCode(null);
    setManualOfferPayload(null);
    setManualAnswerPayload(null);
    setRole(null);
    setLocalSeat(0);
    setRoomId(null);
    setStatus("idle");
    setStatusMessage("غرفة WebRTC غير نشطة.");
    setMembers([]);
    setRoomQrData(null);
    setError(null);
  }, [closeConnection]);

  const startRtcMatch = useCallback(() => {
    if (sessionRef.current?.role === "host") sessionRef.current.startMatch();
  }, []);

  const setRtcVirtualPersona = useCallback((seat: Seat, personaId: AiPersonaId) => {
    const session = sessionRef.current;
    if (!session) return;
    if (session.role === "host") {
      session.setVirtualPersona(seat, personaId);
      return;
    }
    if (seat === partnerSeat(session.localPlayerSeat)) session.sendIntent(randomToken(8), { type: "virtualPersona", personaId });
  }, []);

  /**
   * مفتاح الشريك لهذا الجهاز (WebRTC): نفس سلوك الغرف المحلية — تفعيله
   * يثبّت الشريك المخصص زميلًا لحظة البدء، وإيقافه يعيد العشوائي.
   */
  const setRtcPartnerChoice = useCallback((useCustom: boolean) => {
    const session = sessionRef.current;
    if (!session) return;
    const partner = useCustom ? getCustomPersona(effectiveActivePartnerId) : undefined;
    const payload = partner
      ? { type: "partnerChoice" as const, useCustom: true, partnerId: partner.id, name: partner.name, genome: partner.genome }
      : { type: "partnerChoice" as const, useCustom: false };
    if (session.role === "host") session.setPartnerChoice(session.localPlayerSeat, payload);
    else session.sendIntent(randomToken(8), payload);
    setRtcPartnerChoiceState(partner ? "custom" : "random");
  }, [effectiveActivePartnerId]);

  const requestBid = useCallback((bid: number | null) => {
    appendPlayStyleDecision({ kind: "bid", bid, timestamp: Date.now() });
    sessionRef.current?.sendIntent(randomToken(8), { type: "bid", bid });
  }, []);
  const requestTrump = useCallback((suit: Suit | null) => {
    if (suit !== null) {
      appendPlayStyleDecision({ kind: "trump", suit, timestamp: Date.now() });
    }
    sessionRef.current?.sendIntent(randomToken(8), { type: "trump", suit });
  }, []);
  const requestCard = useCallback((cardId: string) => {
    const player = game.state.players.find((entry) => entry.id === localSeat);
    const playedCard = player?.hand.find((card) => card.id === cardId);
    if (player?.isHuman && playedCard) appendPlayStyleDecision(analyzeHumanDecision(playedCard, game.state, player.hand, player.id));
    sessionRef.current?.sendIntent(randomToken(8), { type: "playCard", cardId });
  }, [game.state, localSeat]);
  const requestNextTrick = useCallback(() => {
    sessionRef.current?.sendIntent(randomToken(8), { type: "nextTrick" });
  }, []);
  const requestNextRound = useCallback(() => {
    sessionRef.current?.sendIntent(randomToken(8), { type: "nextRound" });
  }, []);
  const sendChat = useCallback((text: string, emoji: string): boolean => {
    const chat = parseRoomChatPayload({ type: "chat", text, emoji });
    if (!chat) return false;
    return sessionRef.current?.sendChat(chat.text, chat.emoji) ?? false;
  }, []);

  /** طرد لاعب بشري من الغرفة (المضيف فقط) — يحل مقعده بوت افتراضي. */
  const kickPlayer = useCallback((seat: Seat): boolean => {
    return sessionRef.current?.kickSeat(seat) ?? false;
  }, []);

  useEffect(() => () => {
    closeConnection();
  }, [closeConnection]);

  const value = useMemo<RtcRoomContextValue>(() => ({
    supported: support.supported,
    supportMessage: support.message,
    status,
    statusMessage,
    role,
    localSeat,
    roomId,
    members,
    roomQrData,
    error,
    isActive: role !== null && status !== "idle" && status !== "error",
    latestChatMessage,
    createRtcRoom,
    joinRtcRoom,
    createManualRoom,
    joinManualOffer,
    acceptManualAnswer,
    refreshManualOffer,
    manualOfferPayload,
    manualAnswerPayload,
    leaveRtcRoom,
    startRtcMatch,
    setRtcVirtualPersona,
    joinRtcRoomDescriptor,
    rtcJoinCode,
    rtcPartnerChoice,
    rtcCustomPartnerName,
    setRtcPartnerChoice,
    requestBid,
    requestTrump,
    requestCard,
    requestNextTrick,
    requestNextRound,
    sendChat,
    kickPlayer,
  }), [acceptManualAnswer, createManualRoom, createRtcRoom, error, joinManualOffer, joinRtcRoom, joinRtcRoomDescriptor, kickPlayer, latestChatMessage, leaveRtcRoom, localSeat, manualAnswerPayload, manualOfferPayload, members, refreshManualOffer, requestBid, requestCard, requestNextRound, requestNextTrick, requestTrump, role, roomId, roomQrData, rtcCustomPartnerName, rtcJoinCode, rtcPartnerChoice, sendChat, setRtcPartnerChoice, setRtcVirtualPersona, startRtcMatch, status, statusMessage, support.message, support.supported]);

  return <RtcRoomContext.Provider value={value}>{children}</RtcRoomContext.Provider>;
}

export function useRtcRoom() {
  const context = useContext(RtcRoomContext);
  if (!context) throw new Error("يجب استخدام useRtcRoom داخل RtcRoomProvider");
  return context;
}
