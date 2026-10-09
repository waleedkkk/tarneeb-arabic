import { seedForAiDecision, type AiDecisionKind } from "./ai-runtime";
import type { Card, MatchState, Seat, Suit } from "./types";

export interface ReplayDecision {
  sequence: number;
  playerId: Seat;
  kind: AiDecisionKind;
  seed: number;
  stateFingerprint: string;
  handFingerprint: string;
  output: string;
}

export interface ReplayHeader {
  version: 1;
  matchId: string;
  matchSeed: number;
  generation: number;
  personaId: string;
  benchmarkVersion: number;
}

export interface AiReplay {
  header: ReplayHeader;
  decisions: ReplayDecision[];
}

export interface ReplayMismatch {
  sequence: number;
  reason: "state" | "hand" | "seed" | "output";
  expected: string;
  actual: string;
}

export interface ReplayVerification {
  deterministic: boolean;
  mismatches: ReplayMismatch[];
}

function hash(value: string): string {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(16).padStart(8, "0");
}

function publicProjection(state: MatchState): string {
  return JSON.stringify({
    matchId: state.matchId,
    round: state.round,
    sequence: state.sequence,
    phase: state.phase,
    status: state.status,
    bidding: state.bidding,
    trick: state.trick,
    lastTrick: state.lastTrick,
    tricksWon: state.tricksWon,
    scores: state.scores,
    targetScore: state.targetScore,
    ruleset: state.ruleset,
    // لا نسجل أيدي اللاعبين أو أسمائهم أو بياناتهم الشخصية.
  });
}

function handProjection(state: MatchState, playerId: Seat): string {
  return state.players[playerId]?.hand.map((card) => card.id).sort().join(",") ?? "";
}

export function createReplay(header: Omit<ReplayHeader, "version">): AiReplay {
  return { header: { version: 1, ...header }, decisions: [] };
}

export function recordReplayDecision(
  replay: AiReplay,
  state: MatchState,
  playerId: Seat,
  kind: AiDecisionKind,
  output: string,
  explicitSeed?: number,
): AiReplay {
  const decision: ReplayDecision = {
    sequence: state.sequence,
    playerId,
    kind,
    seed: seedForAiDecision(state, playerId, kind, explicitSeed),
    stateFingerprint: hash(publicProjection(state)),
    handFingerprint: hash(handProjection(state, playerId)),
    output,
  };
  return { ...replay, decisions: [...replay.decisions, decision] };
}

export function verifyReplayDecision(replayDecision: ReplayDecision, state: MatchState, output: string): ReplayMismatch[] {
  const mismatches: ReplayMismatch[] = [];
  const stateFingerprint = hash(publicProjection(state));
  const handFingerprint = hash(handProjection(state, replayDecision.playerId));
  const seed = seedForAiDecision(state, replayDecision.playerId, replayDecision.kind, replayDecision.seed);
  if (stateFingerprint !== replayDecision.stateFingerprint) mismatches.push({ sequence: replayDecision.sequence, reason: "state", expected: replayDecision.stateFingerprint, actual: stateFingerprint });
  if (handFingerprint !== replayDecision.handFingerprint) mismatches.push({ sequence: replayDecision.sequence, reason: "hand", expected: replayDecision.handFingerprint, actual: handFingerprint });
  if (seed !== replayDecision.seed) mismatches.push({ sequence: replayDecision.sequence, reason: "seed", expected: String(replayDecision.seed), actual: String(seed) });
  if (output !== replayDecision.output) mismatches.push({ sequence: replayDecision.sequence, reason: "output", expected: replayDecision.output, actual: output });
  return mismatches;
}

export function verifyReplay(replay: AiReplay, states: MatchState[], outputs: string[]): ReplayVerification {
  const mismatches = replay.decisions.flatMap((decision, index) => {
    const state = states[index];
    return state ? verifyReplayDecision(decision, state, outputs[index] ?? "") : [{ sequence: decision.sequence, reason: "state" as const, expected: "state-present", actual: "state-missing" }];
  });
  return { deterministic: mismatches.length === 0 && replay.decisions.length === states.length, mismatches };
}

export function serializeReplay(replay: AiReplay): string {
  return JSON.stringify(replay);
}

export function parseReplay(serialized: string): AiReplay {
  const parsed = JSON.parse(serialized) as AiReplay;
  if (parsed?.header?.version !== 1 || !Array.isArray(parsed.decisions)) throw new Error("Replay غير صالح أو غير مدعوم");
  return parsed;
}

export function replayCardOutput(card: Card): string {
  return `${card.suit}-${card.rank}`;
}

export function replayTrumpOutput(suit: Suit): string {
  return suit;
}

export function replayBidOutput(bid: number | null): string {
  return bid === null ? "pass" : String(bid);
}
