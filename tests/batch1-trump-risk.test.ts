// Batch 1 — reproduction tests for estimateOpponentTrumpRisk (ai-probability.ts).
// Exact ground truth by dynamic programming, copied from the dynamic audit
// phase 3B (the audit files themselves are NOT modified). Reference fixes
// (2026-12-30, trump-risk reference review):
//  (a) exactCutFrequencyCorrected — the audit DP's no-void branch keys its
//      "no cut" condition on teamOf(s) === 1, i.e. the PARTNER seat, while its
//      own comment says the mask tracks opponent seats 0 and 2. The corrected
//      variant keys on the opponents and is cross-checked against an
//      independent Monte-Carlo deal simulation and against literal
//      enumeration of all deals below.
//      The corrected DP originally kept a special `voidOpps` branch (force
//      known-void opponents to zero trump). That branch was WRONG: it never
//      enforced the joint no-cut condition on the OTHER opponent, so it
//      undercounted cuts by 0.02 on the enum-one-void case (0.8000 vs the
//      true 0.820000). It is removed: one unified noCut pass now computes
//      the joint event "no opponent is void in the lead suit while holding
//      trump" for every opponent, known-void or randomly void. A known-void
//      opponent needs no special case — it never receives a lead card, so
//      its mask bit stays 0 and any trump assigned to it rejects the deal.
//      Leading trump returns 0 (it can never be cut; the old mask check
//      ran before the mask update and returned 1 instead).
//      The DP is dynamic in aiSeat (other seats / opponent seats / mask bits
//      derived from it); the old version hardcoded seats 0/2 and silently
//      returned wrong values for other AI seats (e.g. 0.4694 vs the true
//      0.8600 for aiSeat 2). The audit copy (countDeals /
//      exactCutFrequencyAudit) is kept VERBATIM and is only valid for aiSeat 1.
//  (b) monteCarloCutFrequency — independent ground truth by rejection
//      sampling: shuffle all unseen cards, slice into hands by hand size
//      (uniform), reject the whole deal on any void violation. Rejected
//      deals are NOT in the denominator; attempts/accepted/cuts are
//      reported. The old greedy findIndex dealing favoured earlier seats
//      and counted rejected deals as non-cuts.
//  (c) enumerateCutFrequency — literal enumeration of every card-level deal
//      (no multinomials, no masks): the third independent reference. The
//      small states below compare all three: enumeration vs DP (exact,
//      < 1e-9) and vs Monte-Carlo (< 0.03).
// Run: npx vitest run tests/batch1-trump-risk.test.ts
import { describe, expect, it } from "vitest";
import { estimateAiDistribution, estimateOpponentTrumpRisk, probZeroOfKind } from "../lib/tarneeb/ai-probability";
import { buildAiVisibleKnowledge } from "../lib/tarneeb/ai-knowledge";
import { createDeck, teamOf } from "../lib/tarneeb/engine";
import type { Card, MatchState, Seat, Suit } from "../lib/tarneeb/types";
import { mulberry32, makeState, card } from "./batch1-helpers";

const ALL_SUITS: Suit[] = ["spades", "hearts", "clubs", "diamonds"];

// --- exact DP over suits (copied from audit phase3b) -----------------------
const FACT: number[] = [1];
for (let i = 1; i <= 52; i += 1) FACT[i] = FACT[i - 1] * i;
function multinomial(u: number, ks: number[]): number {
  let w = FACT[u];
  for (const k of ks) w /= FACT[k];
  return w;
}

const OTHER_SEATS: Seat[] = [0, 2, 3];

interface DpInputs {
  aiSeat: Seat;
  unseenBySuit: Record<Suit, number>;
  slots: Record<Seat, number>;
  voids: Record<Seat, Suit[]>;
  forceZero?: Partial<Record<Suit, Set<Seat>>>;
  leadSuit?: Suit;
  trumpSuit?: Suit;
  noCut?: boolean;
}

function countDeals(inp: DpInputs): number {
  const suits: Suit[] = [...ALL_SUITS];
  if (inp.leadSuit) {
    suits.splice(suits.indexOf(inp.leadSuit), 1);
    suits.unshift(inp.leadSuit);
  }
  if (inp.trumpSuit && inp.trumpSuit !== inp.leadSuit) {
    suits.splice(suits.indexOf(inp.trumpSuit), 1);
    suits.splice(1, 0, inp.trumpSuit);
  }
  let dp = new Map<string, number>();
  const startKey = `${inp.slots[0]},${inp.slots[2]},${inp.slots[3]},0`;
  dp.set(startKey, 1);
  for (const suit of suits) {
    const u = inp.unseenBySuit[suit];
    const next = new Map<string, number>();
    for (const [key, ways] of dp) {
      const [r0, r2, r3, mask] = key.split(",").map(Number);
      const remaining = [r0, r2, r3];
      const eligible = OTHER_SEATS.filter(
        (s) => !inp.voids[s].includes(suit) && !(inp.forceZero?.[suit]?.has(s)),
      );
      const rec = (ei: number, left: number, ks: number[]): void => {
        if (ei === eligible.length) {
          if (left !== 0) return;
          let newMask = mask;
          let ok = true;
          if (inp.noCut && suit === inp.trumpSuit) {
            // AUDIT VERSION (verbatim): keys on teamOf(s) === 1 — the partner
            // seat 3, not the opponents. Kept verbatim for comparison.
            OTHER_SEATS.forEach((s) => {
              if (teamOf(s) === 1) {
                const bit = s === 0 ? 1 : 2;
                const holdsLead = (mask & bit) !== 0;
                if (!holdsLead && ks[OTHER_SEATS.indexOf(s)] > 0) ok = false;
              }
            });
          }
          if (!ok) return;
          if (suit === inp.leadSuit) {
            OTHER_SEATS.forEach((s) => {
              if (teamOf(s) === 1) {
                const bit = s === 0 ? 1 : 2;
                const k = ks[eligible.indexOf(s)];
                if (k !== undefined && k > 0) newMask |= bit;
              }
            });
          }
          const newRemaining = [...remaining];
          eligible.forEach((s, i) => { newRemaining[OTHER_SEATS.indexOf(s)] -= ks[i]; });
          if (newRemaining.some((v) => v < 0)) return;
          const nk = `${newRemaining[0]},${newRemaining[1]},${newRemaining[2]},${newMask}`;
          next.set(nk, (next.get(nk) ?? 0) + ways * multinomial(u, ks));
          return;
        }
        const seat = eligible[ei];
        const si = OTHER_SEATS.indexOf(seat);
        const maxK = Math.min(left, remaining[si]);
        for (let k = 0; k <= maxK; k += 1) {
          ks.push(k);
          rec(ei + 1, left - k, ks);
          ks.pop();
        }
      };
      rec(0, u, []);
    }
    dp = next;
    if (dp.size === 0) return 0;
  }
  let total = 0;
  for (const v of dp.values()) total += v;
  return total;
}

