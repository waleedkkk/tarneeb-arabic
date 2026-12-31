// B-3 regression tests — production probabilities vs INDEPENDENT oracles.
// The oracles below are written fresh from the mathematics, in this file only:
//   * `enumerateCutFrequency` — literal card-level enumeration: every unseen
//     card is assigned to a seat one by one (capacity + all-void pruning),
//     counting the deals in which an opponent cuts. No DP, no multinomials,
//     no shared code with production. N ≤ 12-13 only.
//   * `countDpCutFrequency` — count-space DP over suits with explicit
//     per-opponent lead/trump flags and integer multinomial weights. It shares
//     the joint-distribution idea with production's probability-space DP (both
//     are correct implementations of the same distribution) but differs in
//     representation (counts vs probabilities), structure (all four suits in
//     one pass with flags vs lead+trump combined then flag-summed pairs),
//     split enumeration (own nested loops) and keying. The two oracles are
//     cross-validated against each other AND against literal enumeration on
//     every small state; the battery compares production against the count DP.
//   * `exactPresenceBigInt` — the eligible-hypergeometric closed form
//     1 − C(E−h,K)/C(E,K) with BigInt binomials, converted to Number only at
//     the end (all counts < 2^53, so the conversion is exact).
// The old per-opponent independence product is reimplemented locally as
// `oldIndependenceRisk` (using probZeroOfKind, proven exact and unchanged)
// only to document how far the old estimator was from the exact value —
// it is never used as a correctness oracle.
import { describe, expect, it } from "vitest";
import {
  estimateAiDistribution,
  estimateOpponentTrumpRisk,
  estimatePartnerSuitSupport,
  probZeroOfKind,
} from "../lib/tarneeb/ai-probability";
import { buildAiVisibleKnowledge } from "../lib/tarneeb/ai-knowledge";
import { createDeck } from "../lib/tarneeb/engine";
import type { Card, MatchState, Seat, Suit } from "../lib/tarneeb/types";
import { SUITS } from "../lib/tarneeb/types";
import {
  card,
  fullDealState,
  makeState,
  mulberry32,
  randomDealState,
} from "./batch1-helpers";

interface RiskInputs {
  unseenBySuit: Record<Suit, number>;
  slots: readonly [number, number, number];
  voids: readonly [ReadonlySet<Suit>, ReadonlySet<Suit>, ReadonlySet<Suit>];
  opponentIdx: readonly [number, number];
  leadSuit: Suit;
  trumpSuit: Suit;
}

function riskInputsFromState(
  state: MatchState,
  aiSeat: Seat,
  leadSuit: Suit,
  trumpSuit: Suit,
): RiskInputs {
  const knowledge = buildAiVisibleKnowledge(state, aiSeat);
  const distribution = estimateAiDistribution(state, aiSeat);
  const unseen = distribution.unseenCards;
  const unseenBySuit = Object.fromEntries(
    SUITS.map((s) => [s, unseen.filter((c) => c.suit === s).length]),
  ) as Record<Suit, number>;
  const otherSeats = ([0, 1, 2, 3] as Seat[]).filter((s) => s !== aiSeat);
  const slots = otherSeats.map((s) => state.players[s].handCount) as [number, number, number];
  const voids = otherSeats.map(
    (s) => new Set(knowledge.voidSuitsBySeat[s]),
  ) as [Set<Suit>, Set<Suit>, Set<Suit>];
  const partner = ((aiSeat + 2) % 4) as Seat;
  const opponentIdx = otherSeats
    .map((s, i) => (s === partner ? -1 : i))
    .filter((i) => i >= 0) as [number, number];
  return { unseenBySuit, slots, voids, opponentIdx, leadSuit, trumpSuit };
}

