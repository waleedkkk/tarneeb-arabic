import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.mock("react-native", () => ({
  Platform: { OS: "web" },
}));

vi.mock("@/constants/oauth", () => ({
  getApiBaseUrl: () => "",
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    multiRemove: vi.fn(async (keys: string[]) => {
      for (const key of keys) store.delete(key);
    }),
  },
}));

import { getOnboardingHintTopOffset, resolveOnboardingHint } from "../lib/tarneeb/onboarding-hints";
import { LOCAL_GAME_DATA_KEYS } from "../lib/tarneeb/storage";
import {
  computeAppOpenTelemetryEvents,
  computeMilestoneTelemetryEvent,
  createTelemetryReporter,
  DEFAULT_LOCAL_TELEMETRY_STATE,
  detectTelemetryPlatform,
  TELEMETRY_STATE_KEY,
} from "../lib/tarneeb/telemetry";
import type { MatchState } from "../lib/tarneeb/types";
import { hasReachedWelcomeGateMilestone, shouldShowWelcomeGate } from "../lib/tarneeb/welcome-gate";
import { DEFAULT_GAME_ADMIN_CONFIG, gameAdminConfigSchema } from "../shared/game-admin-config";
import {
  aggregateTelemetryBatch,
  buildTelemetrySummary,
  diffUtcDays,
  TelemetryEventBatchSchema,
  utcDayKey,
} from "../shared/telemetry";

const ROOT = process.cwd();
const readRepo = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

beforeEach(() => {
  store.clear();
});

describe("Wave 2.1: deferred welcome gate & LiveOps toggle", () => {
  it("defers gate before first win / level 2 and shows once milestone is reached", () => {
    expect(hasReachedWelcomeGateMilestone({ hasWonFirstRound: false, playerLevel: 1 })).toBe(false);
    expect(hasReachedWelcomeGateMilestone({ hasWonFirstRound: true, playerLevel: 1 })).toBe(true);
    expect(hasReachedWelcomeGateMilestone({ hasWonFirstRound: false, playerLevel: 2 })).toBe(true);
    expect(hasReachedWelcomeGateMilestone({ hasWonFirstRound: false, playerLevel: Number.NaN })).toBe(false);

    expect(
      shouldShowWelcomeGate({
        storedChoice: null,
        hasSignedInUser: false,
        hasActiveMatch: false,
        deferUntilEngaged: true,
        hasWonFirstRound: false,
        playerLevel: 1,
      }),
    ).toBe(false);

    expect(
      shouldShowWelcomeGate({
        storedChoice: null,
        hasSignedInUser: false,
        hasActiveMatch: false,
        deferUntilEngaged: true,
        hasWonFirstRound: true,
        playerLevel: 1,
      }),
    ).toBe(true);

    expect(
      shouldShowWelcomeGate({
        storedChoice: null,
        hasSignedInUser: false,
        hasActiveMatch: false,
        deferUntilEngaged: true,
        hasWonFirstRound: false,
        playerLevel: 2,
      }),
    ).toBe(true);

    // Mandatory login (guestPlayEnabled: false) overrides deferral
    expect(
      shouldShowWelcomeGate({
        storedChoice: null,
        hasSignedInUser: false,
        hasActiveMatch: false,
        guestPlayEnabled: false,
        deferUntilEngaged: true,
        hasWonFirstRound: false,
        playerLevel: 1,
      }),
    ).toBe(true);

    // Admin off overrides everything
    expect(
      shouldShowWelcomeGate({
        storedChoice: null,
        hasSignedInUser: false,
        hasActiveMatch: false,
        welcomeGateEnabled: false,
        guestPlayEnabled: false,
        deferUntilEngaged: true,
        hasWonFirstRound: true,
        playerLevel: 5,
      }),
    ).toBe(false);

    // Non-deferred legacy behavior remains true
    expect(
      shouldShowWelcomeGate({
        storedChoice: null,
        hasSignedInUser: false,
        hasActiveMatch: false,
        deferUntilEngaged: false,
        hasWonFirstRound: false,
        playerLevel: 1,
      }),
    ).toBe(true);

    // Stored choice always suppresses
    expect(
      shouldShowWelcomeGate({
        storedChoice: "guest",
        hasSignedInUser: false,
        hasActiveMatch: false,
        deferUntilEngaged: true,
        hasWonFirstRound: true,
        playerLevel: 4,
      }),
    ).toBe(false);
  });

  it("defaults ui.welcomeGate.deferUntilEngaged to true and validates in Zod schema", () => {
    expect(DEFAULT_GAME_ADMIN_CONFIG.ui.welcomeGate.deferUntilEngaged).toBe(true);
    expect(gameAdminConfigSchema.safeParse(DEFAULT_GAME_ADMIN_CONFIG).success).toBe(true);
    expect(readRepo("admin-web/src/tabs/UiBrandingTab.tsx")).toContain('updateWelcome("deferUntilEngaged"');
  });
});

