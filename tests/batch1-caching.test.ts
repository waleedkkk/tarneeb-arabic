/**
 * اختبارات التخزين المؤقت — المرحلة B-5.
 *
 * كل ذاكرة هنا إما WeakMap بمفتاح كائن الحالة + بصمة دقيقة لمدخلاتها، أو
 * خريطة محلية لعمر استدعاء واحد. هذه الاختبارات تثبت الشرطين معًا:
 * (1) نفس المدخلات تعيد النتيجة نفسها (نفس المرجع)؛
 * (2) أي تغيير في مدخل مغطى بالبصمة يعيد حسابًا جديدًا يعكس التغيير —
 * لا نتيجة قديمة.
 *
 * الطفرات هنا «في المكان» عمدًا: المحرك نفسه لا يطفر الحالة أبدًا
 * (playCard يعيد حالة جديدة)، لكن البصمة هي خط الدفاع إن حدث ذلك —
 * فالاختبار يطفر مباشرة ليثبت أن البصمة تلتقط التغيير.
 */
import { describe, expect, it } from "vitest";
import { createDeck } from "../lib/tarneeb/engine";
import {
  buildAiVisibleKnowledge,
  extractVoidConstraints,
  getPartnerDiscardSignals,
  validatePlayLog,
} from "../lib/tarneeb/ai-knowledge";
import {
  estimateAiDistribution,
  estimateOpponentTrumpRisk,
} from "../lib/tarneeb/ai-probability";
import { buildPartnerBeliefs, chooseAiPlan, scoreLeadPlan } from "../lib/tarneeb/ai-planning";
import { sampleHands, solveEndgame } from "../lib/tarneeb/ai-endgame";
import type { Card, MatchState, Seat, Suit } from "../lib/tarneeb/types";
import { card, makeState, randomDealState } from "./batch1-helpers";

const AI_SEAT = 1 as Seat;
const PARTNER_SEAT = 3 as Seat;

/**
 * حالة بلمّة مكتملة واحدة في السجل (أيدٍ صغيرة صريحة — 4 أوراق لكل مقعد —
 * ليبقى التوزيع الممكن واسعًا وقابلًا للعينة؛ أيدٍ من 12 ورقة من شرائح
 * الرزمة تصادف حالة ضيقة جدًا يستنفد فيها sampleHands محاولاته):
 * - القائد (0) يقود كبة-14، (1) يتبع كبة-5، (2) يرمي سباتي-7 (فراغ كبة)،
 * - الشريك (3) يطفيش ديناري-12 (تشجيع ديناري، الطرنيب بستوني).
 */
function buildSignalState(): MatchState {
  const logCards = [card("hearts", 14), card("hearts", 5), card("clubs", 7), card("diamonds", 12)];
  return makeState({
    hands: {
      0: [card("spades", 2), card("spades", 3), card("spades", 4), card("spades", 5)],
      1: [card("spades", 6), card("spades", 7), card("hearts", 2), card("hearts", 3)],
      2: [card("clubs", 2), card("clubs", 3), card("clubs", 4), card("clubs", 5)],
      3: [card("diamonds", 2), card("diamonds", 3), card("diamonds", 4), card("diamonds", 5)],
    },
    trump: "spades",
    bidder: 0 as Seat,
    leader: 0 as Seat,
    logTricks: [
      {
        plays: [
          { playerId: 0 as Seat, card: logCards[0] },
          { playerId: 1 as Seat, card: logCards[1] },
          { playerId: 2 as Seat, card: logCards[2] },
          { playerId: 3 as Seat, card: logCards[3] },
        ],
      },
    ],
  });
}

function hasCard(cards: Card[], suit: Suit, rank: number): boolean {
  return cards.some((c) => c.suit === suit && c.rank === rank);
}

