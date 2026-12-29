import { chooseAiBid, chooseAiCard, chooseAiTrump } from "../../lib/tarneeb/ai";
import { GameSession } from "../../lib/tarneeb/game-session";
import { stateForViewer } from "../../lib/tarneeb/local-room-utils";
import { toStrictPersonaId } from "../../lib/tarneeb/personas";
import { legalCards } from "../../lib/tarneeb/engine";
import type {
  AiLevel,
  AiStyle,
  MatchState,
  NetworkPlayerConfig,
  Seat,
} from "../../lib/tarneeb/types";

const SEATS: readonly Seat[] = [0, 1, 2, 3];

export const DEFAULT_AI_BID_DELAY_MS: readonly [number, number] = [900, 2_400];
export const DEFAULT_AI_PLAY_DELAY_MS: readonly [number, number] = [700, 1_900];
export const DEFAULT_TRICK_ADVANCE_MS = 1_400;
export const DEFAULT_ROUND_ADVANCE_MS = 5_000;
export const DEFAULT_RECONNECT_TAKEOVER_MS = 45_000;

export interface ServerMatchRunnerOptions {
  rng?: () => number;
  aiLevel?: AiLevel;
  aiStyle?: AiStyle;
  aiBidDelayMs?: readonly [number, number];
  aiPlayDelayMs?: readonly [number, number];
  trickAdvanceDelayMs?: number;
  roundAdvanceDelayMs?: number;
  reconnectTakeoverMs?: number;
  createSession?: (roomId: string, prevSession: GameSession) => GameSession;
  onSessionReplaced?: (roomId: string, newSession: GameSession, oldSession: GameSession) => void;
  onIdleCleanup?: (roomId: string) => void;
  onBotTakeover?: (roomId: string, seat: Seat) => void;
}

interface RunnerRoomEntry {
  roomId: string;
  session: GameSession;
  actionTimer: ReturnType<typeof setTimeout> | null;
  actionTurnKey: string | null;
  trickTimer: ReturnType<typeof setTimeout> | null;
  trickSequence: number | null;
  roundTimer: ReturnType<typeof setTimeout> | null;
  roundSequence: number | null;
  idleTimer: ReturnType<typeof setTimeout> | null;
  takeoverTimers: Map<Seat, ReturnType<typeof setTimeout>>;
  takenOverSeats: Set<Seat>;
  readyNextRoundSeats: Set<Seat>;
  reqSeq: number;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(0.9999999999, Math.max(0, value));
}

function currentPlayingSeat(state: MatchState): Seat {
  return state.trick.plays.length === 0
    ? state.trick.leaderId
    : (((state.trick.plays.at(-1)!.playerId + 1) % 4) as Seat);
}

/**
 * يبني عرضًا عادلًا للذكاء الاصطناعي بحيث لا يرى إلا يده والأوراق الظاهرة.
 * يُدار العرض بمقدار +2 ليقع اللاعب دائمًا في المقعد 2 (بنفس الفريق 0)
 * وبذلك ينطبق توقيع `chooseAiCard(state, 1 | 2 | 3, ...)` مع ضمان 0% تسريب.
 */
function buildFairAiView(source: MatchState, actorSeat: Seat): { view: MatchState; aiSeat: 2 } {
  const viewer = stateForViewer(source, actorSeat);
  const shift = (seat: Seat): Seat => ((seat + 2) % 4) as Seat;

  const players = SEATS.map((targetSeat) => {
    const fromSeat = ((targetSeat + 2) % 4) as Seat;
    const p = viewer.players[fromSeat];
    return {
      ...p,
      id: targetSeat,
      seat: targetSeat,
      team: (targetSeat % 2) as 0 | 1,
      hand: targetSeat === 2 ? p.hand : [],
    };
  });

  const activeSeats: Record<Seat, boolean> = {
    0: viewer.bidding.activeSeats[2],
    1: viewer.bidding.activeSeats[3],
    2: viewer.bidding.activeSeats[0],
    3: viewer.bidding.activeSeats[1],
  };

  const view: MatchState = {
    ...viewer,
    players,
    bidding: {
      ...viewer.bidding,
      currentPlayer: shift(viewer.bidding.currentPlayer),
      highestBidder: viewer.bidding.highestBidder === null ? null : shift(viewer.bidding.highestBidder),
      activeSeats,
      bids: viewer.bidding.bids.map((b) => ({ ...b, playerId: shift(b.playerId) })),
    },
    trick: {
      ...viewer.trick,
      leaderId: shift(viewer.trick.leaderId),
      plays: viewer.trick.plays.map((play) => ({ ...play, playerId: shift(play.playerId) })),
    },
    lastTrick: viewer.lastTrick
      ? {
          ...viewer.lastTrick,
          leaderId: shift(viewer.lastTrick.leaderId),
          winnerId: shift(viewer.lastTrick.winnerId),
          plays: viewer.lastTrick.plays.map((play) => ({ ...play, playerId: shift(play.playerId) })),
        }
      : null,
    matchLog: {
      bids: viewer.matchLog.bids.map((b) => ({ ...b, playerId: shift(b.playerId) })),
      tricks: viewer.matchLog.tricks.map((t) => ({
        ...t,
        winnerId: shift(t.winnerId),
        plays: t.plays.map((play) => ({ ...play, playerId: shift(play.playerId) })),
      })),
    },
  };

  return { view, aiSeat: 2 };
}

