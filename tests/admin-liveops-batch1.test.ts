import express from "express";
import { readFileSync } from "fs";
import { createServer } from "http";
import { join } from "path";
import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_GAME_ADMIN_CONFIG,
  gameAdminConfigSchema,
  normalizeGameAdminConfig,
  type GameAdminConfig,
} from "../shared/game-admin-config";
import type { User } from "../drizzle/schema";
import { invalidateGameAdminConfigCache, setGameAdminConfigCacheForTests } from "../server/admin-db";
import { registerLocalAuthRoutes, type LocalAuthDeps } from "../server/_core/local-auth";
import type { TrpcContext } from "../server/_core/context";
import { appRouter } from "../server/routers";
import {
  mergeRemoteDefaultsIntoSettings,
  shouldRefreshRemoteConfig,
} from "../lib/tarneeb/remote-config-store";
import { DEFAULT_SETTINGS } from "../lib/tarneeb/engine";
import type { GameSettings } from "../lib/tarneeb/types";

function makeContext(role: "user" | "admin" | null): TrpcContext {
  return {
    user: role
      ? {
          id: 10,
          openId: "test-user",
          username: "player10",
          name: "Test Player",
          email: "test@example.com",
          phone: "+970599123456",
          phoneCountryCode: "PS",
          passwordHash: "scrypt$16384$8$1$secret$hash",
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
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        }
      : null,
    req: { protocol: "https", secure: true, headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

function configWithFeatures(features: Partial<GameAdminConfig["features"]>): GameAdminConfig {
  return {
    ...DEFAULT_GAME_ADMIN_CONFIG,
    features: { ...DEFAULT_GAME_ADMIN_CONFIG.features, ...features },
  };
}

afterEach(() => {
  invalidateGameAdminConfigCache();
});

describe("LiveOps batch 1 — normalizeGameAdminConfig", () => {
  it("يكمّل الكائنات القديمة والجزئية بقيم افتراضية آمنة", () => {
    // شكل قديم (V2): 3 مفاتيح ميزات + حقلا افتراضيات فقط.
    const legacy = {
      features: {
        networkRoomsEnabled: false,
        customPartnerSyncEnabled: true,
        customPartnerTrainingEnabled: true,
      },
      defaults: { targetScore: 41, turnTimerSeconds: 30 },
    };
    const normalized = normalizeGameAdminConfig(legacy);
    expect(normalized.features.networkRoomsEnabled).toBe(false);
    expect(normalized.features.campaignEnabled).toBe(true);
    expect(normalized.features.registrationEnabled).toBe(true);
    expect(normalized.defaults.targetScore).toBe(41);
    expect(normalized.defaults.turnTimerSeconds).toBe(30);
    expect(normalized.defaults.aiLevel).toBe("متوازن");
    expect(normalized.maintenance.enabled).toBe(false);
    expect(normalized.announcement.id).toBe("welcome-banner");
    expect(gameAdminConfigSchema.safeParse(normalized).success).toBe(true);
  });

  it("يصمد أمام JSON تالف وقيم غير صالحة دون رمي استثناءات", () => {
    for (const bad of [null, undefined, "not-json", 42, [], "{broken"]) {
      expect(() => normalizeGameAdminConfig(bad)).not.toThrow();
      expect(normalizeGameAdminConfig(bad)).toEqual(DEFAULT_GAME_ADMIN_CONFIG);
    }
    const partial = normalizeGameAdminConfig({
      features: { leaderboardEnabled: "yes", roomChatEnabled: false },
      defaults: { targetScore: 50, musicVolume: 150, aiLevel: "أسطوري" },
      maintenance: { enabled: true, message: "   " },
      announcement: { tone: "purple", id: "" },
    });
    expect(partial.features.leaderboardEnabled).toBe(true);
    expect(partial.features.roomChatEnabled).toBe(false);
    expect(partial.defaults.targetScore).toBe(31);
    expect(partial.defaults.musicVolume).toBe(100);
    expect(partial.defaults.aiLevel).toBe("متوازن");
    expect(partial.maintenance.message).toBe(DEFAULT_GAME_ADMIN_CONFIG.maintenance.message);
    expect(partial.announcement.tone).toBe("gold");
    expect(partial.announcement.id).toBe("welcome-banner");
    expect(gameAdminConfigSchema.safeParse(partial).success).toBe(true);
  });
});

describe("LiveOps batch 1 — gameAdminConfigSchema", () => {
  it("يرفض الحقول الزائدة والقيم غير الصالحة", () => {
    expect(gameAdminConfigSchema.safeParse(DEFAULT_GAME_ADMIN_CONFIG).success).toBe(true);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        defaults: { ...DEFAULT_GAME_ADMIN_CONFIG.defaults, musicVolume: 150 },
      }).success,
    ).toBe(false);
    expect(
      gameAdminConfigSchema.safeParse({ ...DEFAULT_GAME_ADMIN_CONFIG, extra: true }).success,
    ).toBe(false);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        features: { ...DEFAULT_GAME_ADMIN_CONFIG.features, campaignEnabled: "yes" },
      }).success,
    ).toBe(false);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        announcement: { ...DEFAULT_GAME_ADMIN_CONFIG.announcement, tone: "blue" },
      }).success,
    ).toBe(false);
  });
});