function dpInputs(state: MatchState, aiSeat: Seat): DpInputs {
  const knowledge = buildAiVisibleKnowledge(state, aiSeat);
  const knownIds = new Set(knowledge.knownCards.map((c) => c.id));
  const unseen = createDeck().filter((c) => !knownIds.has(c.id));
  const unseenBySuit = Object.fromEntries(ALL_SUITS.map((s) => [s, unseen.filter((c) => c.suit === s).length])) as Record<Suit, number>;
  const slots = { 0: 0, 1: 0, 2: 0, 3: 0 } as Record<Seat, number>;
  ([0, 1, 2, 3] as Seat[]).filter((s) => s !== aiSeat).forEach((s) => { slots[s] = state.players[s].handCount; });
  return { aiSeat, unseenBySuit, slots, voids: knowledge.voidSuitsBySeat };
}

/** Audit DP as written (no-void branch keys the cut on the partner seat). */
function exactCutFrequencyAudit(state: MatchState, aiSeat: Seat, leadSuit: Suit, trump: Suit): number {
  const knowledge = buildAiVisibleKnowledge(state, aiSeat);
  const oppTeam = teamOf(aiSeat) === 0 ? 1 : 0;
  const voidOpps = OTHER_SEATS.filter((s) => teamOf(s) === oppTeam && knowledge.voidSuitsBySeat[s].includes(leadSuit));
  const inp = dpInputs(state, aiSeat);
  const total = countDeals(inp);
  if (total === 0) return NaN;
  if (voidOpps.length > 0) {
    const noCut = countDeals({ ...inp, forceZero: { [trump]: new Set(voidOpps) } });
    return 1 - noCut / total;
  }
  const noCut = countDeals({ ...inp, leadSuit, trumpSuit: trump, noCut: true });
  return 1 - noCut / total;
}

/**
 * Corrected DP: exact count of deals of the unseen cards into the three
 * non-AI seats, respecting hand sizes and known voids. The mask tracks which
 * OPPONENT seats (relative to `inp.aiSeat`) hold >= 1 lead-suit card; the
 * no-cut condition is the JOINT event "no opponent is void in the lead suit
 * while holding trump", enforced for every opponent — known-void or randomly
 * void — in one unified check. There is no special void branch: a known-void
 * opponent simply never receives a lead card (ineligible for the lead suit),
 * so its mask bit stays 0 and any trump assigned to it rejects the deal.
 * The mask is sufficient: the event depends only on void-ness (0 vs >= 1
 * lead card) and on exact trump counts, never on how many lead cards a seat
 * holds. Works for any aiSeat.
 */
function countDealsCorrected(inp: DpInputs): number {
  const allSeats: Seat[] = [0, 1, 2, 3];
  const otherSeats = allSeats.filter((s) => s !== inp.aiSeat);
  const oppSeats = otherSeats.filter((s) => teamOf(s) !== teamOf(inp.aiSeat));
  const oppBit = new Map<Seat, number>(oppSeats.map((s, i) => [s, 1 << i]));
  const suits: Suit[] = [...ALL_SUITS];
  if (inp.leadSuit) {
    suits.splice(suits.indexOf(inp.leadSuit), 1);
    suits.unshift(inp.leadSuit);
  }
  if (inp.trumpSuit && inp.trumpSuit !== inp.leadSuit) {
    suits.splice(suits.indexOf(inp.trumpSuit), 1);
    suits.splice(1, 0, inp.trumpSuit);
  }
  let dp = new Map<string, number>();
  dp.set([...otherSeats.map((s) => inp.slots[s]), 0].join(","), 1);
  for (const suit of suits) {
    const u = inp.unseenBySuit[suit];
    const next = new Map<string, number>();
    for (const [key, ways] of dp) {
      const parts = key.split(",").map(Number);
      const mask = parts[parts.length - 1];
      const remaining = parts.slice(0, -1);
      const eligible = otherSeats.filter(
        (s) => !inp.voids[s].includes(suit) && !(inp.forceZero?.[suit]?.has(s)),
      );
      const rec = (ei: number, left: number, ks: number[]): void => {
        if (ei === eligible.length) {
          if (left !== 0) return;
          let newMask = mask;
          let ok = true;
          // Mask first, then the no-cut check: the two blocks only ever fire
          // in the same suit iteration when leadSuit === trumpSuit, and
          // there the check must see this suit's holdings — otherwise every
          // opponent is (wrongly) seen as holding no lead card and any
          // trump rejects the deal (noCut came out 20 instead of the total).
          // For lead != trump the order is irrelevant (different iterations).
          if (suit === inp.leadSuit) {
            for (const s of oppSeats) {
              const bit = oppBit.get(s)!;
              const k = ks[eligible.indexOf(s)];
              if (k !== undefined && k > 0) newMask |= bit;
            }
          }
          if (inp.noCut && suit === inp.trumpSuit) {
            // Joint event: an opponent holding no lead card must receive no trump.
            for (const s of oppSeats) {
              const bit = oppBit.get(s)!;
              const holdsLead = (newMask & bit) !== 0;
              const k = ks[eligible.indexOf(s)];
              if (!holdsLead && k !== undefined && k > 0) ok = false;
            }
          }
          if (!ok) return;
          const newRemaining = [...remaining];
          eligible.forEach((s, i) => { newRemaining[otherSeats.indexOf(s)] -= ks[i]; });
          if (newRemaining.some((v) => v < 0)) return;
          const nk = [...newRemaining, newMask].join(",");
          next.set(nk, (next.get(nk) ?? 0) + ways * multinomial(u, ks));
          return;
        }
        const seat = eligible[ei];
        const si = otherSeats.indexOf(seat);
        const maxK = Math.min(left, remaining[si]);
        for (let k = 0; k <= maxK; k += 1) {
          ks.push(k);
          rec(ei + 1, left - k, ks);
          ks.pop();
        }
      };
      rec(0, u, []);
    }
    dp = next;
    if (dp.size === 0) return 0;
  }
  let total = 0;
  for (const v of dp.values()) total += v;
  return total;
}

/**
 * Corrected DP: P(at least one opponent cuts) = 1 - P(no cut), where "no
 * cut" is the JOINT event "no opponent is void in the lead suit while
 * holding trump", computed by one unified DP pass over all opponents —
 * known-void and randomly void alike. There is no special void branch: the
 * old branch forced known-void opponents to zero trump but never enforced
 * the joint condition on the other opponent (it undercounted cuts by 0.02
 * on the enum-one-void case below). Leading trump can never be cut.
 */
