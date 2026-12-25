import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { advanceTrick, createDeck, createHomeState, createRound, legalCards, playCard, selectTrump, submitBid } from "../lib/tarneeb/engine";
import {
  collectSweepOpacity,
  getCurrentTrickNumber,
  getHumanTurnHint,
  getIllegalCardReason,
  getPlayableCardIds,
  getPreviousTrickCaption,
  getTrickHistoryBadgeCount,
  isHumanTurn,
} from "../lib/tarneeb/table-display";
import type { Card, MatchState, Seat, Trick } from "../lib/tarneeb/types";

const DECK = createDeck();

function playingState(leaderId: Seat, plays: Trick["plays"]): MatchState {
  const base = createRound(createHomeState(), true);
  return {
    ...base,
    phase: "playing",
    bidding: { ...base.bidding, highestBidder: 0, highestBid: 7, trumpSuit: "spades" },
    trick: { leaderId, leadSuit: plays.length > 0 ? plays[0].card.suit : null, plays },
  };
}

function trickPlays(leaderId: Seat, count: number): Trick["plays"] {
  return Array.from({ length: count }, (_, i) => ({
    playerId: ((leaderId + i) % 4) as Seat,
    card: DECK[(leaderId + i) % DECK.length],
  }));
}

function logEntry(trickNumber: number, winnerId: Seat, winnerName: string, winningCard: Card) {
  const names = ["أنت", "وليد", "جهاد", "رانيا"];
  return {
    trickNumber,
    winnerId,
    winnerName,
    plays: ([0, 1, 2, 3] as Seat[]).map((seat) => ({
      playerId: seat,
      playerName: names[seat],
      card: seat === winnerId ? winningCard : DECK[seat],
    })),
  };
}

describe("لافتة الدور (isHumanTurn / getHumanTurnHint)", () => {
  it("تظهر عند قيادة البشري للّمّة (طاولة فارغة)", () => {
    const state = playingState(0, []);
    expect(isHumanTurn(state)).toBe(true);
    expect(getHumanTurnHint(state)).toBe("دورك في اللعب");
  });

  it("تظهر أيضاً عند دور متابعة — وهذا ما كان مكسوراً", () => {
    // قائد بوت لعب ورقة (أو ورقتان)، فالدور يعود للبشري وورقة على الطاولة.
    // عدد الأوراق يُختار بحيث يكون التالي في الترتيب هو المقعد 0.
    const cases: Array<[Seat, number]> = [[1, 3], [2, 2], [3, 1]];
    for (const [leader, count] of cases) {
      const plays = trickPlays(leader, count);
      const state = playingState(leader, plays);
      expect(isHumanTurn(state)).toBe(true);
      expect(getHumanTurnHint(state)).toBe("دورك في اللعب — تابع اللون");
    }
  });

  it("لا تظهر عند دور بوت — بأي عدد أوراق على الطاولة", () => {
    for (const leader of [0, 1, 2, 3] as Seat[]) {
      for (const count of [0, 1, 2]) {
        const plays = trickPlays(leader, count);
        const state = playingState(leader, plays);
        const nextSeat = ((leader + count) % 4) as Seat;
        expect(isHumanTurn(state)).toBe(nextSeat === 0);
        expect(getHumanTurnHint(state)).toBe(nextSeat === 0 ? (count > 0 ? "دورك في اللعب — تابع اللون" : "دورك في اللعب") : null);
      }
    }
  });

  it("لا تظهر خارج طور اللعب", () => {
    const base = playingState(0, []);
    expect(getHumanTurnHint({ ...base, phase: "trickResult" })).toBeNull();
    expect(getHumanTurnHint({ ...base, phase: "bidding" })).toBeNull();
  });

  it("الأوراق القانونية تُحسب فقط أثناء دور البشري", () => {
    const base = playingState(3, trickPlays(3, 1));
    const leadSuit = base.trick.plays[0].card.suit;
    const hand = DECK.filter((card) => card.suit === leadSuit).slice(0, 3)
      .concat(DECK.filter((card) => card.suit !== leadSuit).slice(0, 3));
    const state = { ...base, players: base.players.map((p, i) => (i === 0 ? { ...p, hand } : p)) };
    expect(getPlayableCardIds(state)).toEqual(
      legalCards(hand, base.trick).map((card) => card.id),
    );
    expect(getPlayableCardIds({ ...state, trick: { ...state.trick, leaderId: 1, plays: trickPlays(1, 1) } })).toEqual([]);
  });
});