/** Literal card-level enumeration (see file header). Assumes leadSuit !== trumpSuit. */
function enumerateCutFrequency(inp: RiskInputs): { frequency: number; total: number } {
  if (inp.leadSuit === inp.trumpSuit) throw new Error("enumerator requires leadSuit !== trumpSuit");
  const cards: Suit[] = [];
  for (const suit of SUITS) {
    for (let i = 0; i < inp.unseenBySuit[suit]; i += 1) cards.push(suit);
  }
  const n = cards.length;
  const counts = [0, 0, 0];
  const leadGot = [0, 0, 0];
  const trumpGot = [0, 0, 0];
  let total = 0;
  let cuts = 0;
  const assign = (idx: number): void => {
    if (idx === n) {
      total += 1;
      for (const oi of inp.opponentIdx) {
        if (leadGot[oi] === 0 && trumpGot[oi] > 0) { cuts += 1; return; }
      }
      return;
    }
    const suit = cards[idx];
    for (let s = 0; s < 3; s += 1) {
      if (counts[s] >= inp.slots[s]) continue;
      if (inp.voids[s].has(suit)) continue;
      counts[s] += 1;
      if (suit === inp.leadSuit) leadGot[s] += 1;
      if (suit === inp.trumpSuit) trumpGot[s] += 1;
      assign(idx + 1);
      if (suit === inp.leadSuit) leadGot[s] -= 1;
      if (suit === inp.trumpSuit) trumpGot[s] -= 1;
      counts[s] -= 1;
    }
  };
  assign(0);
  return { frequency: total === 0 ? NaN : cuts / total, total };
}

/** Count-space DP oracle over suits with explicit per-opponent flags (see file header). */
function countDpCutFrequency(inp: RiskInputs): { frequency: number; total: number } {
  if (inp.leadSuit === inp.trumpSuit) throw new Error("count DP requires leadSuit !== trumpSuit");
  const suitsInOrder: Suit[] = [
    inp.leadSuit,
    inp.trumpSuit,
    ...SUITS.filter((s) => s !== inp.leadSuit && s !== inp.trumpSuit),
  ];
  // key: r0,r1,r2,leadFlags,trumpFlags — flags are 2-bit masks over opponentIdx.
  const keyOf = (r0: number, r1: number, r2: number, lf: number, tf: number): string =>
    `${r0},${r1},${r2},${lf},${tf}`;
  let dp = new Map<string, number>();
  dp.set(keyOf(inp.slots[0], inp.slots[1], inp.slots[2], 0, 0), 1);
  const binom = (n: number, k: number): number => {
    if (k < 0 || k > n) return 0;
    let r = 1;
    for (let i = 0; i < Math.min(k, n - k); i += 1) r = (r * (n - i)) / (i + 1);
    return r;
  };
  for (const suit of suitsInOrder) {
    const u = inp.unseenBySuit[suit];
    if (u === 0) continue;
    const next = new Map<string, number>();
    for (const [key, weight] of dp) {
      const [r0, r1, r2, lf, tf] = key.split(",").map(Number);
      const caps = [r0, r1, r2];
      for (let k0 = 0; k0 <= Math.min(u, caps[0]); k0 += 1) {
        if (inp.voids[0].has(suit) && k0 > 0) continue;
        for (let k1 = 0; k1 <= Math.min(u - k0, caps[1]); k1 += 1) {
          if (inp.voids[1].has(suit) && k1 > 0) continue;
          const k2 = u - k0 - k1;
          if (k2 < 0 || k2 > caps[2]) continue;
          if (inp.voids[2].has(suit) && k2 > 0) continue;
          // وزن التقسيم هو معامل متعدد الحدود لاختيار أي بطاقات النوع تذهب
          // لكل مقعد: C(u,k0)·C(u−k0,k1) — أما السعات فقيود فقط (ki ≤ ri)،
          // لا عوامل تركيبية. (خطأ أولي هنا — C(r,k) — كشفه اختلاف المجموع
          // عن التعداد الحرفي 8!/(2!3!3!) = 560.)
          const w = weight * binom(u, k0) * binom(u - k0, k1);
          if (w === 0) continue;
          let nlf = lf;
          let ntf = tf;
          const got = [k0, k1, k2];
          if (suit === inp.leadSuit) {
            inp.opponentIdx.forEach((oi, bit) => { if (got[oi] > 0) nlf |= 1 << bit; });
          }
          if (suit === inp.trumpSuit) {
            inp.opponentIdx.forEach((oi, bit) => { if (got[oi] > 0) ntf |= 1 << bit; });
          }
          const nk = keyOf(caps[0] - k0, caps[1] - k1, caps[2] - k2, nlf, ntf);
          next.set(nk, (next.get(nk) ?? 0) + w);
        }
      }
    }
    dp = next;
    if (dp.size === 0) break;
  }
  let total = 0;
  let cuts = 0;
  for (const [key, weight] of dp) {
    const [, , , lf, tf] = key.split(",").map(Number);
    total += weight;
    let cut = false;
    for (let bit = 0; bit < 2; bit += 1) {
      if (((lf >> bit) & 1) === 0 && ((tf >> bit) & 1) === 1) { cut = true; break; }
    }
    if (cut) cuts += weight;
  }
  return { frequency: total === 0 ? NaN : cuts / total, total };
}

