/**
 * ثوابت وأنواع ودوال تطبيع إعدادات الإدارة الخالصة (بلا zod).
 * تُستورد مباشرةً من مسار إقلاع العميل لتجنّب تحميل مخططات zod الثقيلة عند الإقلاع.
 * المخططات التحققية الكاملة تبقى في `shared/game-admin-config.ts`.
 */
import {
  DEFAULT_CHAT_LEXICON,
  normalizeChatLexiconConfig,
  type ChatLexiconConfig,
} from "./chat-lexicon-runtime";
import { REWARD_IDS, type RewardId } from "./reward-ids";
export { REWARD_IDS };

export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
export const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const CONTROL_OR_SPACE_RE = /[\x00-\x1f\x7f\s]/;

/**
 * يتحقق من أن الرابط آمن للاستخدام كأصل وسائط عام:
 * - مسار نسبي `/api/media/...` بدون `..` أو مسافات أو محارف تحكم، أو
 * - رابط `https://...` بلا اسم مستخدم/كلمة مرور.
 */
export function isSafePublicOrMediaUrl(value: string): boolean {
  if (typeof value !== "string" || value.length === 0 || value.length > 500) return false;
  if (CONTROL_OR_SPACE_RE.test(value)) return false;
  if (value.startsWith("/api/media/")) {
    return !value.includes("..") && !value.includes("\\") && !value.includes("%");
  }
  return isSafeHttpsUrl(value);
}

export function isSafeHttpsUrl(value: string): boolean {
  if (typeof value !== "string" || value.length === 0 || value.length > 500) return false;
  if (CONTROL_OR_SPACE_RE.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.username === "" && parsed.password === "";
  } catch {
    return false;
  }
}

/**
 * يحدد ما إذا كانت نافذة زمنية مجدولة فعّالة في لحظة معينة.
 * إذا كان enabled = false تعود false دائماً؛ وإن كان startsAt/endsAt = null فالطرف غير مقيّد.
 */
export function isScheduledWindowActive(
  enabled: boolean,
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!enabled) return false;
  const startMs = typeof startsAt === "string" && startsAt.trim().length > 0 ? Date.parse(startsAt) : Number.NaN;
  const endMs = typeof endsAt === "string" && endsAt.trim().length > 0 ? Date.parse(endsAt) : Number.NaN;
  if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  if (!Number.isNaN(endMs) && nowMs > endMs) return false;
  return true;
}

export const APP_THEME_IDS = ["emerald", "sapphire", "ishraqa"] as const;
export type AppThemeId = (typeof APP_THEME_IDS)[number];

export const BANNER_TONE_IDS = ["gold", "theme", "emerald", "sapphire", "ishraqa", "warning"] as const;
export type BannerToneId = (typeof BANNER_TONE_IDS)[number];

export const BUILTIN_MUSIC_TRACK_IDS = ["cafe-nights", "tarab-evening", "oud-taqasim"] as const;
export type BuiltinMusicTrackId = (typeof BUILTIN_MUSIC_TRACK_IDS)[number];
export const CUSTOM_MUSIC_TRACK_ID_RE = /^custom-[a-z0-9_-]{3,48}$/;

export function isValidMusicTrackId(value: string): boolean {
  if (typeof value !== "string") return false;
  return (BUILTIN_MUSIC_TRACK_IDS as readonly string[]).includes(value) || CUSTOM_MUSIC_TRACK_ID_RE.test(value);
}

export const SFX_CUE_IDS = [
  "cardShuffle",
  "cardPlay",
  "cardSlam",
  "trumpCut",
  "bidRaise",
  "bidPass",
  "trumpReveal",
  "trickWin",
  "trickLoss",
  "timerAlert",
  "contractSuccess",
  "contractFailure",
  "bubblePop",
  "matchVictory",
  "matchDefeat",
  "levelUp",
  "majlisAmbience",
  "roomEnter",
  "roomPlayerJoin",
  "roomPlayerLeave",
  "roomInvite",
  "roomMatchStart",
] as const;

export type SfxCueId = (typeof SFX_CUE_IDS)[number];

export const SFX_CUE_LABELS: Record<SfxCueId, string> = {
  cardShuffle: "توزيع وخلط الورق",
  cardPlay: "رمي ورقة عادية",
  cardSlam: "رمي ورقة قوية",
  trumpCut: "قطع بالطرنيب",
  bidRaise: "رفع المزايدة",
  bidPass: "تمرير المزايدة",
  trumpReveal: "كشف الطرنيب",
  trickWin: "ربح اللطشة",
  trickLoss: "خسارة اللطشة",
  timerAlert: "تنبيه المؤقت",
  contractSuccess: "نجاح العقد",
  contractFailure: "فشل العقد",
  bubblePop: "فقاعة الدردشة",
  matchVictory: "الفوز بالمباراة",
  matchDefeat: "الخسارة في المباراة",
  levelUp: "الترقية لمستوى جديد",
  majlisAmbience: "أجواء المجلس الخلفية",
  roomEnter: "دخول أو إنشاء غرفة",
  roomPlayerJoin: "انضمام لاعب للغرفة",
  roomPlayerLeave: "مغادرة لاعب من الغرفة",
  roomInvite: "وصول دعوة غرفة",
  roomMatchStart: "بدء المباراة من الغرفة",
};

/** ظهور الورق المجانية المتاحة كافتراضي من لوحة الإدارة ("auto" يتبع الطاولة). */
export const ADMIN_DEFAULT_CARD_BACK_OPTIONS = [
  "auto",
  "ishraqa",
  "emerald",
  "navy",
  "walnut",
  "majesty",
  "royal",
] as const;
export type AdminDefaultCardBackOption = (typeof ADMIN_DEFAULT_CARD_BACK_OPTIONS)[number];

export interface MaintenanceConfig {
  enabled: boolean;
  message: string;
  startsAt: string | null;
  endsAt: string | null;
}

export interface AnnouncementConfig {
  enabled: boolean;
  id: string;
  title: string;
  message: string;
  tone: BannerToneId;
  dismissible: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export interface GameAdminFeatures {
  networkRoomsEnabled: boolean;
  customPartnerSyncEnabled: boolean;
  customPartnerTrainingEnabled: boolean;
  campaignEnabled: boolean;
  dailyPuzzlesEnabled: boolean;
  leaderboardEnabled: boolean;
  roomChatEnabled: boolean;
  registrationEnabled: boolean;
  guestPlayEnabled: boolean;
  welcomeGateEnabled: boolean;
  livingLobbyEnabled: boolean;
}

export interface GameAdminDefaults {
  targetScore: 31 | 41 | 61;
  turnTimerSeconds: 0 | 30 | 45 | 60;
  aiLevel: "مبتدئ" | "متوازن" | "خبير";
  aiStyle: "حذر" | "متوازن" | "مبادر";
  appTheme: AppThemeId;
  themePack: "classic" | "cafe" | "midnight" | "majesty" | "ishraqa";
  unifyTablePackAcrossThemes: boolean;
  cardBackOverride: AdminDefaultCardBackOption;
  cardFaceColor: "ivory" | "white";
  cardFaceStyle: "auto" | "majlis" | "illustrated";
  animationSpeed: "هادئة" | "متوازنة" | "سريعة";
  reduceMotion: boolean;
  soundEnabled: boolean;
  soundProfile: "هادئة" | "متوازنة" | "بارزة";
  ambientAudioEnabled: boolean;
  hapticsEnabled: boolean;
  contractHapticsEnabled: boolean;
  contractHapticsStrength: "هادئة" | "متوازنة" | "بارزة";
  musicEnabled: boolean;
  musicTrack: string;
  musicVolume: number;
  musicPlacement: "always" | "homeOnly" | "matchOnly";
  musicAutoDuck: boolean;
  fontTheme: "plex" | "noto" | "plex-cairo";
  cardPipSize: "small" | "medium" | "large";
  cardEmblemSize: "small" | "medium" | "large";
  cardFanCurve: "gentle" | "balanced" | "deep";
  tableTextSize: "normal" | "large";
  opponentCardDensity: "compact" | "balanced" | "spacious";
  showStrengthIndicator: boolean;
  showOpponentProfileCards: boolean;
  showTrickAdvanceNotice: boolean;
  chatDensity: "هادئ" | "متوازن" | "حيوي";
  dynamicBubblePlacement: boolean;
}

export interface GameAdminEvents {
  xpMultiplier: 1 | 1.25 | 1.5 | 2;
  label: string;
  startsAt: string | null;
  endsAt: string | null;
}

export interface GameAdminLimits {
  maxConcurrentRooms: number;
  shortCodeTtlMinutes: number;
}

export interface GameAdminModeration {
  blockedWords: string[];
  friendChatMinIntervalMs: number;
  friendChatMaxPerWindow: number;
}

/**
 * يحلّ مضاعف الخبرة الفعّال لفعالية ما في لحظة معينة.
 * يعيد 1 (غير فعّال) خارج النافذة الزمنية أو عند xpMultiplier === 1
 * أو عند بيانات غير صالحة — لا يرمي استثناءات أبداً.
 */
export function resolveActiveXpMultiplier(
  events: GameAdminEvents,
  nowMs: number = Date.now(),
): { multiplier: number; label: string | null; active: boolean } {
  const inactive = { multiplier: 1, label: null, active: false } as const;
  if (!events || typeof events !== "object") return { ...inactive };
  const multiplier =
    events.xpMultiplier === 1.25 || events.xpMultiplier === 1.5 || events.xpMultiplier === 2
      ? events.xpMultiplier
      : 1;
  if (multiplier === 1) return { ...inactive };
  const startMs = typeof events.startsAt === "string" ? Date.parse(events.startsAt) : Number.NaN;
  const endMs = typeof events.endsAt === "string" ? Date.parse(events.endsAt) : Number.NaN;
  if (!Number.isNaN(startMs) && nowMs < startMs) return { ...inactive };
  if (!Number.isNaN(endMs) && nowMs > endMs) return { ...inactive };
  const label = typeof events.label === "string" && events.label.trim().length > 0 ? events.label.trim() : null;
  return { multiplier, label, active: true };
}

export type FieldRequirement = "required" | "optional" | "hidden";

export interface UiHomeThemeAssetOverride {
  customLogoUrl: string | null;
  customBackdropUrl: string | null;
}

export interface UiHomeThemeAssets {
  emerald: UiHomeThemeAssetOverride;
  sapphire: UiHomeThemeAssetOverride;
  ishraqa: UiHomeThemeAssetOverride;
}

export interface UiHomePromoCard {
  enabled: boolean;
  id: string;
  title: string;
  body: string;
  ctaLabel: string;
  actionType: "none" | "url" | "campaign" | "puzzle" | "account";
  actionUrl: string;
  tone: BannerToneId;
}

export interface UiHomeConfig {
  eyebrow: string;
  welcomeTitle: string;
  subtitle: string;
  primaryCtaLabel: string;
  footnote: string;
  showProgressionCard: boolean;
  showDailyPuzzleBanner: boolean;
  showCampaignButton: boolean;
  showLocalRoomButton: boolean;
  showRankBadge: boolean;
  showPwaInstallBanner: boolean;
  showGuestAuthButton: boolean;
  enableIntroAnimation: boolean;
  enableAmbientMotes: boolean;
  customLogoUrl: string | null;
  customBackdropUrl: string | null;
  themeAssets: UiHomeThemeAssets;
  promoCard: UiHomePromoCard;
}

export interface UiBootSplashConfig {
  brandTitle: string;
  tagline: string;
  statusTitle: string;
  statusSubtitle: string;
  showTips: boolean;
  loadingTips: string[];
  accentColor: string | null;
  customLogoUrl: string | null;
  inAppOverlayMinMs: number;
}

export interface UiWelcomeBenefit {
  icon: "check" | "globe" | "lock";
  text: string;
}

export interface UiWelcomeGateConfig {
  eyebrow: string;
  title: string;
  subtitle: string;
  benefits: UiWelcomeBenefit[];
  registerBtnLabel: string;
  loginBtnLabel: string;
  guestBtnLabel: string;
  guestBtnHint: string;
  registrationPausedMessage: string;
  deferUntilEngaged: boolean;
}

export interface UiAuthPolicyConfig {
  emailRequirement: FieldRequirement;
  phoneRequirement: FieldRequirement;
  fallbackCountryIso: string;
  minPasswordLength: number;
  postRegisterWelcomeNote: string;
}

export interface UiRulesExtraCard {
  id: string;
  title: string;
  text: string;
}

export interface UiRulesConfig {
  extraCards: UiRulesExtraCard[];
}

export interface UiTabsConfig {
  showStatsTab: boolean;
  showRulesTab: boolean;
}

export interface UiAppThemePolicy {
  allowPlayerSwitch: boolean;
  enabledThemes: AppThemeId[];
}

export interface GameAdminUiConfig {
  home: UiHomeConfig;
  bootSplash: UiBootSplashConfig;
  welcomeGate: UiWelcomeGateConfig;
  authPolicy: UiAuthPolicyConfig;
  rules: UiRulesConfig;
  tabs: UiTabsConfig;
  appThemePolicy: UiAppThemePolicy;
}

function normalizeEnabledThemesList(raw: unknown): AppThemeId[] {
  if (!Array.isArray(raw)) return [...APP_THEME_IDS];
  const unique: AppThemeId[] = [];
  for (const item of raw) {
    if (
      typeof item === "string" &&
      (APP_THEME_IDS as readonly string[]).includes(item) &&
      !unique.includes(item as AppThemeId)
    ) {
      unique.push(item as AppThemeId);
    }
  }
  return unique.length > 0 ? unique : [...APP_THEME_IDS];
}

export function canPlayerSwitchAppTheme(policy?: UiAppThemePolicy | null): boolean {
  if (policy && !policy.allowPlayerSwitch) return false;
  return normalizeEnabledThemesList(policy?.enabledThemes).length > 1;
}

export function resolveEffectiveAppThemeId(
  requestedTheme: unknown,
  defaultTheme: AppThemeId,
  policy?: UiAppThemePolicy | null,
): AppThemeId {
  const enabled = normalizeEnabledThemesList(policy?.enabledThemes);
  const effectiveDefault = enabled.includes(defaultTheme) ? defaultTheme : enabled[0];
  if (policy && !policy.allowPlayerSwitch) return effectiveDefault;
  if (
    typeof requestedTheme === "string" &&
    (APP_THEME_IDS as readonly string[]).includes(requestedTheme) &&
    enabled.includes(requestedTheme as AppThemeId)
  ) {
    return requestedTheme as AppThemeId;
  }
  return effectiveDefault;
}

export function resolveHomeCustomAssetsForTheme(
  home: {
    customLogoUrl?: string | null;
    customBackdropUrl?: string | null;
    themeAssets?: {
      emerald?: { customLogoUrl?: string | null; customBackdropUrl?: string | null };
      sapphire?: { customLogoUrl?: string | null; customBackdropUrl?: string | null };
      ishraqa?: { customLogoUrl?: string | null; customBackdropUrl?: string | null };
    };
  },
  themeId: AppThemeId,
): { logoUrl: string | null; backdropUrl: string | null } {
  const themed = home.themeAssets?.[themeId];
  return {
    logoUrl: themed?.customLogoUrl ?? home.customLogoUrl ?? null,
    backdropUrl: themed?.customBackdropUrl ?? home.customBackdropUrl ?? null,
  };
}

export interface AppVersionConfig {
  minSupportedVersion: string;
  latestVersion: string;
  updateMode: "off" | "optional" | "force";
  androidDownloadUrl: string;
  releaseNotes: string;
}

/** يقارن نسختَي SemVer من الصيغة X.Y.Z؛ يعيد -1 أو 0 أو 1. */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const parse = (value: string): [number, number, number] | null => {
    const trimmed = value.trim();
    if (!SEMVER_RE.test(trimmed)) return null;
    const parts = trimmed.split(".").map((segment) => Number.parseInt(segment, 10));
    if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0)) return null;
    return [parts[0], parts[1], parts[2]];
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

