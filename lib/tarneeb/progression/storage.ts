import AsyncStorage from "@react-native-async-storage/async-storage";
import { PROGRESSION_KEY } from "../storage";
import { getChallenge, type ChallengeProgress } from "./challenges";
import {
  MAX_COUNTED_MATCH_IDS,
  MAX_COUNTED_ROUND_KEYS,
  createInitialProgression,
  type ProgressionState,
} from "./state";

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_KEY_RE = /^W-\d{4}-\d{2}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function isValidCalendarDay(key: string): boolean {
  if (!DAY_KEY_RE.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function optionalDayKey(value: unknown): string | null {
  return typeof value === "string" && isValidCalendarDay(value) ? value : null;
}

function optionalWeekKey(value: unknown): string | null {
  return typeof value === "string" && WEEK_KEY_RE.test(value) && isValidCalendarDay(value.slice(2))
    ? value
    : null;
}

function normalizeChallengeProgress(raw: unknown): ChallengeProgress | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  const def = getChallenge(raw.id);
  if (!def) return null;
  const progress = Math.min(def.target, nonNegativeInt(raw.progress));
  return {
    id: raw.id,
    progress,
    completed: progress >= def.target,
  };
}

function normalizeStringArray(raw: unknown, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.length > 0).slice(-maxLen);
}

export function normalizeProgression(raw: unknown): ProgressionState | null {
  if (!isRecord(raw) || raw.schemaVersion !== 1) return null;

  const base = createInitialProgression();
  const seededAt =
    typeof raw.seededAt === "number" && Number.isFinite(raw.seededAt) && raw.seededAt >= 0
      ? Math.floor(raw.seededAt)
      : null;

  let day: ProgressionState["day"] = null;
  if (isRecord(raw.day)) {
    const key = optionalDayKey(raw.day.key);
    if (key && Array.isArray(raw.day.challenges)) {
      const normalized = raw.day.challenges.map(normalizeChallengeProgress);
      if (normalized.length > 0 && normalized.every((c): c is ChallengeProgress => c !== null)) {
        day = {
          key,
          xp: nonNegativeInt(raw.day.xp),
          challenges: normalized,
        };
      }
    }
  }

  let week: ProgressionState["week"] = null;
  if (isRecord(raw.week)) {
    const key = optionalWeekKey(raw.week.key);
    const challenge = normalizeChallengeProgress(raw.week.challenge);
    if (key && challenge) {
      week = { key, challenge };
    }
  }

  const rawBests = isRecord(raw.bests) ? raw.bests : {};

  return {
    ...base,
    totalXp: nonNegativeInt(raw.totalXp),
    seededAt,
    lastActiveDay: optionalDayKey(raw.lastActiveDay),
    streak: nonNegativeInt(raw.streak),
    bestStreak: nonNegativeInt(raw.bestStreak),
    freezeWeek: optionalWeekKey(raw.freezeWeek),
    day,
    week,
    countedRoundKeys: normalizeStringArray(raw.countedRoundKeys, MAX_COUNTED_ROUND_KEYS),
    countedMatchIds: normalizeStringArray(raw.countedMatchIds, MAX_COUNTED_MATCH_IDS),
    bests: {
      bestBidMade: nonNegativeInt(rawBests.bestBidMade),
      bestRoundWinStreak: nonNegativeInt(rawBests.bestRoundWinStreak),
      currentRoundWinStreak: nonNegativeInt(rawBests.currentRoundWinStreak),
      mostXpInDay: nonNegativeInt(rawBests.mostXpInDay),
    },
  };
}

export async function loadProgression(): Promise<ProgressionState | null> {
  try {
    const raw = await AsyncStorage.getItem(PROGRESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return normalizeProgression(parsed);
  } catch {
    return null;
  }
}

export async function saveProgression(s: ProgressionState): Promise<void> {
  try {
    await AsyncStorage.setItem(PROGRESSION_KEY, JSON.stringify(s));
  } catch {
    // لا نمنع اللعب إذا تعذر الحفظ المحلي.
  }
}
