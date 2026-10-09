import type { BenchmarkReport } from "./types";

export type RegressionKind =
  | "scenario-pass-rate"
  | "legal-decision-rate"
  | "partner-cooperation"
  | "partner-lead"
  | "defensive-pressure"
  | "trump-preservation"
  | "decision-time"
  | "max-decision-time"
  | "scenario-output";

export interface Regression {
  kind: RegressionKind;
  previous: number;
  current: number;
  allowedDrop: number;
  message: string;
}

export interface RegressionReport {
  comparable: boolean;
  accepted: boolean;
  regressions: Regression[];
  changedScenarios: string[];
}

interface Threshold {
  kind: RegressionKind;
  previous: keyof BenchmarkReport;
  current: keyof BenchmarkReport;
  allowedDrop: number;
}

const thresholds: Threshold[] = [
  { kind: "scenario-pass-rate", previous: "scenarioPassRate", current: "scenarioPassRate", allowedDrop: 0.03 },
  { kind: "legal-decision-rate", previous: "legalDecisionRate", current: "legalDecisionRate", allowedDrop: 0 },
  { kind: "partner-cooperation", previous: "partnerProtectionRate", current: "partnerProtectionRate", allowedDrop: 0.05 },
  { kind: "partner-lead", previous: "partnerLeadDeliveryRate", current: "partnerLeadDeliveryRate", allowedDrop: 0.05 },
  { kind: "defensive-pressure", previous: "defensivePressureRate", current: "defensivePressureRate", allowedDrop: 0.05 },
  { kind: "trump-preservation", previous: "trumpPreservationRate", current: "trumpPreservationRate", allowedDrop: 0.05 },
  { kind: "decision-time", previous: "averageDecisionMs", current: "averageDecisionMs", allowedDrop: -0.15 },
  { kind: "max-decision-time", previous: "maxDecisionMs", current: "maxDecisionMs", allowedDrop: -0.25 },
];

export function compareBenchmarkReports(previous: BenchmarkReport, current: BenchmarkReport): RegressionReport {
  const comparable = previous.version === current.version && previous.seed === current.seed && previous.personaId === current.personaId;
  if (!comparable) return { comparable: false, accepted: false, regressions: [], changedScenarios: [] };
  const regressions: Regression[] = [];
  for (const threshold of thresholds) {
    const oldValue = Number(previous[threshold.previous]);
    const newValue = Number(current[threshold.current]);
    const limit = threshold.allowedDrop >= 0 ? oldValue - threshold.allowedDrop : oldValue * (1 - threshold.allowedDrop);
    const isRegression = threshold.allowedDrop >= 0 ? newValue < limit : newValue > limit;
    if (isRegression) regressions.push({ kind: threshold.kind, previous: oldValue, current: newValue, allowedDrop: threshold.allowedDrop, message: `${threshold.kind}: ${oldValue} -> ${newValue}` });
  }
  const previousById = new Map(previous.scenarioResults.map((item) => [item.id, item]));
  const changedScenarios = current.scenarioResults.filter((item) => {
    const old = previousById.get(item.id);
    return old && (old.passed !== item.passed || old.selectedSuit !== item.selectedSuit || old.selectedRank !== item.selectedRank);
  }).map((item) => item.id);
  if (current.scenarioResults.some((item) => !item.passed) && previous.scenarioPassRate === 1) {
    regressions.push({ kind: "scenario-output", previous: 1, current: current.scenarioPassRate, allowedDrop: 0, message: "تحول سيناريو ناجح إلى فاشل" });
  }
  return { comparable, accepted: regressions.length === 0, regressions, changedScenarios };
}