/** يحلّ حالة تحديث التطبيق لنسخة عميل محددة دون رمي استثناءات. */
export function resolveAppUpdateStatus(
  appVersion: AppVersionConfig,
  currentVersion: string,
): "none" | "optional" | "force" {
  if (!appVersion || appVersion.updateMode === "off") return "none";
  if (!SEMVER_RE.test(currentVersion.trim())) return "none";
  if (appVersion.updateMode === "force" && compareSemver(currentVersion, appVersion.minSupportedVersion) < 0) {
    return "force";
  }
  if (compareSemver(currentVersion, appVersion.latestVersion) < 0) {
    return "optional";
  }
  return "none";
}

export interface PublicMusicTrack {
  id: string;
  title: string;
  maqam: string;
  subtitle: string;
  sourceType: "builtin" | "uploaded" | "url";
  audioUrl: string | null;
  mediaAssetId: string | null;
  enabled: boolean;
  isDefault: boolean;
  unlockLevel: number;
  sortOrder: number;
  stageTag: "any" | "home" | "match" | "tension";
}

export const DEFAULT_PUBLIC_MUSIC_CATALOG: PublicMusicTrack[] = [
  {
    id: "cafe-nights",
    title: "ليالي المقهى",
    maqam: "مقام البياتي · راست",
    subtitle: "تخت شرقي دافئ بروح المقاهي العربية",
    sourceType: "builtin",
    audioUrl: null,
    mediaAssetId: null,
    enabled: true,
    isDefault: true,
    unlockLevel: 1,
    sortOrder: 0,
    stageTag: "any",
  },
  {
    id: "tarab-evening",
    title: "سهرة طرب كلاسيكي",
    maqam: "مقام النهاوند",
    subtitle: "كمانجات وعود حالم مع رِقّ هادئ",
    sourceType: "builtin",
    audioUrl: null,
    mediaAssetId: null,
    enabled: true,
    isDefault: false,
    unlockLevel: 1,
    sortOrder: 1,
    stageTag: "any",
  },
  {
    id: "oud-taqasim",
    title: "تقاسيم عود وقانون",
    maqam: "مقام الحجاز",
    subtitle: "هادئة بلا إيقاع للتركيز والمزايدة",
    sourceType: "builtin",
    audioUrl: null,
    mediaAssetId: null,
    enabled: true,
    isDefault: false,
    unlockLevel: 1,
    sortOrder: 2,
    stageTag: "any",
  },
];

export interface SfxCueOverride {
  enabled: boolean;
  volumeScale: number;
  playbackRate: number;
  customUrl: string | null;
  mediaAssetId: string | null;
}

export interface GameAdminAudioConfig {
  musicGlobalMute: boolean;
  hideMusicControlsForPlayers: boolean;
  musicMaxVolumeCap: number;
  musicPlaybackRate: number;
  musicAutoDuckIntensity: "soft" | "balanced" | "strong";
  stageMusicRouting: {
    enabled: boolean;
    homeTrackId: string | null;
    matchTrackId: string | null;
    tensionTrackId: string | null;
  };
  sfxGlobalEnabled: boolean;
  sfxOverrides: Partial<Record<SfxCueId, SfxCueOverride>>;
}

export function shouldShowPlayerMusicControls(
  audio: Pick<GameAdminConfig["audio"], "musicGlobalMute" | "hideMusicControlsForPlayers">,
  isSuperAdmin = false,
): boolean {
  if (isSuperAdmin) return true;
  return !audio.hideMusicControlsForPlayers;
}

export const THEME_PACK_IDS = ["classic", "cafe", "midnight", "majesty", "desert", "andalus", "ishraqa"] as const;
export type ThemePackAdminId = (typeof THEME_PACK_IDS)[number];

export const CARD_BACK_IDS = [
  "royal",
  "navy",
  "emerald",
  "walnut",
  "majesty",
  "arabesque",
  "sadu",
  "palace",
  "ishraqa",
] as const;
export type CardBackAdminId = (typeof CARD_BACK_IDS)[number];

export const CAMPAIGN_STAGE_IDS_ADMIN = [
  "stage-1",
  "stage-2",
  "stage-3",
  "stage-4",
  "stage-5",
  "stage-6",
  "stage-7",
  "stage-8",
  "stage-9",
  "stage-10",
] as const;
export type CampaignStageAdminId = (typeof CAMPAIGN_STAGE_IDS_ADMIN)[number];

export const CORE_PERSONA_IDS = [
  "layaan",
  "hassan",
  "jihad",
  "rania",
  "abdulsalam",
  "walid",
  "humam",
] as const;
export type CorePersonaAdminId = (typeof CORE_PERSONA_IDS)[number];

export const EMOTE_PACK_IDS = ["council", "cafe", "challenge", "royal"] as const;
export type EmotePackAdminId = (typeof EMOTE_PACK_IDS)[number];

export const PUZZLE_ID_RE = /^p(0[1-9]|1[0-9]|2[01])$/;
export const CHALLENGE_ID_RE = /^[a-z0-9-]{3,24}$/;

export interface XpEconomyConfig {
  roundCompletionXp: number;
  matchWinXp: number;
  bidBaseBonusXp: number;
  bidPerStepBonusXp: number;
  difficultyMultiplier: {
    beginner: number;
    balanced: number;
    expert: number;
  };
  roomMultiplier: number;
  streakBaseXp: number;
  streakStepXp: number;
  streakMaxSteps: number;
  levelBaseXp: number;
  levelStepXp: number;
}

export interface RewardUnlockOverride {
  level: number;
  label?: string;
  disabled?: boolean;
  freeForAll?: boolean;
}
export type RewardUnlockOverrides = Partial<Record<RewardId, RewardUnlockOverride>>;

export interface ThemePackOverride {
  label?: string;
  screen?: string;
  table?: string;
  border?: string;
  accent?: string;
}
export type ThemePackOverrides = Partial<Record<ThemePackAdminId, ThemePackOverride>>;

