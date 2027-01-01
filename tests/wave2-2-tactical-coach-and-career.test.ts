import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    multiRemove: vi.fn(async (keys: string[]) => {
      for (const key of keys) store.delete(key);
    }),
  },
}));

import {
  CAREER_LIFETIME_KEY,
  mergeLifetimeCareerWithRecords,
  summarizeLifetimeCareer,
} from "../lib/tarneeb/career-stats";
import {
  appendRoundRecord,
  clearStoredStats,
  loadLifetimeCareer,
  loadStoredStats,
  LOCAL_GAME_DATA_KEYS,
  saveStoredStats,
  STATS_KEY,
} from "../lib/tarneeb/storage";
import {
  analyzeRoundTactics,
  formatTurningPointShareText,
  simulateTrickReplay,
} from "../lib/tarneeb/tactical-coach";
import type { Card, MatchState, Rank, RoundRecord, Seat, Suit, TrickLogEntry } from "../lib/tarneeb/types";

const ROOT = process.cwd();
const readRepo = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

function c(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function makeTrick(
  trickNumber: number,
  winnerId: Seat,
  plays: Array<{ playerId: Seat; card: Card }>,
): TrickLogEntry {
  const names: Record<Seat, string> = { 0: "أنت", 1: "حسان", 2: "وليد", 3: "سمر" };
  return {
    trickNumber,
    winnerId,
    winnerName: names[winnerId],
    plays: plays.map((play) => ({ ...play, playerName: names[play.playerId] })),
  };
}

function makeCompletedMatchState(tricks: TrickLogEntry[], overrides?: Partial<MatchState>): MatchState {
  const team0Tricks = tricks.filter((trick) => trick.winnerId % 2 === 0).length;
  const team1Tricks = tricks.length - team0Tricks;
  return {
    matchId: "match-w22",
    matchMode: "solo",
    phase: "roundResult",
    status: "roundResult",
    round: 1,
    players: [
      { id: 0, seat: 0, name: "أنت", team: 0, hand: [], handCount: 0, isHuman: true },
      { id: 1, seat: 1, name: "حسان", team: 1, hand: [], handCount: 0, isHuman: false },
      { id: 2, seat: 2, name: "وليد", team: 0, hand: [], handCount: 0, isHuman: false },
      { id: 3, seat: 3, name: "سمر", team: 1, hand: [], handCount: 0, isHuman: false },
    ],
    bidding: {
      currentPlayer: 0,
      highestBid: 7,
      highestBidder: 0,
      activeSeats: { 0: true, 1: false, 2: false, 3: false },
      bids: [{ playerId: 0, bid: 7 }],
      trumpSuit: "spades",
    },
    trick: { leaderId: 0, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: team0Tricks, 1: team1Tricks },
    scores: { 0: 12, 1: 4 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 10,
    roundSummary: {
      bid: 7,
      bidderTeam: 0,
      madeContract: team0Tricks >= 7,
      roundTricks: { 0: team0Tricks, 1: team1Tricks },
      scoreChange: { 0: team0Tricks >= 7 ? team0Tricks : -7, 1: team0Tricks >= 7 ? 0 : team1Tricks },
    },
    matchLog: {
      bids: [{ playerId: 0, playerName: "أنت", bid: 7 }],
      tricks,
    },
    ...overrides,
  };
}

function makeRoundRecord(index: number, overrides?: Partial<RoundRecord>): RoundRecord {
  const suits: Suit[] = ["spades", "hearts", "clubs", "diamonds"];
  const suit = suits[index % suits.length];
  const bid = 7 + (index % 7);
  const bidderTeam = index % 2 === 0 ? 0 : 1;
  const madeContract = index % 3 !== 0;
  return {
    roundNumber: index + 1,
    bid,
    bidderName: bidderTeam === 0 ? "أنت" : "حسان",
    bidderTeam,
    trump: suit,
    madeContract,
    tricksTeam0: bidderTeam === 0 ? (madeContract ? bid : bid - 1) : madeContract ? 13 - bid : 14 - bid,
    tricksTeam1: bidderTeam === 0 ? (madeContract ? 13 - bid : 14 - bid) : madeContract ? bid : bid - 1,
    scoreChange0: bidderTeam === 0 ? (madeContract ? bid : -bid) : madeContract ? 0 : 14 - bid,
    scoreChange1: bidderTeam === 0 ? (madeContract ? 0 : 14 - bid) : madeContract ? bid : -bid,
    timestamp: 1_700_000_000_000 + index * 1000,
    ...overrides,
  };
}

beforeEach(() => {
  store.clear();
});

describe("Wave 2.2: tactical coach fairness & moment detection", () => {
  it("never peeks at hidden opponent hands or future opponent plays when recommending moves", () => {
    const tricks: TrickLogEntry[] = [
      makeTrick(1, 0, [
        { playerId: 1, card: c("hearts", 10) },
        { playerId: 2, card: c("hearts", 14) },
        { playerId: 3, card: c("hearts", 2) },
        { playerId: 0, card: c("spades", 9) }, // overcuts partner's winning trick with trump instead of discarding clubs
      ]),
      makeTrick(2, 1, [
        { playerId: 0, card: c("clubs", 3) },
        { playerId: 1, card: c("clubs", 12) },
        { playerId: 2, card: c("clubs", 5) },
        { playerId: 3, card: c("clubs", 7) },
      ]),
    ];

    const baseState = makeCompletedMatchState(tricks);
    const mutatedHandsState = makeCompletedMatchState(tricks, {
      players: [
        { id: 0, seat: 0, name: "أنت", team: 0, hand: [c("spades", 14)], handCount: 1, isHuman: true },
        { id: 1, seat: 1, name: "حسان", team: 1, hand: [c("spades", 13), c("hearts", 13)], handCount: 2, isHuman: false },
        { id: 2, seat: 2, name: "وليد", team: 0, hand: [c("diamonds", 14)], handCount: 1, isHuman: false },
        { id: 3, seat: 3, name: "سمر", team: 1, hand: [c("clubs", 14)], handCount: 1, isHuman: false },
      ],
    });

    const baseReport = analyzeRoundTactics(baseState, 0);
    const mutatedReport = analyzeRoundTactics(mutatedHandsState, 0);
    expect(baseReport).not.toBeNull();
    expect(mutatedReport).toEqual(baseReport);

    // Mutate other seats' cards in trick 2 — trick 1's suggestion and tag must remain identical.
    const alteredLaterTricks: TrickLogEntry[] = [
      tricks[0],
      makeTrick(2, 1, [
        { playerId: 0, card: c("clubs", 3) },
        { playerId: 1, card: c("diamonds", 13) },
        { playerId: 2, card: c("diamonds", 4) },
        { playerId: 3, card: c("diamonds", 9) },
      ]),
    ];
    const laterMutatedReport = analyzeRoundTactics(makeCompletedMatchState(alteredLaterTricks), 0);
    const baseTrick1 = baseReport!.moments.find((m) => m.trickNumber === 1);
    const alteredTrick1 = laterMutatedReport!.moments.find((m) => m.trickNumber === 1);
    expect(baseTrick1?.tag).toBe("overcut-partner");
    expect(alteredTrick1?.tag).toBe(baseTrick1?.tag);
    expect(alteredTrick1?.suggestedCard.id).toBe(baseTrick1?.suggestedCard.id);
    expect(alteredTrick1?.tone).toBe(baseTrick1?.tone);
    expect(alteredTrick1?.title).toBe(baseTrick1?.title);
  });

  it("detects missed-win on 4th seat and supports interactive simulateTrickReplay", () => {
    const tricks: TrickLogEntry[] = [
      makeTrick(1, 3, [
        { playerId: 1, card: c("diamonds", 4) },
        { playerId: 2, card: c("diamonds", 6) },
        { playerId: 3, card: c("diamonds", 9) },
        { playerId: 0, card: c("diamonds", 3) }, // could have won with K♦
      ]),
      makeTrick(2, 0, [
        { playerId: 3, card: c("diamonds", 2) },
        { playerId: 0, card: c("diamonds", 13) },
        { playerId: 1, card: c("diamonds", 5) },
        { playerId: 2, card: c("diamonds", 7) },
      ]),
    ];

    const report = analyzeRoundTactics(makeCompletedMatchState(tricks), 0);
    expect(report).not.toBeNull();
    const missed = report!.moments.find((m) => m.tag === "missed-win");
    expect(missed).toBeDefined();
    expect(missed!.suggestedCard.id).toBe("diamonds-13");

    const flipped = simulateTrickReplay(missed!, "diamonds-13");
    expect(flipped.isLegal).toBe(true);
    expect(flipped.teamWinsTrick).toBe(true);
    expect(flipped.verdict).toBe("optimal");

    const illegal = simulateTrickReplay(missed!, "hearts-14");
    expect(illegal.isLegal).toBe(false);
  });

  it("detects wasted-high-card, unsafe-lead-into-void, and fallback turning point on clean rounds", () => {
    // 1. Wasted high card on 4th seat (plays A♦ when 10♦ already beats 9♦)
    const wastedReport = analyzeRoundTactics(
      makeCompletedMatchState([
        makeTrick(1, 0, [
          { playerId: 1, card: c("diamonds", 4) },
          { playerId: 2, card: c("diamonds", 6) },
          { playerId: 3, card: c("diamonds", 9) },
          { playerId: 0, card: c("diamonds", 14) },
        ]),
        makeTrick(2, 1, [
          { playerId: 0, card: c("diamonds", 10) },
          { playerId: 1, card: c("diamonds", 12) },
          { playerId: 2, card: c("diamonds", 2) },
          { playerId: 3, card: c("diamonds", 3) },
        ]),
      ]),
      0,
    );
    expect(wastedReport?.moments.some((m) => m.tag === "wasted-high-card")).toBe(true);

    // 2. Unsafe lead into opponent proven void in hearts while trump remains unseen
    const voidLeadReport = analyzeRoundTactics(
      makeCompletedMatchState([
        makeTrick(1, 0, [
          { playerId: 0, card: c("hearts", 14) },
          { playerId: 1, card: c("clubs", 2) }, // seat 1 proven void in hearts
          { playerId: 2, card: c("hearts", 4) },
          { playerId: 3, card: c("hearts", 5) },
        ]),
        makeTrick(2, 1, [
          { playerId: 0, card: c("hearts", 8) }, // unsafe lead into seat 1's void!
          { playerId: 1, card: c("spades", 2) },
          { playerId: 2, card: c("hearts", 9) },
          { playerId: 3, card: c("hearts", 10) },
        ]),
        makeTrick(3, 0, [
          { playerId: 1, card: c("diamonds", 2) },
          { playerId: 2, card: c("diamonds", 3) },
          { playerId: 3, card: c("diamonds", 4) },
          { playerId: 0, card: c("diamonds", 14) },
        ]),
      ]),
      0,
    );
    expect(voidLeadReport?.moments.some((m) => m.tag === "unsafe-lead-into-void")).toBe(true);

    // 3. Clean round with 1 trick (no multi-option blunders) -> valid decisive-trick fallback
    const cleanReport = analyzeRoundTactics(
      makeCompletedMatchState([
        makeTrick(1, 0, [
          { playerId: 0, card: c("spades", 14) },
          { playerId: 1, card: c("spades", 2) },
          { playerId: 2, card: c("spades", 3) },
          { playerId: 3, card: c("spades", 4) },
        ]),
      ]),
      0,
    );
    expect(cleanReport).not.toBeNull();
    expect(cleanReport!.moments.length).toBeGreaterThanOrEqual(1);
    expect(cleanReport!.moments.length).toBeLessThanOrEqual(3);
    expect(cleanReport!.turningPoint.tag).toBe("decisive-trick");
    expect(cleanReport!.accuracyScore).toBe(100);
  });

  it("formats concise shareable turning-point card text with contract, trick, accuracy, and public URL", () => {
    const text = formatTurningPointShareText({
      round: 4,
      bid: 9,
      bidderName: "أنت",
      bidderTeam: 0,
      trumpSuit: "spades",
      madeContract: true,
      isMatchVictory: false,
      scores: [24, 10],
      roundTricks: [10, 3],
      accuracyScore: 92,
      turningPointTrick: 7,
      turningPointTitle: "قطع حاسم بورقة طرنيب",
      turningPointSummary: "قطعت ورقة الخصم الكبيرة K♥ بـ 3♠",
      playedCardLabel: "3♠",
    });

    expect(text).toContain("9 ♠");
    expect(text).toContain("24–10");
    expect(text).toContain("اللطشة 7");
    expect(text).toContain("92%");
    expect(text).toContain("https://tarneb.duckdns.org");
  });
});

describe("Wave 2.2: persistent lifetime career beyond 100-round STATS_KEY cap", () => {
  it("accumulates 115 rounds in CAREER_LIFETIME_KEY while capping STATS_KEY at 100", async () => {
    for (let i = 0; i < 115; i += 1) {
      await appendRoundRecord(makeRoundRecord(i));
    }

    const recent = await loadStoredStats();
    expect(recent).toHaveLength(100);

    const career = await loadLifetimeCareer(recent);
    expect(career.totalRounds).toBe(115);

    const summary = summarizeLifetimeCareer(career);
    expect(summary.totalRounds).toBe(115);
    expect(summary.suitBreakdown.map((item) => item.suit)).toEqual(["spades", "hearts", "clubs", "diamonds"]);
    const suitRoundsSum = summary.suitBreakdown.reduce((acc, item) => acc + item.rounds, 0);
    expect(suitRoundsSum).toBe(115);
    expect(summary.bidBreakdown.map((item) => item.bid)).toEqual([7, 8, 9, 10, 11, 12, 13]);

    // Idempotent saveStoredStats / merge must never double-count existing rounds
    await saveStoredStats(recent);
    const afterResave = await loadLifetimeCareer();
    expect(afterResave.totalRounds).toBe(115);

    const remerged = mergeLifetimeCareerWithRecords(afterResave, recent);
    expect(remerged.totalRounds).toBe(115);
  });

  it("backfills legacy devices from STATS_KEY when CAREER_LIFETIME_KEY is absent and resets cleanly", async () => {
    const legacy = Array.from({ length: 12 }, (_, idx) => makeRoundRecord(idx));
    store.set(STATS_KEY, JSON.stringify(legacy));
    expect(store.has(CAREER_LIFETIME_KEY)).toBe(false);

    const career = await loadLifetimeCareer();
    expect(career.totalRounds).toBe(12);
    expect(store.has(CAREER_LIFETIME_KEY)).toBe(true);

    expect(LOCAL_GAME_DATA_KEYS).toContain(CAREER_LIFETIME_KEY);
    await clearStoredStats();
    expect(store.has(STATS_KEY)).toBe(false);
    expect(store.has(CAREER_LIFETIME_KEY)).toBe(false);
  });
});

describe("Wave 2.2: lazy loading & static screen guards", () => {
  it("lazy-loads TacticalCoachSheet from index.tsx and adds breakdowns in stats.tsx without legacy terms", () => {
    const indexSrc = readRepo("app/(tabs)/index.tsx");
    expect(indexSrc).toContain("import(\"@/components/tarneeb/tactical-coach-sheet\")");
    expect(indexSrc).not.toMatch(/^import\s+.*tactical-coach-sheet/m);
    expect(indexSrc).toContain("<TacticalCoachSheet");

    const statsSrc = readRepo("app/(tabs)/stats.tsx");
    expect(statsSrc).toContain("أداؤك حسب نوع الطرنيب");
    expect(statsSrc).toContain("دقة طلباتك حسب المستوى (7–13)");
    expect(statsSrc).toContain("loadLifetimeCareer");
    expect(statsSrc).not.toContain("اللمم");
  });
});
