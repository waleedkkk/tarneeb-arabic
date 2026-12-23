export type OpponentSeatPosition = "top" | "left" | "right";
export type OpponentCardDensity = "compact" | "balanced" | "spacious";

export interface OpponentCardFanLayout {
  count: number;
  step: number;
  rotation: number;
  lift: number;
}

/**
 * يوزّع ظهور أوراق الخصوم ضمن مروحة مصغرة. تُعرض كل الأوراق، بينما يتقلص
 * التباعد تدريجيًا كي لا تتجاوز المروحة المساحة المتاحة حول الطاولة.
 */
export function getOpponentCardFanLayout(cards: number, position: OpponentSeatPosition, density: OpponentCardDensity = "balanced"): OpponentCardFanLayout[] {
  const count = Math.max(0, Math.min(13, Math.floor(cards)));
  if (count === 0) return [];

  const isTop = position === "top";
  const densityScale = density === "compact" ? 0.78 : density === "spacious" ? 1.18 : 1;
  const span = (isTop ? 66 : 34) * densityScale;
  const maxStep = (isTop ? 19 : 3.8) * densityScale;
  const step = count === 1 ? 0 : Math.min(maxStep, span / (count - 1));
  const center = (count - 1) / 2;
  const rotationStep = 0;

  return Array.from({ length: count }, (_, index) => {
    const offset = index - center;
    return {
      count,
      step,
      rotation: offset * rotationStep,
      lift: 0,
    };
  });
}

export function getOpponentDeckMetrics(cards: number, density: OpponentCardDensity = "balanced") {
  const count = Math.max(0, Math.floor(cards));
  const maxLayers = density === "compact" ? 3 : density === "spacious" ? 5 : 4;
  const layerStep = density === "compact" ? 1.4 : density === "spacious" ? 3.1 : 2;
  if (count === 0) return { layers: 0, layerStep, stackHeight: 34 };
  const layers = Math.min(maxLayers, Math.max(1, Math.ceil(count / (density === "spacious" ? 2.6 : 3.5))));
  const stackHeight = Math.max(34, Math.ceil(26 + layers * layerStep));
  return { layers, layerStep, stackHeight };
}

export function getOpponentTopFanMetrics(cards: number, density: OpponentCardDensity = "balanced") {
  const count = Math.max(0, Math.floor(cards));
  const maxVisible = density === "compact" ? 4 : density === "spacious" ? 6 : 5;
  const overlap = density === "compact" ? -19 : density === "spacious" ? -8 : -14;
  if (count === 0) return { displayCount: 0, overlap };
  const displayCount = Math.min(maxVisible, Math.max(1, Math.min(count, maxVisible)));
  return { displayCount, overlap };
}

