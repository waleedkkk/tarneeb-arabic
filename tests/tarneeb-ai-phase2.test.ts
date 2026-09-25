import { describe, expect, it } from "vitest";
import { bidderActsAfter, chooseAiCard, seatPositionInTrick, secondHandLowCard, thirdHandHighCard } from "../lib/tarneeb/ai";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import type { Card, MatchState } from "../lib/tarneeb/types";

const card = (suit: Card["suit"], rank: Card["rank"]): Card => ({ id: `${suit}-${rank}`, suit, rank });

function withAiHand(state: MatchState, playerId: 1 | 2 | 3, hand: Card[]): MatchState {
  return {
    ...state,
    players: state.players.map((player) => player.id === playerId ? { ...player, hand, handCount: hand.length } : player),
  };
}

function trickLogEntry(plays: Array<{ playerId: 0 | 1 | 2 | 3; card: Card }>) {
  const names = ["أنت", "ليان", "فارس", "سامر"];
  return {
    trickNumber: 1,
    winnerId: 0 as const,
    winnerName: "أنت",
    plays: plays.map((play) => ({ ...play, playerName: names[play.playerId] })),
  };
}

describe("AI 4.0 المرحلة 2 — تكتيكات اليد الثانية والثالثة والاستدراج", () => {
  it("يحدد موقع المقعد في اللمّة من عدد الأوراق الملعوبة", () => {
    const round = createRound(createHomeState(), true);
    const base = { ...round, phase: "playing" as const, bidding: { ...round.bidding, trumpSuit: "spades" as const } };
    expect(seatPositionInTrick({ ...base, trick: { leaderId: 0, leadSuit: null, plays: [] } })).toBe(1);
    expect(seatPositionInTrick({
      ...base,
      trick: { leaderId: 0, leadSuit: "hearts", plays: [{ playerId: 0, card: card("hearts", 10) }] },
    })).toBe(2);
    expect(seatPositionInTrick({
      ...base,
      trick: {
        leaderId: 0,
        leadSuit: "hearts",
        plays: [{ playerId: 0, card: card("hearts", 10) }, { playerId: 1, card: card("hearts", 3) }],
      },
    })).toBe(3);
  });

  it("اليد الثانية تلعب واطي وتحافظ على الآص عند وجود ورقة خاسرة", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      trick: { leaderId: 0, leadSuit: "hearts", plays: [{ playerId: 0, card: card("hearts", 10) }] },
    }, 1, [card("hearts", 14), card("hearts", 3)]);

    expect(chooseAiCard(state, 1, "خبير", "متوازن", "layaan")).toEqual(card("hearts", 3));
  });

  it("اليد الثانية تضمن اللمّة عند الحاجة للعقد ولا تتفادى الفوز", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 1, highestBid: 10, trumpSuit: "spades" },
      tricksWon: { 0: 2, 1: 7 },
      trick: { leaderId: 0, leadSuit: "hearts", plays: [{ playerId: 0, card: card("hearts", 10) }] },
    }, 1, [card("hearts", 14), card("hearts", 3)]);

    expect(chooseAiCard(state, 1, "خبير", "متوازن", "layaan")).toEqual(card("hearts", 14));
  });

  it("اليد الثالثة تلعب عالي بأعلى ورقة من النوع المقاد", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      trick: {
        leaderId: 0,
        leadSuit: "clubs",
        plays: [{ playerId: 0, card: card("clubs", 5) }, { playerId: 1, card: card("clubs", 6) }],
      },
    }, 2, [card("clubs", 10), card("clubs", 13)]);

    expect(seatPositionInTrick(state)).toBe(3);
    expect(chooseAiCard(state, 2, "خبير", "متوازن", "layaan")).toEqual(card("clubs", 13));
  });

  it("اليد الثالثة تكتفي بأقل ورقة رابحة عند ضغط العقد", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 2, highestBid: 10, trumpSuit: "spades" },
      tricksWon: { 0: 2, 1: 7 },
      trick: {
        leaderId: 0,
        leadSuit: "clubs",
        plays: [{ playerId: 0, card: card("clubs", 5) }, { playerId: 1, card: card("clubs", 6) }],
      },
    }, 2, [card("clubs", 10), card("clubs", 13)]);

    // AI مقعد 2 فريق 0 وهو صاحب الطلب: urgent-attack فيجب الاقتصاد بأقل رابحة.
    expect(chooseAiCard(state, 2, "خبير", "متوازن", "layaan")).toEqual(card("clubs", 10));
  });

  it("يستدرج صاحب الطلب خلفه فيحافظ على الورقة الآمرة بدل حسم رخيص", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 2, highestBid: 8, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        tricks: [trickLogEntry([{ playerId: 3, card: card("hearts", 14) }])],
      },
      trick: { leaderId: 0, leadSuit: "hearts", plays: [{ playerId: 0, card: card("hearts", 12) }] },
    }, 1, [card("hearts", 13), card("hearts", 4)]);

    // الشيخ آمرة بعد سقوط الآص، وصاحب الطلب (2) ما زال خلف اللاعب.
    expect(bidderActsAfter(state, 1)).toBe(true);
    expect(chooseAiCard(state, 1, "خبير", "متوازن", "layaan")).toEqual(card("hearts", 4));
  });

  it("المبتدئ لا يطبق تكتيك اليد الثانية ويبقى على أبسط فوز", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      trick: { leaderId: 0, leadSuit: "hearts", plays: [{ playerId: 0, card: card("hearts", 10) }] },
    }, 1, [card("hearts", 14), card("hearts", 3)]);

    expect(chooseAiCard(state, 1, "مبتدئ", "متوازن", "layaan")).toEqual(card("hearts", 14));
  });

  it("الشخصية الضاغطة تستمر بالضغط العالي في اليد الثانية دون فخ", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      trick: { leaderId: 0, leadSuit: "hearts", plays: [{ playerId: 0, card: card("hearts", 10) }] },
    }, 1, [card("hearts", 14), card("hearts", 3)]);

    expect(bidderActsAfter(state, 1)).toBe(false);
    expect(chooseAiCard(state, 1, "متوازن", "متوازن", "samar")).toEqual(card("hearts", 14));
  });

  it("لا يتغير قرار الموقع بتغير أيدي الخصوم المخفية", () => {
    const round = createRound(createHomeState(), true);
    const visible = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      trick: { leaderId: 0, leadSuit: "hearts", plays: [{ playerId: 0, card: card("hearts", 10) }] },
    }, 1, [card("hearts", 14), card("hearts", 3)]);
    const changedHidden: MatchState = {
      ...visible,
      players: visible.players.map((player) => player.id === 1
        ? player
        : { ...player, hand: [card("clubs", 2)], handCount: player.handCount }),
    };

    expect(chooseAiCard(changedHidden, 1, "خبير", "متوازن", "layaan"))
      .toEqual(chooseAiCard(visible, 1, "خبير", "متوازن", "layaan"));
    expect(secondHandLowCard(visible, 1, [card("hearts", 14), card("hearts", 3)], [card("hearts", 14)]))
      ?.toEqual(card("hearts", 3));
    expect(thirdHandHighCard(
      {
        ...visible,
        trick: {
          leaderId: 0,
          leadSuit: "clubs",
          plays: [{ playerId: 0, card: card("clubs", 5) }, { playerId: 1, card: card("clubs", 6) }],
        },
      },
      [card("clubs", 10), card("clubs", 13)],
      [card("clubs", 10), card("clubs", 13)],
      false,
      false,
    )).toEqual(card("clubs", 13));
  });

  it("يفوّت الشريك في المقعد الثاني بطاقته الرابحة حتى مع شخصية عدوانية أو مبتدئ", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      trick: {
        leaderId: 3,
        leadSuit: "hearts",
        plays: [
          { playerId: 3, card: card("hearts", 2) },
          { playerId: 0, card: card("hearts", 10) },
          { playerId: 1, card: card("hearts", 5) },
        ],
      },
    }, 2, [card("hearts", 3), card("hearts", 12)]);

    expect(chooseAiCard(state, 2, "مبتدئ", "متوازن", "jihad")).toEqual(card("hearts", 3));
    expect(chooseAiCard(state, 2, "خبير", "مبادر", "humam")).toEqual(card("hearts", 3));
  });

  it("لا يختار الشريك بطاقة خارج النوع القانوني للتفويت", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      trick: {
        leaderId: 3,
        leadSuit: "hearts",
        plays: [
          { playerId: 3, card: card("hearts", 2) },
          { playerId: 0, card: card("spades", 10) },
          { playerId: 1, card: card("spades", 5) },
        ],
      },
    }, 2, [card("hearts", 3), card("spades", 4)]);

    expect(chooseAiCard(state, 2, "خبير", "متوازن", "walid")).toEqual(card("hearts", 3));
  });

  it("لا يفوّت إذا كانت كل بطاقات الشريك القانونية تفوز على زميله", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      trick: {
        leaderId: 3,
        leadSuit: "hearts",
        plays: [
          { playerId: 3, card: card("hearts", 2) },
          { playerId: 0, card: card("hearts", 10) },
          { playerId: 1, card: card("hearts", 5) },
        ],
      },
    }, 2, [card("hearts", 12)]);

    expect(chooseAiCard(state, 2, "خبير", "متوازن", "walid")).toEqual(card("hearts", 12));
  });
});
