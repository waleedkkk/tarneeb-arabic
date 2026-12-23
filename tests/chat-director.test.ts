import { beforeEach, describe, expect, it } from "vitest";

import {
  buildTrickContext,
  calculateImportance,
  CHAT_TUNING,
  commitSpokenLine,
  evaluateBidMoment,
  evaluateTrickMoment,
  levelForImportance,
  pickMoodFor,
  resetChatDirector,
  selectDialogueLine,
} from "../lib/tarneeb/chat";
import { getPersonalityProfile, speechThresholdFor } from "../lib/tarneeb/persona-dialogue";
import type { MatchState, Rank, ResolvedTrick, Seat, Suit } from "../lib/tarneeb/types";

const zero = () => 0;

function card(id: string, suit: Suit, rank: Rank) {
  return { id, suit, rank };
}

function trickEntry(n: number, winner: Seat) {
  return {
    trickNumber: n,
    winnerId: winner,
    winnerName: `p${winner}`,
    plays: [
      { playerId: 1 as Seat, card: card(`c${n}a`, "spades", 5), playerName: "p1" },
      { playerId: winner, card: card(`c${n}b`, "spades", 9), playerName: `p${winner}` },
    ],
  };
}

function baseState(overrides: Partial<MatchState> = {}): MatchState {
  const personas = ["humam", "hassan", "walid", "jihad"];
  return {
    matchId: "m1",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round: 1,
    players: [0, 1, 2, 3].map((id) => ({
      id: id as Seat,
      name: `p${id}`,
      seat: id as Seat,
      team: (id % 2) as 0 | 1,
      hand: [],
      handCount: 0,
      isHuman: false,
      personaId: personas[id],
    })),
    bidding: {
      currentPlayer: 0 as Seat,
      highestBid: null,
      highestBidder: null,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: null,
    },
    trick: { leaderId: 0 as Seat, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 0, 1: 0 },
    scores: { 0: 0, 1: 0 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 1,
    roundSummary: null,
    matchLog: { bids: [], tricks: [] },
    ...overrides,
  };
}

function lastTrick(winner: Seat, plays: ResolvedTrick["plays"], leadSuit: ResolvedTrick["leadSuit"]): ResolvedTrick {
  return { leaderId: 1 as Seat, leadSuit, plays, winnerId: winner };
}

beforeEach(() => {
  resetChatDirector();
});

describe("الصمت سلوك طبيعي", () => {
  it("لمّة عادية مبكرة لا تنتج فقاعة عادة", () => {
    const state = baseState({
      matchLog: { bids: [], tricks: [trickEntry(1, 1 as Seat), trickEntry(2, 3 as Seat)] },
    });
    const trick = lastTrick(1 as Seat, [
      { playerId: 1 as Seat, card: card("a", "spades", 5) },
      { playerId: 2 as Seat, card: card("b", "spades", 7) },
    ], "spades");
    for (const seed of [0.05, 0.5, 0.95]) {
      const decision = evaluateTrickMoment({ state, lastTrick: trick }, () => seed);
      expect(decision.shouldSpeak).toBe(false);
      expect(decision.level).toBe("LOW");
    }
  });
});

describe("الأهمية والسياق", () => {
  it("لمّة الفوز بالجولة أهم من العادية", () => {
    const low = {
      trickNumber: 2, totalTricksWon: 1, tricksRemaining: 11,
      scores: { team0: 0, team1: 0 }, contract: null,
      trick: { winnerSeat: 1 as Seat, wasTrumpCut: false, wasUnexpectedCut: false, highCardCaptured: false, winnerIsHuman: false },
      gamePhase: "early" as const,
      relationship: { speaker: 1, isPartnerOfWinner: false, isOpponentOfWinner: false },
      roundEvent: "none" as const,
    };
    const high = {
      ...low,
      trickNumber: 13,
      trick: { ...low.trick, wasTrumpCut: true, wasUnexpectedCut: true, highCardCaptured: true },
      gamePhase: "decisive" as const,
    };
    expect(calculateImportance(high)).toBeGreaterThan(calculateImportance(low));
  });

  it("نفس اللطشة بأهمية مختلفة حسب العقد", () => {
    const base = {
      trickNumber: 8, totalTricksWon: 4, tricksRemaining: 5,
      scores: { team0: 0, team1: 0 },
      trick: { winnerSeat: 1 as Seat, wasTrumpCut: false, wasUnexpectedCut: false, highCardCaptured: false, winnerIsHuman: false },
      gamePhase: "mid" as const,
      relationship: { speaker: 1, isPartnerOfWinner: false, isOpponentOfWinner: false },
      roundEvent: "none" as const,
    };
    const calm = calculateImportance({ ...base, contract: null });
    const pressure = calculateImportance({
      ...base,
      contract: { bidderTeam: 1 as 0 | 1, target: 9, bidderTricks: 4, defenderTricks: 4, broken: false, fulfilled: false },
      roundEvent: "none" as const,
    });
    expect(pressure).toBeGreaterThan(calm);
  });

  it("كسر العقد أهمية عالية", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 9, highestBidder: 1 as Seat,
        activeSeats: { 0: false, 1: true, 2: false, 3: false },
        bids: [], trumpSuit: "hearts",
      },
      tricksWon: { 0: 5, 1: 0 },
      matchLog: { bids: [], tricks: Array.from({ length: 8 }, (_, i) => trickEntry(i + 1, 0 as Seat)) },
    });
    const trick = lastTrick(0 as Seat, [
      { playerId: 2 as Seat, card: card("a", "clubs", 7) },
      { playerId: 0 as Seat, card: card("b", "clubs", 12) },
    ], "clubs");
    const ctx = buildTrickContext(state, trick);
    expect(calculateImportance(ctx)).toBeGreaterThanOrEqual(70);
    const decision = evaluateTrickMoment({ state, lastTrick: trick }, zero);
    expect(decision.shouldSpeak).toBe(true);
    // لحظة كسر العقد الانتقالية: المدافع ينطق سطر الكسر (defender-broken) لا ابتهاج الطالب.
    expect(decision.category).toBe("contract");
    expect(decision.text).toBe("انكسر! 🔥");
  });
});

