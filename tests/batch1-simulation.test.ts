// Batch 1 (comprehensive) — Phase 2: simulateFromCard structured results.
// A simulation is valid only when it completes its planned horizon
// (AI hand size, or maxTricks for rollouts). Any early stop — already
// played, illegal first card, card shortage, no legal card, incomplete
// trick, round-count mismatch — is invalid and must never enter an average.
import { describe, expect, it } from "vitest";
import { simulateFromCard, solveEndgame } from "../lib/tarneeb/ai-endgame";
import type { SimHands } from "../lib/tarneeb/ai-endgame";
import type { Card, Seat } from "../lib/tarneeb/types";
import { card, makeState } from "./batch1-helpers";

function simHands(hands: Record<Seat, Card[]>): SimHands {
  return { hands };
}

describe("batch1 phase 2 — simulateFromCard structured results", () => {
  it("fresh trick: valid, completes exactly the AI hand size in tricks", () => {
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
    const first = state.players[1].hand[0];
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    }), state, 1, first, 12345);
    expect(r.valid).toBe(true);
    expect(r.failureReason).toBeNull();
    expect(r.completedTricks).toBe(2);
    expect(r.tricksDiff).toBeGreaterThanOrEqual(-2);
    expect(r.tricksDiff).toBeLessThanOrEqual(2);
  });

  it("partial trick (1 play): completes the current trick, then the rest", () => {
    const state = makeState({
      hands: {
        0: [card("hearts", 2)],
        1: [card("hearts", 14), card("spades", 2)],
        2: [card("spades", 12), card("hearts", 3)],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 0 as Seat,
      plays: [{ playerId: 0 as Seat, card: card("hearts", 7) }],
    });
    const first = state.players[1].hand[0]; // hearts:14, must follow hearts
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    }), state, 1, first, 777);
    expect(r.valid).toBe(true);
    expect(r.failureReason).toBeNull();
    expect(r.completedTricks).toBe(2);
  });

  it("partial trick (2 plays): AI plays third, firstCard legal at its turn", () => {
    const state = makeState({
      hands: {
        0: [card("diamonds", 9), card("hearts", 2)],
        1: [card("diamonds", 14), card("spades", 2)],
        2: [card("diamonds", 3)],
        3: [card("diamonds", 8)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 2 as Seat,
      plays: [
        { playerId: 2 as Seat, card: card("diamonds", 5) },
        { playerId: 3 as Seat, card: card("diamonds", 2) },
      ],
    });
    const first = state.players[1].hand[0]; // diamonds:14, must follow diamonds
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    }), state, 1, first, 777);
    expect(r.valid).toBe(true);
    expect(r.completedTricks).toBe(2);
  });

  it("partial trick (3 plays): AI closes the trick, then plays the last one", () => {
    // Leader seat 2: order is 2, 3, 0, then the AI (seat 1) closes the trick.
    const state = makeState({
      hands: {
        0: [card("clubs", 2)],
        1: [card("clubs", 14), card("spades", 2)],
        2: [card("clubs", 3)],
        3: [card("clubs", 8)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 2 as Seat,
      plays: [
        { playerId: 2 as Seat, card: card("clubs", 6) },
        { playerId: 3 as Seat, card: card("clubs", 4) },
        { playerId: 0 as Seat, card: card("clubs", 5) },
      ],
    });
    const first = state.players[1].hand[0]; // clubs:14, must follow clubs
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    }), state, 1, first, 777);
    expect(r.valid).toBe(true);
    expect(r.completedTricks).toBe(2);
  });

  it("end of round (AI 1 card): the last trick counts", () => {
    const state = makeState({
      hands: {
        0: [card("spades", 13)],
        1: [card("spades", 14)],
        2: [card("spades", 12)],
        3: [card("spades", 11)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 1 as Seat,
    });
    const first = state.players[1].hand[0];
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    }), state, 1, first, 42);
    // AI leads the trump ace: no opponent card can beat it.
    expect(r).toEqual({ valid: true, tricksDiff: 1, completedTricks: 1, failureReason: null });
  });

  it("firstCard is never replayed: a replay would flip the result to +2", () => {
    // Forced line: trick 1 AI leads spades:14 and wins (every opponent must
    // follow spades). Trick 2 AI leads spades:2; seat 0 kept a second spade
    // (it held two, played one in trick 1) and beats the 2, so the AI team
    // splits the tricks (0). If spades:14 were replayed in trick 2 it would
    // beat seat 0's remaining spade and the result would be +2.
    // Seat 0's trick-1 spade is jitter-dependent (10 or 13), but both lose
    // to the ace in trick 1 and both beat the 2 in trick 2, so the result
    // is seed-independent.
    const state = makeState({
      hands: {
        0: [card("spades", 13), card("spades", 10), card("hearts", 2)],
        1: [card("spades", 14), card("spades", 2)],
        2: [card("spades", 12), card("hearts", 3)],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 1 as Seat,
    });
    const first = state.players[1].hand[0]; // spades:14
    for (const seed of [1, 42, 999]) {
      const r = simulateFromCard(simHands({
        0: [...state.players[0].hand],
        1: [...state.players[1].hand],
        2: [...state.players[2].hand],
        3: [...state.players[3].hand],
      }), state, 1, first, seed);
      expect(r).toEqual({ valid: true, tricksDiff: 0, completedTricks: 2, failureReason: null });
    }
  });

  it("firstCard not in the AI hand: invalid first-card-illegal", () => {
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
    const ghost = card("hearts", 14); // not in the AI hand
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    }), state, 1, ghost, 42);
    expect(r).toEqual({ valid: false, tricksDiff: 0, completedTricks: 0, failureReason: "first-card-illegal" });
  });

  it("firstCard in hand but illegal at the AI turn: invalid first-card-illegal", () => {
    // Leader led hearts; the AI holds hearts:5 so it must follow hearts —
    // the spades:14 candidate is illegal at its turn. No generic fallback.
    const state = makeState({
      hands: {
        0: [card("hearts", 2)],
        1: [card("hearts", 5), card("spades", 14)],
        2: [card("spades", 12), card("hearts", 3)],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 0 as Seat,
      plays: [{ playerId: 0 as Seat, card: card("hearts", 7) }],
    });
    const first = state.players[1].hand[1]; // spades:14
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    }), state, 1, first, 42);
    expect(r).toEqual({ valid: false, tricksDiff: 0, completedTricks: 0, failureReason: "first-card-illegal" });
  });

  it("AI already played in the current trick: invalid player-already-played", () => {
    const state = makeState({
      hands: {
        0: [card("hearts", 2)],
        1: [card("spades", 14), card("spades", 2)],
        2: [card("spades", 12), card("hearts", 3)],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 0 as Seat,
      plays: [
        { playerId: 0 as Seat, card: card("hearts", 7) },
        { playerId: 1 as Seat, card: card("hearts", 5) },
      ],
    });
    const first = state.players[1].hand[0];
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    }), state, 1, first, 42);
    expect(r).toEqual({ valid: false, tricksDiff: 0, completedTricks: 0, failureReason: "player-already-played" });
  });

  it("card shortage: a seat with no cards before the horizon is invalid", () => {
    // Seat 2 holds nothing while the AI still has 2 cards: the round cannot
    // complete, so the sample is impossible — not a partial result.
    const state = makeState({
      hands: {
        0: [card("spades", 13), card("hearts", 2)],
        1: [card("spades", 14), card("spades", 2)],
        2: [],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 1 as Seat,
    });
    const first = state.players[1].hand[0];
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [],
      3: [...state.players[3].hand],
    }), state, 1, first, 42);
    expect(r.valid).toBe(false);
    expect(r.failureReason).toBe("card-shortage");
    expect(r.completedTricks).toBe(0);
  });

  it("unequal hands: an opponent with extra cards does not extend the horizon", () => {
    // AI has 2 cards; seat 0 has 3 (two spades + a heart). The horizon is
    // the AI's 2 tricks; seat 0's leftover heart is simply never simulated —
    // no phantom third trick. Trick 1: AI's spades:14 wins. Trick 2: AI
    // leads spades:2 and seat 0's remaining spade beats it.
    const state = makeState({
      hands: {
        0: [card("spades", 13), card("spades", 10), card("hearts", 5)],
        1: [card("spades", 14), card("spades", 2)],
        2: [card("spades", 12), card("hearts", 3)],
        3: [card("spades", 11), card("hearts", 4)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 1 as Seat,
    });
    const first = state.players[1].hand[0];
    const r = simulateFromCard(simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    }), state, 1, first, 42);
    expect(r.valid).toBe(true);
    expect(r.completedTricks).toBe(2);
    expect(r.tricksDiff).toBe(0);
  });

  it("maxTricks caps the horizon and the capped run is valid", () => {
    const state = makeState({
      hands: {
        0: [card("spades", 13), card("hearts", 2), card("hearts", 5)],
        1: [card("spades", 14), card("spades", 2), card("spades", 3)],
        2: [card("spades", 12), card("hearts", 3), card("hearts", 6)],
        3: [card("spades", 11), card("hearts", 4), card("hearts", 7)],
      },
      trump: "spades",
      bidder: 1 as Seat,
      bid: 8,
      leader: 1 as Seat,
    });
    const first = state.players[1].hand[0];
    const hands = simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    });
    const capped = simulateFromCard(hands, state, 1, first, 42, 2);
    expect(capped.valid).toBe(true);
    expect(capped.completedTricks).toBe(2);
    const full = simulateFromCard(hands, state, 1, first, 42);
    expect(full.valid).toBe(true);
    expect(full.completedTricks).toBe(3);
  });

  it("same seed gives the same result; different seeds may differ", () => {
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
    const first = state.players[1].hand[0];
    const mk = () => simHands({
      0: [...state.players[0].hand],
      1: [...state.players[1].hand],
      2: [...state.players[2].hand],
      3: [...state.players[3].hand],
    });
    const a = simulateFromCard(mk(), state, 1, first, 1234);
    const b = simulateFromCard(mk(), state, 1, first, 1234);
    expect(b).toEqual(a);
  });
});

