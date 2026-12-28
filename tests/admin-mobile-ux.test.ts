import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

import {
  formatAdminHandle,
  getVisibleAdminGroups,
  getVisibleAdminTabs,
} from "../components/admin/admin-format";

const readRepo = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

describe("لوحة الإدارة للهاتف — التنسيق والأقسام وعقد RTL", () => {
  it("formatAdminHandle يعزل اسم المستخدم بعلامات LTR Isolate ويزيل التكرار", () => {
    expect(formatAdminHandle("abuaita")).toBe("\u2066@abuaita\u2069");
    expect(formatAdminHandle("@@abuaita")).toBe("\u2066@abuaita\u2069");
    expect(formatAdminHandle("  @player_1  ")).toBe("\u2066@player_1\u2069");
    expect(formatAdminHandle(null)).toBe("");
    expect(formatAdminHandle(undefined)).toBe("");
    expect(formatAdminHandle("   ")).toBe("");
    expect(formatAdminHandle("@@@")).toBe("");
  });

  it("getVisibleAdminTabs و getVisibleAdminGroups يحترمان صلاحية المشرف العام والمراقب", () => {
    const superTabs = getVisibleAdminTabs(true);
    expect(superTabs).toHaveLength(11);
    const superGroups = getVisibleAdminGroups(true);
    expect(superGroups.map((g) => g.title)).toEqual([
      "المجتمع والتشغيل",
      "التجربة والواجهات",
      "التقدّم والنظام",
    ]);

    const modTabs = getVisibleAdminTabs(false);
    expect(modTabs.map((t) => t.id)).toEqual(["users", "analytics", "rooms", "audit", "chat"]);
    expect(modTabs.every((t) => !t.superAdminOnly)).toBe(true);
    const modGroups = getVisibleAdminGroups(false);
    expect(modGroups).toHaveLength(1);
    expect(modGroups[0].title).toBe("المجتمع والتشغيل");
  });

  it("لوحة الإدارة المستقلة تستخدم المكونات المثبتة الملائمة للهاتف وسطح المكتب وتسمح بالتفاف الشارات", () => {
    const adminApp = readRepo("admin-web/src/App.tsx");
    const usersTab = readRepo("admin-web/src/tabs/UsersTab.tsx");
    const adminCss = readRepo("admin-web/src/styles/admin.css");
    const adminLauncher = readRepo("app/admin.tsx");

    expect(adminApp).toContain("<TopBar");
    expect(adminApp).toContain("<MobileTabStrip");
    expect(adminApp).toContain("<DesktopSidebar");
    expect(adminApp).toContain("<StickySaveBar");
    expect(adminApp).toContain("<SectionsDrawer");
    expect(usersTab).toContain("<CompactKpiStrip");
    expect(adminCss).toMatch(/\.adm-badge-row\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(adminCss).toContain("direction: rtl;");
    expect(adminLauncher).toContain('direction: "ltr"');
  });

  it("لا توجد صيغ @${username} خام في لوحة الإدارة المستقلة والتبويبات المرتبطة", () => {
    for (const file of [
      "admin-web/src/App.tsx",
      "admin-web/src/tabs/UsersTab.tsx",
      "admin-web/src/tabs/AuditTab.tsx",
      "admin-web/src/tabs/SystemHistoryTab.tsx",
      "admin-web/src/components/PlayerDetailDrawer.tsx",
      "admin-web/src/components/LoginGate.tsx",
    ]) {
      const content = readRepo(file);
      expect(content, file).not.toMatch(/@\$\{/);
    }
  });

  it("كل صفوف التبديل في تبويبات الإدارة تضع النص قبل Switch لتوحيد المحاذاة العربية", () => {
    const toggleSwitch = readRepo("admin-web/src/components/ToggleSwitch.tsx");
    const labelIdx = toggleSwitch.indexOf("adm-sub-label");
    const switchIdx = toggleSwitch.indexOf('role="switch"');
    expect(labelIdx).toBeGreaterThan(-1);
    expect(switchIdx).toBeGreaterThan(labelIdx);

    for (const file of [
      "admin-web/src/tabs/UiBrandingTab.tsx",
      "admin-web/src/tabs/AudioMediaTab.tsx",
      "admin-web/src/tabs/ContentPersonasTab.tsx",
    ]) {
      expect(readRepo(file), file).toContain("<ToggleSwitch");
    }
  });
});
