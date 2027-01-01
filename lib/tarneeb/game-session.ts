import { advanceTrick, claimRemainingTricks, createDeck, createHomeState, createNetworkRound, legalCards, selectTrump, submitBid, playCard, teamOf } from "./engine";
import { randomInt } from "node:crypto";
import { chooseAiBid, chooseAiCard, chooseAiTrump } from "./ai";
import { toStrictPersonaId } from "./personas";
import { buildFairAiView, stateForViewer } from "./local-room-utils";
import type { IntentPayload } from "./network-protocol";
import { CLASSIC_MAJLIS_RULES, type MajlisRulesConfig } from "./rulesets";
import type {
  AiPersonaId,
  Card,
  MatchEvent,
  MatchEventType,
  MatchState,
  NetworkPlayerConfig,
  PlayerSession,
  Seat,
  Suit,
  TarneebRuleset,
} from "./types";

export interface GameSessionOptions {
  matchId?: string;
  roomId?: string;
  targetScore?: 31 | 41 | 61;
  ruleset?: TarneebRuleset;
  majlisRules?: MajlisRulesConfig;
  turnTimerSeconds?: number;
  reconnectGraceMs?: number;
  onStateChange?: (state: MatchState) => void;
  onEvent?: (event: MatchEvent) => void;
}

/**
 * من يملك حق التقدم بالمباراة (nextTrick/nextRound). تُمرَّر من طبقة النقل
 * التي تعرف المضيف؛ حركات bid/trump/playCard تبقى مربوطة بالدور لا بالمضيف.
 */
export interface IntentAuthority {
  hostSeat: Seat | null;
}

/** حد ذاكرة منع تكرار الطلبات لكل مقعد (LRU بسيط بالإدخال). */
const MAX_RECENT_REQUESTS_PER_SEAT = 50;

function generateRandomToken(length = 16): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let token = "";
  for (let i = 0; i < length; i++) {
    token += chars.charAt(randomInt(chars.length));
  }
  return token;
}

export class GameSession {
  readonly matchId: string;
  readonly roomId: string;
  readonly targetScore: 31 | 41 | 61;
  readonly ruleset: TarneebRuleset;
  readonly majlisRules: MajlisRulesConfig;
  readonly turnTimerSeconds: number;
  readonly reconnectGraceMs: number;

  private _state: MatchState;
  private readonly _sessions: Map<Seat, PlayerSession> = new Map();
  private readonly _events: MatchEvent[] = [];
  /**
   * تسلسل الحالة: يعكس engine sequence فقط (للمزامنة). مستقل تمامًا عن
   * تسلسل الأحداث أدناه — لا يجوز الخلط بينهما.
   */
  private _sequence = 0;
  /** تسلسل الأحداث: عدّاد رتيب مستقل يزيد مع كل حدث مُسجَّل فقط. */
  private _eventSequence = 0;
  /**
   * ذاكرة منع التكرار: آخر requestId لكل مقعد مع نتيجته. التكرار يُردّ
   * بالنتيجة المحفوظة دون أي تغيير للحالة أو حدث جديد. محدودة الحجم
   * حتى لا تتسرب الذاكرة (LRU بترتيب الإدخال).
   */
  private readonly _recentRequests = new Map<Seat, Map<string, { success: boolean; error?: string }>>();
  private _turnTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly _onStateChange?: (state: MatchState) => void;
  private readonly _onEvent?: (event: MatchEvent) => void;

  constructor(options: GameSessionOptions = {}) {
    this.matchId = options.matchId ?? `match-${Date.now()}`;
    this.roomId = options.roomId ?? `room-${generateRandomToken(6)}`;
    this.targetScore = options.targetScore ?? 31;
    this.ruleset = options.ruleset ?? (`tarneeb${this.targetScore}` as TarneebRuleset);
    this.majlisRules = options.majlisRules ?? CLASSIC_MAJLIS_RULES;
    this.turnTimerSeconds = options.turnTimerSeconds ?? 0;
    this.reconnectGraceMs = options.reconnectGraceMs ?? 120_000;
    this._onStateChange = options.onStateChange;
    this._onEvent = options.onEvent;

    this._state = createHomeState({
      targetScore: this.targetScore,
      ruleset: this.ruleset,
      matchId: this.matchId,
      majlisRules: this.majlisRules,
    });
    this._state.roomId = this.roomId;

    this.recordEvent("match_created", undefined, {
      matchId: this.matchId,
      roomId: this.roomId,
      targetScore: this.targetScore,
      ruleset: this.ruleset,
    });
  }

