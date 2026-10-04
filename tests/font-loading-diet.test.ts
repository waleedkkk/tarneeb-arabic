import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * حمية خطوط الإقلاع: الاستيراد من مسارات الأوزان (لا جذر الحزمة الذي يجر
 * الأوزان التسعة كلها)، وبلا أوزان ميتة لا theme يستخدمها (Plex500 و
 * Cairo700/900) — كلها تُحمَل قبل اختفاء البداية فتحجب الرسم.
 */
const layout = () => readFileSync(join(process.cwd(), "app/_layout.tsx"), "utf8");

describe("حمية خطوط الإقلاع", () => {
  it("Noto من مسارات الأوزان لا من جذر الحزمة", () => {
    const src = layout();
    expect(src).toContain('"@expo-google-fonts/noto-sans-arabic/400Regular"');
    expect(src).toContain('"@expo-google-fonts/noto-sans-arabic/700Bold"');
    expect(src).toContain('"@expo-google-fonts/noto-sans-arabic/800ExtraBold"');
    expect(src).not.toContain('from "@expo-google-fonts/noto-sans-arabic"');
  });

  it("بلا أوزان ميتة في useFonts", () => {
    const src = layout();
    expect(src).not.toContain("500Medium");
    expect(src).not.toContain("Cairo_700Bold");
    expect(src).not.toContain("Cairo_900Black");
  });

  it("العائلات الست المستخدمة فعليًا ما زالت تُحمَل", () => {
    const src = layout();
    for (const family of [
      "IBMPlexSansArabic_400Regular",
      "IBMPlexSansArabic_700Bold",
      "Cairo_800ExtraBold",
      "NotoSansArabic_400Regular",
      "NotoSansArabic_700Bold",
      "NotoSansArabic_800ExtraBold",
    ]) {
      expect(src, family).toContain(family);
    }
  });
});
