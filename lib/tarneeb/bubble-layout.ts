export type BubbleSeatPosition = "top" | "left" | "right" | "bottom";
export type BubbleTailDirection = "up" | "down" | "left" | "right";

export interface BubbleTableRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverlayBubblePlacement {
  left: number;
  top?: number;
  bottom?: number;
  tailDirection: BubbleTailDirection;
  /** إزاحة الذيل: أفقيًا (left) للذيل العلوي/السفلي، وعموديًا (top) للذيل الجانبي. */
  tailOffset: number;
}

/** هامش أمان من حواف الشاشة عند تقييد الفقاعة. */
export const BUBBLE_SCREEN_MARGIN = 10;

/** سُمك إطار الطاولة الخشبي والذهبي حتى حافة اللباد الداخلي. */
export const TABLE_FRAME_INSET = 17;

/** قطر حاوية صورة اللاعب الدائرية داخل الطاولة. */
export const SEAT_AVATAR_SIZE = 66;

const SPOT_COUNTS: Record<BubbleSeatPosition, number> = {
  top: 4,
  left: 3,
  right: 3,
  bottom: 4,
};

/** عدد المواضع الصالحة المتاحة لكل مقعد في الوضع الديناميكي العشوائي. */
export function getSeatSpotCount(position: BubbleSeatPosition): number {
  return SPOT_COUNTS[position];
}

/**
 * العرض الطبيعي للفقاعة:
 * - للشريك العلوي: يُحسب على قدّ الفراغ الجانبي بجانب صورته (يمينًا أو يسارًا)
 *   حتى لا تتداخل الفقاعة أبدًا مع وجهه أو أوراقه أو حواف الشاشة.
 * - لبقية المقاعد: نسبة مريحة تكفي لـ 2–4 كلمات في السطر الواحد.
 */
export function getBubbleMaxWidth(screenWidth: number, position: BubbleSeatPosition): number {
  if (position === "top") {
    const sideCorridor = Math.floor((screenWidth - SEAT_AVATAR_SIZE) / 2) - 18;
    return Math.min(180, Math.max(96, sideCorridor));
  }
  return Math.min(190, Math.round(screenWidth * 0.52));
}

/**
 * عرض الفقاعة من طول النص بلا عتبات: تقدير 7.2px للحرف (ملاصق لمتوسط العربي
 * الفعلي ~7px) + 18px حشوة + 17px للإيموجي، وأرضية 72px تتسع لأطول كلمة
 * مفردة (~7 أحرف) فلا يعود تكديس كلمة-بسطر أبدًا، وسقف العرض الأقصى الذي
 * تلتف عنده النصوص الطويلة — فلا هوامش فارغة للجمل المتوسطة.
 */
export function estimateBubbleWidth(textLength: number, hasEmoji: boolean, maxWidth: number): number {
  const estimated = Math.round(textLength * 7.2) + 18 + (hasEmoji ? 17 : 0);
  return Math.min(maxWidth, Math.max(72, estimated));
}

/**
 * بقعة أفقية عشوائية لفقاعة الذات (0..3) حتى لا تظهر كل مرة في نفس المكان.
 * يقبل مولّدًا عشوائيًا للحقن في الاختبارات.
 */
export function pickBottomSpotIndex(random: () => number = Math.random): number {
  return Math.min(3, Math.max(0, Math.floor(random() * 4)));
}

/**
 * بقعة فقاعة الشريك (0=يمين الصورة، 1=يسارها) — جانبا صورته هما الفضاء
 * السليم بلا تداخل مع شريط النقاط العلوي أو أوراقه السفلية.
 */
export function pickPartnerSpotIndex(random: () => number = Math.random): number {
  return Math.min(1, Math.max(0, Math.floor(random() * 2)));
}

/**
 * يختار موضع الفقاعة للمقعد:
 * - عند إيقاف الوضع الديناميكي (`dynamicPlacement === false`): يعيد الموضع 0 الثابت دائمًا.
 * - عند تفعيله (`dynamicPlacement === true`): يختار عشوائيًا من المواضع النظيفة حول المقعد
 *   ويتجنب تكرار الموضع السابق مباشرةً متى أمكن.
 */
