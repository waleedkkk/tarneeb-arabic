import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { APP_SURFACES } from "../lib/tarneeb/theme-tokens";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("Wave C — Royal Majlis secondary screens harmonization", () => {
  it("exports centralized semantic APP_SURFACES tokens for future re-theming", () => {
    for (const key of [
      "screenVeil",
      "headerSurface",
      "cardSurface",
      "cardSurfaceElevated",
      "cardSurfaceSubtle",
      "cardBorder",
      "cardBorderStrong",
      "cardInnerRim",
      "cardTopSheen",
      "cardShadow",
      "segmentedTrack",
      "pillSurface",
      "pillBorder",
      "accentSoft",
      "accentBorder",
      "divider",
    ] as const) {
      expect(APP_SURFACES[key], key).toBeTruthy();
      expect(typeof APP_SURFACES[key]).toBe("string");
    }
  });

  it("RoyalScreenShell reuses HomeMajlisBackdrop and HomeEyebrowOrnament with ambient motion disabled", () => {
    const shell = read("components/ui/royal-screen-shell.tsx");
    expect(shell).toContain("export function RoyalScreenBackdrop");
    expect(shell).toContain("export function RoyalScreenHeader");
    expect(shell).toContain("export function RoyalCardChrome");
    expect(shell).toContain("HomeMajlisBackdrop");
    expect(shell).toContain("HomeEyebrowOrnament");
    expect(shell).toContain("allowAmbientMotion={false}");
    expect(shell).toContain("resolveMediaAssetUri");
    expect(shell).toContain("APP_SURFACES.screenVeil");
    expect(shell).not.toContain('alignItems: "flex-start"');
  });

  it("SectionCard consumes centralized APP_SURFACES tokens and supports featured cards", () => {
    const card = read("components/ui/section-card.tsx");
    expect(card).toContain("APP_SURFACES.cardSurface");
    expect(card).toContain("APP_SURFACES.cardBorder");
    expect(card).toContain("appTheme.surfaces.cardSurfaceElevated");
    expect(card).toContain("appTheme.surfaces.cardBorderStrong");
    expect(card).toContain("APP_SURFACES.cardTopSheen");
    expect(card).toContain("featured");
  });

  it("all four secondary screens mount RoyalScreenBackdrop and RoyalScreenHeader and preserve direction ltr", () => {
    for (const screen of [
      "app/(tabs)/stats.tsx",
      "app/(tabs)/settings.tsx",
      "app/(tabs)/rules.tsx",
      "app/(tabs)/account.tsx",
    ]) {
      const src = read(screen);
      expect(src, screen).toContain("<RoyalScreenBackdrop");
      expect(src, screen).toContain("<RoyalScreenHeader");
      expect(src, screen).toContain('direction: "ltr"');
      expect(src, screen).toContain("APP_SURFACES");
    }
  });

  it("adds HomeCardCrestFinial on ProgressionSection and Account hero cards and loads real profile in LeaderboardCard", () => {
    const progression = read("components/tarneeb/progression-section.tsx");
    expect(progression).toContain("<HomeCardCrestFinial");
    expect(progression).toContain("المكافآت · ${unlockedRewards.length}/${visibleRewards.length}");
    expect(progression).not.toMatch(/flexDirection:\s*["']row["']/);

    const account = read("app/(tabs)/account.tsx");
    expect(account.match(/<HomeCardCrestFinial/g)?.length).toBeGreaterThanOrEqual(2);
    expect(account).not.toContain('alignItems: "flex-start"');

    const leaderboardCard = read("components/tarneeb/leaderboard-card.tsx");
    expect(leaderboardCard).toContain("loadPlayerProfile");
    expect(leaderboardCard).toContain("APP_SURFACES.cardSurfaceElevated");

    const trend = read("components/tarneeb/stats-trend-chart.tsx");
    expect(trend).toContain("APP_SURFACES.cardSurfaceSubtle");
    expect(trend).toContain("summaryPill");
  });
});
