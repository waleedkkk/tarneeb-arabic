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
  "app/(tabs)/account.tsx",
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

describe("محاذاة النصوص فيزيائية يمين (لا قلب تلقائي في textAlign)", () => {
  // تصحيح فرضية قديمة: كان يُظن أن Android يقلب textAlign يمين↔يسار تلقائيًا
  // فيُعاد "left" على الأصلي. مصدر RN 0.81 يكذّبها:
  // TextAttributeProps.getTextAlignment تُعيد Gravity.LEFT الحرفية متى كانت
  // الـView غير RTL — وشجرة الـViews فعليًا LTR (بينما Yoga قد يتصرّف RTL)،
  // فكانت كل عناوين rtlTextAlign() تُرسم يسارًا على APK ويمينًا على الويب.
  // القاعدة الآن: يمين حرفية دائمًا على المنصتين.
  it("rtlTextAlign تعيد يمينًا دائمًا بلا تشعب منصات", () => {
    const rtlStyle = read("lib/rtl-style.ts");
    expect(rtlStyle).toContain("rtlTextAlign");
    // نستهدف جسم الدالة نفسها (لا الملف كله — فـ startAlign تعيد right أصلًا).
    const body = rtlStyle.slice(rtlStyle.indexOf("export function rtlTextAlign"));
    expect(body).toContain('return "right"');
    expect(body).not.toContain("left");
  });

  it("لا textAlign يسار في نصوص عربية (الاستثناء: حقول ltr والتشخيص)", () => {
    for (const file of [
      "app/(tabs)/account.tsx",
      "app/(tabs)/index.tsx",
      "components/account/account-management-section.tsx",
      "components/account/profile-editor-sheet.tsx",
    ]) {
      // استثناء مقصود: حقول إدخال ltr صراحةً (writingDirection: "ltr").
      const arabicLines = read(file)
        .split("\n")
        .filter((line) => !line.includes('writingDirection: "ltr"'))
        .join("\n");
      expect(arabicLines, file).not.toContain('textAlign: "left"');
    }
  });

  it("ورقتا المباراة والسجل تثبتان direction rtl (نافذة Modal الأصلية LTR)", () => {
    // نافذة Modal على Android لا ترث RTL (نافذة منفصلة)، فصفوف row-reverse
    // فيها معكوسة عن الويب (بوابة فوق dir=rtl). التثبيت الصريح يوحد المنصتين.
    const index = read("app/(tabs)/index.tsx");
    expect(index).toMatch(/gameMenuSheet:\s*\{[^}]*direction:\s*"rtl"/);
    expect(index).toMatch(/logSheet:\s*\{[^}]*direction:\s*"rtl"/);
  });

  it("عناوين ورقة المباراة والسجل (Modal) تستخدم المساعدة", () => {
    const index = read("app/(tabs)/index.tsx");
    const uses = index.match(/textAlign: rtlTextAlign\(\)/g) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(9);
  });

  it("بطاقة الخصم المنبثقة تستخدم المساعدة", () => {
    const table = read("components/tarneeb/table.tsx");
    const uses = table.match(/textAlign: rtlTextAlign\(\)/g) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(4);
  });

  it("لا alignItems flex-start في شجرة الحساب (يسار تحت ltr المثبت — استخدم flex-end لليمين)", () => {
    // داخل جذر مثبت ltr تعني flex-start اليسار فيزيائيًا في الأعمدة، فتثبت
    // كتل النصوص العربية يسارًا على المنصتين. flex-end تعني اليمين (بداية RTL).
    // (مسموح في الصفوف للمحاذاة الرأسية فقط — ولا يوجد هناك.)
    for (const file of [
      "app/(tabs)/account.tsx",
      "components/account/account-management-section.tsx",
      "components/account/profile-editor-sheet.tsx",
    ]) {
      expect(read(file), file).not.toContain('alignItems: "flex-start"');
    }
  });

  it("SectionCard المشتركة تسمح للمضيف بتمرير المحاذاة", () => {
    expect(read("components/ui/section-card.tsx")).toContain("titleStyle");
    expect(read("components/ui/section-card.tsx")).toContain("hintStyle");
    expect(read("app/(tabs)/account.tsx")).toContain("titleStyle");
  });
});