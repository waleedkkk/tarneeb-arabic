import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

import {
  BUBBLE_SCREEN_MARGIN,
  SEAT_AVATAR_SIZE,
  TABLE_FRAME_INSET,
  clampBubbleShift,
  estimateBubbleWidth,
  getBubbleMaxWidth,
  getBubbleTailLeft,
  getSeatSpotCount,
  pickBottomSpotIndex,
  pickPartnerSpotIndex,
  pickSeatSpotIndex,
  resolveOverlayBubblePlacement,
} from "../lib/tarneeb/bubble-layout";

const MOBILE_360_TABLE = { x: 10, y: 92, width: 340, height: 566 };

describe("تموضع فقاعة الكلام الطافية (Overlay) والوضع الديناميكي العشوائي", () => {
  it("يحدد عرضًا مناسبًا لكل مقعد مع تقييد عرض الشريك للفراغ الجانبي بلا تداخل", () => {
    expect(getBubbleMaxWidth(360, "left")).toBe(187);
    expect(getBubbleMaxWidth(360, "right")).toBe(187);
    expect(getBubbleMaxWidth(360, "bottom")).toBe(187);
    expect(getBubbleMaxWidth(360, "top")).toBe(129);
    expect(getBubbleMaxWidth(320, "left")).toBe(166);
    expect(getBubbleMaxWidth(320, "top")).toBe(109);
    expect(getBubbleMaxWidth(412, "right")).toBe(190);
    expect(getBubbleMaxWidth(412, "top")).toBe(155);
    expect(getBubbleMaxWidth(460, "top")).toBe(179);
  });

  it("يقيّد الفقاعة داخل الشاشة مع هامش أمان في كل المواضع", () => {
    expect(clampBubbleShift(300, 150, 360)).toBe(-100);
    expect(clampBubbleShift(0, 150, 360)).toBe(BUBBLE_SCREEN_MARGIN);
    expect(clampBubbleShift(100, 150, 360)).toBe(0);
    expect(clampBubbleShift(10, 150, 360)).toBe(0);
    expect(clampBubbleShift(200, 150, 360)).toBe(0);
    expect(clampBubbleShift(250, 141, 320)).toBe(-81);
    expect(clampBubbleShift(NaN, 150, 360)).toBe(0);
  });

  it("يحرك الذيل عكس الإزاحة ليبقى مشيرًا للمتكلم داخل الجسم", () => {
    expect(getBubbleTailLeft(50, 0, 150)).toBe(50);
    expect(getBubbleTailLeft(50, 30, 150)).toBe(20);
    expect(getBubbleTailLeft(50, 100, 150)).toBe(10);
    expect(getBubbleTailLeft(50, -100, 150)).toBe(128);
  });

  it("تُعرض الفقاعة في طبقة Overlay مستقلة فوق الطاولة لا داخل خلايا اللاعبين", () => {
    const bubbleSrc = readFileSync(join(process.cwd(), "components/tarneeb/speech-bubble.tsx"), "utf8");
    const tableSrc = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");

    expect(bubbleSrc).toContain("{ width: bubbleWidth }");
    expect(bubbleSrc).toContain("resolveOverlayBubblePlacement");
    expect(bubbleSrc).toContain("measure(");
    expect(bubbleSrc).toContain("requestAnimationFrame");
    expect(bubbleSrc).toContain("clampBubbleShift");
    expect(bubbleSrc).toContain("translateX: shift");
    expect(bubbleSrc).toContain("tailDiamond");
    expect(bubbleSrc).toContain("tailDiamondUp");
    expect(bubbleSrc).toContain("tailDiamondDown");
    expect(bubbleSrc).toContain("tailDiamondLeft");
    expect(bubbleSrc).toContain("tailDiamondRight");

    // طبقة طافية مستقلة في table.tsx، وPlayerSeat خالٍ من SpeechBubble
    expect(tableSrc).toContain("styles.bubbleOverlayLayer");
    expect(tableSrc).toContain("dynamicBubblePlacement");
    const seatStart = tableSrc.indexOf("const PlayerSeat = memo(");
    const seatEnd = tableSrc.indexOf("function PersonaInfoCard(");
    const playerSeatSlice = tableSrc.slice(seatStart, seatEnd);
    expect(playerSeatSlice).not.toContain("<SpeechBubble");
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
    expect(estimateBubbleWidth(11, false, 187)).toBe(97);
    expect(estimateBubbleWidth(14, true, 187)).toBe(136);
    expect(estimateBubbleWidth(14, true, 187)).toBeLessThan(187);
    expect(estimateBubbleWidth(3, false, 187)).toBe(72);
    expect(estimateBubbleWidth(40, false, 187)).toBe(187);
  });

  it("فقاعة الشريك تطفو بجانب صورته (لا فوق وجهه ولا فوق أوراقه) في كل البقع", () => {
    const screenWidth = 360;
    const screenHeight = 800;
    const centerX = MOBILE_360_TABLE.x + MOBILE_360_TABLE.width / 2;
    const avatarLeft = centerX - SEAT_AVATAR_SIZE / 2;
    const avatarRight = centerX + SEAT_AVATAR_SIZE / 2;
    const bubbleWidth = getBubbleMaxWidth(screenWidth, "top");

    // الموضع الافتراضي 0: يمين صورة الشريك بذيل يساري
    const spot0 = resolveOverlayBubblePlacement({
      position: "top",
      screenWidth,
      screenHeight,
      tableRect: MOBILE_360_TABLE,
      bubbleWidth,
      spotIndex: 0,
    });
    expect(spot0.left).toBeGreaterThanOrEqual(avatarRight + 8);
    expect(spot0.left + bubbleWidth).toBeLessThanOrEqual(screenWidth - BUBBLE_SCREEN_MARGIN);
    expect(spot0.tailDirection).toBe("left");
    expect(spot0.top).toBe(MOBILE_360_TABLE.y + TABLE_FRAME_INSET + 10);

    // الموضع 1: يسار صورة الشريك بذيل يميني
    const spot1 = resolveOverlayBubblePlacement({
      position: "top",
      screenWidth,
      screenHeight,
      tableRect: MOBILE_360_TABLE,
      bubbleWidth,
      spotIndex: 1,
    });
    expect(spot1.left).toBeGreaterThanOrEqual(BUBBLE_SCREEN_MARGIN);
    expect(spot1.left + bubbleWidth).toBeLessThanOrEqual(avatarLeft - 8);
    expect(spot1.tailDirection).toBe("right");

    // الموضعان 2 و3 في الوضع الديناميكي: يمين ويسار أدنى قليلًا بلا ملامسة للأوراق أو الوجه
    const spot2 = resolveOverlayBubblePlacement({
      position: "top",
      screenWidth,
      screenHeight,
      tableRect: MOBILE_360_TABLE,
      bubbleWidth,
      spotIndex: 2,
    });
    const spot3 = resolveOverlayBubblePlacement({
      position: "top",
      screenWidth,
      screenHeight,
      tableRect: MOBILE_360_TABLE,
      bubbleWidth,
      spotIndex: 3,
    });
    expect(spot2.left).toBeGreaterThanOrEqual(avatarRight + 8);
    expect(spot3.left + bubbleWidth).toBeLessThanOrEqual(avatarLeft - 8);
    expect(spot2.top!).toBeGreaterThan(spot0.top!);
    expect(spot3.top!).toBeGreaterThan(spot1.top!);
  });

  it("مواضع الخصمين والذات داخل طبقة الـ Overlay تبقى ضمن الشاشة وبذيل يشير للمتكلم", () => {
    const bubbleWidth = 150;
    for (const pos of ["left", "right", "bottom"] as const) {
      for (let spot = 0; spot < getSeatSpotCount(pos); spot += 1) {
        const p = resolveOverlayBubblePlacement({
          position: pos,
          screenWidth: 360,
          screenHeight: 800,
          tableRect: MOBILE_360_TABLE,
          bubbleWidth,
          spotIndex: spot,
        });
        expect(p.left).toBeGreaterThanOrEqual(BUBBLE_SCREEN_MARGIN);
        expect(p.left + bubbleWidth).toBeLessThanOrEqual(360 - BUBBLE_SCREEN_MARGIN);
        expect(p.top !== undefined || p.bottom !== undefined).toBe(true);
      }
    }
    const leftBelow = resolveOverlayBubblePlacement({
      position: "left",
      screenWidth: 360,
      screenHeight: 800,
      tableRect: MOBILE_360_TABLE,
      bubbleWidth,
      spotIndex: 2,
    });
    expect(leftBelow.tailDirection).toBe("up");
    expect(leftBelow.top).toBeDefined();
  });

  it("pickSeatSpotIndex يثبت الموضع 0 عند إيقاف التموضع الديناميكي ويبدّل عشوائيًا بلا تكرار مباشر عند التفعيل", () => {
    expect(pickSeatSpotIndex("top", false, 0, () => 0.99)).toBe(0);
    expect(pickSeatSpotIndex("left", false, 0, () => 0.7)).toBe(0);
    expect(pickSeatSpotIndex("right", false, 0, () => 0.7)).toBe(0);
    expect(pickSeatSpotIndex("bottom", false, 0, () => 0.7)).toBe(0);

    // عند التفعيل يتجنب تكرار الموضع السابق
    for (const prev of [0, 1, 2, 3]) {
      const next = pickSeatSpotIndex("top", true, prev, () => 0.0);
      expect(next).not.toBe(prev);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(getSeatSpotCount("top"));
    }
    expect(pickSeatSpotIndex("bottom", true, null, () => 0.75)).toBe(3);
  });

  it("دوال الاختيار المساعدة للذات والشريك تحافظ على حدودها", () => {
    expect(pickBottomSpotIndex(() => 0)).toBe(0);
    expect(pickBottomSpotIndex(() => 0.25)).toBe(1);
    expect(pickBottomSpotIndex(() => 0.5)).toBe(2);
    expect(pickBottomSpotIndex(() => 0.75)).toBe(3);
    expect(pickBottomSpotIndex(() => 1)).toBe(3);
    expect(pickBottomSpotIndex(() => -0.5)).toBe(0);
    expect(pickPartnerSpotIndex(() => 0)).toBe(0);
    expect(pickPartnerSpotIndex(() => 0.999)).toBe(1);
  });
});