export interface CardBackArtOverride {
  label?: string;
  customImageUrl: string | null;
}
export type CardBackArtOverrides = Partial<Record<CardBackAdminId, CardBackArtOverride>>;

export interface ChallengeOverride {
  title?: string;
  target?: number;
  xp?: number;
}

export interface ChallengesAdminConfig {
  xpScale: number;
  pinnedDailyIds: string[];
  pinnedWeeklyId: string | null;
  disabledIds: string[];
  overrides: Record<string, ChallengeOverride>;
}

export interface GameAdminProgressionConfig {
  xpEconomy: XpEconomyConfig;
  unlockMatrix: {
    rewardOverrides: RewardUnlockOverrides;
  };
  cosmeticCustomization: {
    themePackOverrides: ThemePackOverrides;
    cardBackArtOverrides: CardBackArtOverrides;
  };
  challenges: ChallengesAdminConfig;
}

export interface CampaignStageOverride {
  title?: string;
  subtitle?: string;
  tip?: string;
  targetScore?: 31 | 41;
  aiLevel?: "مبتدئ" | "متوازن" | "خبير";
  aiStyle?: "حذر" | "متوازن" | "مبادر";
  firstClearXp?: number;
  starBonusXp?: number;
}

export interface CampaignAdminConfig {
  xpScale: number;
  unlockAllStages: boolean;
  stageOverrides: Partial<Record<CampaignStageAdminId, CampaignStageOverride>>;
}

export interface PuzzlesAdminConfig {
  dailyXpFirstTry: number;
  dailyXpRetry: number;
  archiveXp: number;
  featuredPuzzleId: string | null;
  disabledPuzzleIds: string[];
}

export interface PersonaOverride {
  enabled?: boolean;
  name?: string;
  title?: string;
  description?: string;
  bidBias?: number;
  customAvatarUrl?: string | null;
}

export interface PersonasAdminConfig {
  overrides: Partial<Record<CorePersonaAdminId, PersonaOverride>>;
}

export interface EmoteChipOverride {
  label: string;
  text: string;
  emoji: string;
}

export interface EmotePackOverride {
  title?: string;
  unlockLevel?: number;
  disabled?: boolean;
  customChips?: EmoteChipOverride[];
}

export interface EmotePacksAdminConfig {
  overrides: Partial<Record<EmotePackAdminId, EmotePackOverride>>;
}

export const CUSTOM_AVATAR_ID_RE = /^adm-av-[a-z0-9_-]{3,32}$/;

export function isValidCustomAvatarId(value: string): boolean {
  return typeof value === "string" && CUSTOM_AVATAR_ID_RE.test(value);
}

export type CustomAvatarCategory = "male" | "female" | "symbolic" | "funny";
export type CustomAvatarAudience = "both" | "member" | "partner";

export interface AdminCustomAvatar {
  id: string;
  label: string;
  imageUrl: string;
  category: CustomAvatarCategory;
  audience: CustomAvatarAudience;
  enabled: boolean;
}

export interface GameAdminContentConfig {
  campaign: CampaignAdminConfig;
  puzzles: PuzzlesAdminConfig;
  personas: PersonasAdminConfig;
  emotePacks: EmotePacksAdminConfig;
  customAvatars: AdminCustomAvatar[];
  chatLexicon: ChatLexiconConfig;
}

export interface LobbySimulationConfig {
  simulationEnabled: boolean;
  botChatEnabled: boolean;
  allowGuestLobby: boolean;
  simulatedInGameRoomsMin: number;
  simulatedInGameRoomsMax: number;
  simulatedOpenRoomsMin: number;
  simulatedOpenRoomsMax: number;
  simulatedAvailablePlayersMin: number;
  simulatedAvailablePlayersMax: number;
  autoFillGraceSeconds: number;
  autoFillStaggerSeconds: number;
  botInviteAcceptRatePct: number;
  customRoomNames: string[];
  customBotNames: string[];
}

export interface GameAdminConfig {
  maintenance: MaintenanceConfig;
  announcement: AnnouncementConfig;
  features: GameAdminFeatures;
  defaults: GameAdminDefaults;
  events: GameAdminEvents;
  limits: GameAdminLimits;
  moderation: GameAdminModeration;
  ui: GameAdminUiConfig;
  appVersion: AppVersionConfig;
  audio: GameAdminAudioConfig;
  progression: GameAdminProgressionConfig;
  content: GameAdminContentConfig;
  lobbySimulation: LobbySimulationConfig;
}

export function stripPrivateConfigForPublic(
  config: GameAdminConfig,
): Omit<GameAdminConfig, "lobbySimulation"> {
  const { lobbySimulation: _privateLobbySimulation, ...publicConfig } = config;
  return publicConfig;
}

export const DEFAULT_GAME_ADMIN_CONFIG: GameAdminConfig = {
  maintenance: {
    enabled: false,
    message: "نجري صيانة سريعة لتحسين تجربة اللعب. نعود إليكم خلال دقائق قليلة.",
    startsAt: null,
    endsAt: null,
  },
  announcement: {
    enabled: false,
    id: "welcome-banner",
    title: "",
    message: "",
    tone: "gold",
    dismissible: true,
    startsAt: null,
    endsAt: null,
  },
  features: {
    networkRoomsEnabled: true,
    customPartnerSyncEnabled: true,
    customPartnerTrainingEnabled: true,
    campaignEnabled: true,
    dailyPuzzlesEnabled: true,
    leaderboardEnabled: true,
    roomChatEnabled: true,
    registrationEnabled: true,
    guestPlayEnabled: true,
    welcomeGateEnabled: true,
    livingLobbyEnabled: true,
  },
  defaults: {
    targetScore: 31,
    turnTimerSeconds: 0,
    aiLevel: "متوازن",
    aiStyle: "متوازن",
    appTheme: "emerald",
    themePack: "classic",
    unifyTablePackAcrossThemes: false,
    cardBackOverride: "auto",
    cardFaceColor: "ivory",
    cardFaceStyle: "auto",
    animationSpeed: "متوازنة",
    reduceMotion: false,
    soundEnabled: true,
    soundProfile: "متوازنة",
    ambientAudioEnabled: false,
    hapticsEnabled: true,
    contractHapticsEnabled: true,
    contractHapticsStrength: "متوازنة",
    musicEnabled: true,
    musicTrack: "cafe-nights",
    musicVolume: 45,
    musicPlacement: "always",
    musicAutoDuck: true,
    fontTheme: "plex-cairo",
    cardPipSize: "medium",
    cardEmblemSize: "medium",
    cardFanCurve: "balanced",
    tableTextSize: "normal",
    opponentCardDensity: "balanced",
    showStrengthIndicator: false,
    showOpponentProfileCards: true,
    showTrickAdvanceNotice: false,
    chatDensity: "متوازن",
    dynamicBubblePlacement: false,
  },
  events: {
    xpMultiplier: 1,
    label: "",
    startsAt: null,
    endsAt: null,
  },
  limits: {
    maxConcurrentRooms: 1000,
    shortCodeTtlMinutes: 30,
  },
  moderation: {
    blockedWords: [],
    friendChatMinIntervalMs: 1500,
    friendChatMaxPerWindow: 5,
  },
  audio: {
    musicGlobalMute: false,
    hideMusicControlsForPlayers: false,
    musicMaxVolumeCap: 100,
    musicPlaybackRate: 1,
    musicAutoDuckIntensity: "balanced",
    stageMusicRouting: {
      enabled: false,
      homeTrackId: null,
      matchTrackId: null,
      tensionTrackId: null,
    },
    sfxGlobalEnabled: true,
    sfxOverrides: {},
  },
  progression: {
    xpEconomy: {
      roundCompletionXp: 10,
      matchWinXp: 50,
      bidBaseBonusXp: 10,
      bidPerStepBonusXp: 5,
      difficultyMultiplier: {
        beginner: 1,
        balanced: 1.25,
        expert: 1.5,
      },
      roomMultiplier: 1.25,
      streakBaseXp: 20,
      streakStepXp: 5,
      streakMaxSteps: 6,
      levelBaseXp: 100,
      levelStepXp: 25,
    },
    unlockMatrix: {
      rewardOverrides: {},
    },
    cosmeticCustomization: {
      themePackOverrides: {},
      cardBackArtOverrides: {},
    },
    challenges: {
      xpScale: 1,
      pinnedDailyIds: [],
      pinnedWeeklyId: null,
      disabledIds: [],
      overrides: {},
    },
  },
  content: {
    campaign: {
      xpScale: 1,
      unlockAllStages: false,
      stageOverrides: {},
    },
    puzzles: {
      dailyXpFirstTry: 40,
      dailyXpRetry: 20,
      archiveXp: 15,
      featuredPuzzleId: null,
      disabledPuzzleIds: [],
    },
    personas: {
      overrides: {},
    },
    emotePacks: {
      overrides: {},
    },
    customAvatars: [],
    chatLexicon: {
      enabled: true,
      extraPhrases: {},
      extraReplies: [],
      semanticFallbackEnabled: false,
      semanticDailyLimit: 2000,
    },
  },
  ui: {
    home: {
      eyebrow: "مجلس طرنيب",
      welcomeTitle: "جاهز للجولة القادمة؟",
      subtitle: "اجمع اللطوش، ارفع الطلب، وكن أول من يصل إلى الهدف.",
      primaryCtaLabel: "ابدأ مباراة جديدة",
      footnote: "خصوم آليون بثلاثة أنماط لعب وإعدادات محفوظة على جهازك.",
      showProgressionCard: true,
      showDailyPuzzleBanner: true,
      showCampaignButton: true,
      showLocalRoomButton: true,
      showRankBadge: true,
      showPwaInstallBanner: true,
      showGuestAuthButton: true,
      enableIntroAnimation: true,
      enableAmbientMotes: true,
      customLogoUrl: null,
      customBackdropUrl: null,
      themeAssets: {
        emerald: { customLogoUrl: null, customBackdropUrl: null },
        sapphire: { customLogoUrl: null, customBackdropUrl: null },
        ishraqa: { customLogoUrl: null, customBackdropUrl: null },
      },
      promoCard: {
        enabled: false,
        id: "promo-default",
        title: "",
        body: "",
        ctaLabel: "",
        actionType: "none",
        actionUrl: "",
        tone: "gold",
      },
    },
    bootSplash: {
      brandTitle: "طرنيب",
      tagline: "مجلس الورق العربي",
      statusTitle: "جارٍ تجهيز الطاولة…",
      statusSubtitle: "ثوانٍ ويبدأ اللعب",
      showTips: false,
      loadingTips: [
        "احفظ أوراق الطرنيب القوية لانتزاع اللطوش الحاسمة.",
        "راقب الأنواع التي نفدت من الخصوم لتعرف متى تقطع.",
        "ارفع طلبك بثقة عندما يكون لديك سند قوي من شريكك.",
      ],
      accentColor: null,
      customLogoUrl: null,
      inAppOverlayMinMs: 0,
    },
    welcomeGate: {
      eyebrow: "مجلس طرنيب",
      title: "أهلًا بك في مجلس طرنيب",
      subtitle: "سجّل حسابك لحفظ تقدّمك وشركائك عبر أجهزتك، أو ابدأ اللعب فورًا كضيف.",
      benefits: [
        { icon: "check", text: "حفظ تلقائي لتقدّمك ومستواك وإنجازاتك" },
        { icon: "globe", text: "مزامنة الشركاء المخصّصين وتطوّرهم بين أجهزتك" },
        { icon: "lock", text: "تقدر تسجّل لاحقًا في أي وقت دون فقدان لعبك" },
      ],
      registerBtnLabel: "إنشاء حساب جديد",
      loginBtnLabel: "تسجيل الدخول",
      guestBtnLabel: "الدخول كضيف",
      guestBtnHint: "العب فورًا — بياناتك محفوظة على هذا الجهاز",
      registrationPausedMessage: "التسجيل موقوف مؤقتًا من الإدارة — يمكنك تسجيل الدخول بحسابك الحالي.",
      deferUntilEngaged: true,
    },
    authPolicy: {
      emailRequirement: "required",
      phoneRequirement: "required",
      fallbackCountryIso: "PS",
      minPasswordLength: 6,
      postRegisterWelcomeNote: "احفظ تقدّمك وشركاءك المخصصين وتنافس في قائمة المتصدرين عبر جميع أجهزتك.",
    },
    rules: {
      extraCards: [],
    },
    tabs: {
      showStatsTab: true,
      showRulesTab: false,
    },
    appThemePolicy: {
      allowPlayerSwitch: true,
      enabledThemes: ["emerald", "sapphire", "ishraqa"],
    },
  },
  appVersion: {
    minSupportedVersion: "1.0.0",
    latestVersion: "1.0.47",
    updateMode: "off",
    androidDownloadUrl: "",
    releaseNotes: "",
  },
  lobbySimulation: {
    simulationEnabled: true,
    botChatEnabled: true,
    allowGuestLobby: true,
    simulatedInGameRoomsMin: 4,
    simulatedInGameRoomsMax: 7,
    simulatedOpenRoomsMin: 2,
    simulatedOpenRoomsMax: 4,
    simulatedAvailablePlayersMin: 6,
    simulatedAvailablePlayersMax: 10,
    autoFillGraceSeconds: 8,
    autoFillStaggerSeconds: 5,
    botInviteAcceptRatePct: 85,
    customRoomNames: [],
    customBotNames: [],
  },
};

