import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS } from "../lib/tarneeb/engine";
import {
  ADMIN_LOCKED_SETTING_KEYS,
  applyAdminLockedSettings,
  mergeRemoteDefaultsIntoSettings,
} from "../lib/tarneeb/remote-config-store";
import type { GameSettings } from "../lib/tarneeb/types";
import { DEFAULT_GAME_ADMIN_CONFIG } from "../shared/game-admin-config";

const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("Admin-only settings gating and live enforcement", () => {
  const remoteDefaults = {
    ...DEFAULT_GAME_ADMIN_CONFIG.defaults,
    aiStyle: "مبادر" as const,
    fontTheme: "noto" as const,
    cardFaceColor: "white" as const,
    cardFanCurve: "deep" as const,
    cardPipSize: "large" as const,
    cardEmblemSize: "small" as const,
    opponentCardDensity: "spacious" as const,
    musicPlacement: "homeOnly" as const,
    musicAutoDuck: false,
    contractHapticsEnabled: false,
    contractHapticsStrength: "هادئة" as const,
    showStrengthIndicator: false,
    showOpponentProfileCards: false,
    showTrickAdvanceNotice: true,
    dynamicBubblePlacement: true,
    // Player-owned defaults that must NOT overwrite existing player preferences
    targetScore: 61 as const,
    themePack: "majesty" as const,
    musicVolume: 20,
  };

  const playerStored: GameSettings = {
    ...DEFAULT_SETTINGS,
    targetScore: 41,
    themePack: "midnight",
    musicVolume: 65,
    aiStyle: "حذر",
    fontTheme: "plex",
    cardFaceColor: "ivory",
    cardFanCurve: "gentle",
    cardPipSize: "small",
    cardEmblemSize: "large",
    opponentCardDensity: "compact",
    musicPlacement: "matchOnly",
    musicAutoDuck: true,
    contractHapticsEnabled: true,
    contractHapticsStrength: "بارزة",
    showStrengthIndicator: true,
    showOpponentProfileCards: true,
    showTrickAdvanceNotice: false,
    dynamicBubblePlacement: false,
    showTranscriptButton: true,
  };

  it("defines exactly 14 admin-locked keys", () => {
    expect(ADMIN_LOCKED_SETTING_KEYS).toHaveLength(14);
    expect(ADMIN_LOCKED_SETTING_KEYS).not.toContain("cardFaceColor");
    expect(ADMIN_LOCKED_SETTING_KEYS).not.toContain("cardFaceStyle");
    expect(ADMIN_LOCKED_SETTING_KEYS).not.toContain("cardBackOverride");
    expect(ADMIN_LOCKED_SETTING_KEYS).not.toContain("themePack");
  });

  it("enforces all 14 locked fields and showTranscriptButton=false for non-super-admins while preserving player choices", () => {
    const enforced = applyAdminLockedSettings(playerStored, remoteDefaults, false);
    expect(enforced).not.toBe(playerStored);

    for (const key of ADMIN_LOCKED_SETTING_KEYS) {
      expect(enforced[key]).toBe(remoteDefaults[key]);
    }
    expect(enforced.showTranscriptButton).toBe(false);

    // Player-owned preferences remain intact
    expect(enforced.targetScore).toBe(41);
    expect(enforced.themePack).toBe("midnight");
    expect(enforced.musicVolume).toBe(65);
    expect(enforced.cardFaceColor).toBe("ivory");
    expect(enforced.cardFaceStyle).toBe("auto");
  });

  it("merges unified admin table pack and cardBackOverride defaults only for fresh installs", () => {
    const mergedWithBack = mergeRemoteDefaultsIntoSettings(
      DEFAULT_SETTINGS,
      { ...remoteDefaults, themePack: "ishraqa", cardBackOverride: "ishraqa", unifyTablePackAcrossThemes: true },
      false,
    );
    expect(mergedWithBack.themePack).toBe("ishraqa");
    expect(mergedWithBack.themePackCustomized).toBe(false);
    expect(mergedWithBack.cardBackOverride).toBe("ishraqa");

    const mergedAutoBack = mergeRemoteDefaultsIntoSettings(
      DEFAULT_SETTINGS,
      { ...remoteDefaults, cardBackOverride: "auto" },
      false,
    );
    expect(mergedAutoBack.cardBackOverride).toBeNull();

    expect(
      mergeRemoteDefaultsIntoSettings(
        playerStored,
        { ...remoteDefaults, themePack: "ishraqa", cardBackOverride: "ishraqa" },
        true,
      ),
    ).toBe(playerStored);
  });

  it("returns exact same reference for super admins or when locked values already match", () => {
    expect(applyAdminLockedSettings(playerStored, remoteDefaults, true)).toBe(playerStored);

    const alreadyEnforced = applyAdminLockedSettings(playerStored, remoteDefaults, false);
    expect(applyAdminLockedSettings(alreadyEnforced, remoteDefaults, false)).toBe(alreadyEnforced);
  });

  it("gates all admin-only controls, restores cardFaceColor for players, removes clutter, hides haptics on web, and provides admin preview actions in settings.tsx", () => {
    const src = read("app/(tabs)/settings.tsx");
    expect(src).toContain("isSuperAdmin");
    expect(src).toContain("AdminBadge");
    expect(src).toContain("AdminInlineHeader");
    expect(src).toContain("وضع المشرف · معاينة محلية");
    expect(src).toContain("أدوات المشرف والمعاينة");
    expect(src).toContain("العودة لقيم الإدارة");
    expect(src).toContain("openAdminRoute(router)");
    expect(src).toContain("syncFromAdminDefaults");

    // Removed clutter
    expect(src).not.toContain("محفوظ محليًا");
    expect(src).not.toContain('noteTitle">اللعب الجماعي');
    expect(src).not.toContain("يعمل الاهتزاز على تطبيق الجوال");

    // Haptics section hidden on web
    expect(src).toMatch(/Platform\.OS !== "web" && \(\s*<Section title="الاهتزاز واللمس">/);

    // Card face color and card face style are available for regular players/guests without adminOnly badge
    expect(src).toContain('<Section title="لون وجه الورق">');
    expect(src).not.toContain('<Section title="لون وجه الورق" adminOnly>');
    expect(src).toContain('<Section title="نمط وجه الورق">');
    expect(src).not.toContain('<Section title="نمط وجه الورق" adminOnly>');
    const appearanceStart = src.indexOf("/* تبويب 2: المظهر");
    const appearanceSlice = src.slice(appearanceStart);
    expect(appearanceStart).toBeGreaterThan(-1);
    expect(appearanceSlice.indexOf('<Section title="لون وجه الورق">')).toBeLessThan(
      appearanceSlice.indexOf("{isSuperAdmin && ("),
    );
    expect(appearanceSlice.indexOf('<Section title="نمط وجه الورق">')).toBeLessThan(
      appearanceSlice.indexOf("{isSuperAdmin && ("),
    );

    // Every gated section carries adminOnly or sits under isSuperAdmin
    expect(src).toContain('<Section title="أسلوب الخصوم" adminOnly>');
    expect(src).toContain('<Section title="مظهر الأوراق" adminOnly>');
    expect(src).toContain('<Section title="الرمز الصغير" adminOnly>');
    expect(src).toContain('<Section title="الرمز الكبير" adminOnly>');
    expect(src).toContain('<Section title="تكديس أوراق الخصوم" adminOnly>');
    expect(src).toContain("<FontThemeSection adminOnly />");
    expect(src).toContain('<Section title="للاعبين المتقدمين" adminOnly>');
    expect(src).toContain("<DiagnosticPanel adminOnly />");
    expect(src).toContain('<AdminInlineHeader label="موضع تشغيل الموسيقى" />');
    expect(src).toContain('<AdminInlineHeader label="خيارات المشرف للاهتزاز" />');
    expect(src).toContain('<AdminInlineHeader label="خيارات المشرف للدردشة" />');

    // Keeps direction: ltr contract
    expect(src).toContain('direction: "ltr"');
  });

  it("removes /dev/theme-lab and hides MaintenanceGate admin button on web", () => {
    expect(existsSync(path.join(root, "app/dev/theme-lab.tsx"))).toBe(false);
    expect(existsSync(path.join(root, "app/dev"))).toBe(false);

    const maintenanceSrc = read("components/tarneeb/maintenance-gate.tsx");
    expect(maintenanceSrc).toMatch(/Platform\.OS !== "web" \? \(\s*<TouchableOpacity[\s\S]*?دخول المشرف/);
  });

  it("exposes role flags from PlayerAccountLiveProvider, enforces locks in RemoteDefaultsBridge, and documents live enforcement in admin-web", () => {
    const liveSrc = read("lib/tarneeb/player-account-live.tsx");
    expect(liveSrc).toContain("userRole: UserRole | null;");
    expect(liveSrc).toContain("isSuperAdmin: boolean;");
    expect(liveSrc).toContain("roleResolved: boolean;");

    const bridgeSrc = read("lib/tarneeb/remote-defaults-bridge.tsx");
    expect(bridgeSrc).toContain("applyAdminLockedSettings");
    expect(bridgeSrc).toContain("game.hydrated");
    expect(bridgeSrc).toContain("playerLive.roleResolved");
    expect(bridgeSrc).toContain("playerLive.isSuperAdmin");

    const gameConfigTabSrc = read("admin-web/src/tabs/GameConfigTab.tsx");
    const uiBrandingTabSrc = read("admin-web/src/tabs/UiBrandingTab.tsx");
    const audioMediaTabSrc = read("admin-web/src/tabs/AudioMediaTab.tsx");
    expect(gameConfigTabSrc).toContain("الخيارات الـ14 المخفية عن اللاعبين العاديين");
    expect(gameConfigTabSrc).toContain('scopeBadge="live"');
    expect(uiBrandingTabSrc).toContain('scopeBadge="live"');
    expect(audioMediaTabSrc).toContain('scopeBadge="live"');
  });
});
