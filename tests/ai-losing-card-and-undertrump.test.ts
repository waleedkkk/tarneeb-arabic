import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chooseAiCard } from "../lib/tarneeb/ai";
import { createHomeState, createRound, isWinningTrumpCutPlay } from "../lib/tarneeb/engine";
import { resolveStateTransitionSounds } from "../lib/tarneeb/sound-events";
import type { Card, MatchState, Rank, Seat, Suit } from "../lib/tarneeb/types";

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function makeDefensiveRoundState(opts: {
  trump: Suit | null;
  leadSuit: Suit;
  plays: Array<{ playerId: Seat; card: Card }>;
  seat: 1 | 2 | 3;
  hand: Card[];
  otherHands?: Partial<Record<Seat, Card[]>>;
  bid?: number;
  round?: number;
}): MatchState {
  const base = createRound(createHomeState(), true);
  const leaderId = opts.plays[0]?.playerId ?? 0;
  return {
    ...base,
    matchId: "test-match-losing-cards",
    round: opts.round ?? 5,
    phase: "playing",
    bidding: {
      ...base.bidding,
      highestBidder: 0,
      highestBid: opts.bid ?? 9,
      trumpSuit: opts.trump,
      isSun: opts.trump === null,
    },
    trick: {
      leaderId,
      leadSuit: opts.leadSuit,
      plays: opts.plays,
    },
    players: base.players.map((player) => {
      if (player.id === opts.seat) {
        return { ...player, hand: opts.hand, handCount: opts.hand.length };
      }
      const override = opts.otherHands?.[player.id];
      if (override) {
        return { ...player, hand: override, handCount: override.length };
      }
      return player;
    }),
  };
}

const SOUND_CTX = {
  hydrated: true,
  prevPendingTrumpSuit: null,
  nextPendingTrumpSuit: null,
  lastRevealedRoundKey: "test-match-losing-cards-5",
} as const;

