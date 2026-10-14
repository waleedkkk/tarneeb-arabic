import { chooseAiCard } from "../ai";
import { getAiAnalysisSnapshot, resetAiAnalysis } from "../ai-analysis";
import { legalCards } from "../engine";
import { createBenchmarkScenarios } from "./scenarios";
import type { AdaptiveProfile } from "../adaptive-profile";
import type { PlayerLearningSummary } from "../player-learning";
import { emptyBenchmarkReport, type BenchmarkProperty, type BenchmarkReport, type BenchmarkScenario, type ScenarioResult } from "./types";

function hasProperty(property: BenchmarkProperty, scenario: BenchmarkScenario, selectedSuit: string, selectedRank: number, trace: ReturnType<typeof getAiAnalysisSnapshot>["recent"][number] | undefined): boolean {
  if (property === "legal") return Boolean(trace);
  if (property === "protect-partner") return trace?.cooperation.partnerProtected === true;
  if (property === "deliver-lead") return trace?.cooperation.partnerLeadDelivered === true || selectedRank >= 12;
  if (property === "defensive-pressure") return trace?.cooperation.defensivePressureApplied === true || trace?.reasons.some((reason) => reason.code === "secure-or-pressure-trick") === true;
  if (property === "preserve-trump") return selectedSuit !== scenario.state.bidding.trumpSuit;
  return false;
}

export function runBenchmark(options: { seed?: number; personaId?: string; generation?: number; adaptiveProfile?: AdaptiveProfile; learningSummary?: PlayerLearningSummary } = {}): BenchmarkReport {
  const seed = options.seed ?? 1;
  const scenarios = createBenchmarkScenarios(seed);
  const report = emptyBenchmarkReport(seed, options.personaId ?? "benchmark", options.generation ?? 0);
  const results: ScenarioResult[] = [];
  resetAiAnalysis();
  let totalMs = 0;
  let maxMs = 0;

  for (const scenario of scenarios) {
    const playable = legalCards(scenario.state.players[scenario.playerId].hand, scenario.state.trick);
    const started = typeof performance !== "undefined" ? performance.now() : Date.now();
    const selected = chooseAiCard(scenario.state, scenario.playerId, "خبير", "متوازن", scenario.state.players[scenario.playerId].personaId, { adaptiveProfile: options.adaptiveProfile, learningSummary: options.learningSummary, seed });
    const elapsed = (typeof performance !== "undefined" ? performance.now() : Date.now()) - started;
    totalMs += elapsed;
    maxMs = Math.max(maxMs, elapsed);
    const legal = playable.some((card) => card.id === selected.id);
    const snapshot = getAiAnalysisSnapshot();
    const trace = snapshot.recent.at(-1);
    const properties = Object.fromEntries(scenario.expected.map((property) => [property, legal && hasProperty(property, scenario, selected.suit, selected.rank, trace)])) as Partial<Record<BenchmarkProperty, boolean>>;
    const passed = Object.values(properties).every(Boolean);
    results.push({ id: scenario.id, legal, selectedSuit: selected.suit, selectedRank: selected.rank, passed, properties, reasons: trace?.reasons.map((reason) => reason.code) ?? [] });
  }

  const analysis = getAiAnalysisSnapshot();
  const scenarioPassCount = results.filter((result) => result.passed).length;
  report.scenarios = scenarios.length;
  report.scenarioPassRate = scenarios.length > 0 ? scenarioPassCount / scenarios.length : 0;
  report.legalDecisionRate = results.length > 0 ? results.filter((result) => result.legal).length / results.length : 0;
  report.partnerProtectionRate = analysis.cooperation.decisions > 0 ? analysis.cooperation.partnerProtected / analysis.cooperation.decisions : 0;
  report.partnerLeadDeliveryRate = analysis.cooperation.decisions > 0 ? analysis.cooperation.partnerLeadDelivered / analysis.cooperation.decisions : 0;
  report.defensivePressureRate = analysis.cooperation.decisions > 0 ? analysis.cooperation.defensivePressureApplied / analysis.cooperation.decisions : 0;
  report.trumpPreservationRate = analysis.cooperation.decisions > 0 ? analysis.cooperation.trumpPreservedForPartner / analysis.cooperation.decisions : 0;
  report.averageDecisionMs = results.length > 0 ? totalMs / results.length : 0;
  report.maxDecisionMs = maxMs;
  report.decisions = analysis.recordedDecisions;
  report.scenarioResults = results;
  report.regressions = results.filter((result) => !result.passed).map((result) => `scenario-failed:${result.id}`);
  return report;
}
