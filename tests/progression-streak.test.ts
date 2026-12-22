import { describe, expect, it } from "vitest";
import {
  applyActiveDay,
  dayKey,
  daysBetween,
  streakBonus,
  weekKey,
  type StreakState,
} from "../lib/tarneeb/progression/streak";

function emptyStreak(): StreakState {
  return { lastActiveDay: null, streak: 0, bestStreak: 0, freezeWeek: null };
}

describe("progression daily streak and weekly freeze", () => {
  it("formats local day keys and Saturday-based week keys", () => {
    expect(dayKey(new Date(2026, 11, 26))).toBe("2026-12-26");
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(weekKey(new Date(2026, 11, 26))).toBe("W-2026-12-26");
    expect(weekKey(new Date(2026, 11, 25))).toBe("W-2026-12-19");
    expect(weekKey(new Date(2026, 11, 27))).toBe("W-2026-12-26");
  });

  it("computes calendar day difference independent of DST", () => {
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(daysBetween("2026-12-26", "2026-12-26")).toBe(0);
    expect(daysBetween("2026-12-26", "2026-12-25")).toBe(-1);
  });

  it("starts streak at 1 with 20 bonus XP on first active day", () => {
    const res = applyActiveDay(emptyStreak(), new Date(2026, 11, 22));
    expect(res).toEqual({
      next: { lastActiveDay: "2026-12-22", streak: 1, bestStreak: 1, freezeWeek: null },
      bonusXp: 20,
      usedFreeze: false,
    });
  });

  it("increments streak on consecutive day and caps bonus at 50 XP", () => {
    expect(streakBonus(1)).toBe(20);
    expect(streakBonus(7)).toBe(50);
    expect(streakBonus(12)).toBe(50);
    const res = applyActiveDay(
      { lastActiveDay: "2026-12-22", streak: 6, bestStreak: 6, freezeWeek: null },
      new Date(2026, 11, 23),
    );
    expect(res).toEqual({
      next: { lastActiveDay: "2026-12-23", streak: 7, bestStreak: 7, freezeWeek: null },
      bonusXp: 50,
      usedFreeze: false,
    });
  });

  it("makes no change on the same day", () => {
    const state: StreakState = { lastActiveDay: "2026-12-22", streak: 3, bestStreak: 5, freezeWeek: null };
    const res = applyActiveDay(state, new Date(2026, 11, 22, 23, 59));
    expect(res).toEqual({ next: state, bonusXp: 0, usedFreeze: false });
  });

  it("consumes weekly freeze automatically when exactly one day is missed", () => {
    const now = new Date(2026, 11, 24);
    const res = applyActiveDay(
      { lastActiveDay: "2026-12-22", streak: 4, bestStreak: 4, freezeWeek: null },
      now,
    );
    expect(res).toEqual({
      next: { lastActiveDay: "2026-12-24", streak: 5, bestStreak: 5, freezeWeek: weekKey(now) },
      bonusXp: 40,
      usedFreeze: true,
    });
  });

  it("resets streak to 1 when one day is missed and freeze was already used this week", () => {
    const now = new Date(2026, 11, 25);
    const currentWeek = weekKey(now);
    const res = applyActiveDay(
      { lastActiveDay: "2026-12-23", streak: 5, bestStreak: 8, freezeWeek: currentWeek },
      now,
    );
    expect(res).toEqual({
      next: { lastActiveDay: "2026-12-25", streak: 1, bestStreak: 8, freezeWeek: currentWeek },
      bonusXp: 20,
      usedFreeze: false,
    });
  });

  it("resets streak to 1 when two or more days are missed even if freeze is available", () => {
    const res = applyActiveDay(
      { lastActiveDay: "2026-12-20", streak: 5, bestStreak: 5, freezeWeek: null },
      new Date(2026, 11, 23),
    );
    expect(res).toEqual({
      next: { lastActiveDay: "2026-12-23", streak: 1, bestStreak: 5, freezeWeek: null },
      bonusXp: 20,
      usedFreeze: false,
    });
  });

  it("ignores backward clock changes without penalty or reward", () => {
    const state: StreakState = { lastActiveDay: "2026-12-25", streak: 4, bestStreak: 6, freezeWeek: null };
    const res = applyActiveDay(state, new Date(2026, 11, 22));
    expect(res).toEqual({ next: state, bonusXp: 0, usedFreeze: false });
  });
});
