/**
 * المشغل الموحد للتغذية الراجعة الصوتية واللمسية.
 * يحمّل كل الأصوات مسبقًا (ملفات صغيرة) ويطلق الأحداث عبر خريطة FEEDBACK_EVENTS
 * مع الالتزام بـ soundEnabled/hapticsEnabled و cooldown لكل حدث.
 * مرجع التصميم: docs/superpowers/specs/2026-09-26-audio-feedback-design.md §4.2
 */
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Platform } from "react-native";

import { haptic } from "../haptics";
import { FEEDBACK_EVENTS, shouldTriggerEvent, type FeedbackEventId } from "./game-feedback";
import type { GameSettings } from "./types";

const SOURCES: Record<FeedbackEventId, number> = {
  cardPlayed: require("../../assets/sounds/card-place.mp3"),
  opponentPlayed: require("../../assets/sounds/opponentPlayed.mp3"),
  cardDealt: require("../../assets/sounds/card-shuffle.mp3"),
  trickWon: require("../../assets/sounds/trick-win.mp3"),
  trickLost: require("../../assets/sounds/trickLost.mp3"),
  bidPlaced: require("../../assets/sounds/bidPlaced.mp3"),
  trumpSelected: require("../../assets/sounds/trumpSelected.mp3"),
  roundWon: require("../../assets/sounds/roundWon.mp3"),
  roundLost: require("../../assets/sounds/roundLost.mp3"),
  matchWon: require("../../assets/sounds/matchWon.mp3"),
  matchLost: require("../../assets/sounds/matchLost.mp3"),
  timerWarning: require("../../assets/sounds/timer-alert.mp3"),
  illegalMove: require("../../assets/sounds/illegalMove.mp3"),
  buttonPress: require("../../assets/sounds/buttonPress.mp3"),
};

const PROFILE_VOLUME: Record<GameSettings["soundProfile"], number> = { "هادئة": 0.42, "متوازنة": 0.7, "بارزة": 0.95 };

export function useGameFeedback(settings: GameSettings) {
  const players = {
    cardPlayed: useAudioPlayer(SOURCES.cardPlayed),
    opponentPlayed: useAudioPlayer(SOURCES.opponentPlayed),
    cardDealt: useAudioPlayer(SOURCES.cardDealt),
    trickWon: useAudioPlayer(SOURCES.trickWon),
    trickLost: useAudioPlayer(SOURCES.trickLost),
    bidPlaced: useAudioPlayer(SOURCES.bidPlaced),
    trumpSelected: useAudioPlayer(SOURCES.trumpSelected),
    roundWon: useAudioPlayer(SOURCES.roundWon),
    roundLost: useAudioPlayer(SOURCES.roundLost),
    matchWon: useAudioPlayer(SOURCES.matchWon),
    matchLost: useAudioPlayer(SOURCES.matchLost),
    timerWarning: useAudioPlayer(SOURCES.timerWarning),
    illegalMove: useAudioPlayer(SOURCES.illegalMove),
    buttonPress: useAudioPlayer(SOURCES.buttonPress),
  };
  const lastFiredAt = useRef<Map<string, number>>(new Map()).current;

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  }, []);

  const fire = useCallback(
    (id: FeedbackEventId) => {
      const def = FEEDBACK_EVENTS[id];
      if (!def) return;
      const now = Date.now();
      if (!shouldTriggerEvent(id, now, lastFiredAt)) return;
      lastFiredAt.set(id, now);

      if (settings.soundEnabled) {
        try {
          const player = players[id];
          player.volume = def.volume * PROFILE_VOLUME[settings.soundProfile];
          player.seekTo(0);
          player.play();
        } catch {
          // رفض الجهاز/المتصفح للتشغيل لا يكسر مسار اللعب.
        }
      }

      if (def.haptic && settings.hapticsEnabled && Platform.OS !== "web") {
        try {
          if (def.haptic === "light") haptic.light();
          else if (def.haptic === "success") haptic.success();
          else if (def.haptic === "error") haptic.error();
          else haptic.heavy();
        } catch {
          // نفس الرعاية؛ اللعب لا يتوقف على الأجهزة بلا هابتكس.
        }
      }
    },
    // players تُعاد إنشاؤها مع كل تركيب من الداخل؛ القيمة ثابتة العنوان من expo-audio خلال الجلسة.
    [settings.soundEnabled, settings.soundProfile, settings.hapticsEnabled], // eslint-disable-line react-hooks/exhaustive-deps
  );

  return useMemo(() => ({ fire }), [fire]);
}
