import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

import { APP_COLORS, APP_FONTS, SPACING, TOUCH_SLOP } from "../lib/tarneeb/theme-tokens";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("نظام التصميم المركزي", () => {
  it("يوفر لوحة الألوان والخطوط وهوامش اللمس", () => {
    expect(APP_COLORS.gold).toBe("#E3B341");
    expect(APP_COLORS.cream).toBe("#FFF8E7");
    expect(APP_COLORS.ink).toBe("#0E3B2E");
    expect(APP_FONTS.regular).toBe("NotoSansArabic_400Regular");
    expect(APP_FONTS.bold).toBe("NotoSansArabic_700Bold");
    expect(APP_FONTS.extraBold).toBe("NotoSansArabic_800ExtraBold");
    expect(TOUCH_SLOP).toMatchObject({ top: 10, bottom: 10, left: 10, right: 10 });
  });

  it("لا قيم ألوان حرفية خارج ملف التوكن", () => {
    const palette = ["#E3B341", "#FFF8E7", "#0E3B2E", "#B4D6C7", "#F5D889", "#D9EEE4", "#D4AF37", "#16624A", "#52635C", "#17211D", "#09221B", "#173C2F", "#FFFDF6", "#FBBF24", "#D32F2F", "#F59892", "#38BDF8"];
    const walk = (dir: string): string[] =>
      readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
        const relative = join(dir, entry.name);
        if (entry.isDirectory()) return walk(relative);
        return relative.endsWith(".tsx") || relative.endsWith(".ts") ? [relative] : [];
  it("يوفر إيقاع تباعد موحد وبطاقة أقسام مشتركة", () => {
    expect(SPACING).toMatchObject({ xs: 8, sm: 12, md: 16, lg: 24, xl: 32 });
    const card = source("components/ui/section-card.tsx");
    expect(card).toContain("export function SectionCard");
    expect(card).toContain("export function useReduceMotion");
    expect(card).toContain("FadeIn");
    for (const file of [
      "app/(tabs)/rules.tsx",
      "app/(tabs)/stats.tsx",
      "app/(tabs)/account.tsx",
      "app/(tabs)/settings.tsx",
    ]) {
      expect(source(file)).toContain("SectionCard");
    }
    expect(source("app/(tabs)/account.tsx")).toContain("العب جولة كاملة أولًا");
  });
});
    const offenders: string[] = [];
    for (const file of [...walk("app"), ...walk("components"), ...walk("lib")]) {
      if (file.includes("theme-tokens")) continue;
      const content = readFileSync(join(root, file), "utf8");
      if (palette.some((hex) => content.includes(`"${hex}"`))) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("الأزرار الأيقونية الصغيرة موسعة اللمس لحد 44pt", () => {
    const table = source("components/tarneeb/table.tsx");
    expect(table).toContain("hitSlop={TOUCH_SLOP}");
    const index = source("app/(tabs)/index.tsx");
    expect(index.match(/hitSlop=\{TOUCH_SLOP\}/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("الخط العربي المدمج يُحمّل عند الإقلاع مع بوابة لا تعلق", () => {
    const layout = source("app/_layout.tsx");
    expect(layout).toContain("NotoSansArabic_700Bold");
    expect(layout).toContain("preventAutoHideAsync");
    expect(layout).toContain("hideAsync");
  });
});
