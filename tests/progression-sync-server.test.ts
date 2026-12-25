import { TRPCError } from "@trpc/server";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "../server/routers";
import * as db from "../server/db";
import type { TrpcContext } from "../server/_core/context";
import { createInitialProgression, type ProgressionState } from "../lib/tarneeb/progression/state";
import { MAX_PROGRESS_BYTES } from "../lib/tarneeb/progression/schema";

function createAuthContext(userId: number): TrpcContext {
  return {
    user: {
      id: userId,
      openId: `open-${userId}`,
      username: null,
      email: `u${userId}@example.com`,
      name: `Player ${userId}`,
      phone: null,
      phoneCountryCode: null,
      passwordHash: null,
      loginMethod: "manus",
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

function validProgress(patch: Partial<ProgressionState> = {}): ProgressionState {
  return {
    ...createInitialProgression(),
    totalXp: 420,
    seededAt: 1_700_000_000_000,
    lastActiveDay: "2026-12-22",
    streak: 3,
    bestStreak: 5,
    freezeWeek: "W-2026-12-19",
    day: {
      key: "2026-12-22",
      xp: 80,
      challenges: [
        { id: "play-3", progress: 2, completed: false },
        { id: "make-1", progress: 1, completed: true },
      ],
    },
    week: {
      key: "W-2026-12-19",
      challenge: { id: "w-win-3", progress: 1, completed: false },
    },
    countedRoundKeys: ["r1", "r2"],
    countedMatchIds: ["m1"],
    bests: {
      bestBidMade: 10,
      bestRoundWinStreak: 4,
      currentRoundWinStreak: 2,
      mostXpInDay: 120,
    },
    avatarFrame: "bronze",
    ...patch,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("tarneeb progression server tRPC security & validation", () => {
  it("rejects unauthenticated getProgress and saveProgress with UNAUTHORIZED", async () => {
    const anon = appRouter.createCaller(createAnonContext());
    await expect(anon.tarneeb.getProgress()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      anon.tarneeb.saveProgress({ data: JSON.stringify(validProgress()) }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects oversized ASCII (>16KB) and multi-byte UTF-8 (>16KB) payloads with BAD_REQUEST", async () => {
    const spy = vi.spyOn(db, "upsertPlayerProgress").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createAuthContext(1));

    const bigAscii = JSON.stringify({ ...validProgress(), countedRoundKeys: ["a".repeat(MAX_PROGRESS_BYTES)] });
    await expect(caller.tarneeb.saveProgress({ data: bigAscii })).rejects.toMatchObject({ code: "BAD_REQUEST" });

    // Under 16384 UTF-16 chars, over 16384 UTF-8 bytes ("أ" is 2 bytes in UTF-8)
    const multiByteJson = JSON.stringify({
      ...validProgress(),
      countedRoundKeys: Array.from({ length: 50 }, () => "أ".repeat(120)),
      pad: "أ".repeat(3000),
    });
    expect(multiByteJson.length).toBeLessThanOrEqual(MAX_PROGRESS_BYTES);
    expect(Buffer.byteLength(multiByteJson, "utf8")).toBeGreaterThan(MAX_PROGRESS_BYTES);

    await expect(caller.tarneeb.saveProgress({ data: multiByteJson })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    ["invalid JSON", "not-json"],
    ["negative totalXp", JSON.stringify({ ...validProgress(), totalXp: -1 })],
    ["negative streak", JSON.stringify({ ...validProgress(), streak: -5 })],
    ["overflow totalXp", JSON.stringify({ ...validProgress(), totalXp: 99_999_999 })],
    [
      "unknown challenge id",
      JSON.stringify({
        ...validProgress(),
        day: { key: "2026-12-22", xp: 10, challenges: [{ id: "hacked-challenge", progress: 1, completed: false }] },
      }),
    ],
    [
      "challenge progress exceeding target",
      JSON.stringify({
        ...validProgress(),
        day: { key: "2026-12-22", xp: 10, challenges: [{ id: "play-3", progress: 99, completed: true }] },
      }),
    ],
    ["invalid calendar day", JSON.stringify({ ...validProgress(), lastActiveDay: "2026-02-31" })],
    ["invalid week key", JSON.stringify({ ...validProgress(), freezeWeek: "W-2026-99-99" })],
    ["invalid avatarFrame", JSON.stringify({ ...validProgress(), avatarFrame: "platinum" })],
    ["extra unknown property", JSON.stringify({ ...validProgress(), userId: 999 })],
    [
      "bestBidMade > 13",
      JSON.stringify({
        ...validProgress(),
        bests: { bestBidMade: 14, bestRoundWinStreak: 0, currentRoundWinStreak: 0, mostXpInDay: 0 },
      }),
    ],
  ])("rejects %s with BAD_REQUEST without touching DB", async (_label, data) => {
    const spy = vi.spyOn(db, "upsertPlayerProgress").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createAuthContext(1));
    let caught: unknown;
    try {
      await caller.tarneeb.saveProgress({ data });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TRPCError);
    expect((caught as TRPCError).code).toBe("BAD_REQUEST");
    expect(spy).not.toHaveBeenCalled();
  });

  it("accepts a valid ProgressionState and writes under ctx.user.id with server-derived totalXp", async () => {
    const spy = vi.spyOn(db, "upsertPlayerProgress").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createAuthContext(42));
    const payload = validProgress({ totalXp: 777 });

    const res = await caller.tarneeb.saveProgress({ data: JSON.stringify(payload) });
    expect(res).toEqual({ ok: true, totalXp: 777 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({
      userId: 42,
      data: JSON.stringify(payload),
      totalXp: 777,
    });
  });

  it("isolates getProgress per authenticated user", async () => {
    const spy = vi.spyOn(db, "getPlayerProgress").mockResolvedValue(undefined);
    const caller1 = appRouter.createCaller(createAuthContext(1));
    const caller2 = appRouter.createCaller(createAuthContext(2));
    await caller1.tarneeb.getProgress();
    await caller2.tarneeb.getProgress();
    expect(spy).toHaveBeenNthCalledWith(1, 1);
    expect(spy).toHaveBeenNthCalledWith(2, 2);
  });

  it("DB helpers return safely when DATABASE_URL is unset", async () => {
    await expect(db.getPlayerProgress(1)).resolves.toBeUndefined();
    await expect(
      db.upsertPlayerProgress({ userId: 1, data: JSON.stringify(validProgress()), totalXp: 100 }),
    ).resolves.toBeUndefined();
  });

  it("defines player_progress in drizzle schema and migration SQL", () => {
    const root = process.cwd();
    const schema = readFileSync(join(root, "drizzle/schema.ts"), "utf8");
    expect(schema).toContain("player_progress");
    const sqlFiles = readdirSync(join(root, "drizzle")).filter((f) => f.endsWith(".sql") && f.startsWith("0002_"));
    expect(sqlFiles.length).toBeGreaterThan(0);
    const sql = readFileSync(join(root, "drizzle", sqlFiles[0]), "utf8");
    expect(sql).toContain("CREATE TABLE `player_progress`");
  });
});
