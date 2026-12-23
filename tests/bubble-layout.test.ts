import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

import {
  BUBBLE_SCREEN_MARGIN,
  clampBubbleShift,
  estimateBubbleWidth,
  getBubbleMaxWidth,
  getBubbleTailLeft,
  pickBottomSpotIndex,
  pickPartnerSpotIndex,
} from "../lib/tarneeb/bubble-layout";

describe("تموضع فقاعة الكلام ومنع تجاوز الشاشة", () => {
  it("يحدد عرضًا يكفي لكلمتين تقريبًا كنسبة من الشاشة", () => {
    expect(getBubbleMaxWidth(360, "left")).toBe(187);
    expect(getBubbleMaxWidth(360, "right")).toBe(187);
    expect(getBubbleMaxWidth(360, "bottom")).toBe(187);
    expect(getBubbleMaxWidth(360, "top")).toBe(200);
    expect(getBubbleMaxWidth(320, "left")).toBe(166);
    expect(getBubbleMaxWidth(320, "top")).toBe(179);
    expect(getBubbleMaxWidth(412, "right")).toBe(190);
  });

  it("يقيّد الفقاعة داخل الشاشة مع هامش أمان في كل المواضع", () => {
    // تجاوز الحافة اليمنى على شاشة 360 بعرض فقاعة 150
    expect(clampBubbleShift(300, 150, 360)).toBe(-100);
    // تجاوز الحافة اليسرى
    expect(clampBubbleShift(0, 150, 360)).toBe(BUBBLE_SCREEN_MARGIN);
    // داخل الحدود: بلا إزاحة
    expect(clampBubbleShift(100, 150, 360)).toBe(0);
    expect(clampBubbleShift(10, 150, 360)).toBe(0);
    expect(clampBubbleShift(200, 150, 360)).toBe(0);
    // شاشة ضيقة 320 وفقاعة 141
    expect(clampBubbleShift(250, 141, 320)).toBe(-81);
    // قيم غير صالحة: بلا إزاحة بدل الانهيار
    expect(clampBubbleShift(NaN, 150, 360)).toBe(0);
  });

  it("يحرك الذيل عكس الإزاحة ليبقى مشيرًا للمتكلم داخل الجسم", () => {
    expect(getBubbleTailLeft(50, 0, 150)).toBe(50);
    // إزاحة يمينًا: الذيل يسارًا
    expect(getBubbleTailLeft(50, 30, 150)).toBe(20);
    // إزاحة قصوى: الذيل مثبّت داخل الجسم لا خارجه
    expect(getBubbleTailLeft(50, 100, 150)).toBe(10);
    expect(getBubbleTailLeft(50, -100, 150)).toBe(128);
  });

  it("يربط الفقاعة بالعرض المحدد وذيل ماسي موحّد يمنع التداخل", () => {
    const content = readFileSync(join(process.cwd(), "components/tarneeb/speech-bubble.tsx"), "utf8");
    // الفقاعة تستخدم عرضاً مريحاً يمنع التفاف كلمة بكلمة
    expect(content).toContain("{ width: bubbleWidth }");
    expect(content).toContain("paddingHorizontal: 9");
    expect(content).toContain("measure(");
    expect(content).toContain("requestAnimationFrame");
    expect(content).toContain("clampBubbleShift");
    expect(content).toContain("translateX: shift");
    // ذيل ماسي موحّد بنفس الشكل لجميع المقاعد (لأعلى للشريك، لأسفل للبقية)
    expect(content).toContain("tailDiamond");
    expect(content).toContain("tailDiamondUp");
    expect(content).toContain("tailDiamondDown");
    expect(content).not.toContain("tailSideRightOuter");
    // الشريك متمركز أسفل اسمه (بلا تداخل مع الوجه أو الحواف)، والجانبيان يفتحان نحو الوسط
    expect(content).toContain("top: 92");
    expect(content).toContain("left: 10");
    expect(content).toContain("right: 10");
    expect(content).toContain("isUpTail");
  });

  it("مؤقت الإخفاء يعتمد على النص فقط فلا تُصفّره إعادة رسم الطاولة", () => {
    const content = readFileSync(join(process.cwd(), "components/tarneeb/speech-bubble.tsx"), "utf8");
    expect(content).toContain("dismissRef");
    expect(content).toContain("}, [text]);");
    const table = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(table).toContain("dismissReaction = useCallback(() => setActiveReaction(null), [])");
    expect(table).not.toContain("onDismissReaction={() => setActiveReaction(null)}");
  });

  it("عرض الفقاعة تقدير متصل بلا عتبة 12 حرفًا", () => {
    // قصيرة: ملاصقة للنص
    expect(estimateBubbleWidth(11, false, 187)).toBe(97);
    // متوسطة (14 حرفًا): تقدير ضيق لا العرض الأقصى
    expect(estimateBubbleWidth(14, true, 187)).toBe(136);
    expect(estimateBubbleWidth(14, true, 187)).toBeLessThan(187);
    // قصيرة جدًا: أرضية 72 لأطول كلمة مفردة
    expect(estimateBubbleWidth(3, false, 187)).toBe(72);
    // طويلة: تُقيَّد بالأقصى وتلتف كما قبل
    expect(estimateBubbleWidth(40, false, 187)).toBe(187);
  });

  it("المكوّن يستخدم التقدير المتصل وفقاعة الذات عشوائية البقعة", () => {
    const content = readFileSync(join(process.cwd(), "components/tarneeb/speech-bubble.tsx"), "utf8");
    expect(content).toContain("estimateBubbleWidth");
    expect(content).not.toContain("isShortPhrase");
    // فقاعة الذات فوق اليد لا فوق الأوراق، وبقعة عشوائية لا ثابتة
    expect(content).toContain("pickBottomSpotIndex");
    expect(content).toContain("BOTTOM_SPOTS");
    expect(content).not.toContain("bubbleBottom");
  });

  it("بقعة فقاعة الذات: 4 خيارات صالحة مع تقييد الحدود", () => {
    expect(pickBottomSpotIndex(() => 0)).toBe(0);
    expect(pickBottomSpotIndex(() => 0.24)).toBe(0);
    expect(pickBottomSpotIndex(() => 0.25)).toBe(1);
    expect(pickBottomSpotIndex(() => 0.5)).toBe(2);
    expect(pickBottomSpotIndex(() => 0.75)).toBe(3);
    expect(pickBottomSpotIndex(() => 0.999)).toBe(3);
    expect(pickBottomSpotIndex(() => 1)).toBe(3);
    expect(pickBottomSpotIndex(() => -0.5)).toBe(0);
  });

  it("بقعة فقاعة الشريك: دالة الاختيار صالحة والتموضع متمركز أسفل الاسم بذيل علوي", () => {
    expect(pickPartnerSpotIndex(() => 0)).toBe(0);
    expect(pickPartnerSpotIndex(() => 0.999)).toBe(1);
    const content = readFileSync(join(process.cwd(), "components/tarneeb/speech-bubble.tsx"), "utf8");
    expect(content).toContain("TOP_SPOTS");
    expect(content).toContain('top: 92, alignSelf: "center"');
    expect(content).toContain("tailDiamondUp");
  });
});
