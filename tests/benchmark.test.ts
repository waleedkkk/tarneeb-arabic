import { describe, expect, it } from "vitest";
import { assessBenchmark, createBenchmarkScenarios, runBenchmark, runSelfPlayBenchmark, serializeBenchmarkReport } from "../lib/tarneeb/benchmark";

describe("Benchmark الذكاء الاصطناعي", () => {
  it("يحتوي على 20 سيناريو متنوعًا للتعاون وحماية الشريك", () => {
    expect(createBenchmarkScenarios(42)).toHaveLength(20);
  });

  it("يعيد التقرير نفسه عند استخدام seed نفسه ولا يكشف أيديًا مخفية", () => {
    const first = runBenchmark({ seed: 42, personaId: "walid", generation: 3 });
    const second = runBenchmark({ seed: 42, personaId: "walid", generation: 3 });
    expect(first.scenarioResults).toEqual(second.scenarioResults);
    expect(first.legalDecisionRate).toBe(1);
    expect(serializeBenchmarkReport(first)).not.toContain("hand");
  });

  it("يرفض تقريرًا يحوي قرارات غير قانونية أو تراجعًا واضحًا", () => {
    const report = runBenchmark({ seed: 7 });
    const result = assessBenchmark({ ...report, legalDecisionRate: 0.8, scenarioPassRate: 0.4 });
    expect(result.accepted).toBe(false);
    expect(result.regressions).toContain("illegal-decision");
  });

  it("يشغل self-play بعدد محدود وبنتائج قابلة لإعادة التشغيل", () => {
    const first = runSelfPlayBenchmark({ seed: 11, hands: 1 });
    const second = runSelfPlayBenchmark({ seed: 11, hands: 1 });
    expect(first.handsPlayed).toBe(1);
    expect(second.contracts).toBe(first.contracts);
    expect(first.analysis.recordedDecisions).toBeGreaterThan(0);
  }, 30000);
});
