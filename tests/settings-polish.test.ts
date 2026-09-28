import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const source = readFileSync(join(process.cwd(), "app/(tabs)/settings.tsx"), "utf8");

describe("تلميع شاشة الإعدادات", () => {
  it("يضيف هالة خلفية ناعمة داخل حدود الشاشة (بلا قطع خارجي)", () => {
    expect(source).toContain("settingsAccent");
    expect(source).not.toContain("settingsAccent: { position: \"absolute\", width: 300");
    expect(source).not.toMatch(/settingsAccent[\s\S]{0,260}left: -/);
  });

  it("بطاقات الملخص بقيمة بارزة كبيرة وقائمة على نفس المنظومة (goal/timer/formation)", () => {
    expect(source).toContain('snapshotValue: { color: APP_COLORS.goldPale, fontSize: 20');
    expect(source).toContain("هدف الجولة");
    expect(source).toContain("التشكيل");
    expect(source).toContain("المؤقت");
  });

  it("تسلسل عناوين المقطع أقوى (kicker أكبر + شريط ذهبي موازٍ للرمز)", () => {
    expect(source).toContain("workspaceKickerBar");
    expect(source).toContain("fontSize: 23");
  });

  it("عناوين التبويبات مرتفعة لسهولة القراءة مع بقاء النظام الوظيفي", () => {
    expect(source).toContain('modeLabel: { color: APP_COLORS.cream, fontSize: 10.5');
    expect(source).toContain("onPress={() => setActiveTab(tab.id)}");
    expect(source).toContain("updateSettings({ themePack: pack.id })");
  });
});