function binomBig(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n;
  if (k === 0 || k === n) return 1n;
  const kk = Math.min(k, n - k);
  let r = 1n;
  for (let i = 0; i < kk; i += 1) r = (r * BigInt(n - i)) / BigInt(i + 1);
  return r;
}

/** Eligible-hypergeometric presence 1 − C(E−h,K)/C(E,K) with BigInt binomials. */
function exactPresenceBigInt(eligibleSlots: number, handCount: number, unseenSuitCount: number): number {
  if (eligibleSlots <= 0 || handCount <= 0 || unseenSuitCount <= 0) return 0;
  if (unseenSuitCount > eligibleSlots) return 1;
  const num = binomBig(eligibleSlots - handCount, unseenSuitCount);
  const den = binomBig(eligibleSlots, unseenSuitCount);
  return 1 - Number(num) / Number(den);
}

/** The OLD per-opponent independence product (Batch 1), reimplemented locally. */
function oldIndependenceRisk(inp: RiskInputs): number {
  const totalUnseen = SUITS.reduce((sum, s) => sum + inp.unseenBySuit[s], 0);
  const unseenLead = inp.unseenBySuit[inp.leadSuit];
  const unseenTrump = inp.unseenBySuit[inp.trumpSuit];
  let noCutChance = 1;
  for (const oi of inp.opponentIdx) {
    const handCount = inp.slots[oi];
    if (handCount <= 0) continue;
    if (inp.voids[oi].has(inp.trumpSuit)) continue;
    const pVoidLead = inp.voids[oi].has(inp.leadSuit)
      ? 1
      : probZeroOfKind(totalUnseen, unseenLead, handCount);
    if (pVoidLead === 0) continue;
    const pHasTrumpGivenVoid = 1 - probZeroOfKind(totalUnseen - unseenLead, unseenTrump, handCount);
    noCutChance *= 1 - pVoidLead * pHasTrumpGivenVoid;
  }
  return Math.max(0, Math.min(1, 1 - noCutChance));
}

/** Presence inputs for one (seat, suit) pair, derived from a real state. */
function presenceInputsFromState(
  state: MatchState,
  aiSeat: Seat,
  seat: Seat,
  suit: Suit,
): { eligibleSlots: number; handCount: number; unseenSuitCount: number; isVoid: boolean } {
  const knowledge = buildAiVisibleKnowledge(state, aiSeat);
  const distribution = estimateAiDistribution(state, aiSeat);
  const unseenSuitCount = distribution.unseenCards.filter((c) => c.suit === suit).length;
  const eligibleSeats = ([0, 1, 2, 3] as Seat[]).filter(
    (s) => s !== aiSeat && (state.players[s]?.handCount ?? 0) > 0 && !knowledge.voidSuitsBySeat[s].includes(suit),
  );
  const eligibleSlots = eligibleSeats.reduce<number>((sum, s) => sum + state.players[s].handCount, 0);
  return {
    eligibleSlots,
    handCount: state.players[seat]?.handCount ?? 0,
    unseenSuitCount,
    isVoid: knowledge.voidSuitsBySeat[seat].includes(suit),
  };
}

