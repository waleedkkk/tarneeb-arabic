import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

import { THEME_PACKS } from "../lib/tarneeb/themes";

const source = readFileSync(join(process.cwd(), "app/(tabs)/settings.tsx"), "utf8");

describe("قسم الثيم في الإعدادات", () => {
  it("يعرض قسمًا موحدًا باسم «الثيم» يمرّ على سجل الحزم", () => {
    expect(source).toContain('title="الثيم"');
    expect(source).toContain("THEME_PACKS");
    expect(source).toContain("updateSettings({ themePack:");
  });

  it("يعرض كل حزمة ببطاقة معاينة باسمها وظهرها الخاص", () => {
    // يعبر عن أسماء الحزم من السجل (لا تتكرر كنصوص) ويعرض ظهر كل حزمة في المعاينة.
    expect(source).toContain("pack.label");
    expect(source).toContain("pack.cardBack.key");
    expect(Object.keys(THEME_PACKS)).toHaveLength(6);
  });

  it("أزيلت الأقسام القديمة الثلاثة (سطح/نقش/وجه)", () => {
    expect(source).not.toContain('title="سطح الطاولة"');
    expect(source).not.toContain('title="نقش ظهر البطاقات"');
    expect(source).not.toContain('title="وجه البطاقات"');
  });

  it("المعاينة السريعة تعمل بمعرّف الحزمة", () => {
    expect(source).toContain("themePack={settings.themePack}");
    expect(source).not.toContain("cardFaceTheme={");
  });
});
