import type {
  ChallengesAdminConfig,
  RewardUnlockOverrides,
  XpEconomyConfig,
} from "../../../shared/game-admin-config";
import {
  claimAttendanceDay,
  createInitialAttendance,
  type AttendanceState,
} from "./attendance";
import {
  getChallenge,
  pickDaily,
  pickWeekly,
  progressDelta,
  type ChallengeProgress,
} from "./challenges";
import { isAvatarFrameUnlocked, type AvatarFrameId } from "./cosmetics";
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

export const DAILY_ALL_CHALLENGES_BONUS_XP = 75;

export interface ProgressionRuntimeConfig {
  xpEconomy?: Partial<XpEconomyConfig>;
  rewardOverrides?: RewardUnlockOverrides;
  challenges?: ChallengesAdminConfig;
}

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
  day: { key: string; challenges: ChallengeProgress[]; xp: number; allBonusClaimed?: boolean } | null;
  week: { key: string; challenge: ChallengeProgress } | null;
  countedRoundKeys: string[];
  countedMatchIds: string[];
  bests: PersonalBests;
  avatarFrame: AvatarFrameId | null;
  /** تقويم حضور غير عقابي من 7 أيام (اختياري للتوافق الرجعي). */
  attendance?: AttendanceState;
  /** رقم مراجعة إدارية يُرفع عند التصفير/التخفيض حتى لا تعيد المزامنة الـ XP القديم. */
  adminRevision?: number;
}

export type GainKind = "round" | "match" | "challenge" | "streak" | "campaign" | "attendance" | "daily-chest";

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
  usedFreeze?: boolean;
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
    avatarFrame: null,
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

export function ensureDay(
  s: ProgressionState,
  now: Date,
  runtimeConfig?: ProgressionRuntimeConfig,
): ProgressionState {
  const today = dayKey(now);
  const currentWeek = weekKey(now);

  let nextDay = s.day;
  if (nextDay === null || daysBetween(nextDay.key, today) > 0) {
    nextDay = {
      key: today,
      xp: 0,
      challenges: pickDaily(today, runtimeConfig?.challenges).map((id) => ({ id, progress: 0, completed: false })),
    };
  }

  let nextWeek = s.week;
  if (nextWeek === null || daysBetween(nextWeek.key.slice(2), currentWeek.slice(2)) > 0) {
    nextWeek = {
      key: currentWeek,
      challenge: { id: pickWeekly(currentWeek, runtimeConfig?.challenges), progress: 0, completed: false },
    };
  }

  if (nextDay === s.day && nextWeek === s.week) return s;
  return { ...s, day: nextDay, week: nextWeek };
}

function advanceChallenge(
  entry: ChallengeProgress,
  e: RoundEvent | MatchEvent,
  challengesConfig?: ChallengesAdminConfig,
): { entry: ChallengeProgress; gain: Gain | null; completed: boolean } {
  if (entry.completed) return { entry, gain: null, completed: false };
  const def = getChallenge(entry.id, challengesConfig);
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
  runtimeConfig?: ProgressionRuntimeConfig,
  usedFreeze?: boolean,
): ProgressionResult {
  const beforeLevel = levelFromXp(prevState.totalXp, runtimeConfig?.xpEconomy).level;
  const afterLevel = levelFromXp(nextState.totalXp, runtimeConfig?.xpEconomy).level;
  const leveledUpTo = afterLevel > beforeLevel ? afterLevel : null;
  const unlockedRewards = leveledUpTo
    ? rewardsUnlockedBetween(beforeLevel, afterLevel, runtimeConfig?.rewardOverrides)
    : [];
  return {
    state: nextState,
    gains,
    leveledUpTo,
    completedChallengeIds,
    unlockedRewards,
    ...(usedFreeze !== undefined ? { usedFreeze } : {}),
  };
}

