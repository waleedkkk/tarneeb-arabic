import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useProgression } from "../progression/progression-context";
import { dayKey } from "../progression/streak";
import { getDailyPuzzle, getPuzzleById } from "./bank";
import { createInitialPuzzleState, getPuzzleSummary, isPuzzleSolved, submitPuzzleAnswer } from "./state";
import { loadPuzzleState, savePuzzleState } from "./storage";
import type { PuzzleState, PuzzleSubmissionResult, TarneebPuzzle } from "./types";

export interface PuzzleContextValue {
  hydrated: boolean;
  state: PuzzleState;
  todayKey: string;
  dailyPuzzle: TarneebPuzzle;
  summary: ReturnType<typeof getPuzzleSummary>;
  isSolved: (puzzleId: string) => boolean;
  submitAnswer: (puzzleId: string, optionId: string, isDailyMode: boolean) => PuzzleSubmissionResult;
  reset: () => Promise<void>;
}

const PuzzleContext = createContext<PuzzleContextValue | null>(null);

export function PuzzleProvider({ children }: { children: React.ReactNode }) {
  const { grantBonusXp } = useProgression();
  const [state, setState] = useState<PuzzleState>(createInitialPuzzleState);
  const [hydrated, setHydrated] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;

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
  const dailyPuzzle = useMemo(() => getDailyPuzzle(todayKey), [todayKey]);

  const submitAnswer = useCallback(
    (puzzleId: string, optionId: string, isDailyMode: boolean): PuzzleSubmissionResult => {
      const currentDayKey = dayKey(new Date());
      const res = submitPuzzleAnswer(stateRef.current, {
        puzzleId,
        optionId,
        isDailyMode,
        dayKey: currentDayKey,
      });
      if (res.state !== stateRef.current) {
        stateRef.current = res.state;
        setState(res.state);
        void savePuzzleState(res.state);
      }
      if (res.xpAwarded > 0) {
        const puzzle = getPuzzleById(puzzleId);
        const label = puzzle ? `لغز اليوم · ${puzzle.title}` : "لغز اليوم";
        grantBonusXp(res.xpAwarded, label, Date.now());
      }
      return res;
    },
    [grantBonusXp],
  );

  const reset = useCallback(async () => {
    const fresh = createInitialPuzzleState();
    stateRef.current = fresh;
    setState(fresh);
    await savePuzzleState(fresh);
  }, []);

  const isSolved = useCallback((puzzleId: string) => isPuzzleSolved(state, puzzleId), [state]);
  const summary = useMemo(() => getPuzzleSummary(state, todayKey), [state, todayKey]);

  const value = useMemo<PuzzleContextValue>(() => ({
    hydrated,
    state,
    todayKey,
    dailyPuzzle,
    summary,
    isSolved,
    submitAnswer,
    reset,
  }), [hydrated, state, todayKey, dailyPuzzle, summary, isSolved, submitAnswer, reset]);

  return <PuzzleContext.Provider value={value}>{children}</PuzzleContext.Provider>;
}

export function usePuzzles(): PuzzleContextValue {
  const context = useContext(PuzzleContext);
  if (!context) {
    throw new Error("يجب استخدام usePuzzles داخل PuzzleProvider");
  }
  return context;
}
