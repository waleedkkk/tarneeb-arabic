import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { evaluateAchievements } from "../achievements";
import { loadCustomPartners, loadStoredStats } from "../storage";
import { getChallenge, type ChallengeDef, type ChallengeProgress } from "./challenges";
import type { RewardDef } from "./rewards";
import {
  applyMatch,
  applyRound,
  createInitialProgression,
  ensureDay,
  seedFromLegacy,
  type Gain,
  type ProgressionResult,
  type ProgressionState,
} from "./state";
import { loadProgression, saveProgression } from "./storage";
import type { LevelInfo, MatchEvent, RoundEvent } from "./types";
import { levelFromXp } from "./xp";

export interface Celebration {
  leveledUpTo: number | null;
  completedChallengeIds: string[];
  unlockedRewards: RewardDef[];
  gains: Gain[];
}

export interface ProgressionContextValue {
  hydrated: boolean;
  state: ProgressionState;
  level: LevelInfo;
  daily: Array<ChallengeProgress & { def: ChallengeDef }>;
  weekly: (ChallengeProgress & { def: ChallengeDef }) | null;
  recordRound: (e: RoundEvent) => void;
  recordMatch: (e: MatchEvent) => void;
  celebration: Celebration | null;
  dismissCelebration: () => void;
  reset: () => Promise<void>;
}

type PendingEvent =
  | { kind: "round"; event: RoundEvent }
  | { kind: "match"; event: MatchEvent };

const ProgressionContext = createContext<ProgressionContextValue | null>(null);

function mergeCelebration(prev: Celebration | null, res: ProgressionResult): Celebration | null {
  if (!res.leveledUpTo && res.completedChallengeIds.length === 0) return prev;
  if (!prev) {
    return {
      leveledUpTo: res.leveledUpTo,
      completedChallengeIds: res.completedChallengeIds,
      unlockedRewards: res.unlockedRewards,
      gains: res.gains,
    };
  }
  const challengeIds = Array.from(new Set([...prev.completedChallengeIds, ...res.completedChallengeIds]));
  const rewardMap = new Map<string, RewardDef>();
  for (const r of [...prev.unlockedRewards, ...res.unlockedRewards]) {
    rewardMap.set(r.id, r);
  }
  const nextLevel = res.leveledUpTo
    ? Math.max(prev.leveledUpTo ?? 0, res.leveledUpTo)
    : prev.leveledUpTo;
  return {
    leveledUpTo: nextLevel,
    completedChallengeIds: challengeIds,
    unlockedRewards: Array.from(rewardMap.values()),
    gains: [...prev.gains, ...res.gains],
  };
}

export function ProgressionProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [state, setState] = useState<ProgressionState>(() => ensureDay(createInitialProgression(), new Date()));
  const [celebration, setCelebration] = useState<Celebration | null>(null);

  const hydratedRef = useRef(false);
  const stateRef = useRef<ProgressionState>(state);
  const pendingRef = useRef<PendingEvent[]>([]);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const mountedRef = useRef(true);

  const commitResult = useCallback((res: ProgressionResult) => {
    stateRef.current = res.state;
    if (mountedRef.current) {
      setState(res.state);
      if (res.leveledUpTo || res.completedChallengeIds.length > 0) {
        setCelebration((prev) => mergeCelebration(prev, res));
      }
    }
  }, []);

  const enqueueEvent = useCallback((item: PendingEvent) => {
    queueRef.current = queueRef.current
      .then(async () => {
        const current = stateRef.current;
        const res = item.kind === "round" ? applyRound(current, item.event) : applyMatch(current, item.event);
        if (res.state === current) return;
        commitResult(res);
        await saveProgression(res.state);
      })
      .catch(() => {
        // نحافظ على استمرارية الطابور حتى لو تعذر الحفظ.
      });
  }, [commitResult]);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    void (async () => {
      let loaded = await loadProgression();
      if (!loaded) {
        const [records, partners] = await Promise.all([
          loadStoredStats().catch(() => []),
          loadCustomPartners().catch(() => []),
        ]);
        const unlockedCount = evaluateAchievements(records, partners.length > 0).filter((b) => b.unlocked).length;
        loaded = seedFromLegacy(createInitialProgression(), records.length, unlockedCount, Date.now());
      }
      const ready = ensureDay(loaded, new Date());
      if (cancelled) return;
      stateRef.current = ready;
      setState(ready);
      await saveProgression(ready);
      if (cancelled) return;
      hydratedRef.current = true;
      setHydrated(true);
      const queued = pendingRef.current;
      pendingRef.current = [];
      for (const item of queued) {
        enqueueEvent(item);
      }
    })();
    return () => {
      cancelled = true;
      mountedRef.current = false;
    };
  }, [enqueueEvent]);

  const recordRound = useCallback((event: RoundEvent) => {
    if (!hydratedRef.current) {
      pendingRef.current.push({ kind: "round", event });
      return;
    }
    enqueueEvent({ kind: "round", event });
  }, [enqueueEvent]);

  const recordMatch = useCallback((event: MatchEvent) => {
    if (!hydratedRef.current) {
      pendingRef.current.push({ kind: "match", event });
      return;
    }
    enqueueEvent({ kind: "match", event });
  }, [enqueueEvent]);

  const dismissCelebration = useCallback(() => {
    setCelebration(null);
  }, []);

  const reset = useCallback(async () => {
    pendingRef.current = [];
    const fresh: ProgressionState = {
      ...ensureDay(createInitialProgression(), new Date()),
      seededAt: Date.now(),
    };
    stateRef.current = fresh;
    if (mountedRef.current) {
      setState(fresh);
      setCelebration(null);
    }
    queueRef.current = Promise.resolve();
  }, []);

  const level = useMemo(() => levelFromXp(state.totalXp), [state.totalXp]);

  const daily = useMemo(() => {
    const list = state.day?.challenges ?? [];
    return list
      .map((entry) => {
        const def = getChallenge(entry.id);
        return def ? { ...entry, def } : null;
      })
      .filter((item): item is ChallengeProgress & { def: ChallengeDef } => item !== null);
  }, [state.day]);

  const weekly = useMemo(() => {
    const entry = state.week?.challenge;
    if (!entry) return null;
    const def = getChallenge(entry.id);
    return def ? { ...entry, def } : null;
  }, [state.week]);

  const value = useMemo<ProgressionContextValue>(() => ({
    hydrated,
    state,
    level,
    daily,
    weekly,
    recordRound,
    recordMatch,
    celebration,
    dismissCelebration,
    reset,
  }), [hydrated, state, level, daily, weekly, recordRound, recordMatch, celebration, dismissCelebration, reset]);

  return <ProgressionContext.Provider value={value}>{children}</ProgressionContext.Provider>;
}

export function useProgression(): ProgressionContextValue {
  const context = useContext(ProgressionContext);
  if (!context) {
    throw new Error("يجب استخدام useProgression داخل ProgressionProvider");
  }
  return context;
}
