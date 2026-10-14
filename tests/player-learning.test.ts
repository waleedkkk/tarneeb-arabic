import { describe, expect, it } from "vitest";
import {
  createPlayerLearningSummary,
  decayPlayerLearning,
  getLearningConfidence,
  isLearningStale,
  observeLearningEvent,
  resetPlayerLearning,
  sanitizePlayerLearning,
} from "../lib/tarneeb/player-learning";

describe("ذاكرة اللاعب طويلة المدى", () => {
  it("تحدث المعدلات تدريجيًا ولا تستنتج نمطًا من ملاحظة واحدة", () => {
    let summary = createPlayerLearningSummary("player-1", { now: 1_000 });
    summary = observeLearningEvent(summary, { bid: 12, previousBid: 8, usedTrump: true, leadSuit: "hearts" }, { now: 2_000 });
    expect(summary.observations).toBe(1);
    expect(summary.aggressiveBidRate).toBe(1);
    expect(summary.confidence).toBe(0.02);
    expect(getLearningConfidence(summary)).toBeLessThan(0.1);
  });

  it("يتتبع التكرار والتعاون ونجاح العقود دون حفظ أوراق", () => {
    let summary = createPlayerLearningSummary("player-2", { now: 1_000 });
    for (let index = 0; index < 10; index += 1) {
      summary = observeLearningEvent(summary, { bid: 10, previousBid: 8, leadSuit: "spades", usedTrump: false, partnerCooperation: true, contractMade: index % 2 === 0 }, { now: 2_000 + index });
    }
    expect(summary.repeatedLeadRate).toBeGreaterThan(0.5);
    expect(summary.partnerCooperationRate).toBeGreaterThan(0.5);
    expect(summary.contractSuccessRate).toBe(0.5);
    expect(summary).not.toHaveProperty("hand");
    expect(summary).not.toHaveProperty("players");
  });

  it("يتعلم مكافأة حفظ طرنيب الشريك وتسليم القيادة تدريجيًا", () => {
    let summary = createPlayerLearningSummary("partner-model");
    for (let index = 0; index < 10; index += 1) {
      summary = observeLearningEvent(summary, {
        bid: 9,
        previousBid: 8,
        preservedTrumpForPartner: true,
        partnerLeadDelivered: index % 2 === 0,
      });
    }
    expect(summary.partnerTrumpPreservationRate).toBeGreaterThan(0.8);
    expect(summary.partnerLeadDeliveryRate).toBeGreaterThan(0.4);
  });

  it("يضمحل بعد مدة طويلة ويمكن إعادة ضبطه أو تنظيفه بأمان", () => {
    let summary = createPlayerLearningSummary("player-3", { now: 0 });
    summary = observeLearningEvent(summary, { bid: 11, previousBid: 7, usedTrump: true }, { now: 1 });
    const staleTime = 1000 * 60 * 60 * 24 * 31;
    expect(isLearningStale(summary, staleTime)).toBe(true);
    const decayed = decayPlayerLearning(summary, { now: staleTime });
    expect(decayed.confidence).toBeLessThan(summary.confidence);
    expect(resetPlayerLearning("player-3", 4_000).observations).toBe(0);
    const cleaned = sanitizePlayerLearning({ playerId: "player-3", aggressiveBidRate: 99, confidence: -4, recent: {} });
    expect(cleaned.aggressiveBidRate).toBe(1);
    expect(cleaned.confidence).toBe(0);
  });
});
