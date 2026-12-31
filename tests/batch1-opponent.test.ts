// Batch 1 (comprehensive) — Phase 3: simulateOpponentResponse.
// The controlling team is the current winning card's owner's team (never
// plays[0] automatically); the choice is uniform over the full filtered
// list after filtering (no first-two restriction, no pre-filter jitter);
// an empty playable list returns null, never undefined.
import { describe, expect, it } from "vitest";
import { simulateOpponentResponse } from "../lib/tarneeb/ai-endgame";
import type { SimHands } from "../lib/tarneeb/ai-endgame";
import { cardBeats } from "../lib/tarneeb/engine";
import type { Card, Seat, Suit, Trick } from "../lib/tarneeb/types";
import { card } from "./batch1-helpers";

function trick(leaderId: Seat, leadSuit: Suit, plays: Array<{ playerId: Seat; card: Card }>): Trick {
  return { leaderId, leadSuit, plays };
}

function hands(seat: Seat, cards: Card[]): SimHands {
  return { hands: { 0: [], 1: [], 2: [], 3: [], [seat]: cards } as Record<Seat, Card[]> };
}

describe("batch1 phase 3 — simulateOpponentResponse winner determination", () => {
  it("ally: when the AI team is winning (leader is an opponent), the partner plays low, never overtrumps", () => {
    // Leader seat 0 (opp) led hearts:5; the AI (seat 1) played hearts:14 and
    // is winning; seat 2 played hearts:3. The partner (seat 3) holds
    // hearts:13 + hearts:2. The old code keyed on plays[0] (opponent) and
    // skipped the ally filter half the time; the fix keys on the winner
    // (the AI) and always filters to rank <= 10 -> hearts:2.
    const t = trick(0 as Seat, "hearts", [
      { playerId: 0 as Seat, card: card("hearts", 5) },
      { playerId: 1 as Seat, card: card("hearts", 14) },
      { playerId: 2 as Seat, card: card("hearts", 3) },
    ]);
    for (let seed = 0; seed < 10; seed += 1) {
      const picked = simulateOpponentResponse(hands(3 as Seat, [card("hearts", 13), card("hearts", 2)]), 3 as Seat, t, "spades", seed, 1);
      expect(picked?.id).toBe("hearts-2");
    }
  });

  it("opponent: when the AI team is winning (leader is an opponent), the opponent steals with its lowest winner", () => {
    // Leader seat 0 (opp) led hearts:5; the AI played hearts:10 and is
    // winning. The opponent (seat 2) holds hearts:13 + hearts:2. The old
    // code keyed on plays[0] (same team as seat 2) and never stole; the fix
    // keys on the winner (the AI) and always steals with hearts:13.
    const t = trick(0 as Seat, "hearts", [
      { playerId: 0 as Seat, card: card("hearts", 5) },
      { playerId: 1 as Seat, card: card("hearts", 10) },
    ]);
    for (let seed = 0; seed < 10; seed += 1) {
      const picked = simulateOpponentResponse(hands(2 as Seat, [card("hearts", 13), card("hearts", 2)]), 2 as Seat, t, "spades", seed, 1);
      expect(picked?.id).toBe("hearts-13");
    }
  });

  it("opponent: when its own teammate is winning (leader is the AI team), the opponent does not steal", () => {
    // Leader seat 1 (AI) led hearts:5; seat 2 (opp) played hearts:10 and is
    // winning; seat 3 played hearts:3. Seat 0 (opp) holds hearts:13 +
    // hearts:2. The old code keyed on plays[0] (the AI team) and always
    // stole with hearts:13, overtrumping its own teammate. The fix sees the
    // winner is seat 2 (same team) and chooses uniformly over both cards.
    const t = trick(1 as Seat, "hearts", [
      { playerId: 1 as Seat, card: card("hearts", 5) },
      { playerId: 2 as Seat, card: card("hearts", 10) },
      { playerId: 3 as Seat, card: card("hearts", 3) },
    ]);
    let low = 0;
    for (let seed = 0; seed < 200; seed += 1) {
      const picked = simulateOpponentResponse(hands(0 as Seat, [card("hearts", 13), card("hearts", 2)]), 0 as Seat, t, "spades", seed, 1);
      if (picked?.id === "hearts-2") low += 1;
    }
    // Uniform over 2 cards: expect ~100 low picks; bounds are >5 sd out.
    expect(low).toBeGreaterThan(60);
    expect(low).toBeLessThan(140);
  });
});

