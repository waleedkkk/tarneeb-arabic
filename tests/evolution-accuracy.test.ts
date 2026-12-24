import { describe, expect, it } from "vitest";
import { chooseAiCard, chooseAiTrump } from "../lib/tarneeb/ai";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import { AI_PERSONAS, type AiPersona } from "../lib/tarneeb/personas";
import { computeTarneebHandFitness } from "../lib/tarneeb/training-simulation-core";
import type { Card, MatchState } from "../lib/tarneeb/types";

function makeCard(suit: Card["suit"], rank: Card["rank"]): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function withPersona(preserveTrump: boolean): AiPersona {
  return {
    ...AI_PERSONAS.walid,
    bidBias: 0,
    trumpLengthBias: 0.3,
    trumpHonorBias: 0.5,
    leadRankBias: 0,
    preserveTrump,
    preferWinningPressure: false,
  };
}

describe("دقة التطور: preserveTrump وعدالة المعرفة الظاهرة", () => {
  it("يفضّل الحفاظ على الطرنيب عند رمي ورقة خاسرة في المستوى المتوازن", () => {
    const base = createRound(createHomeState(), true);
    const hand = [
      makeCard("hearts", 2),
      makeCard("clubs", 3),
    ];
    const losingState: MatchState = {
      ...base,
      phase: "playing",
      bidding: { ...base.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "hearts" },
      trick: {
        leaderId: 1,
        leadSuit: "spades",
        plays: [{ playerId: 1, card: makeCard("hearts", 14) }],
      },
      players: base.players.map((p) => (p.id === 2 ? { ...p, hand, handCount: hand.length } : p)),
    };
    const keepClubs = chooseAiCard(losingState, 2, "متوازن", "متوازن", "walid", {
      personaOverride: withPersona(true),
      recordDecision: false,
      recordMetrics: false,
      seed: 1,
    });
    const discardLowest = chooseAiCard(losingState, 2, "متوازن", "متوازن", "walid", {
      personaOverride: withPersona(false),
      recordDecision: false,
      recordMetrics: false,
      seed: 1,
    });
    expect(keepClubs.suit).toBe("clubs");
    expect(discardLowest.suit).toBe("hearts");
  });

  it("يتجنب قطع لطشة رخيصة في اليد الثانية بطرنيب قليل أو عالٍ عند تفعيل preserveTrump", () => {
    const base = createRound(createHomeState(), true);
    const hand = [
      makeCard("hearts", 12),
      makeCard("clubs", 3),
    ];
    const state: MatchState = {
      ...base,
      phase: "playing",
      bidding: { ...base.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "hearts" },
      trick: {
        leaderId: 0,
        leadSuit: "spades",
        plays: [{ playerId: 0, card: makeCard("spades", 7) }],
      },
      players: base.players.map((p) => (p.id === 1 ? { ...p, hand, handCount: hand.length } : p)),
    };

    const preservePick = chooseAiCard(state, 1, "متوازن", "متوازن", "walid", {
      personaOverride: { ...withPersona(true), preferWinningPressure: true },
      recordDecision: false,
      recordMetrics: false,
      seed: 2,
    });
    expect(preservePick.id).toBe("clubs-3");

    const spendPick = chooseAiCard(state, 1, "متوازن", "متوازن", "walid", {
      personaOverride: { ...withPersona(false), preferWinningPressure: true },
      recordDecision: false,
      recordMetrics: false,
      seed: 2,
    });
    expect(spendPick.id).toBe("hearts-12");
  });

  it("يميز بين preserveTrump=true (سيطرة الشرف) وfalse (الطول) عند اختيار الطرنيب", () => {
    const hand = [
      makeCard("spades", 14),
      makeCard("spades", 13),
      makeCard("spades", 3),
      makeCard("spades", 2),
      makeCard("hearts", 12),
      makeCard("hearts", 10),
      makeCard("hearts", 9),
      makeCard("hearts", 8),
      makeCard("hearts", 7),
    ];
    const preserveTrump = chooseAiTrump(hand, "متوازن", "متوازن", "walid", {
      personaOverride: withPersona(true),
      recordDecision: false,
      recordMetrics: false,
    });
    const lengthTrump = chooseAiTrump(hand, "متوازن", "متوازن", "walid", {
      personaOverride: withPersona(false),
      recordDecision: false,
      recordMetrics: false,
    });
    expect(preserveTrump).toBe("spades");
    expect(lengthTrump).toBe("hearts");
  });

  it("يحافظ على عدم الاعتماد على أوراق الخصوم المخفية عند تفعيل preserveTrump", () => {
    const base = createRound(createHomeState(), true);
    const ownHand = [makeCard("hearts", 11), makeCard("diamonds", 4)];
    const stateA: MatchState = {
      ...base,
      phase: "playing",
      bidding: { ...base.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "hearts" },
      trick: { leaderId: 0, leadSuit: "spades", plays: [{ playerId: 0, card: makeCard("spades", 6) }] },
      players: base.players.map((p) => {
        if (p.id === 1) return { ...p, hand: ownHand, handCount: ownHand.length };
        if (p.id === 2) return { ...p, hand: [makeCard("clubs", 14), makeCard("clubs", 2)], handCount: 2 };
        return p;
      }),
    };
    const stateB: MatchState = {
      ...stateA,
      players: stateA.players.map((p) => (p.id === 2 ? { ...p, hand: [makeCard("spades", 14), makeCard("spades", 13)], handCount: 2 } : p)),
    };
    const opts = { personaOverride: withPersona(true), recordDecision: false, recordMetrics: false, seed: 9 };
    expect(chooseAiCard(stateA, 1, "متوازن", "متوازن", "walid", opts)).toEqual(
      chooseAiCard(stateB, 1, "متوازن", "متوازن", "walid", opts),
    );
  });
});

