/**
 * اختبارات إصلاحات أخطاء الحوارات الثلاثة:
 * 1) فائز اللمّة لا ينطق سطر خسارة لمّة أبداً (حراسة loserTeam).
 * 2) سطر `contract` لا يتكرر في جولات متقاربة (تتبع آخر جولة لكل سطر).
 * 3) فقاعة نهاية الجولة/المباراة تُصدر من شاشة النتيجة لا من GameTable
 *    (إعادة توصيل + تجاوز تبريد فقاعة اللمّة 13).
 */
import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it } from "vitest";

import {
  commitSpokenLine,
  emitRoundMomentBubble,
  evaluateBidMoment,
  evaluateRoundMoment,
  evaluateTrickMoment,
  memory,
  resetChatDirector,
  selectDialogueLine,
} from "../lib/tarneeb/chat";
import { getPersonaLibrary } from "../lib/tarneeb/persona-dialogue";
import type { MatchState, Rank, ResolvedTrick, Seat, Suit } from "../lib/tarneeb/types";

const root = process.cwd();
const source = (path: string) => readFileSync(join(root, path), "utf8");

function card(id: string, suit: Suit, rank: Rank) {
  return { id, suit, rank };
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

/** حالة الجولة 5 من اللعب الحي: طالب بشري، طلب 7 ديناري، 10/3. */
function round5State(overrides: Partial<MatchState> = {}): MatchState {
  const personas = ["humam", "hassan", "walid", "jihad"];
  return {
    matchId: "dlg5",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round: 5,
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
      highestBid: 7,
      highestBidder: 0 as Seat,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: "diamonds" as Suit,
    },
    trick: { leaderId: 0 as Seat, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 10, 1: 3 },
    scores: { 0: 0, 1: 0 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 1,
    roundSummary: null,
    matchLog: {
      bids: [],
      tricks: Array.from({ length: 13 }, (_, i) => ({
        trickNumber: i + 1,
        winnerId: (i % 2 === 0 ? 0 : 3) as Seat,
        winnerName: i % 2 === 0 ? "p0" : "p3",
        plays: [],
      })),
    },
    ...overrides,
  };
}

/** سطور حسرة اللمّة المحروسة: لا يجوز أن ينطقها فائز اللمّة. */
const TRICK_LOSS_TEXTS = new Set(
  ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"].flatMap((p) =>
    getPersonaLibrary(p)
      .filter((l) => l.category === "failure" && l.requires?.loserTeam === true)
      .map((l) => l.text),
  ),
);

beforeEach(() => {
  resetChatDirector();
});

describe("الخلل 1: فائز اللمّة لا ينطق سطر خسارة لمّة", () => {
  it("سطور الحسرة على اللمّة محروسة بـ loserTeam عند كل الشخصيات", () => {
    // بلا حراسة عمداً: 8 أسطر مستقبلية/جولية + 6 أسطر حزن عام على الجولة
    // («يا خسارة.»...) — صادقة كلما كانت فئة المتكلم failure، أي فريقه
    // خسر الجولة، حتى لو فاز هو باللمّة (اختبار R7#10 في chat-stance).
    const deliberatelyUnguarded = [
      "مش لصالحنا.", "بنرتّب أوراقنا.", "الجاي أدق.", "ما بتفرق، الجاي إلنا.",
      "الواقع يفرض نفسه.", "نعيد الحساب من جديد.", "خسارة محسوبة.", "راحت علينا!",
      "يا خسارة.", "يا خسارة! 😅", "يا خسارة يا رجل.", "ما توفقنا.",
      "ما توفقت هالمرة 😌", "ما زبطت.",
    ];
    for (const persona of ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"]) {
      const unguarded = getPersonaLibrary(persona).filter(
        (l) => l.category === "failure" && !l.requires && !deliberatelyUnguarded.includes(l.text),
      );
      expect(unguarded, `${persona} بلا حراسة`).toHaveLength(0);
    }
  });

  it("اختيار مباشر: فائز اللمّة لا يلتقط سطر حسرة أبداً", () => {
    const trickFacts = { wasTrumpCut: true, speakerWon: true, notablePlay: true, trumpSuit: "diamonds" as Suit };
    for (let seed = 1; seed <= 20; seed++) {
      const line = selectDialogueLine({
        personaId: "walid",
        category: "failure",
        mood: "frustrated",
        importance: 75,
        recentTexts: [],
        rng: mulberry(seed),
        trickFacts,
        roundFacts: { contractLive: false, tricksRemaining: 0 },
      });
      if (line) expect(TRICK_LOSS_TEXTS.has(line.text)).toBe(false);
    }
  });

  it("إعادة بناء الجولة 5: وليد فائز اللمّة 13 لا يقول سطر خسارة لمّة (40 بذرة)", () => {
    // وليد يقطع بطرنيب واطئ (7 ديناري) على افتتاح بستوني: قطع مفاجئ،
    // والعقد محقق لفريق البشري → الفئة failure للفائز نفسه (قبل الإصلاح).
    const trick: ResolvedTrick = {
      leaderId: 0 as Seat,
      leadSuit: "spades",
      plays: [
        { playerId: 0 as Seat, card: card("a", "spades", 5) },
        { playerId: 1 as Seat, card: card("b", "spades", 7) },
        { playerId: 2 as Seat, card: card("c", "spades", 6) },
        { playerId: 3 as Seat, card: card("d", "diamonds", 7) },
      ],
      winnerId: 3 as Seat,
    };
    for (let seed = 1; seed <= 40; seed++) {
      resetChatDirector();
      const state = round5State();
      const d = evaluateTrickMoment({ state, lastTrick: trick }, mulberry(seed));
      if (d.shouldSpeak && d.speaker === 3 && d.text) {
        expect(TRICK_LOSS_TEXTS.has(d.text), `seed ${seed}: ${d.text}`).toBe(false);
        expect(d.text).not.toBe("ضاعت مني هاللطشة.");
      }
    }
  });
});

