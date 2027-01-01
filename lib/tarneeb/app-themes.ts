import {
  APP_THEME_IDS,
  canPlayerSwitchAppTheme,
  resolveEffectiveAppThemeId,
} from "../../shared/game-admin-runtime";
import { useOptionalGame } from "./game-context";
import { useRemoteGameConfig } from "./remote-config";
import {
  TAB_BAR_ACTIVE_TINT,
  TAB_BAR_INACTIVE_TINT,
  TAB_BAR_SURFACE_BOTTOM,
  TAB_BAR_SURFACE_TOP,
} from "./tab-bar";
import { APP_COLORS, APP_SURFACES } from "./theme-tokens";
import type { ThemePackId } from "./themes";
import type { AppThemeId, GameSettings } from "./types";

export { APP_THEME_IDS, canPlayerSwitchAppTheme, resolveEffectiveAppThemeId };
export type { AppThemeId };

export const APP_THEME_WEB_CACHE_KEY = "tarneeb.app_theme.v1";
export const APP_THEME_CUSTOMIZED_WEB_CACHE_KEY = "tarneeb.app_theme_customized.v1";

export interface AppThemeColors {
  gold: string;
  goldDeep: string;
  goldPale: string;
  goldBright: string;
  cream: string;
  parchment: string;
  ink: string;
  pine: string;
  moss: string;
  deepGreen: string;
  cardTable: string;
  mint: string;
  mintPale: string;
  slate: string;
  night: string;
  danger: string;
  dangerSoft: string;
  info: string;
}

export interface AppThemeSurfaces {
  screenVeil: string;
  headerSurface: string;
  cardSurface: string;
  cardSurfaceElevated: string;
  cardSurfaceSubtle: string;
  cardBorder: string;
  cardBorderStrong: string;
  cardInnerRim: string;
  cardTopSheen: string;
  cardShadow: string;
  segmentedTrack: string;
  pillSurface: string;
  pillBorder: string;
  accentSoft: string;
  accentBorder: string;
  divider: string;
}

export interface AppThemeChrome {
  tabBarTop: string;
  tabBarBottom: string;
  desktopBackdrop: string;
  finialFill: string;
  homeCardBg: string;
  homeCardSolvedBg: string;
  homeCampaignBg: string;
  homeUtilityBg: string;
  homeRankBg: string;
  modalBackdrop: string;
  modalSheetBg: string;
  disabledCardOverlay: string;
  homeContrastVeil: string;
  hudPodBg: string;
  hudPillBg: string;
  hudStrongBg: string;
  barTrackBg: string;
  quickBtnBg: string;
  switchTrackOff: string;
  memberActiveBorder: string;
}

export interface AppThemeStyleGrammar {
  scheme: "dark" | "light";
  styleFamily: "royal" | "tactile";
  cardRadius: number;
  cardBorderWidth: number;
  cardBottomLedgeWidth: number;
  cardBorderColor: string;
  cardLedgeColor: string;
  dailyPuzzleBg: string;
  showTopSheen: boolean;
  showInnerRim: boolean;
  showAmbientMotes: boolean;
  showCardCrestFinial: boolean;
  tabBarVariant: "docked" | "floating-capsule";
  tabActivePillBg: string;
  tabActiveTint: string;
  tabInactiveTint: string;
  ctaVariant: "royal-metallic" | "tactile-press";
  logoStageVariant: "royal-halo" | "tactile-cards";
  headerOrnament: "royal-diamond" | "tactile-pill";
}

export interface AppThemeDefinition {
  id: AppThemeId;
  label: string;
  shortLabel: string;
  description: string;
  swatchPrimary: string;
  swatchSecondary: string;
  swatchAccent: string;
  recommendedTablePack: "classic" | "midnight" | "ishraqa";
  colors: AppThemeColors;
  surfaces: AppThemeSurfaces;
  chrome: AppThemeChrome;
  style: AppThemeStyleGrammar;
}