export class ServerMatchRunner {
  private readonly rooms = new Map<string, RunnerRoomEntry>();
  private readonly rng: () => number;
  private readonly aiLevel: AiLevel;
  private readonly aiStyle: AiStyle;
  private readonly aiBidDelayMs: readonly [number, number];
  private readonly aiPlayDelayMs: readonly [number, number];
  private readonly trickAdvanceDelayMs: number;
  private readonly roundAdvanceDelayMs: number;
  private readonly reconnectTakeoverMs: number;
  private readonly createSession?: (roomId: string, prevSession: GameSession) => GameSession;
  private readonly onSessionReplaced?: (roomId: string, newSession: GameSession, oldSession: GameSession) => void;
  private readonly onIdleCleanup?: (roomId: string) => void;
  private readonly onBotTakeover?: (roomId: string, seat: Seat) => void;

  constructor(options: ServerMatchRunnerOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.aiLevel = options.aiLevel ?? "متوازن";
    this.aiStyle = options.aiStyle ?? "متوازن";
    this.aiBidDelayMs = options.aiBidDelayMs ?? DEFAULT_AI_BID_DELAY_MS;
    this.aiPlayDelayMs = options.aiPlayDelayMs ?? DEFAULT_AI_PLAY_DELAY_MS;
    this.trickAdvanceDelayMs = options.trickAdvanceDelayMs ?? DEFAULT_TRICK_ADVANCE_MS;
    this.roundAdvanceDelayMs = options.roundAdvanceDelayMs ?? DEFAULT_ROUND_ADVANCE_MS;
    this.reconnectTakeoverMs = options.reconnectTakeoverMs ?? DEFAULT_RECONNECT_TAKEOVER_MS;
    this.createSession = options.createSession;
    this.onSessionReplaced = options.onSessionReplaced;
    this.onIdleCleanup = options.onIdleCleanup;
    this.onBotTakeover = options.onBotTakeover;
  }

  private randDelay(range: readonly [number, number]): number {
    const [min, max] = range;
    if (max <= min) return min;
    return min + Math.floor(clampUnit(this.rng()) * (max - min + 1));
  }

  private clearActionTimer(entry: RunnerRoomEntry): void {
    if (entry.actionTimer !== null) {
      clearTimeout(entry.actionTimer);
      entry.actionTimer = null;
    }
    entry.actionTurnKey = null;
  }

  private clearTrickTimer(entry: RunnerRoomEntry): void {
    if (entry.trickTimer !== null) {
      clearTimeout(entry.trickTimer);
      entry.trickTimer = null;
    }
    entry.trickSequence = null;
  }

  private clearRoundTimer(entry: RunnerRoomEntry): void {
    if (entry.roundTimer !== null) {
      clearTimeout(entry.roundTimer);
      entry.roundTimer = null;
    }
    entry.roundSequence = null;
  }

  private clearIdleTimer(entry: RunnerRoomEntry): void {
    if (entry.idleTimer !== null) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
  }

  private clearAllEntryTimers(entry: RunnerRoomEntry): void {
    this.clearActionTimer(entry);
    this.clearTrickTimer(entry);
    this.clearRoundTimer(entry);
    this.clearIdleTimer(entry);
    for (const timer of entry.takeoverTimers.values()) {
      clearTimeout(timer);
    }
    entry.takeoverTimers.clear();
  }

