import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_SETTINGS } from "../lib/tarneeb/engine";
import {
  DEFAULT_MUSIC_AUTO_DUCK,
  DEFAULT_MUSIC_ENABLED,
  DEFAULT_MUSIC_PLACEMENT,
  DEFAULT_MUSIC_TRACK,
  DEFAULT_MUSIC_VOLUME,
  computeEffectiveMusicVolume,
  isHighTensionMatchState,
  normalizeMusicPlacement,
  normalizeMusicTrack,
  normalizeMusicVolume,
  shouldPlayMusicForPhase,
} from "../lib/tarneeb/music";
import type { GamePhase } from "../lib/tarneeb/types";

const store = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  },
}));

const { loadStoredSettings } = await import("../lib/tarneeb/storage");

const root = process.cwd();
const read = (relative: string) => readFileSync(join(root, relative), "utf8");

function hasValidMp3OrId3Header(filePath: string): boolean {
  const bytes = readFileSync(filePath);
  if (bytes.length < 3) return false;
  const isId3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const isMpegFrame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  return isId3 || isMpegFrame;
}

const MUSIC_ASSETS = [
  { file: "music-cafe-nights.mp3", maxBytes: 260 * 1024 },
  { file: "music-tarab-evening.mp3", maxBytes: 250 * 1024 },
  { file: "music-oud-taqasim.mp3", maxBytes: 250 * 1024 },
] as const;

afterEach(() => {
  store.clear();
});

