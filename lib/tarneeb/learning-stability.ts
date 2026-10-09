import { getLearningConfidence, type PlayerLearningSummary } from "./player-learning";

export type LearningStability = "stable" | "warming-up" | "volatile" | "stale" | "neutral";

export interface StabilityAssessment {
  status: LearningStability;
  confidence: number;
  volatility: number;
  stabilityFactor: number;
  reason: string;
}

export function assessLearningStability(summary: PlayerLearningSummary, now = Date.now()): StabilityAssessment {
  const confidence = getLearningConfidence(summary);
  if (summary.observations < 5) return { status: "warming-up", confidence, volatility: summary.volatility, stabilityFactor: 0, reason: "عدد الملاحظات غير كافٍ" };
  if (summary.volatility >= 0.45) return { status: "volatile", confidence, volatility: summary.volatility, stabilityFactor: 0.25, reason: "السلوك الحديث يختلف بوضوح عن التاريخي" };
  if (confidence < 0.1) return { status: "neutral", confidence, volatility: summary.volatility, stabilityFactor: 0, reason: "الثقة الفعلية منخفضة" };
  if (summary.lastObservationAt !== null && now - summary.lastObservationAt >= 1000 * 60 * 60 * 24 * 30) return { status: "stale", confidence, volatility: summary.volatility, stabilityFactor: 0, reason: "الذاكرة قديمة" };
  return { status: "stable", confidence, volatility: summary.volatility, stabilityFactor: Math.max(0.25, 1 - summary.volatility), reason: "النمط مستقر بما يكفي للتكيف المحدود" };
}

export function dampenLearningConfidence(summary: PlayerLearningSummary): number {
  // يتم تقييم قدم الذاكرة عند نقطة الاستخدام؛ الاختبارات وإعادة التشغيل
  // تستطيع تمرير ساعة مرجعية ثابتة إلى assessLearningStability مباشرة.
  const assessment = assessLearningStability(summary, summary.lastUpdatedAt);
  return assessment.confidence * assessment.stabilityFactor;
}
