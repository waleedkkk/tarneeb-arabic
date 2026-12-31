// Batch 1 (comprehensive) — Phase 4: solveEndgame integration tests.
// Turn check, visible-knowledge gate, insufficient samples, legality,
// determinism, diagnostics.
import { describe, expect, it } from "vitest";
import { extractVoidConstraints, sampleHands, solveEndgame } from "../lib/tarneeb/ai-endgame";
import { createDeck, legalCards } from "../lib/tarneeb/engine";
import type { Seat } from "../lib/tarneeb/types";
import { card, genEndgameState, makeState } from "./batch1-helpers";

describe("batch1 phase 4 — solveEndgame turn check", () => {
  it("returns null on a fresh trick when another seat is the leader", () => {
    const state = makeState({
      hands: {
        0: [card("spades", 13), card("hearts", 2)],
        1: [card("spades", 14), card("spades", 2)],
        2: [card("spades", 12), card("hearts", 3)],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 0 as Seat,
      logTricks: [{ plays: [
        { playerId: 0 as Seat, card: card("hearts", 3) },
        { playerId: 1 as Seat, card: card("hearts", 7) },
        { playerId: 2 as Seat, card: card("hearts", 9) },
        { playerId: 3 as Seat, card: card("hearts", 11) },
      ] }],
    });
    expect(solveEndgame(state, 1, "خبير", { allowPureEndgame: true })).toBeNull();
  });

  it("returns null on a partial trick when the AI is not the next seat", () => {
    // Leader seat 2 led; only seat 2 played, so seat 3 is next, not the AI.
    const state = makeState({
      hands: {
        0: [card("spades", 13), card("hearts", 2)],
        1: [card("spades", 14), card("spades", 2)],
        2: [card("spades", 12)],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 2 as Seat,
      plays: [{ playerId: 2 as Seat, card: card("hearts", 7) }],
    });
    expect(solveEndgame(state, 1, "خبير", { allowPureEndgame: true })).toBeNull();
  });

  it("decides when the AI is next on a partial trick (control)", () => {
    // Leader seat 0 led hearts; the AI (seat 1) is next and holds two
    // hearts, so it has a real choice to make.
    const state = makeState({
      hands: {
        0: [card("hearts", 2)],
        1: [card("hearts", 14), card("hearts", 5)],
        2: [card("spades", 12), card("hearts", 3)],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 0 as Seat,
      plays: [{ playerId: 0 as Seat, card: card("hearts", 7) }],
    });
    expect(solveEndgame(state, 1, "خبير", { allowPureEndgame: true })).not.toBeNull();
  });
});

describe("batch1 phase 4 — solveEndgame gating and samples", () => {
  it("visible-knowledge gate: no history without allowPureEndgame returns null; with it, decides", () => {
    const state = makeState({
      hands: {
        0: [card("spades", 13), card("hearts", 2)],
        1: [card("spades", 14), card("spades", 2)],
        2: [card("spades", 12), card("hearts", 3)],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 1 as Seat,
    });
    expect(solveEndgame(state, 1, "خبير")).toBeNull();
    expect(solveEndgame(state, 1, "خبير", { allowPureEndgame: true })).not.toBeNull();
  });

  it("returns null when no legal deal exists (insufficient samples), and sampleHands names the reason", () => {
    // 11 logged tricks (44 cards) + AI hand (2) leave exactly 6 unseen
    // cards: 3 hearts + 3 others. Log trick 1 makes seats 2 and 3 void in
    // hearts, so the 3 hearts must all go to seat 0 (capacity 2) — no
    // legal deal exists, every sample is rejected, no decision is made.
    const logTricks: Array<{ plays: Array<{ playerId: Seat; card: ReturnType<typeof card> }> }> = [
      { plays: [
        { playerId: 0 as Seat, card: card("hearts", 5) },
        { playerId: 1 as Seat, card: card("hearts", 7) },
        { playerId: 2 as Seat, card: card("clubs", 2) },
        { playerId: 3 as Seat, card: card("diamonds", 2) },
      ] },
    ];
    // Fill the log with the remaining 40 cards (all except the 6 unseen).
    const unseenIds = new Set(["hearts-3", "hearts-4", "hearts-6", "diamonds-3", "diamonds-4", "clubs-3"]);
    const aiIds = new Set(["spades-14", "spades-2"]);
    const logIds = new Set(["hearts-5", "hearts-7", "clubs-2", "diamonds-2"]);
    const rest = createDeck().filter((c) => !unseenIds.has(c.id) && !aiIds.has(c.id) && !logIds.has(c.id));
    expect(rest.length).toBe(40);
    for (let t = 0; t < 10; t += 1) {
      const chunk = rest.slice(t * 4, t * 4 + 4);
      logTricks.push({ plays: chunk.map((c, i) => ({ playerId: i as Seat, card: c })) });
    }
    const state = makeState({
      hands: {
        0: [card("hearts", 3), card("hearts", 4)],
        1: [card("spades", 14), card("spades", 2)],
        2: [card("hearts", 6), card("diamonds", 3)],
        3: [card("diamonds", 4), card("clubs", 3)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 1 as Seat,
      logTricks,
    });
    // Sanity: the voids really are as constructed.
    const voids = extractVoidConstraints(state, true).voids;
    expect(voids[2].has("hearts")).toBe(true);
    expect(voids[3].has("hearts")).toBe(true);
    // The deal itself is impossible for the stated reason.
    const hand = state.players[1].hand;
    const knownKeys = new Set(hand.map((c) => `${c.suit}-${c.rank}`));
    state.matchLog.tricks.forEach((e) => e.plays.forEach((p) => knownKeys.add(`${p.card.suit}-${p.card.rank}`)));
    const unseen = createDeck().filter((c) => !knownKeys.has(`${c.suit}-${c.rank}`));
    expect(unseen.length).toBe(6);
    const deal = sampleHands(state, 1 as Seat, hand, unseen, voids, 123);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("no-legal-deal");
    // ...and the solver refuses to decide instead of guessing.
    expect(solveEndgame(state, 1, "خبير", { allowPureEndgame: true })).toBeNull();
  });

  it("never returns an illegal card, and the same state gives the same decision", () => {
    const g = genEndgameState(1012, 1, 3);
    expect(g).not.toBeNull();
    const state = g!.state;
    const legal = legalCards(state.players[1].hand, state.trick).map((c) => c.id);
    const first = solveEndgame(state, 1, "خبير", { allowPureEndgame: true });
    expect(first).not.toBeNull();
    expect(legal).toContain(first!.card.id);
    const second = solveEndgame(state, 1, "خبير", { allowPureEndgame: true });
    expect(second?.card.id).toBe(first!.card.id);
    expect(second?.expectedTricksDiff).toBe(first!.expectedTricksDiff);
  });

  it("diagnostics are populated on a normal decision", () => {
    const g = genEndgameState(1012, 1, 3);
    expect(g).not.toBeNull();
    const d = solveEndgame(g!.state, 1, "خبير", { allowPureEndgame: true });
    expect(d).not.toBeNull();
    const diag = d!.diagnostics!;
    expect(diag.samplesRequested).toBeGreaterThan(0);
    expect(diag.dealsAccepted).toBeGreaterThan(0);
    expect(diag.simulationsCompleted).toBeGreaterThan(0);
    expect(diag.simulationsCompleted).toBeLessThanOrEqual(diag.dealsAccepted);
    expect(diag.samplesRejected).toBe(diag.samplesRequested - diag.simulationsCompleted);
    expect(diag.minValidSamples).toBeGreaterThan(0);
    expect(diag.dealAttempts).toBeGreaterThanOrEqual(diag.dealsAccepted);
    expect(diag.dealAttempts).toBeGreaterThan(0);
    console.log(`[batch1-4] seed 1012 diagnostics: ${JSON.stringify(diag)}`);
  });
});
