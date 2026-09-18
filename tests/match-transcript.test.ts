import { beforeEach, describe, expect, it } from "vitest";

import {
  exportTranscript,
  recordTranscriptBubble,
  shouldShowTranscriptButton,
  syncTranscriptGame,
  transcriptLineCount,
} from "../lib/tarneeb/match-transcript";
import type { MatchState, Seat } from "../lib/tarneeb/types";

function baseState(overrides: Partial<MatchState> = {}): MatchState {
  return {
    matchId: "m-dev-1",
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
      handCount: 0,
      isHuman: id === 0,
      personaId: "walid",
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

describe("مسجل سجل المباراة (تطوير)", () => {
  it("يلتقط المزايدات والحكم واللمّات والفقاعات بالترتيب", () => {
    let state = baseState();
    syncTranscriptGame(state);
    state = {
      ...state,
      bidding: { ...state.bidding, highestBid: 9, highestBidder: 1 as Seat, trumpSuit: null },
      matchLog: {
        bids: [
          { playerId: 0 as Seat, playerName: "كريم", bid: 9 },
          { playerId: 1 as Seat, playerName: "p1", bid: null },
        ],
        tricks: [],
      },
    };
    syncTranscriptGame(state);
    state = {
      ...state,
      bidding: { ...state.bidding, trumpSuit: "hearts" },
      matchLog: {
        ...state.matchLog,
        tricks: [
          {
            trickNumber: 1,
            winnerId: 2 as Seat,
            winnerName: "p2",
            plays: [
              {
                playerId: 2 as Seat,
                card: { id: "c1", suit: "hearts", rank: 14 },
                playerName: "p2",
              },
            ],
          },
        ],
      },
    };
    syncTranscriptGame(state);
    recordTranscriptBubble({
      matchId: "m-dev-1",
      round: 1,
      speakerSeat: 2,
      speakerName: "p2",
      speakerHuman: false,
      targetName: "كريم",
      text: "حلوة هاللطشة",
      category: "trick",
      intent: null,
      importance: 40,
    });
    const text = exportTranscript(state);
    const lines = text.split("\n");
    const bidIndex = lines.findIndex((l) => l.includes("طلب 9"));
    const passIndex = lines.findIndex((l) => l.includes("تمرير"));
    const trumpIndex = lines.findIndex((l) => l.includes("الحكم"));
    const trickIndex = lines.findIndex((l) => l.includes("فاز p2"));
    const bubbleIndex = lines.findIndex((l) => l.includes("حلوة هاللطشة"));
    expect(bidIndex).toBeGreaterThan(-1);
    expect(passIndex).toBeGreaterThan(bidIndex);
    expect(trumpIndex).toBeGreaterThan(passIndex);
    expect(trickIndex).toBeGreaterThan(trumpIndex);
    expect(bubbleIndex).toBeGreaterThan(trickIndex);
    expect(lines.find((l) => l.includes("p2 ← كريم"))).toBeDefined();
    expect(lines.find((l) => l.includes("[trick]"))).toBeDefined();
  });

  it("يفصل الجولات ويصفّر مع مباراة جديدة", () => {
    syncTranscriptGame(baseState());
    syncTranscriptGame({ ...baseState(), round: 2, scores: { 0: 5, 1: 0 } });
    let text = exportTranscript(baseState());
    expect(text).toContain("الجولة 1");
    expect(text).toContain("الجولة 2");
    // مباراة جديدة = سجل فارغ (ترويسة الجولة 1 الجديدة فقط، بلا أثر القديمة).
    syncTranscriptGame({ ...baseState(), matchId: "m-dev-2" });
    text = exportTranscript({ ...baseState(), matchId: "m-dev-2" });
    expect(text).not.toContain("الجولة 2");
    expect(transcriptLineCount()).toBe(1);
  });

  it("ملخص نهاية الجولة يُسجل مرة واحدة", () => {    const summary = {
      bid: 9,
      bidderTeam: 0 as const,
      madeContract: true,
      roundTricks: { 0: 9, 1: 4 } as Record<0 | 1, number>,
      scoreChange: { 0: 9, 1: 0 } as Record<0 | 1, number>,
    };
    syncTranscriptGame({ ...baseState(), roundSummary: summary });
    syncTranscriptGame({ ...baseState(), roundSummary: summary });
    const text = exportTranscript(baseState());
    expect(text.match(/نهاية الجولة/g)?.length).toBe(1);
    expect(text).toContain("تحقق");
  });
});

describe("بوابة زر السجل", () => {
  it("تطوير دائمًا، وإنتاج برابط أو علم محفوظ فقط", () => {
    expect(shouldShowTranscriptButton(true, null, null)).toBe(true);
    expect(shouldShowTranscriptButton(false, null, null)).toBe(false);
    expect(shouldShowTranscriptButton(false, "?transcript=1", null)).toBe(true);
    expect(shouldShowTranscriptButton(false, "?foo=bar", null)).toBe(false);
    expect(shouldShowTranscriptButton(false, null, "1")).toBe(true);
    expect(shouldShowTranscriptButton(false, null, "0")).toBe(false);
  });
});
