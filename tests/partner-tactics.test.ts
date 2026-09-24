import { describe, expect, it } from "vitest";
import { chooseAiCard } from "../lib/tarneeb/ai";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import type { Card, MatchState, Rank, Seat, Suit } from "../lib/tarneeb/types";

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

describe("تكتيكات الشريك المتقدمة والواقعية (partner-tactics)", () => {
  it("1. يتوقف الشريك عن قيادة الطرنيب إذا فُرِغ كلا الخصمين منه ويملك أوراقًا جانبية", () => {
    let state = createRound(createHomeState(), true);
    // الشريك (مقعد 2) بيده طرنيب (بستوني A, K) وأوراق جانبية (كبة 8)
    const trump: Suit = "spades";
    state = {
      ...state,
      phase: "playing",
      bidding: { ...state.bidding, highestBidder: 2, highestBid: 8, trumpSuit: trump },
      trick: { leaderId: 2, leadSuit: null, plays: [] },
      players: [
        { ...state.players[0], hand: [card("spades", 10), card("spades", 9)] },
        { ...state.players[1], hand: [card("hearts", 7)] },
        { ...state.players[2], hand: [card("spades", 14), card("spades", 13), card("hearts", 8)] },
        { ...state.players[3], hand: [card("diamonds", 9)] },
      ],
      // سجل يوضح أن الخصمين 1 و 3 نفد منهما الطرنيب
      matchLog: {
        bids: [],
        tricks: [
          {
            trickNumber: 1,
            winnerId: 2,
            winnerName: "p2",
            plays: [
              { playerId: 2, card: card("spades", 12), playerName: "p2" },
              { playerId: 3, card: card("diamonds", 2), playerName: "p3" }, // مقعد 3 خالي من الطرنيب
              { playerId: 0, card: card("spades", 3), playerName: "p0" },
              { playerId: 1, card: card("hearts", 2), playerName: "p1" },   // مقعد 1 خالي من الطرنيب
            ],
          },
        ],
      },
    };

    const chosen = chooseAiCard(state, 2, "خبير", "متوازن", "walid");
    // يجب ألا يقود طرنيب (spades) نهائياً لأنه سيسحب طرنيب شريكه (10, 9)، بل يفتح كبة
    expect(chosen.suit).not.toBe("spades");
    expect(chosen.suit).toBe("hearts");
  });

  it("2. يستدرج الآص بورقة صغيرة لحماية الشايب عندما يكون الآص ما زال مجهولاً", () => {
    let state = createRound(createHomeState(), true);
    // الشريك يملك في الديناري: شايب (13) وورقة صغيرة (4)، والآص (14) لم يظهر بعد
    state = {
      ...state,
      phase: "playing",
      bidding: { ...state.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "spades" },
      trick: { leaderId: 2, leadSuit: null, plays: [] },
      players: [
        { ...state.players[0], hand: [card("hearts", 10)] },
        { ...state.players[1], hand: [card("diamonds", 14)] }, // الآص مع الخصم 1
        { ...state.players[2], hand: [card("diamonds", 13), card("diamonds", 4)] },
        { ...state.players[3], hand: [card("clubs", 9)] },
      ],
      matchLog: { bids: [], tricks: [] },
    };

    const chosen = chooseAiCard(state, 2, "خبير", "متوازن", "walid");
    // يجب أن يقود الورقة الصغيرة (4) لاستدراج الآص بدلاً من حرق الشايب (13) مباشرة
    expect(chosen.suit).toBe("diamonds");
    expect(chosen.rank).toBe(4);
  });

  it("3. يسلم اللعب فوراً للشريك على السوت الذي طفّش فيه الشريك ورقة تشجيع (10+)", () => {
    let state = createRound(createHomeState(), true);
    // الشريك (مقعد 2) يقود اللعب، واللاعب (مقعد 0) طفّش سابقاً ورقة 10 في الكبة (hearts)
    state = {
      ...state,
      phase: "playing",
      bidding: { ...state.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "spades" },
      trick: { leaderId: 2, leadSuit: null, plays: [] },
      players: [
        { ...state.players[0], hand: [card("hearts", 14)] },
        { ...state.players[1], hand: [card("clubs", 8)] },
        { ...state.players[2], hand: [card("diamonds", 10), card("hearts", 6)] },
        { ...state.players[3], hand: [card("clubs", 9)] },
      ],
      matchLog: {
        bids: [],
        tricks: [
          {
            trickNumber: 1,
            winnerId: 1,
            winnerName: "p1",
            plays: [
              { playerId: 1, card: card("clubs", 14), playerName: "p1" },
              { playerId: 2, card: card("clubs", 2), playerName: "p2" },
              { playerId: 3, card: card("clubs", 3), playerName: "p3" },
              { playerId: 0, card: card("hearts", 10), playerName: "p0" }, // الإنسان تخلص برتبة 10 في الكبة (إشارة تشجيع)
            ],
          },
        ],
      },
    };

    const chosen = chooseAiCard(state, 2, "خبير", "متوازن", "walid");
    // يجب أن يقود كبة (hearts) استجابة لإشارة الإنسان ليسلمه اللعب
    expect(chosen.suit).toBe("hearts");
  });
});
