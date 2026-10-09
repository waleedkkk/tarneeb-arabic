import { describe, expect, it } from "vitest";
import { assessFinalLearning, evaluateFinalLearning, getDifficultyAdaptationConfig } from "../lib/tarneeb/ai-final-evaluation";
import { createPlayerLearningSummary } from "../lib/tarneeb/player-learning";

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
});
