import type { BenchmarkBaseline, BenchmarkReport, AcceptanceResult } from "./types";

export function assessBenchmark(report: BenchmarkReport, baseline?: BenchmarkBaseline): AcceptanceResult {
  const reasons: string[] = [];
  const regressions: string[] = [...report.regressions];
  if (report.legalDecisionRate < 1) {
    reasons.push("وجود قرار غير قانوني");
    regressions.push("illegal-decision");
  }
  if (report.scenarioPassRate < 0.8) {
    reasons.push("نسبة اجتياز السيناريوهات أقل من 80%");
    regressions.push("scenario-pass-rate");
  }
  if (baseline) {
    if (report.scenarioPassRate < baseline.scenarioPassRate - 0.03) regressions.push("scenario-regression");
    if (report.partnerProtectionRate < baseline.partnerProtectionRate - 0.05) regressions.push("partner-cooperation-regression");
    if (report.partnerLeadDeliveryRate < baseline.partnerLeadDeliveryRate - 0.05) regressions.push("partner-lead-regression");
    if (report.averageDecisionMs > Math.max(5, baseline.averageDecisionMs * 1.15)) regressions.push("decision-time-regression");
    if (report.maxDecisionMs > Math.max(250, baseline.maxDecisionMs * 1.25)) regressions.push("max-decision-time-regression");
  }
  if (regressions.length > 0) reasons.push("تم اكتشاف تراجع أو فشل في شروط القبول");
  return { accepted: reasons.length === 0, reasons, regressions: [...new Set(regressions)] };
}
