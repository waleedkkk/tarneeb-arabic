export type BubbleSeatPosition = "top" | "left" | "right" | "bottom";

/** هامش أمان من حواف الشاشة عند تقييد الفقاعة. */
export const BUBBLE_SCREEN_MARGIN = 10;

/**
 * العرض الطبيعي للفقاعة: واسع بما يكفي لاحتواء 2 إلى 4 كلمات في السطر الواحد
 * دون ضغط أو التفاف كلمة بكلمة.
 */
export function getBubbleMaxWidth(screenWidth: number, position: BubbleSeatPosition): number {
  const ratio = position === "top" ? 0.48 : 0.52;
  const cap = position === "top" ? 175 : 190;
  return Math.min(cap, Math.round(screenWidth * ratio));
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
