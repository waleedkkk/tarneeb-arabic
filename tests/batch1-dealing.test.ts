// Comprehensive fix, Phase 1 — distribution tests for the rewritten sampleHands.
// Proves: exact hand sizes (no invented sizes, no proportional dealing),
// no duplicates, no conflicts with visible cards, void constraints respected,
// inconsistent states rejected with a recorded reason, uniform sampling over
// legal deals (chi-square), and no seat-order bias.
import { describe, expect, it } from "vitest";
import { sampleHands, extractVoidConstraints } from "../lib/tarneeb/ai-endgame";
import { buildAiVisibleKnowledge, validatePlayLog } from "../lib/tarneeb/ai-knowledge";
import { createDeck } from "../lib/tarneeb/engine";
import type { Card, MatchState, Seat, Suit } from "../lib/tarneeb/types";
import { makeState, card, refExtractVoids, mulberry32, sampleHandsReference } from "./batch1-helpers";

const NO_VOIDS: Record<Seat, Set<Suit>> = { 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() };

function unseenFor(state: MatchState, aiSeat: Seat): Card[] {
  const known = new Set<string>();
  state.players[aiSeat].hand.forEach((c) => known.add(`${c.suit}-${c.rank}`));
  state.matchLog.tricks.forEach((e) => e.plays.forEach((p) => known.add(`${p.card.suit}-${p.card.rank}`)));
  state.trick.plays.forEach((p) => known.add(`${p.card.suit}-${p.card.rank}`));
  return createDeck().filter((c) => !known.has(`${c.suit}-${c.rank}`));
}

/** State with explicit hands and a completed-trick log; handCount = hand length. */
function stateWithHands(hands: Record<Seat, Card[]>, logTricks: Array<{ plays: Array<{ playerId: Seat; card: Card }> }> = [], plays: Array<{ playerId: Seat; card: Card }> = []): MatchState {
  return makeState({ hands, trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat, logTricks, plays });
}

