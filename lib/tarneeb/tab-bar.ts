import { APP_COLORS } from "./theme-tokens";
import type { GamePhase } from "./types";

/**
 * منطق شريط التبويب السفلي (نقي وقابل للاختبار — بلا React).
 *
 * قاعدتان:
 * 1. شاشة "home" وحدها تُظهر الشريط؛ كل أطوار اللعب (مزايدة/حكم/لعب/نتائج)
 *    تخفيه بالكامل عبر `display: "none"` من خيارات التنقل المركزية.
 * 2. هندسة الشريط محسوبة من معادلة واحدة: أيقونة + نص + حشوات، بحيث لا
 *    يُقص النص العربي على Android مع edge-to-edge.
 */

export const TAB_BAR_ICON_SIZE = 23;
export const TAB_BAR_LABEL_FONT_SIZE = 11;
export const TAB_BAR_LABEL_LINE_HEIGHT = 15;
export const TAB_BAR_TOP_PADDING = 7;
export const TAB_BAR_MIN_CONTENT_HEIGHT = 60;

export const TAB_BAR_ACTIVE_TINT = APP_COLORS.goldPale;
export const TAB_BAR_INACTIVE_TINT = "rgba(235, 224, 192, 0.68)";
export const TAB_BAR_SURFACE_TOP = "#0A261C";
export const TAB_BAR_SURFACE_BOTTOM = "#051610";

/** true عندما تكون الشاشة جزءًا من سير اللعب (يُخفى الشريط). */
export function isGamePhase(phase: GamePhase): boolean {
  return phase !== "home";
}

export interface TabBarMetrics {
  height: number;
  paddingTop: number;
  paddingBottom: number;
  /** حشوة عنصر التبويب نفسه: صفر ليبقى النص ضمن الارتفاع المحسوب. */
  itemPaddingBottom: number;
  labelFontSize: number;
  labelLineHeight: number;
}

export interface RoyalTabBarStyle {
  height: number;
  paddingTop: number;
  paddingBottom: number;
  backgroundColor: string;
  borderTopWidth: number;
  borderTopColor: string;
  elevation: number;
  direction: "rtl";
}

/**
 * يحسب أبعاد الشريط من inset السفلي: الارتفاع يغطي دائمًا
 * (أيقونة + سطر نص + الحشوة العلوية + inset النظام) فلا يُقص النص.
 */
export function getTabBarMetrics(insetsBottom: number): TabBarMetrics {
  const safeBottom = Math.max(0, insetsBottom);
  const contentHeight = Math.max(
    TAB_BAR_MIN_CONTENT_HEIGHT,
    TAB_BAR_TOP_PADDING + TAB_BAR_ICON_SIZE + TAB_BAR_LABEL_LINE_HEIGHT,
  );
  return {
    height: contentHeight + safeBottom,
    paddingTop: TAB_BAR_TOP_PADDING,
    paddingBottom: safeBottom,
    itemPaddingBottom: 0,
    labelFontSize: TAB_BAR_LABEL_FONT_SIZE,
    labelLineHeight: TAB_BAR_LABEL_LINE_HEIGHT,
  };
}

export const TAB_BAR_CAPSULE_SIDE_INSET = 12;
export const TAB_BAR_CAPSULE_PADDING_HORIZONTAL = 14;

/** يحسب المسافة السفلية للكبسولة العائمة دون قص تسميات التبويب العربية. */
export function getFloatingCapsuleBottomInset(safeBottom: number): number {
  return Math.max(4, safeBottom - 2);
}

/**
 * النمط المشترك لشريط المجلس الملكي المدمج (يُستخدم في `_layout.tsx`
 * وعند الاستعادة في `index.tsx` لمنع رجوع الألوان القديمة).
 */
export function getRoyalTabBarStyle(metrics: TabBarMetrics): RoyalTabBarStyle {
  return {
    height: metrics.height,
    paddingTop: metrics.paddingTop,
    paddingBottom: metrics.paddingBottom,
    backgroundColor: APP_COLORS.deepGreen,
    borderTopWidth: 0,
    borderTopColor: "transparent",
    elevation: 0,
    direction: "rtl",
  };
}
