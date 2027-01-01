import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { z } from "zod";
import { getApiBaseUrl } from "../../constants/oauth";
import { getSessionToken } from "../_core/auth";
import { hasCompletePlayerSeats } from "./engine";
import {
  MatchStateSchema,
  PROTOCOL_VERSION,
  SeatSchema,
  normalizeServerMessage,
  type OnlineRoomMember,
  type ServerMessage,
} from "./network-protocol";
import type { MatchState, Seat, Suit } from "./types";
import { recordRecentPlaymatesFromRoom } from "./recent-playmates";

export const GUEST_TOKEN_STORAGE_KEY = "tarneeb_lobby_guest_token_v1";
const GUEST_PLAYER_STORAGE_KEY = "tarneeb_lobby_guest_player_v1";
const LOBBY_WS_PATH = "/ws/lobby";
const DEFAULT_GAME_WS_PATH = "/ws";
const MAX_CHAT_MESSAGES = 100;
const MAX_RECONNECT_ATTEMPTS = 5;
const RECONNECT_BASE_DELAY_MS = 1_200;
const FATAL_WS_CLOSE_CODES = new Set<number>([1008, 4000, 4001]);
const TERMINAL_ROOM_ERROR_CODES = new Set<string>([
  "ROOM_CLOSED",
  "ROOM_NOT_FOUND",
  "SESSION_NOT_FOUND",
  "PLAYER_NOT_FOUND",
  "RECONNECT_FAILED",
  "KICKED",
]);

export type LobbyConnectionState = "idle" | "connecting" | "open" | "reconnecting" | "closed" | "error";

export interface PublicLobbySeat {
  seat: Seat;
  seatState: "occupied" | "open" | "reserved";
  connected: boolean;
  name?: string;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
}

export interface PublicLobbyRoomSummary {
  roomId: string;
  title: string;
  targetScore: 31 | 41 | 61;
  status: "open" | "in_game";
  occupiedCount: number;
  round: number;
  scores: [number, number];
  seats: PublicLobbySeat[];
  createdAt: number;
  joinable: boolean;
}

export interface PublicLobbyPlayer {
  id: string;
  name: string;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
  status: "available";
}

export interface OnlineLobbySnapshot {
  rooms: PublicLobbyRoomSummary[];
  availablePlayers: PublicLobbyPlayer[];
  onlineCount: number;
  timestamp: number;
}

export interface GuestPlayerIdentity {
  id: string;
  name: string;
  avatarKey?: string;
  issuedAt: number;
}

export interface OnlineRoomChatMessage {
  id: string;
  seat: Seat;
  senderName: string;
  text?: string;
  emoteId?: string;
  timestamp: number;
}

export interface OnlineRoomStateSnapshot {
  roomId: string;
  joinCode?: string;
  roomKey?: string;
  title?: string;
  visibility?: "public" | "private";
  targetScore?: 31 | 41 | 61;
  status?: "waiting" | "in_game" | "finished";
  hostSeat: Seat | null;
  autoStartAt: number | null;
  members: OnlineRoomMember[];
  canStart: boolean;
  rematchVotes?: Seat[];
}

export interface IncomingLobbyInvite {
  inviteId: string;
  roomId: string;
  joinCode: string;
  roomTitle: string;
  targetScore: 31 | 41 | 61;
  fromPlayerId: string;
  fromName: string;
  expiresAt?: number;
}

export interface LobbyInviteResponse {
  inviteId?: string;
  targetPlayerId: string;
  roomId: string;
  accepted: boolean;
  name?: string;
  seat?: Seat;
  message?: string;
  reason?: string;
}

export interface LobbyInviteTicket {
  inviteId: string;
  roomId: string;
  joinKey: string;
}

export interface LobbyInviteError {
  code: string;
  message: string;
  targetPlayerId?: string;
  roomId?: string;
  retryAfterMs?: number;
  inviteId?: string;
  timestamp: number;
}

export interface CreateOnlineRoomInput {
  title?: string;
  visibility?: "public" | "private";
  targetScore?: 31 | 41 | 61;
  name?: string;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  profileTitle?: string;
}

export interface OnlineRoomJoinResult {
  ok: boolean;
  roomId?: string;
  joinCode?: string;
  requiresKey?: boolean;
  error?: string;
}

export interface LobbySocketLike {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event?: { code?: number; reason?: string }) => void) | null;
}

// ── Zod schemas for /ws/lobby wire payloads ─────────────────────────────────

const TargetScoreSchema = z.union([z.literal(31), z.literal(41), z.literal(61)]);

const PublicLobbySeatSchema = z.object({
  seat: SeatSchema,
  seatState: z.enum(["occupied", "open", "reserved"]),
  connected: z.boolean(),
  name: z.string().optional(),
  avatarKey: z.string().optional(),
  gender: z.enum(["male", "female"]).optional(),
  level: z.number().int().nonnegative().optional(),
  title: z.string().optional(),
});

const PublicLobbyRoomSummarySchema = z.object({
  roomId: z.string().min(1),
  title: z.string(),
  targetScore: TargetScoreSchema,
  status: z.enum(["open", "in_game"]),
  occupiedCount: z.number().int().min(0).max(4),
  round: z.number().int().nonnegative(),
  scores: z.tuple([z.number(), z.number()]),
  seats: z.array(PublicLobbySeatSchema).max(4),
  createdAt: z.number(),
  joinable: z.boolean(),
});

const PublicLobbyPlayerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  avatarKey: z.string().optional(),
  gender: z.enum(["male", "female"]).optional(),
  level: z.number().int().nonnegative().optional(),
  title: z.string().optional(),
  status: z.literal("available"),
});

const LobbySnapshotMessageSchema = z.object({
  type: z.literal("lobby_snapshot"),
  rooms: z.array(PublicLobbyRoomSummarySchema),
  availablePlayers: z.array(PublicLobbyPlayerSchema),
  onlineCount: z.number().int().nonnegative(),
  timestamp: z.number(),
});

const InviteReceivedMessageSchema = z.object({
  type: z.literal("invite_received"),
  inviteId: z.string().min(1).optional(),
  roomId: z.string().min(1),
  joinCode: z.string().min(1),
  roomTitle: z.string(),
  targetScore: TargetScoreSchema,
  fromPlayerId: z.string().min(1),
  fromName: z.string(),
  expiresAt: z.number().optional(),
});

const InviteResponseMessageSchema = z.object({
  type: z.literal("invite_response"),
  inviteId: z.string().min(1).optional(),
  targetPlayerId: z.string().min(1),
  roomId: z.string().min(1),
  accepted: z.boolean(),
  name: z.string().optional(),
  seat: SeatSchema.optional(),
  message: z.string().optional(),
  reason: z.string().optional(),
});

const InviteTicketMessageSchema = z.object({
  type: z.literal("invite_ticket"),
  inviteId: z.string().min(1),
  roomId: z.string().min(1),
  joinKey: z.string().min(1),
});

const LobbyPongMessageSchema = z.object({
  type: z.literal("pong"),
  timestamp: z.number(),
});

const LobbyErrorMessageSchema = z.object({
  type: z.literal("error"),
  code: z.string().default("ERROR"),
  message: z.string(),
  targetPlayerId: z.string().optional(),
  roomId: z.string().optional(),
  retryAfterMs: z.number().optional(),
  inviteId: z.string().optional(),
});

const INVITE_ERROR_CODES = new Set<string>([
  "INVALID_INVITE",
  "ROOM_NOT_FOUND",
  "NOT_HOST",
  "RATE_LIMITED",
  "COOLDOWN",
  "TARGET_UNAVAILABLE",
  "INVITE_NOT_FOUND",
  "INVITE_EXPIRED",
  "FORBIDDEN",
  "ROOM_FULL",
]);

const TERMINAL_INVITE_ERROR_CODES = new Set<string>([
  "INVITE_NOT_FOUND",
  "INVITE_EXPIRED",
  "ROOM_NOT_FOUND",
  "FORBIDDEN",
  "ROOM_FULL",
]);