describe("phase1 — sampleHands distribution", () => {
  it("deals exact handCount sizes, no duplicates, no visible conflicts", () => {
    const deck = createDeck();
    const hands: Record<Seat, Card[]> = {
      0: deck.slice(0, 3),
      1: deck.slice(3, 6),
      2: deck.slice(6, 9),
      3: deck.slice(9, 12),
    };
    const log = [{ plays: [0, 1, 2, 3].map((s) => ({ playerId: s as Seat, card: deck[12 + s] })) }];
    const state = stateWithHands(hands, log);
    const unseen = unseenFor(state, 1);
    expect(unseen.length).toBe(52 - 3 - 4);
    for (let seed = 0; seed < 50; seed += 1) {
      const deal = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, seed);
      expect(deal.reason).toBeNull();
      expect(deal.hands).not.toBeNull();
      const h = deal.hands!.hands;
      expect(h[0].length).toBe(3);
      expect(h[2].length).toBe(3);
      expect(h[3].length).toBe(3);
      expect(h[1]).toEqual(hands[1]);
      const all = [...h[0], ...h[2], ...h[3]];
      expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
      const known = new Set([...hands[1].map((c) => c.id), ...log[0].plays.map((p) => p.card.id)]);
      expect(all.some((c) => known.has(c.id))).toBe(false);
    }
  });

  it("subset dealing: unseen larger than the handCount sum deals exact sizes only", () => {
    // Old tarneeb-endgame.test.ts fixtures: AI 2 cards, opponents 3 each,
    // 50 unseen cards (the rest left the round unlogged). Sizes must stay exact.
    const deck = createDeck();
    const hands: Record<Seat, Card[]> = {
      0: deck.slice(0, 3),
      1: deck.slice(3, 5),
      2: deck.slice(5, 8),
      3: deck.slice(8, 11),
    };
    const state = stateWithHands(hands);
    const unseen = unseenFor(state, 1);
    expect(unseen.length).toBe(50);
    const deal = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, 42);
    expect(deal.reason).toBeNull();
    const h = deal.hands!.hands;
    expect(h[0].length).toBe(3);
    expect(h[2].length).toBe(3);
    expect(h[3].length).toBe(3);
    const all = [...h[0], ...h[2], ...h[3]];
    expect(new Set(all.map((c) => c.id)).size).toBe(9);
  });

  it("unequal handCounts are respected exactly (no proportional invention)", () => {
    const deck = createDeck();
    const hands: Record<Seat, Card[]> = {
      0: deck.slice(0, 2),
      1: deck.slice(2, 5),
      2: deck.slice(5, 9),
      3: deck.slice(9, 10),
    };
    const state = stateWithHands(hands);
    const unseen = unseenFor(state, 1);
    for (let seed = 0; seed < 30; seed += 1) {
      const deal = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, seed);
      expect(deal.reason).toBeNull();
      const h = deal.hands!.hands;
      expect(h[0].length).toBe(2);
      expect(h[2].length).toBe(4);
      expect(h[3].length).toBe(1);
    }
  });

  it("respects void constraints: a seat void in hearts never receives hearts", () => {
    const deck = createDeck();
    // Log trick: leader 1 leads hearts, seats 2/3 follow hearts, seat 0 discards clubs -> seat 0 void in hearts.
    const log = [{ plays: [
      { playerId: 1 as Seat, card: card("hearts", 2) },
      { playerId: 2 as Seat, card: card("hearts", 8) },
      { playerId: 3 as Seat, card: card("hearts", 9) },
      { playerId: 0 as Seat, card: card("clubs", 2) },
    ] }];
    const used = new Set(log[0].plays.map((p) => p.card.id));
    const rest = deck.filter((c) => !used.has(c.id));
    const hands: Record<Seat, Card[]> = {
      0: rest.slice(0, 4),
      1: rest.slice(4, 8),
      2: rest.slice(8, 12),
      3: rest.slice(12, 16),
    };
    const state = stateWithHands(hands, log);
    const { voids } = extractVoidConstraints(state);
    expect(voids[0].has("hearts")).toBe(true);
    expect(voids[2].has("hearts")).toBe(false);
    const unseen = unseenFor(state, 1);
    let accepted = 0;
    for (let seed = 0; seed < 200; seed += 1) {
      const deal = sampleHands(state, 1, hands[1], unseen, voids, seed);
      if (deal.hands === null) continue;
      accepted += 1;
      expect(deal.hands.hands[0].some((c) => c.suit === "hearts")).toBe(false);
    }
    expect(accepted).toBeGreaterThan(100);
    console.log(`[phase1] void-respecting deals accepted ${accepted}/200`);
  });

  it("rejects inconsistent states with recorded reasons", () => {
    const deck = createDeck();
    const hands: Record<Seat, Card[]> = {
      0: deck.slice(0, 3),
      1: deck.slice(3, 6),
      2: deck.slice(6, 9),
      3: deck.slice(9, 12),
    };
    const state = stateWithHands(hands);
    const unseen = unseenFor(state, 1);

    // Shortage: fewer unseen cards than the handCount sum.
    const short = sampleHands(state, 1, hands[1], unseen.slice(0, 5), NO_VOIDS, 1);
    expect(short.hands).toBeNull();
    expect(short.reason).toBe("hand-count-mismatch");

    // Negative handCount.
    const negState = stateWithHands(hands);
    negState.players[2].handCount = -1;
    const neg = sampleHands(negState, 1, hands[1], unseen, NO_VOIDS, 1);
    expect(neg.hands).toBeNull();
    expect(neg.reason).toBe("negative-hand-count");

    // Duplicate inside unseen.
    const dup = sampleHands(state, 1, hands[1], [...unseen, unseen[0]], NO_VOIDS, 1);
    expect(dup.hands).toBeNull();
    expect(dup.reason).toBe("duplicate-card");

    // Unseen card conflicts with a visible (played) card.
    const logCard = card("hearts", 2);
    const conflictState = stateWithHands(hands, [{ plays: [
      { playerId: 0 as Seat, card: logCard },
      { playerId: 1 as Seat, card: card("hearts", 3) },
      { playerId: 2 as Seat, card: card("hearts", 4) },
      { playerId: 3 as Seat, card: card("hearts", 5) },
    ] }]);
    const conflict = sampleHands(conflictState, 1, hands[1], [...unseenFor(conflictState, 1), logCard], NO_VOIDS, 1);
    expect(conflict.hands).toBeNull();
    expect(conflict.reason).toBe("visible-card-conflict");

    // Empty unseen with cards still owed.
    const empty = sampleHands(state, 1, hands[1], [], NO_VOIDS, 1);
    expect(empty.hands).toBeNull();
    expect(empty.reason).toBe("unseen-empty");
  });

  it("rejects states with no legal deal (void feasibility)", () => {
    // Seat 0 void in hearts, spades and clubs, needs 5 cards, but only
    // 4 diamonds are unseen -> impossible by the per-seat feasibility check.
    const aiHand = [card("hearts", 14), card("hearts", 13)];
    const log = [
      { plays: [
        { playerId: 1 as Seat, card: card("hearts", 2) },
        { playerId: 2 as Seat, card: card("hearts", 3) },
        { playerId: 3 as Seat, card: card("hearts", 4) },
        { playerId: 0 as Seat, card: card("spades", 2) },
      ] },
      { plays: [
        { playerId: 1 as Seat, card: card("spades", 3) },
        { playerId: 2 as Seat, card: card("spades", 4) },
        { playerId: 3 as Seat, card: card("spades", 5) },
        { playerId: 0 as Seat, card: card("clubs", 2) },
      ] },
      { plays: [
        { playerId: 1 as Seat, card: card("clubs", 3) },
        { playerId: 2 as Seat, card: card("clubs", 4) },
        { playerId: 3 as Seat, card: card("clubs", 5) },
        { playerId: 0 as Seat, card: card("diamonds", 2) },
      ] },
    ];
    // Seat 0 is void in hearts (log 1), spades (log 2) and clubs (log 3).
    const state = makeState({
      hands: { 0: [], 1: aiHand, 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat, logTricks: log,
    });
    // Override handCounts to the impossible demand: seat 0 needs 5, others 1 each.
    state.players[0].handCount = 5;
    state.players[2].handCount = 1;
    state.players[3].handCount = 1;
    const { voids } = extractVoidConstraints(state);
    expect(voids[0].has("hearts")).toBe(true);
    expect(voids[0].has("spades")).toBe(true);
    expect(voids[0].has("clubs")).toBe(true);
    // Unseen pool: only 4 diamonds are allowed for seat 0, but it needs 5.
    const unseen = [
      card("diamonds", 3), card("diamonds", 4), card("diamonds", 5), card("diamonds", 6),
      card("hearts", 6), card("hearts", 7), card("spades", 6), card("clubs", 6),
      card("hearts", 8), card("spades", 7), card("clubs", 7),
    ];
    const deal = sampleHands(state, 1, aiHand, unseen, voids, 7);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("no-legal-deal");
  });

  it("uniformity: all 6 deals of 4 cards into 2+2 appear equally often (chi-square)", () => {
    const four = [card("spades", 14), card("spades", 13), card("hearts", 14), card("hearts", 13)];
    const state = makeState({
      hands: { 0: [], 1: [card("clubs", 14), card("clubs", 13)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
    });
    state.players[0].handCount = 2;
    state.players[2].handCount = 2;
    state.players[3].handCount = 0;
    const counts = new Map<string, number>();
    const N = 6000;
    for (let seed = 0; seed < N; seed += 1) {
      const deal = sampleHands(state, 1, state.players[1].hand, four, NO_VOIDS, seed);
      expect(deal.hands).not.toBeNull();
      const key = deal.hands!.hands[0].map((c) => c.id).sort().join(",");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    const expected = N / 6;
    let chi2 = 0;
    for (const v of counts.values()) chi2 += ((v - expected) ** 2) / expected;
    console.log(`[phase1] uniformity chi2=${chi2.toFixed(2)} (df=5) counts=${[...counts.values()].join(",")}`);
    expect(chi2).toBeLessThan(25);
  });

  it("no seat-order bias: each seat receives each card equally often", () => {
    const deck = createDeck();
    const twelve = deck.slice(0, 12);
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14), card("spades", 13)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
    });
    state.players[0].handCount = 4;
    state.players[2].handCount = 4;
    state.players[3].handCount = 4;
    const N = 3000;
    const seatCounts: Record<number, number> = { 0: 0, 2: 0, 3: 0 };
    const rankSums: Record<number, number> = { 0: 0, 2: 0, 3: 0 };
    const target = twelve[0];
    for (let seed = 0; seed < N; seed += 1) {
      const deal = sampleHands(state, 1, state.players[1].hand, twelve, NO_VOIDS, seed);
      expect(deal.hands).not.toBeNull();
      for (const s of [0, 2, 3] as Seat[]) {
        const h = deal.hands!.hands[s];
        if (h.some((c) => c.id === target.id)) seatCounts[s] += 1;
        rankSums[s] += h.reduce((sum, c) => sum + c.rank, 0);
      }
    }
    for (const s of [0, 2, 3] as Seat[]) {
      const freq = seatCounts[s] / N;
      console.log(`[phase1] seat ${s}: target-card freq=${freq.toFixed(3)} mean-rank=${(rankSums[s] / (N * 4)).toFixed(2)}`);
      expect(Math.abs(freq - 1 / 3)).toBeLessThan(0.05);
    }
    const means = [0, 2, 3].map((s) => rankSums[s] / (N * 4));
    expect(Math.max(...means) - Math.min(...means)).toBeLessThan(0.5);
  });

  it("determinism: same seed gives the same deal", () => {
    const deck = createDeck();
    const hands: Record<Seat, Card[]> = {
      0: deck.slice(0, 3),
      1: deck.slice(3, 6),
      2: deck.slice(6, 9),
      3: deck.slice(9, 12),
    };
    const state = stateWithHands(hands);
    const unseen = unseenFor(state, 1);
    const a = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, 99);
    const b = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, 99);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe("phase1 — extractVoidConstraints", () => {
  it("extracts voids from completed tricks and the current trick", () => {
    const log = [{ plays: [
      { playerId: 1 as Seat, card: card("hearts", 2) },
      { playerId: 2 as Seat, card: card("hearts", 8) },
      { playerId: 3 as Seat, card: card("clubs", 2) },
      { playerId: 0 as Seat, card: card("hearts", 9) },
    ] }];
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat, logTricks: log,
      plays: [{ playerId: 1 as Seat, card: card("diamonds", 2) }, { playerId: 2 as Seat, card: card("spades", 3) }],
    });
    const all = extractVoidConstraints(state, true);
    expect(all.voids[3].has("hearts")).toBe(true);
    expect(all.voids[2].has("diamonds")).toBe(true);
    expect(all.malformedTricks).toBe(0);
    const completedOnly = extractVoidConstraints(state, false);
    expect(completedOnly.voids[3].has("hearts")).toBe(true);
    expect(completedOnly.voids[2].has("diamonds")).toBe(false);
  });

  it("skips malformed tricks (out-of-order plays) and counts them", () => {
    const log = [{ plays: [
      { playerId: 1 as Seat, card: card("hearts", 2) },
      { playerId: 3 as Seat, card: card("clubs", 2) },
      { playerId: 2 as Seat, card: card("hearts", 8) },
      { playerId: 0 as Seat, card: card("hearts", 9) },
    ] }];
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat, logTricks: log,
    });
    const { voids, malformedTricks } = extractVoidConstraints(state);
    expect(malformedTricks).toBe(1);
    expect(voids[3].has("hearts")).toBe(false);
  });

  it("does not infer void from a card merely absent from the current hand", () => {
    const state = makeState({
      hands: {
        0: [card("spades", 2)],
        1: [card("hearts", 14), card("hearts", 13)],
        2: [card("clubs", 2)],
        3: [card("diamonds", 2)],
      },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
    });
    const { voids } = extractVoidConstraints(state);
    for (const s of [0, 1, 2, 3] as Seat[]) expect(voids[s].size).toBe(0);
  });
});

