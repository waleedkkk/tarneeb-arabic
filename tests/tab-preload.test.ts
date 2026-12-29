import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  normalizeTabPreloadRoute,
  resolveTabPreloadRoutes,
  scheduleStaggeredTabPreload,
  shouldSkipAutoTabPreload,
  TAB_PRELOAD_INITIAL_DELAY_MS,
  TAB_PRELOAD_STAGGER_MS,
} from "../lib/tarneeb/tab-preload";

const ROOT = process.cwd();

afterEach(() => {
  vi.useRealTimers();
});

describe("Tab shell eager preload planner", () => {
  it("normalizes canonical and Expo Router tab paths and ignores non-tab paths", () => {
    expect(normalizeTabPreloadRoute("/")).toBe("/");
    expect(normalizeTabPreloadRoute("/index")).toBe("/");
    expect(normalizeTabPreloadRoute("/(tabs)/index")).toBe("/");
    expect(normalizeTabPreloadRoute("/settings?tab=audio")).toBe("/settings");
    expect(normalizeTabPreloadRoute("/(tabs)/stats/")).toBe("/stats");
    expect(normalizeTabPreloadRoute("/rules#scoring")).toBe("/rules");
    expect(normalizeTabPreloadRoute("/account")).toBe("/account");
    expect(normalizeTabPreloadRoute("/admin")).toBeNull();
    expect(normalizeTabPreloadRoute(null)).toBeNull();
  });

  it("resolves visible inactive tabs in priority order and respects admin tab toggles", () => {
    expect(
      resolveTabPreloadRoutes({
        currentPathname: "/",
        showStatsTab: true,
        showRulesTab: true,
      }),
    ).toEqual(["/settings", "/stats", "/rules", "/account"]);

    expect(
      resolveTabPreloadRoutes({
        currentPathname: "/settings",
        showStatsTab: false,
        showRulesTab: true,
      }),
    ).toEqual(["/rules", "/account", "/"]);
  });

  it("staggers tab preloading cleanly and cancels pending work on cleanup", () => {
    vi.useFakeTimers();
    const called: string[] = [];
    const cancel = scheduleStaggeredTabPreload(
      ["/settings", "/stats", "/rules", "/account"],
      (route) => called.push(route),
      { useIdleCallback: false },
    );

    vi.advanceTimersByTime(TAB_PRELOAD_INITIAL_DELAY_MS - 1);
    expect(called).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(called).toEqual(["/settings"]);

    vi.advanceTimersByTime(TAB_PRELOAD_STAGGER_MS);
    expect(called).toEqual(["/settings", "/stats"]);

    cancel();
    vi.advanceTimersByTime(TAB_PRELOAD_STAGGER_MS * 5);
    expect(called).toEqual(["/settings", "/stats"]);
  });

  it("skips automatic background preload on Save-Data or 2G connections", () => {
    const origNav = globalThis.navigator;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { connection: { saveData: true } },
    });
    try {
      expect(shouldSkipAutoTabPreload()).toBe(true);
    } finally {
      Object.defineProperty(globalThis, "navigator", { configurable: true, value: origNav });
    }
  });

  it("wires staggered preload and press-in preload in TabLayout, RoyalTabBarButton, and Home AI warmer", () => {
    const layoutSrc = readFileSync(join(ROOT, "app/(tabs)/_layout.tsx"), "utf8");
    expect(layoutSrc).toContain("scheduleStaggeredTabPreload");
    expect(layoutSrc).toContain("router.prefetch(route)");
    expect(layoutSrc).toContain("onPreload=");

    const tabBarSrc = readFileSync(join(ROOT, "components/ui/royal-tab-bar.tsx"), "utf8");
    expect(tabBarSrc).toContain("onPreload?.()");

    const homeSrc = readFileSync(join(ROOT, "app/(tabs)/index.tsx"), "utf8");
    expect(homeSrc).toContain("match-ai-loader");
  });
});
