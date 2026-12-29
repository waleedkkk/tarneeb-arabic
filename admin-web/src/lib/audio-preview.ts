import type {
  BuiltinMusicTrackId,
  GameAdminConfig,
  PublicMusicTrack,
  SfxCueId,
} from "../../../shared/game-admin-config";
import { resolveMediaPreviewUrl } from "./media-client";

export const BUILTIN_MUSIC_SOUND_URLS: Record<BuiltinMusicTrackId, string> = {
  "cafe-nights": "/admin/sounds/music-cafe-nights.mp3",
  "tarab-evening": "/admin/sounds/music-tarab-evening.mp3",
  "oud-taqasim": "/admin/sounds/music-oud-taqasim.mp3",
};

export const BUILTIN_SFX_SOUND_URLS: Record<SfxCueId, string> = {
  cardShuffle: "/admin/sounds/card-shuffle.mp3",
  cardPlay: "/admin/sounds/card-place.mp3",
  cardSlam: "/admin/sounds/card-slam.mp3",
  trumpCut: "/admin/sounds/trump-cut.mp3",
  bidRaise: "/admin/sounds/bid-raise.mp3",
  bidPass: "/admin/sounds/bid-pass.mp3",
  trumpReveal: "/admin/sounds/trump-reveal.mp3",
  trickWin: "/admin/sounds/trick-win.mp3",
  trickLoss: "/admin/sounds/trick-loss.mp3",
  timerAlert: "/admin/sounds/timer-alert.mp3",
  contractSuccess: "/admin/sounds/contract-success-glass.mp3",
  contractFailure: "/admin/sounds/contract-failure-glass.mp3",
  bubblePop: "/admin/sounds/bubble-pop.wav",
  matchVictory: "/admin/sounds/match-victory.mp3",
  matchDefeat: "/admin/sounds/match-defeat.mp3",
  levelUp: "/admin/sounds/level-up.mp3",
  majlisAmbience: "/admin/sounds/majlis-ambience.mp3",
  roomEnter: "/admin/sounds/room-enter.mp3",
  roomPlayerJoin: "/admin/sounds/room-player-join.mp3",
  roomPlayerLeave: "/admin/sounds/room-player-leave.mp3",
  roomInvite: "/admin/sounds/room-invite.mp3",
  roomMatchStart: "/admin/sounds/room-match-start.mp3",
};

export type PreviewStage = "home" | "playing" | "tension" | "roundResult";
export type MusicDuckIntensity = GameAdminConfig["audio"]["musicAutoDuckIntensity"];
export type SoundProfileValue = GameAdminConfig["defaults"]["soundProfile"];
export type MusicPlacementValue = GameAdminConfig["defaults"]["musicPlacement"];

export const PREVIEW_STAGES: readonly {
  id: PreviewStage;
  label: string;
  phase: "home" | "playing" | "roundResult";
  isHighTension: boolean;
}[] = [
  { id: "home", label: "الشاشة الأولى", phase: "home", isHighTension: false },
  { id: "playing", label: "أثناء اللعب", phase: "playing", isHighTension: false },
  { id: "tension", label: "اللحظات الحاسمة", phase: "playing", isHighTension: true },
  { id: "roundResult", label: "نهاية الجولة", phase: "roundResult", isHighTension: false },
] as const;

export const PREVIEW_DUCK_PROFILES: Record<
  MusicDuckIntensity,
  { roundResult: number; highTension: number; other: number; sfxDuck: number }
> = {
  soft: { roundResult: 0.82, highTension: 0.84, other: 0.74, sfxDuck: 0.45 },
  balanced: { roundResult: 0.68, highTension: 0.72, other: 0.58, sfxDuck: 0.28 },
  strong: { roundResult: 0.52, highTension: 0.55, other: 0.42, sfxDuck: 0.16 },
};

export const PREVIEW_SFX_PROFILE_VOLUMES: Record<SoundProfileValue, number> = {
  "هادئة": 0.42,
  "متوازنة": 0.7,
  "بارزة": 0.95,
};

export const PREVIEW_SFX_BASE_SCALES: Partial<Record<SfxCueId, number>> = {
  bubblePop: 0.55,
  majlisAmbience: 0.28,
  roomPlayerLeave: 0.85,
};