export function applyRound(
  s: ProgressionState,
  e: RoundEvent,
  eventMultiplier = 1,
  runtimeConfig?: ProgressionRuntimeConfig,
): ProgressionResult {
  if (s.countedRoundKeys.includes(e.key)) return emptyResult(s);

  const now = new Date(e.at);
  const today = dayKey(now);
  const currentWeek = weekKey(now);
  const ensured = ensureDay(s, now, runtimeConfig);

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
    runtimeConfig?.xpEconomy,
  );
  if (streakRes.bonusXp > 0) {
    gains.push({ kind: "streak", xp: streakRes.bonusXp, label: `سلسلة ${streakRes.next.streak} يوم` });
  }

  const xpForRound = roundXp(e, eventMultiplier, runtimeConfig?.xpEconomy);
  if (xpForRound > 0) {
    gains.push({ kind: "round", xp: xpForRound, label: "جولة" });
  }

  let nextDay = ensured.day;
  if (nextDay && daysBetween(nextDay.key, today) === 0) {
    const updatedChallenges = nextDay.challenges.map((entry) => {
      const res = advanceChallenge(entry, e, runtimeConfig?.challenges);
      if (res.gain) gains.push(res.gain);
      if (res.completed) completedChallengeIds.push(entry.id);
      return res.entry;
    });
    const allDone =
      !nextDay.allBonusClaimed &&
      updatedChallenges.length >= 3 &&
      updatedChallenges.every((c) => c.completed);
    if (allDone) {
      gains.push({
        kind: "daily-chest",
        xp: DAILY_ALL_CHALLENGES_BONUS_XP,
        label: "صندوق إتمام التحديات اليومية",
      });
    }
    nextDay = {
      ...nextDay,
      challenges: updatedChallenges,
      ...(allDone ? { allBonusClaimed: true } : {}),
    };
  }

  let nextWeek = ensured.week;
  if (nextWeek && nextWeek.key === currentWeek) {
    const res = advanceChallenge(nextWeek.challenge, e, runtimeConfig?.challenges);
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

  return finalizeResult(s, nextState, gains, completedChallengeIds, runtimeConfig, streakRes.usedFreeze);
}

