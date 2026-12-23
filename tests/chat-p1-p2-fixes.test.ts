import { beforeEach, describe, expect, it } from "vitest";

import {
  candidateSpeakers,
  classifyEmoji,
  evaluateEmojiMoment,
  evaluateTrickMoment,
  resetChatDirector,
  selectDialogueLine,
} from "../lib/tarneeb/chat";
import { getPersonaLibrary, resolveDialogueVoiceKey } from "../lib/tarneeb/persona-dialogue";
import { clearCustomPersonas, registerCustomPersona } from "../lib/tarneeb/personas";
import { ROOM_CHAT_EMOJIS } from "../lib/tarneeb/room-chat";
import type { MatchState, Rank, ResolvedTrick, Seat, Suit } from "../lib/tarneeb/types";

const zero = () => 0;

function card(id: string, suit: Suit, rank: Rank) {
  return { id, suit, rank };
}

function trickEntry(n: number, winner: Seat) {
  return {
    trickNumber: n,
    winnerId: winner,
    winnerName: `p${winner}`,
    plays: [
      { playerId: 0 as Seat, card: card(`c${n}a`, "spades", 5), playerName: "p0" },
      { playerId: winner, card: card(`c${n}b`, "spades", 9), playerName: `p${winner}` },
    ],
  };
}

