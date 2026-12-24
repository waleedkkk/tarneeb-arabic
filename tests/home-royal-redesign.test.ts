import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  getHomeIntroTimings,
  hasPlayedHomeIntro,
  HOME_AMBIENT_MOTES,
  markHomeIntroPlayed,
  resetHomeIntroForTest,
} from "../lib/tarneeb/home-intro";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

afterEach(() => {
  resetHomeIntroForTest();
});

describe("Royal Majlis Home redesign", () => {
  it("tracks first-open Home intro once per session", () => {
    expect(hasPlayedHomeIntro()).toBe(false);
    markHomeIntroPlayed();
    expect(hasPlayedHomeIntro()).toBe(true);
    resetHomeIntroForTest();
    expect(hasPlayedHomeIntro()).toBe(false);
  });

  it("computes scaled entrance timings and respects playIntro and reduceMotion", () => {
    const skipped = getHomeIntroTimings({
      playIntro: false,
      reduceMotion: false,
      animationSpeed: "متوازنة",
    });
    expect(skipped.shouldAnimate).toBe(false);
    expect(skipped.allowAmbientMotion).toBe(true);
    expect(skipped.logoDelayMs).toBe(0);
    expect(skipped.ctaDelayMs).toBe(0);

    const reduced = getHomeIntroTimings({
      playIntro: true,
      reduceMotion: true,
      animationSpeed: "هادئة",
    });
    expect(reduced.shouldAnimate).toBe(false);
    expect(reduced.allowAmbientMotion).toBe(false);
    expect(reduced.staggerDurationMs).toBe(0);

    const balanced = getHomeIntroTimings({
      playIntro: true,
      reduceMotion: false,
      animationSpeed: "متوازنة",
    });
    const fast = getHomeIntroTimings({
      playIntro: true,
      reduceMotion: false,
      animationSpeed: "سريعة",
    });
    const calm = getHomeIntroTimings({
      playIntro: true,
      reduceMotion: false,
      animationSpeed: "هادئة",
    });

    expect(balanced.shouldAnimate).toBe(true);
    expect(balanced.logoDelayMs).toBeLessThan(balanced.copyDelayMs);
    expect(balanced.copyDelayMs).toBeLessThan(balanced.progressionDelayMs);
    expect(balanced.progressionDelayMs).toBeLessThan(balanced.puzzleDelayMs);
    expect(balanced.puzzleDelayMs).toBeLessThan(balanced.ctaDelayMs);
    expect(balanced.ctaDelayMs).toBeLessThan(balanced.secondaryDelayMs);
    expect(fast.ctaDelayMs).toBeLessThan(balanced.ctaDelayMs);
    expect(calm.ctaDelayMs).toBeGreaterThan(balanced.ctaDelayMs);
  });

  it("defines 6 deterministic ambient golden motes in the upper third", () => {
    expect(HOME_AMBIENT_MOTES).toHaveLength(6);
    const ids = new Set(HOME_AMBIENT_MOTES.map((m) => m.id));
    expect(ids.size).toBe(6);
    for (const mote of HOME_AMBIENT_MOTES) {
      expect(mote.topPct).toBeGreaterThan(0);
      expect(mote.topPct).toBeLessThanOrEqual(38);
      expect(mote.leftPct).toBeGreaterThan(0);
      expect(mote.leftPct).toBeLessThan(100);
      expect(mote.peakOpacity).toBeGreaterThan(0);
      expect(mote.peakOpacity).toBeLessThanOrEqual(1);
    }
  });

  it("ships lightweight production assets under 120 KB each", () => {
    for (const rel of ["assets/images/home-majlis-bg.jpg", "assets/images/home-logo-halo.png"]) {
      const abs = join(root, rel);
      expect(existsSync(abs), rel).toBe(true);
      const size = statSync(abs).size;
      expect(size, rel).toBeGreaterThan(1024);
      expect(size, rel).toBeLessThan(120 * 1024);
    }
  });

  it("exposes loaders in ui-art.ts, devices icon in royal-icons.tsx, and wires Home cleanly", () => {
    const uiArt = read("lib/tarneeb/ui-art.ts");
    expect(uiArt).toContain("getHomeMajlisBgAsset");
    expect(uiArt).toContain("getHomeLogoHaloAsset");

    const icons = read("components/tarneeb/royal-icons.tsx");
    expect(icons).toContain('"devices"');
    expect(icons).toContain('name === "devices"');

    const stage = read("components/tarneeb/home-majlis-stage.tsx");
    expect(stage).toContain("arabicRow()");
    expect(stage).not.toMatch(/flexDirection:\s*["']row["']/);
    expect(stage).toContain("HomeMajlisBackdrop");
    expect(stage).toContain("HomeRoyalLogoStage");
    expect(stage).toContain("HomeRoyalCtaButton");
    expect(stage).toContain("HomeEyebrowOrnament");
    expect(stage).toContain("HomeCardCrestFinial");

    const index = read("app/(tabs)/index.tsx");
    expect(index).toContain("HomeMajlisBackdrop");
    expect(index).toContain("HomeRoyalLogoStage");
    expect(index).toContain("HomeRoyalCtaButton");
    expect(index).toContain('name="devices"');
    expect(index).not.toContain("homeAccentOne");
    expect(index).not.toContain("homeAccentTwo");
  });
});
