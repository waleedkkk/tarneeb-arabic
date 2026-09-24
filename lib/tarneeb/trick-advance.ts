import type { MatchState } from "./types";

/** مهلة التقدم التلقائي بعد اللطشات العادية (تُرى النتيجة ثم تُجمع). */
export const STANDARD_TRICK_ADVANCE_MS = 1250;
/** مهلة أطول للطشة الأخيرة (13) لرؤية كرت حسم الجولة وتوهجه قبل شاشة النتيجة. */
export const FINAL_TRICK_ADVANCE_MS = 2000;

/** هل اكتملت اللطوش الـ13 (اللطشة الأخيرة معروضة الآن)؟ */
export function isFinalTrickCompleted(state: MatchState): boolean {
  return state.tricksWon[0] + state.tricksWon[1] >= 13;
}
