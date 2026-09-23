import { describe, expect, it } from "vitest";
import { summarizeCareer } from "../lib/tarneeb/career-stats";
import type { RoundRecord } from "../lib/tarneeb/types";

const record = (patch: Partial<RoundRecord>): RoundRecord => ({
  roundNumber: 1,
  bid: 8,
  bidderName: "أنت",
  bidderTeam: 0,
  trump: "spades",
  madeContract: true,
  tricksTeam0: 8,
  tricksTeam1: 5,
  scoreChange0: 8,
  scoreChange1: 0,
  timestamp: 1,
  ...patch,
});

describe("ملخص المسيرة المهنية (summarizeCareer)", () => {
  it("سجل فارغ يعطي أصفارًا", () => {
    expect(summarizeCareer([])).toEqual({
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
    });
  });

  it("يحسب الفوز والنسب والكسر والكبوة والطرنيب المفضل", () => {
    const summary = summarizeCareer([
      record({ timestamp: 1, trump: "spades" }),
      record({ timestamp: 2, trump: "hearts", bidderTeam: 1, bidderName: "ليان", madeContract: false, tricksTeam0: 5, tricksTeam1: 8, scoreChange0: 5, scoreChange1: -9 }),
      record({ timestamp: 3, trump: "spades", bidderTeam: 0, madeContract: false, tricksTeam0: 4, tricksTeam1: 9, scoreChange0: -8, scoreChange1: 9 }),
      record({ timestamp: 4, trump: "spades", bid: 11, tricksTeam0: 11, tricksTeam1: 2, scoreChange0: 11, scoreChange1: 0 }),
    ]);
    expect(summary.totalRounds).toBe(4);
    expect(summary.roundWins).toBe(3);
    expect(summary.roundWinRate).toBe(75);
    expect(summary.ownContractAttempts).toBe(3);
    expect(summary.ownContractsMade).toBe(2);
    expect(summary.ownContractRate).toBe(67);
    expect(summary.opponentBreaks).toBe(1);
    expect(summary.kabwaCount).toBe(0);
    expect(summary.bestBidMade).toBe(11);
    expect(summary.favoriteTrump).toBe("spades");
    expect(summary.favoriteTrumpCount).toBe(3);
    expect(summary.bestSingleRoundScore).toBe(11);
    expect(summary.longestWinStreak).toBe(2);
    expect(summary.currentWinStreak).toBe(1);
  });

  it("الكبوة تُحتسب عند 13 لمّة", () => {
    const summary = summarizeCareer([record({ tricksTeam0: 13, tricksTeam1: 0, scoreChange0: 13 })]);
    expect(summary.kabwaCount).toBe(1);
    expect(summary.bestSingleRoundScore).toBe(13);
  });
});
