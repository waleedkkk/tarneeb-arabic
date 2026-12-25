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
    themePack: defaults.themePack,
    cardFaceColor: defaults.cardFaceColor,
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

/** هل حان وقت تحديث الإعدادات البعيدة؟ (أول جلب دائماً نعم). */
export function shouldRefreshRemoteConfig(lastFetchedAt: number, now: number): boolean {
  if (!Number.isFinite(lastFetchedAt) || lastFetchedAt <= 0) return true;
  return now - lastFetchedAt >= REMOTE_CONFIG_REFRESH_MS;
}
