import { NotoSansArabic_400Regular } from "@expo-google-fonts/noto-sans-arabic/400Regular";
import { NotoSansArabic_700Bold } from "@expo-google-fonts/noto-sans-arabic/700Bold";
import { NotoSansArabic_800ExtraBold } from "@expo-google-fonts/noto-sans-arabic/800ExtraBold";
import type { FontSource } from "expo-font";

import type { AppFontTheme } from "./font-theme";

/**
 * ملفات الخطوط لكل ثيمة بمفاتيح أسماء العائلات نفسها — تُحمَّل عند الإقلاع
 * ملفات الثيمة النشطة فقط (لا الكل)، والتبديل من الإعدادات يعيد التشغيل
 * فيحمّل الجديد.
 *
 * تعيش في وحدة مستقلة عمدًا: requires الأصول (ttf) لا يمكن استيرادها في
 * بيئة اختبارات node، فلا يستورد هذه الوحدة إلا app/_layout.tsx (الذي
 * لا تستورده الاختبارات أصلًا). المفاتيح يجب أن تطابق FONT_FAMILIES
 * في font-theme.ts (يختبرها font-theme-files).
 */
export const THEME_FONT_FILES: Record<AppFontTheme, Record<string, FontSource>> = {
  "plex-cairo": {
    IBMPlexSansArabic_400Regular: require("../../assets/fonts/IBMPlexSansArabic_400Regular.ttf"),
    IBMPlexSansArabic_700Bold: require("../../assets/fonts/IBMPlexSansArabic_700Bold.ttf"),
    Cairo_800ExtraBold: require("../../assets/fonts/Cairo_800ExtraBold.ttf"),
  },
  plex: {
    IBMPlexSansArabic_400Regular: require("../../assets/fonts/IBMPlexSansArabic_400Regular.ttf"),
    IBMPlexSansArabic_700Bold: require("../../assets/fonts/IBMPlexSansArabic_700Bold.ttf"),
  },
  noto: {
    NotoSansArabic_400Regular,
    NotoSansArabic_700Bold,
    NotoSansArabic_800ExtraBold,
  },
};