const ALLOWED_MUSIC_TRACK_KEYS = new Set([
  "id",
  "title",
  "maqam",
  "subtitle",
  "sourceType",
  "audioUrl",
  "mediaAssetId",
  "enabled",
  "isDefault",
  "unlockLevel",
  "sortOrder",
  "stageTag",
]);
const MUSIC_SOURCE_TYPES: ReadonlySet<string> = new Set(["builtin", "uploaded", "url"]);
const MUSIC_STAGE_TAGS: ReadonlySet<string> = new Set(["any", "home", "match", "tension"]);

const ALLOWED_CUSTOM_AVATAR_KEYS = new Set([
  "id",
  "label",
  "imageUrl",
  "category",
  "audience",
  "enabled",
]);
const CUSTOM_AVATAR_CATEGORIES: ReadonlySet<string> = new Set(["male", "female", "symbolic", "funny"]);
const CUSTOM_AVATAR_AUDIENCES: ReadonlySet<string> = new Set(["both", "member", "partner"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** تطبيع صارم لمقطوعة موسيقية عامة (يطابق `publicMusicTrackSchema` دون zod). */
export function normalizePublicMusicTrack(raw: unknown): PublicMusicTrack | null {
  if (!isRecord(raw)) return null;
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_MUSIC_TRACK_KEYS.has(key)) return null;
  }
  if (typeof raw.id !== "string") return null;
  const id = raw.id.trim();
  if (id.length < 1 || id.length > 64 || !isValidMusicTrackId(id)) return null;

  if (typeof raw.title !== "string") return null;
  const title = raw.title.trim();
  if (title.length < 1 || title.length > 80) return null;

  if (typeof raw.maqam !== "string") return null;
  const maqam = raw.maqam.trim();
  if (maqam.length > 80) return null;

  if (typeof raw.subtitle !== "string") return null;
  const subtitle = raw.subtitle.trim();
  if (subtitle.length > 160) return null;

  if (typeof raw.sourceType !== "string" || !MUSIC_SOURCE_TYPES.has(raw.sourceType)) return null;

  let audioUrl: string | null = null;
  if (raw.audioUrl !== null) {
    if (typeof raw.audioUrl !== "string") return null;
    const trimmedUrl = raw.audioUrl.trim();
    if (trimmedUrl.length > 500 || !isSafePublicOrMediaUrl(trimmedUrl)) return null;
    audioUrl = trimmedUrl;
  }

  let mediaAssetId: string | null = null;
  if (raw.mediaAssetId !== null) {
    if (typeof raw.mediaAssetId !== "string") return null;
    const trimmedAssetId = raw.mediaAssetId.trim();
    if (trimmedAssetId.length < 1 || trimmedAssetId.length > 36) return null;
    mediaAssetId = trimmedAssetId;
  }

  if (typeof raw.enabled !== "boolean" || typeof raw.isDefault !== "boolean") return null;
  if (typeof raw.unlockLevel !== "number" || !Number.isInteger(raw.unlockLevel) || raw.unlockLevel < 1 || raw.unlockLevel > 100) {
    return null;
  }
  if (typeof raw.sortOrder !== "number" || !Number.isInteger(raw.sortOrder) || raw.sortOrder < 0 || raw.sortOrder > 9999) {
    return null;
  }
  if (typeof raw.stageTag !== "string" || !MUSIC_STAGE_TAGS.has(raw.stageTag)) return null;

  return {
    id,
    title,
    maqam,
    subtitle,
    sourceType: raw.sourceType as PublicMusicTrack["sourceType"],
    audioUrl,
    mediaAssetId,
    enabled: raw.enabled,
    isDefault: raw.isDefault,
    unlockLevel: raw.unlockLevel,
    sortOrder: raw.sortOrder,
    stageTag: raw.stageTag as PublicMusicTrack["stageTag"],
  };
}

/** تطبيع صارم لمدخل أفتار مخصص (يطابق `customAvatarEntrySchema` دون zod). */
export function normalizeCustomAvatarEntry(raw: unknown): AdminCustomAvatar | null {
  if (!isRecord(raw)) return null;
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_CUSTOM_AVATAR_KEYS.has(key)) return null;
  }
  if (typeof raw.id !== "string") return null;
  const id = raw.id.trim();
  if (!CUSTOM_AVATAR_ID_RE.test(id)) return null;

  if (typeof raw.label !== "string") return null;
  const label = raw.label.trim();
  if (label.length < 1 || label.length > 32) return null;

  if (typeof raw.imageUrl !== "string") return null;
  const imageUrl = raw.imageUrl.trim();
  if (imageUrl.length > 500 || !isSafePublicOrMediaUrl(imageUrl)) return null;

  if (typeof raw.category !== "string" || !CUSTOM_AVATAR_CATEGORIES.has(raw.category)) return null;
  if (typeof raw.audience !== "string" || !CUSTOM_AVATAR_AUDIENCES.has(raw.audience)) return null;
  if (typeof raw.enabled !== "boolean") return null;

  return {
    id,
    label,
    imageUrl,
    category: raw.category as CustomAvatarCategory,
    audience: raw.audience as CustomAvatarAudience,
    enabled: raw.enabled,
  };
}

function pickBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function pickString(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (trimmed.length === 0) return fallback;
  return trimmed.slice(0, maxLength);
}

function pickOptionalString(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, maxLength);
}

function pickEnum<T extends readonly string[]>(value: unknown, allowed: T, fallback: T[number]): T[number] {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T[number])
    : fallback;
}

function pickInt(value: unknown, allowed: readonly number[], fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && allowed.includes(value) ? value : fallback;
}

function pickXpMultiplier(value: unknown, fallback: number): 1 | 1.25 | 1.5 | 2 {
  return value === 1.25 || value === 1.5 || value === 2 ? value : fallback === 1.25 || fallback === 1.5 || fallback === 2 ? fallback : 1;
}

function pickIsoDatetime(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const ms = Date.parse(value.trim());
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

function pickIntInRange(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isInteger(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function pickNullableMediaUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return isSafePublicOrMediaUrl(trimmed) ? trimmed : null;
}

function pickOptionalHttpsUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (trimmed.length === 0) return "";
  return isSafeHttpsUrl(trimmed) ? trimmed : "";
}

function pickHexColorNullable(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : null;
}

function pickSemver(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return SEMVER_RE.test(trimmed) ? trimmed : fallback;
}

function pickStringList(value: unknown, maxItems: number, maxLen: number, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const item = entry.trim();
    if (item.length === 0) continue;
    out.push(item.slice(0, maxLen));
    if (out.length >= maxItems) break;
  }
  return out;
}

function pickUniqueStringList(value: unknown, maxItems: number, maxLen: number, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const item = entry.trim().slice(0, maxLen).trim();
    if (item.length === 0 || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
    if (out.length >= maxItems) break;
  }
  return out;
}

function pickBlockedWords(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const words: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const word = entry.trim();
    if (word.length === 0 || word.length > 40) continue;
    words.push(word);
    if (words.length >= 200) break;
  }
  return words;
}

/**
 * يحوّل مسودة الكلمات المحظورة (أسطر، فاصلة إنجليزية `,` أو عربية `،`) إلى مصفوفة نظيفة.
 * لا يُستدعى أثناء كل ضغطة مفتاح — يُحفظ النص كما يكتبه المشرف حتى يضغط «حفظ».
 */
export function parseBlockedWordsDraft(text: string): string[] {
  if (typeof text !== "string") return [];
  const words: string[] = [];
  for (const entry of text.split(/[\n,،]+/)) {
    const word = entry.trim();
    if (word.length === 0 || word.length > 40) continue;
    words.push(word);
    if (words.length >= 200) break;
  }
  return words;
}

/**
 * يحوّل مسودة نصية بسطر لكل عنصر (مثل نصائح شاشة التحميل) إلى مصفوفة منظّفة.
 */
export function parseLinesDraft(text: string, maxItems: number, maxLen: number): string[] {
  if (typeof text !== "string") return [];
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    out.push(trimmed.slice(0, maxLen));
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * يحوّل مسودة رقمية إلى عدد صحيح ضمن [min, max]، أو null إن كانت فارغة/غير رقمية/خارج النطاق.
 * لا يقص القيمة تلقائيًا حتى لا يفاجئ المشرف بحفظ رقم مختلف عمّا كتبه.
 */
export function parseDraftIntInRange(text: string, min: number, max: number): number | null {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(value) || value < min || value > max) return null;
  return value;
}

