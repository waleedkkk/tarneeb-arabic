import { cardBeats } from "./engine";
import type { LearningObservation } from "./player-learning";
import type { MatchState, Suit } from "./types";

/**
 * يستخرج ملاحظة تعلّم عن أسلوب اللاعب البشري (المقعد 0) من السجل العلني للجولة فقط.
 * لا يقرأ `player.hand` إطلاقًا حفاظًا على مبدأ عدالة الذكاء الاصطناعي.
 */
export function extractRoundLearningObservation(state: MatchState): LearningObservation {
  const trump = state.bidding.trumpSuit;
  const bids = state.matchLog?.bids ?? [];
  const tricks = state.matchLog?.tricks ?? [];

  let highestHumanBid: number | null = null;
  let previousBidBeforeHuman: number | null = null;
  let highestSeenBefore = 0;

  for (const entry of bids) {
    if (entry.playerId === 0 && typeof entry.bid === "number") {
      if (highestHumanBid === null || entry.bid >= highestHumanBid) {
        highestHumanBid = entry.bid;
        previousBidBeforeHuman = highestSeenBefore > 0 ? highestSeenBefore : null;
      }
    }
    if (typeof entry.bid === "number" && entry.bid > highestSeenBefore) {
      highestSeenBefore = entry.bid;
    }
  }

  const leadSuitCounts: Partial<Record<Suit, number>> = {};
  let humanTrumpCount = 0;
  let humanLedTrump = false;
  let humanLedNonTrump = false;
  let partnerWinningBeforeHumanCount = 0;
  let overtookPartnerCount = 0;
  let trumpedPartnerCount = 0;

  for (const trick of tricks) {
    const plays = trick.plays;
    if (plays.length === 0) continue;
    const leadPlay = plays[0];
    const leadSuit = leadPlay.card.suit;

    if (leadPlay.playerId === 0) {
      leadSuitCounts[leadSuit] = (leadSuitCounts[leadSuit] ?? 0) + 1;
      if (trump && leadSuit === trump) humanLedTrump = true;
      else if (trump) humanLedNonTrump = true;
    }

    const humanPlayIndex = plays.findIndex((p) => p.playerId === 0);
    if (humanPlayIndex >= 0) {
      const humanPlay = plays[humanPlayIndex];
      if (trump && humanPlay.card.suit === trump) humanTrumpCount += 1;

      if (humanPlayIndex > 0 && trump) {
        const priorPlays = plays.slice(0, humanPlayIndex);
        const winnerBefore = priorPlays.reduce((winner, play) => (
          cardBeats(play.card, winner.card, leadSuit, trump) ? play : winner
        ));
        if (winnerBefore.playerId === 2) {
          partnerWinningBeforeHumanCount += 1;
          if (cardBeats(humanPlay.card, winnerBefore.card, leadSuit, trump)) {
            overtookPartnerCount += 1;
            if (humanPlay.card.suit === trump && winnerBefore.card.suit !== trump) {
              trumpedPartnerCount += 1;
            }
          }
        }
      }
    }
  }

  let leadSuit: Suit | undefined;
  let leadSuitMax = 0;
  for (const suit of Object.keys(leadSuitCounts) as Suit[]) {
    const count = leadSuitCounts[suit] ?? 0;
    if (count > leadSuitMax) {
      leadSuit = suit;
      leadSuitMax = count;
    }
  }

  const usedTrump = humanLedTrump || humanTrumpCount >= 4;
  const partnerCooperation = partnerWinningBeforeHumanCount > 0 && overtookPartnerCount === 0;
  const preservedTrumpForPartner = partnerWinningBeforeHumanCount > 0 && trumpedPartnerCount === 0;
  const partnerLeadDelivered = state.bidding.highestBidder === 2 && humanLedNonTrump;
  const contractMade = state.roundSummary?.bidderTeam === 0
    ? state.roundSummary.madeContract
    : undefined;

  return {
    bid: highestHumanBid,
    previousBid: previousBidBeforeHuman,
    ...(leadSuit ? { leadSuit } : {}),
    usedTrump,
    partnerCooperation,
    preservedTrumpForPartner,
    partnerLeadDelivered,
    ...(contractMade !== undefined ? { contractMade } : {}),
  };
}
