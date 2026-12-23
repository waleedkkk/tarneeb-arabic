import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("أيقونات SVG المحلية بدل خطوط الأيقونات", () => {
  it("لا يستورد المسار الرئيسي أي خط أيقونات (سبب شاشة fontfaceobserver)", () => {
    for (const file of [
      "app/(tabs)/_layout.tsx",
      "app/(tabs)/index.tsx",
      "app/(tabs)/settings.tsx",
      "app/(tabs)/stats.tsx",
      "app/(tabs)/rules.tsx",
      "app/_layout.tsx",
      "components/tarneeb/table.tsx",
    ]) {
      expect(source(file)).not.toContain("vector-icons");
    }
  });

  it("يستخدم شريط التبويب والإعدادات مكون TabIcon المحلي لكل الأيقونات", () => {
    const layout = source("app/(tabs)/_layout.tsx");
    for (const name of ['name="cards"', 'name="chart"', 'name="book"', 'name="gear"']) {
      expect(layout).toContain(name);
    }
    const settings = source("app/(tabs)/settings.tsx");
    for (const name of ['icon: "people"', 'icon: "image"', 'icon: "sound"', 'icon: "sliders"']) {
      expect(settings).toContain(name);
    }
    const icons = source("components/ui/tab-icons.tsx");
    for (const name of ["cards", "chart", "book", "gear", "profile", "people", "image", "sound", "sliders"]) {
      expect(icons).toContain(`name === "${name}"`);
    }
  });

  it("يثبّت اتجاه RTL لشريط التبويب مركزيًا (اللعبة أقصى اليمين)", () => {
    const layout = source("app/(tabs)/_layout.tsx");
    expect(layout).toContain('direction: "rtl"');
    // الترتيب المعلن ثابت: اللعبة أولًا (تظهر أقصى اليمين مع RTL) وحسابي أخيرًا
    const order = ["index", "stats", "rules", "settings", "account"].map((name) => layout.indexOf(`name="${name}"`));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("شاشة حسابي تجمع البروفايل والعضوية والشركاء وإحصاءات التطور", () => {
    const screen = source("app/(tabs)/account.tsx");
    for (const text of ["ProfileHero", "MembershipCard", "MembershipAuthSheet", "AccountManagementSection", "EvolutionSection", "formatEvolutionSummary", "AVAILABLE_AI_PERSONAS", "نبض المسيرة", "AnimatedNumber", "FitnessBar", "TitlePickerSheet", "useReduceMotion", "avatarFrame"]) {
      expect(screen).toContain(text);
    }
    const management = source("components/account/account-management-section.tsx");
    for (const text of ["Modal", "حفظ الشريك", "كشريك", "تأكيد الحذف", "إعادة تسمية"]) {
      expect(management).toContain(text);
    }
  });
});
