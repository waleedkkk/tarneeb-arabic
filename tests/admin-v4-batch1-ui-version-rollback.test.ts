import express from "express";
import { createServer } from "node:http";
import { describe, expect, it } from "vitest";

import type { User } from "../drizzle/schema";
import { registerLocalAuthRoutes, validateRegistrationInput, type LocalAuthDeps } from "../server/_core/local-auth";
import { appRouter } from "../server/routers";
import {
  DEFAULT_GAME_ADMIN_CONFIG,
  compareSemver,
  gameAdminConfigSchema,
  isSafeHttpsUrl,
  isSafePublicOrMediaUrl,
  isScheduledWindowActive,
  normalizeGameAdminConfig,
  parseLinesDraft,
  resolveAppUpdateStatus,
  summarizeConfigDiff,
  type GameAdminConfig,
} from "../shared/game-admin-config";

function makeCaller(user: User | null) {
  return appRouter.createCaller({
    req: { headers: {}, protocol: "https" } as any,
    res: { clearCookie: () => undefined } as any,
    user,
  });
}

function makeUser(role: "user" | "admin"): User {
  const now = new Date();
  return {
    id: role === "admin" ? 1 : 2,
    openId: `local:${role}`,
    username: role,
    name: role,
    email: `${role}@tarneeb.ps`,
    phone: null,
    phoneCountryCode: null,
    passwordHash: "scrypt$16384$8$1$00$00",
    loginMethod: "local",
    role,
    status: "active",
    leaderboardHidden: 0,
    suspendedAt: null,
    tokenVersion: 1,
    suspendedUntil: null,
    suspensionReason: null,
    chatMutedUntil: null,
    chatMuteReason: null,
    adminNotes: null,
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
  };
}

describe("LiveOps V4 Batch 1 — URL, color, SemVer, scheduling & diff helpers", () => {
  it("validates safe URLs and rejects javascript:, data:, http://, and traversal", () => {
    expect(isSafePublicOrMediaUrl("/api/media/abc-123")).toBe(true);
    expect(isSafePublicOrMediaUrl("https://tarneb.duckdns.org/logo.png")).toBe(true);
    expect(isSafePublicOrMediaUrl("/api/media/../secret")).toBe(false);
    expect(isSafePublicOrMediaUrl("javascript:alert(1)")).toBe(false);
    expect(isSafePublicOrMediaUrl("data:image/svg+xml,<svg/>")).toBe(false);
    expect(isSafePublicOrMediaUrl("http://example.com/a.png")).toBe(false);
    expect(isSafeHttpsUrl("https://user:pass@example.com/file.apk")).toBe(false);
  });

  it("evaluates scheduled windows accurately", () => {
    const t0 = Date.parse("2026-12-25T10:00:00Z");
    const t1 = Date.parse("2026-12-25T12:00:00Z");
    const t2 = Date.parse("2026-12-25T14:00:00Z");
    expect(isScheduledWindowActive(false, null, null, t1)).toBe(false);
    expect(isScheduledWindowActive(true, null, null, t1)).toBe(true);
    expect(isScheduledWindowActive(true, "2026-12-25T11:00:00Z", "2026-12-25T13:00:00Z", t0)).toBe(false);
    expect(isScheduledWindowActive(true, "2026-12-25T11:00:00Z", "2026-12-25T13:00:00Z", t1)).toBe(true);
    expect(isScheduledWindowActive(true, "2026-12-25T11:00:00Z", "2026-12-25T13:00:00Z", t2)).toBe(false);
  });

  it("compares SemVer and resolves optional vs force updates", () => {
    expect(compareSemver("1.0.9", "1.0.10")).toBe(-1);
    expect(compareSemver("1.0.47", "1.0.47")).toBe(0);
    expect(compareSemver("2.0.0", "1.9.9")).toBe(1);

    const cfg = {
      minSupportedVersion: "1.0.45",
      latestVersion: "1.0.47",
      updateMode: "force" as const,
      androidDownloadUrl: "https://example.com/app.apk",
      releaseNotes: "تحديث جديد",
    };
    expect(resolveAppUpdateStatus({ ...cfg, updateMode: "off" }, "1.0.1")).toBe("none");
    expect(resolveAppUpdateStatus(cfg, "1.0.44")).toBe("force");
    expect(resolveAppUpdateStatus(cfg, "1.0.45")).toBe("optional");
    expect(resolveAppUpdateStatus(cfg, "1.0.47")).toBe("none");
    expect(resolveAppUpdateStatus({ ...cfg, updateMode: "optional" }, "1.0.1")).toBe("optional");
  });

  it("parses line drafts and summarizes config diffs in Arabic", () => {
    expect(parseLinesDraft("  نصيحة 1 \n\n نصيحة 2  \r\n", 2, 10)).toEqual(["نصيحة 1", "نصيحة 2"]);
    expect(summarizeConfigDiff(DEFAULT_GAME_ADMIN_CONFIG, DEFAULT_GAME_ADMIN_CONFIG)).toContain("بلا فروق");
    const next: GameAdminConfig = {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      ui: {
        ...DEFAULT_GAME_ADMIN_CONFIG.ui,
        home: { ...DEFAULT_GAME_ADMIN_CONFIG.ui.home, eyebrow: "رمضان كريم" },
      },
      appVersion: {
        ...DEFAULT_GAME_ADMIN_CONFIG.appVersion,
        updateMode: "optional",
      },
    };
    const summary = summarizeConfigDiff(DEFAULT_GAME_ADMIN_CONFIG, next);
    expect(summary).toContain("الواجهات والهوية");
    expect(summary).toContain("بوابة الإصدار");
  });
});