  get state(): MatchState {
    return this._state;
  }

  get sequence(): number {
    return this._sequence;
  }

  get events(): MatchEvent[] {
    return [...this._events];
  }

  getSession(seat: Seat): PlayerSession | undefined {
    return this._sessions.get(seat);
  }

  /**
   * هل انتهت مهلة إعادة اتصال مقعد منقطع؟ تُستخدم من طبقة النقل لإعادة
   * المقعد المنتهي إلى حالته الاحتياطية (بوت) بدل إبقائه عالقًا.
   */
  isReconnectExpired(seat: Seat): boolean {
    const session = this._sessions.get(seat);
    return !!session && !session.connected && session.reconnectDeadline !== null && Date.now() > session.reconnectDeadline;
  }

  getAllSessions(): PlayerSession[] {
    return Array.from(this._sessions.values());
  }

  /**
   * Resets or registers a player seat in the session, generating a session reconnectToken.
   */
  joinSeat(seat: Seat, name: string, playerId?: string): PlayerSession {
    const session: PlayerSession = {
      playerId: playerId ?? `player-${seat}-${generateRandomToken(6)}`,
      reconnectToken: generateRandomToken(16),
      seat,
      name,
      connected: true,
      lastSeen: Date.now(),
      reconnectDeadline: null,
    };
    this._sessions.set(seat, session);
    this.recordEvent("player_joined", session.playerId, { seat, name });
    return session;
  }

  /**
   * يزيل جلسة مقعد قبل بدء المباراة (عند تبديل المقاعد أو الإخراج في الردهة).
   */
  leaveSeat(seat: Seat): boolean {
    if (this._state.phase !== "home") return false;
    return this._sessions.delete(seat);
  }

  /**
   * Disconnects a seat while preserving seat ownership for the reconnect grace period.
   */
  disconnectPlayer(seat: Seat): boolean {
    const session = this._sessions.get(seat);
    if (!session) return false;

    session.connected = false;
    session.lastSeen = Date.now();
    session.reconnectDeadline = Date.now() + this.reconnectGraceMs;

    this.recordEvent("player_disconnected", session.playerId, { seat });
    return true;
  }

  /**
   * Reconnects a returning player to their seat using their reconnectToken.
   */
  reconnectPlayer(seat: Seat, reconnectToken: string): { success: boolean; viewerState?: MatchState; error?: string } {
    const session = this._sessions.get(seat);
    if (!session) {
      return { success: false, error: "المقعد غير موجود في الجلسة." };
    }

    if (session.reconnectToken !== reconnectToken) {
      return { success: false, error: "رمز إعادة الاتصال غير صالح." };
    }

    if (session.reconnectDeadline !== null && Date.now() > session.reconnectDeadline) {
      return { success: false, error: "انتهت مهلة إعادة الاتصال المسموحة." };
    }

    session.connected = true;
    session.lastSeen = Date.now();
    session.reconnectDeadline = null;

    this.recordEvent("player_reconnected", session.playerId, { seat });

    const viewerState = this.getViewerState(seat);
    return { success: true, viewerState };
  }

  /**
   * Starts a new network match using the given seat configurations.
   * Idempotent guard: only a "home"-phase session may start; any other
   * call is a no-op returning the current state (never resets a live match).
   */
  startMatch(playerConfigs: Record<Seat, NetworkPlayerConfig>): MatchState {
    if (this._state.phase !== "home") {
      return this._state;
    }
    this._recentRequests.clear();    this._state = createNetworkRound(this._state, playerConfigs, true, {
      targetScore: this.targetScore,
      ruleset: this.ruleset,
      matchId: this.matchId,
      roomId: this.roomId,
      majlisRules: this.majlisRules,
    });
    this._sequence = this._state.sequence;
    this.recordEvent("match_started", undefined, { round: this._state.round });
    this.armTurnTimer();
    this._onStateChange?.(this._state);
    return this._state;
  }

