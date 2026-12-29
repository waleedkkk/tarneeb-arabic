import type { GamePhase } from "./types";

export type WelcomeGatePhaseState = "checking" | "show" | "done";

/**
 * أرضية الشفافية الابتدائيّة عند الانتقال بين مراحل الشاشة الكبرى (الرئيسية ↔ الطاولة ↔ النتيجة).
 * إبقاء القيمة مرتفعة (0.88 بدل 0) يمنع تحوّل الشاشة إلى خلفية داكنة/سوداء فارغة
 * مع الحفاظ على نعومة الاستقرار البصري (260ms).
 */
export const PHASE_FADE_START_OPACITY = 0.88;

/**
 * يجمّع أطوار الطاولة الحية (bidding / trump / playing / trickResult) في مفتاح واحد ثابت
 * حتى لا يعيد PhaseFadeFrame تلاشي الطاولة مع كل لطشة (playing ↔ trickResult × 13)
 * أو عند الانتقال من المزايدة إلى اختيار الطرنيب واللعب.
 */
export function resolvePhaseFadeKey(
  phase: GamePhase,
  welcomeGateState: WelcomeGatePhaseState,
): string {
  if (phase === "home") {
    if (welcomeGateState === "checking") return "home:checking";
    if (welcomeGateState === "show") return "home:welcome";
    return "home:main";
  }
  if (phase === "roundResult") {
    return "match:result";
  }
  return "match:live";
}
