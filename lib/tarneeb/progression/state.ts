import {
  getChallenge,
  pickDaily,
  pickWeekly,
  progressDelta,
  type ChallengeProgress,
} from "./challenges";
import { rewardsUnlockedBetween, type RewardDef } from "./rewards";
import {
  applyActiveDay,
  dayKey,
  daysBetween,
  weekKey,
  type StreakState,
} from "./streak";
import type { MatchEvent, RoundEvent } from "./types";
import { levelFromXp, matchXp, roundXp } from "./xp";

export interface PersonalBests {
  bestBidMade: number;
  bestRoundWinStreak: number;
  currentRoundWinStreak: number;
  mostXpInDay: number;
}

export interface ProgressionState extends StreakState {
  schemaVersion: 1;
  totalXp: number;
  seededAt: number | null;
  day: { key: string; challenges: ChallengeProgress[]; xp: number } | null;
  week: { key: string; challenge: ChallengeProgress } | null;
  countedRoundKeys: string[];
  countedMatchIds: string[];
  bests: PersonalBests;
}

export type GainKind = "round" | "match" | "challenge" | "streak";

export interface Gain {
  kind: GainKind;
  xp: number;
  label: string;
}

export interface ProgressionResult {
  state: ProgressionState;
  gains: Gain[];
  leveledUpTo: number | null;
  completedChallengeIds: string[];
  unlockedRewards: RewardDef[];
}

export const MAX_COUNTED_ROUND_KEYS = 50;
export const MAX_COUNTED_MATCH_IDS = 20;
const LEGACY_MAX_RECORDS = 100;
const LEGACY_XP_PER_RECORD = 10;
const LEGACY_XP_PER_BADGE = 50;
const LEGACY_MAX_XP = 2000;

export function createInitialProgression(): ProgressionState {
  return {
    schemaVersion: 1,
    totalXp: 0,
    seededAt: null,
    lastActiveDay: null,
    streak: 0,
    bestStreak: 0,
    freezeWeek: null,
    day: null,
    week: null,
    countedRoundKeys: [],
    countedMatchIds: [],
    bests: {
      bestBidMade: 0,
      bestRoundWinStreak: 0,
      currentRoundWinStreak: 0,
      mostXpInDay: 0,
    },
  };
}

function emptyResult(state: ProgressionState): ProgressionResult {
  return {
    state,
    gains: [],
    leveledUpTo: null,
    completedChallengeIds: [],
    unlockedRewards: [],
  };
}

export function ensureDay(s: ProgressionState, now: Date): ProgressionState {
  const today = dayKey(now);
  const currentWeek = weekKey(now);

  let nextDay = s.day;
  if (nextDay === null || daysBetween(nextDay.key, today) > 0) {
    nextDay = {
      key: today,
      xp: 0,
      challenges: pickDaily(today).map((id) => ({ id, progress: 0, completed: false })),
    };
  }

  let nextWeek = s.week;
  if (nextWeek === null || daysBetween(nextWeek.key.slice(2), currentWeek.slice(2)) > 0) {
    nextWeek = {
      key: currentWeek,
      challenge: { id: pickWeekly(currentWeek), progress: 0, completed: false },
    };
  }

  if (nextDay === s.day && nextWeek === s.week) return s;
  return { ...s, day: nextDay, week: nextWeek };
}

function advanceChallenge(
  entry: ChallengeProgress,
  e: RoundEvent | MatchEvent,
): { entry: ChallengeProgress; gain: Gain | null; completed: boolean } {
  if (entry.completed) return { entry, gain: null, completed: false };
  const def = getChallenge(entry.id);
  if (!def) return { entry, gain: null, completed: false };
  const delta = progressDelta(def.metric, e);
  if (delta <= 0) return { entry, gain: null, completed: false };
  const progress = Math.min(def.target, entry.progress + delta);
  const completed = progress >= def.target;
  return {
    entry: { id: entry.id, progress, completed },
    gain: completed ? { kind: "challenge", xp: def.xp, label: def.title } : null,
    completed,
  };
}

function finalizeResult(
  prevState: ProgressionState,
  nextState: ProgressionState,
  gains: Gain[],
  completedChallengeIds: string[],
): ProgressionResult {
  const beforeLevel = levelFromXp(prevState.totalXp).level;
  const afterLevel = levelFromXp(nextState.totalXp).level;
  const leveledUpTo = afterLevel > beforeLevel ? afterLevel : null;
  const unlockedRewards = leveledUpTo ? rewardsUnlockedBetween(beforeLevel, afterLevel) : [];
  return {
    state: nextState,
    gains,
    leveledUpTo,
    completedChallengeIds,
    unlockedRewards,
  };
}

