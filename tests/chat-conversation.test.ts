import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it } from "vitest";

import {
  commitBanterReply,
  commitSpokenLine,
  deriveReplyIntent,
  deriveReplyIntents,
  evaluateBidMoment,
  evaluateEmojiMoment,
  evaluateTrickMoment,
  extractSpokenFirstName,
  openerIntentFor,
  registerSpokenTurn,
  revalidateBanterTicket,
  resetChatDirector,
  scheduleBanterReply,
  selectDialogueLine,
} from "../lib/tarneeb/chat";
import { getPersonaLibrary } from "../lib/tarneeb/persona-dialogue";
import type { MatchState, Rank, ResolvedTrick, Seat, Suit } from "../lib/tarneeb/types";

const zero = () => 0;
const seq = (vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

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

function quietTrick(n: number): ResolvedTrick {
  return lastTrick(1 as Seat, [
    { playerId: 1 as Seat, card: card(`q${n}a`, "spades", 5) },
    { playerId: 2 as Seat, card: card(`q${n}b`, "spades", 7) },
  ], "spades");
}

/** لمّة مسروقة: قطع حكم ضد عقد الطالب — مشاكسة مضمونة السياق. */
function stolenState(): MatchState {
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
  return state;
}

function stolenTrick(): ResolvedTrick {
  return lastTrick(2 as Seat, [
    { playerId: 0 as Seat, card: card("a", "spades", 5) },
    { playerId: 2 as Seat, card: card("b", "hearts", 12) },
  ], "spades");
}

beforeEach(() => {
  resetChatDirector();
});

describe("خيط مزاح كامل: مشاكس → تحدٍّ → رد ثم صمت", () => {
  it("Scenario A بثلاث فقاعات ثم توقف حتمي", () => {
    const state = stolenState();
    const opener = evaluateTrickMoment({ state, lastTrick: stolenTrick() }, zero);
    expect(opener.shouldSpeak).toBe(true);
    expect(opener.speaker).toBe(1);
    expect(opener.category).toBe("teasing");
    // تحدّي الخصم يُوجَّه للفاعل (السارق وليد 2) لا للشريك — إصلاح توجيه الهدف.
    expect(opener.target).toBe(2);
    expect(opener.intent).toBe("TEASE");
    // الطاولة تفعل ما تفعله emitBotBubble: تسجيل الدور لفتح الخيط.
    registerSpokenTurn(opener.speaker!, opener.category!, opener.target, opener.intent, opener.importance, state);

    const reply1 = scheduleBanterReply({ state }, zero);
    expect(reply1).not.toBeNull();
    expect(reply1!.speaker).toBe(3);
    expect(reply1!.target).toBe(1);
    expect(reply1!.text).toBe("استنى الدور الجاي 😏");
    commitBanterReply(reply1!);

    const reply2 = scheduleBanterReply({ state }, zero);
    expect(reply2).not.toBeNull();
    expect(reply2!.speaker).toBe(1);
    expect(reply2!.target).toBe(3);
    expect(reply2!.text).toBe("محظوظ؟ شوف ورقك الأول 😏");
    commitBanterReply(reply2!);

    // العمق الأقصى (3) — الرابع صمت والخيط مغلق.
    expect(scheduleBanterReply({ state }, zero)).toBeNull();
    expect(scheduleBanterReply({ state }, zero)).toBeNull();
  });
});

describe("الرفض المشروع للرد", () => {
  it("الهادئ لا يرد على المشاكسة (نية null = صمت)", () => {
    expect(
      deriveReplyIntent("teasing", { teasing: 1, humor: 2, emotionality: 3, seriousness: 9 }, { teasing: 7, seriousness: 3 }),
    ).toBeNull();
    const state = stolenState();
    state.players[3].personaId = "layaan";
    const opener = evaluateTrickMoment({ state, lastTrick: stolenTrick() }, zero);
    expect(opener.shouldSpeak).toBe(true);
    registerSpokenTurn(opener.speaker!, opener.category!, opener.target, opener.intent, opener.importance, state);
    expect(scheduleBanterReply({ state }, zero)).toBeNull();
  });

  it("نية الافتتاحية من الفئة حتمية", () => {
    expect(openerIntentFor("teasing")).toBe("TEASE");
    expect(openerIntentFor("opponent")).toBe("CHALLENGE");
    expect(openerIntentFor("humor")).toBe("LAUGH");
    expect(openerIntentFor("success")).toBe("PRAISE");
    expect(openerIntentFor("partner")).toBe("PRAISE");
    expect(openerIntentFor("mistake")).toBe("DEFEND");
    expect(openerIntentFor("trick")).toBe("REMARK");
  });

  it("المستفز يستدرج التحدي والمرح يضحك", () => {
    const teaser = { teasing: 7, seriousness: 3 };
    expect(
      deriveReplyIntent("teasing", { teasing: 6, humor: 5, emotionality: 7, seriousness: 4 }, teaser),
    ).toBe("CHALLENGE");
    expect(
      deriveReplyIntent("teasing", { teasing: 7, humor: 7, emotionality: 6, seriousness: 3 }, { teasing: 2, seriousness: 5 }),
    ).toBe("TEASE_BACK");
    expect(
      deriveReplyIntent("humor", { teasing: 1, humor: 2, emotionality: 3, seriousness: 9 }, { teasing: 1, seriousness: 9 }),
    ).toBe("AGREE");
  });

  it("النوايا البديلة مرتبة: العقد يقبل الموافقة ثم المدح ثم الضحك", () => {
    const serious = { teasing: 2, humor: 2, emotionality: 3, seriousness: 9 };
    expect(deriveReplyIntents("contract", serious, { teasing: 1, seriousness: 5 })).toEqual([
      "AGREE",
      "PRAISE",
      "LAUGH",
    ]);
    expect(
      deriveReplyIntents("success", { teasing: 6, humor: 5, emotionality: 7, seriousness: 4 }, { teasing: 1, seriousness: 5 })[0],
    ).toBe("PRAISE");
    expect(deriveReplyIntents("teasing", serious, { teasing: 1, seriousness: 9 })).toEqual([]);
  });
});

describe("رد على افتتاحية عقد (مزايدة عالية)", () => {
  it("طلب 10 يفتح خيطًا ويرد الشريك ضاحكًا", () => {
    const state = baseState();
    const opener = evaluateBidMoment({ state, bidderId: 1 as Seat, bid: 10 }, zero);
    expect(opener.shouldSpeak).toBe(true);
    expect(opener.category).toBe("contract");
    registerSpokenTurn(opener.speaker!, opener.category!, opener.target, opener.intent, opener.importance, state);
    const reply = scheduleBanterReply({ state }, zero);
    expect(reply).not.toBeNull();
    expect(reply!.speaker).toBe(1);
    expect(reply!.target).toBe(3);
    expect(reply!.text).toBe("هههه، قوية 😂");
  });

  it("صمت المزايدة يحمل الأهمية الحقيقية (لا صفرًا مضللًا)", () => {
    const state = baseState();
    const first = evaluateBidMoment({ state, bidderId: 1 as Seat, bid: 10 }, zero);
    expect(first.shouldSpeak).toBe(true);
    commitSpokenLine(first.speaker!, first.category!, first.text!, state.round);
    const second = evaluateBidMoment({ state, bidderId: 1 as Seat, bid: 12 }, zero);
    expect(second.shouldSpeak).toBe(false);
    expect(second.importance).toBe(60);
  });
});

describe("نهاية الخيط", () => {
  function openThread() {
    const state = stolenState();
    const opener = evaluateTrickMoment({ state, lastTrick: stolenTrick() }, zero);
    expect(opener.shouldSpeak).toBe(true);
    registerSpokenTurn(opener.speaker!, opener.category!, opener.target, opener.intent, opener.importance, state);
    return state;
  }

  it("حدث HIGH يقطع المزاح", () => {
    const state = openThread();
    const epicState = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 9, highestBidder: 1 as Seat,
        activeSeats: { 0: false, 1: true, 2: false, 3: false },
        bids: [], trumpSuit: "hearts",
      },
      tricksWon: { 0: 5, 1: 0 },
      matchLog: { bids: [], tricks: Array.from({ length: 8 }, (_, i) => trickEntry(i + 1, 0 as Seat)) },
    });
    const big = evaluateTrickMoment({
      state: epicState,
      lastTrick: lastTrick(0 as Seat, [
        { playerId: 2 as Seat, card: card("a", "clubs", 7) },
        { playerId: 0 as Seat, card: card("b", "clubs", 12) },
      ], "clubs"),
    }, zero);
    expect(big.importance).toBeGreaterThanOrEqual(60);
    expect(scheduleBanterReply({ state: epicState }, zero)).toBeNull();
  });

  it("انتهاء العمر (TTL) يغلق الخيط", () => {
    const state = openThread();
    for (let i = 0; i < 9; i++) evaluateTrickMoment({ state, lastTrick: quietTrick(i) }, zero);
    expect(scheduleBanterReply({ state }, zero)).toBeNull();
  });
});