  private isSeatAiControlled(entry: RunnerRoomEntry, seat: Seat): boolean {
    const player = entry.session.state.players[seat];
    if (!player) return false;
    return !player.isHuman || entry.takenOverSeats.has(seat);
  }

  private connectedHumanSeats(entry: RunnerRoomEntry): Seat[] {
    return SEATS.filter((seat) => {
      const player = entry.session.state.players[seat];
      if (!player || !player.isHuman || entry.takenOverSeats.has(seat)) {
        return false;
      }
      const seatSession = entry.session.getSession(seat);
      return seatSession ? seatSession.connected : true;
    });
  }

  private executeNextTrick(entry: RunnerRoomEntry): void {
    if (entry.session.state.phase !== "trickResult") return;
    const reqId = `srv-trick-${++entry.reqSeq}`;
    const result = entry.session.handleIntent(0, { type: "nextTrick" }, reqId, { hostSeat: 0 });
    if (result.success && result.state) {
      this.onStateChange(entry.roomId, result.state);
    }
  }

  private executeNextRound(entry: RunnerRoomEntry): void {
    if (entry.session.state.phase !== "roundResult" || entry.session.state.status === "completed") {
      return;
    }
    entry.readyNextRoundSeats.clear();
    const reqId = `srv-round-${++entry.reqSeq}`;
    const result = entry.session.handleIntent(0, { type: "nextRound" }, reqId, { hostSeat: 0 });
    if (result.success && result.state) {
      this.onStateChange(entry.roomId, result.state);
    }
  }

  private executeAiAction(entry: RunnerRoomEntry, seat: Seat, phase: "bidding" | "trump" | "playing"): void {
    const state = entry.session.state;
    if (state.phase !== phase || state.status === "completed") return;
    if (!this.isSeatAiControlled(entry, seat)) return;

    const player = state.players[seat];
    if (!player) return;
    const personaId = toStrictPersonaId(player.personaId);
    const reqId = `srv-ai-${phase}-${seat}-${++entry.reqSeq}`;

    if (phase === "bidding") {
      if (state.bidding.currentPlayer !== seat) return;
      let bid = chooseAiBid(player.hand, state.bidding.highestBid, this.aiLevel, this.aiStyle, personaId, {
        seat,
        highestBidder: state.bidding.highestBidder,
        rng: this.rng,
        recordDecision: false,
        recordMetrics: false,
      });
      let result = entry.session.handleIntent(seat, { type: "bid", bid }, reqId);
      if (!result.success) {
        bid = state.bidding.highestBid === null ? 7 : null;
        result = entry.session.handleIntent(seat, { type: "bid", bid }, `${reqId}-fb`);
      }
      if (result.success && result.state) {
        this.onStateChange(entry.roomId, result.state);
      }
      return;
    }

    if (phase === "trump") {
      if (state.bidding.highestBidder !== seat) return;
      const suit = chooseAiTrump(player.hand, this.aiLevel, this.aiStyle, personaId, {
        rng: this.rng,
        recordDecision: false,
        recordMetrics: false,
      });
      const result = entry.session.handleIntent(seat, { type: "trump", suit }, reqId);
      if (result.success && result.state) {
        this.onStateChange(entry.roomId, result.state);
      }
      return;
    }

    if (currentPlayingSeat(state) !== seat) return;
    const { view, aiSeat } = buildFairAiView(state, seat);
    let chosenCard = chooseAiCard(view, aiSeat, this.aiLevel, this.aiStyle, personaId, {
      rng: this.rng,
      recordDecision: false,
      recordMetrics: false,
    });
    let result = entry.session.handleIntent(seat, { type: "playCard", cardId: chosenCard.id }, reqId);
    if (!result.success) {
      const valid = legalCards(player.hand, state.trick);
      if (valid.length > 0) {
        chosenCard = valid[0];
        result = entry.session.handleIntent(seat, { type: "playCard", cardId: chosenCard.id }, `${reqId}-fb`);
      }
    }
    if (result.success && result.state) {
      this.onStateChange(entry.roomId, result.state);
    }
  }

  attachRoom(roomId: string, session: GameSession): void {
    this.detachRoom(roomId);
    const entry: RunnerRoomEntry = {
      roomId,
      session,
      actionTimer: null,
      actionTurnKey: null,
      trickTimer: null,
      trickSequence: null,
      roundTimer: null,
      roundSequence: null,
      idleTimer: null,
      takeoverTimers: new Map(),
      takenOverSeats: new Set(),
      readyNextRoundSeats: new Set(),
      reqSeq: 0,
    };
    this.rooms.set(roomId, entry);
    if (session.state.phase !== "home") {
      this.onStateChange(roomId, session.state);
    }
  }