export type ParsedLobbyServerMessage =
  | {
      type: "lobby_snapshot";
      rooms: PublicLobbyRoomSummary[];
      availablePlayers: PublicLobbyPlayer[];
      onlineCount: number;
      timestamp: number;
    }
  | ({ type: "invite_received" } & IncomingLobbyInvite)
  | ({ type: "invite_response" } & LobbyInviteResponse)
  | ({ type: "invite_ticket" } & LobbyInviteTicket)
  | { type: "pong"; timestamp: number }
  | {
      type: "error";
      code: string;
      message: string;
      targetPlayerId?: string;
      roomId?: string;
      retryAfterMs?: number;
      inviteId?: string;
    };

// ── Pure helpers (exported for unit tests & SSR safety) ─────────────────────

function safeJsonParse(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function parseJoinDeepLinkFromSearch(
  search: string,
): { code: string; key: string | null } | null {
  const trimmed = search.trim();
  if (!trimmed) return null;
  const query = trimmed.startsWith("?") ? trimmed.slice(1) : trimmed;
  if (!query) return null;
  try {
    const params = new URLSearchParams(query);
    const rawCode = params.get("join")?.trim().toUpperCase() ?? "";
    if (!rawCode) return null;
    const rawKey = params.get("k")?.trim() ?? "";
    return {
      code: rawCode,
      key: rawKey.length > 0 ? rawKey : null,
    };
  } catch {
    return null;
  }
}

export function parseJoinDeepLinkFromUrl(
  url: string,
): { code: string; key: string | null } | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  const qIndex = trimmed.indexOf("?");
  if (qIndex === -1) return null;
  const afterQ = trimmed.slice(qIndex + 1);
  const hashIndex = afterQ.indexOf("#");
  const search = hashIndex === -1 ? afterQ : afterQ.slice(0, hashIndex);
  return parseJoinDeepLinkFromSearch(search);
}

export function pickQuickPlayRoom(
  rooms: readonly PublicLobbyRoomSummary[],
  preferredTargetScore?: 31 | 41 | 61,
): PublicLobbyRoomSummary | null {
  const candidates = rooms.filter((room) => room.status === "open" && room.joinable);
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => {
    const aHasOpenSeat = a.seats.some((seat) => seat.seatState === "open") ? 1 : 0;
    const bHasOpenSeat = b.seats.some((seat) => seat.seatState === "open") ? 1 : 0;
    if (aHasOpenSeat !== bHasOpenSeat) return bHasOpenSeat - aHasOpenSeat;
    if (preferredTargetScore) {
      const aMatchesTarget = a.targetScore === preferredTargetScore ? 1 : 0;
      const bMatchesTarget = b.targetScore === preferredTargetScore ? 1 : 0;
      if (aMatchesTarget !== bMatchesTarget) return bMatchesTarget - aMatchesTarget;
    }
    if (a.occupiedCount !== b.occupiedCount) return b.occupiedCount - a.occupiedCount;
    return a.createdAt - b.createdAt;
  })[0];
}

export interface MappedRemoteReaction {
  id: string;
  speakerSeat: Seat;
  text: string;
  emoji: string;
}

export function mapOnlineChatToRemoteReaction(
  latest: OnlineRoomChatMessage | null | undefined,
  mySeat: Seat | null,
): MappedRemoteReaction | null {
  if (!latest) return null;
  if (mySeat !== null && latest.seat === mySeat) return null;
  const rawText = typeof latest.text === "string" ? latest.text : "";
  const rawEmote = typeof latest.emoteId === "string" ? latest.emoteId : "";
  if (!rawText.trim() && !rawEmote.trim()) return null;
  const speakerSeat = ((((latest.seat - (mySeat ?? 0)) % 4) + 4) % 4) as Seat;
  return {
    id: latest.id,
    speakerSeat,
    text: rawText,
    emoji: rawEmote || "💬",
  };
}

