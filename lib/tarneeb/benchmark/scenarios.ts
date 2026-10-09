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

/** مجموعة صغيرة ثابتة؛ لا تحتوي على أيدي مخفية في التقرير، بل حالات اختبار محلية فقط. */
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
  ];
}
