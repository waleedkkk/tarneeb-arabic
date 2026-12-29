import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import { getApiBaseUrl } from "@/constants/oauth";
import type { GameAdminConfig, PublicMusicTrack } from "@/shared/game-admin-config";
import {
  computeEffectiveMusicVolume,
  resolveEffectiveMusicTrack,
  resolveMediaAssetUri,
  shouldPlayMusicForPhase,
  type MusicPlacement,
  type MusicTrackId,
} from "./music";
import { deferWebAudioPreload, syncLoopingPlayer } from "./sound-playback";
import type { GamePhase } from "./types";

const MUSIC_SOURCES: Record<string, number> = {
  "cafe-nights": require("../../assets/sounds/music-cafe-nights.mp3"),
  "tarab-evening": require("../../assets/sounds/music-tarab-evening.mp3"),
  "oud-taqasim": require("../../assets/sounds/music-oud-taqasim.mp3"),
};

const RAMP_STEPS = 8;
const RAMP_INTERVAL_MS = 32;

function isAppForeground(): boolean {
  const appActive = AppState.currentState !== "background" && AppState.currentState !== "inactive";
  const documentVisible = typeof document === "undefined" ? true : !document.hidden;
  return appActive && documentVisible;
}

function readWebMediaPaused(player: unknown): boolean {
  if (!player || typeof player !== "object" || !("media" in player)) return true;
  const media = (player as { media?: unknown }).media;
  if (!media || typeof media !== "object" || !("paused" in media)) return true;
  return Boolean((media as { paused?: unknown }).paused);
}

export interface UseBackgroundMusicInput {
  enabled: boolean;
  volumePercent: number;
  track: MusicTrackId;
  placement: MusicPlacement;
  autoDuck: boolean;
  phase: GamePhase;
  isHighTension: boolean;
  catalog?: readonly PublicMusicTrack[];
  audioConfig?: GameAdminConfig["audio"];
  playerLevel?: number;
}

