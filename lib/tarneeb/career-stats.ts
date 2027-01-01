import { isRoundWinForUser } from "./achievements";
import type { RoundRecord, Suit } from "./types";

export const CAREER_LIFETIME_KEY = "tarneeb.careerLifetime.v1";
const MAX_RECENT_RECORD_KEYS = 200;
const CANONICAL_SUIT_ORDER: readonly Suit[] = ["spades", "hearts", "clubs", "diamonds"];
const BID_LEVELS: readonly number[] = [7, 8, 9, 10, 11, 12, 13];

export interface CareerSummary {
  totalRounds: number;
  roundWins: number;
  roundWinRate: number;
  ownContractAttempts: number;
  ownContractsMade: number;
  ownContractRate: number;
  opponentBreaks: number;
  kabwaCount: number;
  bestBidMade: number;
  favoriteTrump: Suit | null;
  favoriteTrumpCount: number;
  bestSingleRoundScore: number;
  longestWinStreak: number;
  currentWinStreak: number;
}

export interface SuitCareerBucket {
  rounds: number;
  wins: number;
  ownAttempts: number;
  ownMade: number;
}

export interface BidCareerBucket {
  bid: number;
  ownAttempts: number;
  ownMade: number;
  opponentAttempts: number;
  opponentBroken: number;
}

export interface LifetimeCareerState {
  version: 1;
  totalRounds: number;
  roundWins: number;
  ownContractAttempts: number;
  ownContractsMade: number;
  opponentBreaks: number;
  kabwaCount: number;
  bestBidMade: number;
  bestSingleRoundScore: number;
  longestWinStreak: number;
  currentWinStreak: number;
  tricksTeam0: number;
  tricksTeam1: number;
  netScoreTeam0: number;
  bySuit: Record<Suit, SuitCareerBucket>;
  byBid: Record<number, BidCareerBucket>;
  recentRecordKeys: string[];
  updatedAt: number;
}

export interface SuitCareerBreakdownItem extends SuitCareerBucket {
  suit: Suit;
  winRate: number;
  ownContractRate: number;
}

export interface BidCareerBreakdownItem extends BidCareerBucket {
  ownContractRate: number;
}

export interface LifetimeCareerSummary extends CareerSummary {
  tricksTeam0: number;
  tricksTeam1: number;
  netScoreTeam0: number;
  suitBreakdown: SuitCareerBreakdownItem[];
  bidBreakdown: BidCareerBreakdownItem[];
}

function emptySuitBucket(): SuitCareerBucket {
  return { rounds: 0, wins: 0, ownAttempts: 0, ownMade: 0 };
}

function emptyBidBucket(bid: number): BidCareerBucket {
  return { bid, ownAttempts: 0, ownMade: 0, opponentAttempts: 0, opponentBroken: 0 };
}

function safeNonNegInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function safeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
}

function clampBidLevel(bid: number): number {
  if (!Number.isFinite(bid)) return 7;
  return Math.max(7, Math.min(13, Math.round(bid)));
}

function isValidSuit(value: unknown): value is Suit {
  return value === "spades" || value === "hearts" || value === "clubs" || value === "diamonds";
}

export function roundRecordKey(record: RoundRecord): string {
  return `${record.timestamp}:${record.roundNumber}:${record.bid}:${record.trump}`;
}

export function createEmptyLifetimeCareer(): LifetimeCareerState {
  const bySuit: Record<Suit, SuitCareerBucket> = {
    spades: emptySuitBucket(),
    hearts: emptySuitBucket(),
    clubs: emptySuitBucket(),
    diamonds: emptySuitBucket(),
  };
  const byBid: Record<number, BidCareerBucket> = {};
  for (const bid of BID_LEVELS) byBid[bid] = emptyBidBucket(bid);
  return {
    version: 1,
    totalRounds: 0,
    roundWins: 0,
    ownContractAttempts: 0,
    ownContractsMade: 0,
    opponentBreaks: 0,
    kabwaCount: 0,
    bestBidMade: 0,
    bestSingleRoundScore: 0,
    longestWinStreak: 0,
    currentWinStreak: 0,
    tricksTeam0: 0,
    tricksTeam1: 0,
    netScoreTeam0: 0,
    bySuit,
    byBid,
    recentRecordKeys: [],
    updatedAt: 0,
  };
}