const FALLBACK_BUILTIN_TRACKS: readonly PublicMusicTrack[] = [
  {
    id: "cafe-nights",
    title: "ليالي المقهى",
    maqam: "مقام البياتي · راست",
    subtitle: "تخت شرقي دافئ بروح المقاهي العربية",
    sourceType: "builtin",
    audioUrl: null,
    mediaAssetId: null,
    enabled: true,
    isDefault: true,
    unlockLevel: 1,
    sortOrder: 0,
    stageTag: "any",
  },
  {
    id: "tarab-evening",
    title: "سهرة طرب كلاسيكي",
    maqam: "مقام النهاوند",
    subtitle: "كمانجات وعود حالم مع رِقّ هادئ",
    sourceType: "builtin",
    audioUrl: null,
    mediaAssetId: null,
    enabled: true,
    isDefault: false,
    unlockLevel: 1,
    sortOrder: 1,
    stageTag: "any",
  },
  {
    id: "oud-taqasim",
    title: "تقاسيم عود وقانون",
    maqam: "مقام الحجاز",
    subtitle: "هادئة بلا إيقاع للتركيز والمزايدة",
    sourceType: "builtin",
    audioUrl: null,
    mediaAssetId: null,
    enabled: true,
    isDefault: false,
    unlockLevel: 1,
    sortOrder: 2,
    stageTag: "any",
  },
];

