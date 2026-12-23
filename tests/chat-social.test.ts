import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it } from "vitest";

import {
  banterReasonScore,
  commitSpokenLine,
  deriveReplyIntents,
  evaluateEmojiMoment,
  evaluateTrickMoment,
  isCallbackActive,
  registerSpokenTurn,
  resetChatDirector,
  scheduleBanterReply,
  selectDialogueLine,
} from "../lib/tarneeb/chat";
import { getPersonalityProfile } from "../lib/tarneeb/persona-dialogue";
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
      name: id === 0 ? "كريم" : `p${id}`,
      seat: id as Seat,
      team: (id % 2) as 0 | 1,
      hand: [],
      handCount: 0,
      isHuman: id === 0,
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

/** طاولة خاسرة متأخرة: شريك البشري ثرثار يرد على الإيموجي. */
function losingLateState(): MatchState {
  const state = baseState({
    bidding: {
      currentPlayer: 0 as Seat, highestBid: 7, highestBidder: 1 as Seat,
      activeSeats: { 0: true, 1: false, 2: true, 3: false }, bids: [], trumpSuit: "hearts",
    },
    tricksWon: { 0: 0, 1: 7 },
    matchLog: { bids: [], tricks: Array.from({ length: 10 }, (_, k) => trickEntry(k + 1, 1 as Seat)) },
    lastTrick: lastTrick(1 as Seat, [
      { playerId: 1 as Seat, card: card("z1", "spades", 5) },
      { playerId: 3 as Seat, card: card("z2", "spades", 9) },
    ], "spades"),
  });
  state.players[2].personaId = "humam";
  return state;
}

beforeEach(() => {
  resetChatDirector();
});

describe("البشري مشارك: Bot → Human → Bot", () => {
  it("خيط يستهدف البشري يفتح، وبوت ثانٍ يلتقطه بسبب وجيه", () => {
    const state = baseState();
    registerSpokenTurn(2, "success", 0, "PRAISE", 45, state);
    const reply = scheduleBanterReply({ state }, zero);
    expect(reply).not.toBeNull();
    expect(reply!.speaker).not.toBe(0);
    expect(reply!.speaker).toBe(1);
    expect(reply!.target).toBe(2);
    expect(reply!.text).toBe("كفو، كمّل هيك 😂");
  });

  it("تدفق كامل: بوت يخاطب البشري، إيموجي بشري، بوت ثانٍ يرد", () => {
    const state = losingLateState();
    // 1) افتتاحية تستهدف البشري.
    registerSpokenTurn(2, "success", 0, "PRAISE", 45, state);
    // 2) البشري يرد بإيموجي — المستجيب يخاطبه باسمه.
    const emoji = evaluateEmojiMoment({ state, emoji: "😂", senderId: 0 as Seat, humanName: "كريم" }, zero);
    expect(emoji.shouldSpeak).toBe(true);
    expect(emoji.target).toBe(0);
    expect(emoji.text).toContain("كريم");
    // 3) الطاولة توثق وتفتح خيطًا جديدًا (كما في emitBotBubble).
    commitSpokenLine(emoji.speaker!, emoji.category!, emoji.text!, state.round);
    registerSpokenTurn(emoji.speaker!, emoji.category!, 0, emoji.intent, emoji.importance, state);
    // 4) بوت ثالث (غير بشري) يلتقط الخيط بسبب وجيه.
    const follow = scheduleBanterReply({ state }, zero);
    expect(follow).not.toBeNull();
    expect(follow!.speaker).not.toBe(0);
    expect(follow!.speaker).not.toBe(emoji.speaker);
    expect(follow!.text).toBe("هههه، قوية 😂");
  });

  it("الهادئ غير المعني يبقى خارجًا (انتقائية حقيقية)", () => {
    const state = baseState();
    state.players[1].personaId = "layaan";
    registerSpokenTurn(2, "success", 0, "PRAISE", 45, state);
    const reply = scheduleBanterReply({ state }, zero);
    // ليان الهادئ بلا سبب (0.6) يتخطى؛ جهاد المشاكس (2.9) يرد.
    expect(reply).not.toBeNull();
    expect(reply!.speaker).toBe(3);
  });
});

describe("العلاقة تغيّر المسار", () => {
  it("نفس الفشل: الشريك يشجع والخصم يدافع بجدية", () => {
    const walid = getPersonalityProfile("walid");
    const mate = deriveReplyIntents("failure", walid, { teasing: 2, seriousness: 6, sameTeam: true });
    expect(mate[0]).toBe("ENCOURAGE");
    const foe = deriveReplyIntents("failure", walid, { teasing: 2, seriousness: 6, sameTeam: false });
    expect(foe[0]).toBe("DEFEND");
  });

  it("تشجيع الشريك الخاسر: وليد يواسي بعد خسارة الفريق", () => {
    const state = baseState();
    state.players[1].personaId = "hassan";
    state.players[3].personaId = "walid";
    // افتتاحية فشل (الفئة تصل من سياق خسارة؛ التسجيل مباشر كالطاولة).
    registerSpokenTurn(1, "failure", 3, "REMARK", 43, state);
    const reply = scheduleBanterReply({ state }, zero);
    expect(reply).not.toBeNull();
    expect(reply!.speaker).toBe(3);
    expect(reply!.text).toBe("ولا يهمك، بنعوضها.");
  });
});

