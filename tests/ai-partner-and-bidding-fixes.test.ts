import { describe, expect, it } from "vitest";
import { chooseAiBid, chooseAiCard, estimateAiBid } from "../lib/tarneeb/ai";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import type { AiLevel, AiPersonaId, Card, MatchState, Rank, Suit } from "../lib/tarneeb/types";

const card = (suit: Suit, rank: Rank): Card => ({ id: `${suit}-${rank}`, suit, rank });

function withAiHand(state: MatchState, playerId: 1 | 2 | 3, hand: Card[]): MatchState {
  return {
    ...state,
    players: state.players.map((player) =>
      player.id === playerId ? { ...player, hand, handCount: hand.length } : player,
    ),
  };
}

describe("المرحلة 2 — حماية لمّة الشريك في كل المقاعد والشخصيات والمستويات", () => {
  it("لا يقطع الشريك بالطرنيب ولا يتجاوز ورقته الرابحة في اليد الرابعة حتى مع الشخصيات الهجومية والمبتدئ", () => {
    const round = createRound(createHomeState(), true);
    // المقعد 1 (شريك المقعد 3) يربح اللمّة بآص الكبة؛ المقعد 3 هو اليد الرابعة وخالٍ من الكبة ويملك طرنيبًا وورقة خاسرة
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 1, highestBid: 8, trumpSuit: "spades" },
      trick: {
        leaderId: 0,
        leadSuit: "hearts",
        plays: [
          { playerId: 0, card: card("hearts", 6) },
          { playerId: 1, card: card("hearts", 14) },
          { playerId: 2, card: card("hearts", 9) },
        ],
      },
    }, 3, [card("spades", 10), card("clubs", 3)]);

    const levels: AiLevel[] = ["مبتدئ", "متوازن", "خبير"];
    const aggressivePersonas: AiPersonaId[] = ["jihad", "humam", "samar", "walid"];
    for (const level of levels) {
      for (const persona of aggressivePersonas) {
        expect(
          chooseAiCard(state, 3, level, "مبادر", persona),
          `level=${level} persona=${persona}`,
        ).toEqual(card("clubs", 3));
      }
    }
  });

  it("لا يتجاوز ورقة الشريك الرابحة في نفس النوع في اليد الرابعة مع المقعد 1 و3", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 3, highestBid: 8, trumpSuit: "spades" },
      trick: {
        leaderId: 2,
        leadSuit: "diamonds",
        plays: [
          { playerId: 2, card: card("diamonds", 4) },
          { playerId: 3, card: card("diamonds", 12) },
          { playerId: 0, card: card("diamonds", 7) },
        ],
      },
    }, 1, [card("diamonds", 14), card("diamonds", 3)]);

    expect(chooseAiCard(state, 1, "مبتدئ", "متوازن", "jihad")).toEqual(card("diamonds", 3));
    expect(chooseAiCard(state, 1, "متوازن", "مبادر", "humam")).toEqual(card("diamonds", 3));
    expect(chooseAiCard(state, 1, "خبير", "مبادر", "samar")).toEqual(card("diamonds", 3));
  });

  it("لا يقطع الشريك بالطرنيب في اليد الثالثة عندما يتقدم الشريك بورقة عالية حتى مع شخصية هجومية", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 1, highestBid: 8, trumpSuit: "spades" },
      trick: {
        leaderId: 1,
        leadSuit: "clubs",
        plays: [
          { playerId: 1, card: card("clubs", 13) },
          { playerId: 2, card: card("clubs", 5) },
        ],
      },
    }, 3, [card("spades", 11), card("diamonds", 4)]);

    expect(chooseAiCard(state, 3, "متوازن", "مبادر", "humam")).toEqual(card("diamonds", 4));
    expect(chooseAiCard(state, 3, "خبير", "مبادر", "jihad")).toEqual(card("diamonds", 4));
  });

  it("لا يرمي آصًا جانبيًا فوق لمّة الشريك الرابحة إذا امتلك ورقة صغيرة غير طرنيب", () => {
    const round = createRound(createHomeState(), true);
    // الشريك (0) هو صاحب الطلب ويربح اللمّة؛ البوت (2) خالٍ من الديناري ويملك آص كبة + 3 سباتي
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "spades" },
      trick: {
        leaderId: 3,
        leadSuit: "diamonds",
        plays: [
          { playerId: 3, card: card("diamonds", 4) },
          { playerId: 0, card: card("diamonds", 14) },
          { playerId: 1, card: card("diamonds", 6) },
        ],
      },
    }, 2, [card("hearts", 14), card("clubs", 3)]);

    expect(chooseAiCard(state, 2, "خبير", "متوازن", "walid")).toEqual(card("clubs", 3));
  });

  it("عند الإجبار على تجاوز الشريك يلعب أقل ورقة قانونية ولا يهدر الآص", () => {
    const round = createRound(createHomeState(), true);
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 3, highestBid: 8, trumpSuit: "spades" },
      trick: {
        leaderId: 2,
        leadSuit: "hearts",
        plays: [
          { playerId: 2, card: card("hearts", 3) },
          { playerId: 3, card: card("hearts", 8) },
          { playerId: 0, card: card("hearts", 5) },
        ],
      },
    }, 1, [card("hearts", 11), card("hearts", 14)]);

    expect(chooseAiCard(state, 1, "خبير", "مبادر", "humam")).toEqual(card("hearts", 11));
  });

  it("لا يتأثر قرار حماية الشريك بتغيير أيدي الخصوم المخفية (عدم الغش)", () => {
    const round = createRound(createHomeState(), true);
    const base = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 1, highestBid: 8, trumpSuit: "spades" },
      trick: {
        leaderId: 0,
        leadSuit: "hearts",
        plays: [
          { playerId: 0, card: card("hearts", 6) },
          { playerId: 1, card: card("hearts", 14) },
          { playerId: 2, card: card("hearts", 9) },
        ],
      },
    }, 3, [card("spades", 10), card("clubs", 3)]);

    const altered: MatchState = {
      ...base,
      players: base.players.map((p) =>
        p.id === 3 ? p : { ...p, hand: [card("diamonds", 14)], handCount: p.handCount },
      ),
    };

    expect(chooseAiCard(altered, 3, "خبير", "مبادر", "humam")).toEqual(
      chooseAiCard(base, 3, "خبير", "مبادر", "humam"),
    );
  });
});

