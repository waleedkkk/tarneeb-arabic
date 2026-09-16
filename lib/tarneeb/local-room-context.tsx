import * as Network from "expo-network";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type Socket from "react-native-tcp-socket/lib/types/Socket";

import { useGame } from "./game-context";
import { recordDiagnostic } from "./diagnostics";
import { chooseAiBid, chooseAiCard, chooseAiTrump } from "./ai";
import { LOCAL_ROOM_JOIN_TIMEOUT_MS, checkRoomCredentials, generateNumericRoomCode, resolveRoomInput, roomDetailsToQrData, stateForViewer, type RoomConnectionDetails } from "./local-room-utils";
import { canStartFlexibleRoom, createFlexibleLobby, LOCAL_ROOM_SEATS, partnerSeat, toNetworkPlayerConfig, virtualMember } from "./local-room-plan";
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
import type { AiPersonaId, LocalRoomMember, MatchState, PlayerSession, Seat, Suit } from "./types";
import {
  normalizeClientMessage,
  normalizeServerMessage,
  PROTOCOL_VERSION,
} from "./network-protocol";

const SEATS = LOCAL_ROOM_SEATS;

export type LocalRoomStatus = "idle" | "hosting" | "joining" | "ready" | "playing" | "error";
export type LocalRoomRole = "host" | "client" | null;

export type RoomMember = LocalRoomMember;

interface LocalRoomContextValue {
  status: LocalRoomStatus;
  role: LocalRoomRole;
  members: RoomMember[];
  localSeat: Seat;
  roomDetails: RoomConnectionDetails | null;
  roomQrData: string | null;
  error: string | null;
  discoveredRooms: DiscoveredLocalRoom[];
  nativeSupported: boolean;
  createRoom: (name: string) => Promise<void>;
  joinRoom: (details: RoomConnectionDetails | string, name: string) => Promise<void>;
  startRoomMatch: () => void;
  setVirtualPersona: (seat: Seat, personaId: AiPersonaId) => void;
  leaveRoom: () => Promise<void>;
  discoverRooms: () => void;
  stopDiscovering: () => void;
  requestBid: (bid: number | null) => void;
  requestTrump: (suit: Suit) => void;
  requestCard: (cardId: string) => void;
  requestNextTrick: () => void;
  requestNextRound: () => void;
}

const LocalRoomContext = createContext<LocalRoomContextValue | null>(null);

function randomToken(length: number) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

