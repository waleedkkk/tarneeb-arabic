import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useProgression } from "../progression/progression-context";
import { useRemoteGameConfig } from "../remote-config";
import { dayKey } from "../progression/streak";
import { getDailyPuzzleMeta, getPuzzleMetaById, type PuzzleMeta } from "./meta";
import {
  ARCHIVE_PUZZLE_XP,
  DAILY_PUZZLE_XP_FIRST_TRY,
  DAILY_PUZZLE_XP_RETRY,
  createInitialPuzzleState,
  getPuzzleSummary,
  isPuzzleSolved,
  mergePuzzleState,
  submitPuzzleAnswer,
} from "./state";
import { loadPuzzleState, savePuzzleState } from "./storage";
import type { PuzzleState, PuzzleSubmissionResult } from "./types";

export interface PuzzlePushEvent {
  reason: "answer" | "reset";
  state: PuzzleState;
}

export interface PuzzleContextValue {
  hydrated: boolean;
  state: PuzzleState;
  todayKey: string;
  dailyPuzzle: PuzzleMeta;
  xpRewards: { dailyFirstTry: number; dailyRetry: number; archive: number };
  summary: ReturnType<typeof getPuzzleSummary>;
  isSolved: (puzzleId: string) => boolean;
  submitAnswer: (puzzleId: string, optionId: string, isDailyMode: boolean) => PuzzleSubmissionResult;
  mergeRemote: (remote: PuzzleState) => Promise<PuzzleState>;
  subscribePush: (listener: (event: PuzzlePushEvent) => void) => () => void;
  reset: () => Promise<void>;
}

const PuzzleContext = createContext<PuzzleContextValue | null>(null);

export function PuzzleProvider({ children }: { children: React.ReactNode }) {
  const { grantBonusXp } = useProgression();
  const remoteConfig = useRemoteGameConfig();
  const puzzlesAdmin = remoteConfig.config.content.puzzles;
  const [state, setState] = useState<PuzzleState>(createInitialPuzzleState);
  const [hydrated, setHydrated] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const pushListenersRef = useRef(new Set<(event: PuzzlePushEvent) => void>());

  const emitPush = useCallback((event: PuzzlePushEvent) => {
    for (const listener of pushListenersRef.current) {
      listener(event);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void loadPuzzleState()
      .then((loaded) => {
        if (!active) return;
        if (loaded) {
          stateRef.current = loaded;
          setState(loaded);
        }
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const todayKey = dayKey(new Date());
  const dailyPuzzle = useMemo(() => getDailyPuzzleMeta(todayKey, puzzlesAdmin), [todayKey, puzzlesAdmin]);
  const xpRewards = useMemo(
    () => ({
      dailyFirstTry: puzzlesAdmin.dailyXpFirstTry ?? DAILY_PUZZLE_XP_FIRST_TRY,
      dailyRetry: puzzlesAdmin.dailyXpRetry ?? DAILY_PUZZLE_XP_RETRY,
      archive: puzzlesAdmin.archiveXp ?? ARCHIVE_PUZZLE_XP,
    }),
    [puzzlesAdmin.dailyXpFirstTry, puzzlesAdmin.dailyXpRetry, puzzlesAdmin.archiveXp],
  );

  const submitAnswer = useCallback(
    (puzzleId: string, optionId: string, isDailyMode: boolean): PuzzleSubmissionResult => {
      const currentDayKey = dayKey(new Date());
      const res = submitPuzzleAnswer(
        stateRef.current,
        {
          puzzleId,
          optionId,
          isDailyMode,
          dayKey: currentDayKey,
        },
        puzzlesAdmin,
      );
      if (res.state !== stateRef.current) {
        stateRef.current = res.state;
        setState(res.state);
        void savePuzzleState(res.state);
        emitPush({ reason: "answer", state: res.state });
      }
      if (res.xpAwarded > 0) {
        const puzzle = getPuzzleMetaById(puzzleId);
        const label = puzzle ? `لغز اليوم · ${puzzle.title}` : "لغز اليوم";
        grantBonusXp(res.xpAwarded, label, Date.now());
      }
      return res;
    },
    [emitPush, grantBonusXp, puzzlesAdmin],
  );

  const mergeRemote = useCallback(async (remote: PuzzleState): Promise<PuzzleState> => {
    const merged = mergePuzzleState(stateRef.current, remote);
    if (JSON.stringify(merged) !== JSON.stringify(stateRef.current)) {
      stateRef.current = merged;
      setState(merged);
    }
    await savePuzzleState(merged);
    return merged;
  }, []);

  const subscribePush = useCallback((listener: (event: PuzzlePushEvent) => void) => {
    pushListenersRef.current.add(listener);
    return () => {
      pushListenersRef.current.delete(listener);
    };
  }, []);

  const reset = useCallback(async () => {
    const fresh = createInitialPuzzleState();
    stateRef.current = fresh;
    setState(fresh);
    emitPush({ reason: "reset", state: fresh });
    await savePuzzleState(fresh);
  }, [emitPush]);

  const isSolved = useCallback((puzzleId: string) => isPuzzleSolved(state, puzzleId), [state]);
  const summary = useMemo(() => getPuzzleSummary(state, todayKey), [state, todayKey]);

  const value = useMemo<PuzzleContextValue>(() => ({
    hydrated,
    state,
    todayKey,
    dailyPuzzle,
    xpRewards,
    summary,
    isSolved,
    submitAnswer,
    mergeRemote,
    subscribePush,
    reset,
  }), [hydrated, state, todayKey, dailyPuzzle, xpRewards, summary, isSolved, submitAnswer, mergeRemote, subscribePush, reset]);

  return <PuzzleContext.Provider value={value}>{children}</PuzzleContext.Provider>;
}

export function usePuzzles(): PuzzleContextValue {
  const context = useContext(PuzzleContext);
  if (!context) {
    throw new Error("يجب استخدام usePuzzles داخل PuzzleProvider");
  }
  return context;
}
