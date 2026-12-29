import type { PuzzlesAdminConfig } from "../../../shared/game-admin-config";
import { daysBetween } from "../progression/streak";
import { getDailyPuzzleMeta, getPuzzleMetaById, PUZZLE_COUNT } from "./meta";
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
  config?: PuzzlesAdminConfig,
): PuzzleSubmissionResult {
  const puzzle = getPuzzleMetaById(input.puzzleId);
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

  const dailyXpFirstTry = config?.dailyXpFirstTry ?? DAILY_PUZZLE_XP_FIRST_TRY;
  const dailyXpRetry = config?.dailyXpRetry ?? DAILY_PUZZLE_XP_RETRY;
  const archiveXp = config?.archiveXp ?? ARCHIVE_PUZZLE_XP;
  const dailyPuzzle = getDailyPuzzleMeta(input.dayKey, config);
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
    xpAwarded = firstTryDaily ? dailyXpFirstTry : dailyXpRetry;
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
    xpAwarded = archiveXp;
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
    totalPuzzles: PUZZLE_COUNT,
    dailySolved: isDailyPuzzleSolved(state, dayKey),
    streak: state.streak,
    bestStreak: state.bestStreak,
  };
}

/**
 * دمج رتيب لحالة الألغاز: اتحاد الألغاز المحلولة والأيام المكافأة، وأحدث يوم لسلسلة
 * الأيام والمحاولات، وأعلى أفضل سلسلة وإجمالي حلول.
 */
export function mergePuzzleState(local: PuzzleState, remote: PuzzleState): PuzzleState {
  const solvedIds = Array.from(new Set([...remote.solvedIds, ...local.solvedIds]));
  const dailyRewardedDays = Array.from(
    new Set([...remote.dailyRewardedDays, ...local.dailyRewardedDays]),
  )
    .sort((a, b) => a.localeCompare(b))
    .slice(-MAX_REWARDED_DAYS);

  let lastSolvedDay: string | null = null;
  let streak = 0;
  if (local.lastSolvedDay !== null && remote.lastSolvedDay !== null) {
    const diff = daysBetween(local.lastSolvedDay, remote.lastSolvedDay);
    if (diff > 0) {
      lastSolvedDay = remote.lastSolvedDay;
      streak = remote.streak;
    } else if (diff < 0) {
      lastSolvedDay = local.lastSolvedDay;
      streak = local.streak;
    } else {
      lastSolvedDay = local.lastSolvedDay;
      streak = Math.max(local.streak, remote.streak);
    }
  } else if (remote.lastSolvedDay !== null) {
    lastSolvedDay = remote.lastSolvedDay;
    streak = remote.streak;
  } else if (local.lastSolvedDay !== null) {
    lastSolvedDay = local.lastSolvedDay;
    streak = local.streak;
  } else {
    lastSolvedDay = null;
    streak = Math.max(local.streak, remote.streak);
  }

  const bestStreak = Math.max(local.bestStreak, remote.bestStreak, streak);

  let dailyAttemptDay: string | null = null;
  let dailyWrongAttempts = 0;
  if (local.dailyAttemptDay !== null && remote.dailyAttemptDay !== null) {
    const diff = daysBetween(local.dailyAttemptDay, remote.dailyAttemptDay);
    if (diff > 0) {
      dailyAttemptDay = remote.dailyAttemptDay;
      dailyWrongAttempts = remote.dailyWrongAttempts;
    } else if (diff < 0) {
      dailyAttemptDay = local.dailyAttemptDay;
      dailyWrongAttempts = local.dailyWrongAttempts;
    } else {
      dailyAttemptDay = local.dailyAttemptDay;
      dailyWrongAttempts = Math.max(local.dailyWrongAttempts, remote.dailyWrongAttempts);
    }
  } else if (remote.dailyAttemptDay !== null) {
    dailyAttemptDay = remote.dailyAttemptDay;
    dailyWrongAttempts = remote.dailyWrongAttempts;
  } else if (local.dailyAttemptDay !== null) {
    dailyAttemptDay = local.dailyAttemptDay;
    dailyWrongAttempts = local.dailyWrongAttempts;
  }

  const totalSolvedCount = Math.max(solvedIds.length, local.totalSolvedCount, remote.totalSolvedCount);

  return {
    schemaVersion: 1,
    streak,
    bestStreak,
    lastSolvedDay,
    solvedIds,
    dailyRewardedDays,
    dailyAttemptDay,
    dailyWrongAttempts,
    totalSolvedCount,
  };
}

export function hasMeaningfulPuzzleProgress(state: PuzzleState): boolean {
  return (
    state.solvedIds.length > 0 ||
    state.dailyRewardedDays.length > 0 ||
    state.totalSolvedCount > 0 ||
    state.lastSolvedDay !== null ||
    state.dailyAttemptDay !== null
  );
}