describe("الندرة والعمق", () => {
  it("الاحتمال العالي يرفض الرد (السلاسل الطويلة نادرة)", () => {
    const state = baseState();
    registerSpokenTurn(2, "success", 0, "PRAISE", 45, state);
    expect(scheduleBanterReply({ state }, () => 0.99)).toBeNull();
  });

  it("فقاعة لعب بعد الافتتاحية تمنع جدولة رد جديد (تجميع)", () => {
    const state = baseState();
    registerSpokenTurn(2, "success", 0, "PRAISE", 45, state);
    commitSpokenLine(1, "trump", "نص لعبة متأخر");
    expect(scheduleBanterReply({ state }, zero)).toBeNull();
  });
});

describe("الجولة والمباراة", () => {
  it("تغير الجولة يغلق الخيط ويلغي التذاكر", () => {
    const state = baseState();
    registerSpokenTurn(2, "success", 0, "PRAISE", 45, state);
    expect(scheduleBanterReply({ state: { ...state, round: 2 } }, zero)).toBeNull();
  });

  it("مباراة جديدة تصفّر مكافحة السبام تلقائيًا", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 9, highestBidder: 1 as Seat,
        activeSeats: { 0: false, 1: true, 2: false, 3: false }, bids: [], trumpSuit: "hearts",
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
    expect(evaluateTrickMoment({ state, lastTrick: trick }, zero).shouldSpeak).toBe(false);
    expect(evaluateTrickMoment({ state: { ...state, matchId: "m2" }, lastTrick: trick }, zero).shouldSpeak).toBe(true);
  });
});

describe("ذاكرة الاستدعاء", () => {
  it("سطر callback يُختار فقط عند نشاط الموضوع", () => {
    const nonCallbackHumor = ["ههههه شو عملت؟ 😂", "لاااا 😂", "الجو مولّع اليوم 😂"];
    const picked = selectDialogueLine({
      personaId: "hassan", category: "humor", mood: "playful", importance: 50,
      recentTexts: nonCallbackHumor, rng: zero, callbackActive: true,
    });
    expect(picked).not.toBeNull();
    expect(picked!.text).toBe("مش قلتلك استنى؟ 😏");
    const silent = selectDialogueLine({
      personaId: "hassan", category: "humor", mood: "playful", importance: 50,
      recentTexts: nonCallbackHumor, rng: zero, callbackActive: false,
    });
    expect(silent).toBeNull();
  });

  it("isCallbackActive: جولة/عمر/أهمية", () => {
    const state = baseState();
    commitSpokenLine(1, "humor", "نص قديم", 1);
    expect(isCallbackActive(state, 45)).toBe(true);
    expect(isCallbackActive(state, 70)).toBe(false);
    expect(isCallbackActive({ ...state, round: 2 }, 45)).toBe(false);
    for (let i = 0; i < 7; i++) {
      evaluateTrickMoment({
        state, lastTrick: lastTrick(1 as Seat, [
          { playerId: 1 as Seat, card: card(`e${i}a`, "spades", 5) },
          { playerId: 2 as Seat, card: card(`e${i}b`, "spades", 7) },
        ], "spades"),
      }, zero);
    }
    expect(isCallbackActive(state, 45)).toBe(false);
  });
});

describe("مسار واحد للفقاعات", () => {
  it("table.tsx: بوابة مركزية ولا مسار موازٍ", () => {
    const table = readFileSync(join(process.cwd(), "components", "tarneeb", "table.tsx"), "utf8");
    const uses = table.match(/emitBotBubble/g) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(4);
    expect(table).not.toContain("getTrickComment");
    expect(table).not.toContain("getBiddingComment");
  });
});

describe("أسباب الرد", () => {
  it("banterReasonScore: المخاطَب دائمًا، والبقية حسب السبب", () => {
    const state = baseState();
    const thread = {
      id: 1, depth: 1, topicCategory: "success" as const, lastCategory: "success" as const,
      lastSpeaker: 2, targetSeat: 0, lastIntent: null, importance: 45, startedClock: 0,
      round: 1, openedBubbleClock: -1000,
    };
    const hassan = getPersonalityProfile("hassan");
    const layaan = getPersonalityProfile("layaan");
    expect(banterReasonScore(0, hassan, thread, state)).toBe(99);
    expect(banterReasonScore(1, hassan, thread, state)).toBeGreaterThanOrEqual(2.5);
    expect(banterReasonScore(1, layaan, thread, state)).toBeLessThan(2.5);
  });
});
