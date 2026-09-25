import { describe, expect, it } from "vitest";

import { GameSession } from "../lib/tarneeb/game-session";
import { legalCards, resolveTrick } from "../lib/tarneeb/engine";
import type { Seat, Suit } from "../lib/tarneeb/types";

const HOST = { hostSeat: 0 as Seat };

function seatNames(): Record<Seat, { name: string; isHuman: boolean }> {
  return {
    0: { name: "مضيف", isHuman: true },
    1: { name: "أول", isHuman: true },
    2: { name: "ثان", isHuman: true },
    3: { name: "ثالث", isHuman: true },
  };
}

function freshSession(): GameSession {
  const session = new GameSession({ targetScore: 31 });
  const names = seatNames();
  ([0, 1, 2, 3] as Seat[]).forEach((seat) => session.joinSeat(seat, names[seat].name, `player-${seat}`));
  session.startMatch(seatNames());
  return session;
}

function longestSuit(session: GameSession, seat: Seat): Suit {
  const counts: Record<Suit, number> = { spades: 0, hearts: 0, clubs: 0, diamonds: 0 };
  session.state.players[seat].hand.forEach((card) => {
    counts[card.suit] += 1;
  });
  return (Object.keys(counts) as Suit[]).sort((a, b) => counts[b] - counts[a])[0];
}

/** مزايدة حتمية: المقعد 0 يطلب 7 أول فرصة، والبقية تمرر دائمًا. */
function driveBidding(session: GameSession): void {
  const tag = `r${session.state.round}`;
  let guard = 0;
  while (session.state.phase === "bidding" && guard++ < 24) {
    const seat = session.state.bidding.currentPlayer;
    const bid = seat === 0 && session.state.bidding.highestBid === null ? 7 : null;
    const result = session.handleIntent(seat, { type: "bid", bid }, `bid-${tag}-${guard}`);
    expect(result.success).toBe(true);
  }
  expect(session.state.phase).toBe("trump");
  const bidder = session.state.bidding.highestBidder!;
  const trump = session.handleIntent(bidder, { type: "trump", suit: longestSuit(session, bidder) }, `trump-${tag}`);
  expect(trump.success).toBe(true);
  expect(session.state.phase).toBe("playing");
}

function currentSeat(session: GameSession): Seat {
  const trick = session.state.trick;
  return trick.plays.length === 0 ? trick.leaderId : ((trick.plays.at(-1)!.playerId + 1) % 4 as Seat);
}

function playOneTrick(session: GameSession): void {
  for (let i = 0; i < 4; i++) {
    const seat = currentSeat(session);
    const [card] = legalCards(session.state.players[seat].hand, session.state.trick);
    const result = session.handleIntent(seat, { type: "playCard", cardId: card.id }, `play-${session.state.round}-${session.state.matchLog.tricks.length}-${i}`);
    expect(result.success).toBe(true);
  }
  // اللمة 13 الأخيرة تحسم الجولة مباشرة بدل المرور بـtrickResult.
  expect(["trickResult", "roundResult"]).toContain(session.state.phase);
}

function playFullRound(session: GameSession): void {
  driveBidding(session);
  for (let trick = 0; trick < 13; trick++) {
    playOneTrick(session);
    if (session.state.phase !== "trickResult") break;
    const advanced = session.handleIntent(0, { type: "nextTrick" }, `next-${session.state.round}-${trick}`, HOST);
    expect(advanced.success).toBe(true);
  }
  expect(session.state.phase).toBe("roundResult");
}

describe("حراسة بدء المباراة (BUG-03)", () => {
  it("المضيف يبدأ غرفة الانتظار مرة واحدة فقط", () => {
    const session = freshSession();
    expect(session.state.round).toBe(1);
    const before = JSON.stringify({ scores: session.state.scores, round: session.state.round });
    session.startMatch(seatNames());
    session.startMatch(seatNames());
    expect(JSON.stringify({ scores: session.state.scores, round: session.state.round })).toBe(before);
    expect(session.events.filter((e) => e.eventType === "match_started")).toHaveLength(1);
  });
});