export function pickSeatSpotIndex(
  position: BubbleSeatPosition,
  dynamicPlacement: boolean,
  previousIndex: number | null = null,
  random: () => number = Math.random,
): number {
  if (!dynamicPlacement) return 0;
  const count = getSeatSpotCount(position);
  if (count <= 1) return 0;
  const clampedRand = Math.min(0.999999, Math.max(0, Number.isFinite(random()) ? random() : 0));
  if (previousIndex !== null && previousIndex >= 0 && previousIndex < count) {
    const pick = Math.floor(clampedRand * (count - 1));
    return pick >= previousIndex ? pick + 1 : pick;
  }
  return Math.floor(clampedRand * count);
}

/**
 * إزاحة أفقية تُبقي الفقاعة داخل الشاشة: تُحسب من الإحداثي الأيسر الفعلي
 * للفقاعة وعرضها المحدد. موجبة = حرّك لليمين، سالبة = لليسار.
 */
export function clampBubbleShift(pageX: number, bubbleWidth: number, screenWidth: number): number {
  if (!Number.isFinite(pageX) || !Number.isFinite(bubbleWidth) || !Number.isFinite(screenWidth)) return 0;
  const overflowRight = pageX + bubbleWidth - (screenWidth - BUBBLE_SCREEN_MARGIN);
  if (overflowRight > 0) return -Math.ceil(overflowRight);
  const overflowLeft = BUBBLE_SCREEN_MARGIN - pageX;
  if (overflowLeft > 0) return Math.ceil(overflowLeft);
  return 0;
}

/**
 * موضع الذيل داخل الفقاعة: يتبع الإزاحة عكسيًا ليبقى مشيرًا للمتكلم،
 * مع تقييده داخل جسم الفقاعة.
 */
export function getBubbleTailLeft(baseLeft: number, shift: number, bubbleWidth: number): number {
  const tailWidth = 12;
  const min = 10;
  const max = Math.max(min, bubbleWidth - tailWidth - 10);
  return Math.min(Math.max(baseLeft - shift, min), max);
}

/**
 * يحسب الإحداثيات الدقيقة لفقاعة طافية في طبقة Overlay مستقلة فوق كامل الشاشة،
 * بالاعتماد على حدود الطاولة المقاسة (`tableRect`) وعرض الشاشة وعرض الفقاعة.
 */
