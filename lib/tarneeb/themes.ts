/**
 * نظام حزم الثيم الموحّد: حزمة واحدة = ثيم كامل (خلفية الشاشة، لباد الطاولة،
 * حوافها، وجوه البطاقات، ظهورها، اللون المميز). مصدر الحقيقة الوحيد للثيمات.
 * مرجع التصميم: docs/superpowers/specs/2026-09-26-theme-packs-design.md.
 */

import { HEX_COLOR_RE, type ThemePackOverrides } from "../../shared/game-admin-runtime";
import { APP_COLORS } from "./theme-tokens";
import type { Suit } from "./types";

export type ThemePackId = "classic" | "cafe" | "midnight" | "majesty" | "desert" | "andalus" | "ishraqa";

/** مفاتيح مجموعات أنماط ظهر البطاقة المتاحة — يطابق مفاتيح CARD_BACK_THEMES في components/tarneeb/card.tsx. */
export const CARD_BACK_KEYS = ["royal", "navy", "emerald", "walnut", "majesty", "arabesque", "sadu", "palace", "ishraqa"] as const;
export type CardBackKey = (typeof CARD_BACK_KEYS)[number];

/** ألوان الورق الرباعية (0KB صور — توكنز لونية فقط): بستوني أسود، كبة أحمر، سباتي أخضر، ديناري أزرق. */
export const FOUR_COLOR_SUIT_TOKENS = {
  spades: "#14181F",
  hearts: "#C81E1E",
  clubs: "#11693E",
  diamonds: "#1558B0",
} as const;

/** ألوان السباتي والديناري فوق الأسطح الداكنة (ميدالية الطرنيب وبطاقات القوة). */
export const FOUR_COLOR_ON_DARK_TOKENS = {
  clubs: "#34D399",
  diamonds: "#60A5FA",
} as const;

export interface CardFacePalette {
  /** خلفية بطاقة الوجه. */
  bg: string;
  /** نص/رمز البستوني والسباتي. */
  black: string;
  /** نص/رمز الكبة والديناري. */
  red: string;
  /** لون اختياري للسباتي عند تفعيل وضع الألوان الأربعة. */
  clubs?: string;
  /** لون اختياري للديناري عند تفعيل وضع الألوان الأربعة. */
  diamonds?: string;
  /** حواف اختيارية لوجه البطاقة (تستخدمها حزمة majesty). */
  rim?: string;
}

export interface CardBackStyle {
  /** مفتاح مجموعة أنماط الظهر CSS في components/tarneeb/card.tsx. */
  key: CardBackKey;
  // لاحقًا: art?: string لرسمة ظهر مولّدة بالذكاء الاصطناعي دون إعادة هيكلة.
}

export interface ThemePack {
  id: ThemePackId;
  /** الاسم العربي المعروض في الإعدادات. */
  label: string;
  /** خلفية الشاشة خلف الطاولة. */
  screen: string;
  /** قطبية خلفية الشاشة الخارجية للطاولة (افتراضيًا داكنة). */
  screenScheme?: "dark" | "light";
  /** لون لباد الطاولة. */
  table: string;
  /** حواف الطاولة. */
  border: string;
  cardFace: CardFacePalette;
  cardBack: CardBackStyle;
  /** اللون المميز (أزرار/توهج الدور/توكيدات). */
  accent: string;
  /** مكافأة التقدّم التي تفتح الحزمة (rewards.ts). غيابها = حزمة مجانية. */
  rewardId?: string;
}

