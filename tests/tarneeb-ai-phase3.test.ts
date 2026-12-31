import { describe, expect, it } from "vitest";
import { chooseAiCard } from "../lib/tarneeb/ai";
import { solveMidgameRollout } from "../lib/tarneeb/ai-endgame";
import { getPartnerDiscardSignals } from "../lib/tarneeb/ai-knowledge";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import type { Card, MatchState } from "../lib/tarneeb/types";

const card = (suit: Card["suit"], rank: Card["rank"]): Card => ({ id: `${suit}-${rank}`, suit, rank });
const names = ["أنت", "ليان", "فارس", "سامر"];

function withAiHand(state: MatchState, playerId: 1 | 2 | 3, hand: Card[]): MatchState {
  return {
    ...state,
    players: state.players.map((player) => player.id === playerId ? { ...player, hand, handCount: hand.length } : player),
  };
}

function logTrick(trickNumber: number, plays: Array<{ playerId: 0 | 1 | 2 | 3; card: Card }>) {
  return {
    trickNumber,
    winnerId: plays[0].playerId as 0 | 1 | 2 | 3,
    winnerName: names[plays[0].playerId],
    plays: plays.map((play) => ({ ...play, playerName: names[play.playerId] })),
  };
}

describe("AI 4.0 المرحلة 3 — إشارات الشريك عند التطفيش", () => {
  it("التطفيش بورقة منخفضة جدًا إشارة تجنّب لذلك النوع", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = {
      ...round,
      bidding: { ...round.bidding, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        tricks: [logTrick(1, [
          { playerId: 0, card: card("hearts", 8) },
          { playerId: 1, card: card("hearts", 2) },
          { playerId: 2, card: card("hearts", 4) },
          // الشريك (3) يعجز عن اتباع الكبة ويرمي ديناري 2 بدل القطع بالطرنيب.
          { playerId: 3, card: card("diamonds", 2) },
        ])],
      },
    };

    const signals = getPartnerDiscardSignals(state, 1);
    expect(signals.avoid).toContain("diamonds");
    expect(signals.bySuit.diamonds).toBe("avoid");
    expect(signals.encourage).not.toContain("diamonds");
  });

  it("التطفيش بورقة عالية إشارة تحكم وتشجيع على القيادة له", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = {
      ...round,
      bidding: { ...round.bidding, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        tricks: [logTrick(1, [
          { playerId: 0, card: card("clubs", 8) },
          { playerId: 1, card: card("clubs", 2) },
          { playerId: 2, card: card("clubs", 4) },
          // الشريك (3) يرمي كبة عالية بدل القطع: يملك تحكمًا في الكبة.
          { playerId: 3, card: card("hearts", 12) },
        ])],
      },
    };

    const signals = getPartnerDiscardSignals(state, 1);
    expect(signals.encourage).toContain("hearts");
    expect(signals.bySuit.hearts).toBe("encourage");
  });

  it("القطع بالطرنيب ليس إشارة تطفيش", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = {
      ...round,
      bidding: { ...round.bidding, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        tricks: [logTrick(1, [
          { playerId: 0, card: card("clubs", 8) },
          { playerId: 1, card: card("clubs", 2) },
          { playerId: 2, card: card("clubs", 4) },
          { playerId: 3, card: card("spades", 5) },
        ])],
      },
    };

    const signals = getPartnerDiscardSignals(state, 1);
    expect(signals.bySuit.spades).toBe("neutral");
    expect(signals.encourage).toHaveLength(0);
    expect(signals.avoid).toHaveLength(0);
  });

  it("الأحدث يغلب عند تعدد التطفيش في النوع نفسه", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = {
      ...round,
      bidding: { ...round.bidding, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        tricks: [
          logTrick(1, [
            { playerId: 0, card: card("hearts", 8) },
            { playerId: 1, card: card("hearts", 2) },
            { playerId: 2, card: card("hearts", 4) },
            { playerId: 3, card: card("diamonds", 2) },
          ]),
          logTrick(2, [
            { playerId: 0, card: card("hearts", 9) },
            { playerId: 1, card: card("hearts", 3) },
            { playerId: 2, card: card("hearts", 5) },
            { playerId: 3, card: card("diamonds", 13) },
          ]),
        ],
      },
    };

    expect(getPartnerDiscardSignals(state, 1).bySuit.diamonds).toBe("encourage");
  });

  it("يقود الخبير النوع المشجَّع ويتجنب النوع المرفوض", () => {
    const round = createRound(createHomeState(), true);
    // يد من 5 أوراق: حلّ نهاية الجولة (≤4) لا يتدخل، ولفة الأدوار المتوسطة
    // (≥5 لمم) لا تتدخل بسجل لمّتين — فيُقاس أثر إشارة التطفيش وحدها.
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        tricks: [
          logTrick(1, [
            { playerId: 0, card: card("hearts", 8) },
            { playerId: 1, card: card("hearts", 2) },
            { playerId: 2, card: card("hearts", 4) },
            { playerId: 3, card: card("clubs", 2) },
          ]),
          logTrick(2, [
            { playerId: 0, card: card("hearts", 9) },
            { playerId: 1, card: card("hearts", 3) },
            { playerId: 2, card: card("hearts", 5) },
            { playerId: 3, card: card("diamonds", 12) },
          ]),
        ],
      },
      trick: { leaderId: 1, leadSuit: null, plays: [] },
    }, 1, [card("clubs", 5), card("diamonds", 5), card("hearts", 6), card("hearts", 9), card("spades", 7)]);

    expect(getPartnerDiscardSignals(state, 1).bySuit.clubs).toBe("avoid");
    expect(getPartnerDiscardSignals(state, 1).bySuit.diamonds).toBe("encourage");
    expect(chooseAiCard(state, 1, "خبير", "متوازن", "layaan")).toEqual(card("diamonds", 5));
  });

  it("لا تتغير الإشارات بتغير أيدي الخصوم المخفية", () => {
    const round = createRound(createHomeState(), true);
    const base: MatchState = {
      ...round,
      bidding: { ...round.bidding, trumpSuit: "spades" },
      matchLog: {
        ...round.matchLog,
        tricks: [logTrick(1, [
          { playerId: 0, card: card("hearts", 8) },
          { playerId: 1, card: card("hearts", 2) },
          { playerId: 2, card: card("hearts", 4) },
          { playerId: 3, card: card("diamonds", 2) },
        ])],
      },
    };
    const changedHidden: MatchState = {
      ...base,
      players: base.players.map((player) => player.id === 1
        ? player
        : { ...player, hand: [card("clubs", 14)], handCount: player.handCount }),
    };

    expect(getPartnerDiscardSignals(changedHidden, 1)).toEqual(getPartnerDiscardSignals(base, 1));
  });
});

