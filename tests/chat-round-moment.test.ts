/**
 * اختبارات الإصلاح 3 — حوار نهاية الجولة/المباراة (`evaluateRoundMoment`):
 * - صامت خارج طور `roundResult`، وصامت بلا فائز محسم من الوقائع.
 * - فئة `round` عند نهاية الجولة (أهمية 55، أو 70 عند كسر العقد).
 * - فئة `match` عند نهاية المباراة (أهمية 92، ملحمية).
 * - بوت فائز يحتفل أولًا؛ وبوت خاسر ينطق سطر خسارة لا احتفال، عندما
 *   لا يوجد بوت فائز.
 * - عدّات المكتبة الجديدة: 7+ لكل شخصية في `failure`/`success`/
 *   `surprise`، و3 في `round` و3 في `match` (سطرا فوز + سطر خسارة).
 */
import { beforeEach, describe, expect, it } from "vitest";

import { evaluateRoundMoment, resetChatDirector } from "../lib/tarneeb/chat";
import { getPersonaLibrary } from "../lib/tarneeb/persona-dialogue";
import type { MatchState, Rank, Seat, Suit } from "../lib/tarneeb/types";

const PERSONAS = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"];

function baseState(overrides: Partial<MatchState> = {}): MatchState {
  const personas = ["humam", "hassan", "walid", "jihad"];
  return {
    matchId: "rm",
    matchMode: "solo",
    phase: "roundResult",
    status: "roundResult",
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
      trumpSuit: "hearts" as Suit,
    },
    trick: { leaderId: 0 as Seat, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 4, 1: 9 },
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

describe("صمت افتراضي: لا حوار بلا واقعة", () => {
  it("صامت خارج طور roundResult", () => {
    const state = baseState({ phase: "playing", status: "active" });
    const res = evaluateRoundMoment({ state }, mulberry(7));
    expect(res.shouldSpeak).toBe(false);
  });

  it("صامت عند نهاية جولة بلا فائز محسم (لا تحقق ولا كسر)", () => {
    // طلب 9 للطالب 1: فريق 1 أخذ 4 فقط، وفريق 0 أخذ 4 (يحتاج 5 للكسر).
    const state = baseState({ tricksWon: { 0: 4, 1: 4 } });
    const res = evaluateRoundMoment({ state }, mulberry(7));
    expect(res.shouldSpeak).toBe(false);
  });
});

describe("نهاية الجولة: فئة round", () => {
  it("الطالب حقق طلبه → بوت فائز يتكلم بفئة round", () => {
    // الطالب 1 (فريق 1) حقق 9؛ بوتا الفريق الفائز: مقعدا 1 و3.
    const state = baseState({ tricksWon: { 0: 4, 1: 9 } });
    const res = evaluateRoundMoment({ state }, mulberry(11));
    expect(res.shouldSpeak).toBe(true);
    expect(res.category).toBe("round");
    expect(res.importance).toBe(55);
    expect(res.speaker).toBe(1 as Seat | 3 as Seat);
    expect(res.text).not.toBeNull();
  });

  it("كسر العقد → أهمية 70 وبوت من فريق الكاسرين", () => {
    // المدافعون (فريق 0) بلغوا 5 لكسر طلب 9؛ البوت الفائز الوحيد مقعد 2.
    const state = baseState({ tricksWon: { 0: 5, 1: 4 } });
    const res = evaluateRoundMoment({ state }, mulberry(13));
    expect(res.shouldSpeak).toBe(true);
    expect(res.category).toBe("round");
    expect(res.importance).toBe(70);
    expect(res.speaker).toBe(2);
    const walidRoundWins = getPersonaLibrary("walid")
      .filter((line) => line.category === "round" && line.requires?.winnerTeam === true)
      .map((line) => line.text);
    expect(walidRoundWins).toContain(res.text);
  });

  it("بلا بوت فائز → بوت خاسر ينطق سطر خسارة لا احتفال", () => {
    // الطالب بشري (مقعد 0، فريق 0) حقق طلبه؛ مقعد 2 بشري أيضًا،
    // فلا بوت في الفريق الفائز — الخاسران بوتا مقعدي 1 و3.
    const state = baseState({
      tricksWon: { 0: 9, 1: 4 },
      bidding: {
        currentPlayer: 0 as Seat,
        highestBid: 9,
        highestBidder: 0 as Seat,
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
        trumpSuit: "hearts" as Suit,
      },
      players: [0, 1, 2, 3].map((id) => ({
        id: id as Seat,
        name: `p${id}`,
        seat: id as Seat,
        team: (id % 2) as 0 | 1,
        hand: [],
        handCount: 0,
        isHuman: id === 0 || id === 2,
        personaId: ["humam", "hassan", "walid", "jihad"][id],
      })),
    });
    const res = evaluateRoundMoment({ state }, mulberry(17));
    expect(res.shouldSpeak).toBe(true);
    expect(res.category).toBe("round");
    expect([1, 3]).toContain(res.speaker);
    const speakerPersona = res.speaker === 1 ? "hassan" : "jihad";
    const lossLines = getPersonaLibrary(speakerPersona)
      .filter((line) => line.category === "round" && line.requires?.loserTeam === true)
      .map((line) => line.text);
    expect(lossLines).toContain(res.text);
  });
});

describe("نهاية المباراة: فئة match", () => {
  it("بلوغ الهدف مع status completed → فئة match بأهمية 92 ملحمية", () => {
    const state = baseState({
      tricksWon: { 0: 4, 1: 9 },
      scores: { 0: 10, 1: 31 },
      status: "completed",
    });
    const res = evaluateRoundMoment({ state }, mulberry(19));
    expect(res.shouldSpeak).toBe(true);
    expect(res.category).toBe("match");
    expect(res.importance).toBe(92);
    expect(res.level).toBe("EPIC");
    expect(res.speaker).not.toBeNull();
    expect(res.text).not.toBeNull();
  });
});

describe("عدّات المكتبة الجديدة", () => {
  it("كل شخصية: 7+ في failure/success/surprise و3 في round و3 في match", () => {
    for (const persona of PERSONAS) {
      const lib = getPersonaLibrary(persona);
      expect(lib.filter((l) => l.category === "failure").length, `${persona} failure`).toBeGreaterThanOrEqual(7);
      expect(lib.filter((l) => l.category === "success").length, `${persona} success`).toBeGreaterThanOrEqual(7);
      expect(lib.filter((l) => l.category === "surprise").length, `${persona} surprise`).toBeGreaterThanOrEqual(7);
      const round = lib.filter((l) => l.category === "round");
      expect(round.length, `${persona} round`).toBe(3);
      expect(round.filter((l) => l.requires?.winnerTeam === true).length, `${persona} round win`).toBe(2);
      expect(round.filter((l) => l.requires?.loserTeam === true).length, `${persona} round loss`).toBe(1);
      const match = lib.filter((l) => l.category === "match");
      expect(match.length, `${persona} match`).toBe(3);
      expect(match.filter((l) => l.requires?.winnerTeam === true).length, `${persona} match win`).toBe(2);
      expect(match.filter((l) => l.requires?.loserTeam === true).length, `${persona} match loss`).toBe(1);
    }
  });
});
