import { readFileSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import { createServer } from "node:http";
import { SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";

import type { User } from "../drizzle/schema";
import { appRouter } from "../server/routers";
import { registerLocalAuthRoutes, hashPassword } from "../server/_core/local-auth";
import { SDKServer } from "../server/_core/sdk";
import { ENV } from "../server/_core/env";
import {
  assertCanChangeAdminRole,
  assertCanChangeAdminSuspension,
  assertCanDeleteAdminUser,
  claimPlayerInboxGift,
  sendPlayerInboxMessage,
} from "../server/admin-db";
import {
  escapeCsvCell,
  hasAdminCapability,
  isStaffRole,
  isSuperAdminRole,
} from "../shared/admin-rbac";
import {
  isRewardGranted,
  isRewardUnlocked,
} from "../lib/tarneeb/progression/rewards";
import {
  isAvatarFrameUnlocked,
  isCardBackUnlocked,
  isThemePackUnlocked,
  lockedCosmeticsPatch,
} from "../lib/tarneeb/progression/cosmetics";
import {
  applyTitleRewardOverrides,
  getUnlockedTitles,
} from "../lib/tarneeb/player-titles";
import { summarizeCareer } from "../lib/tarneeb/career-stats";
import { createInitialProgression } from "../lib/tarneeb/progression/state";

function makeUser(overrides: Partial<User> = {}): User {
  const now = new Date();
  return {
    id: 10,
    openId: "local:user-10",
    username: "player10",
    name: "لاعب 10",
    email: "p10@example.com",
    phone: "+970599000010",
    phoneCountryCode: "PS",
    passwordHash: "scrypt$16384$8$1$aa$bb",
    loginMethod: "local",
    role: "user",
    status: "active",
    tokenVersion: 1,
    leaderboardHidden: 0,
    suspendedAt: null,
    suspendedUntil: null,
    suspensionReason: null,
    chatMutedUntil: null,
    chatMuteReason: null,
    adminNotes: null,
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    ...overrides,
  };
}

function makeCaller(user: User | null) {
  return appRouter.createCaller({
    req: {} as any,
    res: { clearCookie: vi.fn() } as any,
    user,
  });
}

describe("LiveOps V4 Batch 4 — RBAC capability matrix and tRPC procedures", () => {
  it("classifies roles and capabilities accurately", () => {
    expect(isStaffRole("user")).toBe(false);
    expect(isStaffRole("moderator")).toBe(true);
    expect(isStaffRole("admin")).toBe(true);

    expect(isSuperAdminRole("user")).toBe(false);
    expect(isSuperAdminRole("moderator")).toBe(false);
    expect(isSuperAdminRole("admin")).toBe(true);

    expect(hasAdminCapability("moderator", "view_dashboard")).toBe(true);
    expect(hasAdminCapability("moderator", "moderate_players")).toBe(true);
    expect(hasAdminCapability("moderator", "close_rooms")).toBe(true);
    expect(hasAdminCapability("moderator", "send_notice")).toBe(true);
    expect(hasAdminCapability("moderator", "manage_roles")).toBe(false);
    expect(hasAdminCapability("moderator", "delete_users")).toBe(false);
    expect(hasAdminCapability("moderator", "manage_grants")).toBe(false);
    expect(hasAdminCapability("moderator", "send_gift")).toBe(false);
    expect(hasAdminCapability("moderator", "bulk_actions")).toBe(false);
    expect(hasAdminCapability("moderator", "export_csv")).toBe(false);
    expect(hasAdminCapability("moderator", "edit_config")).toBe(false);

    expect(hasAdminCapability("admin", "manage_roles")).toBe(true);
    expect(hasAdminCapability("admin", "export_csv")).toBe(true);
    expect(hasAdminCapability("user", "view_dashboard")).toBe(false);
  });

  it("enforces staffProcedure vs adminProcedure on tRPC endpoints", async () => {
    const anonCaller = makeCaller(null);
    const userCaller = makeCaller(makeUser({ id: 20, role: "user" }));
    const modCaller = makeCaller(makeUser({ id: 30, role: "moderator" }));
    const adminCaller = makeCaller(makeUser({ id: 40, role: "admin" }));

    await expect(anonCaller.admin.listActiveRooms()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(userCaller.admin.listActiveRooms()).rejects.toMatchObject({ code: "FORBIDDEN" });

    // Moderator can access staffProcedure routes
    const modRooms = await modCaller.admin.listActiveRooms();
    expect(modRooms.totals.total).toBeGreaterThanOrEqual(0);

    // Moderator is rejected from Super Admin adminProcedure routes
    await expect(modCaller.admin.changeUserRole({ userId: 20, role: "moderator" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(modCaller.admin.deleteUser({ userId: 20 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(modCaller.admin.grantPlayerReward({ userId: 20, rewardId: "vip-all" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(modCaller.admin.bulkUserAction({ userIds: [20], action: "suspend" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(modCaller.admin.exportUsersCsv()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(modCaller.admin.listActiveRooms()).resolves.toBeDefined();

    // Super Admin can access both
    const adminRooms = await adminCaller.admin.listActiveRooms();
    expect(adminRooms.totals.total).toBeGreaterThanOrEqual(0);

    // Unauthenticated player endpoints require authentication
    await expect(anonCaller.tarneeb.getMyGrants()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(anonCaller.tarneeb.listMyInbox()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("blocks moderators from acting on admin/moderator accounts and preserves last super admin", () => {
    expect(() =>
      assertCanChangeAdminRole({
        actorUserId: 30,
        actorRole: "moderator",
        targetUserId: 20,
        currentRole: "user",
        currentStatus: "active",
        nextRole: "moderator",
        activeAdminCount: 1,
      }),
    ).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));

    expect(() =>
      assertCanChangeAdminSuspension({
        actorUserId: 30,
        actorRole: "moderator",
        targetUserId: 40,
        currentRole: "admin",
        currentStatus: "active",
        suspend: true,
        activeAdminCount: 2,
      }),
    ).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));

    expect(() =>
      assertCanChangeAdminSuspension({
        actorUserId: 30,
        actorRole: "moderator",
        targetUserId: 31,
        currentRole: "moderator",
        currentStatus: "active",
        suspend: true,
        activeAdminCount: 2,
      }),
    ).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));

    expect(() =>
      assertCanDeleteAdminUser({
        actorUserId: 30,
        actorRole: "moderator",
        targetUserId: 20,
        currentRole: "user",
        currentStatus: "active",
        activeAdminCount: 1,
      }),
    ).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));

    expect(() =>
      assertCanChangeAdminRole({
        actorUserId: 41,
        actorRole: "admin",
        targetUserId: 40,
        currentRole: "admin",
        currentStatus: "active",
        nextRole: "moderator",
        activeAdminCount: 1,
      }),
    ).toThrowError(expect.objectContaining({ code: "LAST_ADMIN" }));
  });
});

describe("LiveOps V4 Batch 4 — tokenVersion revocation & timed suspension expiry", () => {
  const secret = "test-secret-for-batch4-at-least-32-chars-long!!";

  it("embeds tv in new JWTs and defaults legacy JWTs without tv to 1", async () => {
    const sdk = new SDKServer(undefined, () => secret);
    const tokenV3 = await sdk.createSessionToken("local:abc", { name: "Ali", tokenVersion: 3 });
    const parsedV3 = await sdk.verifySession(tokenV3);
    expect(parsedV3?.tv).toBe(3);

    // Craft a legacy JWT without `tv`
    const legacyKey = new TextEncoder().encode(secret);
    const legacyJwt = await new SignJWT({ openId: "local:legacy", appId: ENV.appId || "tarneeb-arabic", name: "Old" })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setExpirationTime(Math.floor(Date.now() / 1000) + 3600)
      .sign(legacyKey);
    const parsedLegacy = await sdk.verifySession(legacyJwt);
    expect(parsedLegacy?.tv).toBe(1);
  });

  it("auto-clears expired timed suspensions on login and blocks active future suspensions with UTC expiry", async () => {
    const passwordHash = await hashPassword("Pass1234!");
    const expiredUser = makeUser({
      id: 50,
      username: "expireduser",
      passwordHash,
      status: "suspended",
      suspendedAt: new Date(Date.now() - 48 * 3600_000),
      suspendedUntil: new Date(Date.now() - 3600_000),
      suspensionReason: "إيقاف منتهي",
    });
    const activeSuspendedUser = makeUser({
      id: 51,
      username: "futureuser",
      passwordHash,
      status: "suspended",
      suspendedAt: new Date(),
      suspendedUntil: new Date(Date.now() + 24 * 3600_000),
      suspensionReason: "إيقاف مؤقت",
    });

    const clearedIds: number[] = [];
    const app = express();
    app.use(express.json());
    registerLocalAuthRoutes(app, {
      getUserByUsername: async (u) =>
        u === expiredUser.username
          ? expiredUser
          : u === activeSuspendedUser.username
            ? activeSuspendedUser
            : undefined,
      getUserByEmail: async () => undefined,
      getUserByPhone: async () => undefined,
      createLocalUser: async () => undefined,
      upsertUser: async () => undefined,
      upsertPlayerProfile: async () => undefined,
      updateUserPasswordHash: async () => undefined,
      clearExpiredUserSuspension: async (id) => {
        clearedIds.push(id);
      },
      createSessionToken: async (_openId, opts) => `tok-tv-${opts.tokenVersion ?? 1}`,
      authenticateRequest: async () => {
        throw new Error("unused");
      },
    });

    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const addr = server.address() as { port: number };
      const r1 = await fetch(`http://127.0.0.1:${addr.port}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: "expireduser", password: "Pass1234!" }),
      });
      expect(r1.status).toBe(200);
      expect(clearedIds).toEqual([50]);

      const r2 = await fetch(`http://127.0.0.1:${addr.port}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: "futureuser", password: "Pass1234!" }),
      });
      expect(r2.status).toBe(403);
      const body2 = (await r2.json()) as { error: string };
      expect(body2.error).toContain("إيقاف مؤقت");
      expect(body2.error).toContain("UTC");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("LiveOps V4 Batch 4 — VIP grants, CSV safety, and atomic gift claims", () => {
  it("unlocks individual rewards, campaign-champion, and vip-all cosmetics/titles", () => {
    expect(isRewardGranted("theme-second", ["vip-all"])).toBe(true);
    expect(isRewardGranted("theme-second", ["theme-desert"])).toBe(false);
    expect(isRewardUnlocked("theme-second", 1, undefined, ["theme-second"])).toBe(true);
    expect(isThemePackUnlocked("midnight", 1, undefined, ["vip-all"])).toBe(true);
    expect(isCardBackUnlocked("palace", 1, undefined, ["back-third"])).toBe(true);
    expect(isAvatarFrameUnlocked("diamond", 1, undefined, ["frame-diamond"])).toBe(true);

    const patch = lockedCosmeticsPatch(
      { themePack: "majesty", cardBackOverride: "palace", avatarFrame: "diamond" },
      1,
      undefined,
      ["vip-all"],
    );
    expect(patch).toEqual({});

    const titles = getUnlockedTitles(summarizeCareer([]), 1, undefined, ["campaign-champion", "title-sheikh"]);
    expect(titles.find((t) => t.key === "council-champion")?.unlocked).toBe(true);
    expect(titles.find((t) => t.key === "sheikh")?.unlocked).toBe(true);

    const overridden = applyTitleRewardOverrides(
      getUnlockedTitles(summarizeCareer([]), 1),
      1,
      undefined,
      ["vip-all"],
    );
    expect(overridden.find((t) => t.key === "sheikh")?.unlocked).toBe(true);
  });

  it("escapes CSV cells and neutralizes formula injection", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell("\tfoo")).toBe("'\tfoo");
    expect(escapeCsvCell('hello, "world"')).toBe('"hello, ""world"""');
    expect(escapeCsvCell("normal")).toBe("normal");
    expect(escapeCsvCell(null)).toBe("");
  });

  it("claims gifts atomically once, rejects double claims and expired gifts, and blocks moderator gifts", async () => {
    await expect(
      sendPlayerInboxMessage(30, "moderator", {
        userId: 10,
        kind: "gift",
        title: "هدية",
        body: "اختبار",
        giftXp: 100,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const inboxRows = [
      {
        id: "msg-1",
        userId: 10,
        kind: "gift" as const,
        title: "مكافأة موسم",
        body: "شكرًا لمشاركتك",
        giftXp: 250,
        giftRewardId: "frame-gold",
        sentBy: 40,
        readAt: null as Date | null,
        claimedAt: null as Date | null,
        expiresAt: new Date(Date.now() + 3600_000),
        createdAt: new Date(),
      },
      {
        id: "msg-expired",
        userId: 10,
        kind: "gift" as const,
        title: "هدية قديمة",
        body: "منتهية",
        giftXp: 100,
        giftRewardId: null,
        sentBy: 40,
        readAt: null as Date | null,
        claimedAt: null as Date | null,
        expiresAt: new Date(Date.now() - 3600_000),
        createdAt: new Date(),
      },
    ];
    let savedProgress: { userId: number; data: string; totalXp: number } = {
      userId: 10,
      data: JSON.stringify(createInitialProgression()),
      totalXp: 0,
    };
    const grants: Array<Record<string, unknown>> = [];
    const audits: Array<Record<string, unknown>> = [];

    const makeFakeDb = () => {
      let selectIdx = 0;
      const runTx = async (cb: (tx: any) => Promise<any>) => {
        const tx = {
          select: () => ({
            from: (tbl: any) => {
              const name = tbl?.[Symbol.for("drizzle:Name")] ?? "";
              return {
                where: () => ({
                  limit: () => ({
                    for: async () => {
                      if (String(name) === "player_progress") return [savedProgress];
                      const targetId = selectIdx === 0 ? "msg-1" : selectIdx === 1 ? "msg-1" : "msg-expired";
                      selectIdx++;
                      return inboxRows.filter((r) => r.id === targetId);
                    },
                  }),
                }),
              };
            },
          }),
          update: () => ({
            set: (vals: any) => ({
              where: async () => {
                inboxRows[0].claimedAt = vals.claimedAt;
                inboxRows[0].readAt = vals.readAt;
              },
            }),
          }),
          insert: (tbl: any) => ({
            values: (vals: any) => {
              const name = String(tbl?.[Symbol.for("drizzle:Name")] ?? "");
              if (name === "player_grants") grants.push(vals);
              else if (name === "admin_audit_logs") audits.push(vals);
              else if (name === "player_progress") {
                savedProgress = vals;
              }
              return {
                onDuplicateKeyUpdate: async ({ set }: any) => {
                  savedProgress = { ...savedProgress, ...set };
                },
              };
            },
          }),
        };
        return cb(tx);
      };
      return { transaction: runTx } as any;
    };

    const fakeDb = makeFakeDb();
    const claimed = await claimPlayerInboxGift(10, "msg-1", fakeDb);
    expect(claimed.ok).toBe(true);
    expect(claimed.claimedXp).toBe(250);
    expect(claimed.claimedRewardId).toBe("frame-gold");
    expect(savedProgress.totalXp).toBe(250);
    expect(grants.length).toBe(1);
    expect(audits.length).toBe(1);

    // Second claim must fail with CONFLICT
    await expect(claimPlayerInboxGift(10, "msg-1", fakeDb)).rejects.toMatchObject({ code: "CONFLICT" });
    // Expired gift must fail with CONFLICT
    await expect(claimPlayerInboxGift(10, "msg-expired", fakeDb)).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("LiveOps V4 Batch 4 — Migration 0011 and UI wiring contracts", () => {
  it("keeps migration 0011 strictly additive with zero DROP statements", () => {
    const sql = readFileSync(join(process.cwd(), "drizzle/0011_admin_v4_crm_rbac_inbox.sql"), "utf8");
    expect(sql).toContain("CREATE TABLE `player_grants`");
    expect(sql).toContain("CREATE TABLE `player_inbox_messages`");
    expect(sql).toContain("tokenVersion");
    expect(sql).toContain("suspendedUntil");
    expect(sql).toContain("chatMutedUntil");
    expect(sql).toContain("adminNotes");
    expect(sql).toContain("'moderator'");
    expect(sql.toUpperCase()).not.toContain("DROP ");
  });

  it("wires live account provider, inbox sheet, chat mute, staff gate, and admin CRM/analytics", () => {
    const layout = readFileSync(join(process.cwd(), "app/_layout.tsx"), "utf8");
    const account = readFileSync(join(process.cwd(), "app/(tabs)/account.tsx"), "utf8");
    const index = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    const adminApp = readFileSync(join(process.cwd(), "admin-web/src/App.tsx"), "utf8");
    const usersTab = readFileSync(join(process.cwd(), "admin-web/src/tabs/UsersTab.tsx"), "utf8");

    expect(layout).toContain("PlayerAccountLiveProvider");
    expect(account).toContain("PlayerInboxSheet");
    expect(account).toContain('user.role === "admin" || user.role === "moderator"');
    expect(index).toContain("roomChatEnabled={features.roomChatEnabled && !isChatMutedByAdmin}");
    expect(adminApp).toContain("PlayerDetailDrawer");
    expect(adminApp).toContain("AnalyticsTab");
    expect(adminApp).toContain("isStaffRole");
    expect(usersTab).toContain("تصدير CSV");
    expect(usersTab).toContain("ملف اللاعب");
  });
});