export function applyMatch(
  s: ProgressionState,
  e: MatchEvent,
  eventMultiplier = 1,
  runtimeConfig?: ProgressionRuntimeConfig,
): ProgressionResult {
  if (s.countedMatchIds.includes(e.matchId)) return emptyResult(s);

  const now = new Date(e.at);
  const today = dayKey(now);
  const currentWeek = weekKey(now);
  const ensured = ensureDay(s, now, runtimeConfig);

  const gains: Gain[] = [];
  const completedChallengeIds: string[] = [];

  const xpForMatch = matchXp(e, eventMultiplier, runtimeConfig?.xpEconomy);
  if (xpForMatch > 0) {
    gains.push({ kind: "match", xp: xpForMatch, label: "فوز بالمباراة" });
  }

  let nextDay = ensured.day;
  if (nextDay && daysBetween(nextDay.key, today) === 0) {
    const updatedChallenges = nextDay.challenges.map((entry) => {
      const res = advanceChallenge(entry, e, runtimeConfig?.challenges);
      if (res.gain) gains.push(res.gain);
      if (res.completed) completedChallengeIds.push(entry.id);
      return res.entry;
    });
    const allDone =
      !nextDay.allBonusClaimed &&
      updatedChallenges.length >= 3 &&
      updatedChallenges.every((c) => c.completed);
    if (allDone) {
      gains.push({
        kind: "daily-chest",
        xp: DAILY_ALL_CHALLENGES_BONUS_XP,
        label: "صندوق إتمام التحديات اليومية",
      });
    }
    nextDay = {
      ...nextDay,
      challenges: updatedChallenges,
      ...(allDone ? { allBonusClaimed: true } : {}),
    };
  }

  let nextWeek = ensured.week;
  if (nextWeek && nextWeek.key === currentWeek) {
    const res = advanceChallenge(nextWeek.challenge, e, runtimeConfig?.challenges);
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

  return finalizeResult(s, nextState, gains, completedChallengeIds, runtimeConfig);
}

/** يضيف مكافأة XP مباشرة (مثل مكافآت مراحل رحلة المجلس) ويحافظ على عدّاد اليوم والترقية. */
export function applyBonusXp(
  s: ProgressionState,
  input: { xp: number; label: string; at: number },
  runtimeConfig?: ProgressionRuntimeConfig,
): ProgressionResult {
  const safeXp = Number.isFinite(input.xp) && input.xp > 0 ? Math.floor(input.xp) : 0;
  if (safeXp <= 0) return emptyResult(s);

  const now = new Date(Number.isFinite(input.at) ? input.at : Date.now());
  const today = dayKey(now);
  const ensured = ensureDay(s, now, runtimeConfig);
  let nextDay = ensured.day;
  const isSameDay = nextDay !== null && daysBetween(nextDay.key, today) === 0;
  if (isSameDay && nextDay) {
    nextDay = { ...nextDay, xp: nextDay.xp + safeXp };
  }

  const nextState: ProgressionState = {
    ...ensured,
    totalXp: ensured.totalXp + safeXp,
    day: nextDay,
    bests: {
      ...ensured.bests,
      mostXpInDay: isSameDay && nextDay ? Math.max(ensured.bests.mostXpInDay, nextDay.xp) : ensured.bests.mostXpInDay,
    },
  };

  return finalizeResult(s, nextState, [{ kind: "campaign", xp: safeXp, label: input.label }], [], runtimeConfig);
}

/** يستلم مكافأة تقويم الحضور لليوم (مرة واحدة لكل يوم ميلادي بدورة 1..7). */
export function applyAttendanceClaim(
  s: ProgressionState,
  at: number,
  runtimeConfig?: ProgressionRuntimeConfig,
): ProgressionResult {
  const now = new Date(Number.isFinite(at) ? at : Date.now());
  const claim = claimAttendanceDay(s.attendance ?? createInitialAttendance(), now);
  if (!claim.claimed || !claim.reward) return emptyResult(s);

  const today = dayKey(now);
  const ensured = ensureDay(s, now, runtimeConfig);
  let nextDay = ensured.day;
  const isSameDay = nextDay !== null && daysBetween(nextDay.key, today) === 0;
  if (isSameDay && nextDay) {
    nextDay = { ...nextDay, xp: nextDay.xp + claim.reward.xp };
  }

  const nextState: ProgressionState = {
    ...ensured,
    totalXp: ensured.totalXp + claim.reward.xp,
    day: nextDay,
    attendance: claim.next,
    bests: {
      ...ensured.bests,
      mostXpInDay: isSameDay && nextDay ? Math.max(ensured.bests.mostXpInDay, nextDay.xp) : ensured.bests.mostXpInDay,
    },
  };

  return finalizeResult(
    s,
    nextState,
    [{ kind: "attendance", xp: claim.reward.xp, label: `حضور اليوم ${claim.reward.day}: ${claim.reward.label}` }],
    [],
    runtimeConfig,
  );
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

function mergeChallengeEntry(a: ChallengeProgress, b: ChallengeProgress): ChallengeProgress {
  const def = getChallenge(a.id);
  const rawProgress = Math.max(a.progress, b.progress);
  const progress = def ? Math.min(def.target, rawProgress) : rawProgress;
  const completed = def ? progress >= def.target : a.completed || b.completed;
  return { id: a.id, progress, completed };
}

function mergeTailUnion(primary: string[], secondary: string[], maxLen: number): string[] {
  const primaryTail: string[] = [];
  const primarySet = new Set<string>();
  for (let i = primary.length - 1; i >= 0; i--) {
    const key = primary[i];
    if (!primarySet.has(key)) {
      primarySet.add(key);
      primaryTail.push(key);
    }
  }
  primaryTail.reverse();
  const secondaryUnique: string[] = [];
  const seen = new Set(primarySet);
  for (const key of secondary) {
    if (!seen.has(key)) {
      seen.add(key);
      secondaryUnique.push(key);
    }
  }
  return [...secondaryUnique, ...primaryTail].slice(-maxLen);
}

function pickPrimarySide(local: ProgressionState, remote: ProgressionState): { primary: ProgressionState; secondary: ProgressionState; sameActiveDay: boolean } {
  if (local.lastActiveDay !== null && remote.lastActiveDay !== null) {
    const diff = daysBetween(local.lastActiveDay, remote.lastActiveDay);
    if (diff > 0) return { primary: remote, secondary: local, sameActiveDay: false };
    if (diff < 0) return { primary: local, secondary: remote, sameActiveDay: false };
    return remote.totalXp > local.totalXp
      ? { primary: remote, secondary: local, sameActiveDay: true }
      : { primary: local, secondary: remote, sameActiveDay: true };
  }
  if (remote.lastActiveDay !== null && local.lastActiveDay === null) {
    return { primary: remote, secondary: local, sameActiveDay: false };
  }
  if (local.lastActiveDay !== null && remote.lastActiveDay === null) {
    return { primary: local, secondary: remote, sameActiveDay: false };
  }
  return remote.totalXp > local.totalXp
    ? { primary: remote, secondary: local, sameActiveDay: false }
    : { primary: local, secondary: remote, sameActiveDay: false };
}

function mergeDay(primary: ProgressionState, secondary: ProgressionState): ProgressionState["day"] {
  const cloneDay = (d: NonNullable<ProgressionState["day"]>) => ({
    key: d.key,
    xp: d.xp,
    challenges: d.challenges.map((c) => ({ ...c })),
    ...(d.allBonusClaimed === true ? { allBonusClaimed: true } : {}),
  });
  if (!primary.day) return secondary.day ? cloneDay(secondary.day) : null;
  if (!secondary.day) return cloneDay(primary.day);
  const diff = daysBetween(primary.day.key, secondary.day.key);
  if (diff > 0) return cloneDay(secondary.day);
  if (diff < 0) return cloneDay(primary.day);
  const byId = new Map<string, ChallengeProgress>();
  for (const entry of primary.day.challenges) {
    byId.set(entry.id, { ...entry });
  }
  for (const entry of secondary.day.challenges) {
    const existing = byId.get(entry.id);
    byId.set(entry.id, existing ? mergeChallengeEntry(existing, entry) : { ...entry });
  }
  const allBonusClaimed = primary.day.allBonusClaimed === true || secondary.day.allBonusClaimed === true;
  return {
    key: primary.day.key,
    xp: Math.max(primary.day.xp, secondary.day.xp),
    challenges: Array.from(byId.values()),
    ...(allBonusClaimed ? { allBonusClaimed: true } : {}),
  };
}

function mergeAttendance(
  local: ProgressionState["attendance"],
  remote: ProgressionState["attendance"],
): ProgressionState["attendance"] {
  if (!local && !remote) return undefined;
  if (!local) return { ...remote! };
  if (!remote) return { ...local };
  if (local.lastClaimDay && remote.lastClaimDay) {
    const diff = daysBetween(local.lastClaimDay, remote.lastClaimDay);
    if (diff > 0) {
      return {
        cycleDay: remote.cycleDay,
        lastClaimDay: remote.lastClaimDay,
        totalClaims: Math.max(local.totalClaims, remote.totalClaims),
      };
    }
    if (diff < 0) {
      return {
        cycleDay: local.cycleDay,
        lastClaimDay: local.lastClaimDay,
        totalClaims: Math.max(local.totalClaims, remote.totalClaims),
      };
    }
    return {
      cycleDay: Math.max(local.cycleDay, remote.cycleDay),
      lastClaimDay: local.lastClaimDay,
      totalClaims: Math.max(local.totalClaims, remote.totalClaims),
    };
  }
  const winner = remote.lastClaimDay ? remote : local;
  return {
    cycleDay: winner.cycleDay,
    lastClaimDay: winner.lastClaimDay,
    totalClaims: Math.max(local.totalClaims, remote.totalClaims),
  };
}

function mergeWeek(primary: ProgressionState, secondary: ProgressionState): ProgressionState["week"] {
  if (!primary.week) return secondary.week ? { key: secondary.week.key, challenge: { ...secondary.week.challenge } } : null;
  if (!secondary.week) return { key: primary.week.key, challenge: { ...primary.week.challenge } };
  const diff = daysBetween(primary.week.key.slice(2), secondary.week.key.slice(2));
  if (diff > 0) return { key: secondary.week.key, challenge: { ...secondary.week.challenge } };
  if (diff < 0) return { key: primary.week.key, challenge: { ...primary.week.challenge } };
  if (primary.week.challenge.id === secondary.week.challenge.id) {
    return {
      key: primary.week.key,
      challenge: mergeChallengeEntry(primary.week.challenge, secondary.week.challenge),
    };
  }
  return { key: primary.week.key, challenge: { ...primary.week.challenge } };
}

export function mergeProgression(local: ProgressionState, remote: ProgressionState): ProgressionState {
  const localRev = local.adminRevision ?? 0;
  const remoteRev = remote.adminRevision ?? 0;
  if (localRev !== remoteRev) {
    const authoritative = remoteRev > localRev ? remote : local;
    return {
      ...authoritative,
      day: authoritative.day
        ? {
            ...authoritative.day,
            challenges: authoritative.day.challenges.map((c) => ({ ...c })),
          }
        : null,
      week: authoritative.week
        ? {
            ...authoritative.week,
            challenge: { ...authoritative.week.challenge },
          }
        : null,
      countedRoundKeys: [...authoritative.countedRoundKeys],
      countedMatchIds: [...authoritative.countedMatchIds],
      bests: { ...authoritative.bests },
      adminRevision: Math.max(localRev, remoteRev),
    };
  }

  const { primary, secondary, sameActiveDay } = pickPrimarySide(local, remote);
  const totalXp = Math.max(local.totalXp, remote.totalXp);
  const mergedLevel = levelFromXp(totalXp).level;
  const streak = sameActiveDay ? Math.max(local.streak, remote.streak) : primary.streak;
  const bestStreak = Math.max(local.bestStreak, remote.bestStreak, streak);
  const freezeWeek = sameActiveDay ? (primary.freezeWeek ?? secondary.freezeWeek) : primary.freezeWeek;
  const seededAt =
    local.seededAt !== null && remote.seededAt !== null
      ? Math.min(local.seededAt, remote.seededAt)
      : (local.seededAt ?? remote.seededAt);
  const avatarFrame =
    primary.avatarFrame && isAvatarFrameUnlocked(primary.avatarFrame, mergedLevel)
      ? primary.avatarFrame
      : null;
  const mergedAttendance = mergeAttendance(local.attendance, remote.attendance);

  return {
    schemaVersion: 1,
    totalXp,
    seededAt,
    lastActiveDay: primary.lastActiveDay,
    streak,
    bestStreak,
    freezeWeek,
    day: mergeDay(primary, secondary),
    week: mergeWeek(primary, secondary),
    countedRoundKeys: mergeTailUnion(primary.countedRoundKeys, secondary.countedRoundKeys, MAX_COUNTED_ROUND_KEYS),
    countedMatchIds: mergeTailUnion(primary.countedMatchIds, secondary.countedMatchIds, MAX_COUNTED_MATCH_IDS),
    bests: {
      bestBidMade: Math.max(local.bests.bestBidMade, remote.bests.bestBidMade),
      bestRoundWinStreak: Math.max(local.bests.bestRoundWinStreak, remote.bests.bestRoundWinStreak),
      currentRoundWinStreak: primary.bests.currentRoundWinStreak,
      mostXpInDay: Math.max(local.bests.mostXpInDay, remote.bests.mostXpInDay),
    },
    avatarFrame,
    ...(mergedAttendance ? { attendance: mergedAttendance } : {}),
    ...(localRev > 0 ? { adminRevision: localRev } : {}),
  };
}