describe("LiveOps V4 Batch 1 — normalizeGameAdminConfig & strict Zod schema", () => {
  it("merges legacy V3 config JSON cleanly and sanitizes invalid V4 values", () => {
    const legacyV3 = {
      maintenance: { enabled: true, message: "صيانة" },
      announcement: { enabled: false, id: "a1", title: "", message: "", tone: "gold", dismissible: true },
      features: { networkRoomsEnabled: false },
      defaults: { targetScore: 41 },
      ui: {
        home: {
          customLogoUrl: "javascript:alert(1)",
          customBackdropUrl: "http://insecure.example/bg.png",
          promoCard: { actionUrl: "data:text/html,hi" },
        },
        bootSplash: {
          accentColor: "gold",
          inAppOverlayMinMs: 99999,
        },
      },
      appVersion: {
        minSupportedVersion: "bad",
        latestVersion: "2.0.0",
        androidDownloadUrl: "http://example.com/a.apk",
      },
    };
    const normalized = normalizeGameAdminConfig(legacyV3);
    expect(normalized.maintenance.startsAt).toBeNull();
    expect(normalized.announcement.endsAt).toBeNull();
    expect(normalized.features.networkRoomsEnabled).toBe(false);
    expect(normalized.defaults.targetScore).toBe(41);
    expect(normalized.ui.home.customLogoUrl).toBeNull();
    expect(normalized.ui.home.customBackdropUrl).toBeNull();
    expect(normalized.ui.home.promoCard.actionUrl).toBe("");
    expect(normalized.ui.bootSplash.accentColor).toBeNull();
    expect(normalized.ui.bootSplash.inAppOverlayMinMs).toBe(2500);
    expect(normalized.appVersion.minSupportedVersion).toBe("1.0.0");
    expect(normalized.appVersion.latestVersion).toBe("2.0.0");
    expect(normalized.appVersion.androidDownloadUrl).toBe("");
    expect(gameAdminConfigSchema.safeParse(normalized).success).toBe(true);
  });

  it("rejects unknown keys and invalid URLs/colors/SemVer under strict schema", () => {
    expect(gameAdminConfigSchema.safeParse(DEFAULT_GAME_ADMIN_CONFIG).success).toBe(true);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        ui: { ...DEFAULT_GAME_ADMIN_CONFIG.ui, extra: true },
      }).success,
    ).toBe(false);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        ui: {
          ...DEFAULT_GAME_ADMIN_CONFIG.ui,
          bootSplash: { ...DEFAULT_GAME_ADMIN_CONFIG.ui.bootSplash, accentColor: "not-hex" },
        },
      }).success,
    ).toBe(false);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        appVersion: { ...DEFAULT_GAME_ADMIN_CONFIG.appVersion, latestVersion: "v1.0" },
      }).success,
    ).toBe(false);
  });
});

