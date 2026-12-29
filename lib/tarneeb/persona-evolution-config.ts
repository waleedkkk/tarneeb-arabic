import { EVOLVABLE_PERSONA_IDS, setPersonaGenomeOverride } from "./personas";
import type { EvolvedPersonaMap } from "./storage";
import type { AiLevel, AiPersonaId, AiStyle, Seat } from "./types";

/**
 * ثوابت وتطبيق سجل التطور الخفيف — منفصل عن محرك المحاكاة الثقيل
 * (persona-evolution.ts -> training-simulation-core.ts -> ai.ts)
 * حتى لا تُسحَب وحدات الذكاء والتدريب إلى الحزمة الأولية عند الإقلاع.
 */
export const EVOLUTION_CONFIG = {
  mutationsPerGeneration: 3,
  /** أيدي المحاكاة للمشاركين الفعليين في المباراة. */
  fullRateHands: 30,
  /** نسبة التحوير ±10% بحد أدنى مطلق للحقول القريبة من الصفر. */
  mutationRate: 0.1,
  minAbsStep: 0.02,
  booleanFlipProbability: 0.25,
  /** هامش التحسن الأدنى المطلوب لتبنّي الطفرة لتفادي ضجيج الصفقات. */
  minAdoptionMargin: 0.025,
  /** أجيال الركود المتتالية قبل التجميد المؤقت. */
  stagnantLimit: 3,
  /** الفاصل الأدنى بين جيلين لنفس الشخصية (تطور بطيء: جيل لكل جلسة طويلة تقريبًا). */
  minGenerationIntervalMs: 45 * 60 * 1000,
  /** إعادة إيقاظ الشخصيات المستقرة بعد 7 أيام أو تغيّر ملموس في ظل اللاعب. */
  reawakenCooldownMs: 7 * 24 * 60 * 60 * 1000,
  shadowDriftThreshold: 0.35,
  /** الشريك المخصص يتدرب بوتيرة أوضح وبأيدٍ تعاونية في مقعد الشريك. */
  customPartnerMinGenerationIntervalMs: 10 * 60 * 1000,
  customPartnerHands: 18,
  customPartnerMutationsPerGeneration: 2,
  /** يد واحدة ثم yield وحفظ checkpoint؛ لا يبدأ تنفيذ اليد التالية قبل فحص حالة اللعبة. */
  customPartnerBatchHands: 1,
  /** مستوى المحاكاة ثابت: يمرّن الأوزان دون مسارات مونت كارلو الثقيلة. */
  simLevel: "متوازن" as AiLevel,
  simStyle: "متوازن" as AiStyle,
  /** مقعد الاختبار الثابت في كل الأيدي الوهمية. */
  testSeat: 1 as Seat,
} as const;

function restoreRegistryOverride(personaId: AiPersonaId, stored: EvolvedPersonaMap): void {
  const record = stored[personaId];
  setPersonaGenomeOverride(personaId, record ? { ...record.genome } : null);
}

/** يطبق الجينومات المخزنة على السجل الحي لتستخدمها المباريات الحقيقية. */
export function applyStoredGenomesToRegistry(stored: EvolvedPersonaMap): void {
  for (const personaId of EVOLVABLE_PERSONA_IDS) restoreRegistryOverride(personaId, stored);
}