function pickWelcomeBenefits(
  value: unknown,
  fallback: GameAdminUiConfig["welcomeGate"]["benefits"],
): GameAdminUiConfig["welcomeGate"]["benefits"] {
  if (!Array.isArray(value)) return fallback.map((b) => ({ ...b }));
  const items: GameAdminUiConfig["welcomeGate"]["benefits"] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const text = typeof entry.text === "string" ? entry.text.trim().slice(0, 120) : "";
    if (!text) continue;
    const icon = pickEnum(entry.icon, ["check", "globe", "lock"] as const, "check");
    items.push({ icon, text });
    if (items.length >= 5) break;
  }
  return items.length > 0 ? items : fallback.map((b) => ({ ...b }));
}

function pickExtraRuleCards(value: unknown): GameAdminUiConfig["rules"]["extraCards"] {
  if (!Array.isArray(value)) return [];
  const items: GameAdminUiConfig["rules"]["extraCards"] = [];
  for (let i = 0; i < value.length; i++) {
    const entry = value[i];
    if (!isRecord(entry)) continue;
    const title = typeof entry.title === "string" ? entry.title.trim().slice(0, 80) : "";
    const text = typeof entry.text === "string" ? entry.text.trim().slice(0, 500) : "";
    if (!title || !text) continue;
    const id = pickString(entry.id, `rule-extra-${i + 1}`, 48);
    items.push({ id, title, text });
    if (items.length >= 8) break;
  }
  return items;
}

function pickValidMusicTrackId(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return isValidMusicTrackId(trimmed) ? trimmed : fallback;
}

function pickNullableValidTrackId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return isValidMusicTrackId(trimmed) ? trimmed : null;
}

function pickSfxOverrides(value: unknown): GameAdminAudioConfig["sfxOverrides"] {
  if (!isRecord(value)) return {};
  const out: GameAdminAudioConfig["sfxOverrides"] = {};
  for (const cueId of SFX_CUE_IDS) {
    const entry = value[cueId];
    if (!isRecord(entry)) continue;
    const rawScale = typeof entry.volumeScale === "number" && Number.isFinite(entry.volumeScale)
      ? entry.volumeScale
      : 1;
    const volumeScale = Math.round(Math.min(1.5, Math.max(0.2, rawScale)) * 100) / 100;
    const rawRate = typeof entry.playbackRate === "number" && Number.isFinite(entry.playbackRate)
      ? entry.playbackRate
      : 1;
    const playbackRate = Math.round(Math.min(2, Math.max(0.5, rawRate)) * 100) / 100;
    const rawAssetId = typeof entry.mediaAssetId === "string" ? entry.mediaAssetId.trim() : "";
    const mediaAssetId = rawAssetId.length > 0 && rawAssetId.length <= 36 ? rawAssetId : null;
    const customUrl = pickNullableMediaUrl(entry.customUrl);
    out[cueId] = {
      enabled: pickBoolean(entry.enabled, true),
      volumeScale,
      playbackRate,
      customUrl,
      mediaAssetId: customUrl ? mediaAssetId : null,
    };
  }
  return out;
}

function pickFiniteInRange(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(max, Math.max(min, value));
  return Math.round(clamped * 100) / 100;
}

function pickHexColorOptional(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : undefined;
}

function pickRewardOverrides(value: unknown): RewardUnlockOverrides {
  if (!isRecord(value)) return {};
  const out: RewardUnlockOverrides = {};
  for (const id of REWARD_IDS) {
    const entry = value[id];
    if (!isRecord(entry)) continue;
    const level = pickIntInRange(entry.level, 1, 100, -1);
    if (level < 1) continue;
    const label = typeof entry.label === "string" && entry.label.trim().length > 0
      ? entry.label.trim().slice(0, 60)
      : undefined;
    const disabled = typeof entry.disabled === "boolean" ? entry.disabled : undefined;
    const freeForAll = typeof entry.freeForAll === "boolean" ? entry.freeForAll : undefined;
    out[id] = {
      level,
      ...(label !== undefined ? { label } : {}),
      ...(disabled !== undefined ? { disabled } : {}),
      ...(freeForAll !== undefined ? { freeForAll } : {}),
    };
  }
  return out;
}

function pickThemePackOverrides(value: unknown): ThemePackOverrides {
  if (!isRecord(value)) return {};
  const out: ThemePackOverrides = {};
  for (const id of THEME_PACK_IDS) {
    const entry = value[id];
    if (!isRecord(entry)) continue;
    const label = typeof entry.label === "string" && entry.label.trim().length > 0
      ? entry.label.trim().slice(0, 40)
      : undefined;
    const screen = pickHexColorOptional(entry.screen);
    const table = pickHexColorOptional(entry.table);
    const border = pickHexColorOptional(entry.border);
    const accent = pickHexColorOptional(entry.accent);
    if (
      label === undefined &&
      screen === undefined &&
      table === undefined &&
      border === undefined &&
      accent === undefined
    ) {
      continue;
    }
    out[id] = {
      ...(label !== undefined ? { label } : {}),
      ...(screen !== undefined ? { screen } : {}),
      ...(table !== undefined ? { table } : {}),
      ...(border !== undefined ? { border } : {}),
      ...(accent !== undefined ? { accent } : {}),
    };
  }
  return out;
}

function pickCardBackArtOverrides(value: unknown): CardBackArtOverrides {
  if (!isRecord(value)) return {};
  const out: CardBackArtOverrides = {};
  for (const id of CARD_BACK_IDS) {
    const entry = value[id];
    if (!isRecord(entry)) continue;
    const label = typeof entry.label === "string" && entry.label.trim().length > 0
      ? entry.label.trim().slice(0, 40)
      : undefined;
    const customImageUrl = pickNullableMediaUrl(entry.customImageUrl);
    if (label === undefined && customImageUrl === null) continue;
    out[id] = {
      ...(label !== undefined ? { label } : {}),
      customImageUrl,
    };
  }
  return out;
}

