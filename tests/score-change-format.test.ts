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