export function resolveOverlayBubblePlacement({
  position,
  screenWidth,
  screenHeight,
  tableRect,
  bubbleWidth,
  spotIndex,
}: {
  position: BubbleSeatPosition;
  screenWidth: number;
  screenHeight: number;
  tableRect: BubbleTableRect;
  bubbleWidth: number;
  spotIndex: number;
}): OverlayBubblePlacement {
  const safeW = Number.isFinite(screenWidth) && screenWidth > 0 ? screenWidth : 360;
  const safeH = Number.isFinite(screenHeight) && screenHeight > 0 ? screenHeight : 800;
  const feltX = tableRect.x + TABLE_FRAME_INSET;
  const feltY = tableRect.y + TABLE_FRAME_INSET;
  const feltW = Math.max(200, tableRect.width - TABLE_FRAME_INSET * 2);
  const feltH = Math.max(260, tableRect.height - TABLE_FRAME_INSET * 2);
  const centerX = feltX + feltW / 2;
  const clampLeft = (rawLeft: number) =>
    Math.round(Math.min(Math.max(BUBBLE_SCREEN_MARGIN, rawLeft), Math.max(BUBBLE_SCREEN_MARGIN, safeW - BUBBLE_SCREEN_MARGIN - bubbleWidth)));

  if (position === "top") {
    const avatarLeft = centerX - SEAT_AVATAR_SIZE / 2;
    const avatarRight = centerX + SEAT_AVATAR_SIZE / 2;
    const normalizedSpot = ((spotIndex % SPOT_COUNTS.top) + SPOT_COUNTS.top) % SPOT_COUNTS.top;
    // 0: يمين الصورة (الافتراضي النظيف)، 1: يسار الصورة، 2: يمين أدنى قليلًا، 3: يسار أدنى قليلًا
    const isRightSide = normalizedSpot === 0 || normalizedSpot === 2;
    const verticalOffset = normalizedSpot >= 2 ? 36 : 10;
    const rawLeft = isRightSide ? avatarRight + 8 : avatarLeft - 8 - bubbleWidth;
    return {
      left: clampLeft(rawLeft),
      top: Math.round(feltY + verticalOffset),
      tailDirection: isRightSide ? "left" : "right",
      tailOffset: 11,
    };
  }

  if (position === "left" || position === "right") {
    const avatarTop = feltY + Math.round(feltH * 0.42) - 40;
    const stackBottom = avatarTop + 144;
    const avatarCenterX =
      position === "left"
        ? feltX - 8 + SEAT_AVATAR_SIZE / 2
        : feltX + feltW + 8 - SEAT_AVATAR_SIZE / 2;
    const normalizedSpot = ((spotIndex % SPOT_COUNTS[position]) + SPOT_COUNTS[position]) % SPOT_COUNTS[position];

    // 2: أسفل أوراق الخصم في الفراغ السفلي للباد (في الوضع الديناميكي) بذيل علوي
    if (normalizedSpot === 2) {
      const rawLeft = position === "left" ? BUBBLE_SCREEN_MARGIN : safeW - BUBBLE_SCREEN_MARGIN - bubbleWidth;
      const left = clampLeft(rawLeft);
      const maxTop = Math.max(feltY + 60, tableRect.y + tableRect.height - 68);
      return {
        left,
        top: Math.round(Math.min(maxTop, stackBottom + 8)),
        tailDirection: "up",
        tailOffset: Math.round(getBubbleTailLeft(avatarCenterX - left - 5, 0, bubbleWidth)),
      };
    }

    // 0: فوق صورة الخصم مباشرة (الافتراضي النظيف)، 1: أعلى قليلًا وبانزياح نحو الوسط
    const inward = normalizedSpot === 1 ? 22 : 0;
    const extraLift = normalizedSpot === 1 ? 14 : 0;
    const rawLeft =
      position === "left"
        ? BUBBLE_SCREEN_MARGIN + inward
        : safeW - BUBBLE_SCREEN_MARGIN - inward - bubbleWidth;
    const left = clampLeft(rawLeft);
    const anchorY = Math.max(feltY + 24, avatarTop - 10 - extraLift);
    return {
      left,
      bottom: Math.round(Math.max(120, safeH - anchorY)),
      tailDirection: "down",
      tailOffset: Math.round(getBubbleTailLeft(avatarCenterX - left - 5, 0, bubbleWidth)),
    };
  }

  // المقعد السفلي (أنت): فوق اليد مباشرة داخل طبقة الـ Overlay
  const normalizedSpot = ((spotIndex % SPOT_COUNTS.bottom) + SPOT_COUNTS.bottom) % SPOT_COUNTS.bottom;
  const anchorY = tableRect.y + tableRect.height - TABLE_FRAME_INSET - 8;
  const bottom = Math.round(Math.max(140, safeH - anchorY));
  const centeredLeft = (safeW - bubbleWidth) / 2;
  const rawLeft =
    normalizedSpot === 0
      ? centeredLeft
      : normalizedSpot === 1
        ? safeW - BUBBLE_SCREEN_MARGIN - bubbleWidth
        : normalizedSpot === 2
          ? centeredLeft + 44
          : BUBBLE_SCREEN_MARGIN;
  const left = clampLeft(rawLeft);
  return {
    left,
    bottom,
    tailDirection: "down",
    tailOffset: Math.round(getBubbleTailLeft((bubbleWidth - 10) / 2, 0, bubbleWidth)),
  };
}