describe("B-3 — oracles cross-validation (enumerator vs count DP)", () => {
  it("enumerator and count DP agree on small abstract states", () => {
    const cases: RiskInputs[] = [
      // no voids, small
      {
        unseenBySuit: { spades: 2, hearts: 2, clubs: 2, diamonds: 2 },
        slots: [2, 3, 3],
        voids: [new Set(), new Set(), new Set()],
        opponentIdx: [0, 1],
        leadSuit: "hearts",
        trumpSuit: "spades",
      },
      // partner void in lead
      {
        unseenBySuit: { spades: 3, hearts: 3, clubs: 3, diamonds: 3 },
        slots: [4, 4, 4],
        voids: [new Set(), new Set(), new Set<Suit>(["hearts"])],
        opponentIdx: [0, 1],
        leadSuit: "hearts",
        trumpSuit: "spades",
      },
      // third-suit voids on both opponents
      {
        unseenBySuit: { spades: 2, hearts: 3, clubs: 2, diamonds: 2 },
        slots: [3, 3, 3],
        voids: [new Set<Suit>(["clubs"]), new Set(), new Set<Suit>(["diamonds"])],
        opponentIdx: [0, 1],
        leadSuit: "hearts",
        trumpSuit: "spades",
      },
      // opponent void in trump + partner void in lead
      {
        unseenBySuit: { spades: 2, hearts: 2, clubs: 3, diamonds: 2 },
        slots: [3, 3, 3],
        voids: [new Set<Suit>(["spades"]), new Set(), new Set<Suit>(["hearts"])],
        opponentIdx: [0, 1],
        leadSuit: "hearts",
        trumpSuit: "spades",
      },
      // multiple simultaneous voids, uneven slots
      {
        unseenBySuit: { spades: 3, hearts: 1, clubs: 2, diamonds: 2 },
        slots: [2, 4, 2],
        voids: [new Set<Suit>(["clubs", "diamonds"]), new Set<Suit>(["hearts"]), new Set()],
        opponentIdx: [0, 1],
        leadSuit: "hearts",
        trumpSuit: "spades",
      },
      // no unseen lead cards
      {
        unseenBySuit: { spades: 3, hearts: 0, clubs: 3, diamonds: 2 },
        slots: [3, 3, 2],
        voids: [new Set(), new Set(), new Set()],
        opponentIdx: [0, 1],
        leadSuit: "hearts",
        trumpSuit: "spades",
      },
      // no unseen trump cards
      {
        unseenBySuit: { spades: 0, hearts: 3, clubs: 3, diamonds: 2 },
        slots: [3, 3, 2],
        voids: [new Set(), new Set(), new Set()],
        opponentIdx: [0, 1],
        leadSuit: "hearts",
        trumpSuit: "spades",
      },
    ];
    for (const inp of cases) {
      const e = enumerateCutFrequency(inp);
      const d = countDpCutFrequency(inp);
      expect(e.total).toBeGreaterThan(0);
      expect(d.total).toBe(e.total);
      expect(Math.abs(e.frequency - d.frequency)).toBeLessThan(1e-12);
    }
  });

  it("the clean audit case (slots 4/4/4, L=3, T=3, partner void in lead only)", () => {
    // Audit case B's stated parameters, with no other voids: 3 unseen hearts,
    // 3 unseen spades, 6 other unseen cards, partner (index 2) void in hearts.
    // The other suits' split is irrelevant here (no void restricts them).
    const inp: RiskInputs = {
      unseenBySuit: { spades: 3, hearts: 3, clubs: 3, diamonds: 3 },
      slots: [4, 4, 4],
      voids: [new Set(), new Set(), new Set<Suit>(["hearts"])],
      opponentIdx: [0, 1],
      leadSuit: "hearts",
      trumpSuit: "spades",
    };
    const e = enumerateCutFrequency(inp);
    const d = countDpCutFrequency(inp);
    expect(Math.abs(e.frequency - d.frequency)).toBeLessThan(1e-12);
    // The audit reported exact 0.1707 for its case-B state, but that value
    // could NOT be replayed from the report's description: its oracle scripts
    // were deleted (/tmp/b3-audit/), and every parameter set consistent with
    // the description (L=3, T=3, slots 4/4/4 or 3/5/4, partner void in
    // hearts, plus extra-void variants) gives 0.097–0.153, not 0.1707. The
    // clean parameter set gives 0.125850 here. What IS reproduced exactly is
    // the old estimator's 0.3982 — confirming the stated parameters — and the
    // phenomenon itself: the partner void flips the error from an
    // underestimate to an overestimate of ~0.23–0.27. See the delivery report.
    console.log(`[b3] clean audit case: enum=${e.frequency.toFixed(6)} countDP=${d.frequency.toFixed(6)} total=${e.total}`);
    expect(e.frequency).toBeCloseTo(0.12585, 5);
    const old = oldIndependenceRisk(inp);
    console.log(`[b3] clean audit case: old independence product=${old.toFixed(6)}`);
    expect(old).toBeCloseTo(0.3982, 3);
    expect(Math.abs(old - e.frequency)).toBeGreaterThan(0.1);
  });
});