export function LocalRoomProvider({ children }: { children: React.ReactNode }) {
  const game = useGame();
  const [status, setStatus] = useState<LocalRoomStatus>("idle");
  const [role, setRole] = useState<LocalRoomRole>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [localSeat, setLocalSeat] = useState<Seat>(0);
  const [roomDetails, setRoomDetails] = useState<RoomConnectionDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [discoveredRooms, setDiscoveredRooms] = useState<DiscoveredLocalRoom[]>([]);
  const hostRef = useRef<LocalRoomHost | null>(null);
  const clientRef = useRef<LocalRoomClient | null>(null);
  const stopPublishingRef = useRef<(() => void) | null>(null);
  const stopDiscoveringRef = useRef<(() => void) | null>(null);
  const playerSessionsRef = useRef(new Map<Seat, PlayerSession>());
  const socketToSeatRef = useRef(new Map<Socket, Seat>());
  const sessionCredentialsRef = useRef<{ playerId: string; reconnectToken: string; seat: Seat } | null>(null);
  const membersRef = useRef<RoomMember[]>([]);
  const roomRef = useRef<RoomConnectionDetails | null>(null);
  const hostNameRef = useRef("");
  const closingRoomRef = useRef(false);
  const joinTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    let suitVal: Suit | null = null;
    let cardIdVal: string | null = null;
    let personaIdVal: AiPersonaId | null = null;

    if (message.type === "intent") {
      if (typeof message.intent === "object" && message.intent !== null) {
        const intentObj = message.intent as Record<string, unknown>;
        intentKind = String(intentObj.type);
        if (intentKind === "bid") bidVal = (intentObj.bid as number | null) ?? null;
        if (intentKind === "trump") suitVal = intentObj.suit as Suit;
        if (intentKind === "playCard" || intentKind === "card") cardIdVal = intentObj.cardId as string;
        if (intentKind === "virtualPersona") personaIdVal = intentObj.personaId as AiPersonaId;
      } else if (typeof message.intent === "string") {
        intentKind = message.intent;
        if (intentKind === "bid") bidVal = (message.bid as number | null) ?? null;
        if (intentKind === "trump") suitVal = message.suit as Suit;
        if (intentKind === "card" || intentKind === "playCard") cardIdVal = message.cardId as string;
        if (intentKind === "virtualPersona") personaIdVal = message.personaId as AiPersonaId;
      }
    }

    if (intentKind === "bid" && (typeof bidVal === "number" || bidVal === null)) {
      game.submitNetworkBid(seat, bidVal);
    }
    if (intentKind === "trump" && suitVal && ["spades", "hearts", "diamonds", "clubs"].includes(suitVal)) {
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
  }, [broadcastLobby, dispatchHostIntent, game.state.phase, game.state.sequence, nativeSupported, setMemberList, updateHostMembersForDisconnect]);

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
  }, [clearJoinTimeout, game, nativeSupported, setMemberList]);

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
    try {
      clientRef.current?.send(message);
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : "تعذر إرسال الأمر إلى المضيف.";
      setError(error);
      void recordDiagnostic({ kind: "network", message: error, stack: cause instanceof Error ? cause.stack : undefined });
    }
  }, []);

  const setVirtualPersona = useCallback((seat: Seat, personaId: AiPersonaId) => {
    if (game.state.phase !== "home") return;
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
    const delay = (virtualTurn.kind === "card" ? 650 : 820) * (game.settings.animationSpeed === "هادئة" ? 1.24 : game.settings.animationSpeed === "سريعة" ? 0.74 : 1);
    const timeout = setTimeout(() => {
      const player = game.state.players[virtualTurn.seat];
      if (virtualTurn.kind === "bid") {
        game.submitNetworkBid(virtualTurn.seat, chooseAiBid(player.hand, game.state.bidding.highestBid, game.settings.aiLevel, game.settings.aiStyle, player.personaId));
        return;
      }
      if (virtualTurn.kind === "trump") {
        game.selectNetworkTrump(virtualTurn.seat, chooseAiTrump(player.hand, game.settings.aiLevel, game.settings.aiStyle, player.personaId));
        return;
      }
      const card = chooseAiCard(game.state, virtualTurn.seat as 1 | 2 | 3, game.settings.aiLevel, game.settings.aiStyle, player.personaId);
      game.playNetworkCard(virtualTurn.seat, card.id);
    }, delay);
    return () => clearTimeout(timeout);
  }, [game, virtualTurn]);

  const startRoomMatch = useCallback(() => {
    if (role !== "host") return;
    if (!canStartFlexibleRoom(membersRef.current)) {
      setError("يلزم اتصال لاعبين بشريين على الأقل قبل بدء المباراة.");
      return;
    }
    setError(null);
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
    clearJoinTimeout();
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
    setError(null);
    setDiscoveredRooms([]);
  }, [clearJoinTimeout]);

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
    if (role === "host") game.submitNetworkBid(0, bid);
    else sendIntent({ type: "intent", requestId: randomToken(8), intent: { type: "bid", bid } });
  }, [game, role, sendIntent]);

  const requestTrump = useCallback((suit: Suit) => {
    if (role === "host") game.selectNetworkTrump(0, suit);
    else sendIntent({ type: "intent", requestId: randomToken(8), intent: { type: "trump", suit } });
  }, [game, role, sendIntent]);

  const requestCard = useCallback((cardId: string) => {
    if (role === "host") game.playNetworkCard(0, cardId);
    else sendIntent({ type: "intent", requestId: randomToken(8), intent: { type: "playCard", cardId } });
  }, [game, role, sendIntent]);

  const requestNextTrick = useCallback(() => {
    if (role === "host") game.nextNetworkTrick();
  }, [game, role]);

  const requestNextRound = useCallback(() => {
    if (role === "host") game.nextNetworkRound();
  }, [game, role]);

  useEffect(() => () => {
    clearJoinTimeout();
    stopDiscoveringRef.current?.();
    stopPublishingRef.current?.();
    clientRef.current?.disconnect();
    void hostRef.current?.stop();
  }, [clearJoinTimeout]);

  const value = useMemo<LocalRoomContextValue>(() => ({
    status,
    role,
    members,
    localSeat,
    roomDetails,
    roomQrData: roomDetails ? roomDetailsToQrData(roomDetails) : null,
    error,
    discoveredRooms,
    nativeSupported,
    createRoom,
    joinRoom,
    startRoomMatch,
    setVirtualPersona,
    leaveRoom,
    discoverRooms,
    stopDiscovering,
    requestBid,
    requestTrump,
    requestCard,
    requestNextTrick,
    requestNextRound,
  }), [createRoom, discoverRooms, discoveredRooms, error, nativeSupported, joinRoom, leaveRoom, localSeat, members, requestBid, requestCard, requestNextRound, requestNextTrick, requestTrump, role, roomDetails, setVirtualPersona, startRoomMatch, status, stopDiscovering]);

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
