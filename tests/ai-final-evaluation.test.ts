import { describe, expect, it } from "vitest";
import { assessFinalLearning, evaluateFinalLearning, getDifficultyAdaptationConfig } from "../lib/tarneeb/ai-final-evaluation";
import { createPlayerLearningSummary, observeLearningEvent } from "../lib/tarneeb/player-learning";

describe("التقييم النهائي والتخصيص حسب الصعوبة", () => {
  it("يعيد إعدادات مختلفة للصعوبة ويحمي المبتدئ", () => {
    const beginner = getDifficultyAdaptationConfig("مبتدئ");
    const expert = getDifficultyAdaptationConfig("خبير");
    expect(beginner.maxAdjustment).toBeLessThan(expert.maxAdjustment);
    expect(beginner.memoryConfidenceRequired).toBeGreaterThan(expert.memoryConfidenceRequired);
  });

  it("يقارن baseline والتكيف والتعلم طويل المدى بنفس seed", () => {
    const report = evaluateFinalLearning({ seed: 17, personaId: "walid", difficulty: "متوازن", summary: createPlayerLearningSummary("player-final") });
    expect(report.baseline.legalDecisionRate).toBe(1);
    expect(report.adaptive.legalDecisionRate).toBe(1);
    expect(report.longTermLearning.scenarioPassRate).toBe(report.baseline.scenarioPassRate);
    expect(report.replayDeterministic).toBe(true);
    expect(assessFinalLearning(report).accepted).toBe(true);
  });

  it("يطبق ذاكرة التعاون بوزن متدرج دون تراجع حسب الصعوبة", () => {
    let summary = createPlayerLearningSummary("difficulty-partner");
    for (let index = 0; index < 20; index += 1) {
      summary = observeLearningEvent(summary, {
        bid: 9,
        previousBid: 8,
        partnerCooperation: true,
        preservedTrumpForPartner: true,
        partnerLeadDelivered: true,
        contractMade: true,
      });
    }

    const beginner = evaluateFinalLearning({ seed: 41, difficulty: "مبتدئ", summary });
    const expert = evaluateFinalLearning({ seed: 41, difficulty: "خبير", summary });
    expect(beginner.accepted).toBe(true);
    expect(expert.accepted).toBe(true);
    expect(beginner.longTermLearning.legalDecisionRate).toBe(1);
    expect(expert.longTermLearning.partnerProtectionRate).toBeGreaterThanOrEqual(expert.baseline.partnerProtectionRate);
  });
});
