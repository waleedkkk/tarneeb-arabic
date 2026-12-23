import { beforeEach, describe, expect, it } from "vitest";

import {
  contractStanceOf,
  evaluateTrickMoment,
  linePassesStance,
  praiseReplyAllowed,
  primaryCategoryFor,
  resetChatDirector,
  selectDialogueLine,
} from "../lib/tarneeb/chat";
import type { ChatContext } from "../lib/tarneeb/chat-types";
import type { MatchState, ResolvedTrick, Seat } from "../lib/tarneeb/types";

const zero = () => 0;

function baseState(overrides: Partial<MatchState> = {}): MatchState {
  return {
    matchId: "m-stance",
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
      personaId: id === 3 ? "jihad" : "walid",
    })),
    bidding: {
      currentPlayer: 0 as Seat,
      highestBid: 9,
      highestBidder: 3 as Seat,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: "hearts",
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

function trickWonBy(winner: Seat): ResolvedTrick {
  return {
    leaderId: 0 as Seat,
    leadSuit: "hearts",
    plays: [0, 1, 2, 3].map((id) => ({
      playerId: id as Seat,
      card: { id: `h${id}`, suit: "hearts", rank: (id === winner ? 13 : id + 5) as 5 | 6 | 7 | 8 | 13 },
      playerName: `p${id}`,
    })),
    winnerId: winner,
  };
}

beforeEach(() => {
  resetChatDirector();
});

describe("موقف العقد contractStanceOf", () => {
  it("بلا طلب = null", () => {
    const state = baseState({ bidding: { ...baseState().bidding, highestBid: null, highestBidder: null } });
    expect(contractStanceOf(state)).toBeNull();
  });

  it("عقد حي: الطالب وفريقه والنتيجة", () => {
    const stance = contractStanceOf(baseState({ tricksWon: { 0: 2, 1: 3 } }));
    expect(stance).toEqual({ bidderSeat: 3, bidderTeam: 1, broken: false });
  });

  it("مكسور عندما يبلغ المدافع 14-الهدف", () => {
    const stance = contractStanceOf(baseState({ tricksWon: { 0: 5, 1: 5 } }));
    expect(stance?.broken).toBe(true);
  });

  it("مستحيل حسابيًا = مكسور (لا حيوية منفصلة)", () => {
    // طلب 10 والدفاع 4: الطالب أقصاه 9 < 10 — مكسور بالتعريف.
    const state = baseState({
      bidding: { ...baseState().bidding, highestBid: 10 },
      tricksWon: { 0: 4, 1: 6 },
    });
    expect(contractStanceOf(state)?.broken).toBe(true);
  });
});

describe("فلتر المنظور linePassesStance", () => {
  const alive = { bidderSeat: 3 as Seat, bidderTeam: 1 as 0 | 1, broken: false };
  const dead = { bidderSeat: 3 as Seat, bidderTeam: 1 as 0 | 1, broken: true };

  it("غير الموسوم صالح دائمًا", () => {
    expect(linePassesStance(null, 2, 0, undefined)).toBe(true);
    expect(linePassesStance(alive, 2, 0, undefined)).toBe(true);
  });

  it("موسوم بلا سياق = مستبعد (لا تخمين)", () => {
    expect(linePassesStance(null, 2, 0, "bidder-live")).toBe(false);
    expect(linePassesStance(alive, null, 0, "bidder-live")).toBe(false);
  });

  it("bidder-live: فريق الطالب والعقد حي فقط", () => {
    expect(linePassesStance(alive, 3, 0, "bidder-live")).toBe(true);
    expect(linePassesStance(alive, 1, 0, "bidder-live")).toBe(true);
    expect(linePassesStance(alive, 2, 0, "bidder-live")).toBe(false);
    expect(linePassesStance(dead, 3, 0, "bidder-live")).toBe(false);
  });

  it("bidder-target-live: المخاطَب هو صاحب الطلب الحي", () => {
    expect(linePassesStance(alive, 2, 3, "bidder-target-live")).toBe(true);
    expect(linePassesStance(alive, 2, 0, "bidder-target-live")).toBe(false);
    expect(linePassesStance(dead, 2, 3, "bidder-target-live")).toBe(false);
  });

  it("defender-broken: المدافع وعقد مكسور فقط", () => {
    expect(linePassesStance(dead, 2, 0, "defender-broken")).toBe(true);
    expect(linePassesStance(dead, 3, 0, "defender-broken")).toBe(false);
    expect(linePassesStance(alive, 2, 0, "defender-broken")).toBe(false);
  });
});

describe("اختيار السطر يحترم المنظور (بما فيها الاحتياطية)", () => {
  it("يستبعد طلبك بمكانه عندما المخاطَب ليس صاحب الطلب (R7#9)", () => {
    const stance = { bidderSeat: 3 as Seat, bidderTeam: 1 as 0 | 1, broken: false };
    const line = selectDialogueLine({
      personaId: "walid",
      category: "contract",
      mood: "happy",
      importance: 40,
      recentTexts: [],
      rng: zero,
      stanceCtx: { stance, speaker: 2, target: 0 },
    });
    expect(line).toBeNull();
  });

  it("يقبله عندما المخاطَب هو صاحب الطلب الحي (R5#7)", () => {
    const stance = { bidderSeat: 0 as Seat, bidderTeam: 0 as 0 | 1, broken: false };
    const line = selectDialogueLine({
      personaId: "walid",
      category: "contract",
      mood: "happy",
      importance: 40,
      recentTexts: [],
      rng: zero,
      stanceCtx: { stance, speaker: 2, target: 0 },
    });
    expect(line?.text).toBe("طلبك بمكانه 👏");
  });

  it("يستبعد طار طلبهم والعقد حي (R5#10)", () => {
    // المخاطَب ليس صاحب الطلب أيضًا حتى لا يغطي «طلبك بمكانه» على الاستبعاد.
    const stance = { bidderSeat: 0 as Seat, bidderTeam: 0 as 0 | 1, broken: false };
    const line = selectDialogueLine({
      personaId: "walid",
      category: "contract",
      mood: "happy",
      importance: 70,
      recentTexts: [],
      rng: zero,
      stanceCtx: { stance, speaker: 2, target: 1 },
    });
    expect(line).toBeNull();
  });

  it("يقبل طار طلبهم للمدافع عند الكسر", () => {
    const stance = { bidderSeat: 1 as Seat, bidderTeam: 1 as 0 | 1, broken: true };
    const line = selectDialogueLine({
      personaId: "walid",
      category: "contract",
      mood: "happy",
      importance: 70,
      recentTexts: [],
      rng: zero,
      stanceCtx: { stance, speaker: 2, target: 0 },
    });
    expect(line?.text).toBe("طار طلبهم!");
  });
});

describe("توجيه العقد المكسور حسب الفريق", () => {
  const ctx = (overrides: Partial<ChatContext> = {}): ChatContext =>
    ({
      roundEvent: "contract-broken",
      contract: { bidderTeam: 1, target: 9, bidderTricks: 5, defenderTricks: 5, broken: true, fulfilled: false },
      trick: { winnerSeat: 3, wasTrumpCut: false, wasUnexpectedCut: false, highCardCaptured: false, winnerIsHuman: false },
      ...overrides,
    }) as ChatContext;

  it("فريق الطالب: حسرة لا احتفال", () => {
    expect(primaryCategoryFor(ctx(), "winner", 3)).toBe("failure");
    expect(primaryCategoryFor(ctx(), "opponent", 1)).toBe("failure");
  });

  it("الفريق المدافع: احتفال مستحق", () => {
    expect(primaryCategoryFor(ctx(), "winner", 2)).toBe("success");
    expect(primaryCategoryFor(ctx(), "opponent", 0)).toBe("success");
  });

  it("غير المكسور كما كان: الفائز success", () => {
    const live = ctx({ roundEvent: "none" });
    expect(primaryCategoryFor(live, "winner", 3)).toBe("success");
  });
});

describe("لحظة كاملة: لا احتفال بعقد ميت (R7#10)", () => {
  it("فوز صاحب الطلب بعد الكسر = حسرة يا خسارة", () => {
    const tricks = Array.from({ length: 10 }, (_, i) => ({
      trickNumber: i + 1,
      winnerId: (i % 2 === 0 ? 3 : 2) as Seat,
      winnerName: `p${i % 2 === 0 ? 3 : 2}`,
      plays: [],
    }));
    const state = baseState({
      tricksWon: { 0: 5, 1: 5 },
      matchLog: { bids: [], tricks },
      lastTrick: trickWonBy(3),
    });
    const decision = evaluateTrickMoment({ state, lastTrick: trickWonBy(3) }, zero);
    expect(decision.shouldSpeak).toBe(true);
    expect(decision.category).toBe("failure");
    expect(decision.speaker).toBe(3);
    expect(decision.text).toBe("يا خسارة.");
  });

  it("فوز المدافع بعد الكسر = احتفال مشروع", () => {
    const tricks = Array.from({ length: 10 }, (_, i) => ({
      trickNumber: i + 1,
      winnerId: (i % 2 === 0 ? 2 : 3) as Seat,
      winnerName: `p${i % 2 === 0 ? 2 : 3}`,
      plays: [],
    }));
    const state = baseState({
      tricksWon: { 0: 5, 1: 5 },
      matchLog: { bids: [], tricks },
      lastTrick: trickWonBy(2),
    });
    const decision = evaluateTrickMoment({ state, lastTrick: trickWonBy(2) }, zero);
    expect(decision.shouldSpeak).toBe(true);
    expect(decision.category).toBe("contract");
    expect(decision.text).toBe("طار طلبهم!");
    expect(decision.speaker).toBe(2);
  });
});

describe("بوابة مديح الرد praiseReplyAllowed", () => {
  const withWinner = (winner: Seat) => baseState({ lastTrick: trickWonBy(winner) });

  it("مديح بعد فوز الخصم = ممنوع (R3#12)", () => {
    expect(praiseReplyAllowed(withWinner(3), 2, "partner")).toBe(false);
    expect(praiseReplyAllowed(withWinner(3), 2, "success")).toBe(false);
  });

  it("مديح بعد فوز الفريق = مسموح (R5#12)", () => {
    expect(praiseReplyAllowed(withWinner(0), 2, "partner")).toBe(true);
    expect(praiseReplyAllowed(withWinner(2), 2, "success")).toBe(true);
  });

  it("بلا لمّة (مزايدة) = مسموح لشريك الطالب", () => {
    const bidding = { ...baseState({ phase: "bidding" }), lastTrick: null };
    expect(praiseReplyAllowed(bidding, 1, "contract")).toBe(true);
  });

  it("خيط العقد: المديح لفريق الطالب الحي فقط", () => {
    const live = baseState({ tricksWon: { 0: 2, 1: 3 }, lastTrick: trickWonBy(3) });
    expect(praiseReplyAllowed(live, 1, "contract")).toBe(true);
    expect(praiseReplyAllowed(live, 2, "contract")).toBe(false);
    const dead = baseState({ tricksWon: { 0: 5, 1: 5 }, lastTrick: trickWonBy(3) });
    expect(praiseReplyAllowed(dead, 1, "contract")).toBe(false);
  });
});