  onStateChange(roomId: string, state: MatchState): void {
    const entry = this.rooms.get(roomId);
    if (!entry) return;

    if (state.phase === "home" || state.status === "completed") {
      this.clearActionTimer(entry);
      this.clearTrickTimer(entry);
      this.clearRoundTimer(entry);
      entry.readyNextRoundSeats.clear();
      return;
    }

    if (state.phase === "trickResult") {
      this.clearActionTimer(entry);
      this.clearRoundTimer(entry);
      entry.readyNextRoundSeats.clear();
      if (entry.trickTimer === null || entry.trickSequence !== state.sequence) {
        this.clearTrickTimer(entry);
        entry.trickSequence = state.sequence;
        entry.trickTimer = setTimeout(() => {
          entry.trickTimer = null;
          entry.trickSequence = null;
          if (!this.rooms.has(roomId)) return;
          this.executeNextTrick(entry);
        }, this.trickAdvanceDelayMs);
      }
      return;
    }

    if (state.phase === "roundResult") {
      this.clearActionTimer(entry);
      this.clearTrickTimer(entry);
      const humans = this.connectedHumanSeats(entry);
      if (humans.length > 0 && humans.every((seat) => entry.readyNextRoundSeats.has(seat))) {
        this.clearRoundTimer(entry);
        this.executeNextRound(entry);
        return;
      }
      if (entry.roundTimer === null || entry.roundSequence !== state.sequence) {
        this.clearRoundTimer(entry);
        entry.roundSequence = state.sequence;
        entry.roundTimer = setTimeout(() => {
          entry.roundTimer = null;
          entry.roundSequence = null;
          if (!this.rooms.has(roomId)) return;
          this.executeNextRound(entry);
        }, this.roundAdvanceDelayMs);
      }
      return;
    }

    // Active play phases: clear trick/round timers
    this.clearTrickTimer(entry);
    this.clearRoundTimer(entry);
    entry.readyNextRoundSeats.clear();

    if (state.phase === "bidding") {
      const seat = state.bidding.currentPlayer;
      if (!this.isSeatAiControlled(entry, seat)) {
        this.clearActionTimer(entry);
        return;
      }
      const turnKey = `bidding:${state.sequence}:${seat}`;
      if (entry.actionTurnKey === turnKey && entry.actionTimer !== null) return;
      this.clearActionTimer(entry);
      entry.actionTurnKey = turnKey;
      entry.actionTimer = setTimeout(() => {
        entry.actionTimer = null;
        entry.actionTurnKey = null;
        if (!this.rooms.has(roomId)) return;
        this.executeAiAction(entry, seat, "bidding");
      }, this.randDelay(this.aiBidDelayMs));
      return;
    }

    if (state.phase === "trump") {
      const bidder = state.bidding.highestBidder;
      if (bidder === null || !this.isSeatAiControlled(entry, bidder)) {
        this.clearActionTimer(entry);
        return;
      }
      const turnKey = `trump:${state.sequence}:${bidder}`;
      if (entry.actionTurnKey === turnKey && entry.actionTimer !== null) return;
      this.clearActionTimer(entry);
      entry.actionTurnKey = turnKey;
      entry.actionTimer = setTimeout(() => {
        entry.actionTimer = null;
        entry.actionTurnKey = null;
        if (!this.rooms.has(roomId)) return;
        this.executeAiAction(entry, bidder, "trump");
      }, this.randDelay(this.aiBidDelayMs));
      return;
    }

    if (state.phase === "playing") {
      const seat = currentPlayingSeat(state);
      if (!this.isSeatAiControlled(entry, seat)) {
        this.clearActionTimer(entry);
        return;
      }
      const turnKey = `playing:${state.sequence}:${seat}`;
      if (entry.actionTurnKey === turnKey && entry.actionTimer !== null) return;
      this.clearActionTimer(entry);
      entry.actionTurnKey = turnKey;
      entry.actionTimer = setTimeout(() => {
        entry.actionTimer = null;
        entry.actionTurnKey = null;
        if (!this.rooms.has(roomId)) return;
        this.executeAiAction(entry, seat, "playing");
      }, this.randDelay(this.aiPlayDelayMs));
    }
  }

