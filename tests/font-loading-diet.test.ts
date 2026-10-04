import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * حمية خطوط الإقلاع (بعد P1: الملفات في font-theme.ts والتحميل للثيمة النشطة):
 * لا استيراد خطوط في _layout إطلاقًا، وبلا أوزان ميتة في أي مكان يُحمَّل.
 */
const layoutSrc = () => readFileSync(join(process.cwd(), "app/_layout.tsx"), "utf8");
const themeSrc = () => readFileSync(join(process.cwd(), "lib/tarneeb/font-theme.ts"), "utf8");

describe("حمية خطوط الإقلاع", () => {
  it("لا ملفات خطوط مستوردة في _layout (الخريطة في font-theme)", () => {
    expect(layoutSrc()).not.toContain("noto-sans-arabic");
    expect(layoutSrc()).not.toContain('require("../assets/fonts/');
  });

  it("بلا أوزان ميتة في خريطة الملفات", () => {
    const src = themeSrc();
    expect(src).not.toContain("500Medium");
    expect(src).not.toContain("Cairo_700Bold");
    expect(src).not.toContain("Cairo_900Black");
  });

  it("العائلات الست المستخدمة فعليًا موجودة في الخريطة", () => {
    const src = themeSrc();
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