describe("B-5 caching: knowledge cache (WeakMap + log fingerprint)", () => {
  it("نفس المدخلات تعيد النتيجة نفسها، وتغيير السجل أو اليد أو اللمّة الجارية يعيد حسابًا جديدًا", () => {
    const state = buildSignalState();
    const first = buildAiVisibleKnowledge(state, AI_SEAT);
    expect(buildAiVisibleKnowledge(state, AI_SEAT)).toBe(first);
    expect(first.voidSuitsBySeat[2]).toContain("hearts");
    expect(hasCard(first.seenCards, "diamonds", 12)).toBe(true);

    // تغيير ورقة في السجل: المقعد 2 صار يتبع الكبة — فراغه يختفي.
    state.matchLog.tricks[0].plays[2].card = card("hearts", 8);
    const afterLogChange = buildAiVisibleKnowledge(state, AI_SEAT);
    expect(afterLogChange).not.toBe(first);
    expect(afterLogChange.voidSuitsBySeat[2]).not.toContain("hearts");
    expect(hasCard(afterLogChange.seenCards, "hearts", 8)).toBe(true);
    expect(hasCard(afterLogChange.seenCards, "clubs", 7)).toBe(false);

    // سحب ورقة من اليد الخاصة: تختفي من الأوراق المعروفة.
    const removed = state.players[AI_SEAT].hand[0];
    state.players[AI_SEAT].hand.splice(0, 1);
    const afterHandChange = buildAiVisibleKnowledge(state, AI_SEAT);
    expect(afterHandChange).not.toBe(afterLogChange);
    expect(hasCard(afterHandChange.knownCards, removed.suit, removed.rank)).toBe(false);

    // لعبة جديدة في اللمّة الجارية: تظهر في الأوراق الظاهرة.
    state.trick.leadSuit = "diamonds";
    state.trick.plays.push({ playerId: 0 as Seat, card: card("diamonds", 13) });
    const afterCurrentTrick = buildAiVisibleKnowledge(state, AI_SEAT);
    expect(afterCurrentTrick).not.toBe(afterHandChange);
    expect(hasCard(afterCurrentTrick.seenCards, "diamonds", 13)).toBe(true);
  });

  it("النتيجة المخزنة مجمدة: محاولة طفرتها تفشل ولا تفسد القراءات اللاحقة", () => {
    const state = buildSignalState();
    const first = buildAiVisibleKnowledge(state, AI_SEAT);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.seenCards)).toBe(true);
    expect(Object.isFrozen(first.voidSuitsBySeat[2])).toBe(true);
    expect(() => {
      (first.seenCards as Card[]).push(card("spades", 2));
    }).toThrow(TypeError);
    const reread = buildAiVisibleKnowledge(state, AI_SEAT);
    expect(reread).toBe(first);
    expect(hasCard(reread.seenCards, "spades", 2)).toBe(false);
  });
});

describe("B-5 caching: distribution cache (WeakMap + distribution fingerprint)", () => {
  it("نفس المدخلات تعيد النتيجة نفسها، وتغيير السجل أو عدد اليد يعيد حسابًا جديدًا", () => {
    const state = buildSignalState();
    const first = estimateAiDistribution(state, AI_SEAT);
    expect(estimateAiDistribution(state, AI_SEAT)).toBe(first);
    const opponentCard = state.players[0].hand[0];
    expect(hasCard(first.unseenCards, opponentCard.suit, opponentCard.rank)).toBe(true);

    // الورقة صارت ظاهرة في السجل: تغادر الأوراق غير المرئية.
    state.matchLog.tricks.push({
      trickNumber: 2,
      winnerId: 0 as Seat,
      winnerName: "p0",
      plays: [{ playerId: 0 as Seat, playerName: "p0", card: opponentCard }],
    } as never);
    const afterLogChange = estimateAiDistribution(state, AI_SEAT);
    expect(afterLogChange).not.toBe(first);
    expect(hasCard(afterLogChange.unseenCards, opponentCard.suit, opponentCard.rank)).toBe(false);

    // تغيير عدد يد مقعد: تتغير توقعاته.
    const beforeSpades = afterLogChange.expectedSuitCardsBySeat[2]["spades"];
    state.players[2].handCount = 3;
    const afterCountChange = estimateAiDistribution(state, AI_SEAT);
    expect(afterCountChange).not.toBe(afterLogChange);
    expect(afterCountChange.expectedSuitCardsBySeat[2]["spades"]).not.toBe(beforeSpades);
  });

  it("النتيجة المخزنة مجمدة", () => {
    const state = buildSignalState();
    const first = estimateAiDistribution(state, AI_SEAT);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.unseenCards)).toBe(true);
    expect(Object.isFrozen(first.suitPresenceBySeat[0])).toBe(true);
    expect(() => {
      (first.unseenCards as Card[]).push(card("spades", 2));
    }).toThrow(TypeError);
    expect(estimateAiDistribution(state, AI_SEAT)).toBe(first);
  });
});