export function sanitizeLifetimeCareer(raw: unknown): LifetimeCareerState | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Record<string, unknown>;
  if (parsed.version !== 1) return null;

  const base = createEmptyLifetimeCareer();
  const rawBySuit = parsed.bySuit && typeof parsed.bySuit === "object" ? (parsed.bySuit as Record<string, unknown>) : {};
  for (const suit of CANONICAL_SUIT_ORDER) {
    const bucket = rawBySuit[suit];
    if (bucket && typeof bucket === "object") {
      const b = bucket as Record<string, unknown>;
      base.bySuit[suit] = {
        rounds: safeNonNegInt(b.rounds),
        wins: safeNonNegInt(b.wins),
        ownAttempts: safeNonNegInt(b.ownAttempts),
        ownMade: safeNonNegInt(b.ownMade),
      };
    }
  }

  const rawByBid = parsed.byBid && typeof parsed.byBid === "object" ? (parsed.byBid as Record<string, unknown>) : {};
  for (const bid of BID_LEVELS) {
    const bucket = rawByBid[String(bid)];
    if (bucket && typeof bucket === "object") {
      const b = bucket as Record<string, unknown>;
      base.byBid[bid] = {
        bid,
        ownAttempts: safeNonNegInt(b.ownAttempts),
        ownMade: safeNonNegInt(b.ownMade),
        opponentAttempts: safeNonNegInt(b.opponentAttempts),
        opponentBroken: safeNonNegInt(b.opponentBroken),
      };
    }
  }

  const recentKeys = Array.isArray(parsed.recentRecordKeys)
    ? parsed.recentRecordKeys
        .filter((item): item is string => typeof item === "string" && item.length > 0 && item.length <= 120)
        .slice(-MAX_RECENT_RECORD_KEYS)
    : [];

  return {
    ...base,
    totalRounds: safeNonNegInt(parsed.totalRounds),
    roundWins: safeNonNegInt(parsed.roundWins),
    ownContractAttempts: safeNonNegInt(parsed.ownContractAttempts),
    ownContractsMade: safeNonNegInt(parsed.ownContractsMade),
    opponentBreaks: safeNonNegInt(parsed.opponentBreaks),
    kabwaCount: safeNonNegInt(parsed.kabwaCount),
    bestBidMade: safeNonNegInt(parsed.bestBidMade),
    bestSingleRoundScore: safeNonNegInt(parsed.bestSingleRoundScore),
    longestWinStreak: safeNonNegInt(parsed.longestWinStreak),
    currentWinStreak: safeNonNegInt(parsed.currentWinStreak),
    tricksTeam0: safeNonNegInt(parsed.tricksTeam0),
    tricksTeam1: safeNonNegInt(parsed.tricksTeam1),
    netScoreTeam0: safeInt(parsed.netScoreTeam0),
    recentRecordKeys: recentKeys,
    updatedAt: safeNonNegInt(parsed.updatedAt),
  };
}

/**
 * يضيف جولة مكتملة إلى سجل المسيرة الدائم بشكل متكرر-آمن (idempotent):
 * إذا كان مفتاح الجولة موجودًا في آخر 200 مفتاح، لا تُحسب مرتين.
 */