function pickRegexIdList(value: unknown, regex: RegExp, maxItems: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!regex.test(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function pickChallengeOverrides(value: unknown): ChallengesAdminConfig["overrides"] {
  if (!isRecord(value)) return {};
  const out: ChallengesAdminConfig["overrides"] = {};
  for (const [rawId, entry] of Object.entries(value)) {
    const id = rawId.trim();
    if (!CHALLENGE_ID_RE.test(id) || !isRecord(entry)) continue;
    const title = typeof entry.title === "string" && entry.title.trim().length > 0
      ? entry.title.trim().slice(0, 80)
      : undefined;
    const target = typeof entry.target === "number" && Number.isInteger(entry.target)
      ? Math.min(50, Math.max(1, entry.target))
      : undefined;
    const xp = typeof entry.xp === "number" && Number.isInteger(entry.xp)
      ? Math.min(1000, Math.max(5, entry.xp))
      : undefined;
    if (title === undefined && target === undefined && xp === undefined) continue;
    out[id] = {
      ...(title !== undefined ? { title } : {}),
      ...(target !== undefined ? { target } : {}),
      ...(xp !== undefined ? { xp } : {}),
    };
  }
  return out;
}

function pickCampaignStageOverrides(value: unknown): CampaignAdminConfig["stageOverrides"] {
  if (!isRecord(value)) return {};
  const out: CampaignAdminConfig["stageOverrides"] = {};
  for (const id of CAMPAIGN_STAGE_IDS_ADMIN) {
    const entry = value[id];
    if (!isRecord(entry)) continue;
    const title = typeof entry.title === "string" && entry.title.trim().length > 0
      ? entry.title.trim().slice(0, 60)
      : undefined;
    const subtitle = typeof entry.subtitle === "string"
      ? entry.subtitle.trim().slice(0, 120)
      : undefined;
    const tip = typeof entry.tip === "string"
      ? entry.tip.trim().slice(0, 200)
      : undefined;
    const targetScore = entry.targetScore === 31 || entry.targetScore === 41 ? entry.targetScore : undefined;
    const aiLevel = entry.aiLevel === "مبتدئ" || entry.aiLevel === "متوازن" || entry.aiLevel === "خبير"
      ? entry.aiLevel
      : undefined;
    const aiStyle = entry.aiStyle === "حذر" || entry.aiStyle === "متوازن" || entry.aiStyle === "مبادر"
      ? entry.aiStyle
      : undefined;
    const firstClearXp = typeof entry.firstClearXp === "number" && Number.isInteger(entry.firstClearXp)
      ? Math.min(1000, Math.max(0, entry.firstClearXp))
      : undefined;
    const starBonusXp = typeof entry.starBonusXp === "number" && Number.isInteger(entry.starBonusXp)
      ? Math.min(300, Math.max(0, entry.starBonusXp))
      : undefined;
    if (
      title === undefined &&
      subtitle === undefined &&
      tip === undefined &&
      targetScore === undefined &&
      aiLevel === undefined &&
      aiStyle === undefined &&
      firstClearXp === undefined &&
      starBonusXp === undefined
    ) {
      continue;
    }
    out[id] = {
      ...(title !== undefined ? { title } : {}),
      ...(subtitle !== undefined ? { subtitle } : {}),
      ...(tip !== undefined ? { tip } : {}),
      ...(targetScore !== undefined ? { targetScore } : {}),
      ...(aiLevel !== undefined ? { aiLevel } : {}),
      ...(aiStyle !== undefined ? { aiStyle } : {}),
      ...(firstClearXp !== undefined ? { firstClearXp } : {}),
      ...(starBonusXp !== undefined ? { starBonusXp } : {}),
    };
  }
  return out;
}

function pickPersonaOverrides(value: unknown): PersonasAdminConfig["overrides"] {
  if (!isRecord(value)) return {};
  const out: PersonasAdminConfig["overrides"] = {};
  for (const id of CORE_PERSONA_IDS) {
    const entry = value[id];
    if (!isRecord(entry)) continue;
    const enabled = typeof entry.enabled === "boolean" ? entry.enabled : undefined;
    const name = typeof entry.name === "string" && entry.name.trim().length > 0
      ? entry.name.trim().slice(0, 30)
      : undefined;
    const title = typeof entry.title === "string" && entry.title.trim().length > 0
      ? entry.title.trim().slice(0, 30)
      : undefined;
    const description = typeof entry.description === "string" && entry.description.trim().length > 0
      ? entry.description.trim().slice(0, 180)
      : undefined;
    const bidBias = typeof entry.bidBias === "number" && Number.isFinite(entry.bidBias)
      ? Math.round(Math.min(1.5, Math.max(-1.5, entry.bidBias)) * 100) / 100
      : undefined;
    const hasAvatarKey = Object.hasOwn(entry, "customAvatarUrl");
    const customAvatarUrl = hasAvatarKey ? pickNullableMediaUrl(entry.customAvatarUrl) : undefined;
    if (
      enabled === undefined &&
      name === undefined &&
      title === undefined &&
      description === undefined &&
      bidBias === undefined &&
      !hasAvatarKey
    ) {
      continue;
    }
    out[id] = {
      ...(enabled !== undefined ? { enabled } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(bidBias !== undefined ? { bidBias } : {}),
      ...(hasAvatarKey ? { customAvatarUrl } : {}),
    };
  }
  return out;
}

function pickEmotePackOverrides(value: unknown): EmotePacksAdminConfig["overrides"] {
  if (!isRecord(value)) return {};
  const out: EmotePacksAdminConfig["overrides"] = {};
  for (const id of EMOTE_PACK_IDS) {
    const entry = value[id];
    if (!isRecord(entry)) continue;
    const title = typeof entry.title === "string" && entry.title.trim().length > 0
      ? entry.title.trim().slice(0, 24)
      : undefined;
    const unlockLevel = typeof entry.unlockLevel === "number" && Number.isInteger(entry.unlockLevel)
      ? Math.min(100, Math.max(1, entry.unlockLevel))
      : undefined;
    const disabled = id === "council"
      ? false
      : typeof entry.disabled === "boolean"
        ? entry.disabled
        : undefined;
    let customChips: { label: string; text: string; emoji: string }[] | undefined;
    if (Array.isArray(entry.customChips)) {
      const chips: { label: string; text: string; emoji: string }[] = [];
      for (const rawChip of entry.customChips) {
        if (!isRecord(rawChip)) continue;
        const label = typeof rawChip.label === "string" ? rawChip.label.trim().slice(0, 20) : "";
        const text = typeof rawChip.text === "string" ? rawChip.text.trim().slice(0, 60) : "";
        const emoji = typeof rawChip.emoji === "string" ? rawChip.emoji.trim().slice(0, 8) : "";
        if (!label || !text || !emoji) continue;
        chips.push({ label, text, emoji });
        if (chips.length >= 8) break;
      }
      if (chips.length > 0) customChips = chips;
    }
    if (
      title === undefined &&
      unlockLevel === undefined &&
      disabled === undefined &&
      customChips === undefined
    ) {
      continue;
    }
    out[id] = {
      ...(title !== undefined ? { title } : {}),
      ...(unlockLevel !== undefined ? { unlockLevel } : {}),
      ...(disabled !== undefined ? { disabled } : {}),
      ...(customChips !== undefined ? { customChips } : {}),
    };
  }
  return out;
}

/**
 * دمج آمن ونقي لأي كائن جزئي/قديم/تالف مع الإعدادات الافتراضية.
 * لا يرمي استثناءات أبداً: كل حقل غير صالح يعود لقيمته الافتراضية.
 */
export function normalizeGameAdminConfig(raw: unknown): GameAdminConfig {
  const defaults = DEFAULT_GAME_ADMIN_CONFIG;
  if (!isRecord(raw)) {
    return JSON.parse(JSON.stringify(defaults)) as GameAdminConfig;
  }
  const maintenance = isRecord(raw.maintenance) ? raw.maintenance : {};
  const announcement = isRecord(raw.announcement) ? raw.announcement : {};
  const features = isRecord(raw.features) ? raw.features : {};
  const d = isRecord(raw.defaults) ? raw.defaults : {};
  const ev = isRecord(raw.events) ? raw.events : {};
  const limits = isRecord(raw.limits) ? raw.limits : {};
  const moderation = isRecord(raw.moderation) ? raw.moderation : {};
  const audio = isRecord(raw.audio) ? raw.audio : {};
  const stageRouting = isRecord(audio.stageMusicRouting) ? audio.stageMusicRouting : {};
  const ui = isRecord(raw.ui) ? raw.ui : {};
  const uiHome = isRecord(ui.home) ? ui.home : {};
  const uiThemeAssets = isRecord(uiHome.themeAssets) ? uiHome.themeAssets : {};
  const uiThemeEmerald = isRecord(uiThemeAssets.emerald) ? uiThemeAssets.emerald : {};
  const uiThemeSapphire = isRecord(uiThemeAssets.sapphire) ? uiThemeAssets.sapphire : {};
  const uiThemeIshraqa = isRecord(uiThemeAssets.ishraqa) ? uiThemeAssets.ishraqa : {};
  const uiPromo = isRecord(uiHome.promoCard) ? uiHome.promoCard : {};
  const uiBoot = isRecord(ui.bootSplash) ? ui.bootSplash : {};
  const uiWelcome = isRecord(ui.welcomeGate) ? ui.welcomeGate : {};
  const uiAuth = isRecord(ui.authPolicy) ? ui.authPolicy : {};
  const uiRules = isRecord(ui.rules) ? ui.rules : {};
  const uiTabs = isRecord(ui.tabs) ? ui.tabs : {};
  const uiThemePolicy = isRecord(ui.appThemePolicy) ? ui.appThemePolicy : {};
  const appVer = isRecord(raw.appVersion) ? raw.appVersion : {};
  const progression = isRecord(raw.progression) ? raw.progression : {};
  const xpEcon = isRecord(progression.xpEconomy) ? progression.xpEconomy : {};
  const xpDiff = isRecord(xpEcon.difficultyMultiplier) ? xpEcon.difficultyMultiplier : {};
  const unlockMatrix = isRecord(progression.unlockMatrix) ? progression.unlockMatrix : {};
  const cosmeticCust = isRecord(progression.cosmeticCustomization) ? progression.cosmeticCustomization : {};
  const challenges = isRecord(progression.challenges) ? progression.challenges : {};
  const content = isRecord(raw.content) ? raw.content : {};
  const campaign = isRecord(content.campaign) ? content.campaign : {};
  const puzzles = isRecord(content.puzzles) ? content.puzzles : {};
  const personas = isRecord(content.personas) ? content.personas : {};
  const emotePacks = isRecord(content.emotePacks) ? content.emotePacks : {};
  const lobbySim = isRecord(raw.lobbySimulation) ? raw.lobbySimulation : {};

  const simulatedInGameRoomsMin = pickIntInRange(
    lobbySim.simulatedInGameRoomsMin,
    0,
    15,
    defaults.lobbySimulation.simulatedInGameRoomsMin,
  );
  const simulatedInGameRoomsMax = Math.max(
    simulatedInGameRoomsMin,
    pickIntInRange(
      lobbySim.simulatedInGameRoomsMax,
      0,
      15,
      defaults.lobbySimulation.simulatedInGameRoomsMax,
    ),
  );
  const simulatedOpenRoomsMin = pickIntInRange(
    lobbySim.simulatedOpenRoomsMin,
    0,
    8,
    defaults.lobbySimulation.simulatedOpenRoomsMin,
  );
  const simulatedOpenRoomsMax = Math.max(
    simulatedOpenRoomsMin,
    pickIntInRange(
      lobbySim.simulatedOpenRoomsMax,
      0,
      8,
      defaults.lobbySimulation.simulatedOpenRoomsMax,
    ),
  );
  const simulatedAvailablePlayersMin = pickIntInRange(
    lobbySim.simulatedAvailablePlayersMin,
    0,
    20,
    defaults.lobbySimulation.simulatedAvailablePlayersMin,
  );
  const simulatedAvailablePlayersMax = Math.max(
    simulatedAvailablePlayersMin,
    pickIntInRange(
      lobbySim.simulatedAvailablePlayersMax,
      0,
      20,
      defaults.lobbySimulation.simulatedAvailablePlayersMax,
    ),
  );

  const musicVolumeRaw = typeof d.musicVolume === "number" && Number.isFinite(d.musicVolume)
    ? Math.round(d.musicVolume)
    : defaults.defaults.musicVolume;

  const musicMaxCapRaw = typeof audio.musicMaxVolumeCap === "number" && Number.isFinite(audio.musicMaxVolumeCap)
    ? Math.round(audio.musicMaxVolumeCap)
    : defaults.audio.musicMaxVolumeCap;

  const fallbackIsoRaw = typeof uiAuth.fallbackCountryIso === "string"
    ? uiAuth.fallbackCountryIso.trim().toUpperCase()
    : defaults.ui.authPolicy.fallbackCountryIso;
  const fallbackCountryIso = /^[A-Z]{2}$/.test(fallbackIsoRaw)
    ? fallbackIsoRaw
    : defaults.ui.authPolicy.fallbackCountryIso;

  const hadIshraqaAssetSlot = Object.prototype.hasOwnProperty.call(uiThemeAssets, "ishraqa");
  const normalizedEnabled = normalizeEnabledThemesList(uiThemePolicy.enabledThemes);
  const effectiveAllowSwitch = pickBoolean(
    uiThemePolicy.allowPlayerSwitch,
    defaults.ui.appThemePolicy.allowPlayerSwitch,
  );
  const upgradedEnabledThemes =
    !hadIshraqaAssetSlot &&
    effectiveAllowSwitch &&
    normalizedEnabled.length === 2 &&
    normalizedEnabled.includes("emerald") &&
    normalizedEnabled.includes("sapphire")
      ? [...normalizedEnabled, "ishraqa" as const]
      : normalizedEnabled;

  return {
    maintenance: {
      enabled: pickBoolean(maintenance.enabled, defaults.maintenance.enabled),
      message: pickString(maintenance.message, defaults.maintenance.message, 300),
      startsAt: pickIsoDatetime(maintenance.startsAt),
      endsAt: pickIsoDatetime(maintenance.endsAt),
    },
    announcement: {
      enabled: pickBoolean(announcement.enabled, defaults.announcement.enabled),
      id: pickString(announcement.id, defaults.announcement.id, 48),
      title: pickOptionalString(announcement.title, "", 80),
      message: pickOptionalString(announcement.message, "", 280),
      tone: pickEnum(announcement.tone, BANNER_TONE_IDS, "gold"),
      dismissible: pickBoolean(announcement.dismissible, defaults.announcement.dismissible),
      startsAt: pickIsoDatetime(announcement.startsAt),
      endsAt: pickIsoDatetime(announcement.endsAt),
    },
    features: {
      networkRoomsEnabled: pickBoolean(features.networkRoomsEnabled, true),
      customPartnerSyncEnabled: pickBoolean(features.customPartnerSyncEnabled, true),
      customPartnerTrainingEnabled: pickBoolean(features.customPartnerTrainingEnabled, true),
      campaignEnabled: pickBoolean(features.campaignEnabled, true),
      dailyPuzzlesEnabled: pickBoolean(features.dailyPuzzlesEnabled, true),
      leaderboardEnabled: pickBoolean(features.leaderboardEnabled, true),
      roomChatEnabled: pickBoolean(features.roomChatEnabled, true),
      registrationEnabled: pickBoolean(features.registrationEnabled, true),
      guestPlayEnabled: pickBoolean(features.guestPlayEnabled, true),
      welcomeGateEnabled: pickBoolean(features.welcomeGateEnabled, true),
      livingLobbyEnabled: pickBoolean(features.livingLobbyEnabled, true),
    },
    defaults: {
      targetScore: pickInt(d.targetScore, [31, 41, 61], 31) as 31 | 41 | 61,
      turnTimerSeconds: pickInt(d.turnTimerSeconds, [0, 30, 45, 60], 0) as 0 | 30 | 45 | 60,
      aiLevel: pickEnum(d.aiLevel, ["مبتدئ", "متوازن", "خبير"] as const, "متوازن"),
      aiStyle: pickEnum(d.aiStyle, ["حذر", "متوازن", "مبادر"] as const, "متوازن"),
      appTheme: pickEnum(d.appTheme, APP_THEME_IDS, "emerald"),
      themePack: pickEnum(d.themePack, ["classic", "cafe", "midnight", "majesty", "ishraqa"] as const, "classic"),
      unifyTablePackAcrossThemes: pickBoolean(d.unifyTablePackAcrossThemes, false),
      cardBackOverride: pickEnum(d.cardBackOverride, ADMIN_DEFAULT_CARD_BACK_OPTIONS, "auto"),
      cardFaceColor: pickEnum(d.cardFaceColor, ["ivory", "white"] as const, "ivory"),
      cardFaceStyle: pickEnum(d.cardFaceStyle, ["auto", "majlis", "illustrated"] as const, "auto"),
      animationSpeed: pickEnum(d.animationSpeed, ["هادئة", "متوازنة", "سريعة"] as const, "متوازنة"),
      reduceMotion: pickBoolean(d.reduceMotion, false),
      soundEnabled: pickBoolean(d.soundEnabled, defaults.defaults.soundEnabled),
      soundProfile: pickEnum(d.soundProfile, ["هادئة", "متوازنة", "بارزة"] as const, defaults.defaults.soundProfile),
      ambientAudioEnabled: pickBoolean(d.ambientAudioEnabled, defaults.defaults.ambientAudioEnabled),
      hapticsEnabled: pickBoolean(d.hapticsEnabled, defaults.defaults.hapticsEnabled),
      contractHapticsEnabled: pickBoolean(d.contractHapticsEnabled, defaults.defaults.contractHapticsEnabled),
      contractHapticsStrength: pickEnum(
        d.contractHapticsStrength,
        ["هادئة", "متوازنة", "بارزة"] as const,
        defaults.defaults.contractHapticsStrength,
      ),
      musicEnabled: pickBoolean(d.musicEnabled, true),
      musicTrack: pickValidMusicTrackId(d.musicTrack, defaults.defaults.musicTrack),
      musicVolume: Math.min(100, Math.max(0, musicVolumeRaw)),
      musicPlacement: pickEnum(d.musicPlacement, ["always", "homeOnly", "matchOnly"] as const, "always"),
      musicAutoDuck: pickBoolean(d.musicAutoDuck, defaults.defaults.musicAutoDuck),
      fontTheme: pickEnum(d.fontTheme, ["plex", "noto", "plex-cairo"] as const, defaults.defaults.fontTheme),
      cardPipSize: pickEnum(d.cardPipSize, ["small", "medium", "large"] as const, defaults.defaults.cardPipSize),
      cardEmblemSize: pickEnum(
        d.cardEmblemSize,
        ["small", "medium", "large"] as const,
        defaults.defaults.cardEmblemSize,
      ),
      cardFanCurve: pickEnum(d.cardFanCurve, ["gentle", "balanced", "deep"] as const, defaults.defaults.cardFanCurve),
      tableTextSize: pickEnum(d.tableTextSize, ["normal", "large"] as const, defaults.defaults.tableTextSize),
      opponentCardDensity: pickEnum(
        d.opponentCardDensity,
        ["compact", "balanced", "spacious"] as const,
        defaults.defaults.opponentCardDensity,
      ),
      showStrengthIndicator: pickBoolean(d.showStrengthIndicator, defaults.defaults.showStrengthIndicator),
      showOpponentProfileCards: pickBoolean(d.showOpponentProfileCards, defaults.defaults.showOpponentProfileCards),
      showTrickAdvanceNotice: pickBoolean(d.showTrickAdvanceNotice, defaults.defaults.showTrickAdvanceNotice),
      chatDensity: pickEnum(d.chatDensity, ["هادئ", "متوازن", "حيوي"] as const, "متوازن"),
      dynamicBubblePlacement: pickBoolean(d.dynamicBubblePlacement, false),
    },
    events: {
      xpMultiplier: pickXpMultiplier(ev.xpMultiplier, defaults.events.xpMultiplier),
      label: pickOptionalString(ev.label, "", 80),
      startsAt: pickIsoDatetime(ev.startsAt),
      endsAt: pickIsoDatetime(ev.endsAt),
    },
    limits: {
      maxConcurrentRooms: pickIntInRange(
        limits.maxConcurrentRooms,
        1,
        1000,
        defaults.limits.maxConcurrentRooms,
      ),
      shortCodeTtlMinutes: pickIntInRange(
        limits.shortCodeTtlMinutes,
        5,
        180,
        defaults.limits.shortCodeTtlMinutes,
      ),
    },
    moderation: {
      blockedWords: pickBlockedWords(moderation.blockedWords),
      friendChatMinIntervalMs: pickIntInRange(
        moderation.friendChatMinIntervalMs,
        500,
        15_000,
        defaults.moderation.friendChatMinIntervalMs,
      ),
      friendChatMaxPerWindow: pickIntInRange(
        moderation.friendChatMaxPerWindow,
        1,
        20,
        defaults.moderation.friendChatMaxPerWindow,
      ),
    },
    audio: {
      musicGlobalMute: pickBoolean(audio.musicGlobalMute, defaults.audio.musicGlobalMute),
      hideMusicControlsForPlayers: pickBoolean(
        audio.hideMusicControlsForPlayers,
        defaults.audio.hideMusicControlsForPlayers,
      ),
      musicMaxVolumeCap: Math.min(100, Math.max(0, musicMaxCapRaw)),
      musicPlaybackRate: pickFiniteInRange(
        audio.musicPlaybackRate,
        0.5,
        1.5,
        defaults.audio.musicPlaybackRate,
      ),
      musicAutoDuckIntensity: pickEnum(
        audio.musicAutoDuckIntensity,
        ["soft", "balanced", "strong"] as const,
        defaults.audio.musicAutoDuckIntensity,
      ),
      stageMusicRouting: {
        enabled: pickBoolean(stageRouting.enabled, defaults.audio.stageMusicRouting.enabled),
        homeTrackId: pickNullableValidTrackId(stageRouting.homeTrackId),
        matchTrackId: pickNullableValidTrackId(stageRouting.matchTrackId),
        tensionTrackId: pickNullableValidTrackId(stageRouting.tensionTrackId),
      },
      sfxGlobalEnabled: pickBoolean(audio.sfxGlobalEnabled, defaults.audio.sfxGlobalEnabled),
      sfxOverrides: pickSfxOverrides(audio.sfxOverrides),
    },
    ui: {
      home: {
        eyebrow: pickString(uiHome.eyebrow, defaults.ui.home.eyebrow, 40),
        welcomeTitle: pickString(uiHome.welcomeTitle, defaults.ui.home.welcomeTitle, 80),
        subtitle: pickOptionalString(uiHome.subtitle, defaults.ui.home.subtitle, 160),
        primaryCtaLabel: pickString(uiHome.primaryCtaLabel, defaults.ui.home.primaryCtaLabel, 48),
        footnote: pickOptionalString(uiHome.footnote, defaults.ui.home.footnote, 160),
        showProgressionCard: pickBoolean(uiHome.showProgressionCard, defaults.ui.home.showProgressionCard),
        showDailyPuzzleBanner: pickBoolean(uiHome.showDailyPuzzleBanner, defaults.ui.home.showDailyPuzzleBanner),
        showCampaignButton: pickBoolean(uiHome.showCampaignButton, defaults.ui.home.showCampaignButton),
        showLocalRoomButton: pickBoolean(uiHome.showLocalRoomButton, defaults.ui.home.showLocalRoomButton),
        showRankBadge: pickBoolean(uiHome.showRankBadge, defaults.ui.home.showRankBadge),
        showPwaInstallBanner: pickBoolean(uiHome.showPwaInstallBanner, defaults.ui.home.showPwaInstallBanner),
        showGuestAuthButton: pickBoolean(uiHome.showGuestAuthButton, defaults.ui.home.showGuestAuthButton),
        enableIntroAnimation: pickBoolean(uiHome.enableIntroAnimation, defaults.ui.home.enableIntroAnimation),
        enableAmbientMotes: pickBoolean(uiHome.enableAmbientMotes, defaults.ui.home.enableAmbientMotes),
        customLogoUrl: pickNullableMediaUrl(uiHome.customLogoUrl),
        customBackdropUrl: pickNullableMediaUrl(uiHome.customBackdropUrl),
        themeAssets: {
          emerald: {
            customLogoUrl: pickNullableMediaUrl(uiThemeEmerald.customLogoUrl),
            customBackdropUrl: pickNullableMediaUrl(uiThemeEmerald.customBackdropUrl),
          },
          sapphire: {
            customLogoUrl: pickNullableMediaUrl(uiThemeSapphire.customLogoUrl),
            customBackdropUrl: pickNullableMediaUrl(uiThemeSapphire.customBackdropUrl),
          },
          ishraqa: {
            customLogoUrl: pickNullableMediaUrl(uiThemeIshraqa.customLogoUrl),
            customBackdropUrl: pickNullableMediaUrl(uiThemeIshraqa.customBackdropUrl),
          },
        },
        promoCard: {
          enabled: pickBoolean(uiPromo.enabled, defaults.ui.home.promoCard.enabled),
          id: pickString(uiPromo.id, defaults.ui.home.promoCard.id, 48),
          title: pickOptionalString(uiPromo.title, "", 80),
          body: pickOptionalString(uiPromo.body, "", 240),
          ctaLabel: pickOptionalString(uiPromo.ctaLabel, "", 40),
          actionType: pickEnum(
            uiPromo.actionType,
            ["none", "url", "campaign", "puzzle", "account"] as const,
            "none",
          ),
          actionUrl: pickOptionalHttpsUrl(uiPromo.actionUrl),
          tone: pickEnum(uiPromo.tone, BANNER_TONE_IDS, "gold"),
        },
      },
      bootSplash: {
        brandTitle: pickString(uiBoot.brandTitle, defaults.ui.bootSplash.brandTitle, 40),
        tagline: pickOptionalString(uiBoot.tagline, defaults.ui.bootSplash.tagline, 80),
        statusTitle: pickString(uiBoot.statusTitle, defaults.ui.bootSplash.statusTitle, 60),
        statusSubtitle: pickOptionalString(uiBoot.statusSubtitle, defaults.ui.bootSplash.statusSubtitle, 80),
        showTips: pickBoolean(uiBoot.showTips, defaults.ui.bootSplash.showTips),
        loadingTips: pickStringList(uiBoot.loadingTips, 20, 140, defaults.ui.bootSplash.loadingTips),
        accentColor: pickHexColorNullable(uiBoot.accentColor),
        customLogoUrl: pickNullableMediaUrl(uiBoot.customLogoUrl),
        inAppOverlayMinMs: pickIntInRange(
          uiBoot.inAppOverlayMinMs,
          0,
          2500,
          defaults.ui.bootSplash.inAppOverlayMinMs,
        ),
      },
      welcomeGate: {
        eyebrow: pickString(uiWelcome.eyebrow, defaults.ui.welcomeGate.eyebrow, 40),
        title: pickString(uiWelcome.title, defaults.ui.welcomeGate.title, 80),
        subtitle: pickOptionalString(uiWelcome.subtitle, defaults.ui.welcomeGate.subtitle, 220),
        benefits: pickWelcomeBenefits(uiWelcome.benefits, defaults.ui.welcomeGate.benefits),
        registerBtnLabel: pickString(uiWelcome.registerBtnLabel, defaults.ui.welcomeGate.registerBtnLabel, 48),
        loginBtnLabel: pickString(uiWelcome.loginBtnLabel, defaults.ui.welcomeGate.loginBtnLabel, 48),
        guestBtnLabel: pickString(uiWelcome.guestBtnLabel, defaults.ui.welcomeGate.guestBtnLabel, 48),
        guestBtnHint: pickOptionalString(uiWelcome.guestBtnHint, defaults.ui.welcomeGate.guestBtnHint, 100),
        registrationPausedMessage: pickOptionalString(
          uiWelcome.registrationPausedMessage,
          defaults.ui.welcomeGate.registrationPausedMessage,
          200,
        ),
        deferUntilEngaged: pickBoolean(
          uiWelcome.deferUntilEngaged,
          defaults.ui.welcomeGate.deferUntilEngaged,
        ),
      },
      authPolicy: {
        emailRequirement: pickEnum(
          uiAuth.emailRequirement,
          ["required", "optional", "hidden"] as const,
          defaults.ui.authPolicy.emailRequirement,
        ),
        phoneRequirement: pickEnum(
          uiAuth.phoneRequirement,
          ["required", "optional", "hidden"] as const,
          defaults.ui.authPolicy.phoneRequirement,
        ),
        fallbackCountryIso,
        minPasswordLength: pickIntInRange(
          uiAuth.minPasswordLength,
          6,
          12,
          defaults.ui.authPolicy.minPasswordLength,
        ),
        postRegisterWelcomeNote: pickOptionalString(
          uiAuth.postRegisterWelcomeNote,
          defaults.ui.authPolicy.postRegisterWelcomeNote,
          200,
        ),
      },
      rules: {
        extraCards: pickExtraRuleCards(uiRules.extraCards),
      },
      tabs: {
        showStatsTab: pickBoolean(uiTabs.showStatsTab, defaults.ui.tabs.showStatsTab),
        showRulesTab: pickBoolean(uiTabs.showRulesTab, defaults.ui.tabs.showRulesTab),
      },
      appThemePolicy: {
        allowPlayerSwitch: effectiveAllowSwitch,
        enabledThemes: upgradedEnabledThemes,
      },
    },
    appVersion: {
      minSupportedVersion: pickSemver(appVer.minSupportedVersion, defaults.appVersion.minSupportedVersion),
      latestVersion: pickSemver(appVer.latestVersion, defaults.appVersion.latestVersion),
      updateMode: pickEnum(appVer.updateMode, ["off", "optional", "force"] as const, "off"),
      androidDownloadUrl: pickOptionalHttpsUrl(appVer.androidDownloadUrl),
      releaseNotes: pickOptionalString(appVer.releaseNotes, "", 400),
    },
    progression: {
      xpEconomy: {
        roundCompletionXp: pickIntInRange(
          xpEcon.roundCompletionXp,
          0,
          100,
          defaults.progression.xpEconomy.roundCompletionXp,
        ),
        matchWinXp: pickIntInRange(xpEcon.matchWinXp, 0, 300, defaults.progression.xpEconomy.matchWinXp),
        bidBaseBonusXp: pickIntInRange(xpEcon.bidBaseBonusXp, 0, 100, defaults.progression.xpEconomy.bidBaseBonusXp),
        bidPerStepBonusXp: pickIntInRange(
          xpEcon.bidPerStepBonusXp,
          0,
          50,
          defaults.progression.xpEconomy.bidPerStepBonusXp,
        ),
        difficultyMultiplier: {
          beginner: pickFiniteInRange(
            xpDiff.beginner,
            0.5,
            3,
            defaults.progression.xpEconomy.difficultyMultiplier.beginner,
          ),
          balanced: pickFiniteInRange(
            xpDiff.balanced,
            0.5,
            3,
            defaults.progression.xpEconomy.difficultyMultiplier.balanced,
          ),
          expert: pickFiniteInRange(
            xpDiff.expert,
            0.5,
            3,
            defaults.progression.xpEconomy.difficultyMultiplier.expert,
          ),
        },
        roomMultiplier: pickFiniteInRange(xpEcon.roomMultiplier, 0.5, 3, defaults.progression.xpEconomy.roomMultiplier),
        streakBaseXp: pickIntInRange(xpEcon.streakBaseXp, 0, 100, defaults.progression.xpEconomy.streakBaseXp),
        streakStepXp: pickIntInRange(xpEcon.streakStepXp, 0, 50, defaults.progression.xpEconomy.streakStepXp),
        streakMaxSteps: pickIntInRange(xpEcon.streakMaxSteps, 1, 14, defaults.progression.xpEconomy.streakMaxSteps),
        levelBaseXp: pickIntInRange(xpEcon.levelBaseXp, 50, 500, defaults.progression.xpEconomy.levelBaseXp),
        levelStepXp: pickIntInRange(xpEcon.levelStepXp, 10, 200, defaults.progression.xpEconomy.levelStepXp),
      },
      unlockMatrix: {
        rewardOverrides: pickRewardOverrides(unlockMatrix.rewardOverrides),
      },
      cosmeticCustomization: {
        themePackOverrides: pickThemePackOverrides(cosmeticCust.themePackOverrides),
        cardBackArtOverrides: pickCardBackArtOverrides(cosmeticCust.cardBackArtOverrides),
      },
      challenges: {
        xpScale: pickFiniteInRange(challenges.xpScale, 0.5, 3, defaults.progression.challenges.xpScale),
        pinnedDailyIds: pickRegexIdList(challenges.pinnedDailyIds, CHALLENGE_ID_RE, 3),
        pinnedWeeklyId:
          typeof challenges.pinnedWeeklyId === "string" && CHALLENGE_ID_RE.test(challenges.pinnedWeeklyId.trim())
            ? challenges.pinnedWeeklyId.trim()
            : null,
        disabledIds: pickRegexIdList(challenges.disabledIds, CHALLENGE_ID_RE, 20),
        overrides: pickChallengeOverrides(challenges.overrides),
      },
    },
    content: {
      campaign: {
        xpScale: pickFiniteInRange(campaign.xpScale, 0.5, 3, defaults.content.campaign.xpScale),
        unlockAllStages: pickBoolean(campaign.unlockAllStages, defaults.content.campaign.unlockAllStages),
        stageOverrides: pickCampaignStageOverrides(campaign.stageOverrides),
      },
      puzzles: {
        dailyXpFirstTry: pickIntInRange(puzzles.dailyXpFirstTry, 0, 300, defaults.content.puzzles.dailyXpFirstTry),
        dailyXpRetry: pickIntInRange(puzzles.dailyXpRetry, 0, 200, defaults.content.puzzles.dailyXpRetry),
        archiveXp: pickIntInRange(puzzles.archiveXp, 0, 200, defaults.content.puzzles.archiveXp),
        featuredPuzzleId:
          typeof puzzles.featuredPuzzleId === "string" && PUZZLE_ID_RE.test(puzzles.featuredPuzzleId.trim())
            ? puzzles.featuredPuzzleId.trim()
            : null,
        disabledPuzzleIds: pickRegexIdList(puzzles.disabledPuzzleIds, PUZZLE_ID_RE, 21),
      },
      personas: {
        overrides: pickPersonaOverrides(personas.overrides),
      },
      emotePacks: {
        overrides: pickEmotePackOverrides(emotePacks.overrides),
      },
      customAvatars: Array.isArray(content.customAvatars)
        ? content.customAvatars
            .slice(0, 40)
            .map((rawAvatar) => normalizeCustomAvatarEntry(rawAvatar))
            .filter((entry): entry is AdminCustomAvatar => entry !== null)
        : [],
      chatLexicon: normalizeChatLexiconConfig(content.chatLexicon),
    },
    lobbySimulation: {
      simulationEnabled: pickBoolean(lobbySim.simulationEnabled, defaults.lobbySimulation.simulationEnabled),
      botChatEnabled: pickBoolean(lobbySim.botChatEnabled, defaults.lobbySimulation.botChatEnabled),
      allowGuestLobby: pickBoolean(lobbySim.allowGuestLobby, defaults.lobbySimulation.allowGuestLobby),
      simulatedInGameRoomsMin,
      simulatedInGameRoomsMax,
      simulatedOpenRoomsMin,
      simulatedOpenRoomsMax,
      simulatedAvailablePlayersMin,
      simulatedAvailablePlayersMax,
      autoFillGraceSeconds: pickIntInRange(
        lobbySim.autoFillGraceSeconds,
        2,
        60,
        defaults.lobbySimulation.autoFillGraceSeconds,
      ),
      autoFillStaggerSeconds: pickIntInRange(
        lobbySim.autoFillStaggerSeconds,
        2,
        30,
        defaults.lobbySimulation.autoFillStaggerSeconds,
      ),
      botInviteAcceptRatePct: pickIntInRange(
        lobbySim.botInviteAcceptRatePct,
        0,
        100,
        defaults.lobbySimulation.botInviteAcceptRatePct,
      ),
      customRoomNames: pickUniqueStringList(lobbySim.customRoomNames, 40, 30, []),
      customBotNames: pickUniqueStringList(lobbySim.customBotNames, 60, 24, []),
    },
  };
}

const SECTION_LABELS: Record<keyof GameAdminConfig, string> = {
  maintenance: "وضع الصيانة",
  announcement: "الإعلان العام",
  features: "مفاتيح الأوضاع",
  defaults: "الإعدادات الافتراضية",
  events: "فعاليات الخبرة",
  limits: "حدود الغرف",
  moderation: "إشراف الدردشة",
  audio: "الصوتيات والموسيقى",
  ui: "الواجهات والهوية",
  appVersion: "بوابة الإصدار",
  progression: "التقدّم والمظاهر",
  content: "المحتوى والشخصيات",
  lobbySimulation: "محاكاة الردهة الحية",
};

/**
 * يلخّص الأقسام المتغيّرة بين نسختَي إعدادات بالعربية لحفظها في سجل النسخ والتدقيق.
 */
export function summarizeConfigDiff(prev: GameAdminConfig, next: GameAdminConfig): string {
  const changed: string[] = [];
  const keys = Object.keys(SECTION_LABELS) as (keyof GameAdminConfig)[];
  for (const key of keys) {
    if (JSON.stringify(prev[key]) !== JSON.stringify(next[key])) {
      changed.push(SECTION_LABELS[key]);
    }
  }
  if (changed.length === 0) return "حفظ إعدادات اللعبة (بلا فروق جوهرية)";
  return `تحديث: ${changed.join("، ")}`.slice(0, 240);
}