describe("B-5 caching: validated-log cache + fresh void-constraint copies", () => {
  it("تغيير السجل يعيد التحقق، ونسخ الفراغات المُرجَعة لا تفسد الذاكرة", () => {
    const state = buildSignalState();
    const first = validatePlayLog(state);
    expect(validatePlayLog(state)).toBe(first);
    expect(first.voids[2].has("hearts")).toBe(true);

    state.trick.leadSuit = "diamonds";
    state.trick.plays.push({ playerId: 0 as Seat, card: card("diamonds", 13) });
    const afterChange = validatePlayLog(state);
    expect(afterChange).not.toBe(first);
    expect(hasCard(afterChange.seenCards, "diamonds", 13)).toBe(true);

    // المتصل يطفر المجموعة المُرجَعة — الاستدعاء التالي لا يتأثر.
    const constraints = extractVoidConstraints(state, true);
    expect(constraints.voids[2].has("hearts")).toBe(true);
    constraints.voids[2].delete("hearts");
    (constraints.issues as unknown[]).push({ kind: "fake", trick: 99, detail: "x" });
    const again = extractVoidConstraints(state, true);
    expect(again).not.toBe(constraints);
    expect(again.voids[2].has("hearts")).toBe(true);
    expect(again.issues.length).toBe(constraints.issues.length - 1);
  });
});

describe("B-5 caching: partner-signals memo (log fingerprint + trump)", () => {
  it("نفس المدخلات تعيد النتيجة نفسها، وتغيير التطفيش أو الطرنيب يعيد حسابًا جديدًا", () => {
    const state = buildSignalState();
    const first = getPartnerDiscardSignals(state, AI_SEAT);
    expect(getPartnerDiscardSignals(state, AI_SEAT)).toBe(first);
    expect(first.bySuit["diamonds"]).toBe("encourage");
    expect(first.encourage).toContain("diamonds");

    // الشريك طفّش ورقة منخفضة بدل العالية: الإشارة تنقلب إلى تجنّب.
    state.matchLog.tricks[0].plays[PARTNER_SEAT].card = card("diamonds", 3);
    const afterDiscardChange = getPartnerDiscardSignals(state, AI_SEAT);
    expect(afterDiscardChange).not.toBe(first);
    expect(afterDiscardChange.bySuit["diamonds"]).toBe("avoid");
    expect(afterDiscardChange.encourage).not.toContain("diamonds");

    // الديناري صار طرنيبًا: التطفيش بالطرنيب يُتجاهل — الإشارة محايدة.
    state.bidding.trumpSuit = "diamonds";
    const afterTrumpChange = getPartnerDiscardSignals(state, AI_SEAT);
    expect(afterTrumpChange).not.toBe(afterDiscardChange);
    expect(afterTrumpChange.bySuit["diamonds"]).toBe("neutral");
  });

  it("النتيجة المخزنة مجمدة", () => {
    const state = buildSignalState();
    const first = getPartnerDiscardSignals(state, AI_SEAT);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.encourage)).toBe(true);
    expect(Object.isFrozen(first.bySuit)).toBe(true);
    expect(() => {
      (first.encourage as Suit[]).push("clubs");
    }).toThrow(TypeError);
    expect(getPartnerDiscardSignals(state, AI_SEAT)).toBe(first);
  });
});

describe("B-5 caching: partner-beliefs memo (distribution fingerprint)", () => {
  it("نفس المدخلات تعيد النتيجة نفسها، وتغيير الطرنيب يعيد حسابًا جديدًا", () => {
    const state = buildSignalState();
    const first = buildPartnerBeliefs(state, AI_SEAT);
    expect(buildPartnerBeliefs(state, AI_SEAT)).toBe(first);
    const diamonds = first.find((b) => b.suit === "diamonds");
    expect(diamonds?.probabilityOfControl).toBeCloseTo(0.78, 9);

    state.bidding.trumpSuit = "diamonds";
    const afterTrumpChange = buildPartnerBeliefs(state, AI_SEAT);
    expect(afterTrumpChange).not.toBe(first);
    const diamondsAfter = afterTrumpChange.find((b) => b.suit === "diamonds");
    expect(diamondsAfter?.probabilityOfControl).not.toBeCloseTo(0.78, 2);
  });

  it("النتيجة المخزنة مجمدة (المصفوفة وكل معتقد)", () => {
    const state = buildSignalState();
    const first = buildPartnerBeliefs(state, AI_SEAT);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first[0])).toBe(true);
    expect(buildPartnerBeliefs(state, AI_SEAT)).toBe(first);
  });
});

