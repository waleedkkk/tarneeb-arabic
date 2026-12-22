import type { RewardDef } from "./rewards";
import {
  applyMatch,
  applyRound,
  createInitialProgression,
  ensureDay,
  type Gain,
  type ProgressionResult,
  type ProgressionState,
} from "./state";
import type { MatchEvent, RoundEvent } from "./types";

export interface Celebration {
  leveledUpTo: number | null;
  completedChallengeIds: string[];
  unlockedRewards: RewardDef[];
  gains: Gain[];
}

export interface ProgressionSnapshot {
  hydrated: boolean;
  state: ProgressionState;
  celebration: Celebration | null;
}

type PendingEvent =
  | { kind: "round"; event: RoundEvent }
  | { kind: "match"; event: MatchEvent };

export interface ProgressionControllerDeps {
  load: () => Promise<ProgressionState | null>;
  save: (state: ProgressionState) => Promise<void>;
  seedLegacy: (initial: ProgressionState, nowMs: number) => Promise<ProgressionState>;
  now?: () => Date;
}

export function mergeCelebration(prev: Celebration | null, res: ProgressionResult): Celebration | null {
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

export function createProgressionController(deps: ProgressionControllerDeps) {
  const now = deps.now ?? (() => new Date());
  let epoch = 0;
  let disposed = false;
  let snapshot: ProgressionSnapshot = {
    hydrated: false,
    state: ensureDay(createInitialProgression(), now()),
    celebration: null,
  };
  let pending: PendingEvent[] = [];
  let queue: Promise<void> = Promise.resolve();
  const listeners = new Set<(next: ProgressionSnapshot) => void>();

  const emit = () => {
    if (disposed) return;
    for (const listener of listeners) {
      listener(snapshot);
    }
  };

  const enqueue = (item: PendingEvent) => {
    const capturedEpoch = epoch;
    queue = queue
      .then(async () => {
        if (disposed || epoch !== capturedEpoch) return;
        const current = snapshot.state;
        const res = item.kind === "round" ? applyRound(current, item.event) : applyMatch(current, item.event);
        if (res.state === current) return;
        snapshot = {
          ...snapshot,
          state: res.state,
          celebration: mergeCelebration(snapshot.celebration, res),
        };
        emit();
        if (disposed || epoch !== capturedEpoch) return;
        await deps.save(res.state);
      })
      .catch(() => {
        // نحافظ على استمرارية الطابور حتى لو تعذر الحفظ.
      });
  };

  const hydrate = async (): Promise<void> => {
    const capturedEpoch = epoch;
    const currentNow = now();
    let loaded = await deps.load().catch(() => null);
    if (disposed || epoch !== capturedEpoch) return;
    if (!loaded) {
      loaded = await deps.seedLegacy(createInitialProgression(), currentNow.getTime());
      if (disposed || epoch !== capturedEpoch) return;
    }
    const ready = ensureDay(loaded, currentNow);
    snapshot = { ...snapshot, state: ready };
    emit();
    await deps.save(ready).catch(() => undefined);
    if (disposed || epoch !== capturedEpoch) return;
    snapshot = { ...snapshot, hydrated: true };
    emit();
    const buffered = pending;
    pending = [];
    for (const item of buffered) {
      enqueue(item);
    }
  };

  const recordRound = (event: RoundEvent) => {
    if (!snapshot.hydrated) {
      pending.push({ kind: "round", event });
      return;
    }
    enqueue({ kind: "round", event });
  };

  const recordMatch = (event: MatchEvent) => {
    if (!snapshot.hydrated) {
      pending.push({ kind: "match", event });
      return;
    }
    enqueue({ kind: "match", event });
  };

  const dismissCelebration = () => {
    if (!snapshot.celebration) return;
    snapshot = { ...snapshot, celebration: null };
    emit();
  };

  const reset = async (): Promise<void> => {
    epoch += 1;
    pending = [];
    queue = Promise.resolve();
    const currentNow = now();
    snapshot = {
      hydrated: true,
      state: {
        ...ensureDay(createInitialProgression(), currentNow),
        seededAt: currentNow.getTime(),
      },
      celebration: null,
    };
    emit();
  };

  const flush = async (): Promise<void> => {
    await queue;
  };

  const subscribe = (listener: (next: ProgressionSnapshot) => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const dispose = () => {
    disposed = true;
    listeners.clear();
  };

  return {
    getSnapshot: () => snapshot,
    subscribe,
    hydrate,
    recordRound,
    recordMatch,
    dismissCelebration,
    reset,
    flush,
    dispose,
  };
}
