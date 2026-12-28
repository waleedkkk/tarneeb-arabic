import { beforeEach, describe, expect, it } from "vitest";
import {
  commitSpokenLine,
  evaluateEmojiMoment,
  evaluateTrickMoment,
  memory,
  resetChatDirector,
  scheduleEmojiReaction,
  setChatDensity,
} from "../lib/tarneeb/chat";
import { FREE_TEXT_REPLIES } from "../lib/tarneeb/chat/free-text-replies";
import type { MatchState, ResolvedTrick, Seat } from "../lib/tarneeb/types";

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

  it("escalates 3 consecutive opponent taunts across 3 distinct tiers and decays after 4 game events", () => {
    const state = makeState({ scores: { 0: 4, 1: 18 } });
    const makeTrick = (winnerId: Seat): ResolvedTrick => ({
      leaderId: 0,
      leadSuit: "hearts",
      plays: [
        { playerId: 0, card: { id: "h-2", suit: "hearts", rank: 2 } },
        { playerId: 1, card: { id: "h-14", suit: "hearts", rank: 14 } },
        { playerId: 2, card: { id: "h-3", suit: "hearts", rank: 3 } },
        { playerId: 3, card: { id: "h-4", suit: "hearts", rank: 4 } },
      ],
      winnerId,
    });

    const t1 = evaluateEmojiMoment(
      { state, emoji: "💬", text: "انتو ضعاف ما بتعرفو تلعبو", senderId: 0, isCustomText: true },
      zero,
    );
    const t2 = evaluateEmojiMoment(
      { state, emoji: "💬", text: "تعلموا اللعب يا جماعة", senderId: 0, isCustomText: true },
      zero,
    );
    const t3 = evaluateEmojiMoment(
      { state, emoji: "💬", text: "انتو ضعاف ما بتعرفو تلعبو", senderId: 0, isCustomText: true },
      zero,
    );

    expect(t1.shouldSpeak && t2.shouldSpeak && t3.shouldSpeak).toBe(true);
    const bankOf = (seat: number | null) =>
      FREE_TEXT_REPLIES[seat === 1 ? "hassan" : "humam"];

    expect(
      bankOf(t1.speaker).some((l) => l.intent === "taunt" && !l.streak && l.text === t1.text),
    ).toBe(true);
    expect(
      bankOf(t2.speaker).some((l) => l.intent === "taunt" && l.streak === "repeat" && l.text === t2.text),
    ).toBe(true);
    expect(
      bankOf(t3.speaker).some((l) => l.intent === "taunt" && l.streak === "escalated" && l.text === t3.text),
    ).toBe(true);
    expect(new Set([t1.text, t2.text, t3.text]).size).toBe(3);

    // 4 game events without any taunt decay the streak back to first
    for (let i = 0; i < 4; i += 1) {
      evaluateTrickMoment({ state, lastTrick: makeTrick(0) }, zero);
    }
    const afterDecay = evaluateEmojiMoment(
      { state, emoji: "💬", text: "انتو ضعاف ما بتعرفو تلعبو", senderId: 0, isCustomText: true },
      zero,
    );
    expect(afterDecay.shouldSpeak).toBe(true);
    expect(
      bankOf(afterDecay.speaker).some(
        (l) => l.intent === "taunt" && !l.streak && l.text === afterDecay.text,
      ),
    ).toBe(true);
  });

  it("answers apology with a special forgiveness line right after a lost trick, and normal apology otherwise", () => {
    const state = makeState();
    const lostTrick: ResolvedTrick = {
      leaderId: 0,
      leadSuit: "hearts",
      plays: [
        { playerId: 0, card: { id: "h-2", suit: "hearts", rank: 2 } },
        { playerId: 1, card: { id: "h-14", suit: "hearts", rank: 14 } },
        { playerId: 2, card: { id: "h-3", suit: "hearts", rank: 3 } },
        { playerId: 3, card: { id: "h-4", suit: "hearts", rank: 4 } },
      ],
      winnerId: 1, // opponent team won -> human team (0) lost the trick
    };

    evaluateTrickMoment({ state, lastTrick: lostTrick }, zero);
    const res = evaluateEmojiMoment(
      { state, emoji: "💬", text: "آسف غلطت", senderId: 0, humanName: "وليد خالد", isCustomText: true },
      zero,
    );
    expect(res.shouldSpeak).toBe(true);
    expect(res.speaker).toBe(2); // layaan
    const layaanMistakeRendered = FREE_TEXT_REPLIES.layaan
      .filter((l) => l.intent === "apology" && l.context === "after_mistake")
      .map((l) => l.text.replace("{name}", "وليد"));
    expect(layaanMistakeRendered).toContain(res.text);
  });

  it("answers 3rd consecutive praise with an escalated humble/playful line and resets memory on new match", () => {
    const state = makeState({ matchId: "match-A" });
    for (let i = 0; i < 2; i += 1) {
      evaluateEmojiMoment(
        { state, emoji: "💬", text: "كفو يا شريك", senderId: 0, humanName: "وليد خالد", isCustomText: true },
        zero,
      );
    }
    const thirdPraise = evaluateEmojiMoment(
      { state, emoji: "💬", text: "كفو يا شريك", senderId: 0, humanName: "وليد خالد", isCustomText: true },
      zero,
    );
    expect(thirdPraise.shouldSpeak).toBe(true);
    expect(thirdPraise.speaker).toBe(2); // layaan
    const layaanHumbleRendered = FREE_TEXT_REPLIES.layaan
      .filter((l) => l.intent === "praise" && l.streak === "escalated")
      .map((l) => l.text.replace("{name}", "وليد"));
    expect(layaanHumbleRendered).toContain(thirdPraise.text);

    // Starting a new match clears humanTalk memory completely
    const nextMatch = makeState({ matchId: "match-B" });
    const freshPraise = evaluateEmojiMoment(
      { state: nextMatch, emoji: "💬", text: "كفو يا شريك", senderId: 0, humanName: "وليد خالد", isCustomText: true },
      zero,
    );
    expect(freshPraise.shouldSpeak).toBe(true);
    expect(layaanHumbleRendered).not.toContain(freshPraise.text);
  });

  it("preserves EPIC (>= 90) silence even during an escalated taunt streak", () => {
    const state = makeState();
    evaluateEmojiMoment(
      { state, emoji: "💬", text: "انتو ضعاف", senderId: 0, isCustomText: true },
      zero,
    );
    evaluateEmojiMoment(
      { state, emoji: "💬", text: "انتو ضعاف", senderId: 0, isCustomText: true },
      zero,
    );
    // Simulate an EPIC game event right before the 3rd taunt
    memory.lastGameEvent = { clock: memory.clock, importance: 92 };
    const silenced = evaluateEmojiMoment(
      { state, emoji: "💬", text: "انتو ضعاف", senderId: 0, isCustomText: true },
      zero,
    );
    expect(silenced.shouldSpeak).toBe(false);
    expect(silenced.text).toBeNull();
  });

  it("answers live turn and remaining-tricks queries plus playtest-discovered Palestinian phrases accurately", () => {
    const state = makeState({
      tricksWon: { 0: 3, 1: 2 }, // 8 tricks remaining
      trick: {
        leaderId: 1,
        leadSuit: "hearts",
        plays: [{ playerId: 1, card: { id: "h-10", suit: "hearts", rank: 10 } }], // turn is seat 2 (ليان)
      },
    });

    const turnOther = evaluateEmojiMoment(
      { state, emoji: "💬", text: "مين عليه الدور؟", senderId: 0, isCustomText: true },
      zero,
    );
    expect(turnOther.shouldSpeak).toBe(true);
    expect(turnOther.text).toContain("ليان");

    const myTurnState = makeState({
      tricksWon: { 0: 6, 1: 5 }, // 2 tricks remaining ("لطشتين")
      trick: { leaderId: 0, leadSuit: null, plays: [] }, // turn is seat 0 (human)
    });
    const turnSelf = evaluateEmojiMoment(
      { state: myTurnState, emoji: "💬", text: "مين عليه الدور؟", senderId: 0, humanName: "وليد خالد", isCustomText: true },
      zero,
    );
    expect(turnSelf.shouldSpeak).toBe(true);
    expect(turnSelf.text).toMatch(/دورك|عليك|عندك/);

    const remainingRes = evaluateEmojiMoment(
      { state: myTurnState, emoji: "💬", text: "كم أكلة ضايل؟", senderId: 0, isCustomText: true },
      zero,
    );
    expect(remainingRes.shouldSpeak).toBe(true);
    expect(remainingRes.text).toContain("لطشتين");

    const scoreColloquial = evaluateEmojiMoment(
      { state, emoji: "💬", text: "قديش صارت النتيجة؟", senderId: 0, isCustomText: true },
      zero,
    );
    expect(scoreColloquial.shouldSpeak).toBe(true);
    expect(scoreColloquial.text).toContain("6");
    expect(scoreColloquial.text).toContain("14");

    // Boasting ("شوف كيف بنلعب يا معلم") routes to opponents as teasing, NOT praise to partner
    const boast = evaluateEmojiMoment(
      { state, emoji: "💬", text: "شوف كيف بنلعب يا معلم", senderId: 0, isCustomText: true },
      zero,
    );
    expect(boast.shouldSpeak).toBe(true);
    expect([1, 3]).toContain(boast.speaker);
    expect(boast.category).toBe("teasing");

    // Partner tactical query with standalone "قص"
    const tactical = evaluateEmojiMoment(
      { state, emoji: "💬", text: "شريك معك قص ولا ناشف؟", senderId: 0, isCustomText: true },
      zero,
    );
    expect(tactical.shouldSpeak).toBe(true);
    expect(tactical.speaker).toBe(2);
    expect(tactical.category).toBe("contract");
  });
});
