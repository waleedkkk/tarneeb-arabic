import type { AiLevel, MatchState } from "../types";
import type { MatchEvent, ProgressionMode, RoundEvent } from "./types";

let matchIdSeq = 0;

export function createMatchId(prefix = "match"): string {
  matchIdSeq += 1;
  return `${prefix}-${Date.now()}-${matchIdSeq}-${Math.random().toString(36).slice(2, 8)}`;
}

function resolveModeAndLevel(state: MatchState, aiLevel: AiLevel): { mode: ProgressionMode; aiLevel: AiLevel | null } {
  if (state.matchMode === "onlineRoom") {
    return { mode: "room", aiLevel: null };
  }
  const hasOtherHuman = state.matchMode === "localRoom" && state.players.some((player) => player.seat !== 0 && player.isHuman);
  if (hasOtherHuman) {
    return { mode: "room", aiLevel: null };
  }
  return { mode: "solo", aiLevel };
}

export function roundEventFromState(
  state: MatchState,
  opts: { key: string; aiLevel: AiLevel; at: number },
): RoundEvent | null {
  const { roundSummary, bidding } = state;
  if (!roundSummary || bidding.highestBidder === null || (!bidding.trumpSuit && !bidding.isSun)) {
    return null;
  }
  const { mode, aiLevel } = resolveModeAndLevel(state, opts.aiLevel);
  return {
    key: opts.key,
    bid: roundSummary.bid,
    bidderTeam: roundSummary.bidderTeam,
    madeContract: roundSummary.madeContract,
    tricksTeam0: roundSummary.roundTricks[0],
    trump: bidding.trumpSuit,
    mode,
    aiLevel,
    at: opts.at,
  };
}

export function matchEventFromState(
  state: MatchState,
  opts: { aiLevel: AiLevel; at: number },
): MatchEvent | null {
  if (state.status !== "completed") return null;
  const { mode, aiLevel } = resolveModeAndLevel(state, opts.aiLevel);
  return {
    matchId: state.matchId,
    won: state.scores[0] > state.scores[1],
    mode,
    aiLevel,
    at: opts.at,
  };
}

export interface OnlineProgressionTracker {
  lastRoundKey: string | null;
  lastMatchId: string | null;
}

export function onlineRoundRecordKey(state: MatchState): string {
  return `${state.matchId}-${state.round}-${state.scores[0]}-${state.scores[1]}`;
}

export function nextOnlineProgressionEvents(
  state: MatchState | null,
  tracker: OnlineProgressionTracker,
  at: number,
): { roundEvent: RoundEvent | null; matchEvent: MatchEvent | null } {
  if (!state || state.matchMode !== "onlineRoom") {
    tracker.lastRoundKey = null;
    tracker.lastMatchId = null;
    return { roundEvent: null, matchEvent: null };
  }
  if (state.phase !== "roundResult") {
    tracker.lastRoundKey = null;
    return { roundEvent: null, matchEvent: null };
  }
  if (!state.roundSummary || state.bidding.highestBidder === null || (!state.bidding.trumpSuit && !state.bidding.isSun)) {
    return { roundEvent: null, matchEvent: null };
  }

  const recordKey = onlineRoundRecordKey(state);
  let roundEvent: RoundEvent | null = null;
  if (tracker.lastRoundKey !== recordKey) {
    roundEvent = roundEventFromState(state, { key: recordKey, aiLevel: "متوازن", at });
    if (roundEvent) tracker.lastRoundKey = recordKey;
  }

  let matchEvent: MatchEvent | null = null;
  if (state.status === "completed" && tracker.lastMatchId !== state.matchId) {
    matchEvent = matchEventFromState(state, { aiLevel: "متوازن", at });
    if (matchEvent) tracker.lastMatchId = state.matchId;
  }

  return { roundEvent, matchEvent };
}