describe("صلاحية التقدم (BUG-04/05)", () => {
  it("غير المضيف لا يقدم اللمّة ولا الجولة", () => {
    const session = freshSession();
    driveBidding(session);
    playOneTrick(session);
    expect(session.handleIntent(1, { type: "nextTrick" }, "x1", HOST).success).toBe(false);
    expect(session.handleIntent(2, { type: "nextTrick" }, "x2", HOST).success).toBe(false);
    expect(session.handleIntent(3, { type: "nextTrick" }, "x3", HOST).success).toBe(false);
    expect(session.state.phase).toBe("trickResult");
  });

  it("المضيف يقدم، وبدون صلاحية يُرفض حتى المضيف", () => {
    const session = freshSession();
    driveBidding(session);
    playOneTrick(session);
    expect(session.handleIntent(0, { type: "nextTrick" }, "x0").success).toBe(false);
    expect(session.handleIntent(0, { type: "nextTrick" }, "x0b", HOST).success).toBe(true);
    expect(session.state.phase).toBe("playing");
  });

  it("الطور الخاطئ يرفض التقدم", () => {
    const session = freshSession();
    expect(session.handleIntent(0, { type: "nextTrick" }, "w1", HOST).success).toBe(false);
    expect(session.handleIntent(0, { type: "nextRound" }, "w2", HOST).success).toBe(false);
  });
});

describe("نهائية المباراة المكتملة (BUG-06)", () => {
  it("المكتملة ترفض الجولة التالية وتجمد النتيجة والفائز", () => {
    const session = freshSession();
    let guard = 0;
    while (session.state.status !== "completed" && guard++ < 60) {
      if (session.state.phase === "roundResult") {
        const advanced = session.handleIntent(0, { type: "nextRound" }, `nr-${guard}`, HOST);
        expect(advanced.success).toBe(true);
      } else {
        playFullRound(session);
      }
    }
    expect(session.state.status).toBe("completed");
    const scores = JSON.stringify(session.state.scores);
    const round = session.state.round;
    const tricks = session.state.matchLog.tricks.length;
    const hands = session.state.players.map((p) => p.hand.length).join(",");
    const rejected = session.handleIntent(0, { type: "nextRound" }, "nr-after", HOST);
    expect(rejected.success).toBe(false);
    expect(JSON.stringify(session.state.scores)).toBe(scores);
    expect(session.state.round).toBe(round);
    expect(session.state.matchLog.tricks.length).toBe(tricks);
    expect(session.state.players.map((p) => p.hand.length).join(",")).toBe(hands);
  });
});

