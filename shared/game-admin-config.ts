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

export const gameAdminEventsSchema = z
  .object({
    xpMultiplier: z.union([z.literal(1), z.literal(1.25), z.literal(1.5), z.literal(2)]),
    label: z.string().trim().max(80),
    startsAt: z.string().datetime().nullable(),
    endsAt: z.string().datetime().nullable(),
  })
  .strict();

export type GameAdminEvents = z.infer<typeof gameAdminEventsSchema>;

/**
 * حدود الغرف النشطة وعمر رموز الدعوة القصيرة (الدفعة 3).
 * maxConcurrentRooms هو إجمالي الغرف النشطة عبر الأنواع الثلاثة (WS + LAN + RTC).
 */
export const gameAdminLimitsSchema = z
  .object({
    maxConcurrentRooms: z.number().int().min(1).max(1000),
    shortCodeTtlMinutes: z.number().int().min(5).max(180),
  })
  .strict();

export type GameAdminLimits = z.infer<typeof gameAdminLimitsSchema>;

/**
 * إشراف دردشة الأصدقاء (الدفعة 3): كلمات محظورة + محدد معدل الإرسال.
 * القيم الافتراضية تطابق محدد السرعة الحالي (1500ms / 5 رسائل).
 */
export const gameAdminModerationSchema = z
  .object({
    blockedWords: z.array(z.string().trim().min(1).max(40)).max(200),
    friendChatMinIntervalMs: z.number().int().min(500).max(15_000),
    friendChatMaxPerWindow: z.number().int().min(1).max(20),
  })
  .strict();

export type GameAdminModeration = z.infer<typeof gameAdminModerationSchema>;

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

export const gameAdminConfigSchema = z
  .object({
    maintenance: maintenanceConfigSchema,
    announcement: announcementConfigSchema,
    features: gameAdminFeaturesSchema,
    defaults: gameAdminDefaultsSchema,
    events: gameAdminEventsSchema,
    limits: gameAdminLimitsSchema,
    moderation: gameAdminModerationSchema,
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
    events: {
      xpMultiplier: pickXpMultiplier(ev.xpMultiplier, defaults.events.xpMultiplier),
      label: typeof ev.label === "string" ? ev.label.trim().slice(0, 80) : "",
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
  };
}
