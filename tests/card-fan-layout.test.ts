import { describe, expect, it } from "vitest";

import { getBalancedFanCardPosition, getCardDragDropThreshold, getFanEdgeHitSlop, getResponsiveFanMetrics, isCardDragDrop, isDeliberateShortUpwardDrag } from "../lib/tarneeb/card-fan-layout";

describe("balanced card hand layout", () => {
  it("keeps the center card upright at the top of an even arc", () => {
    const center = getBalancedFanCardPosition(3, 7, 340);
    const left = getBalancedFanCardPosition(0, 7, 340);
    const right = getBalancedFanCardPosition(6, 7, 340);

    expect(center.rotation).toBe(0);
    expect(center.bottom).toBeGreaterThan(left.bottom);
    expect(left.bottom).toBe(right.bottom);
  });

  it("mirrors the sides while preserving the overlap order", () => {
    const left = getBalancedFanCardPosition(0, 13, 340);
    const right = getBalancedFanCardPosition(12, 13, 340);

    expect(left.bottom).toBe(right.bottom);
    expect(left.rotation).toBe(-right.rotation);
    expect(right.zIndex).toBeGreaterThan(left.zIndex);
    expect(left.left + right.left).toBe(268);
  });

  it("uses compact cards and remains within a narrow 320px phone viewport", () => {
    const metrics = getResponsiveFanMetrics(320);
    const firstCard = getBalancedFanCardPosition(0, 13, metrics.fanWidth, metrics.cardFootprint, metrics.compact);
    const finalCard = getBalancedFanCardPosition(12, 13, metrics.fanWidth, metrics.cardFootprint, metrics.compact);

    expect(metrics.compact).toBe(true);
    expect(metrics.fanWidth).toBeLessThanOrEqual(320);
    expect(finalCard.left + metrics.cardFootprint).toBeLessThanOrEqual(metrics.fanWidth);
    expect(firstCard.left).toBe(metrics.fanWidth - (finalCard.left + metrics.cardFootprint));
  });

  it("keeps the compact hand balanced on a narrow display", () => {
    const metrics = getResponsiveFanMetrics(300);
    const left = getBalancedFanCardPosition(0, 13, metrics.fanWidth, metrics.cardFootprint, metrics.compact);
    const center = getBalancedFanCardPosition(6, 13, metrics.fanWidth, metrics.cardFootprint, metrics.compact);
    const right = getBalancedFanCardPosition(12, 13, metrics.fanWidth, metrics.cardFootprint, metrics.compact);

    expect(center.bottom).toBeGreaterThan(left.bottom);
    expect(left.bottom).toBe(right.bottom);
    expect(left.rotation).toBe(-right.rotation);
  });

  it("clusters a small hand in the center while a full hand spans the fan", () => {
    const fewFirst = getBalancedFanCardPosition(0, 5, 340);
    const fewLast = getBalancedFanCardPosition(4, 5, 340);
    const fullFirst = getBalancedFanCardPosition(0, 13, 340);
    const fullLast = getBalancedFanCardPosition(12, 13, 340);
    const single = getBalancedFanCardPosition(0, 1, 340);

    // اليد الكاملة تغطي العرض الكامل من الطرف إلى الطرف
    expect(fullFirst.left).toBe(0);
    expect(fullLast.left + 72).toBe(340);
    // الأوراق القليلة: خطوة أوسع من اليد الكاملة (أسهل لمسًا)
    const fewStep = (fewLast.left - fewFirst.left) / 4;
    const fullStep = (fullLast.left - fullFirst.left) / 12;
    expect(fewStep).toBeGreaterThan(fullStep);
    // الورقة الوحيدة المتبقية في الوسط
    expect(single.left).toBe((340 - 72) / 2);
    // الخطوة لا تتجاوز حد الفجوة الصغيرة (البطاقة + 6px)
    expect(fewStep).toBeLessThanOrEqual(72 + 6 + 0.5); // هامش تقريب صغير
  });

  it("reserves room for larger readable cards while keeping a full hand inside both fan sizes", () => {
    const regular = getResponsiveFanMetrics(390);
    const compact = getResponsiveFanMetrics(320);
    const regularLast = getBalancedFanCardPosition(12, 13, regular.fanWidth, regular.cardFootprint, regular.compact);
    const compactLast = getBalancedFanCardPosition(12, 13, compact.fanWidth, compact.cardFootprint, compact.compact);

    expect(regular).toMatchObject({ compact: false, cardFootprint: 72, fanHeight: 126 });
    expect(compact).toMatchObject({ compact: true, cardFootprint: 58, fanHeight: 100 });
    expect(regularLast.left + regular.cardFootprint).toBeLessThanOrEqual(regular.fanWidth);
    expect(compactLast.left + compact.cardFootprint).toBeLessThanOrEqual(compact.fanWidth);
  });

  it("changes the height and rotation of the even arc for each curve preference", () => {
    const gentle = getBalancedFanCardPosition(3, 7, 340, 72, false, "gentle");
    const balanced = getBalancedFanCardPosition(3, 7, 340, 72, false, "balanced");
    const deep = getBalancedFanCardPosition(3, 7, 340, 72, false, "deep");
    const gentleEdge = getBalancedFanCardPosition(0, 7, 340, 72, false, "gentle");
    const deepEdge = getBalancedFanCardPosition(0, 7, 340, 72, false, "deep");

    expect(gentle.bottom).toBeLessThan(balanced.bottom);
    expect(balanced.bottom).toBeLessThan(deep.bottom);
    expect(Math.abs(gentleEdge.rotation)).toBeLessThan(Math.abs(deepEdge.rotation));
  });

  it("expands compact fan edge hit areas only toward the exposed side", () => {
    expect(getFanEdgeHitSlop(0, 13, true)).toMatchObject({ left: 14, right: 4 });
    expect(getFanEdgeHitSlop(12, 13, true)).toMatchObject({ left: 4, right: 14 });
    expect(getFanEdgeHitSlop(6, 13, true)).toBeUndefined();
    expect(getFanEdgeHitSlop(0, 13, false)).toBeUndefined();
  });

  it("spans the full viewport width without a cap on wide screens", () => {
    expect(getResponsiveFanMetrics(500)).toMatchObject({ fanWidth: 472, compact: false });
    expect(getResponsiveFanMetrics(412, true)).toMatchObject({ fanWidth: 388, compact: true });
    expect(getResponsiveFanMetrics(360, true)).toMatchObject({ fanWidth: 336, compact: true });
  });

  it("uses an achievable upward release threshold for card drag and drop", () => {    expect(getCardDragDropThreshold(true)).toBe(8);
    expect(getCardDragDropThreshold(false)).toBe(12);
    expect(isCardDragDrop(-8, true)).toBe(true);
    expect(isCardDragDrop(-7, true)).toBe(false);
    expect(isCardDragDrop(-12, false)).toBe(true);
    expect(isCardDragDrop(-11, false)).toBe(false);
  });

  it("يميز السحب القصير المتعمَّد للأعلى عن نقرة مرتجفة", () => {
    // سحب قصير واضح: إزاحة ≥6px للأعلى وسرعة إفلات ≤ −150px/s.
    expect(isDeliberateShortUpwardDrag(-10, -200)).toBe(true);
    expect(isDeliberateShortUpwardDrag(-6, -150)).toBe(true);
    // نقرة مرتجفة: إزاحة صغيرة أو سرعة قريبة من الصفر عند الرفع.
    expect(isDeliberateShortUpwardDrag(-5, -400)).toBe(false);
    expect(isDeliberateShortUpwardDrag(-10, -100)).toBe(false);
    expect(isDeliberateShortUpwardDrag(-10, 0)).toBe(false);
    // سحب للأسفل/الجانب ليس سحباً للأعلى مهما كانت سرعته.
    expect(isDeliberateShortUpwardDrag(10, -400)).toBe(false);
    expect(isDeliberateShortUpwardDrag(0, -400)).toBe(false);
  });

  it("forms a smooth symmetric parabolic arc without a triangular center spike", () => {
    const positions = Array.from({ length: 13 }, (_, index) =>
      getBalancedFanCardPosition(index, 13, 384, 72, false, "deep"),
    );

    for (let i = 0; i < 6; i += 1) {
      expect(positions[i].bottom).toBeCloseTo(positions[12 - i].bottom, 5);
      expect(positions[i].rotation).toBeCloseTo(-positions[12 - i].rotation, 5);
    }

    const centerDrop = positions[6].bottom - positions[5].bottom;
    const edgeDrop = positions[1].bottom - positions[0].bottom;
    expect(centerDrop).toBeLessThan(edgeDrop);

    expect(Math.abs(positions[0].rotation)).toBeGreaterThanOrEqual(10);
    expect(Math.abs(positions[0].rotation)).toBeLessThanOrEqual(15);

    const compactEdge = getBalancedFanCardPosition(0, 13, 336, 58, true, "deep");
    expect(Math.abs(compactEdge.rotation)).toBeGreaterThanOrEqual(9);
    expect(Math.abs(compactEdge.rotation)).toBeLessThanOrEqual(13);

    const smallHandEdge = getBalancedFanCardPosition(0, 3, 384, 72, false, "deep");
    expect(Math.abs(smallHandEdge.rotation)).toBeLessThan(Math.abs(positions[0].rotation));
  });
});
