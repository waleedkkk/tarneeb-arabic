import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_GAME_ADMIN_CONFIG,
  gameAdminConfigSchema,
  normalizeGameAdminConfig,
  summarizeConfigDiff,
} from "../shared/game-admin-config";
import { getEffectiveCampaignStage, getEffectiveCampaignStages } from "../lib/tarneeb/campaign/stages";
import {
  applyCampaignMatchResult,
  createInitialCampaignState,
  isStageUnlocked,
} from "../lib/tarneeb/campaign/state";
import {
  EMOTE_PACKS,
  getEffectiveEmotePacks,
  getEmotePack,
  isEmotePackUnlocked,
} from "../lib/tarneeb/chat/emote-packs";
import { summarizeCareer } from "../lib/tarneeb/career-stats";
import { getUnlockedTitles } from "../lib/tarneeb/player-titles";
import {
  AI_PERSONAS,
  getEffectivePersona,
  randomizeOpponentPersonas,
  setRemotePersonaOverrides,
} from "../lib/tarneeb/personas";
import {
  getChallenge,
  pickDaily,
  pickWeekly,
} from "../lib/tarneeb/progression/challenges";
import {
  cosmeticUnlockLevel,
  isCardBackUnlocked,
  lockedCosmeticsPatch,
} from "../lib/tarneeb/progression/cosmetics";
import {
  REWARDS,
  getEffectiveReward,
  getEffectiveRewards,
  isRewardUnlocked,
} from "../lib/tarneeb/progression/rewards";
import {
  applyMatch,
  applyRound,
  createInitialProgression,
} from "../lib/tarneeb/progression/state";
import { streakBonus } from "../lib/tarneeb/progression/streak";
import {
  levelFromXp,
  matchXp,
  multiplierFor,
  roundXp,
  xpForNextLevel,
} from "../lib/tarneeb/progression/xp";
import { PUZZLE_BANK, getDailyPuzzle } from "../lib/tarneeb/puzzles/bank";
import {
  ARCHIVE_PUZZLE_XP,
  DAILY_PUZZLE_XP_FIRST_TRY,
  DAILY_PUZZLE_XP_RETRY,
  createInitialPuzzleState,
  submitPuzzleAnswer,
} from "../lib/tarneeb/puzzles/state";
import { THEME_PACKS, applyThemePackOverride, getThemePack } from "../lib/tarneeb/themes";

afterEach(() => {
  setRemotePersonaOverrides(null);
});