describe("batch1 phase 3 — simulateOpponentResponse choice uniformity", () => {
  it("no filter applies: choice is uniform over all four legal cards (not just the first two)", () => {
    // Opponent seat 2 is winning with hearts:14, so the partner (seat 3)
    // gets no ally filter (its team is not winning) and no steal filter
    // (it is an ally). All four cards are candidates.
    const t = trick(0 as Seat, "hearts", [
      { playerId: 0 as Seat, card: card("hearts", 5) },
      { playerId: 1 as Seat, card: card("hearts", 3) },
      { playerId: 2 as Seat, card: card("hearts", 14) },
    ]);
    const counts = new Map<string, number>();
    for (let seed = 0; seed < 400; seed += 1) {
      const picked = simulateOpponentResponse(
        hands(3 as Seat, [card("hearts", 2), card("hearts", 5), card("hearts", 9), card("hearts", 13)]),
        3 as Seat, t, "spades", seed, 1,
      );
      counts.set(picked!.id, (counts.get(picked!.id) ?? 0) + 1);
    }
    // Uniform over 4 cards: expect ~100 each; bounds are >4 sd out, and
    // every card must appear (the old first-two rule could never pick 9/13).
    for (const id of ["hearts-2", "hearts-5", "hearts-9", "hearts-13"]) {
      const n = counts.get(id) ?? 0;
      expect(n).toBeGreaterThan(60);
      expect(n).toBeLessThan(140);
    }
  });

  it("ally filter with only high cards falls back to the full legal list", () => {
    // The AI team is winning, so the partner's rank<=10 filter empties out
    // (it holds only 13/14); the fallback is the full playable list.
    const t = trick(0 as Seat, "hearts", [
      { playerId: 0 as Seat, card: card("hearts", 5) },
      { playerId: 1 as Seat, card: card("hearts", 10) },
      { playerId: 2 as Seat, card: card("hearts", 3) },
    ]);
    let high = 0;
    let low = 0;
    for (let seed = 0; seed < 100; seed += 1) {
      const picked = simulateOpponentResponse(hands(3 as Seat, [card("hearts", 13), card("hearts", 14)]), 3 as Seat, t, "spades", seed, 1);
      if (picked?.id === "hearts-13") low += 1;
      if (picked?.id === "hearts-14") high += 1;
    }
    expect(low + high).toBe(100);
    expect(low).toBeGreaterThan(25);
    expect(high).toBeGreaterThan(25);
  });

  it("empty playable returns null, never undefined", () => {
    const t = trick(0 as Seat, "hearts", [{ playerId: 0 as Seat, card: card("hearts", 5) }]);
    expect(simulateOpponentResponse(hands(2 as Seat, []), 2 as Seat, t, "spades", 7, 1)).toBeNull();
  });

  it("same seed gives the same card", () => {
    const t = trick(0 as Seat, "hearts", [
      { playerId: 0 as Seat, card: card("hearts", 5) },
      { playerId: 1 as Seat, card: card("hearts", 3) },
      { playerId: 2 as Seat, card: card("hearts", 14) },
    ]);
    const mk = () => hands(3 as Seat, [card("hearts", 2), card("hearts", 5), card("hearts", 9), card("hearts", 13)]);
    const a = simulateOpponentResponse(mk(), 3 as Seat, t, "spades", 12345, 1);
    const b = simulateOpponentResponse(mk(), 3 as Seat, t, "spades", 12345, 1);
    expect(a?.id).toBe(b?.id);
  });
});

