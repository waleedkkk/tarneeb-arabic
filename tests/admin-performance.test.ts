import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

import {
  ADMIN_TABS,
  getAdminTabScopes,
} from "../components/admin/admin-format";
import {
  LAST_SIGNED_IN_TOUCH_INTERVAL_MS,
  shouldTouchLastSignedIn,
} from "../server/_core/sdk";

const readRepo = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

describe("تحسين أداء لوحة الإدارة والمصادقة", () => {
  it("shouldTouchLastSignedIn يحد من تحديث lastSignedIn إلى كل 5 دقائق فقط", () => {
    const now = new Date("2026-12-25T19:00:00Z");
    const twoMinutesAgo = new Date(now.getTime() - 2 * 60 * 1000);
    const justUnderLimit = new Date(now.getTime() - (LAST_SIGNED_IN_TOUCH_INTERVAL_MS - 1));
    const exactLimit = new Date(now.getTime() - LAST_SIGNED_IN_TOUCH_INTERVAL_MS);

    expect(LAST_SIGNED_IN_TOUCH_INTERVAL_MS).toBe(5 * 60 * 1000);
    expect(shouldTouchLastSignedIn(twoMinutesAgo, now)).toBe(false);
    expect(shouldTouchLastSignedIn(justUnderLimit, now)).toBe(false);
    expect(shouldTouchLastSignedIn(exactLimit, now)).toBe(true);
    expect(shouldTouchLastSignedIn(twoMinutesAgo, now, true)).toBe(true);
    expect(shouldTouchLastSignedIn(null, now)).toBe(true);
    expect(shouldTouchLastSignedIn(undefined, now)).toBe(true);
    expect(shouldTouchLastSignedIn("not-a-date", now)).toBe(true);
  });

  it("getAdminTabScopes يحمّل نطاقات كل تبويب فقط دون جلب البيانات غير المطلوبة", () => {
    expect(getAdminTabScopes("users")).toEqual(["users"]);
    expect(getAdminTabScopes("config")).toEqual(["config", "seasons", "music"]);
    expect(getAdminTabScopes("audio")).toEqual(["config", "music", "media"]);
    expect(getAdminTabScopes("system")).toEqual(["config", "history"]);
    expect(getAdminTabScopes("rooms")).toEqual(["rooms"]);
    expect(getAdminTabScopes("audit")).toEqual(["audit"]);
    // «تعلّم الدردشة» يجلب بياناته بنفسه عند فتحه فقط، فلا نطاقات مسبقة له.
    expect(getAdminTabScopes("chat")).toEqual([]);

    for (const tab of ADMIN_TABS) {
      if (tab.id === "chat") continue;
      expect(getAdminTabScopes(tab.id).length, tab.id).toBeGreaterThan(0);
    }
  });

  it("bootstrapAdmin يفتح اللوحة بدفعة واحدة تضم auth.me و overview و listUsers فقط", () => {
    const admin = readRepo("admin-web/src/App.tsx");
    const startIdx = admin.indexOf("const bootstrapAdmin = useCallback");
    const endIdx = admin.indexOf("useEffect(() => {", startIdx);
    expect(startIdx).toBeGreaterThan(-1);
    expect(endIdx).toBeGreaterThan(startIdx);

    const bootstrapBody = admin.slice(startIdx, endIdx);
    expect(bootstrapBody).toContain("adminApi.auth.me.query()");
    expect(bootstrapBody).toContain("adminApi.admin.overview.query()");
    expect(bootstrapBody).toContain("adminApi.admin.listUsers");
    expect(bootstrapBody).not.toContain("getAnalytics");
    expect(bootstrapBody).not.toContain("listAuditLogs");
    expect(bootstrapBody).not.toContain("listMediaAssets");
    expect(bootstrapBody).not.toContain("listConfigHistory");
  });

  it("يتخطى طلبات مزامنة اللاعب وصندوق الوارد داخل مسار /admin", () => {
    const playerLive = readRepo("lib/tarneeb/player-account-live.tsx");
    const syncBridge = readRepo("components/tarneeb/progression-sync-bridge.tsx");

    expect(playerLive).toContain('pathname === "/admin"');
    expect(syncBridge).toContain('pathname === "/admin"');
  });

  it("يدمج عدّادات جدول users داخل استعلام تجميعي واحد في overview و analytics", () => {
    const adminDb = readRepo("server/admin-db.ts");

    const ovStart = adminDb.indexOf("export async function getAdminOverview()");
    const ovEnd = adminDb.indexOf("export interface AdminUserListInput");
    expect(ovStart).toBeGreaterThan(-1);
    expect(ovEnd).toBeGreaterThan(ovStart);
    const ovBody = adminDb.slice(ovStart, ovEnd);
    expect(ovBody).toContain("coalesce(sum(case when");
    expect(ovBody.match(/\.from\(users\)/g)?.length ?? 0).toBe(1);

    const anStart = adminDb.indexOf("export async function getAdminAnalytics()");
    const anEnd = adminDb.indexOf("export async function getAdminDiagnosticsSummary()");
    expect(anStart).toBeGreaterThan(-1);
    expect(anEnd).toBeGreaterThan(anStart);
    const anBody = adminDb.slice(anStart, anEnd);
    expect(anBody).toContain("coalesce(sum(case when");
    expect(anBody.match(/\.from\(users\)/g)?.length ?? 0).toBe(3);
  });
});
