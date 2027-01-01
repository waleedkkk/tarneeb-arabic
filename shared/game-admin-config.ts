/**
 * مخططات zod التحققية الكاملة لإعدادات الإدارة (للخادم ولوحة الإدارة والاختبارات).
 * الثوابت والأنواع ودوال التطبيع الخالصة بلا zod موجودة في `shared/game-admin-runtime.ts`.
 */
import { z } from "zod";

import { chatLexiconConfigSchema, DEFAULT_CHAT_LEXICON } from "./chat-lexicon";
import {
  ADMIN_DEFAULT_CARD_BACK_OPTIONS,
  APP_THEME_IDS,
  BANNER_TONE_IDS,
  CAMPAIGN_STAGE_IDS_ADMIN,
  CARD_BACK_IDS,
  CHALLENGE_ID_RE,
  CORE_PERSONA_IDS,
  CUSTOM_AVATAR_ID_RE,
  EMOTE_PACK_IDS,
  HEX_COLOR_RE,
  isSafeHttpsUrl,
  isSafePublicOrMediaUrl,
  isValidMusicTrackId,
  PUZZLE_ID_RE,
  REWARD_IDS,
  SEMVER_RE,
  SFX_CUE_IDS,
  THEME_PACK_IDS,
  type AdminCustomAvatar,
  type GameAdminAudioConfig,
  type GameAdminConfig,
  type GameAdminContentConfig,
  type GameAdminProgressionConfig,
  type GameAdminUiConfig,
  type LobbySimulationConfig,
  type PublicMusicTrack,
} from "./game-admin-runtime";

export * from "./game-admin-runtime";

export const maintenanceConfigSchema = z
  .object({
    enabled: z.boolean(),
    message: z.string().trim().min(1).max(300),
    startsAt: z.string().datetime().nullable(),
    endsAt: z.string().datetime().nullable(),
  })
  .strict();

export const announcementConfigSchema = z
  .object({
    enabled: z.boolean(),
    id: z.string().trim().min(1).max(48),
    title: z.string().trim().max(80),
    message: z.string().trim().max(280),
    tone: z.enum(BANNER_TONE_IDS),
    dismissible: z.boolean(),
    startsAt: z.string().datetime().nullable(),
    endsAt: z.string().datetime().nullable(),
  })
  .strict();

export const gameAdminFeaturesSchema = z
  .object({
    networkRoomsEnabled: z.boolean(),
    customPartnerSyncEnabled: z.boolean(),
    customPartnerTrainingEnabled: z.boolean(),
    campaignEnabled: z.boolean(),
    dailyPuzzlesEnabled: z.boolean(),
    leaderboardEnabled: z.boolean(),
    roomChatEnabled: z.boolean(),
    registrationEnabled: z.boolean(),
    guestPlayEnabled: z.boolean(),
    welcomeGateEnabled: z.boolean(),
    livingLobbyEnabled: z.boolean(),
  })
  .strict();

export const gameAdminDefaultsSchema = z
  .object({
    targetScore: z.union([z.literal(31), z.literal(41), z.literal(61)]),
    turnTimerSeconds: z.union([z.literal(0), z.literal(30), z.literal(45), z.literal(60)]),
    aiLevel: z.enum(["مبتدئ", "متوازن", "خبير"]),
    aiStyle: z.enum(["حذر", "متوازن", "مبادر"]),
    appTheme: z.enum(APP_THEME_IDS),
    themePack: z.enum(["classic", "cafe", "midnight", "majesty", "ishraqa"]),
    unifyTablePackAcrossThemes: z.boolean().default(false),
    cardBackOverride: z.enum(ADMIN_DEFAULT_CARD_BACK_OPTIONS).default("auto"),
    cardFaceColor: z.enum(["ivory", "white"]),
    cardFaceStyle: z.enum(["auto", "majlis", "illustrated"]).default("auto"),
    animationSpeed: z.enum(["هادئة", "متوازنة", "سريعة"]),
    reduceMotion: z.boolean(),
    soundEnabled: z.boolean(),
    soundProfile: z.enum(["هادئة", "متوازنة", "بارزة"]),
    ambientAudioEnabled: z.boolean(),
    hapticsEnabled: z.boolean(),
    contractHapticsEnabled: z.boolean(),
    contractHapticsStrength: z.enum(["هادئة", "متوازنة", "بارزة"]),
    musicEnabled: z.boolean(),
    musicTrack: z.string().trim().refine(isValidMusicTrackId, { message: "معرّف المقطوعة غير صالح." }),
    musicVolume: z.number().int().min(0).max(100),
    musicPlacement: z.enum(["always", "homeOnly", "matchOnly"]),
    musicAutoDuck: z.boolean(),
    fontTheme: z.enum(["plex", "noto", "plex-cairo"]),
    cardPipSize: z.enum(["small", "medium", "large"]),
    cardEmblemSize: z.enum(["small", "medium", "large"]),
    cardFanCurve: z.enum(["gentle", "balanced", "deep"]),
    tableTextSize: z.enum(["normal", "large"]),
    opponentCardDensity: z.enum(["compact", "balanced", "spacious"]),
    showStrengthIndicator: z.boolean(),
    showOpponentProfileCards: z.boolean(),
    showTrickAdvanceNotice: z.boolean(),
    chatDensity: z.enum(["هادئ", "متوازن", "حيوي"]),
    dynamicBubblePlacement: z.boolean(),
  })
  .strict();

