import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import {
  TAB_BAR_ACTIVE_TINT,
  TAB_BAR_INACTIVE_TINT,
  TAB_BAR_TOP_PADDING,
  getRoyalTabBarStyle,
  getTabBarMetrics,
} from "../lib/tarneeb/tab-bar";
import { APP_COLORS } from "../lib/tarneeb/theme-tokens";

const read = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

describe("شريط المجلس الملكي المدمج", () => {
  it("يُرجع النمط المشترك بأبعاد دقيقة وحد علوي شفاف واتجاه RTL", () => {
    const metrics = getTabBarMetrics(10);
    const style = getRoyalTabBarStyle(metrics);
    expect(style).toEqual({
      height: 70,
      paddingTop: TAB_BAR_TOP_PADDING,
      paddingBottom: 10,
      backgroundColor: APP_COLORS.deepGreen,
      borderTopWidth: 0,
      borderTopColor: "transparent",
      elevation: 0,
      direction: "rtl",
    });
    expect(TAB_BAR_ACTIVE_TINT).toBe(APP_COLORS.goldPale);
    expect(TAB_BAR_INACTIVE_TINT).toContain("rgba(");
  });

  it("يربط التخطيط الخلفية والزر الملكي والألوان ويمرر focused لكل التبويبات", () => {
    const layout = read("app/(tabs)/_layout.tsx");
    for (const token of [
      "RoyalTabBarBackground",
      "RoyalTabBarButton",
      "TAB_BAR_ACTIVE_TINT",
      "TAB_BAR_INACTIVE_TINT",
      "getRoyalTabBarStyle",
      'direction: "rtl"',
    ]) {
      expect(layout).toContain(token);
    }
    const focusedMatches = layout.match(/focused=\{focused\}/g) ?? [];
    expect(focusedMatches).toHaveLength(5);
  });

  it("تستعيد شاشة اللعبة النمط الملكي نفسه دون ألوان قديمة", () => {
    const index = read("app/(tabs)/index.tsx");
    const blockStart = index.indexOf("const tabBarVisibleStyle");
    const blockEnd = index.indexOf("useEffect(() => {\n    navigation.setOptions", blockStart);
    const block = index.slice(blockStart, blockEnd);
    expect(block).toContain("getRoyalTabBarStyle(metrics)");
    expect(block).not.toContain("APP_COLORS.ink");
    expect(block).not.toContain("APP_COLORS.pine");
  });

  it("تستخدم الأيقونات ترسًا منحوتًا حقيقيًا وتدعم خاصية focused", () => {
    const icons = read("components/ui/tab-icons.tsx");
    expect(icons).toContain("GEAR_OUTER_PATH");
    expect(icons).not.toContain("[0, 45, 90, 135, 180, 225, 270, 315]");
    expect(icons).toContain("focused?: boolean");
  });

  it("يعزل معرفات تدرجات SVG ويحترم تقليل الحركة ويطابق حافة الشريط العلوية", () => {
    const component = read("components/ui/royal-tab-bar.tsx");
    expect(component).toContain("useId");
    expect(component).toContain('rest["aria-selected"]');
    expect(component).toContain("useReduceMotion");
    expect(component).toContain("-TAB_BAR_TOP_PADDING");
    expect(component).toContain("PlatformPressable");
  });
});