describe("Wave 2.1: complete onboarding hints & rules training puzzle", () => {
  it("covers trump-select and lead-trick hints and excludes onlineRoom and localRoom", () => {
    const baseState = {
      matchMode: "solo",
      bidding: { trumpSuit: "spades" },
      trick: { plays: [] },
      players: [{ hand: [{ id: "h2", suit: "hearts", rank: 5 }] }],
    } as unknown as MatchState;

    expect(
      resolveOnboardingHint({
        phase: "trump",
        isHumanTurn: true,
        state: baseState,
        seenHints: [],
        isBeginner: true,
      })?.id,
    ).toBe("trump-select");

    expect(
      resolveOnboardingHint({
        phase: "trump",
        isHumanTurn: true,
        state: baseState,
        seenHints: ["trump-select"],
        isBeginner: true,
      }),
    ).toBeNull();

    expect(
      resolveOnboardingHint({
        phase: "playing",
        isHumanTurn: true,
        state: baseState,
        seenHints: [],
        isBeginner: true,
      })?.id,
    ).toBe("lead-trick");

    expect(
      resolveOnboardingHint({
        phase: "trump",
        isHumanTurn: true,
        state: { ...baseState, matchMode: "onlineRoom" },
        seenHints: [],
        isBeginner: true,
      }),
    ).toBeNull();

    expect(
      resolveOnboardingHint({
        phase: "playing",
        isHumanTurn: true,
        state: { ...baseState, matchMode: "localRoom" },
        seenHints: [],
        isBeginner: true,
      }),
    ).toBeNull();

    expect(getOnboardingHintTopOffset({ placement: "trump", topInset: 0, viewportHeight: 915 })).toBe(
      getOnboardingHintTopOffset({ placement: "bidding", topInset: 0, viewportHeight: 915 }),
    );
    expect(getOnboardingHintTopOffset({ placement: "trump", topInset: 24, viewportHeight: 680 })).toBe(
      getOnboardingHintTopOffset({ placement: "bidding", topInset: 24, viewportHeight: 680 }),
    );
  });

  it("links rules.tsx lazily to training puzzle p01 without alignItems flex-end", () => {
    const rulesSrc = readRepo("app/(tabs)/rules.tsx");
    expect(rulesSrc).toContain('RULES_TRAINING_PUZZLE_ID = "p01"');
    expect(rulesSrc).toContain('import("@/components/tarneeb/daily-puzzle-sheet")');
    expect(rulesSrc).toContain("initialPuzzleId={RULES_TRAINING_PUZZLE_ID}");
    expect(rulesSrc).toContain('trackTelemetryMilestone("training_puzzle_opened")');
    expect(rulesSrc).toContain("config.features.dailyPuzzlesEnabled");
    expect(rulesSrc).not.toContain('alignItems: "flex-end"');
    expect(rulesSrc).toContain("useAppTheme()");

    const puzzleSheetSrc = readRepo("components/tarneeb/daily-puzzle-sheet.tsx");
    expect(puzzleSheetSrc).toContain("initialPuzzleId?: string | null");
    expect(puzzleSheetSrc).toContain('trackTelemetryMilestone("training_puzzle_solved")');
  });
});