describe("LiveOps V4 Batch 3 — shared config schema, normalizer, and diff summary", () => {
  it("validates DEFAULT_GAME_ADMIN_CONFIG including progression and content", () => {
    const parsed = gameAdminConfigSchema.parse(DEFAULT_GAME_ADMIN_CONFIG);
    expect(parsed.progression.xpEconomy.roundCompletionXp).toBe(10);
    expect(parsed.content.campaign.xpScale).toBe(1);
    expect(parsed.content.puzzles.dailyXpFirstTry).toBe(40);
  });

  it("sanitizes invalid hex colors, unsafe URLs, out-of-range numbers, and council disable attempts", () => {
    const normalized = normalizeGameAdminConfig({
      progression: {
        xpEconomy: {
          roundCompletionXp: 999,
          matchWinXp: -5,
          difficultyMultiplier: { beginner: 10, balanced: 0.1, expert: Number.NaN },
          roomMultiplier: 5,
          streakBaseXp: 999,
          streakStepXp: -1,
          streakMaxSteps: 99,
          levelBaseXp: 10,
          levelStepXp: 500,
        },
        unlockMatrix: {
          rewardOverrides: {
            "theme-desert": { level: 500, label: "  صحراء ذهبية  ", freeForAll: true },
            "unknown-id": { level: 2 },
          },
        },
        cosmeticCustomization: {
          themePackOverrides: {
            classic: { label: "زمرد معدّل", screen: "#123456", table: "red", border: "#GGGGGG", accent: "#ABCDEF" },
          },
          cardBackArtOverrides: {
            emerald: { label: "زمردي خاص", customImageUrl: "javascript:alert(1)" },
            royal: { customImageUrl: "/api/media/abc-123" },
          },
        },
        challenges: {
          xpScale: 9,
          pinnedDailyIds: ["play-3", "play-3", "bad id!", "make-1", "break-1", "win-1"],
          pinnedWeeklyId: "BAD ID",
          disabledIds: ["play-3", "make-1"],
          overrides: {
            "play-3": { title: "  تحدي معدّل ", target: 999, xp: 1 },
            "bad id": { title: "ignored" },
          },
        },
      },
      content: {
        campaign: {
          xpScale: 0.1,
          unlockAllStages: true,
          stageOverrides: {
            "stage-1": { title: "المرحلة الأولى", targetScore: 41, firstClearXp: 5000, starBonusXp: 900 },
          },
        },
        puzzles: {
          dailyXpFirstTry: 999,
          dailyXpRetry: -10,
          archiveXp: 500,
          featuredPuzzleId: "p99",
          disabledPuzzleIds: ["p01", "p01", "invalid", "p02"],
        },
        personas: {
          overrides: {
            layaan: { enabled: false, bidBias: 99, customAvatarUrl: "javascript:void(0)" },
            walid: { name: "وليد البطل", bidBias: -0.5, customAvatarUrl: "/api/media/walid-1" },
          },
        },
        emotePacks: {
          overrides: {
            council: { disabled: true, title: "المجلس الجديد", unlockLevel: 5 },
            cafe: { disabled: true, unlockLevel: 200 },
          },
        },
      },
    });

    expect(normalized.progression.xpEconomy.roundCompletionXp).toBe(100);
    expect(normalized.progression.xpEconomy.matchWinXp).toBe(0);
    expect(normalized.progression.xpEconomy.difficultyMultiplier.beginner).toBe(3);
    expect(normalized.progression.xpEconomy.difficultyMultiplier.balanced).toBe(0.5);
    expect(normalized.progression.xpEconomy.difficultyMultiplier.expert).toBe(1.5);
    expect(normalized.progression.xpEconomy.roomMultiplier).toBe(3);
    expect(normalized.progression.xpEconomy.levelBaseXp).toBe(50);
    expect(normalized.progression.xpEconomy.levelStepXp).toBe(200);

    expect(normalized.progression.unlockMatrix.rewardOverrides["theme-desert"]).toEqual({
      level: 100,
      label: "صحراء ذهبية",
      freeForAll: true,
    });
    expect("unknown-id" in normalized.progression.unlockMatrix.rewardOverrides).toBe(false);

    expect(normalized.progression.cosmeticCustomization.themePackOverrides.classic).toEqual({
      label: "زمرد معدّل",
      screen: "#123456",
      accent: "#ABCDEF",
    });
    expect(normalized.progression.cosmeticCustomization.cardBackArtOverrides.emerald?.customImageUrl).toBeNull();
    expect(normalized.progression.cosmeticCustomization.cardBackArtOverrides.royal?.customImageUrl).toBe("/api/media/abc-123");

    expect(normalized.progression.challenges.xpScale).toBe(3);
    expect(normalized.progression.challenges.pinnedDailyIds).toEqual(["play-3", "make-1", "break-1"]);
    expect(normalized.progression.challenges.pinnedWeeklyId).toBeNull();
    expect(normalized.progression.challenges.overrides["play-3"]).toEqual({
      title: "تحدي معدّل",
      target: 50,
      xp: 5,
    });

    expect(normalized.content.campaign.xpScale).toBe(0.5);
    expect(normalized.content.campaign.unlockAllStages).toBe(true);
    expect(normalized.content.campaign.stageOverrides["stage-1"]?.firstClearXp).toBe(1000);
    expect(normalized.content.campaign.stageOverrides["stage-1"]?.starBonusXp).toBe(300);

    expect(normalized.content.puzzles.dailyXpFirstTry).toBe(300);
    expect(normalized.content.puzzles.dailyXpRetry).toBe(0);
    expect(normalized.content.puzzles.archiveXp).toBe(200);
    expect(normalized.content.puzzles.featuredPuzzleId).toBeNull();
    expect(normalized.content.puzzles.disabledPuzzleIds).toEqual(["p01", "p02"]);

    expect(normalized.content.personas.overrides.layaan?.bidBias).toBe(1.5);
    expect(normalized.content.personas.overrides.layaan?.customAvatarUrl).toBeNull();
    expect(normalized.content.personas.overrides.walid?.customAvatarUrl).toBe("/api/media/walid-1");

    expect(normalized.content.emotePacks.overrides.council?.disabled).toBe(false);
    expect(normalized.content.emotePacks.overrides.cafe?.disabled).toBe(true);
    expect(normalized.content.emotePacks.overrides.cafe?.unlockLevel).toBe(100);
  });

  it("includes Arabic section labels for progression and content in summarizeConfigDiff", () => {
    const next = normalizeGameAdminConfig({
      ...DEFAULT_GAME_ADMIN_CONFIG,
      progression: {
        ...DEFAULT_GAME_ADMIN_CONFIG.progression,
        xpEconomy: {
          ...DEFAULT_GAME_ADMIN_CONFIG.progression.xpEconomy,
          roundCompletionXp: 25,
        },
      },
      content: {
        ...DEFAULT_GAME_ADMIN_CONFIG.content,
        campaign: {
          ...DEFAULT_GAME_ADMIN_CONFIG.content.campaign,
          unlockAllStages: true,
        },
      },
    });
    const summary = summarizeConfigDiff(DEFAULT_GAME_ADMIN_CONFIG, next);
    expect(summary).toContain("التقدّم والمظاهر");
    expect(summary).toContain("المحتوى والشخصيات");
  });
});

