import { cardBeats, teamOf } from "./engine";
import { buildAiVisibleKnowledge, getAiContractPosture, getPartnerDiscardSignals } from "./ai-knowledge";
import type { AiPlanGoal } from "./ai-planning";
import type { Card, MatchState, Seat, Suit } from "./types";

export type AiAnalysisAction = "bid" | "trump" | "play";

export interface AiDecisionReason {
  code: string;
  weight: number;
}

export interface AiCooperationIndicators {
  partnerProtected: boolean;
  partnerLeadDelivered: boolean;
  partnerSignalFollowed: boolean;
  /** وُجدت إشارة تجنّب على نوعٍ ما ولم يلعب الذكاء فيه. */
  partnerAvoidRespected: boolean;
  trumpPreservedForPartner: boolean;
  defensivePressureApplied: boolean;
}

export interface AiDecisionTrace {
  at: number;
  sequence: number;
  playerId: Seat;
  action: AiAnalysisAction;
  selectedSuit?: Suit;
  selectedRank?: number;
  bid?: number | null;
  goal: AiPlanGoal | "bid-evaluation";
  confidence: number;
  reasons: AiDecisionReason[];
  cooperation: AiCooperationIndicators;
}

export interface AiCooperationSummary {
  decisions: number;
  partnerProtected: number;
  partnerLeadDelivered: number;
  partnerSignalFollowed: number;
  partnerAvoidRespected: number;
  trumpPreservedForPartner: number;
  defensivePressureApplied: number;
}

export interface AiAnalysisSnapshot {
  recordedDecisions: number;
  cooperation: AiCooperationSummary;
  recent: AiDecisionTrace[];
}

const MAX_RECENT_TRACES = 200;
const recent: AiDecisionTrace[] = [];
const cooperation: AiCooperationSummary = {
  decisions: 0,
  partnerProtected: 0,
  partnerLeadDelivered: 0,
  partnerSignalFollowed: 0,
  partnerAvoidRespected: 0,
  trumpPreservedForPartner: 0,
  defensivePressureApplied: 0,
};

function partnerSeatOf(playerId: Seat): Seat {
  return ((playerId + 2) % 4) as Seat;
}

function goalFromState(state: MatchState, playerId: Seat): AiPlanGoal {
  const posture = getAiContractPosture(state, playerId);
  if (posture === "make-contract" || posture === "urgent-attack") return "make-contract";
  if (posture === "set-pressure" || posture === "measured-defence") return "set-contract";
  if (state.bidding.highestBidder !== null && teamOf(state.bidding.highestBidder) === teamOf(playerId)) return "deliver-lead";
  return "preserve-control";
}

function currentWinner(state: MatchState) {
  if (state.trick.plays.length === 0 || !state.trick.leadSuit || (!state.bidding.trumpSuit && !state.bidding.isSun)) return null;
  return state.trick.plays.reduce((winner, play) => cardBeats(play.card, winner.card, state.trick.leadSuit!, state.bidding.trumpSuit) ? play : winner);
}

function baseReasons(state: MatchState, playerId: Seat, card: Card, goal: AiPlanGoal): AiDecisionReason[] {
  const reasons: AiDecisionReason[] = [{ code: `goal:${goal}`, weight: 1 }];
  const partner = partnerSeatOf(playerId);
  const partnerIsBidder = state.bidding.highestBidder === partner;
  const signals = getPartnerDiscardSignals(state, playerId);
  if (partnerIsBidder && card.suit !== state.bidding.trumpSuit) reasons.push({ code: "deliver-lead-to-bidder", weight: 0.9 });
  if (signals.bySuit[card.suit] === "encourage") reasons.push({ code: "follow-partner-encouragement", weight: 0.8 });
  if (signals.bySuit[card.suit] === "avoid") reasons.push({ code: "avoid-partner-warning", weight: 0.7 });
  if (state.bidding.trumpSuit !== null && card.suit === state.bidding.trumpSuit) reasons.push({ code: "use-trump-control", weight: 0.6 });
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  if (knowledge.voidSuitsBySeat[partner].includes(card.suit)) reasons.push({ code: "partner-can-cut-suit", weight: 0.85 });
  const winner = currentWinner(state);
  if (winner && teamOf(winner.playerId) === teamOf(playerId) && !cardBeats(card, winner.card, state.trick.leadSuit!, state.bidding.trumpSuit)) {
    reasons.push({ code: "protect-partner-winning-trick", weight: 1 });
  }
  if (winner && teamOf(winner.playerId) !== teamOf(playerId) && cardBeats(card, winner.card, state.trick.leadSuit!, state.bidding.trumpSuit)) {
    reasons.push({ code: "secure-or-pressure-trick", weight: 1 });
  }
  return reasons;
}