export function applyRoundToLifetimeCareer(state: LifetimeCareerState, record: RoundRecord): LifetimeCareerState {
  const key = roundRecordKey(record);
  if (state.recentRecordKeys.includes(key)) return state;

  const suit: Suit = isValidSuit(record.trump) ? record.trump : "spades";
  const bid = clampBidLevel(record.bid);
  const won = isRoundWinForUser(record);
  const isOwnContract = record.bidderTeam === 0;
  const isOpponentBreak = record.bidderTeam !== 0 && !record.madeContract;
  const currentWinStreak = won ? state.currentWinStreak + 1 : 0;
  const longestWinStreak = Math.max(state.longestWinStreak, currentWinStreak);

  const prevSuit = state.bySuit[suit] ?? emptySuitBucket();
  const nextSuit: SuitCareerBucket = {
    rounds: prevSuit.rounds + 1,
    wins: prevSuit.wins + (won ? 1 : 0),
    ownAttempts: prevSuit.ownAttempts + (isOwnContract ? 1 : 0),
    ownMade: prevSuit.ownMade + (isOwnContract && record.madeContract ? 1 : 0),
  };

  const prevBid = state.byBid[bid] ?? emptyBidBucket(bid);
  const nextBid: BidCareerBucket = {
    bid,
    ownAttempts: prevBid.ownAttempts + (isOwnContract ? 1 : 0),
    ownMade: prevBid.ownMade + (isOwnContract && record.madeContract ? 1 : 0),
    opponentAttempts: prevBid.opponentAttempts + (isOwnContract ? 0 : 1),
    opponentBroken: prevBid.opponentBroken + (isOpponentBreak ? 1 : 0),
  };

  const nextKeys = [...state.recentRecordKeys, key].slice(-MAX_RECENT_RECORD_KEYS);

  return {
    ...state,
    totalRounds: state.totalRounds + 1,
    roundWins: state.roundWins + (won ? 1 : 0),
    ownContractAttempts: state.ownContractAttempts + (isOwnContract ? 1 : 0),
    ownContractsMade: state.ownContractsMade + (isOwnContract && record.madeContract ? 1 : 0),
    opponentBreaks: state.opponentBreaks + (isOpponentBreak ? 1 : 0),
    kabwaCount: state.kabwaCount + (record.tricksTeam0 === 13 ? 1 : 0),
    bestBidMade: isOwnContract && record.madeContract ? Math.max(state.bestBidMade, bid) : state.bestBidMade,
    bestSingleRoundScore: Math.max(state.bestSingleRoundScore, safeInt(record.scoreChange0)),
    longestWinStreak,
    currentWinStreak,
    tricksTeam0: state.tricksTeam0 + safeNonNegInt(record.tricksTeam0),
    tricksTeam1: state.tricksTeam1 + safeNonNegInt(record.tricksTeam1),
    netScoreTeam0: state.netScoreTeam0 + safeInt(record.scoreChange0),
    bySuit: { ...state.bySuit, [suit]: nextSuit },
    byBid: { ...state.byBid, [bid]: nextBid },
    recentRecordKeys: nextKeys,
    updatedAt: Math.max(state.updatedAt, safeNonNegInt(record.timestamp)),
  };
}

function sortRecordsChronologically(records: readonly RoundRecord[]): RoundRecord[] {
  return [...records].sort((a, b) => a.timestamp - b.timestamp || a.roundNumber - b.roundNumber);
}

export function seedLifetimeCareerFromRecords(records: readonly RoundRecord[]): LifetimeCareerState {
  let state = createEmptyLifetimeCareer();
  for (const record of sortRecordsChronologically(records)) {
    state = applyRoundToLifetimeCareer(state, record);
  }
  return state;
}

export function mergeLifetimeCareerWithRecords(
  stored: LifetimeCareerState | null,
  records: readonly RoundRecord[],
): LifetimeCareerState {
  if (!stored) return seedLifetimeCareerFromRecords(records);
  let next = stored;
  for (const record of sortRecordsChronologically(records)) {
    next = applyRoundToLifetimeCareer(next, record);
  }
  return next;
}

