import { describe, expect, it } from "vitest";
import { buildAiVisibleKnowledge, getActiveBossCard, getActiveBossCards, isBossCard } from "../lib/tarneeb/ai-knowledge";
import { estimateAiDistribution, inferBiddingConstraints } from "../lib/tarneeb/ai-probability";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import type { Card, MatchState } from "../lib/tarneeb/types";

const card = (suit: Card["suit"], rank: Card["rank"]): Card => ({ id: `${suit}-${rank}`, suit, rank });

function withAiHand(state: MatchState, playerId: 1 | 2 | 3, hand: Card[]): MatchState {
  return {
    ...state,
    players: state.players.map((player) => player.id === playerId ? { ...player, hand, handCount: hand.length } : player),
  };
}

function trickEntry(plays: Array<{ playerId: 0 | 1 | 2 | 3; card: Card }>) {
  const names = ["أنت", "ليان", "فارس", "سامر"];
  return {
    trickNumber: 1,
    winnerId: 0 as const,
    winnerName: "أنت",
    plays: plays.map((play) => ({ ...play, playerName: names[play.playerId] })),
  };
}

describe("AI 4.0 المرحلة 1 — الآمرة والاستدلال من المزايدة", () => {
  it("يتتبع الورقة الآمرة الحية لكل نوع من الأوراق الظاهرة فقط", () => {
    expect(getActiveBossCard([], "hearts")).toBe(14);
    expect(getActiveBossCard([card("hearts", 14)], "hearts")).toBe(13);
    expect(getActiveBossCard([card("hearts", 14), card("hearts", 13)], "hearts")).toBe(12);
    expect(getActiveBossCard([card("hearts", 14), card("spades", 14)], "hearts")).toBe(13);

    const allHearts = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((rank) => card("hearts", rank as Card["rank"]));
    expect(getActiveBossCard(allHearts, "hearts")).toBe(1);

    const bosses = getActiveBossCards([card("hearts", 14)]);
    expect(bosses.hearts).toBe(13);
    expect(bosses.spades).toBe(14);
    expect(bosses.clubs).toBe(14);
    expect(bosses.diamonds).toBe(14);
  });

  it("يعتبر الورقة آمرة عندما تكون كل الأوراق الأعلى ظاهرة أو في اليد", () => {
    const round = createRound(createHomeState(), true);
    const withAceOut = withAiHand({
      ...round,
      matchLog: { ...round.matchLog, tricks: [trickEntry([{ playerId: 0, card: card("hearts", 14) }])] },
    }, 1, [card("hearts", 13), card("clubs", 2)]);
    expect(isBossCard(card("hearts", 13), buildAiVisibleKnowledge(withAceOut, 1))).toBe(true);

    const withoutAceOut = withAiHand({ ...round }, 1, [card("hearts", 13), card("clubs", 2)]);
    expect(isBossCard(card("hearts", 13), buildAiVisibleKnowledge(withoutAceOut, 1))).toBe(false);
    expect(isBossCard(card("hearts", 7), buildAiVisibleKnowledge(withoutAceOut, 1))).toBe(false);
  });

  it("لا يتغير قرار الآمرة بتغير أيدي الخصوم المخفية", () => {
    const round = createRound(createHomeState(), true);
    const base = withAiHand({
      ...round,
      matchLog: { ...round.matchLog, tricks: [trickEntry([{ playerId: 0, card: card("hearts", 14) }])] },
    }, 1, [card("hearts", 13)]);
    const changedHidden: MatchState = {
      ...base,
      players: base.players.map((player) => player.id === 1
        ? player
        : { ...player, hand: [card("hearts", 12), card("spades", 2)], handCount: player.handCount }),
    };

    expect(isBossCard(card("hearts", 13), buildAiVisibleKnowledge(changedHidden, 1))).toBe(true);
    expect(getActiveBossCards(buildAiVisibleKnowledge(changedHidden, 1).seenCards))
      .toEqual(getActiveBossCards(buildAiVisibleKnowledge(base, 1).seenCards));
  });

  it("يستنتج صاحب الطلب والممررين من سجل المزايدة الدائم", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = {
      ...round,
      bidding: { ...round.bidding, highestBid: 9, highestBidder: 0, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        bids: [
          { playerId: 0, playerName: "أنت", bid: 8 },
          { playerId: 1, playerName: "ليان", bid: null },
          { playerId: 2, playerName: "فارس", bid: 9 },
          { playerId: 3, playerName: "سامر", bid: null },
        ],
      },
    };

    const inference = inferBiddingConstraints(state);
    expect(inference.bidder).toBe(2);
    expect(inference.highestBid).toBe(9);
    expect(inference.trumpSuit).toBe("spades");
    expect(inference.passers).toEqual([1, 3]);
  });

  it("يرجع لحالة المزايدة الجارية عندما لا يوجد سجل مزايدة بعد", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = {
      ...round,
      bidding: { ...round.bidding, highestBid: 9, highestBidder: 2, trumpSuit: "hearts" },
    };

    expect(inferBiddingConstraints(state).bidder).toBe(2);
    expect(inferBiddingConstraints(state).passers).toEqual([]);
  });

  it("يرفع العدد المتوقع لطرنيب صاحب الطلب فوق التوزيع المحايد مع الحفاظ على المجموع", () => {
    const round = createRound(createHomeState(), true);
    const hand = [card("clubs", 10), card("spades", 4)];
    const neutral = withAiHand({ ...round, bidding: { ...round.bidding, trumpSuit: "spades" } }, 2, hand);
    const withBid: MatchState = {
      ...neutral,
      matchLog: {
        ...neutral.matchLog,
        bids: [
          { playerId: 0, playerName: "أنت", bid: 8 },
          { playerId: 1, playerName: "ليان", bid: null },
          { playerId: 2, playerName: "فارس", bid: null },
          { playerId: 3, playerName: "سامر", bid: null },
        ],
      },
    };

    const neutralEstimate = estimateAiDistribution(neutral, 2);
    const bidEstimate = estimateAiDistribution(withBid, 2);
    expect(neutralEstimate.expectedSuitCardsBySeat[0].spades).toBeLessThan(5);
    expect(bidEstimate.expectedSuitCardsBySeat[0].spades).toBeCloseTo(5, 9);
    expect(bidEstimate.expectedSuitCardsBySeat[0].spades)
      .toBeGreaterThan(neutralEstimate.expectedSuitCardsBySeat[0].spades);

    const unseenSpades = bidEstimate.unseenCards.filter((item) => item.suit === "spades").length;
    const totalSpades = bidEstimate.expectedSuitCardsBySeat[0].spades
      + bidEstimate.expectedSuitCardsBySeat[1].spades
      + bidEstimate.expectedSuitCardsBySeat[3].spades;
    expect(totalSpades).toBeCloseTo(unseenSpades, 9);
  });

  it("يخفض احتمال الآصات لدى الممررين ويرجح آص الطرنيب لصاحب الطلب", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = withAiHand({
      ...round,
      bidding: { ...round.bidding, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        bids: [
          { playerId: 0, playerName: "أنت", bid: 9 },
          { playerId: 1, playerName: "ليان", bid: null },
          { playerId: 2, playerName: "فارس", bid: null },
          { playerId: 3, playerName: "سامر", bid: null },
        ],
      },
    }, 2, [card("clubs", 10), card("spades", 4)]);

    const estimate = estimateAiDistribution(state, 2);
    expect(estimate.acePresenceBySeat[0].spades).toBeGreaterThan(estimate.acePresenceBySeat[1].spades);
    expect(estimate.acePresenceBySeat[0].hearts).toBeGreaterThan(estimate.acePresenceBySeat[1].hearts);

    const heartsTotal = ([0, 1, 3] as const).reduce<number>((sum, seat) => sum + estimate.acePresenceBySeat[seat].hearts, 0);
    expect(heartsTotal).toBeCloseTo(1, 9);
  });

  it("يصفر احتمال الآص الظاهر لجميع المقاعد", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = withAiHand({
      ...round,
      bidding: { ...round.bidding, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        bids: [{ playerId: 0, playerName: "أنت", bid: 8 }],
        tricks: [trickEntry([{ playerId: 0, card: card("spades", 14) }])],
      },
    }, 2, [card("clubs", 10), card("hearts", 4)]);

    const estimate = estimateAiDistribution(state, 2);
    expect(estimate.acePresenceBySeat[0].spades).toBe(0);
    expect(estimate.acePresenceBySeat[1].spades).toBe(0);
    expect(estimate.acePresenceBySeat[3].spades).toBe(0);
  });

  it("يبقي التوزيع الكامل نفسه مهما اختلفت أوراق الخصوم المخفية", () => {
    const round = createRound(createHomeState(), true);
    const hand = [card("clubs", 10), card("spades", 4)];
    const visibleState: MatchState = withAiHand({
      ...round,
      bidding: { ...round.bidding, highestBid: 8, highestBidder: 0, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        bids: [
          { playerId: 0, playerName: "أنت", bid: 8 },
          { playerId: 1, playerName: "ليان", bid: null },
          { playerId: 2, playerName: "فارس", bid: null },
          { playerId: 3, playerName: "سامر", bid: null },
        ],
      },
    }, 2, hand);
    const changedHiddenHands: MatchState = {
      ...visibleState,
      players: visibleState.players.map((player) => {
        if (player.id === 2) return player;
        return {
          ...player,
          hand: player.id === 0 ? [card("spades", 14)] : [card("diamonds", 2)],
          handCount: player.handCount,
        };
      }),
    };

    const first = estimateAiDistribution(visibleState, 2);
    const second = estimateAiDistribution(changedHiddenHands, 2);
    expect(second.unseenCards.map((item) => item.id)).toEqual(first.unseenCards.map((item) => item.id));
    expect(second.suitPresenceBySeat).toEqual(first.suitPresenceBySeat);
    expect(second.expectedSuitCardsBySeat).toEqual(first.expectedSuitCardsBySeat);
    expect(second.acePresenceBySeat).toEqual(first.acePresenceBySeat);
  });
});
