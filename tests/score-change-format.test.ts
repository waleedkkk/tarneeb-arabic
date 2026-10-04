import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { formatScoreChange } from "../lib/tarneeb/score-display";

describe("سطر فرق النقاط: أرقام فقط بلا صفر", () => {
  it("الصفر لا يُرسم إطلاقًا", () => {
    expect(formatScoreChange(0)).toBeNull();
  });

  it("الموجب بإشارة +", () => {
    expect(formatScoreChange(10)).toBe("+10");
  });

  it("السالب برقمه فقط", () => {
    expect(formatScoreChange(-4)).toBe("-4");
  });
});

describe("ScoreBlock: سطر شبح يحفظ تساوي الرقمين عند الصفر", () => {
  it("الفرع البديل موجود بنفس الارتفاع ومخفي بصريًا وتقنيًا", () => {
    const src = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    // nbsp يحجز صندوق السطر، وopacity يخفيه، وخصائص إخفاء قارئ الشاشة تمنع نطقه.
    expect(src).toContain("\\u00A0");
    expect(src).toContain("hiddenChange");
    expect(src).toContain("importantForAccessibility");
  });
});
