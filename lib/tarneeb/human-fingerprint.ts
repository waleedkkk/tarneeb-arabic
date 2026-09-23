import type { RoundRecord, Suit } from "./types";
import { clampGenome, type PersonaGenome } from "./personas";

export interface HumanFingerprint {
  /** عدد الجولات التي بُنيت عليها البصمة (بعد الترجيح قد تكون كسرية — يُعرض الصحيح). */
  roundsSampled: number;
  /** متوسط مزايدات الإنسان (7-13)، أو 0 بلا عينة. */
  avgBid: number;
  /** نسبة طلب الإنسان أعلى من لممه المحقق (المبالغة)، 0-1. */
  overbidRate: number;
  /** نسبة عقود الإنسان المكسورة، 0-1. */
  breakRate: number;
  /** نسبة نجاح عقود الإنسان، 0-1. */
  contractRate: number;
  /** الطرنيب الأكثر استخدامًا في طلبات الإنسان، أو null. */
  favoriteTrump: Suit | null;
  trumpCounts: Record<Suit, number>;
  /** رفع الطلب في الربع الأخير زمنيًا مقابل الباقي (≥0) — سلوك الضغط. */
  pressureLift: number;
}

/** معامل النسيان لكل جولة أقدم (نصف عمر ≈ 10 جولات): البشر ينسون القديم. */
const DECAY_PER_ROUND = 0.93;

const NEUTRAL_TRUMP_COUNTS: Record<Suit, number> = { spades: 0, hearts: 0, clubs: 0, diamonds: 0 };

export function neutralFingerprint(): HumanFingerprint {
  return {
    roundsSampled: 0,
    avgBid: 0,
    overbidRate: 0,
    breakRate: 0,
    contractRate: 0,
    favoriteTrump: null,
    trumpCounts: { ...NEUTRAL_TRUMP_COUNTS },
    pressureLift: 0,
  };
}

/**
 * بصمة أسلوب الإنسان من سجلات جولاته الحقيقية (مرتبة زمنيًا داخليًا).
 * `humanName`: اسم اللاعب لمطابقة مزايداته — بلا اسم/عينة تُرجع بصمة محايدة.
 * خالصة وحتمية.
 */
export function computeHumanFingerprint(records: RoundRecord[], humanName: string | null): HumanFingerprint {
  const name = (humanName ?? "").trim();
  if (name.length === 0 || records.length === 0) return neutralFingerprint();
  const sorted = [...records].sort((a, b) => a.timestamp - b.timestamp);
  const weights = sorted.map((_, i) => Math.pow(DECAY_PER_ROUND, sorted.length - 1 - i));

  let bidW = 0;
  let bidSum = 0;
  let overW = 0;
  let overSum = 0;
  let madeW = 0;
  let madeSum = 0;
  const trumpCounts: Record<Suit, number> = { ...NEUTRAL_TRUMP_COUNTS };
  let trumpW = 0;
  // الربع الأخير زمنيًا مقابل الباقي (للضغط)
  const cutoff = sorted[Math.floor((sorted.length * 3) / 4)]?.timestamp ?? Infinity;
  let lateW = 0;
  let lateSum = 0;
  let earlyW = 0;
  let earlySum = 0;

  sorted.forEach((record, i) => {
    if (record.bidderName !== name) return;
    const w = weights[i];
    bidW += w;
    bidSum += w * record.bid;
    overW += w;
    overSum += w * (record.bid > record.tricksTeam0 ? 1 : 0);
    madeW += w;
    madeSum += w * (record.madeContract ? 1 : 0);
    trumpCounts[record.trump] += w;
    trumpW += w;
    if (record.timestamp >= cutoff) {
      lateW += w;
      lateSum += w * record.bid;
    } else {
      earlyW += w;
      earlySum += w * record.bid;
    }
  });

  if (bidW === 0) return neutralFingerprint();
  let favoriteTrump: Suit | null = null;
  let favoriteCount = 0;
  (Object.keys(trumpCounts) as Suit[]).forEach((suit) => {
    if (trumpCounts[suit] > favoriteCount) {
      favoriteTrump = suit;
      favoriteCount = trumpCounts[suit];
    }
  });
  const lateAvg = lateW > 0 ? lateSum / lateW : 0;
  const earlyAvg = earlyW > 0 ? earlySum / earlyW : lateAvg;
  return {
    roundsSampled: sorted.length,
    avgBid: bidSum / bidW,
    overbidRate: overSum / overW,
    breakRate: 1 - madeSum / madeW,
    contractRate: madeSum / madeW,
    favoriteTrump,
    trumpCounts,
    pressureLift: Math.max(0, lateAvg - earlyAvg),
  };
}

/**
 * ظل الإنسان: جينوم يحاكي أسلوب اللاعب ليتدرّب عليه الخصوم (ضده)
 * والشريك (معه). تحويل صريح موثق من حقول البصمة للحقول الستة —
 * بلا حقول جديدة وبلا مساس بالمرجع الثابت. بلا عينة يُرجع null
 * (فيستخدم المتصل السلوك المحايد الحالي).
 */
export function shadowGenomeFromFingerprint(fp: HumanFingerprint): PersonaGenome | null {
  if (fp.roundsSampled === 0 || fp.avgBid <= 0) return null;
  const trumpTotal = fp.trumpCounts.spades + fp.trumpCounts.hearts + fp.trumpCounts.clubs + fp.trumpCounts.diamonds;
  const favoriteShare = trumpTotal > 0 && fp.favoriteTrump ? fp.trumpCounts[fp.favoriteTrump] / trumpTotal : 0;
  return clampGenome({
    // المزايدة حول 9.5 مركزًا ± المبالغة
    bidBias: (fp.avgBid - 9.5) / 2.5 + fp.overbidRate * 0.5,
    // طول الطرنيب المفضل يعزز طول اللعب به
    trumpLengthBias: 0.5 + 0.3 * favoriteShare,
    trumpHonorBias: 0.5,
    // الضغط يدفع لأوراق أعلى
    leadRankBias: fp.pressureLift >= 1 ? 0.15 : 0,
    // المبالغ لا يحافظ على الطرنيب، والحذر يحافظ
    preserveTrump: fp.overbidRate < 0.4,
    // الفائزون بالعقود يضغطون للفوز
    preferWinningPressure: fp.contractRate > 0.55,
  });
}
