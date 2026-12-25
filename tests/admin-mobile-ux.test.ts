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
    expect(superTabs).toHaveLength(10);
    const superGroups = getVisibleAdminGroups(true);
    expect(superGroups.map((g) => g.title)).toEqual([
      "المجتمع والتشغيل",
      "التجربة والواجهات",
      "التقدّم والنظام",
    ]);

    const modTabs = getVisibleAdminTabs(false);
    expect(modTabs.map((t) => t.id)).toEqual(["users", "analytics", "rooms", "audit"]);
    expect(modTabs.every((t) => !t.superAdminOnly)).toBe(true);
    const modGroups = getVisibleAdminGroups(false);
    expect(modGroups).toHaveLength(1);
    expect(modGroups[0].title).toBe("المجتمع والتشغيل");
  });

  it("app/admin.tsx يستخدم المكونات المثبتة الملائمة للهاتف ويسمح بالتفاف الشارات", () => {
    const admin = readRepo("app/admin.tsx");
    expect(admin).toContain("<AdminTopBar");
    expect(admin).toContain("<AdminTabStrip");
    expect(admin).toContain("<AdminCompactKpiStrip");
    expect(admin).toContain("<AdminStickySaveBar");
    expect(admin).toContain("<AdminSectionsModal");
    expect(admin).toMatch(/badgeRow:\s*\{[^}]*flexWrap:\s*"wrap"/);
    expect(admin).toContain('direction: "ltr"');
  });

  it("لا توجد صيغ @${username} خام في شاشة الإدارة والتبويبات المرتبطة", () => {
    for (const file of [
      "app/admin.tsx",
      "components/admin/tabs/SystemVersionHistoryTab.tsx",
      "components/admin/tabs/PlayerDetailModal.tsx",
    ]) {
      const content = readRepo(file);
      expect(content, file).not.toMatch(/@\$\{/);
    }
  });

  it("كل صفوف التبديل في تبويبات الإدارة تضع النص قبل Switch لتوحيد المحاذاة العربية", () => {
    for (const file of [
      "components/admin/tabs/UiBrandingTab.tsx",
      "components/admin/tabs/AudioMediaTab.tsx",
      "components/admin/tabs/ContentPersonasTab.tsx",
    ]) {
      const content = readRepo(file);
      expect(content, file).not.toMatch(
        /<View style=\{(?:s\.toggleRow|localStyles\.trackHeader)\}>\s*<Switch/,
      );
    }
  });
});