describe("phase1 — unified void/knowledge extraction (single shared source)", () => {
  /** حارس ضد أي انقسام مستقبلي: فراغات المعرفة = فراغات المستخرج لنفس السجل. */
  function expectKnowledgeAgreesWithExtractor(state: MatchState, playerId: Seat): void {
    const extracted = extractVoidConstraints(state, true);
    const knowledge = buildAiVisibleKnowledge(state, playerId);
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      expect([...knowledge.voidSuitsBySeat[seat]].sort()).toEqual([...extracted.voids[seat]].sort());
    }
    expect(knowledge.logIssues).toEqual(extracted.issues);
    expect([...(knowledge.duplicateCards ?? [])].sort()).toEqual([...extracted.duplicateCards].sort());
  }

  function validState(): MatchState {
    return makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      logTricks: [{ plays: [
        { playerId: 1 as Seat, card: card("hearts", 2) },
        { playerId: 2 as Seat, card: card("hearts", 8) },
        { playerId: 3 as Seat, card: card("clubs", 2) },
        { playerId: 0 as Seat, card: card("hearts", 9) },
      ] }],
      plays: [
        { playerId: 1 as Seat, card: card("diamonds", 2) },
        { playerId: 2 as Seat, card: card("spades", 3) },
      ],
    });
  }

  it("valid trick: knowledge and extractor agree, voids from both log sources, clean diagnostics", () => {
    const state = validState();
    const all = extractVoidConstraints(state, true);
    expect(all.voids[3].has("hearts")).toBe(true); // from matchLog
    expect(all.voids[2].has("diamonds")).toBe(true); // from the current trick
    expect(all.malformedTricks).toBe(0);
    expect(all.issues).toEqual([]);
    expect(all.duplicateCards).toEqual([]);
    expectKnowledgeAgreesWithExtractor(state, 1);
    // seenCards agree with the shared validator too.
    const validated = validatePlayLog(state, true);
    const seenKeys = (cards: Card[]): string[] => cards.map((c) => `${c.suit}-${c.rank}`).sort();
    expect(seenKeys(buildAiVisibleKnowledge(state, 1).seenCards)).toEqual(seenKeys(validated.seenCards));
  });

  it("wrongly ordered trick: no voids from it in either derivation", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      logTricks: [{ plays: [
        { playerId: 1 as Seat, card: card("hearts", 2) },
        { playerId: 3 as Seat, card: card("clubs", 2) },
        { playerId: 2 as Seat, card: card("hearts", 8) },
        { playerId: 0 as Seat, card: card("hearts", 9) },
      ] }],
    });
    const result = extractVoidConstraints(state);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "wrong-order" && i.trick === 0)).toBe(true);
    expect(result.voids[3].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("repeated seat: no voids, repeated-seat issue", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      logTricks: [{ plays: [
        { playerId: 1 as Seat, card: card("hearts", 2) },
        { playerId: 2 as Seat, card: card("hearts", 8) },
        { playerId: 2 as Seat, card: card("clubs", 2) },
        { playerId: 0 as Seat, card: card("hearts", 9) },
      ] }],
    });
    const result = extractVoidConstraints(state);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "repeated-seat" && i.trick === 0)).toBe(true);
    expect(result.voids[2].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("duplicate card in the log: reported, not hidden; the trick is skipped", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [
        { plays: [
          { playerId: 0 as Seat, card: card("hearts", 14) },
          { playerId: 1 as Seat, card: card("hearts", 2) },
          { playerId: 2 as Seat, card: card("hearts", 3) },
          { playerId: 3 as Seat, card: card("hearts", 4) },
        ] },
        { plays: [
          { playerId: 1 as Seat, card: card("diamonds", 2) },
          { playerId: 2 as Seat, card: card("clubs", 3) },
          { playerId: 3 as Seat, card: card("diamonds", 4) },
          { playerId: 0 as Seat, card: card("hearts", 14) },
        ] },
      ],
    });
    const result = extractVoidConstraints(state);
    expect(result.duplicateCards).toContain("hearts-14");
    expect(result.issues.some((i) => i.kind === "duplicate-card" && i.trick === 1)).toBe(true);
    // Whole-log rule: trick 0 (first occurrence) is barred too — its true
    // appearance is no longer certain — so BOTH tricks count as malformed.
    expect(result.issues.some((i) => i.kind === "duplicate-card" && i.trick === 0)).toBe(true);
    expect(result.malformedTricks).toBe(2);
    // Seat 2 discarded clubs in trick 2 and would be void in diamonds —
    // but trick 2 is skipped because it replays hearts-14.
    expect(result.voids[2].has("diamonds")).toBe(false);
    // Visibility is kept: hearts-14 appears exactly once in seenCards.
    const seen = validatePlayLog(state, true).seenCards.filter((c) => c.suit === "hearts" && c.rank === 14);
    expect(seen).toHaveLength(1);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("current trick: included or excluded by flag; knowledge always includes it", () => {
    const state = validState();
    expect(extractVoidConstraints(state, true).voids[2].has("diamonds")).toBe(true);
    const completedOnly = extractVoidConstraints(state, false);
    expect(completedOnly.voids[2].has("diamonds")).toBe(false);
    expect(completedOnly.voids[3].has("hearts")).toBe(true);
    expect(buildAiVisibleKnowledge(state, 1).voidSuitsBySeat[2]).toContain("diamonds");
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("completed trick: voids come from matchLog alone when the current trick is empty", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      logTricks: [{ plays: [
        { playerId: 1 as Seat, card: card("hearts", 2) },
        { playerId: 2 as Seat, card: card("hearts", 8) },
        { playerId: 3 as Seat, card: card("clubs", 2) },
        { playerId: 0 as Seat, card: card("hearts", 9) },
      ] }],
    });
    const all = extractVoidConstraints(state, true);
    const completedOnly = extractVoidConstraints(state, false);
    expect(all.voids[3].has("hearts")).toBe(true);
    expect(completedOnly.voids[3].has("hearts")).toBe(true);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("not following suit: the basic void inference agrees in both derivations", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [{ plays: [
        { playerId: 0 as Seat, card: card("hearts", 8) },
        { playerId: 1 as Seat, card: card("hearts", 2) },
        { playerId: 2 as Seat, card: card("clubs", 3) },
        { playerId: 3 as Seat, card: card("hearts", 4) },
      ] }],
    });
    expect(extractVoidConstraints(state).voids[2].has("hearts")).toBe(true);
    expect(buildAiVisibleKnowledge(state, 1).voidSuitsBySeat[2]).toContain("hearts");
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("differing log source: a lead-suit conflict in state.trick skips the current trick", () => {
    const base = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      plays: [
        { playerId: 1 as Seat, card: card("hearts", 2) },
        { playerId: 2 as Seat, card: card("spades", 3) },
      ],
    });
    // Declared leadSuit (spades) disagrees with the first card (hearts):
    // the two old derivations would have inferred different voids here.
    const state: MatchState = { ...base, trick: { ...base.trick, leadSuit: "spades" as Suit } };
    const result = extractVoidConstraints(state, true);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "lead-suit-conflict" && i.trick === "current")).toBe(true);
    expect(result.voids[2].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("too many plays: a 5-play trick is malformed even though seats look sequential", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [{ plays: [
        { playerId: 0 as Seat, card: card("hearts", 2) },
        { playerId: 1 as Seat, card: card("hearts", 3) },
        { playerId: 2 as Seat, card: card("hearts", 4) },
        { playerId: 3 as Seat, card: card("hearts", 5) },
        { playerId: 0 as Seat, card: card("clubs", 6) },
      ] }],
    });
    const result = extractVoidConstraints(state);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "too-many-plays" && i.trick === 0)).toBe(true);
    // Without the count bound the old sequential check would pass (0,1,2,3,0)
    // and wrongly infer seat 0 void in hearts.
    expect(result.voids[0].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("too few plays: a completed trick with 2 plays is malformed", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [{ plays: [
        { playerId: 0 as Seat, card: card("hearts", 2) },
        { playerId: 1 as Seat, card: card("clubs", 3) },
      ] }],
    });
    const result = extractVoidConstraints(state);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "too-few-plays" && i.trick === 0)).toBe(true);
    expect(result.voids[1].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("leader mismatch in the current trick: no voids, leader-mismatch issue", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      plays: [
        { playerId: 2 as Seat, card: card("hearts", 2) },
        { playerId: 3 as Seat, card: card("hearts", 3) },
      ],
    });
    const result = extractVoidConstraints(state);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "leader-mismatch" && i.trick === "current")).toBe(true);
    expect(result.voids[3].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("hand/log identity conflict is reported, not hidden by uniqueCards", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("hearts", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [{ plays: [
        { playerId: 0 as Seat, card: card("hearts", 14) },
        { playerId: 1 as Seat, card: card("hearts", 2) },
        { playerId: 2 as Seat, card: card("hearts", 3) },
        { playerId: 3 as Seat, card: card("hearts", 4) },
      ] }],
    });
    const knowledge = buildAiVisibleKnowledge(state, 1);
    expect(knowledge.duplicateCards).toContain("hearts-14");
    expect(knowledge.knownCards.filter((c) => c.suit === "hearts" && c.rank === 14)).toHaveLength(1);
    // The log itself is internally consistent: the extractor reports no log duplicate.
    expect(extractVoidConstraints(state, true).duplicateCards).toEqual([]);
  });

  it("one-play completed trick: visible for boss cards, flagged, no void inferred", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [{ plays: [{ playerId: 0 as Seat, card: card("hearts", 14) }] }],
    });
    const result = extractVoidConstraints(state);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "too-few-plays" && i.trick === 0)).toBe(true);
    for (const s of [0, 1, 2, 3] as Seat[]) expect(result.voids[s].size).toBe(0);
    // Visibility is preserved: hearts-14 is still seen (boss-card logic unaffected).
    expect(buildAiVisibleKnowledge(state, 1).seenCards.some((c) => c.suit === "hearts" && c.rank === 14)).toBe(true);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("shipped extractor and reference extractor agree on every malformed shape above", () => {
    const states: MatchState[] = [
      validState(),
      makeState({
        hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
        trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
        logTricks: [{ plays: [
          { playerId: 1 as Seat, card: card("hearts", 2) },
          { playerId: 3 as Seat, card: card("clubs", 2) },
          { playerId: 2 as Seat, card: card("hearts", 8) },
          { playerId: 0 as Seat, card: card("hearts", 9) },
        ] }],
      }),
      makeState({
        hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
        trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
        logTricks: [{ plays: [
          { playerId: 0 as Seat, card: card("hearts", 2) },
          { playerId: 1 as Seat, card: card("hearts", 3) },
          { playerId: 2 as Seat, card: card("hearts", 4) },
          { playerId: 3 as Seat, card: card("hearts", 5) },
          { playerId: 0 as Seat, card: card("clubs", 6) },
        ] }],
      }),
      makeState({
        hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
        trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
        logTricks: [
          { plays: [
            { playerId: 0 as Seat, card: card("hearts", 14) },
            { playerId: 1 as Seat, card: card("hearts", 2) },
            { playerId: 2 as Seat, card: card("hearts", 3) },
            { playerId: 3 as Seat, card: card("hearts", 4) },
          ] },
          { plays: [
            { playerId: 1 as Seat, card: card("diamonds", 2) },
            { playerId: 2 as Seat, card: card("clubs", 3) },
            { playerId: 3 as Seat, card: card("diamonds", 4) },
            { playerId: 0 as Seat, card: card("hearts", 14) },
          ] },
        ],
      }),
    ];
    for (const state of states) {
      for (const includeCurrent of [true, false]) {
        const shipped = extractVoidConstraints(state, includeCurrent);
        const reference = refExtractVoids(state, includeCurrent);
        for (const seat of [0, 1, 2, 3] as Seat[]) {
          expect([...shipped.voids[seat]].sort()).toEqual([...reference[seat]].sort());
        }
      }
    }
  });

  // --- Phase 1 remaining notes: current-trick metadata is mandatory ---
  // Fixture: current trick led by seat 1 (hearts-2), seat 2 discards spades-3
  // on a hearts lead — seat 2 would be void in hearts if the trick were valid.
  function currentTrickState(): MatchState {
    return makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      plays: [
        { playerId: 1 as Seat, card: card("hearts", 2) },
        { playerId: 2 as Seat, card: card("spades", 3) },
      ],
    });
  }

  it("current trick with plays but leaderId null: missing-leader, no voids", () => {
    const base = currentTrickState();
    const state: MatchState = { ...base, trick: { ...base.trick, leaderId: null as unknown as Seat } };
    const result = extractVoidConstraints(state, true);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "missing-leader" && i.trick === "current")).toBe(true);
    expect(result.voids[2].has("hearts")).toBe(false);
    // Completed-trick-only extraction is unaffected: the log is empty here.
    expect(extractVoidConstraints(state, false).malformedTricks).toBe(0);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("current trick with plays but leadSuit null: missing-lead-suit, no voids", () => {
    const base = currentTrickState();
    const state: MatchState = { ...base, trick: { ...base.trick, leadSuit: null } };
    const result = extractVoidConstraints(state, true);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "missing-lead-suit" && i.trick === "current")).toBe(true);
    expect(result.voids[2].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("current trick with plays but both leaderId and leadSuit null: both issues, one malformed trick", () => {
    const base = currentTrickState();
    const state: MatchState = { ...base, trick: { ...base.trick, leaderId: null as unknown as Seat, leadSuit: null } };
    const result = extractVoidConstraints(state, true);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "missing-leader" && i.trick === "current")).toBe(true);
    expect(result.issues.some((i) => i.kind === "missing-lead-suit" && i.trick === "current")).toBe(true);
    expect(result.voids[2].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("current trick leader present but mismatched: leader-mismatch, no voids", () => {
    const base = currentTrickState();
    const state: MatchState = { ...base, trick: { ...base.trick, leaderId: 0 as Seat } };
    const result = extractVoidConstraints(state, true);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "leader-mismatch" && i.trick === "current")).toBe(true);
    expect(result.voids[2].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("current trick lead suit present but mismatched: lead-suit-conflict, no voids", () => {
    const base = currentTrickState();
    const state: MatchState = { ...base, trick: { ...base.trick, leadSuit: "spades" as Suit } };
    const result = extractVoidConstraints(state, true);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "lead-suit-conflict" && i.trick === "current")).toBe(true);
    expect(result.voids[2].has("hearts")).toBe(false);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  // --- Phase 1 remaining notes: duplication is judged at whole-log level ---
  it("duplicate card inside the same trick: trick skipped, card visible once", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [{ plays: [
        { playerId: 0 as Seat, card: card("hearts", 2) },
        { playerId: 1 as Seat, card: card("hearts", 3) },
        { playerId: 2 as Seat, card: card("clubs", 4) },
        { playerId: 3 as Seat, card: card("hearts", 2) },
      ] }],
    });
    const result = extractVoidConstraints(state);
    expect(result.malformedTricks).toBe(1);
    expect(result.issues.some((i) => i.kind === "duplicate-card" && i.trick === 0)).toBe(true);
    expect(result.duplicateCards).toContain("hearts-2");
    // Seat 2 discarded clubs on a hearts lead — but the trick is skipped.
    expect(result.voids[2].has("hearts")).toBe(false);
    const seen = validatePlayLog(state, true).seenCards.filter((c) => c.suit === "hearts" && c.rank === 2);
    expect(seen).toHaveLength(1);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("duplicate card across two completed tricks: no void survives from EITHER trick", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [
        { plays: [
          { playerId: 0 as Seat, card: card("hearts", 2) },
          { playerId: 1 as Seat, card: card("hearts", 3) },
          { playerId: 2 as Seat, card: card("clubs", 4) },
          { playerId: 3 as Seat, card: card("hearts", 5) },
        ] },
        { plays: [
          { playerId: 1 as Seat, card: card("diamonds", 2) },
          { playerId: 2 as Seat, card: card("diamonds", 3) },
          { playerId: 3 as Seat, card: card("spades", 4) },
          { playerId: 0 as Seat, card: card("hearts", 2) },
        ] },
      ],
    });
    const result = extractVoidConstraints(state);
    // Both tricks contain the duplicated hearts-2: both are barred.
    expect(result.malformedTricks).toBe(2);
    expect(result.issues.some((i) => i.kind === "duplicate-card" && i.trick === 0)).toBe(true);
    expect(result.issues.some((i) => i.kind === "duplicate-card" && i.trick === 1)).toBe(true);
    expect(result.duplicateCards).toContain("hearts-2");
    // Trick 0 would have made seat 2 void in hearts; trick 1 would have
    // made seat 3 void in diamonds — neither inference survives.
    expect(result.voids[2].has("hearts")).toBe(false);
    expect(result.voids[3].has("diamonds")).toBe(false);
    const seen = validatePlayLog(state, true).seenCards.filter((c) => c.suit === "hearts" && c.rank === 2);
    expect(seen).toHaveLength(1);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("card in a completed trick duplicated in the current trick: both tricks barred", () => {
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      logTricks: [{ plays: [
        { playerId: 0 as Seat, card: card("hearts", 2) },
        { playerId: 1 as Seat, card: card("hearts", 3) },
        { playerId: 2 as Seat, card: card("clubs", 4) },
        { playerId: 3 as Seat, card: card("hearts", 5) },
      ] }],
      plays: [
        { playerId: 1 as Seat, card: card("diamonds", 2) },
        { playerId: 2 as Seat, card: card("hearts", 2) },
      ],
    });
    const result = extractVoidConstraints(state, true);
    expect(result.malformedTricks).toBe(2);
    expect(result.issues.some((i) => i.kind === "duplicate-card" && i.trick === 0)).toBe(true);
    expect(result.issues.some((i) => i.kind === "duplicate-card" && i.trick === "current")).toBe(true);
    // Trick 0 would make seat 2 void in hearts; the current trick would
    // make seat 2 void in diamonds — neither survives.
    expect(result.voids[2].has("hearts")).toBe(false);
    expect(result.voids[2].has("diamonds")).toBe(false);
    const seen = validatePlayLog(state, true).seenCards.filter((c) => c.suit === "hearts" && c.rank === 2);
    expect(seen).toHaveLength(1);
    expectKnowledgeAgreesWithExtractor(state, 1);
  });

  it("shipped extractor and reference extractor agree on the new whole-log and metadata shapes", () => {
    const crossDuplicate = makeState({
      hands: { 0: [], 1: [card("spades", 14)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [
        { plays: [
          { playerId: 0 as Seat, card: card("hearts", 2) },
          { playerId: 1 as Seat, card: card("hearts", 3) },
          { playerId: 2 as Seat, card: card("clubs", 4) },
          { playerId: 3 as Seat, card: card("hearts", 5) },
        ] },
        { plays: [
          { playerId: 1 as Seat, card: card("diamonds", 2) },
          { playerId: 2 as Seat, card: card("diamonds", 3) },
          { playerId: 3 as Seat, card: card("spades", 4) },
          { playerId: 0 as Seat, card: card("hearts", 2) },
        ] },
      ],
    });
    const bothNullBase = currentTrickState();
    const bothNull: MatchState = { ...bothNullBase, trick: { ...bothNullBase.trick, leaderId: null as unknown as Seat, leadSuit: null } };
    for (const state of [crossDuplicate, bothNull]) {
      for (const includeCurrent of [true, false]) {
        const shipped = extractVoidConstraints(state, includeCurrent);
        const reference = refExtractVoids(state, includeCurrent);
        for (const seat of [0, 1, 2, 3] as Seat[]) {
          expect([...shipped.voids[seat]].sort()).toEqual([...reference[seat]].sort());
        }
      }
    }
  });
});

