import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { deferWebAudioPreload, replayPlayerSound, syncLoopingPlayer } from "./sound-playback";
import type { SoundProfile } from "./types";

const shuffleSource = require("../../assets/sounds/card-shuffle.mp3");
const cardSource = require("../../assets/sounds/card-place.mp3");
const trickSource = require("../../assets/sounds/trick-win.mp3");
const timerAlertSource = require("../../assets/sounds/timer-alert.mp3");
const contractSuccessSource = require("../../assets/sounds/contract-success-glass.mp3");
const contractFailureSource = require("../../assets/sounds/contract-failure-glass.mp3");
const bubblePopSource = require("../../assets/sounds/bubble-pop.wav");
const cardSlamSource = require("../../assets/sounds/card-slam.mp3");
const trumpCutSource = require("../../assets/sounds/trump-cut.mp3");
const bidRaiseSource = require("../../assets/sounds/bid-raise.mp3");
const bidPassSource = require("../../assets/sounds/bid-pass.mp3");
const trumpRevealSource = require("../../assets/sounds/trump-reveal.mp3");
const trickLossSource = require("../../assets/sounds/trick-loss.mp3");
const matchVictorySource = require("../../assets/sounds/match-victory.mp3");
const matchDefeatSource = require("../../assets/sounds/match-defeat.mp3");
const levelUpSource = require("../../assets/sounds/level-up.mp3");
const majlisAmbienceSource = require("../../assets/sounds/majlis-ambience.mp3");

const SOUND_VOLUME: Record<SoundProfile, number> = { "هادئة": 0.42, "متوازنة": 0.7, "بارزة": 0.95 };
const BUBBLE_POP_VOLUME_SCALE = 0.55;

function replay(
  player: ReturnType<typeof useAudioPlayer>,
  enabled: boolean,
  profile: SoundProfile,
  scale = 1,
  playbackRate?: number,
) {
  if (!enabled) return;
  replayPlayerSound(player, Math.min(1, SOUND_VOLUME[profile] * scale), playbackRate);
}

interface UnlockablePlayer {
  volume: number;
  play(): unknown;
  pause(): void;
}

function isAppForeground(): boolean {
  const appActive = AppState.currentState !== "background" && AppState.currentState !== "inactive";
  const documentVisible = typeof document === "undefined" ? true : !document.hidden;
  return appActive && documentVisible;
}

/**
 * فكّ قفل الصوت على الويب من أول إيماءة: المتصفحات تحجب play() قبل أي تفاعل
 * (رفض صامت)، فالتحميل البارد يبدأ صامتًا حتى بعد النقر لأن العناصر أُنشئت
 * قبل الإيماءة. تشغيل-ثم-إيقاف بمستوى صفر داخل معالج الإيماءة يفتح كل عنصر.
 * أصلي (native) بلا قفل — يُتجاوز. لا يغير أي سلوك حين يعمل الصوت أصلًا.
 */
function useWebAudioUnlock(players: UnlockablePlayer[], enabled: boolean, onUnlocked?: () => void) {
  const playersRef = useRef(players);
  playersRef.current = players;
  const onUnlockedRef = useRef(onUnlocked);
  onUnlockedRef.current = onUnlocked;

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof document === "undefined") return;
    let unlocked = false;
    const unlock = () => {
      if (unlocked) return;
      unlocked = true;
      for (const player of playersRef.current) {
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
      onUnlockedRef.current?.();
    };
    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);
    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
    };
  }, [enabled]);
}