export const gameAdminEventsSchema = z
  .object({
    xpMultiplier: z.union([z.literal(1), z.literal(1.25), z.literal(1.5), z.literal(2)]),
    label: z.string().trim().max(80),
    startsAt: z.string().datetime().nullable(),
    endsAt: z.string().datetime().nullable(),
  })
  .strict();

export const gameAdminLimitsSchema = z
  .object({
    maxConcurrentRooms: z.number().int().min(1).max(1000),
    shortCodeTtlMinutes: z.number().int().min(5).max(180),
  })
  .strict();

export const gameAdminModerationSchema = z
  .object({
    blockedWords: z.array(z.string().trim().min(1).max(40)).max(200),
    friendChatMinIntervalMs: z.number().int().min(500).max(15_000),
    friendChatMaxPerWindow: z.number().int().min(1).max(20),
  })
  .strict();

const nullableSafeMediaUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(isSafePublicOrMediaUrl, { message: "يجب أن يكون الرابط https:// أو مسار /api/media/ آمنًا." })
  .nullable();

const optionalSafeHttpsUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value === "" || isSafeHttpsUrl(value), {
    message: "يجب أن يكون الرابط فارغًا أو يبدأ بـ https://",
  });

export const uiHomeThemeAssetOverrideSchema = z
  .object({
    customLogoUrl: nullableSafeMediaUrlSchema,
    customBackdropUrl: nullableSafeMediaUrlSchema,
  })
  .strict();

export const uiHomeThemeAssetsSchema = z
  .object({
    emerald: uiHomeThemeAssetOverrideSchema,
    sapphire: uiHomeThemeAssetOverrideSchema,
    ishraqa: uiHomeThemeAssetOverrideSchema,
  })
  .strict();

export const uiHomePromoCardSchema = z
  .object({
    enabled: z.boolean(),
    id: z.string().trim().min(1).max(48),
    title: z.string().trim().max(80),
    body: z.string().trim().max(240),
    ctaLabel: z.string().trim().max(40),
    actionType: z.enum(["none", "url", "campaign", "puzzle", "account"]),
    actionUrl: optionalSafeHttpsUrlSchema,
    tone: z.enum(BANNER_TONE_IDS),
  })
  .strict();

export const uiHomeConfigSchema = z
  .object({
    eyebrow: z.string().trim().min(1).max(40),
    welcomeTitle: z.string().trim().min(1).max(80),
    subtitle: z.string().trim().max(160),
    primaryCtaLabel: z.string().trim().min(1).max(48),
    footnote: z.string().trim().max(160),
    showProgressionCard: z.boolean(),
    showDailyPuzzleBanner: z.boolean(),
    showCampaignButton: z.boolean(),
    showLocalRoomButton: z.boolean(),
    showRankBadge: z.boolean(),
    showPwaInstallBanner: z.boolean(),
    showGuestAuthButton: z.boolean(),
    enableIntroAnimation: z.boolean(),
    enableAmbientMotes: z.boolean(),
    customLogoUrl: nullableSafeMediaUrlSchema,
    customBackdropUrl: nullableSafeMediaUrlSchema,
    themeAssets: uiHomeThemeAssetsSchema,
    promoCard: uiHomePromoCardSchema,
  })
  .strict();