function exactCutFrequencyCorrected(state: MatchState, aiSeat: Seat, leadSuit: Suit, trump: Suit): number {
  if (leadSuit === trump) return 0;
  const inp = dpInputs(state, aiSeat);
  const total = countDealsCorrected(inp);
  if (total === 0) return NaN;
  const noCut = countDealsCorrected({ ...inp, leadSuit, trumpSuit: trump, noCut: true });
  return 1 - noCut / total;
}

/** Independent Monte-Carlo ground truth: uniform random deals by rejection
 * sampling. Every attempt shuffles ALL unseen cards and slices them into
 * hands by hand size (a uniform random deal), then REJECTS the whole deal
 * if any seat receives a card of a suit it is known void in. Rejected deals
 * are NOT counted in the denominator — the frequency is cuts / accepted.
 * Returns attempts/accepted/cuts so a low acceptance rate is visible, never
 * hidden. Fixed seed => reproducible. */
export interface MonteCarloResult {
  frequency: number;
  attempts: number;
  accepted: number;
  cuts: number;
}
function monteCarloCutFrequency(state: MatchState, aiSeat: Seat, leadSuit: Suit, trump: Suit, deals = 20000, seed = 777): MonteCarloResult {
  const knowledge = buildAiVisibleKnowledge(state, aiSeat);
  const knownIds = new Set(knowledge.knownCards.map((c) => c.id));
  const unseen = createDeck().filter((c) => !knownIds.has(c.id));
  const rng = mulberry32(seed);
  const allSeats: Seat[] = [0, 1, 2, 3];
  const otherSeats = allSeats.filter((s) => s !== aiSeat);
  const oppSeats = otherSeats.filter((s) => teamOf(s) !== teamOf(aiSeat));
  const sizes = otherSeats.map((s) => state.players[s].handCount);
  let cuts = 0;
  let accepted = 0;
  for (let d = 0; d < deals; d += 1) {
    const shuffled = [...unseen];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    // Uniform deal first: slice the shuffled pool by hand size, then reject
    // the whole deal if it violates any void constraint. (The old code dealt
    // greedily seat by seat with findIndex, which favours earlier seats.)
    const hands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
    let off = 0;
    let ok = true;
    for (let i = 0; i < otherSeats.length; i += 1) {
      const s = otherSeats[i];
      hands[s] = shuffled.slice(off, off + sizes[i]);
      off += sizes[i];
      if (hands[s].some((c) => knowledge.voidSuitsBySeat[s].includes(c.suit))) { ok = false; break; }
    }
    // Exact coverage required: this matches the DP's domain (every unseen
    // card is placed). On an inconsistent state (unseen != sum of slots) no
    // deal is accepted and the frequency is NaN, like the DP's.
    if (!ok || off !== shuffled.length) continue;
    accepted += 1;
    const cut = oppSeats.some((s) =>
      !hands[s].some((c) => c.suit === leadSuit) && hands[s].some((c) => c.suit === trump),
    );
    if (cut) cuts += 1;
  }
  return { frequency: accepted === 0 ? NaN : cuts / accepted, attempts: deals, accepted, cuts };
}

// --- battery states (copied from audit phase3b) ---------------------------
function batteryState(kind: string): MatchState {
  const ai: Card[] = [
    card("hearts", 14), card("hearts", 13), card("hearts", 12), card("hearts", 7),
    card("clubs", 14), card("clubs", 10), card("clubs", 5),
    card("diamonds", 10), card("diamonds", 9),
    card("spades", 12), card("spades", 11),
  ];
  const log: Array<{ plays: Array<{ playerId: Seat; card: Card }> }> = [];
  const voids: Partial<Record<Seat, Suit[]>> = {};
  if (kind === "no-void") {
    log.push({ plays: [
      { playerId: 0 as Seat, card: card("hearts", 2) },
      { playerId: 1 as Seat, card: card("hearts", 6) },
      { playerId: 2 as Seat, card: card("hearts", 8) },
      { playerId: 3 as Seat, card: card("hearts", 9) },
    ] });
    log.push({ plays: [
      { playerId: 1 as Seat, card: card("clubs", 2) },
      { playerId: 2 as Seat, card: card("clubs", 3) },
      { playerId: 3 as Seat, card: card("clubs", 4) },
      { playerId: 0 as Seat, card: card("clubs", 7) },
    ] });
  } else if (kind === "one-void") {
    log.push({ plays: [
      { playerId: 1 as Seat, card: card("hearts", 2) },
      { playerId: 2 as Seat, card: card("hearts", 8) },
      { playerId: 3 as Seat, card: card("hearts", 9) },
      { playerId: 0 as Seat, card: card("clubs", 2) },
    ] });
    log.push({ plays: [
      { playerId: 0 as Seat, card: card("clubs", 3) },
      { playerId: 1 as Seat, card: card("clubs", 4) },
      { playerId: 2 as Seat, card: card("clubs", 7) },
      { playerId: 3 as Seat, card: card("clubs", 8) },
    ] });
    voids[0] = ["hearts"];
  } else if (kind === "two-void") {
    log.push({ plays: [
      { playerId: 1 as Seat, card: card("hearts", 2) },
      { playerId: 2 as Seat, card: card("clubs", 2) },
      { playerId: 3 as Seat, card: card("hearts", 9) },
      { playerId: 0 as Seat, card: card("diamonds", 2) },
    ] });
    log.push({ plays: [
      { playerId: 3 as Seat, card: card("clubs", 3) },
      { playerId: 0 as Seat, card: card("clubs", 4) },
      { playerId: 1 as Seat, card: card("clubs", 7) },
      { playerId: 2 as Seat, card: card("clubs", 8) },
    ] });
    voids[0] = ["hearts"];
    voids[2] = ["hearts"];
  } else {
    throw new Error(`unknown battery kind ${kind}`);
  }
  const logIds = new Set(log.flatMap((t) => t.plays.map((pl) => pl.card.id)));
  const aiIds = new Set(ai.map((c) => c.id));
  if ([...logIds].some((id) => aiIds.has(id))) throw new Error(`battery ${kind}: AI hand collides with log`);
  const pool = createDeck().filter((c) => !logIds.has(c.id) && !aiIds.has(c.id));
  const hands: Record<Seat, Card[]> = { 0: [], 1: ai, 2: [], 3: [] };
  for (const seat of [0, 2, 3] as Seat[]) {
    const banned = new Set(voids[seat] ?? []);
    while (hands[seat].length < 11 && pool.length > 0) {
      const idx = pool.findIndex((c) => !banned.has(c.suit));
      if (idx === -1) break;
      hands[seat].push(pool.splice(idx, 1)[0]);
    }
  }
  let guard = 0;
  while (pool.length > 0 && guard < 100) {
    guard += 1;
    let placed = false;
    for (const seat of [0, 2, 3] as Seat[]) {
      if (pool.length === 0) break;
      if (hands[seat].length >= 11) continue;
      const banned = new Set(voids[seat] ?? []);
      const idx = pool.findIndex((c) => !banned.has(c.suit));
      if (idx === -1) continue;
      hands[seat].push(pool.splice(idx, 1)[0]);
      placed = true;
    }
    if (!placed) break;
  }
  if (pool.length !== 0) throw new Error(`battery ${kind}: ${pool.length} undealt cards`);
  for (const seat of [0, 2, 3] as Seat[]) {
    if (hands[seat].length !== 11) throw new Error(`battery ${kind}: seat ${seat} has ${hands[seat].length} cards`);
    const banned = new Set(voids[seat] ?? []);
    if (hands[seat].some((c) => banned.has(c.suit))) throw new Error(`battery ${kind}: seat ${seat} holds a void suit`);
  }
  return makeState({ hands, trump: "spades", bidder: 1 as Seat, bid: 10, leader: 1 as Seat, logTricks: log, tricksWon: { 0: 1, 1: 1 } });
}