describe("موسيقى المقاهي العربية والتخت الشرقي", () => {
  it.each(MUSIC_ASSETS)(
    "يوفر $file صالحًا وبحجم مضغوط ضمن الميزانية ($maxBytes بايت)",
    ({ file, maxBytes }) => {
      const filePath = join(root, "assets/sounds", file);
      expect(existsSync(filePath)).toBe(true);
      const size = statSync(filePath).size;
      expect(size).toBeGreaterThan(50 * 1024);
      expect(size).toBeLessThanOrEqual(maxBytes);
      expect(hasValidMp3OrId3Header(filePath)).toBe(true);
    },
  );

  it("يضبط القيم الافتراضية للتفعيل التلقائي والمستوى المريح", () => {
    expect(DEFAULT_SETTINGS.musicEnabled).toBe(true);
    expect(DEFAULT_SETTINGS.musicVolume).toBe(45);
    expect(DEFAULT_SETTINGS.musicTrack).toBe("cafe-nights");
    expect(DEFAULT_SETTINGS.musicPlacement).toBe("always");
    expect(DEFAULT_SETTINGS.musicAutoDuck).toBe(true);
    expect(DEFAULT_MUSIC_ENABLED).toBe(true);
    expect(DEFAULT_MUSIC_VOLUME).toBe(45);
    expect(DEFAULT_MUSIC_TRACK).toBe("cafe-nights");
    expect(DEFAULT_MUSIC_PLACEMENT).toBe("always");
    expect(DEFAULT_MUSIC_AUTO_DUCK).toBe(true);
  });

  it("يطبع إعدادات الموسيقى المخزنة ويفعّلها للإعدادات القديمة ويحفظ الإيقاف الصريح", async () => {
    store.set("tarneeb.settings.v1", JSON.stringify({ soundEnabled: true }));
    const legacy = await loadStoredSettings();
    expect(legacy?.musicEnabled).toBe(true);
    expect(legacy?.musicVolume).toBe(45);
    expect(legacy?.musicTrack).toBe("cafe-nights");
    expect(legacy?.musicPlacement).toBe("always");
    expect(legacy?.musicAutoDuck).toBe(true);

    store.set(
      "tarneeb.settings.v1",
      JSON.stringify({
        musicEnabled: false,
        musicVolume: 150,
        musicTrack: "unknown-track",
        musicPlacement: "somewhere",
        musicAutoDuck: false,
      }),
    );
    const custom = await loadStoredSettings();
    expect(custom?.musicEnabled).toBe(false);
    expect(custom?.musicVolume).toBe(100);
    expect(custom?.musicTrack).toBe("cafe-nights");
    expect(custom?.musicPlacement).toBe("always");
    expect(custom?.musicAutoDuck).toBe(false);

    expect(normalizeMusicVolume(-10)).toBe(0);
    expect(normalizeMusicVolume(150)).toBe(100);
    expect(normalizeMusicVolume("bad")).toBe(45);
    expect(normalizeMusicVolume(63.6)).toBe(64);
    expect(normalizeMusicTrack("oud-taqasim")).toBe("oud-taqasim");
    expect(normalizeMusicTrack("nope")).toBe("cafe-nights");
    expect(normalizeMusicPlacement("matchOnly")).toBe("matchOnly");
    expect(normalizeMusicPlacement("nope")).toBe("always");
  });

  it("يطابق مواضع التشغيل وحالات التوتر العالي عبر كل أطوار اللعب", () => {
    const phases: GamePhase[] = ["home", "bidding", "trump", "playing", "trickResult", "roundResult"];
    for (const phase of phases) {
      expect(shouldPlayMusicForPhase(phase, "always")).toBe(true);
      expect(shouldPlayMusicForPhase(phase, "homeOnly")).toBe(phase === "home");
      expect(shouldPlayMusicForPhase(phase, "matchOnly")).toBe(phase !== "home");
    }

    expect(
      isHighTensionMatchState({
        phase: "playing",
        bidding: { highestBid: 10 } as never,
        tricksWon: [2, 1],
      }),
    ).toBe(true);
    expect(
      isHighTensionMatchState({
        phase: "trickResult",
        bidding: { highestBid: 7 } as never,
        tricksWon: [6, 4],
      }),
    ).toBe(true);
    expect(
      isHighTensionMatchState({
        phase: "playing",
        bidding: { highestBid: 8 } as never,
        tricksWon: [3, 3],
      }),
    ).toBe(false);
    expect(
      isHighTensionMatchState({
        phase: "home",
        bidding: { highestBid: 13 } as never,
        tricksWon: [7, 5],
      }),
    ).toBe(false);
  });

  it("يحسب مستوى الصوت والخفض الذكي بدقة دون تداخل مع المؤثرات", () => {
    const base = {
      enabled: true,
      volumePercent: 70,
      phase: "home" as GamePhase,
      placement: "always" as const,
      autoDuck: true,
      isDuckingForSfx: false,
      isHighTension: false,
      isForeground: true,
    };

    expect(computeEffectiveMusicVolume({ ...base, enabled: false })).toEqual({ shouldPlay: false, volume: 0 });
    expect(computeEffectiveMusicVolume({ ...base, isForeground: false })).toEqual({ shouldPlay: false, volume: 0 });
    expect(computeEffectiveMusicVolume({ ...base, volumePercent: 0 })).toEqual({ shouldPlay: false, volume: 0 });

    const home = computeEffectiveMusicVolume(base);
    const play = computeEffectiveMusicVolume({ ...base, phase: "playing" });
    const tension = computeEffectiveMusicVolume({ ...base, phase: "playing", isHighTension: true });
    const ducked = computeEffectiveMusicVolume({ ...base, phase: "playing", isDuckingForSfx: true });
    const noDuck = computeEffectiveMusicVolume({ ...base, phase: "playing", autoDuck: false, isDuckingForSfx: true });

    expect(home.shouldPlay).toBe(true);
    expect(play.volume).toBeLessThan(home.volume);
    expect(tension.volume).toBeGreaterThan(play.volume);
    expect(tension.volume).toBeLessThan(home.volume);
    expect(ducked.volume).toBeLessThan(play.volume * 0.35);
    expect(noDuck.volume).toBeCloseTo(home.volume, 4);
  });

  it("يربط المحرك المستقل وقائمة المباراة وزر الطاولة السريع وأيقونات النوتة الموسيقية", () => {
    const hook = read("lib/tarneeb/use-background-music.ts");
    expect(hook).toContain("MUSIC_SOURCES[track]");
    expect(hook).toContain("deferWebAudioPreload");
    expect(hook).toContain("pointerdown");
    expect(hook).toContain("keydown");
    expect(hook).toContain("AppState");
    expect(hook).toContain("visibilitychange");

    const ctx = read("lib/tarneeb/game-context.tsx");
    expect(ctx).toContain("useBackgroundMusic");
    expect(ctx).toContain("settings.ambientAudioEnabled && !settings.musicEnabled");
    expect(ctx).toContain("musicRef.current.duckForSfx");

    const index = read("app/(tabs)/index.tsx");
    expect(index).toContain("QuickMusicButton");
    expect(index).toContain("موسيقى الخلفية");
    expect(index).toContain("getMusicTrackMeta");

    const icons = read("components/tarneeb/royal-icons.tsx");
    expect(icons).toContain('"music-on"');
    expect(icons).toContain('"music-off"');
  });

  it("ينقل زر الموسيقى السريع من الشريط العلوي إلى صف الأزرار الدائرية فوق الأوراق", () => {
    const index = read("app/(tabs)/index.tsx");
    const tableActionStart = index.indexOf("const tableAction");
    const handMusicStart = index.indexOf("const handMusicAction");
    expect(tableActionStart).toBeGreaterThan(-1);
    expect(handMusicStart).toBeGreaterThan(tableActionStart);
    const tableActionSlice = index.slice(tableActionStart, handMusicStart);
    expect(tableActionSlice).toContain("MatchActions");
    expect(tableActionSlice).not.toContain("QuickMusicButton");

    expect(index).toMatch(/const handMusicAction = useMemo\(\(\) => <QuickMusicButton \/>, \[\]\)/);
    expect(index).toContain("handAction={handMusicAction}");
    expect(index).toContain("quickMusicButton: { width: 34, height: 34, borderRadius: 17,");

    const table = read("components/tarneeb/table.tsx");
    expect(table).toContain("handAction?: ReactNode");
    const handMetaStart = table.indexOf("styles.handMeta");
    const soundIconPos = table.indexOf('"sound-on"', handMetaStart);
    const handActionPos = table.indexOf("{handAction}", soundIconPos);
    const timerPos = table.indexOf("<TurnTimerBadge", handMetaStart);
    expect(handMetaStart).toBeGreaterThan(-1);
    expect(soundIconPos).toBeGreaterThan(handMetaStart);
    expect(handActionPos).toBeGreaterThan(soundIconPos);
    expect(timerPos).toBeGreaterThan(handActionPos);
  });
});
