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
  if (!roundSummary || bidding.highestBidder === null || !bidding.trumpSuit) {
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