describe("الخلل 2: سطر contract لا يتكرر في جولات متقاربة", () => {
  function bidState(round: number): MatchState {
    const personas = ["humam", "hassan", "jihad", "walid"];
    return {
      matchId: "dlg-bid",
      matchMode: "solo",
      phase: "playing",
      status: "active",
      round,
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
        highestBid: 8,
        highestBidder: 0 as Seat,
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
    };
  }

  it("جهاد لا يعيد سطر الجولة 1 في الجولة 4 رغم انزلاقه خارج recentTexts", () => {
    const first = evaluateBidMoment({ state: bidState(1), bidderId: 0 as Seat, bid: 8 }, () => 0);
    expect(first.shouldSpeak).toBe(true);
    expect(first.speaker).toBe(2);
    expect(first.text).toBe("طلب رجال! 💪");
    // توثيق كما يفعل emitBotBubble عند العرض.
    commitSpokenLine(first.speaker!, "contract", first.text!, 1);
    // محاكاة جولتين كاملتين: 13 لمّة منخفضة الأهمية (تقديم الساعة
    // وتجاوز التبريدات) + 12 سطراً وسيطاً تُسقط الأول من recentTexts.
    const midState = bidState(2);
    for (let i = 0; i < 13; i++) {
      const trick: ResolvedTrick = {
        leaderId: 0 as Seat,
        leadSuit: "spades",
        plays: [
          { playerId: 0 as Seat, card: card(`m${i}a`, "spades", 5) },
          { playerId: 1 as Seat, card: card(`m${i}b`, "spades", 7) },
        ],
        winnerId: 1 as Seat,
      };
      evaluateTrickMoment({ state: midState, lastTrick: trick }, () => 0.5);
    }
    for (let i = 0; i < 12; i++) {
      commitSpokenLine(1, "trick", `وسيط ${i}`, 2);
    }
    expect(memory.recentTexts).not.toContain("طلب رجال! 💪");
    // الأسطر الوسيطة لا تقدّم الساعة (commitSpokenLine لا يلمسها) فتبريد
    // الفقاعات العام ما زال سارياً من آخرها — 3 لمّات صامتة تقدّمها.
    for (let i = 0; i < 3; i++) {
      const trick: ResolvedTrick = {
        leaderId: 0 as Seat,
        leadSuit: "spades",
        plays: [
          { playerId: 0 as Seat, card: card(`n${i}a`, "spades", 5) },
          { playerId: 1 as Seat, card: card(`n${i}b`, "spades", 7) },
        ],
        winnerId: 1 as Seat,
      };
      evaluateTrickMoment({ state: midState, lastTrick: trick }, () => 0.5);
    }
    const second = evaluateBidMoment({ state: bidState(4), bidderId: 0 as Seat, bid: 8 }, () => 0);
    expect(second.shouldSpeak).toBe(true);
    expect(second.text).not.toBe(first.text);
    expect(second.text).toBe("طلبنا ماشي عالسكّة!");
  });

  it("جهاد يملك 4 أسطر bidder-live بعد إضافة سطرين", () => {
    const lines = getPersonaLibrary("jihad").filter(
      (l) => l.category === "contract" && l.stance === "bidder-live",
    );
    expect(lines.map((l) => l.text)).toContain("طلبنا قوي، شدّ حيلك! 💪");
    expect(lines.map((l) => l.text)).toContain("عقدنا مضمون، كمّل عليه!");
    expect(lines.length).toBe(4);
  });
});

