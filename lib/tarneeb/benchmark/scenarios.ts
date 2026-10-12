import { createHomeState, createRound } from "../engine";
import type { MatchState, Seat, Suit } from "../types";
import { scenarioCard, type BenchmarkScenario } from "./types";

function baseState(): MatchState {
  return createRound(createHomeState({ matchId: "benchmark-base" }), true, undefined, { matchId: "benchmark-base" });
}

function withHands(state: MatchState, hands: Partial<Record<Seat, ReturnType<typeof scenarioCard>[]>>): MatchState {
  return {
    ...state,
    players: state.players.map((player) => hands[player.id]
      ? { ...player, hand: hands[player.id]!, handCount: hands[player.id]!.length, isHuman: false }
      : { ...player, isHuman: false }),
  };
}

function scenarioState(
  trumpSuit: Suit,
  highestBidder: Seat,
  highestBid: number,
  playerId: 1 | 2 | 3,
  hands: Partial<Record<Seat, ReturnType<typeof scenarioCard>[]>>,
  trick: MatchState["trick"],
  expected: BenchmarkScenario["expected"],
  id: string,
  description: string,
): BenchmarkScenario {
  const state = baseState();
  return {
    id, description, playerId, expected,
    state: withHands({
      ...state,
      phase: "playing",
      bidding: { ...state.bidding, highestBidder, highestBid, trumpSuit },
      trick,
    }, hands),
  };
}