export const uiBootSplashConfigSchema = z
  .object({
    brandTitle: z.string().trim().min(1).max(40),
    tagline: z.string().trim().max(80),
    statusTitle: z.string().trim().min(1).max(60),
    statusSubtitle: z.string().trim().max(80),
    showTips: z.boolean(),
    loadingTips: z.array(z.string().trim().min(1).max(140)).max(20),
    accentColor: z.string().trim().regex(HEX_COLOR_RE).nullable(),
    customLogoUrl: nullableSafeMediaUrlSchema,
    inAppOverlayMinMs: z.number().int().min(0).max(2500),
  })
  .strict();

export const uiWelcomeBenefitSchema = z
  .object({
    icon: z.enum(["check", "globe", "lock"]),
    text: z.string().trim().min(1).max(120),
  })
  .strict();

export const uiWelcomeGateConfigSchema = z
  .object({
    eyebrow: z.string().trim().min(1).max(40),
    title: z.string().trim().min(1).max(80),
    subtitle: z.string().trim().max(220),
    benefits: z.array(uiWelcomeBenefitSchema).min(1).max(5),
    registerBtnLabel: z.string().trim().min(1).max(48),
    loginBtnLabel: z.string().trim().min(1).max(48),
    guestBtnLabel: z.string().trim().min(1).max(48),
    guestBtnHint: z.string().trim().max(100),
    registrationPausedMessage: z.string().trim().max(200),
    deferUntilEngaged: z.boolean().default(true),
  })
  .strict();

export const fieldRequirementSchema = z.enum(["required", "optional", "hidden"]);

export const uiAuthPolicyConfigSchema = z
  .object({
    emailRequirement: fieldRequirementSchema,
    phoneRequirement: fieldRequirementSchema,
    fallbackCountryIso: z.string().trim().regex(/^[A-Z]{2}$/),
    minPasswordLength: z.number().int().min(6).max(12),
    postRegisterWelcomeNote: z.string().trim().max(200),
  })
  .strict();

export const uiRulesExtraCardSchema = z
  .object({
    id: z.string().trim().min(1).max(48),
    title: z.string().trim().min(1).max(80),
    text: z.string().trim().min(1).max(500),
  })
  .strict();

export const uiRulesConfigSchema = z
  .object({
    extraCards: z.array(uiRulesExtraCardSchema).max(8),
  })
  .strict();

export const uiTabsConfigSchema = z
  .object({
    showStatsTab: z.boolean(),
    showRulesTab: z.boolean(),
  })
  .strict();

export const uiAppThemePolicySchema = z
  .object({
    allowPlayerSwitch: z.boolean(),
    enabledThemes: z.array(z.enum(APP_THEME_IDS)).min(1).max(APP_THEME_IDS.length),
  })
  .strict();

export const gameAdminUiConfigSchema = z
  .object({
    home: uiHomeConfigSchema,
    bootSplash: uiBootSplashConfigSchema,
    welcomeGate: uiWelcomeGateConfigSchema,
    authPolicy: uiAuthPolicyConfigSchema,
    rules: uiRulesConfigSchema,
    tabs: uiTabsConfigSchema,
    appThemePolicy: uiAppThemePolicySchema,
  })
  .strict();

export const appVersionConfigSchema = z
  .object({
    minSupportedVersion: z.string().trim().regex(SEMVER_RE),
    latestVersion: z.string().trim().regex(SEMVER_RE),
    updateMode: z.enum(["off", "optional", "force"]),
    androidDownloadUrl: optionalSafeHttpsUrlSchema,
    releaseNotes: z.string().trim().max(400),
  })
  .strict();

export const publicMusicTrackSchema = z
  .object({
    id: z.string().trim().min(1).max(64).refine(isValidMusicTrackId),
    title: z.string().trim().min(1).max(80),
    maqam: z.string().trim().max(80),
    subtitle: z.string().trim().max(160),
    sourceType: z.enum(["builtin", "uploaded", "url"]),
    audioUrl: nullableSafeMediaUrlSchema,
    mediaAssetId: z.string().trim().min(1).max(36).nullable(),
    enabled: z.boolean(),
    isDefault: z.boolean(),
    unlockLevel: z.number().int().min(1).max(100),
    sortOrder: z.number().int().min(0).max(9999),
    stageTag: z.enum(["any", "home", "match", "tension"]),
  })
  .strict();

