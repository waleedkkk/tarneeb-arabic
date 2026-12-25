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
import { cardLabel, legalCards, nextSeat, suitName } from "./engine";
import type { MatchState } from "./types";

/** سبب رفض ورقة: لماذا لا يجوز لعب هذه الورقة الآن (للتغذية الراجعة
 * الفورية عند النقر على ورقة معطلة). null = الورقة قانونية أو لا
 * تغذية راجعة خارج طور اللعب (حسم لمّة مثلاً — النقر هناك ضجيج). */
export function getIllegalCardReason(
  state: Pick<MatchState, "phase" | "trick" | "players">,
  cardId: string,
): string | null {
  if (state.phase !== "playing") return null;
  const hand = state.players[0]?.hand ?? [];
  const card = hand.find((item) => item.id === cardId);
  if (!card) return null;
  if (!isHumanTurn(state)) return "انتظر دورك";
  if (legalCards(hand, state.trick).some((item) => item.id === cardId)) return null;
  const leadSuit = state.trick.leadSuit;
  if (leadSuit && hand.some((item) => item.suit === leadSuit)) {
    return `يجب متابعة لون ${suitName(leadSuit)}`;
  }
  return "لا يمكنك لعب هذه الورقة الآن";
}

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
 * سطر اللمّة السابقة — يبقى ظاهراً طوال اللمّة الجارية (لا في الطاولة
 * الفارغة فقط)، من سجل اللطوش التراكمي (المرجع الدقيق نفسه الذي يقرأ
 * منه سجل اللطوش)، لا من `lastTrick` الذي يمسحه `advanceTrick`.
 * القيد السابق (طاولة فارغة) جعل السطر يومض لحظة واحدة قبل أن يلعب
 * البوت القائد ورقته، فلم يره فاحص اللعب الحي أبداً — رغم أن الكود
 * كان «يعمل» بالمعنى الحرفي. أثناء `trickResult` لا سطر: اللمّة
 * المكتملة معروضة نفسها على الطاولة.
 */
export function getPreviousTrickCaption(state: Pick<MatchState, "phase" | "trick" | "matchLog">): string | null {
  if (state.phase !== "playing") return null;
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

/**
 * عدد اللطوش لشارة زر السجل — رقم اللمّة الجارية لا عدد المكتملات فقط.
 *
 * السياق: أُثبت باختبار استنساخ جولة كاملة أن المحرك سليم — `matchLog.tricks`
 * يُلحق اللمّة لحظة حسمها، فالعدد يساوي المكتملات في كل خطوة. «التأخر بلمّة»
 * الذي رآه فاحص اللعب الحي وهم قراءة: أثناء لعب اللمّة N يعرض العدّاد N−1
 * (المكتملات فقط) بينما اللاعب يعدّ اللمّة الجارية. هذه الدالة تعرض رقم
 * اللمّة الجارية أثناء اللعب؛ وأثناء `trickResult` اللمّة في السجل أصلاً.
 */
export function getTrickHistoryBadgeCount(state: Pick<MatchState, "phase" | "matchLog">): number {
  const completed = state.matchLog?.tricks?.length ?? 0;
  // أثناء اللعب العدّاد رقم اللمّة الجارية (المكتملات + 1) لا المكتملات
  // فقط؛ وأثناء `trickResult` اللمّة في السجل أصلاً فلا إضافة.
  if (state.phase === "playing") return Math.min(completed + 1, TOTAL_TRICKS_PER_ROUND);
  return completed;
}

/**
 * معامل شفافية سحب اللمّة عند الحسم — مرآة نقية للصيغة المضمّنة في
 * `TrickCard` (الـ worklet لا يستطيع استيراد دالة JS عادية).
 *
 * السياق: الصيغة القديمة `(1 - sweep)` خطية — الأوراق الأربع تتلاشى
 * تدريجياً طوال السحب 280ms نحو الفائز فتبدو شبحية شبه شفافة في لقطة
 * ثابتة أثناء الحسم. هنا تبقى الورقة معتمة تماماً أثناء ثلثي السحب
 * الأولين، وتتلاشى فقط في الثلث الأخير وهي «تُجمع» — فيبقى السحب
 * مرئياً كحركة، بلا طور شبحي طويل.
 */
export function collectSweepOpacity(sweep: number): number {
  return 1 - Math.max(0, (sweep - 0.65) / 0.35);
}