describe("أحداث الجولة واللمم (BUG-14/15/16)", () => {
  it("تسلسل الجولات: match_started ثم round_started فقط", () => {
    const session = freshSession();
    playFullRound(session);
    session.handleIntent(0, { type: "nextRound" }, "nr-e", HOST);
    const types = session.events.map((e) => e.eventType);
    expect(types.filter((t) => t === "match_started")).toHaveLength(1);
    expect(types.filter((t) => t === "round_started")).toHaveLength(1);
    expect(types.indexOf("match_started")).toBeLessThan(types.indexOf("round_started"));
  });

  it("أرقام اللمم 1..13 والفائزون صحاح", () => {
    const session = freshSession();
    driveBidding(session);
    for (let trick = 0; trick < 13; trick++) {
      playOneTrick(session);
      if (session.state.phase === "trickResult") {
        session.handleIntent(0, { type: "nextTrick" }, `t-${trick}`, HOST);
      }
    }
    const logged = session.state.matchLog.tricks;
    expect(logged.map((t) => t.trickNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    for (const entry of logged) {
      const recomputed = resolveTrick(
        { leaderId: entry.plays[0].playerId, leadSuit: entry.plays[0].card.suit, plays: entry.plays.map((p) => ({ playerId: p.playerId, card: p.card })) },
        session.state.bidding.trumpSuit!,
      );
      expect(entry.winnerId).toBe(recomputed.winnerId);
    }
  });

  it("تسلسل الأحداث رتيب مستقل عن تسلسل الحالة", () => {
    const session = freshSession();
    const eventSeqs = session.events.map((e) => e.sequence);
    expect(eventSeqs[0]).toBe(1);
    expect(eventSeqs.every((seq, i) => seq === i + 1)).toBe(true);
    // بعد البدء: 6 أحداث (إنشاء + 4 انضمام + بدء) مقابل تسلسل حالة 1 من المحرك
    expect(session.events.length).toBe(6);
    expect(session.state.sequence).toBe(1);
    playFullRound(session);
    const after = session.events.map((e) => e.sequence);
    expect(after.every((seq, i) => seq === i + 1)).toBe(true);
  });
});

describe("منع تكرار الطلبات (BUG-11)", () => {
  it("نفس المزايدة مرتين لا تسجل مرتين", () => {
    const session = freshSession();
    const seat = session.state.bidding.currentPlayer;
    const before = session.state.bidding.bids.length;
    expect(session.handleIntent(seat, { type: "bid", bid: null }, "dup-bid").success).toBe(true);
    expect(session.handleIntent(seat, { type: "bid", bid: null }, "dup-bid").success).toBe(true);
    expect(session.state.bidding.bids.length).toBe(before + 1);
  });

  it("نفس الورقة مرتين لا تُلعب مرتين", () => {
    const session = freshSession();
    driveBidding(session);
    const seat = currentSeat(session);
    const [card] = legalCards(session.state.players[seat].hand, session.state.trick);
    const handBefore = session.state.players[seat].hand.length;
    expect(session.handleIntent(seat, { type: "playCard", cardId: card.id }, "dup-play").success).toBe(true);
    expect(session.handleIntent(seat, { type: "playCard", cardId: card.id }, "dup-play").success).toBe(true);
    expect(session.state.players[seat].hand.length).toBe(handBefore - 1);
  });

  it("تكرار nextTrick لا يقدم أكثر من مرة", () => {
    const session = freshSession();
    driveBidding(session);
    playOneTrick(session);
    expect(session.handleIntent(0, { type: "nextTrick" }, "dup-next", HOST).success).toBe(true);
    expect(session.handleIntent(0, { type: "nextTrick" }, "dup-next", HOST).success).toBe(true);
    expect(session.state.phase).toBe("playing");
    expect(session.state.trick.plays.length).toBe(0);
  });
});

describe("إعادة الاتصال والمهلة (BUG-08)", () => {
  it("التوكن الصالح يستعيد المقعد والحالة", () => {
    const session = freshSession();
    const before = session.getSession(2)!;
    expect(session.disconnectPlayer(2)).toBe(true);
    const result = session.reconnectPlayer(2, before.reconnectToken);
    expect(result.success).toBe(true);
    expect(session.getSession(2)?.playerId).toBe(before.playerId);
    expect(session.getSession(2)?.connected).toBe(true);
  });

  it("التوكن الخاطئ والمنتهي مرفوضان", () => {
    const session = freshSession();
    expect(session.reconnectPlayer(2, "WRONG").success).toBe(false);
    const expiring = new GameSession({ reconnectGraceMs: -1 });
    ([0, 1, 2, 3] as Seat[]).forEach((seat) => expiring.joinSeat(seat, `p${seat}`, `player-${seat}`));
    expiring.disconnectPlayer(1);
    const token = expiring.getSession(1)!.reconnectToken;
    expect(expiring.reconnectPlayer(1, token).success).toBe(false);
    expect(expiring.getSession(1)?.connected).toBe(false);
  });
});