export const THEME_PACKS: Record<ThemePackId, ThemePack> = {
  classic: {
    id: "classic",
    label: "الزمرّد الكلاسيكي",
    screen: APP_COLORS.ink,
    table: APP_COLORS.cardTable,
    border: "#C9A84C",
    accent: APP_COLORS.gold,
    cardFace: { bg: "#F1E3C4", black: "#000000", red: "#C81E1E" },
    cardBack: { key: "emerald" },
  },
  cafe: {
    id: "cafe",
    label: "مجلس الكافيه",
    screen: "#3D2413",
    table: "#6B4226",
    border: "#D9B28C",
    accent: "#D9B28C",
    cardFace: { bg: "#EEDCB8", black: "#000000", red: "#C81E1E" },
    cardBack: { key: "walnut" },
  },
  midnight: {
    id: "midnight",
    label: "سرب الليل",
    screen: "#0A1733",
    table: "#16325F",
    border: "rgba(183,214,239,0.55)",
    accent: "#7FB4E3",
    cardFace: { bg: "#ECE2CA", black: "#000000", red: "#C81E1E" },
    cardBack: { key: "navy" },
  },
  majesty: {
    id: "majesty",
    label: "صوالين الفخامة",
    screen: "#131316",
    table: "#232329",
    border: "#C9A84C",
    accent: "#C9A84C",
    cardFace: { bg: "#F2E2BA", black: "#000000", red: "#C81E1E", rim: "#C9A84C" },
    cardBack: { key: "majesty" },
  },
  desert: {
    id: "desert",
    label: "صحراء",
    screen: "#3A2614",
    table: "#8C6239",
    border: "#E8C98A",
    accent: "#E8B865",
    cardFace: { bg: "#F0DDBA", black: "#000000", red: "#C81E1E" },
    cardBack: { key: "arabesque" },
    rewardId: "theme-desert",
  },
  andalus: {
    id: "andalus",
    label: "الأندلس",
    screen: "#16232A",
    table: "#2D5B57",
    border: "#D9A35B",
    accent: "#E0A458",
    cardFace: { bg: "#F1E2C2", black: "#000000", red: "#C81E1E", rim: "#D9A35B" },
    cardBack: { key: "sadu" },
    rewardId: "theme-second",
  },
  ishraqa: {
    id: "ishraqa",
    label: "إشراقة المشمسة",
    screen: "#F7F1E4",
    screenScheme: "light",
    table: "#176B57",
    border: "#D6A33A",
    accent: "#176B57",
    cardFace: { bg: "#F2E4C8", black: "#000000", red: "#C81E1E", rim: "#C9B89C" },
    cardBack: { key: "ishraqa" },
  },
};

/** ظهر الورق الفعلي: اختيار اللاعب إن وُجد، وإلا ظهر الحزمة. */
export function effectiveCardBack(pack: ThemePack, override: CardBackKey | null | undefined): CardBackKey {
  return override ?? pack.cardBack.key;
}

/**
 * يطبّق تعديلات لوحة الإدارة على حزمة الثيم دون تعديل THEME_PACKS الأصلية.
 * يتجاهل أي قيمة لون غير مطابقة لـ HEX_COLOR_RE بأمان.
 */
export function applyThemePackOverride(
  pack: ThemePack,
  overrides?: ThemePackOverrides | null,
): ThemePack {
  const ov = overrides?.[pack.id];
  if (!ov) return pack;
  const label = typeof ov.label === "string" && ov.label.trim().length > 0 ? ov.label.trim() : pack.label;
  const screen = typeof ov.screen === "string" && HEX_COLOR_RE.test(ov.screen) ? ov.screen : pack.screen;
  const table = typeof ov.table === "string" && HEX_COLOR_RE.test(ov.table) ? ov.table : pack.table;
  const border = typeof ov.border === "string" && HEX_COLOR_RE.test(ov.border) ? ov.border : pack.border;
  const accent = typeof ov.accent === "string" && HEX_COLOR_RE.test(ov.accent) ? ov.accent : pack.accent;
  if (
    label === pack.label &&
    screen === pack.screen &&
    table === pack.table &&
    border === pack.border &&
    accent === pack.accent
  ) {
    return pack;
  }
  return { ...pack, label, screen, table, border, accent };
}

/** يعيد الحزمة المطلوبة، وعند معرّف غائب أو مجهول يعتمد `classic` دون أي تحطم. */
export function getThemePack(
  id: string | null | undefined,
  overrides?: ThemePackOverrides | null,
): ThemePack {
  const base = id && Object.hasOwn(THEME_PACKS, id) ? THEME_PACKS[id as ThemePackId] : THEME_PACKS.classic;
  return overrides ? applyThemePackOverride(base, overrides) : base;
}

