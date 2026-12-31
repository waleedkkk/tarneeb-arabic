/**
 * ServerRoomChatCoordinator — Isolated Per-Room Chat & Simulated Player Replies
 * -----------------------------------------------------------------------------
 * CRITICAL ISOLATION INVARIANT:
 * - Holds ALL mutable state inside a private per-room `Map<string, RoomChatState>`.
 * - NEVER reads or mutates the global singletons in `lib/tarneeb/chat/state.ts`
 *   or `lib/tarneeb/chat/density.ts`.
 * - Reuses only stateless Arabic intent analysis (`analyzeFreeTextMessage`) and
 *   stateless persona reply selection (`selectFreeTextReply`), plus an optional
 *   ONNX semantic classifier (`server/chat-semantic-classifier.ts`) when provided.
 * - Zero bot-leak invariant: outgoing `chat_message` payloads contain only
 *   `{ type, id, seat, senderName, text?, emoteId?, timestamp }`.
 */

import {
  analyzeFreeTextMessage,
  type FreeTextIntent,
  type FreeTextQueryTopic,
} from "../../lib/tarneeb/chat/free-text";
import { selectFreeTextReply } from "../../lib/tarneeb/chat/free-text-replies";
import {
  CHAT_BLOCKED_MESSAGE,
  ONLINE_ROOM_CHAT_MAX_LENGTH,
  normalizeArabicForFilter,
} from "../../lib/tarneeb/room-chat";
import type { MatchState, Seat } from "../../lib/tarneeb/types";
import type { ChatLexiconConfig } from "../../shared/chat-lexicon";
import type { SemanticClassifyResult } from "../chat-semantic-classifier";

export const ROOM_CHAT_MAX_LENGTH = ONLINE_ROOM_CHAT_MAX_LENGTH;
export const ROOM_CHAT_RATE_LIMIT_MAX = 3;
export const ROOM_CHAT_RATE_LIMIT_WINDOW_MS = 10_000;
export const ROOM_CHAT_BOT_DELAY_MIN_MS = 1_200;
export const ROOM_CHAT_BOT_DELAY_MAX_MS = 3_000;
export const ROOM_CHAT_BOT_REPLY_COOLDOWN_MS = 2_500;
export const ROOM_CHAT_MOMENT_COOLDOWN_MS = 5_000;
export const ROOM_CHAT_HISTORY_MAX = 50;
export const ROOM_CHAT_RECENT_TEXTS_MAX = 12;

export type RoomChatMoment =
  | "round_win"
  | "round_loss"
  | "contract_made"
  | "contract_broken"
  | "trump_cut"
  | "match_win"
  | "match_loss"
  | "greeting";

export interface BotSeatDescriptor {
  seat: Seat;
  name: string;
  personaId?: string;
}

export interface ChatBroadcastMessage {
  type: "chat_message";
  id: string;
  seat: Seat;
  senderName: string;
  text?: string;
  emoteId?: string;
  timestamp: number;
}

export interface ScheduledBotReply {
  roomId: string;
  delayMs: number;
  executeAt: number;
  message: ChatBroadcastMessage;
  intent: FreeTextIntent | "moment";
}

export type RoomChatErrorCode =
  | "CHAT_TOO_LONG"
  | "CHAT_RATE_LIMITED"
  | "CHAT_BLOCKED"
  | "CHAT_EMPTY";

export interface HandleHumanMessageResult {
  broadcast: ChatBroadcastMessage | null;
  scheduledBotReply?: ScheduledBotReply;
  error?: string;
  errorCode?: RoomChatErrorCode;
  retryAfterMs?: number;
}

export interface HandleHumanMessageOptions {
  /** Stable sender key (playerId) for per-player rate limiting; falls back to seat index. */
  senderKey?: string;
  /** Optional live MatchState for grounded queries (trump/score/turn) and name addressing. */
  matchState?: MatchState;
  /** Optional blocked words override (falls back to coordinator's `getBlockedWords`). */
  blockedWords?: readonly string[];
  /** Optional list of all seat names for addressee detection when no MatchState is present. */
  seatNames?: Partial<Record<Seat, string>>;
}

export interface HandleMatchMomentOptions {
  /** Optional MatchState for picking speaker/partner context. */
  matchState?: MatchState;
  /** Optional preferred speaker seat (e.g. winner/cutter) if it belongs to a bot seat. */
  preferredSeat?: Seat;
}