describe("رقم اللمّة الجارية (getCurrentTrickNumber)", () => {
  it("أثناء اللعب = المكتملات + 1", () => {
    const base = playingState(0, []);
    expect(getCurrentTrickNumber(base)).toBe(1);
    const withLog = { ...base, matchLog: { bids: [], tricks: Array.from({ length: 7 }, (_, i) => logEntry(i + 1, 0, "أنت", DECK[10])) } };
    expect(getCurrentTrickNumber(withLog)).toBe(8);
  });

  it("أثناء trickResult = رقم اللمّة المكتملة للتو", () => {
    const base = playingState(0, []);
    const withLog = { ...base, phase: "trickResult" as const, matchLog: { bids: [], tricks: Array.from({ length: 7 }, (_, i) => logEntry(i + 1, 0, "أنت", DECK[10])) } };
    expect(getCurrentTrickNumber(withLog)).toBe(7);
  });

  it("خارج اللعب = لا رقم", () => {
    const base = playingState(0, []);
    expect(getCurrentTrickNumber({ ...base, phase: "bidding" })).toBeNull();
    expect(getCurrentTrickNumber({ ...base, phase: "roundResult" })).toBeNull();
  });
});

describe("سطر اللمّة السابقة (getPreviousTrickCaption)", () => {
  it("يُظهر الفائز وورقة الحسم من سجل اللطوش عند الطاولة الفارغة", () => {
    const winningCard = DECK.find((card) => card.suit === "hearts" && card.rank === 12)!;
    const base = playingState(2, []);
    const state = { ...base, matchLog: { bids: [], tricks: [logEntry(7, 2, "جهاد", winningCard)] } };
    const caption = getPreviousTrickCaption(state);
    expect(caption).toContain("اللطشة 7 من 13");
    expect(caption).toContain("جهاد");
    expect(caption).toContain("Q♥");
  });

  it("يبقى ظاهراً طوال اللمّة التالية (لا يومض في الطاولة الفارغة فقط)، ويختفي بلا سجل", () => {
    // القيد القديم (طاولة فارغة) جعل السطر يومض لحظة واحدة قبل ورقة
    // القائد البوت، فلم يُرَ في اللعب الحي أبداً — رغم أن الكود كان
    // «يعمل». الآن يبقى حتى اكتمال اللمّة التالية (طور trickResult).
    const winningCard = DECK[10];
    const base = playingState(2, []);
    const withLog = { ...base, matchLog: { bids: [], tricks: [logEntry(7, 2, "جهاد", winningCard)] } };
    expect(getPreviousTrickCaption(withLog)).not.toBeNull();
    expect(getPreviousTrickCaption({ ...withLog, trick: { ...withLog.trick, plays: trickPlays(2, 1) } })).not.toBeNull();
    expect(getPreviousTrickCaption({ ...withLog, trick: { ...withLog.trick, plays: trickPlays(2, 3) } })).not.toBeNull();
    expect(getPreviousTrickCaption({ ...withLog, phase: "trickResult" })).toBeNull();
    expect(getPreviousTrickCaption(base)).toBeNull();
  });

  it("انحدار: بعد لمّة كاملة + تقدّم، السطر والرقم يبقيان صحيحين رغم أن lastTrick صُفّر", () => {
    let state = createRound(createHomeState(), true);
    state = {
      ...state,
      phase: "playing",
      bidding: { ...state.bidding, highestBidder: 0, highestBid: 7, trumpSuit: "spades" },
      trick: { leaderId: 0, leadSuit: null, plays: [] },
    };
    // العب لمّة كاملة بأوراق قانونية حسب الدور.
    for (let seat = 0; seat < 4; seat++) {
      const legal = legalCards(state.players[seat].hand, state.trick);
      state = playCard(state, seat as Seat, legal[0].id);
    }
    expect(state.phase).toBe("trickResult");
    expect(state.lastTrick).not.toBeNull();
    const winnerName = state.players[state.lastTrick!.winnerId].name;
    const advanced = advanceTrick(state);
    expect(advanced.phase).toBe("playing");
    expect(advanced.lastTrick).toBeNull();
    expect(advanced.matchLog.tricks).toHaveLength(1);
    expect(getCurrentTrickNumber(advanced)).toBe(2);
    const caption = getPreviousTrickCaption(advanced);
    expect(caption).toContain("اللطشة 1 من 13");
    expect(caption).toContain(winnerName);
  });
});

