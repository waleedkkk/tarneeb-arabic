import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

import {
  BUBBLE_SCREEN_MARGIN,
  clampBubbleShift,
  getBubbleMaxWidth,
  getBubbleTailLeft,
} from "../lib/tarneeb/bubble-layout";

describe("تموضع فقاعة الكلام ومنع تجاوز الشاشة", () => {
  it("يحدد عرضًا يكفي لكلمتين تقريبًا كنسبة من الشاشة", () => {
    expect(getBubbleMaxWidth(360, "left")).toBe(150);
    expect(getBubbleMaxWidth(360, "right")).toBe(150);
    expect(getBubbleMaxWidth(360, "bottom")).toBe(150);
    expect(getBubbleMaxWidth(360, "top")).toBe(140);
    expect(getBubbleMaxWidth(320, "left")).toBe(141);
    expect(getBubbleMaxWidth(320, "top")).toBe(128);
    expect(getBubbleMaxWidth(412, "right")).toBe(150);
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

  it("يربط الفقاعة بالعرض المحدد والحشوة المخفضة والمواضع الجديدة", () => {
    const content = readFileSync(join(process.cwd(), "components/tarneeb/speech-bubble.tsx"), "utf8");
    // الفقاعة ديناميكية: maxWidth بدل width ثابت، padding متناسب
    expect(content).toContain("maxWidth: bubbleMaxWidth");
    expect(content).toContain("paddingHorizontal: 10");
    expect(content).toContain("measure(");
    expect(content).toContain("clampBubbleShift");
    expect(content).toContain("translateX: shift");
    // ذيل بطبقتين (إطار ذهبي + أبيض) بدل المثلث الصغير غير المرئي
    expect(content).toContain("tailDownOuter");
    expect(content).toContain("tailSideRightOuter");
    // المقعد العلوي يسار الصورة، والجانبيان يمتدان للخارج لا فوق الأوراق
    expect(content).toContain("right: 64");
    expect(content).toContain("right: 33");
    expect(content).toContain("left: 33");
    // ذيل الشريك الجانبي يبرز خارج الحافة ليُرى
    expect(content).toContain("sideTailLeft");
    expect(content).toContain("widthForTail - 2 - shift");
  });

  it("مؤقت الإخفاء يعتمد على النص فقط فلا تُصفّره إعادة رسم الطاولة", () => {
    const content = readFileSync(join(process.cwd(), "components/tarneeb/speech-bubble.tsx"), "utf8");
    expect(content).toContain("dismissRef");
    expect(content).toContain("}, [text]);");
    const table = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(table).toContain("dismissReaction = useCallback(() => setActiveReaction(null), [])");
    expect(table).not.toContain("onDismissReaction={() => setActiveReaction(null)}");
  });
});