export const APP_THEMES: Record<AppThemeId, AppThemeDefinition> = {
  emerald: {
    id: "emerald",
    label: "الزمرّد الملكي",
    shortLabel: "زمردي",
    description: "الأخضر الزمردي الكلاسيكي مع الذهب العتيق",
    swatchPrimary: APP_COLORS.ink,
    swatchSecondary: APP_COLORS.pine,
    swatchAccent: APP_COLORS.gold,
    recommendedTablePack: "classic",
    colors: { ...APP_COLORS },
    surfaces: { ...APP_SURFACES },
    chrome: {
      tabBarTop: TAB_BAR_SURFACE_TOP,
      tabBarBottom: TAB_BAR_SURFACE_BOTTOM,
      desktopBackdrop: "#061611",
      finialFill: "#0B3326",
      homeCardBg: "rgba(9, 44, 33, 0.84)",
      homeCardSolvedBg: "rgba(10, 60, 44, 0.86)",
      homeCampaignBg: "rgba(18, 56, 40, 0.88)",
      homeUtilityBg: "rgba(9, 44, 33, 0.8)",
      homeRankBg: "rgba(11, 46, 35, 0.84)",
      modalBackdrop: "rgba(3, 16, 11, 0.78)",
      modalSheetBg: "#0C3126",
      disabledCardOverlay: "rgba(12, 30, 23, 0.44)",
      homeContrastVeil: "rgba(4, 18, 13, 0.18)",
      hudPodBg: "rgba(14, 59, 46, 0.72)",
      hudPillBg: "rgba(9, 34, 27, 0.86)",
      hudStrongBg: "rgba(9, 34, 27, 0.94)",
      barTrackBg: "rgba(6, 27, 21, 0.72)",
      quickBtnBg: "rgba(9, 34, 27, 0.44)",
      switchTrackOff: "#2A4D3F",
      memberActiveBorder: "rgba(74, 222, 128, 0.42)",
    },
    style: {
      scheme: "dark",
      styleFamily: "royal",
      cardRadius: 20,
      cardBorderWidth: 1,
      cardBottomLedgeWidth: 1,
      cardBorderColor: APP_SURFACES.cardBorder,
      cardLedgeColor: APP_SURFACES.cardBorder,
      dailyPuzzleBg: "rgba(9, 44, 33, 0.84)",
      showTopSheen: true,
      showInnerRim: true,
      showAmbientMotes: true,
      showCardCrestFinial: true,
      tabBarVariant: "docked",
      tabActivePillBg: "transparent",
      tabActiveTint: TAB_BAR_ACTIVE_TINT,
      tabInactiveTint: TAB_BAR_INACTIVE_TINT,
      ctaVariant: "royal-metallic",
      logoStageVariant: "royal-halo",
      headerOrnament: "royal-diamond",
    },
  },
  sapphire: {
    id: "sapphire",
    label: "الكحلي الملكي",
    shortLabel: "كحلي ملكي",
    description: "الكحلي الياقوتي العميق مع الذهب الملكي",
    swatchPrimary: "#0B1B34",
    swatchSecondary: "#163563",
    swatchAccent: APP_COLORS.gold,
    recommendedTablePack: "midnight",
    colors: {
      ...APP_COLORS,
      ink: "#0B1B34",
      pine: "#163563",
      moss: "#122645",
      deepGreen: "#061020",
      cardTable: "#122B54",
      mint: "#B6CCE4",
      mintPale: "#DCE8F7",
      slate: "#4B5D73",
      night: "#101827",
    },
    surfaces: {
      ...APP_SURFACES,
      screenVeil: "rgba(6, 16, 32, 0.56)",
      headerSurface: "rgba(8, 21, 42, 0.80)",
      cardSurface: "rgba(11, 27, 52, 0.84)",
      cardSurfaceElevated: "rgba(16, 37, 70, 0.90)",
      cardSurfaceSubtle: "rgba(8, 21, 42, 0.60)",
      cardShadow: "#020812",
      segmentedTrack: "rgba(6, 16, 32, 0.74)",
    },
    chrome: {
      tabBarTop: "#0B1D39",
      tabBarBottom: "#050E1D",
      desktopBackdrop: "#030A16",
      finialFill: "#0C2142",
      homeCardBg: "rgba(11, 27, 52, 0.84)",
      homeCardSolvedBg: "rgba(14, 42, 74, 0.86)",
      homeCampaignBg: "rgba(16, 38, 74, 0.88)",
      homeUtilityBg: "rgba(10, 24, 47, 0.82)",
      homeRankBg: "rgba(14, 33, 64, 0.86)",
      modalBackdrop: "rgba(3, 9, 20, 0.82)",
      modalSheetBg: "#0D203E",
      disabledCardOverlay: "rgba(10, 24, 48, 0.46)",
      homeContrastVeil: "rgba(4, 10, 22, 0.22)",
      hudPodBg: "rgba(16, 37, 70, 0.74)",
      hudPillBg: "rgba(8, 21, 42, 0.88)",
      hudStrongBg: "rgba(8, 21, 42, 0.95)",
      barTrackBg: "rgba(5, 14, 29, 0.76)",
      quickBtnBg: "rgba(8, 21, 42, 0.48)",
      switchTrackOff: "#223B63",
      memberActiveBorder: "rgba(227, 179, 65, 0.58)",
    },
    style: {
      scheme: "dark",
      styleFamily: "royal",
      cardRadius: 20,
      cardBorderWidth: 1,
      cardBottomLedgeWidth: 1,
      cardBorderColor: APP_SURFACES.cardBorder,
      cardLedgeColor: APP_SURFACES.cardBorder,
      dailyPuzzleBg: "rgba(11, 27, 52, 0.84)",
      showTopSheen: true,
      showInnerRim: true,
      showAmbientMotes: true,
      showCardCrestFinial: true,
      tabBarVariant: "docked",
      tabActivePillBg: "transparent",
      tabActiveTint: TAB_BAR_ACTIVE_TINT,
      tabInactiveTint: TAB_BAR_INACTIVE_TINT,
      ctaVariant: "royal-metallic",
      logoStageVariant: "royal-halo",
      headerOrnament: "royal-diamond",
    },
  },
  ishraqa: {
    id: "ishraqa",
    label: "إشراقة",
    shortLabel: "إشراقة",
    description: "دفء مشمس وبطاقات ملموسة بروح عصرية مرحة",
    swatchPrimary: "#FAF4E8",
    swatchSecondary: "#2B6B5A",
    swatchAccent: "#B83E25",
    recommendedTablePack: "ishraqa",
    colors: {
      gold: "#B83E25",
      goldDeep: "#842916",
      goldPale: "#9E4A16",
      goldBright: "#E9A432",
      cream: "#1F2421",
      parchment: "#2D2620",
      ink: "#FAF4E8",
      pine: "#EFE5D3",
      moss: "#FFFDF9",
      deepGreen: "#F2E7D3",
      cardTable: "#2B6B5A",
      mint: "#4B463F",
      mintPale: "#3A352F",
      slate: "#2B6B5A",
      night: "#FFFDF9",
      danger: "#B91C1C",
      dangerSoft: "#991B1B",
      info: "#1D5B9B",
    },
    surfaces: {
      screenVeil: "rgba(250, 244, 232, 0.22)",
      headerSurface: "rgba(255, 253, 249, 0.92)",
      cardSurface: "#FFFDF9",
      cardSurfaceElevated: "#FFFDF9",
      cardSurfaceSubtle: "#F5EDE0",
      cardBorder: "#332922",
      cardBorderStrong: "#B83E25",
      cardInnerRim: "transparent",
      cardTopSheen: "transparent",
      cardShadow: "#332922",
      segmentedTrack: "#EFE6D6",
      pillSurface: "#FFFDF9",
      pillBorder: "#332922",
      accentSoft: "rgba(184, 62, 37, 0.12)",
      accentBorder: "rgba(184, 62, 37, 0.42)",
      divider: "rgba(51, 41, 34, 0.14)",
    },
    chrome: {
      tabBarTop: "#FFFDF9",
      tabBarBottom: "#FFFDF9",
      desktopBackdrop: "#EADEC9",
      finialFill: "#FFFDF9",
      homeCardBg: "#FFFDF9",
      homeCardSolvedBg: "#EDF7F1",
      homeCampaignBg: "#FFFDF9",
      homeUtilityBg: "#FFFDF9",
      homeRankBg: "#FFFDF9",
      modalBackdrop: "rgba(31, 36, 33, 0.48)",
      modalSheetBg: "#FAF4E8",
      disabledCardOverlay: "rgba(242, 231, 211, 0.56)",
      homeContrastVeil: "rgba(250, 244, 232, 0.04)",
      hudPodBg: "#FFFDF9",
      hudPillBg: "#FFFDF9",
      hudStrongBg: "#FFFDF9",
      barTrackBg: "#E6DDD0",
      quickBtnBg: "#FFFDF9",
      switchTrackOff: "#D8CCB8",
      memberActiveBorder: "#2B6B5A",
    },
    style: {
      scheme: "light",
      styleFamily: "tactile",
      cardRadius: 18,
      cardBorderWidth: 1.5,
      cardBottomLedgeWidth: 4,
      cardBorderColor: "#332922",
      cardLedgeColor: "#332922",
      dailyPuzzleBg: "#FFF8E6",
      showTopSheen: false,
      showInnerRim: false,
      showAmbientMotes: false,
      showCardCrestFinial: false,
      tabBarVariant: "floating-capsule",
      tabActivePillBg: "#B83E25",
      tabActiveTint: "#FFFDF9",
      tabInactiveTint: "#5C554D",
      ctaVariant: "tactile-press",
      logoStageVariant: "tactile-cards",
      headerOrnament: "tactile-pill",
    },
  },
};

