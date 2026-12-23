import { daysBetween } from "../progression/streak";
import { getDailyPuzzle, getPuzzleById, PUZZLE_BANK } from "./bank";
import type { PuzzleState, PuzzleSubmissionInput, PuzzleSubmissionResult } from "./types";

export const DAILY_PUZZLE_XP_FIRST_TRY = 40;
export const DAILY_PUZZLE_XP_RETRY = 20;
export const ARCHIVE_PUZZLE_XP = 15;
export const MAX_REWARDED_DAYS = 90;

export function createInitialPuzzleState(): PuzzleState {
  return {
    schemaVersion: 1,
    streak: 0,
    bestStreak: 0,
    lastSolvedDay: null,
    solvedIds: [],
    dailyRewardedDays: [],
    dailyAttemptDay: null,
    dailyWrongAttempts: 0,
    totalSolvedCount: 0,
  };
}

export function isDailyPuzzleSolved(state: PuzzleState, dayKey: string): boolean {
  return state.dailyRewardedDays.includes(dayKey);
}

export function isPuzzleSolved(state: PuzzleState, puzzleId: string): boolean {
  return state.solvedIds.includes(puzzleId);
}

/**
 * يقيّم إجابة لغز (لغز اليوم أو من الأرشيف) بشكل خالص وحتمي مع حماية تكرار XP:
 * - لغز اليوم: +40 XP من المحاولة الأولى، أو +20 XP بعد محاولة خاطئة (مرة واحدة في اليوم) + تحديث سلسلة الأيام.
 * - لغز الأرشيف: +15 XP عند أول حل صحيح لذلك اللغز (مرة واحدة فقط).
 */
export function submitPuzzleAnswer(
  state: PuzzleState,
  input: PuzzleSubmissionInput,
): PuzzleSubmissionResult {
  const puzzle = getPuzzleById(input.puzzleId);
  if (!puzzle) {
    return {
      state,
      correct: false,
      xpAwarded: 0,
      firstTryDaily: false,
      alreadySolvedBefore: false,
      streakIncreased: false,
    };
  }

  const dailyPuzzle = getDailyPuzzle(input.dayKey);
  const isTodayDaily = input.isDailyMode && puzzle.id === dailyPuzzle.id;
  const wrongToday = state.dailyAttemptDay === input.dayKey ? state.dailyWrongAttempts : 0;
  const correct = input.optionId === puzzle.correctOptionId;

  if (!correct) {
    if (!isTodayDaily || isDailyPuzzleSolved(state, input.dayKey)) {
      return {
        state,
        correct: false,
        xpAwarded: 0,
        firstTryDaily: false,
        alreadySolvedBefore: isPuzzleSolved(state, puzzle.id),
        streakIncreased: false,
      };
    }
    return {
      state: {
        ...state,
        dailyAttemptDay: input.dayKey,
        dailyWrongAttempts: wrongToday + 1,
      },
      correct: false,
      xpAwarded: 0,
      firstTryDaily: false,
      alreadySolvedBefore: isPuzzleSolved(state, puzzle.id),
      streakIncreased: false,
    };
  }

  const alreadySolvedBefore = state.solvedIds.includes(puzzle.id);
  const alreadyRewardedToday = state.dailyRewardedDays.includes(input.dayKey);

  let xpAwarded = 0;
  let firstTryDaily = false;
  let streak = state.streak;
  let bestStreak = state.bestStreak;
  let lastSolvedDay = state.lastSolvedDay;
  let streakIncreased = false;
  let dailyRewardedDays = state.dailyRewardedDays;

  if (isTodayDaily && !alreadyRewardedToday) {
    firstTryDaily = wrongToday === 0;
    xpAwarded = firstTryDaily ? DAILY_PUZZLE_XP_FIRST_TRY : DAILY_PUZZLE_XP_RETRY;
    dailyRewardedDays = [...state.dailyRewardedDays, input.dayKey].slice(-MAX_REWARDED_DAYS);

    if (lastSolvedDay === null) {
      streak = 1;
      streakIncreased = true;
      lastSolvedDay = input.dayKey;
    } else {
      const diff = daysBetween(lastSolvedDay, input.dayKey);
      if (diff === 1) {
        streak += 1;
        streakIncreased = true;
        lastSolvedDay = input.dayKey;
      } else if (diff > 1) {
        streak = 1;
        streakIncreased = true;
        lastSolvedDay = input.dayKey;
      }
    }
    bestStreak = Math.max(bestStreak, streak);
  } else if (!alreadySolvedBefore) {
    xpAwarded = ARCHIVE_PUZZLE_XP;
  }

  const solvedIds = alreadySolvedBefore ? state.solvedIds : [...state.solvedIds, puzzle.id];
  const totalSolvedCount = alreadySolvedBefore && (!isTodayDaily || alreadyRewardedToday)
    ? state.totalSolvedCount
    : state.totalSolvedCount + 1;

  const nextState: PuzzleState = {
    schemaVersion: 1,
    streak,
    bestStreak,
    lastSolvedDay,
    solvedIds,
    dailyRewardedDays,
    dailyAttemptDay: isTodayDaily ? input.dayKey : state.dailyAttemptDay,
    dailyWrongAttempts: isTodayDaily ? wrongToday : state.dailyWrongAttempts,
    totalSolvedCount,
  };

  return {
    state: nextState,
    correct: true,
    xpAwarded,
    firstTryDaily,
    alreadySolvedBefore,
    streakIncreased,
  };
}

export function getPuzzleSummary(state: PuzzleState, dayKey: string): {
  solvedCount: number;
  totalPuzzles: number;
  dailySolved: boolean;
  streak: number;
  bestStreak: number;
} {
  return {
    solvedCount: state.solvedIds.length,
    totalPuzzles: PUZZLE_BANK.length,
    dailySolved: isDailyPuzzleSolved(state, dayKey),
    streak: state.streak,
    bestStreak: state.bestStreak,
  };
}
