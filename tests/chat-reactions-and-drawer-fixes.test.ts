import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildEmojiContext,
  calculateEmojiImportance,
  commitSpokenLine,
  evaluateBidMoment,
  evaluateEmojiMoment,
  evaluateTrickMoment,
  linePassesRoundFacts,
  resetChatDirector,
  selectDialogueLine,
  stripTrailingEmoji,
} from "../lib/tarneeb/chat";
import { getSeatBidBadge } from "../lib/tarneeb/bidding-stage";
import { getPersonaLibrary } from "../lib/tarneeb/persona-dialogue";
import { clearCustomPersonas, isFemalePlayer, registerCustomPersona } from "../lib/tarneeb/personas";
import type { MatchState, Rank, ResolvedTrick, Seat, Suit } from "../lib/tarneeb/types";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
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
      { playerId: 0 as Seat, card: card(`t${n}a`, "clubs", 5), playerName: "p0" },
      { playerId: winner, card: card(`t${n}b`, "clubs", 9), playerName: `p${winner}` },
    ],
  };
}

function makeState(overrides: Partial<MatchState> = {}, personas = ["walid", "layaan", "walid", "rania"]): MatchState {
  return {
    matchId: "qa-fix-match",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round: 1,
    players: [0, 1, 2, 3].map((id) => ({
      id: id as Seat,
      name: id === 0 ? "أنت" : `p${id}`,
      seat: id as Seat,
      team: (id % 2) as 0 | 1,
      hand: [],
      handCount: 8,
      isHuman: id === 0,
      personaId: id === 0 ? undefined : personas[id],
    })),
    bidding: {
      currentPlayer: 0 as Seat,
      highestBid: 7,
      highestBidder: 0 as Seat,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: "spades",
    },
    trick: { leaderId: 0 as Seat, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 2, 1: 2 },
    scores: { 0: 0, 1: 0 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 1,
    roundSummary: null,
    matchLog: { bids: [], tricks: [trickEntry(1, 0), trickEntry(2, 1), trickEntry(3, 0), trickEntry(4, 1)] },
    ...overrides,
  };
}

beforeEach(() => {
  resetChatDirector();
  clearCustomPersonas();
});

describe("chat reactions, gender agreement, and persistent drawer fixes", () => {
  it("allows balanced bots to reply early while keeping reserved-only early neutral tables silent", () => {
    const balancedEarly = makeState({}, ["walid", "layaan", "walid", "rania"]);
    const ctx = buildEmojiContext(balancedEarly, "🎯", 0);
    expect(calculateEmojiImportance(ctx)).toBe(34);

    const balancedReply = evaluateEmojiMoment(
      { state: balancedEarly, emoji: "🎯", text: "ملعوبة بذكاء!", senderId: 0 },
      zero,
    );
    expect(balancedReply.shouldSpeak).toBe(true);
    expect(balancedReply.speaker).toBe(2);

    resetChatDirector();
    const reservedEarly = makeState({}, ["walid", "layaan", "abdulsalam", "layaan"]);
    const silentReply = evaluateEmojiMoment(
      { state: reservedEarly, emoji: "🎯", text: "ملعوبة بذكاء!", senderId: 0 },
      zero,
    );
    expect(silentReply.shouldSpeak).toBe(false);
  });

  it("restricts partner-addressed quick replies to the partner seat only", () => {
    const state = makeState({}, ["walid", "jihad", "walid", "hassan"]);
    // Put partner seat (2) on cooldown so opponents would otherwise try to hijack.
    const first = evaluateEmojiMoment({ state, emoji: "🔥", text: "شد حيلك يا شريك!", senderId: 0 }, zero);
    expect(first.shouldSpeak).toBe(true);
    expect(first.speaker).toBe(2);
    commitSpokenLine(first.speaker!, first.category!, first.text!, state.round);

    // Advance game clock without expiring partner cooldown (4 events).
    const quietTrick: ResolvedTrick = {
      leaderId: 1,
      leadSuit: "clubs",
      winnerId: 1,
      plays: [
        { playerId: 1, card: card("c1", "clubs", 4) },
        { playerId: 2, card: card("c2", "clubs", 3) },
      ],
    };
    evaluateTrickMoment({ state, lastTrick: quietTrick }, zero);
    evaluateTrickMoment({ state, lastTrick: quietTrick }, zero);

    const hijackedCheck = evaluateEmojiMoment({ state, emoji: "🔥", text: "شد حيلك يا شريك!", senderId: 0 }, zero);
    expect(hijackedCheck.shouldSpeak).toBe(false);
  });

  it("blocks opponent laughter after losing the contract and keeps live celebrate replies competitive/calm", () => {
    const wonContractState = makeState(
      {
        tricksWon: { 0: 7, 1: 5 },
        matchLog: { bids: [], tricks: Array.from({ length: 12 }, (_, idx) => trickEntry(idx + 1, idx < 7 ? 0 : 1)) },
      },
      ["walid", "jihad", "abdulsalam", "rania"],
    );
    // Simulate partner (2) recently spoke so only opponents (1, 3) are off cooldown.
    const setup = evaluateEmojiMoment({ state: wonContractState, emoji: "👏", text: "كفو والله!", senderId: 0 }, zero);
    if (setup.shouldSpeak && setup.speaker !== null) {
      commitSpokenLine(setup.speaker, setup.category!, setup.text!, wonContractState.round);
    }
    const quiet: ResolvedTrick = {
      leaderId: 0,
      leadSuit: "hearts",
      winnerId: 0,
      plays: [
        { playerId: 0, card: card("h1", "hearts", 6) },
        { playerId: 1, card: card("h2", "hearts", 4) },
      ],
    };
    evaluateTrickMoment({ state: wonContractState, lastTrick: quiet }, zero);
    evaluateTrickMoment({ state: wonContractState, lastTrick: quiet }, zero);

    // Opponent seats must NOT reply with laughter/celebrate when they lost the contract.
    for (const emoji of ["👏", "😂"]) {
      const oppReply = evaluateEmojiMoment({ state: wonContractState, emoji, senderId: 0 }, zero);
      if (oppReply.shouldSpeak && oppReply.speaker !== null) {
        expect(oppReply.speaker).toBe(2);
      }
      evaluateTrickMoment({ state: wonContractState, lastTrick: quiet }, zero);
    }

    // Live contract + partner silenced (abdulsalam threshold 38 > 34): teasing opponent uses teasing, calm opponent uses calm.
    resetChatDirector();
    const liveState = makeState(
      {
        tricksWon: { 0: 2, 1: 2 },
        matchLog: { bids: [], tricks: [trickEntry(1, 0), trickEntry(2, 1), trickEntry(3, 0), trickEntry(4, 1)] },
      },
      ["walid", "layaan", "abdulsalam", "rania"],
    );
    const liveOppReply = evaluateEmojiMoment({ state: liveState, emoji: "👏", text: "كفو والله!", senderId: 0 }, zero);
    expect(liveOppReply.shouldSpeak).toBe(true);
    expect(liveOppReply.speaker).toBe(3); // rania has teasing=4
    expect(liveOppReply.category).toBe("teasing");
    expect(liveOppReply.text).not.toContain("هههه");
  });

  it("filters comeback and early-round lines when contract is decided or too few tricks remain", () => {
    const walidComeback = getPersonaLibrary("walid").find((line) => line.text === "بنعوضها باللطشات الجاية.")!;
    const hassanEarly = getPersonaLibrary("hassan").find((line) => line.text === "لا تزعل، اللعبة لسه بأولها 😏")!;
    const humamFlip = getPersonaLibrary("humam").find((line) => line.text === "مو مشكلة، لسه بنقلبها!")!;

    expect(linePassesRoundFacts(walidComeback, { contractLive: false, tricksRemaining: 2 })).toBe(false);
    expect(linePassesRoundFacts(walidComeback, { contractLive: true, tricksRemaining: 2 })).toBe(false);
    expect(linePassesRoundFacts(walidComeback, { contractLive: true, tricksRemaining: 4 })).toBe(true);
    expect(linePassesRoundFacts(hassanEarly, { contractLive: true, tricksRemaining: 4 })).toBe(false);
    expect(linePassesRoundFacts(hassanEarly, { contractLive: true, tricksRemaining: 5 })).toBe(true);
    expect(linePassesRoundFacts(humamFlip, { contractLive: false, tricksRemaining: 6 })).toBe(false);

    const lateFallback = selectDialogueLine({
      personaId: "jihad",
      category: "social",
      mood: "calm",
      importance: 34,
      recentTexts: [],
      rng: zero,
      allowedMoods: ["calm"],
      roundFacts: { contractLive: false, tricksRemaining: 1 },
    });
    expect(lateFallback?.text).toBe("بسيطة، الجاي أحسن.");
  });

  it("responds to 8-bids for balanced partners while keeping 7-bids silent", () => {
    const state = makeState({}, ["walid", "layaan", "walid", "rania"]);
    const on8 = evaluateBidMoment({ state, bidderId: 0, bid: 8 }, zero);
    expect(on8.shouldSpeak).toBe(true);
    expect(on8.speaker).toBe(2);

    resetChatDirector();
    const on7 = evaluateBidMoment({ state, bidderId: 0, bid: 7 }, zero);
    expect(on7.shouldSpeak).toBe(false);
  });

  it("applies Arabic gender agreement for female personas and female custom partners", () => {
    registerCustomPersona({
      id: "custom-female",
      name: "سلمى",
      avatarKey: "female",
      genome: {
        bidBias: 0,
        trumpLengthBias: 0.4,
        trumpHonorBias: 0.5,
        leadRankBias: 0,
        preserveTrump: true,
        preferWinningPressure: false,
      },
      generation: 0,
      stagnantGenerations: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    registerCustomPersona({
      id: "custom-male",
      name: "رامي",
      avatarKey: "male",
      genome: {
        bidBias: 0,
        trumpLengthBias: 0.4,
        trumpHonorBias: 0.5,
        leadRankBias: 0,
        preserveTrump: true,
        preferWinningPressure: false,
      },
      generation: 0,
      stagnantGenerations: 0,
      createdAt: 1,
      updatedAt: 1,
    });

    expect(isFemalePlayer({ personaId: "layaan", isHuman: false })).toBe(true);
    expect(isFemalePlayer({ personaId: "rania", isHuman: false })).toBe(true);
    expect(isFemalePlayer({ personaId: "custom-female", isHuman: false })).toBe(true);
    expect(isFemalePlayer({ personaId: "walid", isHuman: false })).toBe(false);
    expect(isFemalePlayer({ personaId: "custom-male", isHuman: false })).toBe(false);
    expect(isFemalePlayer({ personaId: "layaan", isHuman: true })).toBe(false);

    const bidding = {
      bids: [
        { playerId: 1 as Seat, bid: 7 },
        { playerId: 3 as Seat, bid: null },
      ],
      highestBid: 7,
      highestBidder: 1 as Seat,
      currentPlayer: 2 as Seat,
      activeSeats: { 0: true, 1: true, 2: true, 3: false },
      trumpSuit: null,
    };
    expect(getSeatBidBadge(bidding, 1, true).text).toBe("طلبت 7 ★");
    expect(getSeatBidBadge(bidding, 3, true).text).toBe("مرّرت");
    expect(getSeatBidBadge(bidding, 2, true).text).toBe("تفكّر…");
    expect(getSeatBidBadge(bidding, 1, false).text).toBe("طلب 7 ★");
  });

  it("strips duplicate trailing emoji from ChatDrawer text safely", () => {
    expect(stripTrailingEmoji("هاي ضحكتني 😂", "😂")).toBe("هاي ضحكتني");
    expect(stripTrailingEmoji("شغل مرتب 👏", "👏")).toBe("شغل مرتب");
    expect(stripTrailingEmoji("كفو والله!", "👏")).toBe("كفو والله!");
    expect(stripTrailingEmoji("بهدوء بنحسمها.", undefined)).toBe("بهدوء بنحسمها.");

    const drawerSrc = read("components/tarneeb/chat-drawer.tsx");
    expect(drawerSrc).toContain("stripTrailingEmoji(entry.text, entry.emoji)");
  });

  it("lifts chat history into GameScreen, skips self unread, adds cooldown, and widens bidder crest", () => {
    const indexSrc = read("app/(tabs)/index.tsx");
    const tableSrc = read("components/tarneeb/table.tsx");

    expect(indexSrc).toContain("matchChatHistory");
    expect(indexSrc).toContain("onAppendChatEntry={handleAppendChatEntry}");
    expect(indexSrc).toContain("onMarkChatRead={handleMarkChatRead}");

    expect(tableSrc).toContain('const countsAsUnread = speakerRole !== "self" && !showChatDrawerRef.current;');
    expect(tableSrc).toContain("EMOTE_COOLDOWN_MS = 2500");
    // رقائق الإيموجي معطلة عند التبريد، وعند الكتم، وعند إيقاف دردشة
    // الغرف إداريًا — لا إرسال عبرها في أي من الحالات الثلاث.
    expect(tableSrc).toContain("disabled={emoteCoolingDown || isChatMuted || (isNetworkMatch && !roomChatEnabled)}");
    expect(tableSrc).toContain("highestBid >= 8");
    expect(tableSrc).toContain("maxWidth: 104");
  });
});
