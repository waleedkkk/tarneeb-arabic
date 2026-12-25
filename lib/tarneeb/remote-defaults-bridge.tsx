import { useEffect, useRef } from "react";

import { DEFAULT_SETTINGS } from "./engine";
import { useGame } from "./game-context";
import { useRemoteGameConfig } from "./remote-config";
import { mergeRemoteDefaultsIntoSettings } from "./remote-config-store";
import { loadStoredSettings } from "./storage";
import type { GameSettings } from "./types";

/**
 * يطبّق الإعدادات الافتراضية البعيدة مرة واحدة فقط عند أول فتح بلا إعدادات
 * مخزّنة. يبقى داخل GameProvider في app/_layout.tsx.
 */
export function RemoteDefaultsBridge() {
  const game = useGame();
  const remote = useRemoteGameConfig();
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
      // إعدادات محفوظة سابقاً: لا نمسّها أبداً.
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
    settings.themePack === d.themePack &&
    settings.cardFaceColor === d.cardFaceColor &&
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