describe("المرحلة 2 — منطقية المزايدة وتجنب المزايدة فوق الشريك", () => {
  const weakHand: Card[] = [
    card("spades", 9), card("spades", 6), card("spades", 4), card("spades", 2),
    card("hearts", 10), card("hearts", 7), card("hearts", 3),
    card("clubs", 8), card("clubs", 5), card("clubs", 2),
    card("diamonds", 11), card("diamonds", 6), card("diamonds", 3),
  ];

  const modestSevenHand: Card[] = [
    card("spades", 14), card("spades", 12), card("spades", 9), card("spades", 6), card("spades", 3),
    card("hearts", 14), card("hearts", 5), card("hearts", 2),
    card("clubs", 10), card("clubs", 7), card("clubs", 4),
    card("diamonds", 8), card("diamonds", 3),
  ];

  const strongNineHand: Card[] = [
    card("spades", 14), card("spades", 13), card("spades", 12), card("spades", 11), card("spades", 9), card("spades", 5),
    card("hearts", 14), card("hearts", 13), card("hearts", 4),
    card("clubs", 14), card("clubs", 6),
    card("diamonds", 7), card("diamonds", 2),
  ];

  const monsterTenHand: Card[] = [
    card("spades", 14), card("spades", 13), card("spades", 12), card("spades", 11), card("spades", 10), card("spades", 8), card("spades", 4),
    card("hearts", 14), card("hearts", 13), card("hearts", 5),
    card("clubs", 14), card("clubs", 13), card("clubs", 3),
  ];

  it("يمرّر باليد الضعيفة عندما لا يوجد طلب سابق بدل فتح مزايدة وهمية", () => {
    expect(chooseAiBid(weakHand, null, "خبير", "متوازن", "walid")).toBeNull();
    expect(chooseAiBid(weakHand, null, "متوازن", "متوازن", "jihad")).toBeNull();
    expect(chooseAiBid(weakHand, null, "مبتدئ", "مبادر", "humam")).toBeNull();
  });

  it("يقدّر اليد المتوسطة بـ 7 لا بـ 9 ولا يضخّم الطلب", () => {
    const est = estimateAiBid(modestSevenHand, "متوازن", "متوازن", "walid");
    expect(est).toBe(7);
    expect(chooseAiBid(modestSevenHand, null, "متوازن", "متوازن", "walid")).toBe(7);
    expect(chooseAiBid(modestSevenHand, 8, "خبير", "متوازن", "walid")).toBeNull();
  });

  it("يزايد تدريجيًا بزيادة +1 فوق الخصم ولا يقفز مباشرة إلى سقف اليد", () => {
    expect(estimateAiBid(strongNineHand, "خبير", "متوازن", "walid")).toBeGreaterThanOrEqual(9);
    // الخصم طلب 7 واليد تتحمل 9+: نزايد 8 فقط بدل حرق 9 مبكرًا
    expect(
      chooseAiBid(strongNineHand, 7, "خبير", "متوازن", "walid", { seat: 1, highestBidder: 0 }),
    ).toBe(8);
  });

  it("لا يزايد فوق شريكه عندما يحمل الشريك أعلى طلب بيد عادية أو قوية نسبيًا", () => {
    // المقعد 2 شريك المقعد 0؛ المقعد 0 يحمل أعلى طلب 7 أو 8
    expect(
      chooseAiBid(strongNineHand, 7, "خبير", "مبادر", "humam", { seat: 2, highestBidder: 0 }),
    ).toBeNull();
    expect(
      chooseAiBid(strongNineHand, 8, "متوازن", "متوازن", "walid", { seat: 2, highestBidder: 0 }),
    ).toBeNull();
  });

  it("لا يزايد فوق الشريك إلا بيد استثنائية جدًا (10+ مع 6+ طرنيب وهامش +3)", () => {
    const bid = chooseAiBid(monsterTenHand, 7, "خبير", "متوازن", "walid", { seat: 2, highestBidder: 0 });
    expect(bid).not.toBeNull();
    expect(bid!).toBeGreaterThanOrEqual(8);
  });

  it("تنافس الشخصيات الجريئة فوق طلب 7 للخصم وتفتح الأيدي القوية بـ 8–10 بدل التكدس عند 7", () => {
    const competitiveEightHand: Card[] = [
      card("spades", 14), card("spades", 13), card("spades", 11), card("spades", 8), card("spades", 4),
      card("hearts", 14), card("hearts", 6), card("hearts", 2),
      card("clubs", 13), card("clubs", 5),
      card("diamonds", 10), card("diamonds", 7), card("diamonds", 3),
    ];

    // خصم جريء (همام/جهاد) يعلي إلى 8 فوق طلب البشري 7 بيد قوية متماسكة
    expect(
      chooseAiBid(competitiveEightHand, 7, "متوازن", "متوازن", "humam", { seat: 1, highestBidder: 0 }),
    ).toBe(8);
    expect(
      chooseAiBid(competitiveEightHand, 7, "متوازن", "متوازن", "jihad", { seat: 1, highestBidder: 0 }),
    ).toBe(8);

    // الشخصية الجريئة تفتح strongNineHand بـ 9، بينما اليد الاستثنائية تفتح بـ 10
    expect(chooseAiBid(strongNineHand, null, "خبير", "متوازن", "humam")).toBe(9);
    expect(chooseAiBid(monsterTenHand, null, "خبير", "متوازن", "walid")).toBeGreaterThanOrEqual(9);
  });
});
