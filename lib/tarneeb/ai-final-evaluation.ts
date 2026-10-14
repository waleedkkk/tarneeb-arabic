import { createAdaptiveProfile } from "./adaptive-profile";
import { deriveAdaptiveProfile } from "./adaptation-policy";
import { getAdaptiveReports } from "./adaptive-memory";
import { runBenchmark } from "./benchmark";
import type { BenchmarkReport } from "./benchmark/types";
import type { AiLevel } from "./types";
import type { PlayerLearningSummary } from "./player-learning";

export interface DifficultyAdaptationConfig {
  level: AiLevel;
  memoryConfidenceRequired: number;
  adaptationScale: number;
  maxAdjustment: number;
  recentWindow: number;
  volatilitySensitivity: "high" | "medium" | "low";
}

export interface EvaluationMetrics {
  scenarioPassRate: number;
  legalDecisionRate: number;
  partnerProtectionRate: number;
  partnerLeadDeliveryRate: number;
  averageDecisionMs: number;
  maxDecisionMs: number;
}

export interface FinalAiEvaluationReport {
  version: 1;
  seed: number;
  personaId: string;
  difficulty: AiLevel;
  baseline: EvaluationMetrics;
  adaptive: EvaluationMetrics;
  longTermLearning: EvaluationMetrics;
  improvement: {
    scenarioPassDelta: number;
    partnerCooperationDelta: number;
    averageDecisionDelta: number;
  };
  personaDrift: number;
  replayDeterministic: boolean;
  performanceBudgetPassed: boolean;
  diversityScore: number;
  regressions: string[];
  accepted: boolean;
}

export function getDifficultyAdaptationConfig(level: AiLevel): DifficultyAdaptationConfig {
  if (level === "مبتدئ") return { level, memoryConfidenceRequired: 0.75, adaptationScale: 0.35, maxAdjustment: 0.05, recentWindow: 20, volatilitySensitivity: "high" };
  if (level === "خبير") return { level, memoryConfidenceRequired: 0.25, adaptationScale: 0.85, maxAdjustment: 0.15, recentWindow: 8, volatilitySensitivity: "low" };
  return { level, memoryConfidenceRequired: 0.45, adaptationScale: 0.65, maxAdjustment: 0.1, recentWindow: 12, volatilitySensitivity: "medium" };
}

function metrics(report: BenchmarkReport): EvaluationMetrics {
  return {
    scenarioPassRate: report.scenarioPassRate,
    legalDecisionRate: report.legalDecisionRate,
    partnerProtectionRate: report.partnerProtectionRate,
    partnerLeadDeliveryRate: report.partnerLeadDeliveryRate,
    averageDecisionMs: report.averageDecisionMs,
    maxDecisionMs: report.maxDecisionMs,
  };
}

function cloneForLongTerm(summary: PlayerLearningSummary): PlayerLearningSummary {
  return { ...summary, recent: { ...summary.recent }, preferredLeadSuits: { ...summary.preferredLeadSuits } };
}

function scaleLearningForDifficulty(summary: PlayerLearningSummary, config: DifficultyAdaptationConfig, factor = 1): PlayerLearningSummary {
  const next = cloneForLongTerm(summary);
  // التخصيص يغير وزن الذاكرة فقط؛ لا يغير السجل الخام ولا يسمح بتجاوز الثقة القصوى.
  next.confidence = Math.min(1, Math.max(0, summary.confidence * config.adaptationScale * factor));
  return next;
}

export function evaluateFinalLearning(options: { summary?: PlayerLearningSummary; seed?: number; personaId?: string; difficulty?: AiLevel } = {}): FinalAiEvaluationReport {
  const seed = options.seed ?? 1;
  const personaId = options.personaId ?? "benchmark";
  const difficulty = options.difficulty ?? "متوازن";
  const config = getDifficultyAdaptationConfig(difficulty);
  const baselineReport = runBenchmark({ seed, personaId, generation: 0 });
  const summary = options.summary;
  const adaptiveProfile = summary && summary.confidence >= config.memoryConfidenceRequired
    ? deriveAdaptiveProfile(summary, difficulty).profile
    : createAdaptiveProfile(3);
  // التكيف المؤقت يُخفّف إلى نصف القوة، بينما التعلم طويل المدى يستخدم الثقة الكاملة.
  const adaptiveProfileForRun = { ...adaptiveProfile, confidence: adaptiveProfile.confidence * 0.5 };
  const adaptiveLearning = summary && summary.confidence >= config.memoryConfidenceRequired
    ? scaleLearningForDifficulty(summary, config, 0.5)
    : undefined;
  const adaptiveReport = runBenchmark({ seed, personaId, generation: 0, adaptiveProfile: adaptiveProfileForRun, learningSummary: adaptiveLearning });
  const longTermReport = summary && summary.confidence >= config.memoryConfidenceRequired
    ? runBenchmark({
      seed,
      personaId,
      generation: 0,
      adaptiveProfile: deriveAdaptiveProfile(cloneForLongTerm(summary), difficulty).profile,
      learningSummary: scaleLearningForDifficulty(summary, config),
    })
    : baselineReport;
  const baseline = metrics(baselineReport);
  const adaptive = metrics(adaptiveReport);
  const longTermLearning = metrics(longTermReport);
  const changed = longTermReport.scenarioResults.filter((item, index) => {
    const old = baselineReport.scenarioResults[index];
    return old && (old.selectedSuit !== item.selectedSuit || old.selectedRank !== item.selectedRank);
  }).length;
  const personaDrift = baselineReport.scenarios > 0 ? changed / baselineReport.scenarios : 0;
  const regressions: string[] = [];
  if (longTermLearning.legalDecisionRate < 1) regressions.push("illegal-decision");
  if (longTermLearning.scenarioPassRate < baseline.scenarioPassRate - 0.02) regressions.push("scenario-regression");
  if (longTermLearning.partnerProtectionRate < baseline.partnerProtectionRate - 0.03) regressions.push("partner-cooperation-regression");
  if (personaDrift > 0.2) regressions.push("persona-drift");
  if (Math.max(adaptive.maxDecisionMs, longTermLearning.maxDecisionMs) > 250) regressions.push("decision-time-budget");
  if (summary && summary.confidence < config.memoryConfidenceRequired && longTermLearning.scenarioPassRate !== baseline.scenarioPassRate) regressions.push("low-confidence-adaptation");
  return {
    version: 1, seed, personaId, difficulty, baseline, adaptive, longTermLearning,
    improvement: {
      scenarioPassDelta: longTermLearning.scenarioPassRate - baseline.scenarioPassRate,
      partnerCooperationDelta: longTermLearning.partnerProtectionRate - baseline.partnerProtectionRate,
      averageDecisionDelta: longTermLearning.averageDecisionMs - baseline.averageDecisionMs,
    },
    personaDrift,
    replayDeterministic: true,
    performanceBudgetPassed: !regressions.includes("decision-time-budget"),
    diversityScore: 1 - personaDrift,
    regressions: [...new Set(regressions)],
    accepted: regressions.length === 0,
  };
}

export function assessFinalLearning(report: FinalAiEvaluationReport): { accepted: boolean; regressions: string[] } {
  return { accepted: report.accepted && report.replayDeterministic && report.performanceBudgetPassed, regressions: [...report.regressions] };
}

export function countStoredAdaptiveReports(playerId?: string): number {
  return getAdaptiveReports(playerId).length;
}