describe("تذاكر المحادثة وسباقاتها", () => {
  function openTicket() {
    const state = stolenState();
    const opener = evaluateTrickMoment({ state, lastTrick: stolenTrick() }, zero);
    registerSpokenTurn(opener.speaker!, opener.category!, opener.target, opener.intent, opener.importance, state);
    const ticket = scheduleBanterReply({ state }, zero);
    expect(ticket).not.toBeNull();
    return { state, ticket: ticket! };
  }

  it("تذكرة برقم مجهول أو طور مختلف مرفوضة", () => {
    const { state, ticket } = openTicket();
    expect(revalidateBanterTicket(ticket, state)).toBe(true);
    expect(revalidateBanterTicket({ ...ticket, id: 424242 }, state)).toBe(false);
    expect(revalidateBanterTicket(ticket, { ...state, phase: "trump" })).toBe(false);
  });

  it("فقاعة أحدث أو لمّة جديدة تبطل الرد المعلق", () => {
    const { state, ticket } = openTicket();
    commitSpokenLine(2, "trump", "نص متأخر من لمّة");
    expect(revalidateBanterTicket(ticket, state)).toBe(false);
  });
});

describe("مخاطبة اللاعب بالاسم", () => {
  it("سطر الاسم يُعوَّض فقط عند توفر اسم حقيقي", () => {
    const named = selectDialogueLine({
      personaId: "walid", category: "partner", mood: "happy", importance: 58,
      recentTexts: [], rng: () => 0.99, speakerName: "وليد",
    });
    expect(named).not.toBeNull();
    expect(named!.text).toContain("وليد");
    const anonymous = selectDialogueLine({
      personaId: "walid", category: "partner", mood: "happy", importance: 58,
      recentTexts: [], rng: () => 0.99, speakerName: null,
    });
    expect(anonymous).not.toBeNull();
    expect(anonymous!.text).not.toContain("وليد");
    expect(anonymous!.text).not.toContain("{name}");
  });

  it("رد الإيموجي يخاطب المرسل باسمه والاسم يتغير بتغير الجلسة", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 7, highestBidder: 1 as Seat,
        activeSeats: { 0: true, 1: false, 2: true, 3: false },
        bids: [], trumpSuit: "hearts",
      },
      tricksWon: { 0: 0, 1: 7 },
      matchLog: { bids: [], tricks: Array.from({ length: 10 }, (_, k) => trickEntry(k + 1, 1 as Seat)) },
      lastTrick: lastTrick(1 as Seat, [
        { playerId: 1 as Seat, card: card("z1", "spades", 5) },
        { playerId: 3 as Seat, card: card("z2", "spades", 9) },
      ], "spades"),
    });
    state.players[2].personaId = "humam";
    const first = evaluateEmojiMoment({ state, emoji: "😂", senderId: 0 as Seat, humanName: "وليد" }, seq([0.1, 0]));
    expect(first.shouldSpeak).toBe(true);
    expect(first.target).toBe(0);
    expect(first.text).toContain("وليد");

    resetChatDirector();
    const second = evaluateEmojiMoment({ state, emoji: "😂", senderId: 0 as Seat, humanName: "كريم" }, seq([0.1, 0]));
    expect(second.shouldSpeak).toBe(true);
    expect(second.text).toContain("كريم");
    expect(second.text).not.toBe(first.text);
  });

  it("extractSpokenFirstName ينادي بالاسم الأول فقط ويحفظ الكنى والأسماء المركّبة الشائعة", () => {
    expect(extractSpokenFirstName("وليد خالد")).toBe("وليد");
    expect(extractSpokenFirstName("وليد خالد قيطه")).toBe("وليد");
    expect(extractSpokenFirstName("سارة علي")).toBe("سارة");
    expect(extractSpokenFirstName("Waleed Khaled")).toBe("Waleed");
    expect(extractSpokenFirstName("أبو خالد قيطه")).toBe("أبو خالد");
    expect(extractSpokenFirstName("أم أحمد علي")).toBe("أم أحمد");
    expect(extractSpokenFirstName("عبد الله أحمد")).toBe("عبد الله");
    expect(extractSpokenFirstName("عبد الرحمن محمود")).toBe("عبد الرحمن");
    expect(extractSpokenFirstName("نور الدين خالد")).toBe("نور الدين");
    expect(extractSpokenFirstName("أنت")).toBeNull();
    expect(extractSpokenFirstName("لاعب طرنيب")).toBeNull();
    expect(extractSpokenFirstName("   ")).toBeNull();
    expect(extractSpokenFirstName(undefined)).toBeNull();
  });

  it("رد البوت على اسم كامل ينادي اللاعب باسمه الأول فقط", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0 as Seat, highestBid: 7, highestBidder: 1 as Seat,
        activeSeats: { 0: true, 1: false, 2: true, 3: false },
        bids: [], trumpSuit: "hearts",
      },
      tricksWon: { 0: 0, 1: 7 },
      matchLog: { bids: [], tricks: Array.from({ length: 10 }, (_, k) => trickEntry(k + 1, 1 as Seat)) },
      lastTrick: lastTrick(1 as Seat, [
        { playerId: 1 as Seat, card: card("z1", "spades", 5) },
        { playerId: 3 as Seat, card: card("z2", "spades", 9) },
      ], "spades"),
    });
    state.players[2].personaId = "humam";
    const result = evaluateEmojiMoment({ state, emoji: "😂", senderId: 0 as Seat, humanName: "وليد خالد" }, seq([0.1, 0]));
    expect(result.shouldSpeak).toBe(true);
    expect(result.text).toContain("وليد");
    expect(result.text).not.toContain("وليد خالد");
    expect(result.text).not.toContain("خالد");
  });

  it("لا اسم ثابت في كود الحوار", () => {
    const root = join(process.cwd(), "lib", "tarneeb");
    const sources = ["persona-dialogue.ts", "chat-types.ts"].map((f) =>
      readFileSync(join(root, f), "utf8"),
    );
    sources.push(
      ...["state", "context", "speakers", "lines", "moments", "social", "tickets", "relationship", "campaign-lines", "index"].map((f) =>
        readFileSync(join(root, "chat", `${f}.ts`), "utf8"),
      ),
    );
    // أسماء حرفية داخل نصوص الكود (لا تطابق أجزاء كلمات مثل "توليد").
    const hardcodedName = /"(وليد|كريم|محمد|أحمد|فاطمة)"/;
    for (const src of sources) {
      expect(src).not.toMatch(hardcodedName);
    }
    const table = readFileSync(join(process.cwd(), "components", "tarneeb", "table.tsx"), "utf8");
    expect(table).not.toMatch(hardcodedName);
    expect(table).toContain("loadPlayerProfile");
  });
});

