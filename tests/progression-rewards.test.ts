import { describe, expect, it } from "vitest";
import {
  REWARDS,
  isRewardUnlocked,
  rewardsUnlockedBetween,
} from "../lib/tarneeb/progression/rewards";

describe("progression rewards catalog", () => {
  it("defines 13 unique rewards matching spec levels", () => {
    expect(REWARDS).toHaveLength(13);
    const ids = new Set(REWARDS.map((r) => r.id));
    expect(ids.size).toBe(13);
    expect(REWARDS.map((r) => r.id)).toEqual([
      "title-rising",
      "frame-bronze",
      "back-arabesque",
      "title-table-owner",
      "frame-silver",
      "theme-desert",
      "back-second",
      "frame-gold",
      "title-master",
      "theme-second",
      "back-third",
      "frame-diamond",
      "title-sheikh",
    ]);
  });

  it("returns rewards strictly between (fromLevel, toLevel]", () => {
    expect(rewardsUnlockedBetween(9, 10).map((r) => r.id)).toEqual(["theme-desert"]);
    expect(rewardsUnlockedBetween(14, 15)).toHaveLength(2);
    expect(rewardsUnlockedBetween(14, 15).map((r) => r.id)).toEqual(["frame-gold", "title-master"]);
    expect(rewardsUnlockedBetween(10, 10)).toEqual([]);
  });

  it("checks unlock threshold for each reward ID", () => {
    expect(isRewardUnlocked("frame-gold", 14)).toBe(false);
    expect(isRewardUnlocked("frame-gold", 15)).toBe(true);
    expect(isRewardUnlocked("unknown-reward", 99)).toBe(false);
  });
});
