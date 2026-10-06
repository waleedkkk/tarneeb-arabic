import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

import { primaryCategoryFor } from "../lib/tarneeb/chat/speakers";
import {
  consumeCrossPraise,
  CROSS_PRAISE_MATCH_CAP,
  crossPraiseLeft,
  resetChatDirector,
  resolveTargetSeat,
  selectDialogueLine,
} from "../lib/tarneeb/chat";
import type { ChatContext } from "../lib/tarneeb/chat-types";
import type { MatchState, Seat } from "../lib/tarneeb/types";

const read = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");
const zero = () => 0;

/**
 * بوابات الفريق/النتيجة للفئات (من سجل حقيقي 15 جولة):
 * - دهشة الفائز بفوزه (يا ساتر بعد فوزه) → احتفال، لا دهشة.
 * - مديح الخاسر للطشة (لطشة حلوة بعد فوز الخصم) → أسف، لا مديح.
 * - مع حفظ المشروع: مرارة الفائز عند كسر عقده، وارتياح الخاسر عند تحققه.
 */
function ctxFor(overrides: Partial<ChatContext> = {}): ChatContext {
  return {
    trickNumber: 7,
    totalTricksWon: 4,
    tricksRemaining: 6,
    scores: { team0: 0, team1: 0 },
    contract: {
      bidderTeam: 1,
      target: 9,
      bidderTricks: 4,
      defenderTricks: 3,
      broken: false,
      fulfilled: false,
    },
    trick: {
      winnerSeat: 1 as Seat,
      wasTrumpCut: false,
      wasUnexpectedCut: false,
      highCardCaptured: false,
      winnerIsHuman: false,
      stolenByOpponent: false,
    },
    gamePhase: "mid",
    relationship: {
      speaker: 3 as Seat,
      isPartnerOfWinner: true,
      isOpponentOfWinner: false,
    },
    roundEvent: "none",
    ...overrides,
  };
}

describe("بوابة الفريق لفئات اللحظة (سجل حقيقي)", () => {
  it("دهشة الفائز بفوزه (ج2#9: جهاد يا ساتر بعد فوز فريقه) → احتفال لا دهشة", () => {
    const ctx = ctxFor({
      trick: {
        winnerSeat: 3 as Seat,
        wasTrumpCut: true,
        wasUnexpectedCut: true,
        highCardCaptured: false,
        winnerIsHuman: false,
        stolenByOpponent: false,
      },
      relationship: { speaker: 3 as Seat, isPartnerOfWinner: false, isOpponentOfWinner: false },
    });
    // جهاد (3) فاز بالقطع المفاجئ — الدهشة بفوزه الخاص غير منطقية.
    expect(primaryCategoryFor(ctx, "winner", 3)).toBe("success");
  });

  it("مديح الخاسر للطشة (ج2#7: وليد لطشة حلوة بعد فوز حسان) → أسف لا مديح", () => {
    const ctx = ctxFor({
      trick: {
        winnerSeat: 1 as Seat,
        wasTrumpCut: false,
        wasUnexpectedCut: false,
        highCardCaptured: true,
        winnerIsHuman: false,
        stolenByOpponent: false,
      },
      relationship: { speaker: 2 as Seat, isPartnerOfWinner: false, isOpponentOfWinner: true },
    });
    // وليد (2) خسر اللطشة (فاز حسان 1) — مديح "trick" لطشة الخصم غير منطقي.
    expect(primaryCategoryFor(ctx, "opponent", 2)).toBe("failure");
  });

  it("محفوظ: مرارة الفائز عند كسر عقده (ج5#12: حسان هاي وجعت وفريقه مكسور) تبقى failure", () => {
    const ctx = ctxFor({
      contract: {
        bidderTeam: 1,
        target: 8,
        bidderTricks: 5,
        defenderTricks: 7,
        broken: true,
        fulfilled: false,
      },
      trick: {
        winnerSeat: 3 as Seat,
        wasTrumpCut: false,
        wasUnexpectedCut: false,
        highCardCaptured: false,
        winnerIsHuman: false,
        stolenByOpponent: false,
      },
      relationship: { speaker: 1 as Seat, isPartnerOfWinner: true, isOpponentOfWinner: false },
      roundEvent: "contract-broken",
    });
    // حسان (1) من فريق الطالب المكسور وفاز باللطشة — الأسف المُر مشروع.
    expect(primaryCategoryFor(ctx, "partner", 1)).toBe("failure");
  });

  it("محفوظ: ارتياح الخاسر عند تحقق عقده (خسر اللطشة لكن الجولة secured) يبقى success", () => {
    const ctx = ctxFor({
      contract: {
        bidderTeam: 1,
        target: 8,
        bidderTricks: 8,
        defenderTricks: 4,
        broken: false,
        fulfilled: true,
      },
      trick: {
        winnerSeat: 2 as Seat,
        wasTrumpCut: false,
        wasUnexpectedCut: false,
        highCardCaptured: false,
        winnerIsHuman: false,
        stolenByOpponent: false,
      },
      relationship: { speaker: 3 as Seat, isPartnerOfWinner: false, isOpponentOfWinner: true },
      roundEvent: "contract-fulfilled",
    });
    // جهاد (3) خسر اللطشة (فاز وليد 2) لكن عقد فريقه تحقق — الاحتفال بالجولة مشروع.
    expect(primaryCategoryFor(ctx, "opponent", 3)).toBe("success");
  });

  it("محفوظ: دهشة الخاسر بقطع الخصم (مندهش من فعل الخصم) تبقى surprise", () => {
    const ctx = ctxFor({
      trick: {
        winnerSeat: 1 as Seat,
        wasTrumpCut: true,
        wasUnexpectedCut: true,
        highCardCaptured: false,
        winnerIsHuman: false,
        stolenByOpponent: false,
      },
      relationship: { speaker: 2 as Seat, isPartnerOfWinner: false, isOpponentOfWinner: true },
    });
    // وليد (2) خسر بقطع مفاجئ من حسان (1) — الدهشة بفعل الخصم مشروعة.
    expect(primaryCategoryFor(ctx, "opponent", 2)).toBe("surprise");
  });
});

