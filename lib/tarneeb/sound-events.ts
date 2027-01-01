import { isWinningTrumpCutPlay, teamOf } from "./engine";
import type { Card, MatchState, ResolvedTrick, Suit } from "./types";

export type SoundCue =
  | { type: "bidRaise"; bid: number }
  | { type: "bidPass" }
  | { type: "trumpReveal" }
  | { type: "cardPlay" }
  | { type: "cardSlam" }
  | { type: "trumpCut" }
  | { type: "trickWin" }
  | { type: "trickLoss" }
  | { type: "matchVictory" }
  | { type: "matchDefeat" };

export interface SoundTransitionContext {
  hydrated: boolean;
  prevPendingTrumpSuit: Suit | "sun" | null;
  nextPendingTrumpSuit: Suit | "sun" | null;
  lastRevealedRoundKey: string | null;
}

export const LEVEL_UP_WITH_MATCH_END_DELAY_MS = 1500;

export function shouldDeferLevelUpSound(
  phase: MatchState["phase"],
  scores: MatchState["scores"],
  targetScore: number,
): boolean {
  return phase === "roundResult" && (scores[0] >= targetScore || scores[1] >= targetScore);
}

function classifyCardPlay(
  plays: ReadonlyArray<{ card: Card }>,
  playIndex: number,
  leadSuit: Suit | null,
  trumpSuit: Suit | null,
): "trumpCut" | "cardSlam" | "cardPlay" {
  const card = plays[playIndex]?.card;
  if (!card) return "cardPlay";
  if (isWinningTrumpCutPlay(plays, playIndex, trumpSuit)) {
    return "trumpCut";
  }
  if (trumpSuit && card.suit === trumpSuit && leadSuit && leadSuit !== trumpSuit) {
    return card.rank >= 13 ? "cardSlam" : "cardPlay";
  }
  if (card.rank >= 13 || (trumpSuit && card.suit === trumpSuit)) {
    return "cardSlam";
  }
  return "cardPlay";
}

function trickSignature(trick: ResolvedTrick | null): string | null {
  if (!trick) return null;
  return `${trick.winnerId}-${trick.plays.map((play) => play.card.id).join("-")}`;
}

export function resolveStateTransitionSounds(
  prev: MatchState | null,
  next: MatchState,
  context: SoundTransitionContext,
): { cues: SoundCue[]; nextRevealedRoundKey: string | null } {
  if (!context.hydrated) {
    return { cues: [], nextRevealedRoundKey: context.lastRevealedRoundKey };
  }

  if (next.phase === "home") {
    return { cues: [], nextRevealedRoundKey: null };
  }

  const roundKey = `${next.matchId}-${next.round}`;
  const hasTrump = next.bidding.trumpSuit !== null || next.bidding.isSun === true || context.nextPendingTrumpSuit !== null;

  // Cold hydration, initial network snapshot out of home, or jumping across rounds/matches
  // must stay silent while still recording an already-revealed trump for this round.
  if (!prev || prev.phase === "home" || prev.matchId !== next.matchId || prev.round !== next.round) {
    return { cues: [], nextRevealedRoundKey: hasTrump ? roundKey : null };
  }

  const cues: SoundCue[] = [];
  let nextRevealedRoundKey = context.lastRevealedRoundKey;

  if (next.bidding.bids.length > prev.bidding.bids.length) {
    const latestBid = next.bidding.bids.at(-1);
    if (latestBid) {
      cues.push(latestBid.bid === null ? { type: "bidPass" } : { type: "bidRaise", bid: latestBid.bid });
    }
  }

  const pendingTrumpAppeared = context.prevPendingTrumpSuit === null && context.nextPendingTrumpSuit !== null;
  const trumpCommitted =
    (prev.bidding.trumpSuit === null && next.bidding.trumpSuit !== null)
    || (prev.bidding.isSun !== true && next.bidding.isSun === true);
  if ((pendingTrumpAppeared || trumpCommitted) && nextRevealedRoundKey !== roundKey) {
    cues.push({ type: "trumpReveal" });
    nextRevealedRoundKey = roundKey;
  }

  const prevLastTrickSig = trickSignature(prev.lastTrick);
  const nextLastTrickSig = trickSignature(next.lastTrick);
  const hasNewLastTrick = nextLastTrickSig !== null && nextLastTrickSig !== prevLastTrickSig;

  if (hasNewLastTrick && next.lastTrick) {
    const fourthPlay = next.lastTrick.plays.at(-1);
    if (fourthPlay && prev.trick.plays.at(-1)?.card.id !== fourthPlay.card.id) {
      cues.push({
        type: classifyCardPlay(
          next.lastTrick.plays,
          next.lastTrick.plays.length - 1,
          next.lastTrick.leadSuit,
          next.bidding.trumpSuit,
        ),
      });
    }
    cues.push({
      type: teamOf(next.lastTrick.winnerId) === 0 ? "trickWin" : "trickLoss",
    });
  } else {
    const latestPlay = next.trick.plays.at(-1);
    const prevLatestPlay = prev.trick.plays.at(-1);
    const isNewPlay = Boolean(
      latestPlay
      && latestPlay.card.id !== prevLatestPlay?.card.id
      && (
        next.trick.plays.length > prev.trick.plays.length
        || next.trick.leaderId !== prev.trick.leaderId
        || next.trick.plays[0]?.card.id !== prev.trick.plays[0]?.card.id
      ),
    );
    if (isNewPlay && latestPlay) {
      cues.push({
        type: classifyCardPlay(
          next.trick.plays,
          next.trick.plays.length - 1,
          next.trick.leadSuit,
          next.bidding.trumpSuit,
        ),
      });
    }
  }

  if (prev.phase !== "roundResult" && next.phase === "roundResult") {
    if (next.scores[0] >= next.targetScore) {
      cues.push({ type: "matchVictory" });
    } else if (next.scores[1] >= next.targetScore) {
      cues.push({ type: "matchDefeat" });
    }
  }

  return { cues, nextRevealedRoundKey };
}