/**
 * يحلّ وجه الورق الفعلي فوق الحزمة: العاجي يُبقي لوحة الحزمة كما هي،
 * والأبيض يستبدل الخلفية فقط بأبيض ناصع، وعند تفعيل الألوان الأربعة
 * يُضاف الأخضر للسباتي والأزرق للديناري.
 */
export function resolveCardFace(
  pack: ThemePack,
  color: string | null | undefined,
  fourColorDeck = false,
): CardFacePalette {
  const base = color === "white" ? { ...pack.cardFace, bg: "#FFFFFF" } : pack.cardFace;
  if (!fourColorDeck) return base;
  return {
    ...base,
    clubs: FOUR_COLOR_SUIT_TOKENS.clubs,
    diamonds: FOUR_COLOR_SUIT_TOKENS.diamonds,
  };
}

/** يعيد لون الحبر المناسب لنوع الورقة مع احترام وضع الألوان الأربعة عند تفعيله. */
export function resolveSuitInkColor(
  suit: Suit,
  cardFace: CardFacePalette,
  illustrated = false,
): string {
  if (suit === "clubs" && cardFace.clubs) return cardFace.clubs;
  if (suit === "diamonds" && cardFace.diamonds) return cardFace.diamonds;
  const isRed = suit === "hearts" || suit === "diamonds";
  return illustrated
    ? (isRed ? "#C82820" : "#1C1917")
    : (isRed ? cardFace.red : cardFace.black);
}

export const CARD_FACE_STYLES = ["auto", "majlis", "illustrated"] as const;
export type CardFaceStyle = (typeof CARD_FACE_STYLES)[number];

/**
 * يحسم ما إذا كان وجه البطاقة يُرسم بالنمط الكلاسيكي المرسوم (نقاط 2–10 ورسوم J/Q/K
 * والزاوية السفلية المقلوبة) أم بنمط «مجلس» ذي الرمز الأوسط الكبير.
 */
export function isIllustratedCardFace(
  cardFaceStyle: CardFaceStyle | null | undefined,
  isTactileTheme: boolean,
): boolean {
  if (cardFaceStyle === "illustrated") return true;
  if (cardFaceStyle === "majlis") return false;
  return isTactileTheme;
}

/** حجم رموز وجه البطاقة القابل للضبط من الإعدادات — المتوسط هو القيم الأصلية. */
export type CardSymbolSize = "small" | "medium" | "large";

/** الرمز الصغير: رمز الفهرس تحت الرقم في زاوية البطاقة (كاملة/مصغّرة). */
export const CARD_PIP_SIZES: Record<CardSymbolSize, { full: number; compact: number }> = {
  small: { full: 14, compact: 11 },
  medium: { full: 18, compact: 14 },
  large: { full: 25, compact: 20 },
};

/** الرمز الكبير: الشعار الأوسط للبطاقة (كاملة/مصغّرة) — الكبير عملاق قريب من الحواف. */
export const CARD_EMBLEM_SIZES: Record<CardSymbolSize, { full: number; compact: number }> = {
  small: { full: 26, compact: 20 },
  medium: { full: 33, compact: 26 },
  large: { full: 50, compact: 40 },
};

/** نمط نص الرمز الصغير — lineHeight أكبر دائمًا من fontSize حتى لا يُقصّ النص. */
export function getCardPipStyle(size: CardSymbolSize, compact: boolean): { fontSize: number; lineHeight: number; marginTop: number } {
  const fontSize = compact ? CARD_PIP_SIZES[size].compact : CARD_PIP_SIZES[size].full;
  return { fontSize, lineHeight: fontSize + 2, marginTop: compact ? -1 : -2 };
}

/** نمط نص الرمز الكبير — lineHeight أكبر دائمًا من fontSize حتى لا يُقصّ النص. */
export function getCardEmblemStyle(size: CardSymbolSize, compact: boolean): { fontSize: number; lineHeight: number } {
  const fontSize = compact ? CARD_EMBLEM_SIZES[size].compact : CARD_EMBLEM_SIZES[size].full;
  return { fontSize, lineHeight: fontSize + 4 };
}
