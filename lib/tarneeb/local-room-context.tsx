import * as Network from "expo-network";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type Socket from "react-native-tcp-socket/lib/types/Socket";

import { getApiBaseUrl } from "@/constants/oauth";
import * as Auth from "@/lib/_core/auth";
import { useGame } from "./game-context";
import { recordDiagnostic } from "./diagnostics";
import { aiTurnDelayMs } from "./ai-timing";
import { loadMatchAiBundle } from "./match-ai-loader";
import { LOCAL_ROOM_JOIN_TIMEOUT_MS, checkRoomCredentials, generateNumericRoomCode, resolveRoomInput, roomDetailsToQrData, rotateSeat, stateForViewer, type RoomConnectionDetails } from "./local-room-utils";
import { assignBotPersonas, canStartFlexibleRoom, createFlexibleLobby, LOCAL_ROOM_SEATS, partnerSeat, registerNetworkCustomPartner, toNetworkPlayerConfig, unregisterNetworkCustomPartner, virtualMember, type CustomBotAssignment } from "./local-room-plan";
import { getCustomPersona } from "./personas";
import { analyzeHumanDecision, appendPlayStyleDecision } from "./play-style-memory";
import { filterBlockedChatWords, FriendChatRateLimiter, parseRoomChatPayload } from "./room-chat";
import {
  LOCAL_ROOM_PORT,
  discoverLocalRooms,
  getLocalRoomTransport,
  LocalRoomClient,
  LocalRoomHost,
  publishLocalRoom,
  type DiscoveredLocalRoom,
  type LocalRoomSocketMessage,
} from "./local-room-transport";
import { createBrowserLanGuestTransport } from "./network/lan-room-transport";
import { isShortCode, resolveShortCode } from "./network/short-code";
import { createNativeLanHostTransport } from "./network/native-lan-host-transport";
import { createRoomSession, type RoomSession } from "./network/room-session";
import { useRemoteGameConfig } from "./remote-config";
import { usePlayerAccountLive } from "./player-account-live";
import { resolveEffectiveActivePartnerId } from "./member-perks";
import { parseRoomDescriptor, serializeRoomDescriptor, type RoomDescriptor } from "./network/room-descriptor";
import { LAN_ROOM_GATEWAY_PATH } from "./network/protocol-v2";
import type { RoomTransport } from "./network/room-transport";
import type { AiPersonaId, LocalRoomMember, MatchState, PlayerSession, Seat, Suit } from "./types";
import { resolveMajlisRules } from "./rulesets";
import {
  normalizeClientMessage,
  normalizeServerMessage,
  PartnerChoiceIntentSchema,
  PROTOCOL_VERSION,
} from "./network-protocol";

const SEATS = LOCAL_ROOM_SEATS;

export type LocalRoomStatus = "idle" | "hosting" | "joining" | "ready" | "playing" | "error";
export type LocalRoomRole = "host" | "client" | null;

export type RoomMember = LocalRoomMember;
export type RoomChatMessage = { id: string; speakerSeat: Seat; text: string; emoji: string };

interface LocalRoomContextValue {
  status: LocalRoomStatus;
  role: LocalRoomRole;
  members: RoomMember[];
  localSeat: Seat;
  roomDetails: RoomConnectionDetails | null;
  roomQrData: string | null;
  secureRoom: boolean;
  error: string | null;
  discoveredRooms: DiscoveredLocalRoom[];
  nativeSupported: boolean;
  createRoom: (name: string) => Promise<void>;
  createWssRoom: (name: string) => Promise<void>;
  joinRoom: (details: RoomConnectionDetails | string, name: string) => Promise<void>;
  joinWssRoom: (descriptor: string, name: string) => Promise<void>;
  joinWssRoomDescriptor: (descriptor: RoomDescriptor, name: string) => Promise<void>;
  /** رمز الدعوة الرقمي لغرفة WSS المُنشأة هنا (null للضيف والغرف المحلية). */
  roomJoinCode: string | null;
  startRoomMatch: () => void;
  setVirtualPersona: (seat: Seat, personaId: AiPersonaId) => void;
  /** اختيار الشريك لهذا الجهاز: مخصص (من الإعدادات) أو عشوائي — الافتراضي عشوائي. */
  partnerChoice: "custom" | "random";
  customPartnerName: string | null;
  setPartnerChoice: (useCustom: boolean) => void;
  leaveRoom: () => Promise<void>;
  discoverRooms: () => void;
  stopDiscovering: () => void;
  requestBid: (bid: number | null) => void;
  requestTrump: (suit: Suit | null) => void;
  requestCard: (cardId: string) => void;
  requestNextTrick: () => void;
  requestNextRound: () => void;
  latestChatMessage: RoomChatMessage | null;
  sendChat: (text: string, emoji: string) => boolean;
  /** طرد لاعب بشري من الغرفة (المضيف فقط) — يحل مقعده بوت افتراضي. */
  kickPlayer: (seat: Seat) => boolean;
}

const LocalRoomContext = createContext<LocalRoomContextValue | null>(null);

function randomToken(length: number) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

function resolveWssDescriptor(value: string | RoomDescriptor): RoomDescriptor {
  const parsed = typeof value === "string" ? parseRoomDescriptor(value).descriptor : value;
  if (!parsed) throw new Error("Room descriptor is invalid");
  const signalingUrl = new URL(parsed.signalingUrl);
  if (signalingUrl.protocol !== "wss:" || signalingUrl.pathname !== LAN_ROOM_GATEWAY_PATH) {
    throw new Error("Room descriptor is not a WSS LAN descriptor");
  }
  return parsed;
}

