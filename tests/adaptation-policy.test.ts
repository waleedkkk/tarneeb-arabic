import { describe, expect, it } from "vitest";
import { deriveAdaptiveProfile, getPolicyAdjustmentSummary, selectAdaptationPolicies } from "../lib/tarneeb/adaptation-policy";
import { createPlayerLearningSummary, observeLearningEvent } from "../lib/tarneeb/player-learning";
import { chooseAiBid } from "../lib/tarneeb/ai";

function aggressiveSummary() {
  let summary = createPlayerLearningSummary("player-policy", { now: 1_000 });
  for (let index = 0; index < 12; index += 1) {
    summary = observeLearningEvent(summary, { bid: 11, previousBid: 8, leadSuit: "hearts", usedTrump: true, partnerCooperation: true }, { now: 2_000 + index });
  }
  return summary;
}

describe("سياسات التكيف من ذاكرة اللاعب", () => {
  it("يختار سياسات صريحة من نمط مستقر", () => {
    const summary = aggressiveSummary();
    const policies = selectAdaptationPolicies(summary, "خبير").map((item) => item.policy);
    expect(policies).toContain("challenge-bid");
    expect(policies).toContain("preserve-trump");
    expect(policies).toContain("trust-partner");
  });

  it("يحافظ على الحياد عند قلة البيانات أو التذبذب", () => {
    const summary = createPlayerLearningSummary("new-player");
    expect(selectAdaptationPolicies(summary)).toEqual([{ policy: "stay-neutral", strength: 0, reason: "البيانات قليلة أو متذبذبة" }]);
  });

  it("يحوّل السياسات إلى ملف محدود حسب مستوى الصعوبة", () => {
    const summary = aggressiveSummary();
    const beginner = deriveAdaptiveProfile(summary, "مبتدئ");
    const expert = deriveAdaptiveProfile(summary, "خبير");
    const beginnerMagnitude = getPolicyAdjustmentSummary(beginner).magnitude;
    const expertMagnitude = getPolicyAdjustmentSummary(expert).magnitude;
    expect(expertMagnitude).toBeGreaterThan(beginnerMagnitude);
    expect(Object.values(getPolicyAdjustmentSummary(expert)).filter((value) => typeof value === "number").every((value) => Math.abs(value) <= 0.75)).toBe(true);
    expect(expert.profile).not.toHaveProperty("hand");
    expect(expert.profile).not.toHaveProperty("players");
  });

  it("يقبل محرك الذكاء الذاكرة مباشرة ويحوّلها داخليًا إلى سياسة", () => {
    const summary = aggressiveSummary();
    const hand = [
      { id: "spades-14", suit: "spades" as const, rank: 14 as const },
      { id: "hearts-13", suit: "hearts" as const, rank: 13 as const },
      { id: "clubs-12", suit: "clubs" as const, rank: 12 as const },
      { id: "diamonds-11", suit: "diamonds" as const, rank: 11 as const },
    ];
    const bid = chooseAiBid(hand, null, "خبير", "متوازن", undefined, { learningSummary: summary, seed: 4 });
    expect(bid === null || (bid >= 7 && bid <= 13)).toBe(true);
  });
});
