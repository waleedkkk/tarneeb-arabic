import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const read = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

/** font-theme.ts تحمل requires أصول (ttf) فلا تُستورد في node —
    تُفحص شيفرتها نصًا بدل ذلك. */
function sectionKeys(src: string, section: string, theme: string): string[] {
  const after = src.split(section)[1] ?? "";
  const block = after.match(new RegExp(`"${theme}": \\{([^}]*)\\}`))?.[1] ?? "";
  return [...block.matchAll(/^\s*([A-Za-z0-9_]+):/gm)].map((match) => match[1]).sort();
}

function familyValues(src: string, theme: string): string[] {
  const after = src.split("const FONT_FAMILIES")[1] ?? "";
  const block = after.match(new RegExp(`"${theme}": \\{([^}]*)\\}`))?.[1] ?? "";
  return [...new Set([...block.matchAll(/:\s*"([^"]+)"/g)].map((match) => match[1]))].sort();
}

describe("ملفات خطوط الثيمات", () => {
  it("مفاتيح الملفات تطابق أسماء عائلات كل ثيمة", () => {
    const families = read("lib/tarneeb/font-theme.ts");
    const files = read("lib/tarneeb/theme-font-files.ts");
    for (const theme of ["plex-cairo", "plex", "noto"] as const) {
      expect(sectionKeys(files, "THEME_FONT_FILES", theme), theme).toEqual(familyValues(families, theme));
    }
  });

  it("Noto من مسارات الأوزان لا من جذر الحزمة", () => {
    const src = read("lib/tarneeb/theme-font-files.ts");
    expect(src).toContain('"@expo-google-fonts/noto-sans-arabic/400Regular"');
    expect(src).toContain('"@expo-google-fonts/noto-sans-arabic/700Bold"');
    expect(src).toContain('"@expo-google-fonts/noto-sans-arabic/800ExtraBold"');
    expect(src).not.toContain('from "@expo-google-fonts/noto-sans-arabic"');
  });

  it("font-theme نقية بلا requires أصول (تبقى قابلة للاستيراد في الاختبارات)", () => {
    const src = read("lib/tarneeb/font-theme.ts");
    expect(src).not.toContain("THEME_FONT_FILES");
    expect(src).not.toContain("require(");
  });
});

describe("الإقلاع يحمّل ثيمة واحدة فقط", () => {
  it("لا useFonts شامل ولا requires خطوط مضمنة في _layout", () => {
    const src = read("app/_layout.tsx");
    expect(src).toContain("THEME_FONT_FILES");
    expect(src).not.toContain("useFonts");
    expect(src).not.toContain('require("../assets/fonts/');
  });
});
