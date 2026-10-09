import type { BenchmarkReport, SelfPlayResult } from "./types";

/** تقرير JSON آمن: لا يتضمن أيدي اللاعبين أو التوزيعات أو أوراق الخصوم. */
export function serializeBenchmarkReport(report: BenchmarkReport): string {
  return JSON.stringify({
    ...report,
    scenarioResults: report.scenarioResults.map((result) => ({
      id: result.id,
      legal: result.legal,
      selectedSuit: result.selectedSuit,
      selectedRank: result.selectedRank,
      passed: result.passed,
      properties: result.properties,
      reasons: result.reasons,
    })),
  }, null, 2);
}

export function summarizeSelfPlay(result: SelfPlayResult): Record<string, number> {
  return {
    handsPlayed: result.handsPlayed,
    contracts: result.contracts,
    madeContracts: result.madeContracts,
    setContracts: result.setContracts,
    contractSuccessRate: result.contracts > 0 ? result.madeContracts / result.contracts : 0,
    averageDecisionMs: result.averageDecisionMs,
    maxDecisionMs: result.maxDecisionMs,
  };
}
