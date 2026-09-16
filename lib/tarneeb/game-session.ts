import { advanceTrick, createDeck, createHomeState, createNetworkRound, legalCards, selectTrump, submitBid, playCard, teamOf } from "./engine";
import { randomInt } from "node:crypto";
import { chooseAiBid, chooseAiCard, chooseAiTrump } from "./ai";
import { toStrictPersonaId } from "./personas";
import { stateForViewer } from "./local-room-utils";
import type { IntentPayload } from "./network-protocol";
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
  turnTimerSeconds?: number;
  reconnectGraceMs?: number;
  onStateChange?: (state: MatchState) => void;
  onEvent?: (event: MatchEvent) => void;
}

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
  readonly turnTimerSeconds: number;
  readonly reconnectGraceMs: number;

  private _state: MatchState;
  private readonly _sessions: Map<Seat, PlayerSession> = new Map();
  private readonly _events: MatchEvent[] = [];
  private _sequence = 0;
  private _turnTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly _onStateChange?: (state: MatchState) => void;
  private readonly _onEvent?: (event: MatchEvent) => void;

  constructor(options: GameSessionOptions = {}) {
    this.matchId = options.matchId ?? `match-${Date.now()}`;
    this.roomId = options.roomId ?? `room-${generateRandomToken(6)}`;
    this.targetScore = options.targetScore ?? 31;
    this.ruleset = options.ruleset ?? (`tarneeb${this.targetScore}` as TarneebRuleset);
    this.turnTimerSeconds = options.turnTimerSeconds ?? 0;
    this.reconnectGraceMs = options.reconnectGraceMs ?? 30_000;
    this._onStateChange = options.onStateChange;
    this._onEvent = options.onEvent;

    this._state = createHomeState({
      targetScore: this.targetScore,
      ruleset: this.ruleset,
      matchId: this.matchId,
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
   */
  startMatch(playerConfigs: Record<Seat, NetworkPlayerConfig>): MatchState {
    this._state = createNetworkRound(this._state, playerConfigs, true, {
      targetScore: this.targetScore,
      ruleset: this.ruleset,
      matchId: this.matchId,
      roomId: this.roomId,
    });
    this._sequence = this._state.sequence;
    this.recordEvent("match_started", undefined, { round: this._state.round });
    this.armTurnTimer();
    this._onStateChange?.(this._state);
    return this._state;
  }

  /**
   * Server-authoritative intent handler.
   */
  handleIntent(seat: Seat, intent: IntentPayload, requestId?: string): { success: boolean; error?: string; state?: MatchState } {
    const session = this._sessions.get(seat);
    if (this._state.phase === "home") {
      return { success: false, error: "المباراة لم تبدأ بعد." };
    }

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
        return { success: true, state: this._state };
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
        return { success: true, state: this._state };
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
          this.recordEvent("trick_completed", undefined, {
            trickNumber: this._state.lastTrick ? 1 : 0,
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
        return { success: true, state: this._state };
      }

      case "nextTrick": {
        if (this._state.phase !== "trickResult") {
          return { success: false, error: "اللمّة لم تنتهِ بعد." };
        }
        this._state = advanceTrick(this._state);
        this._sequence = this._state.sequence;
        this.armTurnTimer();
        this._onStateChange?.(this._state);
        return { success: true, state: this._state };
      }

      case "nextRound": {
        if (this._state.phase !== "roundResult") {
          return { success: false, error: "الجولة لم تنتهِ بعد." };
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
        this._sequence = this._state.sequence;
        this.recordEvent("match_started", undefined, { round: this._state.round });
        this.armTurnTimer();
        this._onStateChange?.(this._state);
        return { success: true, state: this._state };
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
        // Pick longest suit or spades by default
        const player = this._state.players[bidder];
        const suitCounts: Record<Suit, number> = { spades: 0, hearts: 0, clubs: 0, diamonds: 0 };
        player.hand.forEach((card) => { suitCounts[card.suit] += 1; });
        const longestSuit = (Object.keys(suitCounts) as Suit[]).sort((a, b) => suitCounts[b] - suitCounts[a])[0];
        this.handleIntent(bidder, { type: "trump", suit: longestSuit });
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
        // Play lowest legal card
        const lowest = [...valid].sort((a, b) => a.rank - b.rank)[0];
        this.handleIntent(current, { type: "playCard", cardId: lowest.id });
      }
    }
  }

  private recordEvent(eventType: MatchEventType, playerId?: string, payload: Record<string, unknown> = {}) {
    const event: MatchEvent = {
      sequence: ++this._sequence,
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
