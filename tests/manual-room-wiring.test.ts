import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const read = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

/**
 * توصيل المصافحة اليدوية: سياق RTC ينشئ/يقبل عبر النقل اليدوي، والورقة
 * تعرض رموز QR وتوجّه المسح للمسار اليدوي — دون أي خادم إشارة.
 */
describe("توصيل الغرف اليدوية", () => {
  it("السياق ينشئ مضيفًا يدويًا ويقبل العرض والجواب", () => {
    const src = read("lib/tarneeb/rtc-room-context.tsx");
    expect(src).toContain("createManualRoom");
    expect(src).toContain("joinManualOffer");
    expect(src).toContain("acceptManualAnswer");
    expect(src).toContain("refreshManualOffer");
    expect(src).toContain("manualOfferPayload");
    expect(src).toContain("manualAnswerPayload");
    expect(src).toContain("ManualRtcRoomTransport");
  });

  it("الورقة تدخل المسار اليدوي وتعرض رموزه", () => {
    const src = read("components/tarneeb/local-room-sheet.tsx");
    expect(src).toContain("createManualRoom");
    expect(src).toContain("ManualHostLobby");
    expect(src).toContain("manualAnswerPayload");
    expect(src).toContain("دون إنترنت");
  });
});
