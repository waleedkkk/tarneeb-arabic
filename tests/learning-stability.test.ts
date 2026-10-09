import { describe, expect, it } from "vitest";
import { selectAdaptationPolicies } from "../lib/tarneeb/adaptation-policy";
import { assessLearningStability } from "../lib/tarneeb/learning-stability";
import { createPlayerLearningSummary, observeLearningEvent } from "../lib/tarneeb/player-learning";

describe("ثبات التعلم ومقاومة التضليل", () => {
  it("يعود إلى الحياد عند تذبذب السلوك", () => {
    let summary = createPlayerLearningSummary("volatile", { now: 1_000 });
    for (let index = 0; index < 12; index += 1) {
      summary = observeLearningEvent(summary, { bid: index % 2 === 0 ? 12 : null, previousBid: 8, leadSuit: index % 2 === 0 ? "hearts" : "clubs" }, { now: 2_000 + index });
    }
    const stability = assessLearningStability(summary, summary.lastUpdatedAt);
    expect(stability.status).toBe("volatile");
    expect(selectAdaptationPolicies(summary)).toEqual([{ policy: "stay-neutral", strength: 0, reason: stability.reason }]);
  });
});