export function resolveAppThemeId(value: unknown): AppThemeId {
  return typeof value === "string" && (APP_THEME_IDS as readonly string[]).includes(value)
    ? (value as AppThemeId)
    : "emerald";
}

export function getAppTheme(id: string | null | undefined): AppThemeDefinition {
  return APP_THEMES[resolveAppThemeId(id)];
}

const RECOMMENDED_TABLE_PACKS = new Set<ThemePackId>(
  APP_THEME_IDS.map((id) => APP_THEMES[id].recommendedTablePack),
);

export function resolveAdminUnifiedTablePack(defaults: {
  appTheme: AppThemeId;
  themePack: ThemePackId;
  unifyTablePackAcrossThemes?: boolean;
}): ThemePackId | null {
  if (
    defaults.unifyTablePackAcrossThemes ||
    defaults.themePack !== APP_THEMES[defaults.appTheme].recommendedTablePack
  ) {
    return defaults.themePack;
  }
  return null;
}

export function resolveEffectiveThemePackId(
  storedThemePack: ThemePackId,
  themePackCustomized: boolean | undefined,
  effectiveAppThemeId: AppThemeId,
  adminUnifiedTablePack?: ThemePackId | null,
): ThemePackId {
  if (themePackCustomized) return storedThemePack;
  if (adminUnifiedTablePack) return adminUnifiedTablePack;
  if (RECOMMENDED_TABLE_PACKS.has(storedThemePack)) {
    return APP_THEMES[effectiveAppThemeId].recommendedTablePack;
  }
  return storedThemePack;
}

