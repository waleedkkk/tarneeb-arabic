/**
 * ذاكرة العلاقات عبر الجولات داخل نفس المباراة:
 * تلتقط كسر العقود المتبادل (الثأر والمنافسة) وإنقاذات الشريك الحاسمة
 * لتُغذي أهمية اللحظة واستدعاءات الـcallback بواقعية ومن دون سبام.
 */
import { teamOf } from "../engine";
import type { ChatContext } from "../chat-types";
import type { MatchState, Seat } from "../types";
import { contractPressureBonus } from "./context";

export interface MatchRelationshipMemory {
  /** كم مرة كسر كل فريق عقد الخصم في هذه المباراة. */
  brokenByTeam: { 0: number; 1: number };
  /** الفريق الذي كسر العقد في الجولة السابقة (يُفعّل نغمة الثأر). */
  lastRoundBreakerTeam: 0 | 1 | null;
  /** عدد اللطوش/الإنقاذات القوية التي صنعها الشريك (المقعد 2) في المباراة. */
  partnerSaves: number;
  /** رقم آخر جولة سُجّل فيها كسر عقد (لمنع العدّ المزدوج داخل الجولة الواحدة). */
  lastRecordedBreakRound: number | null;
  /** حرارة التنافس (0..3): ترتفع مع الكسر المتبادل والقطع القوي ضد العقود. */
  rivalryHeat: number;
}

export function createFreshRelationship(): MatchRelationshipMemory {
  return {
    brokenByTeam: { 0: 0, 1: 0 },
    lastRoundBreakerTeam: null,
    partnerSaves: 0,
    lastRecordedBreakRound: null,
    rivalryHeat: 0,
  };
}

/**
 * تحديث ذاكرة العلاقات بعد تقييم لمّة حقيقية (تُستدعى مرة واحدة لكل لمّة).
 */
export function recordTrickRelationship(
  rel: MatchRelationshipMemory,
  state: MatchState,
  ctx: ChatContext,
): void {
  if (
    ctx.trick.justBroken === true &&
    ctx.contract !== null &&
    rel.lastRecordedBreakRound !== state.round
  ) {
    const defenderTeam = (ctx.contract.bidderTeam === 0 ? 1 : 0) as 0 | 1;
    rel.brokenByTeam[defenderTeam] += 1;
    rel.lastRoundBreakerTeam = defenderTeam;
    rel.lastRecordedBreakRound = state.round;
    rel.rivalryHeat = Math.min(3, rel.rivalryHeat + 1);
  } else if (ctx.trick.stolenByOpponent && rel.rivalryHeat < 2) {
    rel.rivalryHeat = Math.min(3, rel.rivalryHeat + 1);
  }

  // إنقاذ شريك (المقعد 2) بقطع أو ورقة عالية أو تحت ضغط العقد.
  const partnerSeat = 2 as Seat;
  if (
    ctx.trick.winnerSeat === partnerSeat &&
    !state.players[partnerSeat]?.isHuman &&
    (ctx.trick.wasTrumpCut ||
      ctx.trick.highCardCaptured ||
      contractPressureBonus(ctx.contract) > 0)
  ) {
    rel.partnerSaves += 1;
  }
}

/**
 * مكافأة الأهمية من ذاكرة العلاقات (0..10):
 * - ثأر مباشر (+6): الفريق الذي انكسر عقده في الجولة السابقة يردّ بقطع أو كسر عقد الخصم.
 * - احتدام المنافسة (+4): حرارة تنافس عالية في المراحل المتأخرة مع قطع أو سرقة.
 * - ثقة الشريك (+3): الشريك يكرر إنقاذاته القوية (2+ في المباراة).
 */
export function relationshipImportanceBonus(
  rel: MatchRelationshipMemory,
  ctx: ChatContext,
): number {
  let bonus = 0;
  const winnerTeam = teamOf(ctx.trick.winnerSeat) as 0 | 1;

  if (
    rel.lastRoundBreakerTeam !== null &&
    winnerTeam !== rel.lastRoundBreakerTeam &&
    (ctx.trick.justBroken === true || ctx.trick.stolenByOpponent === true)
  ) {
    bonus += 6;
  } else if (
    rel.rivalryHeat >= 2 &&
    (ctx.gamePhase === "late" || ctx.gamePhase === "decisive") &&
    (ctx.trick.wasTrumpCut || ctx.trick.stolenByOpponent === true)
  ) {
    bonus += 4;
  }

  if (
    rel.partnerSaves >= 2 &&
    ctx.trick.winnerSeat === 2 &&
    (ctx.trick.wasTrumpCut || ctx.trick.highCardCaptured)
  ) {
    bonus += 3;
  }

  return Math.min(10, bonus);
}

/**
 * هل تسمح حرارة التنافس عبر الجولات بتفعيل سطور الاستدعاء (callback)؟
 * تبدأ من الجولة الثانية فصاعدًا بعد كسر عقد أو احتدام سابق.
 */
export function isRivalryCallbackActive(
  rel: MatchRelationshipMemory,
  state: MatchState,
  importance: number,
): boolean {
  if (state.round < 2 || importance >= 75) return false;
  return rel.rivalryHeat >= 1 || rel.lastRoundBreakerTeam !== null;
}