describe("LiveOps batch 1 — mergeRemoteDefaultsIntoSettings", () => {
  it("يطبّق الافتراضيات فقط عند عدم وجود إعدادات مخزّنة", () => {
    const merged = mergeRemoteDefaultsIntoSettings(
      DEFAULT_SETTINGS,
      {
        ...DEFAULT_GAME_ADMIN_CONFIG.defaults,
        targetScore: 61,
        aiLevel: "خبير",
        themePack: "majesty",
        musicVolume: 80,
      },
      false,
    );
    expect(merged.targetScore).toBe(61);
    expect(merged.aiLevel).toBe("خبير");
    expect(merged.themePack).toBe("majesty");
    expect(merged.musicVolume).toBe(80);
  });

  it("لا يمسّ اختيارات المستخدم المحفوظة إطلاقاً", () => {
    const stored: GameSettings = {
      ...DEFAULT_SETTINGS,
      targetScore: 41,
      aiLevel: "مبتدئ",
      themePack: "midnight",
    };
    const merged = mergeRemoteDefaultsIntoSettings(
      stored,
      { ...DEFAULT_GAME_ADMIN_CONFIG.defaults, targetScore: 61, themePack: "majesty" },
      true,
    );
    expect(merged).toBe(stored);
    expect(merged.targetScore).toBe(41);
    expect(merged.themePack).toBe("midnight");
  });

  it("يهدّئ الجلب الخلفي 60 ثانية", () => {
    expect(shouldRefreshRemoteConfig(0, 1_000)).toBe(true);
    expect(shouldRefreshRemoteConfig(1_000, 30_000)).toBe(false);
    expect(shouldRefreshRemoteConfig(1_000, 61_000)).toBe(true);
    expect(shouldRefreshRemoteConfig(1_000, 61_001)).toBe(true);
  });
});

describe("LiveOps batch 1 — POST /api/auth/register respects registrationEnabled", () => {
  async function startTestApp(config: GameAdminConfig) {
    const users: User[] = [];
    let nextId = 1;
    const deps: LocalAuthDeps = {
      getUserByUsername: async (u) => users.find((x) => x.username === u),
      getUserByEmail: async (e) => users.find((x) => x.email === e),
      getUserByPhone: async (p) => users.find((x) => x.phone === p),
      createLocalUser: async (input) => {
        const now = new Date();
        const created: User = {
          id: nextId++,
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
        users.push(created);
        return created;
      },
      upsertUser: async () => undefined,
      upsertPlayerProfile: async () => undefined,
      updateUserPasswordHash: async () => undefined,
      createSessionToken: async (openId) => `token:${openId}`,
      authenticateRequest: async () => {
        throw new Error("not used");
      },
      getConfig: async () => config,
    };
    const app = express();
    app.use(express.json());
    registerLocalAuthRoutes(app, deps);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address() as { port: number };
    return {
      baseUrl: `http://127.0.0.1:${addr.port}`,
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    };
  }

  const validBody = {
    username: "new_player",
    name: "لاعب جديد",
    email: "new@tarneeb.ps",
    phone: "0599112233",
    phoneCountryCode: "PS",
    phoneDialCode: "+970",
    password: "strongPassword1",
  };

  it("يعيد 403 عند registrationEnabled: false ولا ينشئ الحساب", async () => {
    const { baseUrl, close } = await startTestApp(
      configWithFeatures({ registrationEnabled: false }),
    );
    try {
      const res = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validBody),
      });
      expect(res.status).toBe(403);
      const body = (await res.json()) as { error?: string };
      expect(body.error).toContain("تم إيقاف تسجيل الحسابات الجديدة");
    } finally {
      await close();
    }
  });

  it("يسمح بالتسجيل عند registrationEnabled: true", async () => {
    const { baseUrl, close } = await startTestApp(DEFAULT_GAME_ADMIN_CONFIG);
    try {
      const res = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validBody),
      });
      expect(res.status).toBe(201);
    } finally {
      await close();
    }
  });
});

describe("LiveOps batch 1 — tRPC public config & leaderboard", () => {
  it("getPublicConfig يحافظ على features وdefaults في المستوى الأعلى مع version", async () => {
    setGameAdminConfigCacheForTests(DEFAULT_GAME_ADMIN_CONFIG, 7);
    const caller = appRouter.createCaller(makeContext(null));
    const res = await caller.tarneeb.getPublicConfig();
    expect(res.features.networkRoomsEnabled).toBe(true);
    expect(res.features.registrationEnabled).toBe(true);
    expect(res.defaults.targetScore).toBe(31);
    expect(res.defaults.aiLevel).toBe("متوازن");
    expect(res.maintenance.enabled).toBe(false);
    expect(res.announcement.id).toBe("welcome-banner");
    expect(res.version).toBe(7);
  });

  it("getLeaderboard يحترم leaderboardEnabled: false", async () => {
    setGameAdminConfigCacheForTests(configWithFeatures({ leaderboardEnabled: false }), 3);
    const caller = appRouter.createCaller(makeContext("user"));
    const res = await caller.tarneeb.getLeaderboard({ limit: 10 });
    expect(res.available).toBe(false);
    expect(res.entries).toEqual([]);
    expect(res.myEntry).toBeNull();
    expect(res.disabledReason).toContain("تم إيقاف لوحة المتصدرين");
  });
});

describe("LiveOps batch 1 — migration 0007", () => {
  it("ترحيل إضافي 100% ومسجّل في دفتر اليومية", () => {
    const sql = readFileSync(join(process.cwd(), "drizzle/0007_admin_liveops_config.sql"), "utf8");
    expect(sql).toContain("ADD `configVersion`");
    expect(sql).toContain("ADD `configJson`");
    expect(sql).not.toContain("DROP TABLE");
    expect(sql).not.toContain("DROP COLUMN");

    const journal = readFileSync(join(process.cwd(), "drizzle/meta/_journal.json"), "utf8");
    expect(journal).toContain("0007_admin_liveops_config");
  });
});
