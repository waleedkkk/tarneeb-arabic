import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { createHomeState, createRound, playCard, selectTrump, submitBid } from "../lib/tarneeb/engine";
import {
  LEVEL_UP_WITH_MATCH_END_DELAY_MS,
  resolveStateTransitionSounds,
  shouldDeferLevelUpSound,
} from "../lib/tarneeb/sound-events";
import type { Card, MatchState, Seat, Suit } from "../lib/tarneeb/types";

const root = process.cwd();

function makePlayingState(trumpSuit: Suit = "spades"): MatchState {
  let state = createRound(createHomeState({ matchId: "m-1", targetScore: 31 }), true);
  state = submitBid(state, 0, 7);
  state = submitBid(state, 1, null);
  state = submitBid(state, 2, null);
  state = submitBid(state, 3, null);
  state = selectTrump(state, 0, trumpSuit);
  return state;
}

function withTrickCards(base: MatchState, cards: Array<{ playerId: Seat; card: Card }>, leadSuit: Suit | null = cards[0]?.card.suit ?? null): MatchState {
  return {
    ...base,
    phase: "playing",
    trick: {
      leaderId: cards[0]?.playerId ?? 0,
      leadSuit,
      plays: cards,
    },
    lastTrick: null,
  };
}

describe("sound-events state transition router", () => {
  it("suppresses all cues during cold hydration even on mid-round, lastTrick, or match-end states", () => {
    const midRound = withTrickCards(makePlayingState("spades"), [
      { playerId: 0, card: { id: "spades-14", suit: "spades", rank: 14 } },
    ]);
    const matchEnd: MatchState = {
      ...makePlayingState("hearts"),
      phase: "roundResult",
      status: "completed",
      scores: { 0: 34, 1: 12 },
      lastTrick: {
        leaderId: 0,
        leadSuit: "clubs",
        winnerId: 0,
        plays: [
          { playerId: 0, card: { id: "clubs-14", suit: "clubs", rank: 14 } },
          { playerId: 1, card: { id: "clubs-2", suit: "clubs", rank: 2 } },
          { playerId: 2, card: { id: "clubs-3", suit: "clubs", rank: 3 } },
          { playerId: 3, card: { id: "hearts-5", suit: "hearts", rank: 5 } },
        ],
      },
    };

    expect(
      resolveStateTransitionSounds(midRound, matchEnd, {
        hydrated: false,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: "hearts",
        lastRevealedRoundKey: null,
      }),
    ).toEqual({ cues: [], nextRevealedRoundKey: null });

    expect(
      resolveStateTransitionSounds(null, matchEnd, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: null,
      }),
    ).toEqual({ cues: [], nextRevealedRoundKey: "m-1-1" });
  });

  it("suppresses cues on initial snapshot out of home and clears revealed key when returning home", () => {
    const home = createHomeState();
    const midRound = makePlayingState("diamonds");

    expect(
      resolveStateTransitionSounds(home, midRound, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: null,
      }),
    ).toEqual({ cues: [], nextRevealedRoundKey: "m-1-1" });

    expect(
      resolveStateTransitionSounds(midRound, home, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }),
    ).toEqual({ cues: [], nextRevealedRoundKey: null });
  });

  it("emits bidRaise with bid value for numeric bids and bidPass for null bids", () => {
    const start = createRound(createHomeState({ matchId: "m-bid" }), true);
    const afterRaise = submitBid(start, 0, 9);
    const afterPass = submitBid(afterRaise, 1, null);

    expect(
      resolveStateTransitionSounds(start, afterRaise, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: null,
      }),
    ).toEqual({ cues: [{ type: "bidRaise", bid: 9 }], nextRevealedRoundKey: null });

    expect(
      resolveStateTransitionSounds(afterRaise, afterPass, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: null,
      }),
    ).toEqual({ cues: [{ type: "bidPass" }], nextRevealedRoundKey: null });
  });

  it("emits trumpReveal once when AI pendingTrump appears and suppresses duplicate on commit", () => {
    let trumpPhase = createRound(createHomeState({ matchId: "m-trump" }), true);
    trumpPhase = submitBid(trumpPhase, 0, null);
    trumpPhase = submitBid(trumpPhase, 1, 7);
    trumpPhase = submitBid(trumpPhase, 2, null);
    trumpPhase = submitBid(trumpPhase, 3, null);

    const onPending = resolveStateTransitionSounds(trumpPhase, trumpPhase, {
      hydrated: true,
      prevPendingTrumpSuit: null,
      nextPendingTrumpSuit: "hearts",
      lastRevealedRoundKey: null,
    });
    expect(onPending).toEqual({
      cues: [{ type: "trumpReveal" }],
      nextRevealedRoundKey: "m-trump-1",
    });

    const committed = selectTrump(trumpPhase, 1, "hearts");
    const onCommit = resolveStateTransitionSounds(trumpPhase, committed, {
      hydrated: true,
      prevPendingTrumpSuit: "hearts",
      nextPendingTrumpSuit: null,
      lastRevealedRoundKey: onPending.nextRevealedRoundKey,
    });
    expect(onCommit).toEqual({
      cues: [],
      nextRevealedRoundKey: "m-trump-1",
    });
  });

  it("emits trumpReveal once when human or network commits trumpSuit directly", () => {
    let trumpPhase = createRound(createHomeState({ matchId: "m-human" }), true);
    trumpPhase = submitBid(trumpPhase, 0, 7);
    trumpPhase = submitBid(trumpPhase, 1, null);
    trumpPhase = submitBid(trumpPhase, 2, null);
    trumpPhase = submitBid(trumpPhase, 3, null);
    const committed = selectTrump(trumpPhase, 0, "clubs");

    expect(
      resolveStateTransitionSounds(trumpPhase, committed, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: null,
      }),
    ).toEqual({ cues: [{ type: "trumpReveal" }], nextRevealedRoundKey: "m-human-1" });
  });

  it("classifies card plays by priority: trumpCut > cardSlam (A/K or non-cut trump) > cardPlay", () => {
    const base = makePlayingState("spades");
    const leadHeart = withTrickCards(base, [
      { playerId: 0, card: { id: "hearts-8", suit: "hearts", rank: 8 } },
    ]);

    // Regular follow card -> cardPlay
    const followLow = withTrickCards(base, [
      { playerId: 0, card: { id: "hearts-8", suit: "hearts", rank: 8 } },
      { playerId: 1, card: { id: "hearts-9", suit: "hearts", rank: 9 } },
    ]);
    expect(
      resolveStateTransitionSounds(leadHeart, followLow, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "cardPlay" }]);

    // Ace of non-trump -> cardSlam
    const followAce = withTrickCards(base, [
      { playerId: 0, card: { id: "hearts-8", suit: "hearts", rank: 8 } },
      { playerId: 1, card: { id: "hearts-14", suit: "hearts", rank: 14 } },
    ]);
    expect(
      resolveStateTransitionSounds(leadHeart, followAce, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "cardSlam" }]);

    // King of non-trump -> cardSlam
    const followKing = withTrickCards(base, [
      { playerId: 0, card: { id: "hearts-8", suit: "hearts", rank: 8 } },
      { playerId: 1, card: { id: "hearts-13", suit: "hearts", rank: 13 } },
    ]);
    expect(
      resolveStateTransitionSounds(leadHeart, followKing, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "cardSlam" }]);

    // Leading trump (non-cut trump) -> cardSlam
    const leadTrump = withTrickCards(base, [
      { playerId: 0, card: { id: "spades-4", suit: "spades", rank: 4 } },
    ]);
    expect(
      resolveStateTransitionSounds(base, leadTrump, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "cardSlam" }]);

    // Trump cut (off-suit trump) -> trumpCut
    const cut = withTrickCards(base, [
      { playerId: 0, card: { id: "hearts-8", suit: "hearts", rank: 8 } },
      { playerId: 1, card: { id: "spades-2", suit: "spades", rank: 2 } },
    ]);
    expect(
      resolveStateTransitionSounds(leadHeart, cut, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "trumpCut" }]);
  });

  it("classifies the 4th card moved into lastTrick.plays without double-emitting and reports trickWin/trickLoss", () => {
    const base = makePlayingState("spades");
    const threeCards = withTrickCards(base, [
      { playerId: 0, card: { id: "hearts-6", suit: "hearts", rank: 6 } },
      { playerId: 1, card: { id: "hearts-9", suit: "hearts", rank: 9 } },
      { playerId: 2, card: { id: "hearts-10", suit: "hearts", rank: 10 } },
    ]);

    // Case 1: trick.plays cleared, 4th card only in lastTrick.plays (trump cut wins for team 1)
    const clearedTrickLoss: MatchState = {
      ...threeCards,
      phase: "trickResult",
      trick: { leaderId: 0, leadSuit: null, plays: [] },
      lastTrick: {
        leaderId: 0,
        leadSuit: "hearts",
        winnerId: 1,
        plays: [
          ...threeCards.trick.plays,
          { playerId: 3, card: { id: "spades-3", suit: "spades", rank: 3 } },
        ],
      },
    };
    expect(
      resolveStateTransitionSounds(threeCards, clearedTrickLoss, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "trumpCut" }, { type: "trickLoss" }]);

    // Case 2: real engine transition where trick.plays keeps 4 cards alongside lastTrick (team 0 wins)
    const hands = base.players.map((player) => {
      if (player.id === 0) return { ...player, hand: [{ id: "hearts-6", suit: "hearts" as const, rank: 6 as const }] };
      if (player.id === 1) return { ...player, hand: [{ id: "hearts-9", suit: "hearts" as const, rank: 9 as const }] };
      if (player.id === 2) return { ...player, hand: [{ id: "hearts-10", suit: "hearts" as const, rank: 10 as const }] };
      return { ...player, hand: [{ id: "hearts-14", suit: "hearts" as const, rank: 14 as const }] };
    });
    const beforeFourth: MatchState = { ...threeCards, players: hands };
    const afterFourth = playCard(beforeFourth, 3, "hearts-14");
    expect(
      resolveStateTransitionSounds(beforeFourth, afterFourth, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "cardSlam" }, { type: "trickLoss" }]);

    const teamZeroWin: MatchState = {
      ...threeCards,
      phase: "trickResult",
      trick: { leaderId: 0, leadSuit: null, plays: [] },
      lastTrick: {
        leaderId: 0,
        leadSuit: "hearts",
        winnerId: 2,
        plays: [
          ...threeCards.trick.plays,
          { playerId: 3, card: { id: "hearts-2", suit: "hearts", rank: 2 } },
        ],
      },
    };
    expect(
      resolveStateTransitionSounds(threeCards, teamZeroWin, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "cardPlay" }, { type: "trickWin" }]);
  });

  it("emits matchVictory or matchDefeat only when entering a final roundResult", () => {
    const trickResult: MatchState = { ...makePlayingState("spades"), phase: "trickResult", targetScore: 31 };
    const victory: MatchState = { ...trickResult, phase: "roundResult", status: "completed", scores: { 0: 31, 1: 18 } };
    const defeat: MatchState = { ...trickResult, phase: "roundResult", status: "completed", scores: { 0: 14, 1: 33 } };
    const midMatchResult: MatchState = { ...trickResult, phase: "roundResult", status: "roundResult", scores: { 0: 20, 1: 12 } };

    expect(
      resolveStateTransitionSounds(trickResult, victory, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "matchVictory" }]);

    expect(
      resolveStateTransitionSounds(trickResult, defeat, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([{ type: "matchDefeat" }]);

    expect(
      resolveStateTransitionSounds(trickResult, midMatchResult, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([]);

    // Re-render on the same roundResult does not re-emit matchVictory
    expect(
      resolveStateTransitionSounds(victory, victory, {
        hydrated: true,
        prevPendingTrumpSuit: null,
        nextPendingTrumpSuit: null,
        lastRevealedRoundKey: "m-1-1",
      }).cues,
    ).toEqual([]);
  });

  it("defers level-up sound only when roundResult ends the match", () => {
    expect(LEVEL_UP_WITH_MATCH_END_DELAY_MS).toBe(1500);
    expect(shouldDeferLevelUpSound("roundResult", { 0: 31, 1: 12 }, 31)).toBe(true);
    expect(shouldDeferLevelUpSound("roundResult", { 0: 10, 1: 31 }, 31)).toBe(true);
    expect(shouldDeferLevelUpSound("roundResult", { 0: 24, 1: 12 }, 31)).toBe(false);
    expect(shouldDeferLevelUpSound("playing", { 0: 31, 1: 12 }, 31)).toBe(false);
  });

  it("keeps LevelUpModal contract scheduling playLevelUp with delay and clearing timeout on cleanup", () => {
    const modalSource = readFileSync(join(root, "components/tarneeb/level-up-modal.tsx"), "utf8");
    expect(modalSource).toContain("playLevelUp");
    expect(modalSource).toContain("shouldDeferLevelUpSound(state.phase, state.scores, state.targetScore)");
    expect(modalSource).toContain("LEVEL_UP_WITH_MATCH_END_DELAY_MS");
    expect(modalSource).toContain("setTimeout(");
    expect(modalSource).toContain("clearTimeout(");
  });
});