export function recordAiCardDecision(state: MatchState, playerId: 1 | 2 | 3, card: Card): AiDecisionTrace {
  const goal = goalFromState(state, playerId);
  const partner = partnerSeatOf(playerId);
  const winner = currentWinner(state);
  const partnerWinning = winner !== null && teamOf(winner.playerId) === teamOf(playerId);
  const partnerIsBidder = state.bidding.highestBidder === partner;
  const signals = getPartnerDiscardSignals(state, playerId);
  const partnerProtected = partnerWinning && winner !== null && !cardBeats(card, winner.card, state.trick.leadSuit!, state.bidding.trumpSuit);
  const partnerLeadDelivered = partnerIsBidder && card.suit !== state.bidding.trumpSuit && (card.rank >= 12 || signals.bySuit[card.suit] === "encourage");
  const partnerSignalFollowed = signals.bySuit[card.suit] === "encourage";
  // "تجنّب محترم" يُحتسب فقط عند وجود إشارة تجنّب فعلاً على نوعٍ ما ولم يلعب
  // الذكاء فيه؛ بلا إشارة تجنّب لا يوجد ما يُحترم، ولو عُدّت كل قرار بلا إشارة
  // لصار الحقل صحيحاً على كل قرار تقريباً ولأصبح بلا معنى.
  const partnerAvoidRespected = signals.avoid.length > 0 && signals.bySuit[card.suit] !== "avoid";
  const trumpPreservedForPartner = Boolean(partnerWinning && state.bidding.trumpSuit !== null && card.suit !== state.bidding.trumpSuit);
  const defensivePressureApplied = Boolean(
    state.bidding.highestBidder !== null
    && teamOf(state.bidding.highestBidder) !== teamOf(playerId)
    && winner !== null
    && teamOf(winner.playerId) !== teamOf(playerId)
    && cardBeats(card, winner.card, state.trick.leadSuit!, state.bidding.trumpSuit),
  );
  const trace: AiDecisionTrace = {
    at: Date.now(),
    sequence: state.sequence,
    playerId,
    action: "play",
    selectedSuit: card.suit,
    selectedRank: card.rank,
    goal,
    confidence: 0.5,
    reasons: baseReasons(state, playerId, card, goal),
    cooperation: { partnerProtected, partnerLeadDelivered, partnerSignalFollowed, partnerAvoidRespected, trumpPreservedForPartner, defensivePressureApplied },
  };
  appendTrace(trace);
  return trace;
}

export function recordAiBidDecision(hand: Card[], highestBid: number | null, bid: number | null, playerId: Seat = 1): AiDecisionTrace {
  const reasons: AiDecisionReason[] = [{ code: bid === null ? "pass-risk-control" : "bid-strength-estimate", weight: 1 }];
  if (highestBid !== null && bid !== null && bid > highestBid) reasons.push({ code: "clear-bid-margin", weight: 0.8 });
  const trace: AiDecisionTrace = {
    at: Date.now(), sequence: 0, playerId, action: "bid", bid, goal: "bid-evaluation",
    confidence: bid === null ? 0.5 : Math.min(1, Math.max(0, (bid - (highestBid ?? 6)) / 5)), reasons,
    cooperation: emptyCooperation(),
  };
  void hand;
  appendTrace(trace);
  return trace;
}

export function recordAiTrumpDecision(hand: Card[], trump: Suit, playerId: Seat = 1): AiDecisionTrace {
  const trace: AiDecisionTrace = {
    at: Date.now(), sequence: 0, playerId, action: "trump", selectedSuit: trump,
    goal: "make-contract", confidence: Math.min(1, hand.filter((card) => card.suit === trump).length / 5),
    reasons: [{ code: "highest-trump-evaluation", weight: 1 }], cooperation: emptyCooperation(),
  };
  appendTrace(trace);
  return trace;
}

function emptyCooperation(): AiCooperationIndicators {
  return { partnerProtected: false, partnerLeadDelivered: false, partnerSignalFollowed: false, partnerAvoidRespected: false, trumpPreservedForPartner: false, defensivePressureApplied: false };
}

function appendTrace(trace: AiDecisionTrace): void {
  recent.push(trace);
  if (recent.length > MAX_RECENT_TRACES) recent.splice(0, recent.length - MAX_RECENT_TRACES);
  cooperation.decisions += 1;
  (Object.keys(cooperation) as Array<keyof AiCooperationSummary>).forEach((key) => {
    if (key !== "decisions" && trace.cooperation[key]) cooperation[key] += 1;
  });
}

export function getAiAnalysisSnapshot(): AiAnalysisSnapshot {
  return { recordedDecisions: cooperation.decisions, cooperation: { ...cooperation }, recent: recent.map((trace) => ({ ...trace, reasons: [...trace.reasons], cooperation: { ...trace.cooperation } })) };
}

export function resetAiAnalysis(): void {
  recent.length = 0;
  cooperation.decisions = 0;
  cooperation.partnerProtected = 0;
  cooperation.partnerLeadDelivered = 0;
  cooperation.partnerSignalFollowed = 0;
  cooperation.partnerAvoidRespected = 0;
  cooperation.trumpPreservedForPartner = 0;
  cooperation.defensivePressureApplied = 0;
}
