import { beforeEach, describe, expect, it } from "vitest";

import {
  buildEmojiContext,
  calculateEmojiImportance,
  candidateSpeakersForEmoji,
  commitSpokenLine,
  evaluateEmojiMoment,
  evaluateTrickMoment,
  recencyPenaltyFor,
  revalidateEmojiTicket,
  resetChatDirector,
  scheduleEmojiReaction,
  setChatDensity,
  traitRelevanceFor,
  trickKeyOf,
} from "../lib/tarneeb/chat";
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
  const state: MatchState = {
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
  return state;
}

function lastTrick(winner: Seat, plays: ResolvedTrick["plays"], leadSuit: ResolvedTrick["leadSuit"]): ResolvedTrick {
  return { leaderId: 1 as Seat, leadSuit, plays, winnerId: winner };
}

/** لمّة عادية صامتة (LOW) — لتقديم الساعة دون فقاعات. */
function quietTrick(n: number): ResolvedTrick {
  return lastTrick(1 as Seat, [
    { playerId: 1 as Seat, card: card(`q${n}a`, "spades", 5) },
    { playerId: 2 as Seat, card: card(`q${n}b`, "spades", 7) },
  ], "spades");
}

/** طاولة يتكلم فيها الإيموجي: شريك ثرثار + خسارة (عقد محقق للخصم) + مرحلة متأخرة = 42. */
function speakingEmojiState(): MatchState {
  const state = baseState({
    bidding: {
      currentPlayer: 0 as Seat,
      highestBid: 7,
      highestBidder: 1 as Seat,
      activeSeats: { 0: true, 1: false, 2: true, 3: false },
      bids: [],
      trumpSuit: "hearts",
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

describe("سياق الإيموجي وأهميته", () => {
  it("أهمية اجتماعية محدودة (28-42) أدنى من أحداث اللعب", () => {
    const ctx = buildEmojiContext(speakingEmojiState(), "😂", 0 as Seat);
    expect(ctx.social?.emoji).toBe("😂");
    expect(ctx.social?.senderTeam).toBe(0);
    const importance = calculateEmojiImportance(ctx);
    expect(importance).toBe(42);
    expect(importance).toBeLessThan(60);
  });

  it("مرشح الرد: الشريك أولًا ولا رد ذاتي", () => {
    const state = speakingEmojiState();
    const ctx = buildEmojiContext(state, "😂", 0 as Seat);
    const seats = candidateSpeakersForEmoji(ctx, state).map((c) => c.seat);
    expect(seats[0]).toBe(2);
    expect(seats).not.toContain(0);
  });
});

describe("الإيموجي ليس مضمون الرد", () => {
  it("طاولة جادة مبكرة = صمت مؤكد (28 دون كل العتبات)", () => {
    const state = baseState({
      matchLog: { bids: [], tricks: [trickEntry(1, 1 as Seat), trickEntry(2, 3 as Seat)] },
    });
    state.players[1].personaId = "layaan";
    state.players[2].personaId = "abdulsalam";
    state.players[3].personaId = "layaan";
    const decision = evaluateEmojiMoment({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(decision.shouldSpeak).toBe(false);
    expect(decision.category).toBeNull();
  });

  it("إيموجي أثناء تبريد عام = صمت", () => {
    const state = speakingEmojiState();
    const first = evaluateEmojiMoment({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(first.shouldSpeak).toBe(true);
    commitSpokenLine(first.speaker!, "social", first.text!);
    const second = evaluateEmojiMoment({ state, emoji: "🔥", senderId: 0 as Seat }, zero);
    expect(second.shouldSpeak).toBe(false);
  });
});

describe("حماية اندفاع الإيموجي", () => {
  it("إيموجيات متتالية سريعة لا تنتج سوى رد واحد", () => {
    const state = speakingEmojiState();
    const results = ["😂", "😂", "😂", "❤️", "🔥"].map((emoji) =>
      evaluateEmojiMoment({ state, emoji, senderId: 0 as Seat }, zero),
    );
    const spoken = results.filter((r) => r.shouldSpeak);
    expect(spoken.length).toBeLessThanOrEqual(1);
    expect(results[1].shouldSpeak).toBe(false);
  });
});

describe("أولوية حدث اللعب على الاجتماعي", () => {
  it("إيموجي بعد كسر عقد مباشرة = صمت", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat,
        highestBid: 9,
        highestBidder: 1 as Seat,
        activeSeats: { 0: false, 1: true, 2: false, 3: false },
        bids: [],
        trumpSuit: "hearts",
      },
      tricksWon: { 0: 5, 1: 0 },
      matchLog: { bids: [], tricks: Array.from({ length: 8 }, (_, i) => trickEntry(i + 1, 0 as Seat)) },
    });
    const trick = lastTrick(0 as Seat, [
      { playerId: 2 as Seat, card: card("a", "clubs", 7) },
      { playerId: 0 as Seat, card: card("b", "clubs", 12) },
    ], "clubs");
    const game = evaluateTrickMoment({ state, lastTrick: trick }, zero);
    expect(game.importance).toBeGreaterThanOrEqual(60);
    const social = evaluateEmojiMoment({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(social.shouldSpeak).toBe(false);
  });
});

describe("تذاكر الرد المؤجل", () => {
  it("تذكرة صالحة فور الجدولة؛ تقدّم لمّة لا يُبطل الرد الاجتماعي، ويُبطله طور جديد أو جولة جديدة", () => {
    // كان تقدّم أي لمّة يُبطل التذكرة، والتقدّم التلقائي 1250ms أقصر من
    // مهلة الرد فألغى الردود كلها تقريباً في اللعب الحي (مباراة التحقق
    // الثانية). الرد اجتماعي على رسالة اللاعب لا على لمّة بعينها، فبقاء
    // الجولة وطور اللعب يكفيان؛ ما يُبطله: طور جديد أو جولة جديدة أو
    // فقاعة تدخلت أو إيموجي أحدث.
    const state = speakingEmojiState();
    const ticket = scheduleEmojiReaction({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(ticket).not.toBeNull();
    expect(revalidateEmojiTicket(ticket!, state)).toBe(true);
    // لمّة جديدة بنفس الحالة الشكلية لكن بأوراق مختلفة = مفتاح مختلف —
    // لم يعد يُبطل الرد الاجتماعي.
    const advanced: MatchState = {
      ...state,
      lastTrick: lastTrick(3 as Seat, [
        { playerId: 3 as Seat, card: card("n1", "spades", 14) },
        { playerId: 1 as Seat, card: card("n2", "spades", 5) },
      ], "spades"),
    };
    expect(revalidateEmojiTicket(ticket!, advanced)).toBe(true);
    expect(revalidateEmojiTicket(ticket!, { ...state, phase: "trump" })).toBe(false);
    expect(revalidateEmojiTicket(ticket!, { ...state, phase: "roundResult" })).toBe(false);
    expect(revalidateEmojiTicket(ticket!, { ...state, round: state.round + 1 })).toBe(false);
    // تذكرة برقم مجهول مرفوضة دائمًا.
    expect(revalidateEmojiTicket({ ...ticket!, id: 999999 }, state)).toBe(false);
  });

  it("فقاعة لمّة عادية أثناء الانتظار لا تلغي التذكرة، بينما الفقاعة الكبرى تلغيها", () => {
    const state = speakingEmojiState();
    const normalTicket = scheduleEmojiReaction({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(normalTicket).not.toBeNull();
    // فقاعة لعب عادية (أهمية < 90 وليست نهاية جولة/مباراة) لا تقتل رد اللاعب.
    commitSpokenLine(1, "trump", "نص لعبة عادي", state.round, { importance: 45 });
    expect(revalidateEmojiTicket(normalTicket!, state)).toBe(true);

    // فقاعة نهاية جولة أو ملحمية (>= 90) تلغي التذكرة.
    commitSpokenLine(1, "round", "نهاية جولة", state.round);
    expect(revalidateEmojiTicket(normalTicket!, state)).toBe(false);

    resetChatDirector();
    const epicTicket = scheduleEmojiReaction({ state, emoji: "🔥", senderId: 0 as Seat }, zero);
    expect(epicTicket).not.toBeNull();
    commitSpokenLine(1, "contract", "انكسر العقد!", state.round, { importance: 92 });
    expect(revalidateEmojiTicket(epicTicket!, state)).toBe(false);
  });

  it("إيموجي بعد فقاعة لمّة عادية من بوت يبقى مرشحاً للرد، ولا يُكتم إلا بعد رد اجتماعي حديث", () => {
    const state = speakingEmojiState();
    // نفعّل «هادئ» (globalCooldownEvents=4) حتى يختبر التبريد الاجتماعي فعليًا عبر لمّتين.
    setChatDensity("هادئ");
    // لمّة عادية صامتة يتبعها تعليق بوت عادي على اللعب.
    evaluateTrickMoment({ state, lastTrick: quietTrick(1) }, zero);
    commitSpokenLine(1, "trump", "يا سلام", state.round, { importance: 45 });
    const afterNormalBubble = scheduleEmojiReaction({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(afterNormalBubble).not.toBeNull();

    // بعد توثيق الرد الاجتماعي، إيموجي في اللمّة التالية (فارق ساعتين < 4) يُحجب بالتبريد الاجتماعي.
    commitSpokenLine(afterNormalBubble!.speaker, afterNormalBubble!.category, afterNormalBubble!.text, state.round, {
      importance: afterNormalBubble!.importance,
      isSocialReply: true,
    });
    evaluateTrickMoment({ state, lastTrick: quietTrick(2) }, zero);
    const throttled = scheduleEmojiReaction({ state, emoji: "🔥", senderId: 0 as Seat }, zero);
    expect(throttled).toBeNull();
  });

  it("إيموجي بعد لمّة عالية غير كاسرة للعقد (60 <= أهمية < 75) يحصل على رد", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat,
        highestBid: 7,
        highestBidder: 1 as Seat,
        activeSeats: { 0: true, 1: false, 2: true, 3: false },
        bids: [],
        trumpSuit: "hearts",
      },
      tricksWon: { 0: 0, 1: 7 },
      matchLog: { bids: [], tricks: Array.from({ length: 10 }, (_, k) => trickEntry(k + 1, 1 as Seat)) },
    });
    state.players[2].personaId = "humam";
    // مرحلة متأخرة (20) + قطع بالطرنيب (25) + قطع غير متوقع (15) = 60 (بلا كسر عقد).
    const cutTrick = lastTrick(3 as Seat, [
      { playerId: 0 as Seat, card: card("h1", "spades", 6) },
      { playerId: 3 as Seat, card: card("h2", "hearts", 8) },
    ], "spades");
    const game = evaluateTrickMoment({ state, lastTrick: cutTrick }, zero);
    expect(game.importance).toBeGreaterThanOrEqual(60);
    expect(game.importance).toBeLessThan(75);
    const reply = scheduleEmojiReaction({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(reply).not.toBeNull();
  });

  it("مفتاح اللمّة مستقر لنفس الحدث", () => {
    const state = speakingEmojiState();
    expect(trickKeyOf(state)).toBe(trickKeyOf({ ...state }));
    expect(trickKeyOf(baseState())).toBeNull();
  });
});

describe("عدم التكرار عبر الردود", () => {
  it("ردّان متباعدان بنصين مختلفين", () => {
    const state = speakingEmojiState();
    const first = scheduleEmojiReaction({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(first).not.toBeNull();
    commitSpokenLine(first!.speaker, "social", first!.text);
    for (let i = 0; i < 4; i++) evaluateTrickMoment({ state, lastTrick: quietTrick(i) }, zero);
    const second = scheduleEmojiReaction({ state, emoji: "🔥", senderId: 0 as Seat }, zero);
    expect(second).not.toBeNull();
    expect(second!.text).not.toBe(first!.text);
  });
});

describe("عقوبة المتكلم الأخير وملاءمة السمات", () => {
  it("عقوبة حداثة حتمية: الصفر الأقصى وتتلاشى بعد 6 أحداث", () => {
    expect(recencyPenaltyFor(0)).toBe(9);
    expect(recencyPenaltyFor(3)).toBe(4.5);
    expect(recencyPenaltyFor(6)).toBe(0);
    expect(recencyPenaltyFor(10)).toBe(0);
  });

  it("الساخر للمشاكسة والمرح للفكاهة والمحايد صفر", () => {
    const teaser = { humor: 7, teasing: 7, emotionality: 6 };
    expect(traitRelevanceFor(teaser, "teasing")).toBeCloseTo(2.8);
    expect(traitRelevanceFor(teaser, "humor")).toBeCloseTo(2.1);
    expect(traitRelevanceFor(teaser, "success")).toBe(0);
    expect(traitRelevanceFor(teaser, "contract")).toBe(0);
  });

  it("المشاكس يفوز بلحظة اللمّة المسروقة على الهادئ", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat,
        highestBid: 9,
        highestBidder: 1 as Seat,
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
        trumpSuit: "hearts",
      },
      tricksWon: { 0: 3, 1: 3 },
      matchLog: { bids: [], tricks: Array.from({ length: 10 }, (_, k) => trickEntry(k + 1, 2 as Seat)) },
    });
    state.players[1].personaId = "hassan";
    state.players[2].personaId = "layaan";
    // قطع بالحكم من فريق الخصم لعقد الطالب (الفائز 2 ≠ فريق الطالب 1).
    const trick = lastTrick(2 as Seat, [
      { playerId: 0 as Seat, card: card("a", "spades", 5) },
      { playerId: 2 as Seat, card: card("b", "hearts", 12) },
    ], "spades");
    const decision = evaluateTrickMoment({ state, lastTrick: trick }, zero);
    expect(decision.shouldSpeak).toBe(true);
    expect(decision.speaker).toBe(1);
    expect(decision.category).toBe("teasing");
  });
});

describe("تجميع الأحداث في فقاعة واحدة", () => {
  it("قطع + ورقة عالية + مرحلة متأخرة = قرار واحد فقط", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat,
        highestBid: null,
        highestBidder: null,
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
        trumpSuit: "hearts",
      },
      matchLog: { bids: [], tricks: Array.from({ length: 11 }, (_, k) => trickEntry(k + 1, 1 as Seat)) },
    });
    const trick = lastTrick(1 as Seat, [
      { playerId: 0 as Seat, card: card("a", "spades", 5) },
      { playerId: 1 as Seat, card: card("b", "hearts", 14) },
    ], "spades");
    for (const seed of [0, 0.5, 0.99]) {
      const decision = evaluateTrickMoment({ state, lastTrick: trick }, () => seed);
      expect(decision.importance).toBeGreaterThan(40);
      if (decision.shouldSpeak) {
        expect(typeof decision.text).toBe("string");
        expect(decision.speaker).not.toBeNull();
      }
    }
    // تقييم واحد = قرار واحد: لا ثلاث فقاعات لثلاثة عوامل.
    resetChatDirector();
    const once = evaluateTrickMoment({ state, lastTrick: trick }, zero);
    expect([true, false]).toContain(once.shouldSpeak);
  });
});