describe("LiveOps V4 Batch 3 — XP economy, rewards, cosmetics, titles, themes, and challenges", () => {
  it("preserves exact default XP economy math and applies overrides", () => {
    expect(multiplierFor("solo", "متوازن")).toBe(1.25);
    expect(xpForNextLevel(1)).toBe(100);
    expect(xpForNextLevel(2)).toBe(125);
    expect(streakBonus(1)).toBe(20);

    const customEconomy = {
      ...DEFAULT_GAME_ADMIN_CONFIG.progression.xpEconomy,
      roundCompletionXp: 20,
      matchWinXp: 100,
      bidBaseBonusXp: 20,
      bidPerStepBonusXp: 10,
      difficultyMultiplier: { beginner: 1.5, balanced: 2, expert: 2.5 },
      roomMultiplier: 2,
      streakBaseXp: 30,
      streakStepXp: 10,
      streakMaxSteps: 3,
      levelBaseXp: 50,
      levelStepXp: 10,
    };
    const roundEvent = {
      key: "m1-r1",
      mode: "solo" as const,
      aiLevel: "خبير" as const,
      bidderTeam: 0 as const,
      bid: 9,
      madeContract: true,
      tricksTeam0: 9,
      trump: "spades" as const,
      at: Date.UTC(2026, 11, 25, 10, 0, 0),
    };
    expect(roundXp(roundEvent, 1, customEconomy)).toBe(Math.floor((20 + 20 + 2 * 10) * 2.5));
    expect(
      matchXp({ matchId: "m1", mode: "room", aiLevel: null, won: true, at: roundEvent.at }, 1, customEconomy),
    ).toBe(200);
    expect(streakBonus(5, customEconomy)).toBe(60);
    expect(levelFromXp(50, customEconomy)).toEqual({ level: 2, xpIntoLevel: 0, xpForNext: 60 });

    const s0 = createInitialProgression();
    const r1 = applyRound(s0, roundEvent, 1, { xpEconomy: customEconomy });
    expect(r1.gains.find((g) => g.kind === "round")?.xp).toBe(150);
    const r2 = applyMatch(
      r1.state,
      { matchId: "m1", mode: "solo", aiLevel: "خبير", won: true, at: roundEvent.at },
      1,
      { xpEconomy: customEconomy },
    );
    expect(r2.gains.find((g) => g.kind === "match")?.xp).toBe(250);
  });

  it("applies reward overrides across rewards, cosmetics, CosmeticsGuard, and player titles", () => {
    const overrides = {
      "theme-desert": { level: 25, label: "صحراء النخبة" },
      "back-arabesque": { level: 10, freeForAll: true },
      "frame-bronze": { level: 3, disabled: true },
      "title-rising": { level: 12 },
    };
    expect(REWARDS).toHaveLength(13);
    expect(getEffectiveReward("theme-desert", overrides)?.label).toBe("صحراء النخبة");
    expect(getEffectiveRewards(overrides).find((r) => r.id === "frame-bronze")?.disabled).toBe(true);
    expect(isRewardUnlocked("back-arabesque", 1, overrides)).toBe(true);
    expect(isCardBackUnlocked("arabesque", 1, overrides)).toBe(true);
    expect(isRewardUnlocked("frame-bronze", 99, overrides)).toBe(false);
    expect(cosmeticUnlockLevel("themePack", "desert", overrides)).toBe(25);
    expect(
      lockedCosmeticsPatch({ themePack: "desert", cardBackOverride: "arabesque", avatarFrame: null }, 10, overrides),
    ).toEqual({ themePack: "classic" });

    const titles = getUnlockedTitles(summarizeCareer([]), 5, overrides);
    const rising = titles.find((t) => t.key === "rising");
    expect(rising?.unlocked).toBe(false);
    expect(rising?.description).toContain("12");
  });

  it("applies theme pack overrides immutably and ignores invalid hex colors", () => {
    const originalTable = THEME_PACKS.classic.table;
    const overridden = getThemePack("classic", {
      classic: { label: "مجلس جديد", table: "#112233", screen: "not-hex" },
    });
    expect(overridden.label).toBe("مجلس جديد");
    expect(overridden.table).toBe("#112233");
    expect(overridden.screen).toBe(THEME_PACKS.classic.screen);
    expect(THEME_PACKS.classic.table).toBe(originalTable);
    expect(applyThemePackOverride(THEME_PACKS.cafe, {})).toBe(THEME_PACKS.cafe);
  });

  it("supports challenge overrides, pins, xpScale, and fail-open when all disabled", () => {
    const cfg = {
      xpScale: 2,
      pinnedDailyIds: ["play-3", "make-1"],
      pinnedWeeklyId: "w-expert",
      disabledIds: ["play-5", "break-1"],
      overrides: { "play-3": { title: "ثلاث جولات سريعة", target: 4, xp: 45 } },
    };
    expect(pickDaily("2026-12-25", cfg).slice(0, 2)).toEqual(["play-3", "make-1"]);
    expect(pickWeekly("w-2026-12-21", cfg)).toBe("w-expert");
    expect(getChallenge("play-3", cfg)).toMatchObject({
      title: "ثلاث جولات سريعة",
      target: 4,
      xp: 90,
    });

    const allDisabled = {
      xpScale: 1,
      pinnedDailyIds: [],
      pinnedWeeklyId: null,
      disabledIds: ["play-3", "play-5", "make-1", "break-1", "tricks-7", "win-1", "spades-1", "hearts-1", "make-3", "break-2", "bid-9", "bid-10", "tricks-10", "break-9", "win-balanced", "w-win-3", "w-make-15", "w-break-8", "w-bid-11", "w-expert"],
      overrides: {},
    };
    expect(pickDaily("2026-12-25", allDisabled)).toHaveLength(3);
    expect(pickWeekly("w-2026-12-21", allDisabled).startsWith("w-")).toBe(true);
  });
});

