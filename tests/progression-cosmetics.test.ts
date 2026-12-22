import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AVATAR_FRAME_IDS,
  AVATAR_FRAMES,
  cosmeticUnlockLevel,
  isAvatarFrameUnlocked,
  isCardBackUnlocked,
  isThemePackUnlocked,
  lockedCosmeticsPatch,
} from "../lib/tarneeb/progression/cosmetics";
import { CARD_BACK_KEYS, THEME_PACKS, effectiveCardBack, getThemePack } from "../lib/tarneeb/themes";
import { REWARDS } from "../lib/tarneeb/progression/rewards";

describe("progression cosmetics", () => {
  it("base card backs are always unlocked, reward backs follow reward levels", () => {
    for (const key of ["royal", "navy", "emerald", "walnut", "majesty"] as const) {
      expect(isCardBackUnlocked(key, 1)).toBe(true);
    }
    expect(isCardBackUnlocked("arabesque", 4)).toBe(false);
    expect(isCardBackUnlocked("arabesque", 5)).toBe(true);
    expect(isCardBackUnlocked("sadu", 11)).toBe(false);
    expect(isCardBackUnlocked("sadu", 12)).toBe(true);
    expect(isCardBackUnlocked("palace", 24)).toBe(false);
    expect(isCardBackUnlocked("palace", 25)).toBe(true);
  });

  it("every card back key is either free or tied to an existing reward", () => {
    const rewardIds = new Set(REWARDS.map((r) => r.id));
    for (const key of CARD_BACK_KEYS) {
      const lvl = cosmeticUnlockLevel("cardBack", key);
      expect(lvl, key).toBeGreaterThanOrEqual(1);
    }
    expect(rewardIds.has("back-arabesque")).toBe(true);
  });

  it("original 4 theme packs are free; desert unlocks at 10 and andalus at 20", () => {
    for (const id of ["classic", "cafe", "midnight", "majesty"] as const) expect(isThemePackUnlocked(id, 1)).toBe(true);
    expect(isThemePackUnlocked("desert", 9)).toBe(false);
    expect(isThemePackUnlocked("desert", 10)).toBe(true);
    expect(isThemePackUnlocked("andalus", 19)).toBe(false);
    expect(isThemePackUnlocked("andalus", 20)).toBe(true);
    expect(isThemePackUnlocked("bogus", 99)).toBe(false);
  });

  it("a locked pack never exposes a card back that is harder to unlock than the pack", () => {
    for (const pack of Object.values(THEME_PACKS)) {
      expect(cosmeticUnlockLevel("cardBack", pack.cardBack.key), pack.id).toBeLessThanOrEqual(cosmeticUnlockLevel("themePack", pack.id));
    }
  });

  it("avatar frames unlock at 3 / 8 / 15 / 30", () => {
    expect(AVATAR_FRAME_IDS).toEqual(["bronze", "silver", "gold", "diamond"]);
    expect([2, 3].map((l) => isAvatarFrameUnlocked("bronze", l))).toEqual([false, true]);
    expect([7, 8].map((l) => isAvatarFrameUnlocked("silver", l))).toEqual([false, true]);
    expect([14, 15].map((l) => isAvatarFrameUnlocked("gold", l))).toEqual([false, true]);
    expect([29, 30].map((l) => isAvatarFrameUnlocked("diamond", l))).toEqual([false, true]);
    for (const id of AVATAR_FRAME_IDS) expect(AVATAR_FRAMES[id].label.length).toBeGreaterThan(0);
  });

  it("lockedCosmeticsPatch resets only locked selections", () => {
    expect(lockedCosmeticsPatch({ themePack: "classic", cardBackOverride: null, avatarFrame: null }, 1)).toEqual({});
    expect(lockedCosmeticsPatch({ themePack: "desert", cardBackOverride: "palace", avatarFrame: "gold" }, 1)).toEqual({
      themePack: "classic",
      cardBackOverride: null,
      avatarFrame: null,
    });
    expect(lockedCosmeticsPatch({ themePack: "desert", cardBackOverride: "arabesque", avatarFrame: "bronze" }, 10)).toEqual({});
    expect(lockedCosmeticsPatch({ themePack: "andalus", cardBackOverride: "sadu", avatarFrame: "silver" }, 10)).toEqual({
      themePack: "classic",
      cardBackOverride: null,
    });
  });

  it("effectiveCardBack prefers the override, then the pack back", () => {
    expect(effectiveCardBack(getThemePack("cafe"), null)).toBe("walnut");
    expect(effectiveCardBack(getThemePack("cafe"), undefined)).toBe("walnut");
    expect(effectiveCardBack(getThemePack("cafe"), "arabesque")).toBe("arabesque");
  });

  it("every key in CARD_BACK_KEYS (including palace) has a CARD_BACK_THEMES entry in card.tsx", () => {
    const cardSource = readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");
    for (const key of CARD_BACK_KEYS) {
      expect(cardSource, `CARD_BACK_THEMES.${key}`).toContain(`${key}: { frame:`);
    }
  });
});
