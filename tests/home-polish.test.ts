import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const source = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");

describe("تلميع الشاشة الرئيسية", () => {
  it("يستخدم توزيع space-between لثلاث مناطق (شعار/ميزات/أزرار-حاشية)", () => {
    expect(source).toContain('justifyContent: "space-between"');
    expect(source).toContain("homeFooter");
  });

  it("بطاقات الميزات بقيمة بارزة ونص ثانوي", () => {
    expect(source).toContain("featureValue");
    expect(source).toContain("featureValueLabel");
  });

  it("الزخرفة السفلية مكتملة وخافتة ضمن الشاشة (بلا قطع)", () => {
    expect(source).not.toContain("left: -90");
  });

  it("يبقي عناصر زر البدء/المحلي بلا تغيير أفعالها", () => {
    expect(source).toContain("onStart={game.startMatch}");
    expect(source).toContain('onLocal={() => setRoomSheetVisible(true)}');
  });
});