function clampPercent(value: number, fallback = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function shouldPlayForPlacement(
  phase: "home" | "playing" | "roundResult",
  placement: MusicPlacementValue,
): boolean {
  if (placement === "always") return true;
  if (placement === "homeOnly") return phase === "home";
  return phase !== "home";
}

export function resolveMusicTrackPreviewUrl(
  track: Pick<PublicMusicTrack, "id" | "sourceType" | "audioUrl">,
): string | null {
  if (track.sourceType !== "builtin" && track.audioUrl) {
    return resolveMediaPreviewUrl(track.audioUrl);
  }
  if (Object.prototype.hasOwnProperty.call(BUILTIN_MUSIC_SOUND_URLS, track.id)) {
    return BUILTIN_MUSIC_SOUND_URLS[track.id as BuiltinMusicTrackId];
  }
  return resolveMediaPreviewUrl(track.audioUrl);
}

export function resolveSfxCuePreviewUrl(cueId: SfxCueId, customUrl?: string | null): string {
  return resolveMediaPreviewUrl(customUrl) ?? BUILTIN_SFX_SOUND_URLS[cueId];
}

export interface PreviewMusicInput {
  audio: GameAdminConfig["audio"];
  defaults: Pick<
    GameAdminConfig["defaults"],
    "musicEnabled" | "musicTrack" | "musicVolume" | "musicPlacement" | "musicAutoDuck"
  >;
  tracks: readonly PublicMusicTrack[];
  stage: PreviewStage;
  playerVolumePercent?: number;
  playerPlacement?: MusicPlacementValue;
  playerAutoDuck?: boolean;
  playerMusicEnabled?: boolean;
  isDuckingForSfx?: boolean;
  forcedTrackId?: string | null;
  playbackRateOverride?: number;
  bypassMute?: boolean;
}

export interface PreviewMusicState {
  resolvedTrack: PublicMusicTrack | null;
  url: string | null;
  routedByStage: boolean;
  requestedPercent: number;
  maxVolumeCap: number;
  clampedPercent: number;
  wasCapped: boolean;
  phaseMultiplier: number;
  sfxDuckMultiplier: number;
  unmutedVolume: number;
  shouldPlay: boolean;
  volume: number;
  playbackRate: number;
  muteReason: string | null;
}

export function computePreviewMusicState(input: PreviewMusicInput): PreviewMusicState {
  const stageMeta = PREVIEW_STAGES.find((entry) => entry.id === input.stage) ?? PREVIEW_STAGES[0];
  const catalog = input.tracks.length > 0 ? input.tracks : FALLBACK_BUILTIN_TRACKS;
  const enabledTracks = catalog.filter((track) => track.enabled);
  const enabledById = new Map(enabledTracks.map((track) => [track.id, track]));

  let resolvedTrack: PublicMusicTrack | null = null;
  let routedByStage = false;
  let forcedTrack: PublicMusicTrack | null = null;

  if (input.forcedTrackId) {
    forcedTrack = catalog.find((track) => track.id === input.forcedTrackId) ?? null;
    resolvedTrack = forcedTrack;
  } else if (enabledTracks.length > 0) {
    const routing = input.audio.stageMusicRouting;
    if (routing?.enabled) {
      if (stageMeta.phase === "home" && routing.homeTrackId && enabledById.has(routing.homeTrackId)) {
        resolvedTrack = enabledById.get(routing.homeTrackId) ?? null;
        routedByStage = true;
      } else if (stageMeta.isHighTension && routing.tensionTrackId && enabledById.has(routing.tensionTrackId)) {
        resolvedTrack = enabledById.get(routing.tensionTrackId) ?? null;
        routedByStage = true;
      } else if (stageMeta.phase !== "home" && routing.matchTrackId && enabledById.has(routing.matchTrackId)) {
        resolvedTrack = enabledById.get(routing.matchTrackId) ?? null;
        routedByStage = true;
      }
    }
    if (!resolvedTrack) {
      if (enabledById.has(input.defaults.musicTrack)) {
        resolvedTrack = enabledById.get(input.defaults.musicTrack) ?? null;
      } else {
        resolvedTrack = enabledTracks.find((track) => track.isDefault) ?? enabledTracks[0] ?? null;
      }
    }
  }

  const url = resolvedTrack ? resolveMusicTrackPreviewUrl(resolvedTrack) : null;
  const requestedPercent = clampPercent(
    input.playerVolumePercent ?? input.defaults.musicVolume,
    45,
  );
  const maxVolumeCap = clampPercent(input.audio.musicMaxVolumeCap, 100);
  const clampedPercent = Math.min(maxVolumeCap, requestedPercent);
  const wasCapped = requestedPercent > maxVolumeCap;
  const playerMusicEnabled = input.playerMusicEnabled ?? input.defaults.musicEnabled;
  const playerPlacement = input.playerPlacement ?? input.defaults.musicPlacement;
  const playerAutoDuck = input.playerAutoDuck ?? input.defaults.musicAutoDuck;

  const duckProfile = PREVIEW_DUCK_PROFILES[input.audio.musicAutoDuckIntensity ?? "balanced"];
  let phaseMultiplier = 1.0;
  if (playerAutoDuck) {
    if (stageMeta.phase === "home") {
      phaseMultiplier = 1.0;
    } else if (stageMeta.phase === "roundResult") {
      phaseMultiplier = duckProfile.roundResult;
    } else if (stageMeta.phase === "playing" && stageMeta.isHighTension) {
      phaseMultiplier = duckProfile.highTension;
    } else {
      phaseMultiplier = duckProfile.other;
    }
  }
  const sfxDuckMultiplier = playerAutoDuck && input.isDuckingForSfx ? duckProfile.sfxDuck : 1.0;

  const effectiveAuditionPercent =
    input.bypassMute && clampedPercent <= 0
      ? Math.max(clampedPercent, requestedPercent > 0 ? requestedPercent : 45)
      : clampedPercent;
  const baseGain = Math.pow(effectiveAuditionPercent / 100, 1.35) * 0.52;
  const unmutedVolume =
    Math.round(Math.max(0, Math.min(0.65, baseGain * phaseMultiplier * sfxDuckMultiplier)) * 10000) /
    10000;

  let muteReason: string | null = null;
  if (input.audio.musicGlobalMute) {
    muteReason = "كتم الموسيقى العالمي مفعّل لجميع اللاعبين";
  } else if (!playerMusicEnabled) {
    muteReason = "الموسيقى الافتراضية متوقفة للاعبين الجدد";
  } else if (forcedTrack && !forcedTrack.enabled) {
    muteReason = "هذه المقطوعة معطّلة حاليًا في المكتبة";
  } else if (!resolvedTrack || !url) {
    muteReason = "لا توجد مقطوعة صالحة للتشغيل";
  } else if (maxVolumeCap <= 0) {
    muteReason = "سقف مستوى الموسيقى الأقصى مضبوط على 0%";
  } else if (requestedPercent <= 0) {
    muteReason = "مستوى صوت الموسيقى مضبوط على 0%";
  } else if (!shouldPlayForPlacement(stageMeta.phase, playerPlacement)) {
    muteReason = "موضع التشغيل الافتراضي يمنع الموسيقى في هذه المرحلة";
  }

  const shouldPlay = input.bypassMute
    ? url !== null && unmutedVolume > 0
    : muteReason === null && url !== null && unmutedVolume > 0;
  const rawMusicRate = input.playbackRateOverride ?? input.audio.musicPlaybackRate;
  const playbackRate = clampPlaybackRate(rawMusicRate, 0.5, 1.5);

  return {
    resolvedTrack,
    url,
    routedByStage,
    requestedPercent,
    maxVolumeCap,
    clampedPercent,
    wasCapped,
    phaseMultiplier,
    sfxDuckMultiplier,
    unmutedVolume,
    shouldPlay,
    volume: shouldPlay ? unmutedVolume : 0,
    playbackRate,
    muteReason,
  };
}

export interface PreviewSfxInput {
  cueId: SfxCueId;
  audio: GameAdminConfig["audio"];
  defaults: Pick<
    GameAdminConfig["defaults"],
    "soundEnabled" | "soundProfile" | "ambientAudioEnabled"
  >;
  profileOverride?: SoundProfileValue;
  soundEnabledOverride?: boolean;
  volumeScaleOverride?: number;
  playbackRateOverride?: number;
  requireAmbientDefault?: boolean;
  bypassMute?: boolean;
}

export interface PreviewSfxState {
  cueId: SfxCueId;
  url: string;
  isCustom: boolean;
  isLooping: boolean;
  profile: SoundProfileValue;
  profileBase: number;
  baseScale: number;
  volumeScale: number;
  playbackRate: number;
  overrideEnabled: boolean;
  unmutedVolume: number;
  ambientDefaultOff: boolean;
  muteReason: string | null;
  shouldPlay: boolean;
  volume: number;
}

export function computePreviewSfxState(input: PreviewSfxInput): PreviewSfxState {
  const override = input.audio.sfxOverrides?.[input.cueId];
  const url = resolveSfxCuePreviewUrl(input.cueId, override?.customUrl);
  const isCustom = Boolean(resolveMediaPreviewUrl(override?.customUrl));
  const isLooping = input.cueId === "majlisAmbience";
  const profile = input.profileOverride ?? input.defaults.soundProfile;
  const profileBase = PREVIEW_SFX_PROFILE_VOLUMES[profile] ?? PREVIEW_SFX_PROFILE_VOLUMES["متوازنة"];
  const baseScale = PREVIEW_SFX_BASE_SCALES[input.cueId] ?? 1;
  const rawScale = input.volumeScaleOverride ?? override?.volumeScale;
  const volumeScale = typeof rawScale === "number" && Number.isFinite(rawScale) ? rawScale : 1;
  const playbackRate = clampPlaybackRate(input.playbackRateOverride ?? override?.playbackRate, 0.5, 2);
  const overrideEnabled = override?.enabled ?? true;
  const effectiveSoundEnabled = input.soundEnabledOverride ?? input.defaults.soundEnabled;
  const ambientDefaultOff = isLooping && !input.defaults.ambientAudioEnabled;

  const unmutedVolume =
    Math.round(Math.min(1, Math.max(0, profileBase * baseScale * volumeScale)) * 10000) / 10000;

  let muteReason: string | null = null;
  if (!input.audio.sfxGlobalEnabled) {
    muteReason = "المؤثرات الصوتية مكتومة عالميًا";
  } else if (!overrideEnabled) {
    muteReason = "هذا المؤثر معطّل حاليًا";
  } else if (!effectiveSoundEnabled) {
    muteReason = "المؤثرات الصوتية متوقفة افتراضيًا للاعبين الجدد";
  } else if (input.requireAmbientDefault && ambientDefaultOff) {
    muteReason = "أجواء المجلس الخلفية متوقفة افتراضيًا للاعبين الجدد";
  }

  const shouldPlay = muteReason === null || Boolean(input.bypassMute);

  return {
    cueId: input.cueId,
    url,
    isCustom,
    isLooping,
    profile,
    profileBase,
    baseScale,
    volumeScale,
    playbackRate,
    overrideEnabled,
    unmutedVolume,
    ambientDefaultOff,
    muteReason,
    shouldPlay,
    volume: shouldPlay ? unmutedVolume : 0,
  };
}

export function formatVolumePercent(volume01: number): string {
  const safe = typeof volume01 === "number" && Number.isFinite(volume01) ? volume01 : 0;
  return `${Math.round(Math.max(0, Math.min(1, safe)) * 100)}%`;
}

export function formatPlaybackRate(rate: number): string {
  const safe = clampPlaybackRate(rate, 0.5, 2);
  const text = Number.isInteger(safe) ? String(safe) : String(safe);
  return `${text}×`;
}

export interface BrowserAudioHandle {
  url: string;
  play: () => Promise<void>;
  setVolume: (volume01: number) => void;
  setPlaybackRate: (rate: number) => void;
  stop: () => void;
}

let sharedAudioContext: AudioContext | null = null;

function getOrResumeAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!sharedAudioContext || sharedAudioContext.state === "closed") {
      sharedAudioContext = new Ctx();
    }
    if (sharedAudioContext.state === "suspended") {
      void sharedAudioContext.resume().catch(() => undefined);
    }
    return sharedAudioContext;
  } catch {
    return null;
  }
}