function baseState(overrides: Partial<MatchState> = {}): MatchState {
  const personas = ["walid", "jihad", "walid", "hassan"];
  return {
    matchId: "m-p1p2",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round: 1,
    players: [0, 1, 2, 3].map((id) => ({
      id: id as Seat,
      name: id === 0 ? "كريم" : `p${id}`,
      seat: id as Seat,
      team: (id % 2) as 0 | 1,
      hand: [],
      handCount: 3,
      isHuman: id === 0,
      personaId: id === 0 ? undefined : personas[id],
    })),
    bidding: {
      currentPlayer: 0 as Seat,
      highestBid: 9,
      highestBidder: 1 as Seat,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: "spades",
    },
    trick: { leaderId: 0 as Seat, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 3, 1: 3 },
    scores: { 0: 0, 1: 0 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 1,
    roundSummary: null,
    matchLog: { bids: [], tricks: Array.from({ length: 9 }, (_, i) => trickEntry(i + 1, 0 as Seat)) },
    ...overrides,
  };
}

beforeEach(() => {
  resetChatDirector();
  clearCustomPersonas();
});

describe("P1/P2 — تفعيل السطور المعزولة وتصنيف الإيموجي وتغطية المقاعد والأصوات", () => {
  it("الخصم يشمل المقعد 3 في candidateSpeakers وليس المقعد 1 فقط", () => {
    const state = baseState();
    const lastTrick: ResolvedTrick = {
      leaderId: 1,
      leadSuit: "clubs",
      plays: [
        { playerId: 1, card: card("a", "clubs", 8) },
        { playerId: 0, card: card("b", "spades", 12) },
      ],
      winnerId: 0,
    };
    const ctx = {
      trickNumber: 9,
      totalTricksWon: 4,
      tricksRemaining: 4,
      scores: { team0: 0, team1: 0 },
      contract: null,
      trick: {
        winnerSeat: 0 as Seat,
        wasTrumpCut: true,
        wasUnexpectedCut: false,
        highCardCaptured: true,
        winnerIsHuman: true,
      },
      gamePhase: "mid" as const,
      relationship: { speaker: 2, isPartnerOfWinner: true, isOpponentOfWinner: false },
      roundEvent: "none" as const,
    };
    const seats = candidateSpeakers(ctx, state).map((c) => c.seat);
    expect(seats).toContain(1);
    expect(seats).toContain(3);
  });

  it("تبريد الاسم لا يسرّب {name} خامًا أبدًا ويدعم سطور الخصوم نحو البشري", () => {
    // 1) اختيار أول يستهلك تبريد الاسم.
    const nonNameTeasing = ["مفكرها سهلة؟", "شايف حالك اليوم؟ 😂", "لا تلعب بالنار قدامي 😏"];
    const first = selectDialogueLine({
      personaId: "jihad",
      category: "teasing",
      mood: "playful",
      importance: 55,
      recentTexts: nonNameTeasing,
      rng: zero,
      speakerName: "كريم",
      allowedNameTargets: ["opponent"],
    });
    expect(first?.text).toBe("شايف حالك اليوم يا كريم؟ 😂");

    // 2) أثناء تبريد الاسم يجب ألا يُرجع نصًا يحتوي "{name}" حرفيًا.
    const duringCooldown = selectDialogueLine({
      personaId: "jihad",
      category: "teasing",
      mood: "playful",
      importance: 55,
      recentTexts: nonNameTeasing,
      rng: zero,
      speakerName: "كريم",
      allowedNameTargets: ["opponent"],
    });
    expect(duringCooldown).toBeNull();
  });

  it("سطور «الكبة» لا تُنطق إلا عندما يكون الحكم hearts، وللخصوم قص محايد لبقية الأنواع", () => {
    const onSpades = selectDialogueLine({
      personaId: "jihad",
      category: "trump",
      mood: "excited",
      importance: 45,
      recentTexts: [],
      rng: zero,
      trickFacts: { wasTrumpCut: true, speakerWon: true, notablePlay: false, trumpSuit: "spades" },
    });
    expect(onSpades).not.toBeNull();
    expect(onSpades!.text).not.toContain("كبة");
    expect(onSpades!.text).not.toContain("الكبة");

    const hassanWinnerCut = selectDialogueLine({
      personaId: "hassan",
      category: "trump",
      mood: "playful",
      importance: 45,
      recentTexts: [],
      rng: zero,
      trickFacts: { wasTrumpCut: true, speakerWon: true, notablePlay: false, trumpSuit: "clubs" },
    });
    expect(hassanWinnerCut?.text).toBe("قصيناها صح 😏");
  });

  it("إيموجي 😅 يرد بمواساة هادئة لجميع الشخصيات وROOM_CHAT_EMOJIS يضم 😂 و😳", () => {
    expect(ROOM_CHAT_EMOJIS).toContain("😂");
    expect(ROOM_CHAT_EMOJIS).toContain("😳");
    expect(classifyEmoji("😅")).toBe("comfort");
    expect(classifyEmoji("😳")).toBe("surprise");
    expect(classifyEmoji("🎯")).toBe("celebrate");

    for (const persona of ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"]) {
      const hasCalmSocial = getPersonaLibrary(persona).some(
        (line) => line.category === "social" && line.mood === "calm",
      );
      expect(hasCalmSocial, persona).toBe(true);
    }

    const state = baseState({
      tricksWon: { 0: 2, 1: 9 },
      matchLog: { bids: [], tricks: Array.from({ length: 11 }, (_, i) => trickEntry(i + 1, 1 as Seat)) },
    });
    state.players[2].personaId = "humam";
    const comfortReply = evaluateEmojiMoment({ state, emoji: "😅", senderId: 0 as Seat }, zero);
    expect(comfortReply.shouldSpeak).toBe(true);
    expect(comfortReply.mood).toBe("calm");
    expect(/هههه|😂/.test(comfortReply.text ?? "")).toBe(false);
  });

  it("تعيين صوت الأسماء المستعارة القديمة والشريك المخصص حسب الجينوم", () => {
    expect(resolveDialogueVoiceKey("samar")).toBe("jihad");
    expect(resolveDialogueVoiceKey("nader")).toBe("abdulsalam");
    expect(resolveDialogueVoiceKey("faris")).toBe("walid");

    registerCustomPersona({
      id: "custom-bold",
      name: "صقر",
      avatarKey: "humam",
      genome: {
        bidBias: 0.75,
        trumpLengthBias: 0.8,
        trumpHonorBias: 0.3,
        leadRankBias: 0.2,
        preserveTrump: false,
        preferWinningPressure: true,
      },
      generation: 1,
      stagnantGenerations: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    expect(resolveDialogueVoiceKey("custom-bold")).toBe("humam");

    registerCustomPersona({
      id: "custom-calm",
      name: "هدى",
      avatarKey: "layaan",
      genome: {
        bidBias: -0.4,
        trumpLengthBias: 0.2,
        trumpHonorBias: 0.8,
        leadRankBias: -0.1,
        preserveTrump: true,
        preferWinningPressure: false,
      },
      generation: 1,
      stagnantGenerations: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    expect(resolveDialogueVoiceKey("custom-calm")).toBe("layaan");
  });

  it("لحظة كسر العقد الانتقالية تُخرج سطر defender-broken فعليًا للمدافع", () => {
    const state = baseState({
      bidding: {
        currentPlayer: 0,
        highestBid: 9,
        highestBidder: 1,
        activeSeats: { 0: true, 1: true, 2: true, 3: true },
        bids: [],
        trumpSuit: "hearts",
      },
      tricksWon: { 0: 5, 1: 3 },
      matchLog: { bids: [], tricks: Array.from({ length: 8 }, (_, i) => trickEntry(i + 1, 0 as Seat)) },
    });
    state.players[2].personaId = "humam";
    const trick: ResolvedTrick = {
      leaderId: 1,
      leadSuit: "clubs",
      plays: [
        { playerId: 1, card: card("x", "clubs", 7) },
        { playerId: 0, card: card("y", "clubs", 12) },
      ],
      winnerId: 0,
    };
    const res = evaluateTrickMoment({ state, lastTrick: trick }, zero);
    expect(res.shouldSpeak).toBe(true);
    expect(res.category).toBe("contract");
    expect(res.text).toBe("انكسر! 🔥");
  });
});