function stateFor(): MatchState {
  const personas = ["humam", "hassan", "walid", "jihad"];
  return {
    matchId: "gates",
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
  };
}

describe("شروط وقائعية للسطور (ادعاء كاذب = صمت)", () => {
  it("قطعناها صح بلا قطع فعلي (ج5#7: لا كبة في اللطشة) → مستبعدة", () => {
    const line = selectDialogueLine({
      personaId: "walid",
      category: "trump",
      mood: "happy",
      importance: 40,
      recentTexts: [],
      rng: zero,
      stanceCtx: null,
      trickFacts: { wasTrumpCut: false, speakerWon: false, notablePlay: false },
    });
    // "قطعناها صح" تدعي قطعًا لم يحدث — يجب ألا تُختار (صمت أو سطر آمن).
    expect(line === null || !/قطع/.test(line.text)).toBe(true);
  });

  it("انقصّت بصوت الضحية لا تقال للفائز (الرابح لم يُقطع عليه)", () => {
    const line = selectDialogueLine({
      personaId: "hassan",
      category: "trump",
      mood: "playful",
      importance: 40,
      recentTexts: [],
      rng: zero,
      stanceCtx: null,
      trickFacts: { wasTrumpCut: true, speakerWon: true, notablePlay: true },
    });
    // الفائز بالقطع لا يقول "انقصّت" (صوت ضحية) — مستبعدة.
    expect(line === null || !/انقص/.test(line.text)).toBe(true);
  });

  it("هاي إلنا (ملكية) لا يدعيها الخاسر", () => {
    const line = selectDialogueLine({
      personaId: "walid",
      category: "opponent",
      mood: "teasing",
      importance: 50,
      recentTexts: [],
      rng: zero,
      stanceCtx: null,
      trickFacts: { wasTrumpCut: false, speakerWon: false, notablePlay: false },
    });
    expect(line === null || !/هاي إلنا/.test(line.text)).toBe(true);
  });

  it("الكبة إلنا (تباهٍ) لا تقال بعد الخسارة", () => {
    const line = selectDialogueLine({
      personaId: "jihad",
      category: "trump",
      mood: "excited",
      importance: 40,
      recentTexts: [],
      rng: zero,
      stanceCtx: null,
      trickFacts: { wasTrumpCut: false, speakerWon: false, notablePlay: false },
    });
    expect(line === null || !/الكبة/.test(line.text)).toBe(true);
  });

  it("محفوظ: قطع حقيقي رابح لا يُسكِت الفئة (لا تجويع)", () => {
    const line = selectDialogueLine({
      personaId: "walid",
      category: "trump",
      mood: "happy",
      importance: 40,
      recentTexts: [],
      rng: zero,
      stanceCtx: null,
      trickFacts: { wasTrumpCut: true, speakerWon: true, notablePlay: true },
    });
    // بقطع حقيقي وفوز، تبقى سطور trump متاحة (لا صمت شامل).
    expect(line).not.toBeNull();
  });
});