/** Consistent full-deal builder: explicit AI hand + explicit log tricks (each
 *  all one suit, so no voids are inferred), opponents get the rest. */
function buildConsistentState(aiHand: Card[], logTricks: Array<Array<Card>>): MatchState {
  const log = logTricks.map((plays) => ({
    plays: plays.map((c, i) => ({ playerId: ([0, 1, 2, 3] as Seat[])[i % 4], card: c })),
  }));
  const used = new Set([...aiHand.map((c) => c.id), ...logTricks.flat().map((c) => c.id)]);
  if (used.size !== aiHand.length + logTricks.flat().length) throw new Error("builder: duplicate cards");
  const rest = createDeck().filter((c) => !used.has(c.id));
  const hands: Record<Seat, Card[]> = { 0: [], 1: aiHand, 2: [], 3: [] };
  let off = 0;
  const base = Math.floor(rest.length / 3);
  const extra = rest.length % 3;
  const sizes = [base + (extra > 0 ? 1 : 0), base + (extra > 1 ? 1 : 0), base];
  [0, 2, 3].forEach((s, i) => {
    hands[s as Seat] = rest.slice(off, off + sizes[i]);
    off += sizes[i];
  });
  if (off !== rest.length) throw new Error("builder: partition mismatch");
  return makeState({ hands, trump: "spades", bidder: 1 as Seat, bid: 10, leader: 1 as Seat, logTricks: log, tricksWon: { 0: 0, 1: 0 } });
}

describe("batch1 — trump-risk estimation vs exact DP", () => {
  it("ground-truth self-check: DP total and presence match closed-form combinatorics", () => {
    const state = batteryState("no-void");
    const inp = dpInputs(state, 1);
    const total = countDeals(inp);
    const closed = FACT[33] / (FACT[11] * FACT[11] * FACT[11]);
    expect(total / closed).toBeCloseTo(1, 9);
    console.log(`[batch1-3B] DP self-check OK: total=${total.toExponential(3)} closed=${closed.toExponential(3)}`);
  });

  it("no-void: the estimator must not return 0 while the true cut risk is substantial", () => {
    const state = batteryState("no-void");
    const est = estimateOpponentTrumpRisk(state, 1, "hearts", "spades");
    const auditTruth = exactCutFrequencyAudit(state, 1, "hearts", "spades");
    const correctedTruth = exactCutFrequencyCorrected(state, 1, "hearts", "spades");
    const mc = monteCarloCutFrequency(state, 1, "hearts", "spades", 20000, 777);
    const mcTruth = mc.frequency;
    console.log(`[batch1-3B] no-void: estimate=${est.toFixed(4)} audit-DP=${auditTruth.toFixed(4)} corrected-DP=${correctedTruth.toFixed(4)} monte-carlo=${mcTruth.toFixed(4)} (attempts=${mc.attempts} accepted=${mc.accepted})`);
    expect(est).toBeGreaterThan(0);
    expect(Math.abs(est - correctedTruth)).toBeLessThan(0.15);
    expect(Math.abs(mcTruth - correctedTruth)).toBeLessThan(0.02);
  });

  it("one-void: the estimate tracks the true frequency", () => {
    const state = batteryState("one-void");
    const est = estimateOpponentTrumpRisk(state, 1, "hearts", "spades");
    const truth = exactCutFrequencyCorrected(state, 1, "hearts", "spades");
    console.log(`[batch1-3B] one-void: estimate=${est.toFixed(4)} true=${truth.toFixed(4)}`);
    expect(Math.abs(est - truth)).toBeLessThan(0.15);
  });

  it("two-void: the estimate tracks the true frequency", () => {
    const state = batteryState("two-void");
    const est = estimateOpponentTrumpRisk(state, 1, "hearts", "spades");
    const truth = exactCutFrequencyCorrected(state, 1, "hearts", "spades");
    console.log(`[batch1-3B] two-void: estimate=${est.toFixed(4)} true=${truth.toFixed(4)}`);
    expect(Math.abs(est - truth)).toBeLessThan(0.15);
  });

  it("varying remaining cards: few (2) vs many (12) hidden cards in the AI hand", () => {
    const mk = (n: number): MatchState => {
      const deck = createDeck();
      const ai = deck.slice(0, n);
      const rest = deck.slice(n);
      const base = Math.floor(rest.length / 3);
      const extra = rest.length % 3;
      const sizes = [base + (extra > 0 ? 1 : 0), base + (extra > 1 ? 1 : 0), base];
      const hands: Record<Seat, Card[]> = { 0: [], 1: ai, 2: [], 3: [] };
      let off = 0;
      [0, 2, 3].forEach((s, i) => {
        hands[s as Seat] = rest.slice(off, off + sizes[i]);
        off += sizes[i];
      });
      return makeState({ hands, trump: "spades", bidder: 1 as Seat, bid: 9, leader: 1 as Seat, logTricks: [], tricksWon: { 0: 0, 1: 0 } });
    };
    for (const n of [2, 12]) {
      const state = mk(n);
      const est = estimateOpponentTrumpRisk(state, 1, "hearts", "spades");
      const truth = exactCutFrequencyCorrected(state, 1, "hearts", "spades");
      console.log(`[batch1-3B] remaining-cards aiHand=${n}: estimate=${est.toFixed(4)} true=${truth.toFixed(4)}`);
      expect(Math.abs(est - truth)).toBeLessThan(0.15);
    }
  });

  it("varying remaining trump: 1 / 5 / 9 unseen trump cards", () => {
    // AI hand 11 cards with s spades; log = 4 spades + 4 clubs (no voids).
    // unseen spades = 13 - s - 4; unseen hearts = 13 - (11 - s).
    for (const s of [8, 4, 0]) {
      const deck = createDeck();
      const spades = deck.filter((c) => c.suit === "spades");
      const hearts = deck.filter((c) => c.suit === "hearts");
      const clubs = deck.filter((c) => c.suit === "clubs");
      const aiHand = [...spades.slice(0, s), ...hearts.slice(0, 11 - s)];
      const logSpades = spades.slice(s, s + 4);
      const logClubs = clubs.slice(0, 4);
      const state = buildConsistentState(aiHand, [logSpades, logClubs]);
      const knowledge = buildAiVisibleKnowledge(state, 1);
      const knownIds = new Set(knowledge.knownCards.map((c) => c.id));
      const unseenTrump = createDeck().filter((c) => !knownIds.has(c.id) && c.suit === "spades").length;
      const est = estimateOpponentTrumpRisk(state, 1, "hearts", "spades");
      const truth = exactCutFrequencyCorrected(state, 1, "hearts", "spades");
      console.log(`[batch1-3B] remaining-trump unseen=${unseenTrump}: estimate=${est.toFixed(4)} true=${truth.toFixed(4)}`);
      expect(Math.abs(est - truth)).toBeLessThan(0.15);
    }
  });

  it("edge cases: risk is 0 with no unseen trump, ~1 with no unseen lead, 0 when lead is trump", () => {
    // (a) AI holds all 13 spades: no trump left unseen -> nobody can cut.
    const deck = createDeck();
    const allSpades = deck.filter((c) => c.suit === "spades");
    const stateNoTrump = buildConsistentState(allSpades, []);
    const estNoTrump = estimateOpponentTrumpRisk(stateNoTrump, 1, "hearts", "spades");
    const truthNoTrump = exactCutFrequencyCorrected(stateNoTrump, 1, "hearts", "spades");
    console.log(`[batch1-3B] edge no-unseen-trump: estimate=${estNoTrump.toFixed(4)} true=${truthNoTrump.toFixed(4)}`);
    expect(estNoTrump).toBe(0);
    expect(truthNoTrump).toBeCloseTo(0, 9); // DP float noise (~3e-16), not a real risk

    // (b) AI holds all 13 hearts: no lead card left unseen -> every opponent
    // is void in the lead suit, so the risk is P(at least one holds trump).
    const allHearts = deck.filter((c) => c.suit === "hearts");
    const stateNoLead = buildConsistentState(allHearts, []);
    const estNoLead = estimateOpponentTrumpRisk(stateNoLead, 1, "hearts", "spades");
    const truthNoLead = exactCutFrequencyCorrected(stateNoLead, 1, "hearts", "spades");
    console.log(`[batch1-3B] edge no-unseen-lead: estimate=${estNoLead.toFixed(4)} true=${truthNoLead.toFixed(4)}`);
    expect(Math.abs(estNoLead - truthNoLead)).toBeLessThan(0.15);
    expect(estNoLead).toBeGreaterThan(0.9);

    // (c) leading trump itself can never be cut.
    const state = batteryState("no-void");
    expect(estimateOpponentTrumpRisk(state, 1, "spades", "spades")).toBe(0);
    expect(estimateAiDistribution(state, 1).unseenCards.length).toBeGreaterThan(0);
  });
});

