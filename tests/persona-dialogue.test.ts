import { describe, expect, it } from "vitest";
import { getTrickComment, getBiddingComment } from "../lib/tarneeb/persona-dialogue";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import type { Card, ResolvedTrick } from "../lib/tarneeb/types";

const card = (suit: Card["suit"], rank: Card["rank"]): Card => ({ id: `${suit}-${rank}`, suit, rank });

describe("Persona Dialogue Engine", () => {
  it("generates a reaction when a trick is trumped by an AI persona", () => {
    const state = createRound(createHomeState(), true);
    state.bidding.trumpSuit = "spades";
    state.bidding.highestBid = 8;
    state.bidding.highestBidder = 1;

    const trumpTrick: ResolvedTrick = {
      leaderId: 0,
      leadSuit: "hearts",
      winnerId: 1, // AI opponent
      plays: [
        { playerId: 0, card: card("hearts", 14) },
        { playerId: 1, card: card("spades", 2) }, // cut with trump
        { playerId: 2, card: card("hearts", 5) },
        { playerId: 3, card: card("hearts", 7) },
      ],
    };

    const reaction = getTrickComment(state, trumpTrick);
    expect(reaction).not.toBeNull();
    expect(reaction?.playerId).toBe(1);
    expect(typeof reaction?.text).toBe("string");
    expect(reaction!.text.length).toBeGreaterThan(0);
  });

  it("generates a reaction for high bids in bidding phase", () => {
    const state = createRound(createHomeState(), true);
    // When human player (0) bids 9
    const reaction = getBiddingComment(0, 9, state);
    expect(reaction).not.toBeNull();
    // Partner (2) should cheer
    expect(reaction?.playerId).toBe(2);
    expect(typeof reaction?.text).toBe("string");
    expect(reaction!.text.length).toBeGreaterThan(0);
  });

  it("returns null for low bids", () => {
    const state = createRound(createHomeState(), true);
    const reaction = getBiddingComment(0, 7, state);
    expect(reaction).toBeNull();
  });

  it("produces realistic losing reactions when the team contract is broken", () => {
    const state = createRound(createHomeState(), true);
    state.bidding.trumpSuit = "spades";
    state.bidding.highestBid = 8;
    state.bidding.highestBidder = 1; // Team 1 is bidder
    // Defending team (0) won 6 tricks -> 13 - 6 = 7 < 8, so Team 1 contract is already broken
    state.tricksWon = { 0: 6, 1: 2 };

    const trumpTrick: ResolvedTrick = {
      leaderId: 0,
      leadSuit: "hearts",
      winnerId: 1, // AI opponent whose contract is broken
      plays: [
        { playerId: 0, card: card("hearts", 14) },
        { playerId: 1, card: card("spades", 2) },
        { playerId: 2, card: card("hearts", 5) },
        { playerId: 3, card: card("hearts", 7) },
      ],
    };

    // The reaction should not be an enthusiastic celebration like "الساحة لنا اليوم!"
    // Instead it should be a losing reaction
    const reaction = getTrickComment(state, trumpTrick);
    if (reaction) {
      expect(reaction.emoji).toBe("💔");
      expect(reaction.text).not.toContain("الساحة لنا");
      expect(reaction.text).not.toContain("هجوم كاسح");
    }
  });
});