describe("B-3 — production risk vs independent oracles on real states", () => {
  it("audit-case state (seed 628): partner void in lead, production == enumerator == count DP", () => {
    // randomDealState(628, 9, 1): trump diamonds, unseen hearts 3 / diamonds 3,
    // partner (seat 3) void in hearts, opponent seat 2 void in clubs (third suit).
    const state = randomDealState(628, 9, 1);
    expect(state.bidding.trumpSuit).toBe("diamonds");
    const inp = riskInputsFromState(state, 1, "hearts", "diamonds");
    expect(inp.unseenBySuit.hearts).toBe(3);
    expect(inp.unseenBySuit.diamonds).toBe(3);
    expect(inp.slots).toEqual([4, 4, 4]);
    expect(inp.voids[2].has("hearts")).toBe(true);
    const production = estimateOpponentTrumpRisk(state, 1, "hearts", "diamonds");
    const e = enumerateCutFrequency(inp);
    const d = countDpCutFrequency(inp);
    expect(e.total).toBeGreaterThan(0);
    expect(Math.abs(e.frequency - d.frequency)).toBeLessThan(1e-12);
    expect(Math.abs(production - e.frequency)).toBeLessThan(1e-9);
    expect(Math.abs(production - d.frequency)).toBeLessThan(1e-9);
    const old = oldIndependenceRisk(inp);
    console.log(`[b3] seed 628: production=${production.toFixed(6)} enum=${e.frequency.toFixed(6)} old=${old.toFixed(6)}`);
    expect(old).toBeCloseTo(0.3982, 3);
    expect(Math.abs(old - production)).toBeGreaterThan(0.1);
  });

  it("third-suit void states: production == count DP (enumerator where small)", () => {
    for (const seed of [5, 7, 9, 10, 11]) {
      const state = randomDealState(seed, 6, 1);
      const trump = state.bidding.trumpSuit!;
      const lead = (["spades", "hearts", "clubs", "diamonds"] as Suit[]).find((s) => s !== trump)!;
      const inp = riskInputsFromState(state, 1, lead, trump);
      const production = estimateOpponentTrumpRisk(state, 1, lead, trump);
      const d = countDpCutFrequency(inp);
      expect(Math.abs(production - d.frequency)).toBeLessThan(1e-9);
      const n = SUITS.reduce((sum, s) => sum + inp.unseenBySuit[s], 0);
      if (n <= 12) {
        const e = enumerateCutFrequency(inp);
        expect(Math.abs(production - e.frequency)).toBeLessThan(1e-9);
      }
    }
  });

  it("multi-void late states: production == count DP == enumerator", () => {
    for (const seed of [15, 19, 21, 33]) {
      const state = randomDealState(seed, 9, 1);
      const trump = state.bidding.trumpSuit!;
      const lead = (["spades", "hearts", "clubs", "diamonds"] as Suit[]).find((s) => s !== trump)!;
      const inp = riskInputsFromState(state, 1, lead, trump);
      const production = estimateOpponentTrumpRisk(state, 1, lead, trump);
      const d = countDpCutFrequency(inp);
      const e = enumerateCutFrequency(inp);
      expect(e.total).toBeGreaterThan(0);
      expect(Math.abs(e.frequency - d.frequency)).toBeLessThan(1e-12);
      expect(Math.abs(production - e.frequency)).toBeLessThan(1e-9);
    }
  });

  it("boundary states", () => {
    const state = randomDealState(42, 5, 1);
    const trump = state.bidding.trumpSuit!;
    // lead == trump → 0
    expect(estimateOpponentTrumpRisk(state, 1, trump, trump)).toBe(0);
    // no unseen trump: AI holds all 13 trump, no log — unseen trump is 0.
    const allTrump = createDeck().filter((c) => c.suit === trump);
    const rest = createDeck().filter((c) => c.suit !== trump);
    const hands = {
      0: rest.slice(0, 13),
      1: allTrump,
      2: rest.slice(13, 26),
      3: rest.slice(26, 39),
    } as Record<Seat, Card[]>;
    const noTrumpState = fullDealState({ hands, logTricks: [], trump, bidder: 1, leader: 1 });
    expect(estimateOpponentTrumpRisk(noTrumpState, 1, "hearts" === trump ? "spades" : "hearts", trump)).toBe(0);
    // both opponents handCount 0 (synthetic inconsistent state): finite, 0.
    const emptyOpps = makeState({
      hands: {
        0: [],
        1: createDeck().slice(0, 13),
        2: [],
        3: createDeck().slice(13, 26),
      } as unknown as Record<Seat, Card[]>,
      trump,
      bidder: 1,
      leader: 1,
    });
    const v = estimateOpponentTrumpRisk(emptyOpps, 1, "hearts" === trump ? "spades" : "hearts", trump);
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBe(0);
  });

  it("inconsistent state falls back to a finite value (0.0226 pin)", () => {
    // The synthetic state from tests/tarneeb-ai.test.ts:263 — AI holds only
    // the 6 of clubs, opponents 13 each, no log: 51 unseen vs 39 slots, so
    // no valid deal exists and the exact DP is undefined.
    const state = makeState({
      hands: {
        0: createDeck().filter((c) => c.suit === "spades"),
        1: [card("clubs", 6)],
        2: createDeck().filter((c) => c.suit === "hearts"),
        3: createDeck().filter((c) => c.suit === "diamonds"),
      } as unknown as Record<Seat, Card[]>,
      trump: "spades",
      bidder: 1,
      leader: 1,
    });
    const v = estimateOpponentTrumpRisk(state, 1, "hearts", "spades");
    expect(Number.isFinite(v)).toBe(true);
    expect(v).toBeCloseTo(0.0226, 3);
    // ...and the fallback equals the old independence product on this state.
    const inp = riskInputsFromState(state, 1, "hearts", "spades");
    expect(Math.abs(v - oldIndependenceRisk(inp))).toBeLessThan(1e-12);
  });
});