describe("Expert AI losing-card preservation (exact screenshot scenarios)", () => {
  it("Trick 1 (A♦ trump led): jihad and humam play lowest trump instead of burning K♦ / Q♦", () => {
    const jihadState = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "diamonds",
      plays: [{ playerId: 0, card: card("diamonds", 14) }],
      seat: 1,
      hand: [card("diamonds", 13), card("diamonds", 5), card("diamonds", 2)],
    });
    expect(chooseAiCard(jihadState, 1, "خبير", "متوازن", "jihad")).toEqual(card("diamonds", 2));

    const humamState = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "diamonds",
      plays: [
        { playerId: 0, card: card("diamonds", 14) },
        { playerId: 1, card: card("diamonds", 2) },
        { playerId: 2, card: card("diamonds", 4) },
      ],
      seat: 3,
      hand: [card("diamonds", 12), card("diamonds", 8), card("diamonds", 3)],
    });
    expect(chooseAiCard(humamState, 3, "خبير", "متوازن", "humam")).toEqual(card("diamonds", 3));
  });

  it("Trick 2 (A♥ led): jihad and humam preserve Q♥ / K♥ instead of burning them under A♥", () => {
    const jihadState = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [{ playerId: 0, card: card("hearts", 14) }],
      seat: 1,
      hand: [card("hearts", 12), card("hearts", 5)],
    });
    expect(chooseAiCard(jihadState, 1, "خبير", "متوازن", "jihad")).toEqual(card("hearts", 5));

    const humamState = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [
        { playerId: 0, card: card("hearts", 14) },
        { playerId: 1, card: card("hearts", 5) },
        { playerId: 2, card: card("hearts", 6) },
      ],
      seat: 3,
      hand: [card("hearts", 13), card("hearts", 11)],
    });
    expect(chooseAiCard(humamState, 3, "خبير", "متوازن", "humam")).toEqual(card("hearts", 11));
  });

  it("Trick 3 (A♠ led): jihad and humam preserve K♠ / 10♠ instead of burning them under A♠", () => {
    const jihadState = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "spades",
      plays: [{ playerId: 0, card: card("spades", 14) }],
      seat: 1,
      hand: [card("spades", 13), card("spades", 4)],
    });
    expect(chooseAiCard(jihadState, 1, "خبير", "متوازن", "jihad")).toEqual(card("spades", 4));

    const humamState = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "spades",
      plays: [
        { playerId: 0, card: card("spades", 14) },
        { playerId: 1, card: card("spades", 4) },
        { playerId: 2, card: card("spades", 2) },
      ],
      seat: 3,
      hand: [card("spades", 10), card("spades", 3)],
    });
    expect(chooseAiCard(humamState, 3, "خبير", "متوازن", "humam")).toEqual(card("spades", 3));
  });

  it("preserves K♣, trump 2♦, and honor guards when sloughing while void", () => {
    // Void in hearts while opponent seat 2 is winning with 9♦: must keep K♣ and trump 2♦, discard 3♣.
    const keepControlAndTrump = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [
        { playerId: 0, card: card("hearts", 14) },
        { playerId: 1, card: card("hearts", 6) },
        { playerId: 2, card: card("diamonds", 9) },
      ],
      seat: 3,
      hand: [card("clubs", 13), card("clubs", 3), card("diamonds", 2)],
    });
    expect(chooseAiCard(keepControlAndTrump, 3, "خبير", "متوازن", "humam")).toEqual(card("clubs", 3));

    // Void in spades while opponent seat 2 is winning with 9♦: discarding 5♥ would bare K♥ (doubleton), so discard 6♣ instead.
    const protectHonorGuard = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "spades",
      plays: [
        { playerId: 0, card: card("spades", 14) },
        { playerId: 1, card: card("spades", 4) },
        { playerId: 2, card: card("diamonds", 9) },
      ],
      seat: 3,
      hand: [card("hearts", 13), card("hearts", 5), card("clubs", 6), card("clubs", 7)],
    });
    expect(chooseAiCard(protectHonorGuard, 3, "خبير", "متوازن", "jihad")).toEqual(card("clubs", 6));
  });

  it("maintains AI fairness invariant when hidden opponent hands are mutated", () => {
    const base = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [{ playerId: 0, card: card("hearts", 14) }],
      seat: 1,
      hand: [card("hearts", 12), card("hearts", 5)],
      otherHands: {
        0: [card("spades", 2), card("clubs", 2)],
        2: [card("diamonds", 14), card("spades", 14)],
      },
    });
    const mutated = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [{ playerId: 0, card: card("hearts", 14) }],
      seat: 1,
      hand: [card("hearts", 12), card("hearts", 5)],
      otherHands: {
        0: [card("hearts", 13), card("diamonds", 13)],
        2: [card("clubs", 3), card("clubs", 4)],
      },
    });
    expect(chooseAiCard(mutated, 1, "خبير", "متوازن", "jihad")).toEqual(
      chooseAiCard(base, 1, "خبير", "متوازن", "jihad"),
    );
  });
});

