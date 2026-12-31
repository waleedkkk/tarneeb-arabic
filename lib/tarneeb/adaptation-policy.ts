import { createAdaptiveProfile, getAdaptiveAdjustments, type AdaptivePlayerStyle, type AdaptiveProfile } from "./adaptive-profile";
import { getLearningConfidence, type PlayerLearningSummary } from "./player-learning";
import type { AiLevel } from "./types";
import { assessLearningStability, dampenLearningConfidence } from "./learning-stability";

export type AdaptationPolicy =
  | "increase-defense"
  | "preserve-trump"
  | "challenge-bid"
  | "follow-lead-pattern"
  | "trust-partner"
  | "stay-neutral";

export interface ActiveAdaptationPolicy {
  policy: AdaptationPolicy;
  strength: number;
  reason: string;
}

export interface AdaptationDecision {
  profile: AdaptiveProfile;
  policies: ActiveAdaptationPolicy[];
  confidence: number;
  style: AdaptivePlayerStyle;
  difficultyScale: number;
}

const DIFFICULTY_SCALE: Record<AiLevel, number> = {
  "مبتدئ": 0.35,
  "متوازن": 0.65,
  "خبير": 0.85,
};

function clamp(value: number): number {
  return Math.max(-0.15, Math.min(0.15, value));
}

function strength(summary: PlayerLearningSummary, difficulty: AiLevel): number {
  return Math.min(1, dampenLearningConfidence(summary) * DIFFICULTY_SCALE[difficulty]);
}

export function selectAdaptationPolicies(summary: PlayerLearningSummary, difficulty: AiLevel = "متوازن"): ActiveAdaptationPolicy[] {
  const confidence = getLearningConfidence(summary);
  const stability = assessLearningStability(summary, summary.lastUpdatedAt);
  if (summary.observations < 5 || confidence < 0.1 || stability.status === "volatile") {
    return [{ policy: "stay-neutral", strength: 0, reason: stability.status === "volatile" ? stability.reason : "البيانات قليلة أو متذبذبة" }];
  }
  const policies: ActiveAdaptationPolicy[] = [];
  const scale = strength(summary, difficulty);
  if (summary.aggressiveBidRate >= 0.55) policies.push({ policy: "challenge-bid", strength: scale, reason: "معدل المزايدات الهجومية مرتفع" });
  if (summary.trumpUsageRate >= 0.65) policies.push({ policy: "preserve-trump", strength: scale, reason: "استخدام الطرنيب متكرر" });
  if (summary.repeatedLeadRate >= 0.55) policies.push({ policy: "follow-lead-pattern", strength: scale, reason: "تكرار قيادة النوع نفسه" });
  if (summary.partnerCooperationRate >= 0.6) policies.push({ policy: "trust-partner", strength: scale, reason: "التعاون مع الشريك مستقر" });
  if (summary.aggressiveBidRate >= 0.55 && summary.contractSuccessRate < 0.45) policies.push({ policy: "increase-defense", strength: scale, reason: "مزايدات هجومية مع نجاح عقود منخفض" });
  return policies.length > 0 ? policies : [{ policy: "stay-neutral", strength: 0, reason: "لا توجد إشارة سلوكية مستقرة" }];
}

export function deriveAdaptiveProfile(summary: PlayerLearningSummary, difficulty: AiLevel = "متوازن"): AdaptationDecision {
  const confidence = getLearningConfidence(summary);
  const policies = selectAdaptationPolicies(summary, difficulty);
  const windowRounds = difficulty === "مبتدئ" ? 3 : difficulty === "خبير" ? 7 : 5;
  const profile = createAdaptiveProfile(windowRounds);
  profile.observations = summary.observations;
  profile.roundsObserved = summary.roundsObserved;
  profile.expiresAfterRounds = Math.max(windowRounds, summary.roundsObserved + windowRounds);
  profile.confidence = confidence;
  profile.style = toAdaptiveStyle(summary);
  profile.lastUpdatedAt = summary.lastUpdatedAt;
  profile.leadSuitCounts = { ...summary.preferredLeadSuits };
  profile.featureRates = {
    aggressiveBids: summary.aggressiveBidRate,
    conservativeBids: summary.conservativeBidRate,
    trumpUsage: summary.trumpUsageRate,
    partnerCooperation: summary.partnerCooperationRate,
  };
  for (const item of policies) {
    const amount = item.strength * 0.1;
    if (item.policy === "challenge-bid") profile.bidAggressionAdjustment = clamp(profile.bidAggressionAdjustment - amount);
    if (item.policy === "increase-defense") profile.defensiveAdjustment = clamp(profile.defensiveAdjustment + amount);
    if (item.policy === "preserve-trump") profile.trumpPreservationAdjustment = clamp(profile.trumpPreservationAdjustment + amount);
    if (item.policy === "follow-lead-pattern") profile.opponentPressureAdjustment = clamp(profile.opponentPressureAdjustment + amount);
    if (item.policy === "trust-partner") profile.partnerRelianceAdjustment = clamp(profile.partnerRelianceAdjustment + amount);
  }
  return { profile, policies, confidence, style: profile.style, difficultyScale: DIFFICULTY_SCALE[difficulty] };
}

function toAdaptiveStyle(summary: PlayerLearningSummary): AdaptivePlayerStyle {
  if (summary.partnerCooperationRate >= 0.68) return "cooperative";
  if (summary.trumpUsageRate >= 0.68) return "trump-heavy";
  if (summary.aggressiveBidRate - summary.conservativeBidRate >= 0.18) return "aggressive";
  if (summary.conservativeBidRate - summary.aggressiveBidRate >= 0.18) return "conservative";
  if (summary.repeatedLeadRate >= 0.62) return "repetitive-leader";
  return "mixed";
}

export function getPolicyAdjustmentSummary(decision: AdaptationDecision) {
  const adjustments = getAdaptiveAdjustments(decision.profile);
  return { ...adjustments, magnitude: Object.values(adjustments).reduce((total, value) => total + Math.abs(value), 0) };
}

export function resolveAdaptiveProfile(summary: PlayerLearningSummary | undefined, difficulty: AiLevel, explicit?: AdaptiveProfile): AdaptiveProfile | undefined {
  if (explicit) return explicit;
  return summary ? deriveAdaptiveProfile(summary, difficulty).profile : undefined;
}