describe("التبريد والتجاوز الملحمي", () => {
  it("الكلام العادي يُكبت بعد فقاعة مباشرة", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 9, highestBidder: 1 as Seat,
        activeSeats: { 0: false, 1: true, 2: false, 3: false },
        bids: [], trumpSuit: "hearts",
      },
      tricksWon: { 0: 5, 1: 0 },
      matchLog: { bids: [], tricks: Array.from({ length: 8 }, (_, i) => trickEntry(i + 1, 0 as Seat)) },
    });
    const trick = lastTrick(0 as Seat, [
      { playerId: 2 as Seat, card: card("a", "clubs", 7) },
      { playerId: 0 as Seat, card: card("b", "clubs", 12) },
    ], "clubs");
    const first = evaluateTrickMoment({ state, lastTrick: trick }, zero);
    expect(first.shouldSpeak).toBe(true);
    commitSpokenLine(first.speaker!, first.category!, first.text!, state.round);
    const second = evaluateTrickMoment({ state, lastTrick: trick }, zero);
    expect(second.shouldSpeak).toBe(false);
  });

  it("الحدث الملحمي يتجاوز تبريد الطاولة", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 9, highestBidder: 1 as Seat,
        activeSeats: { 0: false, 1: true, 2: false, 3: false },
        bids: [], trumpSuit: "hearts",
      },
      tricksWon: { 0: 5, 1: 0 },
      matchLog: { bids: [], tricks: Array.from({ length: 12 }, (_, i) => trickEntry(i + 1, 0 as Seat)) },
    });
    const warmup = lastTrick(0 as Seat, [
      { playerId: 2 as Seat, card: card("a", "clubs", 7) },
      { playerId: 0 as Seat, card: card("b", "clubs", 12) },
    ], "clubs");
    expect(evaluateTrickMoment({ state, lastTrick: warmup }, zero).shouldSpeak).toBe(true);
    // قطع مفاجئ بكسر عقد في لمّة متأخرة: 20+25+15+40 = 100 (ملحمي)
    const epic = lastTrick(2 as Seat, [
      { playerId: 1 as Seat, card: card("a", "spades", 14) },
      { playerId: 2 as Seat, card: card("b", "hearts", 9) },
    ], "spades");
    const decision = evaluateTrickMoment({ state, lastTrick: epic }, zero);
    expect(decision.importance).toBeGreaterThanOrEqual(CHAT_TUNING.epicImportance);
    expect(decision.level).toBe("EPIC");
    expect(decision.shouldSpeak).toBe(true);
  });
});

