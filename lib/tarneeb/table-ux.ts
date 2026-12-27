import { teamOf } from "./engine";
import type { MatchMode, Seat, Team } from "./types";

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

export interface TrickStreakState {
  team: Team;
  count: number;
  isHot: boolean;
}

/**
 * يحسب سلسلة اللمّات المتتالية النشطة للفريق الفائز بآخر لمّة.
 */
export function getActiveTrickStreak(
  tricks: readonly { winnerId: Seat }[],
): TrickStreakState | null {
  if (tricks.length === 0) {
    return null;
  }

  const lastTeam = teamOf(tricks[tricks.length - 1].winnerId);
  let count = 0;
  for (let i = tricks.length - 1; i >= 0; i -= 1) {
    if (teamOf(tricks[i].winnerId) !== lastTeam) {
      break;
    }
    count += 1;
  }

  return {
    team: lastTeam,
    count,
    isHot: count >= 3,
  };
}

export type TrumpRevealMode = "full-burst" | "crest-flash";

/**
 * يحدد نمط مؤثر كشف الطرنيب: ومضة سريعة للشعار عندما يختار الذكاء الاصطناعي في اللعب الفردي.
 */
export function getTrumpRevealMode(
  bidderSeat: Seat | null,
  matchMode: MatchMode,
): TrumpRevealMode {
  if (matchMode === "solo" && bidderSeat !== null && bidderSeat !== 0) {
    return "crest-flash";
  }
  return "full-burst";
}

/** ارتفاع منطقة الأوراق المرمية وسط البساط بالبكسل. */
export const TRICK_AREA_HEIGHT = 230;
/** الهامش الآمن أعلى منطقة الأوراق لتفادي صورة الشريك ومروحته العلوية. */
export const TRICK_SAFE_TOP = 98;
/** المساحة المحجوزة أسفل البساط لمقعد اللاعب (صورة + اسم + هامش أمان). */
export const TRICK_SAFE_BOTTOM_RESERVE = 102;
/** الارتفاع البصري لأوراق اللمّة الأربع (من playTop: 34 حتى 230 - playBottom: 18). */
export const TRICK_CARDS_VISUAL_HEIGHT = 178;
/** إزاحة مركز أوراق اللمّة الأربع عن منتصف منطقة اللمّة (115px) بالبكسل. */
const TRICK_CARDS_CENTER_OFFSET = 8;

/**
 * يحسب إزاحة عمودية ومقياسًا لطيفًا لمنطقة اللمّة حتى تبقى متوسّطة
 * بين مروحة الشريك العلوي وصورة اللاعب السفلي على الشاشات القصيرة
 * (مثل المتصفحات ذات شريط التنقل السفلي).
 */
export function computeTrickAreaVerticalFit(feltHeight: number): {
  translateY: number;
  scale: number;
} {
  if (!Number.isFinite(feltHeight) || feltHeight <= 0) {
    return { translateY: 0, scale: 1 };
  }
  const corridorTop = TRICK_SAFE_TOP;
  const corridorBottom = feltHeight - TRICK_SAFE_BOTTOM_RESERVE;
  const corridorHeight = Math.max(0, corridorBottom - corridorTop);
  const corridorCenter = (corridorTop + corridorBottom) / 2;
  const scale =
    corridorHeight >= TRICK_CARDS_VISUAL_HEIGHT
      ? 1
      : Math.max(0.72, Math.round((corridorHeight / TRICK_CARDS_VISUAL_HEIGHT) * 1000) / 1000);
  const naturalScaledCenter =
    feltHeight * 0.27 + TRICK_AREA_HEIGHT / 2 + TRICK_CARDS_CENTER_OFFSET * scale;
  const translateY = Math.round(corridorCenter - naturalScaledCenter);
  return { translateY, scale };
}

