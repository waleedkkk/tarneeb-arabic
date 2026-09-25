import { describe, expect, it } from "vitest";

import { FONT_THEMES, resolveAppFontFamilies, resolveAppFontTheme, setAppFontTheme, currentAppFontFamilies } from "../lib/tarneeb/font-theme";
import { APP_FONTS } from "../lib/tarneeb/theme-tokens";

describe("ثيمات الخط العربي", () => {
  it("الوضع الافتراضي بلكس للنصوص وقاهرة للعناوين", () => {
    setAppFontTheme("plex-cairo");
    expect(currentAppFontFamilies()).toEqual({
      regular: "IBMPlexSansArabic_400Regular",
      bold: "IBMPlexSansArabic_700Bold",
      extraBold: "Cairo_800ExtraBold",
    });
    expect(APP_FONTS.extraBold).toBe("Cairo_800ExtraBold");
  });

  it("يرفض القيم غير المعروفة ويعيد الافتراضي", () => {
    expect(resolveAppFontTheme("unknown")).toBe("plex-cairo");
    expect(resolveAppFontFamilies("plex").extraBold).toBe("IBMPlexSansArabic_700Bold");
    expect(resolveAppFontFamilies("noto").regular).toBe("NotoSansArabic_400Regular");
    expect(FONT_THEMES.map((theme) => theme.value)).toEqual(["plex-cairo", "plex", "noto"]);
    setAppFontTheme("plex-cairo");
  });
});
