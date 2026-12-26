import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: (key: string) => Promise.resolve(store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => { store.set(key, value); return Promise.resolve(); },
      removeItem: (key: string) => { store.delete(key); return Promise.resolve(); },
      multiRemove: (keys: string[]) => { keys.forEach((k) => store.delete(k)); return Promise.resolve(); },
      __clear: () => store.clear(),
    },
  };
});

import AsyncStorage from "@react-native-async-storage/async-storage";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadStoredSettings } from "../lib/tarneeb/storage";
import { DEFAULT_SETTINGS } from "../lib/tarneeb/engine";
import { getUnlockedTitles } from "../lib/tarneeb/player-titles";
import type { CareerSummary } from "../lib/tarneeb/career-stats";

const SETTINGS_KEY = "tarneeb.settings.v1";
const seed = (payload: Record<string, unknown>) =>
  (AsyncStorage as unknown as { setItem: (k: string, v: string) => Promise<void> }).setItem(SETTINGS_KEY, JSON.stringify(payload));
const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");

describe("cosmetic settings normalization", () => {
  beforeEach(() => (AsyncStorage as unknown as { __clear: () => void }).__clear());

  it("defaults are null (follow theme / no frame)", () => {
    expect(DEFAULT_SETTINGS.cardBackOverride).toBeNull();
    expect(DEFAULT_SETTINGS.avatarFrame).toBeNull();
  });

  it("keeps valid keys and nulls unknown ones", async () => {
    await seed({ cardBackOverride: "sadu", avatarFrame: "gold" });
    let s = await loadStoredSettings();
    expect(s?.cardBackOverride).toBe("sadu");
    expect(s?.avatarFrame).toBe("gold");
    await seed({ cardBackOverride: "rainbow", avatarFrame: 7 });
    s = await loadStoredSettings();
    expect(s?.cardBackOverride).toBeNull();
    expect(s?.avatarFrame).toBeNull();
  });

  it("does not resurrect the legacy cardBackPattern key as an override", async () => {
    await seed({ cardBackPattern: "navy", tableTheme: "midnight" });
    const s = await loadStoredSettings();
    expect(s?.cardBackOverride).toBeNull();
    expect(s?.themePack).toBe("midnight");
  });
});

const career = { totalRounds: 0, roundWins: 0, roundWinRate: 0, ownContractAttempts: 0, ownContractsMade: 0, ownContractRate: 0, opponentBreaks: 0, kabwaCount: 0, bestBidMade: 0, favoriteTrump: null, favoriteTrumpCount: 0, bestSingleRoundScore: 0, longestWinStreak: 0, currentWinStreak: 0 } as CareerSummary;

describe("level titles", () => {
  it("are locked at level 1 and unlock at 2 / 7 / 15 / 30", () => {
    const at = (level: number) => getUnlockedTitles(career, level).filter((t) => t.unlocked).map((t) => t.key);
    expect(at(1)).toEqual(["rookie"]);
    expect(at(2)).toContain("rising");
    expect(at(6)).not.toContain("table-owner");
    expect(at(7)).toContain("table-owner");
    expect(at(15)).toEqual(expect.arrayContaining(["master"]));
    expect(at(29)).not.toContain("sheikh");
    expect(at(30)).toEqual(["rookie", "rising", "table-owner", "master", "sheikh"]);
  });

  it("all title keys fit the 24-char server limit", () => {
    for (const t of getUnlockedTitles(career, 30)) expect(t.key.length).toBeLessThanOrEqual(24);
  });
});

describe("cosmetics wiring contract", () => {
  it("CosmeticsGuard is mounted inside GameProvider", () => {
    const layout = read("app/_layout.tsx");
    expect(layout).toContain("<CosmeticsGuard />");
    expect(layout.indexOf("<GameProvider>")).toBeLessThan(layout.indexOf("<CosmeticsGuard />"));
    const guard = read("components/tarneeb/cosmetics-guard.tsx");
    expect(guard).toContain("lockedCosmeticsPatch");
    expect(guard).toContain("hydrated");
  });

  it("every card back render site uses effectiveCardBack", () => {
    for (const file of ["components/tarneeb/table.tsx", "app/(tabs)/index.tsx", "app/(tabs)/settings.tsx"]) {
      const src = read(file);
      expect(src, file).toContain("effectiveCardBack(");
      expect(src, file).not.toMatch(/=\s*\w+\.cardBack\.key;/);
    }
  });

  it("settings shows card-back picker and account ProfileEditorSheet hosts AvatarFramePicker", () => {
    const settingsSrc = read("app/(tabs)/settings.tsx");
    expect(settingsSrc).toContain("يُفتح بالمستوى");
    expect(settingsSrc).toContain("ظهر الورق");
    expect(settingsSrc).toContain("حسب الثيم");
    expect(settingsSrc).not.toContain("AvatarFramePicker");

    const pickerSrc = read("components/account/avatar-frame-picker.tsx");
    expect(pickerSrc).toContain("إطار الصورة");
    expect(pickerSrc).toContain("بلا إطار");
    expect(pickerSrc).toContain("يُفتح بالمستوى");

    const editorSrc = read("components/account/profile-editor-sheet.tsx");
    expect(editorSrc).toContain("<AvatarFramePicker");
  });

  it("account page renders the chosen avatar frame and level titles", () => {
    const src = read("app/(tabs)/account.tsx");
    expect(src).toContain("AvatarFrameRing");
    expect(src).toMatch(/getUnlockedTitles\(career, progressionLevel\)/);
  });

  it("Home ProgressionCard renders the chosen avatar frame ring", () => {
    const src = read("components/tarneeb/progression-card.tsx");
    expect(src).toContain("AvatarFrameRing");
    expect(src).toContain("avatarFrame");
  });
});
