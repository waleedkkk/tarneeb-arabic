import type { AiLevel, Suit } from "../types";
import type { MatchEvent, RoundEvent } from "./types";

export type ChallengeTier = "easy" | "medium" | "weekly";

export type ChallengeMetric =
  | { type: "rounds" }
  | { type: "contractsMade" }
  | { type: "breaks" }
  | { type: "bidMadeAtLeast"; bid: number }
  | { type: "breakBidAtLeast"; bid: number }
  | { type: "roundTricksAtLeast"; tricks: number }
  | { type: "contractMadeWithTrump"; suit: Suit }
  | { type: "matchesWon" }
  | { type: "soloMatchesWonAtLeast"; level: AiLevel };

export interface ChallengeDef {
  id: string;
  tier: ChallengeTier;
  title: string;
  target: number;
  metric: ChallengeMetric;
  xp: number;
}

export interface ChallengeProgress {
  id: string;
  progress: number;
  completed: boolean;
}

export const CHALLENGES: ChallengeDef[] = [
  { id: "play-3", tier: "easy", title: "العب 3 جولات", target: 3, metric: { type: "rounds" }, xp: 30 },
  { id: "play-5", tier: "easy", title: "العب 5 جولات", target: 5, metric: { type: "rounds" }, xp: 30 },
  { id: "make-1", tier: "easy", title: "حقق طلبًا واحدًا", target: 1, metric: { type: "contractsMade" }, xp: 30 },
  { id: "break-1", tier: "easy", title: "اكسر طلبًا للخصم", target: 1, metric: { type: "breaks" }, xp: 30 },
  { id: "tricks-7", tier: "easy", title: "اجمع 7 لطوش في جولة", target: 1, metric: { type: "roundTricksAtLeast", tricks: 7 }, xp: 30 },
  { id: "win-1", tier: "easy", title: "اربح مباراة", target: 1, metric: { type: "matchesWon" }, xp: 30 },
  { id: "spades-1", tier: "easy", title: "حقق طلبًا والطرنيب بستوني", target: 1, metric: { type: "contractMadeWithTrump", suit: "spades" }, xp: 30 },
  { id: "hearts-1", tier: "easy", title: "حقق طلبًا والطرنيب كبة", target: 1, metric: { type: "contractMadeWithTrump", suit: "hearts" }, xp: 30 },
  { id: "make-3", tier: "medium", title: "حقق 3 طلبات", target: 3, metric: { type: "contractsMade" }, xp: 50 },
  { id: "break-2", tier: "medium", title: "اكسر طلبين للخصم", target: 2, metric: { type: "breaks" }, xp: 50 },
  { id: "bid-9", tier: "medium", title: "حقق طلب 9 أو أعلى", target: 1, metric: { type: "bidMadeAtLeast", bid: 9 }, xp: 50 },
  { id: "bid-10", tier: "medium", title: "حقق طلب 10 أو أعلى", target: 1, metric: { type: "bidMadeAtLeast", bid: 10 }, xp: 60 },
  { id: "tricks-10", tier: "medium", title: "اجمع 10 لطوش في جولة", target: 1, metric: { type: "roundTricksAtLeast", tricks: 10 }, xp: 60 },
  { id: "break-9", tier: "medium", title: "اكسر طلب 9 أو أعلى", target: 1, metric: { type: "breakBidAtLeast", bid: 9 }, xp: 60 },
  { id: "win-balanced", tier: "medium", title: "اربح مباراة فردية على متوازن أو أعلى", target: 1, metric: { type: "soloMatchesWonAtLeast", level: "متوازن" }, xp: 60 },
  { id: "w-win-3", tier: "weekly", title: "اربح 3 مباريات فردية على متوازن أو أعلى", target: 3, metric: { type: "soloMatchesWonAtLeast", level: "متوازن" }, xp: 200 },
  { id: "w-make-15", tier: "weekly", title: "حقق 15 طلبًا", target: 15, metric: { type: "contractsMade" }, xp: 200 },
  { id: "w-break-8", tier: "weekly", title: "اكسر 8 طلبات للخصم", target: 8, metric: { type: "breaks" }, xp: 200 },
  { id: "w-bid-11", tier: "weekly", title: "حقق طلب 11 أو أعلى", target: 1, metric: { type: "bidMadeAtLeast", bid: 11 }, xp: 200 },
  { id: "w-expert", tier: "weekly", title: "اربح مباراة فردية على خبير", target: 1, metric: { type: "soloMatchesWonAtLeast", level: "خبير" }, xp: 250 },
];

const CHALLENGE_MAP = new Map<string, ChallengeDef>(CHALLENGES.map((c) => [c.id, c]));
const EASY_IDS = CHALLENGES.filter((c) => c.tier === "easy").map((c) => c.id);
const MEDIUM_IDS = CHALLENGES.filter((c) => c.tier === "medium").map((c) => c.id);
const WEEKLY_IDS = CHALLENGES.filter((c) => c.tier === "weekly").map((c) => c.id);

const LEVEL_RANK: Record<AiLevel, number> = {
  "مبتدئ": 0,
  "متوازن": 1,
  "خبير": 2,
};

export function getChallenge(id: string): ChallengeDef | undefined {
  return CHALLENGE_MAP.get(id);
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickDaily(dayKey: string): string[] {
  const rng = mulberry32(fnv1a32(`daily:${dayKey}`));
  const easyPool = [...EASY_IDS];
  const firstIdx = Math.floor(rng() * easyPool.length);
  const first = easyPool.splice(firstIdx, 1)[0];
  const secondIdx = Math.floor(rng() * easyPool.length);
  const second = easyPool[secondIdx];
  const mediumIdx = Math.floor(rng() * MEDIUM_IDS.length);
  const medium = MEDIUM_IDS[mediumIdx];
  return [first, second, medium];
}

export function pickWeekly(weekKey: string): string {
  const rng = mulberry32(fnv1a32(`weekly:${weekKey}`));
  return WEEKLY_IDS[Math.floor(rng() * WEEKLY_IDS.length)];
}

function isRoundEvent(e: RoundEvent | MatchEvent): e is RoundEvent {
  return "key" in e;
}

export function progressDelta(metric: ChallengeMetric, e: RoundEvent | MatchEvent): number {
  if (metric.type === "matchesWon") {
    return !isRoundEvent(e) && e.won ? 1 : 0;
  }
  if (metric.type === "soloMatchesWonAtLeast") {
    if (isRoundEvent(e) || !e.won || e.mode !== "solo" || !e.aiLevel) return 0;
    return LEVEL_RANK[e.aiLevel] >= LEVEL_RANK[metric.level] ? 1 : 0;
  }

  if (!isRoundEvent(e)) return 0;

  const userMade = e.bidderTeam === 0 && e.madeContract;
  const userBroke = e.bidderTeam === 1 && !e.madeContract;

  switch (metric.type) {
    case "rounds":
      return 1;
    case "contractsMade":
      return userMade ? 1 : 0;
    case "breaks":
      return userBroke ? 1 : 0;
    case "bidMadeAtLeast":
      return userMade && e.bid >= metric.bid ? 1 : 0;
    case "breakBidAtLeast":
      return userBroke && e.bid >= metric.bid ? 1 : 0;
    case "roundTricksAtLeast":
      return e.tricksTeam0 >= metric.tricks ? 1 : 0;
    case "contractMadeWithTrump":
      return userMade && e.trump === metric.suit ? 1 : 0;
  }
}