export interface SemanticClassifierLike {
  classify(
    rawText: string,
    config: Pick<ChatLexiconConfig, "semanticFallbackEnabled" | "semanticDailyLimit" | "extraPhrases">,
  ): Promise<SemanticClassifyResult>;
}

export interface ServerRoomChatCoordinatorOptions {
  now?: () => number;
  rng?: () => number;
  getBlockedWords?: () => readonly string[];
  botReplyCooldownMs?: number;
  momentCooldownMs?: number;
  botDelayMinMs?: number;
  botDelayMaxMs?: number;
  semanticClassifier?: SemanticClassifierLike;
  getSemanticConfig?: () => Pick<
    ChatLexiconConfig,
    "semanticFallbackEnabled" | "semanticDailyLimit" | "extraPhrases"
  >;
}

interface RoomChatState {
  history: ChatBroadcastMessage[];
  recentTexts: string[];
  rateTimestampsBySender: Map<string, number[]>;
  lastBotReplyAt: number;
  lastMomentAt: number;
  lastSpeakerSeat: Seat | null;
  pendingTimers: Set<ReturnType<typeof setTimeout>>;
  seq: number;
}

const MOMENT_INTENT_MAP: Record<RoomChatMoment, FreeTextIntent> = {
  round_win: "cheer",
  round_loss: "apology",
  contract_made: "praise",
  contract_broken: "shock",
  trump_cut: "shock",
  match_win: "good_game",
  match_loss: "good_game",
  greeting: "greeting",
};

const MOMENT_FALLBACK_LINES: Record<RoomChatMoment, readonly string[]> = {
  round_win: ["كفو يا شباب! 👏", "جولة حلوة النا 🔥", "ممتازين، يلا عاللي بعدها 💪"],
  round_loss: ["فداكم، الجاية النا 🤝", "بسيطة بنعوّضها 👌", "منافسة قوية والله 😅"],
  contract_made: ["تثبيت نظيف! 👏", "شغل مرتب 🔥", "صح عليكم يا أبطال 💪"],
  contract_broken: ["انكسر الطلب! 😳", "شو هالمفاجأة! 🔥", "منافسة نار اليوم 👏"],
  trump_cut: ["قصة بوقتها! 🔥", "يا ساتر عالطرنيب 😳", "ضربة قوية والله ⚡"],
  match_win: ["مبروك، لعبة ولا أروع! 🏆", "يسلمو عاللعب الممتع 🤝", "سهرة حلوة يعطيكو العافية ☕"],
  match_loss: ["ألف مبروك، لعبكم حلو! 🤝", "فرصة سعيدة وجولة قوية 👏", "يعطيكو العافية، نعيدها قريب ☕"],
  greeting: ["السلام عليكم، جاهزين! ☕", "هلا والله، منورين الطاولة 🤝", "أهلين بالجميع، يلا نبدأ! 👏"],
};

const EMOTE_INTENT_MAP: Record<string, FreeTextIntent> = {
  "👋": "greeting",
  "☕": "hospitality",
  "👏": "praise",
  "🔥": "cheer",
  "💪": "cheer",
  "👑": "praise",
  "🏆": "cheer",
  "🌟": "praise",
  "✨": "praise",
  "💎": "praise",
  "😂": "laugh",
  "😅": "apology",
  "😳": "shock",
  "😏": "taunt",
  "😤": "focus",
  "🤝": "good_game",
  "😌": "praise",
  "⚡": "cheer",
  "🎯": "praise",
};

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(0.9999999999, Math.max(0, value));
}

function firstNameOf(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /^bot-/i.test(trimmed)) return null;
  const first = trimmed.split(/\s+/)[0] ?? "";
  return first.length >= 2 ? first.slice(0, 18) : null;
}

