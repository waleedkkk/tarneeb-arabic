import { describe, expect, it } from "vitest";
import { analyzePartnerSignals } from "../lib/tarneeb/partner-signals";
import { createHomeState, createRound } from "../lib/tarneeb/engine";

describe("تحليل إشارات الشريك (analyzePartnerSignals)", () => {
  it("يرصد تفويت الشريك للنوع برتبة صغيرة", () => {
    let state = createRound(createHomeState(), true);
    state = {
      ...state,
      phase: "playing",
      bidding: { ...state.bidding, trumpSuit: "spades" },
      trick: {
        leaderId: 3,
        leadSuit: "hearts",
        plays: [
          { playerId: 3, card: { id: "h-K", suit: "hearts", rank: 13 } },
          { playerId: 0, card: { id: "h-4", suit: "hearts", rank: 4 } }, // الشريك رمى 4
        ],
      },
    };

    const signals = analyzePartnerSignals(state, 2);
    expect(signals.humanDuckedLead).toBe(true);
    expect(signals.duckedSuit).toBe("hearts");
    expect(signals.partnerAlreadyCutWithTrump).toBe(false);
  });

  it("يرصد قطع الشريك بالطرنيب فلا يقطع البوت فوقه", () => {
    let state = createRound(createHomeState(), true);
    state = {
      ...state,
      phase: "playing",
      bidding: { ...state.bidding, trumpSuit: "spades" },
      trick: {
        leaderId: 1,
        leadSuit: "diamonds",
        plays: [
          { playerId: 1, card: { id: "d-A", suit: "diamonds", rank: 14 } },
          { playerId: 0, card: { id: "s-5", suit: "spades", rank: 5 } }, // الشريك قطع بطرنيب
        ],
      },
    };

    const signals = analyzePartnerSignals(state, 2);
    expect(signals.partnerAlreadyCutWithTrump).toBe(true);
  });
});