describe("الخلل 2 — تغذية راجعة عند النقر على ورقة غير قانونية (getIllegalCardReason)", () => {
  it("ورقة من لون آخر مع وجود لون القيادة في اليد → «يجب متابعة لون …»", () => {
    const base = playingState(3, trickPlays(3, 1));
    const leadSuit = base.trick.plays[0].card.suit;
    const leadCard = DECK.find((card) => card.suit === leadSuit)!;
    const offSuit = DECK.find((card) => card.suit !== leadSuit)!;
    const hand = [leadCard, offSuit];
    const state = { ...base, players: base.players.map((p, i) => (i === 0 ? { ...p, hand } : p)) };
    // الدور دور البشري: القائد مقعد 3 ولعب ورقة واحدة → التالي مقعد 0.
    expect(isHumanTurn(state)).toBe(true);
    expect(getIllegalCardReason(state, offSuit.id)).toContain("يجب متابعة لون");
    expect(getIllegalCardReason(state, leadCard.id)).toBeNull();
  });

  it("خارج الدور → «انتظر دورك»، وخارج طور اللعب → بلا تلميح", () => {
    const base = playingState(1, trickPlays(1, 1));
    const hand = DECK.slice(0, 3);
    const state = { ...base, players: base.players.map((p, i) => (i === 0 ? { ...p, hand } : p)) };
    expect(isHumanTurn(state)).toBe(false);
    expect(getIllegalCardReason(state, hand[0].id)).toBe("انتظر دورك");
    expect(getIllegalCardReason({ ...state, phase: "trickResult" }, hand[0].id)).toBeNull();
  });
});

describe("انحدار عرض لافتة الدور في table.tsx", () => {
  it("اللافتة تظهر في كل دور بشري (قيادة أو متابعة) عبر getHumanTurnHint — بلا قيد الطاولة الفارغة وبلا عناصر #66", () => {
    // القيد القديم `plays.length === 0 && humanTurn` جعل اللافتة تغيب
    // ~20 ثانية في دور متابعة (ج1 لمّة 8 في المباراة 4) رغم أن الدور
    // كان دور اللاعب. اللافتة الآن نص نقي من الحالة في كل دور بشري.
    const source = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(source).toContain("const turnHint = getHumanTurnHint(state);");
    expect(source).toContain("{turnHint ? (");
    expect(source).not.toContain("state.trick.plays.length === 0 && humanTurn");
    // ولا تعود العناصر التي أزالها PR #66:
    expect(source).not.toContain("prevTrickCaption");
    expect(source).not.toContain("trickNumberPill");
    expect(source).not.toContain("humanTurnPill");
    expect(source).not.toContain("highlightedCardIds");

    const cardSource = readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");
    expect(cardSource).not.toContain("highlightedCard");

    const indexSource = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    expect(indexSource).not.toContain("roundBubbleCard");
    expect(indexSource).toContain("emitRoundMomentBubble");
  });

  it("الخلل 8 — تلميح «اضغط مجددًا لرمي …» بمسافة مضمونة قبل اسم الورقة", () => {
    // JSX يحذف المسافة في نهاية سطر نصي قبل تعبير {…}، فكان التلميح
    // يُعرض «لرمي4♠» بلا مسافة. قالب نصي واحد يضمن المسافة.
    const source = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(source).not.toContain("لرمي {cardLabel(");
    expect(source).toContain("اضغط مجددًا لرمي ${cardLabel(selectedHandCard)}");
  });

  it("الخلل 2 — النقر على ورقة معطلة موصول بتلميح السبب (لا يُبتلع بصمت)", () => {
    const source = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(source).toContain("onIllegalCardPress={handleIllegalCardPress}");
    expect(source).toContain("getIllegalCardReason(stateRef.current, cardId)");
    expect(source).toContain("illegalHint");
    const fanSource = readFileSync(join(process.cwd(), "components/tarneeb/card-fan.tsx"), "utf8");
    expect(fanSource).toContain("onIllegalCardPress");
    expect(fanSource).toContain("onDisabledTap");
  });
});

