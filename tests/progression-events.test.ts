import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { createHomeState } from "../lib/tarneeb/engine";
import { stateForViewer } from "../lib/tarneeb/local-room-utils";
import {
  createMatchId,
  matchEventFromState,
  roundEventFromState,
} from "../lib/tarneeb/progression/events";
import type { MatchState } from "../lib/tarneeb/types";

function makeCompletedRoundState(overrides: Partial<MatchState> = {}): MatchState {
  const base = createHomeState({ matchId: "match-1", targetScore: 31 });
  return {
    ...base,
    matchMode: "solo",
    phase: "roundResult",
    status: "roundResult",
    round: 1,
    scores: { 0: 8, 1: 0 },
    players: [
      { id: 0, seat: 0, name: "أنت", team: 0, hand: [], handCount: 0, isHuman: true },
      { id: 1, seat: 1, name: "خصم 1", team: 1, hand: [], handCount: 0, isHuman: false },
      { id: 2, seat: 2, name: "شريك", team: 0, hand: [], handCount: 0, isHuman: false },
      { id: 3, seat: 3, name: "خصم 2", team: 1, hand: [], handCount: 0, isHuman: false },
    ],
    bidding: {
      currentPlayer: 0,
      highestBid: 8,
      highestBidder: 0,
      trumpSuit: "hearts",
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
    },
    roundSummary: {
      bidderTeam: 0,
      bid: 8,
      madeContract: true,
      roundTricks: { 0: 8, 1: 5 },
      scoreChange: { 0: 8, 1: 0 },
    },
    ...overrides,
  };
}

describe("progression event adapters", () => {
  it("builds solo RoundEvent from roundResult state", () => {
    const state = makeCompletedRoundState();
    const event = roundEventFromState(state, { key: "k1", aiLevel: "خبير", at: 1234 });
    expect(event).toEqual({
      key: "k1",
      bid: 8,
      bidderTeam: 0,
      madeContract: true,
      tricksTeam0: 8,
      trump: "hearts",
      mode: "solo",
      aiLevel: "خبير",
      at: 1234,
    });
  });

  it("classifies localRoom as room only when another seat is human", () => {
    const withHuman = makeCompletedRoundState({
      matchMode: "localRoom",
      players: [
        { id: 0, seat: 0, name: "أنت", team: 0, hand: [], handCount: 0, isHuman: true },
        { id: 1, seat: 1, name: "خصم 1", team: 1, hand: [], handCount: 0, isHuman: false },
        { id: 2, seat: 2, name: "شريك بشري", team: 0, hand: [], handCount: 0, isHuman: true },
        { id: 3, seat: 3, name: "خصم 2", team: 1, hand: [], handCount: 0, isHuman: false },
      ],
    });
    expect(roundEventFromState(withHuman, { key: "r1", aiLevel: "خبير", at: 100 })).toMatchObject({
      mode: "room",
      aiLevel: null,
    });

    const botsOnly = makeCompletedRoundState({ matchMode: "localRoom" });
    expect(roundEventFromState(botsOnly, { key: "r2", aiLevel: "متوازن", at: 100 })).toMatchObject({
      mode: "solo",
      aiLevel: "متوازن",
    });
  });

  it("reads rotated client view correctly via stateForViewer", () => {
    const hostState = makeCompletedRoundState({
      matchMode: "localRoom",
      players: [
        { id: 0, seat: 0, name: "مضيف", team: 0, hand: [], handCount: 0, isHuman: true },
        { id: 1, seat: 1, name: "عميل", team: 1, hand: [], handCount: 0, isHuman: true },
        { id: 2, seat: 2, name: "بوت", team: 0, hand: [], handCount: 0, isHuman: false },
        { id: 3, seat: 3, name: "بوت", team: 1, hand: [], handCount: 0, isHuman: false },
      ],
      bidding: {
        currentPlayer: 1,
        highestBid: 9,
        highestBidder: 1,
        trumpSuit: "spades",
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
      },
      roundSummary: {
        bidderTeam: 1,
        bid: 9,
        madeContract: true,
        roundTricks: { 0: 4, 1: 9 },
        scoreChange: { 0: 0, 1: 9 },
      },
    });
    const clientView = stateForViewer(hostState, 1);
    const event = roundEventFromState(clientView, { key: "c1", aiLevel: "مبتدئ", at: 200 });
    expect(event).toMatchObject({
      bidderTeam: 0,
      madeContract: true,
      tricksTeam0: 9,
      bid: 9,
      trump: "spades",
      mode: "room",
      aiLevel: null,
    });
  });

  it("builds MatchEvent only when status is completed", () => {
    const roundOnly = makeCompletedRoundState({ status: "roundResult", scores: { 0: 31, 1: 20 } });
    expect(matchEventFromState(roundOnly, { aiLevel: "متوازن", at: 500 })).toBeNull();

    const won = makeCompletedRoundState({ status: "completed", scores: { 0: 31, 1: 20 } });
    expect(matchEventFromState(won, { aiLevel: "متوازن", at: 500 })).toEqual({
      matchId: "match-1",
      won: true,
      mode: "solo",
      aiLevel: "متوازن",
      at: 500,
    });

    const lost = makeCompletedRoundState({ status: "completed", scores: { 0: 20, 1: 31 } });
    expect(matchEventFromState(lost, { aiLevel: "خبير", at: 500 })).toEqual({
      matchId: "match-1",
      won: false,
      mode: "solo",
      aiLevel: "خبير",
      at: 500,
    });
  });

  it("returns null when trumpSuit, highestBidder, or roundSummary is missing", () => {
    const noTrump = makeCompletedRoundState({
      bidding: {
        currentPlayer: 0,
        highestBid: 8,
        highestBidder: 0,
        trumpSuit: null,
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
      },
    });
    expect(roundEventFromState(noTrump, { key: "k", aiLevel: "مبتدئ", at: 1 })).toBeNull();
    expect(roundEventFromState(makeCompletedRoundState({ roundSummary: null }), { key: "k", aiLevel: "مبتدئ", at: 1 })).toBeNull();
    const noBidder = makeCompletedRoundState({
      bidding: {
        currentPlayer: 0,
        highestBid: 8,
        highestBidder: null,
        trumpSuit: "clubs",
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
      },
    });
    expect(roundEventFromState(noBidder, { key: "k", aiLevel: "مبتدئ", at: 1 })).toBeNull();
  });

  it("generates unique non-default matchIds and wires them into START_MATCH and START_NETWORK_MATCH", () => {
    const id1 = createMatchId();
    const id2 = createMatchId();
    expect(id1).not.toBe("match-home");
    expect(id2).not.toBe("match-home");
    expect(id1).not.toBe(id2);

    const gameContext = readFileSync(join(process.cwd(), "lib/tarneeb/game-context.tsx"), "utf8");
    expect(gameContext).toMatch(/case "START_MATCH":[\s\S]*?createHomeState\(\{[\s\S]*?matchId:\s*createMatchId\(\)/);
    expect(gameContext).toMatch(/case "START_NETWORK_MATCH":[\s\S]*?createHomeState\(\{[\s\S]*?matchId:\s*createMatchId\(\)/);
  });
});