// --- Phase 5: probZeroOfKind + independence-approximation grid -------------
function binom(n: number, k: number): number {
  if (n < 0 || k < 0 || k > n) return 0;
  return FACT[n] / (FACT[k] * FACT[n - k]);
}

describe("batch1 phase 5 — probZeroOfKind and the independence approximation", () => {
  it("probZeroOfKind matches the closed-form hypergeometric C(N-K,h)/C(N,h), including edges", () => {
    const cases: Array<[number, number, number]> = [
      [52, 13, 13], [51, 13, 13], [33, 10, 11], [30, 5, 6], [20, 4, 5],
      [10, 3, 3], [9, 3, 3], [5, 2, 2], [13, 13, 13], [13, 0, 5],
      [20, 5, 0], [10, 3, 8], [10, 3, 10], [7, 9, 2], [0, 0, 0],
      [1, 1, 1], [52, 0, 13], [26, 13, 13], [40, 7, 9],
    ];
    for (const [total, kind, hand] of cases) {
      const closed = binom(total - kind, hand) / binom(total, hand);
      const got = probZeroOfKind(total, kind, hand);
      expect(got).toBeCloseTo(closed, 12);
    }
  });

  it("grid: estimate vs exact joint DP across hand sizes, log sizes and trump counts", () => {
    const gridState = (aiHandSize: number, logTrickCount: number, trumpInHand: number): MatchState => {
      const deck = createDeck();
      const spades = deck.filter((c) => c.suit === "spades");
      const hearts = deck.filter((c) => c.suit === "hearts");
      const clubs = deck.filter((c) => c.suit === "clubs");
      const aiHand = [...spades.slice(0, trumpInHand), ...hearts.slice(0, aiHandSize - trumpInHand)];
      const logTricks: Card[][] = [];
      for (let t = 0; t < logTrickCount; t += 1) logTricks.push(clubs.slice(t * 4, t * 4 + 4));
      return buildConsistentState(aiHand, logTricks);
    };
    let maxError = 0;
    let worstCell = "";
    for (const aiHandSize of [2, 6, 13]) {
      for (const logTrickCount of [0, 2]) {
        for (const trumpInHand of [0, 4]) {
          if (trumpInHand > aiHandSize) continue;
          const state = gridState(aiHandSize, logTrickCount, trumpInHand);
          const knowledge = buildAiVisibleKnowledge(state, 1);
          const knownIds = new Set(knowledge.knownCards.map((c) => c.id));
          const unseen = createDeck().filter((c) => !knownIds.has(c.id));
          const unseenTrump = unseen.filter((c) => c.suit === "spades").length;
          const unseenLead = unseen.filter((c) => c.suit === "hearts").length;
          const est = estimateOpponentTrumpRisk(state, 1, "hearts", "spades");
          const truth = exactCutFrequencyCorrected(state, 1, "hearts", "spades");
          const err = Math.abs(est - truth);
          if (err > maxError) { maxError = err; worstCell = `aiHand=${aiHandSize} log=${logTrickCount} trumpInHand=${trumpInHand}`; }
          console.log(`[batch1-5] grid aiHand=${aiHandSize} log=${logTrickCount} trumpInHand=${trumpInHand} unseen=${unseen.length} unseenTrump=${unseenTrump} unseenLead=${unseenLead}: estimate=${est.toFixed(4)} exact=${truth.toFixed(4)} err=${err.toFixed(4)}`);
          expect(err).toBeLessThan(0.15);
        }
      }
    }
    console.log(`[batch1-5] grid max error: ${maxError.toFixed(4)} at ${worstCell}`);
    expect(maxError).toBeLessThan(0.15);
  });

  it("grid spot-check: Monte-Carlo agrees with the exact DP on the extreme cells", () => {
    const deck = createDeck();
    const spades = deck.filter((c) => c.suit === "spades");
    const hearts = deck.filter((c) => c.suit === "hearts");
    const clubs = deck.filter((c) => c.suit === "clubs");
    // Smallest AI hand, no log (largest unseen pool).
    const small = buildConsistentState([...spades.slice(0, 0), ...hearts.slice(0, 2)], []);
    const big = buildConsistentState([...spades.slice(0, 4), ...hearts.slice(0, 9)], [clubs.slice(0, 4), clubs.slice(4, 8)]);
    for (const [name, state] of [["small", small], ["big", big]] as const) {
      const truth = exactCutFrequencyCorrected(state, 1, "hearts", "spades");
      const mc = monteCarloCutFrequency(state, 1, "hearts", "spades", 20000, 4242);
      console.log(`[batch1-5] MC spot-check ${name}: exact=${truth.toFixed(4)} mc=${mc.frequency.toFixed(4)} (attempts=${mc.attempts} accepted=${mc.accepted})`);
      expect(Math.abs(mc.frequency - truth)).toBeLessThan(0.02);
    }
  });

  it("provenance of the 0.0226 pin: the value is the closed-form hypergeometric result of the documented formula", () => {
    // Rebuild the tarneeb-ai.test.ts `base` state exactly as the estimator
    // sees it: AI hand [clubs 6], trump spades, no log, opponents 13 each.
    // The estimator only reads handCounts + known cards, so this state is
    // equivalent to the one in that test for the risk computation.
    // NOTE: that state is inconsistent as a game state — withAiHand drops
    // the AI's other 12 cards, so 12 cards exist in no hand and the unseen
    // pool (51) exceeds the opponents' slots (39). The joint DP therefore
    // cannot apply to it (it returns NaN: no deal fills 39 slots from 51
    // cards), and the DP validation of the FORMULA lives in the grid above,
    // on consistent states. What this test proves is the pin's provenance:
    // the estimator's output on this fixed synthetic input equals the
    // independent closed-form computation of its documented formula.
    const deck = createDeck();
    const rest = deck.filter((c) => c.id !== "clubs-6");
    const hands: Record<Seat, Card[]> = {
      0: rest.slice(0, 13), 1: [card("clubs", 6)], 2: rest.slice(13, 26), 3: rest.slice(26, 39),
    };
    const state = makeState({ hands, trump: "spades", bidder: 1 as Seat, bid: 9, leader: 1 as Seat, logTricks: [], tricksWon: { 0: 0, 1: 0 } });
    const est = estimateOpponentTrumpRisk(state, 1, "hearts", "spades");
    // Independent closed form (binom ratios, not the shipped product form):
    // unseen 51, unseen lead 13, unseen trump 13, each opponent holds 13.
    const pVoidLead = binom(38, 13) / binom(51, 13);
    const pHasTrumpGivenVoid = 1 - binom(25, 13) / binom(38, 13);
    const closed = 1 - (1 - pVoidLead * pHasTrumpGivenVoid) ** 2;
    console.log(`[batch1-5] 0.0226 provenance: estimate=${est.toFixed(4)} closed-form=${closed.toFixed(4)} pVoidLead=${pVoidLead.toFixed(4)} pHasTrumpGivenVoid=${pHasTrumpGivenVoid.toFixed(4)}`);
    expect(est).toBeCloseTo(closed, 9);
    expect(closed).toBeCloseTo(0.0226, 3);
  });
});

