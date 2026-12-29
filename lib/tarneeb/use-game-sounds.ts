import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import type { GameAdminConfig, SfxCueId } from "@/shared/game-admin-config";
import { resolveMediaAssetUri } from "./music";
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

function resolveCueSource(
  cueId: SfxCueId,
  builtinSource: number,
  audioConfig?: GameAdminConfig["audio"],
): number | { uri: string } {
  const customUrl = audioConfig?.sfxOverrides?.[cueId]?.customUrl;
  if (!customUrl) return builtinSource;
  const resolved = resolveMediaAssetUri(customUrl, getApiBaseUrl());
  return resolved ? { uri: resolved } : builtinSource;
}

function resolveCueVolumeScale(
  cueId: SfxCueId,
  baseScale: number,
  audioConfig?: GameAdminConfig["audio"],
): number {
  const raw = audioConfig?.sfxOverrides?.[cueId]?.volumeScale;
  const overrideScale = typeof raw === "number" && Number.isFinite(raw) ? raw : 1;
  return baseScale * overrideScale;
}

function resolveCuePlaybackRate(
  cueId: SfxCueId,
  baseRate: number | undefined,
  audioConfig?: GameAdminConfig["audio"],
): number | undefined {
  const raw = audioConfig?.sfxOverrides?.[cueId]?.playbackRate;
  const overrideRate = typeof raw === "number" && Number.isFinite(raw) ? Math.min(2, Math.max(0.5, raw)) : 1;
  if (baseRate === undefined && Math.abs(overrideRate - 1) < 0.001) return undefined;
  return Math.round(Math.min(2, Math.max(0.5, (baseRate ?? 1) * overrideRate)) * 100) / 100;
}

