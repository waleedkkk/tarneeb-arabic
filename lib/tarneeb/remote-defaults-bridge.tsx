import { useEffect, useRef } from "react";

import { DEFAULT_SETTINGS } from "./engine";
import { useGame } from "./game-context";
import { usePlayerAccountLive } from "./player-account-live";
import { useRemoteGameConfig } from "./remote-config";
import {
  ADMIN_LOCKED_SETTING_KEYS,
  applyAdminLockedSettings,
  mergeRemoteDefaultsIntoSettings,
} from "./remote-config-store";
import { loadStoredSettings } from "./storage";
import type { GameSettings } from "./types";

/**
 * يطبّق الإعدادات الافتراضية البعيدة مرة واحدة فقط عند أول فتح بلا إعدادات
 * مخزّنة، ويفرض حيًا الإعدادات الـ14 المقفلة على غير المشرف العام.
 * يبقى داخل GameProvider في app/_layout.tsx.
 */
export function RemoteDefaultsBridge() {
  const game = useGame();
  const remote = useRemoteGameConfig();
  const playerLive = usePlayerAccountLive();
  const appliedRef = useRef(false);
  const settingsRef = useRef(game.settings);
  settingsRef.current = game.settings;
  const updateSettingsRef = useRef(game.updateSettings);
  updateSettingsRef.current = game.updateSettings;

  useEffect(() => {
    if (appliedRef.current || !remote.loaded) return;
    let cancelled = false;
    void (async () => {
      const stored = await loadStoredSettings().catch(() => null);
      if (cancelled || appliedRef.current) return;
      // إعدادات محفوظة سابقاً: لا نمسّ تفضيلات اللاعب بها هنا.
      if (stored) {
        appliedRef.current = true;
        return;
      }
      const current = settingsRef.current;
      if (!settingsStillAtDefaults(current)) {
        appliedRef.current = true;
        return;
      }
      appliedRef.current = true;
      updateSettingsRef.current(
        mergeRemoteDefaultsIntoSettings(current, remote.config.defaults, false),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [remote.loaded, remote.config.defaults]);

  useEffect(() => {
    if (!game.hydrated || !remote.loaded || !playerLive.roleResolved || playerLive.isSuperAdmin) {
      return;
    }
    const current = settingsRef.current;
    const enforced = applyAdminLockedSettings(current, remote.config.defaults, false);
    if (enforced === current) return;
    const patch: Partial<GameSettings> = {};
    for (const key of ADMIN_LOCKED_SETTING_KEYS) {
      if (current[key] !== enforced[key]) {
        (patch as Record<string, unknown>)[key] = enforced[key];
      }
    }
    if (current.showTranscriptButton !== false) {
      patch.showTranscriptButton = false;
    }
    if (Object.keys(patch).length > 0) {
      updateSettingsRef.current(patch);
    }
  }, [game.hydrated, remote.loaded, remote.config.defaults, playerLive.roleResolved, playerLive.isSuperAdmin]);

  return null;
}

/** هل ما زالت حقول الافتراضيات البعيدة على قيمها الافتراضية المحلية؟ */
function settingsStillAtDefaults(settings: GameSettings): boolean {
  const d = DEFAULT_SETTINGS;
  return (
    settings.targetScore === d.targetScore &&
    settings.turnTimerSeconds === d.turnTimerSeconds &&
    settings.aiLevel === d.aiLevel &&
    settings.aiStyle === d.aiStyle &&
    settings.appTheme === d.appTheme &&
    settings.themePack === d.themePack &&
    settings.cardBackOverride === d.cardBackOverride &&
    settings.cardFaceColor === d.cardFaceColor &&
    settings.cardFaceStyle === d.cardFaceStyle &&
    settings.animationSpeed === d.animationSpeed &&
    settings.reduceMotion === d.reduceMotion &&
    settings.soundEnabled === d.soundEnabled &&
    settings.soundProfile === d.soundProfile &&
    settings.ambientAudioEnabled === d.ambientAudioEnabled &&
    settings.hapticsEnabled === d.hapticsEnabled &&
    settings.contractHapticsEnabled === d.contractHapticsEnabled &&
    settings.contractHapticsStrength === d.contractHapticsStrength &&
    settings.musicEnabled === d.musicEnabled &&
    settings.musicTrack === d.musicTrack &&
    settings.musicVolume === d.musicVolume &&
    settings.musicPlacement === d.musicPlacement &&
    settings.musicAutoDuck === d.musicAutoDuck &&
    settings.fontTheme === d.fontTheme &&
    settings.cardPipSize === d.cardPipSize &&
    settings.cardEmblemSize === d.cardEmblemSize &&
    settings.cardFanCurve === d.cardFanCurve &&
    settings.tableTextSize === d.tableTextSize &&
    settings.opponentCardDensity === d.opponentCardDensity &&
    settings.showStrengthIndicator === d.showStrengthIndicator &&
    settings.showOpponentProfileCards === d.showOpponentProfileCards &&
    settings.showTrickAdvanceNotice === d.showTrickAdvanceNotice &&
    settings.chatDensity === d.chatDensity &&
    settings.dynamicBubblePlacement === d.dynamicBubblePlacement
  );
}