// --- Task 3: independent verification by literal enumeration ----------------
// Brute-force over ALL card-level deals: every unseen card is assigned to a
// seat by recursion (no multinomials, no masks, no suit-count DP). The cut
// event is read off the final hands. This is deliberately independent of the
// DP's machinery: it validates the mask logic, the suit ordering, and the
// void handling, none of which the enumerator uses.
//
// NOTE on the state design: in a consistent state the unseen pool IS the
// opponents' hands — there is no separate "unseen" set. The small states
// below therefore specify explicit opponent hands (small: 2-3 cards each)
// and a log covering everything else, so the unseen pool stays tiny.
function enumerateCutFrequency(opts: {
  unseen: Card[];
  sizes: { seat: Seat; size: number }[];
  voids: Record<Seat, Suit[]>;
  oppSeats: Seat[];
  leadSuit: Suit;
  trumpSuit: Suit;
}): { cut: number; total: number; frequency: number } {
  if (opts.unseen.length > 12) throw new Error(`enumerate: unseen pool ${opts.unseen.length} too large for literal enumeration`);
  const remaining = new Map<Seat, number>(opts.sizes.map(({ seat, size }) => [seat, size]));
  const leadCount = new Map<Seat, number>();
  const trumpCount = new Map<Seat, number>();
  let cut = 0;
  let total = 0;
  const rec = (i: number): void => {
    if (i === opts.unseen.length) {
      total += 1;
      const isCut = opts.oppSeats.some((s) => (leadCount.get(s) ?? 0) === 0 && (trumpCount.get(s) ?? 0) > 0);
      if (isCut) cut += 1;
      return;
    }
    const c = opts.unseen[i];
    for (const { seat } of opts.sizes) {
      if ((remaining.get(seat) ?? 0) === 0) continue;
      if (opts.voids[seat].includes(c.suit)) continue;
      remaining.set(seat, (remaining.get(seat) ?? 0) - 1);
      if (c.suit === opts.leadSuit) leadCount.set(seat, (leadCount.get(seat) ?? 0) + 1);
      if (c.suit === opts.trumpSuit) trumpCount.set(seat, (trumpCount.get(seat) ?? 0) + 1);
      rec(i + 1);
      if (c.suit === opts.leadSuit) leadCount.set(seat, (leadCount.get(seat) ?? 0) - 1);
      if (c.suit === opts.trumpSuit) trumpCount.set(seat, (trumpCount.get(seat) ?? 0) - 1);
      remaining.set(seat, (remaining.get(seat) ?? 0) + 1);
    }
  };
  rec(0);
  return { cut, total, frequency: total === 0 ? NaN : cut / total };
}

