import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useCallback, useEffect, useMemo } from "react";
import { replayPlayerSound } from "./sound-playback";
import type { SoundProfile } from "./types";

const shuffleSource = require("../../assets/sounds/card-shuffle.mp3");
const cardSource = require("../../assets/sounds/card-place.mp3");
const trickSource = require("../../assets/sounds/trick-win.mp3");
const timerAlertSource = require("../../assets/sounds/timer-alert.mp3");
const contractSuccessSource = require("../../assets/sounds/contract-success-glass.mp3");
const contractFailureSource = require("../../assets/sounds/contract-failure-glass.mp3");
const bubblePopSource = require("../../assets/sounds/bubble-pop.wav");

const SOUND_VOLUME: Record<SoundProfile, number> = { "هادئة": 0.42, "متوازنة": 0.7, "بارزة": 0.95 };
const BUBBLE_POP_VOLUME_SCALE = 0.55;

function replay(player: ReturnType<typeof useAudioPlayer>, enabled: boolean, profile: SoundProfile, scale = 1) {
  if (!enabled) return;
  replayPlayerSound(player, Math.min(1, SOUND_VOLUME[profile] * scale));
}

interface UnlockablePlayer {
  volume: number;
  play(): unknown;
  pause(): void;
}

/**
 * فكّ قفل الصوت على الويب من أول إيماءة: المتصفحات تحجب play() قبل أي تفاعل
 * (رفض صامت)، فالتحميل البارد يبدأ صامتًا حتى بعد النقر لأن العناصر أُنشئت
 * قبل الإيماءة. تشغيل-ثم-إيقاف بمستوى صفر داخل معالج الإيماءة يفتح كل عنصر.
 * أصلي (native) بلا قفل — يُتجاوز. لا يغير أي سلوك حين يعمل الصوت أصلًا.
 */
function useWebAudioUnlock(players: UnlockablePlayer[], enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof document === "undefined") return;
    let unlocked = false;
    const unlock = () => {
      if (unlocked) return;
      unlocked = true;
      for (const player of players) {
        try {
          player.volume = 0;
          const result = player.play();
          if (result instanceof Promise) result.catch(() => undefined);
          player.pause();
        } catch {
          // عنصر غير جاهز — سيفك عند أول replay ناجح بعد إيماءة لاحقة.
          unlocked = false;
        }
      }
    };
    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);
    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
    };
  }, [enabled, players[0], players[1], players[2], players[3], players[4], players[5], players[6]]);
}

export function useGameSounds(enabled: boolean, profile: SoundProfile) {
  const shufflePlayer = useAudioPlayer(shuffleSource);
  const cardPlayer = useAudioPlayer(cardSource);
  const trickPlayer = useAudioPlayer(trickSource);
  const timerAlertPlayer = useAudioPlayer(timerAlertSource);
  const contractSuccessPlayer = useAudioPlayer(contractSuccessSource);
  const contractFailurePlayer = useAudioPlayer(contractFailureSource);
  const bubblePopPlayer = useAudioPlayer(bubblePopSource);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  }, []);

  useWebAudioUnlock(
    [shufflePlayer, cardPlayer, trickPlayer, timerAlertPlayer, contractSuccessPlayer, contractFailurePlayer, bubblePopPlayer],
    enabled,
  );

  const playShuffle = useCallback(() => replay(shufflePlayer, enabled, profile), [enabled, profile, shufflePlayer]);
  const playCard = useCallback(() => replay(cardPlayer, enabled, profile), [cardPlayer, enabled, profile]);
  const playTrick = useCallback(() => replay(trickPlayer, enabled, profile), [enabled, profile, trickPlayer]);
  const playTimerAlert = useCallback(() => replay(timerAlertPlayer, enabled, profile), [enabled, profile, timerAlertPlayer]);
  const playContractSuccess = useCallback(() => replay(contractSuccessPlayer, enabled, profile), [contractSuccessPlayer, enabled, profile]);
  const playContractFailure = useCallback(() => replay(contractFailurePlayer, enabled, profile), [contractFailurePlayer, enabled, profile]);
  const playBubblePop = useCallback(() => replay(bubblePopPlayer, enabled, profile, BUBBLE_POP_VOLUME_SCALE), [bubblePopPlayer, enabled, profile]);

  return useMemo(
    () => ({ playShuffle, playCard, playTrick, playTimerAlert, playContractSuccess, playContractFailure, playBubblePop }),
    [playBubblePop, playCard, playContractFailure, playContractSuccess, playShuffle, playTimerAlert, playTrick],
  );
}