describe("batch1 phase 2 — solveEndgame counts only completed simulations", () => {
  it("diagnostics identity: completed + rejected = requested; no failures on a consistent state", () => {
    // Consistent turn-valid state: every deal is accepted and every
    // simulation completes, so completed == accepted == requested and
    // nothing is rejected. (Sim failures are exercised directly on
    // simulateFromCard above; through solveEndgame they are unreachable
    // in a consistent turn-valid state, because dealing guarantees exact
    // hand sizes and the turn check guarantees a legal first card.)
    const logTricks = [
      { plays: [
        { playerId: 0 as Seat, card: card("hearts", 3) },
        { playerId: 1 as Seat, card: card("hearts", 7) },
        { playerId: 2 as Seat, card: card("hearts", 9) },
        { playerId: 3 as Seat, card: card("hearts", 11) },
      ] },
    ];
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
      logTricks,
    });
    const d = solveEndgame(state, 1, "خبير", { allowPureEndgame: true });
    expect(d).not.toBeNull();
    const diag = d!.diagnostics!;
    expect(diag.samplesRequested).toBe(56); // 28 samples x 2 candidates
    expect(diag.simulationsCompleted).toBe(diag.dealsAccepted);
    expect(diag.dealsAccepted).toBe(diag.samplesRequested);
    expect(diag.samplesRejected).toBe(0);
    expect(diag.samplesRejected).toBe(diag.samplesRequested - diag.simulationsCompleted);
    expect(diag.rejections).toEqual({});
    expect(diag.minValidSamples).toBe(28);
  });
});