describe("دالة اللياقة الحقيقية لنقاط الطرنيب (computeTarneebHandFitness)", () => {
  it("تميّز قيمة العقد وفارق النقاط وتبقى دائمًا داخل [0, 1]", () => {
    const made11 = computeTarneebHandFitness(
      { bid: 11, bidderTeam: 0, madeContract: true, roundTricks: { 0: 11, 1: 2 }, scoreChange: { 0: 11, 1: 0 } },
      0,
    );
    const made7 = computeTarneebHandFitness(
      { bid: 7, bidderTeam: 0, madeContract: true, roundTricks: { 0: 7, 1: 6 }, scoreChange: { 0: 7, 1: 0 } },
      0,
    );
    const failed11 = computeTarneebHandFitness(
      { bid: 11, bidderTeam: 0, madeContract: false, roundTricks: { 0: 7, 1: 6 }, scoreChange: { 0: -11, 1: 6 } },
      0,
    );
    const failed8 = computeTarneebHandFitness(
      { bid: 8, bidderTeam: 0, madeContract: false, roundTricks: { 0: 7, 1: 6 }, scoreChange: { 0: -8, 1: 6 } },
      0,
    );
    const brokeOpp9 = computeTarneebHandFitness(
      { bid: 9, bidderTeam: 1, madeContract: false, roundTricks: { 0: 5, 1: 8 }, scoreChange: { 0: 5, 1: -9 } },
      0,
    );
    const oppMade8 = computeTarneebHandFitness(
      { bid: 8, bidderTeam: 1, madeContract: true, roundTricks: { 0: 5, 1: 8 }, scoreChange: { 0: 0, 1: 8 } },
      0,
    );

    expect(made11).toBeGreaterThan(made7);
    expect(failed11).toBeLessThan(failed8);
    expect(brokeOpp9).toBeGreaterThan(oppMade8);
    for (const score of [made11, made7, failed11, failed8, brokeOpp9, oppMade8]) {
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    }
    const maxPossible = computeTarneebHandFitness(
      { bid: 13, bidderTeam: 0, madeContract: true, roundTricks: { 0: 13, 1: 0 }, scoreChange: { 0: 26, 1: 0 } },
      0,
    );
    const minPossible = computeTarneebHandFitness(
      { bid: 13, bidderTeam: 0, madeContract: false, roundTricks: { 0: 0, 1: 13 }, scoreChange: { 0: -13, 1: 13 } },
      0,
    );
    expect(maxPossible).toBe(1);
    expect(minPossible).toBe(0);
  });
});