/** The unseen card list for a state (same definition the DP uses). */
function unseenCardsOf(state: MatchState, aiSeat: Seat): Card[] {
  const knowledge = buildAiVisibleKnowledge(state, aiSeat);
  const knownIds = new Set(knowledge.knownCards.map((c) => c.id));
  return createDeck().filter((c) => !knownIds.has(c.id));
}

interface SmallCaseSpec {
  aiSeat: Seat;
  aiHand: Card[];
  /** explicit hands for the three other seats (their cards ARE the unseen pool) */
  oppHands: Record<Seat, Card[]>;
  /** voids planted through the log: `seat` plays `offSuit` in a trick led in `suit` */
  plants: { seat: Seat; suit: Suit; offSuit: Suit }[];
  trumpSuit: Suit;
}

/**
 * Build a small consistent MatchState: explicit AI hand + explicit opponent
 * hands (2-3 cards each), with the log covering everything else. The log is
 * arranged so the ONLY voids inferred are the planted ones: every other log
 * trick is single-suit. The builder throws with the offending counts if the
 * requested shape cannot be arranged (log tricks need 4 cards each, and
 * after plants each suit's remaining log cards must be a multiple of 4).
 */
function buildSmallState(spec: SmallCaseSpec): MatchState {
  const allSeats: Seat[] = [0, 1, 2, 3];
  const otherSeats = allSeats.filter((s) => s !== spec.aiSeat);
  const allHands: Card[] = [...spec.aiHand, ...otherSeats.flatMap((s) => spec.oppHands[s])];
  if (new Set(allHands.map((c) => c.id)).size !== allHands.length) {
    throw new Error("small-state: duplicate cards in aiHand/oppHands");
  }
  const used = new Set(allHands.map((c) => c.id));
  const logPool: Card[] = createDeck().filter((c) => !used.has(c.id));
  if (logPool.length % 4 !== 0) throw new Error(`small-state: log has ${logPool.length} cards, not a multiple of 4`);
  const logBySuit = new Map<Suit, Card[]>(ALL_SUITS.map((s) => [s, logPool.filter((c) => c.suit === s)]));
  const logTricks: { plays: { playerId: Seat; card: Card }[] }[] = [];
  for (const p of spec.plants) {
    const suitCards = logBySuit.get(p.suit)!;
    const offCards = logBySuit.get(p.offSuit)!;
    if (suitCards.length < 3 || offCards.length < 1) throw new Error(`small-state: not enough log cards for plant seat ${p.seat} void ${p.suit}`);
    const lead = suitCards.pop()!;
    const f1 = suitCards.pop()!;
    const f2 = suitCards.pop()!;
    const off = offCards.pop()!;
    // Leader is the seat after X, so X plays last as a follower.
    const leader = ((p.seat + 1) % 4) as Seat;
    const order = [leader, ((leader + 1) % 4) as Seat, ((leader + 2) % 4) as Seat, ((leader + 3) % 4) as Seat];
    const bySeat = new Map<Seat, Card>();
    bySeat.set(leader, lead);
    const followers = order.filter((s) => s !== leader && s !== p.seat);
    bySeat.set(followers[0], f1);
    bySeat.set(followers[1], f2);
    bySeat.set(p.seat, off);
    logTricks.push({ plays: order.map((s) => ({ playerId: s, card: bySeat.get(s)! })) });
  }
  for (const s of ALL_SUITS) {
    const cards = logBySuit.get(s)!;
    if (cards.length % 4 !== 0) throw new Error(`small-state: log suit ${s} has ${cards.length} cards, not a multiple of 4`);
    while (cards.length > 0) {
      const four = [cards.pop()!, cards.pop()!, cards.pop()!, cards.pop()!];
      logTricks.push({ plays: ([0, 1, 2, 3] as Seat[]).map((seat, i) => ({ playerId: seat, card: four[i] })) });
    }
  }
  const hands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  hands[spec.aiSeat] = spec.aiHand;
  otherSeats.forEach((s) => { hands[s] = spec.oppHands[s]; });
  const allUsed = [
    ...spec.aiHand,
    ...otherSeats.flatMap((s) => hands[s]),
    ...logTricks.flatMap((t) => t.plays.map((p) => p.card)),
  ];
  if (allUsed.length !== 52 || new Set(allUsed.map((c) => c.id)).size !== 52) {
    throw new Error("small-state: partition is not the full deck");
  }
  return makeState({ hands, trump: spec.trumpSuit, bidder: spec.aiSeat, bid: 9, leader: spec.aiSeat, logTricks, tricksWon: { 0: 0, 1: 0 } });
}

/** Compare all three references on one small state and log the numbers. */
function checkSmallCase(
  name: string,
  state: MatchState,
  aiSeat: Seat,
  leadSuit: Suit,
  trumpSuit: Suit,
  expectedVoids: Partial<Record<Seat, Suit[]>> = {},
): void {
  const knowledge = buildAiVisibleKnowledge(state, aiSeat);
  const allSeats: Seat[] = [0, 1, 2, 3];
  const otherSeats = allSeats.filter((s) => s !== aiSeat);
  const oppSeats = otherSeats.filter((s) => teamOf(s) !== teamOf(aiSeat));
  const sizes = otherSeats.map((s) => ({ seat: s, size: state.players[s].handCount }));
  // The log must infer exactly the planted voids — nothing else.
  for (const s of allSeats) {
    expect([...knowledge.voidSuitsBySeat[s]].sort()).toEqual([...(expectedVoids[s] ?? [])].sort());
  }
  const unseen = unseenCardsOf(state, aiSeat);
  const en = enumerateCutFrequency({ unseen, sizes, voids: knowledge.voidSuitsBySeat, oppSeats, leadSuit, trumpSuit });
  const inp = dpInputs(state, aiSeat);
  const dpTotal = countDealsCorrected(inp);
  const dpNoCut = countDealsCorrected({ ...inp, leadSuit, trumpSuit, noCut: true });
  const dp = exactCutFrequencyCorrected(state, aiSeat, leadSuit, trumpSuit);
  const mc = monteCarloCutFrequency(state, aiSeat, leadSuit, trumpSuit, 20000, 987654);
  const est = estimateOpponentTrumpRisk(state, aiSeat, leadSuit, trumpSuit);
  console.log(`[batch1-enum] ${name}: enum=${en.frequency.toFixed(6)} (cut=${en.cut}/${en.total}) dp=${dp.toFixed(6)} dpTotal=${dpTotal} dpNoCut=${dpNoCut} mc=${mc.frequency.toFixed(6)} (accepted=${mc.accepted}/${mc.attempts}) est=${est.toFixed(4)}`);
  expect(en.total).toBeGreaterThan(0);
  expect(dpTotal).toBe(en.total);
  expect(dpNoCut).toBe(en.total - en.cut);
  expect(dp).not.toBeNaN();
  expect(Math.abs(dp - en.frequency)).toBeLessThan(1e-9);
  expect(Math.abs(mc.frequency - en.frequency)).toBeLessThan(0.03);
  expect(Math.abs(est - en.frequency)).toBeLessThan(0.15);
}

