import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_ELO_RATING,
  MAX_ELO_RATING,
  MIN_ELO_RATING,
  buildSeasonRewardInboxPayload,
  clampEloRating,
  computeEloDelta,
  eloTierFromRating,
  parseAuthenticatedWsUserId,
  resolveSeasonRewardForRank,
} from "../shared/seasons";
import {
  distributeSeasonClosureRewards,
  recordOnlineMatchElo,
  resetOnlineMatchEloDedupeForTests,
} from "../server/seasons-db";
import type { DbClient } from "../server/db";
import {
  ATTENDANCE_REWARDS,
  claimAttendanceDay,
  createInitialAttendance,
  getAttendanceCalendarView,
} from "../lib/tarneeb/progression/attendance";
import { ProgressionStateSchema } from "../lib/tarneeb/progression/schema";
import {
  DAILY_ALL_CHALLENGES_BONUS_XP,
  applyAttendanceClaim,
  applyMatch,
  applyRound,
  createInitialProgression,
  mergeProgression,
} from "../lib/tarneeb/progression/state";
import { normalizeProgression } from "../lib/tarneeb/progression/storage";
import { dayKey } from "../lib/tarneeb/progression/streak";
import { PRESTIGE_UNLOCK_LEVEL, levelFromXp, prestigeFromLevel } from "../lib/tarneeb/progression/xp";

const ROOT = path.resolve(__dirname, "..");

