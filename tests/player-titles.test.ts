import { describe, expect, it } from "vitest";
import { getUnlockedTitles, resolveDisplayTitle } from "../lib/tarneeb/player-titles";
import type { CareerSummary } from "../lib/tarneeb/career-stats";

const career = (patch: Partial<CareerSummary>): CareerSummary => ({
  totalRounds: 0,
  roundWins: 0,
  roundWinRate: 0,
  ownContractAttempts: 0,
  ownContractsMade: 0,
  ownContractRate: 0,
  opponentBreaks: 0,
  kabwaCount: 0,
  bestBidMade: 0,
  favoriteTrump: null,
  favoriteTrumpCount: 0,
  bestSingleRoundScore: 0,
  longestWinStreak: 0,
  currentWinStreak: 0,
  ...patch,
});

describe("ألقاب اللاعب (player-titles)", () => {
  it("البداية: المبتدئ فقط", () => {
    const titles = getUnlockedTitles(career({}));
    expect(titles.filter((t) => t.unlocked).map((t) => t.key)).toEqual(["rookie"]);
  });

  it("يفتح المجازف والمحاسب والقناص والأسطورة بشروطها", () => {
    const titles = getUnlockedTitles(career({
      totalRounds: 60,
      ownContractAttempts: 20,
      ownContractsMade: 14,
      ownContractRate: 70,
      opponentBreaks: 6,
      bestBidMade: 12,
    }));
    const unlocked = titles.filter((t) => t.unlocked).map((t) => t.key);
    expect(unlocked).toEqual(["rookie", "risk-taker", "accountant", "sniper", "legend"]);
  });

  it("المحاسب يتطلب 10 طلبات على الأقل رغم النسبة العالية", () => {
    const titles = getUnlockedTitles(career({ ownContractAttempts: 5, ownContractsMade: 5, ownContractRate: 100 }));
    expect(titles.find((t) => t.key === "accountant")?.unlocked).toBe(false);
  });

  it("العرض: المختار المفتوح، وإلا أول مفتوح، وإلا الافتراضي", () => {
    const titles = getUnlockedTitles(career({ bestBidMade: 11 }));
    expect(resolveDisplayTitle(titles, "risk-taker").key).toBe("risk-taker");
    expect(resolveDisplayTitle(titles, "legend").key).toBe("rookie");
    expect(resolveDisplayTitle(titles, null).key).toBe("rookie");
  });
});
