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

describe("محاذاة النصوص في الشجرات RTL (الأصلي يقلب textAlign)", () => {
  it("rtlTextAlign موجودة: يمين للويب ويسار للأصلي (ينقلب يمينًا تحت RTL)", () => {
    const rtlStyle = read("lib/rtl-style.ts");
    expect(rtlStyle).toContain("rtlTextAlign");
    expect(rtlStyle).toContain('"web"');
  });

  it("لا textAlign يمين حرفي في ملفات شجرة RTL غير المثبتة", () => {
    for (const file of [
      "app/(tabs)/account.tsx",
      "components/account/account-management-section.tsx",
      "components/account/profile-editor-sheet.tsx",
    ]) {
      // استثناء مقصود: input (TextInput) — سلوك gravity لحقل الإدخال الأصلي غير
      // مؤكد من المصدر وغير مبلغ عنه، فيبقى حرفيًا حتى يرد دليل.
      const withoutInputs = read(file)
        .split("\n")
        .filter((line) => !line.trim().startsWith("input:"))
        .join("\n");
      expect(withoutInputs, file).not.toContain('textAlign: "right"');
    }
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

  it("SectionCard المشتركة تسمح للمضيف بتمرير المحاذاة", () => {
    expect(read("components/ui/section-card.tsx")).toContain("titleStyle");
    expect(read("components/ui/section-card.tsx")).toContain("hintStyle");
    expect(read("app/(tabs)/account.tsx")).toContain("titleStyle");
  });
});