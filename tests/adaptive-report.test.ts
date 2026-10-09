import { describe, expect, it } from "vitest";
import { AdaptiveMemoryStore } from "../lib/tarneeb/adaptive-memory";
import { createLearningReport, sanitizeLearningReport } from "../lib/tarneeb/adaptive-report";
import { createPlayerLearningSummary, observeLearningEvent } from "../lib/tarneeb/player-learning";

function summary() {
  let value = createPlayerLearningSummary("player-report", { now: 1_000 });
  for (let index = 0; index < 10; index += 1) {
    value = observeLearningEvent(value, { bid: 11, previousBid: 8, leadSuit: "spades", usedTrump: true, partnerCooperation: true }, { now: 2_000 + index });
  }
  return value;
}

describe("تقارير التكيف والذاكرة", () => {
  it("ينشئ تقريرًا يشرح السياسة والثقة والتعديلات دون معلومات مخفية", () => {
    const report = createLearningReport(summary(), "خبير", 5_000, 2);
    expect(report.activePolicies.length).toBeGreaterThan(0);
    expect(report.confidence).toBeGreaterThan(0);
    expect(report.memoryAgeMs).toBeGreaterThan(0);
    expect(report.resetCount).toBe(2);
    expect(report).not.toHaveProperty("hand");
    expect(report).not.toHaveProperty("players");
    expect(Object.values(report.adjustments).every((value) => value >= -0.15 && value <= 0.15)).toBe(true);
  });

  it("يحفظ أحدث التقارير بسعة محدودة ويعيد نسخًا غير قابلة للتعديل", () => {
    const store = new AdaptiveMemoryStore({ capacity: 2 });
    const first = createLearningReport(summary(), "متوازن", 1_000);
    const second = createLearningReport({ ...summary(), playerId: "player-2" }, "متوازن", 2_000);
    const third = createLearningReport({ ...summary(), playerId: "player-3" }, "متوازن", 3_000);
    store.record(first);
    store.record(second);
    store.record(third);
    expect(store.size()).toBe(2);
    expect(store.latest()?.playerId).toBe("player-3");
    const listed = store.list();
    listed[0].adjustments.defensive = 0.15;
    expect(store.latest()?.adjustments.defensive).not.toBe(0.15);
  });

  it("ينظف التقرير الخارجي ويمنع تعديلات خارج الحدود", () => {
    const cleaned = sanitizeLearningReport({
      version: 1,
      playerId: "player-safe",
      generatedAt: 10,
      confidence: 2,
      volatility: -1,
      adjustments: { defensive: 99, partnerReliance: -99 },
      activePolicies: [{ policy: "increase-defense", strength: 8, reason: "x" }],
    });
    expect(cleaned?.confidence).toBe(1);
    expect(cleaned?.volatility).toBe(0);
    expect(cleaned?.adjustments.defensive).toBe(0.15);
    expect(cleaned?.adjustments.partnerReliance).toBe(-0.15);
  });
});
