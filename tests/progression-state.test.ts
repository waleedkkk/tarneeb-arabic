import { describe, expect, it } from "vitest";
import { pickDaily } from "../lib/tarneeb/progression/challenges";
import {
  applyMatch,
  applyRound,
  createInitialProgression,
  ensureDay,
  seedFromLegacy,
} from "../lib/tarneeb/progression/state";
import type { MatchEvent, RoundEvent } from "../lib/tarneeb/progression/types";

function makeRound(overrides: Partial<RoundEvent> = {}): RoundEvent {
  return {
    key: "m1-1-0-0",
    bid: 8,
    bidderTeam: 1,
    madeContract: true,
    tricksTeam0: 5,
    trump: "clubs",
    mode: "solo",
    aiLevel: "مبتدئ",
    at: new Date(2026, 11, 22, 12, 0).getTime(),
    ...overrides,
  };
}

function makeMatch(overrides: Partial<MatchEvent> = {}): MatchEvent {
  return {
    matchId: "m1",
    won: true,
    mode: "solo",
    aiLevel: "مبتدئ",
    at: new Date(2026, 11, 22, 12, 30).getTime(),
    ...overrides,
  };
}

describe("progression state transitions", () => {
  it("awards streak + round XP on the first round of a new day and matches sum of gains", () => {
    const initial = createInitialProgression();
    const res = applyRound(initial, makeRound());
    const sumGains = res.gains.reduce((sum, g) => sum + g.xp, 0);
    expect(res.gains[0]).toEqual({ kind: "streak", xp: 20, label: "سلسلة 1 يوم" });
    expect(res.gains[1]).toEqual({ kind: "round", xp: 10, label: "جولة" });
    expect(res.state.totalXp).toBe(sumGains);
    expect(res.state.day?.xp).toBe(sumGains);
    expect(res.state.bests.mostXpInDay).toBe(sumGains);
    expect(res.state.streak).toBe(1);
    expect(res.state.bests.currentRoundWinStreak).toBe(0);
  });

  it("ignores duplicate RoundEvent keys", () => {
    const first = applyRound(createInitialProgression(), makeRound({ key: "dup-1" }));
    const second = applyRound(first.state, makeRound({ key: "dup-1" }));
    expect(second.gains).toEqual([]);
    expect(second.state.totalXp).toBe(first.state.totalXp);
    expect(second.completedChallengeIds).toEqual([]);
    expect(second.leveledUpTo).toBeNull();
  });

  it("completes break-2 challenge exactly on the second break and rewards it once", () => {
    let s = ensureDay(createInitialProgression(), new Date(2026, 11, 22, 10, 0));
    s = {
      ...s,
      day: {
        key: "2026-12-22",
        xp: 0,
        challenges: [{ id: "break-2", progress: 0, completed: false }],
      },
      week: s.week ? { ...s.week, challenge: { id: "w-win-3", progress: 0, completed: false } } : null,
    };

    const r1 = applyRound(s, makeRound({ key: "b1", bidderTeam: 1, madeContract: false }));
    expect(r1.completedChallengeIds).toEqual([]);
    expect(r1.state.day?.challenges[0]).toEqual({ id: "break-2", progress: 1, completed: false });

    const r2 = applyRound(r1.state, makeRound({ key: "b2", bidderTeam: 1, madeContract: false }));
    expect(r2.completedChallengeIds).toEqual(["break-2"]);
    expect(r2.gains.find((g) => g.kind === "challenge")).toEqual({
      kind: "challenge",
      xp: 50,
      label: "اكسر طلبين للخصم",
    });
    expect(r2.state.day?.challenges[0]).toEqual({ id: "break-2", progress: 2, completed: true });

    const r3 = applyRound(r2.state, makeRound({ key: "b3", bidderTeam: 1, madeContract: false }));
    expect(r3.completedChallengeIds).toEqual([]);
    expect(r3.gains.filter((g) => g.kind === "challenge")).toEqual([]);
  });

  it("rolls challenges on the next day and never rolls back on an older date", () => {
    const day1 = applyRound(createInitialProgression(), makeRound({ key: "d1", at: new Date(2026, 11, 22, 23, 50).getTime() }));
    const nextDate = new Date(2026, 11, 23, 0, 5);
    const day2 = applyRound(day1.state, makeRound({ key: "d2", at: nextDate.getTime() }));
    expect(day2.state.day?.key).toBe("2026-12-23");
    expect(day2.state.day?.challenges.map((c) => c.id)).toEqual(pickDaily("2026-12-23"));
    expect(day2.state.day?.challenges.every((c) => c.progress === 0 || c.progress === 1)).toBe(true);

    const ensuredNext = ensureDay(day1.state, nextDate);
    expect(ensuredNext.day?.key).toBe("2026-12-23");
    expect(ensuredNext.day?.challenges.every((c) => c.progress === 0 && !c.completed)).toBe(true);

    const older = applyRound(ensuredNext, makeRound({ key: "old", at: new Date(2026, 11, 21, 12, 0).getTime() }));
    expect(older.state.day?.key).toBe("2026-12-23");
    expect(older.state.day?.xp).toBe(0);
    expect(older.state.streak).toBe(day1.state.streak);
  });

  it("ignores duplicate matchId and composes round + match sequentially", () => {
    const roundRes = applyRound(createInitialProgression(), makeRound({ key: "rm1", bidderTeam: 0, madeContract: true, bid: 10 }));
    const matchRes = applyMatch(roundRes.state, makeMatch({ matchId: "match-1", won: true, aiLevel: "متوازن" }));
    const expectedMatchXp = matchRes.gains.reduce((sum, g) => sum + g.xp, 0);
    expect(matchRes.state.totalXp).toBe(roundRes.state.totalXp + expectedMatchXp);
    expect(matchRes.state.bests.bestBidMade).toBe(10);
    expect(matchRes.state.bests.bestRoundWinStreak).toBe(1);

    const dupMatch = applyMatch(matchRes.state, makeMatch({ matchId: "match-1", won: true, aiLevel: "خبير" }));
    expect(dupMatch.gains).toEqual([]);
    expect(dupMatch.state.totalXp).toBe(matchRes.state.totalXp);
  });

  it("reports level up and newly unlocked rewards when crossing level threshold", () => {
    const base = { ...createInitialProgression(), totalXp: 95, lastActiveDay: "2026-12-22", streak: 1, bestStreak: 1 };
    const res = applyRound(base, makeRound({ key: "lvl", bidderTeam: 0, madeContract: true, bid: 9 })); // +30 XP -> 125
    expect(res.state.totalXp).toBe(125);
    expect(res.leveledUpTo).toBe(2);
    expect(res.unlockedRewards.map((r) => r.id)).toContain("title-rising");
  });

  it("seeds legacy XP once capped at 2000", () => {
    const initial = createInitialProgression();
    const seeded = seedFromLegacy(initial, 100, 8, 1_700_000_000_000);
    expect(seeded.totalXp).toBe(1400);
    expect(seeded.seededAt).toBe(1_700_000_000_000);

    const capped = seedFromLegacy(initial, 100, 30, 1_700_000_000_000);
    expect(capped.totalXp).toBe(2000);

    const second = seedFromLegacy(seeded, 50, 5, 1_800_000_000_000);
    expect(second).toEqual(seeded);
  });
});