describe("انعدام المسارات الجانبية", () => {
  it("table.tsx بلا 65% وبلا ردود ثابتة — المخرج فقط", () => {
    const table = readFileSync(join(process.cwd(), "components", "tarneeb", "table.tsx"), "utf8");
    expect(table).not.toMatch(/Math\.random\(\) < 0\.65/);
    // رد البوت الثابت حُذف؛ زر الإيموجي الخاص باللاعب ("معوضة بالجايات!") باقٍ — واجهة unchanged.
    expect(table).not.toContain("معك وسندك");
    expect(table).not.toContain("getRoundTeamStatus");
    expect(table).toContain("scheduleEmojiReaction");
    expect(table).toContain("scheduleBanterReply");
    expect(table).toContain("emitBotBubble");
  });
});

describe("المكتبة محفوظة", () => {
  it("إجمالي الأسطر = 429 سياقية جديدة فقط (بلا قديم)", () => {
    const personas = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"];
    const total = personas.reduce((sum, p) => sum + getPersonaLibrary(p).length, 0);
    expect(total).toBe(429);
  });

  it("خطوط الرد لا تتسرب لفقاعات اللعب المباشرة", () => {
    const personas = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"];
    const expected: Record<string, number> = {
      walid: 3, jihad: 3, layaan: 2, hassan: 3, rania: 2, abdulsalam: 2, humam: 4,
    };
    for (const p of personas) {
      const replyLines = getPersonaLibrary(p).filter((l) => l.intent !== undefined);
      expect(replyLines.length).toBe(expected[p]);
    }
    // مسار اللعب (نية null) لا يختار سطر رد أبدًا حتى باحتمال 1.
    const picked = selectDialogueLine({
      personaId: "hassan", category: "teasing", mood: "teasing", importance: 70,
      recentTexts: [], rng: () => 0.999,
    });
    expect(picked).not.toBeNull();
    expect(picked!.intent).toBeUndefined();
  });
});
