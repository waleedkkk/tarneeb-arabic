/**
 * اختبارات إصلاحات مباراة التحقق الثانية (2026-12-25) — المشاكل التسع.
 * كل اختبار هنا يستنسخ عرضاً حياً موثقاً في
 * `~/workspace/tarneeb-playtest2/issues.md` قبل إصلاحه.
 */
import { beforeEach, describe, expect, it } from "vitest";

import { readFileSync } from "fs";
import { join } from "path";
import {
  evaluateRoundMoment,
  memory,
  resetChatDirector,
  revalidateEmojiTicket,
  scheduleEmojiReaction,
} from "../lib/tarneeb/chat";
import { advanceTrick, createHomeState, createRound, legalCards, playCard } from "../lib/tarneeb/engine";
import { getPersonaLibrary } from "../lib/tarneeb/persona-dialogue";
import type { MatchState, Seat, Suit } from "../lib/tarneeb/types";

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

/**
 * حالة الجولة 5 من مباراة التحقق الثانية: الطالب بشري (مقعد 0) طلب 7♥
 * وحقق 8–5؛ الفريق الفائز هو فريق البشري، والبوت الفائز الوحيد هو
 * الشريك عبد السلام (مقعد 2). الخصمان حسن (1) وجهاد (3).
 */
function round5State(): MatchState {
  const personas = [null, "hassan", "abdulsalam", "jihad"];
  return {
    matchId: "pt2-r5",
    matchMode: "solo",
    phase: "roundResult",
    status: "roundResult",
    round: 5,
    players: [0, 1, 2, 3].map((id) => ({
      id: id as Seat,
      name: ["أنت", "حسن", "عبد السلام", "جهاد"][id],
      seat: id as Seat,
      team: (id % 2) as 0 | 1,
      hand: [],
      handCount: 0,
      isHuman: id === 0,
      personaId: personas[id] ?? undefined,
    })),
    bidding: {
      currentPlayer: 0 as Seat,
      highestBid: 7,
      highestBidder: 0 as Seat,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: "hearts" as Suit,
    },
    trick: { leaderId: 0 as Seat, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 8, 1: 5 },
    scores: { 0: 25, 1: 10 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 1,
    roundSummary: null,
    matchLog: { bids: [], tricks: [] },
  };
}

beforeEach(() => {
  resetChatDirector();
});

describe("الخلل 4 — فقاعة نهاية الجولة المفقودة (الجولة 5)", () => {
  it("لا تصمت لحظة نهاية الجولة حين تكون بركة المتكلم الأول فارغة وبوت آخر قادر على الكلام", () => {
    const state = round5State();
    // إعادة بناء ذاكرة المخرج كما كانت لحظة نهاية الجولة 5:
    // - الشريك الفائز (عبد السلام) تكلم عند اللمّة 13 للتو → تبريد المتكلم
    //   يمنعه (راحة 2 < 4).
    // - جهاد تكلم آخر مرة منذ زمن (راحة كبيرة) فيُختار أولاً، لكن سطر
    //   خسارته الوحيد «راحت الجولة من إيدينا.» قيل بالجولة 4 وما زال في
    //   السجل — فبركته فارغة.
    // - حسن متاح (راحة 5) وسطر خسارته «راحت الجولة 😅» غير مستعمل.
    memory.matchId = "pt2-r5";
    memory.roundNo = 5;
    memory.clock = 20;
    memory.lastSpeakerEvent = { 1: 16, 2: 19, 3: 0 };
    memory.lastCategoryEvent = { round: 0 };
    memory.recentTexts = ["راحت الجولة من إيدينا."];

    let spoke = false;
    for (let seed = 1; seed <= 10; seed++) {
      const res = evaluateRoundMoment({ state }, mulberry(seed));
      if (res.shouldSpeak) {
        spoke = true;
        expect(res.category).toBe("round");
        expect(res.text).not.toBeNull();
        expect(res.text).not.toBe("راحت الجولة من إيدينا.");
      }
    }
    expect(spoke).toBe(true);
  });
});

describe("الخلل 6 — «انخطفت 😏» بصيغة مبنية للمجهول تُقرأ كخسارة", () => {  it("لا سطر فوز بصيغة ضحية مبهمة: «انخطفت» وحدها اختفت، وبقيت صيغة الفائز «انخطفت منهم»", () => {
    // السطر كان سطر فوز (requires winnerTeam) لكن صيغته المبنية للمجهول
    // تُقرأ كحسرة خاسر («انخطفت مني») — فظهر للفاحص وكأنه قيل بعد خسارة
    // لمّة. الصياغة الجديدة فاعلها الفائز صراحةً، و«خطفناها 😏» تبقى
    // مرادفها الواضح. العدد الكلي للمكتبة لا يتغير (إعادة صياغة لا حذف).
    const personas = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"];
    for (const persona of personas) {
      const texts = getPersonaLibrary(persona).map((line) => line.text);
      expect(texts).not.toContain("انخطفت 😏");
    }
    const hassan = getPersonaLibrary("hassan");
    const fixed = hassan.find((line) => line.text === "انخطفت منهم 😏");
    expect(fixed).toBeDefined();
    expect(fixed!.category).toBe("trick");
    expect(fixed!.requires?.winnerTeam).toBe(true);
  });
});

describe("الخلل 5 — تكرار سطور نهاية الجولة عبر الجولات", () => {
  it("سطر نهاية جولة قيل بالجولة 4 لا يتكرر بالجولة 5 حتى بعد انزلاقه خارج السجل", () => {
    const state = round5State();
    // جهاد قال «راحت الجولة من إيدينا.» بالجولة 4 (فريقه خاسر)؛ السطر
    // انزلق خارج recentTexts لكن lastSpokenRound ما زال يذكره.
    memory.matchId = "pt2-r5";
    memory.roundNo = 5;
    memory.clock = 20;
    memory.lastSpokenRound = { "راحت الجولة من إيدينا.": 4 };
    memory.lastSpeakerEvent = { 1: 17, 2: 0, 3: 0 };
    memory.lastCategoryEvent = { round: 0 };
    memory.recentTexts = [];

    let spoke = false;
    for (let seed = 1; seed <= 10; seed++) {
      const res = evaluateRoundMoment({ state }, mulberry(seed));
      expect(res.shouldSpeak).toBe(true);
      expect(res.text).not.toBe("راحت الجولة من إيدينا.");
      if (res.shouldSpeak) spoke = true;
    }
    expect(spoke).toBe(true);
  });
});

describe("الخلل 3 — نافذة الترقية لا تحجب شاشة النتيجة", () => {
  it("LevelUpModal تُركَّب في فرعي الرئيسية والمزايدة (لا داخل RoundResult)", () => {
    // كانت النافذة تُركَّب داخل RoundResult فتغطي النتيجة فور الفوز.
    // الآن تعيش في الرئيسية (لترقية اللغز اليومي والعودة بعد المباراة)
    // وفي طور المزايدة — فلا تحجب النتيجة ولا تقاطع اللعب.
    const source = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    expect(source.match(/<LevelUpModal \/>/g)?.length).toBe(2);
    const homeAt = source.indexOf('state.phase === "home"');
    const biddingAt = source.indexOf('state.phase === "bidding"');
    const trumpAt = source.indexOf('state.phase === "trump"');
    expect(homeAt).toBeGreaterThan(-1);
    expect(biddingAt).toBeGreaterThan(homeAt);
    expect(trumpAt).toBeGreaterThan(biddingAt);
    expect(source.slice(homeAt, biddingAt)).toContain("<LevelUpModal />");
    expect(source.slice(biddingAt, trumpAt)).toContain("<LevelUpModal />");
    const roundResultAt = source.indexOf("function RoundResult");
    const roundResultEnd = source.indexOf("\n}\n", roundResultAt);
    const roundResultBody = source.slice(roundResultAt, roundResultEnd);
    expect(roundResultBody).not.toContain("<LevelUpModal />");
  });
});

describe("الخلل 1 — الدردشة من اللاعب بلا أي رد", () => {
  it("رد الإيموجي يبقى صالحاً بعد تقدّم لمّة أثناء الانتظار (سبب الصمت الحي)", () => {
    // إعادة بناء سيناريو مباراة التحقق الثانية: اللاعب أرسل «كفو والله!»
    // (👏) بالجولة 2؛ خلال مهلة الرد تقدّمت لمّة (التقدّم التلقائي
    // 1250ms) فألغت التذكرة الصارمة القديمة الرد بصمت. الآن التقدّم
    // لا يُبطل الرد الاجتماعي — الجولة وطور اللعب هما الحد.
    const zero = () => 0;
    let state = createRound(createHomeState(), true);
    state = {
      ...state,
      phase: "playing",
      bidding: { ...state.bidding, highestBidder: 0, highestBid: 7, trumpSuit: "spades" },
      trick: { leaderId: 0, leadSuit: null, plays: [] },
    };
    const ticket = scheduleEmojiReaction({ state, emoji: "👏", text: "كفو والله!", senderId: 0 }, zero);
    expect(ticket).not.toBeNull();
    // لمّة كاملة + تقدّم أثناء الانتظار.
    for (let seat = 0; seat < 4; seat++) {
      const legal = legalCards(state.players[seat].hand, state.trick);
      state = playCard(state, seat as Seat, legal[0].id);
    }
    expect(state.phase).toBe("trickResult");
    state = advanceTrick(state);
    expect(state.phase).toBe("playing");
    expect(revalidateEmojiTicket(ticket!, state)).toBe(true);
  });
});

describe("الخلل 7 — حقل الرسالة الحرة غائب بالعرض الضيق", () => {
  it("تذييل حوار المجلس يعرض حقل الرسالة الحرة في اللعب المحلي أيضاً (لا بشرط الشبكة)", () => {
    // كان التذييل مشروطاً بـ isNetworkMatch فلا حقل رسالة حرة إطلاقاً
    // في اللعب الفردي — ولوحة الردود السريعة وحدها لا تكفي. الآن
    // التذييل دائم، والإرسال المحلي يمر عبر triggerHumanEmote نفسه
    // (فلتر + محدد معدل + رد شريك).
    const source = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(source).not.toContain("footer={isNetworkMatch ?");
    expect(source).toContain("handleSendChatText");
    expect(source).toContain('placeholder={isNetworkMatch ? "اكتب رسالة قصيرة للأصدقاء…" : "اكتب رسالة قصيرة…"}');
  });
});