describe("Wave 2.1: anonymous telemetry runtime, schema, client tracker, and admin wiring", () => {
  it("keeps runtime and client telemetry modules free of zod imports", () => {
    expect(readRepo("shared/telemetry-runtime.ts")).not.toMatch(/from\s+["']zod["']/);
    expect(readRepo("lib/tarneeb/telemetry.ts")).not.toMatch(/from\s+["']zod["']/);
    expect(LOCAL_GAME_DATA_KEYS).toContain(TELEMETRY_STATE_KEY);
  });

  it("validates batch schema strictly and rejects PII extra keys", () => {
    expect(
      TelemetryEventBatchSchema.safeParse({
        items: [{ platform: "pwa", event: "app_open", count: 1 }],
      }).success,
    ).toBe(true);

    expect(
      TelemetryEventBatchSchema.safeParse({
        items: [{ platform: "desktop", event: "app_open" }],
      }).success,
    ).toBe(false);

    expect(
      TelemetryEventBatchSchema.safeParse({
        items: [{ platform: "web", event: "unknown_event" }],
      }).success,
    ).toBe(false);

    expect(
      TelemetryEventBatchSchema.safeParse({
        items: [{ platform: "web", event: "app_open", count: 6 }],
      }).success,
    ).toBe(false);

    expect(
      TelemetryEventBatchSchema.safeParse({
        items: [{ platform: "web", event: "app_open", userId: 123 }],
      }).success,
    ).toBe(false);
  });

  it("aggregates batches, computes UTC day diffs, funnel conversions, and retention safely", () => {
    expect(utcDayKey(Date.UTC(2027, 0, 5, 14, 0, 0))).toBe("2027-01-05");
    expect(diffUtcDays("2027-01-01", "2027-01-02")).toBe(1);
    expect(diffUtcDays("2027-01-01", "2027-01-08")).toBe(7);
    expect(Number.isNaN(diffUtcDays("bad-date", "2027-01-08"))).toBe(true);

    const aggregated = aggregateTelemetryBatch([
      { platform: "web", event: "app_open", count: 3 },
      { platform: "web", event: "app_open", count: 4 },
      { platform: "pwa", event: "signup_completed", count: 2 },
    ]);
    expect(aggregated).toEqual([
      { platform: "web", event: "app_open", count: 5 },
      { platform: "pwa", event: "signup_completed", count: 2 },
    ]);

    const empty = buildTelemetrySummary([], 7, Date.UTC(2027, 0, 10));
    expect(empty.dailySeries).toHaveLength(7);
    expect(empty.retention.d1Pct).toBe(0);
    expect(empty.funnel[0].conversionPct).toBe(0);

    const summary = buildTelemetrySummary(
      [
        { dayKey: "2027-01-10", platform: "web", event: "app_open", hits: 10 },
        { dayKey: "2027-01-10", platform: "pwa", event: "app_open", hits: 10 },
        { dayKey: "2027-01-10", platform: "pwa", event: "first_round_completed", hits: 8 },
        { dayKey: "2027-01-10", platform: "android", event: "signup_completed", hits: 4 },
        { dayKey: "2027-01-10", platform: "web", event: "return_d1", hits: 5 },
        { dayKey: "2027-01-10", platform: "pwa", event: "return_d7", hits: 2 },
      ],
      7,
      Date.UTC(2027, 0, 10),
    );
    expect(summary.retention).toEqual({
      appOpen: 20,
      returnD1: 5,
      returnD7: 2,
      d1Pct: 25,
      d7Pct: 10,
    });
    expect(summary.funnel.find((f) => f.event === "first_round_completed")?.conversionPct).toBe(40);
    expect(summary.byPlatform.find((p) => p.platform === "pwa")?.firstRoundCompleted).toBe(8);
    expect(summary.dailySeries[6].dayKey).toBe("2027-01-10");
    expect(summary.dailySeries[6].appOpen).toBe(20);
  });

  it("tracks platform detection, daily app_open, D1/D7 once, milestone dedup, and reporter batching", async () => {
    expect(detectTelemetryPlatform({ os: "android" })).toBe("android");
    expect(detectTelemetryPlatform({ os: "ios" })).toBe("ios");
    expect(detectTelemetryPlatform({ os: "web", isStandalone: true })).toBe("pwa");
    expect(detectTelemetryPlatform({ os: "web", isStandalone: false })).toBe("web");

    const day0 = computeAppOpenTelemetryEvents(DEFAULT_LOCAL_TELEMETRY_STATE, Date.UTC(2027, 0, 1), "web");
    expect(day0.events).toEqual([{ platform: "web", event: "app_open", count: 1 }]);

    const sameDay = computeAppOpenTelemetryEvents(day0.nextState, Date.UTC(2027, 0, 1, 20), "web");
    expect(sameDay.events).toEqual([]);

    const day1 = computeAppOpenTelemetryEvents(day0.nextState, Date.UTC(2027, 0, 2), "web");
    expect(day1.events).toEqual([
      { platform: "web", event: "app_open", count: 1 },
      { platform: "web", event: "return_d1", count: 1 },
    ]);

    const day2 = computeAppOpenTelemetryEvents(day1.nextState, Date.UTC(2027, 0, 3), "web");
    expect(day2.events).toEqual([{ platform: "web", event: "app_open", count: 1 }]);

    const day7 = computeAppOpenTelemetryEvents(day2.nextState, Date.UTC(2027, 0, 8), "web");
    expect(day7.events).toEqual([
      { platform: "web", event: "app_open", count: 1 },
      { platform: "web", event: "return_d7", count: 1 },
    ]);

    const day8 = computeAppOpenTelemetryEvents(day7.nextState, Date.UTC(2027, 0, 9), "web");
    expect(day8.events).toEqual([{ platform: "web", event: "app_open", count: 1 }]);

    const m1 = computeMilestoneTelemetryEvent(DEFAULT_LOCAL_TELEMETRY_STATE, "signup_completed", "pwa");
    expect(m1.item).toEqual({ platform: "pwa", event: "signup_completed", count: 1 });
    const m2 = computeMilestoneTelemetryEvent(m1.nextState, "signup_completed", "pwa");
    expect(m2.item).toBeNull();

    const sent: unknown[] = [];
    const reporter = createTelemetryReporter({
      flushDelayMs: 60_000,
      send: async (items) => {
        sent.push(items);
      },
    });
    reporter.enqueue([{ platform: "web", event: "app_open", count: 1 }]);
    reporter.enqueue([{ platform: "web", event: "app_open", count: 1 }]);
    expect(reporter.pendingCount()).toBe(2);
    await reporter.flush();
    expect(sent).toEqual([[{ platform: "web", event: "app_open", count: 2 }]]);
    expect(reporter.pendingCount()).toBe(0);
  });

  it("wires zero-PII schema, migration 0015, tRPC routes, and admin funnel panel", () => {
    const schemaSrc = readRepo("drizzle/schema.ts");
    const tableStart = schemaSrc.indexOf("export const dailyTelemetryRollups");
    expect(tableStart).toBeGreaterThan(-1);
    const tableSlice = schemaSrc.slice(tableStart);
    expect(tableSlice).toContain('"daily_telemetry_rollups"');
    expect(tableSlice).not.toContain("userId");
    expect(tableSlice).not.toContain("remoteAddress");

    const sqlSrc = readRepo("drizzle/0015_daily_telemetry_rollups.sql");
    expect(sqlSrc).toContain("CREATE TABLE `daily_telemetry_rollups`");
    expect(sqlSrc).toContain("uq_telemetry_day_platform_event");

    const journal = JSON.parse(readRepo("drizzle/meta/_journal.json")) as { entries: Array<{ idx: number; tag: string }> };
    expect(journal.entries.some((e) => e.idx === 15 && e.tag === "0015_daily_telemetry_rollups")).toBe(true);

    const routersSrc = readRepo("server/routers.ts");
    expect(routersSrc).toContain("telemetryReportAllowed");
    expect(routersSrc).toContain("reportTelemetry: publicProcedure");
    expect(routersSrc).toContain("getTelemetrySummary: staffProcedure");

    const analyticsTabSrc = readRepo("admin-web/src/tabs/AnalyticsTab.tsx");
    expect(analyticsTabSrc).toContain("قمع التجربة الأولى والاحتفاظ");
    expect(analyticsTabSrc).toContain("telemetrySummary.funnel");
    expect(analyticsTabSrc).toContain("telemetrySummary.byPlatform");
    expect(analyticsTabSrc).toContain("عودة D1");
    expect(analyticsTabSrc).toContain("عودة D7");
  });
});
