import { describe, expect, it } from "vitest";
import { buildPartnerBeliefs, chooseAiPlan, scoreLeadPlan, scorePartnerCardInterest } from "../lib/tarneeb/ai-planning";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import { createPlayerLearningSummary, observeLearningEvent } from "../lib/tarneeb/player-learning";
import type { Card, MatchState, Suit } from "../lib/tarneeb/types";

const card = (suit: Suit, rank: Card["rank"]): Card => ({ id: `${suit}-${rank}`, suit, rank });

function stateWith(overrides: Partial<MatchState> = {}): MatchState {
  const base = createRound(createHomeState(), true);
  return {
    ...base,
    phase: "playing",
    bidding: { ...base.bidding, highestBidder: 0, highestBid: 9, trumpSuit: "spades" },
    trick: { leaderId: 2, leadSuit: null, plays: [] },
    players: base.players.map((player) => player.id === 2
      ? { ...player, hand: [card("hearts", 14), card("clubs", 3)], handCount: 2 }
      : player),
    ...overrides,
  };
}

describe("التخطيط القصير للذكاء الاصطناعي", () => {
  it("يبني معتقدات الشريك من المعلومات الظاهرة فقط", () => {
    const state = stateWith();
    const beliefs = buildPartnerBeliefs(state, 2);
    expect(beliefs).toHaveLength(4);
    expect(beliefs.every((belief) => belief.probabilityOfVoid >= 0 && belief.probabilityOfVoid <= 1)).toBe(true);
    expect(beliefs.every((belief) => belief.confidence >= 0 && belief.confidence <= 1)).toBe(true);
  });

  it("يميز بين خطة تحقيق العقد وخطة الضغط الدفاعي", () => {
    const attacking = chooseAiPlan(stateWith({ tricksWon: { 0: 3, 1: 5 } }), 2);
    const defending = chooseAiPlan(stateWith({ bidding: { ...stateWith().bidding, highestBidder: 1, highestBid: 9, trumpSuit: "spades" } }), 2);
    expect(attacking.goal).toBe("make-contract");
    expect(defending.goal).toBe("set-contract");
  });

  it("يعيد درجة محدودة ولا يفرض خطة على قرار واضح", () => {
    const state = stateWith();
    const value = scoreLeadPlan(state, 2, card("hearts", 14));
    expect(Number.isFinite(value)).toBe(true);
    expect(Math.abs(value)).toBeLessThanOrEqual(0.5);
  });

  it("يفصل مصلحة الشريك عن القرار ويكافئ تسليم اللعب لصاحب الطلب", () => {
    const state = stateWith();
    const helpful = scorePartnerCardInterest(state, 2, card("hearts", 14));
    const neutral = scorePartnerCardInterest(state, 2, card("clubs", 3));

    expect(helpful.deliversLead).toBe(true);
    expect(helpful.score).toBeGreaterThan(neutral.score);
  });

  it("يحمي لمّة الشريك الرابحة ويقلل قيمة إهدار الطرنيب فوقها", () => {
    const state = stateWith({
      trick: {
        leaderId: 1,
        leadSuit: "hearts",
        plays: [
          { playerId: 1, card: card("hearts", 5) },
          { playerId: 0, card: card("hearts", 14) },
        ],
      },
      players: [
        ...stateWith().players.slice(0, 2),
        { ...stateWith().players[2], hand: [card("hearts", 9), card("spades", 13)], handCount: 2 },
        ...stateWith().players.slice(3),
      ],
    });
    const sideSuit = scorePartnerCardInterest(state, 2, card("hearts", 9));
    const trump = scorePartnerCardInterest(state, 2, card("spades", 13));

    expect(sideSuit.protectsWinningPartner).toBe(true);
    expect(trump.avoidsUnnecessaryPartnerCut).toBe(true);
    expect(sideSuit.score).toBeGreaterThan(trump.score);
  });

  it("يستخدم ذاكرة التعاون كتعزيز محدود عند حفظ طرنيب الشريك", () => {
    const state = stateWith();
    let summary = createPlayerLearningSummary("partner-model");
    for (let index = 0; index < 12; index += 1) {
      summary = observeLearningEvent(summary, { bid: 9, preservedTrumpForPartner: true });
    }
    const withoutLearning = scorePartnerCardInterest(state, 2, card("hearts", 14));
    const withLearning = scorePartnerCardInterest(state, 2, card("hearts", 14), summary);

    expect(withLearning.score).toBeGreaterThan(withoutLearning.score);
  });
});

/**
 * الحقل الشقيق followsSignal (P2-2، المرحلة 4 من B-4): نفس العيب كان هنا —
 * لعب ورقة من نوع مُتجنَّب كان يُحتسب اتباعاً. سجل اللمم يبني إشارتين من
 * تطفيش الشريك (0): سباتي 3 → تجنّب سباتي، ديناري 12 → تشجيع ديناري.
 */
describe("مؤشر اتباع الإشارة في مصلحة الشريك", () => {
  function signalState(): MatchState {
    const base = stateWith();
    return {
      ...base,
      players: base.players.map((player) => player.id === 2
        ? { ...player, hand: [card("hearts", 2), card("spades", 5)], handCount: 2 }
        : player),
      matchLog: {
        bids: [],
        tricks: [
          {
            trickNumber: 1, winnerId: 1, winnerName: "P1",
            plays: [
              { playerId: 1, card: card("hearts", 14), playerName: "P1" },
              { playerId: 0, card: card("clubs", 3), playerName: "P0" },
            ],
          },
          {
            trickNumber: 2, winnerId: 1, winnerName: "P1",
            plays: [
              { playerId: 1, card: card("hearts", 13), playerName: "P1" },
              { playerId: 0, card: card("diamonds", 12), playerName: "P0" },
            ],
          },
        ],
      },
    };
  }

  it("اللعب في نوع مُتجنَّب ليس اتباعاً، والتشجيع اتباع، والمحايد ليس اتباعاً", () => {
    const state = signalState();
    expect(scorePartnerCardInterest(state, 2, card("clubs", 3)).followsSignal).toBe(false);
    expect(scorePartnerCardInterest(state, 2, card("diamonds", 12)).followsSignal).toBe(true);
    expect(scorePartnerCardInterest(state, 2, card("hearts", 2)).followsSignal).toBe(false);
  });

  it("الإصلاح لم يغيّر الدرجة: التشجيع أعلى من المحايد أعلى من المتجنَّب", () => {
    const state = signalState();
    const avoid = scorePartnerCardInterest(state, 2, card("clubs", 3));
    const neutral = scorePartnerCardInterest(state, 2, card("hearts", 2));
    const encourage = scorePartnerCardInterest(state, 2, card("diamonds", 12));
    expect(encourage.score).toBeGreaterThan(neutral.score);
    expect(neutral.score).toBeGreaterThan(avoid.score);
  });
});
