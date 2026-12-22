import { describe, expect, it } from "vitest";
import {
  CHALLENGES,
  getChallenge,
  pickDaily,
  pickWeekly,
  progressDelta,
} from "../lib/tarneeb/progression/challenges";
import type { MatchEvent, RoundEvent } from "../lib/tarneeb/progression/types";

function makeRound(overrides: Partial<RoundEvent> = {}): RoundEvent {
  return {
    key: "r1",
    bid: 8,
    bidderTeam: 0,
    madeContract: true,
    tricksTeam0: 8,
    trump: "spades",
    mode: "solo",
    aiLevel: "متوازن",
    at: 1_700_000_000_000,
    ...overrides,
  };
}

function makeMatch(overrides: Partial<MatchEvent> = {}): MatchEvent {
  return {
    matchId: "m1",
    won: true,
    mode: "solo",
    aiLevel: "متوازن",
    at: 1_700_000_000_000,
    ...overrides,
  };
}

describe("progression challenges catalog and selection", () => {
  it("contains 20 unique challenges with positive XP", () => {
    expect(CHALLENGES).toHaveLength(20);
    const ids = new Set(CHALLENGES.map((c) => c.id));
    expect(ids.size).toBe(CHALLENGES.length);
    for (const c of CHALLENGES) {
      expect(c.xp).toBeGreaterThan(0);
      expect(c.target).toBeGreaterThan(0);
      expect(getChallenge(c.id)).toEqual(c);
    }
    expect(getChallenge("unknown-id")).toBeUndefined();
  });

  it("picks deterministic daily [easy, easy, medium] without duplicates", () => {
    const first = pickDaily("2026-12-22");
    const second = pickDaily("2026-12-22");
    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
    expect(new Set(first).size).toBe(3);
    expect(getChallenge(first[0])?.tier).toBe("easy");
    expect(getChallenge(first[1])?.tier).toBe("easy");
    expect(getChallenge(first[2])?.tier).toBe("medium");
  });

  it("spreads daily picks across at least 6 distinct easy challenges over 60 days", () => {
    const easySeen = new Set<string>();
    const start = new Date(2026, 0, 1);
    for (let i = 0; i < 60; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const picked = pickDaily(key);
      expect(picked).toHaveLength(3);
      expect(new Set(picked).size).toBe(3);
      expect(getChallenge(picked[0])?.tier).toBe("easy");
      expect(getChallenge(picked[1])?.tier).toBe("easy");
      expect(getChallenge(picked[2])?.tier).toBe("medium");
      easySeen.add(picked[0]);
      easySeen.add(picked[1]);
    }
    expect(easySeen.size).toBeGreaterThanOrEqual(6);
  });

  it("picks a deterministic weekly challenge from weekly tier", () => {
    const first = pickWeekly("W-2026-12-19");
    const second = pickWeekly("W-2026-12-19");
    expect(first).toBe(second);
    expect(getChallenge(first)?.tier).toBe("weekly");
  });

  it("computes progress deltas accurately for round and match metrics", () => {
    expect(progressDelta({ type: "rounds" }, makeRound())).toBe(1);
    expect(progressDelta({ type: "rounds" }, makeMatch())).toBe(0);

    expect(progressDelta({ type: "contractsMade" }, makeRound({ bidderTeam: 0, madeContract: true }))).toBe(1);
    expect(progressDelta({ type: "contractsMade" }, makeRound({ bidderTeam: 1, madeContract: true }))).toBe(0);
    expect(progressDelta({ type: "contractsMade" }, makeRound({ bidderTeam: 0, madeContract: false }))).toBe(0);

    expect(progressDelta({ type: "breaks" }, makeRound({ bidderTeam: 1, madeContract: false }))).toBe(1);
    expect(progressDelta({ type: "breaks" }, makeRound({ bidderTeam: 0, madeContract: false }))).toBe(0);

    expect(progressDelta({ type: "bidMadeAtLeast", bid: 9 }, makeRound({ bid: 9, bidderTeam: 0, madeContract: true }))).toBe(1);
    expect(progressDelta({ type: "bidMadeAtLeast", bid: 9 }, makeRound({ bid: 8, bidderTeam: 0, madeContract: true }))).toBe(0);

    expect(progressDelta({ type: "breakBidAtLeast", bid: 9 }, makeRound({ bid: 9, bidderTeam: 1, madeContract: false }))).toBe(1);
    expect(progressDelta({ type: "breakBidAtLeast", bid: 9 }, makeRound({ bid: 8, bidderTeam: 1, madeContract: false }))).toBe(0);

    expect(progressDelta({ type: "roundTricksAtLeast", tricks: 10 }, makeRound({ tricksTeam0: 10 }))).toBe(1);
    expect(progressDelta({ type: "roundTricksAtLeast", tricks: 10 }, makeRound({ tricksTeam0: 9 }))).toBe(0);

    expect(progressDelta({ type: "contractMadeWithTrump", suit: "spades" }, makeRound({ trump: "spades", bidderTeam: 0, madeContract: true }))).toBe(1);
    expect(progressDelta({ type: "contractMadeWithTrump", suit: "hearts" }, makeRound({ trump: "spades", bidderTeam: 0, madeContract: true }))).toBe(0);

    expect(progressDelta({ type: "matchesWon" }, makeMatch({ won: true, mode: "room", aiLevel: null }))).toBe(1);
    expect(progressDelta({ type: "matchesWon" }, makeMatch({ won: false }))).toBe(0);
    expect(progressDelta({ type: "matchesWon" }, makeRound())).toBe(0);

    expect(progressDelta({ type: "soloMatchesWonAtLeast", level: "متوازن" }, makeMatch({ won: true, mode: "room", aiLevel: null }))).toBe(0);
    expect(progressDelta({ type: "soloMatchesWonAtLeast", level: "متوازن" }, makeMatch({ won: true, mode: "solo", aiLevel: "خبير" }))).toBe(1);
    expect(progressDelta({ type: "soloMatchesWonAtLeast", level: "متوازن" }, makeMatch({ won: true, mode: "solo", aiLevel: "متوازن" }))).toBe(1);
    expect(progressDelta({ type: "soloMatchesWonAtLeast", level: "متوازن" }, makeMatch({ won: true, mode: "solo", aiLevel: "مبتدئ" }))).toBe(0);
    expect(progressDelta({ type: "soloMatchesWonAtLeast", level: "خبير" }, makeMatch({ won: false, mode: "solo", aiLevel: "خبير" }))).toBe(0);
    expect(progressDelta({ type: "contractsMade" }, makeMatch())).toBe(0);
  });
});
