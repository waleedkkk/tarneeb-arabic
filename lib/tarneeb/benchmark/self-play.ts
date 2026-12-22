import { chooseAiBid, chooseAiCard, chooseAiTrump } from "../ai";
import { resetAiAnalysis, getAiAnalysisSnapshot } from "../ai-analysis";
import { createSeededRng, getAiPerformanceSnapshot, resetAiPerformanceMetrics } from "../ai-runtime";
import { advanceTrick, createDeck, createHomeState, createRound, playCard, selectTrump, submitBid } from "../engine";
import type { AiLevel, AiStyle, Card, MatchState, Seat } from "../types";
import type { SelfPlayResult } from "./types";

function deterministicHands(seed: number): Card[][] {
  const cards = createDeck();
  const rng = createSeededRng(seed);
  for (let index = cards.length - 1; index > 0; index -= 1) {
    const other = Math.floor(rng() * (index + 1));
    [cards[index], cards[other]] = [cards[other], cards[index]];
  }
  return [0, 1, 2, 3].map((seat) => cards.slice(seat * 13, seat * 13 + 13));
}

function prepareState(seed: number, level: AiLevel, style: AiStyle): MatchState {
  const base = createRound(createHomeState({ matchId: `self-play-${seed}` }), true, { 1: "layaan", 2: "walid", 3: "jihad" }, { matchId: `self-play-${seed}` });
  const hands = deterministicHands(seed);
  return {
    ...base,
    players: base.players.map((player) => ({ ...player, hand: hands[player.id], handCount: 13, isHuman: false })),
    // المستوى والنمط يمران عبر الاستدعاءات، أما الحالة فتظل حتمية بذاتها.
    matchId: `${base.matchId}-${level}-${style}`,
  };
}

export function runSelfPlayBenchmark(options: { seed?: number; hands?: number; level?: AiLevel; style?: AiStyle } = {}): SelfPlayResult {
  const seed = options.seed ?? 1;
  const hands = Math.max(1, Math.min(20, options.hands ?? 4));
  const level = options.level ?? "متوازن";
  const style = options.style ?? "متوازن";
  let contracts = 0;
  let madeContracts = 0;
  let setContracts = 0;
  resetAiAnalysis();
  resetAiPerformanceMetrics();

  for (let handIndex = 0; handIndex < hands; handIndex += 1) {
    let state = prepareState(seed + handIndex, level, style);
    let guard = 0;
    while (state.phase === "bidding" && guard++ < 24) {
      const seat = state.bidding.currentPlayer;
      const bid = chooseAiBid(state.players[seat].hand, state.bidding.highestBid, level, style, state.players[seat].personaId, {
        seat,
        highestBidder: state.bidding.highestBidder,
      });
      const next = submitBid(state, seat, bid);
      if (next === state) break;
      state = next;
    }
    if (state.phase !== "trump" || state.bidding.highestBidder === null) continue;
    const bidder = state.bidding.highestBidder;
    state = selectTrump(state, bidder, chooseAiTrump(state.players[bidder].hand, level, style, state.players[bidder].personaId));
    guard = 0;
    while (state.phase !== "roundResult" && guard++ < 300) {
      if (state.phase === "playing") {
        const seat = state.trick.plays.length === 0
          ? state.trick.leaderId
          : ((state.trick.plays.at(-1)!.playerId + 1) % 4) as Seat;
        const card = chooseAiCard(state, seat as 1 | 2 | 3, level, style, state.players[seat].personaId);
        const next = playCard(state, seat, card.id);
        if (next === state) break;
        state = next;
      } else if (state.phase === "trickResult") {
        state = advanceTrick(state);
      } else break;
    }
    if (state.roundSummary) {
      contracts += 1;
      if (state.roundSummary.madeContract) madeContracts += 1;
      else setContracts += 1;
    }
  }

  const performance = getAiPerformanceSnapshot();
  return {
    handsPlayed: hands,
    contracts,
    madeContracts,
    setContracts,
    analysis: getAiAnalysisSnapshot(),
    averageDecisionMs: performance.decisions > 0 ? performance.totalMs / performance.decisions : 0,
    maxDecisionMs: Math.max(...(Object.values(performance.byKind).map((value) => value.maxMs)), 0),
  };
}
