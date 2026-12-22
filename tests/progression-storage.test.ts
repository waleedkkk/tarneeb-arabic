import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: (key: string) => Promise.resolve(store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => {
        store.set(key, value);
        return Promise.resolve();
      },
      removeItem: (key: string) => {
        store.delete(key);
        return Promise.resolve();
      },
      multiRemove: (keys: string[]) => {
        keys.forEach((k) => store.delete(k));
        return Promise.resolve();
      },
      __clear: () => store.clear(),
    },
  };
});

import AsyncStorage from "@react-native-async-storage/async-storage";
import { LOCAL_GAME_DATA_KEYS, PROGRESSION_KEY } from "../lib/tarneeb/storage";
import { applyRound, createInitialProgression } from "../lib/tarneeb/progression/state";
import {
  loadProgression,
  normalizeProgression,
  saveProgression,
} from "../lib/tarneeb/progression/storage";

const storageMock = AsyncStorage as unknown as {
  setItem: (k: string, v: string) => Promise<void>;
  __clear: () => void;
};

describe("progression local storage and normalization", () => {
  beforeEach(() => {
    storageMock.__clear();
  });

  it("includes tarneeb.progression.v1 in LOCAL_GAME_DATA_KEYS", () => {
    expect(PROGRESSION_KEY).toBe("tarneeb.progression.v1");
    expect(LOCAL_GAME_DATA_KEYS).toContain("tarneeb.progression.v1");
  });

  it("saves and loads progression state identically", async () => {
    const res = applyRound(createInitialProgression(), {
      key: "r-1",
      bid: 8,
      bidderTeam: 0,
      madeContract: true,
      tricksTeam0: 8,
      trump: "spades",
      mode: "solo",
      aiLevel: "متوازن",
      at: new Date(2026, 11, 22, 12, 0).getTime(),
    });
    await saveProgression(res.state);
    expect(await loadProgression()).toEqual(res.state);
  });

  it("returns null without throwing when stored JSON is corrupt", async () => {
    await storageMock.setItem("tarneeb.progression.v1", "{bad-json");
    expect(await loadProgression()).toBeNull();
  });

  it("sanitizes negative/partial fields and rejects invalid schemaVersion", () => {
    expect(normalizeProgression(null)).toBeNull();
    expect(normalizeProgression("nope")).toBeNull();
    expect(normalizeProgression({ schemaVersion: 2, totalXp: 10 })).toBeNull();

    const normalized = normalizeProgression({
      schemaVersion: 1,
      totalXp: -5,
      streak: Number.NaN,
      bestStreak: -2,
      countedRoundKeys: Array.from({ length: 65 }, (_, i) => `k-${i}`),
      countedMatchIds: Array.from({ length: 30 }, (_, i) => `m-${i}`),
    });
    expect(normalized).not.toBeNull();
    expect(normalized?.totalXp).toBe(0);
    expect(normalized?.streak).toBe(0);
    expect(normalized?.bestStreak).toBe(0);
    expect(normalized?.lastActiveDay).toBeNull();
    expect(normalized?.countedRoundKeys).toHaveLength(50);
    expect(normalized?.countedRoundKeys[0]).toBe("k-15");
    expect(normalized?.countedMatchIds).toHaveLength(20);
    expect(normalized?.countedMatchIds[0]).toBe("m-10");
    expect(normalized?.bests).toEqual({
      bestBidMade: 0,
      bestRoundWinStreak: 0,
      currentRoundWinStreak: 0,
      mostXpInDay: 0,
    });
  });

  it("drops day or week when challenge IDs are unknown", () => {
    const normalized = normalizeProgression({
      schemaVersion: 1,
      totalXp: 10,
      day: {
        key: "2026-12-22",
        xp: 10,
        challenges: [{ id: "does-not-exist", progress: 0, completed: false }],
      },
      week: {
        key: "W-2026-12-19",
        challenge: { id: "bad-weekly", progress: 0, completed: false },
      },
    });
    expect(normalized?.day).toBeNull();
    expect(normalized?.week).toBeNull();
  });

  it("rejects impossible calendar dates such as 2026-02-31 and 2026-99-99", () => {
    const normalized = normalizeProgression({
      schemaVersion: 1,
      totalXp: 50,
      lastActiveDay: "2026-02-31",
      freezeWeek: "W-2026-99-99",
      day: {
        key: "2026-02-31",
        xp: 10,
        challenges: [{ id: "play-3", progress: 1, completed: false }],
      },
      week: {
        key: "W-2026-02-31",
        challenge: { id: "w-win-3", progress: 1, completed: false },
      },
    });
    expect(normalized?.lastActiveDay).toBeNull();
    expect(normalized?.freezeWeek).toBeNull();
    expect(normalized?.day).toBeNull();
    expect(normalized?.week).toBeNull();
  });
});
