// Phase 5 (B-4) — T4: signal-suppression precedence pins — UPDATED for the
// LANDED variant B (Damon's decision, G4, 2026-12-31).
//
// New precedence: at hand ≤ 2 on a fresh trick, when the solver cannot
// distinguish its top two leads (weighted-score margin within the measured
// Monte-Carlo noise band ε), the partner's public encourage signal breaks
// the tie — the second card wins iff it is encouraged and the top is not
// (lib/tarneeb/ai-endgame.ts, solveEndgame, after the sort and null gates).
// Only `encourage` is consulted; `avoid` is ignored. Expert hands of 3–4
// are excluded (unmeasured). Control seeds 17/20 agree by coincidence
// (solver pick == encouraged card); boundary seed 1 documents the hand ≤ 2
// gate (balanced with 3 cards falls through to chooseLeadCard, expert
// does not — and B does not apply at hand 3).
// Run: npx vitest run tests/batch1-signal-precedence.test.ts
import { describe, expect, it } from "vitest";
import { chooseAiCard } from "../lib/tarneeb/ai";
import { solveEndgame } from "../lib/tarneeb/ai-endgame";
import { getPartnerDiscardSignals } from "../lib/tarneeb/ai-knowledge";
import { cardLabel, randomDealState } from "./batch1-helpers";

const QUIET = { recordMetrics: false, recordDecision: false } as const;

describe("phase5 — T4 signal precedence (LANDED variant B)", () => {
  it("seed 27: expert, 2 cards — variant B tie-break picks ♦4 (encouraged) over ♣14", () => {
    const state = randomDealState(27, 11, 1);
    expect(state.players[1].hand.map(cardLabel).sort()).toEqual(["clubs:14", "diamonds:4"]);
    expect(state.bidding.trumpSuit).toBe("clubs");
    expect(state.trick.plays.length).toBe(0);
    const sig = getPartnerDiscardSignals(state, 1);
    expect(sig.encourage).toEqual(["diamonds", "spades"]);
    // ♦4 is in an encouraged suit and the solver's top two are within the
    // measured noise band (marginW 0.286 ≤ ε 0.502) — the tie-break swaps
    // the trump ace ♣14 for the encouraged ♦4. Both cards are oracle-optimal
    // (value 0), so this is a behavior pin, not a quality claim.
    expect(solveEndgame(state, 1, "خبير")).not.toBeNull();
    expect(cardLabel(solveEndgame(state, 1, "خبير")!.card)).toBe("diamonds:4");
    expect(cardLabel(chooseAiCard(state, 1, "خبير", "متوازن", undefined, QUIET))).toBe("diamonds:4");
    // Balanced also goes through the solver at hand ≤ 2 (gate ai-endgame.ts:621-622),
    // and the tie-break applies there too.
    expect(cardLabel(chooseAiCard(state, 1, "متوازن", "متوازن", undefined, QUIET))).toBe("diamonds:4");
  });

  it("seed 17: solver and signal agree by coincidence (encouraged ♦12)", () => {
    const state = randomDealState(17, 11, 1);
    expect(state.players[1].hand.map(cardLabel).sort()).toEqual(["diamonds:12", "hearts:2"]);
    expect(state.bidding.trumpSuit).toBe("hearts");
    const sig = getPartnerDiscardSignals(state, 1);
    expect(sig.encourage).toEqual(["diamonds"]);
    expect(cardLabel(solveEndgame(state, 1, "خبير")!.card)).toBe("diamonds:12");
    expect(cardLabel(chooseAiCard(state, 1, "خبير", "متوازن", undefined, QUIET))).toBe("diamonds:12");
  });

  it("seed 20: solver and signal agree by coincidence (encouraged ♣6)", () => {
    const state = randomDealState(20, 11, 1);
    expect(state.players[1].hand.map(cardLabel).sort()).toEqual(["clubs:6", "spades:12"]);
    expect(state.bidding.trumpSuit).toBe("hearts");
    const sig = getPartnerDiscardSignals(state, 1);
    expect(sig.encourage).toEqual(["clubs"]);
    expect(cardLabel(solveEndgame(state, 1, "خبير")!.card)).toBe("clubs:6");
    expect(cardLabel(chooseAiCard(state, 1, "خبير", "متوازن", undefined, QUIET))).toBe("clubs:6");
  });

  it("seed 1: 3-card boundary — balanced falls through to chooseLeadCard (♥2), expert uses the solver (♥9)", () => {
    const state = randomDealState(1, 10, 1);
    expect(state.players[1].hand.length).toBe(3);
    expect(state.bidding.trumpSuit).toBe("spades");
    expect(cardLabel(solveEndgame(state, 1, "خبير")!.card)).toBe("hearts:9");
    expect(cardLabel(chooseAiCard(state, 1, "خبير", "متوازن", undefined, QUIET))).toBe("hearts:9");
    // Balanced with 3 cards: solver gate returns null, so the static
    // lead scorer decides — and it picks the low ♥2.
    expect(cardLabel(chooseAiCard(state, 1, "متوازن", "متوازن", undefined, QUIET))).toBe("hearts:2");
  });
});
