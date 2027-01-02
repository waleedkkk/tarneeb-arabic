import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../lib/tarneeb/game-context", () => ({
  useOptionalGame: () => null,
}));

vi.mock("../lib/tarneeb/remote-config", () => ({
  useRemoteGameConfig: () => ({ config: DEFAULT_GAME_ADMIN_CONFIG }),
}));

import { resolveAdminTheme } from "../admin-web/src/lib/admin-theme";
import {
  APP_THEME_IDS,
  APP_THEMES,
  buildAppThemePatch,
  getAppTheme,
  resolveAdminUnifiedTablePack,
  resolveAppThemeId,
  resolveEffectiveThemePackId,
} from "../lib/tarneeb/app-themes";
import { DEFAULT_SETTINGS } from "../lib/tarneeb/engine";
import {
  ADMIN_LOCKED_SETTING_KEYS,
  mergeRemoteDefaultsIntoSettings,
} from "../lib/tarneeb/remote-config-store";
import { loadStoredSettings, saveStoredSettings } from "../lib/tarneeb/storage";
import {
  BANNER_TONE_IDS,
  CARD_BACK_IDS,
  DEFAULT_GAME_ADMIN_CONFIG,
  THEME_PACK_IDS,
  canPlayerSwitchAppTheme,
  gameAdminConfigSchema,
  normalizeGameAdminConfig,
  resolveEffectiveAppThemeId,
  resolveHomeCustomAssetsForTheme,
} from "../shared/game-admin-config";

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
    multiRemove: vi.fn(async (keys: string[]) => {
      for (const key of keys) store.delete(key);
    }),
  },
}));

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const STYLE_GRAMMAR_KEYS = [
  "scheme",
  "styleFamily",
  "cardRadius",
  "cardBorderWidth",
  "cardBottomLedgeWidth",
  "cardBorderColor",
  "cardLedgeColor",
  "dailyPuzzleBg",
  "showTopSheen",
  "showInnerRim",
  "showAmbientMotes",
  "showCardCrestFinial",
  "tabBarVariant",
  "tabActivePillBg",
  "tabActiveTint",
  "tabInactiveTint",
  "ctaVariant",
  "logoStageVariant",
  "headerOrnament",
] as const;

beforeEach(() => {
  store.clear();
});

