import { describe, expect, it } from "vitest";
import {
  createInitialProgression,
  mergeProgression,
  type ProgressionState,
} from "../lib/tarneeb/progression/state";
import { normalizeProgression } from "../lib/tarneeb/progression/storage";
import { xpForNextLevel } from "../lib/tarneeb/progression/xp";

function xpForLevel(targetLevel: number): number {
  let total = 0;
  for (let lvl = 1; lvl < targetLevel; lvl++) {
    total += xpForNextLevel(lvl);
  }
  return total;
}

function makeState(patch: Partial<ProgressionState> = {}): ProgressionState {
  return {
    ...createInitialProgression(),
    ...patch,
  };
}

describe("mergeProgression", () => {
  it("takes max totalXp, bestStreak, and personal bests", () => {
    const local = makeState({
      totalXp: 300,
      bestStreak: 4,
      bests: { bestBidMade: 9, bestRoundWinStreak: 5, currentRoundWinStreak: 2, mostXpInDay: 140 },
    });
    const remote = makeState({
      totalXp: 500,
      bestStreak: 7,
      bests: { bestBidMade: 11, bestRoundWinStreak: 3, currentRoundWinStreak: 1, mostXpInDay: 220 },
    });
    const merged = mergeProgression(local, remote);
    expect(merged.totalXp).toBe(500);
    expect(merged.bestStreak).toBe(7);
    expect(merged.bests.bestBidMade).toBe(11);
    expect(merged.bests.bestRoundWinStreak).toBe(5);
    expect(merged.bests.mostXpInDay).toBe(220);
  });

  it("lets newer lastActiveDay win lastActiveDay, streak, freezeWeek, currentRoundWinStreak, and avatarFrame", () => {
    const xpLv10 = xpForLevel(10);
    const local = makeState({
      totalXp: xpLv10,
      lastActiveDay: "2026-12-20",
      streak: 5,
      bestStreak: 5,
      freezeWeek: "W-2026-12-19",
      avatarFrame: "bronze",
      bests: { bestBidMade: 8, bestRoundWinStreak: 4, currentRoundWinStreak: 4, mostXpInDay: 100 },
    });
    const remote = makeState({
      totalXp: xpLv10 - 10,
      lastActiveDay: "2026-12-22",
      streak: 2,
      bestStreak: 2,
      freezeWeek: null,
      avatarFrame: null, // explicit unequip on newer device
      bests: { bestBidMade: 7, bestRoundWinStreak: 2, currentRoundWinStreak: 1, mostXpInDay: 80 },
    });
    const merged = mergeProgression(local, remote);
    expect(merged.lastActiveDay).toBe("2026-12-22");
    expect(merged.streak).toBe(2);
    expect(merged.bestStreak).toBe(5);
    expect(merged.freezeWeek).toBeNull();
    expect(merged.bests.currentRoundWinStreak).toBe(1);
    expect(merged.avatarFrame).toBeNull();
  });

  it("on same lastActiveDay keeps higher streak, preserves non-null freezeWeek, and tie-breaks primary by higher totalXp", () => {
    const xpLv10 = xpForLevel(10);
    const local = makeState({
      totalXp: xpLv10 + 50,
      lastActiveDay: "2026-12-22",
      streak: 3,
      bestStreak: 3,
      freezeWeek: null,
      avatarFrame: "silver",
      bests: { bestBidMade: 8, bestRoundWinStreak: 3, currentRoundWinStreak: 3, mostXpInDay: 100 },
    });
    const remote = makeState({
      totalXp: xpLv10,
      lastActiveDay: "2026-12-22",
      streak: 6,
      bestStreak: 6,
      freezeWeek: "W-2026-12-19",
      avatarFrame: "bronze",
      bests: { bestBidMade: 8, bestRoundWinStreak: 2, currentRoundWinStreak: 1, mostXpInDay: 90 },
    });
    const merged = mergeProgression(local, remote);
    expect(merged.streak).toBe(6);
    expect(merged.bestStreak).toBe(6);
    expect(merged.freezeWeek).toBe("W-2026-12-19");
    expect(merged.avatarFrame).toBe("silver");
    expect(merged.bests.currentRoundWinStreak).toBe(3);
  });

  it("merges daily challenges: newer day wins; same day takes max progress/xp and recomputes completed", () => {
    const older = makeState({
      day: {
        key: "2026-12-21",
        xp: 90,
        challenges: [{ id: "play-3", progress: 3, completed: true }],
      },
    });
    const newer = makeState({
      day: {
        key: "2026-12-22",
        xp: 20,
        challenges: [{ id: "play-5", progress: 1, completed: false }],
      },
    });
    expect(mergeProgression(older, newer).day).toEqual(newer.day);
    expect(mergeProgression(newer, older).day).toEqual(newer.day);

    const sameA = makeState({
      day: {
        key: "2026-12-22",
        xp: 60,
        challenges: [
          { id: "play-3", progress: 1, completed: false },
          { id: "make-1", progress: 1, completed: true },
        ],
      },
    });
    const sameB = makeState({
      day: {
        key: "2026-12-22",
        xp: 40,
        challenges: [
          { id: "play-3", progress: 3, completed: false }, // recompute completed=true
          { id: "make-1", progress: 0, completed: false },
        ],
      },
    });
    const mergedSame = mergeProgression(sameA, sameB);
    expect(mergedSame.day?.xp).toBe(60);
    expect(mergedSame.day?.challenges).toEqual([
      { id: "play-3", progress: 3, completed: true },
      { id: "make-1", progress: 1, completed: true },
    ]);
  });

  it("merges weekly challenge: newer week wins; same week & same id takes max progress", () => {
    const wOld = makeState({
      week: { key: "W-2026-12-12", challenge: { id: "w-make-15", progress: 14, completed: false } },
    });
    const wNew = makeState({
      week: { key: "W-2026-12-19", challenge: { id: "w-break-8", progress: 2, completed: false } },
    });
    expect(mergeProgression(wOld, wNew).week).toEqual(wNew.week);

    const wSameA = makeState({
      week: { key: "W-2026-12-19", challenge: { id: "w-win-3", progress: 1, completed: false } },
    });
    const wSameB = makeState({
      week: { key: "W-2026-12-19", challenge: { id: "w-win-3", progress: 3, completed: false } },
    });
    expect(mergeProgression(wSameA, wSameB).week).toEqual({
      key: "W-2026-12-19",
      challenge: { id: "w-win-3", progress: 3, completed: true },
    });
  });

  it("deduplicates countedRoundKeys/countedMatchIds keeping primary tail and capping lengths", () => {
    const localRounds = Array.from({ length: 40 }, (_, i) => `L-${i}`);
    const remoteRounds = [...Array.from({ length: 30 }, (_, i) => `R-${i}`), "L-39"];
    const local = makeState({
      lastActiveDay: "2026-12-22",
      countedRoundKeys: localRounds,
      countedMatchIds: ["m1", "m2", "m3"],
    });
    const remote = makeState({
      lastActiveDay: "2026-12-21",
      countedRoundKeys: remoteRounds,
      countedMatchIds: ["m0", "m2", "m4"],
    });
    const merged = mergeProgression(local, remote);
    expect(merged.countedRoundKeys.length).toBe(50);
    expect(merged.countedRoundKeys.slice(-5)).toEqual(["L-35", "L-36", "L-37", "L-38", "L-39"]);
    expect(new Set(merged.countedRoundKeys).size).toBe(50);
    expect(merged.countedMatchIds).toEqual(["m0", "m4", "m1", "m2", "m3"]);
  });

  it("picks earliest non-null seededAt and nulls locked avatarFrame", () => {
    const local = makeState({ totalXp: 0, seededAt: 5000, avatarFrame: "diamond" });
    const remote = makeState({ totalXp: 10, seededAt: 2000, avatarFrame: "gold" });
    const merged = mergeProgression(local, remote);
    expect(merged.seededAt).toBe(2000);
    expect(merged.avatarFrame).toBeNull();
  });

  it("is pure and idempotent", () => {
    const a = makeState({
      totalXp: xpForLevel(5),
      lastActiveDay: "2026-12-22",
      streak: 3,
      bestStreak: 4,
      freezeWeek: "W-2026-12-19",
      seededAt: 1000,
      avatarFrame: "bronze",
      day: { key: "2026-12-22", xp: 50, challenges: [{ id: "play-3", progress: 2, completed: false }] },
      week: { key: "W-2026-12-19", challenge: { id: "w-make-15", progress: 4, completed: false } },
      countedRoundKeys: ["r1", "r2"],
      countedMatchIds: ["m1"],
      bests: { bestBidMade: 9, bestRoundWinStreak: 2, currentRoundWinStreak: 1, mostXpInDay: 50 },
    });
    const snapshot = JSON.stringify(a);
    const idemp = mergeProgression(a, a);
    expect(idemp).toEqual(a);
    expect(JSON.stringify(a)).toBe(snapshot);
  });

  it("normalizeProgression preserves valid avatarFrame and nulls invalid or missing values", () => {
    const base = createInitialProgression();
    expect(normalizeProgression({ ...base, avatarFrame: "gold" })?.avatarFrame).toBe("gold");
    expect(normalizeProgression({ ...base, avatarFrame: "platinum" })?.avatarFrame).toBeNull();
    const { avatarFrame: _, ...withoutFrame } = base;
    expect(normalizeProgression(withoutFrame)?.avatarFrame).toBeNull();
  });
});
