import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  pullProgressFromCloud,
  pushProgressToCloud,
  type SyncTransport,
} from "../lib/tarneeb/account-sync";
import { createProgressionController, type ProgressionPushEvent } from "../lib/tarneeb/progression/controller";
import { createInitialProgression, ensureDay, type ProgressionState } from "../lib/tarneeb/progression/state";
import { createDebouncedProgressPusher } from "../lib/tarneeb/progression/sync";
import type { MatchEvent, RoundEvent } from "../lib/tarneeb/progression/types";
import { xpForNextLevel } from "../lib/tarneeb/progression/xp";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

function makeState(patch: Partial<ProgressionState> = {}): ProgressionState {
  return { ...createInitialProgression(), ...patch };
}

function makeRound(overrides: Partial<RoundEvent> = {}): RoundEvent {
  return {
    key: "r-1",
    bid: 8,
    bidderTeam: 0,
    madeContract: true,
    tricksTeam0: 8,
    trump: "spades",
    mode: "solo",
    aiLevel: "متوازن",
    at: new Date(2026, 11, 22, 12, 0).getTime(),
    ...overrides,
  };
}

function makeMatch(overrides: Partial<MatchEvent> = {}): MatchEvent {
  return {
    matchId: "m-1",
    won: true,
    mode: "solo",
    aiLevel: "متوازن",
    at: new Date(2026, 11, 22, 12, 5).getTime(),
    ...overrides,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("createDebouncedProgressPusher", () => {
  it("coalesces rapid schedule calls into a single push with the latest state", async () => {
    vi.useFakeTimers();
    const pushed: ProgressionState[] = [];
    const pusher = createDebouncedProgressPusher({
      delayMs: 2000,
      push: async (state) => {
        pushed.push(state);
      },
    });

    pusher.schedule(makeState({ totalXp: 10 }));
    vi.advanceTimersByTime(1000);
    pusher.schedule(makeState({ totalXp: 25 }));
    vi.advanceTimersByTime(1500);
    expect(pushed).toHaveLength(0);

    vi.advanceTimersByTime(500);
    await Promise.resolve();
    expect(pushed).toHaveLength(1);
    expect(pushed[0].totalXp).toBe(25);
  });

  it("cancel prevents a pending push from firing", async () => {
    vi.useFakeTimers();
    const push = vi.fn(async () => undefined);
    const pusher = createDebouncedProgressPusher({ delayMs: 1000, push });

    pusher.schedule(makeState({ totalXp: 50 }));
    pusher.cancel();
    vi.advanceTimersByTime(2000);
    await Promise.resolve();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("pullProgressFromCloud & pushProgressToCloud", () => {
  it("makes zero network calls for anonymous guests", async () => {
    const getProgress = vi.fn(async () => null);
    const saveProgress = vi.fn(async () => undefined);
    const transport: Pick<SyncTransport, "getProgress" | "saveProgress"> = { getProgress, saveProgress };

    const pullRes = await pullProgressFromCloud({
      sessionToken: null,
      allowCookieAuth: false,
      transport,
      loadProgression: async () => makeState({ totalXp: 50 }),
    });
    expect(pullRes).toEqual({ pulled: false, state: null, changed: false });
    expect(getProgress).not.toHaveBeenCalled();
    expect(saveProgress).not.toHaveBeenCalled();

    const pushRes = await pushProgressToCloud(
      { sessionToken: null, allowCookieAuth: false, transport },
      makeState({ totalXp: 50 }),
    );
    expect(pushRes).toEqual({ uploaded: false });
    expect(saveProgress).not.toHaveBeenCalled();
  });

  it("merges remote into local, saves locally, and uploads merged when local was ahead", async () => {
    const remote = makeState({ totalXp: 200, lastActiveDay: "2026-12-21", streak: 2, bestStreak: 2 });
    const local = makeState({ totalXp: 350, lastActiveDay: "2026-12-22", streak: 3, bestStreak: 3 });
    const savedLocal: ProgressionState[] = [];
    const uploaded: string[] = [];

    const res = await pullProgressFromCloud({
      sessionToken: "tok",
      transport: {
        getProgress: async () => ({ data: JSON.stringify(remote), totalXp: 200, updatedAt: 100 }),
        saveProgress: async (input) => {
          uploaded.push(input.data);
        },
      },
      loadProgression: async () => local,
      saveProgression: async (state) => {
        savedLocal.push(state);
      },
    });

    expect(res.pulled).toBe(true);
    expect(res.state?.totalXp).toBe(350);
    expect(res.state?.lastActiveDay).toBe("2026-12-22");
    expect(savedLocal).toHaveLength(1);
    expect(uploaded).toHaveLength(1);
    expect((JSON.parse(uploaded[0]) as ProgressionState).totalXp).toBe(350);
  });

  it("uploads local progress when remote row is null and local has XP", async () => {
    const local = makeState({ totalXp: 120, lastActiveDay: "2026-12-22" });
    const uploaded: string[] = [];
    const res = await pullProgressFromCloud({
      sessionToken: "tok",
      transport: {
        getProgress: async () => null,
        saveProgress: async (input) => {
          uploaded.push(input.data);
        },
      },
      loadProgression: async () => local,
    });
    expect(res.pulled).toBe(true);
    expect(uploaded).toHaveLength(1);
    expect((JSON.parse(uploaded[0]) as ProgressionState).totalXp).toBe(120);
  });

  it("swallows network errors quietly on both pull and push", async () => {
    const transport: Pick<SyncTransport, "getProgress" | "saveProgress"> = {
      getProgress: async () => {
        throw new Error("offline");
      },
      saveProgress: async () => {
        throw new Error("offline");
      },
    };
    const pullRes = await pullProgressFromCloud({
      sessionToken: "tok",
      transport,
      loadProgression: async () => makeState({ totalXp: 10 }),
    });
    expect(pullRes).toEqual({ pulled: false, state: null, changed: false });

    const pushRes = await pushProgressToCloud({ sessionToken: "tok", transport }, makeState({ totalXp: 10 }));
    expect(pushRes).toEqual({ uploaded: false });
  });
});

describe("controller push events, applyMerged, and setAvatarFrame", () => {
  it("emits levelUp, match, frame, and reset push events in order and merges safely", async () => {
    const saved: ProgressionState[] = [];
    const pushEvents: ProgressionPushEvent[] = [];
    const fixedNow = new Date(2026, 11, 22, 12, 0);
    const initial = {
      ...ensureDay(createInitialProgression(), fixedNow),
      totalXp: xpForNextLevel(1) - 5,
    };

    const controller = createProgressionController({
      load: async () => initial,
      save: async (state) => {
        saved.push(state);
      },
      seedLegacy: async (s) => s,
      now: () => fixedNow,
    });
    controller.subscribePush((event) => pushEvents.push(event));
    await controller.hydrate();

    controller.recordRound(makeRound({ key: "r-lvl" }));
    await controller.flush();
    expect(pushEvents.map((e) => e.reason)).toEqual(["levelUp"]);

    controller.recordMatch(makeMatch({ matchId: "m-1" }));
    await controller.flush();
    expect(pushEvents.map((e) => e.reason)).toEqual(["levelUp", "match"]);

    const merged = await controller.applyMerged(makeState({ totalXp: 900, lastActiveDay: "2026-12-22", streak: 4 }));
    expect(merged.totalXp).toBe(900);
    expect(controller.getSnapshot().state.totalXp).toBe(900);

    controller.setAvatarFrame("bronze");
    await controller.flush();
    expect(controller.getSnapshot().state.avatarFrame).toBe("bronze");
    expect(pushEvents.map((e) => e.reason)).toEqual(["levelUp", "match", "frame"]);

    await controller.reset();
    expect(controller.getSnapshot().state.totalXp).toBe(0);
    expect(pushEvents.map((e) => e.reason)).toEqual(["levelUp", "match", "frame", "reset"]);
  });
});

describe("progression sync wiring contracts", () => {
  it("mounts ProgressionSyncBridge inside GameProvider and gates on getUserInfo", () => {
    const layout = read("app/_layout.tsx");
    expect(layout).toContain("<ProgressionSyncBridge />");
    expect(layout.indexOf("<GameProvider>")).toBeLessThan(layout.indexOf("<ProgressionSyncBridge />"));

    const bridge = read("components/tarneeb/progression-sync-bridge.tsx");
    expect(bridge).toContain("getUserInfo");
    expect(bridge).toContain("createDebouncedProgressPusher");
    expect(bridge).toContain("pullProgressFromCloud");
    expect(bridge).toContain("pushProgressToCloud");
  });

  it("pulls progression inside useAccountController refresh", () => {
    const src = read("hooks/useAccountController.ts");
    expect(src).toContain("pullProgressFromCloud");
    expect(src).toContain("mergeRemote");
  });

  it("DataResetSection mentions server restore when signed in", () => {
    const src = read("app/(tabs)/settings.tsx");
    expect(src).toContain("سيعود تقدّم حسابك من السيرفر عند الدخول");
    expect(src).toContain("تم تصفير البيانات المحلية. لن يُمس حسابك أو بياناتك السحابية.");
  });
});