export function useBackgroundMusic({
  enabled,
  volumePercent,
  track,
  placement,
  autoDuck,
  phase,
  isHighTension,
  catalog,
  audioConfig,
  playerLevel,
}: UseBackgroundMusicInput): { duckForSfx: (durationMs?: number) => void } {
  const globalMute = audioConfig?.musicGlobalMute ?? false;
  const effectiveTrackId = useMemo(
    () =>
      resolveEffectiveMusicTrack({
        selectedTrack: track,
        phase,
        isHighTension,
        catalog,
        stageMusicRouting: audioConfig?.stageMusicRouting,
        playerLevel,
      }),
    [audioConfig?.stageMusicRouting, catalog, isHighTension, phase, playerLevel, track],
  );

  const shouldLoadTrack =
    !globalMute && enabled && volumePercent > 0 && shouldPlayMusicForPhase(phase, placement);

  const activeSource = useMemo(() => {
    if (!shouldLoadTrack) return null;
    const entry = catalog?.find((t) => t.id === effectiveTrackId);
    if (entry && entry.sourceType !== "builtin" && entry.audioUrl) {
      const uri = resolveMediaAssetUri(entry.audioUrl, getApiBaseUrl());
      if (uri) return { uri };
    }
    return MUSIC_SOURCES[effectiveTrackId] ?? MUSIC_SOURCES[track] ?? MUSIC_SOURCES["cafe-nights"];
  }, [catalog, effectiveTrackId, shouldLoadTrack, track]);

  const musicPlayer = useAudioPlayer(activeSource);

  if (typeof window !== "undefined") {
    deferWebAudioPreload([musicPlayer]);
  }

  const [isForeground, setIsForeground] = useState<boolean>(isAppForeground);
  const [isDuckingForSfx, setIsDuckingForSfx] = useState(false);
  const duckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rampTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const currentVolumeRef = useRef(0);
  const wasPlayingRef = useRef(false);

  const clearRamp = useCallback(() => {
    if (rampTimerRef.current) {
      clearInterval(rampTimerRef.current);
      rampTimerRef.current = null;
    }
  }, []);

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
      const appActive =
        AppState.currentState !== "background" && AppState.currentState !== "inactive";
      setIsForeground(!document.hidden && appActive);
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      appSub.remove();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    return () => {
      clearRamp();
      if (duckTimerRef.current) {
        clearTimeout(duckTimerRef.current);
        duckTimerRef.current = null;
      }
      syncLoopingPlayer(musicPlayer, false, 0);
    };
  }, [clearRamp, musicPlayer]);

  const { shouldPlay, volume: targetVolume } = useMemo(
    () =>
      computeEffectiveMusicVolume({
        enabled,
        volumePercent,
        phase,
        placement,
        autoDuck,
        isDuckingForSfx,
        isHighTension,
        isForeground,
        globalMute,
        maxVolumeCap: audioConfig?.musicMaxVolumeCap,
        autoDuckIntensity: audioConfig?.musicAutoDuckIntensity,
      }),
    [
      audioConfig?.musicAutoDuckIntensity,
      audioConfig?.musicMaxVolumeCap,
      autoDuck,
      enabled,
      globalMute,
      isDuckingForSfx,
      isForeground,
      isHighTension,
      phase,
      placement,
      volumePercent,
    ],
  );

  const rawMusicRate = audioConfig?.musicPlaybackRate;
  const musicPlaybackRate =
    typeof rawMusicRate === "number" && Number.isFinite(rawMusicRate)
      ? Math.round(Math.min(1.5, Math.max(0.5, rawMusicRate)) * 100) / 100
      : 1;

  const musicPlayerRef = useRef(musicPlayer);
  musicPlayerRef.current = musicPlayer;
  const shouldPlayRef = useRef(shouldPlay);
  shouldPlayRef.current = shouldPlay;
  const targetVolumeRef = useRef(targetVolume);
  targetVolumeRef.current = targetVolume;
  const musicPlaybackRateRef = useRef(musicPlaybackRate);
  musicPlaybackRateRef.current = musicPlaybackRate;

  useEffect(() => {
    clearRamp();
    if (!shouldPlay) {
      wasPlayingRef.current = false;
      currentVolumeRef.current = 0;
      syncLoopingPlayer(musicPlayer, false, 0, musicPlaybackRate);
      return;
    }

    if (!wasPlayingRef.current) {
      wasPlayingRef.current = true;
      currentVolumeRef.current = targetVolume;
      syncLoopingPlayer(musicPlayer, true, targetVolume, musicPlaybackRate);
      return;
    }

    const startVol = currentVolumeRef.current;
    const delta = targetVolume - startVol;
    if (Math.abs(delta) < 0.004) {
      currentVolumeRef.current = targetVolume;
      syncLoopingPlayer(musicPlayer, true, targetVolume, musicPlaybackRate);
      return;
    }

    let step = 0;
    syncLoopingPlayer(musicPlayer, true, startVol, musicPlaybackRate);
    rampTimerRef.current = setInterval(() => {
      step += 1;
      const t = Math.min(1, step / RAMP_STEPS);
      const nextVol = startVol + delta * t;
      currentVolumeRef.current = nextVol;
      try {
        musicPlayer.volume = nextVol;
      } catch {
        // يظل المشغل يعمل حتى إن رفض الجهاز ضبط المستوى مؤقتًا.
      }
      if (step >= RAMP_STEPS) {
        clearRamp();
      }
    }, RAMP_INTERVAL_MS);

    return clearRamp;
  }, [clearRamp, musicPlaybackRate, musicPlayer, shouldPlay, targetVolume]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const unlockIfPaused = () => {
      if (!shouldPlayRef.current) return;
      if (readWebMediaPaused(musicPlayerRef.current)) {
        currentVolumeRef.current = targetVolumeRef.current;
        syncLoopingPlayer(
          musicPlayerRef.current,
          true,
          targetVolumeRef.current,
          musicPlaybackRateRef.current,
        );
      }
    };
    document.addEventListener("pointerdown", unlockIfPaused);
    document.addEventListener("keydown", unlockIfPaused);
    return () => {
      document.removeEventListener("pointerdown", unlockIfPaused);
      document.removeEventListener("keydown", unlockIfPaused);
    };
  }, []);

  const duckForSfx = useCallback((durationMs = 1400) => {
    setIsDuckingForSfx(true);
    if (duckTimerRef.current) clearTimeout(duckTimerRef.current);
    duckTimerRef.current = setTimeout(() => {
      duckTimerRef.current = null;
      setIsDuckingForSfx(false);
    }, Math.max(250, durationMs));
  }, []);

  return useMemo(() => ({ duckForSfx }), [duckForSfx]);
}