describe("مديح الخصم النادر (روح رياضية بسقف)", () => {
  it("بلا لعبة مميزة: مديح الخاسر محظور حتى مع ميزانية", () => {
    resetChatDirector();
    const line = selectDialogueLine({
      personaId: "walid",
      category: "trick",
      mood: "happy",
      importance: 30,
      recentTexts: [],
      rng: zero,
      stanceCtx: null,
      trickFacts: { wasTrumpCut: false, speakerWon: false, notablePlay: false },
    });
    expect(line).toBeNull();
  });

  it("ميزانية مستنفدة: مديح مميز محظور بعد النفاد", () => {
    resetChatDirector();
    consumeCrossPraise();
    consumeCrossPraise();
    expect(crossPraiseLeft()).toBe(0);
    const line = selectDialogueLine({
      personaId: "walid",
      category: "trick",
      mood: "happy",
      importance: 30,
      recentTexts: [],
      rng: zero,
      stanceCtx: null,
      trickFacts: { wasTrumpCut: false, speakerWon: false, notablePlay: true },
    });
    expect(line).toBeNull();
  });

  it("محفوظ: مميز + ميزانية → مديح مسموح (روح نادرة لا spam)", () => {
    resetChatDirector();
    expect(crossPraiseLeft()).toBe(CROSS_PRAISE_MATCH_CAP);
    const line = selectDialogueLine({
      personaId: "walid",
      category: "trick",
      mood: "happy",
      importance: 30,
      recentTexts: [],
      rng: zero,
      stanceCtx: null,
      trickFacts: { wasTrumpCut: false, speakerWon: false, notablePlay: true },
    });
    expect(line).not.toBeNull();
    expect(/لطشة|حلوة/.test(line!.text)).toBe(true);
  });

  it("الميزانية: 2 ثم تنفد (سقف المباراة)", () => {
    resetChatDirector();
    expect(crossPraiseLeft()).toBe(2);
    expect(consumeCrossPraise()).toBe(true);
    expect(crossPraiseLeft()).toBe(1);
    expect(consumeCrossPraise()).toBe(true);
    expect(crossPraiseLeft()).toBe(0);
    expect(consumeCrossPraise()).toBe(false);
  });
});

describe("توجيه المخاطَب من السطر (لا الشريك دائمًا)", () => {
  it("سطر opponent يُوجَّه لخصم (لا للشريك) — هاي إلنا للخصم", () => {
    const state = stateFor();
    // وليد (2) فريق 0 مع البشري (0) — الخصمان 1 و3، والبشري شريك لا خصم.
    // الفائز خصم → الفائز (مخاطبة الفاعل). الفائز شريك → البشري الخصم.
    expect(resolveTargetSeat("opponent", 2, state, 1)).toBe(1);
    expect(resolveTargetSeat("opponent", 1, state, 2)).toBe(2);
    expect(resolveTargetSeat("opponent", 1, state, 3)).toBe(0);
    expect(resolveTargetSeat("partner", 2, state)).toBe(0);
    expect(resolveTargetSeat("table", 2, state)).toBeNull();
  });

  it("التوجيه مربوط في مسار الافتتاحية (لا شريك ثابت)", () => {
    expect(read("lib/tarneeb/chat/moments.ts")).toContain("resolveTargetSeat");
    expect(read("lib/tarneeb/chat/moments.ts")).toContain("consumeCrossPraise");
  });
});
