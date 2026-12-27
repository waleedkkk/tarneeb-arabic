import { describe, expect, it } from "vitest";
import { analyzeFreeTextMessage, normalizeArabicChatInput } from "../lib/tarneeb/chat/free-text";
import type { MatchState, Seat } from "../lib/tarneeb/types";

function makeTableState(): MatchState {
  return {
    matchId: "ft-1",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round: 1,
    players: [
      { id: 0, seat: 0, team: 0, name: "وليد خالد", isHuman: true, hand: [], handCount: 10 },
      { id: 1, seat: 1, team: 1, name: "همام", isHuman: false, personaId: "humam", hand: [], handCount: 10 },
      { id: 2, seat: 2, team: 0, name: "أبو العز", isHuman: false, personaId: "custom-1", hand: [], handCount: 10 },
      { id: 3, seat: 3, team: 1, name: "رانيا", isHuman: false, personaId: "rania", hand: [], handCount: 10 },
    ],
    bidding: {
      currentPlayer: 0,
      highestBid: 8,
      highestBidder: 0,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: "hearts",
    },
    trick: { leaderId: 0, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 2, 1: 1 },
    scores: { 0: 10, 1: 8 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 1,
    roundSummary: null,
    matchLog: { bids: [], tricks: [] },
  };
}

describe("normalizeArabicChatInput", () => {
  it("collapses stretched letters without corrupting natural double letters (Review Focus #2)", () => {
    expect(normalizeArabicChatInput("لعيييب")).toBe("لعيب");
    expect(normalizeArabicChatInput("فناااان")).toBe("فنان");
    expect(normalizeArabicChatInput("انتووو ضعاااف")).toBe("انتو ضعاف");
    expect(normalizeArabicChatInput("تعلّموا اللعب")).toBe("تعلمو اللعب");
    expect(normalizeArabicChatInput("والله ممتاز")).toBe("والله ممتاز");
    expect(normalizeArabicChatInput("هههههه")).toBe("هه");
  });
});

describe("analyzeFreeTextMessage", () => {
  const state = makeTableState();

  it("classifies praise with stretched letters and defaults addressee to partner", () => {
    for (const msg of ["لعيب", "لعيييب", "فناان", "أنت معلم", "انت معلممم", "والله وحش 👏"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("praise");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
      expect(res.confidence, msg).toBeGreaterThanOrEqual(0.8);
    }
  });

  it("routes named player messages directly to that seat", () => {
    const toOpponent = analyzeFreeTextMessage("لعيييب يا همام", state, 0 as Seat);
    expect(toOpponent.intent).toBe("praise");
    expect(toOpponent.addressee).toEqual({ kind: "seat", seat: 1 });

    const toCustomPartner = analyzeFreeTextMessage("ركز يا أبو العز", state, 0 as Seat);
    expect(toCustomPartner.intent).toBe("focus");
    expect(toCustomPartner.addressee).toEqual({ kind: "seat", seat: 2 });

    const toFemaleOpponent = analyzeFreeTextMessage("مرحبا يا رانيا", state, 0 as Seat);
    expect(toFemaleOpponent.intent).toBe("greeting");
    expect(toFemaleOpponent.addressee).toEqual({ kind: "seat", seat: 3 });

    const genericNamedState: MatchState = {
      ...state,
      players: state.players.map((p) => (p.seat === 1 ? { ...p, name: "p1", personaId: "humam" } : p)),
    };
    const viaPersonaId = analyzeFreeTextMessage("لعيب يا همام", genericNamedState, 0 as Seat);
    expect(viaPersonaId.addressee).toEqual({ kind: "seat", seat: 1 });
  });

  it("classifies partner focus requests", () => {
    for (const msg of ["ركز معي", "ركّز معي", "صحصح", "انتبه للورق", "شو بتلعب"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("focus");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }
  });

  it("classifies opponent taunts and routes strictly to opponents", () => {
    for (const msg of [
      "انتو ضعاف",
      "إنتوا ضعاااف",
      "ما بتعرفو تلعبو",
      "تعلموا اللعب",
      "تعلمو اللعب",
      "سهلين والله",
      "بنكسركم",
    ]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("taunt");
      expect(res.addressee, msg).toEqual({ kind: "opponents" });
    }
  });

  it("handles negated praise without misclassifying as praise (Review Focus #1)", () => {
    const singularNeg = analyzeFreeTextMessage("مش لعيب", state, 0 as Seat);
    expect(singularNeg.intent).toBe("focus");
    expect(singularNeg.addressee).toEqual({ kind: "partner" });

    const singularDontKnow = analyzeFreeTextMessage("ما بتعرف تلعب", state, 0 as Seat);
    expect(singularDontKnow.intent).toBe("focus");
    expect(singularDontKnow.addressee).toEqual({ kind: "partner" });

    const pluralNeg = analyzeFreeTextMessage("ما بتعرفوا تلعبوا", state, 0 as Seat);
    expect(pluralNeg.intent).toBe("taunt");
    expect(pluralNeg.addressee).toEqual({ kind: "opponents" });
  });

  it("classifies tactical card/suit coaching as tactical rather than hurry (Review Focus #5)", () => {
    for (const msg of ["العب كبة", "اسحب الطرنيب", "قص بستوني", "افتح ديناري", "ارمي الشيخ"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("tactical");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }
  });

  it("covers apology, greeting, hurry, laugh, embedded emoji, and low-confidence fallback", () => {
    expect(analyzeFreeTextMessage("آسف غلطتي", state, 0).intent).toBe("apology");
    expect(analyzeFreeTextMessage("مساء الخير شباب", state, 0).intent).toBe("greeting");
    expect(analyzeFreeTextMessage("يلا العبوا بسرعة", state, 0).intent).toBe("hurry");

    const laugh = analyzeFreeTextMessage("هههههه حلوة 😂", state, 0);
    expect(laugh.intent).toBe("laugh");
    expect(laugh.embeddedEmoji).toBe("😂");

    const unknown = analyzeFreeTextMessage("شو رأيكم بالجو اليوم", state, 0);
    expect(unknown.intent).toBe("fallback");
    expect(unknown.confidence).toBeLessThan(0.5);
  });

  it("routes plural opponent criticisms like شو بتلعبوا and حرام عليكم to taunt/opponents (Review Issue #1)", () => {
    for (const msg of ["شو بتلعبوا", "انتو شو بتلعبوا", "شو عملتوا", "حرام عليكم", "حرام عليكو"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("taunt");
      expect(res.addressee, msg).toEqual({ kind: "opponents" });
    }
  });

  it("preserves idiomatic praise with ما/لا while catching Palestinian -ش verb negations (Review Issue #2)", () => {
    for (const msg of ["ما شاء الله لعيب", "ما شاء الله عليك", "ما قصرت يا بطل", "لا يعلى عليك يا فنان"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("praise");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }

    for (const msg of ["بتعرفش تلعب", "ما بتعرفش تلعب", "بتعرفش تلعب يا شاطر"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("focus");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }

    const pluralSh = analyzeFreeTextMessage("بتعرفوش تلعبوا", state, 0 as Seat);
    expect(pluralSh.intent).toBe("taunt");
    expect(pluralSh.addressee).toEqual({ kind: "opponents" });
  });

  it("classifies tactical coaching with attached prepositions or negative imperatives (Review Issue #3)", () => {
    for (const msg of ["العب بالكبة", "قص بالطرنيب", "يلا لا تلعب كبة", "انا معي شيخ البستوني"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("tactical");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }
  });

  it("routes plural/opponent praise like انتو لعيبة and انتو معلمين to opponents (Review Issue #4)", () => {
    for (const msg of ["انتو لعيبة", "انتو معلمين", "والله انتو وحوش", "كفو يا خصم"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("praise");
      expect(res.addressee, msg).toEqual({ kind: "opponents" });
    }
  });

  it("recognizes expanded Levantine/Palestinian vocabulary across praise, focus, taunt, apology, hurry, laugh, and tactical", () => {
    for (const msg of ["ملك والله", "يا برنس", "دكتور باللعب", "حريييف", "يسعد قلبك", "بيضت الوجه", "ذيب"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("praise");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }

    for (const msg of ["وين مخك", "مالك اليوم", "شكلك نايم", "عد الورق", "عمهلك شوي", "بلاش تسرع", "ليش قصيت"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("focus");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }

    for (const msg of ["استسلموا", "انسحبوا احسن", "روحوا ناموا", "صفر عالشمال", "اكلتوها", "مسحنا الطاولة", "مبتدئين"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("taunt");
      expect(res.addressee, msg).toEqual({ kind: "opponents" });
    }

    for (const msg of ["انجبرت ارميها", "ما كان معي غيرها", "خربطت بالورقة", "العتب عالنظر", "سهيت شوي"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("apology");
    }

    for (const msg of ["ارمي عاد", "نمنا يا جماعة", "زهقنا يلا", "طولتوا كثير"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("hurry");
    }

    for (const msg of ["متت ضحك", "يقطع شرك", "lol", "hahaha"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("laugh");
    }

    for (const msg of ["لا تقص", "ارمي صغير", "عيد النوع", "وفر الطرنيب"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("tactical");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }
  });

  it("classifies luck complaints and distinguishes own bad hand from accusing opponents of luck", () => {
    for (const msg of ["ورقي ميت", "حظي زفت", "ما معي ورق", "معيش ولا آص", "شو هالحظ", "التوزيعة ظالمة"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("luck");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }

    for (const msg of ["حظكم نار", "ماشية معكم بالحظ", "محظوظين والله", "الورق كله معكم"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("luck");
      expect(res.addressee, msg).toEqual({ kind: "opponents" });
    }
  });

  it("classifies shock/disbelief, team cheers, hospitality, and good_game farewells", () => {
    for (const msg of ["أوف!", "مستحيييل!", "مش معقول", "كيف قصها؟!", "يا ساتر", "انقصت الأكة", "🤯"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("shock");
    }

    for (const msg of ["كسرناهم", "طار طلبهم", "جبناها", "الجولة إلنا", "ولعت الطاولة", "مسيطرين"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("cheer");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }

    for (const msg of ["وين القهوة", "بدنا كاسة شاي", "صب القهوة", "أحلى سهرة"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("hospitality");
    }

    for (const msg of ["لعبة حلوة", "فرصة سعيدة", "تصبحوا على خير", "شكرا عاللعب", "gg"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("good_game");
    }
  });

  it("classifies live round questions (trump, contract, score) without colliding with tactical nouns", () => {
    for (const msg of ["شو الطرنيب؟", "ايش الحكم؟", "الطرنيب شو", "شو نوع الحكم"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("game_query");
      expect(res.queryTopic, msg).toBe("trump");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }

    for (const msg of ["كم الطلب؟", "قديش الطلب", "مين طالب؟", "على مين الطلب"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("game_query");
      expect(res.queryTopic, msg).toBe("contract");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }

    for (const msg of ["كم النتيجة؟", "قديش السكور", "كم لطشة معنا", "كم أكلنا"]) {
      const res = analyzeFreeTextMessage(msg, state, 0 as Seat);
      expect(res.intent, msg).toBe("game_query");
      expect(res.queryTopic, msg).toBe("score");
      expect(res.addressee, msg).toEqual({ kind: "partner" });
    }
  });
});
