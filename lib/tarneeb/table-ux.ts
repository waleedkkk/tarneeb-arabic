import type { Team } from "./types";

export type ContractMeterStatus = "active" | "one-away" | "secured" | "broken";

export interface ContractMeterState {
  bidderTeam: Team;
  label: string;
  current: number;
  target: number;
  progressPct: number;
  status: ContractMeterStatus;
  badge: string | null;
}

const TOTAL_TRICKS_PER_ROUND = 13;

/**
 * يحسب حالة مؤشر تقدّم العقد (الطلب) للعرض الحي أعلى الطاولة.
 */
export function getContractMeterState(input: {
  bidderTeam: Team | null;
  bid: number | null;
  tricksWon: { 0: number; 1: number };
}): ContractMeterState | null {
  const { bidderTeam, bid, tricksWon } = input;
  if (bidderTeam === null || bid === null || bid <= 0) {
    return null;
  }

  const current = tricksWon[bidderTeam];
  const opponentTeam: Team = bidderTeam === 0 ? 1 : 0;
  const opponentTricks = tricksWon[opponentTeam];
  const progressPct = Math.min(100, Math.max(0, Math.round((current / bid) * 100)));

  let status: ContractMeterStatus;
  let badge: string | null = null;
  if (current >= bid) {
    status = "secured";
    badge = "✓";
  } else if (opponentTricks > TOTAL_TRICKS_PER_ROUND - bid) {
    status = "broken";
    badge = "✕";
  } else if (bid - current === 1) {
    status = "one-away";
  } else {
    status = "active";
  }

  return {
    bidderTeam,
    label: bidderTeam === 0 ? "طلبكم" : "طلب الخصم",
    current,
    target: bid,
    progressPct,
    status,
    badge,
  };
}

/** أقصى امتداد أفقي لمقعد الخصم الجانبي من حافة البساط الداخلية بالبكسل. */
export const TABLE_SIDE_SEAT_MAX_INTRUSION = 62;

/** عرض منطقة الأوراق المرمية وسط البساط بالبكسل. */
export const TRICK_AREA_WIDTH = 204;

/** إزاحة الورقة الجانبية داخل منطقة الأوراق المرمية بالبكسل. */
export const TRICK_SIDE_OFFSET = 28;

const TABLE_WOOD_FRAME_HORIZONTAL = 22;
const TABLE_GOLD_TRIM_HORIZONTAL = 11;
const DEFAULT_HORIZONTAL_PADDING = 12;

/**
 * يحسب عرض البساط الداخلي وموقع حافة الورقة الجانبية والخلوص المتاح عن مقعد الخصم.
 */
export function computeInnerFeltSideClearance(
  screenWidth: number,
  horizontalPadding: number = DEFAULT_HORIZONTAL_PADDING,
): { innerFeltWidth: number; leftCardEdge: number; clearancePx: number } {
  const innerFeltWidth =
    screenWidth - horizontalPadding * 2 - TABLE_WOOD_FRAME_HORIZONTAL - TABLE_GOLD_TRIM_HORIZONTAL;
  const leftCardEdge = (innerFeltWidth - TRICK_AREA_WIDTH) / 2 + TRICK_SIDE_OFFSET;
  const clearancePx = leftCardEdge - TABLE_SIDE_SEAT_MAX_INTRUSION;

  return {
    innerFeltWidth,
    leftCardEdge,
    clearancePx,
  };
}