  markHumanReadyNextRound(roomId: string, seat: Seat): void {
    const entry = this.rooms.get(roomId);
    if (!entry) return;
    entry.readyNextRoundSeats.add(seat);
    if (entry.session.state.phase !== "roundResult" || entry.session.state.status === "completed") {
      return;
    }
    const humans = this.connectedHumanSeats(entry);
    if (humans.length === 0 || humans.every((s) => entry.readyNextRoundSeats.has(s))) {
      this.clearRoundTimer(entry);
      this.executeNextRound(entry);
    }
  }

  handlePlayerDisconnect(roomId: string, seat: Seat): void {
    const entry = this.rooms.get(roomId);
    if (!entry) return;
    const prevTimer = entry.takeoverTimers.get(seat);
    if (prevTimer) clearTimeout(prevTimer);

    const timer = setTimeout(() => {
      entry.takeoverTimers.delete(seat);
      if (!this.rooms.has(roomId)) return;
      entry.takenOverSeats.add(seat);
      this.onBotTakeover?.(roomId, seat);
      this.onStateChange(roomId, entry.session.state);
    }, this.reconnectTakeoverMs);

    entry.takeoverTimers.set(seat, timer);
  }

  handlePlayerReconnect(roomId: string, seat: Seat): void {
    const entry = this.rooms.get(roomId);
    if (!entry) return;
    const pending = entry.takeoverTimers.get(seat);
    if (pending) {
      clearTimeout(pending);
      entry.takeoverTimers.delete(seat);
    }
    this.clearIdleTimer(entry);
    entry.takenOverSeats.delete(seat);
    this.onStateChange(roomId, entry.session.state);
  }

  rematch(roomId: string): GameSession | null {
    const entry = this.rooms.get(roomId);
    if (!entry) return null;
    const oldSession = entry.session;
    if (oldSession.state.status !== "completed") {
      return null;
    }

    // Freeze old session permanently (clears only timers, preserves status: "completed" per BUG-06)
    this.clearActionTimer(entry);
    this.clearTrickTimer(entry);
    this.clearRoundTimer(entry);
    oldSession.destroy();

    const newMatchId = `match-${roomId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newSession = this.createSession
      ? this.createSession(roomId, oldSession)
      : new GameSession({
          matchId: newMatchId,
          roomId,
          targetScore: oldSession.targetScore,
          ruleset: oldSession.ruleset,
          turnTimerSeconds: oldSession.turnTimerSeconds,
          onStateChange: (state) => this.onStateChange(roomId, state),
        });

    const playerConfigs = {} as Record<Seat, NetworkPlayerConfig>;
    for (const seat of SEATS) {
      const oldPlayer = oldSession.state.players[seat];
      const oldSeatSession = oldSession.getSession(seat);
      const playerId = oldSeatSession?.playerId ?? `player-${seat}`;
      const name = oldPlayer?.name ?? `لاعب ${seat + 1}`;
      const ps = newSession.joinSeat(seat, name, playerId);
      if (oldSeatSession) {
        ps.connected = oldSeatSession.connected;
      }
      playerConfigs[seat] = {
        name,
        isHuman: oldPlayer ? oldPlayer.isHuman && !entry.takenOverSeats.has(seat) : false,
        personaId: toStrictPersonaId(oldPlayer?.personaId),
      };
    }

    entry.session = newSession;
    entry.readyNextRoundSeats.clear();
    this.onSessionReplaced?.(roomId, newSession, oldSession);
    newSession.startMatch(playerConfigs);
    this.onStateChange(roomId, newSession.state);
    return newSession;
  }

  scheduleIdleCleanup(roomId: string, delayMs: number): void {
    const entry = this.rooms.get(roomId);
    if (!entry) return;
    this.clearIdleTimer(entry);
    entry.idleTimer = setTimeout(() => {
      entry.idleTimer = null;
      this.onIdleCleanup?.(roomId);
      this.detachRoom(roomId);
    }, Math.max(0, delayMs));
  }

  detachRoom(roomId: string): void {
    const entry = this.rooms.get(roomId);
    if (!entry) return;
    this.clearAllEntryTimers(entry);
    this.rooms.delete(roomId);
  }

  destroy(): void {
    for (const roomId of Array.from(this.rooms.keys())) {
      this.detachRoom(roomId);
    }
  }
}