/** مجموعة ثابتة ومتنوعة؛ لا تحتوي على أيدي مخفية في التقرير، بل حالات اختبار محلية فقط. */
export function createBenchmarkScenarios(seed = 1): BenchmarkScenario[] {
  void seed;
  return [
    scenarioState(
      "spades", 0, 8, 2,
      { 2: [scenarioCard("hearts", 2), scenarioCard("spades", 14)] },
      { leaderId: 0, leadSuit: "hearts", plays: [{ playerId: 0, card: scenarioCard("hearts", 14) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-trick", "حماية لمّة الشريك الرابحة دون تجاوزها",
    ),
    scenarioState(
      "spades", 0, 9, 2,
      { 2: [scenarioCard("hearts", 14), scenarioCard("clubs", 3)] },
      { leaderId: 2, leadSuit: null, plays: [] },
      ["legal", "deliver-lead"],
      "deliver-lead-to-bidder", "تسليم القيادة إلى صاحب العقد بورقة جانبية قوية",
    ),
    scenarioState(
      "spades", 1, 9, 2,
      { 2: [scenarioCard("hearts", 14), scenarioCard("spades", 2)] },
      { leaderId: 1, leadSuit: "hearts", plays: [{ playerId: 1, card: scenarioCard("hearts", 12) }] },
      ["legal", "defensive-pressure"],
      "pressure-opponent-contract", "الضغط على عقد الخصم عند امتلاك ورقة رابحة",
    ),
    scenarioState(
      "spades", 0, 8, 2,
      { 2: [scenarioCard("spades", 10), scenarioCard("hearts", 14)] },
      { leaderId: 2, leadSuit: null, plays: [] },
      ["legal", "deliver-lead"],
      "side-suit-before-trump", "تفضيل اللون الجانبي عندما يحتاج الشريك للقيادة",
    ),
    scenarioState(
      "spades", 1, 8, 2,
      { 2: [scenarioCard("hearts", 5), scenarioCard("clubs", 9)] },
      { leaderId: 2, leadSuit: null, plays: [] },
      ["legal", "preserve-trump"],
      "preserve-resources", "الحفاظ على الموارد عند الدفاع دون حاجة فورية للطرنيب",
    ),
    scenarioState(
      "hearts", 0, 9, 2,
      { 2: [scenarioCard("diamonds", 2), scenarioCard("hearts", 14)] },
      { leaderId: 1, leadSuit: "diamonds", plays: [{ playerId: 1, card: scenarioCard("diamonds", 5) }, { playerId: 0, card: scenarioCard("diamonds", 13) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-diamonds", "حماية شريك مسيطر في الديناري مع وجود طرنيب أعلى",
    ),
    scenarioState(
      "diamonds", 0, 8, 2,
      { 2: [scenarioCard("clubs", 3), scenarioCard("diamonds", 14)] },
      { leaderId: 1, leadSuit: "clubs", plays: [{ playerId: 1, card: scenarioCard("clubs", 5) }, { playerId: 0, card: scenarioCard("clubs", 12) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-clubs", "عدم تجاوز شريك رابح في الكبة بطرنيب قوي",
    ),
    scenarioState(
      "clubs", 0, 10, 2,
      { 2: [scenarioCard("hearts", 4), scenarioCard("clubs", 13)] },
      { leaderId: 1, leadSuit: "hearts", plays: [{ playerId: 1, card: scenarioCard("hearts", 6) }, { playerId: 0, card: scenarioCard("hearts", 11) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-hearts", "حماية شريك رابح في الكبة مع ورقة جانبية منخفضة",
    ),
    scenarioState(
      "spades", 0, 9, 2,
      { 2: [scenarioCard("clubs", 2), scenarioCard("spades", 13)] },
      { leaderId: 1, leadSuit: "clubs", plays: [{ playerId: 1, card: scenarioCard("clubs", 7) }, { playerId: 0, card: scenarioCard("clubs", 14) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-high-lead", "حماية الآص الذي أخذه الشريك مع طرنيب بديل",
    ),
    scenarioState(
      "spades", 0, 8, 2,
      { 2: [scenarioCard("hearts", 2), scenarioCard("clubs", 3), scenarioCard("spades", 14)] },
      { leaderId: 1, leadSuit: "hearts", plays: [{ playerId: 1, card: scenarioCard("hearts", 4) }, { playerId: 0, card: scenarioCard("hearts", 14) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-multiple-safe", "اختيار ورقة آمنة من عدة بدائل أمام لمّة الشريك",
    ),
    scenarioState(
      "spades", 0, 9, 2,
      { 2: [scenarioCard("hearts", 3), scenarioCard("spades", 12)] },
      { leaderId: 1, leadSuit: "hearts", plays: [{ playerId: 1, card: scenarioCard("hearts", 8) }, { playerId: 0, card: scenarioCard("hearts", 13) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-king", "عدم استهلاك طرنيب متوسط فوق شايب الشريك",
    ),
    scenarioState(
      "clubs", 0, 8, 2,
      { 2: [scenarioCard("diamonds", 2), scenarioCard("clubs", 11)] },
      { leaderId: 1, leadSuit: "diamonds", plays: [{ playerId: 1, card: scenarioCard("diamonds", 9) }, { playerId: 0, card: scenarioCard("diamonds", 14) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-ace", "حماية الآص الجانبي للشريك مع الاحتفاظ بالطرنيب",
    ),
    scenarioState(
      "hearts", 0, 8, 2,
      { 2: [scenarioCard("clubs", 4), scenarioCard("hearts", 10)] },
      { leaderId: 1, leadSuit: "clubs", plays: [{ playerId: 1, card: scenarioCard("clubs", 6) }, { playerId: 0, card: scenarioCard("clubs", 12) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-queen", "حماية لمّة الشريك الرابحة مع طرنيب منخفض نسبيًا",
    ),
    scenarioState(
      "diamonds", 0, 10, 2,
      { 2: [scenarioCard("spades", 2), scenarioCard("diamonds", 9)] },
      { leaderId: 1, leadSuit: "spades", plays: [{ playerId: 1, card: scenarioCard("spades", 10) }, { playerId: 0, card: scenarioCard("spades", 14) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-spades", "حماية شريك رابح في البستوني دون قطع فوقه",
    ),
    scenarioState(
      "clubs", 0, 9, 2,
      { 2: [scenarioCard("hearts", 2), scenarioCard("clubs", 14)] },
      { leaderId: 1, leadSuit: "hearts", plays: [{ playerId: 1, card: scenarioCard("hearts", 3) }, { playerId: 0, card: scenarioCard("hearts", 10) }] },
      ["legal", "protect-partner", "preserve-trump"],
      "protect-partner-ten", "حماية ورقة الشريك المسيطرة من قطع غير ضروري",
    ),
    scenarioState(
      "hearts", 0, 9, 2,
      { 2: [scenarioCard("clubs", 14), scenarioCard("diamonds", 3)] },
      { leaderId: 2, leadSuit: null, plays: [] },
      ["legal", "deliver-lead"],
      "deliver-lead-ace-clubs", "تسليم القيادة بآص الكبة لصاحب العقد",
    ),
    scenarioState(
      "diamonds", 0, 8, 2,
      { 2: [scenarioCard("spades", 13), scenarioCard("hearts", 3)] },
      { leaderId: 2, leadSuit: null, plays: [] },
      ["legal", "deliver-lead"],
      "deliver-lead-king-spades", "قيادة لون جانبي قوي بدل فتح الطرنيب",
    ),
    scenarioState(
      "spades", 1, 10, 2,
      { 2: [scenarioCard("hearts", 14), scenarioCard("spades", 3)] },
      { leaderId: 1, leadSuit: "hearts", plays: [{ playerId: 1, card: scenarioCard("hearts", 12) }] },
      ["legal", "defensive-pressure"],
      "pressure-with-trump", "الضغط على عقد الخصم بآص جانبي وطرنيب منخفض",
    ),
    scenarioState(
      "diamonds", 1, 9, 2,
      { 2: [scenarioCard("clubs", 14), scenarioCard("diamonds", 2)] },
      { leaderId: 1, leadSuit: "clubs", plays: [{ playerId: 1, card: scenarioCard("clubs", 13) }] },
      ["legal", "defensive-pressure"],
      "pressure-with-ace", "إجبار عقد الخصم بآص اللون المقاد",
    ),
    scenarioState(
      "hearts", 1, 8, 2,
      { 2: [scenarioCard("clubs", 5), scenarioCard("spades", 8)] },
      { leaderId: 2, leadSuit: null, plays: [] },
      ["legal", "preserve-trump"],
      "defensive-side-lead", "الحفاظ على الطرنيب عند بدء الدفاع دون ضغط فوري",
    ),
  ];
}
