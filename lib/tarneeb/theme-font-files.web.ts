import { NotoSansArabic_400Regular } from "@expo-google-fonts/noto-sans-arabic/400Regular";
import { NotoSansArabic_700Bold } from "@expo-google-fonts/noto-sans-arabic/700Bold";
import { NotoSansArabic_800ExtraBold } from "@expo-google-fonts/noto-sans-arabic/800ExtraBold";
import type { FontSource } from "expo-font";

import type { AppFontTheme } from "./font-theme";

/**
 * نسخة الويب من خريطة خطوط الثيمات: تستخدم ملفات WOFF2 مشذّبة للعربية واللاتينية
 * (أصغر بنحو 75-85% من TTF) مع إبقاء TTF الأصلي لنسخة Android/iOS في theme-font-files.ts.
 */
export const THEME_FONT_FILES: Record<AppFontTheme, Record<string, FontSource>> = {
  "plex-cairo": {
    IBMPlexSansArabic_400Regular: require("../../assets/fonts/IBMPlexSansArabic_400Regular.woff2"),
    IBMPlexSansArabic_700Bold: require("../../assets/fonts/IBMPlexSansArabic_700Bold.woff2"),
    Cairo_800ExtraBold: require("../../assets/fonts/Cairo_800ExtraBold.woff2"),
  },
  plex: {
    IBMPlexSansArabic_400Regular: require("../../assets/fonts/IBMPlexSansArabic_400Regular.woff2"),
    IBMPlexSansArabic_700Bold: require("../../assets/fonts/IBMPlexSansArabic_700Bold.woff2"),
  },
  noto: {
    NotoSansArabic_400Regular,
    NotoSansArabic_700Bold,
    NotoSansArabic_800ExtraBold,
  },
};
