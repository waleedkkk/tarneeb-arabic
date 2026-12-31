// B-6 — final tests and integration (T5, T6, G6 behavior pin, guard<->B pin,
// ultra-tight diagnostic pins, seeded reproducibility batteries).
// No production change in this phase: these tests pin the shipped behavior of the
// whole B-1–B-5 branch and prove the seeded batteries reproduce byte-identically.
import { describe, expect, it } from "vitest";
import { solveEndgame } from "../lib/tarneeb/ai-endgame";
import { chooseAiCard } from "../lib/tarneeb/ai";
import {
  buildAiVisibleKnowledge,
  countShownVoids,
  extractVoidConstraints,
  getPartnerDiscardSignals,
  validatePlayLog,
} from "../lib/tarneeb/ai-knowledge";
import { buildPartnerBeliefs, scorePartnerCardInterest } from "../lib/tarneeb/ai-planning";
import { genEndgameState, randomDealState } from "./batch1-helpers";
import { legalCards, teamOf } from "../lib/tarneeb/engine";
import type { MatchState, Seat, Suit } from "../lib/tarneeb/types";

const AI_OPTS = { recordMetrics: false, recordDecision: false } as const;

function cloneState(state: MatchState): MatchState {
  return JSON.parse(JSON.stringify(state)) as MatchState;
}

/** T5 control: flip the partner's low-X discard (rank <= 4) in the log into an
 * encourage (rank >= 10) by swapping it with a high-X card from an opponent's
 * hand. Preserves the 52-partition, the trick structure, the AI hand, the trick
 * winners and every confirmed void; the ONLY AI-visible change is the signal. */
function flipPartnerSignalToEncourage(state: MatchState, x: Suit): MatchState | null {
  const partner = 3 as Seat;
  const control = cloneState(state);
  for (let t = 0; t < control.matchLog.tricks.length; t += 1) {
    const entry = control.matchLog.tricks[t];
    const pi = entry.plays.findIndex((p) => p.playerId === partner && p.card.suit === x && p.card.rank <= 4);
    if (pi < 0) continue;
    const lowCard = entry.plays[pi].card;
    for (const seat of [0, 2] as Seat[]) {
      const hand = control.players[seat].hand;
      const hi = hand.findIndex((c) => c.suit === x && c.rank >= 10);
      if (hi < 0) continue;
      entry.plays[pi].card = { ...hand[hi] };
      hand[hi] = { ...lowCard };
      return control;
    }
    return null;
  }
  return null;
}

describe("b6 — T5 knowledge-vs-planning void conflict", () => {
  // randomDealState(20023, 8, 1): trump clubs, bidder seat 2, AI (seat 1) leads a
  // fresh trick with hand {hearts-11, diamonds-11, spades-7, hearts-10, hearts-8}.
  // The partner (seat 3) discarded a low spade -> "avoid" spades, but NO seat has
  // a confirmed void in spades. Model pinned (see the report §4): the COUNT+SIGNAL
  // model is operative; `probabilityOfVoid` (0.35 here) is write-only in the lead
  // decision — zero production readers (verified by grep) — and never moves the
  // pick: main (belief 0.35) does NOT lead spades; control (belief 0.08) DOES.
  it("T5: avoid suit with no confirmed void — pick tracks the signal, not the 0.35 belief", () => {
    const state = randomDealState(20023, 8, 1);
    const x: Suit = "spades";
    const knowledge = buildAiVisibleKnowledge(state, 1);
    const signals = getPartnerDiscardSignals(state, 1);

    // (a) The two models' values on this state.
    expect(signals.bySuit[x]).toBe("avoid");
    expect(signals.avoid).toContain(x);
    const beliefX = buildPartnerBeliefs(state, 1).find((b) => b.suit === x)!;
    expect(beliefX.probabilityOfVoid).toBe(0.35);
    expect(countShownVoids(knowledge, teamOf(1), x)).toBe(0);
    expect(knowledge.voidSuitsBySeat[3]).not.toContain(x);
    // The plan-score void term reads the OPPONENT count: also 0 for spades.
    expect(countShownVoids(knowledge, teamOf(1) === 0 ? 1 : 0, x)).toBe(0);

    // (b) The decision's void-sensitive terms use the count model only.
    const spades7 = state.players[1].hand.find((c) => c.suit === x)!;
    const interest = scorePartnerCardInterest(state, 1, spades7);
    expect(interest.followsSignal).toBe(false);
    expect(interest.deliversLead).toBe(false);

    // (c) The pick avoids spades on the main state...
    const pick = chooseAiCard(state, 1, "خبير", "متوازن", undefined, AI_OPTS);
    expect(pick.suit).toBe("hearts");
    expect(pick.rank).toBe(11);

    // (d) ...and flips TO spades when only the signal flips to encourage.
    const control = flipPartnerSignalToEncourage(state, x);
    expect(control).not.toBeNull();
    expect(getPartnerDiscardSignals(control!, 1).bySuit[x]).toBe("encourage");
    expect(buildPartnerBeliefs(control!, 1).find((b) => b.suit === x)!.probabilityOfVoid).toBe(0.08);
    // Counts identical across main/control — only the signal changed.
    const controlKnowledge = buildAiVisibleKnowledge(control!, 1);
    expect(countShownVoids(controlKnowledge, teamOf(1), x)).toBe(0);
    expect(countShownVoids(controlKnowledge, teamOf(1) === 0 ? 1 : 0, x)).toBe(0);
    expect(control!.players[1].hand.map((c) => c.id).sort()).toEqual(state.players[1].hand.map((c) => c.id).sort());
    expect(scorePartnerCardInterest(control!, 1, spades7).followsSignal).toBe(true);
    const controlPick = chooseAiCard(control!, 1, "خبير", "متوازن", undefined, AI_OPTS);
    expect(controlPick.suit).toBe("spades");
    expect(controlPick.rank).toBe(7);
  });
});

