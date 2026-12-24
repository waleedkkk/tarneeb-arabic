import { describe, expect, it } from "vitest";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import { extractRoundLearningObservation } from "../lib/tarneeb/live-learning-observer";
import type { MatchState } from "../lib/tarneeb/types";

function buildLoggedRound(overrides: Partial<MatchState> = {}): MatchState {
  const base = createRound(createHomeState(), true);
  return {
    ...base,
    phase: "roundResult",
    bidding: {
      ...base.bidding,
      highestBidder: 0,
      highestBid: 10,
      trumpSuit: "hearts",
    },
    roundSummary: {
      bid: 10,
      bidderTeam: 0,
      madeContract: true,
      roundTricks: { 0: 10, 1: 3 },
      scoreChange: { 0: 10, 1: 0 },
    },
    matchLog: {
      bids: [
        { playerId: 1, playerName: "ليان", bid: 8 },
        { playerId: 0, playerName: "أنت", bid: 10 },
        { playerId: 2, playerName: "وليد", bid: null },
        { playerId: 3, playerName: "جهاد", bid: null },
      ],
      tricks: [
        {
          trickNumber: 1,
          winnerId: 0,
          winnerName: "أنت",
          plays: [
            { playerId: 0, playerName: "أنت", card: { id: "hearts-14", suit: "hearts", rank: 14 } },
            { playerId: 1, playerName: "ليان", card: { id: "hearts-4", suit: "hearts", rank: 4 } },
            { playerId: 2, playerName: "وليد", card: { id: "hearts-6", suit: "hearts", rank: 6 } },
            { playerId: 3, playerName: "جهاد", card: { id: "hearts-8", suit: "hearts", rank: 8 } },
          ],
        },
        {
          trickNumber: 2,
          winnerId: 2,
          winnerName: "وليد",
          plays: [
            { playerId: 2, playerName: "وليد", card: { id: "spades-13", suit: "spades", rank: 13 } },
            { playerId: 3, playerName: "جهاد", card: { id: "spades-5", suit: "spades", rank: 5 } },
            { playerId: 0, playerName: "أنت", card: { id: "spades-2", suit: "spades", rank: 2 } },
            { playerId: 1, playerName: "ليان", card: { id: "spades-7", suit: "spades", rank: 7 } },
          ],
        },
      ],
    },
    // تفريغ كل الأيدي لإثبات أن المراقب يقرأ السجل العلني فقط ولا يعتمد على أوراق مخفية.
    players: base.players.map((p) => ({ ...p, hand: [], handCount: 0 })),
    ...overrides,
  };
}

describe("مراقب التعلم الحي (extractRoundLearningObservation)", () => {
  it("يستخرج المزايدة والطرنيب والتعاون والنتيجة من السجل العلني فقط", () => {
    const obs = extractRoundLearningObservation(buildLoggedRound());
    expect(obs).toEqual({
      bid: 10,
      previousBid: 8,
      leadSuit: "hearts",
      usedTrump: true,
      partnerCooperation: true,
      preservedTrumpForPartner: true,
      partnerLeadDelivered: false,
      contractMade: true,
    });
  });

  it("يكتشف عدم التعاون عند تجاوز الشريك الرابح وتسليم القيادة للشريك صاحب الطلب", () => {
    const state = buildLoggedRound({
      bidding: {
        currentPlayer: 0,
        highestBidder: 2,
        highestBid: 9,
        activeSeats: { 0: false, 1: false, 2: true, 3: false },
        bids: [],
        trumpSuit: "hearts",
      },
      roundSummary: {
        bid: 9,
        bidderTeam: 0,
        madeContract: false,
        roundTricks: { 0: 7, 1: 6 },
        scoreChange: { 0: -9, 1: 6 },
      },
      matchLog: {
        bids: [{ playerId: 2, playerName: "وليد", bid: 9 }, { playerId: 0, playerName: "أنت", bid: null }],
        tricks: [
          {
            trickNumber: 1,
            winnerId: 0,
            winnerName: "أنت",
            plays: [
              { playerId: 0, playerName: "أنت", card: { id: "clubs-10", suit: "clubs", rank: 10 } },
              { playerId: 1, playerName: "ليان", card: { id: "clubs-3", suit: "clubs", rank: 3 } },
              { playerId: 2, playerName: "وليد", card: { id: "clubs-14", suit: "clubs", rank: 14 } },
              { playerId: 3, playerName: "جهاد", card: { id: "clubs-2", suit: "clubs", rank: 2 } },
            ],
          },
          {
            trickNumber: 2,
            winnerId: 0,
            winnerName: "أنت",
            plays: [
              { playerId: 2, playerName: "وليد", card: { id: "diamonds-12", suit: "diamonds", rank: 12 } },
              { playerId: 3, playerName: "جهاد", card: { id: "diamonds-4", suit: "diamonds", rank: 4 } },
              { playerId: 0, playerName: "أنت", card: { id: "hearts-2", suit: "hearts", rank: 2 } },
              { playerId: 1, playerName: "ليان", card: { id: "diamonds-5", suit: "diamonds", rank: 5 } },
            ],
          },
        ],
      },
    });
    const obs = extractRoundLearningObservation(state);
    expect(obs.bid).toBeNull();
    expect(obs.leadSuit).toBe("clubs");
    expect(obs.usedTrump).toBe(false);
    expect(obs.partnerCooperation).toBe(false);
    expect(obs.preservedTrumpForPartner).toBe(false);
    expect(obs.partnerLeadDelivered).toBe(true);
    expect(obs.contractMade).toBe(false);
  });

  it("يعطي نفس النتيجة عند تغيير أوراق الخصوم المخفية", () => {
    const base = buildLoggedRound();
    const altered = {
      ...base,
      players: base.players.map((p) => (p.id === 1 ? { ...p, hand: [{ id: "spades-14", suit: "spades" as const, rank: 14 as const }] } : p)),
    };
    expect(extractRoundLearningObservation(base)).toEqual(extractRoundLearningObservation(altered));
  });
});
