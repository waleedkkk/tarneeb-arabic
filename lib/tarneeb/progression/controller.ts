import type { AvatarFrameId } from "./cosmetics";
import type { RewardDef } from "./rewards";
import {
  applyAttendanceClaim,
  applyBonusXp,
  applyMatch,
  applyRound,
  createInitialProgression,
  ensureDay,
  mergeProgression,
  type Gain,
  type ProgressionResult,
  type ProgressionRuntimeConfig,
  type ProgressionState,
} from "./state";
import type { MatchEvent, RoundEvent } from "./types";

export interface Celebration {
  leveledUpTo: number | null;
  completedChallengeIds: string[];
  unlockedRewards: RewardDef[];
  gains: Gain[];
}

export interface LastProgressionGrant {
  totalXp: number;
  gains: Gain[];
  completedChallengeIds: string[];
  at: number;
}

export interface ProgressionSnapshot {
  hydrated: boolean;
  state: ProgressionState;
  celebration: Celebration | null;
  lastGrant: LastProgressionGrant | null;
}

export interface ProgressionPushEvent {
  reason: "match" | "levelUp" | "frame" | "reset";
  state: ProgressionState;
}

type PendingEvent =
  | { kind: "round"; event: RoundEvent; eventMultiplier: number }
  | { kind: "match"; event: MatchEvent; eventMultiplier: number }
  | { kind: "bonus"; xp: number; label: string; at: number }
  | { kind: "attendance"; at: number };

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
  let progressionConfig: ProgressionRuntimeConfig | undefined;
  let snapshot: ProgressionSnapshot = {
    hydrated: false,
    state: ensureDay(createInitialProgression(), now()),
    celebration: null,
    lastGrant: null,
  };
  let pending: PendingEvent[] = [];
  let queue: Promise<void> = Promise.resolve();
  /** مضاعف فعالية XP الحي (من إعدادات LiveOps البعيدة)، مثبّت في [1, 2]. */
  let eventMultiplier = 1;

  /** يحدّث مضاعف الفعالية الحي؛ تُقتنص قيمته لحظة تسجيل كل جولة/مباراة. */
  const setEventMultiplier = (value: number): void => {
    eventMultiplier = typeof value === "number" && Number.isFinite(value)
      ? Math.min(2, Math.max(1, value))
      : 1;
  };

  /** يحدّث إعدادات التقدّم الحيّة (اقتصاد XP، تجاوزات المكافآت والتحديات). */
  const setProgressionConfig = (next: ProgressionRuntimeConfig | undefined): void => {
    progressionConfig = next;
  };
  const listeners = new Set<(next: ProgressionSnapshot) => void>();
  const pushListeners = new Set<(event: ProgressionPushEvent) => void>();

  const emit = () => {
    if (disposed) return;
    for (const listener of listeners) {
      listener(snapshot);
    }
  };

  const emitPush = (event: ProgressionPushEvent) => {
    if (disposed) return;
    for (const listener of pushListeners) {
      listener(event);
    }
  };

  const enqueue = (item: PendingEvent) => {
    const capturedEpoch = epoch;
    queue = queue
      .then(async () => {
        if (disposed || epoch !== capturedEpoch) return;
        const current = snapshot.state;
        const res = item.kind === "round"
          ? applyRound(current, item.event, item.eventMultiplier, progressionConfig)
          : item.kind === "match"
            ? applyMatch(current, item.event, item.eventMultiplier, progressionConfig)
            : item.kind === "attendance"
              ? applyAttendanceClaim(current, item.at, progressionConfig)
              : applyBonusXp(current, { xp: item.xp, label: item.label, at: item.at }, progressionConfig);
        if (res.state === current) return;
        const grantNowMs = now().getTime();
        let nextLastGrant = snapshot.lastGrant;
        if (item.kind === "round" || item.kind === "match") {
          const addedXp = res.gains.reduce((sum, gain) => sum + gain.xp, 0);
          const prevGrant = snapshot.lastGrant;
          if (item.kind === "match" && prevGrant && grantNowMs - prevGrant.at <= 3000) {
            nextLastGrant = {
              totalXp: prevGrant.totalXp + addedXp,
              gains: [...prevGrant.gains, ...res.gains],
              completedChallengeIds: Array.from(
                new Set([...prevGrant.completedChallengeIds, ...res.completedChallengeIds]),
              ),
              at: grantNowMs,
            };
          } else {
            nextLastGrant = {
              totalXp: addedXp,
              gains: [...res.gains],
              completedChallengeIds: [...res.completedChallengeIds],
              at: grantNowMs,
            };
          }
        }
        snapshot = {
          ...snapshot,
          state: res.state,
          celebration: mergeCelebration(snapshot.celebration, res),
          lastGrant: nextLastGrant,
        };
        emit();
        if (item.kind === "match" || item.kind === "bonus" || item.kind === "attendance") {
          emitPush({ reason: "match", state: res.state });
        } else if (res.leveledUpTo !== null) {
          emitPush({ reason: "levelUp", state: res.state });
        }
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
    const ready = ensureDay(loaded, currentNow, progressionConfig);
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
    const item: PendingEvent = { kind: "round", event, eventMultiplier };
    if (!snapshot.hydrated) {
      pending.push(item);
      return;
    }
    enqueue(item);
  };

  const recordMatch = (event: MatchEvent) => {
    const item: PendingEvent = { kind: "match", event, eventMultiplier };
    if (!snapshot.hydrated) {
      pending.push(item);
      return;
    }
    enqueue(item);
  };

  const grantBonusXp = (xp: number, label: string, at?: number) => {
    const item: PendingEvent = { kind: "bonus", xp, label, at: at ?? now().getTime() };
    if (!snapshot.hydrated) {
      pending.push(item);
      return;
    }
    enqueue(item);
  };

  const claimDailyAttendance = (at?: number) => {
    const item: PendingEvent = { kind: "attendance", at: at ?? now().getTime() };
    if (!snapshot.hydrated) {
      pending.push(item);
      return;
    }
    enqueue(item);
  };

  const applyMerged = (remote: ProgressionState): Promise<ProgressionState> => {
    const capturedEpoch = epoch;
    let mergedResult = snapshot.state;
    const task = queue
      .then(async () => {
        if (disposed || epoch !== capturedEpoch) return;
        const merged = ensureDay(mergeProgression(snapshot.state, remote), now(), progressionConfig);
        mergedResult = merged;
        snapshot = {
          ...snapshot,
          state: merged,
        };
        emit();
        if (disposed || epoch !== capturedEpoch) return;
        await deps.save(merged);
      })
      .catch(() => {
        // نحافظ على استمرارية الطابور حتى لو تعذر الحفظ.
      });
    queue = task;
    return task.then(() => mergedResult);
  };

  const setAvatarFrame = (frame: AvatarFrameId | null) => {
    const capturedEpoch = epoch;
    queue = queue
      .then(async () => {
        if (disposed || epoch !== capturedEpoch) return;
        if (snapshot.state.avatarFrame === frame) return;
        const nextState: ProgressionState = { ...snapshot.state, avatarFrame: frame };
        snapshot = { ...snapshot, state: nextState };
        emit();
        emitPush({ reason: "frame", state: nextState });
        if (disposed || epoch !== capturedEpoch) return;
        await deps.save(nextState);
      })
      .catch(() => {
        // نحافظ على استمرارية الطابور حتى لو تعذر الحفظ.
      });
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
        ...ensureDay(createInitialProgression(), currentNow, progressionConfig),
        seededAt: currentNow.getTime(),
      },
      celebration: null,
      lastGrant: null,
    };
    emit();
    emitPush({ reason: "reset", state: snapshot.state });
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

  const subscribePush = (listener: (event: ProgressionPushEvent) => void) => {
    pushListeners.add(listener);
    return () => {
      pushListeners.delete(listener);
    };
  };

  const dispose = () => {
    disposed = true;
    listeners.clear();
    pushListeners.clear();
  };

  return {
    getSnapshot: () => snapshot,
    subscribe,
    subscribePush,
    hydrate,
    recordRound,
    recordMatch,
    setEventMultiplier,
    setProgressionConfig,
    grantBonusXp,
    claimDailyAttendance,
    applyMerged,
    setAvatarFrame,
    dismissCelebration,
    reset,
    flush,
    dispose,
  };
}
