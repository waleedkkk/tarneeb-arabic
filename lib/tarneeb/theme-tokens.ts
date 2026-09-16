/**
 * المصدر الوحيد لهوية طرنيب البصرية: لوحة الألوان (أخضر اللباد + الذهبي
 * على الداكن) وعائلات الخط العربي المدمجة. استخدم هذه التوكن بدل القيم
 * الحرفية المباشرة في الأنماط.
 */

export const APP_COLORS = {
  gold: "#E3B341",
  goldDeep: "#D4AF37",
  goldPale: "#F5D889",
  goldBright: "#FBBF24",
  cream: "#FFF8E7",
  parchment: "#FFFDF6",
  ink: "#0E3B2E",
  pine: "#16624A",
  moss: "#173C2F",
  deepGreen: "#09221B",
  cardTable: "#0E3F2F",
  mint: "#B4D6C7",
  mintPale: "#D9EEE4",
  slate: "#52635C",
  night: "#17211D",
  danger: "#D32F2F",
  dangerSoft: "#F59892",
  info: "#38BDF8",
} as const;

export type AppColorName = keyof typeof APP_COLORS;

/** عائلات Noto Sans Arabic المدمجة (تعمل دون إنترنت بعد تثبيت الحزمة). */
export const APP_FONTS = {
  regular: "NotoSansArabic_400Regular",
  bold: "NotoSansArabic_700Bold",
  extraBold: "NotoSansArabic_800ExtraBold",
} as const;

/** حد اللمس الأدنى (44pt) وهامش توسيع للأزرار الأيقونية الصغيرة. */
export const TOUCH_SLOP = { top: 10, bottom: 10, left: 10, right: 10 } as const;

/** إيقاع التباعد الموحد (مضاعفات 4/8) للحشوات والفجوات وهوامش الأقسام. */
export const SPACING = { xs: 8, sm: 12, md: 16, lg: 24, xl: 32 } as const;
