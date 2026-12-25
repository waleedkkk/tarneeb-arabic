import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  mergeProfile,
  pullAccountData,
  pullCampaignFromCloud,
  pullProgressFromCloud,
  pullPuzzlesFromCloud,
  pullRoundStatsFromCloud,
} from "../lib/tarneeb/account-sync";
import {
  createInitialCampaignState,
  getCampaignSummary,
  mergeCampaignState,
  type CampaignState,
} from "../lib/tarneeb/campaign/state";
import { AI_PERSONAS, genomeFromPersona } from "../lib/tarneeb/personas";
import { createInitialProgression, type ProgressionState } from "../lib/tarneeb/progression/state";
import { PUZZLE_BANK } from "../lib/tarneeb/puzzles/bank";
import { createInitialPuzzleState, mergePuzzleState } from "../lib/tarneeb/puzzles/state";
import type { PuzzleState } from "../lib/tarneeb/puzzles/types";
import type { PlayerProfileData } from "../lib/tarneeb/storage";
import {
  MAX_CAMPAIGN_BYTES,
  MAX_PUZZLES_BYTES,
  MAX_ROUND_STATS_BYTES,
  mergeRoundRecords,
} from "../lib/tarneeb/sync-schemas";
import type { RoundRecord } from "../lib/tarneeb/types";
import * as db from "../server/db";
import { appRouter } from "../server/routers";
import type { TrpcContext } from "../server/_core/context";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