describe("B-5 caching: call-scoped memos (P3-2) — risk/plan score equivalence", () => {
  it("scoreLeadPlan مع riskBySuit يساوي تمامًا الاستدعاء المباشر، ومع خريطة فارغة يعود للحساب", () => {
    const state = randomDealState(1042, 4, AI_SEAT);
    const trump = state.bidding.trumpSuit!;
    const distribution = estimateAiDistribution(state, AI_SEAT);
    const plan = chooseAiPlan(state, AI_SEAT);
    const riskBySuit = new Map<Suit, number>();
    for (const suit of ["spades", "hearts", "clubs", "diamonds"] as Suit[]) {
      if (suit !== trump) {
        riskBySuit.set(suit, estimateOpponentTrumpRisk(state, AI_SEAT, suit, trump, distribution));
      }
    }
    for (const c of state.players[AI_SEAT].hand) {
      const direct = scoreLeadPlan(state, AI_SEAT, c, plan);
      expect(scoreLeadPlan(state, AI_SEAT, c, plan, riskBySuit)).toBe(direct);
      // خريطة لا تحوي النوع: يعود للحساب المباشر فيعطي القيمة نفسها.
      expect(scoreLeadPlan(state, AI_SEAT, c, plan, new Map())).toBe(direct);
    }
  });
});

describe("B-5 caching: sampleHands split (validate once + sample per seed)", () => {
  it("نفس المدخلات والبذرة تعطي نفس التوزيع ونفس عدد المحاولات", () => {
    const state = buildSignalState();
    const hand = state.players[AI_SEAT].hand;
    const knownKeys = new Set(hand.map((c) => `${c.suit}-${c.rank}`));
    state.matchLog.tricks.forEach((entry) =>
      entry.plays.forEach((play) => knownKeys.add(`${play.card.suit}-${play.card.rank}`)),
    );
    const unseen = createDeck().filter((c) => !knownKeys.has(`${c.suit}-${c.rank}`));
    const { voids } = extractVoidConstraints(state, true);
    const first = sampleHands(state, AI_SEAT, hand, unseen, voids, 42);
    const second = sampleHands(state, AI_SEAT, hand, unseen, voids, 42);
    expect(second).toEqual(first);
    expect(first.hands).not.toBeNull();
    expect(first.reason).toBeNull();
    expect(first.attempts).toBeGreaterThan(0);
  });

  it("لا أوراق غير مرئية وأيدٍ فارغة: توزيع جاهز بلا محاولات", () => {
    const state = makeState({
      hands: { 0: [], 1: [], 2: [], 3: [] },
      trump: "spades",
      bidder: 0 as Seat,
      leader: 0 as Seat,
    });
    const { voids } = extractVoidConstraints(state, true);
    const deal = sampleHands(state, AI_SEAT, [], [], voids, 7);
    expect(deal).toEqual({ hands: { hands: { 0: [], 1: [], 2: [], 3: [] } }, reason: null, attempts: 0 });
  });

  it("لا أوراق غير مرئية وأيدٍ غير فارغة: رفض unseen-empty بلا محاولات", () => {
    const state = makeState({
      hands: {
        0: [card("spades", 2), card("spades", 3)],
        1: [card("hearts", 2), card("hearts", 3)],
        2: [card("clubs", 2), card("clubs", 3)],
        3: [card("diamonds", 2), card("diamonds", 3)],
      },
      trump: "spades",
      bidder: 0 as Seat,
      leader: 0 as Seat,
    });
    const { voids } = extractVoidConstraints(state, true);
    const deal = sampleHands(state, AI_SEAT, state.players[AI_SEAT].hand, [], voids, 7);
    expect(deal).toEqual({ hands: null, reason: "unseen-empty", attempts: 0 });
  });

  it("فشل التحقق: sampleHands يرفض بالسبب نفسه لكل بذرة، وsolveEndgame يعود null — وإصلاح العدد يعيد القرار", () => {
    const state = buildSignalState();
    state.trick.leaderId = AI_SEAT;
    state.players[AI_SEAT].hand = [card("clubs", 14), card("diamonds", 14)];
    state.players[AI_SEAT].handCount = 99; // يد غير متسقة: التحقق يفشل لكل عينة
    const { voids } = extractVoidConstraints(state, true);
    // التحقق لا يعتمد على البذرة: كل بذرة تعطي الرفض نفسه بلا محاولات،
    // فعدّ المرفوضات في solveEndgame (واحد لكل عينة، attempts صفر) يبقى
    // كما كان قبل فصل التحقق عن العينة.
    for (const seed of [0, 1, 42, 12345]) {
      expect(sampleHands(state, AI_SEAT, state.players[AI_SEAT].hand, [], voids, seed)).toEqual({
        hands: null,
        reason: "ai-hand-size-mismatch",
        attempts: 0,
      });
    }
    expect(solveEndgame(state, AI_SEAT, "خبير")).toBeNull();
    // الحالة نفسها صالحة بعد إصلاح العدد — الرفض كان من عدم الاتساق فقط.
    state.players[AI_SEAT].handCount = 2;
    const ok = solveEndgame(state, AI_SEAT, "خبير");
    expect(ok).not.toBeNull();
    expect(ok?.diagnostics?.dealsAccepted).toBeGreaterThan(0);
  });
});
