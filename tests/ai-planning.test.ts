import { describe, expect, it } from "vitest";
import { buildPartnerBeliefs, chooseAiPlan, scoreLeadPlan } from "../lib/tarneeb/ai-planning";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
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
});