describe("b6 — T6 dense-void timing (seed 15)", () => {
  // randomDealState(15, 9, 1): 6 voids, 9 tricks played — the audit's dense state
  // (probe 3: median 5.11 ms, max 20.80 ms; Phase 6 re-timed median 4.4–6.2 ms).
  // Budget < 200 ms is 10x the observed max — a pin, not a benchmark.
  it("T6: solveEndgame on the 6-void state is fast and samples", () => {
    const state = randomDealState(15, 9, 1);
    const voids = extractVoidConstraints(state, false).voids;
    const totalVoids = ([0, 1, 2, 3] as Seat[]).reduce((n: number, s: Seat) => n + voids[s].size, 0);
    expect(totalVoids).toBe(6);
    const times: number[] = [];
    let pick: ReturnType<typeof solveEndgame> = null;
    for (let i = 0; i < 3; i += 1) {
      const t0 = performance.now();
      pick = solveEndgame(state, 1, "خبير");
      times.push(performance.now() - t0);
    }
    expect(pick).not.toBeNull();
    const median = [...times].sort((a, b) => a - b)[1];
    expect(median).toBeLessThan(200);
    expect(pick!.diagnostics!.dealAttempts).toBeGreaterThan(0);
    expect(pick!.diagnostics!.dealsAccepted).toBeGreaterThan(0);
  });
});

describe("b6 — G6 malformed-log behavior (documents current behavior; G6 open)", () => {
  // randomDealState(20023, 8, 1), trick 6 (lead clubs): duplicating a card in it
  // bars exactly that trick from void inference — seat 2 loses its clubs void —
  // and the decision still returns a legal card. This pins the CURRENT behavior
  // (malformed tricks barred from inference, decision unaffected); whether a
  // malformed log SHOULD affect a decision is Damon's open G6 call, not decided here.
  it("G6: duplicate-card log bars the trick from inference; decision stays legal", () => {
    const clean = randomDealState(20023, 8, 1);
    const cleanVoids = extractVoidConstraints(clean, false).voids;
    expect([...cleanVoids[2]]).toContain("clubs");
    const mutated = cloneState(clean);
    const trick = mutated.matchLog.tricks[6];
    trick.plays[3].card = { ...trick.plays[0].card };
    const validation = validatePlayLog(mutated);
    expect(validation.malformedTricks).toBe(1);
    expect(validation.issues.map((i) => i.kind)).toContain("duplicate-card");
    expect(validation.duplicateCards.length).toBe(1);
    const mutatedVoids = extractVoidConstraints(mutated, false).voids;
    expect([...mutatedVoids[2]]).not.toContain("clubs");
    expect([...mutatedVoids[2]].sort()).toEqual([...cleanVoids[2]].filter((s) => s !== "clubs").sort());
    expect([...mutatedVoids[3]].sort()).toEqual([...cleanVoids[3]].sort());
    const pick = chooseAiCard(mutated, 1, "خبير", "متوازن", undefined, AI_OPTS);
    const legal = legalCards(mutated.players[1].hand, mutated.trick);
    expect(legal.some((c) => c.id === pick.id)).toBe(true);
  });
});

describe("b6 — guard<->variant-B interaction (seed 1174)", () => {
  // genEndgameState(1174, 1, 2): trump clubs, fresh trick, both opponents void in
  // trump (seat 0 voids spades+clubs, seat 2 voids clubs) — the guard fires and
  // zeroes the 4-point penalty gap, turning the state into a tie that variant B
  // breaks toward the encouraged spades-11 (was hearts-0 / spades-4 pre-guard).
  it("1174: guard fires, B breaks the tie toward encouraged spades-11", () => {
    const found = genEndgameState(1174, 1, 2);
    expect(found).not.toBeNull();
    const { state } = found!;
    const penaltyVoids = extractVoidConstraints(state, false).voids;
    expect([...penaltyVoids[0]].sort()).toEqual(["clubs", "spades"]);
    expect([...penaltyVoids[2]]).toEqual(["clubs"]);
    expect(getPartnerDiscardSignals(state, 1).bySuit.spades).toBe("encourage");
    const pick = solveEndgame(state, 1, "خبير");
    expect(pick).not.toBeNull();
    expect(pick!.card.suit).toBe("spades");
    expect(pick!.card.rank).toBe(11);
    expect(pick!.expectedTricksDiff).toBeCloseTo(2.175, 9);
  });
});