describe("phase2 — sampleHands input hardening", () => {
  function threeHandState(): { state: MatchState; hands: Record<Seat, Card[]>; unseen: Card[] } {
    const deck = createDeck();
    const hands: Record<Seat, Card[]> = {
      0: deck.slice(0, 3),
      1: deck.slice(3, 6),
      2: deck.slice(6, 9),
      3: deck.slice(9, 12),
    };
    const log = [{ plays: [0, 1, 2, 3].map((s) => ({ playerId: s as Seat, card: deck[12 + s] })) }];
    const state = makeState({ hands, trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat, logTricks: log });
    return { state, hands, unseen: unseenFor(state, 1) };
  }

  /** Log trick: seat 0 leads hearts-2, seat 1 (AI) discards clubs-3 — AI void in hearts. */
  function aiVoidState(): { state: MatchState; aiHand: Card[]; unseen: Card[]; voids: Record<Seat, Set<Suit>> } {
    const log = [{ plays: [
      { playerId: 0 as Seat, card: card("hearts", 2) },
      { playerId: 1 as Seat, card: card("clubs", 3) },
      { playerId: 2 as Seat, card: card("hearts", 8) },
      { playerId: 3 as Seat, card: card("hearts", 9) },
    ] }];
    const used = new Set(log[0].plays.map((p) => `${p.card.suit}-${p.card.rank}`));
    used.add("hearts-14");
    used.add("hearts-13");
    const rest = createDeck().filter((c) => !used.has(`${c.suit}-${c.rank}`));
    const aiHand = [card("hearts", 14), card("hearts", 13)];
    const state = makeState({
      hands: { 0: rest.slice(0, 3), 1: aiHand, 2: rest.slice(3, 6), 3: rest.slice(6, 9) },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat, logTricks: log,
    });
    const { voids } = extractVoidConstraints(state);
    expect(voids[1].has("hearts")).toBe(true);
    return { state, aiHand, unseen: unseenFor(state, 1), voids };
  }

  it("duplicate inside aiHand: duplicate-card", () => {
    const { state, hands, unseen } = threeHandState();
    const deal = sampleHands(state, 1, [hands[1][0], hands[1][0], hands[1][2]], unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("duplicate-card");
    expect(deal.attempts).toBe(0);
  });

  it("aiHand overlaps unseen: visible-card-conflict", () => {
    const { state, hands, unseen } = threeHandState();
    const deal = sampleHands(state, 1, [hands[1][0], hands[1][1], unseen[0]], unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("visible-card-conflict");
    expect(deal.attempts).toBe(0);
  });

  it("aiHand holds an already-played card: visible-card-conflict", () => {
    const { state, hands, unseen } = threeHandState();
    const logCard = state.matchLog.tricks[0].plays[0].card;
    const deal = sampleHands(state, 1, [hands[1][0], hands[1][1], logCard], unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("visible-card-conflict");
    expect(deal.attempts).toBe(0);
  });

  it("duplicate card inside the played log: duplicate-card", () => {
    const dup = card("hearts", 2);
    const state = makeState({
      hands: { 0: [], 1: [card("spades", 14), card("spades", 13), card("spades", 12)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 0 as Seat,
      logTricks: [
        { plays: [
          { playerId: 0 as Seat, card: dup },
          { playerId: 1 as Seat, card: card("hearts", 3) },
          { playerId: 2 as Seat, card: card("hearts", 4) },
          { playerId: 3 as Seat, card: card("hearts", 5) },
        ] },
        { plays: [
          { playerId: 1 as Seat, card: card("diamonds", 2) },
          { playerId: 2 as Seat, card: card("diamonds", 3) },
          { playerId: 3 as Seat, card: card("diamonds", 4) },
          { playerId: 0 as Seat, card: dup },
        ] },
      ],
    });
    state.players[0].handCount = 3;
    state.players[2].handCount = 3;
    state.players[3].handCount = 3;
    const deal = sampleHands(state, 1, state.players[1].hand, unseenFor(state, 1), NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("duplicate-card");
    expect(deal.attempts).toBe(0);
  });

  it("aiHand shorter than handCount: ai-hand-size-mismatch", () => {
    const { state, hands, unseen } = threeHandState();
    const deal = sampleHands(state, 1, hands[1].slice(0, 2), unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("ai-hand-size-mismatch");
    expect(deal.attempts).toBe(0);
  });

  it("aiHand longer than handCount: ai-hand-size-mismatch", () => {
    const { state, hands, unseen } = threeHandState();
    const deal = sampleHands(state, 1, [...hands[1], unseen[0]], unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("ai-hand-size-mismatch");
    expect(deal.attempts).toBe(0);
  });

  it("aiHand matches handCount but the state hand is longer: ai-hand-size-mismatch", () => {
    const { state, hands, unseen } = threeHandState();
    state.players[1].handCount = 2;
    const deal = sampleHands(state, 1, hands[1].slice(0, 2), unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("ai-hand-size-mismatch");
    expect(deal.attempts).toBe(0);
  });

  it("fractional handCount: invalid-hand-count", () => {
    const { state, hands, unseen } = threeHandState();
    state.players[2].handCount = 2.5;
    const deal = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("invalid-hand-count");
    expect(deal.attempts).toBe(0);
  });

  it("NaN handCount: invalid-hand-count", () => {
    const { state, hands, unseen } = threeHandState();
    state.players[2].handCount = NaN;
    const deal = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("invalid-hand-count");
    expect(deal.attempts).toBe(0);
  });

  it("Infinite handCount: invalid-hand-count", () => {
    const { state, hands, unseen } = threeHandState();
    state.players[2].handCount = Infinity;
    const deal = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("invalid-hand-count");
    expect(deal.attempts).toBe(0);
  });

  it("missing player record: invalid-hand-count", () => {
    const { state, hands, unseen } = threeHandState();
    (state.players as unknown as Record<number, undefined>)[2] = undefined;
    const deal = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("invalid-hand-count");
    expect(deal.attempts).toBe(0);
  });

  it("missing AI player record: ai-hand-size-mismatch", () => {
    const { state, hands, unseen } = threeHandState();
    (state.players as unknown as Record<number, undefined>)[1] = undefined;
    const deal = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("ai-hand-size-mismatch");
    expect(deal.attempts).toBe(0);
  });

  it("voids missing a seat: invalid-voids, no throw", () => {
    const { state, hands, unseen } = threeHandState();
    const badVoids = { 0: new Set<Suit>(), 1: new Set<Suit>(), 2: new Set<Suit>() } as unknown as Record<Seat, Set<Suit>>;
    const deal = sampleHands(state, 1, hands[1], unseen, badVoids, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("invalid-voids");
    expect(deal.attempts).toBe(0);
  });

  it("voids null or a non-Set entry: invalid-voids", () => {
    const { state, hands, unseen } = threeHandState();
    expect(sampleHands(state, 1, hands[1], unseen, null as unknown as Record<Seat, Set<Suit>>, 1).reason).toBe("invalid-voids");
    const arrayVoids = { 0: new Set<Suit>(), 1: new Set<Suit>(), 2: [] as unknown as Set<Suit>, 3: new Set<Suit>() };
    expect(sampleHands(state, 1, hands[1], unseen, arrayVoids, 1).reason).toBe("invalid-voids");
  });

  it("unseen not an array: invalid-input", () => {
    const { state, hands } = threeHandState();
    expect(sampleHands(state, 1, hands[1], null as unknown as Card[], NO_VOIDS, 1).reason).toBe("invalid-input");
  });

  it("aiHand contradicts the AI's own void: void-conflict", () => {
    const { state, aiHand, unseen, voids } = aiVoidState();
    const deal = sampleHands(state, 1, aiHand, unseen, voids, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("void-conflict");
    expect(deal.attempts).toBe(0);
  });

  it("empty unseen no longer bypasses validation: duplicate aiHand rejected", () => {
    // Seat 1 holds 2 cards (handCount 2) and nothing is owed to the other
    // seats, so the old code returned success here without any validation.
    const state = makeState({
      hands: { 0: [], 1: [card("hearts", 14), card("hearts", 13)], 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
    });
    const dupAiHand = [card("hearts", 14), card("hearts", 14)];
    const deal = sampleHands(state, 1, dupAiHand, [], NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("duplicate-card");
    expect(deal.attempts).toBe(0);
  });

  it("shortage no longer masks a duplicate: duplicate-card wins", () => {
    const { state, hands, unseen } = threeHandState();
    const shortDup = [...unseen.slice(0, 5), unseen[0]];
    const deal = sampleHands(state, 1, hands[1], shortDup, NO_VOIDS, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("duplicate-card");
    expect(deal.attempts).toBe(0);
  });

  it("Hall-type impossible state: no-legal-deal with zero attempts", () => {
    // Seats 0 and 2 each need 2 cards but are void in clubs+diamonds; only
    // 3 hearts exist in unseen, so seats 0+2 need 4 hearts — impossible.
    // Both old feasibility checks passed this state; Hall's condition on
    // the subset {0, 2} proves it impossible without a single shuffle.
    const aiHand = [card("spades", 14), card("spades", 13)];
    const state = makeState({
      hands: { 0: [], 1: aiHand, 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
    });
    state.players[0].handCount = 2;
    state.players[2].handCount = 2;
    state.players[3].handCount = 0;
    const unseen = [
      card("hearts", 14), card("hearts", 13), card("hearts", 12),
      card("clubs", 14), card("diamonds", 14),
    ];
    const voids: Record<Seat, Set<Suit>> = {
      0: new Set(["clubs", "diamonds"]),
      1: new Set(),
      2: new Set(["clubs", "diamonds"]),
      3: new Set(),
    };
    const deal = sampleHands(state, 1, aiHand, unseen, voids, 1);
    expect(deal.hands).toBeNull();
    expect(deal.reason).toBe("no-legal-deal");
    expect(deal.attempts).toBe(0);
  });

  it("accepted deals are jointly legal over 200 seeds", () => {
    const deck = createDeck();
    const log = [{ plays: [
      { playerId: 1 as Seat, card: card("hearts", 2) },
      { playerId: 2 as Seat, card: card("hearts", 8) },
      { playerId: 3 as Seat, card: card("hearts", 9) },
      { playerId: 0 as Seat, card: card("clubs", 2) },
    ] }];
    const used = new Set(log[0].plays.map((p) => p.card.id));
    const rest = deck.filter((c) => !used.has(c.id));
    const hands: Record<Seat, Card[]> = {
      0: rest.slice(0, 4),
      1: rest.slice(4, 8),
      2: rest.slice(8, 12),
      3: rest.slice(12, 16),
    };
    const state = makeState({ hands, trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat, logTricks: log });
    const { voids } = extractVoidConstraints(state);
    expect(voids[0].has("hearts")).toBe(true);
    const unseen = unseenFor(state, 1);
    const playedKeys = new Set(log[0].plays.map((p) => `${p.card.suit}-${p.card.rank}`));
    const aiKeys = new Set(hands[1].map((c) => `${c.suit}-${c.rank}`));
    let accepted = 0;
    for (let seed = 0; seed < 200; seed += 1) {
      const deal = sampleHands(state, 1, hands[1], unseen, voids, seed);
      if (deal.hands === null) continue;
      accepted += 1;
      const h = deal.hands.hands;
      expect(h[0].length).toBe(4);
      expect(h[2].length).toBe(4);
      expect(h[3].length).toBe(4);
      expect(h[1]).toEqual(hands[1]);
      expect(h[0].some((c) => c.suit === "hearts")).toBe(false);
      const all = [...h[0], ...h[2], ...h[3], ...h[1]];
      const keys = all.map((c) => `${c.suit}-${c.rank}`);
      expect(new Set(keys).size).toBe(keys.length);
      expect(all.some((c) => playedKeys.has(`${c.suit}-${c.rank}`))).toBe(false);
      expect([...h[0], ...h[2], ...h[3]].some((c) => aiKeys.has(`${c.suit}-${c.rank}`))).toBe(false);
    }
    expect(accepted).toBeGreaterThan(100);
    console.log(`[phase2] jointly-legal deals accepted ${accepted}/200`);
  });

  it("surplus cards are left out, not an error — even a universally void suit", () => {
    const { state, hands, unseen } = threeHandState();
    // Every other seat is void in hearts; the extra hearts card can never be
    // dealt, so it must be left out via the surplus — dealing still succeeds.
    // (The extra card is built from the unknown non-hearts cards plus one
    // hearts card that is unknown but absent from the chosen twelve, so the
    // unseen pool itself stays duplicate-free.)
    const voids: Record<Seat, Set<Suit>> = {
      0: new Set(["hearts"]),
      1: new Set(),
      2: new Set(["hearts"]),
      3: new Set(["hearts"]),
    };
    const nonHeartsUnknown = unseen.filter((c) => c.suit !== "hearts");
    const twelve = nonHeartsUnknown.slice(0, 12);
    expect(twelve).toHaveLength(12);
    const extra = card("hearts", 14);
    expect(unseen.some((c) => c.suit === "hearts" && c.rank === 14)).toBe(true);
    expect(twelve.some((c) => c.suit === "hearts" && c.rank === 14)).toBe(false);
    const pool = [...twelve, extra];
    let accepted = 0;
    for (let seed = 0; seed < 50; seed += 1) {
      const deal = sampleHands(state, 1, hands[1], pool, voids, seed);
      expect(deal.hands).not.toBeNull();
      accepted += 1;
      const h = deal.hands!.hands;
      expect(h[0].length).toBe(3);
      expect(h[2].length).toBe(3);
      expect(h[3].length).toBe(3);
      expect([...h[0], ...h[2], ...h[3]].some((c) => c.suit === "hearts" && c.rank === 14)).toBe(false);
    }
    expect(accepted).toBe(50);
  });

  it("shipped and reference sampleHands agree on every state and seed", () => {
    const deck = createDeck();
    const states: Array<{ state: MatchState; aiHand: Card[]; unseen: Card[]; voids: Record<Seat, Set<Suit>> }> = [];
    // Consistent state with a log and voids.
    const log = [{ plays: [
      { playerId: 1 as Seat, card: card("hearts", 2) },
      { playerId: 2 as Seat, card: card("hearts", 8) },
      { playerId: 3 as Seat, card: card("hearts", 9) },
      { playerId: 0 as Seat, card: card("clubs", 2) },
    ] }];
    const used = new Set(log[0].plays.map((p) => p.card.id));
    const rest = deck.filter((c) => !used.has(c.id));
    const voidHands: Record<Seat, Card[]> = {
      0: rest.slice(0, 4), 1: rest.slice(4, 8), 2: rest.slice(8, 12), 3: rest.slice(12, 16),
    };
    const voidState = makeState({ hands: voidHands, trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat, logTricks: log });
    states.push({
      state: voidState, aiHand: voidHands[1], unseen: unseenFor(voidState, 1),
      voids: extractVoidConstraints(voidState).voids,
    });
    // Subset dealing (surplus unseen).
    const { state: sub, hands: subHands, unseen: subUnseen } = threeHandState();
    states.push({ state: sub, aiHand: subHands[1], unseen: subUnseen, voids: NO_VOIDS });
    // Corrupt inputs: duplicate aiHand, void conflict, fractional handCount.
    const dup = threeHandState();
    states.push({
      state: dup.state, aiHand: [dup.hands[1][0], dup.hands[1][0], dup.hands[1][2]],
      unseen: dup.unseen, voids: NO_VOIDS,
    });
    const vc = aiVoidState();
    states.push({ state: vc.state, aiHand: vc.aiHand, unseen: vc.unseen, voids: vc.voids });
    const frac = threeHandState();
    frac.state.players[2].handCount = 2.5;
    states.push({ state: frac.state, aiHand: frac.hands[1], unseen: frac.unseen, voids: NO_VOIDS });
    // Hall violator.
    const hallAi = [card("spades", 14), card("spades", 13)];
    const hallState = makeState({
      hands: { 0: [], 1: hallAi, 2: [], 3: [] },
      trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
    });
    hallState.players[0].handCount = 2;
    hallState.players[2].handCount = 2;
    hallState.players[3].handCount = 0;
    states.push({
      state: hallState, aiHand: hallAi,
      unseen: [card("hearts", 14), card("hearts", 13), card("hearts", 12), card("clubs", 14), card("diamonds", 14)],
      voids: { 0: new Set(["clubs", "diamonds"]), 1: new Set(), 2: new Set(["clubs", "diamonds"]), 3: new Set() },
    });
    for (const { state, aiHand, unseen, voids } of states) {
      for (let seed = 0; seed < 30; seed += 1) {
        const shipped = sampleHands(state, 1, aiHand, unseen, voids, seed);
        const reference = sampleHandsReference(state, 1, aiHand, unseen, voids, seed);
        expect(JSON.stringify(shipped)).toBe(JSON.stringify(reference));
      }
    }
  });

  it("player names do not affect results", () => {
    const { state, hands, unseen } = threeHandState();
    const renamed: MatchState = {
      ...state,
      players: state.players.map((p, i) => ({ ...p, name: ["alice", "bob", "carol", "dave"][i] })),
    };
    for (let seed = 0; seed < 20; seed += 1) {
      const a = sampleHands(state, 1, hands[1], unseen, NO_VOIDS, seed);
      const b = sampleHands(renamed, 1, hands[1], unseen, NO_VOIDS, seed);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it("seat relabelling: same achievable deal set", () => {
    // 4 cards into 1+3+0, seat 0 void in hearts. Relabel by swapping seats
    // 0 and 2 (sizes and voids move with the seats). Per-seed deals differ
    // by design (slices follow seat order), but the SET of achievable deals
    // — relabelled back — must be identical, or the labelling would bias
    // which deals can ever appear.
    const four = [card("spades", 14), card("spades", 13), card("hearts", 14), card("hearts", 13)];
    const aiHand = [card("clubs", 14), card("clubs", 13)];
    const build = (swap: boolean): { state: MatchState; voids: Record<Seat, Set<Suit>> } => {
      const state = makeState({
        hands: { 0: [], 1: aiHand, 2: [], 3: [] },
        trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      });
      state.players[0].handCount = swap ? 3 : 1;
      state.players[2].handCount = swap ? 1 : 3;
      state.players[3].handCount = 0;
      const voids: Record<Seat, Set<Suit>> = {
        0: new Set(swap ? [] : ["hearts"]),
        1: new Set(),
        2: new Set(swap ? ["hearts"] : []),
        3: new Set(),
      };
      return { state, voids };
    };
    const collect = (swap: boolean): Set<string> => {
      const { state, voids } = build(swap);
      const deals = new Set<string>();
      for (let seed = 0; seed < 2000; seed += 1) {
        const deal = sampleHands(state, 1, aiHand, four, voids, seed);
        if (deal.hands === null) continue;
        const h = deal.hands.hands;
        // Relabel back to the original labelling before comparing.
        const back: Record<Seat, Card[]> = swap
          ? { 0: h[2], 1: h[1], 2: h[0], 3: h[3] }
          : { 0: h[0], 1: h[1], 2: h[2], 3: h[3] };
        deals.add(JSON.stringify([0, 2, 3].map((s) => back[s as Seat].map((c) => c.id).sort())));
      }
      return deals;
    };
    const original = collect(false);
    const relabelled = collect(true);
    expect(relabelled).toEqual(original);
    // Sanity: the set is non-trivial (more than one achievable deal).
    expect(original.size).toBeGreaterThan(1);
    console.log(`[phase2] achievable deals under relabelling: ${original.size} in both labellings`);
  });

  it("Hall exactness: no-legal-deal iff no legal deal exists (brute force, 200 random cases)", () => {
    /** Exhaustive check: is there ANY assignment of unseen to the other seats respecting voids? */
    function legalDealExists(
      unseen: Card[],
      sizes: Record<Seat, number>,
      voids: Record<Seat, Set<Suit>>,
      aiSeat: Seat,
    ): boolean {
      const others = ([0, 1, 2, 3] as Seat[]).filter((s) => s !== aiSeat);
      const assign = (seatIndex: number, remaining: Card[]): boolean => {
        if (seatIndex === others.length) return true;
        const seat = others[seatIndex];
        const need = sizes[seat];
        const choose = (start: number, chosen: Card[]): boolean => {
          if (chosen.length === need) {
            if (chosen.some((c) => voids[seat].has(c.suit))) return false;
            const chosenSet = new Set(chosen);
            return assign(seatIndex + 1, remaining.filter((c) => !chosenSet.has(c)));
          }
          for (let i = start; i < remaining.length; i += 1) {
            chosen.push(remaining[i]);
            if (choose(i + 1, chosen)) return true;
            chosen.pop();
          }
          return false;
        };
        return choose(0, []);
      };
      return assign(0, [...unseen]);
    }

    const pool = [
      card("spades", 14), card("spades", 13), card("spades", 12),
      card("hearts", 14), card("hearts", 13),
      card("clubs", 14), card("clubs", 13),
      card("diamonds", 14),
    ];
    const aiHand = [card("clubs", 12), card("diamonds", 13)];
    const rng = mulberry32(20261230);
    const suits: Suit[] = ["spades", "hearts", "clubs", "diamonds"];
    let buckets = { feasible: 0, impossible: 0, shortage: 0 };
    for (let trial = 0; trial < 200; trial += 1) {
      const sizes: Record<Seat, number> = {
        0: Math.floor(rng() * 4),
        1: 2,
        2: Math.floor(rng() * 4),
        3: Math.floor(rng() * 4),
      };
      const voids: Record<Seat, Set<Suit>> = { 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() };
      for (const seat of [0, 2, 3] as Seat[]) {
        for (const suit of suits) if (rng() < 0.3) voids[seat].add(suit);
      }
      const shuffledPool = [...pool].sort(() => rng() - 0.5);
      const unseen = shuffledPool.slice(0, 5 + Math.floor(rng() * 4));
      const state = makeState({
        hands: { 0: [], 1: aiHand, 2: [], 3: [] },
        trump: "spades", bidder: 1 as Seat, bid: 8, leader: 1 as Seat,
      });
      state.players[0].handCount = sizes[0];
      state.players[2].handCount = sizes[2];
      state.players[3].handCount = sizes[3];
      const othersTotal = sizes[0] + sizes[2] + sizes[3];
      const deal = sampleHands(state, 1, aiHand, unseen, voids, trial);
      if (unseen.length < othersTotal) {
        expect(deal.reason).toBe("hand-count-mismatch");
        buckets.shortage += 1;
        continue;
      }
      const exists = legalDealExists(unseen, sizes, voids, 1);
      if (!exists) {
        expect(deal.reason).toBe("no-legal-deal");
        expect(deal.attempts).toBe(0);
        buckets.impossible += 1;
      } else {
        // A legal deal exists: no-legal-deal must never be claimed for it.
        expect(deal.reason).not.toBe("no-legal-deal");
        buckets.feasible += 1;
      }
    }
    console.log(`[phase2] Hall property buckets: ${JSON.stringify(buckets)}`);
    expect(buckets.impossible).toBeGreaterThan(0);
    expect(buckets.feasible).toBeGreaterThan(0);
  });
});
