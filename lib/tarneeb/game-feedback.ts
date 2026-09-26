/**
 * خريطة الأحداث الصوتية/اللمسية المركزية للمباراة.
 * المصدر الوحيد للتعريفات؛ المشغل RN في use-game-feedback.ts.
 * مرجع التصميم: docs/superpowers/specs/2026-09-26-audio-feedback-design.md §4.1
 */

export type FeedbackEventId =
  | "cardPlayed" | "cardDealt" | "trickWon" | "trickLost"
  | "bidPlaced" | "trumpSelected" | "roundWon" | "roundLost"
  | "matchWon" | "matchLost" | "timerWarning" | "illegalMove"
  | "buttonPress" | "opponentPlayed";

export interface FeedbackEventDef {
  /** اسم ملف mp3 داخل assets/sounds. */
  sound: string;
  /** نمط الاهتزاز على Native فقط. */
  haptic?: "light" | "success" | "error" | "heavy";
  /** 0–1 تسبق مضاعف soundProfile. */
  volume: number;
  /** منع التكرار السريع لنفس الحدث. */
  cooldownMs: number;
}

export const FEEDBACK_EVENTS: Record<FeedbackEventId, FeedbackEventDef> = {
  cardPlayed:      { sound: "card-place.mp3",      haptic: "light",   volume: 0.8,  cooldownMs: 90 },
  opponentPlayed:  { sound: "opponentPlayed.mp3",                      volume: 0.45, cooldownMs: 90 },
  cardDealt:       { sound: "card-shuffle.mp3",                        volume: 0.5,  cooldownMs: 300 },
  trickWon:        { sound: "trick-win.mp3",       haptic: "success", volume: 0.85, cooldownMs: 400 },
  trickLost:       { sound: "trickLost.mp3",       haptic: "heavy",   volume: 0.6,  cooldownMs: 400 },
  bidPlaced:       { sound: "bidPlaced.mp3",       haptic: "light",   volume: 0.55, cooldownMs: 250 },
  trumpSelected:   { sound: "trumpSelected.mp3",   haptic: "light",   volume: 0.7,  cooldownMs: 300 },
  roundWon:        { sound: "roundWon.mp3",        haptic: "success", volume: 0.9,  cooldownMs: 1000 },
  roundLost:       { sound: "roundLost.mp3",       haptic: "error",   volume: 0.55, cooldownMs: 1000 },
  matchWon:        { sound: "matchWon.mp3",        haptic: "success", volume: 1,    cooldownMs: 3000 },
  matchLost:       { sound: "matchLost.mp3",       haptic: "error",   volume: 0.65, cooldownMs: 3000 },
  timerWarning:    { sound: "timer-alert.mp3",                         volume: 0.9,  cooldownMs: 4000 },
  illegalMove:     { sound: "illegalMove.mp3",     haptic: "error",   volume: 0.4,  cooldownMs: 150 },
  buttonPress:     { sound: "buttonPress.mp3",     haptic: "light",   volume: 0.35, cooldownMs: 80 },
};

/**
 * يقرر إذا كان الحدث سيُشغّل الآن: صحيح إذا لم يُطلق قريبًا بما يكفي
 * (أكبر أو يساوي cooldownMs من آخر تشغيل له).
 */
export function shouldTriggerEvent(
  id: string,
  now: number,
  lastFiredAt: ReadonlyMap<string, number>,
): boolean {
  const def = FEEDBACK_EVENTS[id as FeedbackEventId];
  if (!def) return false;
  const last = lastFiredAt.get(id) ?? -Infinity;
  return now - last >= def.cooldownMs;
}
