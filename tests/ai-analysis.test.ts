import { beforeEach, describe, expect, it } from "vitest";
import { chooseAiCard } from "../lib/tarneeb/ai";
import { getAiAnalysisSnapshot, resetAiAnalysis } from "../lib/tarneeb/ai-analysis";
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