  /**
   * Server-authoritative intent handler. Mutations advance only on fresh
   * requestIds; repeats return the recorded outcome without re-executing.
   */
  handleIntent(
    seat: Seat,
    intent: IntentPayload,
    requestId?: string,
    authority?: IntentAuthority,
  ): { success: boolean; error?: string; state?: MatchState } {
    const session = this._sessions.get(seat);
    if (this._state.phase === "home") {
      return { success: false, error: "المباراة لم تبدأ بعد." };
    }

    if (requestId) {
      const cached = this._recentRequests.get(seat)?.get(requestId);
      if (cached) {
        return { ...cached, state: this._state };
      }
    }
    const remember = (outcome: { success: boolean; error?: string }) => {
      if (!requestId) return outcome;
      let seatCache = this._recentRequests.get(seat);
      if (!seatCache) {
        seatCache = new Map();
        this._recentRequests.set(seat, seatCache);
      }
      seatCache.set(requestId, outcome);
      while (seatCache.size > MAX_RECENT_REQUESTS_PER_SEAT) {
        const oldest = seatCache.keys().next();
        if (oldest.done) break;
        seatCache.delete(oldest.value);
      }
      return outcome;
    };

    switch (intent.type) {
      case "bid": {
        if (this._state.phase !== "bidding") {
          return { success: false, error: "ليست مرحلة المزايدة." };
        }
        if (this._state.bidding.currentPlayer !== seat) {
          return { success: false, error: "ليس دورك في المزايدة." };
        }

        const prevPhase = this._state.phase;
        const nextState = submitBid(this._state, seat, intent.bid);
        if (nextState === this._state) {
          return { success: false, error: "قيمة المزايدة غير قانونية." };
        }

        this._state = nextState;
        this._sequence = this._state.sequence;
        this.recordEvent("bid_submitted", session?.playerId, { seat, bid: intent.bid, requestId });

        if (this._state.phase === "trump") {
          this.recordEvent("bid_submitted", session?.playerId, {
            seat,
            highestBidder: this._state.bidding.highestBidder,
            highestBid: this._state.bidding.highestBid,
          });
        }

        this.armTurnTimer();
        this._onStateChange?.(this._state);
        return { ...remember({ success: true }), state: this._state };
      }

      case "trump": {
        if (this._state.phase !== "trump") {
          return { success: false, error: "ليست مرحلة اختيار الطرنيب." };
        }
        if (this._state.bidding.highestBidder !== seat) {
          return { success: false, error: "صاحب أعلى طلب فقط هو من يختار الطرنيب." };
        }

        const nextState = selectTrump(this._state, seat, intent.suit);
        if (nextState === this._state) {
          return { success: false, error: "تعذر اختيار الطرنيب." };
        }

        this._state = nextState;
        this._sequence = this._state.sequence;
        this.recordEvent("trump_selected", session?.playerId, { seat, suit: intent.suit, requestId });
        this.armTurnTimer();
        this._onStateChange?.(this._state);
        return { ...remember({ success: true }), state: this._state };
      }

      case "playCard": {
        if (this._state.phase !== "playing") {
          return { success: false, error: "ليست مرحلة لعب الورق." };
        }

        const expectedPlayer = this._state.trick.plays.length === 0
          ? this._state.trick.leaderId
          : ((this._state.trick.plays.at(-1)!.playerId + 1) % 4) as Seat;

        if (expectedPlayer !== seat) {
          return { success: false, error: "ليس دورك في اللعب." };
        }

        const player = this._state.players[seat];
        if (!player) {
          return { success: false, error: "اللاعب غير موجود." };
        }

        const card = player.hand.find((item) => item.id === intent.cardId);
        if (!card) {
          return { success: false, error: "الورقة ليست في يدك." };
        }

        const validCards = legalCards(player.hand, this._state.trick);
        if (!validCards.some((item) => item.id === card.id)) {
          return { success: false, error: "ورقة غير قانونية؛ يجب اتباع النوع المطلوب." };
        }

        const nextState = playCard(this._state, seat, intent.cardId);
        if (nextState === this._state) {
          return { success: false, error: "حركة غير مسموحة." };
        }

        this._state = nextState;
        this._sequence = this._state.sequence;
        this.recordEvent("card_played", session?.playerId, { seat, cardId: intent.cardId, requestId });

        if (this._state.phase === "trickResult") {
          const completedNumber = this._state.matchLog.tricks.at(-1)?.trickNumber
            ?? this._state.tricksWon[0] + this._state.tricksWon[1];
          this.recordEvent("trick_completed", undefined, {
            trickNumber: completedNumber,
            winnerId: this._state.lastTrick?.winnerId,
          });
        }

        if (this._state.phase === "roundResult") {
          this.recordEvent("round_completed", undefined, {
            round: this._state.round,
            scores: this._state.scores,
          });
          if (this._state.status === "completed") {
            this.recordEvent("match_completed", undefined, {
              scores: this._state.scores,
              targetScore: this.targetScore,
            });
          }
        }

        this.armTurnTimer();
        this._onStateChange?.(this._state);
        return { ...remember({ success: true }), state: this._state };
      }

      case "nextTrick": {
        if (this._state.phase !== "trickResult") {
          return { success: false, error: "اللمّة لم تنتهِ بعد." };
        }
        if (!authority || authority.hostSeat === null || authority.hostSeat !== seat) {
          return { success: false, error: "تقديم اللمّة من صلاحية المضيف فقط." };
        }
        this._state = advanceTrick(this._state);
        this._sequence = this._state.sequence;
        this.armTurnTimer();
        this._onStateChange?.(this._state);
        return { ...remember({ success: true }), state: this._state };
      }

      case "nextRound": {
        if (this._state.phase !== "roundResult") {
          return { success: false, error: "الجولة لم تنتهِ بعد." };
        }
        if (this._state.status === "completed") {
          return { success: false, error: "المباراة مكتملة ولا يمكن بدء جولة جديدة." };
        }
        if (!authority || authority.hostSeat === null || authority.hostSeat !== seat) {
          return { success: false, error: "بدء الجولة من صلاحية المضيف فقط." };
        }
        const playerConfig = this._state.players.reduce<Record<Seat, NetworkPlayerConfig>>((config, player) => {
          config[player.id] = { name: player.name, isHuman: player.isHuman, personaId: toStrictPersonaId(player.personaId) };
          return config;
        }, {} as Record<Seat, NetworkPlayerConfig>);

        this._state = createNetworkRound(this._state, playerConfig, false, {
          targetScore: this.targetScore,
          ruleset: this.ruleset,
          matchId: this.matchId,
          roomId: this.roomId,
        });
        this._recentRequests.clear();
        this._sequence = this._state.sequence;
        this.recordEvent("round_started", undefined, { round: this._state.round });
        this.armTurnTimer();
        this._onStateChange?.(this._state);
        return { ...remember({ success: true }), state: this._state };
      }

      case "claimRemaining": {
        if (this._state.phase !== "playing") {
          return { success: false, error: "ليست مرحلة لعب الورق." };
        }
        if (this._state.trick.plays.length !== 0 || this._state.trick.leaderId !== seat) {
          return { success: false, error: "يمكن لمّ الباقي فقط عند قيادة اللطشة." };
        }
        const nextState = claimRemainingTricks(this._state, seat);
        if (nextState === this._state) {
          return { success: false, error: "الفوز ببقية اللطوش غير مضمون بالأوراق الظاهرة." };
        }
        this._state = nextState;
        this._sequence = this._state.sequence;
        this.recordEvent("round_completed", session?.playerId, {
          round: this._state.round,
          scores: this._state.scores,
          claimedBySeat: seat,
        });
        if (this._state.status === "completed") {
          this.recordEvent("match_completed", undefined, {
            scores: this._state.scores,
            targetScore: this.targetScore,
          });
        }
        this.armTurnTimer();
        this._onStateChange?.(this._state);
        return { ...remember({ success: true }), state: this._state };
      }

      default:
        return { success: false, error: "نوع الأمر غير مدعوم في هذه المرحلة." };
    }
  }