describe("effective winning trump-cut detection (under-trumps do not trigger cut effects)", () => {
  it("classifies first cut and higher over-trump as winning cuts, and smaller under-trump as false", () => {
    const firstCutPlays = [
      { playerId: 0 as Seat, card: card("hearts", 14) },
      { playerId: 1 as Seat, card: card("diamonds", 9) },
    ];
    expect(isWinningTrumpCutPlay(firstCutPlays, 0, "diamonds")).toBe(false);
    expect(isWinningTrumpCutPlay(firstCutPlays, 1, "diamonds")).toBe(true);
    expect(isWinningTrumpCutPlay(firstCutPlays, 1, null)).toBe(false);

    const underTrumpPlays = [
      ...firstCutPlays,
      { playerId: 2 as Seat, card: card("diamonds", 4) },
    ];
    expect(isWinningTrumpCutPlay(underTrumpPlays, 1, "diamonds")).toBe(true);
    expect(isWinningTrumpCutPlay(underTrumpPlays, 2, "diamonds")).toBe(false);

    const overTrumpPlays = [
      ...firstCutPlays,
      { playerId: 2 as Seat, card: card("diamonds", 11) },
    ];
    expect(isWinningTrumpCutPlay(overTrumpPlays, 2, "diamonds")).toBe(true);

    const trumpLeadPlays = [
      { playerId: 0 as Seat, card: card("diamonds", 14) },
      { playerId: 1 as Seat, card: card("diamonds", 4) },
    ];
    expect(isWinningTrumpCutPlay(trumpLeadPlays, 1, "diamonds")).toBe(false);
  });

  it("emits trumpCut sound only for winning cuts/over-trumps and cardPlay for losing under-trumps", () => {
    const lead = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [{ playerId: 0, card: card("hearts", 14) }],
      seat: 1,
      hand: [],
    });
    const firstCut = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [
        { playerId: 0, card: card("hearts", 14) },
        { playerId: 1, card: card("diamonds", 9) },
      ],
      seat: 2,
      hand: [],
    });
    expect(resolveStateTransitionSounds(lead, firstCut, SOUND_CTX).cues).toEqual([{ type: "trumpCut" }]);

    const underTrump = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [
        { playerId: 0, card: card("hearts", 14) },
        { playerId: 1, card: card("diamonds", 9) },
        { playerId: 2, card: card("diamonds", 4) },
      ],
      seat: 3,
      hand: [],
    });
    expect(resolveStateTransitionSounds(firstCut, underTrump, SOUND_CTX).cues).toEqual([{ type: "cardPlay" }]);

    const overTrump = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [
        { playerId: 0, card: card("hearts", 14) },
        { playerId: 1, card: card("diamonds", 9) },
        { playerId: 2, card: card("diamonds", 11) },
      ],
      seat: 3,
      hand: [],
    });
    expect(resolveStateTransitionSounds(firstCut, overTrump, SOUND_CTX).cues).toEqual([{ type: "trumpCut" }]);

    // 4th-card losing under-trump moved into lastTrick must emit cardPlay, not trumpCut
    const beforeFourth = makeDefensiveRoundState({
      trump: "diamonds",
      leadSuit: "hearts",
      plays: [
        { playerId: 0, card: card("hearts", 14) },
        { playerId: 1, card: card("diamonds", 9) },
        { playerId: 2, card: card("hearts", 6) },
      ],
      seat: 3,
      hand: [],
    });
    const afterFourthUnderTrump: MatchState = {
      ...beforeFourth,
      phase: "trickResult",
      trick: { leaderId: 0, leadSuit: null, plays: [] },
      lastTrick: {
        leaderId: 0,
        leadSuit: "hearts",
        winnerId: 1,
        plays: [
          ...beforeFourth.trick.plays,
          { playerId: 3, card: card("diamonds", 3) },
        ],
      },
    };
    expect(resolveStateTransitionSounds(beforeFourth, afterFourthUnderTrump, SOUND_CTX).cues).toEqual([
      { type: "cardPlay" },
      { type: "trickLoss" },
    ]);
  });

  it("wires isWinningTrumpCutPlay into table VFX, table shake, and trick history modal", () => {
    const tableSrc = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(tableSrc).toMatch(/const isTrumpCutBySeat =[\s\S]*?isWinningTrumpCutPlay\(state\.trick\.plays, playIndex, trump\)/);
    expect(tableSrc).toMatch(/const trumpCutPulseKey =[\s\S]*?isWinningTrumpCutPlay\(state\.trick\.plays, latestTrickPlayIndex, trump\)/);

    const historySrc = readFileSync(join(process.cwd(), "components/tarneeb/trick-history-modal.tsx"), "utf8");
    expect(historySrc).toContain("const isTrumpCut = isWinningTrumpCutPlay(trick.plays, pIdx, trumpSuit);");
  });
});
