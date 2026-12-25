import type { ChallengesAdminConfig } from "../../../shared/game-admin-config";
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

export function getChallenge(id: string, config?: ChallengesAdminConfig): ChallengeDef | undefined {
  const base = CHALLENGE_MAP.get(id);
  if (!base) return undefined;
  if (!config) return base;
  const ov = config.overrides?.[id];
  const scale = typeof config.xpScale === "number" && Number.isFinite(config.xpScale)
    ? Math.min(3, Math.max(0.5, config.xpScale))
    : 1;
  const baseXp = ov?.xp ?? base.xp;
  return {
    ...base,
    title: ov?.title && ov.title.trim().length > 0 ? ov.title.trim() : base.title,
    target: ov?.target ?? base.target,
    xp: Math.max(1, Math.round(baseXp * scale)),
  };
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

export function pickDaily(dayKey: string, config?: ChallengesAdminConfig): string[] {
  const disabled = new Set(config?.disabledIds ?? []);
  const pinned: string[] = [];
  for (const id of config?.pinnedDailyIds ?? []) {
    const def = CHALLENGE_MAP.get(id);
    if (!def || def.tier === "weekly" || disabled.has(id) || pinned.includes(id)) continue;
    pinned.push(id);
    if (pinned.length >= 3) return pinned;
  }

  const rng = mulberry32(fnv1a32(`daily:${dayKey}`));
  const easyFiltered = EASY_IDS.filter((id) => !disabled.has(id));
  const mediumFiltered = MEDIUM_IDS.filter((id) => !disabled.has(id));
  const easyPool = easyFiltered.length >= 2 ? [...easyFiltered] : [...EASY_IDS];
  const mediumPool = mediumFiltered.length >= 1 ? [...mediumFiltered] : [...MEDIUM_IDS];

  const picked = [...pinned];
  while (picked.length < 2) {
    const candidates = easyPool.filter((id) => !picked.includes(id));
    if (candidates.length === 0) break;
    picked.push(candidates[Math.floor(rng() * candidates.length)]);
  }
  while (picked.length < 3) {
    const candidates = mediumPool.filter((id) => !picked.includes(id));
    if (candidates.length === 0) {
      const fallback = [...EASY_IDS, ...MEDIUM_IDS].filter((id) => !picked.includes(id));
      if (fallback.length === 0) break;
      picked.push(fallback[Math.floor(rng() * fallback.length)]);
      continue;
    }
    picked.push(candidates[Math.floor(rng() * candidates.length)]);
  }
  return picked.slice(0, 3);
}

export function pickWeekly(weekKey: string, config?: ChallengesAdminConfig): string {
  const disabled = new Set(config?.disabledIds ?? []);
  const pinnedId = config?.pinnedWeeklyId;
  if (pinnedId) {
    const def = CHALLENGE_MAP.get(pinnedId);
    if (def && def.tier === "weekly" && !disabled.has(pinnedId)) {
      return pinnedId;
    }
  }
  const filtered = WEEKLY_IDS.filter((id) => !disabled.has(id));
  const pool = filtered.length > 0 ? filtered : WEEKLY_IDS;
  const rng = mulberry32(fnv1a32(`weekly:${weekKey}`));
  return pool[Math.floor(rng() * pool.length)];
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
