import { describe, expect, it } from "vitest";
import { runAdaptiveOpponentBenchmark } from "../lib/tarneeb/benchmark";

describe("التكيف ضد اللاعبين الوهميين", () => {
  it("يميز الأنماط الخمسة ويحافظ على قانونية القرارات", () => {
    const report = runAdaptiveOpponentBenchmark(23);
    expect(report.cases).toHaveLength(5);
    expect(report.passed).toBe(true);
    expect(report.cases.every((item) => item.legalDecisionRate === 1)).toBe(true);
    expect(report.cases.every((item) => item.boundedAdjustments)).toBe(true);
  });

  it("يقارن التكيف بالخط الأساسي على نفس السيناريوهات", () => {
    const report = runAdaptiveOpponentBenchmark(31);
    for (const item of report.cases) {
      expect(item.baseline.seed).toBe(item.adaptive.seed);
      expect(item.scenarioPassDelta).toBeGreaterThanOrEqual(-0.2);
      expect(item.profile.confidence).toBeGreaterThan(0.5);
    }
  });
});
