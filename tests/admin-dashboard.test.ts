import express from "express";
import { readFileSync } from "fs";
import { createServer } from "http";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { DEFAULT_GAME_ADMIN_CONFIG, gameAdminConfigSchema } from "../shared/game-admin-config";
import type { User } from "../drizzle/schema";
import { isConfiguredOwnerOrAdmin, parseAdminIdentifiers } from "../server/_core/env";
import { hashPassword, registerLocalAuthRoutes } from "../server/_core/local-auth";
import type { TrpcContext } from "../server/_core/context";
import {
  assertCanChangeAdminRole,
  assertCanChangeAdminSuspension,
  assertCanDeleteAdminUser,
  assertCanResetAdminPassword,
} from "../server/admin-db";
import { appRouter } from "../server/routers";

function makeContext(role: "user" | "admin" | null, overrides?: Partial<User>): TrpcContext {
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
          ...overrides,
        }
      : null,
    req: { protocol: "https", secure: true, headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("admin dashboard V2 authorization & security", () => {
  it("rejects anonymous and regular callers on every admin procedure", async () => {
    for (const caller of [
      appRouter.createCaller(makeContext("user")),
      appRouter.createCaller(makeContext(null)),
    ]) {
      await expect(caller.admin.overview()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.listUsers({})).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.changeUserRole({ userId: 2, role: "admin" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.setUserSuspended({ userId: 2, suspended: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.resetUserPassword({ userId: 2, newPassword: "newpassword1" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.deleteUser({ userId: 2 })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.getGameConfig()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.updateGameConfig(DEFAULT_GAME_ADMIN_CONFIG)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.listAuditLogs({})).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.admin.setUserLeaderboardHidden({ userId: 2, hidden: true }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.admin.adjustUserProgression({ userId: 2, mode: "grant_xp", amount: 10, reason: "x" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.listLeaderboardSeasons({})).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.startNewLeaderboardSeason({ name: "موسم" })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(caller.admin.listActiveRooms()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.admin.closeActiveRoom({ kind: "ws", roomId: "room-1", reason: "اختبار" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("never leaks passwordHash from auth.me", async () => {
    const me = await appRouter.createCaller(makeContext("user")).auth.me();
    expect(me).not.toBeNull();
    expect("passwordHash" in (me as Record<string, unknown>)).toBe(false);
    expect(me?.role).toBe("user");
    expect(me?.status).toBe("active");
    expect(await appRouter.createCaller(makeContext(null)).auth.me()).toBeNull();
  });

  it("enforces self-protection, last-admin protection, owner protection, and password length", () => {
    const expectCode = (fn: () => void, code: string) => {
      try {
        fn();
      } catch (error) {
        expect(error).toMatchObject({ name: "AdminActionError", code });
        return;
      }
      throw new Error(`Expected AdminActionError with code ${code}`);
    };

    expectCode(
      () =>
        assertCanChangeAdminRole({
          actorUserId: 10,
          targetUserId: 10,
          currentRole: "admin",
          currentStatus: "active",
          nextRole: "user",
          activeAdminCount: 2,
        }),
      "SELF_CHANGE",
    );

    expectCode(
      () =>
        assertCanChangeAdminRole({
          actorUserId: 20,
          targetUserId: 10,
          currentRole: "admin",
          currentStatus: "active",
          nextRole: "user",
          activeAdminCount: 1,
        }),
      "LAST_ADMIN",
    );

    expectCode(
      () =>
        assertCanChangeAdminSuspension({
          actorUserId: 20,
          targetUserId: 10,
          currentRole: "admin",
          currentStatus: "active",
          suspend: true,
          activeAdminCount: 1,
        }),
      "LAST_ADMIN",
    );

    expectCode(
      () =>
        assertCanChangeAdminSuspension({
          actorUserId: 20,
          targetUserId: 10,
          currentRole: "admin",
          currentStatus: "active",
          suspend: true,
          activeAdminCount: 3,
          isOwner: true,
        }),
      "PROTECTED_OWNER",
    );

    expectCode(
      () =>
        assertCanDeleteAdminUser({
          actorUserId: 10,
          targetUserId: 10,
          currentRole: "admin",
          currentStatus: "active",
          activeAdminCount: 3,
        }),
      "SELF_CHANGE",
    );

    expectCode(
      () =>
        assertCanDeleteAdminUser({
          actorUserId: 20,
          targetUserId: 10,
          currentRole: "user",
          currentStatus: "active",
          activeAdminCount: 2,
          isOwner: true,
        }),
      "PROTECTED_OWNER",
    );

    expectCode(
      () =>
        assertCanDeleteAdminUser({
          actorUserId: 20,
          targetUserId: 10,
          currentRole: "admin",
          currentStatus: "active",
          activeAdminCount: 1,
        }),
      "LAST_ADMIN",
    );

    expectCode(
      () =>
        assertCanResetAdminPassword({
          actorUserId: 20,
          targetUserId: 10,
          newPassword: "validPassword123",
          isOwner: true,
        }),
      "PROTECTED_OWNER",
    );

    expectCode(
      () =>
        assertCanResetAdminPassword({
          actorUserId: 10,
          targetUserId: 10,
          newPassword: "123",
        }),
      "INVALID_PASSWORD",
    );
  });

  it("matches configured OWNER_OPEN_ID and comma-separated ADMIN_USERNAMES case-insensitively", () => {
    expect([...parseAdminIdentifiers(" Waleed , admin@Tarneb.org , , ")]).toEqual([
      "waleed",
      "admin@tarneb.org",
    ]);

    const env = { ownerOpenId: "owner-open-1", adminUsernames: "Waleed, boss@example.com" };
    expect(isConfiguredOwnerOrAdmin({ openId: "owner-open-1" }, env)).toBe(true);
    expect(isConfiguredOwnerOrAdmin({ openId: "local:1", username: "waleed" }, env)).toBe(true);
    expect(isConfiguredOwnerOrAdmin({ openId: "local:2", email: "BOSS@EXAMPLE.COM" }, env)).toBe(true);
    expect(isConfiguredOwnerOrAdmin({ openId: "local:3", username: "guest", email: "g@example.com" }, env)).toBe(false);
    expect(isConfiguredOwnerOrAdmin({ openId: "" }, { ownerOpenId: "", adminUsernames: "" })).toBe(false);
  });

  it("validates gameAdminConfigSchema strictly", () => {
    expect(gameAdminConfigSchema.safeParse(DEFAULT_GAME_ADMIN_CONFIG).success).toBe(true);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        defaults: { targetScore: 50, turnTimerSeconds: 0 },
      }).success,
    ).toBe(false);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        extra: true,
      }).success,
    ).toBe(false);
  });

  it("blocks suspended accounts from logging in via POST /api/auth/login with HTTP 403", async () => {
    const passwordHash = await hashPassword("StrongPass1!");
    const suspendedUser: User = {
      id: 7,
      openId: "local:suspended-7",
      username: "blockeduser",
      name: "Blocked",
      email: "blocked@example.com",
      phone: "+970599000007",
      phoneCountryCode: "PS",
      passwordHash,
      loginMethod: "local",
      role: "user",
      status: "suspended",
      tokenVersion: 1,
      leaderboardHidden: 0,
      suspendedAt: new Date(),
      suspendedUntil: null,
      suspensionReason: "مخالفة قواعد المجلس",
      chatMutedUntil: null,
      chatMuteReason: null,
      adminNotes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    };

    const app = express();
    app.use(express.json());
    registerLocalAuthRoutes(app, {
      getUserByUsername: async (u) => (u === suspendedUser.username ? suspendedUser : undefined),
      getUserByEmail: async () => undefined,
      getUserByPhone: async () => undefined,
      createLocalUser: async () => {
        throw new Error("not used");
      },
      upsertUser: async () => undefined,
      upsertPlayerProfile: async () => undefined,
      updateUserPasswordHash: async () => undefined,
      createSessionToken: async () => "should-not-be-issued",
      authenticateRequest: async () => {
        throw new Error("not used");
      },
    });

    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const addr = server.address() as { port: number };
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: "blockeduser", password: "StrongPass1!" }),
      });
      const body = (await res.json()) as { error?: string; app_session_id?: string };
      expect(res.status).toBe(403);
      expect(body.error).toContain("تم إيقاف هذا الحساب");
      expect(body.error).toContain("مخالفة قواعد المجلس");
      expect(body.app_session_id).toBeUndefined();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("includes additive migration 0006_admin_dashboard and clean UI wiring", () => {
    const sql = readFileSync(join(process.cwd(), "drizzle/0006_admin_dashboard.sql"), "utf8");
    expect(sql).toContain("CREATE TABLE `admin_audit_logs`");
    expect(sql).toContain("CREATE TABLE `admin_game_config`");
    expect(sql).toContain("ALTER TABLE `users` ADD `status`");
    expect(sql).not.toContain("DROP TABLE");
    expect(sql).not.toContain("DROP COLUMN");

    const journal = readFileSync(join(process.cwd(), "drizzle/meta/_journal.json"), "utf8");
    expect(journal).toContain("0006_admin_dashboard");

    const account = readFileSync(join(process.cwd(), "app/(tabs)/account.tsx"), "utf8");
    expect(account).toContain('user.role === "admin"');
    expect(account).toContain("لوحة التحكم الإدارية");

    const loginGate = readFileSync(join(process.cwd(), "admin-web/src/components/LoginGate.tsx"), "utf8");
    const usersTab = readFileSync(join(process.cwd(), "admin-web/src/tabs/UsersTab.tsx"), "utf8");
    const configTab = readFileSync(join(process.cwd(), "admin-web/src/tabs/GameConfigTab.tsx"), "utf8");
    const auditTab = readFileSync(join(process.cwd(), "admin-web/src/tabs/AuditTab.tsx"), "utf8");
    const adminLauncher = readFileSync(join(process.cwd(), "app/admin.tsx"), "utf8");

    expect(loginGate).toContain("صلاحية المشرفين فقط");
    expect(usersTab).toContain("إدارة حسابات المشتركين");
    expect(configTab).toContain("الصيانة والإعلان العام");
    expect(configTab).toContain("حفظ إعدادات اللعبة");
    expect(auditTab).toContain("سجل التدقيق الإداري");
    expect(adminLauncher).toContain("resolveStandaloneAdminUrl");
    expect(adminLauncher).toContain("Linking.openURL");
  });
});
