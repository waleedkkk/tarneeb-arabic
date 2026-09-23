import { isRoundWinForUser } from "./achievements";
import type { RoundRecord, Suit } from "./types";

export interface CareerSummary {
  totalRounds: number;
  roundWins: number;
  roundWinRate: number;
  ownContractAttempts: number;
  ownContractsMade: number;
  ownContractRate: number;
  opponentBreaks: number;
  kabwaCount: number;
  bestBidMade: number;
  favoriteTrump: Suit | null;
  favoriteTrumpCount: number;
  bestSingleRoundScore: number;
  longestWinStreak: number;
  currentWinStreak: number;
}

/**
 * ملخص المسيرة المهنية من سجل الجولات. خالص وحتمي.
 */
export function summarizeCareer(records: RoundRecord[]): CareerSummary {
  const sorted = [...records].sort((a, b) => a.timestamp - b.timestamp);
  const totalRounds = sorted.length;
  let roundWins = 0;
  let ownContractAttempts = 0;
  let ownContractsMade = 0;
  let opponentBreaks = 0;
  let kabwaCount = 0;
  let bestBidMade = 0;
  let bestSingleRoundScore = 0;
  const trumpCounts = new Map<Suit, number>();
  let longestWinStreak = 0;
  let run = 0;
  for (const record of sorted) {
    const won = isRoundWinForUser(record);
    if (won) roundWins++;
    run = won ? run + 1 : 0;
    longestWinStreak = Math.max(longestWinStreak, run);
    if (record.bidderTeam === 0) {
      ownContractAttempts++;
      if (record.madeContract) {
        ownContractsMade++;
        bestBidMade = Math.max(bestBidMade, record.bid);
      }
    } else if (!record.madeContract) {
      opponentBreaks++;
    }
    if (record.tricksTeam0 === 13) kabwaCount++;
    bestSingleRoundScore = Math.max(bestSingleRoundScore, record.scoreChange0);
    trumpCounts.set(record.trump, (trumpCounts.get(record.trump) ?? 0) + 1);
  }
  let favoriteTrump: Suit | null = null;
  let favoriteTrumpCount = 0;
  for (const [suit, count] of trumpCounts) {
    if (count > favoriteTrumpCount) {
      favoriteTrump = suit;
      favoriteTrumpCount = count;
    }
  }
  return {
    totalRounds,
    roundWins,
    roundWinRate: totalRounds === 0 ? 0 : Math.round((roundWins / totalRounds) * 100),
    ownContractAttempts,
    ownContractsMade,
    ownContractRate: ownContractAttempts === 0 ? 0 : Math.round((ownContractsMade / ownContractAttempts) * 100),
    opponentBreaks,
    kabwaCount,
    bestBidMade,
    favoriteTrump,
    favoriteTrumpCount,
    bestSingleRoundScore,
    longestWinStreak,
    currentWinStreak: run,
  };
}
