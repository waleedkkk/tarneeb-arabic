import { useEffect, useRef } from "react";
import { getApiBaseUrl } from "@/constants/oauth";
import type { GameAdminConfig, SfxCueId } from "@/shared/game-admin-config";
import { resolveMediaAssetUri } from "./music";
import type { SoundProfile } from "./types";

export const SOUND_VOLUME: Record<SoundProfile, number> = {
  "هادئة": 0.42,
  "متوازنة": 0.7,
  "بارزة": 0.95,
};

export function resolveCueSource(
  cueId: SfxCueId,
  builtinSource: number,
  audioConfig?: GameAdminConfig["audio"],
): number | { uri: string } {
  const customUrl = audioConfig?.sfxOverrides?.[cueId]?.customUrl;
  if (!customUrl) return builtinSource;
  const resolved = resolveMediaAssetUri(customUrl, getApiBaseUrl());
  return resolved ? { uri: resolved } : builtinSource;
}

export function resolveCueVolumeScale(
  cueId: SfxCueId,
  baseScale: number,
  audioConfig?: GameAdminConfig["audio"],
): number {
  const raw = audioConfig?.sfxOverrides?.[cueId]?.volumeScale;
  const overrideScale = typeof raw === "number" && Number.isFinite(raw) ? raw : 1;
  return baseScale * overrideScale;
}

export function resolveCuePlaybackRate(
  cueId: SfxCueId,
  baseRate: number | undefined,
  audioConfig?: GameAdminConfig["audio"],
): number | undefined {
  const raw = audioConfig?.sfxOverrides?.[cueId]?.playbackRate;
  const overrideRate = typeof raw === "number" && Number.isFinite(raw) ? Math.min(2, Math.max(0.5, raw)) : 1;
  if (baseRate === undefined && Math.abs(overrideRate - 1) < 0.001) return undefined;
  return Math.round(Math.min(2, Math.max(0.5, (baseRate ?? 1) * overrideRate)) * 100) / 100;
}

export function isCueEnabled(
  cueId: SfxCueId,
  enabled: boolean,
  audioConfig?: GameAdminConfig["audio"],
): boolean {
  if (!enabled) return false;
  if (audioConfig?.sfxGlobalEnabled === false) return false;
  if (audioConfig?.sfxOverrides?.[cueId]?.enabled === false) return false;
  return true;
}

export interface UnlockablePlayer {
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
export function useWebAudioUnlock(players: UnlockablePlayer[], enabled: boolean, onUnlocked?: () => void) {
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
