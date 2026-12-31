// B-4 fresh-trick guard (P1-3, fresh-trick scope): T2 impossible-ruff pin +
// static-layer behavioral pin.
// The guard lifts the flat void penalty only where a ruff is impossible:
// fresh trick + both opponents confirmed void in trump (solver), or
// trumpRisk === 0 for the led suit (static scorer). Pre-guard, seed 971's
// solver picked ♦12 (score 1.800) and seed 3007/6's lead was ♣11.
import { describe, expect, it } from "vitest";
import { solveEndgame } from "../lib/tarneeb/ai-endgame";
import { chooseAiCard } from "../lib/tarneeb/ai";
import { randomDealState } from "./batch1-helpers";

describe("batch1 — impossible-ruff guard (fresh trick only)", () => {
  it("T2: seed 971 — both opponents void in trump, solver leads ♥10 (was ♦12)", () => {
    // randomDealState(971, 9, 1): trump spades, AI ♥10/♥3/♦12/♥2, both
    // opponents void in ♥ and ♠; estimateOpponentTrumpRisk(♥, ♠) = 0 exactly.
    const state = randomDealState(971, 9, 1);
    const pick = solveEndgame(state, 1, "خبير");
    expect(pick?.card.suit).toBe("hearts");
    expect(pick?.card.rank).toBe(10);
  });

  it("static: seed 3007/6 — guard lifts the penalty, lead is ♦14 (was ♣11)", () => {
    // Fresh lead battery state: the static guard lifts the penalty on the
    // zero-risk ♦14; pre-guard the pick was ♣11. Both lead suits have
    // trumpRisk 0 — a benign re-ranking among zero-risk leads.
    const state = randomDealState(3007, 6, 1);
    const pick = chooseAiCard(state, 1, "خبير", "متوازن", undefined, {
      recordMetrics: false,
      recordDecision: false,
    });
    expect(pick.suit).toBe("diamonds");
    expect(pick.rank).toBe(14);
  });
});