describe("منع التكرار", () => {
  it("نفس السطر لا يتكرر فورًا", () => {
    const stance = { stance: { bidderSeat: 1 as Seat, bidderTeam: 1 as 0 | 1, broken: true }, speaker: 2, target: 0 };
    const first = selectDialogueLine({
      personaId: "humam", category: "contract", mood: "excited",
      importance: 85, recentTexts: [], rng: zero, stanceCtx: stance,
    });
    expect(first).not.toBeNull();
    expect(first!.text).toContain("انكسر");
    const second = selectDialogueLine({
      personaId: "humam", category: "contract", mood: "excited",
      importance: 85, recentTexts: [first!.text], rng: zero, stanceCtx: stance,
    });
    expect(second).not.toBeNull();
    expect(second!.text).not.toBe(first!.text);
    // الاستنفاد = صمت (لا تكرار ولا سطر بمنظور/أهمية خاطئة) — إصلاح العيب 4.
    const third = selectDialogueLine({
      personaId: "humam", category: "contract", mood: "excited",
      importance: 85, recentTexts: [first!.text, second!.text], rng: zero, stanceCtx: stance,
    });
    expect(third).toBeNull();
  });
});

describe("الشخصية قبل الجملة", () => {
  it("المشاكس عتبته أدنى من الجاد ويميل للمشاكسة", () => {
    const humam = getPersonalityProfile("humam");
    const layaan = getPersonalityProfile("layaan");
    expect(speechThresholdFor(humam)).toBeLessThan(speechThresholdFor(layaan));
    expect(humam.preferredCategories).toContain("teasing");
    expect(layaan.preferredCategories).not.toContain("teasing");
    expect(pickMoodFor(humam, "success", 60)).toBe("happy");
    expect(pickMoodFor(layaan, "success", 60)).toBe("calm");
    expect(pickMoodFor(humam, "teasing", 50)).toBe("teasing");
  });
});

describe("تنوع المتكلمين", () => {
  it("لا يهيمن بوت واحد على الطاولة", () => {
    const personas = ["hassan", "walid", "jihad", "hassan"] as const;
    const winners: Seat[] = [1, 2, 3, 1, 2, 3, 1, 2];
    const speakers: number[] = [];
    winners.forEach((winner, i) => {
      const trickNumber = 10 + (i % 2);
      const state = baseState({
        bidding: {
          currentPlayer: 0 as Seat,
          highestBid: null,
          highestBidder: null,
          activeSeats: { 0: true, 1: true, 2: true, 3: true },
          bids: [],
          trumpSuit: "hearts",
        },
        matchLog: { bids: [], tricks: Array.from({ length: trickNumber }, (_, k) => trickEntry(k + 1, winner)) },
      });
      state.players[1].personaId = personas[0];
      state.players[2].personaId = personas[1];
      state.players[3].personaId = personas[2];
      const rank = i % 2 === 0 ? 9 : 13;
      const trick = lastTrick(winner, [
        { playerId: 0 as Seat, card: card("a", "spades", 5) },
        { playerId: winner, card: card("b", "hearts", rank) },
      ], "spades");
      const decision = evaluateTrickMoment({ state, lastTrick: trick }, zero);
      if (decision.shouldSpeak && decision.speaker !== null && decision.category !== null && decision.text) {
        speakers.push(decision.speaker);
        commitSpokenLine(decision.speaker, decision.category, decision.text, state.round);
      }
    });
    expect(speakers.length).toBeGreaterThan(0);
    expect(speakers.length).toBeLessThan(winners.length);
    expect(new Set(speakers).size).toBeGreaterThanOrEqual(2);
    for (let i = 2; i < speakers.length; i++) {
      expect(speakers[i] === speakers[i - 1] && speakers[i - 1] === speakers[i - 2]).toBe(false);
    }
  });
});

describe("لحظات المزايدة", () => {
  it("طلب 12 يعلّق عليه الشريك وطلب 7 يمر بصمت", () => {
    const state = baseState();
    const loud = evaluateBidMoment({ state, bidderId: 1 as Seat, bid: 12 }, zero);
    expect(loud.shouldSpeak).toBe(true);
    expect(loud.category).toBe("contract");
    expect(loud.speaker).toBe(3);
    const quiet = evaluateBidMoment({ state, bidderId: 1 as Seat, bid: 7 }, zero);
    expect(quiet.shouldSpeak).toBe(false);
  });
});

describe("مستويات الأهمية", () => {
  it("LOW/NORMAL/HIGH/EPIC بحدود ثابتة", () => {
    expect(levelForImportance(10)).toBe("LOW");
    expect(levelForImportance(40)).toBe("NORMAL");
    expect(levelForImportance(70)).toBe("HIGH");
    expect(levelForImportance(95)).toBe("EPIC");
  });
});