describe("AI 4.0 المرحلة 3 — لفة مونت كارلو للأدوار المتوسطة", () => {
  function midgameState(hand: Card[]): MatchState {
    const round = createRound(createHomeState(), true);
    // 6 لمم مكتملة بأوراق بعيدة عن يد الاختبار، والذكاء (1) يقود لمّة جديدة.
    // ترتيب اللمم مقصود: الذكاء يتبع نوع القيادة في اللمم الست كلها فلا
    // يُستنتج له أي فراغ يناقض يده (يده فيها سباتي)؛ والمقعدان 2 و3 لا
    // يفرغان إلا في السباطي وحده، فيبقى التوزيع ممكنًا بنفس قبول الحالة
    // الأصلية. أي إعادة ترتيب تكسر أحد الشرطين تعيد اللفة null.
    const pool: Array<[Card["suit"], Card["rank"]]> = [
      ["clubs", 2], ["clubs", 3], ["spades", 6], ["hearts", 6],
      ["diamonds", 2], ["diamonds", 3], ["diamonds", 4], ["diamonds", 6],
      ["hearts", 2], ["hearts", 3], ["hearts", 4], ["hearts", 5],
      ["spades", 2], ["spades", 3], ["spades", 4], ["spades", 5],
      ["clubs", 7], ["clubs", 4], ["hearts", 8], ["spades", 7],
      ["clubs", 8], ["clubs", 6], ["diamonds", 7], ["diamonds", 8],
    ];
    const tricks = Array.from({ length: 6 }, (_, trickIndex) => logTrick(trickIndex + 1, ([0, 1, 2, 3] as const).map((seat, playIndex) => {
      const [suit, rank] = pool[trickIndex * 4 + playIndex];
      return { playerId: seat, card: card(suit, rank) };
    })));
    const state = withAiHand({
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, trumpSuit: "spades" },
      matchLog: { ...round.matchLog, tricks },
      trick: { leaderId: 1, leadSuit: null, plays: [] },
    }, 1, hand);
    // بعد 6 لمم مكتملة يحمل كل خصم 7 أوراق (13−6)، لا 13: عدد الأوراق
    // المتبقية غير المرئية 22 (52 − 24 في السجل − 6 في يد AI) فيقابل 21
    // للخصوم (7×3) بتوزيع جزئي قانوني. قبل الإصلاح الشامل كانت 13 لأن
    // التوزيع التناسبي القديم كان يتسامح مع أي عدد أوراق؛ التوزيع الدقيق
    // يرفض unseen < مجموع handCount (hand-count-mismatch) فتعيد اللفة
    // null. تصحيح الجهاز لا السلوك: الأيدي الظاهرة للخصوم لا يقرأها الحلّ
    // أصلًا (يعتمد handCount فقط).
    return {
      ...state,
      players: state.players.map((player) => player.id === 1
        ? player
        : { ...player, handCount: 7 }),
    };
  }

  const midHand = () => [card("hearts", 7), card("hearts", 11), card("clubs", 9), card("clubs", 13), card("diamonds", 9), card("diamonds", 14)];

  it("يرفض خارج الشروط: مبكرًا أو ليس قائدًا أو مستوى غير خبير أو يد خارج 5-8", () => {
    const base = midgameState(midHand());
    const early: MatchState = { ...base, matchLog: { ...base.matchLog, tricks: [] } };
    expect(solveMidgameRollout(early, 1, [card("hearts", 7), card("hearts", 11)], "خبير")).toBeNull();

    const notLeading: MatchState = {
      ...base,
      trick: { leaderId: 0, leadSuit: "clubs", plays: [{ playerId: 0, card: card("clubs", 2) }] },
    };
    expect(solveMidgameRollout(notLeading, 1, [card("hearts", 7), card("hearts", 11)], "خبير")).toBeNull();
    expect(solveMidgameRollout(base, 1, [card("hearts", 7), card("hearts", 11)], "متوازن")).toBeNull();
    expect(solveMidgameRollout(base, 1, [card("hearts", 7), card("hearts", 11)], "مبتدئ")).toBeNull();

    const longHand = withAiHand(base, 1, [...midHand(), card("clubs", 2), card("clubs", 3), card("hearts", 4)]);
    expect(solveMidgameRollout(longHand, 1, [card("hearts", 7), card("hearts", 11)], "خبير")).toBeNull();
    expect(solveMidgameRollout(base, 1, [card("hearts", 7)], "خبير")).toBeNull();
  });

  it("يعيد قرارًا حتميًا في الأدوار المتوسطة ولا يتأثر بأيدي الخصوم المخفية", () => {
    const state = midgameState(midHand());
    const candidates = [card("hearts", 7), card("hearts", 11), card("clubs", 13)];
    const first = solveMidgameRollout(state, 1, candidates, "خبير");
    const second = solveMidgameRollout(state, 1, candidates, "خبير");
    expect(first).not.toBeNull();
    expect(second).toEqual(first);

    const changedHidden: MatchState = {
      ...state,
      players: state.players.map((player) => player.id === 1
        ? player
        : { ...player, hand: [card("spades", 14)], handCount: player.handCount }),
    };
    expect(solveMidgameRollout(changedHidden, 1, candidates, "خبير")).toEqual(first);
  });

  it("تكتمل اللفة بسرعة مناسبة للجوال", () => {
    const state = midgameState(midHand());
    const candidates = [card("hearts", 7), card("hearts", 11), card("clubs", 13)];
    const started = Date.now();
    solveMidgameRollout(state, 1, candidates, "خبير");
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("قيادة الخبير في الأدوار المتوسطة حتمية عبر استدعاءين", () => {
    const state = midgameState(midHand());
    const first = chooseAiCard(state, 1, "خبير", "متوازن", "layaan");
    const second = chooseAiCard(state, 1, "خبير", "متوازن", "layaan");
    expect(first).toEqual(second);
    expect(midHand().some((c) => c.id === first.id)).toBe(true);
  });
});