describe("عدّاد زر السجل (getTrickHistoryBadgeCount)", () => {
  it("أثناء لعب اللمّة N يعرض N (المكتملات + الجارية)، لا N−1", () => {
    // «التأخر بلمّة» في المباراة 4 (ج7: «6» بعد 7 لمّات) وهم قراءة:
    // العدّاد كان يعرض المكتملات فقط، فأثناء لعب اللمّة 7 يعرض 6
    // بينما اللاعب يعدّ اللمّة الجارية. الآن يعرض رقم اللمّة الجارية.
    const base = playingState(0, []);
    expect(getTrickHistoryBadgeCount(base)).toBe(1);
    const withLog = { ...base, matchLog: { bids: [], tricks: Array.from({ length: 6 }, (_, i) => logEntry(i + 1, 0, "أنت", DECK[10])) } };
    expect(getTrickHistoryBadgeCount(withLog)).toBe(7);
    expect(getTrickHistoryBadgeCount({ ...withLog, phase: "bidding" as const })).toBe(6);
  });

  it("أثناء trickResult لا إضافة — اللمّة في السجل أصلاً", () => {
    const base = playingState(0, []);
    const withLog = { ...base, phase: "trickResult" as const, matchLog: { bids: [], tricks: Array.from({ length: 7 }, (_, i) => logEntry(i + 1, 0, "أنت", DECK[10])) } };
    expect(getTrickHistoryBadgeCount(withLog)).toBe(7);
  });

  it("خارج اللعب = المكتملات فقط، وبلا سجل = صفر", () => {
    const base = playingState(0, []);
    expect(getTrickHistoryBadgeCount({ ...base, phase: "bidding" })).toBe(0);
    const withLog = { ...base, phase: "roundResult" as const, matchLog: { bids: [], tricks: Array.from({ length: 13 }, (_, i) => logEntry(i + 1, 0, "أنت", DECK[10])) } };
    expect(getTrickHistoryBadgeCount(withLog)).toBe(13);
  });

  it("انحدار المحرك: matchLog.tricks يساوي اللمّات المكتملة في كل خطوة من جولة كاملة", () => {
    // يثبت أن «التأخر» ليس في المحرك — السجل يُلحق اللمّة لحظة حسمها.
    let state = createRound(createHomeState(), true);
    let guard = 0;
    while (state.phase !== "roundResult" && guard < 500) {
      guard += 1;
      if (state.phase === "bidding") {
        const bidder = state.bidding.currentPlayer;
        state = submitBid(state, bidder, state.bidding.highestBid === null ? 7 : null);
      } else if (state.phase === "trump") {
        state = selectTrump(state, state.bidding.highestBidder as Seat, "spades");
      } else if (state.phase === "playing") {
        const seat = (state.trick.plays.length === 0
          ? state.trick.leaderId
          : ((state.trick.plays.at(-1)!.playerId + 1) % 4) as Seat);
        const card = legalCards(state.players[seat].hand, state.trick)[0];
        const wonBefore = state.tricksWon[0] + state.tricksWon[1];
        state = playCard(state, seat, card.id);
        if (state.phase === "trickResult") {
          expect(state.matchLog.tricks.length).toBe(wonBefore + 1);
          expect(state.matchLog.tricks.length).toBe(state.tricksWon[0] + state.tricksWon[1]);
        }
      } else if (state.phase === "trickResult") {
        state = advanceTrick(state);
      } else {
        break;
      }
    }
    expect(state.phase).toBe("roundResult");
    expect(state.matchLog.tricks.length).toBe(13);
  });
});

describe("تلاشي سحب اللمّة عند الحسم (collectSweepOpacity)", () => {
  it("معتمة تماماً أثناء ثلثي السحب الأولين، وتتلاشى في الثلث الأخير فقط", () => {
    expect(collectSweepOpacity(0)).toBe(1);
    expect(collectSweepOpacity(0.5)).toBe(1);
    expect(collectSweepOpacity(0.65)).toBe(1);
    expect(collectSweepOpacity(0.8)).toBeCloseTo(1 - 0.15 / 0.35, 5);
    expect(collectSweepOpacity(1)).toBe(0);
  });

  it("مضمّنة في TrickCard كما هي في الدالة النقية (الـ worklet لا يستوردها)", () => {
    const source = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(source).toContain("(1 - Math.max(0, (sweep.value - 0.65) / 0.35))");
    expect(source).not.toContain("(1 - sweep.value)");
  });

  it("تقليل الحركة يلغي سحب الحسم وتلاشيه في TrickCard", () => {
    const source = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(source).toContain("reduceMotion = false");
    expect(source).toContain("if (reduceMotion) return;");
    expect(source).toContain("reduceMotion={reduceMotion}");
    expect(source).toContain("useOptionalGame()?.settings.reduceMotion");
  });
});

describe("وضوح رزمة أوراق الخصم (حرف «ط»)", () => {
  it("الرزمتان تعرضان شارة العدّد وتسمية «أوراق … المتبقية» — لا تُقرآن عدّاد لمّات", () => {
    const source = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(source).toContain("showCountBadge accessibilityLabel={`أوراق ${name} المتبقية: ${cards}`}");
    expect(source).not.toContain("showCountBadge={false}");
    const cardSource = readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");
    expect(cardSource).toContain("accessibilityLabel?: string");
  });
});