/**
 * يغيّر هوية التطبيق مع مزامنة ذكية لطاولة اللعب الافتراضية فقط:
 * إذا فرضت الإدارة طاولة موحّدة افتراضية تُحفَظ كما هي،
 * وإلا إذا كان اللاعب على إحدى الطاولات الافتراضية لهوية أخرى تُزامَن للطاولة المقترحة للهوية الجديدة،
 * مع احترام أي طاولة أخرى اختارها اللاعب يدويًا.
 */
export function buildAppThemePatch(
  nextTheme: AppThemeId,
  currentThemePack: ThemePackId,
  adminUnifiedTablePack?: ThemePackId | null,
): Partial<Pick<GameSettings, "appTheme" | "themePack" | "themePackCustomized">> {
  if (adminUnifiedTablePack) {
    return { appTheme: nextTheme };
  }
  const targetPack = APP_THEMES[nextTheme].recommendedTablePack;
  if (RECOMMENDED_TABLE_PACKS.has(currentThemePack) && currentThemePack !== targetPack) {
    return { appTheme: nextTheme, themePack: targetPack, themePackCustomized: false };
  }
  return { appTheme: nextTheme };
}

export function useAppTheme(): AppThemeDefinition {
  const game = useOptionalGame();
  const { config } = useRemoteGameConfig();
  const requestedTheme = game?.settings.appThemeCustomized ? game.settings.appTheme : null;
  const effectiveId = resolveEffectiveAppThemeId(
    requestedTheme,
    config.defaults.appTheme,
    config.ui.appThemePolicy,
  );
  return APP_THEMES[effectiveId];
}

export function useEffectiveThemePackId(): ThemePackId {
  const game = useOptionalGame();
  const appTheme = useAppTheme();
  const { config } = useRemoteGameConfig();
  const adminUnifiedTablePack = resolveAdminUnifiedTablePack(config.defaults);
  return resolveEffectiveThemePackId(
    game?.settings.themePack ?? "classic",
    game?.settings.themePackCustomized,
    appTheme.id,
    adminUnifiedTablePack,
  );
}