describe("batch1 phase 3 — simulateOpponentResponse filtered-list reachability", () => {
  it("steal filter: the choice reaches every stealing candidate, never a non-stealing card", () => {
    // Leader seat 0 (opp) led hearts:5; the AI (seat 1) played hearts:10
    // and is winning. The opponent (seat 2) holds hearts:11/12/13 (all
    // beat 10) + hearts:2 (does not). The steal filter leaves exactly
    // 11/12/13; the uniform choice must reach all three, and hearts:2
    // must never appear. Under the old first-two rule, hearts:13 was
    // unreachable.
    const t = trick(0 as Seat, "hearts", [
      { playerId: 0 as Seat, card: card("hearts", 5) },
      { playerId: 1 as Seat, card: card("hearts", 10) },
    ]);
    const counts = new Map<string, number>();
    for (let seed = 0; seed < 400; seed += 1) {
      const picked = simulateOpponentResponse(
        hands(2 as Seat, [card("hearts", 11), card("hearts", 12), card("hearts", 13), card("hearts", 2)]),
        2 as Seat, t, "spades", seed, 1,
      );
      counts.set(picked!.id, (counts.get(picked!.id) ?? 0) + 1);
    }
    // Uniform over 3 cards: expect ~133 each; bounds are >4 sd out.
    for (const id of ["hearts-11", "hearts-12", "hearts-13"]) {
      const n = counts.get(id) ?? 0;
      expect(n).toBeGreaterThan(90);
      expect(n).toBeLessThan(180);
    }
    expect(counts.get("hearts-2") ?? 0).toBe(0);
  });

  it("ally filter: the choice reaches every low survivor, never a high card", () => {
    // Leader seat 0 (opp) led hearts:5; the AI (seat 1) played hearts:14
    // and is winning. The partner (seat 3) holds hearts:2/5/9 (all rank
    // <= 10) + hearts:13 (filtered out). The uniform choice must reach
    // all three survivors, and hearts:13 must never appear.
    const t = trick(0 as Seat, "hearts", [
      { playerId: 0 as Seat, card: card("hearts", 5) },
      { playerId: 1 as Seat, card: card("hearts", 14) },
    ]);
    const counts = new Map<string, number>();
    for (let seed = 0; seed < 400; seed += 1) {
      const picked = simulateOpponentResponse(
        hands(3 as Seat, [card("hearts", 2), card("hearts", 5), card("hearts", 9), card("hearts", 13)]),
        3 as Seat, t, "spades", seed, 1,
      );
      counts.set(picked!.id, (counts.get(picked!.id) ?? 0) + 1);
    }
    // Uniform over 3 cards: expect ~133 each; bounds are >4 sd out.
    for (const id of ["hearts-2", "hearts-5", "hearts-9"]) {
      const n = counts.get(id) ?? 0;
      expect(n).toBeGreaterThan(90);
      expect(n).toBeLessThan(180);
    }
    expect(counts.get("hearts-13") ?? 0).toBe(0);
  });

  it("trump cut changes the winner: the opponent steals with trump, never off-suit", () => {
    // Leader seat 0 (opp) led hearts:14 and was winning; the AI (seat 1)
    // cut with spades:2 (trump), so the winner is now seat 1 (AI team)
    // — not the leader. The opponent (seat 2) holds spades:5/13 (both
    // beat the 2 of trump) + diamonds:2 (cannot beat trump). The steal
    // branch must run (winner's team != seat 2's team), so both trumps
    // are reachable and diamonds:2 never appears. If the code keyed on
    // the leader (seat 0, same team as seat 2), no steal filter would
    // apply and diamonds:2 would appear.
    const t = trick(0 as Seat, "hearts", [
      { playerId: 0 as Seat, card: card("hearts", 14) },
      { playerId: 1 as Seat, card: card("spades", 2) },
    ]);
    const counts = new Map<string, number>();
    for (let seed = 0; seed < 400; seed += 1) {
      const picked = simulateOpponentResponse(
        hands(2 as Seat, [card("spades", 5), card("spades", 13), card("diamonds", 2)]),
        2 as Seat, t, "spades", seed, 1,
      );
      counts.set(picked!.id, (counts.get(picked!.id) ?? 0) + 1);
    }
    // Uniform over 2 cards: expect ~200 each; bounds are >5 sd out.
    for (const id of ["spades-5", "spades-13"]) {
      const n = counts.get(id) ?? 0;
      expect(n).toBeGreaterThan(150);
      expect(n).toBeLessThan(250);
    }
    expect(counts.get("diamonds-2") ?? 0).toBe(0);
  });

  it("cardBeats contract is unchanged: fixed matrix of trick outcomes", () => {
    // Pins the engine rule the winner tracking relies on. engine.ts is
    // untouched by this phase; this test guards the contract itself.
    const trump: Suit = "spades";
    const lead: Suit = "hearts";
    expect(cardBeats(card("hearts", 13), card("hearts", 10), lead, trump)).toBe(true);
    expect(cardBeats(card("hearts", 10), card("hearts", 13), lead, trump)).toBe(false);
    expect(cardBeats(card("spades", 2), card("hearts", 14), lead, trump)).toBe(true);
    expect(cardBeats(card("hearts", 14), card("spades", 2), lead, trump)).toBe(false);
    expect(cardBeats(card("diamonds", 14), card("hearts", 10), lead, trump)).toBe(false);
    expect(cardBeats(card("hearts", 5), card("diamonds", 14), lead, trump)).toBe(true);
    expect(cardBeats(card("spades", 13), card("spades", 10), lead, trump)).toBe(true);
    expect(cardBeats(card("spades", 10), card("spades", 13), lead, trump)).toBe(false);
  });
});