export const sfxCueOverrideSchema = z
  .object({
    enabled: z.boolean(),
    volumeScale: z.number().finite().min(0.2).max(1.5),
    playbackRate: z.number().finite().min(0.5).max(2).default(1),
    customUrl: nullableSafeMediaUrlSchema,
    mediaAssetId: z.string().trim().min(1).max(36).nullable(),
  })
  .strict();

const nullableValidTrackIdSchema = z
  .string()
  .trim()
  .refine(isValidMusicTrackId, { message: "معرّف المقطوعة غير صالح." })
  .nullable();

export const gameAdminAudioConfigSchema = z
  .object({
    musicGlobalMute: z.boolean(),
    hideMusicControlsForPlayers: z.boolean(),
    musicMaxVolumeCap: z.number().int().min(0).max(100),
    musicPlaybackRate: z.number().finite().min(0.5).max(1.5).default(1),
    musicAutoDuckIntensity: z.enum(["soft", "balanced", "strong"]),
    stageMusicRouting: z
      .object({
        enabled: z.boolean(),
        homeTrackId: nullableValidTrackIdSchema,
        matchTrackId: nullableValidTrackIdSchema,
        tensionTrackId: nullableValidTrackIdSchema,
      })
      .strict(),
    sfxGlobalEnabled: z.boolean(),
    sfxOverrides: z.partialRecord(z.enum(SFX_CUE_IDS), sfxCueOverrideSchema),
  })
  .strict();

export const xpEconomySchema = z
  .object({
    roundCompletionXp: z.number().int().min(0).max(100),
    matchWinXp: z.number().int().min(0).max(300),
    bidBaseBonusXp: z.number().int().min(0).max(100),
    bidPerStepBonusXp: z.number().int().min(0).max(50),
    difficultyMultiplier: z
      .object({
        beginner: z.number().finite().min(0.5).max(3),
        balanced: z.number().finite().min(0.5).max(3),
        expert: z.number().finite().min(0.5).max(3),
      })
      .strict(),
    roomMultiplier: z.number().finite().min(0.5).max(3),
    streakBaseXp: z.number().int().min(0).max(100),
    streakStepXp: z.number().int().min(0).max(50),
    streakMaxSteps: z.number().int().min(1).max(14),
    levelBaseXp: z.number().int().min(50).max(500),
    levelStepXp: z.number().int().min(10).max(200),
  })
  .strict();

export const rewardUnlockOverrideSchema = z
  .object({
    level: z.number().int().min(1).max(100),
    label: z.string().trim().max(60).optional(),
    disabled: z.boolean().optional(),
    freeForAll: z.boolean().optional(),
  })
  .strict();

export const rewardUnlockOverridesSchema = z.partialRecord(z.enum(REWARD_IDS), rewardUnlockOverrideSchema);

export const themePackOverrideSchema = z
  .object({
    label: z.string().trim().max(40).optional(),
    screen: z.string().trim().regex(HEX_COLOR_RE).optional(),
    table: z.string().trim().regex(HEX_COLOR_RE).optional(),
    border: z.string().trim().regex(HEX_COLOR_RE).optional(),
    accent: z.string().trim().regex(HEX_COLOR_RE).optional(),
  })
  .strict();

export const themePackOverridesSchema = z.partialRecord(z.enum(THEME_PACK_IDS), themePackOverrideSchema);

export const cardBackArtOverrideSchema = z
  .object({
    label: z.string().trim().max(40).optional(),
    customImageUrl: nullableSafeMediaUrlSchema,
  })
  .strict();

export const cardBackArtOverridesSchema = z.partialRecord(z.enum(CARD_BACK_IDS), cardBackArtOverrideSchema);

export const challengeOverrideSchema = z
  .object({
    title: z.string().trim().min(1).max(80).optional(),
    target: z.number().int().min(1).max(50).optional(),
    xp: z.number().int().min(5).max(1000).optional(),
  })
  .strict();

export const challengesAdminConfigSchema = z
  .object({
    xpScale: z.number().finite().min(0.5).max(3),
    pinnedDailyIds: z.array(z.string().trim().regex(CHALLENGE_ID_RE)).max(3),
    pinnedWeeklyId: z.string().trim().regex(CHALLENGE_ID_RE).nullable(),
    disabledIds: z.array(z.string().trim().regex(CHALLENGE_ID_RE)).max(20),
    overrides: z.record(z.string().trim().regex(CHALLENGE_ID_RE), challengeOverrideSchema),
  })
  .strict();