describe("b6 — ultra-tight diagnostic pins (Phase 6 values, shipped solveEndgame)", () => {
  it("1007 / 1018 / 10208 / 11000 reproduce Phase 6 exactly", () => {
    const cases: { seed: number; maxHand: 3 | 4; requested: number; accepted: number; rejected: number; attempts: number; minValid: number }[] = [
      { seed: 1007, maxHand: 3, requested: 60, accepted: 54, rejected: 6, attempts: 17619, minValid: 18 },
      { seed: 1018, maxHand: 3, requested: 60, accepted: 60, rejected: 0, attempts: 10761, minValid: 20 },
      { seed: 10208, maxHand: 4, requested: 60, accepted: 30, rejected: 30, attempts: 48573, minValid: 10 },
      { seed: 11000, maxHand: 4, requested: 64, accepted: 32, rejected: 32, attempts: 43640, minValid: 8 },
    ];
    for (const c of cases) {
      const found = genEndgameState(c.seed, 1, c.maxHand);
      expect(found).not.toBeNull();
      const pick = solveEndgame(found!.state, 1, "خبير");
      expect(pick).not.toBeNull();
      const d = pick!.diagnostics!;
      expect(d.samplesRequested).toBe(c.requested);
      expect(d.dealsAccepted).toBe(c.accepted);
      expect(d.samplesRejected).toBe(c.rejected);
      expect(d.dealAttempts).toBe(c.attempts);
      expect(d.minValidSamples).toBe(c.minValid);
    }
  });
});

describe("b6 — seeded reproducibility batteries (fresh seeds >= 20000)", () => {
  function runSolverBattery(): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    for (let seed = 20000; seed < 20200; seed += 1) {
      const found = genEndgameState(seed, 1, 3);
      if (!found) continue;
      const pick = solveEndgame(found.state, 1, "خبير");
      if (pick === null) {
        // Null only for a documented reason: here, <= 1 playable card.
        expect(legalCards(found.state.players[1].hand, found.state.trick).length).toBeLessThanOrEqual(1);
        out.push({ seed, pick: null, handSize: found.state.players[1].hand.length });
        continue;
      }
      const legal = legalCards(found.state.players[1].hand, found.state.trick);
      expect(legal.some((c) => c.id === pick.card.id)).toBe(true);
      expect(Number.isNaN(pick.expectedTricksDiff)).toBe(false);
      out.push({ seed, card: `${pick.card.suit}-${pick.card.rank}`, diff: pick.expectedTricksDiff, diagnostics: pick.diagnostics ?? null });
    }
    return out;
  }

  function runLeadBattery(): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    for (let seed = 20000; seed < 20200; seed += 1) {
      for (const tricksPlayed of [0, 2, 4, 6, 8]) {
        const state = randomDealState(seed, tricksPlayed, 1);
        const pick = chooseAiCard(state, 1, "خبير", "متوازن", undefined, AI_OPTS);
        const legal = legalCards(state.players[1].hand, state.trick);
        expect(legal.some((c) => c.id === pick.id)).toBe(true);
        out.push({ seed, tricksPlayed, card: `${pick.suit}-${pick.rank}` });
      }
    }
    return out;
  }

  function runRestrictedBattery(): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    for (let seed = 20000; seed < 20400; seed += 1) {
      const found = genEndgameState(seed, 1, 2);
      if (!found) continue;
      const pick = solveEndgame(found.state, 1, "خبير");
      if (pick === null) {
        expect(legalCards(found.state.players[1].hand, found.state.trick).length).toBeLessThanOrEqual(1);
        out.push({ seed, pick: null, handSize: found.state.players[1].hand.length });
        continue;
      }
      const legal = legalCards(found.state.players[1].hand, found.state.trick);
      expect(legal.some((c) => c.id === pick.card.id)).toBe(true);
      expect(Number.isNaN(pick.expectedTricksDiff)).toBe(false);
      out.push({ seed, card: `${pick.card.suit}-${pick.card.rank}`, diff: pick.expectedTricksDiff, diagnostics: pick.diagnostics ?? null });
    }
    return out;
  }

  it("solver battery (seeds 20000-20199, maxHand 3) reproduces byte-identically", () => {
    const run1 = runSolverBattery();
    const run2 = runSolverBattery();
    expect(run1.length).toBeGreaterThan(0);
    expect(JSON.stringify(run2)).toBe(JSON.stringify(run1));
  });

  it("lead battery (seeds 20000-20199 x tricksPlayed) reproduces byte-identically", () => {
    const run1 = runLeadBattery();
    const run2 = runLeadBattery();
    expect(run1.length).toBe(1000);
    expect(JSON.stringify(run2)).toBe(JSON.stringify(run1));
  });

  it("restricted battery (seeds 20000-20399, maxHand 2) reproduces byte-identically", () => {
    const run1 = runRestrictedBattery();
    const run2 = runRestrictedBattery();
    expect(run1.length).toBeGreaterThan(0);
    expect(JSON.stringify(run2)).toBe(JSON.stringify(run1));
  });
});
