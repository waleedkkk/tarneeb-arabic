/**
 * منطق عرض الطاولة النقي — لافتة الدور ورقم اللمّة واللمّة السابقة.
 *
 * السياق: أثناء اللعب الحي (2026-12-25) اختفت لافتة «دورك» كلما كان دور
 * البشري دور متابعة (ورقة قيادة أو أكثر على الطاولة)، لأن عرضها كان
 * مشروطاً بـ `trick.plays.length === 0`؛ وعرضت الطاولة أوراق اللمّة التالية
 * وكأنها السابقة لأن اللمّة المكتملة تُمسح من الحالة بعد 1250ms
 * (`advanceTrick` يُصفّر `lastTrick`) بلا أي رقم لمّة وبلا أي أثر باقٍ لها.
 *
 * هذه الدوال نقية وقابلة للاختبار، وتقرأ من `state` فقط — بلا أي اعتماد
 * على حالة واجهة محلية — حتى تبقى صحيحة بعد إعادة التحميل.
 */
import { cardLabel, legalCards, nextSeat } from "./engine";
import type { MatchState } from "./types";

export const TOTAL_TRICKS_PER_ROUND = 13;

/** هل الدور الآن دور اللاعب البشري (المقعد 0)؟ نفس صيغة `engine.playCard`. */
export function isHumanTurn(state: Pick<MatchState, "phase" | "trick">): boolean {
  if (state.phase !== "playing") return false;
  if (state.trick.plays.length === 0) return state.trick.leaderId === 0;
  return nextSeat(state.trick.plays.at(-1)!.playerId) === 0;
}

/**
 * نص لافتة الدور — يظهر في كل دور بشري، قيادةً كان أم متابعةً.
 * عند المتابعة يذكّر اللاعب صراحةً بمتابعة اللون حتى لا تُقرأ الطاولة
 * وكأن الدور ما زال دور بوت.
 */
export function getHumanTurnHint(state: Pick<MatchState, "phase" | "trick">): string | null {
  if (!isHumanTurn(state)) return null;
  return state.trick.plays.length > 0 ? "دورك في اللعب — تابع اللون" : "دورك في اللعب";
}

/**
 * رقم اللمّة الجارية (1..13) — يُعرض بجانب اليد حتى لا تُنسب أوراق
 * اللمّة التالية إلى السابقة. أثناء `trickResult` اللمّة المعروضة هي
 * المكتملة للتو، فالرقم هو عدد المكتملات؛ وأثناء اللعب هو التالية.
 */
export function getCurrentTrickNumber(state: Pick<MatchState, "phase" | "matchLog">): number | null {
  const completed = state.matchLog?.tricks?.length ?? 0;
  if (state.phase === "playing") return Math.min(completed + 1, TOTAL_TRICKS_PER_ROUND);
  if (state.phase === "trickResult") return Math.min(Math.max(completed, 1), TOTAL_TRICKS_PER_ROUND);
  return null;
}

/**
 * سطر اللمّة السابقة — يُعرض في منطقة الطاولة الفارغة بعد التقدّم
 * التلقائي وقبل أول ورقة في اللمّة التالية، من سجل اللطوش التراكمي
 * (المرجع الدقيق نفسه الذي يقرأ منه سجل اللطوش)، لا من `lastTrick`
 * الذي يمسحه `advanceTrick`.
 */
export function getPreviousTrickCaption(state: Pick<MatchState, "phase" | "trick" | "matchLog">): string | null {
  if (state.phase !== "playing" || state.trick.plays.length > 0) return null;
  const prev = state.matchLog?.tricks?.at(-1);
  if (!prev) return null;
  const winningPlay = prev.plays.find((play) => play.playerId === prev.winnerId);
  if (!winningPlay) return null;
  return `اللطشة ${prev.trickNumber} من ${TOTAL_TRICKS_PER_ROUND} • فاز ${prev.winnerName} بـ ${cardLabel(winningPlay.card)}`;
}

/** معرّفات الأوراق القانونية في يد البشري أثناء دوره — لتظليلها إيجابياً. */
export function getPlayableCardIds(state: Pick<MatchState, "phase" | "trick" | "players">): string[] {
  if (!isHumanTurn(state)) return [];
  return legalCards(state.players[0].hand, state.trick).map((card) => card.id);
}