describe("الخلل 3: فقاعة النهاية تُصدر من شاشة النتيجة", () => {
  function roundResultState(overrides: Partial<MatchState> = {}): MatchState {
    const personas = ["humam", "hassan", "walid", "jihad"];
    return {
      matchId: "dlg-round",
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

  it("نهاية مباراة → فقاعة match ملحمية موثقة", () => {
    const state = roundResultState({ scores: { 0: 10, 1: 31 }, status: "completed" });
    const bubble = emitRoundMomentBubble({ state, chatMuted: false, rng: mulberry(19) });
    expect(bubble).not.toBeNull();
    expect(bubble!.category).toBe("match");
    expect(bubble!.importance).toBe(92);
    expect(bubble!.speaker).not.toBeNull();
    expect(bubble!.text).not.toBeNull();
    expect(memory.recentTexts).toContain(bubble!.text);
  });

  it("فقاعة اللمّة 13 لا تُسكت فقاعة نهاية الجولة العادية", () => {
    // لمّة 13 يتكلم فيها بوت، وتُوثق كما يفعل emitBotBubble في GameTable.
    // نفس matchId كحالة النتيجة — syncLifecycle يعيد الذاكرة عند تبدّله.
    const trickState = round5State({
      matchId: "dlg-round",
      round: 1,
      phase: "playing",
      status: "active",
      bidding: {
        currentPlayer: 0 as Seat,
        highestBid: 9,
        highestBidder: 1 as Seat,
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
        trumpSuit: "hearts" as Suit,
      },
      tricksWon: { 0: 4, 1: 9 },
    });
    const trick: ResolvedTrick = {
      leaderId: 0 as Seat,
      leadSuit: "hearts",
      plays: [
        { playerId: 0 as Seat, card: card("a", "hearts", 5) },
        { playerId: 1 as Seat, card: card("b", "hearts", 14) },
        { playerId: 2 as Seat, card: card("c", "hearts", 7) },
        { playerId: 3 as Seat, card: card("d", "hearts", 9) },
      ],
      winnerId: 1 as Seat,
    };
    const t = evaluateTrickMoment({ state: trickState, lastTrick: trick }, mulberry(3));
    expect(t.shouldSpeak).toBe(true);
    commitSpokenLine(t.speaker!, t.category ?? "trick", t.text!, 1);
    // نهاية الجولة نفسها: بلا تجاوز التبريد لكانت صامتة (حدث واحد بعد الفقاعة).
    const plain = evaluateRoundMoment({ state: roundResultState() }, mulberry(5));
    expect(plain.shouldSpeak).toBe(false);
    const bubble = emitRoundMomentBubble({ state: roundResultState(), chatMuted: false, rng: mulberry(5) });
    expect(bubble).not.toBeNull();
    expect(bubble!.category).toBe("round");
  });

  it("الكتم يمنع الإصدار والتوثيق معاً", () => {
    const state = roundResultState({ scores: { 0: 10, 1: 31 }, status: "completed" });
    const bubble = emitRoundMomentBubble({ state, chatMuted: true, rng: mulberry(19) });
    expect(bubble).toBeNull();
    expect(memory.recentTexts).toHaveLength(0);
  });

  it("التوصيل: RoundResult تستدعي مسار الفقاعة وGameTable لا يستدعيه", () => {
    const index = source("app/(tabs)/index.tsx");
    const table = source("components/tarneeb/table.tsx");
    expect(index).toContain("emitRoundMomentBubble");
    expect(index).toContain("function RoundResult");
    expect(table).not.toContain("evaluateRoundMoment");
    expect(table).not.toContain("lastEvaluatedRoundKey");
  });
});