  /**
   * Generates a sanitized MatchState projected for the specified viewer seat,
   * guaranteeing 0% card leakage for all opponents.
   */
  getViewerState(viewerSeat: Seat): MatchState {
    // قبل بدء المباراة لا توجد أيدٍ أصلًا — تُرجع الحالة كما هي بأمان.
    if (!this._state.players || this._state.players.length !== 4) {
      return this._state;
    }
    const projected = stateForViewer(this._state, viewerSeat);
    // Double safeguard: force opponent hand array to empty
    if (projected.players && projected.players.length === 4) {
      projected.players = projected.players.map((player) => {
        if (player.seat !== 0) {
          return { ...player, hand: [] };
        }
        return player;
      });
    }
    return projected;
  }

  /**
   * Server-authoritative timer management.
   */
  private armTurnTimer() {
    if (this._turnTimer) {
      clearTimeout(this._turnTimer);
      this._turnTimer = null;
    }

    if (this.turnTimerSeconds <= 0 || this._state.status === "completed" || this._state.phase === "home") {
      this._state.turnStartedAt = null;
      this._state.turnDeadline = null;
      return;
    }

    const now = Date.now();
    this._state.turnStartedAt = now;
    this._state.turnDeadline = now + this.turnTimerSeconds * 1000;

    this._turnTimer = setTimeout(() => {
      this.handleTurnTimeout();
    }, this.turnTimerSeconds * 1000);
    this._turnTimer.unref?.();
  }