describe("نظام هوية التطبيق (الزمرّد الملكي / الكحلي الملكي / إشراقة)", () => {
  it("يعرّف ثلاث هويات كاملة بالرموز والأسطح وعناصر الكروم وعائلات التصميم", () => {
    expect(APP_THEME_IDS).toEqual(["emerald", "sapphire", "ishraqa"]);
    expect(THEME_PACK_IDS).toContain("ishraqa");
    expect(CARD_BACK_IDS).toContain("ishraqa");
    for (const id of APP_THEME_IDS) {
      const theme = APP_THEMES[id];
      expect(theme.id).toBe(id);
      expect(theme.label.trim().length).toBeGreaterThan(0);
      expect(theme.description.trim().length).toBeGreaterThan(0);
      expect(theme.swatchPrimary).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(theme.swatchSecondary).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(theme.swatchAccent).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(theme.colors.ink).toBeTruthy();
      expect(theme.surfaces.cardSurface).toBeTruthy();
      expect(theme.chrome.tabBarTop).toBeTruthy();
      expect(theme.chrome.modalSheetBg).toBeTruthy();
      expect(Object.keys(theme.style).sort()).toEqual([...STYLE_GRAMMAR_KEYS].sort());
    }
    expect(APP_THEMES.sapphire.colors.ink).not.toBe(APP_THEMES.emerald.colors.ink);
    expect(APP_THEMES.ishraqa.colors.ink).not.toBe(APP_THEMES.emerald.colors.ink);
    expect(APP_THEMES.sapphire.recommendedTablePack).toBe("midnight");
    expect(APP_THEMES.emerald.recommendedTablePack).toBe("classic");
    expect(APP_THEMES.ishraqa.recommendedTablePack).toBe("ishraqa");
    expect(APP_THEMES.emerald.style.styleFamily).toBe("royal");
    expect(APP_THEMES.sapphire.style.styleFamily).toBe("royal");
    expect(APP_THEMES.ishraqa.style.styleFamily).toBe("tactile");
    expect(APP_THEMES.ishraqa.style.scheme).toBe("light");
  });

  it("يحوّل القيم المجهولة بأمان إلى الزمرّد الملكي ويحفظ الكحلي الملكي وإشراقة", () => {
    expect(resolveAppThemeId("sapphire")).toBe("sapphire");
    expect(resolveAppThemeId("emerald")).toBe("emerald");
    expect(resolveAppThemeId("ishraqa")).toBe("ishraqa");
    expect(resolveAppThemeId("unknown")).toBe("emerald");
    expect(resolveAppThemeId(null)).toBe("emerald");
    expect(resolveAppThemeId(undefined)).toBe("emerald");
    expect(getAppTheme("sapphire").id).toBe("sapphire");
    expect(getAppTheme("ishraqa").id).toBe("ishraqa");
    expect(getAppTheme("invalid").id).toBe("emerald");
  });

  it("يزامن طاولة اللعب الافتراضية بذكاء ويحفظ الطاولات المخصصة", () => {
    expect(buildAppThemePatch("sapphire", "classic")).toEqual({
      appTheme: "sapphire",
      themePack: "midnight",
      themePackCustomized: false,
    });
    expect(buildAppThemePatch("emerald", "midnight")).toEqual({
      appTheme: "emerald",
      themePack: "classic",
      themePackCustomized: false,
    });
    expect(buildAppThemePatch("ishraqa", "classic")).toEqual({
      appTheme: "ishraqa",
      themePack: "ishraqa",
      themePackCustomized: false,
    });
    expect(buildAppThemePatch("sapphire", "ishraqa")).toEqual({
      appTheme: "sapphire",
      themePack: "midnight",
      themePackCustomized: false,
    });
    expect(buildAppThemePatch("ishraqa", "cafe")).toEqual({ appTheme: "ishraqa" });
    expect(buildAppThemePatch("sapphire", "cafe")).toEqual({ appTheme: "sapphire" });
    expect(buildAppThemePatch("emerald", "majesty")).toEqual({ appTheme: "emerald" });
    expect(buildAppThemePatch("sapphire", "desert")).toEqual({ appTheme: "sapphire" });
    expect(buildAppThemePatch("emerald", "andalus")).toEqual({ appTheme: "emerald" });
  });

  it("يحقق تباين WCAG AA (>= 4.5:1) لكل أزواج النصوص الأساسية في إشراقة", () => {
    const c = APP_THEMES.ishraqa.colors;
    const ch = APP_THEMES.ishraqa.chrome;
    const st = APP_THEMES.ishraqa.style;
    const pairs: [string, string, string][] = [
      ["cream on ink", c.cream, c.ink],
      ["cream on deepGreen", c.cream, c.deepGreen],
      ["cream on moss", c.cream, c.moss],
      ["parchment on moss", c.parchment, c.moss],
      ["mint on ink", c.mint, c.ink],
      ["mintPale on ink", c.mintPale, c.ink],
      ["gold on ink", c.gold, c.ink],
      ["goldPale on ink", c.goldPale, c.ink],
      ["night on gold", c.night, c.gold],
      ["tabInactiveTint on tabBarTop", st.tabInactiveTint, ch.tabBarTop],
      ["tabActiveTint on tabActivePillBg", st.tabActiveTint, st.tabActivePillBg],
    ];
    for (const [label, fg, bg] of pairs) {
      expect(contrastRatio(fg, bg), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("يحقق تباين WCAG AA (>= 4.5:1) لكل أزواج النصوص الأساسية في الكحلي الملكي", () => {
    const c = APP_THEMES.sapphire.colors;
    const pairs: [string, string, string][] = [
      ["cream on ink", c.cream, c.ink],
      ["goldPale on ink", c.goldPale, c.ink],
      ["mint on ink", c.mint, c.ink],
      ["mintPale on ink", c.mintPale, c.ink],
      ["gold on ink", c.gold, c.ink],
      ["night on gold", c.night, c.gold],
      ["cream on deepGreen", c.cream, c.deepGreen],
    ];
    for (const [label, fg, bg] of pairs) {
      expect(contrastRatio(fg, bg), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("يشحن صور الكحلي الملكي ضمن الميزانية الخفيفة (< 120 KB)", () => {
    for (const rel of [
      "assets/images/home-majlis-bg-sapphire.jpg",
      "assets/images/tarneeb-home-logo-sapphire.png",
    ]) {
      const abs = join(root, rel);
      expect(existsSync(abs), rel).toBe(true);
      const size = statSync(abs).size;
      expect(size, rel).toBeGreaterThan(1024);
      expect(size, rel).toBeLessThan(120 * 1024);
    }
  });

  it("يحفظ appTheme في التخزين المحلي ويعود بأمان للزمردي عند القيم التالفة", async () => {
    await saveStoredSettings({ ...DEFAULT_SETTINGS, appTheme: "sapphire" });
    const loaded = await loadStoredSettings();
    expect(loaded?.appTheme).toBe("sapphire");

    store.set("tarneeb.settings.v1", JSON.stringify({ appTheme: "ruby" }));
    const fallback = await loadStoredSettings();
    expect(fallback?.appTheme).toBe("emerald");
  });

  it("يدعم appTheme كإعداد افتراضي من الإدارة دون قفله عن اللاعبين", () => {
    expect(DEFAULT_SETTINGS.appTheme).toBe("emerald");
    expect(DEFAULT_GAME_ADMIN_CONFIG.defaults.appTheme).toBe("emerald");
    expect(gameAdminConfigSchema.safeParse(DEFAULT_GAME_ADMIN_CONFIG).success).toBe(true);

    const normalized = normalizeGameAdminConfig({ defaults: { appTheme: "sapphire" } });
    expect(normalized.defaults.appTheme).toBe("sapphire");
    expect(gameAdminConfigSchema.safeParse(normalized).success).toBe(true);

    const invalid = normalizeGameAdminConfig({ defaults: { appTheme: "purple" } });
    expect(invalid.defaults.appTheme).toBe("emerald");

    const firstRun = mergeRemoteDefaultsIntoSettings(
      DEFAULT_SETTINGS,
      { ...DEFAULT_GAME_ADMIN_CONFIG.defaults, appTheme: "sapphire" },
      false,
    );
    expect(firstRun.appTheme).toBe("sapphire");

    const existing = mergeRemoteDefaultsIntoSettings(
      { ...DEFAULT_SETTINGS, appTheme: "emerald" },
      { ...DEFAULT_GAME_ADMIN_CONFIG.defaults, appTheme: "sapphire" },
      true,
    );
    expect(existing.appTheme).toBe("emerald");

    expect(ADMIN_LOCKED_SETTING_KEYS).toHaveLength(14);
    expect(ADMIN_LOCKED_SETTING_KEYS).not.toContain("appTheme");
  });

  it("يربط المبدّل التفاعلي في الإعدادات والشريط السفلي والغلاف ولوحة الإدارة", () => {
    const settingsSrc = read("app/(tabs)/settings.tsx");
    expect(settingsSrc).toContain('title="هوية التطبيق"');
    expect(settingsSrc).toContain("buildAppThemePatch");
    expect(settingsSrc).toContain("APP_THEME_IDS");

    expect(read("components/ui/royal-tab-bar.tsx")).toContain("useAppTheme");
    expect(read("components/ui/royal-screen-shell.tsx")).toContain("useAppTheme");
    expect(read("components/ui/section-card.tsx")).toContain("useAppTheme");
    expect(read("components/tarneeb/home-majlis-stage.tsx")).toContain("useAppTheme");
    expect(read("app/_layout.tsx")).toContain("AppThemeBridge");
    expect(read("admin-web/src/tabs/GameConfigTab.tsx")).toContain("هوية التطبيق الافتراضية");
  });

  it("يدعم سياسة فرض الهوية وتقييد الهويات المتاحة وترقية إشراقة تلقائيًا بدون مساس بالافتراضي", () => {
    expect(DEFAULT_GAME_ADMIN_CONFIG.defaults.appTheme).toBe("emerald");
    expect(DEFAULT_GAME_ADMIN_CONFIG.ui.appThemePolicy).toEqual({
      allowPlayerSwitch: true,
      enabledThemes: ["emerald", "sapphire", "ishraqa"],
    });
    expect(DEFAULT_GAME_ADMIN_CONFIG.ui.home.themeAssets.ishraqa).toEqual({
      customLogoUrl: null,
      customBackdropUrl: null,
    });
    expect(canPlayerSwitchAppTheme({ allowPlayerSwitch: true, enabledThemes: ["emerald", "sapphire"] })).toBe(true);
    expect(canPlayerSwitchAppTheme({ allowPlayerSwitch: false, enabledThemes: ["emerald", "sapphire"] })).toBe(false);
    expect(canPlayerSwitchAppTheme({ allowPlayerSwitch: true, enabledThemes: ["sapphire"] })).toBe(false);

    expect(
      resolveEffectiveAppThemeId("sapphire", "emerald", {
        allowPlayerSwitch: false,
        enabledThemes: ["emerald", "sapphire"],
      }),
    ).toBe("emerald");
    expect(
      resolveEffectiveAppThemeId("emerald", "emerald", {
        allowPlayerSwitch: true,
        enabledThemes: ["sapphire"],
      }),
    ).toBe("sapphire");
    expect(
      resolveEffectiveAppThemeId("sapphire", "emerald", {
        allowPlayerSwitch: true,
        enabledThemes: ["emerald", "sapphire"],
      }),
    ).toBe("sapphire");
    expect(
      resolveEffectiveAppThemeId("ishraqa", "sapphire", {
        allowPlayerSwitch: true,
        enabledThemes: ["emerald", "sapphire", "ishraqa"],
      }),
    ).toBe("ishraqa");

    // ترقية تلقائية مرة واحدة لإعدادات ما قبل «إشراقة» مع إبقاء الافتراضي كما هو.
    const legacyPayload = normalizeGameAdminConfig({
      defaults: { appTheme: "sapphire" },
      ui: {
        home: { themeAssets: { emerald: {}, sapphire: {} } },
        appThemePolicy: { allowPlayerSwitch: true, enabledThemes: ["emerald", "sapphire"] },
      },
    });
    expect(legacyPayload.defaults.appTheme).toBe("sapphire");
    expect(legacyPayload.ui.appThemePolicy.enabledThemes).toEqual(["emerald", "sapphire", "ishraqa"]);

    // احترام قرار المشرف عند تعطيل «إشراقة» صراحةً (وجود خانة ishraqa في themeAssets).
    const explicitOptOut = normalizeGameAdminConfig({
      defaults: { appTheme: "sapphire" },
      ui: {
        home: { themeAssets: { emerald: {}, sapphire: {}, ishraqa: {} } },
        appThemePolicy: { allowPlayerSwitch: true, enabledThemes: ["emerald", "sapphire"] },
      },
    });
    expect(explicitOptOut.ui.appThemePolicy.enabledThemes).toEqual(["emerald", "sapphire"]);

    // عدم إضافة «إشراقة» عند تقييد الهويات أو إيقاف التبديل للمشتركين.
    const legacySingle = normalizeGameAdminConfig({
      ui: {
        home: { themeAssets: { emerald: {}, sapphire: {} } },
        appThemePolicy: { allowPlayerSwitch: true, enabledThemes: ["sapphire"] },
      },
    });
    expect(legacySingle.ui.appThemePolicy.enabledThemes).toEqual(["sapphire"]);

    const legacyLocked = normalizeGameAdminConfig({
      ui: {
        home: { themeAssets: { emerald: {}, sapphire: {} } },
        appThemePolicy: { allowPlayerSwitch: false, enabledThemes: ["emerald", "sapphire"] },
      },
    });
    expect(legacyLocked.ui.appThemePolicy.enabledThemes).toEqual(["emerald", "sapphire"]);

    const normalized = normalizeGameAdminConfig({
      ui: {
        appThemePolicy: {
          allowPlayerSwitch: false,
          enabledThemes: ["sapphire", "sapphire", "invalid"],
        },
      },
    });
    expect(normalized.ui.appThemePolicy).toEqual({
      allowPlayerSwitch: false,
      enabledThemes: ["sapphire"],
    });
    const fallbackEmpty = normalizeGameAdminConfig({
      ui: { appThemePolicy: { allowPlayerSwitch: true, enabledThemes: [] } },
    });
    expect(fallbackEmpty.ui.appThemePolicy.enabledThemes).toEqual(["emerald", "sapphire", "ishraqa"]);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        ui: {
          ...DEFAULT_GAME_ADMIN_CONFIG.ui,
          appThemePolicy: { allowPlayerSwitch: true, enabledThemes: [] },
        },
      }).success,
    ).toBe(false);
  });

  it("يدعم تخصيص الشعار والخلفية لكل هوية مستقلة مع أمان الروابط وتنظيف الحذف", () => {
    const resolved = resolveHomeCustomAssetsForTheme(
      {
        customLogoUrl: "https://cdn.example/general-logo.png",
        customBackdropUrl: "https://cdn.example/general-bg.jpg",
        themeAssets: {
          emerald: { customLogoUrl: null, customBackdropUrl: null },
          sapphire: {
            customLogoUrl: "/api/media/12",
            customBackdropUrl: null,
          },
        },
      },
      "sapphire",
    );
    expect(resolved).toEqual({
      logoUrl: "/api/media/12",
      backdropUrl: "https://cdn.example/general-bg.jpg",
    });

    const emeraldResolved = resolveHomeCustomAssetsForTheme(
      {
        customLogoUrl: null,
        customBackdropUrl: null,
        themeAssets: {
          emerald: { customLogoUrl: null, customBackdropUrl: null },
          sapphire: { customLogoUrl: "/api/media/12", customBackdropUrl: "/api/media/13" },
        },
      },
      "emerald",
    );
    expect(emeraldResolved).toEqual({ logoUrl: null, backdropUrl: null });

    const unsafe = normalizeGameAdminConfig({
      ui: {
        home: {
          themeAssets: {
            sapphire: {
              customLogoUrl: "javascript:alert(1)",
              customBackdropUrl: "http://insecure.example/bg.jpg",
            },
            ishraqa: {
              customLogoUrl: "javascript:alert(2)",
              customBackdropUrl: "http://insecure.example/ishraqa.jpg",
            },
          },
        },
      },
    });
    expect(unsafe.ui.home.themeAssets.sapphire).toEqual({
      customLogoUrl: null,
      customBackdropUrl: null,
    });
    expect(unsafe.ui.home.themeAssets.ishraqa).toEqual({
      customLogoUrl: null,
      customBackdropUrl: null,
    });
    expect(read("server/admin-db.ts")).toContain("cfg.ui.home.themeAssets[themeId]");
    expect(read("app/(tabs)/index.tsx")).toContain("resolveHomeCustomAssetsForTheme");
  });

  it("يدعم نبرتي theme وsapphire ونبرة ishraqa في الإعلان العام والبطاقة الترويجية", () => {
    expect(BANNER_TONE_IDS).toEqual(["gold", "theme", "emerald", "sapphire", "ishraqa", "warning"]);
    for (const tone of ["theme", "sapphire", "ishraqa"] as const) {
      const cfg = normalizeGameAdminConfig({
        announcement: { tone },
        ui: { home: { promoCard: { tone } } },
      });
      expect(cfg.announcement.tone).toBe(tone);
      expect(cfg.ui.home.promoCard.tone).toBe(tone);
      expect(gameAdminConfigSchema.safeParse(cfg).success).toBe(true);
    }
    expect(read("components/tarneeb/announcement-banner.tsx")).toContain('case "theme":');
    expect(read("components/tarneeb/announcement-banner.tsx")).toContain('case "sapphire":');
    expect(read("app/(tabs)/index.tsx")).toContain("styles.promoCardSapphire");
    expect(read("admin-web/src/tabs/GameConfigTab.tsx")).toContain("بلون الهوية (تلقائي)");
    expect(read("admin-web/src/tabs/UiBrandingTab.tsx")).toContain("بلون الهوية (تلقائي)");
  });

  it("يهيّئ شاشة التحميل الباردة ومظهر لوحة الإدارة للكحلي الملكي دون وميض زمردي", () => {
    const htmlSrc = read("app/+html.tsx");
    expect(htmlSrc).toContain('html[data-app-theme="sapphire"]');
    expect(htmlSrc).toContain("tarneeb.app_theme.v1");
    expect(read("lib/tarneeb/remote-config.tsx")).toContain("defaultAppTheme: config.defaults.appTheme");

    expect(resolveAdminTheme("sapphire")).toBe("sapphire");
    expect(resolveAdminTheme("emerald")).toBe("emerald");
    expect(resolveAdminTheme("ishraqa")).toBe("ishraqa");
    expect(resolveAdminTheme("unknown")).toBe("emerald");
    expect(resolveAdminTheme(null)).toBe("emerald");

    const adminCss = read("admin-web/src/styles/admin.css");
    expect(adminCss).toContain('[data-admin-theme="sapphire"]');
    expect(adminCss).toContain('[data-admin-theme="ishraqa"]');
    expect(adminCss).toContain(".adm-preview-box--ishraqa");
    expect(adminCss).toContain('[data-admin-theme="ishraqa"] .adm-toast-error');
    expect(adminCss).toContain('[data-admin-theme="ishraqa"] .adm-btn-danger-solid');
    expect(adminCss).toContain('[data-admin-theme="ishraqa"] .adm-card-selected');
    expect(adminCss.indexOf('[data-admin-theme="ishraqa"] .adm-chip-danger')).toBeGreaterThan(
      adminCss.indexOf('[data-admin-theme="ishraqa"] .adm-chip,'),
    );
    expect(adminCss.indexOf('[data-admin-theme="ishraqa"] .adm-mini-tile-gold')).toBeGreaterThan(
      adminCss.indexOf('[data-admin-theme="ishraqa"] .adm-mini-tile,'),
    );
    expect(adminCss.indexOf('[data-admin-theme="ishraqa"] .adm-img-lib-item-active')).toBeGreaterThan(
      adminCss.indexOf('[data-admin-theme="ishraqa"] .adm-img-lib-item {'),
    );
    expect(adminCss).toContain(".adm-theme-link-row");
    expect(read("admin-web/src/components/TopBar.tsx")).not.toContain("adm-theme-btn");
    expect(read("admin-web/src/components/Icons.tsx")).not.toContain('case "palette"');
    expect(read("admin-web/src/App.tsx")).toContain("getPublicConfig");
    expect(read("admin-web/src/tabs/UiBrandingTab.tsx")).toContain("adm-preview-box--");
    expect(read("admin-web/src/tabs/UiBrandingTab.tsx")).toContain("هوية التطبيق والتحكم بالثيم");
    expect(read("admin-web/src/tabs/UiBrandingTab.tsx")).toContain("هوية التطبيق الافتراضية");
    expect(read("admin-web/src/tabs/UiBrandingTab.tsx")).toContain("تخصيص صور مستقلة لكل هوية");
    expect(read("admin-web/src/tabs/UiBrandingTab.tsx")).toContain('{ value: "ishraqa", label: "إشراقة" }');

    const adminBuildSrc = read("scripts/build-admin-web.mjs");
    expect(adminBuildSrc).toContain("tarneeb.admin_ui_theme_resolved.v1");
    expect(adminBuildSrc).toContain('ishraqa:"#F7F1E4"');
    expect(adminBuildSrc).toContain('html[data-admin-theme="ishraqa"]');
    expect(adminBuildSrc).toContain('html[data-admin-theme="ishraqa"] .adm-boot-ring');
    expect(adminBuildSrc).toContain(".adm-boot-label{font-size:14px;font-weight:700;color:#F5D889}");
    expect(adminBuildSrc).toContain('html[data-admin-theme="ishraqa"] .adm-boot-label{color:#3B3028}');
    expect(adminBuildSrc).toContain('<div class="adm-boot-label">');
    expect(adminBuildSrc).not.toContain('style="font-size:14px;font-weight:700;color:#F5D889"');

    const gameConfigSrc = read("admin-web/src/tabs/GameConfigTab.tsx");
    const uiBrandingSrc = read("admin-web/src/tabs/UiBrandingTab.tsx");
    expect(gameConfigSrc).not.toMatch(/appTheme\s*===\s*"sapphire"\s*\?/);
    expect(uiBrandingSrc).not.toMatch(/appTheme\s*===\s*"sapphire"\s*\?/);
    expect(uiBrandingSrc).toContain('{ value: "ishraqa", label: "إشراقة المشمسة" }');
    expect(gameConfigSrc).toContain('{ value: "ishraqa", label: "إشراقة" }');
    expect(uiBrandingSrc).toContain('themePack !== "ishraqa"');
  });

  it("يدعم defaults.themePack: ishraqa في مخطط التحقق والتطبيع", () => {
    const normalized = normalizeGameAdminConfig({ defaults: { themePack: "ishraqa" } });
    expect(normalized.defaults.themePack).toBe("ishraqa");
    expect(gameAdminConfigSchema.safeParse(normalized).success).toBe(true);
    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        defaults: { ...DEFAULT_GAME_ADMIN_CONFIG.defaults, themePack: "ishraqa" },
      }).success,
    ).toBe(true);
  });

  it("يهيّئ شاشة التحميل الباردة ومحمّلات الصور لهوية إشراقة بلا وميض وبلا backticks في سكربت الإقلاع", () => {
    const htmlSrc = read("app/+html.tsx");
    expect(htmlSrc).toContain('ishraqa:"#F7F1E4"');
    expect(htmlSrc).toContain('enabled=["emerald","sapphire","ishraqa"]');
    expect(htmlSrc).toContain('html[data-app-theme="ishraqa"]');
    expect(htmlSrc).toContain('html[data-app-theme="ishraqa"] #boot-loader .boot-suit:nth-child(odd) *{fill:#3B3028}');
    expect(htmlSrc).toContain('html[data-app-theme="ishraqa"] #boot-loader .boot-suit:nth-child(even) *{fill:#B94A35}');
    expect(htmlSrc).toMatch(
      /@media \(forced-colors:active\)\{[\s\S]*html\[data-app-theme="ishraqa"\] #boot-loader progress\.boot-spinner:indeterminate\{[^}]*--spinner-color:CanvasText;--track-color:Canvas/,
    );
    expect(htmlSrc).toContain('APP_COLORS.ink');

    const headScriptMatch = htmlSrc.match(
      /<script src="\/api\/boot-theme\.js"(?:\s+async)? \/>\s*<script\s+dangerouslySetInnerHTML=\{\{\s*__html:\s*'([\s\S]*?)',\s*\}\}\s*\/>/,
    );
    expect(headScriptMatch, "head boot script must remain a single-quoted string").toBeTruthy();
    expect(headScriptMatch?.[1]).not.toContain("`");

    const uiArtSrc = read("lib/tarneeb/ui-art.ts");
    expect(uiArtSrc).toContain('require("../../assets/images/home-majlis-bg-ishraqa.jpg")');
    expect(uiArtSrc).toContain('require("../../assets/images/tarneeb-home-logo-ishraqa.png")');
  });

  it("يتبع اللاعبون الذين لم يختاروا هوية يدويًا الافتراضي الإداري حيًا، ويُصلح متغيرات admin.css ووضوح الأزرار", async () => {
    store.set("tarneeb.settings.v1", JSON.stringify({ targetScore: 31, soundEnabled: true }));
    expect((await loadStoredSettings())?.appThemeCustomized).toBe(false);

    store.set("tarneeb.settings.v1", JSON.stringify({ targetScore: 31, appTheme: "emerald" }));
    expect((await loadStoredSettings())?.appThemeCustomized).toBe(false);

    store.set("tarneeb.settings.v1", JSON.stringify({ targetScore: 31, appTheme: "sapphire" }));
    expect((await loadStoredSettings())?.appThemeCustomized).toBe(true);

    store.set(
      "tarneeb.settings.v1",
      JSON.stringify({ targetScore: 31, appTheme: "emerald", appThemeCustomized: true }),
    );
    expect((await loadStoredSettings())?.appThemeCustomized).toBe(true);

    const appThemesSrc = read("lib/tarneeb/app-themes.ts");
    expect(appThemesSrc).toContain("game?.settings.appThemeCustomized ? game.settings.appTheme : null");

    const gameCtxSrc = read("lib/tarneeb/game-context.tsx");
    expect(gameCtxSrc).toContain("shouldPersistSettingsRef");

    const adminCss = read("admin-web/src/styles/admin.css");
    expect(adminCss).toContain("--bg-glow: #114435;");
    expect(adminCss).toContain("--bg-deep: #061813;");
    expect(adminCss).toContain("--drawer-top: #104233;");
    expect(adminCss).not.toContain("--bg-glow: var(--bg-glow);");
    expect(adminCss).not.toContain("--bg-deep: var(--bg-deep);");
    expect(adminCss).not.toContain("--drawer-top: var(--drawer-top);");

    const gameConfigTab = read("admin-web/src/tabs/GameConfigTab.tsx");
    expect(gameConfigTab).not.toContain("فرض هذه الهوية على جميع لاعبي اللعبة");
    expect(gameConfigTab).toContain("adm-theme-link-row");
    expect(gameConfigTab).toContain("تعديل من تبويب «الواجهات والمظهر»");
    expect(read("admin-web/src/tabs/UiBrandingTab.tsx")).toContain("المكان الوحيد لاختيار هوية التطبيق");
  });

  it("يزامن طاولة اللعب الافتراضية تلقائيًا مع هوية التطبيق ويحترم اختيار اللاعب المخصّص", async () => {
    expect(resolveEffectiveThemePackId("classic", false, "ishraqa")).toBe("ishraqa");
    expect(resolveEffectiveThemePackId("midnight", undefined, "ishraqa")).toBe("ishraqa");
    expect(resolveEffectiveThemePackId("ishraqa", false, "emerald")).toBe("classic");
    expect(resolveEffectiveThemePackId("ishraqa", false, "sapphire")).toBe("midnight");
    expect(resolveEffectiveThemePackId("classic", true, "ishraqa")).toBe("classic");
    expect(resolveEffectiveThemePackId("cafe", false, "ishraqa")).toBe("cafe");
    expect(resolveEffectiveThemePackId("majesty", undefined, "ishraqa")).toBe("majesty");

    store.set("tarneeb.settings.v1", JSON.stringify({ targetScore: 31, themePack: "classic" }));
    expect((await loadStoredSettings())?.themePackCustomized).toBe(false);

    store.set("tarneeb.settings.v1", JSON.stringify({ targetScore: 31, themePack: "cafe" }));
    expect((await loadStoredSettings())?.themePackCustomized).toBe(true);

    store.set(
      "tarneeb.settings.v1",
      JSON.stringify({ targetScore: 31, themePack: "classic", themePackCustomized: true }),
    );
    expect((await loadStoredSettings())?.themePackCustomized).toBe(true);

    expect(read("admin-web/src/App.tsx")).toContain("onChangeDefaultAppTheme");
  });

  it("يطبّق طاولة وظهر الورق الافتراضيين من الإدارة على جميع الثيمات دون سلب حرية اللاعب", () => {
    const baseNormalized = normalizeGameAdminConfig({});
    expect(baseNormalized.defaults.unifyTablePackAcrossThemes).toBe(false);
    expect(baseNormalized.defaults.cardBackOverride).toBe("auto");

    const customNormalized = normalizeGameAdminConfig({
      defaults: {
        appTheme: "emerald",
        themePack: "ishraqa",
        unifyTablePackAcrossThemes: true,
        cardBackOverride: "ishraqa",
      },
    });
    expect(customNormalized.defaults.unifyTablePackAcrossThemes).toBe(true);
    expect(customNormalized.defaults.cardBackOverride).toBe("ishraqa");

    const invalidBackNormalized = normalizeGameAdminConfig({
      defaults: { cardBackOverride: "arabesque" },
    });
    expect(invalidBackNormalized.defaults.cardBackOverride).toBe("auto");

    expect(
      gameAdminConfigSchema.safeParse({
        ...DEFAULT_GAME_ADMIN_CONFIG,
        defaults: {
          ...DEFAULT_GAME_ADMIN_CONFIG.defaults,
          unifyTablePackAcrossThemes: true,
          cardBackOverride: "ishraqa",
        },
      }).success,
    ).toBe(true);

    // Non-unified recommended pairing returns null
    expect(
      resolveAdminUnifiedTablePack({
        appTheme: "emerald",
        themePack: "classic",
        unifyTablePackAcrossThemes: false,
      }),
    ).toBeNull();

    // Cross-theme or explicitly unified admin default returns the table pack
    expect(
      resolveAdminUnifiedTablePack({
        appTheme: "emerald",
        themePack: "ishraqa",
        unifyTablePackAcrossThemes: false,
      }),
    ).toBe("ishraqa");
    expect(
      resolveAdminUnifiedTablePack({
        appTheme: "ishraqa",
        themePack: "ishraqa",
        unifyTablePackAcrossThemes: true,
      }),
    ).toBe("ishraqa");

    // Effective pack respects admin unified pack across all themes when player hasn't customized
    expect(resolveEffectiveThemePackId("classic", false, "emerald", "ishraqa")).toBe("ishraqa");
    expect(resolveEffectiveThemePackId("midnight", false, "sapphire", "ishraqa")).toBe("ishraqa");
    expect(resolveEffectiveThemePackId("classic", undefined, "ishraqa", "ishraqa")).toBe("ishraqa");
    // Player custom table choice always wins
    expect(resolveEffectiveThemePackId("cafe", true, "emerald", "ishraqa")).toBe("cafe");
    expect(resolveEffectiveThemePackId("classic", true, "ishraqa", "ishraqa")).toBe("classic");

    // Switching app theme keeps the admin unified pack instead of swapping it out
    expect(buildAppThemePatch("sapphire", "ishraqa", "ishraqa")).toEqual({ appTheme: "sapphire" });
    expect(buildAppThemePatch("emerald", "ishraqa", "ishraqa")).toEqual({ appTheme: "emerald" });

    const uiBrandingTab = read("admin-web/src/tabs/UiBrandingTab.tsx");
    expect(uiBrandingTab).toContain("تطبيق الطاولة المختارة على جميع الثيمات");
    expect(uiBrandingTab).toContain("ظهر الورق الافتراضي");
  });
});
