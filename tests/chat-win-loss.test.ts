import { beforeEach, describe, expect, it } from "vitest";

import {
  calculateImportance,
  evaluateEmojiMoment,
  evaluateTrickMoment,
  resetChatDirector,
  selectDialogueLine,
} from "../lib/tarneeb/chat";
import { buildTrickContext } from "../lib/tarneeb/chat/context";
import { getPersonaLibrary } from "../lib/tarneeb/persona-dialogue";
import type { MatchState, Rank, Seat, Suit } from "../lib/tarneeb/types";

function card(id: string, suit: Suit, rank: Rank) {
  return { id, suit, rank };
}

function baseState(overrides: Partial<MatchState> = {}): MatchState {
  const personas = ["humam", "hassan", "walid", "jihad"];
  return {
    matchId: "wl",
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
      highestBid: 9,
      highestBidder: 1 as Seat,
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

function plainTrick(winner: Seat, suit: Suit = "spades") {
  return {
    leaderId: 0 as Seat,
    leadSuit: suit,
    plays: [
      { playerId: 0 as Seat, card: card("a", suit, 5), playerName: "p0" },
      { playerId: winner, card: card("b", suit, 9), playerName: `p${winner}` },
    ],
    winnerId: winner,
  };
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

beforeEach(() => {
  resetChatDirector();
});

describe("1 — كسر العقد حدث انتقالي لا حالة (+60 لمرة واحدة)", () => {
  it("لمتان عاديتان بعد كسر قديم: أهمية عادية، لا EPIC", () => {
    // عقد مكسور منذ زمن (مدافع فريق 0 بلغ 6/5 لكسر طلب 9 للطالب 1) — لمّة عادية.
    const state = baseState({
      tricksWon: { 0: 6, 1: 2 },
      matchLog: { bids: [], tricks: Array.from({ length: 12 }, (_, k) => ({ trickNumber: k + 1, winnerId: 0 as Seat, winnerName: "p0", plays: [] })) },
    });
    const trick = plainTrick(2 as Seat);
    const ctx = buildTrickContext(state, trick);
    expect(ctx.roundEvent).toBe("contract-broken");
    const importance = calculateImportance(ctx);
    // بلا +60 المستمر: قاعدة متأخرة (20) فقط — عادية لا ملحمية.
    expect(importance).toBeLessThan(60);
  });
});

describe("2 — مدافع يربح بعد تحقق عقد الخصم: لا success أبدًا", () => {
  it("الفائز المدافع بعد تحقق الخصم → failure (أو صمت)، لا success", () => {
    // طالب (1) حقق 9 (8 لمم)، والمدافع (2) ربح لمّة عادية بعده.
    const state = baseState({
      tricksWon: { 0: 1, 1: 9 },
      matchLog: { bids: [], tricks: Array.from({ length: 12 }, (_, k) => ({ trickNumber: k + 1, winnerId: 0 as Seat, winnerName: "p0", plays: [] })) },
    });
    const trick = plainTrick(2 as Seat);
    const res = evaluateTrickMoment({ state, lastTrick: trick }, mulberry(41));
    if (res.shouldSpeak) {
      expect(res.category).not.toBe("success");
    }
  });
});

describe("3 — حارس التناظر الآلي (بلا مكافآت مستمرة)", () => {
  it("ما بعد الكسر وما بعد التحقق عند القاعدة (لا +60 ولا +45 مستمرة)", () => {
    const broken = baseState({
      tricksWon: { 0: 6, 1: 2 },
      matchLog: { bids: [], tricks: Array.from({ length: 9 }, (_, k) => ({ trickNumber: k + 1, winnerId: 0 as Seat, winnerName: "p0", plays: [] })) },
    });
    const fulfilled = baseState({
      tricksWon: { 0: 1, 1: 9 },
      matchLog: { bids: [], tricks: Array.from({ length: 11 }, (_, k) => ({ trickNumber: k + 1, winnerId: 0 as Seat, winnerName: "p0", plays: [] })) },
    });
    const plain = plainTrick(0 as Seat);
    const ib = calculateImportance(buildTrickContext(broken, plain));
    const iff = calculateImportance(buildTrickContext(fulfilled, plain));
    // لمّة عادية (قاعدة 10): بلا مكافآت مستمرة يتساويان عند القاعدة.
    expect(ib).toBeLessThan(60);
    expect(iff).toBeLessThan(60);
    expect(Math.abs(ib - iff)).toBeLessThan(15);
  });
});

describe("4 — أسطر الكسر تصل بشروطها (stance + حد أدنى)", () => {
  it("humam انكسر! عند importance 20 وعقد حي: 0 ظهور في 400 محاولة", () => {
    const rng = mulberry(777);
    let hits = 0;
    for (let i = 0; i < 400; i++) {
      const line = selectDialogueLine({
        personaId: "humam",
        category: "contract",
        mood: "excited",
        importance: 20,
        recentTexts: [],
        rng,
        stanceCtx: { stance: { bidderSeat: 1 as Seat, bidderTeam: 1 as 0 | 1, broken: false }, speaker: 2, target: 0 },
      });
      if (line && /انكسر/.test(line.text)) hits++;
    }
    expect(hits).toBe(0);
  });

  it("كل شخصية تملك سطر كسر واحدًا على الأقل (defender-broken)", () => {
    for (const persona of ["abdulsalam", "hassan", "humam", "jihad", "layaan", "rania", "walid"]) {
      const has = getPersonaLibrary(persona).some(
        (line) => line.category === "contract" && (line as { stance?: string }).stance === "defender-broken",
      );
      expect(has, persona).toBe(true);
    }
  });
});

describe("5 — رد الإيموجي يقرأ النوع والفريق", () => {
  it("😭 لا يقابل بضحك (لا humor ولا playful ولا هههه)", () => {
    const state = baseState({
      tricksWon: { 0: 4, 1: 4 },
      matchLog: { bids: [], tricks: Array.from({ length: 9 }, (_, k) => ({ trickNumber: k + 1, winnerId: 0 as Seat, winnerName: "p0", plays: [] })) },
    });
    const res = evaluateEmojiMoment({ state, emoji: "😭", senderId: 1 as Seat }, mulberry(99));
    if (res.shouldSpeak && res.text) {
      expect(res.category).not.toBe("humor");
      expect(res.mood).not.toBe("playful");
      expect(/هههه|😂|🤣/.test(res.text)).toBe(false);
    }
  });

  it("😡 لا يقابل بضحك", () => {
    const state = baseState({
      tricksWon: { 0: 4, 1: 4 },
      matchLog: { bids: [], tricks: Array.from({ length: 9 }, (_, k) => ({ trickNumber: k + 1, winnerId: 0 as Seat, winnerName: "p0", plays: [] })) },
    });
    const res = evaluateEmojiMoment({ state, emoji: "😡", senderId: 1 as Seat }, mulberry(99));
    if (res.shouldSpeak && res.text) {
      expect(res.category).not.toBe("humor");
      expect(res.mood).not.toBe("playful");
      expect(/هههه|😂|🤣/.test(res.text)).toBe(false);
    }
  });

  it("الخصم لا يلتقط سطرًا مخصصًا للشريك (audience)", () => {
    const state = baseState({
      tricksWon: { 0: 4, 1: 4 },
      matchLog: { bids: [], tricks: Array.from({ length: 9 }, (_, k) => ({ trickNumber: k + 1, winnerId: 0 as Seat, winnerName: "p0", plays: [] })) },
    });
    // المرسل 1 (فريق 1) — المجيب الخصم (فريق 0 غير البشري = 2) لا يجوز له partner-only.
    const res = evaluateEmojiMoment({ state, emoji: "🎉", senderId: 1 as Seat }, mulberry(7));
    if (res.shouldSpeak && res.text && res.speaker !== null) {
      const speakerTeam = (res.speaker as number) % 2;
      const senderTeam = 1;
      if (speakerTeam !== senderTeam) {
        const lib = getPersonaLibrary(String(state.players[res.speaker as Seat]?.personaId ?? ""));
        const line = lib.find((l) => l.text === res.text);
        expect(line?.target === "partner").toBe(false);
      }
    }
  });
});