  /**
   * Applies the server-authoritative rule when a turn timer expires.
   */
  handleTurnTimeout() {
    if (this._state.phase === "bidding") {
      const seat = this._state.bidding.currentPlayer;
      this.recordEvent("turn_timeout", undefined, { seat, phase: "bidding" });
      // Forced pass (or 7 if forced opening)
      this.handleIntent(seat, { type: "bid", bid: null });
      return;
    }

    if (this._state.phase === "trump") {
      const bidder = this._state.bidding.highestBidder;
      if (bidder !== null) {
        this.recordEvent("turn_timeout", undefined, { seat: bidder, phase: "trump" });
        const player = this._state.players[bidder];
        let chosenSuit: Suit | null = null;
        try {
          chosenSuit = chooseAiTrump(player.hand, "متوازن", "متوازن");
        } catch {
          chosenSuit = null;
        }
        if (!chosenSuit) {
          const suitCounts: Record<Suit, number> = { spades: 0, hearts: 0, clubs: 0, diamonds: 0 };
          player.hand.forEach((card) => { suitCounts[card.suit] += 1; });
          chosenSuit = (Object.keys(suitCounts) as Suit[]).sort((a, b) => suitCounts[b] - suitCounts[a])[0];
        }
        this.handleIntent(bidder, { type: "trump", suit: chosenSuit });
      }
      return;
    }

    if (this._state.phase === "playing") {
      const current = this._state.trick.plays.length === 0
        ? this._state.trick.leaderId
        : ((this._state.trick.plays.at(-1)!.playerId + 1) % 4) as Seat;

      this.recordEvent("turn_timeout", undefined, { seat: current, phase: "playing" });
      const player = this._state.players[current];
      const valid = legalCards(player.hand, this._state.trick);
      if (valid.length > 0) {
        let chosenCard: Card | null = null;
        if (this._state.bidding.trumpSuit) {
          try {
            const { view, aiSeat } = buildFairAiView(this._state, current);
            const candidate = chooseAiCard(view, aiSeat, "متوازن", "متوازن");
            if (valid.some((card) => card.id === candidate.id)) {
              chosenCard = candidate;
            }
          } catch {
            chosenCard = null;
          }
        }
        const cardToPlay = chosenCard ?? [...valid].sort((a, b) => a.rank - b.rank)[0];
        this.handleIntent(current, { type: "playCard", cardId: cardToPlay.id });
      }
    }
  }

  private recordEvent(eventType: MatchEventType, playerId?: string, payload: Record<string, unknown> = {}) {
    const event: MatchEvent = {
      sequence: ++this._eventSequence,
      timestamp: Date.now(),
      matchId: this.matchId,
      playerId,
      eventType,
      payload,
    };
    this._events.push(event);
    this._onEvent?.(event);
  }

  destroy() {
    if (this._turnTimer) {
      clearTimeout(this._turnTimer);
      this._turnTimer = null;
    }
  }
}