function readRepoFile(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

function createMockSeasonsDb(opts: {
  activeSeason?: { id: number; name: string; startedAt: Date };
  existingScores?: Array<{
    userId: number;
    rating: number;
    peakRating: number;
    onlineMatches: number;
    onlineWins: number;
    seasonXp: number;
  }>;
  closureRows?: Array<{
    userId: number;
    seasonXp: number;
    rating: number;
    profileName: string | null;
    userName: string | null;
  }>;
}) {
  const insertedScores: Array<Record<string, unknown>> = [];
  const upsertedScores: Array<Record<string, unknown>> = [];
  const insertedInbox: Array<Record<string, unknown>> = [];
  let selectCall = 0;

  const db = {
    select: () => {
      const idx = selectCall++;
      const chain = {
        from: () => chain,
        leftJoin: () => chain,
        where: () => {
          if (idx === 1 && opts.existingScores) {
            const arr = opts.existingScores;
            return Object.assign(Promise.resolve(arr), {
              orderBy: () => ({ limit: () => Promise.resolve(arr) }),
              limit: () => Promise.resolve(arr),
            });
          }
          return chain;
        },
        orderBy: () => chain,
        limit: () => {
          if (opts.closureRows) return Promise.resolve(opts.closureRows);
          if (idx === 0) return Promise.resolve(opts.activeSeason ? [opts.activeSeason] : []);
          return Promise.resolve([]);
        },
      };
      return chain;
    },
    insert: () => ({
      values: (value: Record<string, unknown>) => {
        if ("giftXp" in value) {
          insertedInbox.push(value);
          return Promise.resolve(undefined);
        }
        if ("seasonId" in value && "userId" in value) {
          insertedScores.push(value);
          return {
            onDuplicateKeyUpdate: (cfg: { set: Record<string, unknown> }) => {
              upsertedScores.push({ value, set: cfg.set });
              return Promise.resolve(undefined);
            },
          };
        }
        return {
          $returningId: () => Promise.resolve([{ id: 1 }]),
        };
      },
    }),
  };

  return {
    db: db as unknown as DbClient,
    insertedScores,
    upsertedScores,
    insertedInbox,
  };
}

describe("Wave 2.3 — shared/seasons.ts pure logic", () => {
  it("clamps Elo ratings within [MIN, MAX] and falls back on non-finite values", () => {
    expect(clampEloRating(Number.NaN)).toBe(DEFAULT_ELO_RATING);
    expect(clampEloRating(Number.POSITIVE_INFINITY)).toBe(DEFAULT_ELO_RATING);
    expect(clampEloRating(100)).toBe(MIN_ELO_RATING);
    expect(clampEloRating(9999)).toBe(MAX_ELO_RATING);
    expect(clampEloRating(1349.6)).toBe(1350);
  });

  it("computes Elo delta with provisional K=32 vs standard K=24, bounds, and clamped margin bonus", () => {
    const provWin = computeEloDelta({
      playerRating: 1200,
      opponentAvgRating: 1200,
      won: true,
      matchesPlayed: 0,
    });
    const stdWin = computeEloDelta({
      playerRating: 1200,
      opponentAvgRating: 1200,
      won: true,
      matchesPlayed: 15,
    });
    expect(provWin.delta).toBe(16);
    expect(stdWin.delta).toBe(12);

    const upsetFloor = computeEloDelta({
      playerRating: 2200,
      opponentAvgRating: 1000,
      won: true,
      matchesPlayed: 20,
      marginBonus: -10,
    });
    expect(upsetFloor.delta).toBe(4);

    const heavyLossCap = computeEloDelta({
      playerRating: 2500,
      opponentAvgRating: 800,
      won: false,
      matchesPlayed: 0,
      marginBonus: -10,
    });
    expect(heavyLossCap.delta).toBeGreaterThanOrEqual(-36);
    expect(heavyLossCap.delta).toBeLessThanOrEqual(-1);

    const bonusClamped = computeEloDelta({
      playerRating: 1200,
      opponentAvgRating: 1200,
      won: true,
      matchesPlayed: 10,
      marginBonus: 99,
    });
    expect(bonusClamped.delta).toBe(14);
  });

  it("maps Elo tier thresholds accurately", () => {
    expect(eloTierFromRating(900).id).toBe("novice");
    expect(eloTierFromRating(1150).id).toBe("regular");
    expect(eloTierFromRating(1300).id).toBe("contender");
    expect(eloTierFromRating(1500).id).toBe("master");
    expect(eloTierFromRating(1750).id).toBe("elite");
  });

  it("enforces Zero Bot-Leak by parsing only authenticated u_<id> WS identifiers", () => {
    expect(parseAuthenticatedWsUserId("u_42")).toBe(42);
    expect(parseAuthenticatedWsUserId("u_1")).toBe(1);
    expect(parseAuthenticatedWsUserId("u_0")).toBeNull();
    expect(parseAuthenticatedWsUserId("u_-5")).toBeNull();
    expect(parseAuthenticatedWsUserId("u_abc")).toBeNull();
    expect(parseAuthenticatedWsUserId("guest_123")).toBeNull();
    expect(parseAuthenticatedWsUserId("bot_99")).toBeNull();
    expect(parseAuthenticatedWsUserId("42")).toBeNull();
  });

  it("resolves season rewards and inbox payloads for ranks 1..10 only", () => {
    expect(resolveSeasonRewardForRank(1)?.giftXp).toBe(500);
    expect(resolveSeasonRewardForRank(2)?.giftXp).toBe(300);
    expect(resolveSeasonRewardForRank(3)?.giftXp).toBe(300);
    expect(resolveSeasonRewardForRank(4)?.giftXp).toBe(150);
    expect(resolveSeasonRewardForRank(10)?.giftXp).toBe(150);
    expect(resolveSeasonRewardForRank(11)).toBeNull();

    const payload = buildSeasonRewardInboxPayload({
      seasonName: "موسم الشتاء",
      rank: 2,
      rating: 1520,
      seasonXp: 900,
    });
    expect(payload?.giftXp).toBe(300);
    expect(payload?.body).toContain("#2");
    expect(payload?.body).toContain("1520");
    expect(buildSeasonRewardInboxPayload({ seasonName: "موسم", rank: 11, rating: 1200, seasonXp: 10 })).toBeNull();
  });
});

describe("Wave 2.3 — server/seasons-db.ts and WS hook", () => {
  beforeEach(() => {
    resetOnlineMatchEloDedupeForTests();
  });

  it("updates Elo only for authenticated human seats, excludes bots/guests, and deduplicates matchId", async () => {
    const mock = createMockSeasonsDb({
      activeSeason: { id: 7, name: "موسم المجلس 1", startedAt: new Date("2026-12-01T00:00:00Z") },
      existingScores: [
        { userId: 10, rating: 1200, peakRating: 1200, onlineMatches: 2, onlineWins: 1, seasonXp: 50 },
      ],
    });

    const event = {
      roomId: "room-1",
      matchId: "match-dedupe-1",
      winnerTeam: 0 as const,
      scores: [33, 18] as [number, number],
      seats: [
        { seat: 0 as const, playerId: "u_10", isVirtual: false, presence: "connected" },
        { seat: 1 as const, playerId: "guest_55", isVirtual: false, presence: "connected" },
        { seat: 2 as const, playerId: "u_20", isVirtual: true, presence: "bot" },
        { seat: 3 as const, playerId: "bot_77", isVirtual: true, presence: "bot" },
      ],
    };

    const first = await recordOnlineMatchElo(event, mock.db);
    expect(first).toHaveLength(1);
    expect(first[0].userId).toBe(10);
    expect(first[0].won).toBe(true);
    expect(first[0].delta).toBeGreaterThan(0);
    expect(mock.insertedScores).toHaveLength(1);
    expect(mock.insertedScores[0].userId).toBe(10);

    const duplicate = await recordOnlineMatchElo(event, mock.db);
    expect(duplicate).toEqual([]);
    expect(mock.insertedScores).toHaveLength(1);
  });

  it("distributes top-10 season closure inbox rewards and produces topSnapshot", async () => {
    const closureRows = Array.from({ length: 12 }, (_, idx) => ({
      userId: idx + 1,
      seasonXp: 1000 - idx * 20,
      rating: 1600 - idx * 15,
      profileName: `لاعب ${idx + 1}`,
      userName: `user_${idx + 1}`,
    }));
    const mock = createMockSeasonsDb({ closureRows });

    const res = await distributeSeasonClosureRewards(
      { closedSeasonId: 3, closedSeasonName: "موسم الافتتاح", actorUserId: 99 },
      mock.db,
    );

    expect(res.rewardedCount).toBe(10);
    expect(res.topSnapshot).toHaveLength(12);
    expect(mock.insertedInbox).toHaveLength(10);
    expect(mock.insertedInbox[0].giftXp).toBe(500);
    expect(mock.insertedInbox[1].giftXp).toBe(300);
    expect(mock.insertedInbox[3].giftXp).toBe(150);
    expect(mock.insertedInbox[9].giftXp).toBe(150);
  });

  it("wires onOnlineMatchCompleted in ws-transport.ts for completed lobby matches", () => {
    const ws = readRepoFile("server/game/ws-transport.ts");
    expect(ws).toContain('room?.mode === "lobby" && state.status === "completed" && room.status !== "finished"');
    expect(ws).toContain("this.onOnlineMatchCompleted({");
    expect(ws).toContain("isVirtual: member.isVirtual");
    expect(ws).toContain("presence: member.presence");
  });
});

describe("Wave 2.3 — attendance calendar, daily-3 chest, and Prestige", () => {
  it("runs a non-punitive 7-day cycle (1→7→1), ignores same-day and backwards clock claims", () => {
    let state = createInitialAttendance();
    const start = new Date("2026-12-01T10:00:00Z");

    for (let i = 0; i < 7; i += 1) {
      const now = new Date(start.getTime() + i * 86_400_000);
      const claimed = claimAttendanceDay(state, now);
      expect(claimed.claimed).toBe(true);
      expect(claimed.reward?.day).toBe(i + 1);
      expect(claimed.reward?.xp).toBe(ATTENDANCE_REWARDS[i].xp);
      state = claimed.next;
    }

    const sameDay = claimAttendanceDay(state, new Date("2026-12-07T18:00:00Z"));
    expect(sameDay.claimed).toBe(false);

    const backwards = claimAttendanceDay(state, new Date("2026-12-05T10:00:00Z"));
    expect(backwards.claimed).toBe(false);

    // Skipping a full week does not reset progress — day 7 wraps cleanly to day 1.
    const nextCycle = claimAttendanceDay(state, new Date("2026-12-15T10:00:00Z"));
    expect(nextCycle.claimed).toBe(true);
    expect(nextCycle.reward?.day).toBe(1);
    expect(nextCycle.next.totalClaims).toBe(8);

    const view = getAttendanceCalendarView(nextCycle.next, new Date("2026-12-15T12:00:00Z"));
    expect(view.claimedToday).toBe(true);
    expect(view.canClaimToday).toBe(false);
  });

  it("persists attendance & allBonusClaimed through applyAttendanceClaim, schema, normalize, and merge", () => {
    const base = createInitialProgression();
    const at = Date.parse("2026-12-10T10:00:00Z");
    const claimed = applyAttendanceClaim(base, at);
    expect(claimed.gains).toEqual([
      expect.objectContaining({ kind: "attendance", xp: ATTENDANCE_REWARDS[0].xp }),
    ]);
    expect(claimed.state.attendance?.cycleDay).toBe(1);

    const withBonus = {
      ...claimed.state,
      day: claimed.state.day ? { ...claimed.state.day, allBonusClaimed: true } : null,
    };
    const parsed = ProgressionStateSchema.safeParse(withBonus);
    expect(parsed.success).toBe(true);

    const normalized = normalizeProgression(withBonus);
    expect(normalized?.attendance?.cycleDay).toBe(1);
    expect(normalized?.day?.allBonusClaimed).toBe(true);

    const remoteOlder = {
      ...createInitialProgression(),
      day: withBonus.day ? { ...withBonus.day, allBonusClaimed: false } : null,
      attendance: { cycleDay: 0, lastClaimDay: null, totalClaims: 0 },
    };
    const merged = mergeProgression(withBonus, remoteOlder);
    expect(merged.day?.allBonusClaimed).toBe(true);
    expect(merged.attendance?.cycleDay).toBe(1);
    expect(merged.attendance?.totalClaims).toBe(1);
  });

  it("awards daily-3 chest (+75 XP) once only when 3+ challenges complete, never for < 3", () => {
    const at = Date.parse("2026-12-12T10:00:00Z");
    const today = dayKey(new Date(at));

    const threeChallenges = {
      ...createInitialProgression(),
      day: {
        key: today,
        xp: 0,
        challenges: [
          { id: "make-1", progress: 0, completed: false },
          { id: "tricks-7", progress: 0, completed: false },
          { id: "bid-9", progress: 0, completed: false },
        ],
      },
    };

    const roundEvent = {
      key: "round-chest-1",
      bidderTeam: 0 as const,
      bid: 9,
      madeContract: true,
      tricksTeam0: 9,
      trump: "spades" as const,
      at,
      mode: "solo" as const,
      aiLevel: "متوازن" as const,
    };

    const first = applyRound(threeChallenges, roundEvent);
    const chestGains = first.gains.filter((g) => g.kind === "daily-chest");
    expect(chestGains).toHaveLength(1);
    expect(chestGains[0].xp).toBe(DAILY_ALL_CHALLENGES_BONUS_XP);
    expect(first.state.day?.allBonusClaimed).toBe(true);

    const second = applyRound(first.state, { ...roundEvent, key: "round-chest-2" });
    expect(second.gains.filter((g) => g.kind === "daily-chest")).toHaveLength(0);

    const matchFollowUp = applyMatch(second.state, {
      matchId: "m-chest",
      won: true,
      at: at + 1000,
      mode: "solo",
      aiLevel: "متوازن",
    });
    expect(matchFollowUp.gains.filter((g) => g.kind === "daily-chest")).toHaveLength(0);

    const onlyOneChallenge = {
      ...createInitialProgression(),
      day: {
        key: today,
        xp: 0,
        challenges: [{ id: "make-1", progress: 0, completed: false }],
      },
    };
    const noChest = applyRound(onlyOneChallenge, { ...roundEvent, key: "round-no-chest" });
    expect(noChest.gains.filter((g) => g.kind === "daily-chest")).toHaveLength(0);
    expect(noChest.state.day?.allBonusClaimed).toBeUndefined();
  });

  it("computes Prestige tiers post-level-30 without changing levelFromXp return shape", () => {
    const info = levelFromXp(500);
    expect(Object.keys(info).sort()).toEqual(["level", "xpForNext", "xpIntoLevel"]);

    expect(PRESTIGE_UNLOCK_LEVEL).toBe(30);
    expect(prestigeFromLevel(1).unlocked).toBe(false);
    expect(prestigeFromLevel(29)).toMatchObject({ unlocked: false, tier: 0 });
    expect(prestigeFromLevel(30)).toMatchObject({ unlocked: true, tier: 1, numeral: "I" });
    expect(prestigeFromLevel(35)).toMatchObject({ unlocked: true, tier: 2, numeral: "II" });
    expect(prestigeFromLevel(40)).toMatchObject({ unlocked: true, tier: 3, numeral: "III" });
    expect(prestigeFromLevel(50)).toMatchObject({ unlocked: true, tier: 4, numeral: "IV" });
    expect(prestigeFromLevel(65)).toMatchObject({ unlocked: true, tier: 5, numeral: "V" });
    expect(prestigeFromLevel(80)).toMatchObject({ unlocked: true, tier: 6, numeral: "VI" });
  });
});

describe("Wave 2.3 — migration and UI contract guards", () => {
  it("registers migration 0016_council_seasons_and_elo in drizzle journal", () => {
    const sql = readRepoFile("drizzle/0016_council_seasons_and_elo.sql");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS `season_scores`");
    expect(sql).toContain("uq_season_scores_season_user");

    const journal = JSON.parse(readRepoFile("drizzle/meta/_journal.json")) as {
      entries: Array<{ idx: number; tag: string }>;
    };
    const entry = journal.entries.find((e) => e.idx === 16);
    expect(entry?.tag).toBe("0016_council_seasons_and_elo");
  });

  it("keeps Wave 2.3 UI copy and RTL/height invariants intact", () => {
    const lb = readRepoFile("components/tarneeb/leaderboard-sheet.tsx");
    expect(lb).toContain("الموسم");
    expect(lb).toContain("قاعة الشرف");
    expect(lb).not.toMatch(/flexDirection:\s*"row"/);

    const section = readRepoFile("components/tarneeb/progression-section.tsx");
    expect(section).toContain("تقويم الحضور");
    expect(section).toContain("صندوق التحديات الثلاثة");

    const challenges = readRepoFile("components/tarneeb/challenges-sheet.tsx");
    expect(challenges).toContain("استلام حضور اليوم");
    expect(challenges).toContain("صندوق التحديات الثلاثة");

    const card = readRepoFile("components/tarneeb/progression-card.tsx");
    expect(card).toContain("export const PROGRESSION_CARD_HEIGHT = 80;");
    expect(card).not.toMatch(/flexDirection:\s*"row"/);
  });
});