describe("LiveOps V4 Batch 1 — authPolicy enforcement on validation & HTTP register", () => {
  it("supports optional/hidden email & phone and configurable minPasswordLength", () => {
    const strict = validateRegistrationInput(
      { username: "player1", password: "secret" },
      DEFAULT_GAME_ADMIN_CONFIG.ui.authPolicy,
    );
    expect(strict.ok).toBe(false);

    const relaxedPolicy = {
      emailRequirement: "optional" as const,
      phoneRequirement: "hidden" as const,
      fallbackCountryIso: "JO",
      minPasswordLength: 8,
      postRegisterWelcomeNote: "",
    };
    const shortPwd = validateRegistrationInput({ username: "player1", password: "secret" }, relaxedPolicy);
    expect(shortPwd.ok).toBe(false);
    if (!shortPwd.ok) expect(shortPwd.error).toContain("8");

    const ok = validateRegistrationInput(
      { username: "player1", phone: "0791234567", password: "strongPassword1" },
      relaxedPolicy,
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.email).toBeNull();
      expect(ok.data.phone).toBeNull();
      expect(ok.data.phoneCountryCode).toBeNull();
    }
  });

  it("registers user via POST /api/auth/register when email & phone are optional/hidden", async () => {
    const createdUsers: User[] = [];
    const customConfig: GameAdminConfig = {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      ui: {
        ...DEFAULT_GAME_ADMIN_CONFIG.ui,
        authPolicy: {
          emailRequirement: "optional",
          phoneRequirement: "hidden",
          fallbackCountryIso: "JO",
          minPasswordLength: 8,
          postRegisterWelcomeNote: "",
        },
      },
    };
    const deps: LocalAuthDeps = {
      getUserByUsername: async () => undefined,
      getUserByEmail: async () => {
        throw new Error("should not query email when null");
      },
      getUserByPhone: async () => {
        throw new Error("should not query phone when null");
      },
      createLocalUser: async (input) => {
        const now = new Date();
        const user: User = {
          id: createdUsers.length + 1,
          openId: input.openId,
          username: input.username,
          name: input.name,
          email: input.email,
          phone: input.phone,
          phoneCountryCode: input.phoneCountryCode,
          passwordHash: input.passwordHash,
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
          createdAt: now,
          updatedAt: now,
          lastSignedIn: now,
        };
        createdUsers.push(user);
        return user;
      },
      upsertUser: async () => undefined,
      upsertPlayerProfile: async () => undefined,
      updateUserPasswordHash: async () => undefined,
      createSessionToken: async (openId) => `tok:${openId}`,
      authenticateRequest: async () => {
        throw new Error("unused");
      },
      getConfig: async () => customConfig,
    };

    const app = express();
    app.use(express.json());
    registerLocalAuthRoutes(app, deps);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as { port: number };
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "guest_upgrade", password: "longPassword99" }),
      });
      expect(res.status).toBe(201);
      expect(createdUsers).toHaveLength(1);
      expect(createdUsers[0]?.email).toBeNull();
      expect(createdUsers[0]?.phone).toBeNull();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("LiveOps V4 Batch 1 — config history & rollback authorization", () => {
  it("forbids non-admin and unauthenticated callers from listConfigHistory and rollbackConfig", async () => {
    for (const caller of [makeCaller(null), makeCaller(makeUser("user"))]) {
      await expect(caller.admin.listConfigHistory({ limit: 10 })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        caller.admin.rollbackConfig({ historyId: 1, reason: "test" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });
});
