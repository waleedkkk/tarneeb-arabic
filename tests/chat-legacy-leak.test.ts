import { beforeEach, describe, expect, it } from "vitest";

import {
  commitBanterReply,
  evaluateBidMoment,
  evaluateEmojiMoment,
  evaluateTrickMoment,
  registerSpokenTurn,
  resetChatDirector,
  scheduleBanterReply,
  selectDialogueLine,
} from "../lib/tarneeb/chat";
import { getPersonaLibrary } from "../lib/tarneeb/persona-dialogue";
import type { MatchState, Rank, ResolvedTrick, Seat, Suit } from "../lib/tarneeb/types";

const zero = () => 0;

/**
 * عينة مميزة من الأسطر القديمة المحذوفة (Phase G) — إن ظهر أي منها وقت
 * التشغيل فهذا تسرب. القائمة الكاملة حُذفت من persona-dialogue.ts.
 */
const LEGACY_SAMPLES = [
  "طرنيب على أصوله!",
  "هجوم كاسح!",
  "كما كان متوقعاً.",
  "فات الفوت!",
  "التحكم الكامل بمسار اللعب.",
  "رايحين للكبوت إن شاء الله!",
  "ماء الوجه",
  "عاش الفريق!",
  "للرمق الأخير",
  "حركة معلّم يا شريك!",
  "ضاع الطلب من بين إيديكم!",
  "هذا اللعب اللي يفرّح!",
  "لا بأس، لازلنا في أمان.",
  "الأرقام لا تكذب، انكسر الطلب.",
  "حُسمت بحسن التدبير.",
  "كبسناهم كبسة العمر!",
  "على الأقل نقلل الفارق.",
  "الساحة لنا اليوم!",
  "معوضة بالجايات يا شريك، ما قصرت.",
  "الطلب راح، لكن نكمل للنهاية بشرف.",
];

const PERSONAS = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"];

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

function isLegacy(text: string): boolean {
  return LEGACY_SAMPLES.some((sample) => text.includes(sample));
}

beforeEach(() => {
  resetChatDirector();
});

describe("Test 1 — المكتبة بلا سطر قديم", () => {
  it("getPersonaLibrary لا تعيد أي نص قديم لأي شخصية", () => {
    for (const persona of PERSONAS) {
      for (const line of getPersonaLibrary(persona)) {
        expect(isLegacy(line.text)).toBe(false);
      }
    }
  });
});

describe("Test 2 — لا نتيجة مخرج قديمة", () => {
  it("مسح سيناريوهات: لمّات ومزايدات وإيموجي بلا نص قديم", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 9, highestBidder: 1 as Seat,
        activeSeats: { 0: true, 1: true, 2: true, 3: true }, bids: [], trumpSuit: "hearts",
      },
      tricksWon: { 0: 3, 1: 3 },
      matchLog: { bids: [], tricks: Array.from({ length: 10 }, (_, k) => trickEntry(k + 1, 2 as Seat)) },
    });
    const scenes: (() => { text: string | null })[] = [
      () => evaluateTrickMoment({
        state, lastTrick: lastTrick(2 as Seat, [
          { playerId: 0 as Seat, card: card("a", "spades", 5) },
          { playerId: 2 as Seat, card: card("b", "hearts", 12) },
        ], "spades"),
      }, zero),
      () => evaluateTrickMoment({
        state, lastTrick: lastTrick(1 as Seat, [
          { playerId: 1 as Seat, card: card("c", "clubs", 14) },
          { playerId: 3 as Seat, card: card("d", "clubs", 7) },
        ], "clubs"),
      }, zero),
      () => evaluateBidMoment({ state, bidderId: 1 as Seat, bid: 12 }, zero),
      () => evaluateEmojiMoment({ state, emoji: "😂", senderId: 0 as Seat, humanName: "وليد" }, zero),
    ];
    for (const run of scenes) {
      resetChatDirector();
      const decision = run();
      if (decision.text !== null) expect(isLegacy(decision.text)).toBe(false);
    }
  });
});