async function requestWssRoom(): Promise<{ descriptor: RoomDescriptor; joinCode: string | null }> {
  const token = await Auth.getSessionToken();
  const response = await fetch(`${getApiBaseUrl()}/api/lan/rooms`, {
    method: "POST",
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) throw new Error("تعذر إنشاء غرفة WSS. يجب تسجيل الدخول أولًا.");
  const payload = await response.json() as { descriptor?: RoomDescriptor; joinCode?: unknown };
  if (!payload.descriptor) throw new Error("استجابة الغرفة WSS غير صالحة.");
  return {
    descriptor: resolveWssDescriptor(payload.descriptor),
    joinCode: typeof payload.joinCode === "string" && isShortCode(payload.joinCode) ? payload.joinCode.trim() : null,
  };
}

export function LocalRoomProvider({ children }: { children: React.ReactNode }) {
  const game = useGame();
  const remoteConfig = useRemoteGameConfig();
  /**
   * إشراف الدردشة الحي من لوحة الإدارة (الدفعة 3): مرجع يُحدَّث مع كل
   * إعداد بعيد جديد، فيقرأه مرسِل/مستقبِل الدردشة والجلسة الآمنة دائمًا
   * بأحدث قيم دون إعادة إنشاء الجلسة.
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
  /**
   * محدد سرعة الدردشة لمسار LAN القديم (TCP المباشر): المضيف وحده من
   * يكبح المرسلين هنا — مسار الجلسة الآمنة (WSS/RTC) له محدده الخاص.
   * يُعاد بناؤه حيًا عند تغيّر إعداد الإشراف البعيد (نفس منطق RoomSession).
   */
  const legacyChatLimiterRef = useRef(new FriendChatRateLimiter());
  const legacyChatLimiterKeyRef = useRef("");
  const getLegacyChatLimiter = useCallback((): FriendChatRateLimiter => {
    const moderation = chatModerationRef.current;
    const key = `${moderation.friendChatMinIntervalMs}:${moderation.friendChatMaxPerWindow}`;
    if (legacyChatLimiterKeyRef.current !== key) {
      legacyChatLimiterRef.current = new FriendChatRateLimiter({
        minIntervalMs: moderation.friendChatMinIntervalMs,
        maxPerWindow: moderation.friendChatMaxPerWindow,
      });
      legacyChatLimiterKeyRef.current = key;
    }
    return legacyChatLimiterRef.current;
  }, []);
  const [status, setStatus] = useState<LocalRoomStatus>("idle");
  const [role, setRole] = useState<LocalRoomRole>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [localSeat, setLocalSeat] = useState<Seat>(0);
  const [roomDetails, setRoomDetails] = useState<RoomConnectionDetails | null>(null);
  const [roomQrData, setRoomQrData] = useState<string | null>(null);
  const [secureRoom, setSecureRoom] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discoveredRooms, setDiscoveredRooms] = useState<DiscoveredLocalRoom[]>([]);
  const [roomJoinCode, setRoomJoinCode] = useState<string | null>(null);
  const [latestChatMessage, setLatestChatMessage] = useState<RoomChatMessage | null>(null);
  const hostRef = useRef<LocalRoomHost | null>(null);
  const clientRef = useRef<LocalRoomClient | null>(null);
  const secureSessionRef = useRef<RoomSession | null>(null);
  const secureTransportRef = useRef<RoomTransport | null>(null);
  const stopPublishingRef = useRef<(() => void) | null>(null);
  const stopDiscoveringRef = useRef<(() => void) | null>(null);
  const playerSessionsRef = useRef(new Map<Seat, PlayerSession>());
  const socketToSeatRef = useRef(new Map<Socket, Seat>());
  /** اختيارات الشركاء المخصصين المحسومة على المضيف (المفتاح: مقعد البشري) — تُطبَّق لحظة البدء. */
  const partnerChoicesRef = useRef(new Map<Seat, CustomBotAssignment>());
  const { userRole } = usePlayerAccountLive();
  const effectiveActivePartnerId = resolveEffectiveActivePartnerId(game.settings.activePartnerId, userRole);
  const [partnerChoice, setPartnerChoiceState] = useState<"custom" | "random">("random");
  const customPartnerName = getCustomPersona(effectiveActivePartnerId)?.name ?? null;
  const sessionCredentialsRef = useRef<{ playerId: string; reconnectToken: string; seat: Seat } | null>(null);
  const membersRef = useRef<RoomMember[]>([]);
  const roomRef = useRef<RoomConnectionDetails | null>(null);
  const hostNameRef = useRef("");
  const closingRoomRef = useRef(false);
  const joinTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const publishChatMessage = useCallback((speakerSeat: Seat, text: string, emoji: string) => {
    setLatestChatMessage({ id: `${Date.now()}-${randomToken(6)}`, speakerSeat, text, emoji });
  }, []);

  const clearJoinTimeout = useCallback(() => {
    if (joinTimeoutRef.current) clearTimeout(joinTimeoutRef.current);
    joinTimeoutRef.current = null;
  }, []);

  const [nativeSupported, setNativeSupported] = useState<boolean>(false);
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const transport = await getLocalRoomTransport();
      if (mounted) setNativeSupported(transport !== null && transport.tcp !== null);
    })();
    return () => {
      mounted = false;
    };
  }, []);
  const setMemberList = useCallback((next: RoomMember[]) => {
    const normalized = [...next].sort((a, b) => a.seat - b.seat);
    membersRef.current = normalized;
    setMembers(normalized);
  }, []);

  const closeSecureRoom = useCallback(() => {
    secureSessionRef.current?.close();
    secureSessionRef.current = null;
    secureTransportRef.current = null;
    setSecureRoom(false);
    setRoomJoinCode(null);
  }, []);

  const configureSecureRoom = useCallback((descriptor: RoomDescriptor, role: "host" | "guest", name: string) => {
    closeSecureRoom();
    const host = role === "host";
    const hostPeerId = descriptor.hostPeerId;
    if (host && !hostPeerId) throw new Error("Room descriptor is missing its WSS host identity");
    const transport: RoomTransport = host
      ? createNativeLanHostTransport({ descriptor, peerId: hostPeerId!, playerName: name })
      : createBrowserLanGuestTransport({ descriptor, peerId: `guest-${randomToken(12)}`, playerName: name });
    const session = createRoomSession({
      roomId: descriptor.roomId,
      peerId: host ? hostPeerId! : transport.peerId,
      role,
      playerName: name,
      transport,
      onMembersChange: (nextMembers) => {
        setMemberList(nextMembers);
        if (host) setStatus(canStartFlexibleRoom(nextMembers) ? "ready" : "hosting");
      },
      onStateChange: (nextState) => {
        setLocalSeat(session.localPlayerSeat);
        game.applyNetworkState(nextState, false);
      },
      onChatMessage: (message) => publishChatMessage(message.speakerSeat, message.text, message.emoji),
      onStatusChange: (nextStatus) => {
        if (nextStatus === "active") setStatus("playing");
      },
      onTransportStatusChange: (nextStatus) => {
        if (nextStatus === "ready") setStatus(host ? "hosting" : "ready");
        if (nextStatus === "error") setStatus("error");
      },
      onError: (message) => {
        if (secureSessionRef.current !== session) return;
        setError(message === "KICKED_BY_HOST" ? "أخرجك مضيف الغرفة." : message);
        setStatus("error");
      },
      getChatModeration: () => chatModerationRef.current,
      getRoomChatEnabled: () => roomChatEnabledRef.current,
    });
    secureSessionRef.current = session;
    secureTransportRef.current = transport;
    partnerChoicesRef.current.clear();
    setPartnerChoiceState("random");
    setSecureRoom(true);
    setRole(host ? "host" : "client");
    setLocalSeat(session.localPlayerSeat);
    setMemberList(session.currentMembers);
    setRoomDetails({ host: descriptor.signalingUrl, port: 0, roomId: descriptor.roomId, key: descriptor.secret });
    setRoomQrData(serializeRoomDescriptor(descriptor));
    return session;
  }, [closeSecureRoom, game, publishChatMessage, setMemberList]);

  const broadcastLobby = useCallback(() => {
    const members = membersRef.current;
    const canStart = canStartFlexibleRoom(members);
    hostRef.current?.broadcast({
      type: "room_state",
      sequence: game.state.sequence,
      roomId: roomRef.current?.roomId ?? "",
      members,
      canStart,
    });
    // Legacy fallback
    hostRef.current?.broadcast({ type: "lobby", members });
  }, [game.state.sequence]);

  const dispatchHostIntent = useCallback((seat: Seat, message: LocalRoomSocketMessage, socket?: Socket) => {
    let intentKind = "";
    let bidVal: number | null = null;
    let suitVal: Suit | null | undefined = undefined;
    let cardIdVal: string | null = null;
    let personaIdVal: AiPersonaId | null = null;
    let partnerChoiceVal: unknown = null;

    if (message.type === "intent") {
      if (typeof message.intent === "object" && message.intent !== null) {
        const intentObj = message.intent as Record<string, unknown>;
        intentKind = String(intentObj.type);
        if (intentKind === "bid") bidVal = (intentObj.bid as number | null) ?? null;
        if (intentKind === "trump" && "suit" in intentObj) {
          suitVal = intentObj.suit === null ? null : (intentObj.suit as Suit | undefined);
        }
        if (intentKind === "playCard" || intentKind === "card") cardIdVal = intentObj.cardId as string;
        if (intentKind === "virtualPersona") personaIdVal = intentObj.personaId as AiPersonaId;
        if (intentKind === "partnerChoice") partnerChoiceVal = intentObj;
      } else if (typeof message.intent === "string") {
        intentKind = message.intent;
        if (intentKind === "bid") bidVal = (message.bid as number | null) ?? null;
        if (intentKind === "trump" && "suit" in message) {
          suitVal = message.suit === null ? null : (message.suit as Suit | undefined);
        }
        if (intentKind === "card" || intentKind === "playCard") cardIdVal = message.cardId as string;
        if (intentKind === "virtualPersona") personaIdVal = message.personaId as AiPersonaId;
        if (intentKind === "partnerChoice") {
          partnerChoiceVal = {
            type: "partnerChoice",
            useCustom: message.useCustom,
            partnerId: message.partnerId,
            name: message.name,
            genome: message.genome,
          };
        }
      }
    }

    if (intentKind === "bid" && (typeof bidVal === "number" || bidVal === null)) {
      game.submitNetworkBid(seat, bidVal);
    }
    if (intentKind === "trump" && ((suitVal && ["spades", "hearts", "diamonds", "clubs"].includes(suitVal)) || (suitVal === null && resolveMajlisRules(game.state).allowSun))) {
      game.selectNetworkTrump(seat, suitVal);
    }
    if ((intentKind === "card" || intentKind === "playCard") && typeof cardIdVal === "string") {
      game.playNetworkCard(seat, cardIdVal);
    }
    // تقديم اللمّة/الجولة قرار مضيف حصري: أي عميل يرسلهما يُرفض صراحة
    // (العميل الشرعي لا يرسلهما أبدًا — أزراره معطلة بواجهته).
    if (intentKind === "nextTrick" || intentKind === "nextRound") {
      if (socket) {
        hostRef.current?.send(socket, { type: "error", code: "NOT_HOST", message: "تقديم اللعب من صلاحية المضيف فقط." });
      }
      return;
    }
    if (intentKind === "virtualPersona" && personaIdVal && ["layaan", "faris", "samar", "rania", "nader"].includes(personaIdVal)) {
      const virtualSeat = partnerSeat(seat);
      const selected = membersRef.current.find((member) => member.seat === virtualSeat);
      if (!selected?.isVirtual || game.state.phase !== "home") return;
      setMemberList(membersRef.current.map((member) => member.seat === virtualSeat ? virtualMember(virtualSeat, personaIdVal!) : member));
      broadcastLobby();
    }
    // اختيار الشريك المخصص: يُخزَّن محسومًا على المضيف ويُطبَّق لحظة بدء المباراة فقط.
    if (intentKind === "partnerChoice" && partnerChoiceVal) {
      if (game.state.phase !== "home") return;
      const parsed = PartnerChoiceIntentSchema.safeParse(partnerChoiceVal);
      if (!parsed.success) return;
      const previous = partnerChoicesRef.current.get(seat);
      if (previous) unregisterNetworkCustomPartner(previous.personaId);
      const assigned = registerNetworkCustomPartner(seat, parsed.data);
      if (assigned) partnerChoicesRef.current.set(seat, assigned);
      else partnerChoicesRef.current.delete(seat);
    }
  }, [broadcastLobby, game, setMemberList]);

  const updateHostMembersForDisconnect = useCallback((socket: Socket) => {
    const seat = socketToSeatRef.current.get(socket);
    socketToSeatRef.current.delete(socket);
    if (seat === undefined) return;

    const session = playerSessionsRef.current.get(seat);
    if (session) {
      session.connected = false;
      session.lastSeen = Date.now();
      session.reconnectDeadline = Date.now() + 30_000;
    }

    setMemberList(membersRef.current.map((member) => {
      if (member.seat !== seat) return member;
      return game.state.phase === "home" ? virtualMember(seat, member.personaId) : { ...member, connected: false };
    }));
    broadcastLobby();
  }, [broadcastLobby, game.state.phase, setMemberList]);

  const createRoom = useCallback(async (name: string) => {
    const hostName = name.trim() || "صاحب الغرفة";
    closingRoomRef.current = false;
    if (!nativeSupported) {
      const message = "استضافة الغرفة تحتاج نسخة أصلية على هاتف Android أو iPhone، وليست معاينة الويب.";
      setError(message);
      setStatus("error");
      void recordDiagnostic({ kind: "network", message });
      return;
    }
    setError(null);
    setStatus("hosting");
    setSecureRoom(false);
    setRoomQrData(null);
    try {
      let address = await Network.getIpAddressAsync();
      if (!address || address === "0.0.0.0") {
        address = "192.168.43.1";
      }
      const roomId = generateNumericRoomCode(address);
      // سر مستقل عن المعرف: يُسلَّم عبر QR وإعلان الاكتشاف فقط، ولا يساوي roomId أبدًا.
      const details: RoomConnectionDetails = { host: address, port: LOCAL_ROOM_PORT, roomId, key: randomToken(16) };
      roomRef.current = details;
      hostNameRef.current = hostName;
      setRoomDetails(details);
      setRole("host");
      setLocalSeat(0);
      setRoomJoinCode(null);
      partnerChoicesRef.current.clear();
      setPartnerChoiceState("random");
      setMemberList(createFlexibleLobby(hostName));
      playerSessionsRef.current.set(0, {
        playerId: "host-seat-0",
        reconnectToken: randomToken(16),
        seat: 0,
        name: hostName,
        connected: true,
        lastSeen: Date.now(),
        reconnectDeadline: null,
      });
      const host = new LocalRoomHost({
        onConnect: () => undefined,
        onClose: updateHostMembersForDisconnect,
        onError: (message) => {
          const error = `تعذر الاتصال المحلي: ${message}`;
          setError(error);
          void recordDiagnostic({ kind: "network", message: error });
        },
        onMessage: (rawMessage, socket) => {
          const detailsNow = roomRef.current;
          if (!detailsNow) return;
          const message = normalizeClientMessage(rawMessage) ?? (rawMessage as any);

          if (message.type === "hello") {
            const nameValue = typeof message.name === "string" ? message.name.trim().slice(0, 20) : "";
            const roomMatches = message.roomId === detailsNow.roomId || message.roomId === "direct";
            // الهوية والسر معًا — معرفة رقم الغرفة وحده لا تكفي (يرفض الإدخال
            // اليدوي بلا مفتاح؛ المسح والاكتشاف يحملان السر الكامل).
            if (!roomMatches || !checkRoomCredentials(message, detailsNow) || !nameValue) {
              host.send(socket, { type: "error", code: "INVALID_CREDENTIALS", message: "بيانات الغرفة غير صالحة." });
              socket.destroy();
              return;
            }

            // Check reconnect with token
            if (message.reconnectToken) {
              const matchedEntry = Array.from(playerSessionsRef.current.entries()).find(
                ([_, sess]) => sess.reconnectToken === message.reconnectToken,
              );
              if (matchedEntry) {
                const [seat, session] = matchedEntry;
                socketToSeatRef.current.set(socket, seat);
                session.connected = true;
                session.lastSeen = Date.now();
                session.reconnectDeadline = null;
                setMemberList(membersRef.current.map((m) => m.seat === seat ? { ...m, connected: true } : m));
                host.send(socket, {
                  type: "welcome",
                  sequence: game.state.sequence,
                  seat,
                  playerId: session.playerId,
                  reconnectToken: session.reconnectToken,
                  roomId: detailsNow.roomId,
                });
                if (game.state.phase !== "home") {
                  const viewer = stateForViewer(game.state, seat);
                  host.send(socket, { type: "game_state", sequence: game.state.sequence, state: viewer });
                  host.send(socket, { type: "state", state: viewer });
                }
                broadcastLobby();
                return;
              }
            }

            const existingSeat = socketToSeatRef.current.get(socket);
            const availableSeat = SEATS.find((seat) => seat !== 0 && membersRef.current.some((member) => member.seat === seat && member.isVirtual));
            const seat = existingSeat ?? availableSeat;
            if (seat === undefined || game.state.phase !== "home") {
              host.send(socket, { type: "error", code: "ROOM_FULL", message: game.state.phase === "home" ? "الغرفة مكتملة." : "بدأت المباراة بالفعل." });
              socket.destroy();
              return;
            }

            const reconnectToken = randomToken(16);
            const playerId = `player-${seat}-${randomToken(6)}`;
            playerSessionsRef.current.set(seat, {
              playerId,
              reconnectToken,
              seat,
              name: nameValue,
              connected: true,
              lastSeen: Date.now(),
              reconnectDeadline: null,
            });
            socketToSeatRef.current.set(socket, seat);
            setMemberList(membersRef.current.map((member) => member.seat === seat ? { seat, name: nameValue, connected: true, isVirtual: false } : member));
            host.send(socket, {
              type: "welcome",
              sequence: game.state.sequence,
              seat,
              playerId,
              reconnectToken,
              roomId: detailsNow.roomId,
            });
            broadcastLobby();
            return;
          }

          if (message.type === "reconnect") {
            const matchedEntry = Array.from(playerSessionsRef.current.entries()).find(
              ([_, sess]) => sess.reconnectToken === message.reconnectToken && sess.playerId === message.playerId,
            );
            if (matchedEntry) {
              const [seat, session] = matchedEntry;
              socketToSeatRef.current.set(socket, seat);
              session.connected = true;
              session.lastSeen = Date.now();
              session.reconnectDeadline = null;
              setMemberList(membersRef.current.map((m) => m.seat === seat ? { ...m, connected: true } : m));
              host.send(socket, {
                type: "welcome",
                sequence: game.state.sequence,
                seat,
                playerId: session.playerId,
                reconnectToken: session.reconnectToken,
                roomId: detailsNow.roomId,
              });
              if (game.state.phase !== "home") {
                const viewer = stateForViewer(game.state, seat);
                host.send(socket, { type: "game_state", sequence: game.state.sequence, state: viewer });
                host.send(socket, { type: "state", state: viewer });
              }
              broadcastLobby();
              return;
            } else {
              host.send(socket, { type: "error", code: "RECONNECT_FAILED", message: "تعذر إعادة الاتصال. الرمز غير صالح أو منتهي." });
              socket.destroy();
              return;
            }
          }

          const seat = socketToSeatRef.current.get(socket);
          if (seat === undefined) return;
          const chat = parseRoomChatPayload(message);
          if (chat) {
            // فلتر الإشراف على المضيف قبل العرض والبث (الدفعة 3)، وبوابة
            // الإدارة ومحدد السرعة (إصلاح الدردشة): عميل معدَّل لا يكبحه
            // محدد الواجهة، فالكبح هنا إلزامي على المضيف.
            if (!roomChatEnabledRef.current) return;
            if (!getLegacyChatLimiter().allow(`seat-${seat}`).ok) return;
            const filtered = filterBlockedChatWords(chat.text, chatModerationRef.current.blockedWords);
            if (!filtered.allowed) return;
            publishChatMessage(seat, filtered.sanitized, chat.emoji);
            socketToSeatRef.current.forEach((viewerSeat, targetSocket) => {
              if (targetSocket === socket) return;
              host.send(targetSocket, { type: "chat", speakerSeat: rotateSeat(seat, viewerSeat), text: filtered.sanitized, emoji: chat.emoji });
            });
            return;
          }
          dispatchHostIntent(seat, message, socket);
        },
      });
      await host.start(details.port);
      hostRef.current = host;
      stopPublishingRef.current = publishLocalRoom(`طرنيب ${details.roomId}`, details.roomId, details.port, details.key);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "تعذر إنشاء الغرفة المحلية.";
      setStatus("error");
      setError(message);
      void recordDiagnostic({ kind: "network", message, stack: cause instanceof Error ? cause.stack : undefined });
      setRole(null);
      setRoomDetails(null);
      roomRef.current = null;
    }
  }, [broadcastLobby, dispatchHostIntent, game.state.phase, game.state.sequence, nativeSupported, publishChatMessage, setMemberList, updateHostMembersForDisconnect]);

  const createWssRoom = useCallback(async (name: string) => {
    if (!nativeSupported) {
      setError("استضافة غرفة WSS تحتاج نسخة أصلية على الهاتف.");
      setStatus("error");
      return;
    }
    closingRoomRef.current = false;
    setError(null);
    setStatus("hosting");
    setRoomJoinCode(null);
    try {
      const issued = await requestWssRoom();
      // التثبيت بعد الإعداد: configureSecureRoom ينظف الحالة القديمة أولًا.
      const session = configureSecureRoom(issued.descriptor, "host", name.trim() || "المضيف");
      setRoomJoinCode(issued.joinCode);
      await session.connect();
    } catch (cause) {
      closeSecureRoom();
      const message = cause instanceof Error ? cause.message : "تعذر إنشاء غرفة WSS.";
      setError(message);
      setStatus("error");
      void recordDiagnostic({ kind: "network", message });
    }
  }, [closeSecureRoom, configureSecureRoom, nativeSupported]);

  const joinRoom = useCallback(async (target: RoomConnectionDetails | string, name: string) => {
    let details: RoomConnectionDetails;
    if (typeof target === "string") {
      let clientIp: string | null = null;
      try {
        clientIp = await Network.getIpAddressAsync();
      } catch {
        // ignore
      }
      const resolved = resolveRoomInput(target, {
        discoveredRooms,
        clientIp,
      });
      if (!resolved.details) {
        setError(resolved.message);
        setStatus("error");
        return;
      }
      details = resolved.details;
    } else {
      details = target;
    }

    const playerName = name.trim() || "لاعب";
    closingRoomRef.current = false;
    clearJoinTimeout();
    setSecureRoom(false);
    setRoomQrData(null);
    if (!nativeSupported) {
      const message = "الانضمام إلى غرفة يحتاج نسخة أصلية على هاتف Android أو iPhone.";
      setError(message);
      setStatus("error");
      void recordDiagnostic({ kind: "network", message });
      return;
    }
    setError(null);
    setStatus("joining");
    setRole("client");
    setRoomJoinCode(null);
    partnerChoicesRef.current.clear();
    setPartnerChoiceState("random");
    setRoomDetails(details);
    roomRef.current = details;
    clientRef.current?.disconnect();
    clientRef.current = null;
    let timedOut = false;
    try {
      let client: LocalRoomClient;
      let rejectedByHost = false;
      client = new LocalRoomClient({
        onConnect: () => {
          const creds = sessionCredentialsRef.current;
          client.send({
            type: "hello",
            version: PROTOCOL_VERSION,
            protocol: PROTOCOL_VERSION,
            roomId: details.roomId,
            key: details.key,
            name: playerName,
            reconnectToken: creds?.reconnectToken,
          });
        },
        onClose: () => {
          clearJoinTimeout();
          if (!closingRoomRef.current && !rejectedByHost && !timedOut) {
            const message = "انقطع الاتصال بمضيف الغرفة.";
            setStatus("error");
            setError(message);
            void recordDiagnostic({ kind: "network", message });
          }
        },
        onError: (message) => {
          clearJoinTimeout();
          if (timedOut) return;
          const error = `تعذر الاتصال بالمضيف: ${message}`;
          setStatus("error");
          setError(error);
          void recordDiagnostic({ kind: "network", message: error });
        },
        onMessage: (rawMessage) => {
          const message = normalizeServerMessage(rawMessage) ?? (rawMessage as any);
          const chat = parseRoomChatPayload(message);
          if (chat && chat.speakerSeat !== undefined) {
            // فلتر الإشراف على الضيف قبل العرض (الدفعة 3).
            const filtered = filterBlockedChatWords(chat.text, chatModerationRef.current.blockedWords);
            if (!filtered.allowed) return;
            publishChatMessage(chat.speakerSeat, filtered.sanitized, chat.emoji);
            return;
          }
          if (message.type === "error" && typeof message.message === "string") {
            clearJoinTimeout();
            rejectedByHost = true;
            setStatus("error");
            setError(message.message);
            void recordDiagnostic({ kind: "network", message: message.message });
            return;
          }
          if (message.type === "welcome" && typeof message.seat === "number" && SEATS.includes(message.seat as Seat)) {
            clearJoinTimeout();
            setLocalSeat(message.seat as Seat);
            if (message.reconnectToken) {
              sessionCredentialsRef.current = {
                playerId: message.playerId ?? `player-${message.seat}`,
                reconnectToken: message.reconnectToken,
                seat: message.seat as Seat,
              };
            }
            setStatus("ready");
            return;
          }
          if ((message.type === "room_state" || message.type === "lobby") && Array.isArray(message.members)) {
            const parsedMembers = message.members.filter(isRoomMember);
            setMemberList(parsedMembers);
            if (canStartFlexibleRoom(parsedMembers)) setStatus("ready");
            return;
          }
          if ((message.type === "game_state" || message.type === "state") && isMatchState(message.state)) {
            game.applyNetworkState(message.state);
            setStatus("playing");
          }
        },
      });
      clientRef.current = client;
      joinTimeoutRef.current = setTimeout(() => {
        timedOut = true;
        client.disconnect();
        if (clientRef.current === client) clientRef.current = null;
        setStatus("error");
        const message = "انتهت مهلة الاتصال. تأكد من بقاء جهاز المضيف مفتوحًا وأن الأجهزة على الشبكة المحلية نفسها، ثم حاول مجددًا.";
        setError(message);
        void recordDiagnostic({ kind: "network", message });
        clearJoinTimeout();
      }, LOCAL_ROOM_JOIN_TIMEOUT_MS);
      await client.connect(details.host, details.port);
      clientRef.current = client;
    } catch (cause) {
      clearJoinTimeout();
      if (!timedOut) {
        const message = cause instanceof Error ? cause.message : "تعذر الانضمام إلى الغرفة.";
        setStatus("error");
        setError(message);
        void recordDiagnostic({ kind: "network", message, stack: cause instanceof Error ? cause.stack : undefined });
      }
      clientRef.current?.disconnect();
      clientRef.current = null;
    }
  }, [clearJoinTimeout, game, nativeSupported, publishChatMessage, setMemberList]);

  const joinWssRoomDescriptor = useCallback(async (descriptor: RoomDescriptor, name: string) => {
    closingRoomRef.current = false;
    setError(null);
    setStatus("joining");
    setRoomJoinCode(null);
    try {
      const session = configureSecureRoom(descriptor, "guest", name.trim() || "لاعب");
      await session.connect();
    } catch (cause) {
      closeSecureRoom();
      const message = cause instanceof Error ? cause.message : "تعذر الانضمام إلى غرفة WSS.";
      setError(message);
      setStatus("error");
      void recordDiagnostic({ kind: "network", message });
    }
  }, [closeSecureRoom, configureSecureRoom]);

  const joinWssRoom = useCallback(async (descriptorValue: string, name: string) => {
    if (isShortCode(descriptorValue)) {
      const resolved = await resolveShortCode(getApiBaseUrl(), "lan", descriptorValue);
      if (!resolved) {
        setError("الرمز غير صحيح أو انتهت الغرفة.");
        setStatus("error");
        return;
      }
      await joinWssRoomDescriptor(resolved, name);
      return;
    }
    try {
      await joinWssRoomDescriptor(resolveWssDescriptor(descriptorValue), name);
    } catch {
      setError("رمز الدعوة غير صالح.");
      setStatus("error");
    }
  }, [joinWssRoomDescriptor]);

  const broadcastGameState = useCallback(() => {
    if (role !== "host" || !hostRef.current || game.state.phase === "home") return;
    socketToSeatRef.current.forEach((seat, socket) => {
      const viewerState = stateForViewer(game.state, seat);
      hostRef.current?.send(socket, {
        type: "game_state",
        sequence: game.state.sequence,
        state: viewerState,
      });
      hostRef.current?.send(socket, {
        type: "state",
        state: viewerState,
      });
    });
    setStatus("playing");
  }, [game.state, role]);

  useEffect(() => {
    broadcastGameState();
  }, [broadcastGameState]);

  const sendIntent = useCallback((message: LocalRoomSocketMessage) => {
    const secureSession = secureSessionRef.current;
    if (secureSession) {
      if (message.type === "intent") secureSession.sendIntent(typeof message.requestId === "string" ? message.requestId : randomToken(8), message.intent);
      return;
    }
    try {
      clientRef.current?.send(message);
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : "تعذر إرسال الأمر إلى المضيف.";
      setError(error);
      void recordDiagnostic({ kind: "network", message: error, stack: cause instanceof Error ? cause.stack : undefined });
    }
  }, []);

  const sendChat = useCallback((text: string, emoji: string): boolean => {
    // بوابة الإدارة قبل أي إرسال: موقوفة إداريًا تعني لا رسالة تغادر.
    if (!roomChatEnabledRef.current) return false;
    // فلتر الإشراف قبل أي إرسال (الدفعة 3): رسالة مرفوضة لا تغادر الجهاز.
    const filtered = filterBlockedChatWords(text, chatModerationRef.current.blockedWords);
    if (!filtered.allowed) return false;
    const cleanText = filtered.sanitized;
    if (!cleanText) return false;
    const chat = parseRoomChatPayload({ type: "chat", text: cleanText, emoji });
    if (!chat) return false;
    const secureSession = secureSessionRef.current;
    if (secureSession) return secureSession.sendChat(chat.text, chat.emoji);
    // مسار LAN القديم: محدد السرعة هنا على المرسِل المحلي (المضيف
    // يكبح الضيوف عند الاستقبال؛ والجلسة الآمنة لها محددها الخاص).
    if (!getLegacyChatLimiter().allow("local").ok) return false;
    if (role === "host") {
      const host = hostRef.current;
      if (!host) return false;
      socketToSeatRef.current.forEach((viewerSeat, targetSocket) => {
        host.send(targetSocket, { type: "chat", speakerSeat: rotateSeat(0, viewerSeat), text: chat.text, emoji: chat.emoji });
      });
      return true;
    }
    try {
      clientRef.current?.send(chat);
      return Boolean(clientRef.current);
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : "تعذر إرسال الإيموجي إلى المضيف.";
      setError(error);
      void recordDiagnostic({ kind: "network", message: error, stack: cause instanceof Error ? cause.stack : undefined });
      return false;
    }
  }, [getLegacyChatLimiter, role]);

  /**
   * طرد لاعب بشري من الغرفة (المضيف فقط): في الجلسة الآمنة (WSS) يُفوَّض
   * للجلسة (إشعار kicked + تحويل المقعد لبوت)؛ وفي LAN القديم يُغلق
   * مقبس الضيف برسالة واضحة وتُحذف جلسة إعادة اتصاله حتى لا يعود
   * بنفس الرمز، ثم يُحوَّل المقعد إلى بوت (في الردهة) أو يُعلَّم
   * منقطعًا (أثناء المباراة) كما يفعل الانقطاع العادي.
   */
  const kickPlayer = useCallback((seat: Seat): boolean => {
    if (role !== "host") return false;
    const secureSession = secureSessionRef.current;
    if (secureSession) return secureSession.kickSeat(seat);
    const member = membersRef.current.find((item) => item.seat === seat);
    if (!member || member.isVirtual) return false;
    for (const [socket, socketSeat] of socketToSeatRef.current.entries()) {
      if (socketSeat !== seat) continue;
      socketToSeatRef.current.delete(socket);
      try {
        hostRef.current?.send(socket, { type: "error", code: "KICKED", message: "أخرجك مضيف الغرفة." });
      } catch {
        // التجاهل آمن: المقبس يُغلق على أي حال أدناه.
      }
      try {
        socket.destroy();
      } catch {
        // التجاهل آمن: المقبس مغلق أو ميت أصلًا.
      }
    }
    playerSessionsRef.current.delete(seat);
    setMemberList(membersRef.current.map((item) => item.seat === seat
      ? (game.state.phase === "home" ? virtualMember(seat, item.personaId) : { ...item, connected: false })
      : item));
    broadcastLobby();
    return true;
  }, [role, broadcastLobby, game.state.phase, setMemberList]);

  const setVirtualPersona = useCallback((seat: Seat, personaId: AiPersonaId) => {
    if (game.state.phase !== "home") return;
    const secureSession = secureSessionRef.current;
    if (secureSession) {
      if (secureSession.role === "host") secureSession.setVirtualPersona(seat, personaId);
      else if (seat === partnerSeat(secureSession.localPlayerSeat)) secureSession.sendIntent(randomToken(8), { type: "virtualPersona", personaId });
      return;
    }
    if (role === "host") {
      const selected = membersRef.current.find((member) => member.seat === seat);
      if (!selected?.isVirtual) return;
      setMemberList(membersRef.current.map((member) => member.seat === seat ? virtualMember(seat, personaId) : member));
      broadcastLobby();
      return;
    }
    if (role === "client" && seat === partnerSeat(localSeat)) {
      sendIntent({
        type: "intent",
        requestId: randomToken(8),
        intent: { type: "virtualPersona", personaId },
      });
    }
  }, [broadcastLobby, game.state.phase, localSeat, role, sendIntent, setMemberList]);

  /**
   * مفتاح الشريك لهذا الجهاز: تفعيله يثبّت الشريك المخصص النشط (من
   * الإعدادات) زميلًا للاعب لحظة البدء، وإيقافه يعيد البوت العشوائي.
   * الاختيار محلي للجهاز — الضيف يرسله intent، والمضيف يخزّنه مباشرة.
   */
  const setPartnerChoice = useCallback((useCustom: boolean) => {
    if (game.state.phase !== "home") return;
    const partner = useCustom ? getCustomPersona(effectiveActivePartnerId) : undefined;
    const payload = partner
      ? { type: "partnerChoice" as const, useCustom: true, partnerId: partner.id, name: partner.name, genome: partner.genome }
      : { type: "partnerChoice" as const, useCustom: false };
    const secureSession = secureSessionRef.current;
    if (secureSession) {
      if (secureSession.role === "host") secureSession.setPartnerChoice(secureSession.localPlayerSeat, payload);
      else secureSession.sendIntent(randomToken(8), payload);
      setPartnerChoiceState(partner ? "custom" : "random");
      return;
    }
    if (role === "host") {
      const previous = partnerChoicesRef.current.get(localSeat);
      if (previous) unregisterNetworkCustomPartner(previous.personaId);
      const assigned = registerNetworkCustomPartner(localSeat, payload);
      if (assigned) partnerChoicesRef.current.set(localSeat, assigned);
      else partnerChoicesRef.current.delete(localSeat);
      setPartnerChoiceState(assigned ? "custom" : "random");
      return;
    }
    if (role === "client") {
      sendIntent({ type: "intent", requestId: randomToken(8), intent: payload });
      setPartnerChoiceState(partner ? "custom" : "random");
    }
  }, [effectiveActivePartnerId, game.state.phase, localSeat, role, sendIntent]);

  const virtualTurn = useMemo(() => {
    if (role !== "host" || game.state.matchMode !== "localRoom" || game.state.phase === "home") return null;
    const players = game.state.players;
    if (game.state.phase === "bidding") {
      const seat = game.state.bidding.currentPlayer;
      return players[seat] && !players[seat].isHuman ? { kind: "bid" as const, seat } : null;
    }
    if (game.state.phase === "trump" && game.state.bidding.highestBidder !== null) {
      const seat = game.state.bidding.highestBidder;
      return players[seat] && !players[seat].isHuman ? { kind: "trump" as const, seat } : null;
    }
    if (game.state.phase === "playing") {
      const lastPlayer = game.state.trick.plays.at(-1)?.playerId;
      const seat = lastPlayer === undefined ? game.state.trick.leaderId : ((lastPlayer + 1) % 4) as Seat;
      return players[seat] && !players[seat].isHuman ? { kind: "card" as const, seat } : null;
    }
    return null;
  }, [game.state, role]);

  useEffect(() => {
    if (!virtualTurn) return;
    let cancelled = false;
    const bundlePromise = loadMatchAiBundle();
    const delay = aiTurnDelayMs(virtualTurn.kind === "card" ? "play" : "bid", game.settings.aiLevel, game.settings.animationSpeed);
    const timeout = setTimeout(() => {
      void bundlePromise.then(({ chooseAiBid, chooseAiCard, chooseAiTrumpOrSun }) => {
        if (cancelled) return;
        const player = game.state.players[virtualTurn.seat];
        const secureSession = secureSessionRef.current;
        if (virtualTurn.kind === "bid") {
          const bid = chooseAiBid(player.hand, game.state.bidding.highestBid, game.settings.aiLevel, game.settings.aiStyle, player.personaId, {
            seat: virtualTurn.seat,
            highestBidder: game.state.bidding.highestBidder,
            scores: game.state.scores,
            targetScore: game.state.targetScore,
          });
          if (secureSession) secureSession.sendIntent(randomToken(8), { type: "bid", bid });
          else game.submitNetworkBid(virtualTurn.seat, bid);
          return;
        }
        if (virtualTurn.kind === "trump") {
          const suit = chooseAiTrumpOrSun(player.hand, game.settings.aiLevel, game.settings.aiStyle, player.personaId, {
            allowSun: resolveMajlisRules(game.state).allowSun,
          });
          if (secureSession) secureSession.sendIntent(randomToken(8), { type: "trump", suit });
          else game.selectNetworkTrump(virtualTurn.seat, suit);
          return;
        }
        const card = chooseAiCard(game.state, virtualTurn.seat as 1 | 2 | 3, game.settings.aiLevel, game.settings.aiStyle, player.personaId);
        if (secureSession) secureSession.sendIntent(randomToken(8), { type: "playCard", cardId: card.id });
        else game.playNetworkCard(virtualTurn.seat, card.id);
      });
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [game, virtualTurn]);

  const startRoomMatch = useCallback(() => {
    if (role !== "host") return;
    const secureSession = secureSessionRef.current;
    if (secureSession) {
      if (!canStartFlexibleRoom(membersRef.current)) {
        setError("يلزم اتصال لاعبين بشريين على الأقل قبل بدء المباراة.");
        return;
      }
      setError(null);
      secureSession.startMatch();
      return;
    }
    if (!canStartFlexibleRoom(membersRef.current)) {
      setError("يلزم اتصال لاعبين بشريين على الأقل قبل بدء المباراة.");
      return;
    }
    setError(null);
    // التوزيع النهائي لحظة البدء: الشركاء المخصصون المثبّتون + عشوائية مميزة للبقية.
    const customs = new Map<Seat, CustomBotAssignment>();
    partnerChoicesRef.current.forEach((assigned, seat) => {
      const member = membersRef.current.find((item) => item.seat === seat);
      if (member && !member.isVirtual) customs.set(seat, assigned);
    });
    setMemberList(assignBotPersonas(membersRef.current, customs));
    broadcastLobby();
    game.startNetworkMatch(toNetworkPlayerConfig(membersRef.current));
    // Ensure the initial state is broadcast promptly after React commits the update
    setTimeout(() => {
      if (hostRef.current && game.state.phase !== "home") {
        socketToSeatRef.current.forEach((seat, socket) => {
          const viewerState = stateForViewer(game.state, seat);
          hostRef.current?.send(socket, { type: "game_state", sequence: game.state.sequence, state: viewerState });
          hostRef.current?.send(socket, { type: "state", state: viewerState });
        });
        setStatus("playing");
      }
    }, 50);
  }, [game, role]);

  const leaveRoom = useCallback(async () => {
    closingRoomRef.current = true;
    closeSecureRoom();
    clearJoinTimeout();
    partnerChoicesRef.current.forEach((assigned) => unregisterNetworkCustomPartner(assigned.personaId));
    partnerChoicesRef.current.clear();
    setPartnerChoiceState("random");
    stopDiscoveringRef.current?.();
    stopDiscoveringRef.current = null;
    stopPublishingRef.current?.();
    stopPublishingRef.current = null;
    clientRef.current?.disconnect();
    clientRef.current = null;
    await hostRef.current?.stop();
    hostRef.current = null;
    socketToSeatRef.current.clear();
    playerSessionsRef.current.clear();
    sessionCredentialsRef.current = null;
    roomRef.current = null;
    setRole(null);
    setStatus("idle");
    setMembers([]);
    setRoomDetails(null);
    setRoomQrData(null);
    setLatestChatMessage(null);
    setError(null);
    setDiscoveredRooms([]);
  }, [clearJoinTimeout, closeSecureRoom]);

  const discoverRooms = useCallback(() => {
    if (!nativeSupported) return;
    stopDiscoveringRef.current?.();
    setDiscoveredRooms([]);
    stopDiscoveringRef.current = discoverLocalRooms((room) => {
      setDiscoveredRooms((current) => current.some((item) => item.roomId === room.roomId && item.host === room.host) ? current : [...current, room]);
    });
  }, [nativeSupported]);

  const stopDiscovering = useCallback(() => {
    stopDiscoveringRef.current?.();
    stopDiscoveringRef.current = null;
  }, []);

  const requestBid = useCallback((bid: number | null) => {
    appendPlayStyleDecision({ kind: "bid", bid, timestamp: Date.now() });
    const secureSession = secureSessionRef.current;
    if (secureSession) {
      secureSession.sendIntent(randomToken(8), { type: "bid", bid });
      return;
    }
    if (role === "host") game.submitNetworkBid(0, bid);
    else sendIntent({ type: "intent", requestId: randomToken(8), intent: { type: "bid", bid } });
  }, [game, role, sendIntent]);

  const requestTrump = useCallback((suit: Suit | null) => {
    if (suit !== null) {
      appendPlayStyleDecision({ kind: "trump", suit, timestamp: Date.now() });
    }
    const secureSession = secureSessionRef.current;
    if (secureSession) {
      secureSession.sendIntent(randomToken(8), { type: "trump", suit });
      return;
    }
    if (role === "host") game.selectNetworkTrump(0, suit);
    else sendIntent({ type: "intent", requestId: randomToken(8), intent: { type: "trump", suit } });
  }, [game, role, sendIntent]);

  const requestCard = useCallback((cardId: string) => {
    const player = game.state.players.find((entry) => entry.id === localSeat);
    const playedCard = player?.hand.find((card) => card.id === cardId);
    if (player?.isHuman && playedCard) appendPlayStyleDecision(analyzeHumanDecision(playedCard, game.state, player.hand, player.id));
    const secureSession = secureSessionRef.current;
    if (secureSession) {
      secureSession.sendIntent(randomToken(8), { type: "playCard", cardId });
      return;
    }
    if (role === "host") game.playNetworkCard(0, cardId);
    else sendIntent({ type: "intent", requestId: randomToken(8), intent: { type: "playCard", cardId } });
  }, [game, localSeat, role, sendIntent]);

  const requestNextTrick = useCallback(() => {
    const secureSession = secureSessionRef.current;
    if (secureSession) {
      secureSession.sendIntent(randomToken(8), { type: "nextTrick" });
      return;
    }
    if (role === "host") game.nextNetworkTrick();
  }, [game, role]);

  const requestNextRound = useCallback(() => {
    const secureSession = secureSessionRef.current;
    if (secureSession) {
      secureSession.sendIntent(randomToken(8), { type: "nextRound" });
      return;
    }
    if (role === "host") game.nextNetworkRound();
  }, [game, role]);

  useEffect(() => () => {
    clearJoinTimeout();
    stopDiscoveringRef.current?.();
    stopPublishingRef.current?.();
    clientRef.current?.disconnect();
    closeSecureRoom();
    void hostRef.current?.stop();
  }, [clearJoinTimeout, closeSecureRoom]);

  const value = useMemo<LocalRoomContextValue>(() => ({
    status,
    role,
    members,
    localSeat,
    roomDetails,
    roomQrData: secureRoom ? roomQrData : roomDetails ? roomDetailsToQrData(roomDetails) : null,
    secureRoom,
    error,
    discoveredRooms,
    nativeSupported,
    createRoom,
    createWssRoom,
    joinRoom,
    joinWssRoom,
    joinWssRoomDescriptor,
    roomJoinCode,
    startRoomMatch,
    setVirtualPersona,
    partnerChoice,
    customPartnerName,
    setPartnerChoice,
    leaveRoom,
    discoverRooms,
    stopDiscovering,
    requestBid,
    requestTrump,
    requestCard,
    requestNextTrick,
    requestNextRound,
    latestChatMessage,
    sendChat,
    kickPlayer,
  }), [createRoom, createWssRoom, customPartnerName, discoverRooms, discoveredRooms, error, joinRoom, joinWssRoom, joinWssRoomDescriptor, kickPlayer, latestChatMessage, leaveRoom, localSeat, members, nativeSupported, partnerChoice, requestBid, requestCard, requestNextRound, requestNextTrick, requestTrump, role, roomDetails, roomJoinCode, roomQrData, secureRoom, sendChat, setPartnerChoice, setVirtualPersona, startRoomMatch, status, stopDiscovering]);

  return <LocalRoomContext.Provider value={value}>{children}</LocalRoomContext.Provider>;
}

function isRoomMember(value: unknown): value is RoomMember {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.name === "string" && typeof candidate.connected === "boolean" && typeof candidate.isVirtual === "boolean" && typeof candidate.seat === "number" && SEATS.includes(candidate.seat as Seat);
}

function isMatchState(value: unknown): value is MatchState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.phase === "string" && Array.isArray(candidate.players) && candidate.players.length === 4;
}

export function useLocalRoom() {
  const context = useContext(LocalRoomContext);
  if (!context) throw new Error("يجب استخدام useLocalRoom داخل LocalRoomProvider");
  return context;
}