function isCueEnabled(
  cueId: SfxCueId,
  enabled: boolean,
  audioConfig?: GameAdminConfig["audio"],
): boolean {
  if (!enabled) return false;
  if (audioConfig?.sfxGlobalEnabled === false) return false;
  if (audioConfig?.sfxOverrides?.[cueId]?.enabled === false) return false;
  return true;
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

export function useGameSounds(
  enabled: boolean,
  profile: SoundProfile,
  ambientEnabled = false,
  audioConfig?: GameAdminConfig["audio"],
) {
  const shufflePlayer = useAudioPlayer(resolveCueSource("cardShuffle", shuffleSource, audioConfig));
  const cardPlayer = useAudioPlayer(resolveCueSource("cardPlay", cardSource, audioConfig));
  const cardSlamPlayer = useAudioPlayer(resolveCueSource("cardSlam", cardSlamSource, audioConfig));
  const trumpCutPlayer = useAudioPlayer(resolveCueSource("trumpCut", trumpCutSource, audioConfig));
  const bidRaisePlayer = useAudioPlayer(resolveCueSource("bidRaise", bidRaiseSource, audioConfig));
  const bidPassPlayer = useAudioPlayer(resolveCueSource("bidPass", bidPassSource, audioConfig));
  const trumpRevealPlayer = useAudioPlayer(resolveCueSource("trumpReveal", trumpRevealSource, audioConfig));
  const trickPlayer = useAudioPlayer(resolveCueSource("trickWin", trickSource, audioConfig));
  const trickLossPlayer = useAudioPlayer(resolveCueSource("trickLoss", trickLossSource, audioConfig));
  const timerAlertPlayer = useAudioPlayer(resolveCueSource("timerAlert", timerAlertSource, audioConfig));
  const contractSuccessPlayer = useAudioPlayer(resolveCueSource("contractSuccess", contractSuccessSource, audioConfig));
  const contractFailurePlayer = useAudioPlayer(resolveCueSource("contractFailure", contractFailureSource, audioConfig));
  const bubblePopPlayer = useAudioPlayer(resolveCueSource("bubblePop", bubblePopSource, audioConfig));
  const matchVictoryPlayer = useAudioPlayer(resolveCueSource("matchVictory", matchVictorySource, audioConfig));
  const matchDefeatPlayer = useAudioPlayer(resolveCueSource("matchDefeat", matchDefeatSource, audioConfig));
  const levelUpPlayer = useAudioPlayer(resolveCueSource("levelUp", levelUpSource, audioConfig));
  const ambientCueAllowed = isCueEnabled("majlisAmbience", true, audioConfig);
  const ambientPlayer = useAudioPlayer(
    ambientEnabled && ambientCueAllowed
      ? resolveCueSource("majlisAmbience", majlisAmbienceSource, audioConfig)
      : null,
  );

  const playerCueMap = useMemo(
    () =>
      new Map<unknown, SfxCueId>([
        [shufflePlayer, "cardShuffle"],
        [cardPlayer, "cardPlay"],
        [cardSlamPlayer, "cardSlam"],
        [trumpCutPlayer, "trumpCut"],
        [bidRaisePlayer, "bidRaise"],
        [bidPassPlayer, "bidPass"],
        [trumpRevealPlayer, "trumpReveal"],
        [trickPlayer, "trickWin"],
        [trickLossPlayer, "trickLoss"],
        [timerAlertPlayer, "timerAlert"],
        [contractSuccessPlayer, "contractSuccess"],
        [contractFailurePlayer, "contractFailure"],
        [bubblePopPlayer, "bubblePop"],
        [matchVictoryPlayer, "matchVictory"],
        [matchDefeatPlayer, "matchDefeat"],
        [levelUpPlayer, "levelUp"],
      ]),
    [
      bidPassPlayer,
      bidRaisePlayer,
      bubblePopPlayer,
      cardPlayer,
      cardSlamPlayer,
      contractFailurePlayer,
      contractSuccessPlayer,
      levelUpPlayer,
      matchDefeatPlayer,
      matchVictoryPlayer,
      shufflePlayer,
      timerAlertPlayer,
      trickLossPlayer,
      trickPlayer,
      trumpCutPlayer,
      trumpRevealPlayer,
    ],
  );

  const replay = useCallback(
    (
      player: ReturnType<typeof useAudioPlayer>,
      isEnabled: boolean,
      currentProfile: SoundProfile,
      scale = 1,
      playbackRate?: number,
    ) => {
      const cueId = playerCueMap.get(player);
      if (cueId) {
        if (!isCueEnabled(cueId, isEnabled, audioConfig)) return;
        const effectiveScale = resolveCueVolumeScale(cueId, scale, audioConfig);
        const effectiveRate = resolveCuePlaybackRate(cueId, playbackRate, audioConfig);
        replayPlayerSound(player, Math.min(1, SOUND_VOLUME[currentProfile] * effectiveScale), effectiveRate);
        return;
      }
      if (!isEnabled) return;
      replayPlayerSound(player, Math.min(1, SOUND_VOLUME[currentProfile] * scale), playbackRate);
    },
    [audioConfig, playerCueMap],
  );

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

  const baseAmbientVolume = SOUND_VOLUME[profile] * 0.28;
  const ambientVolume = Math.min(1, resolveCueVolumeScale("majlisAmbience", baseAmbientVolume, audioConfig));
  const ambientPlaybackRate = resolveCuePlaybackRate("majlisAmbience", undefined, audioConfig) ?? 1;

  useEffect(() => {
    if (!ambientCueAllowed) {
      syncLoopingPlayer(ambientPlayer, false, 0, ambientPlaybackRate);
      return;
    }
    syncLoopingPlayer(ambientPlayer, enabled && ambientEnabled && isForeground, ambientVolume, ambientPlaybackRate);
  }, [ambientCueAllowed, ambientEnabled, ambientPlaybackRate, ambientPlayer, ambientVolume, enabled, isForeground]);

  useEffect(() => {
    return () => {
      syncLoopingPlayer(ambientPlayer, false, 0, ambientPlaybackRate);
    };
  }, [ambientPlaybackRate, ambientPlayer]);

  const handleWebAudioUnlocked = useCallback(() => {
    if (enabled && ambientEnabled && ambientCueAllowed && isForeground) {
      syncLoopingPlayer(ambientPlayer, true, ambientVolume, ambientPlaybackRate);
    }
  }, [ambientCueAllowed, ambientEnabled, ambientPlaybackRate, ambientPlayer, ambientVolume, enabled, isForeground]);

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
    enabled && (audioConfig?.sfxGlobalEnabled ?? true),
    handleWebAudioUnlocked,
  );

  const playShuffle = useCallback(() => replay(shufflePlayer, enabled, profile), [enabled, profile, replay, shufflePlayer]);
  const playCard = useCallback(() => replay(cardPlayer, enabled, profile), [cardPlayer, enabled, profile, replay]);
  const playCardSlam = useCallback(() => replay(cardSlamPlayer, enabled, profile), [cardSlamPlayer, enabled, profile, replay]);
  const playTrumpCut = useCallback(() => replay(trumpCutPlayer, enabled, profile), [enabled, profile, replay, trumpCutPlayer]);
  const playBidRaise = useCallback(
    (bid?: number) => {
      const rate = bid ? Math.min(1.24, Math.max(0.94, 0.94 + (bid - 7) * 0.05)) : 1;
      replay(bidRaisePlayer, enabled, profile, 1, rate);
    },
    [bidRaisePlayer, enabled, profile, replay],
  );
  const playBidPass = useCallback(() => replay(bidPassPlayer, enabled, profile), [bidPassPlayer, enabled, profile, replay]);
  const playTrumpReveal = useCallback(() => replay(trumpRevealPlayer, enabled, profile), [enabled, profile, replay, trumpRevealPlayer]);
  const playTrick = useCallback(() => replay(trickPlayer, enabled, profile), [enabled, profile, replay, trickPlayer]);
  const playTrickLoss = useCallback(() => replay(trickLossPlayer, enabled, profile), [enabled, profile, replay, trickLossPlayer]);
  const playTimerAlert = useCallback(() => replay(timerAlertPlayer, enabled, profile), [enabled, profile, replay, timerAlertPlayer]);
  const playContractSuccess = useCallback(() => replay(contractSuccessPlayer, enabled, profile), [contractSuccessPlayer, enabled, profile, replay]);
  const playContractFailure = useCallback(() => replay(contractFailurePlayer, enabled, profile), [contractFailurePlayer, enabled, profile, replay]);
  const playBubblePop = useCallback(() => replay(bubblePopPlayer, enabled, profile, BUBBLE_POP_VOLUME_SCALE), [bubblePopPlayer, enabled, profile, replay]);
  const playMatchVictory = useCallback(() => replay(matchVictoryPlayer, enabled, profile), [enabled, matchVictoryPlayer, profile, replay]);
  const playMatchDefeat = useCallback(() => replay(matchDefeatPlayer, enabled, profile), [enabled, matchDefeatPlayer, profile, replay]);
  const playLevelUp = useCallback(() => replay(levelUpPlayer, enabled, profile), [enabled, levelUpPlayer, profile, replay]);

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
