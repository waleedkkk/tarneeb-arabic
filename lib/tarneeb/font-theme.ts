export type AppFontTheme = "plex-cairo" | "plex" | "noto";

export interface AppFontFamilies {
  regular: string;
  bold: string;
  extraBold: string;
}

export const FONT_THEMES: { value: AppFontTheme; label: string; description: string }[] = [
  { value: "plex-cairo", label: "بلكس + قاهرة", description: "نص هادئ وعناوين احتفالية" },
  { value: "plex", label: "بلكس فقط", description: "هوية هادئة موحدة" },
  { value: "noto", label: "نوتو الأصلي", description: "الخط السابق للتوافق" },
];

const FONT_FAMILIES: Record<AppFontTheme, AppFontFamilies> = {
  "plex-cairo": {
    regular: "IBMPlexSansArabic_400Regular",
    bold: "IBMPlexSansArabic_700Bold",
    extraBold: "Cairo_800ExtraBold",
  },
  plex: {
    regular: "IBMPlexSansArabic_400Regular",
    bold: "IBMPlexSansArabic_700Bold",
    extraBold: "IBMPlexSansArabic_700Bold",
  },
  noto: {
    regular: "NotoSansArabic_400Regular",
    bold: "NotoSansArabic_700Bold",
    extraBold: "NotoSansArabic_800ExtraBold",
  },
};

let currentTheme: AppFontTheme = "plex-cairo";

export function resolveAppFontTheme(value: unknown): AppFontTheme {
  return value === "plex" || value === "noto" || value === "plex-cairo" ? value : "plex-cairo";
}

export function resolveAppFontFamilies(theme: AppFontTheme): AppFontFamilies {
  return FONT_FAMILIES[resolveAppFontTheme(theme)];
}

export function setAppFontTheme(theme: AppFontTheme): void {
  currentTheme = resolveAppFontTheme(theme);
}

export function currentAppFontFamilies(): AppFontFamilies {
  return FONT_FAMILIES[currentTheme];
}
