import { describe, expect, it } from "vitest";

import { resolveTapAction } from "../lib/tarneeb/tap-select";

describe("الإبراز قبل الرمي: الضغطة الأولى ترفع والثانية ترمي", () => {
  it("بلا إبراز: الضغطة تُبرز ولا ترمي", () => {
    expect(resolveTapAction(null, "c1")).toBe("select");
  });

  it("ورقة مختلفة عن المبرزة: ينقل الإبراز ولا يرمي", () => {
    expect(resolveTapAction("c1", "c2")).toBe("select");
  });

  it("نفس الورقة المبرزة: الضغطة الثانية ترمي", () => {
    expect(resolveTapAction("c1", "c1")).toBe("play");
  });
});