describe("B-3 — suit presence (exact eligible-hypergeometric)", () => {
  it("sole eligible seat → exactly 1.0; void seats → 0", () => {
    // One log trick, led by AI with diamonds: seats 2 and 3 play off-suit
    // (void in diamonds revealed), seat 0 follows with a diamond. Seat 0
    // keeps the only unseen diamond; seats 2/3 hold none and are void.
    const hands = {
      0: [
        card("diamonds", 12), card("spades", 14), card("spades", 13), card("spades", 12),
        card("spades", 11), card("spades", 10), card("spades", 9), card("spades", 8),
        card("spades", 7), card("spades", 6), card("spades", 5), card("spades", 4),
      ],
      1: [
        card("diamonds", 11), card("diamonds", 10), card("diamonds", 9), card("diamonds", 8),
        card("diamonds", 7), card("diamonds", 6), card("diamonds", 5), card("diamonds", 4),
        card("diamonds", 3), card("diamonds", 2), card("spades", 3), card("hearts", 2),
      ],
      2: [
        card("hearts", 14), card("hearts", 13), card("hearts", 12), card("hearts", 11),
        card("hearts", 10), card("hearts", 9), card("hearts", 8), card("hearts", 7),
        card("hearts", 6), card("hearts", 5), card("hearts", 4), card("hearts", 3),
      ],
      3: [
        card("clubs", 14), card("clubs", 13), card("clubs", 12), card("clubs", 11),
        card("clubs", 10), card("clubs", 9), card("clubs", 8), card("clubs", 7),
        card("clubs", 6), card("clubs", 5), card("clubs", 4), card("clubs", 3),
      ],
    } as Record<Seat, Card[]>;
    const logTricks = [
      {
        plays: [
          { playerId: 1 as Seat, card: card("diamonds", 14) },
          { playerId: 2 as Seat, card: card("spades", 2) },
          { playerId: 3 as Seat, card: card("clubs", 2) },
          { playerId: 0 as Seat, card: card("diamonds", 13) },
        ],
      },
    ];
    const state = fullDealState({ hands, logTricks, trump: "spades", bidder: 1, leader: 0 });
    const distribution = estimateAiDistribution(state, 1);
    expect(distribution.suitPresenceBySeat[0]["diamonds"]).toBe(1);
    expect(distribution.suitPresenceBySeat[2]["diamonds"]).toBe(0);
    expect(distribution.suitPresenceBySeat[3]["diamonds"]).toBe(0);
    // Partner (seat 3) is void in diamonds → partner support is 0.
    expect(estimatePartnerSuitSupport(state, 1, "diamonds")).toBe(0);
    // And the BigInt closed form agrees: E=12, h=12, K=1 → 1 − C(0,1)/C(12,1) = 1.
    expect(exactPresenceBigInt(12, 12, 1)).toBe(1);
  });

  it("no eligible target-suit cards → 0", () => {
    // AI holds all 13 hearts; no hearts are unseen.
    const hands = {
      0: createDeck().filter((c) => c.suit === "spades"),
      1: createDeck().filter((c) => c.suit === "hearts"),
      2: createDeck().filter((c) => c.suit === "clubs"),
      3: createDeck().filter((c) => c.suit === "diamonds"),
    } as Record<Seat, Card[]>;
    const state = fullDealState({ hands, logTricks: [], trump: "spades", bidder: 1, leader: 1 });
    const distribution = estimateAiDistribution(state, 1);
    for (const seat of [0, 2, 3] as Seat[]) {
      expect(distribution.suitPresenceBySeat[seat]["hearts"]).toBe(0);
    }
    expect(estimatePartnerSuitSupport(state, 1, "hearts")).toBe(0);
  });

  it("presence battery: production == BigInt closed form on random states", () => {
    const rng = mulberry32(20261230);
    let count = 0;
    let maxErr = 0;
    let sumErr = 0;
    let soleEligible = 0;
    let fullyConstrained = 0;
    let zeroSlots = 0;
    for (let tricks = 0; tricks <= 12; tricks += 1) {
      for (let s = 0; s < 10; s += 1) {
        const seed = Math.floor(rng() * 100000) + 1;
        const state = randomDealState(seed, tricks, 1);
        const distribution = estimateAiDistribution(state, 1);
        for (const suit of SUITS) {
          for (const seat of [0, 2, 3] as Seat[]) {
            const inp = presenceInputsFromState(state, 1, seat, suit);
            // A seat void in the suit cannot hold it: presence 0 by definition.
            // (The hypergeometric formula conditions on eligibility, so it
            // must not be applied to a void seat — an earlier version of this
            // comparison did, and a 0.92 gap exposed the mistake.)
            const expected = inp.isVoid
              ? 0
              : exactPresenceBigInt(inp.eligibleSlots, inp.handCount, inp.unseenSuitCount);
            const got = distribution.suitPresenceBySeat[seat][suit];
            const err = Math.abs(got - expected);
            if (err > maxErr) maxErr = err;
            sumErr += err;
            count += 1;
            if (!inp.isVoid && inp.eligibleSlots === inp.handCount && inp.unseenSuitCount > 0 && inp.handCount > 0) soleEligible += 1;
            if (!inp.isVoid && inp.eligibleSlots > 0 && inp.unseenSuitCount > inp.eligibleSlots - inp.handCount) fullyConstrained += 1;
            if (inp.eligibleSlots === 0) zeroSlots += 1;
            expect(err).toBeLessThan(1e-12);
          }
        }
      }
    }
    console.log(
      `[b3] presence battery: n=${count} maxErr=${maxErr.toExponential(2)} meanErr=${(sumErr / count).toExponential(2)} ` +
        `soleEligible=${soleEligible} fullyConstrained=${fullyConstrained} zeroSlots=${zeroSlots}`,
    );
    expect(soleEligible).toBeGreaterThan(0);
    expect(fullyConstrained).toBeGreaterThan(0);
    expect(zeroSlots).toBeGreaterThan(0);
  }, 60000);
});

