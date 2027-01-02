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

export interface AppThemeSemanticTokens {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  primary: string;
  primaryHover: string;
  primaryText: string;
  secondary: string;
  secondaryHover: string;
  secondaryText: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  accentBorder: string;
  border: string;
  borderStrong: string;
  borderLedge: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  success: string;
  successSoft: string;
  successBorder: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerHover: string;
  dangerSoft: string;
  dangerBorder: string;
  disabled: string;
  disabledText: string;
  focusRing: string;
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
  tokens: AppThemeSemanticTokens;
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
    tokens: {
      background: APP_COLORS.ink,
      surface: APP_SURFACES.cardSurface,
      surfaceElevated: APP_SURFACES.cardSurfaceElevated,
      surfaceSubtle: APP_SURFACES.cardSurfaceSubtle,
      primary: APP_COLORS.gold,
      primaryHover: APP_COLORS.goldDeep,
      primaryText: APP_COLORS.night,
      secondary: APP_COLORS.goldBright,
      secondaryHover: APP_COLORS.gold,
      secondaryText: APP_COLORS.night,
      accent: APP_COLORS.gold,
      accentInk: APP_COLORS.goldPale,
      accentSoft: APP_SURFACES.accentSoft,
      accentBorder: APP_SURFACES.accentBorder,
      border: APP_SURFACES.cardBorder,
      borderStrong: APP_SURFACES.cardBorderStrong,
      borderLedge: APP_SURFACES.cardBorder,
      textPrimary: APP_COLORS.cream,
      textSecondary: APP_COLORS.mint,
      textMuted: APP_COLORS.mint,
      success: "#4ADE80",
      successSoft: "rgba(158, 224, 198, 0.16)",
      successBorder: "rgba(158, 224, 198, 0.42)",
      warning: APP_COLORS.goldBright,
      warningSoft: "rgba(227, 179, 65, 0.16)",
      danger: APP_COLORS.danger,
      dangerHover: APP_COLORS.dangerSoft,
      dangerSoft: "rgba(245, 152, 146, 0.14)",
      dangerBorder: "rgba(245, 152, 146, 0.42)",
      disabled: "#2A4D3F",
      disabledText: APP_COLORS.mint,
      focusRing: APP_COLORS.goldBright,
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
    tokens: {
      background: "#0B1B34",
      surface: "rgba(11, 27, 52, 0.84)",
      surfaceElevated: "rgba(16, 37, 70, 0.90)",
      surfaceSubtle: "rgba(8, 21, 42, 0.60)",
      primary: APP_COLORS.gold,
      primaryHover: APP_COLORS.goldDeep,
      primaryText: "#101827",
      secondary: APP_COLORS.goldBright,
      secondaryHover: APP_COLORS.gold,
      secondaryText: "#101827",
      accent: APP_COLORS.gold,
      accentInk: APP_COLORS.goldPale,
      accentSoft: APP_SURFACES.accentSoft,
      accentBorder: APP_SURFACES.accentBorder,
      border: APP_SURFACES.cardBorder,
      borderStrong: APP_SURFACES.cardBorderStrong,
      borderLedge: APP_SURFACES.cardBorder,
      textPrimary: APP_COLORS.cream,
      textSecondary: "#B6CCE4",
      textMuted: "#B6CCE4",
      success: "#4ADE80",
      successSoft: "rgba(158, 224, 198, 0.16)",
      successBorder: "rgba(158, 224, 198, 0.42)",
      warning: APP_COLORS.goldBright,
      warningSoft: "rgba(227, 179, 65, 0.16)",
      danger: APP_COLORS.danger,
      dangerHover: APP_COLORS.dangerSoft,
      dangerSoft: "rgba(245, 152, 146, 0.14)",
      dangerBorder: "rgba(245, 152, 146, 0.42)",
      disabled: "#223B63",
      disabledText: "#B6CCE4",
      focusRing: APP_COLORS.goldBright,
    },
  },
  ishraqa: {
    id: "ishraqa",
    label: "إشراقة",
    shortLabel: "إشراقة",
    description: "أناقة ملكية دافئة تجمع الأخضر الزمردي والذهبي والعاجي",
    swatchPrimary: "#F7F1E4",
    swatchSecondary: "#176B57",
    swatchAccent: "#D6A33A",
    recommendedTablePack: "ishraqa",
    colors: {
      gold: "#176B57",
      goldDeep: "#124B3F",
      goldPale: "#835E14",
      goldBright: "#D6A33A",
      cream: "#3B3028",
      parchment: "#52453B",
      ink: "#F7F1E4",
      pine: "#EFE5D2",
      moss: "#FFFCF5",
      deepGreen: "#E8DCC5",
      cardTable: "#176B57",
      mint: "#6B5E52",
      mintPale: "#52453B",
      slate: "#176B57",
      night: "#FFFCF5",
      danger: "#B94A35",
      dangerSoft: "#953827",
      info: "#124B3F",
    },
    surfaces: {
      screenVeil: "rgba(247, 241, 228, 0.24)",
      headerSurface: "rgba(255, 252, 245, 0.94)",
      cardSurface: "#FFFCF5",
      cardSurfaceElevated: "#FFFCF5",
      cardSurfaceSubtle: "#F2E9D8",
      cardBorder: "rgba(59, 48, 40, 0.22)",
      cardBorderStrong: "#D6A33A",
      cardInnerRim: "rgba(214, 163, 58, 0.22)",
      cardTopSheen: "transparent",
      cardShadow: "#3B3028",
      segmentedTrack: "#E8DCC5",
      pillSurface: "#FFFCF5",
      pillBorder: "rgba(59, 48, 40, 0.22)",
      accentSoft: "rgba(214, 163, 58, 0.14)",
      accentBorder: "rgba(214, 163, 58, 0.44)",
      divider: "rgba(59, 48, 40, 0.14)",
    },
    chrome: {
      tabBarTop: "#FFFCF5",
      tabBarBottom: "#FFFCF5",
      desktopBackdrop: "#E8DCC5",
      finialFill: "#FFFCF5",
      homeCardBg: "#FFFCF5",
      homeCardSolvedBg: "#E8F3EE",
      homeCampaignBg: "#FFFCF5",
      homeUtilityBg: "#FFFCF5",
      homeRankBg: "#FFFCF5",
      modalBackdrop: "rgba(59, 48, 40, 0.46)",
      modalSheetBg: "#F7F1E4",
      disabledCardOverlay: "rgba(232, 220, 197, 0.56)",
      homeContrastVeil: "rgba(247, 241, 228, 0.06)",
      hudPodBg: "#FFFCF5",
      hudPillBg: "#FFFCF5",
      hudStrongBg: "#FFFCF5",
      barTrackBg: "#E8DCC5",
      quickBtnBg: "#FFFCF5",
      switchTrackOff: "#D9CCB4",
      memberActiveBorder: "#176B57",
    },
    style: {
      scheme: "light",
      styleFamily: "tactile",
      cardRadius: 18,
      cardBorderWidth: 1,
      cardBottomLedgeWidth: 2.5,
      cardBorderColor: "rgba(59, 48, 40, 0.24)",
      cardLedgeColor: "#C9B89C",
      dailyPuzzleBg: "#F5ECD8",
      showTopSheen: false,
      showInnerRim: false,
      showAmbientMotes: false,
      showCardCrestFinial: false,
      tabBarVariant: "floating-capsule",
      tabActivePillBg: "#176B57",
      tabActiveTint: "#FFFCF5",
      tabInactiveTint: "#6B5E52",
      ctaVariant: "tactile-press",
      logoStageVariant: "tactile-cards",
      headerOrnament: "tactile-pill",
    },
    tokens: {
      background: "#F7F1E4",
      surface: "#FFFCF5",
      surfaceElevated: "#FFFCF5",
      surfaceSubtle: "#F2E9D8",
      primary: "#176B57",
      primaryHover: "#124B3F",
      primaryText: "#FFFCF5",
      secondary: "#D6A33A",
      secondaryHover: "#B88A2E",
      secondaryText: "#3B3028",
      accent: "#D6A33A",
      accentInk: "#835E14",
      accentSoft: "rgba(214, 163, 58, 0.14)",
      accentBorder: "rgba(214, 163, 58, 0.44)",
      border: "rgba(59, 48, 40, 0.22)",
      borderStrong: "#176B57",
      borderLedge: "#C9B89C",
      textPrimary: "#3B3028",
      textSecondary: "#6B5E52",
      textMuted: "#827568",
      success: "#176B57",
      successSoft: "#E8F3EE",
      successBorder: "rgba(23, 107, 87, 0.36)",
      warning: "#D6A33A",
      warningSoft: "#F5ECD8",
      danger: "#B94A35",
      dangerHover: "#953827",
      dangerSoft: "#F9ECE8",
      dangerBorder: "rgba(185, 74, 53, 0.36)",
      disabled: "#E8DCC5",
      disabledText: "#827568",
      focusRing: "#D6A33A",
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