export const gameAdminProgressionSchema = z
  .object({
    xpEconomy: xpEconomySchema,
    unlockMatrix: z
      .object({
        rewardOverrides: rewardUnlockOverridesSchema,
      })
      .strict(),
    cosmeticCustomization: z
      .object({
        themePackOverrides: themePackOverridesSchema,
        cardBackArtOverrides: cardBackArtOverridesSchema,
      })
      .strict(),
    challenges: challengesAdminConfigSchema,
  })
  .strict();

export const campaignStageOverrideSchema = z
  .object({
    title: z.string().trim().min(1).max(60).optional(),
    subtitle: z.string().trim().max(120).optional(),
    tip: z.string().trim().max(200).optional(),
    targetScore: z.union([z.literal(31), z.literal(41)]).optional(),
    aiLevel: z.enum(["مبتدئ", "متوازن", "خبير"]).optional(),
    aiStyle: z.enum(["حذر", "متوازن", "مبادر"]).optional(),
    firstClearXp: z.number().int().min(0).max(1000).optional(),
    starBonusXp: z.number().int().min(0).max(300).optional(),
  })
  .strict();

export const campaignAdminConfigSchema = z
  .object({
    xpScale: z.number().finite().min(0.5).max(3),
    unlockAllStages: z.boolean(),
    stageOverrides: z.partialRecord(z.enum(CAMPAIGN_STAGE_IDS_ADMIN), campaignStageOverrideSchema),
  })
  .strict();

export const puzzlesAdminConfigSchema = z
  .object({
    dailyXpFirstTry: z.number().int().min(0).max(300),
    dailyXpRetry: z.number().int().min(0).max(200),
    archiveXp: z.number().int().min(0).max(200),
    featuredPuzzleId: z.string().trim().regex(PUZZLE_ID_RE).nullable(),
    disabledPuzzleIds: z.array(z.string().trim().regex(PUZZLE_ID_RE)).max(21),
  })
  .strict();

export const personaOverrideSchema = z
  .object({
    enabled: z.boolean().optional(),
    name: z.string().trim().min(1).max(30).optional(),
    title: z.string().trim().min(1).max(30).optional(),
    description: z.string().trim().min(1).max(180).optional(),
    bidBias: z.number().finite().min(-1.5).max(1.5).optional(),
    customAvatarUrl: nullableSafeMediaUrlSchema.optional(),
  })
  .strict();

export const personasAdminConfigSchema = z
  .object({
    overrides: z.partialRecord(z.enum(CORE_PERSONA_IDS), personaOverrideSchema),
  })
  .strict();

export const emoteChipOverrideSchema = z
  .object({
    label: z.string().trim().min(1).max(20),
    text: z.string().trim().min(1).max(60),
    emoji: z.string().trim().min(1).max(8),
  })
  .strict();

export const emotePackOverrideSchema = z
  .object({
    title: z.string().trim().min(1).max(24).optional(),
    unlockLevel: z.number().int().min(1).max(100).optional(),
    disabled: z.boolean().optional(),
    customChips: z.array(emoteChipOverrideSchema).min(1).max(8).optional(),
  })
  .strict();

export const emotePacksAdminConfigSchema = z
  .object({
    overrides: z.partialRecord(z.enum(EMOTE_PACK_IDS), emotePackOverrideSchema),
  })
  .strict();

export const customAvatarCategorySchema = z.enum(["male", "female", "symbolic", "funny"]);
export const customAvatarAudienceSchema = z.enum(["both", "member", "partner"]);

export const customAvatarEntrySchema = z
  .object({
    id: z.string().trim().regex(CUSTOM_AVATAR_ID_RE, { message: "معرّف الأفتار غير صالح." }),
    label: z.string().trim().min(1).max(32),
    imageUrl: z
      .string()
      .trim()
      .max(500)
      .refine(isSafePublicOrMediaUrl, { message: "يجب أن يكون رابط صورة الأفتار https:// أو مسار /api/media/ آمنًا." }),
    category: customAvatarCategorySchema,
    audience: customAvatarAudienceSchema,
    enabled: z.boolean(),
  })
  .strict();

