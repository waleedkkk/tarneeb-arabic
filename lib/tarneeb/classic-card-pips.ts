export interface ClassicPipCoord {
  /** Normalized horizontal center inside the pip field (0 = left edge, 1 = right edge). */
  x: number;
  /** Normalized vertical center inside the pip field (0 = top edge, 1 = bottom edge). */
  y: number;
  /** Lower-half pips are inverted 180deg like classic playing cards. */
  invert?: boolean;
}

/**
 * Standard symmetrical pip coordinates for ranks 2..10.
 * Kept static and pure-JS with zero Reanimated overhead.
 */
export const CLASSIC_PIP_LAYOUTS: Record<number, readonly ClassicPipCoord[]> = {
  2: [
    { x: 0.5, y: 0.14 },
    { x: 0.5, y: 0.86, invert: true },
  ],
  3: [
    { x: 0.5, y: 0.14 },
    { x: 0.5, y: 0.5 },
    { x: 0.5, y: 0.86, invert: true },
  ],
  4: [
    { x: 0.24, y: 0.14 },
    { x: 0.76, y: 0.14 },
    { x: 0.24, y: 0.86, invert: true },
    { x: 0.76, y: 0.86, invert: true },
  ],
  5: [
    { x: 0.24, y: 0.14 },
    { x: 0.76, y: 0.14 },
    { x: 0.5, y: 0.5 },
    { x: 0.24, y: 0.86, invert: true },
    { x: 0.76, y: 0.86, invert: true },
  ],
  6: [
    { x: 0.24, y: 0.14 },
    { x: 0.76, y: 0.14 },
    { x: 0.24, y: 0.5 },
    { x: 0.76, y: 0.5 },
    { x: 0.24, y: 0.86, invert: true },
    { x: 0.76, y: 0.86, invert: true },
  ],
  7: [
    { x: 0.24, y: 0.14 },
    { x: 0.76, y: 0.14 },
    { x: 0.5, y: 0.32 },
    { x: 0.24, y: 0.5 },
    { x: 0.76, y: 0.5 },
    { x: 0.24, y: 0.86, invert: true },
    { x: 0.76, y: 0.86, invert: true },
  ],
  8: [
    { x: 0.24, y: 0.14 },
    { x: 0.76, y: 0.14 },
    { x: 0.5, y: 0.32 },
    { x: 0.24, y: 0.5 },
    { x: 0.76, y: 0.5 },
    { x: 0.5, y: 0.68, invert: true },
    { x: 0.24, y: 0.86, invert: true },
    { x: 0.76, y: 0.86, invert: true },
  ],
  9: [
    { x: 0.24, y: 0.13 },
    { x: 0.76, y: 0.13 },
    { x: 0.24, y: 0.38 },
    { x: 0.76, y: 0.38 },
    { x: 0.5, y: 0.5 },
    { x: 0.24, y: 0.62, invert: true },
    { x: 0.76, y: 0.62, invert: true },
    { x: 0.24, y: 0.87, invert: true },
    { x: 0.76, y: 0.87, invert: true },
  ],
  10: [
    { x: 0.24, y: 0.13 },
    { x: 0.76, y: 0.13 },
    { x: 0.5, y: 0.26 },
    { x: 0.24, y: 0.38 },
    { x: 0.76, y: 0.38 },
    { x: 0.24, y: 0.62, invert: true },
    { x: 0.76, y: 0.62, invert: true },
    { x: 0.5, y: 0.74, invert: true },
    { x: 0.24, y: 0.87, invert: true },
    { x: 0.76, y: 0.87, invert: true },
  ],
};
