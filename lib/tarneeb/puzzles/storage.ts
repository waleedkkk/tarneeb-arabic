import AsyncStorage from "@react-native-async-storage/async-storage";
import { isValidCalendarDay } from "../progression/schema";
import { PUZZLES_KEY } from "../storage";
import { getPuzzleById } from "./bank";
import { createInitialPuzzleState, MAX_REWARDED_DAYS } from "./state";
import type { PuzzleState } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function optionalDayKey(value: unknown): string | null {
  return typeof value === "string" && isValidCalendarDay(value) ? value : null;
}

export function normalizePuzzleState(raw: unknown): PuzzleState | null {
  if (!isRecord(raw) || raw.schemaVersion !== 1) return null;

  const solvedIds = Array.isArray(raw.solvedIds)
    ? Array.from(
      new Set(
        raw.solvedIds.filter((id): id is string => typeof id === "string" && Boolean(getPuzzleById(id))),
      ),
    )
    : [];

  const dailyRewardedDays = Array.isArray(raw.dailyRewardedDays)
    ? Array.from(
      new Set(
        raw.dailyRewardedDays.filter((day): day is string => typeof day === "string" && isValidCalendarDay(day)),
      ),
    ).slice(-MAX_REWARDED_DAYS)
    : [];

  const streak = nonNegativeInt(raw.streak);
  const bestStreak = Math.max(streak, nonNegativeInt(raw.bestStreak));

  return {
    schemaVersion: 1,
    streak,
    bestStreak,
    lastSolvedDay: optionalDayKey(raw.lastSolvedDay),
    solvedIds,
    dailyRewardedDays,
    dailyAttemptDay: optionalDayKey(raw.dailyAttemptDay),
    dailyWrongAttempts: nonNegativeInt(raw.dailyWrongAttempts),
    totalSolvedCount: Math.max(solvedIds.length, nonNegativeInt(raw.totalSolvedCount)),
  };
}

export async function loadPuzzleState(): Promise<PuzzleState | null> {
  try {
    const raw = await AsyncStorage.getItem(PUZZLES_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return normalizePuzzleState(parsed);
  } catch {
    return null;
  }
}

export async function savePuzzleState(state: PuzzleState): Promise<void> {
  try {
    await AsyncStorage.setItem(PUZZLES_KEY, JSON.stringify(state));
  } catch {
    // لا نمنع اللعب إذا تعذر الحفظ المحلي.
  }
}

export function resetPuzzleMemoryState(): PuzzleState {
  return createInitialPuzzleState();
}