function createAuthContext(userId: number): TrpcContext {
  return {
    user: {
      id: userId,
      openId: `open-${userId}`,
      username: `user${userId}`,
      email: `u${userId}@example.com`,
      name: `Player ${userId}`,
      phone: null,
      phoneCountryCode: null,
      passwordHash: null,
      loginMethod: "local",
      role: "user",
      status: "active",
      leaderboardHidden: 0,
      suspendedAt: null,
      tokenVersion: 1,
      suspendedUntil: null,
      suspensionReason: null,
      chatMutedUntil: null,
      chatMuteReason: null,
      adminNotes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

function createAnonContext(): TrpcContext {
  return {
    user: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

function makeRoundRecord(overrides: Partial<RoundRecord> = {}): RoundRecord {
  return {
    roundNumber: 1,
    bid: 8,
    bidderName: "أحمد",
    bidderTeam: 0,
    trump: "spades",
    madeContract: true,
    tricksTeam0: 9,
    tricksTeam1: 4,
    scoreChange0: 9,
    scoreChange1: 0,
    timestamp: 1_700_000_000_000,
    ...overrides,
  };
}

function makeCampaign(overrides: Partial<CampaignState> = {}): CampaignState {
  const base = createInitialCampaignState();
  return {
    ...base,
    ...overrides,
    stages: {
      ...base.stages,
      ...(overrides.stages ?? {}),
    },
  };
}

function makePuzzle(overrides: Partial<PuzzleState> = {}): PuzzleState {
  return {
    ...createInitialPuzzleState(),
    ...overrides,
  };
}

function makeProgression(overrides: Partial<ProgressionState> = {}): ProgressionState {
  return {
    ...createInitialProgression(),
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pure monotonic merge helpers", () => {
  it("mergeCampaignState keeps highest stars/wins/attempts/margin and earliest clear timestamps", () => {
    const local = makeCampaign({
      stages: {
        ...createInitialCampaignState().stages,
        "stage-1": { stars: 2, wins: 1, attempts: 2, bestMargin: 12, firstClearedAt: 2000, xpAwarded: true },
        "stage-2": { stars: 1, wins: 1, attempts: 1, bestMargin: 4, firstClearedAt: 3000, xpAwarded: true },
      },
      countedMatchIds: ["m1", "m2"],
      championUnlockedAt: 9000,
    });
    const remote = makeCampaign({
      stages: {
        ...createInitialCampaignState().stages,
        "stage-1": { stars: 3, wins: 2, attempts: 4, bestMargin: 20, firstClearedAt: 1500, xpAwarded: true },
        "stage-3": { stars: 1, wins: 0, attempts: 0, bestMargin: 2, firstClearedAt: 4000, xpAwarded: false },
      },
      countedMatchIds: ["m2", "m3"],
      championUnlockedAt: 8000,
    });
    const merged = mergeCampaignState(local, remote);
    expect(merged.stages["stage-1"]).toEqual({
      stars: 3,
      wins: 2,
      attempts: 4,
      bestMargin: 20,
      firstClearedAt: 1500,
      xpAwarded: true,
    });
    expect(merged.stages["stage-2"].stars).toBe(1);
    expect(merged.stages["stage-3"]).toEqual({
      stars: 1,
      wins: 1,
      attempts: 1,
      bestMargin: 2,
      firstClearedAt: 4000,
      xpAwarded: true,
    });
    expect(merged.countedMatchIds).toEqual(["m2", "m3", "m1"]);
    expect(merged.championUnlockedAt).toBe(8000);
    expect(getCampaignSummary(merged).totalStars).toBe(5);
  });

  it("mergePuzzleState unions solvedIds and rewarded days and preserves latest day streak", () => {
    const p1 = PUZZLE_BANK[0].id;
    const p2 = PUZZLE_BANK[1].id;
    const p3 = PUZZLE_BANK[2].id;
    const local = makePuzzle({
      streak: 1,
      bestStreak: 2,
      lastSolvedDay: "2026-12-20",
      solvedIds: [p1, p2],
      dailyRewardedDays: ["2026-12-20", "2026-12-19"],
      dailyAttemptDay: "2026-12-20",
      dailyWrongAttempts: 1,
      totalSolvedCount: 2,
    });
    const remote = makePuzzle({
      streak: 4,
      bestStreak: 4,
      lastSolvedDay: "2026-12-24",
      solvedIds: [p2, p3],
      dailyRewardedDays: ["2026-12-24", "2026-12-20"],
      dailyAttemptDay: "2026-12-24",
      dailyWrongAttempts: 2,
      totalSolvedCount: 5,
    });
    const merged = mergePuzzleState(local, remote);
    expect(merged.solvedIds).toEqual([p2, p3, p1]);
    expect(merged.dailyRewardedDays).toEqual(["2026-12-19", "2026-12-20", "2026-12-24"]);
    expect(merged.lastSolvedDay).toBe("2026-12-24");
    expect(merged.streak).toBe(4);
    expect(merged.bestStreak).toBe(4);
    expect(merged.dailyAttemptDay).toBe("2026-12-24");
    expect(merged.dailyWrongAttempts).toBe(2);
    expect(merged.totalSolvedCount).toBe(5);
  });

  it("mergeRoundRecords deduplicates by composite key and sorts newest first", () => {
    const r1 = makeRoundRecord({ roundNumber: 1, timestamp: 1000 });
    const r1Dup = makeRoundRecord({ roundNumber: 1, timestamp: 1000 });
    const r2 = makeRoundRecord({ roundNumber: 2, timestamp: 3000 });
    const r3 = makeRoundRecord({ roundNumber: 1, timestamp: 2000 });
    const merged = mergeRoundRecords([r1, r3], [r1Dup, r2], 10);
    expect(merged).toEqual([r2, r3, r1]);
  });

  it("mergeProfile restores remote titleKey on empty local and respects newer remote titleKey", () => {
    const restored = mergeProfile(null, { name: "وليد", avatarKey: "female", titleKey: "master", updatedAt: 200 });
    expect(restored.profile).toEqual({ name: "وليد", avatarKey: "female", titleKey: "master", updatedAt: 200 });
    expect(restored.saveLocal).toBe(true);
    expect(restored.upload).toBe(false);

    const local: PlayerProfileData = { name: "قديم", avatarKey: "male", titleKey: "rookie", updatedAt: 100 };
    const keepLocalTitle = mergeProfile(local, { name: "جديد", avatarKey: "male", titleKey: null, updatedAt: 250 });
    expect(keepLocalTitle.profile?.titleKey).toBe("rookie");

    const takeRemoteTitle = mergeProfile(local, { name: "جديد", avatarKey: "male", titleKey: "legend", updatedAt: 250 });
    expect(takeRemoteTitle.profile?.titleKey).toBe("legend");
  });
});

describe("cleared browser login regression", () => {
  it("pulls and restores all cloud domains without overwriting server with empty local 0 XP or default profile", async () => {
    const p1 = PUZZLE_BANK[0].id;
    const remoteProfile = { name: "بطل المجلس", avatarKey: "female", titleKey: "sniper", updatedAt: 5000 };
    const remoteProgress = makeProgression({
      totalXp: 650,
      lastActiveDay: "2026-12-24",
      streak: 5,
      bestStreak: 7,
      avatarFrame: "bronze",
    });
    const remoteCampaign = makeCampaign({
      stages: {
        ...createInitialCampaignState().stages,
        "stage-1": { stars: 3, wins: 1, attempts: 1, bestMargin: 21, firstClearedAt: 1000, xpAwarded: true },
      },
      countedMatchIds: ["camp-1"],
    });
    const remotePuzzle = makePuzzle({
      streak: 3,
      bestStreak: 3,
      lastSolvedDay: "2026-12-24",
      solvedIds: [p1],
      dailyRewardedDays: ["2026-12-24"],
      totalSolvedCount: 1,
    });
    const remoteStats = [makeRoundRecord({ roundNumber: 3, timestamp: 9000 })];

    const saveProfile = vi.fn(async () => undefined);
    const savePartner = vi.fn(async () => undefined);
    const saveProgress = vi.fn(async () => undefined);
    const saveCampaign = vi.fn(async () => undefined);
    const savePuzzles = vi.fn(async () => undefined);
    const saveRoundStats = vi.fn(async () => undefined);

    const transport = {
      logout: async () => undefined,
      deletePartner: async () => undefined,
      getProfile: async () => remoteProfile,
      listPartners: async () => [],
      saveProfile,
      savePartner,
      getProgress: async () => ({ data: JSON.stringify(remoteProgress), totalXp: 650, updatedAt: 5000 }),
      saveProgress,
      getCampaign: async () => ({ data: JSON.stringify(remoteCampaign), totalStars: 3, updatedAt: 5000 }),
      saveCampaign,
      getPuzzles: async () => ({ data: JSON.stringify(remotePuzzle), solvedCount: 1, updatedAt: 5000 }),
      savePuzzles,
      getRoundStats: async () => ({ data: JSON.stringify(remoteStats), totalRounds: 1, updatedAt: 5000 }),
      saveRoundStats,
    };

    let restoredProfile: PlayerProfileData | null = null;
    let restoredStats: RoundRecord[] = [];
    const emptyProgress = makeProgression({ totalXp: 0, lastActiveDay: null });
    const emptyCampaign = createInitialCampaignState();
    const emptyPuzzle = createInitialPuzzleState();

    const [acct, prog, camp, puz, stats] = await Promise.all([
      pullAccountData({
        sessionToken: null,
        allowCookieAuth: true,
        transport,
        loadProfile: async () => null,
        loadPartners: async () => [],
        saveProfile: async (p) => { restoredProfile = p; },
        savePartners: async () => undefined,
      }),
      pullProgressFromCloud({
        sessionToken: null,
        allowCookieAuth: true,
        transport,
        loadProgression: async () => emptyProgress,
      }),
      pullCampaignFromCloud({
        sessionToken: null,
        allowCookieAuth: true,
        transport,
        loadCampaign: async () => emptyCampaign,
      }),
      pullPuzzlesFromCloud({
        sessionToken: null,
        allowCookieAuth: true,
        transport,
        loadPuzzles: async () => emptyPuzzle,
      }),
      pullRoundStatsFromCloud({
        sessionToken: null,
        allowCookieAuth: true,
        transport,
        loadStats: async () => [],
        saveStats: async (records) => { restoredStats = records; },
      }),
    ]);

    expect(acct.pulled).toBe(true);
    expect(restoredProfile).toEqual(remoteProfile);
    expect(prog.state?.totalXp).toBe(650);
    expect(prog.state?.streak).toBe(5);
    expect(camp.state?.stages["stage-1"].stars).toBe(3);
    expect(puz.state?.solvedIds).toEqual([p1]);
    expect(puz.state?.streak).toBe(3);
    expect(restoredStats).toEqual(remoteStats);
    expect(stats.changed).toBe(true);

    // Must NEVER overwrite cloud with empty local state!
    expect(saveProfile).not.toHaveBeenCalled();
    expect(saveProgress).not.toHaveBeenCalled();
    expect(saveCampaign).not.toHaveBeenCalled();
    expect(savePuzzles).not.toHaveBeenCalled();
    expect(saveRoundStats).not.toHaveBeenCalled();
  });
});

describe("server-side monotonic merges, auth, and validation", () => {
  it("saveProgress never downgrades server XP on stale 0 XP push and allows same-XP avatarFrame update", async () => {
    const existing = makeProgression({
      totalXp: 4000,
      lastActiveDay: "2026-12-24",
      streak: 5,
      bestStreak: 5,
      avatarFrame: "bronze",
    });
    vi.spyOn(db, "getPlayerProgress").mockResolvedValue({
      userId: 7,
      data: JSON.stringify(existing),
      totalXp: 4000,
      updatedAt: new Date(),
    });
    const upsertSpy = vi.spyOn(db, "upsertPlayerProgress").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createAuthContext(7));

    const resZero = await caller.tarneeb.saveProgress({
      data: JSON.stringify(makeProgression({ totalXp: 0, lastActiveDay: null })),
    });
    expect(resZero).toEqual({ ok: true, totalXp: 4000 });
    expect(JSON.parse(upsertSpy.mock.calls[0][0].data).totalXp).toBe(4000);
    expect(JSON.parse(upsertSpy.mock.calls[0][0].data).avatarFrame).toBe("bronze");

    const resFrame = await caller.tarneeb.saveProgress({
      data: JSON.stringify({ ...existing, avatarFrame: "gold" }),
    });
    expect(resFrame).toEqual({ ok: true, totalXp: 4000 });
    expect(JSON.parse(upsertSpy.mock.calls[1][0].data).avatarFrame).toBe("gold");
  });

  it("saveProfile accepts and forwards titleKey", async () => {
    const spy = vi.spyOn(db, "upsertPlayerProfile").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createAuthContext(9));
    await caller.tarneeb.saveProfile({ name: "أحمد", avatarKey: "male", titleKey: "master" });
    expect(spy).toHaveBeenCalledWith({
      userId: 9,
      name: "أحمد",
      avatarKey: "male",
      titleKey: "master",
    });
  });

  it("saveEvolvedPersonas merges monotonically keeping higher generation", async () => {
    const baseGenome = genomeFromPersona(AI_PERSONAS.layaan);
    const existing = {
      layaan: {
        genome: baseGenome,
        generation: 5,
        lastFitness: 0.62,
        stagnantGenerations: 0,
        stabilizedAtGeneration: null,
        updatedAt: 500,
        lastNote: null,
      },
    };
    vi.spyOn(db, "getEvolvedPersonas").mockResolvedValue({
      userId: 3,
      data: JSON.stringify(existing),
      updatedAt: new Date(),
    });
    const upsertSpy = vi.spyOn(db, "upsertEvolvedPersonas").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createAuthContext(3));

    await caller.tarneeb.saveEvolvedPersonas({
      data: JSON.stringify({
        layaan: {
          genome: baseGenome,
          generation: 1,
          lastFitness: 0.4,
          stagnantGenerations: 0,
          stabilizedAtGeneration: null,
          updatedAt: 999,
          lastNote: null,
        },
        walid: {
          genome: baseGenome,
          generation: 2,
          lastFitness: 0.55,
          stagnantGenerations: 0,
          stabilizedAtGeneration: null,
          updatedAt: 700,
          lastNote: null,
        },
      }),
    });
    const saved = JSON.parse(upsertSpy.mock.calls[0][0].data) as Record<string, { generation: number }>;
    expect(saved.layaan.generation).toBe(5);
    expect(saved.walid.generation).toBe(2);
  });

  it("enforces UNAUTHORIZED, byte limits, Zod validation, and monotonic merges for campaign/puzzles/stats", async () => {
    const anon = appRouter.createCaller(createAnonContext());
    await expect(anon.tarneeb.getCampaign()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.tarneeb.saveCampaign({ data: "{}" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.tarneeb.getPuzzles()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.tarneeb.savePuzzles({ data: "{}" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.tarneeb.getRoundStats()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anon.tarneeb.saveRoundStats({ data: "[]" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    const caller = appRouter.createCaller(createAuthContext(5));
    await expect(caller.tarneeb.saveCampaign({ data: "x".repeat(MAX_CAMPAIGN_BYTES + 1) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.tarneeb.savePuzzles({ data: "x".repeat(MAX_PUZZLES_BYTES + 1) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.tarneeb.saveRoundStats({ data: "x".repeat(MAX_ROUND_STATS_BYTES + 1) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.tarneeb.savePuzzles({
      data: JSON.stringify(makePuzzle({ solvedIds: ["unknown-puzzle-id"] })),
    })).rejects.toMatchObject({ code: "BAD_REQUEST" });

    const existingCamp = makeCampaign({
      stages: {
        ...createInitialCampaignState().stages,
        "stage-1": { stars: 3, wins: 2, attempts: 2, bestMargin: 19, firstClearedAt: 100, xpAwarded: true },
      },
    });
    vi.spyOn(db, "getPlayerCampaign").mockResolvedValue({
      userId: 5,
      data: JSON.stringify(existingCamp),
      totalStars: 3,
      updatedAt: new Date(),
    });
    const campUpsert = vi.spyOn(db, "upsertPlayerCampaign").mockResolvedValue(undefined);
    const campRes = await caller.tarneeb.saveCampaign({ data: JSON.stringify(createInitialCampaignState()) });
    expect(campRes).toEqual({ ok: true, totalStars: 3 });
    expect(JSON.parse(campUpsert.mock.calls[0][0].data).stages["stage-1"].stars).toBe(3);

    const p1 = PUZZLE_BANK[0].id;
    const p2 = PUZZLE_BANK[1].id;
    vi.spyOn(db, "getPlayerPuzzles").mockResolvedValue({
      userId: 5,
      data: JSON.stringify(makePuzzle({ solvedIds: [p1], totalSolvedCount: 1 })),
      solvedCount: 1,
      updatedAt: new Date(),
    });
    const puzUpsert = vi.spyOn(db, "upsertPlayerPuzzles").mockResolvedValue(undefined);
    const puzRes = await caller.tarneeb.savePuzzles({
      data: JSON.stringify(makePuzzle({ solvedIds: [p2], totalSolvedCount: 1 })),
    });
    expect(puzRes).toEqual({ ok: true, solvedCount: 2 });
    expect(JSON.parse(puzUpsert.mock.calls[0][0].data).solvedIds).toEqual([p1, p2]);

    const r1 = makeRoundRecord({ roundNumber: 1, timestamp: 100 });
    const r2 = makeRoundRecord({ roundNumber: 2, timestamp: 200 });
    vi.spyOn(db, "getPlayerRoundStats").mockResolvedValue({
      userId: 5,
      data: JSON.stringify([r1]),
      totalRounds: 1,
      updatedAt: new Date(),
    });
    const statsUpsert = vi.spyOn(db, "upsertPlayerRoundStats").mockResolvedValue(undefined);
    const statsRes = await caller.tarneeb.saveRoundStats({ data: JSON.stringify([r2]) });
    expect(statsRes).toEqual({ ok: true, totalRounds: 2 });
    expect(JSON.parse(statsUpsert.mock.calls[0][0].data)).toEqual([r2, r1]);
  });
});

describe("schema migration and controller wiring contracts", () => {
  it("declares titleKey and all 3 new tables in schema.ts and 0005 SQL", () => {
    const schema = read("drizzle/schema.ts");
    const sql = read("drizzle/0005_full_account_cloud_sync.sql");
    for (const token of ["titleKey", "player_campaign", "player_puzzles", "player_round_stats"]) {
      expect(schema).toContain(token);
      expect(sql).toContain(token);
    }
  });

  it("removes push-before-pull syncLocalGuestDataAfterAuth and reloads records after refresh", () => {
    const controller = read("hooks/useAccountController.ts");
    expect(controller).not.toContain("syncLocalGuestDataAfterAuth");
    expect(controller).toContain("ensureDefaultProfileIfMissing");
    expect(controller).toContain("pullCampaignFromCloud");
    expect(controller).toContain("pullPuzzlesFromCloud");
    expect(controller).toContain("pullRoundStatsFromCloud");
    expect(controller).toContain("records: freshRecords");

    const loginIdx = controller.indexOf("const loginWithCredentials =");
    const loginBlock = controller.slice(loginIdx, loginIdx + 800);
    expect(loginBlock.indexOf("await refresh();")).toBeLessThan(
      loginBlock.indexOf("await ensureDefaultProfileIfMissing("),
    );
  });
});
