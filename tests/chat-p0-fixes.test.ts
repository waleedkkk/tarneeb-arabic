import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import {
  commitSpokenLine,
  evaluateTrickMoment,
  registerSpokenTurn,
  resetChatDirector,
  revalidateBanterTicket,
  revalidateEmojiTicket,
  scheduleBanterReply,
  scheduleEmojiReaction,
} from "../lib/tarneeb/chat";
import { advanceTrick, DEFAULT_SETTINGS } from "../lib/tarneeb/engine";
import { rotateSeat } from "../lib/tarneeb/local-room-utils";
import { createRoomSession } from "../lib/tarneeb/network/room-session";
import { makeRoomEnvelope, type RoomEnvelope, type RoomMessage } from "../lib/tarneeb/network/protocol-v2";
import type { RoomTransport, RoomTransportHandlers } from "../lib/tarneeb/network/room-transport";
import type { MatchState, Rank, ResolvedTrick, Seat, Suit } from "../lib/tarneeb/types";

const zero = () => 0;
const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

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

function trickResultState(): MatchState {
  const last: ResolvedTrick = {
    leaderId: 0 as Seat,
    leadSuit: "spades",
    plays: [
      { playerId: 0 as Seat, card: card("a", "spades", 5) },
      { playerId: 1 as Seat, card: card("b", "spades", 7) },
      { playerId: 2 as Seat, card: card("c", "hearts", 12) },
      { playerId: 3 as Seat, card: card("d", "spades", 9) },
    ],
    winnerId: 2 as Seat,
  };
  return {
    matchId: "m-p0",
    matchMode: "solo",
    phase: "trickResult",
    status: "active",
    round: 1,
    players: [
      { id: 0, name: "أنت", seat: 0, team: 0, hand: [], handCount: 3, isHuman: true },
      { id: 1, name: "حسن", seat: 1, team: 1, hand: [], handCount: 3, isHuman: false, personaId: "hassan" },
      { id: 2, name: "ليان", seat: 2, team: 0, hand: [], handCount: 3, isHuman: false, personaId: "layaan" },
      { id: 3, name: "جهاد", seat: 3, team: 1, hand: [], handCount: 3, isHuman: false, personaId: "jihad" },
    ],
    bidding: {
      currentPlayer: 0,
      highestBid: 9,
      highestBidder: 1,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: "hearts",
    },
    trick: { leaderId: 0, leadSuit: "spades", plays: last.plays },
    lastTrick: last,
    tricksWon: { 0: 3, 1: 3 },
    scores: { 0: 0, 1: 0 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 10,
    roundSummary: null,
    matchLog: { bids: [], tricks: Array.from({ length: 10 }, (_, k) => trickEntry(k + 1, 2 as Seat)) },
  };
}

beforeEach(() => {
  resetChatDirector();
});

describe("P0.1 — تذاكر المزاح والإيموجي تصمد بعد التقدم التلقائي (trickResult → playing)", () => {
  it("تذكرة المزاح تبقى صالحة بعد advanceTrick وتُبطل فقط عند حسم لطشة جديدة أو تغيير طور مختلف", () => {
    const state = trickResultState();
    const opener = evaluateTrickMoment({ state, lastTrick: state.lastTrick! }, zero);
    expect(opener.shouldSpeak).toBe(true);
    commitSpokenLine(opener.speaker!, opener.category!, opener.text!, state.round);
    registerSpokenTurn(opener.speaker!, opener.category!, opener.target, opener.intent, opener.importance, state);

    const ticket = scheduleBanterReply({ state }, zero);
    expect(ticket).not.toBeNull();
    expect(revalidateBanterTicket(ticket!, state)).toBe(true);

    // بعد 1250ms يُنفَّذ advanceTrick فيغيّر phase إلى playing ويُصفّر lastTrick.
    const afterAdvance = advanceTrick(state);
    expect(afterAdvance.phase).toBe("playing");
    expect(afterAdvance.lastTrick).toBeNull();
    expect(revalidateBanterTicket(ticket!, afterAdvance)).toBe(true);

    // عند اكتمال اللطشة التالية (trickCount يزداد) تُبطل التذكرة.
    const afterNextTrick: MatchState = {
      ...afterAdvance,
      phase: "trickResult",
      matchLog: { ...afterAdvance.matchLog, tricks: [...afterAdvance.matchLog.tricks, trickEntry(11, 1 as Seat)] },
    };
    expect(revalidateBanterTicket(ticket!, afterNextTrick)).toBe(false);

    // الانتقال لنتيجة الجولة أو الحكم يُبطل التذكرة.
    expect(revalidateBanterTicket(ticket!, { ...afterAdvance, phase: "roundResult" })).toBe(false);
    expect(revalidateBanterTicket(ticket!, { ...afterAdvance, phase: "trump" })).toBe(false);
  });

  it("تذكرة الإيموجي تصمد بعد advanceTrick وبعد اكتمال لطشة جديدة، وتُبطل عند الخروج من طور اللعب", () => {
    // تغيّر العقد (مباراة التحقق الثانية): الرد الاجتماعي على رسالة
    // اللاعب لا على لمّة بعينها، فتقدّم لمّة أثناء الانتظار لم يعد
    // يُبطله — التقدّم التلقائي 1250ms كان يلغي الردود كلها تقريباً.
    // ما يُبطله: خروج من طور اللعب أو جولة جديدة أو فقاعة تدخلت.
    const state = trickResultState();
    state.players[2].personaId = "humam";
    const ticket = scheduleEmojiReaction({ state, emoji: "😂", senderId: 0 as Seat }, zero);
    expect(ticket).not.toBeNull();

    const afterAdvance = advanceTrick(state);
    expect(revalidateEmojiTicket(ticket!, afterAdvance)).toBe(true);

    const afterNextTrick: MatchState = {
      ...afterAdvance,
      matchLog: { ...afterAdvance.matchLog, tricks: [...afterAdvance.matchLog.tricks, trickEntry(11, 1 as Seat)] },
    };
    expect(revalidateEmojiTicket(ticket!, afterNextTrick)).toBe(true);
    expect(revalidateEmojiTicket(ticket!, { ...afterAdvance, phase: "trump" })).toBe(false);
    expect(revalidateEmojiTicket(ticket!, { ...afterAdvance, phase: "roundResult" })).toBe(false);
  });
});

describe("P0.3 — تدوير مقاعد الدردشة الجماعية وبث المضيف وWebRTC", () => {
  it("RoomSession يدوّر speakerSeat لكل ضيف وفق منظوره المحلي (host=0 يظهر للضيف1 عند المقعد 3 وللضيف2 عند 2)", async () => {
    let handlers: RoomTransportHandlers | null = null;
    const sentTo: Array<{ peerId: string; message: RoomMessage }> = [];
    const transport: RoomTransport = {
      roomId: "room-chat-rot",
      peerId: "host-peer",
      role: "host",
      status: "ready",
      setHandlers(next) {
        handlers = next;
      },
      async connect() {},
      send: () => true,
      sendTo: (peerId, env: RoomEnvelope) => {
        sentTo.push({ peerId, message: env.message });
        return true;
      },
      getPeers: () => [],
      close: () => undefined,
    };

    const hostReceived: Array<{ speakerSeat: Seat; text: string; emoji: string }> = [];
    const session = createRoomSession({
      roomId: "room-chat-rot",
      peerId: "host-peer",
      role: "host",
      playerName: "المضيف",
      transport,
      onChatMessage: (m) => hostReceived.push(m),
    });
    await session.connect();

    let seq = 0;
    const deliver = (senderId: string, message: RoomMessage) => {
      handlers?.onMessage?.(makeRoomEnvelope("room-chat-rot", senderId, seq++, message));
    };

    // انضمام ضيفين: guest-a يحجز مقعد 1، guest-b يحجز مقعد 2.
    deliver("guest-a", { type: "hello", role: "guest", name: "ضيف 1", peerId: "guest-a" });
    deliver("guest-b", { type: "hello", role: "guest", name: "ضيف 2", peerId: "guest-b" });

    // 1) المضيف (0) يرسل دردشة: تصل guest-a بمقعد 3 وتصل guest-b بمقعد 2.
    sentTo.length = 0;
    expect(session.sendChat("كفو والله!", "👏")).toBe(true);
    expect(sentTo.find((x) => x.peerId === "guest-a" && x.message.type === "chat")?.message).toMatchObject({
      type: "chat",
      speakerSeat: rotateSeat(0, 1),
    });
    expect(sentTo.find((x) => x.peerId === "guest-b" && x.message.type === "chat")?.message).toMatchObject({
      type: "chat",
      speakerSeat: rotateSeat(0, 2),
    });

    // 2) guest-a (1) يرسل دردشة: تصل المضيف بمقعد 1، وتصل guest-b بمقعد 3، ولا تُعاد لـ guest-a.
    sentTo.length = 0;
    deliver("guest-a", { type: "chat", text: "ملعوبة بذكاء!", emoji: "🎯" });
    expect(hostReceived).toEqual([{ speakerSeat: 1, text: "ملعوبة بذكاء!", emoji: "🎯" }]);
    expect(sentTo.some((x) => x.peerId === "guest-a" && x.message.type === "chat")).toBe(false);
    expect(sentTo.find((x) => x.peerId === "guest-b" && x.message.type === "chat")?.message).toMatchObject({
      type: "chat",
      speakerSeat: rotateSeat(1, 2),
    });
  });

  it("ربط WebRTC وبث المضيف في LAN التقليدي وحفظ chatMuted وتعليق العقد العالي", () => {
    expect(DEFAULT_SETTINGS.chatMuted).toBe(false);
    const localRoom = read("lib/tarneeb/local-room-context.tsx");
    expect(localRoom).toContain("rotateSeat(0, viewerSeat)");
    expect(localRoom).toContain("rotateSeat(seat, viewerSeat)");

    const rtcRoom = read("lib/tarneeb/rtc-room-context.tsx");
    expect(rtcRoom).toContain("onChatMessage:");
    expect(rtcRoom).toContain("latestChatMessage");
    expect(rtcRoom).toContain("sendChat");

    const indexScreen = read("app/(tabs)/index.tsx");
    expect(indexScreen).toContain("if (rtcIsActive) rtc.sendChat(text, emoji)");
    expect(indexScreen).toContain(
      "isOnlineMatch ? latestOnlineReaction : rtcIsActive ? rtc.latestChatMessage : isLocalNetworkMatch ? room.latestChatMessage : null",
    );
    expect(indexScreen).toContain("chatMuted={game.settings.chatMuted}");

    const table = read("components/tarneeb/table.tsx");
    expect(table).toContain("clearPendingChatTimers");
    expect(table).toContain("lastEvaluatedBidKey");
    expect(table).toContain("highestBidder");
  });
});