describe("batch1 — DP vs literal enumeration vs Monte-Carlo on small states", () => {
  const H = (r: number) => card("hearts", r as never);
  const S = (r: number) => card("spades", r as never);
  const C = (r: number) => card("clubs", r as never);
  const D = (r: number) => card("diamonds", r as never);

  it("enum-no-void: 1 unseen lead card, 2 unseen trump, hands (3,3,2)", () => {
    const state = buildSmallState({
      aiSeat: 1,
      aiHand: [H(14), H(13), H(12), H(11), S(14), S(13), S(12), C(14), C(13), D(14), D(13), D(12)],
      oppHands: {
        0: [S(11), H(8), C(12)],
        1: [],
        2: [S(10), C(11), D(11)],
        3: [C(10), D(10)],
      },
      plants: [],
      trumpSuit: "spades",
    });
    checkSmallCase("enum-no-void", state, 1, "hearts", "spades");
  });

  it("enum-one-void: seat 0 known void in hearts; the other opponent may still randomly void", () => {
    const state = buildSmallState({
      aiSeat: 1,
      aiHand: [H(14), H(13), H(12), H(11), S(14), S(13), S(12), C(14), C(13), D(14), D(13), D(12)],
      oppHands: {
        0: [S(11), S(10), C(12)],
        1: [],
        2: [H(8), H(7), D(11)],
        3: [C(11), D(10)],
      },
      plants: [{ seat: 0, suit: "hearts", offSuit: "clubs" }],
      trumpSuit: "spades",
    });
    checkSmallCase("enum-one-void", state, 1, "hearts", "spades", { 0: ["hearts"] });
  });

  it("enum-two-void: both opponents known void in hearts", () => {
    const state = buildSmallState({
      aiSeat: 1,
      aiHand: [H(14), H(13), H(12), H(11), H(10), S(14), S(13), S(12), C(14), C(13), D(14), D(13)],
      oppHands: {
        0: [S(11), D(12)],
        1: [],
        2: [S(10), D(11)],
        3: [H(8), H(7), C(12), D(10)],
      },
      plants: [
        { seat: 0, suit: "hearts", offSuit: "clubs" },
        { seat: 2, suit: "hearts", offSuit: "clubs" },
      ],
      trumpSuit: "spades",
    });
    checkSmallCase("enum-two-void", state, 1, "hearts", "spades", { 0: ["hearts"], 2: ["hearts"] });
  });

  it("enum-random-void: no known voids, exactly 1 unseen lead card — cuts happen only via random voids", () => {
    const state = buildSmallState({
      aiSeat: 1,
      aiHand: [H(14), H(13), H(12), H(11), S(14), S(13), S(12), C(14), C(13), C(12)],
      oppHands: {
        0: [S(11), C(11)],
        1: [],
        2: [S(10), D(13)],
        3: [H(8), C(10)],
      },
      plants: [],
      trumpSuit: "spades",
    });
    checkSmallCase("enum-random-void", state, 1, "hearts", "spades");
  });

  it("enum-trump-competition: 2 unseen trump, 5 unseen lead — hands compete for the same trump", () => {
    const state = buildSmallState({
      aiSeat: 1,
      aiHand: [H(14), H(13), H(12), H(11), S(14), S(13), S(12), C(14), C(13), C(12), C(11), D(14)],
      oppHands: {
        0: [S(11), H(8), H(7)],
        1: [],
        2: [S(10), H(6), H(5)],
        3: [H(4), C(10)],
      },
      plants: [],
      trumpSuit: "spades",
    });
    checkSmallCase("enum-trump-competition", state, 1, "hearts", "spades");
  });

  it("enum-seat-0: DP is dynamic in aiSeat — AI seat 0, opponents 1 and 3", () => {
    const state = buildSmallState({
      aiSeat: 0,
      aiHand: [H(14), H(13), H(12), H(11), S(14), S(13), S(12), C(14), C(13), D(14), D(13), D(12)],
      oppHands: {
        0: [],
        1: [S(11), H(8), C(12)],
        2: [S(10), C(11), D(11)],
        3: [C(10), D(10)],
      },
      plants: [],
      trumpSuit: "spades",
    });
    checkSmallCase("enum-seat-0", state, 0, "hearts", "spades");
  });

  it("enum-seat-2-void: AI seat 2, opponent seat 1 known void in hearts", () => {
    const state = buildSmallState({
      aiSeat: 2,
      aiHand: [H(14), H(13), H(12), H(11), S(14), S(13), S(12), C(14), C(13), D(14), D(13), D(12)],
      oppHands: {
        0: [S(11), H(8), C(12)],
        1: [S(10), C(11), D(11)],
        2: [],
        3: [H(7), D(10)],
      },
      plants: [{ seat: 1, suit: "hearts", offSuit: "clubs" }],
      trumpSuit: "spades",
    });
    checkSmallCase("enum-seat-2-void", state, 2, "hearts", "spades", { 1: ["hearts"] });
  });

  it("enum-seat-3: AI seat 3, opponents 0 and 2", () => {
    const state = buildSmallState({
      aiSeat: 3,
      aiHand: [H(14), H(13), H(12), H(11), S(14), S(13), S(12), C(14), C(13), C(12)],
      oppHands: {
        0: [S(11), C(11)],
        1: [S(10), D(13)],
        2: [H(8), C(10)],
        3: [],
      },
      plants: [],
      trumpSuit: "spades",
    });
    checkSmallCase("enum-seat-3", state, 3, "hearts", "spades");
  });

  it("lead is trump: cut frequency is 0 by definition (DP, MC and enumeration)", () => {
    const state = buildSmallState({
      aiSeat: 1,
      aiHand: [H(14), H(13), H(12), H(11), S(14), S(13), S(12), C(14), C(13), D(14), D(13), D(12)],
      oppHands: {
        0: [S(11), H(8), C(12)],
        1: [],
        2: [S(10), C(11), D(11)],
        3: [C(10), D(10)],
      },
      plants: [],
      trumpSuit: "spades",
    });
    checkSmallCase("lead-is-trump", state, 1, "spades", "spades");
  });
});
