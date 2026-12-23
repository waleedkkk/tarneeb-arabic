export type BubbleSeatPosition = "top" | "left" | "right" | "bottom";

/** هامش أمان من حواف الشاشة عند تقييد الفقاعة. */
export const BUBBLE_SCREEN_MARGIN = 10;

/**
 * العرض الطبيعي للفقاعة: واسع بما يكفي لاحتواء 2 إلى 4 كلمات في السطر الواحد
 * دون ضغط أو التفاف كلمة بكلمة.
 */
export function getBubbleMaxWidth(screenWidth: number, position: BubbleSeatPosition): number {
  const ratio = position === "top" ? 0.56 : 0.52;
  const cap = position === "top" ? 200 : 190;
  return Math.min(cap, Math.round(screenWidth * ratio));
}

/**
 * عرض الفقاعة من طول النص بلا عتبات: تقدير 7.2px للحرف (ملاصق لمتوسط العربي
 * الفعلي ~7px) + 18px حشوة + 17px للإيموجي، وأرضية 72px تتسع لأطول كلمة
 * مفردة (~7 أحرف) فلا يعود تكديس كلمة-بسطر أبدًا، وسقف العرض الأقصى الذي
 * تلتف عنده النصوص الطويلة كما قبل — فلا هوامش فارغة للجمل المتوسطة.
 */
export function estimateBubbleWidth(textLength: number, hasEmoji: boolean, maxWidth: number): number {
  const estimated = Math.round(textLength * 7.2) + 18 + (hasEmoji ? 17 : 0);
  return Math.min(maxWidth, Math.max(72, estimated));
}

/**
 * بقعة أفقية عشوائية لفقاعة الذات (0=الزاوية اليمنى، 1=الوسط-يمين،
 * 2=الوسط-يسار، 3=الزاوية اليسرى) حتى لا تظهر كل مرة في نفس المكان.
 * يقبل مولّدًا عشوائيًا للحقن في الاختبارات.
 */
export function pickBottomSpotIndex(random: () => number = Math.random): number {
  return Math.min(3, Math.max(0, Math.floor(random() * 4)));
}

/**
 * بقعة فقاعة الشريك (0=يسار الصورة، 1=يمينها) حتى لا تظهر كل مرة في نفس
 * المكان. فوق الصورة شريط النقاط وتحتها أوراقه فالجانبان هما الفضاء السليم.
 * يقبل مولّدًا عشوائيًا للحقن في الاختبارات.
 */
export function pickPartnerSpotIndex(random: () => number = Math.random): number {
  return Math.min(1, Math.max(0, Math.floor(random() * 2)));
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
