import { describe, expect, it } from "vitest";
import { analyzeHumanDecision, summarizePlayStyle, type HumanCardDecision } from "../lib/tarneeb/play-style-memory";
import { createHomeState, createRound } from "../lib/tarneeb/engine";

describe("ذاكرة أسلوب اللعب الورقي (play-style-memory)", () => {
  it("يكتشف تفويت اللطش مع القدرة على الفوز", () => {
    let state = createRound(createHomeState(), true);
    state = {
      ...state,
      trick: {
        leaderId: 1,
        leadSuit: "spades",
        plays: [{ playerId: 1, card: { id: "s-10", suit: "spades", rank: 10 } }],
      },
    };

    const hand = [
      { id: "s-A", suit: "spades", rank: 14 } as const,
      { id: "s-4", suit: "spades", rank: 4 } as const,
    ];
    // اللاعب اختار رمي 4 رغم قدرته على الفوز بالـ A
    const played = { id: "s-4", suit: "spades", rank: 4 } as const;

    const decision = analyzeHumanDecision(played, state, hand);
    expect(decision.duckedTrick).toBe(true);
    expect(decision.ledTrump).toBe(false);
  });

  it("يلخص أسلوب اللعب ويحدد مستوى الثقة بناءً على عدد العينات", () => {
    const decisions: HumanCardDecision[] = Array.from({ length: 20 }, (_, i) => ({
      duckedTrick: i % 4 === 0,
      ledTrump: i % 5 === 0,
      rank: 10,
      suit: "hearts",
      timestamp: 1,
    }));

    const summary = summarizePlayStyle(decisions);
    expect(summary.totalDecisions).toBe(20);
    expect(summary.confidenceLevel).toBe("medium");
    expect(summary.duckCount).toBe(5);
    expect(summary.duckRate).toBe(0.25);
  });
});
