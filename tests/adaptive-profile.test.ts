import { describe, expect, it } from "vitest";
import { chooseAiBid } from "../lib/tarneeb/ai";
import {
  createAdaptiveProfile,
  getAdaptiveAdjustments,
  isAdaptiveProfileActive,
  observePlayerAction,
  observeRoundResult,
} from "../lib/tarneeb/adaptive-profile";

describe("ملف التكيف المؤقت", () => {
  it("يكتشف النمط الهجومي من ملاحظات مجمعة دون تجاوز الحدود", () => {
    let profile = createAdaptiveProfile(3);
    for (let index = 0; index < 8; index += 1) {
      profile = observePlayerAction(profile, { bid: 10, previousBid: 8, leadSuit: "hearts", usedTrump: false });
    }
    expect(profile.style).toBe("aggressive");
    const adjustments = getAdaptiveAdjustments(profile);
    expect(adjustments.bidAggression).toBeLessThanOrEqual(0.15);
    expect(adjustments.bidAggression).toBeGreaterThanOrEqual(-0.15);
    expect(isAdaptiveProfileActive(profile)).toBe(true);
  });

  it("ينتهي بعد عدد الجولات المحدد ولا يغير القرار عند انتهاء الصلاحية", () => {
    let profile = createAdaptiveProfile(2);
    profile = observePlayerAction(profile, { bid: 11, previousBid: 7 });
    profile = observeRoundResult(profile, { contractMade: true });
    profile = observeRoundResult(profile, { contractMade: true });
    expect(isAdaptiveProfileActive(profile)).toBe(false);
    expect(getAdaptiveAdjustments(profile).bidAggression).toBe(0);
  });

  it("يدعم تمرير الملف اختياريًا إلى القرار دون كسر الواجهة القديمة", () => {
    const profile = observePlayerAction(createAdaptiveProfile(), { bid: 11, previousBid: 7 });
    const result = chooseAiBid(["spades", "hearts", "clubs", "diamonds"].map((suit, index) => ({ id: `${suit}-14`, suit: suit as "spades" | "hearts" | "clubs" | "diamonds", rank: 14 - index as 14 | 13 | 12 | 11 })), null, "متوازن", "متوازن", undefined, { adaptiveProfile: profile, seed: 12 });
    expect(result === null || (result >= 7 && result <= 13)).toBe(true);
  });
});
