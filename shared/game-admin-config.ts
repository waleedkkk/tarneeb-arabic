import { z } from "zod";

export const maintenanceConfigSchema = z
  .object({
    enabled: z.boolean(),
    message: z.string().trim().min(1).max(300),
  })
  .strict();

export const announcementConfigSchema = z
  .object({
    enabled: z.boolean(),
    id: z.string().trim().min(1).max(48),
    title: z.string().trim().max(80),
    message: z.string().trim().max(280),
    tone: z.enum(["gold", "emerald", "warning"]),
    dismissible: z.boolean(),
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
  })
  .strict();

export const gameAdminDefaultsSchema = z
  .object({
    targetScore: z.union([z.literal(31), z.literal(41), z.literal(61)]),
    turnTimerSeconds: z.union([z.literal(0), z.literal(30), z.literal(45), z.literal(60)]),
    aiLevel: z.enum(["مبتدئ", "متوازن", "خبير"]),
    aiStyle: z.enum(["حذر", "متوازن", "مبادر"]),
    themePack: z.enum(["classic", "cafe", "midnight", "majesty"]),
    cardFaceColor: z.enum(["ivory", "white"]),
    animationSpeed: z.enum(["هادئة", "متوازنة", "سريعة"]),
    reduceMotion: z.boolean(),
    musicEnabled: z.boolean(),
    musicTrack: z.enum(["cafe-nights", "tarab-evening", "oud-taqasim"]),
    musicVolume: z.number().int().min(0).max(100),
    musicPlacement: z.enum(["always", "homeOnly", "matchOnly"]),
    chatDensity: z.enum(["هادئ", "متوازن", "حيوي"]),
    dynamicBubblePlacement: z.boolean(),
  })
  .strict();

export const gameAdminConfigSchema = z
  .object({
    maintenance: maintenanceConfigSchema,
    announcement: announcementConfigSchema,
    features: gameAdminFeaturesSchema,
    defaults: gameAdminDefaultsSchema,
  })
  .strict();

export type GameAdminConfig = z.infer<typeof gameAdminConfigSchema>;

export const DEFAULT_GAME_ADMIN_CONFIG: GameAdminConfig = {
  maintenance: {
    enabled: false,
    message: "نجري صيانة سريعة لتحسين تجربة اللعب. نعود إليكم خلال دقائق قليلة.",
  },
  announcement: {
    enabled: false,
    id: "welcome-banner",
    title: "",
    message: "",
    tone: "gold",
    dismissible: true,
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
  },
  defaults: {
    targetScore: 31,
    turnTimerSeconds: 0,
    aiLevel: "متوازن",
    aiStyle: "متوازن",
    themePack: "classic",
    cardFaceColor: "ivory",
    animationSpeed: "متوازنة",
    reduceMotion: false,
    musicEnabled: true,
    musicTrack: "cafe-nights",
    musicVolume: 45,
    musicPlacement: "always",
    chatDensity: "متوازن",
    dynamicBubblePlacement: false,
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function pickEnum<T extends readonly string[]>(value: unknown, allowed: T, fallback: T[number]): T[number] {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T[number])
    : fallback;
}

function pickInt(value: unknown, allowed: readonly number[], fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && allowed.includes(value) ? value : fallback;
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

  const musicVolumeRaw = typeof d.musicVolume === "number" && Number.isFinite(d.musicVolume)
    ? Math.round(d.musicVolume)
    : defaults.defaults.musicVolume;

  return {
    maintenance: {
      enabled: pickBoolean(maintenance.enabled, defaults.maintenance.enabled),
      message: pickString(maintenance.message, defaults.maintenance.message, 300),
    },
    announcement: {
      enabled: pickBoolean(announcement.enabled, defaults.announcement.enabled),
      id: pickString(announcement.id, defaults.announcement.id, 48),
      title: typeof announcement.title === "string" ? announcement.title.trim().slice(0, 80) : "",
      message: typeof announcement.message === "string" ? announcement.message.trim().slice(0, 280) : "",
      tone: pickEnum(announcement.tone, ["gold", "emerald", "warning"] as const, "gold"),
      dismissible: pickBoolean(announcement.dismissible, defaults.announcement.dismissible),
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
    },
    defaults: {
      targetScore: pickInt(d.targetScore, [31, 41, 61], 31) as 31 | 41 | 61,
      turnTimerSeconds: pickInt(d.turnTimerSeconds, [0, 30, 45, 60], 0) as 0 | 30 | 45 | 60,
      aiLevel: pickEnum(d.aiLevel, ["مبتدئ", "متوازن", "خبير"] as const, "متوازن"),
      aiStyle: pickEnum(d.aiStyle, ["حذر", "متوازن", "مبادر"] as const, "متوازن"),
      themePack: pickEnum(d.themePack, ["classic", "cafe", "midnight", "majesty"] as const, "classic"),
      cardFaceColor: pickEnum(d.cardFaceColor, ["ivory", "white"] as const, "ivory"),
      animationSpeed: pickEnum(d.animationSpeed, ["هادئة", "متوازنة", "سريعة"] as const, "متوازنة"),
      reduceMotion: pickBoolean(d.reduceMotion, false),
      musicEnabled: pickBoolean(d.musicEnabled, true),
      musicTrack: pickEnum(d.musicTrack, ["cafe-nights", "tarab-evening", "oud-taqasim"] as const, "cafe-nights"),
      musicVolume: Math.min(100, Math.max(0, musicVolumeRaw)),
      musicPlacement: pickEnum(d.musicPlacement, ["always", "homeOnly", "matchOnly"] as const, "always"),
      chatDensity: pickEnum(d.chatDensity, ["هادئ", "متوازن", "حيوي"] as const, "متوازن"),
      dynamicBubblePlacement: pickBoolean(d.dynamicBubblePlacement, false),
    },
  };
}
