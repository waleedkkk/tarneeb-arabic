import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const sheetSource = readFileSync(join(process.cwd(), "components/tarneeb/local-room-sheet.tsx"), "utf8");

describe("عرض رمز الدعوة الرقمي في الردهات", () => {
  it("ردهة المضيف WSS تعرض رمز الانضمام الرقمي مع تحذير المشاركة", () => {
    expect(sheetSource).toContain("roomJoinCode");
    expect(sheetSource).toContain("شاركه فقط مع لاعبيك");
  });

  it("ردهة مضيف WebRTC تعرض رمزها الرقمي", () => {
    expect(sheetSource).toContain("rtcJoinCode");
  });

  it("يبقى QR المعروض كما هو بجانب الرمز", () => {
    expect(sheetSource).toContain("QRCode");
  });
});
