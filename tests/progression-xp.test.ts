import { describe, expect, it } from "vitest";
import {
  DIFFICULTY_MULTIPLIER,
  ROOM_MULTIPLIER,
  levelFromXp,
  matchXp,
  multiplierFor,
  roundXp,
  xpForNextLevel,
} from "../lib/tarneeb/progression/xp";
import type { MatchEvent, RoundEvent } from "../lib/tarneeb/progression/types";

function makeRound(overrides: Partial<RoundEvent> = {}): RoundEvent {
  return {
    key: "m1-1-0-0",
    bid: 7,
    bidderTeam: 0,
    madeContract: true,
    tricksTeam0: 7,
    trump: "spades",
    mode: "solo",
    aiLevel: "مبتدئ",
    at: 1_700_000_000_000,
    ...overrides,
  };
}

function makeMatch(overrides: Partial<MatchEvent> = {}): MatchEvent {
  return {
    matchId: "m1",
    won: true,
    mode: "solo",
    aiLevel: "مبتدئ",
    at: 1_700_000_000_000,
    ...overrides,
  };
}

describe("progression xp and level curve", () => {
  it("exposes difficulty and room multipliers", () => {
    expect(DIFFICULTY_MULTIPLIER).toEqual({
      "مبتدئ": 1,
      "متوازن": 1.25,
      "خبير": 1.5,
    });
    expect(ROOM_MULTIPLIER).toBe(1.25);
    expect(multiplierFor("room", null)).toBe(1.25);
    expect(multiplierFor("solo", null)).toBe(1);
  });

  it("scores a made contract of 7 on balanced as 25 XP", () => {
    expect(roundXp(makeRound({ bid: 7, bidderTeam: 0, madeContract: true, aiLevel: "متوازن" }))).toBe(25);
  });

  it("scores a made contract of 13 on expert as 75 XP", () => {
    expect(roundXp(makeRound({ bid: 13, bidderTeam: 0, madeContract: true, aiLevel: "خبير" }))).toBe(75);
  });

  it("scores breaking an opponent bid of 10 on beginner as 35 XP", () => {
    expect(roundXp(makeRound({ bid: 10, bidderTeam: 1, madeContract: false, aiLevel: "مبتدئ" }))).toBe(35);
  });

  it("scores losing own bid of 9 on beginner as 10 XP", () => {
    expect(roundXp(makeRound({ bid: 9, bidderTeam: 0, madeContract: false, aiLevel: "مبتدئ" }))).toBe(10);
  });

  it("scores room rounds with 1.25 multiplier even when aiLevel is null", () => {
    expect(roundXp(makeRound({ bid: 7, bidderTeam: 0, madeContract: true, mode: "room", aiLevel: null }))).toBe(25);
  });

  it("scores match wins with multiplier and losses as 0", () => {
    expect(matchXp(makeMatch({ won: true, aiLevel: "خبير" }))).toBe(75);
    expect(matchXp(makeMatch({ won: true, mode: "room", aiLevel: null }))).toBe(62);
    expect(matchXp(makeMatch({ won: false, aiLevel: "خبير" }))).toBe(0);
  });

  it("computes level progression curve and sanitizes invalid XP", () => {
    expect(xpForNextLevel(1)).toBe(100);
    expect(xpForNextLevel(10)).toBe(325);
    expect(levelFromXp(0)).toEqual({ level: 1, xpIntoLevel: 0, xpForNext: 100 });
    expect(levelFromXp(100)).toEqual({ level: 2, xpIntoLevel: 0, xpForNext: 125 });
    expect(levelFromXp(1799).level).toBe(9);
    expect(levelFromXp(1800)).toEqual({ level: 10, xpIntoLevel: 0, xpForNext: 325 });
    expect(levelFromXp(-50)).toEqual({ level: 1, xpIntoLevel: 0, xpForNext: 100 });
    expect(levelFromXp(Number.NaN)).toEqual({ level: 1, xpIntoLevel: 0, xpForNext: 100 });
  });
});
