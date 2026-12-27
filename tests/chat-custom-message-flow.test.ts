import { beforeEach, describe, expect, it } from "vitest";
import {
  commitSpokenLine,
  evaluateEmojiMoment,
  resetChatDirector,
  scheduleEmojiReaction,
  setChatDensity,
} from "../lib/tarneeb/chat";
import type { MatchState, Seat } from "../lib/tarneeb/types";

const zero = () => 0;

function makeState(
  overrides: Partial<MatchState> = {},
  personas = ["walid", "hassan", "layaan", "humam"],
): MatchState {
  return {
    matchId: "custom-flow-1",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round: 1,
    players: [0, 1, 2, 3].map((id) => ({
      id: id as Seat,
      seat: id as Seat,
      team: (id % 2) as 0 | 1,
      name: id === 0 ? "وليد خالد" : ["أنت", "حسن", "ليان", "همام"][id],
      isHuman: id === 0,
      personaId: id === 0 ? undefined : personas[id],
      hand: [{ id: `h-${id}`, suit: "hearts", rank: 14 }],
      handCount: 1,
    })),
    bidding: {
      currentPlayer: 0,
      highestBid: 8,
      highestBidder: 0,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: "spades",
    },
    trick: { leaderId: 0, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 1, 1: 1 },
    scores: { 0: 6, 1: 14 },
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

beforeEach(() => {
  resetChatDirector();
  setChatDensity("متوازن");
});

describe("custom free-text message flow through Chat Director", () => {
  it("guarantees a reply even from reserved partners (layaan/abdulsalam) on trick 1 and uses first name", () => {
    setChatDensity("هادئ");
    const state = makeState();
    const res = evaluateEmojiMoment(
      { state, emoji: "💬", text: "ركز معي", senderId: 0, humanName: "وليد خالد", isCustomText: true },
      zero,
    );
    expect(res.shouldSpeak).toBe(true);
    expect(res.speaker).toBe(2);
    expect(res.category).toBe("contract");
    expect(res.text).toContain("وليد");
    expect(res.text).not.toContain("وليد خالد");
  });

  it("routes opponent taunts strictly to opponent seats (1 or 3) with score awareness", () => {
    const aheadState = makeState({ scores: { 0: 4, 1: 18 } });
    const aheadRes = evaluateEmojiMoment(
      { state: aheadState, emoji: "💬", text: "انتو ضعاف ما بتعرفو تلعبو", senderId: 0, isCustomText: true },
      zero,
    );
    expect(aheadRes.shouldSpeak).toBe(true);
    expect([1, 3]).toContain(aheadRes.speaker);
    expect(aheadRes.category).toBe("teasing");

    resetChatDirector();
    const behindState = makeState({ scores: { 0: 18, 1: 4 } });
    const behindRes = evaluateEmojiMoment(
      { state: behindState, emoji: "💬", text: "انتو ضعاف ما بتعرفو تلعبو", senderId: 0, isCustomText: true },
      zero,
    );
    expect(behindRes.shouldSpeak).toBe(true);
    expect(behindRes.speaker).toBe(aheadRes.speaker);
    expect(behindRes.text).not.toBe(aheadRes.text);
  });

  it("routes named praise directly to the named opponent seat", () => {
    const state = makeState();
    const res = evaluateEmojiMoment(
      { state, emoji: "💬", text: "لعيييب يا همام", senderId: 0, isCustomText: true },
      zero,
    );
    expect(res.shouldSpeak).toBe(true);
    expect(res.speaker).toBe(3);
    expect(res.category).toBe("social");
  });

  it("replies to two consecutive custom messages in the same trick pause without burst-collapse silence", () => {
    const state = makeState();
    const first = scheduleEmojiReaction(
      { state, emoji: "💬", text: "لعيييب", senderId: 0, isCustomText: true },
      zero,
    );
    expect(first).not.toBeNull();
    expect(first!.speaker).toBe(2);
    commitSpokenLine(first!.speaker, first!.category, first!.text, state.round);

    const second = scheduleEmojiReaction(
      { state, emoji: "💬", text: "تعلموا اللعب", senderId: 0, isCustomText: true },
      zero,
    );
    expect(second).not.toBeNull();
    expect([1, 3]).toContain(second!.speaker);
  });

  it("never lets an AI hijack or impersonate a real human partner in multiplayer rooms (Review Focus #3)", () => {
    const mpState = makeState();
    mpState.players[2] = { ...mpState.players[2], isHuman: true, personaId: undefined, name: "صديقي" };
    const res = evaluateEmojiMoment(
      { state: mpState, emoji: "💬", text: "ركز معي يا شريك", senderId: 0, isCustomText: true },
      zero,
    );
    expect(res.shouldSpeak).toBe(false);
    expect(res.speaker).toBeNull();
  });

  it("deflects tactical suit coaching verbally without mutating MatchState (Review Focus #5)", () => {
    const state = makeState();
    const snapshot = JSON.stringify(state);
    const res = evaluateEmojiMoment(
      { state, emoji: "💬", text: "العب كبة واسحب الطرنيب", senderId: 0, isCustomText: true },
      zero,
    );
    expect(res.shouldSpeak).toBe(true);
    expect(res.speaker).toBe(2);
    expect(JSON.stringify(state)).toBe(snapshot);
  });

  it("answers live round questions (شو الطرنيب؟ / كم الطلب؟ / كم النتيجة؟) with real MatchState facts", () => {
    const state = makeState({
      bidding: {
        currentPlayer: 0,
        highestBid: 9,
        highestBidder: 0,
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
        trumpSuit: "hearts",
      },
      scores: { 0: 15, 1: 22 },
      tricksWon: { 0: 4, 1: 2 },
    });

    const trumpRes = evaluateEmojiMoment(
      { state, emoji: "💬", text: "شو الطرنيب؟", senderId: 0, isCustomText: true },
      zero,
    );
    expect(trumpRes.shouldSpeak).toBe(true);
    expect(trumpRes.speaker).toBe(2);
    expect(trumpRes.category).toBe("contract");
    expect(trumpRes.text).toContain("كبة");

    const contractRes = evaluateEmojiMoment(
      { state, emoji: "💬", text: "كم الطلب؟", senderId: 0, isCustomText: true },
      zero,
    );
    expect(contractRes.shouldSpeak).toBe(true);
    expect(contractRes.speaker).toBe(2);
    expect(contractRes.text).toContain("9");

    const scoreRes = evaluateEmojiMoment(
      { state, emoji: "💬", text: "كم النتيجة؟", senderId: 0, isCustomText: true },
      zero,
    );
    expect(scoreRes.shouldSpeak).toBe(true);
    expect(scoreRes.speaker).toBe(2);
    expect(scoreRes.text).toContain("15");
    expect(scoreRes.text).toContain("22");
  });

  it("routes luck complaints, shock, cheers, hospitality, and good_game with proper speakers and categories", () => {
    const state = makeState();

    const myBadHand = evaluateEmojiMoment(
      { state, emoji: "💬", text: "ورقي ميت شو هالحظ", senderId: 0, isCustomText: true },
      zero,
    );
    expect(myBadHand.shouldSpeak).toBe(true);
    expect(myBadHand.speaker).toBe(2);
    expect(myBadHand.category).toBe("partner");

    const oppLucky = evaluateEmojiMoment(
      { state, emoji: "💬", text: "حظكم نار ماشية معكم بالحظ", senderId: 0, isCustomText: true },
      zero,
    );
    expect(oppLucky.shouldSpeak).toBe(true);
    expect([1, 3]).toContain(oppLucky.speaker);
    expect(oppLucky.category).toBe("teasing");

    const shockRes = evaluateEmojiMoment(
      { state, emoji: "💬", text: "مستحيييل كيف قصها؟!", senderId: 0, isCustomText: true },
      zero,
    );
    expect(shockRes.shouldSpeak).toBe(true);
    expect(shockRes.category).toBe("surprise");

    const cheerRes = evaluateEmojiMoment(
      { state, emoji: "💬", text: "كسرناهم جبناها!", senderId: 0, isCustomText: true },
      zero,
    );
    expect(cheerRes.shouldSpeak).toBe(true);
    expect(cheerRes.speaker).toBe(2);
    expect(cheerRes.category).toBe("success");

    const coffeeRes = evaluateEmojiMoment(
      { state, emoji: "💬", text: "وين القهوة يا جماعة", senderId: 0, isCustomText: true },
      zero,
    );
    expect(coffeeRes.shouldSpeak).toBe(true);
    expect(coffeeRes.category).toBe("social");

    const ggRes = evaluateEmojiMoment(
      { state, emoji: "💬", text: "لعبة حلوة فرصة سعيدة", senderId: 0, isCustomText: true },
      zero,
    );
    expect(ggRes.shouldSpeak).toBe(true);
    expect(ggRes.category).toBe("social");
  });
});
