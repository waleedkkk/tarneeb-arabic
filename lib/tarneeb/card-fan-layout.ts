import type { CardFanCurve } from "./types";

export interface FanCardPosition {
  left: number;
  bottom: number;
  rotation: number;
  zIndex: number;
}

const STANDARD_CARD_FOOTPRINT = 72;
const COMPACT_CARD_FOOTPRINT = 58;

export interface ResponsiveFanMetrics {
  fanWidth: number;
  fanHeight: number;
  cardFootprint: number;
  compact: boolean;
}

/**
 * The fan always spans the full available width edge to edge. Callers pass the
 * viewport width and the metrics derive everything from it — no width cap.
 */
export function getResponsiveFanMetrics(viewportWidth: number, compactLayout = false): ResponsiveFanMetrics {
  const compact = compactLayout || viewportWidth < 344;
  const cardFootprint = compact ? COMPACT_CARD_FOOTPRINT : STANDARD_CARD_FOOTPRINT;
  const horizontalInset = compact ? 24 : 28;
  const fanWidth = Math.max(viewportWidth - horizontalInset, cardFootprint);

  return {
    fanWidth,
    fanHeight: compact ? 100 : 126,
    cardFootprint,
    compact,
  };
}

/**
 * توسّع الهدف التفاعلي لبطاقتي طرف القوس من الجهة المكشوفة فقط، لتفادي
 * التداخل مع بقية الأوراق في الشاشات الضيقة.
 */
export function getFanEdgeHitSlop(index: number, total: number, compact: boolean) {
  if (!compact || total < 2) return undefined;
  const isFirst = index === 0;
  const isLast = index === total - 1;
  if (!isFirst && !isLast) return undefined;

  return {
    top: 7,
    bottom: 7,
    left: isFirst ? 14 : 4,
    right: isLast ? 14 : 4,
  };
}

/** Minimum upward movement that intentionally releases a card toward the table. */
export function getCardDragDropThreshold(compact: boolean) {
  return compact ? 8 : 12;
}

/** Whether an upward drag deliberately reaches the table drop zone. */
export function isCardDragDrop(translationY: number, compact: boolean) {
  return translationY <= -getCardDragDropThreshold(compact);
}

/**
 * سحب قصير متعمَّد للأعلى — مرآة نقية للشرط المضمّن في worklet السحب
 * في `card-fan.tsx` (الـ worklet لا يستطيع استيراد دالة JS عادية).
 *
 * السياق: بين `minDistance(6)` وعتبة الإفلات (8/12) منطقة ميتة — سحب
 * 6–12px للأعلى يلغي النقرة ثم يرتد بصمت بلا أي أثر، فبدا للاعب أن
 * «السحب القصير يحدّد الورقة فقط». السحب القصير الواضح له بصمتان لا
 * تملكهما نقرة مرتجفة: إزاحة صافية للأعلى (≥6px) وسرعة إفلات سالبة
 * واضحة (≤ −150px/s؛ النقرة تُرفع بسرعة قريبة من الصفر). قاعدة الإفلات
 * العادية (المسافة) والوميض السريع (≤ −350) تبقيان كما هما.
 */
export function isDeliberateShortUpwardDrag(translationY: number, velocityY: number): boolean {
  return translationY <= -6 && velocityY <= -150;
}

/**
 * Returns a hybrid fan: a full hand spreads across the entire usable width edge
 * to edge (maximum spacing, minimum overlap for accurate taps), while a small
 * remaining hand stays clustered in the center with a tight fixed step instead
 * of stretching apart. The step is recomputed from the live card count on every
 * render, capped so few cards never drift wide.
 * Touch targets follow the same geometry: each card's exposed strip maps
 * exactly to its slot, so taps never land on a neighbor.
 */
export function getBalancedFanCardPosition(
  index: number,
  total: number,
  fanWidth: number,
  cardFootprint = STANDARD_CARD_FOOTPRINT,
  compact = false,
  curveStrength: CardFanCurve = "balanced",
): FanCardPosition {
  const cardCount = Math.max(total, 1);
  const safeIndex = Math.min(Math.max(index, 0), cardCount - 1);
  const progress = cardCount === 1 ? 0.5 : safeIndex / (cardCount - 1);
  const usableWidth = Math.max(fanWidth - cardFootprint, 0);
  // الخطوة = عرض البطاقة + فجوة مكشوفة صغيرة جداً (6px ≈ 1.5مم).
  // هكذا: 13 بطاقة → تتداخل (لأن usableWidth يضغطها)، وكلما قلّت تتمدد
  // تدريجياً حتى تصل لحد الفجوة الصغيرة ولا تتجاوزه أبداً.
  const MAX_EXPOSED_GAP = 6;
  const maxStep = cardFootprint + MAX_EXPOSED_GAP;
  const spreadWidth = Math.min(usableWidth, Math.max(0, (cardCount - 1) * maxStep));
  const left = cardCount === 1
    ? usableWidth / 2
    : (usableWidth - spreadWidth) / 2 + progress * spreadWidth;
  const baseline = compact ? 5 : 6;
  const curve = {
    gentle: { lift: 7, edgeDeg: 5 },
    balanced: { lift: 13, edgeDeg: 9.5 },
    deep: { lift: 18, edgeDeg: 13 },
  }[curveStrength];
  const liftScale = compact ? 0.78 : 1;
  const rotScale = compact ? 0.85 : 1;
  const handSpanFactor = cardCount <= 1 ? 0 : Math.min(1, (cardCount - 1) / 6);
  const curveLift = curve.lift * liftScale * handSpanFactor;
  const maxEdgeDeg = curve.edgeDeg * rotScale * handSpanFactor;
  const centeredProgress = progress - 0.5;
  const normalized = centeredProgress * 2;
  const curveProgress = 1 - normalized * normalized;

  return {
    left,
    bottom: baseline + curveProgress * curveLift,
    rotation: normalized * maxEdgeDeg,
    zIndex: 10 + safeIndex,
  };
}