export function useGameSounds(enabled: boolean, profile: SoundProfile, ambientEnabled = false) {
  const shufflePlayer = useAudioPlayer(shuffleSource);
  const cardPlayer = useAudioPlayer(cardSource);
  const cardSlamPlayer = useAudioPlayer(cardSlamSource);
  const trumpCutPlayer = useAudioPlayer(trumpCutSource);
  const bidRaisePlayer = useAudioPlayer(bidRaiseSource);
  const bidPassPlayer = useAudioPlayer(bidPassSource);
  const trumpRevealPlayer = useAudioPlayer(trumpRevealSource);
  const trickPlayer = useAudioPlayer(trickSource);
  const trickLossPlayer = useAudioPlayer(trickLossSource);
  const timerAlertPlayer = useAudioPlayer(timerAlertSource);
  const contractSuccessPlayer = useAudioPlayer(contractSuccessSource);
  const contractFailurePlayer = useAudioPlayer(contractFailureSource);
  const bubblePopPlayer = useAudioPlayer(bubblePopSource);
  const matchVictoryPlayer = useAudioPlayer(matchVictorySource);
  const matchDefeatPlayer = useAudioPlayer(matchDefeatSource);
  const levelUpPlayer = useAudioPlayer(levelUpSource);
  const ambientPlayer = useAudioPlayer(ambientEnabled ? majlisAmbienceSource : null);

  if (typeof window !== "undefined") {
    deferWebAudioPreload([
      shufflePlayer,
      cardPlayer,
      cardSlamPlayer,
      trumpCutPlayer,
      bidRaisePlayer,
      bidPassPlayer,
      trumpRevealPlayer,
      trickPlayer,
      trickLossPlayer,
      timerAlertPlayer,
      contractSuccessPlayer,
      contractFailurePlayer,
      bubblePopPlayer,
      matchVictoryPlayer,
      matchDefeatPlayer,
      levelUpPlayer,
      ambientPlayer,
    ]);
  }

  const [isForeground, setIsForeground] = useState<boolean>(isAppForeground);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  }, []);

  useEffect(() => {
    const appSub = AppState.addEventListener("change", (nextState) => {
      const documentVisible = typeof document === "undefined" ? true : !document.hidden;
      setIsForeground(nextState === "active" && documentVisible);
    });
    if (typeof document === "undefined") {
      return () => {
        appSub.remove();
      };
    }
    const handleVisibilityChange = () => {
      const appActive = AppState.currentState !== "background" && AppState.currentState !== "inactive";
      setIsForeground(!document.hidden && appActive);
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      appSub.remove();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const ambientVolume = SOUND_VOLUME[profile] * 0.28;

  useEffect(() => {
    syncLoopingPlayer(ambientPlayer, enabled && ambientEnabled && isForeground, ambientVolume);
  }, [ambientEnabled, ambientPlayer, ambientVolume, enabled, isForeground]);

  useEffect(() => {
    return () => {
      syncLoopingPlayer(ambientPlayer, false, 0);
    };
  }, [ambientPlayer]);

  const handleWebAudioUnlocked = useCallback(() => {
    if (enabled && ambientEnabled && isForeground) {
      syncLoopingPlayer(ambientPlayer, true, ambientVolume);
    }
  }, [ambientEnabled, ambientPlayer, ambientVolume, enabled, isForeground]);

  useWebAudioUnlock(
    [
      shufflePlayer,
      cardPlayer,
      cardSlamPlayer,
      trumpCutPlayer,
      bidRaisePlayer,
      bidPassPlayer,
      trumpRevealPlayer,
      trickPlayer,
      trickLossPlayer,
      timerAlertPlayer,
      contractSuccessPlayer,
      contractFailurePlayer,
      bubblePopPlayer,
      matchVictoryPlayer,
      matchDefeatPlayer,
      levelUpPlayer,
      ...(ambientEnabled ? [ambientPlayer] : []),
    ],
    enabled,
    handleWebAudioUnlocked,
  );

  const playShuffle = useCallback(() => replay(shufflePlayer, enabled, profile), [enabled, profile, shufflePlayer]);
  const playCard = useCallback(() => replay(cardPlayer, enabled, profile), [cardPlayer, enabled, profile]);
  const playCardSlam = useCallback(() => replay(cardSlamPlayer, enabled, profile), [cardSlamPlayer, enabled, profile]);
  const playTrumpCut = useCallback(() => replay(trumpCutPlayer, enabled, profile), [enabled, profile, trumpCutPlayer]);
  const playBidRaise = useCallback(
    (bid?: number) => {
      const rate = bid ? Math.min(1.24, Math.max(0.94, 0.94 + (bid - 7) * 0.05)) : 1;
      replay(bidRaisePlayer, enabled, profile, 1, rate);
    },
    [bidRaisePlayer, enabled, profile],
  );
  const playBidPass = useCallback(() => replay(bidPassPlayer, enabled, profile), [bidPassPlayer, enabled, profile]);
  const playTrumpReveal = useCallback(() => replay(trumpRevealPlayer, enabled, profile), [enabled, profile, trumpRevealPlayer]);
  const playTrick = useCallback(() => replay(trickPlayer, enabled, profile), [enabled, profile, trickPlayer]);
  const playTrickLoss = useCallback(() => replay(trickLossPlayer, enabled, profile), [enabled, profile, trickLossPlayer]);
  const playTimerAlert = useCallback(() => replay(timerAlertPlayer, enabled, profile), [enabled, profile, timerAlertPlayer]);
  const playContractSuccess = useCallback(() => replay(contractSuccessPlayer, enabled, profile), [contractSuccessPlayer, enabled, profile]);
  const playContractFailure = useCallback(() => replay(contractFailurePlayer, enabled, profile), [contractFailurePlayer, enabled, profile]);
  const playBubblePop = useCallback(() => replay(bubblePopPlayer, enabled, profile, BUBBLE_POP_VOLUME_SCALE), [bubblePopPlayer, enabled, profile]);
  const playMatchVictory = useCallback(() => replay(matchVictoryPlayer, enabled, profile), [enabled, matchVictoryPlayer, profile]);
  const playMatchDefeat = useCallback(() => replay(matchDefeatPlayer, enabled, profile), [enabled, matchDefeatPlayer, profile]);
  const playLevelUp = useCallback(() => replay(levelUpPlayer, enabled, profile), [enabled, levelUpPlayer, profile]);

  return useMemo(
    () => ({
      playShuffle,
      playCard,
      playCardSlam,
      playTrumpCut,
      playBidRaise,
      playBidPass,
      playTrumpReveal,
      playTrick,
      playTrickLoss,
      playTimerAlert,
      playContractSuccess,
      playContractFailure,
      playBubblePop,
      playMatchVictory,
      playMatchDefeat,
      playLevelUp,
    }),
    [
      playBidPass,
      playBidRaise,
      playBubblePop,
      playCard,
      playCardSlam,
      playContractFailure,
      playContractSuccess,
      playLevelUp,
      playMatchDefeat,
      playMatchVictory,
      playShuffle,
      playTimerAlert,
      playTrick,
      playTrickLoss,
      playTrumpCut,
      playTrumpReveal,
    ],
  );
}