describe("Test 3 — فراغ الجديد = صمت لا قديم", () => {
  it("فئة بلا تغطية جديدة تعيد null بدل سطر قديم", () => {
    // فئة greeting لا يستخدمها المخرج ولا تغطية لها — الفراغ = صمت.
    const picked = selectDialogueLine({
      personaId: "walid", category: "greeting", mood: "happy", importance: 50,
      recentTexts: [], rng: zero,
    });
    expect(picked).toBeNull();
  });

  it("تقييم لمّة بلا مرشح صالح صامت (لا إحياء قديم)", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: null, highestBidder: null,
        activeSeats: { 0: true, 1: true, 2: true, 3: true }, bids: [], trumpSuit: null,
      },
      matchLog: { bids: [], tricks: [trickEntry(1, 1 as Seat)] },
    });
    const decision = evaluateTrickMoment({
      state, lastTrick: lastTrick(1 as Seat, [
        { playerId: 1 as Seat, card: card("a", "spades", 5) },
        { playerId: 2 as Seat, card: card("b", "spades", 7) },
      ], "spades"),
    }, zero);
    expect(decision.shouldSpeak).toBe(false);
    expect(decision.text).toBeNull();
  });
});

describe("Test 4 — ردود المحادثة جديدة فقط", () => {
  it("كل تذكرة رد تحمل نية معلنة (سمة الخطوط الجديدة حصرًا)", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 9, highestBidder: 1 as Seat,
        activeSeats: { 0: true, 1: true, 2: true, 3: true }, bids: [], trumpSuit: "hearts",
      },
      tricksWon: { 0: 3, 1: 3 },
      matchLog: { bids: [], tricks: Array.from({ length: 10 }, (_, k) => trickEntry(k + 1, 2 as Seat)) },
    });
    state.players[1].personaId = "hassan";
    state.players[2].personaId = "layaan";
    const opener = evaluateTrickMoment({
      state, lastTrick: lastTrick(2 as Seat, [
        { playerId: 0 as Seat, card: card("a", "spades", 5) },
        { playerId: 2 as Seat, card: card("b", "hearts", 12) },
      ], "spades"),
    }, zero);
    expect(opener.shouldSpeak).toBe(true);
    registerSpokenTurn(opener.speaker!, opener.category!, opener.target, opener.intent, opener.importance, state);
    const reply = scheduleBanterReply({ state }, zero);
    expect(reply).not.toBeNull();
    const speakerPersona = String(state.players[reply!.speaker].personaId);
    const line = getPersonaLibrary(speakerPersona).find((l) => l.text === reply!.text);
    expect(line).toBeDefined();
    expect(line!.intent).toBeDefined();
    expect(isLegacy(reply!.text)).toBe(false);
    commitBanterReply(reply!);
  });
});

describe("Test 5 — ردود الإيموجي جديدة فقط", () => {
  it("رد الإيموجي من فئة social الجديدة حصرًا", () => {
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
    const decision = evaluateEmojiMoment({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(decision.shouldSpeak).toBe(true);
    // الضاحك يُصنف humor (لا social عام) — تمييز النوع إلزامي (عيب 5).
    expect(decision.category).toBe("humor");
    const line = getPersonaLibrary("humam").find((l) => l.text === decision.text);
    expect(line).toBeDefined();
    expect(line!.category).toBe("humor");
    expect(isLegacy(decision.text!)).toBe(false);
  });
});

describe("Test 6 — ردود البشري جديدة ومربوطة بالمكتبة", () => {
  it("فقاعة موجهة للبشري نصها من مكتبة المتكلم حصرًا", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 12, highestBidder: 0 as Seat,
        activeSeats: { 0: true, 1: false, 2: true, 3: false }, bids: [], trumpSuit: "hearts",
      },
      tricksWon: { 0: 4, 1: 4 },
      matchLog: { bids: [], tricks: Array.from({ length: 9 }, (_, k) => trickEntry(k + 1, 0 as Seat)) },
    });
    state.players[2].personaId = "walid";
    // قطع بشري مفاجئ متأخر بعد كسر قديم: الأهمية من القطع (شرعية) لا من +60 الكسر القديم (ملغاة).
    const trick = lastTrick(0 as Seat, [
      { playerId: 2 as Seat, card: card("a", "clubs", 7) },
      { playerId: 0 as Seat, card: card("b", "hearts", 5) },
    ], "clubs");
    const decision = evaluateTrickMoment({ state, lastTrick: trick, humanName: "وليد" }, zero);
    expect(decision.shouldSpeak).toBe(true);
    // كلام طاولة (target table) بلا استهداف — لا "←" مضلل للشريك (إصلاح التوجيه).
    expect(decision.target).toBeNull();
    const speakerPersona = String(state.players[decision.speaker!].personaId);
    const line = getPersonaLibrary(speakerPersona).find((l) => {
      const raw = l.text.replace("{name}", "وليد");
      return raw === decision.text;
    });
    expect(line).toBeDefined();
    expect(isLegacy(decision.text!)).toBe(false);
  });
});