export function isSameOriginAudioUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  if (typeof window === "undefined" || !window.location?.origin) return false;
  try {
    return new URL(trimmed, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
}

function clampVolume01(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function clampPlaybackRate(value: unknown, min = 0.5, max = 2): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.round(Math.max(min, Math.min(max, value)) * 100) / 100;
}

export function createBrowserAudioHandle(
  url: string,
  options: {
    loop?: boolean;
    volume: number;
    playbackRate?: number;
    onEnded?: () => void;
    onError?: () => void;
  },
): BrowserAudioHandle {
  if (typeof Audio === "undefined") {
    throw new Error("Audio API unavailable");
  }

  const element = new Audio(url);
  element.loop = Boolean(options.loop);
  element.preload = "auto";
  const initialRate = clampPlaybackRate(options.playbackRate, 0.5, 2);
  try {
    element.playbackRate = initialRate;
  } catch {
    // ignore unsupported playbackRate on legacy browsers
  }

  const initialVol = clampVolume01(options.volume);
  let gainNode: GainNode | null = null;
  let sourceNode: MediaElementAudioSourceNode | null = null;
  let audioCtx: AudioContext | null = null;
  let stopped = false;

  if (isSameOriginAudioUrl(url)) {
    const ctx = getOrResumeAudioContext();
    if (ctx) {
      try {
        sourceNode = ctx.createMediaElementSource(element);
        gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(initialVol, ctx.currentTime);
        sourceNode.connect(gainNode);
        gainNode.connect(ctx.destination);
        audioCtx = ctx;
        element.volume = 1;
      } catch {
        gainNode = null;
        sourceNode = null;
        audioCtx = null;
        element.volume = initialVol;
      }
    } else {
      element.volume = initialVol;
    }
  } else {
    element.volume = initialVol;
  }

  element.onended = () => {
    if (!stopped) options.onEnded?.();
  };
  element.onerror = () => {
    if (!stopped) options.onError?.();
  };

  return {
    url,
    play: async () => {
      if (stopped) return;
      if (audioCtx && audioCtx.state === "suspended") {
        void audioCtx.resume().catch(() => undefined);
      }
      await element.play();
    },
    setVolume: (volume01: number) => {
      if (stopped) return;
      const next = clampVolume01(volume01);
      if (gainNode && audioCtx && audioCtx.state !== "closed") {
        try {
          gainNode.gain.setTargetAtTime(next, audioCtx.currentTime, 0.035);
          return;
        } catch {
          // fallback below
        }
      }
      try {
        element.volume = next;
      } catch {
        // read-only on some mobile browsers when WebAudio is unavailable
      }
    },
    setPlaybackRate: (rate: number) => {
      if (stopped) return;
      const next = clampPlaybackRate(rate, 0.5, 2);
      try {
        element.playbackRate = next;
      } catch {
        // ignore unsupported playbackRate
      }
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      element.onended = null;
      element.onerror = null;
      try {
        element.pause();
        element.currentTime = 0;
      } catch {
        // ignore
      }
      try {
        sourceNode?.disconnect();
        gainNode?.disconnect();
      } catch {
        // ignore
      }
    },
  };
}
