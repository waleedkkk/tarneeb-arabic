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

  it("تثبيت الرمز بعد نجاح الإعداد لا قبله (حتى لا يمسحه التنظيف)", () => {
    const rtcSource = readFileSync(join(process.cwd(), "lib/tarneeb/rtc-room-context.tsx"), "utf8");
    expect(rtcSource.indexOf("await connectDescriptor(issued.descriptor")).toBeLessThan(
      rtcSource.indexOf("setRtcJoinCode(issued.joinCode)"),
    );
    const lanSource = readFileSync(join(process.cwd(), "lib/tarneeb/local-room-context.tsx"), "utf8");
    expect(lanSource.indexOf("configureSecureRoom(issued.descriptor")).toBeLessThan(
      lanSource.indexOf("setRoomJoinCode(issued.joinCode)"),
    );
  });
});