export function buildLobbyWsUrl(apiBaseUrl: string, path: string = LOBBY_WS_PATH): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const trimmedBase = apiBaseUrl.trim().replace(/\/+$/, "");

  if (trimmedBase) {
    if (trimmedBase.startsWith("https://")) {
      return `wss://${trimmedBase.slice("https://".length)}${normalizedPath}`;
    }
    if (trimmedBase.startsWith("http://")) {
      return `ws://${trimmedBase.slice("http://".length)}${normalizedPath}`;
    }
    if (trimmedBase.startsWith("wss://") || trimmedBase.startsWith("ws://")) {
      return `${trimmedBase}${normalizedPath}`;
    }
    return "";
  }

  if (typeof window !== "undefined" && window.location && window.location.host) {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${window.location.host}${normalizedPath}`;
  }

  return "";
}

function sameLobbySeat(a: PublicLobbySeat, b: PublicLobbySeat): boolean {
  return (
    a.seat === b.seat &&
    a.seatState === b.seatState &&
    a.connected === b.connected &&
    a.name === b.name &&
    a.avatarKey === b.avatarKey &&
    a.gender === b.gender &&
    a.level === b.level &&
    a.title === b.title
  );
}

function sameLobbyRoom(a: PublicLobbyRoomSummary, b: PublicLobbyRoomSummary): boolean {
  if (
    a.roomId !== b.roomId ||
    a.title !== b.title ||
    a.targetScore !== b.targetScore ||
    a.status !== b.status ||
    a.occupiedCount !== b.occupiedCount ||
    a.round !== b.round ||
    a.scores[0] !== b.scores[0] ||
    a.scores[1] !== b.scores[1] ||
    a.createdAt !== b.createdAt ||
    a.joinable !== b.joinable ||
    a.seats.length !== b.seats.length
  ) {
    return false;
  }
  for (let i = 0; i < a.seats.length; i += 1) {
    if (!sameLobbySeat(a.seats[i], b.seats[i])) return false;
  }
  return true;
}

const LRI = "\u2066";
const PDI = "\u2069";

export function formatLobbyRoomScore(score0: number, score1: number): string {
  const left = score0 < 0 ? `${LRI}-${Math.abs(score0)}${PDI}` : `${LRI}${score0}${PDI}`;
  const right = score1 < 0 ? `${LRI}-${Math.abs(score1)}${PDI}` : `${LRI}${score1}${PDI}`;
  return `${LRI}${left} – ${right}${PDI}`;
}

export function reconcileLobbyRooms(
  prev: PublicLobbyRoomSummary[],
  next: PublicLobbyRoomSummary[],
): PublicLobbyRoomSummary[] {
  if (prev.length === 0 && next.length === 0) return prev;
  const prevById = new Map<string, PublicLobbyRoomSummary>();
  for (const room of prev) {
    prevById.set(room.roomId, room);
  }
  let allSame = prev.length === next.length;
  const reconciled = next.map((room, idx) => {
    const existing = prevById.get(room.roomId);
    if (existing && sameLobbyRoom(existing, room)) {
      if (allSame && prev[idx] !== existing) {
        allSame = false;
      }
      return existing;
    }
    allSame = false;
    return room;
  });
  return allSame ? prev : reconciled;
}

function sameLobbyPlayer(a: PublicLobbyPlayer, b: PublicLobbyPlayer): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.avatarKey === b.avatarKey &&
    a.gender === b.gender &&
    a.level === b.level &&
    a.title === b.title &&
    a.status === b.status
  );
}

export function reconcileLobbyPlayers(
  prev: PublicLobbyPlayer[],
  next: PublicLobbyPlayer[],
): PublicLobbyPlayer[] {
  if (prev.length === 0 && next.length === 0) return prev;
  const prevById = new Map<string, PublicLobbyPlayer>();
  for (const player of prev) {
    prevById.set(player.id, player);
  }
  let allSame = prev.length === next.length;
  const reconciled = next.map((player, idx) => {
    const existing = prevById.get(player.id);
    if (existing && sameLobbyPlayer(existing, player)) {
      if (allSame && prev[idx] !== existing) {
        allSame = false;
      }
      return existing;
    }
    allSame = false;
    return player;
  });
  return allSame ? prev : reconciled;
}

export function parseLobbyServerMessage(raw: unknown): ParsedLobbyServerMessage | null {
  const decoded = safeJsonParse(raw);
  if (!decoded || typeof decoded !== "object") return null;

  const msgType = (decoded as { type?: unknown }).type;
  switch (msgType) {
    case "lobby_snapshot": {
      const snapshot = LobbySnapshotMessageSchema.safeParse(decoded);
      return snapshot.success ? snapshot.data : null;
    }
    case "invite_received": {
      const invite = InviteReceivedMessageSchema.safeParse(decoded);
      if (!invite.success) return null;
      const data = invite.data;
      return {
        type: "invite_received",
        inviteId: data.inviteId ?? `${data.roomId}:${data.fromPlayerId}`,
        roomId: data.roomId,
        joinCode: data.joinCode,
        roomTitle: data.roomTitle,
        targetScore: data.targetScore,
        fromPlayerId: data.fromPlayerId,
        fromName: data.fromName,
        ...(typeof data.expiresAt === "number" ? { expiresAt: data.expiresAt } : {}),
      };
    }
    case "invite_response": {
      const inviteResponse = InviteResponseMessageSchema.safeParse(decoded);
      return inviteResponse.success ? inviteResponse.data : null;
    }
    case "invite_ticket": {
      const inviteTicket = InviteTicketMessageSchema.safeParse(decoded);
      return inviteTicket.success ? inviteTicket.data : null;
    }
    case "pong": {
      const pong = LobbyPongMessageSchema.safeParse(decoded);
      return pong.success ? pong.data : null;
    }
    case "error": {
      const error = LobbyErrorMessageSchema.safeParse(decoded);
      return error.success ? error.data : null;
    }
    default:
      return null;
  }
}

export function parseOnlineMatchState(raw: unknown): MatchState | null {
  const decoded = safeJsonParse(raw);
  if (!decoded || typeof decoded !== "object") return null;
  const parsed = MatchStateSchema.safeParse(decoded);
  if (!parsed.success) return null;
  const candidate = parsed.data as MatchState;
  if (candidate.matchMode !== "onlineRoom") return null;
  if (candidate.phase !== "home" && !hasCompletePlayerSeats(candidate)) return null;
  return candidate;
}

export function parseGameServerMessage(raw: unknown): ServerMessage | null {
  const decoded = safeJsonParse(raw);
  if (!decoded || typeof decoded !== "object") return null;
  const normalized = normalizeServerMessage(decoded);
  if (!normalized) return null;
  if (normalized.type === "game_state") {
    const validatedState = parseOnlineMatchState(normalized.state);
    if (!validatedState) return null;
    return {
      ...normalized,
      state: validatedState,
    };
  }
  return normalized;
}

function defaultSocketFactory(url: string): LobbySocketLike {
  if (typeof WebSocket !== "function") {
    throw new Error("WebSocket is not available in this environment");
  }
  return new WebSocket(url) as unknown as LobbySocketLike;
}

function nextRequestId(prefix = "ol"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function readStoredGuest(): Promise<{ token: string | null; player: GuestPlayerIdentity | null }> {
  try {
    const [token, rawPlayer] = await Promise.all([
      AsyncStorage.getItem(GUEST_TOKEN_STORAGE_KEY),
      AsyncStorage.getItem(GUEST_PLAYER_STORAGE_KEY),
    ]);
    let player: GuestPlayerIdentity | null = null;
    if (rawPlayer) {
      try {
        const parsed = JSON.parse(rawPlayer) as GuestPlayerIdentity;
        if (parsed && typeof parsed.id === "string" && typeof parsed.name === "string") {
          player = parsed;
        }
      } catch {
        player = null;
      }
    }
    return { token: token && token.length > 0 ? token : null, player };
  } catch {
    return { token: null, player: null };
  }
}

async function writeStoredGuest(token: string, player: GuestPlayerIdentity): Promise<void> {
  try {
    await Promise.all([
      AsyncStorage.setItem(GUEST_TOKEN_STORAGE_KEY, token),
      AsyncStorage.setItem(GUEST_PLAYER_STORAGE_KEY, JSON.stringify(player)),
    ]);
  } catch {
    // Best-effort persistence (web private mode / SSR / constrained storage)
  }
}

async function clearStoredGuest(): Promise<void> {
  try {
    await Promise.all([
      AsyncStorage.removeItem(GUEST_TOKEN_STORAGE_KEY),
      AsyncStorage.removeItem(GUEST_PLAYER_STORAGE_KEY),
    ]);
  } catch {
    // Best-effort cleanup
  }
}

function safeJsonError(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "error" in body && typeof (body as { error?: unknown }).error === "string") {
    return (body as { error: string }).error;
  }
  return fallback;
}

// ── Context shape ───────────────────────────────────────────────────────────

export interface OnlineLobbyContextValue {
  // Connection & lobby snapshot
  lobbyStatus: LobbyConnectionState;
  roomStatus: LobbyConnectionState;
  rooms: PublicLobbyRoomSummary[];
  availablePlayers: PublicLobbyPlayer[];
  onlineCount: number;
  lastSnapshotAt: number | null;

  // Identity
  isAuthenticated: boolean;
  guestToken: string | null;
  guestPlayer: GuestPlayerIdentity | null;
  ensureGuestSession: (name: string, avatarKey?: string) => Promise<GuestPlayerIdentity | null>;
  clearGuestSession: () => Promise<void>;

  // Active room & match state
  activeRoom: OnlineRoomStateSnapshot | null;
  mySeat: Seat | null;
  matchState: MatchState | null;
  chatMessages: OnlineRoomChatMessage[];
  incomingInvite: IncomingLobbyInvite | null;
  lastInviteResponse: LobbyInviteResponse | null;
  lastInviteError: LobbyInviteError | null;
  error: string | null;
  clearError: () => void;
  clearIncomingInvite: () => void;

  // Lobby lifecycle & REST
  connectLobby: (displayName?: string) => void;
  disconnectLobby: () => void;
  refreshSnapshot: () => Promise<OnlineLobbySnapshot | null>;

  // Room lifecycle
  createRoom: (input?: CreateOnlineRoomInput) => Promise<OnlineRoomJoinResult>;
  joinRoom: (roomId: string, opts?: { key?: string; name?: string }) => Promise<OnlineRoomJoinResult>;
  joinByCode: (code: string, opts?: { key?: string; name?: string }) => Promise<OnlineRoomJoinResult>;
  quickPlay: (opts?: { preferredTargetScore?: 31 | 41 | 61; name?: string; avatarKey?: string }) => Promise<OnlineRoomJoinResult>;
  leaveRoom: () => void;

  // Room & gameplay actions
  toggleSeatReserve: (seat: Seat, reserved: boolean) => void;
  swapSeat: (fromSeat: Seat, toSeat: Seat) => void;
  kickSeat: (seat: Seat) => void;
  startNow: () => void;
  sendBid: (bid: number | null) => void;
  chooseTrump: (suit: Suit | null) => void;
  playCard: (cardId: string) => void;
  claimRemaining: () => void;
  readyNextRound: () => void;
  rematch: () => void;
  voteRematch: (vote?: boolean) => void;

  // Chat & invites
  sendChat: (text?: string, emoteId?: string) => void;
  sendInvite: (targetPlayerId: string, roomIdOverride?: string) => void;
  respondToInvite: (inviteId: string, accept: boolean) => Promise<OnlineRoomJoinResult | null>;
}

export type OnlineRoomContextValue = Omit<
  OnlineLobbyContextValue,
  "lobbyStatus" | "rooms" | "availablePlayers" | "onlineCount" | "lastSnapshotAt"
>;

const OnlineLobbyContext = createContext<OnlineLobbyContextValue | null>(null);
const OnlineRoomContext = createContext<OnlineRoomContextValue | null>(null);

export interface OnlineLobbyProviderProps {
  children: ReactNode;
  apiBaseUrl?: string;
  socketFactory?: (url: string) => LobbySocketLike;
  autoConnect?: boolean;
  isAuthenticated?: boolean;
}

const WS_OPEN = 1;

export function OnlineLobbyProvider({
  children,
  apiBaseUrl: apiBaseUrlProp,
  socketFactory = defaultSocketFactory,
  autoConnect = false,
  isAuthenticated = false,
}: OnlineLobbyProviderProps) {
  const [lobbyStatus, setLobbyStatus] = useState<LobbyConnectionState>("idle");
  const [roomStatus, setRoomStatus] = useState<LobbyConnectionState>("idle");
  const [rooms, setRooms] = useState<PublicLobbyRoomSummary[]>([]);
  const [availablePlayers, setAvailablePlayers] = useState<PublicLobbyPlayer[]>([]);
  const [onlineCount, setOnlineCount] = useState(0);
  const [lastSnapshotAt, setLastSnapshotAt] = useState<number | null>(null);

  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [guestPlayer, setGuestPlayer] = useState<GuestPlayerIdentity | null>(null);

  const [activeRoom, setActiveRoom] = useState<OnlineRoomStateSnapshot | null>(null);
  const [mySeat, setMySeat] = useState<Seat | null>(null);
  const [matchState, setMatchState] = useState<MatchState | null>(null);
  const [chatMessages, setChatMessages] = useState<OnlineRoomChatMessage[]>([]);
  const [incomingInvite, setIncomingInvite] = useState<IncomingLobbyInvite | null>(null);
  const [lastInviteResponse, setLastInviteResponse] = useState<LobbyInviteResponse | null>(null);
  const [lastInviteError, setLastInviteError] = useState<LobbyInviteError | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const roomsRef = useRef<PublicLobbyRoomSummary[]>([]);
  const availablePlayersRef = useRef<PublicLobbyPlayer[]>([]);
  const onlineCountRef = useRef(0);
  const lastSnapshotAtRef = useRef<number | null>(null);
  const guestTokenRef = useRef<string | null>(null);
  const guestPlayerRef = useRef<GuestPlayerIdentity | null>(null);
  const isAuthenticatedRef = useRef(isAuthenticated);
  const socketFactoryRef = useRef(socketFactory);
  const activeRoomRef = useRef<OnlineRoomStateSnapshot | null>(null);
  const incomingInviteRef = useRef<IncomingLobbyInvite | null>(null);
  const pendingTicketResolversRef = useRef<
    Map<string, (outcome: { ticket?: LobbyInviteTicket; abortedError?: string } | null) => void>
  >(new Map());
  const displayNameRef = useRef<string>("لاعب");

  const lobbySocketRef = useRef<LobbySocketLike | null>(null);
  const lobbyIntentionalCloseRef = useRef(false);
  const lobbyReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lobbyReconnectAttemptRef = useRef(0);

  const roomSocketRef = useRef<LobbySocketLike | null>(null);
  const roomIntentionalCloseRef = useRef(false);
  const roomReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomReconnectAttemptRef = useRef(0);
  const roomSessionRef = useRef<{
    roomId: string;
    roomKey: string;
    wsPath: string;
    name: string;
    playerId: string | null;
    reconnectToken: string | null;
  } | null>(null);

  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated;
  }, [isAuthenticated]);

  useEffect(() => {
    socketFactoryRef.current = socketFactory;
  }, [socketFactory]);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  useEffect(() => {
    incomingInviteRef.current = incomingInvite;
  }, [incomingInvite]);

  const resolveApiBase = useCallback((): string => {
    const base = apiBaseUrlProp !== undefined ? apiBaseUrlProp : getApiBaseUrl();
    return base.trim().replace(/\/+$/, "");
  }, [apiBaseUrlProp]);

  const buildHeaders = useCallback(async (includeGuestHeader = true): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const sessionToken = await getSessionToken().catch(() => null);
    if (sessionToken) {
      headers.Authorization = `Bearer ${sessionToken}`;
    }
    if (includeGuestHeader && !isAuthenticatedRef.current && guestTokenRef.current) {
      headers["x-guest-token"] = guestTokenRef.current;
    }
    return headers;
  }, []);

  const clearLobbyReconnectTimer = useCallback(() => {
    if (lobbyReconnectTimerRef.current) {
      clearTimeout(lobbyReconnectTimerRef.current);
      lobbyReconnectTimerRef.current = null;
    }
  }, []);

  const clearRoomReconnectTimer = useCallback(() => {
    if (roomReconnectTimerRef.current) {
      clearTimeout(roomReconnectTimerRef.current);
      roomReconnectTimerRef.current = null;
    }
  }, []);

  const closeLobbySocket = useCallback(
    (intentional: boolean) => {
      lobbyIntentionalCloseRef.current = intentional;
      clearLobbyReconnectTimer();
      const ws = lobbySocketRef.current;
      lobbySocketRef.current = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          // Ignore close errors during teardown
        }
      }
      if (intentional && mountedRef.current) {
        setLobbyStatus("idle");
      }
    },
    [clearLobbyReconnectTimer],
  );

  const closeRoomSocket = useCallback(
    (intentional: boolean) => {
      roomIntentionalCloseRef.current = intentional;
      clearRoomReconnectTimer();
      const ws = roomSocketRef.current;
      roomSocketRef.current = null;
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          // Ignore close errors during teardown
        }
      }
      if (intentional && mountedRef.current) {
        setRoomStatus("idle");
      }
    },
    [clearRoomReconnectTimer],
  );

  const sendRoomJson = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = roomSocketRef.current;
    if (!ws || ws.readyState !== WS_OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendLobbyJson = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = lobbySocketRef.current;
    if (!ws || ws.readyState !== WS_OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  // Hydrate persisted guest token on mount
  useEffect(() => {
    mountedRef.current = true;
    void readStoredGuest().then(({ token, player }) => {
      if (!mountedRef.current) return;
      guestTokenRef.current = token;
      guestPlayerRef.current = player;
      setGuestToken(token);
      setGuestPlayer(player);
      if (player?.name) {
        displayNameRef.current = player.name;
      }
      if (token && lobbySocketRef.current?.readyState === WS_OPEN && !isAuthenticatedRef.current) {
        const helloName = player?.name ?? displayNameRef.current;
        sendLobbyJson({
          type: "lobby_hello",
          guestToken: token,
          ...(helloName ? { name: helloName } : {}),
        });
      }
    });

    return () => {
      mountedRef.current = false;
      for (const resolveTicket of pendingTicketResolversRef.current.values()) {
        resolveTicket(null);
      }
      pendingTicketResolversRef.current.clear();
      closeLobbySocket(true);
      closeRoomSocket(true);
    };
  }, [closeLobbySocket, closeRoomSocket, sendLobbyJson]);

  const applyLobbySnapshot = useCallback((snap: OnlineLobbySnapshot) => {
    const nextRooms = reconcileLobbyRooms(roomsRef.current, snap.rooms);
    const nextPlayers = reconcileLobbyPlayers(availablePlayersRef.current, snap.availablePlayers);
    const roomsChanged = nextRooms !== roomsRef.current;
    const playersChanged = nextPlayers !== availablePlayersRef.current;
    const countChanged = snap.onlineCount !== onlineCountRef.current;
    const firstSnapshot = lastSnapshotAtRef.current === null;

    if (roomsChanged) {
      roomsRef.current = nextRooms;
      setRooms(nextRooms);
    }
    if (playersChanged) {
      availablePlayersRef.current = nextPlayers;
      setAvailablePlayers(nextPlayers);
    }
    if (countChanged) {
      onlineCountRef.current = snap.onlineCount;
      setOnlineCount(snap.onlineCount);
    }
    if (roomsChanged || playersChanged || countChanged || firstSnapshot) {
      lastSnapshotAtRef.current = snap.timestamp;
      setLastSnapshotAt(snap.timestamp);
    }
  }, []);

  const refreshSnapshot = useCallback(async (): Promise<OnlineLobbySnapshot | null> => {
    try {
      const base = resolveApiBase();
      const response = await fetch(`${base}/api/lobby/snapshot`, {
        method: "GET",
        credentials: "include",
      });
      if (!response.ok) {
        return null;
      }
      const data = await response.json();
      const parsed = parseLobbyServerMessage({ type: "lobby_snapshot", ...data });
      if (!parsed || parsed.type !== "lobby_snapshot") return null;
      const snap: OnlineLobbySnapshot = {
        rooms: parsed.rooms,
        availablePlayers: parsed.availablePlayers,
        onlineCount: parsed.onlineCount,
        timestamp: parsed.timestamp,
      };
      if (mountedRef.current) {
        applyLobbySnapshot(snap);
      }
      return snap;
    } catch {
      return null;
    }
  }, [applyLobbySnapshot, resolveApiBase]);

  const ensureGuestSession = useCallback(
    async (name: string, avatarKey?: string): Promise<GuestPlayerIdentity | null> => {
      const trimmedName = name.trim().slice(0, 30);
      if (!trimmedName) {
        setError("يرجى إدخال اسم صالح.");
        return null;
      }
      if (guestTokenRef.current && guestPlayerRef.current && guestPlayerRef.current.name === trimmedName) {
        return guestPlayerRef.current;
      }
      try {
        const base = resolveApiBase();
        const response = await fetch(`${base}/api/lobby/guest-session`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: trimmedName,
            ...(avatarKey ? { avatarKey } : {}),
          }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body || typeof body.token !== "string" || !body.player) {
          setError(safeJsonError(body, "تعذر إنشاء جلسة الضيف حاليًا."));
          return null;
        }
        const identity: GuestPlayerIdentity = {
          id: String(body.player.id),
          name: String(body.player.name),
          ...(typeof body.player.avatarKey === "string" ? { avatarKey: body.player.avatarKey } : {}),
          issuedAt: typeof body.player.issuedAt === "number" ? body.player.issuedAt : Date.now(),
        };
        guestTokenRef.current = body.token;
        guestPlayerRef.current = identity;
        displayNameRef.current = identity.name;
        await writeStoredGuest(body.token, identity);
        if (mountedRef.current) {
          setGuestToken(body.token);
          setGuestPlayer(identity);
          setError(null);
        }
        // Re-announce presence if /ws/lobby is already open
        if (lobbySocketRef.current && lobbySocketRef.current.readyState === WS_OPEN && !isAuthenticatedRef.current) {
          sendLobbyJson({ type: "lobby_hello", guestToken: body.token, name: identity.name });
        }
        return identity;
      } catch {
        setError("تعذر الاتصال بخادم الردهة.");
        return null;
      }
    },
    [resolveApiBase, sendLobbyJson],
  );

  const clearGuestSession = useCallback(async () => {
    guestTokenRef.current = null;
    guestPlayerRef.current = null;
    await clearStoredGuest();
    if (mountedRef.current) {
      setGuestToken(null);
      setGuestPlayer(null);
    }
  }, []);

  const prevAuthRef = useRef(isAuthenticated);
  useEffect(() => {
    if (!prevAuthRef.current && isAuthenticated) {
      void clearGuestSession();
    }
    prevAuthRef.current = isAuthenticated;
  }, [clearGuestSession, isAuthenticated]);

  const connectLobbyInternal = useCallback(() => {
    const wsUrl = buildLobbyWsUrl(resolveApiBase(), LOBBY_WS_PATH);
    if (!wsUrl) {
      if (mountedRef.current) setLobbyStatus("idle");
      return;
    }

    closeLobbySocket(false);
    lobbyIntentionalCloseRef.current = false;
    if (mountedRef.current) {
      setLobbyStatus(lobbyReconnectAttemptRef.current > 0 ? "reconnecting" : "connecting");
    }

    let ws: LobbySocketLike;
    try {
      ws = socketFactoryRef.current(wsUrl);
    } catch {
      if (mountedRef.current) setLobbyStatus("error");
      return;
    }
    lobbySocketRef.current = ws;

    ws.onopen = () => {
      if (lobbySocketRef.current !== ws || !mountedRef.current) return;
      lobbyReconnectAttemptRef.current = 0;
      setLobbyStatus("open");
      const tokenToSend = !isAuthenticatedRef.current ? guestTokenRef.current : null;
      const helloName = guestPlayerRef.current?.name ?? displayNameRef.current;
      sendLobbyJson({
        type: "lobby_hello",
        ...(tokenToSend ? { guestToken: tokenToSend } : {}),
        ...(helloName ? { name: helloName } : {}),
      });
    };

    ws.onmessage = (event) => {
      if (lobbySocketRef.current !== ws || !mountedRef.current) return;
      const msg = parseLobbyServerMessage(event?.data);
      if (!msg) return;

      switch (msg.type) {
        case "lobby_snapshot":
          applyLobbySnapshot({
            rooms: msg.rooms,
            availablePlayers: msg.availablePlayers,
            onlineCount: msg.onlineCount,
            timestamp: msg.timestamp,
          });
          break;
        case "invite_received":
          setIncomingInvite({
            inviteId: msg.inviteId,
            roomId: msg.roomId,
            joinCode: msg.joinCode,
            roomTitle: msg.roomTitle,
            targetScore: msg.targetScore,
            fromPlayerId: msg.fromPlayerId,
            fromName: msg.fromName,
            ...(typeof msg.expiresAt === "number" ? { expiresAt: msg.expiresAt } : {}),
          });
          break;
        case "invite_response":
          setLastInviteResponse({
            ...(msg.inviteId ? { inviteId: msg.inviteId } : {}),
            targetPlayerId: msg.targetPlayerId,
            roomId: msg.roomId,
            accepted: msg.accepted,
            ...(msg.name ? { name: msg.name } : {}),
            ...(msg.seat !== undefined ? { seat: msg.seat } : {}),
            ...(msg.message ? { message: msg.message } : {}),
            ...(msg.reason ? { reason: msg.reason } : {}),
          });
          break;
        case "invite_ticket": {
          const resolveTicket = pendingTicketResolversRef.current.get(msg.inviteId);
          if (resolveTicket) {
            pendingTicketResolversRef.current.delete(msg.inviteId);
            resolveTicket({
              ticket: {
                inviteId: msg.inviteId,
                roomId: msg.roomId,
                joinKey: msg.joinKey,
              },
            });
          }
          break;
        }
        case "error": {
          setError(msg.message);
          if (INVITE_ERROR_CODES.has(msg.code) || msg.targetPlayerId || msg.inviteId) {
            setLastInviteError({
              code: msg.code,
              message: msg.message,
              ...(msg.targetPlayerId ? { targetPlayerId: msg.targetPlayerId } : {}),
              ...(msg.roomId ? { roomId: msg.roomId } : {}),
              ...(typeof msg.retryAfterMs === "number" ? { retryAfterMs: msg.retryAfterMs } : {}),
              ...(msg.inviteId ? { inviteId: msg.inviteId } : {}),
              timestamp: Date.now(),
            });
          }
          if (TERMINAL_INVITE_ERROR_CODES.has(msg.code)) {
            if (msg.inviteId) {
              const resolveTicket = pendingTicketResolversRef.current.get(msg.inviteId);
              if (resolveTicket) {
                pendingTicketResolversRef.current.delete(msg.inviteId);
                resolveTicket({ abortedError: msg.message });
              }
            } else {
              for (const [pendingId, resolveTicket] of pendingTicketResolversRef.current.entries()) {
                pendingTicketResolversRef.current.delete(pendingId);
                resolveTicket({ abortedError: msg.message });
              }
            }
          }
          break;
        }
        case "pong":
          break;
      }
    };

    ws.onerror = () => {
      if (lobbySocketRef.current !== ws || !mountedRef.current) return;
      setLobbyStatus("error");
    };

    ws.onclose = (event) => {
      if (lobbySocketRef.current !== ws) return;
      lobbySocketRef.current = null;
      const isFatal = typeof event?.code === "number" && FATAL_WS_CLOSE_CODES.has(event.code);
      if (lobbyIntentionalCloseRef.current || !mountedRef.current || isFatal) {
        if (isFatal) {
          lobbyIntentionalCloseRef.current = true;
          clearLobbyReconnectTimer();
        }
        if (mountedRef.current) setLobbyStatus("closed");
        return;
      }
      if (lobbyReconnectAttemptRef.current >= MAX_RECONNECT_ATTEMPTS) {
        setLobbyStatus("closed");
        return;
      }
      const attempt = ++lobbyReconnectAttemptRef.current;
      const delay = RECONNECT_BASE_DELAY_MS * Math.pow(1.6, attempt - 1);
      setLobbyStatus("reconnecting");
      lobbyReconnectTimerRef.current = setTimeout(() => {
        lobbyReconnectTimerRef.current = null;
        if (!lobbyIntentionalCloseRef.current && mountedRef.current) {
          connectLobbyInternal();
        }
      }, delay);
    };
  }, [applyLobbySnapshot, clearLobbyReconnectTimer, closeLobbySocket, resolveApiBase, sendLobbyJson]);

  const connectLobby = useCallback(
    (displayName?: string) => {
      if (displayName && displayName.trim()) {
        displayNameRef.current = displayName.trim().slice(0, 30);
      }
      lobbyReconnectAttemptRef.current = 0;
      connectLobbyInternal();
    },
    [connectLobbyInternal],
  );

  const disconnectLobby = useCallback(() => {
    closeLobbySocket(true);
  }, [closeLobbySocket]);

  useEffect(() => {
    if (autoConnect) {
      connectLobbyInternal();
    }
    return () => {
      if (autoConnect) {
        closeLobbySocket(true);
      }
    };
  }, [autoConnect, closeLobbySocket, connectLobbyInternal]);

  const connectRoomSocketInternal = useCallback(() => {
    const session = roomSessionRef.current;
    if (!session) return;
    const wsUrl = buildLobbyWsUrl(resolveApiBase(), session.wsPath || DEFAULT_GAME_WS_PATH);
    if (!wsUrl) {
      if (mountedRef.current) setRoomStatus("idle");
      return;
    }

    closeRoomSocket(false);
    roomIntentionalCloseRef.current = false;
    if (mountedRef.current) {
      setRoomStatus(roomReconnectAttemptRef.current > 0 ? "reconnecting" : "connecting");
    }

    let ws: LobbySocketLike;
    try {
      ws = socketFactoryRef.current(wsUrl);
    } catch {
      if (mountedRef.current) setRoomStatus("error");
      return;
    }
    roomSocketRef.current = ws;

    ws.onopen = () => {
      if (roomSocketRef.current !== ws || !mountedRef.current) return;
      roomReconnectAttemptRef.current = 0;
      setRoomStatus("open");

      const current = roomSessionRef.current;
      if (!current) return;

      if (current.playerId && current.reconnectToken) {
        sendRoomJson({
          type: "reconnect",
          roomId: current.roomId,
          playerId: current.playerId,
          reconnectToken: current.reconnectToken,
        });
        return;
      }

      const tokenToSend = !isAuthenticatedRef.current ? guestTokenRef.current : null;
      sendRoomJson({
        type: "hello",
        version: PROTOCOL_VERSION,
        roomId: current.roomId,
        key: current.roomKey,
        name: current.name,
        ...(tokenToSend ? { guestToken: tokenToSend } : {}),
      });
    };

    ws.onmessage = (event) => {
      if (roomSocketRef.current !== ws || !mountedRef.current) return;
      const msg = parseGameServerMessage(event?.data);
      if (!msg) return;

      switch (msg.type) {
        case "welcome": {
          if (roomSessionRef.current) {
            roomSessionRef.current.playerId = msg.playerId;
            roomSessionRef.current.reconnectToken = msg.reconnectToken;
          }
          setMySeat(msg.seat);
          break;
        }
        case "online_room_state": {
          // Ruling #1: online lobby rooms receive online_room_state (zero bot-leak)
          const current = roomSessionRef.current;
          setActiveRoom((prev) => ({
            roomId: msg.roomId,
            joinCode: prev?.joinCode,
            roomKey: current?.roomKey ?? prev?.roomKey,
            title: msg.title ?? prev?.title,
            visibility: msg.visibility ?? prev?.visibility,
            targetScore: msg.targetScore ?? prev?.targetScore,
            status: msg.status ?? prev?.status,
            hostSeat: msg.hostSeat ?? null,
            autoStartAt: msg.autoStartAt ?? null,
            members: msg.members,
            canStart: msg.canStart,
            rematchVotes: msg.rematchVotes ?? (msg.status === "finished" ? prev?.rematchVotes : undefined),
          }));
          break;
        }
        case "game_state": {
          setMatchState(msg.state);
          break;
        }
        case "chat_message": {
          const entry: OnlineRoomChatMessage = {
            id: msg.id,
            seat: msg.seat,
            senderName: msg.senderName,
            ...(msg.text ? { text: msg.text } : {}),
            ...(msg.emoteId ? { emoteId: msg.emoteId } : {}),
            timestamp: msg.timestamp,
          };
          setChatMessages((prev) => {
            const next = [...prev, entry];
            return next.length > MAX_CHAT_MESSAGES ? next.slice(next.length - MAX_CHAT_MESSAGES) : next;
          });
          break;
        }
        case "error": {
          setError(msg.message);
          if (TERMINAL_ROOM_ERROR_CODES.has(msg.code)) {
            if (roomSessionRef.current) {
              roomSessionRef.current.playerId = null;
              roomSessionRef.current.reconnectToken = null;
            }
            if (msg.code === "KICKED") {
              roomSessionRef.current = null;
              setActiveRoom(null);
              setMySeat(null);
              setMatchState(null);
              setChatMessages([]);
            }
            roomIntentionalCloseRef.current = true;
            clearRoomReconnectTimer();
            const currentWs = roomSocketRef.current;
            roomSocketRef.current = null;
            if (currentWs) {
              currentWs.onopen = null;
              currentWs.onmessage = null;
              currentWs.onerror = null;
              currentWs.onclose = null;
              try {
                currentWs.close();
              } catch {
                // Ignore close errors during terminal shutdown
              }
            }
            setRoomStatus("closed");
          }
          break;
        }
        case "room_state":
        case "pong":
          break;
      }
    };

    ws.onerror = () => {
      if (roomSocketRef.current !== ws || !mountedRef.current) return;
      setRoomStatus("error");
    };

    ws.onclose = (event) => {
      if (roomSocketRef.current !== ws) return;
      roomSocketRef.current = null;
      const isFatal = typeof event?.code === "number" && FATAL_WS_CLOSE_CODES.has(event.code);
      if (roomIntentionalCloseRef.current || !mountedRef.current || !roomSessionRef.current || isFatal) {
        if (isFatal) {
          roomIntentionalCloseRef.current = true;
          clearRoomReconnectTimer();
          if (roomSessionRef.current) {
            roomSessionRef.current.playerId = null;
            roomSessionRef.current.reconnectToken = null;
          }
        }
        if (mountedRef.current) setRoomStatus("closed");
        return;
      }
      if (roomReconnectAttemptRef.current >= MAX_RECONNECT_ATTEMPTS) {
        setRoomStatus("closed");
        return;
      }
      const attempt = ++roomReconnectAttemptRef.current;
      const delay = RECONNECT_BASE_DELAY_MS * Math.pow(1.6, attempt - 1);
      setRoomStatus("reconnecting");
      roomReconnectTimerRef.current = setTimeout(() => {
        roomReconnectTimerRef.current = null;
        if (!roomIntentionalCloseRef.current && mountedRef.current && roomSessionRef.current) {
          connectRoomSocketInternal();
        }
      }, delay);
    };
  }, [clearRoomReconnectTimer, closeRoomSocket, resolveApiBase, sendRoomJson]);

  const enterRoomSession = useCallback(
    (params: {
      roomId: string;
      joinCode: string;
      roomKey: string;
      wsPath?: string;
      name: string;
      title?: string;
      visibility?: "public" | "private";
      targetScore?: 31 | 41 | 61;
      status?: "waiting" | "in_game" | "finished";
    }) => {
      roomSessionRef.current = {
        roomId: params.roomId,
        roomKey: params.roomKey,
        wsPath: params.wsPath ?? DEFAULT_GAME_WS_PATH,
        name: params.name,
        playerId: null,
        reconnectToken: null,
      };
      roomReconnectAttemptRef.current = 0;
      setChatMessages([]);
      setMatchState(null);
      setMySeat(null);
      setError(null);
      setActiveRoom({
        roomId: params.roomId,
        joinCode: params.joinCode,
        roomKey: params.roomKey,
        title: params.title,
        visibility: params.visibility,
        targetScore: params.targetScore,
        status: params.status ?? "waiting",
        hostSeat: null,
        autoStartAt: null,
        members: [],
        canStart: false,
      });
      connectRoomSocketInternal();
    },
    [connectRoomSocketInternal],
  );

  const createRoom = useCallback(
    async (input: CreateOnlineRoomInput = {}): Promise<OnlineRoomJoinResult> => {
      try {
        const base = resolveApiBase();
        const headers = await buildHeaders(true);
        const playerName = input.name?.trim() || guestPlayerRef.current?.name || displayNameRef.current;
        const bodyPayload: Record<string, unknown> = {
          ...(input.title ? { title: input.title } : {}),
          ...(input.visibility ? { visibility: input.visibility } : {}),
          ...(input.targetScore ? { targetScore: input.targetScore } : {}),
          ...(input.avatarKey ? { avatarKey: input.avatarKey } : {}),
          ...(input.gender ? { gender: input.gender } : {}),
          ...(typeof input.level === "number" ? { level: input.level } : {}),
          ...(input.profileTitle ? { profileTitle: input.profileTitle } : {}),
          ...(!isAuthenticatedRef.current && guestTokenRef.current ? { guestToken: guestTokenRef.current } : {}),
        };

        const response = await fetch(`${base}/api/lobby/rooms`, {
          method: "POST",
          credentials: "include",
          headers,
          body: JSON.stringify(bodyPayload),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.roomId || !body?.roomKey) {
          const message = safeJsonError(body, "تعذر إنشاء الغرفة.");
          if (mountedRef.current) setError(message);
          return { ok: false, error: message };
        }

        enterRoomSession({
          roomId: String(body.roomId),
          joinCode: String(body.joinCode ?? ""),
          roomKey: String(body.roomKey),
          wsPath: typeof body.wsPath === "string" ? body.wsPath : DEFAULT_GAME_WS_PATH,
          name: playerName,
          title: typeof body.title === "string" ? body.title : undefined,
          visibility: body.visibility === "private" ? "private" : "public",
          targetScore: body.targetScore === 41 || body.targetScore === 61 ? body.targetScore : 31,
          status: body.status === "in_game" || body.status === "finished" ? body.status : "waiting",
        });

        return { ok: true, roomId: String(body.roomId), joinCode: String(body.joinCode ?? "") };
      } catch {
        const message = "تعذر الاتصال بخادم الغرف.";
        if (mountedRef.current) setError(message);
        return { ok: false, error: message };
      }
    },
    [buildHeaders, enterRoomSession, resolveApiBase],
  );

  const joinRoom = useCallback(
    async (roomId: string, opts: { key?: string; name?: string } = {}): Promise<OnlineRoomJoinResult> => {
      try {
        const base = resolveApiBase();
        const headers = await buildHeaders(true);
        const playerName = opts.name?.trim() || guestPlayerRef.current?.name || displayNameRef.current;

        const response = await fetch(`${base}/api/lobby/rooms/${encodeURIComponent(roomId)}/join`, {
          method: "POST",
          credentials: "include",
          headers,
          body: JSON.stringify({
            ...(opts.key ? { key: opts.key } : {}),
            ...(!isAuthenticatedRef.current && guestTokenRef.current ? { guestToken: guestTokenRef.current } : {}),
          }),
        });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.roomId || !body?.roomKey) {
          const message = safeJsonError(body, "تعذر الانضمام للغرفة.");
          if (mountedRef.current) setError(message);
          return {
            ok: false,
            requiresKey: Boolean(body?.requiresKey),
            error: message,
          };
        }

        enterRoomSession({
          roomId: String(body.roomId),
          joinCode: String(body.joinCode ?? ""),
          roomKey: String(body.roomKey),
          wsPath: typeof body.wsPath === "string" ? body.wsPath : DEFAULT_GAME_WS_PATH,
          name: playerName,
        });

        return { ok: true, roomId: String(body.roomId), joinCode: String(body.joinCode ?? "") };
      } catch {
        const message = "تعذر الاتصال بخادم الغرف.";
        if (mountedRef.current) setError(message);
        return { ok: false, error: message };
      }
    },
    [buildHeaders, enterRoomSession, resolveApiBase],
  );

  const joinByCode = useCallback(
    async (code: string, opts: { key?: string; name?: string } = {}): Promise<OnlineRoomJoinResult> => {
      const normalized = code.trim().toUpperCase();
      if (!normalized) {
        const message = "يرجى إدخال رمز الغرفة.";
        if (mountedRef.current) setError(message);
        return { ok: false, error: message };
      }
      try {
        const base = resolveApiBase();
        const query = opts.key ? `?k=${encodeURIComponent(opts.key)}` : "";
        const response = await fetch(`${base}/api/lobby/resolve/${encodeURIComponent(normalized)}${query}`, {
          method: "GET",
          credentials: "include",
        });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.roomId) {
          const message = safeJsonError(body, "رمز الغرفة غير صحيح.");
          if (mountedRef.current) setError(message);
          return { ok: false, error: message };
        }
        if (body.requiresKey) {
          return { ok: false, roomId: String(body.roomId), requiresKey: true, error: "هذه الغرفة خاصة وتحتاج مفتاح دخول." };
        }
        return await joinRoom(String(body.roomId), {
          key: typeof body.roomKey === "string" ? body.roomKey : opts.key,
          name: opts.name,
        });
      } catch {
        const message = "تعذر التحقق من رمز الغرفة.";
        if (mountedRef.current) setError(message);
        return { ok: false, error: message };
      }
    },
    [joinRoom, resolveApiBase],
  );

  const quickPlay = useCallback(
    async (
      opts: { preferredTargetScore?: 31 | 41 | 61; name?: string; avatarKey?: string } = {},
    ): Promise<OnlineRoomJoinResult> => {
      const latestRooms = (await refreshSnapshot())?.rooms ?? roomsRef.current;
      const picked = pickQuickPlayRoom(latestRooms, opts.preferredTargetScore);
      if (picked) {
        return await joinRoom(picked.roomId, { name: opts.name });
      }
      return await createRoom({
        visibility: "public",
        targetScore: opts.preferredTargetScore ?? 31,
        name: opts.name,
        avatarKey: opts.avatarKey,
      });
    },
    [createRoom, joinRoom, refreshSnapshot],
  );

  const leaveRoom = useCallback(() => {
    roomSessionRef.current = null;
    closeRoomSocket(true);
    setActiveRoom(null);
    setMySeat(null);
    setMatchState(null);
    setChatMessages([]);
  }, [closeRoomSocket]);

  const sendIntent = useCallback(
    (intent: Record<string, unknown>) => {
      sendRoomJson({
        type: "intent",
        requestId: nextRequestId(),
        intent,
      });
    },
    [sendRoomJson],
  );

  const toggleSeatReserve = useCallback(
    (seat: Seat, reserved: boolean) => {
      sendIntent({ type: "reserveSeat", seat, reserved });
    },
    [sendIntent],
  );

  const swapSeat = useCallback(
    (fromSeat: Seat, toSeat: Seat) => {
      sendIntent({ type: "swapSeat", fromSeat, toSeat });
    },
    [sendIntent],
  );

  const kickSeat = useCallback(
    (seat: Seat) => {
      sendIntent({ type: "kickSeat", seat });
    },
    [sendIntent],
  );

  const startNow = useCallback(() => {
    sendIntent({ type: "ready" });
  }, [sendIntent]);

  const sendBid = useCallback(
    (bid: number | null) => {
      sendIntent({ type: "bid", bid });
    },
    [sendIntent],
  );

  const chooseTrump = useCallback(
    (suit: Suit | null) => {
      sendIntent({ type: "trump", suit });
    },
    [sendIntent],
  );

  const playCard = useCallback(
    (cardId: string) => {
      sendIntent({ type: "playCard", cardId });
    },
    [sendIntent],
  );

  const claimRemaining = useCallback(() => {
    sendIntent({ type: "claimRemaining" });
  }, [sendIntent]);

  const readyNextRound = useCallback(() => {
    sendIntent({ type: "readyNextRound" });
  }, [sendIntent]);

  const rematch = useCallback(() => {
    sendIntent({ type: "rematch" });
  }, [sendIntent]);

  const voteRematch = useCallback(
    (vote = true) => {
      sendIntent({ type: "rematchVote", vote });
    },
    [sendIntent],
  );

  const sendChat = useCallback(
    (text?: string, emoteId?: string) => {
      const cleanText = typeof text === "string" ? text.trim().slice(0, 160) : "";
      const cleanEmote = typeof emoteId === "string" ? emoteId.trim().slice(0, 32) : "";
      if (!cleanText && !cleanEmote) return;
      sendRoomJson({
        type: "chat_send",
        requestId: nextRequestId("chat"),
        ...(cleanText ? { text: cleanText } : {}),
        ...(cleanEmote ? { emoteId: cleanEmote } : {}),
      });
    },
    [sendRoomJson],
  );

  const sendInvite = useCallback(
    (targetPlayerId: string, roomIdOverride?: string) => {
      const roomId = roomIdOverride ?? activeRoomRef.current?.roomId;
      if (!targetPlayerId || !roomId) return;
      sendLobbyJson({
        type: "invite_player",
        targetPlayerId,
        roomId,
      });
    },
    [sendLobbyJson],
  );

  const respondToInvite = useCallback(
    async (inviteId: string, accept: boolean): Promise<OnlineRoomJoinResult | null> => {
      const invite = incomingInviteRef.current;
      if (!invite || invite.inviteId !== inviteId) return null;
      const sent = sendLobbyJson({
        type: "invite_response",
        inviteId: invite.inviteId,
        toPlayerId: invite.fromPlayerId,
        roomId: invite.roomId,
        accepted: accept,
        accept,
      });
      if (!accept) {
        setIncomingInvite(null);
        return null;
      }

      let outcome: { ticket?: LobbyInviteTicket; abortedError?: string } | null = null;
      if (sent) {
        outcome = await new Promise<{ ticket?: LobbyInviteTicket; abortedError?: string } | null>((resolve) => {
          const timer = setTimeout(() => {
            pendingTicketResolversRef.current.delete(invite.inviteId);
            resolve(null);
          }, 1_500);
          pendingTicketResolversRef.current.set(invite.inviteId, (received) => {
            clearTimeout(timer);
            resolve(received);
          });
        });
      }

      if (outcome?.abortedError) {
        return { ok: false, error: outcome.abortedError };
      }

      const result = await joinRoom(
        invite.roomId,
        outcome?.ticket ? { key: outcome.ticket.joinKey } : undefined,
      );
      if (result.ok && mountedRef.current) {
        setIncomingInvite((prev) => (prev?.inviteId === invite.inviteId ? null : prev));
      }
      return result;
    },
    [joinRoom, sendLobbyJson],
  );

  const clearError = useCallback(() => {
    setError(null);
    setLastInviteError(null);
  }, []);

  const clearIncomingInvite = useCallback(() => {
    const active = incomingInviteRef.current;
    if (active) {
      const resolver = pendingTicketResolversRef.current.get(active.inviteId);
      if (resolver) {
        pendingTicketResolversRef.current.delete(active.inviteId);
        resolver(null);
      }
    }
    setIncomingInvite(null);
  }, []);

  const recordedMatchIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      !matchState ||
      matchState.status !== "completed" ||
      !activeRoom ||
      activeRoom.members.length === 0
    ) {
      return;
    }
    if (recordedMatchIdRef.current === matchState.matchId) return;
    recordedMatchIdRef.current = matchState.matchId;
    void recordRecentPlaymatesFromRoom(activeRoom.members, mySeat);
  }, [activeRoom, matchState, mySeat]);

  const roomValue = useMemo<OnlineRoomContextValue>(
    () => ({
      roomStatus,
      isAuthenticated,
      guestToken,
      guestPlayer,
      ensureGuestSession,
      clearGuestSession,
      activeRoom,
      mySeat,
      matchState,
      chatMessages,
      incomingInvite,
      lastInviteResponse,
      lastInviteError,
      error,
      clearError,
      clearIncomingInvite,
      connectLobby,
      disconnectLobby,
      refreshSnapshot,
      createRoom,
      joinRoom,
      joinByCode,
      quickPlay,
      leaveRoom,
      toggleSeatReserve,
      swapSeat,
      kickSeat,
      startNow,
      sendBid,
      chooseTrump,
      playCard,
      claimRemaining,
      readyNextRound,
      rematch,
      voteRematch,
      sendChat,
      sendInvite,
      respondToInvite,
    }),
    [
      roomStatus,
      isAuthenticated,
      guestToken,
      guestPlayer,
      ensureGuestSession,
      clearGuestSession,
      activeRoom,
      mySeat,
      matchState,
      chatMessages,
      incomingInvite,
      lastInviteResponse,
      lastInviteError,
      error,
      clearError,
      clearIncomingInvite,
      connectLobby,
      disconnectLobby,
      refreshSnapshot,
      createRoom,
      joinRoom,
      joinByCode,
      quickPlay,
      leaveRoom,
      toggleSeatReserve,
      swapSeat,
      kickSeat,
      startNow,
      sendBid,
      chooseTrump,
      playCard,
      claimRemaining,
      readyNextRound,
      rematch,
      voteRematch,
      sendChat,
      sendInvite,
      respondToInvite,
    ],
  );

  const value = useMemo<OnlineLobbyContextValue>(
    () => ({
      ...roomValue,
      lobbyStatus,
      rooms,
      availablePlayers,
      onlineCount,
      lastSnapshotAt,
    }),
    [roomValue, lobbyStatus, rooms, availablePlayers, onlineCount, lastSnapshotAt],
  );

  return (
    <OnlineLobbyContext.Provider value={value}>
      <OnlineRoomContext.Provider value={roomValue}>{children}</OnlineRoomContext.Provider>
    </OnlineLobbyContext.Provider>
  );
}

export function useOnlineLobby(): OnlineLobbyContextValue {
  const ctx = useContext(OnlineLobbyContext);
  if (!ctx) {
    throw new Error("useOnlineLobby must be used inside OnlineLobbyProvider");
  }
  return ctx;
}

export function useOnlineRoom(): OnlineRoomContextValue {
  const ctx = useContext(OnlineRoomContext);
  if (!ctx) {
    throw new Error("useOnlineRoom must be used inside OnlineLobbyProvider");
  }
  return ctx;
}