export function summarizeLifetimeCareer(state: LifetimeCareerState): LifetimeCareerSummary {
  let favoriteTrump: Suit | null = null;
  let favoriteTrumpCount = 0;

  const suitBreakdown: SuitCareerBreakdownItem[] = CANONICAL_SUIT_ORDER.map((suit) => {
    const bucket = state.bySuit[suit] ?? emptySuitBucket();
    if (bucket.rounds > favoriteTrumpCount) {
      favoriteTrump = suit;
      favoriteTrumpCount = bucket.rounds;
    }
    return {
      suit,
      ...bucket,
      winRate: bucket.rounds === 0 ? 0 : Math.round((bucket.wins / bucket.rounds) * 100),
      ownContractRate: bucket.ownAttempts === 0 ? 0 : Math.round((bucket.ownMade / bucket.ownAttempts) * 100),
    };
  });

  const bidBreakdown: BidCareerBreakdownItem[] = BID_LEVELS.map((bid) => {
    const bucket = state.byBid[bid] ?? emptyBidBucket(bid);
    return {
      ...bucket,
      ownContractRate: bucket.ownAttempts === 0 ? 0 : Math.round((bucket.ownMade / bucket.ownAttempts) * 100),
    };
  });

  return {
    totalRounds: state.totalRounds,
    roundWins: state.roundWins,
    roundWinRate: state.totalRounds === 0 ? 0 : Math.round((state.roundWins / state.totalRounds) * 100),
    ownContractAttempts: state.ownContractAttempts,
    ownContractsMade: state.ownContractsMade,
    ownContractRate: state.ownContractAttempts === 0 ? 0 : Math.round((state.ownContractsMade / state.ownContractAttempts) * 100),
    opponentBreaks: state.opponentBreaks,
    kabwaCount: state.kabwaCount,
    bestBidMade: state.bestBidMade,
    favoriteTrump,
    favoriteTrumpCount,
    bestSingleRoundScore: state.bestSingleRoundScore,
    longestWinStreak: state.longestWinStreak,
    currentWinStreak: state.currentWinStreak,
    tricksTeam0: state.tricksTeam0,
    tricksTeam1: state.tricksTeam1,
    netScoreTeam0: state.netScoreTeam0,
    suitBreakdown,
    bidBreakdown,
  };
}

/**
 * ملخص المسيرة المهنية من سجل الجولات. خالص وحتمي.
 */
export function summarizeCareer(records: RoundRecord[]): CareerSummary {
  const sorted = [...records].sort((a, b) => a.timestamp - b.timestamp);
  const totalRounds = sorted.length;
  let roundWins = 0;
  let ownContractAttempts = 0;
  let ownContractsMade = 0;
  let opponentBreaks = 0;
  let kabwaCount = 0;
  let bestBidMade = 0;
  let bestSingleRoundScore = 0;
  const trumpCounts = new Map<Suit, number>();
  let longestWinStreak = 0;
  let run = 0;
  for (const record of sorted) {
    const won = isRoundWinForUser(record);
    if (won) roundWins++;
    run = won ? run + 1 : 0;
    longestWinStreak = Math.max(longestWinStreak, run);
    if (record.bidderTeam === 0) {
      ownContractAttempts++;
      if (record.madeContract) {
        ownContractsMade++;
        bestBidMade = Math.max(bestBidMade, record.bid);
      }
    } else if (!record.madeContract) {
      opponentBreaks++;
    }
    if (record.tricksTeam0 === 13) kabwaCount++;
    bestSingleRoundScore = Math.max(bestSingleRoundScore, record.scoreChange0);
    trumpCounts.set(record.trump, (trumpCounts.get(record.trump) ?? 0) + 1);
  }
  let favoriteTrump: Suit | null = null;
  let favoriteTrumpCount = 0;
  for (const [suit, count] of trumpCounts) {
    if (count > favoriteTrumpCount) {
      favoriteTrump = suit;
      favoriteTrumpCount = count;
    }
  }
  return {
    totalRounds,
    roundWins,
    roundWinRate: totalRounds === 0 ? 0 : Math.round((roundWins / totalRounds) * 100),
    ownContractAttempts,
    ownContractsMade,
    ownContractRate: ownContractAttempts === 0 ? 0 : Math.round((ownContractsMade / ownContractAttempts) * 100),
    opponentBreaks,
    kabwaCount,
    bestBidMade,
    favoriteTrump,
    favoriteTrumpCount,
    bestSingleRoundScore,
    longestWinStreak,
    currentWinStreak: run,
  };
}
