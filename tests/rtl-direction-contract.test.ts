/**
 * عقد الاتجاه: arabicRow() تعيد "row-reverse" دائمًا، وهذا صحيح فقط ما دام
 * كل جذر شاشة يثبّت `direction: "ltr"`. لو غيّر أحدهم إلى "rtl" لعاد قلب
 * الصفوف إلى LTR على APK (Yoga: resolveDirection في ReactCommon/yoga).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

const RTL_ROOTS = [
  "app/(tabs)/index.tsx",
  "app/(tabs)/settings.tsx",
  "app/(tabs)/stats.tsx",
  "app/(tabs)/rules.tsx",
  "components/tarneeb/local-room-sheet.tsx",
  "components/tarneeb/table.tsx",
];

describe("عقد اتجاه RTL", () => {
  it("كل جذر شاشة يثبّت direction ltr (إلا أن ينقلب الصف العربي على APK)", () => {
    for (const file of RTL_ROOTS) {
      expect(read(file), file).toContain('direction: "ltr"');
    }
  });

  it("جدار الشاشة السفلي وحده ي.direction rtl (تبويب يقرأ صحيحًا)", () => {
    expect(read("app/(tabs)/_layout.tsx")).toContain('direction: "rtl"');
  });

  it("لا رجوع لـ row في arabicRow (القلبHandled يدويًا في كل المنصات)", () => {
    const rtlStyle = read("lib/rtl-style.ts");
    expect(rtlStyle).toContain('return "row-reverse"');
    expect(rtlStyle).not.toContain('return "row"');
    expect(rtlStyle).not.toContain("isNativeRTL ?");
  });
});