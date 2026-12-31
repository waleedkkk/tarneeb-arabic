import { beforeEach, describe, expect, it } from "vitest";
import { chooseAiCard } from "../lib/tarneeb/ai";
import { getAiAnalysisSnapshot, recordAiCardDecision, resetAiAnalysis } from "../lib/tarneeb/ai-analysis";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import type { Card, MatchState } from "../lib/tarneeb/types";

const card = (suit: Card["suit"], rank: Card["rank"]): Card => ({ id: `${suit}-${rank}`, suit, rank });

beforeEach(() => resetAiAnalysis());

describe("تحليل قرارات الذكاء", () => {
  it("يسجل سبب القرار والهدف دون حفظ أيدي اللاعبين", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = {
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "spades" },
      trick: { leaderId: 2, leadSuit: null, plays: [] },
      players: round.players.map((player) => player.id === 2
        ? { ...player, hand: [card("hearts", 14), card("clubs", 3)], handCount: 2 }
        : player),
    };
    chooseAiCard(state, 2, "متوازن", "متوازن", "walid");
    const snapshot = getAiAnalysisSnapshot();
    expect(snapshot.recordedDecisions).toBe(1);
    expect(snapshot.recent[0].action).toBe("play");
    expect(snapshot.recent[0].reasons.length).toBeGreaterThan(0);
    expect(snapshot.recent[0]).not.toHaveProperty("hand");
  });

  it("يحتسب حماية الشريك عند عدم تجاوز لمته الرابحة", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = {
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "spades" },
      trick: { leaderId: 0, leadSuit: "hearts", plays: [{ playerId: 0, card: card("hearts", 14) }] },
      players: round.players.map((player) => player.id === 2
        ? { ...player, hand: [card("hearts", 2)], handCount: 1 }
        : player),
    };
    chooseAiCard(state, 2, "متوازن", "متوازن", "walid");
    expect(getAiAnalysisSnapshot().cooperation.partnerProtected).toBe(1);
  });
});

/**
 * مؤشر اتباع إشارة الشريك (P2-2، المرحلة 4 من B-4).
 * اللاعب 2، شريكه 0، الطرنيب بستوني. سجل اللمم يبني إشارتين من تطفيش الشريك:
 * - لمّة 1: قاد 1 كبة 14، وطفّش الشريك 0 سباتي 3 (رتبة ≤ 4 → تجنّب سباتي).
 * - لمّة 2: قاد 1 كبة 13، وطفّش الشريك 0 ديناري 12 (رتبة ≥ 10 → تشجيع ديناري).
 */
function stateWithPartnerSignals(): MatchState {
  const round = createRound(createHomeState(), true);
  return {
    ...round,
    phase: "playing",
    bidding: { ...round.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "spades" },
    trick: { leaderId: 2, leadSuit: null, plays: [] },
    players: round.players.map((player) => player.id === 2
      ? { ...player, hand: [card("hearts", 2), card("spades", 5)], handCount: 2 }
      : player),
    matchLog: {
      bids: [],
      tricks: [
        {
          trickNumber: 1, winnerId: 1, winnerName: "P1",
          plays: [
            { playerId: 1, card: card("hearts", 14), playerName: "P1" },
            { playerId: 0, card: card("clubs", 3), playerName: "P0" },
          ],
        },
        {
          trickNumber: 2, winnerId: 1, winnerName: "P1",
          plays: [
            { playerId: 1, card: card("hearts", 13), playerName: "P1" },
            { playerId: 0, card: card("diamonds", 12), playerName: "P0" },
          ],
        },
      ],
    },
  };
}

describe("مؤشر اتباع إشارة الشريك", () => {
  it("اللعب في نوع مُتجنَّب لا يُحتسب اتباعاً، ولا احتراماً للتجنّب", () => {
    const state = stateWithPartnerSignals();
    const trace = recordAiCardDecision(state, 2, card("clubs", 3));
    expect(trace.cooperation.partnerSignalFollowed).toBe(false);
    expect(trace.cooperation.partnerAvoidRespected).toBe(false);
    // التناقض الذاتي القديم محلول: السبب يحذّر والتقييم لم يعد يدّعي الاتباع.
    expect(trace.reasons.some((reason) => reason.code === "avoid-partner-warning")).toBe(true);
  });

  it("اللعب في نوع مشجَّع يُحتسب اتباعاً، ويحترم التجنّب القائم على نوع آخر", () => {
    const state = stateWithPartnerSignals();
    const trace = recordAiCardDecision(state, 2, card("diamonds", 12));
    expect(trace.cooperation.partnerSignalFollowed).toBe(true);
    expect(trace.cooperation.partnerAvoidRespected).toBe(true);
  });

  it("اللعب في نوع محايد مع وجود تجنّب على نوع آخر يحترم التجنّب دون اتباع", () => {
    const state = stateWithPartnerSignals();
    const trace = recordAiCardDecision(state, 2, card("hearts", 2));
    expect(trace.cooperation.partnerSignalFollowed).toBe(false);
    expect(trace.cooperation.partnerAvoidRespected).toBe(true);
  });

  it("بلا أي إشارة يكون الاتباع واحترام التجنّب كلاهما false", () => {
    const round = createRound(createHomeState(), true);
    const state: MatchState = {
      ...round,
      phase: "playing",
      bidding: { ...round.bidding, highestBidder: 0, highestBid: 8, trumpSuit: "spades" },
      trick: { leaderId: 2, leadSuit: null, plays: [] },
      matchLog: { bids: [], tricks: [] },
    };
    const trace = recordAiCardDecision(state, 2, card("hearts", 2));
    expect(trace.cooperation.partnerSignalFollowed).toBe(false);
    expect(trace.cooperation.partnerAvoidRespected).toBe(false);
  });

  it("يتراكم المؤشران في اللقطة: اتباع واحد واحترام تجنّب مرتين من ثلاثة قرارات", () => {
    const state = stateWithPartnerSignals();
    recordAiCardDecision(state, 2, card("clubs", 3));
    recordAiCardDecision(state, 2, card("diamonds", 12));
    recordAiCardDecision(state, 2, card("hearts", 2));
    const snapshot = getAiAnalysisSnapshot();
    expect(snapshot.recordedDecisions).toBe(3);
    expect(snapshot.cooperation.partnerSignalFollowed).toBe(1);
    expect(snapshot.cooperation.partnerAvoidRespected).toBe(2);
  });
});