function sanitizeControlChars(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeSenderName(raw: string, seat: Seat): string {
  const cleaned = sanitizeControlChars(raw);
  if (!cleaned || /^bot-/i.test(cleaned)) {
    return `لاعب ${seat + 1}`;
  }
  return [...cleaned].slice(0, 30).join("").trim() || `لاعب ${seat + 1}`;
}

function hasBlockedWord(text: string, blockedWords: readonly string[]): boolean {
  if (!blockedWords || blockedWords.length === 0) return false;
  const normalized = normalizeArabicForFilter(text);
  const tokens = normalized.split(/[^a-zA-Z0-9\u0600-\u06FF]+/).filter(Boolean);
  for (const rawWord of blockedWords) {
    if (typeof rawWord !== "string") continue;
    const word = normalizeArabicForFilter(rawWord.trim());
    if (!word) continue;
    if (word.includes(" ")) {
      if (normalized.includes(word)) return true;
    } else if (tokens.includes(word)) {
      return true;
    }
  }
  return false;
}

function createMinimalMatchState(
  roomId: string,
  seatNames: Partial<Record<Seat, string>>,
  botSeats: readonly BotSeatDescriptor[],
): MatchState {
  const namesBySeat: Record<Seat, string> = {
    0: seatNames[0] ?? "لاعب 1",
    1: seatNames[1] ?? "لاعب 2",
    2: seatNames[2] ?? "لاعب 3",
    3: seatNames[3] ?? "لاعب 4",
  };
  for (const bot of botSeats) {
    if (bot.name && !/^bot-/i.test(bot.name)) {
      namesBySeat[bot.seat] = bot.name;
    }
  }
  return {
    matchId: roomId,
    matchMode: "onlineRoom",
    status: "active",
    phase: "playing",
    round: 1,
    targetScore: 31,
    dealerId: 0,
    scores: [0, 0],
    tricksWon: [0, 0],
    ruleset: "standard",
    players: ([0, 1, 2, 3] as Seat[]).map((seat) => ({
      id: seat,
      name: namesBySeat[seat],
      seat,
      team: (seat % 2) as 0 | 1,
      hand: [],
      handCount: 0,
      isHuman: true,
    })),
    bidding: {
      currentPlayer: 0,
      highestBid: null,
      highestBidder: null,
      bids: [],
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      trumpSuit: null,
    },
    trick: { leaderId: 0, plays: [] },
    lastTrick: null,
    matchLog: { bids: [], tricks: [] },
    sequence: 0,
    turnDeadlineAt: null,
    turnTimerSeconds: 20,
    lastRoundSummary: null,
    winnerTeam: null,
  } as unknown as MatchState;
}

export class ServerRoomChatCoordinator {
  private readonly rooms = new Map<string, RoomChatState>();
  private readonly now: () => number;
  private readonly rng: () => number;
  private readonly getBlockedWords: () => readonly string[];
  private readonly botReplyCooldownMs: number;
  private readonly momentCooldownMs: number;
  private readonly botDelayMinMs: number;
  private readonly botDelayMaxMs: number;
  private readonly semanticClassifier?: SemanticClassifierLike;
  private readonly getSemanticConfig?: () => Pick<
    ChatLexiconConfig,
    "semanticFallbackEnabled" | "semanticDailyLimit" | "extraPhrases"
  >;

  constructor(options: ServerRoomChatCoordinatorOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.rng = options.rng ?? Math.random;
    this.getBlockedWords = options.getBlockedWords ?? (() => []);
    this.botReplyCooldownMs = options.botReplyCooldownMs ?? ROOM_CHAT_BOT_REPLY_COOLDOWN_MS;
    this.momentCooldownMs = options.momentCooldownMs ?? ROOM_CHAT_MOMENT_COOLDOWN_MS;
    this.botDelayMinMs = Math.max(0, options.botDelayMinMs ?? ROOM_CHAT_BOT_DELAY_MIN_MS);
    this.botDelayMaxMs = Math.max(
      this.botDelayMinMs,
      options.botDelayMaxMs ?? ROOM_CHAT_BOT_DELAY_MAX_MS,
    );
    this.semanticClassifier = options.semanticClassifier;
    this.getSemanticConfig = options.getSemanticConfig;
  }

  private getOrCreateRoomState(roomId: string): RoomChatState {
    let state = this.rooms.get(roomId);
    if (!state) {
      state = {
        history: [],
        recentTexts: [],
        rateTimestampsBySender: new Map(),
        lastBotReplyAt: 0,
        lastMomentAt: 0,
        lastSpeakerSeat: null,
        pendingTimers: new Set(),
        seq: 0,
      };
      this.rooms.set(roomId, state);
    }
    return state;
  }

  private nextMessageId(state: RoomChatState, nowMs: number): string {
    state.seq += 1;
    return `chat-${nowMs}-${state.seq}`;
  }

  private recordHistory(state: RoomChatState, message: ChatBroadcastMessage): void {
    state.history.push(message);
    if (state.history.length > ROOM_CHAT_HISTORY_MAX) {
      state.history.splice(0, state.history.length - ROOM_CHAT_HISTORY_MAX);
    }
  }

  private recordRecentText(state: RoomChatState, text: string): void {
    if (!text) return;
    state.recentTexts.push(text);
    if (state.recentTexts.length > ROOM_CHAT_RECENT_TEXTS_MAX) {
      state.recentTexts.splice(0, state.recentTexts.length - ROOM_CHAT_RECENT_TEXTS_MAX);
    }
  }

  private computeBotDelayMs(): number {
    const span = this.botDelayMaxMs - this.botDelayMinMs;
    if (span <= 0) return this.botDelayMinMs;
    return Math.round(this.botDelayMinMs + clampUnit(this.rng()) * span);
  }

  private buildCleanMessage(
    state: RoomChatState,
    seat: Seat,
    senderName: string,
    text: string | undefined,
    emoteId: string | undefined,
    timestamp: number,
  ): ChatBroadcastMessage {
    const clean: ChatBroadcastMessage = {
      type: "chat_message",
      id: this.nextMessageId(state, timestamp),
      seat,
      senderName: sanitizeSenderName(senderName, seat),
      timestamp,
    };
    if (text && text.length > 0) clean.text = text;
    if (emoteId && emoteId.length > 0) clean.emoteId = emoteId;
    return clean;
  }

  private checkRateLimit(
    state: RoomChatState,
    senderKey: string,
    nowMs: number,
  ): { ok: true } | { ok: false; retryAfterMs: number } {
    const cutoff = nowMs - ROOM_CHAT_RATE_LIMIT_WINDOW_MS;
    const prev = state.rateTimestampsBySender.get(senderKey) ?? [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= ROOM_CHAT_RATE_LIMIT_MAX) {
      state.rateTimestampsBySender.set(senderKey, active);
      const oldest = active[0];
      return {
        ok: false,
        retryAfterMs: Math.max(250, oldest + ROOM_CHAT_RATE_LIMIT_WINDOW_MS - nowMs),
      };
    }
    state.rateTimestampsBySender.set(senderKey, active);
    return { ok: true };
  }

  private commitRateTimestamp(state: RoomChatState, senderKey: string, nowMs: number): void {
    const cutoff = nowMs - ROOM_CHAT_RATE_LIMIT_WINDOW_MS;
    const active = (state.rateTimestampsBySender.get(senderKey) ?? []).filter((ts) => ts > cutoff);
    active.push(nowMs);
    state.rateTimestampsBySender.set(senderKey, active);
  }

  private pickResponderBot(
    state: RoomChatState,
    bots: readonly BotSeatDescriptor[],
    humanSeat: Seat,
    addressee:
      | { kind: "seat"; seat: Seat }
      | { kind: "partner" }
      | { kind: "opponents" }
      | { kind: "table" },
  ): BotSeatDescriptor | null {
    const eligible = bots.filter((b) => b.seat !== humanSeat);
    if (eligible.length === 0) return null;

    if (addressee.kind === "seat") {
      const named = eligible.find((b) => b.seat === addressee.seat);
      if (named) return named;
    }

    const partnerSeat = ((humanSeat + 2) % 4) as Seat;
    if (addressee.kind === "partner") {
      const partner = eligible.find((b) => b.seat === partnerSeat);
      if (partner) return partner;
    }

    if (addressee.kind === "opponents") {
      const opps = eligible.filter((b) => b.seat % 2 !== humanSeat % 2);
      const oppPool = opps.filter((b) => b.seat !== state.lastSpeakerSeat);
      const pool = oppPool.length > 0 ? oppPool : opps;
      if (pool.length > 0) {
        return pool[Math.floor(clampUnit(this.rng()) * pool.length)];
      }
    }

    const nonRepeat = eligible.filter((b) => b.seat !== state.lastSpeakerSeat);
    const pool = nonRepeat.length > 0 ? nonRepeat : eligible;
    return pool[Math.floor(clampUnit(this.rng()) * pool.length)];
  }

  private buildReplyFromIntent(
    roomId: string,
    state: RoomChatState,
    responder: BotSeatDescriptor,
    intent: FreeTextIntent,
    senderSeat: Seat | null,
    senderName: string | null,
    nowMs: number,
    opts?: {
      queryTopic?: FreeTextQueryTopic;
      matchState?: MatchState;
      forcedFallbackMoment?: RoomChatMoment;
    },
  ): ScheduledBotReply | null {
    const isPartner = senderSeat === null ? true : responder.seat % 2 === senderSeat % 2;
    const matchState = opts?.matchState;
    const responderTeam = (responder.seat % 2) as 0 | 1;
    const otherTeam = (1 - responderTeam) as 0 | 1;
    const responderAhead = matchState
      ? matchState.scores[responderTeam] > matchState.scores[otherTeam]
      : false;

    const roundFacts = matchState
      ? {
          trumpSuit: matchState.bidding.trumpSuit,
          highestBid: matchState.bidding.highestBid,
          bidderIsResponderTeam:
            matchState.bidding.highestBidder !== null &&
            matchState.bidding.highestBidder % 2 === responderTeam,
          responderScore: matchState.scores[responderTeam],
          otherScore: matchState.scores[otherTeam],
          responderTricks: matchState.tricksWon[responderTeam],
          turnPlayerName: null,
          isSenderTurn: false,
          tricksRemaining: null,
        }
      : undefined;

    const selected = selectFreeTextReply({
      personaId: responder.personaId ?? "walid",
      intent,
      queryTopic: opts?.queryTopic,
      roundFacts,
      isPartner,
      responderAhead,
      speakerName: firstNameOf(senderName),
      recentTexts: state.recentTexts,
      rng: this.rng,
    });

    let replyText = selected?.text ?? "";
    let replyEmote = selected?.emoji;

    if (!replyText && opts?.forcedFallbackMoment) {
      const bank = MOMENT_FALLBACK_LINES[opts.forcedFallbackMoment];
      const fresh = bank.filter((line) => !state.recentTexts.includes(line));
      const pool = fresh.length > 0 ? fresh : bank;
      replyText = pool[Math.floor(clampUnit(this.rng()) * pool.length)];
    }

    if (!replyText) return null;

    // Strip any accidental unresolved template tokens.
    replyText = replyText
      .replace(/\{name\}|\{trump\}|\{bid\}|\{myScore\}|\{theirScore\}|\{myTricks\}|\{turnPlayer\}|\{remaining\}/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!replyText) return null;

    const delayMs = this.computeBotDelayMs();
    const executeAt = nowMs + delayMs;
    const message = this.buildCleanMessage(
      state,
      responder.seat,
      responder.name,
      replyText,
      replyEmote,
      executeAt,
    );

    this.recordRecentText(state, replyText);
    state.lastSpeakerSeat = responder.seat;

    return {
      roomId,
      delayMs,
      executeAt,
      message,
      intent: opts?.forcedFallbackMoment ? "moment" : intent,
    };
  }

  /**
   * Handles a human player's chat message in isolation for `roomId`.
   * Enforces: <= 160 chars, 3 msgs / 10s per player, blocked words, senderName sanitization,
   * zero bot-leak, and optional delayed bot reply (1.2–3.0s) when `enabled` is true.
   */
  public handleHumanMessage(
    roomId: string,
    seat: Seat,
    senderName: string,
    text?: string,
    emoteId?: string,
    botSeats: readonly BotSeatDescriptor[] = [],
    enabled = true,
    options?: HandleHumanMessageOptions,
  ): HandleHumanMessageResult {
    const nowMs = this.now();
    const state = this.getOrCreateRoomState(roomId);
    const senderKey = options?.senderKey?.trim() || `seat:${seat}`;

    const rate = this.checkRateLimit(state, senderKey, nowMs);
    if (!rate.ok) {
      return {
        broadcast: null,
        error: "أرسلت رسائل كثيرة. انتظر قليلاً.",
        errorCode: "CHAT_RATE_LIMITED",
        retryAfterMs: rate.retryAfterMs,
      };
    }

    const rawText = typeof text === "string" ? text : "";
    const cleanedText = sanitizeControlChars(rawText);
    const cleanEmote =
      typeof emoteId === "string" ? sanitizeControlChars(emoteId).slice(0, 32) || undefined : undefined;

    if ([...cleanedText].length > ROOM_CHAT_MAX_LENGTH) {
      return {
        broadcast: null,
        error: `الرسالة طويلة جدًا (الحد الأقصى ${ROOM_CHAT_MAX_LENGTH} حرفًا).`,
        errorCode: "CHAT_TOO_LONG",
      };
    }

    if (!cleanedText && !cleanEmote) {
      return {
        broadcast: null,
        error: "الرسالة فارغة.",
        errorCode: "CHAT_EMPTY",
      };
    }

    const blockedWords = options?.blockedWords ?? this.getBlockedWords();
    if (cleanedText && hasBlockedWord(cleanedText, blockedWords)) {
      return {
        broadcast: null,
        error: CHAT_BLOCKED_MESSAGE,
        errorCode: "CHAT_BLOCKED",
      };
    }

    this.commitRateTimestamp(state, senderKey, nowMs);

    const broadcast = this.buildCleanMessage(
      state,
      seat,
      senderName,
      cleanedText || undefined,
      cleanEmote,
      nowMs,
    );
    this.recordHistory(state, broadcast);

    if (!enabled || botSeats.length === 0) {
      return { broadcast };
    }

    if (nowMs - state.lastBotReplyAt < this.botReplyCooldownMs) {
      return { broadcast };
    }

    const matchState =
      options?.matchState ??
      createMinimalMatchState(
        roomId,
        { [seat]: broadcast.senderName, ...(options?.seatNames ?? {}) },
        botSeats,
      );

    let intent: FreeTextIntent = "fallback";
    let queryTopic: FreeTextQueryTopic | undefined;
    let addressee:
      | { kind: "seat"; seat: Seat }
      | { kind: "partner" }
      | { kind: "opponents" }
      | { kind: "table" } = { kind: "table" };

    if (cleanedText) {
      const analysis = analyzeFreeTextMessage(cleanedText, matchState, seat);
      intent = analysis.intent;
      queryTopic = analysis.queryTopic;
      addressee = analysis.addressee;
    } else if (cleanEmote) {
      intent = EMOTE_INTENT_MAP[cleanEmote] ?? "praise";
      addressee = intent === "taunt" ? { kind: "opponents" } : { kind: "table" };
    }

    const responder = this.pickResponderBot(state, botSeats, seat, addressee);
    if (!responder) {
      return { broadcast };
    }

    const scheduledBotReply = this.buildReplyFromIntent(
      roomId,
      state,
      responder,
      intent,
      seat,
      broadcast.senderName,
      nowMs,
      { queryTopic, matchState },
    );

    if (!scheduledBotReply) {
      return { broadcast };
    }

    state.lastBotReplyAt = nowMs;
    return { broadcast, scheduledBotReply };
  }

  /**
   * Optional async semantic classification fallback using `server/chat-semantic-classifier.ts`.
   * Never mutates global chat singletons and never blocks the human message broadcast.
   */
  public async classifyWithSemanticFallback(
    text: string,
  ): Promise<SemanticClassifyResult | null> {
    if (!this.semanticClassifier || !this.getSemanticConfig) return null;
    try {
      const cfg = this.getSemanticConfig();
      if (!cfg.semanticFallbackEnabled) return null;
      return await this.semanticClassifier.classify(text, cfg);
    } catch {
      return null;
    }
  }

  /**
   * Builds a delayed reply from an async semantic intent result without blocking the human broadcast.
   * Respects per-room bot reply cooldown and `botChatEnabled`.
   */
  public buildReplyForSemanticIntent(
    roomId: string,
    intent: FreeTextIntent,
    senderSeat: Seat,
    senderName: string,
    botSeats: readonly BotSeatDescriptor[],
    enabled = true,
    options?: {
      matchState?: MatchState;
      seatNames?: Partial<Record<Seat, string>>;
      ignoreCooldown?: boolean;
    },
  ): ScheduledBotReply | null {
    if (!enabled || botSeats.length === 0 || intent === "fallback") return null;
    const nowMs = this.now();
    const state = this.getOrCreateRoomState(roomId);
    if (!options?.ignoreCooldown && nowMs - state.lastBotReplyAt < this.botReplyCooldownMs) {
      return null;
    }
    const cleanSenderName = sanitizeSenderName(senderName, senderSeat);
    const matchState =
      options?.matchState ??
      createMinimalMatchState(
        roomId,
        { [senderSeat]: cleanSenderName, ...(options?.seatNames ?? {}) },
        botSeats,
      );
    const addressee:
      | { kind: "seat"; seat: Seat }
      | { kind: "partner" }
      | { kind: "opponents" }
      | { kind: "table" } = intent === "taunt" ? { kind: "opponents" } : { kind: "table" };
    const responder = this.pickResponderBot(state, botSeats, senderSeat, addressee);
    if (!responder) return null;
    const reply = this.buildReplyFromIntent(
      roomId,
      state,
      responder,
      intent,
      senderSeat,
      cleanSenderName,
      nowMs,
      { matchState },
    );
    if (!reply) return null;
    state.lastBotReplyAt = nowMs;
    return reply;
  }

  /**
   * Generates a delayed simulated player reaction to a notable match moment.
   * Enforces per-room moment cooldown and `1.2–3.0s` delay.
   */
  public handleMatchMoment(
    roomId: string,
    moment: RoomChatMoment,
    botSeats: readonly BotSeatDescriptor[],
    enabled = true,
    options?: HandleMatchMomentOptions,
  ): ScheduledBotReply | null {
    if (!enabled || botSeats.length === 0) return null;
    const nowMs = this.now();
    const state = this.getOrCreateRoomState(roomId);

    if (state.lastMomentAt > 0 && nowMs - state.lastMomentAt < this.momentCooldownMs) {
      return null;
    }

    let responder: BotSeatDescriptor | undefined;
    if (options?.preferredSeat !== undefined) {
      responder = botSeats.find((b) => b.seat === options.preferredSeat);
    }
    if (!responder) {
      const nonRepeat = botSeats.filter((b) => b.seat !== state.lastSpeakerSeat);
      const pool = nonRepeat.length > 0 ? nonRepeat : botSeats;
      responder = pool[Math.floor(clampUnit(this.rng()) * pool.length)];
    }
    if (!responder) return null;

    const intent = MOMENT_INTENT_MAP[moment];
    const reply = this.buildReplyFromIntent(
      roomId,
      state,
      responder,
      intent,
      null,
      null,
      nowMs,
      {
        matchState: options?.matchState,
        forcedFallbackMoment: moment,
      },
    );
    if (!reply) return null;

    state.lastMomentAt = nowMs;
    return reply;
  }

  /**
   * Creates a sanitized greeting message for a simulated player joining a room (e.g. via invite).
   */
  public createBotGreetingMessage(
    roomId: string,
    seat: Seat,
    botName: string,
    greetingText?: string,
  ): ChatBroadcastMessage | null {
    const nowMs = this.now();
    const state = this.getOrCreateRoomState(roomId);
    const cleanText = greetingText
      ? sanitizeControlChars(greetingText).slice(0, ROOM_CHAT_MAX_LENGTH)
      : MOMENT_FALLBACK_LINES.greeting[
          Math.floor(clampUnit(this.rng()) * MOMENT_FALLBACK_LINES.greeting.length)
        ];
    if (!cleanText) return null;

    const message = this.buildCleanMessage(state, seat, botName, cleanText, undefined, nowMs);
    this.recordHistory(state, message);
    this.recordRecentText(state, cleanText);
    state.lastSpeakerSeat = seat;
    return message;
  }

  /**
   * Schedules delivery of a `ScheduledBotReply` using a room-tracked timer.
   * Cancelled automatically if `destroyRoom(roomId)` or `destroy()` is called.
   */
  public scheduleReply(
    roomId: string,
    reply: ScheduledBotReply,
    onFire: (message: ChatBroadcastMessage) => void,
  ): () => void {
    const state = this.getOrCreateRoomState(roomId);
    let cancelled = false;
    const timer = setTimeout(() => {
      state.pendingTimers.delete(timer);
      if (cancelled || this.rooms.get(roomId) !== state) return;
      this.recordHistory(state, reply.message);
      onFire(reply.message);
    }, reply.delayMs);
    timer.unref?.();
    state.pendingTimers.add(timer);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      state.pendingTimers.delete(timer);
    };
  }

  public getRoomHistory(roomId: string): readonly ChatBroadcastMessage[] {
    const state = this.rooms.get(roomId);
    if (!state) return [];
    return state.history.slice();
  }

  public destroyRoom(roomId: string): void {
    const state = this.rooms.get(roomId);
    if (!state) return;
    for (const timer of state.pendingTimers) {
      clearTimeout(timer);
    }
    state.pendingTimers.clear();
    this.rooms.delete(roomId);
  }

  public destroy(): void {
    for (const roomId of Array.from(this.rooms.keys())) {
      this.destroyRoom(roomId);
    }
  }
}
