import { deriveAdaptiveProfile, getPolicyAdjustmentSummary, type ActiveAdaptationPolicy } from "./adaptation-policy";
import { getLearningConfidence, type PlayerLearningSummary } from "./player-learning";
import type { AiLevel } from "./types";

export interface LearningReport {
  version: 1;
  playerId: string;
  generatedAt: number;
  observations: number;
  roundsObserved: number;
  detectedStyle: string;
  confidence: number;
  volatility: number;
  activePolicies: ActiveAdaptationPolicy[];
  adjustmentMagnitude: number;
  adjustments: {
    bidAggression: number;
    defensive: number;
    partnerReliance: number;
    trumpPreservation: number;
    opponentPressure: number;
  };
  memoryAgeMs: number;
  resetCount: number;
  difficulty: AiLevel;
}

export function createLearningReport(summary: PlayerLearningSummary, difficulty: AiLevel = "متوازن", now = Date.now(), resetCount = 0): LearningReport {
  const decision = deriveAdaptiveProfile(summary, difficulty);
  const adjustmentSummary = getPolicyAdjustmentSummary(decision);
  return {
    version: 1,
    playerId: summary.playerId,
    generatedAt: now,
    observations: summary.observations,
    roundsObserved: summary.roundsObserved,
    detectedStyle: decision.style,
    confidence: getLearningConfidence(summary),
    volatility: summary.volatility,
    activePolicies: decision.policies.map((policy) => ({ ...policy })),
    adjustmentMagnitude: adjustmentSummary.magnitude,
    adjustments: {
      bidAggression: adjustmentSummary.bidAggression,
      defensive: adjustmentSummary.defensive,
      partnerReliance: adjustmentSummary.partnerReliance,
      trumpPreservation: adjustmentSummary.trumpPreservation,
      opponentPressure: adjustmentSummary.opponentPressure,
    },
    memoryAgeMs: summary.lastUpdatedAt > 0 ? Math.max(0, now - summary.lastUpdatedAt) : 0,
    resetCount: Math.max(0, Math.floor(resetCount)),
    difficulty,
  };
}

export function sanitizeLearningReport(input: unknown): LearningReport | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Partial<LearningReport>;
  if (raw.version !== 1 || typeof raw.playerId !== "string" || raw.playerId.length === 0) return null;
  const clamp = (value: unknown) => Math.max(0, Math.min(1, Number(value) || 0));
  const clampAdjustment = (value: unknown) => Math.max(-0.15, Math.min(0.15, Number(value) || 0));
  const difficulty = raw.difficulty === "مبتدئ" || raw.difficulty === "خبير" ? raw.difficulty : "متوازن";
  return {
    version: 1,
    playerId: raw.playerId.slice(0, 100),
    generatedAt: Number(raw.generatedAt) || 0,
    observations: Math.max(0, Number(raw.observations) || 0),
    roundsObserved: Math.max(0, Number(raw.roundsObserved) || 0),
    detectedStyle: typeof raw.detectedStyle === "string" ? raw.detectedStyle.slice(0, 40) : "mixed",
    confidence: clamp(raw.confidence),
    volatility: clamp(raw.volatility),
    activePolicies: Array.isArray(raw.activePolicies)
      ? raw.activePolicies.filter((policy): policy is ActiveAdaptationPolicy => Boolean(policy && typeof policy.policy === "string" && typeof policy.reason === "string")).slice(0, 10).map((policy) => ({ policy: policy.policy, strength: clamp(policy.strength), reason: policy.reason.slice(0, 160) }))
      : [],
    adjustmentMagnitude: Math.max(0, Number(raw.adjustmentMagnitude) || 0),
    adjustments: {
      bidAggression: clampAdjustment(raw.adjustments?.bidAggression),
      defensive: clampAdjustment(raw.adjustments?.defensive),
      partnerReliance: clampAdjustment(raw.adjustments?.partnerReliance),
      trumpPreservation: clampAdjustment(raw.adjustments?.trumpPreservation),
      opponentPressure: clampAdjustment(raw.adjustments?.opponentPressure),
    },
    memoryAgeMs: Math.max(0, Number(raw.memoryAgeMs) || 0),
    resetCount: Math.max(0, Math.floor(Number(raw.resetCount) || 0)),
    difficulty,
  };
}