export function applyRound(s: ProgressionState, e: RoundEvent): ProgressionResult {
  if (s.countedRoundKeys.includes(e.key)) return emptyResult(s);

  const now = new Date(e.at);
  const today = dayKey(now);
  const currentWeek = weekKey(now);
  const ensured = ensureDay(s, now);

  const gains: Gain[] = [];
  const completedChallengeIds: string[] = [];

  const streakRes = applyActiveDay(
    {
      lastActiveDay: ensured.lastActiveDay,
      streak: ensured.streak,
      bestStreak: ensured.bestStreak,
      freezeWeek: ensured.freezeWeek,
    },
    now,
  );
  if (streakRes.bonusXp > 0) {
    gains.push({ kind: "streak", xp: streakRes.bonusXp, label: `سلسلة ${streakRes.next.streak} يوم` });
  }

  const xpForRound = roundXp(e);
  if (xpForRound > 0) {
    gains.push({ kind: "round", xp: xpForRound, label: "جولة" });
  }

  let nextDay = ensured.day;
  if (nextDay && daysBetween(nextDay.key, today) === 0) {
    const updatedChallenges = nextDay.challenges.map((entry) => {
      const res = advanceChallenge(entry, e);
      if (res.gain) gains.push(res.gain);
      if (res.completed) completedChallengeIds.push(entry.id);
      return res.entry;
    });
    nextDay = { ...nextDay, challenges: updatedChallenges };
  }

  let nextWeek = ensured.week;
  if (nextWeek && nextWeek.key === currentWeek) {
    const res = advanceChallenge(nextWeek.challenge, e);
    if (res.gain) gains.push(res.gain);
    if (res.completed) completedChallengeIds.push(nextWeek.challenge.id);
    nextWeek = { ...nextWeek, challenge: res.entry };
  }

  const gainedTotal = gains.reduce((sum, g) => sum + g.xp, 0);
  const isSameDay = nextDay !== null && daysBetween(nextDay.key, today) === 0;
  if (isSameDay && nextDay) {
    nextDay = { ...nextDay, xp: nextDay.xp + gainedTotal };
  }

  const userWonRound = (e.bidderTeam === 0 && e.madeContract) || (e.bidderTeam === 1 && !e.madeContract);
  const currentRoundWinStreak = userWonRound ? ensured.bests.currentRoundWinStreak + 1 : 0;
  const bestRoundWinStreak = Math.max(ensured.bests.bestRoundWinStreak, currentRoundWinStreak);
  const bestBidMade = e.bidderTeam === 0 && e.madeContract ? Math.max(ensured.bests.bestBidMade, e.bid) : ensured.bests.bestBidMade;
  const mostXpInDay = isSameDay && nextDay ? Math.max(ensured.bests.mostXpInDay, nextDay.xp) : ensured.bests.mostXpInDay;

  const nextState: ProgressionState = {
    ...ensured,
    ...streakRes.next,
    totalXp: ensured.totalXp + gainedTotal,
    day: nextDay,
    week: nextWeek,
    countedRoundKeys: [...ensured.countedRoundKeys, e.key].slice(-MAX_COUNTED_ROUND_KEYS),
    bests: {
      bestBidMade,
      bestRoundWinStreak,
      currentRoundWinStreak,
      mostXpInDay,
    },
  };

  return finalizeResult(s, nextState, gains, completedChallengeIds);
}

export function applyMatch(s: ProgressionState, e: MatchEvent): ProgressionResult {
  if (s.countedMatchIds.includes(e.matchId)) return emptyResult(s);

  const now = new Date(e.at);
  const today = dayKey(now);
  const currentWeek = weekKey(now);
  const ensured = ensureDay(s, now);

  const gains: Gain[] = [];
  const completedChallengeIds: string[] = [];

  const xpForMatch = matchXp(e);
  if (xpForMatch > 0) {
    gains.push({ kind: "match", xp: xpForMatch, label: "فوز بالمباراة" });
  }

  let nextDay = ensured.day;
  if (nextDay && daysBetween(nextDay.key, today) === 0) {
    const updatedChallenges = nextDay.challenges.map((entry) => {
      const res = advanceChallenge(entry, e);
      if (res.gain) gains.push(res.gain);
      if (res.completed) completedChallengeIds.push(entry.id);
      return res.entry;
    });
    nextDay = { ...nextDay, challenges: updatedChallenges };
  }

  let nextWeek = ensured.week;
  if (nextWeek && nextWeek.key === currentWeek) {
    const res = advanceChallenge(nextWeek.challenge, e);
    if (res.gain) gains.push(res.gain);
    if (res.completed) completedChallengeIds.push(nextWeek.challenge.id);
    nextWeek = { ...nextWeek, challenge: res.entry };
  }

  const gainedTotal = gains.reduce((sum, g) => sum + g.xp, 0);
  const isSameDay = nextDay !== null && daysBetween(nextDay.key, today) === 0;
  if (isSameDay && nextDay) {
    nextDay = { ...nextDay, xp: nextDay.xp + gainedTotal };
  }

  const nextState: ProgressionState = {
    ...ensured,
    totalXp: ensured.totalXp + gainedTotal,
    day: nextDay,
    week: nextWeek,
    countedMatchIds: [...ensured.countedMatchIds, e.matchId].slice(-MAX_COUNTED_MATCH_IDS),
    bests: {
      ...ensured.bests,
      mostXpInDay: isSameDay && nextDay ? Math.max(ensured.bests.mostXpInDay, nextDay.xp) : ensured.bests.mostXpInDay,
    },
  };

  return finalizeResult(s, nextState, gains, completedChallengeIds);
}

export function seedFromLegacy(
  s: ProgressionState,
  roundCount: number,
  unlockedBadgeCount: number,
  now: number,
): ProgressionState {
  if (s.seededAt !== null) return s;
  const safeRounds = Math.min(LEGACY_MAX_RECORDS, Math.max(0, Number.isFinite(roundCount) ? Math.floor(roundCount) : 0));
  const safeBadges = Math.max(0, Number.isFinite(unlockedBadgeCount) ? Math.floor(unlockedBadgeCount) : 0);
  const seedXp = Math.min(LEGACY_MAX_XP, safeRounds * LEGACY_XP_PER_RECORD + safeBadges * LEGACY_XP_PER_BADGE);
  return {
    ...s,
    totalXp: s.totalXp + seedXp,
    seededAt: now,
  };
}
