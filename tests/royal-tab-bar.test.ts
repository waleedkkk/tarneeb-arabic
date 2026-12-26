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

  it("يربط التخطيط الخلفية والزر الملكي والألوان الديناميكية ويمرر focused لكل التبويبات", () => {
    const layout = read("app/(tabs)/_layout.tsx");
    for (const token of [
      "RoyalTabBarBackground",
      "RoyalTabBarButton",
      "appTheme.style.tabActiveTint",
      "appTheme.style.tabInactiveTint",
      'appTheme.style.tabBarVariant === "floating-capsule"',
      "appTheme.colors.ink",
      "appTheme.colors.deepGreen",
      "getRoyalTabBarStyle",
      'direction: "rtl"',
    ]) {
      expect(layout).toContain(token);
    }
    expect(layout).not.toMatch(/appTheme\.id\s*[!=]==\s*["']ishraqa["']/);
    const focusedMatches = layout.match(/focused=\{focused\}/g) ?? [];
    expect(focusedMatches).toHaveLength(5);
  });

  it("تستعيد شاشة اللعبة النمط نفسه متزامنًا مع _layout.tsx وتُخفي الشريط أثناء اللعب وبوابة الترحيب", () => {
    const index = read("app/(tabs)/index.tsx");
    const blockStart = index.indexOf("const tabBarVisibleStyle");
    const blockEnd = index.indexOf("useEffect(() => {\n    navigation.setOptions", blockStart);
    const block = index.slice(blockStart, blockEnd);
    expect(block).toContain("getRoyalTabBarStyle(metrics)");
    expect(block).toContain('appTheme.style.tabBarVariant === "floating-capsule"');
    expect(block).toContain("appTheme.colors.ink");
    expect(block).toContain("appTheme.colors.deepGreen");
    expect(block).not.toContain("APP_COLORS.ink");
    expect(block).not.toContain("APP_COLORS.pine");
    expect(block).not.toMatch(/appTheme\.id\s*[!=]==\s*["']ishraqa["']/);
    expect(index).toContain('isGamePhase(state.phase) || (state.phase === "home" && welcomeGateState !== "done")');
    expect(index).toContain('tabBarHidden ? { display: "none" } : tabBarVisibleStyle');
  });

  it("يدعم شريط التبويب وضع الكبسولة العائمة بالاعتماد على style.tabBarVariant ودون ألوان ثابتة", () => {
    const component = read("components/ui/royal-tab-bar.tsx");
    expect(component).toContain('appTheme.style.tabBarVariant === "floating-capsule"');
    expect(component).toContain("appTheme.style.tabActivePillBg");
    expect(component).toContain("appTheme.style.cardBorderColor");
    expect(component).toContain("appTheme.chrome.tabBarTop");
    expect(component).toContain("appTheme.colors.gold");
    expect(component).toContain("appTheme.colors.goldPale");
    expect(component).toContain("appTheme.colors.cream");
    expect(component).toContain("useSafeAreaInsets");
    expect(component).toContain("borderBottomWidth: 3.5");
    expect(component).not.toContain("APP_COLORS.gold");
    expect(component).not.toContain("APP_COLORS.cream");
    expect(component).not.toMatch(/appTheme\.id\s*[!=]==\s*["']ishraqa["']/);
  });

  it("تستخدم الأيقونات ترسًا منحوتًا حقيقيًا وتضبط تفريغ الأيقونة النشطة للكبسولة العائمة", () => {
    const icons = read("components/ui/tab-icons.tsx");
    expect(icons).toContain("GEAR_OUTER_PATH");
    expect(icons).not.toContain("[0, 45, 90, 135, 180, 225, 270, 315]");
    expect(icons).toContain("focused?: boolean");
    expect(icons).toContain('appTheme.style.tabBarVariant === "floating-capsule"');
    expect(icons).toContain("appTheme.style.tabActivePillBg");
    expect(icons).not.toMatch(/appTheme\.id\s*[!=]==\s*["']ishraqa["']/);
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

describe("مسرح الرئيسية الملموس والمؤثرات الحركية المريحة وبانرات إشراقة", () => {
  it("يدعم home-majlis-stage الشرارات المشمسة والشعار المرتد وزر الدفع ثلاثي الأبعاد عبر style.*", () => {
    const stage = read("components/tarneeb/home-majlis-stage.tsx");
    expect(stage).toContain("resolvedTheme.style.showAmbientMotes");
    expect(stage).toContain('resolvedTheme.style.styleFamily === "tactile"');
    expect(stage).toContain("SunlitAmbientSparkles");
    expect(stage).toContain("showCardCrestFinial");
    expect(stage).toContain('headerOrnament !== "royal-diamond"');
    expect(stage).toContain('logoStageVariant === "tactile-cards"');
    expect(stage).toContain('ctaVariant === "tactile-press"');
    expect(stage).toContain("borderBottomWidth: 5");
    expect(stage).toContain("appTheme.colors.goldDeep");
    expect(stage).toContain("appTheme.colors.night");
    expect(stage).toContain("useReduceMotion");
    expect(stage).not.toMatch(/(?:appTheme|resolvedTheme)\.id\s*[!=]==\s*["']ishraqa["']/);
    expect(stage).not.toContain("Animated.loop");
  });

  it("يحترم ProgressionCard قواعد الأسلوب الملموس وشريط التقدم الزيتي والضغط المرن", () => {
    const card = read("components/tarneeb/progression-card.tsx");
    expect(card).toContain("appTheme.style.showCardCrestFinial");
    expect(card).toContain("appTheme.style.showInnerRim");
    expect(card).toContain("appTheme.style.showTopSheen");
    expect(card).toContain("appTheme.style.cardBottomLedgeWidth");
    expect(card).toContain("appTheme.colors.slate");
    expect(card).toContain("appTheme.colors.goldBright");
    expect(card).not.toContain("color: APP_COLORS.cream");
    expect(card).not.toContain("color: APP_COLORS.goldPale");
    expect(card).not.toMatch(/appTheme\.id\s*[!=]==\s*["']ishraqa["']/);
  });

  it("يضيف نبرة إشراقة المستقلة للبانرات ويلون بانر التثبيت والبطاقة اليومية ديناميكيًا", () => {
    const banner = read("components/tarneeb/announcement-banner.tsx");
    expect(banner).toContain('case "ishraqa":');
    expect(banner).toContain("#FFF8E6");
    expect(banner).toContain("#B83E25");
    expect(banner).toContain("#1F2421");

    const pwa = read("components/pwa-install-banner.tsx");
    expect(pwa).toContain("appTheme.colors.cream");
    expect(pwa).toContain("appTheme.colors.night");
    expect(pwa).toContain("appTheme.colors.goldPale");
    expect(pwa).not.toContain("color: APP_COLORS.cream");
    expect(pwa).not.toContain("color: APP_COLORS.night");
    expect(pwa).not.toContain("color: APP_COLORS.goldPale");

    const index = read("app/(tabs)/index.tsx");
    expect(index).toContain("promoCardIshraqa");
    expect(index).toContain("appTheme.style.dailyPuzzleBg");
    expect(index).toContain("appTheme.style.showInnerRim");
    expect(index).toContain('secondaryActionCard: { flexGrow: 1, width: "100%", marginTop: 0, paddingHorizontal: 8, paddingVertical: 8 }');
    expect(index).toMatch(/styles\.campaignOutcomeCard[\s\S]{0,420}appTheme\.style\.styleFamily === "tactile"[\s\S]{0,420}appTheme\.surfaces\.cardSurface/);
    expect(index).toMatch(/styles\.roundShortcutExit[\s\S]{0,360}appTheme\.style\.styleFamily === "tactile"[\s\S]{0,360}appTheme\.surfaces\.cardSurface/);
  });
});

describe("ضوابط الأداء في هوية «إشراقة» ومنع الحلقات الخلفية", () => {
  it("يوقف حركات الخلفية في التبويبات المخفية ويزيل حلقات SVG والضغط الثقيلة", () => {
    const shell = read("components/ui/royal-screen-shell.tsx");
    expect(shell).toContain("allowAmbientMotion={false}");

    const index = read("app/(tabs)/index.tsx");
    expect(index).toContain("useIsFocused");

    const stage = read("components/tarneeb/home-majlis-stage.tsx");
    expect(stage).not.toContain("RadialGradient");
    expect(stage).not.toContain("glowBreath");
    expect(stage).not.toContain("pipBreath");
    expect(stage).not.toContain("SunlitCornerSparkle");

    const progression = read("components/tarneeb/progression-card.tsx");
    expect(progression).not.toContain("withRepeat");

    const sectionCard = read("components/ui/section-card.tsx");
    expect(sectionCard).not.toContain("useSharedValue");
    expect(sectionCard).not.toContain("useAnimatedStyle");

    const card = read("components/tarneeb/card.tsx");
    expect(card).not.toContain("withRepeat");
    expect(card).not.toContain("auraPulse");

    const table = read("components/tarneeb/table.tsx");
    expect(table).not.toContain("tactileAuraPulse");
  });
});

