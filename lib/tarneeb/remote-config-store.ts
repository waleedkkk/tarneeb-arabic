import type { GameSettings } from "./types";
import type { GameAdminConfig } from "../../shared/game-admin-config";

/** مفتاح كاش الإعدادات البعيدة في AsyncStorage (Offline-first). */
export const REMOTE_CONFIG_STORAGE_KEY = "tarneeb.remote_config.v1";
/** مفتاح معرّف آخر إعلان أغلقه اللاعب. */
export const REMOTE_ANNOUNCEMENT_DISMISSED_KEY = "tarneeb.announcement_dismissed.v1";
/** تهدئة الجلب الخلفي للإعدادات البعيدة. */
export const REMOTE_CONFIG_REFRESH_MS = 60_000;

/**
 * يدمج الإعدادات الافتراضية القادمة من الإدارة في إعدادات اللعبة.
 * مهم جداً: إن كان `hasStoredSettings === true` يُعاد `base` كما هو دون أي
 * تغيير — لا تُلغى أبداً تفضيلات لاعب سبق أن عدّل إعداداته يدوياً.
 * تُطبَّق الافتراضيات فقط عند أول فتح بلا إعدادات مخزّنة.
 */
export function mergeRemoteDefaultsIntoSettings(
  base: GameSettings,
  defaults: GameAdminConfig["defaults"],
  hasStoredSettings: boolean,
): GameSettings {
  if (hasStoredSettings) return base;
  return {
    ...base,
    targetScore: defaults.targetScore,
    turnTimerSeconds: defaults.turnTimerSeconds,
    aiLevel: defaults.aiLevel,
    aiStyle: defaults.aiStyle,
    appTheme: defaults.appTheme,
    appThemeCustomized: false,
    themePack: defaults.themePack,
    themePackCustomized: false,
    cardBackOverride: defaults.cardBackOverride === "auto" ? null : defaults.cardBackOverride,
    cardFaceColor: defaults.cardFaceColor,
    cardFaceStyle: defaults.cardFaceStyle,
    animationSpeed: defaults.animationSpeed,
    reduceMotion: defaults.reduceMotion,
    soundEnabled: defaults.soundEnabled,
    soundProfile: defaults.soundProfile,
    ambientAudioEnabled: defaults.ambientAudioEnabled,
    hapticsEnabled: defaults.hapticsEnabled,
    contractHapticsEnabled: defaults.contractHapticsEnabled,
    contractHapticsStrength: defaults.contractHapticsStrength,
    musicEnabled: defaults.musicEnabled,
    musicTrack: defaults.musicTrack as GameSettings["musicTrack"],
    musicVolume: defaults.musicVolume,
    musicPlacement: defaults.musicPlacement,
    musicAutoDuck: defaults.musicAutoDuck,
    fontTheme: defaults.fontTheme,
    cardPipSize: defaults.cardPipSize,
    cardEmblemSize: defaults.cardEmblemSize,
    cardFanCurve: defaults.cardFanCurve,
    tableTextSize: defaults.tableTextSize,
    opponentCardDensity: defaults.opponentCardDensity,
    showStrengthIndicator: defaults.showStrengthIndicator,
    showOpponentProfileCards: defaults.showOpponentProfileCards,
    showTrickAdvanceNotice: defaults.showTrickAdvanceNotice,
    chatDensity: defaults.chatDensity,
    dynamicBubblePlacement: defaults.dynamicBubblePlacement,
  };
}

/**
 * الإعدادات الـ14 التصميمية والتقنية المحجوبة عن اللاعبين العاديين والمفروضة حيًا من /admin.
 * (تُضاف إليها `showTranscriptButton: false` دائمًا لغير المشرف العام.)
 */
export const ADMIN_LOCKED_SETTING_KEYS = [
  "aiStyle",
  "fontTheme",
  "cardFanCurve",
  "cardPipSize",
  "cardEmblemSize",
  "opponentCardDensity",
  "musicPlacement",
  "musicAutoDuck",
  "contractHapticsEnabled",
  "contractHapticsStrength",
  "showStrengthIndicator",
  "showOpponentProfileCards",
  "showTrickAdvanceNotice",
  "dynamicBubblePlacement",
] as const;

export type AdminLockedSettingKey = (typeof ADMIN_LOCKED_SETTING_KEYS)[number];

/**
 * يفرض القيم الإدارية على غير المشرف العام دون إنشاء كائن جديد إن لم يتغيّر أي حقل
 * (لمنع حلقات التحديث أو الكتابات غير الضرورية في AsyncStorage).
 */
export function applyAdminLockedSettings(
  base: GameSettings,
  defaults: GameAdminConfig["defaults"],
  isSuperAdmin: boolean,
): GameSettings {
  if (isSuperAdmin) return base;
  let changed = base.showTranscriptButton !== false;
  if (!changed) {
    for (const key of ADMIN_LOCKED_SETTING_KEYS) {
      if (base[key] !== defaults[key]) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) return base;
  return {
    ...base,
    aiStyle: defaults.aiStyle,
    fontTheme: defaults.fontTheme,
    cardFanCurve: defaults.cardFanCurve,
    cardPipSize: defaults.cardPipSize,
    cardEmblemSize: defaults.cardEmblemSize,
    opponentCardDensity: defaults.opponentCardDensity,
    musicPlacement: defaults.musicPlacement,
    musicAutoDuck: defaults.musicAutoDuck,
    contractHapticsEnabled: defaults.contractHapticsEnabled,
    contractHapticsStrength: defaults.contractHapticsStrength,
    showStrengthIndicator: defaults.showStrengthIndicator,
    showOpponentProfileCards: defaults.showOpponentProfileCards,
    showTrickAdvanceNotice: defaults.showTrickAdvanceNotice,
    dynamicBubblePlacement: defaults.dynamicBubblePlacement,
    showTranscriptButton: false,
  };
}

/** هل حان وقت تحديث الإعدادات البعيدة؟ (أول جلب دائماً نعم). */
export function shouldRefreshRemoteConfig(lastFetchedAt: number, now: number): boolean {
  if (!Number.isFinite(lastFetchedAt) || lastFetchedAt <= 0) return true;
  return now - lastFetchedAt >= REMOTE_CONFIG_REFRESH_MS;
}
