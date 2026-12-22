import { describe, expect, it } from "vitest";
import { createProgressionController } from "../lib/tarneeb/progression/controller";
import { createInitialProgression, ensureDay, type ProgressionState } from "../lib/tarneeb/progression/state";
import type { MatchEvent, RoundEvent } from "../lib/tarneeb/progression/types";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeRound(key: string, overrides: Partial<RoundEvent> = {}): RoundEvent {
  return {
    key,
    bid: 9,
    bidderTeam: 0,
    madeContract: true,
    tricksTeam0: 9,
    trump: "spades",
    mode: "solo",
    aiLevel: "مبتدئ",
    at: new Date(2026, 11, 22, 12, 0).getTime(),
    ...overrides,
  };
}

function makeMatch(matchId: string, overrides: Partial<MatchEvent> = {}): MatchEvent {
  return {
    matchId,
    won: true,
    mode: "solo",
    aiLevel: "متوازن",
    at: new Date(2026, 11, 22, 12, 1).getTime(),
    ...overrides,
  };
}

async function flushMicrotasks(turns = 10) {
  for (let i = 0; i < turns; i++) {
    await Promise.resolve();
  }
}

describe("progression controller queue, hydration, celebration, and reset fencing", () => {
  it("serializes simultaneous round and match events without losing updates and merges celebrations", async () => {
    const saved: ProgressionState[] = [];
    const base = {
      ...ensureDay(createInitialProgression(), new Date(2026, 11, 22, 10, 0)),
      totalXp: 80,
      lastActiveDay: "2026-12-22",
      streak: 1,
      bestStreak: 1,
      day: {
        key: "2026-12-22",
        xp: 0,
        challenges: [{ id: "make-1", progress: 0, completed: false }],
      },
      week: {
        key: "W-2026-12-19",
        challenge: { id: "w-win-3", progress: 0, completed: false },
      },
    };
    const saveGate = deferred<void>();
    let saveCalls = 0;

    const controller = createProgressionController({
      load: async () => base,
      save: async (s) => {
        saveCalls += 1;
        saved.push(s);
        if (saveCalls === 2) await saveGate.promise;
      },
      seedLegacy: async (s) => s,
      now: () => new Date(2026, 11, 22, 12, 0),
    });

    await controller.hydrate();
    // Round: +30 round XP +30 make-1 challenge = +60 -> 140 (crosses level 2!)
    // Match: +62 win balanced -> 202
    controller.recordRound(makeRound("r-sim"));
    controller.recordMatch(makeMatch("m-sim"));
    await flushMicrotasks();

    saveGate.resolve();
    await controller.flush();

    const snap = controller.getSnapshot();
    expect(snap.state.totalXp).toBe(202);
    expect(snap.state.countedRoundKeys).toEqual(["r-sim"]);
    expect(snap.state.countedMatchIds).toEqual(["m-sim"]);
    expect(snap.celebration?.leveledUpTo).toBe(2);
    expect(snap.celebration?.completedChallengeIds).toEqual(["make-1"]);
    expect(saved.at(-1)?.totalXp).toBe(202);
  });

  it("buffers pre-hydration events and replays them in order after hydrate completes", async () => {
    const loadGate = deferred<ProgressionState | null>();
    const controller = createProgressionController({
      load: () => loadGate.promise,
      save: async () => undefined,
      seedLegacy: async (s) => ({ ...s, totalXp: 50, seededAt: 1 }),
      now: () => new Date(2026, 11, 22, 12, 0),
    });

    controller.recordRound(makeRound("pre-1"));
    controller.recordMatch(makeMatch("pre-m1"));
    const hydrating = controller.hydrate();
    loadGate.resolve(null);
    await hydrating;
    await controller.flush();

    const snap = controller.getSnapshot();
    expect(snap.hydrated).toBe(true);
    expect(snap.state.countedRoundKeys).toEqual(["pre-1"]);
    expect(snap.state.countedMatchIds).toEqual(["pre-m1"]);
    expect(snap.state.totalXp).toBeGreaterThan(50 + 30 + 62);
  });

  it("fences out in-flight queued writes when reset() is called", async () => {
    const firstSaveGate = deferred<void>();
    const saves: ProgressionState[] = [];
    let isFirstEventSave = true;

    const controller = createProgressionController({
      load: async () => createInitialProgression(),
      save: async (s) => {
        if (saves.length >= 1 && isFirstEventSave) {
          isFirstEventSave = false;
          await firstSaveGate.promise;
        }
        saves.push(s);
      },
      seedLegacy: async (s) => s,
      now: () => new Date(2026, 11, 22, 12, 0),
    });

    await controller.hydrate();
    controller.recordRound(makeRound("before-reset-1"));
    controller.recordMatch(makeMatch("before-reset-match"));
    await flushMicrotasks();

    await controller.reset();
    firstSaveGate.resolve();
    await controller.flush();

    const snap = controller.getSnapshot();
    expect(snap.state.totalXp).toBe(0);
    expect(snap.state.countedRoundKeys).toEqual([]);
    expect(snap.state.countedMatchIds).toEqual([]);
    expect(snap.celebration).toBeNull();
    // Stale match write after reset must not have persisted.
    expect(saves.every((s) => !s.countedMatchIds.includes("before-reset-match"))).toBe(true);
  });

  it("fences out stale hydration when reset() runs before hydrate finishes", async () => {
    const loadGate = deferred<ProgressionState | null>();
    const saves: ProgressionState[] = [];

    const controller = createProgressionController({
      load: () => loadGate.promise,
      save: async (s) => {
        saves.push(s);
      },
      seedLegacy: async (s) => s,
      now: () => new Date(2026, 11, 22, 12, 0),
    });

    const hydrating = controller.hydrate();
    await controller.reset();
    loadGate.resolve({ ...createInitialProgression(), totalXp: 999 });
    await hydrating;
    await controller.flush();

    expect(controller.getSnapshot().state.totalXp).toBe(0);
    expect(saves).toEqual([]);
  });
});