describe("LiveOps V4 Batch 3 — campaign, puzzles, personas, and emote packs", () => {
  it("applies campaign unlockAllStages, xpScale, and stage overrides", () => {
    const state = createInitialCampaignState();
    const cfg = {
      xpScale: 2,
      unlockAllStages: true,
      stageOverrides: {
        "stage-1": { title: "البداية المعدّلة", targetScore: 41 as const, firstClearXp: 80, starBonusXp: 25 },
      },
    };
    expect(isStageUnlocked(state, "stage-10")).toBe(false);
    expect(isStageUnlocked(state, "stage-10", cfg)).toBe(true);
    expect(getEffectiveCampaignStage("stage-1", cfg).title).toBe("البداية المعدّلة");
    expect(getEffectiveCampaignStages(cfg)).toHaveLength(10);

    const { outcome } = applyCampaignMatchResult(
      state,
      { stageId: "stage-1", matchId: "cm-1", scoreTeam0: 41, scoreTeam1: 10, targetScore: 41, at: 1000 },
      cfg,
    );
    // 3 stars -> (80 + 2*25) * 2 = 260
    expect(outcome.xpAwarded).toBe(260);
  });

  it("supports puzzle featured override, all-disabled fail-open, and custom XP awards", () => {
    expect(DAILY_PUZZLE_XP_FIRST_TRY).toBe(40);
    expect(DAILY_PUZZLE_XP_RETRY).toBe(20);
    expect(ARCHIVE_PUZZLE_XP).toBe(15);

    const cfg = {
      dailyXpFirstTry: 75,
      dailyXpRetry: 35,
      archiveXp: 25,
      featuredPuzzleId: "p05",
      disabledPuzzleIds: [],
    };
    const daily = getDailyPuzzle("2026-12-25", cfg);
    expect(daily.id).toBe("p05");

    const allDisabledCfg = {
      ...cfg,
      featuredPuzzleId: null,
      disabledPuzzleIds: PUZZLE_BANK.map((p) => p.id),
    };
    expect(getDailyPuzzle("2026-12-25", allDisabledCfg).id).toMatch(/^p/);

    const dailyRes = submitPuzzleAnswer(
      createInitialPuzzleState(),
      { puzzleId: daily.id, optionId: daily.correctOptionId, isDailyMode: true, dayKey: "2026-12-25" },
      cfg,
    );
    expect(dailyRes.xpAwarded).toBe(75);

    const archivePuzzle = PUZZLE_BANK.find((p) => p.id !== daily.id)!;
    const archiveRes = submitPuzzleAnswer(
      createInitialPuzzleState(),
      { puzzleId: archivePuzzle.id, optionId: archivePuzzle.correctOptionId, isDailyMode: false, dayKey: "2026-12-25" },
      cfg,
    );
    expect(archiveRes.xpAwarded).toBe(25);
  });

  it("merges remote persona overrides immutably and fails open when fewer than 3 remain enabled", () => {
    const baseName = AI_PERSONAS.walid.name;
    setRemotePersonaOverrides({
      walid: { name: "وليد القائد", title: "الحكيم", bidBias: 5, customAvatarUri: "https://example.com/w.png" },
      layaan: { enabled: false },
      hassan: { enabled: false },
      jihad: { enabled: false },
      rania: { enabled: false },
    });
    const eff = getEffectivePersona("walid");
    expect(eff.name).toBe("وليد القائد");
    expect(eff.title).toBe("الحكيم");
    expect(eff.bidBias).toBe(1.5);
    expect(eff.avatarSource).toEqual({ uri: "https://example.com/w.png" });
    expect(AI_PERSONAS.walid.name).toBe(baseName);

    // 3 enabled remain (abdulsalam, walid, humam)
    for (let i = 0; i < 10; i++) {
      const seats = randomizeOpponentPersonas();
      const ids = [seats[1], seats[2], seats[3]].sort();
      expect(ids).toEqual(["abdulsalam", "humam", "walid"]);
    }

    // Fewer than 3 enabled -> fail open to full pool without crash
    setRemotePersonaOverrides({
      layaan: { enabled: false },
      hassan: { enabled: false },
      jihad: { enabled: false },
      rania: { enabled: false },
      abdulsalam: { enabled: false },
      walid: { enabled: false },
    });
    const fallbackSeats = randomizeOpponentPersonas();
    expect(new Set([fallbackSeats[1], fallbackSeats[2], fallbackSeats[3]]).size).toBe(3);
  });

  it("overrides emote packs and never disables the council pack", () => {
    const overrides = {
      council: { disabled: true, title: "الديوان", unlockLevel: 1 },
      cafe: { disabled: true },
      royal: { unlockLevel: 2, customChips: [{ emoji: "🏆", label: "كأس", text: "لنا الكأس!" }] },
    };
    const packs = getEffectiveEmotePacks(overrides);
    expect(packs.some((p) => p.id === "council")).toBe(true);
    expect(packs.some((p) => p.id === "cafe")).toBe(false);
    expect(getEmotePack("council", overrides).title).toBe("الديوان");
    expect(isEmotePackUnlocked("royal", 2, overrides)).toBe(true);
    expect(getEmotePack("royal", overrides).chips).toEqual([{ emoji: "🏆", label: "كأس", text: "لنا الكأس!" }]);
    expect(EMOTE_PACKS).toHaveLength(4);
  });
});
