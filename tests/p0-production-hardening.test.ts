import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import express from "express";
import { describe, expect, it, vi } from "vitest";

import { getLevelBucketXpThresholds, levelFromXp } from "../lib/tarneeb/progression/xp";
import { createInitialProgression } from "../lib/tarneeb/progression/state";
import { DEFAULT_GAME_ADMIN_CONFIG } from "../shared/game-admin-config";
import * as db from "../server/db";
import { AdminActionError, updateGameAdminConfig } from "../server/admin-db";
import { MAX_INITIAL_SYNC_XP, capClientProgressXp } from "../server/routers";
import { hashPassword, registerLocalAuthRoutes, type LocalAuthDeps } from "../server/_core/local-auth";

const ROOT = process.cwd();

describe("P0 production hardening static contracts", () => {
  it("hardens Dockerfile and docker-compose with production build, supervisor, and log rotation", () => {
    const dockerfile = readFileSync(join(ROOT, "Dockerfile"), "utf8");
    expect(dockerfile).toContain("RUN pnpm build");
    expect(dockerfile).toContain("ENV NODE_ENV=production");
    expect(dockerfile).toContain("PORT=3000");
    expect(dockerfile).toContain('CMD ["node", "scripts/start-container.mjs"]');

    const compose = readFileSync(join(ROOT, "docker-compose.yml"), "utf8");
    expect(compose).toContain("NODE_ENV: production");
    expect(compose).toContain('command: ["node", "scripts/start-container.mjs"]');
    expect(compose.match(/max-size: "10m"/g)?.length).toBeGreaterThanOrEqual(2);
    expect(compose.match(/max-file: "3"/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("hardens CI deploy, fast-deploy excludes, APK signing, deploy classifier, and admin brotli export", () => {
    const ci = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
    expect(ci).toContain('ensure_env_value JWT_SECRET "$(openssl rand -hex 32)"');
    expect(ci).toContain("-e NODE_ENV=development tarneeb-app pnpm install --frozen-lockfile");
    expect(ci).toContain("pnpm build");

    const fastDeploy = readFileSync(join(ROOT, ".github/workflows/fast-deploy.yml"), "utf8");
    expect(fastDeploy).toContain("--exclude='admin-dist/'");
    expect(fastDeploy).toContain("--exclude='admin-dist.next/'");
    expect(fastDeploy).toContain("--exclude='admin-dist.prev/'");

    const buildApk = readFileSync(join(ROOT, ".github/workflows/build-apk.yml"), "utf8");
    expect(buildApk).toContain("ANDROID_KEYSTORE_BASE64");
    expect(buildApk).toContain("ANDROID_KEYSTORE_PASSWORD");
    expect(buildApk).toContain("ANDROID_KEY_ALIAS");
    expect(buildApk).toContain("ANDROID_KEY_PASSWORD");
    expect(buildApk).toContain("::warning::");

    const classifier = readFileSync(join(ROOT, "scripts/classify-deploy-mode.sh"), "utf8");
    expect(classifier).toContain("scripts/start-container.mjs");

    const exportAdmin = readFileSync(join(ROOT, "scripts/export-admin-atomic.mjs"), "utf8");
    expect(exportAdmin).toContain("precompressWebDirectory");
  });

  it("registers all 8 P0 secondary indexes in migration SQL and Drizzle journal", () => {
    const migration = readFileSync(join(ROOT, "drizzle/0014_p0_secondary_indexes.sql"), "utf8");
    const expectedIndexes = [
      "idx_users_last_signed_in",
      "idx_users_created_at",
      "idx_custom_partners_user_id",
      "idx_player_progress_xp_updated",
      "idx_admin_audit_created_action",
      "idx_player_grants_user_id",
      "idx_player_inbox_user_id",
      "idx_chat_unmatched_status_hits",
    ];
    for (const name of expectedIndexes) {
      expect(migration).toContain(name);
    }

    const journal = JSON.parse(
      readFileSync(join(ROOT, "drizzle/meta/_journal.json"), "utf8"),
    ) as { entries: Array<{ idx: number; tag: string }> };
    expect(journal.entries.some((entry) => entry.idx === 14 && entry.tag === "0014_p0_secondary_indexes")).toBe(true);
  });
});

describe("P0 server XP capping, level bucket thresholds, config conflicts, and password refresh", () => {
  it("caps initial client XP sync and unrealistic per-hour deltas while preserving legitimate gains", () => {
    const base = createInitialProgression();
    const initialOver = capClientProgressXp({ ...base, totalXp: MAX_INITIAL_SYNC_XP + 9_999 }, null);
    expect(initialOver.totalXp).toBe(MAX_INITIAL_SYNC_XP);

    const initialValid = capClientProgressXp({ ...base, totalXp: 1200 }, null);
    expect(initialValid.totalXp).toBe(1200);

    const nowMs = Date.UTC(2026, 11, 31, 12, 0, 0);
    const oneHourAgo = new Date(nowMs - 3_600_000);
    const existing = { state: { ...base, totalXp: 1000 }, updatedAt: oneHourAgo };

    expect(capClientProgressXp({ ...base, totalXp: 3500 }, existing, nowMs).totalXp).toBe(3500);
    expect(capClientProgressXp({ ...base, totalXp: 12_000 }, existing, nowMs).totalXp).toBe(3500);
  });

  it("matches levelFromXp transitions exactly for every analytics bucket threshold", () => {
    const thresholds = getLevelBucketXpThresholds();
    expect(levelFromXp(thresholds.level6 - 1).level).toBe(5);
    expect(levelFromXp(thresholds.level6).level).toBe(6);

    expect(levelFromXp(thresholds.level11 - 1).level).toBe(10);
    expect(levelFromXp(thresholds.level11).level).toBe(11);

    expect(levelFromXp(thresholds.level21 - 1).level).toBe(20);
    expect(levelFromXp(thresholds.level21).level).toBe(21);

    expect(levelFromXp(thresholds.level36 - 1).level).toBe(35);
    expect(levelFromXp(thresholds.level36).level).toBe(36);
  });

  it("throws AdminActionError CONFLICT when updateGameAdminConfig receives stale expectedVersion", async () => {
    const tx = {
      insert: () => ({
        values: () => ({
          onDuplicateKeyUpdate: async () => undefined,
        }),
      }),
      select: () => ({
        from: () => ({
          where: () => ({
            for: async () => [{ id: 1 }],
            limit: async () => [
              {
                id: 1,
                configVersion: 5,
                configJson: JSON.stringify(DEFAULT_GAME_ADMIN_CONFIG),
              },
            ],
          }),
        }),
      }),
    };
    const spy = vi.spyOn(db, "getDb").mockResolvedValueOnce({
      transaction: async (fn: (client: unknown) => Promise<unknown>) => fn(tx),
    } as never);

    try {
      await expect(
        updateGameAdminConfig(1, DEFAULT_GAME_ADMIN_CONFIG, { expectedVersion: 4 }),
      ).rejects.toMatchObject({
        name: AdminActionError.name,
        code: "CONFLICT",
      });
    } finally {
      spy.mockRestore();
    }
  });

  it("refreshes cookie and returns app_session_id with incremented tokenVersion after change-password", async () => {
    const passwordHash = await hashPassword("old-secret-123");
    const user = {
      id: 42,
      openId: "local-42",
      name: "أحمد",
      username: "ahmed",
      email: "ahmed@example.com",
      passwordHash,
      tokenVersion: 3,
      role: "user",
      suspendedAt: null,
      suspendedUntil: null,
    } as const;

    const updateUserPasswordHash = vi.fn(async () => undefined);
    const createSessionToken = vi.fn(async (_openId: string, opts: { tokenVersion?: number }) => `tok-v${opts.tokenVersion}`);

    const deps: LocalAuthDeps = {
      getUserByUsername: vi.fn(async () => undefined),
      getUserByEmail: vi.fn(async () => undefined),
      getUserByPhone: vi.fn(async () => undefined),
      createLocalUser: vi.fn(async () => {
        throw new Error("unused");
      }),
      upsertUser: vi.fn(async () => undefined),
      upsertPlayerProfile: vi.fn(async () => undefined),
      updateUserPasswordHash,
      createSessionToken,
      authenticateRequest: vi.fn(async () => user as never),
    };

    const app = express();
    app.use(express.json());
    registerLocalAuthRoutes(app, deps);

    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Expected TCP address");

    try {
      const response = await fetch(`http://127.0.0.1:${addr.port}/api/auth/change-password`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword: "old-secret-123", newPassword: "new-secret-456" }),
      });
      expect(response.status).toBe(200);
      const body = (await response.json()) as { success: boolean; app_session_id: string };
      expect(body.success).toBe(true);
      expect(body.app_session_id).toBe("tok-v4");
      expect(response.headers.get("set-cookie")).toContain("tok-v4");
      expect(updateUserPasswordHash).toHaveBeenCalledTimes(1);
      expect(createSessionToken).toHaveBeenCalledWith(
        "local-42",
        expect.objectContaining({ tokenVersion: 4 }),
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