export const gameAdminContentSchema = z
  .object({
    campaign: campaignAdminConfigSchema,
    puzzles: puzzlesAdminConfigSchema,
    personas: personasAdminConfigSchema,
    emotePacks: emotePacksAdminConfigSchema,
    customAvatars: z.array(customAvatarEntrySchema).max(40).default([]),
    chatLexicon: chatLexiconConfigSchema.default(() => ({
      enabled: DEFAULT_CHAT_LEXICON.enabled,
      extraPhrases: {},
      extraReplies: [],
      semanticFallbackEnabled: DEFAULT_CHAT_LEXICON.semanticFallbackEnabled,
      semanticDailyLimit: DEFAULT_CHAT_LEXICON.semanticDailyLimit,
    })),
  })
  .strict();

export const lobbySimulationConfigSchema = z
  .object({
    simulationEnabled: z.boolean(),
    botChatEnabled: z.boolean(),
    allowGuestLobby: z.boolean(),
    simulatedInGameRoomsMin: z.number().int().min(0).max(15),
    simulatedInGameRoomsMax: z.number().int().min(0).max(15),
    simulatedOpenRoomsMin: z.number().int().min(0).max(8),
    simulatedOpenRoomsMax: z.number().int().min(0).max(8),
    simulatedAvailablePlayersMin: z.number().int().min(0).max(20),
    simulatedAvailablePlayersMax: z.number().int().min(0).max(20),
    autoFillGraceSeconds: z.number().int().min(2).max(60),
    autoFillStaggerSeconds: z.number().int().min(2).max(30),
    botInviteAcceptRatePct: z.number().int().min(0).max(100),
    customRoomNames: z.array(z.string().trim().min(1).max(30)).max(40),
    customBotNames: z.array(z.string().trim().min(1).max(24)).max(60),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.simulatedInGameRoomsMax < val.simulatedInGameRoomsMin) {
      ctx.addIssue({
        code: "custom",
        path: ["simulatedInGameRoomsMax"],
        message: "الحد الأقصى للغرف الجارية يجب أن يكون أكبر من أو يساوي الحد الأدنى.",
      });
    }
    if (val.simulatedOpenRoomsMax < val.simulatedOpenRoomsMin) {
      ctx.addIssue({
        code: "custom",
        path: ["simulatedOpenRoomsMax"],
        message: "الحد الأقصى للغرف المفتوحة يجب أن يكون أكبر من أو يساوي الحد الأدنى.",
      });
    }
    if (val.simulatedAvailablePlayersMax < val.simulatedAvailablePlayersMin) {
      ctx.addIssue({
        code: "custom",
        path: ["simulatedAvailablePlayersMax"],
        message: "الحد الأقصى للاعبين المتاحين يجب أن يكون أكبر من أو يساوي الحد الأدنى.",
      });
    }
  });

export const gameAdminConfigSchema = z
  .object({
    maintenance: maintenanceConfigSchema,
    announcement: announcementConfigSchema,
    features: gameAdminFeaturesSchema,
    defaults: gameAdminDefaultsSchema,
    events: gameAdminEventsSchema,
    limits: gameAdminLimitsSchema,
    moderation: gameAdminModerationSchema,
    ui: gameAdminUiConfigSchema,
    appVersion: appVersionConfigSchema,
    audio: gameAdminAudioConfigSchema,
    progression: gameAdminProgressionSchema,
    content: gameAdminContentSchema,
    lobbySimulation: lobbySimulationConfigSchema,
  })
  .strict();

// تحقق وقت الترجمة من تطابق الأنواع بين طبقة التشغيل الخالصة ومخططات zod.
type _Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const _assertAdminTypes: [
  _Mutual<z.infer<typeof gameAdminConfigSchema>, GameAdminConfig>,
  _Mutual<z.infer<typeof publicMusicTrackSchema>, PublicMusicTrack>,
  _Mutual<z.infer<typeof customAvatarEntrySchema>, AdminCustomAvatar>,
  _Mutual<z.infer<typeof gameAdminUiConfigSchema>, GameAdminUiConfig>,
  _Mutual<z.infer<typeof gameAdminAudioConfigSchema>, GameAdminAudioConfig>,
  _Mutual<z.infer<typeof gameAdminProgressionSchema>, GameAdminProgressionConfig>,
  _Mutual<z.infer<typeof gameAdminContentSchema>, GameAdminContentConfig>,
  _Mutual<z.infer<typeof lobbySimulationConfigSchema>, LobbySimulationConfig>,
] = [true, true, true, true, true, true, true, true];
void _assertAdminTypes;
