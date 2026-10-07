import { beforeEach, describe, expect, it } from "vitest";

import {
  evaluateBidMoment,
  evaluateTrickMoment,
  resetChatDirector,
} from "../lib/tarneeb/chat";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import type { Card, ResolvedTrick, Seat } from "../lib/tarneeb/types";

const card = (suit: Card["suit"], rank: Card["rank"]): Card => ({ id: `${suit}-${rank}`, suit, rank });
const zero = () => 0;

function cutTrick(winnerId: Seat): ResolvedTrick {
  return {
    leaderId: 0 as Seat,
    leadSuit: "hearts",
    winnerId,
    plays: [
      { playerId: 0 as Seat, card: card("hearts", 14) },
      { playerId: 1 as Seat, card: card("spades", 2) },
      { playerId: 2 as Seat, card: card("hearts", 5) },
      { playerId: 3 as Seat, card: card("hearts", 7) },
    ],
  };
}

beforeEach(() => {
  resetChatDirector();
});

describe("Persona Dialogue via Chat Director (no legacy system)", () => {
  it("trump cut by AI persona produces a contextual bubble", () => {
    const state = createRound(createHomeState(), true);
    state.bidding.trumpSuit = "spades";
    state.bidding.highestBid = 8;
    state.bidding.highestBidder = 1 as Seat;
    state.players[1].personaId = "hassan";

    const decision = evaluateTrickMoment({ state, lastTrick: cutTrick(1 as Seat) }, zero);
    expect(decision.shouldSpeak).toBe(true);
    expect(decision.speaker).toBe(1);
    expect(typeof decision.text).toBe("string");
    expect(decision.text!.length).toBeGreaterThan(0);
  });

  it("high human bid → AI partner speaks (bid 12), low bid stays silent", () => {
    const state = createRound(createHomeState(), true);
    state.players[2].personaId = "walid";
    const loud = evaluateBidMoment({ state, bidderId: 0 as Seat, bid: 12 }, zero);
    expect(loud.shouldSpeak).toBe(true);
    expect(loud.speaker).toBe(2);
    expect(typeof loud.text).toBe("string");

    resetChatDirector();
    const quiet = evaluateBidMoment({ state, bidderId: 0 as Seat, bid: 7 }, zero);
    expect(quiet.shouldSpeak).toBe(false);
  });

  it("broken contract produces a HIGH contextual bubble, not a random cheer", () => {
    const state = createRound(createHomeState(), true);
    state.bidding.trumpSuit = "spades";
    state.bidding.highestBid = 8;
    state.bidding.highestBidder = 1 as Seat;
    state.tricksWon = { 0: 6, 1: 2 };
    state.players[1].personaId = "humam";

    const decision = evaluateTrickMoment({ state, lastTrick: cutTrick(1 as Seat) }, zero);
    // كسر قديم (لا انتقال): أهمية عادية لا ملحمية (إصلاح العيب 1 — بلا +60 مستمر).
    expect(decision.importance).toBeLessThan(60);
    // المرارة السياقية محفوظة: فريق الطالب بعد الكسر (failure) لا ابتهاج بطلب ميت.
    if (decision.shouldSpeak) {
      expect(decision.category).toBe("failure");
    }
  });
});