describe("B-3 — seeded random-state battery: production risk vs count DP", () => {
  it("risk battery across game stages and void configurations", () => {
    const rng = mulberry32(777);
    let count = 0;
    let maxErr = 0;
    let sumErr = 0;
    let voidStates = 0;
    let multiVoidStates = 0;
    let worst: string = "";
    for (let tricks = 0; tricks <= 12; tricks += 1) {
      for (let s = 0; s < 5; s += 1) {
        const seed = Math.floor(rng() * 100000) + 1;
        const state = randomDealState(seed, tricks, 1);
        const trump = state.bidding.trumpSuit!;
        const knowledge = buildAiVisibleKnowledge(state, 1);
        const nVoids = ([0, 2, 3] as Seat[]).reduce<number>((n, seat) => n + knowledge.voidSuitsBySeat[seat].length, 0);
        if (nVoids > 0) voidStates += 1;
        if (nVoids >= 2) multiVoidStates += 1;
        for (const lead of SUITS) {
          if (lead === trump) continue;
          const inp = riskInputsFromState(state, 1, lead, trump);
          const production = estimateOpponentTrumpRisk(state, 1, lead, trump);
          const d = countDpCutFrequency(inp);
          if (!Number.isFinite(d.frequency)) continue; // inconsistent state — no valid deal
          const err = Math.abs(production - d.frequency);
          if (err > maxErr) {
            maxErr = err;
            worst = `seed=${seed} tricks=${tricks} lead=${lead} trump=${trump}`;
          }
          sumErr += err;
          count += 1;
          // Tolerance set from measured results: max observed 1.25e-15
          // (float summation noise between two exact computations).
          expect(err).toBeLessThan(1e-9);
        }
      }
    }
    console.log(
      `[b3] risk battery: n=${count} states=${65} maxErr=${maxErr.toExponential(2)} meanErr=${(sumErr / count).toExponential(2)} ` +
        `voidStates=${voidStates} multiVoidStates=${multiVoidStates} worst=${worst}`,
    );
    expect(voidStates).toBeGreaterThan(0);
    expect(multiVoidStates).toBeGreaterThan(0);
  }, 120000);

  it("falls back safely to a finite probability when synthetic handCount exceeds 13 or totalSlots exceeds 52", () => {
    const base = randomDealState(42, 4, 1);
    const trump = base.bidding.trumpSuit!;
    const lead = SUITS.find((s) => s !== trump)!;
    const oversizedSeat: MatchState = {
      ...base,
      players: base.players.map((p) => (p.id === 0 ? { ...p, handCount: 15 } : p)),
    };
    const oversizedTotal: MatchState = {
      ...base,
      players: base.players.map((p) => (p.id === 1 ? p : { ...p, handCount: 20 })),
    };

    const r1 = estimateOpponentTrumpRisk(oversizedSeat, 1, lead, trump);
    const r2 = estimateOpponentTrumpRisk(oversizedTotal, 1, lead, trump);
    expect(Number.isFinite(r1)).toBe(true);
    expect(r1).toBeGreaterThanOrEqual(0);
    expect(r1).toBeLessThanOrEqual(1);
    expect(Number.isFinite(r2)).toBe(true);
    expect(r2).toBeGreaterThanOrEqual(0);
    expect(r2).toBeLessThanOrEqual(1);
  });
});
