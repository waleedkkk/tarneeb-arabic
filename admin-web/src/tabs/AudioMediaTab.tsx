import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  SFX_CUE_IDS,
  SFX_CUE_LABELS,
  isSafeHttpsUrl,
  type GameAdminConfig,
  type PublicMusicTrack,
  type SfxCueId,
} from "../../../shared/game-admin-config";
import { ScopeBadge, type SettingScope } from "../components/ScopeBadge";
import { SubTabBar } from "../components/SubTabBar";
import { ToggleSwitch } from "../components/ToggleSwitch";
import {
  PREVIEW_SFX_PROFILE_VOLUMES,
  PREVIEW_STAGES,
  computePreviewMusicState,
  computePreviewSfxState,
  createBrowserAudioHandle,
  formatPlaybackRate,
  formatVolumePercent,
  resolveMusicTrackPreviewUrl,
  type BrowserAudioHandle,
  type PreviewStage,
} from "../lib/audio-preview";
import {
  formatBytesArabic,
  pickLocalMediaFile,
  resolveMediaPreviewUrl,
  uploadAdminMedia,
  type AdminMediaCategory,
} from "../lib/media-client";
import type { AdminJumpRequest } from "../lib/quick-search";
import type { AdminMediaAssetItem } from "../lib/trpc";

export type AudioSubTab = "controls" | "tracks" | "sfxMedia";

const AUDIO_SUB_TABS: readonly { id: AudioSubTab; label: string }[] = [
  { id: "controls", label: "التحكم والافتراضيات" },
  { id: "tracks", label: "مكتبة المقطوعات" },
  { id: "sfxMedia", label: "المؤثرات والوسائط" },
];

function isAudioSubTab(value?: string): value is AudioSubTab {
  return value === "controls" || value === "tracks" || value === "sfxMedia";
}

const MUSIC_TRACKS_FALLBACK: { value: GameAdminConfig["defaults"]["musicTrack"]; label: string }[] = [
  { value: "cafe-nights", label: "ليالي المقهى" },
  { value: "tarab-evening", label: "أمسية طرب" },
  { value: "oud-taqasim", label: "تقاسيم عود" },
];

const MUSIC_PLACEMENTS: { value: GameAdminConfig["defaults"]["musicPlacement"]; label: string }[] = [
  { value: "always", label: "دائمًا" },
  { value: "homeOnly", label: "البداية فقط" },
  { value: "matchOnly", label: "أثناء اللعب فقط" },
];

export interface AudioMediaTabProps {
  audio: GameAdminConfig["audio"];
  defaults: GameAdminConfig["defaults"];
  musicTracks: PublicMusicTrack[];
  mediaAssets: AdminMediaAssetItem[];
  mediaTotalBytes: number;
  busy: boolean;
  jumpRequest?: AdminJumpRequest | null;
  onChangeAudio: (updater: (current: GameAdminConfig["audio"]) => GameAdminConfig["audio"]) => void;
  onChangeDefaults: (
    updater: (current: GameAdminConfig["defaults"]) => GameAdminConfig["defaults"],
  ) => void;
  onAssignImageTarget: (target: "homeLogo" | "homeBackdrop" | "bootLogo", url: string) => void;
  onSaveConfig: () => void;
  onRefreshData: () => Promise<void>;
  onCreateMusicTrack: (input: {
    title: string;
    maqam: string;
    subtitle: string;
    sourceType: "uploaded" | "url";
    mediaAssetId?: string | null;
    externalUrl?: string | null;
    enabled: boolean;
    isDefault: boolean;
    unlockLevel: number;
    sortOrder: number;
    stageTag: "any" | "home" | "match" | "tension";
  }) => Promise<void>;
  onUpdateMusicTrack: (input: {
    id: string;
    title?: string;
    maqam?: string;
    subtitle?: string;
    enabled?: boolean;
    isDefault?: boolean;
    unlockLevel?: number;
    sortOrder?: number;
    stageTag?: "any" | "home" | "match" | "tension";
  }) => Promise<void>;
  onDeleteMusicTrack: (id: string) => Promise<void>;
  onDeleteMediaAsset: (id: string) => Promise<void>;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
}

const DUCK_INTENSITIES: { value: GameAdminConfig["audio"]["musicAutoDuckIntensity"]; label: string }[] = [
  { value: "soft", label: "خفيف" },
  { value: "balanced", label: "متوازن" },
  { value: "strong", label: "قوي" },
];

const SOUND_PROFILES: GameAdminConfig["defaults"]["soundProfile"][] = ["هادئة", "متوازنة", "بارزة"];

const QUICK_TEST_SFX_CUES: { cueId: SfxCueId; label: string }[] = [
  { cueId: "cardPlay", label: "رمي ورقة" },
  { cueId: "trumpCut", label: "قطع بالطرنيب" },
  { cueId: "contractSuccess", label: "نجاح العقد" },
  { cueId: "matchVictory", label: "فوز المباراة" },
];

const STAGE_TAGS: { value: PublicMusicTrack["stageTag"]; label: string }[] = [
  { value: "any", label: "كل المراحل" },
  { value: "home", label: "الشاشة الأولى" },
  { value: "match", label: "أثناء اللعب" },
  { value: "tension", label: "اللحظات الحاسمة" },
];

const SFX_VOLUME_SCALES = [0.5, 0.8, 1, 1.2, 1.5] as const;
const SFX_PLAYBACK_RATES = [0.75, 0.9, 1, 1.15, 1.3, 1.5] as const;
const MUSIC_PLAYBACK_RATES = [0.75, 0.9, 1, 1.15, 1.25, 1.5] as const;

const CATEGORY_LABELS: Record<AdminMediaCategory, string> = {
  music: "موسيقى",
  sfx: "مؤثر صوتي",
  image: "صورة",
};

const SOURCE_LABELS: Record<PublicMusicTrack["sourceType"], string> = {
  builtin: "مدمجة",
  uploaded: "مرفوعة",
  url: "رابط HTTPS",
};

export function AudioMediaTab({
  audio,
  defaults,
  musicTracks,
  mediaAssets,
  mediaTotalBytes,
  busy,
  jumpRequest,
  onChangeAudio,
  onChangeDefaults,
  onAssignImageTarget,
  onSaveConfig,
  onRefreshData,
  onCreateMusicTrack,
  onUpdateMusicTrack,
  onDeleteMusicTrack,
  onDeleteMediaAsset,
  onNotify,
  onError,
}: AudioMediaTabProps) {
  const [subTab, setSubTab] = useState<AudioSubTab>(() =>
    isAudioSubTab(jumpRequest?.subTab) ? jumpRequest.subTab : "controls",
  );
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [musicPlayingMode, setMusicPlayingMode] = useState<null | "studio" | string>(null);
  const [activeSfxKey, setActiveSfxKey] = useState<string | null>(null);
  const [isDuckingForSfx, setIsDuckingForSfx] = useState(false);

  useEffect(() => {
    if (!jumpRequest) return;
    if (isAudioSubTab(jumpRequest.subTab)) {
      setSubTab(jumpRequest.subTab);
    }
    if (!jumpRequest.sectionId) return;
    const targetId = jumpRequest.sectionId;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.classList.add("adm-jump-highlight");
      window.setTimeout(() => el.classList.remove("adm-jump-highlight"), 1800);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [jumpRequest]);

  const updateDefault = <K extends keyof GameAdminConfig["defaults"]>(
    key: K,
    value: GameAdminConfig["defaults"][K],
  ) => onChangeDefaults((current) => ({ ...current, [key]: value }));

  const [previewStage, setPreviewStage] = useState<PreviewStage>("home");
  const [simPlayerVolume, setSimPlayerVolume] = useState<number>(defaults.musicVolume);
  const [simSoundProfile, setSimSoundProfile] = useState<GameAdminConfig["defaults"]["soundProfile"]>(
    defaults.soundProfile,
  );
  const [simAutoDuck, setSimAutoDuck] = useState<boolean>(defaults.musicAutoDuck);
  const [bypassMute, setBypassMute] = useState(false);

  const musicHandleRef = useRef<BrowserAudioHandle | null>(null);
  const sfxHandleRef = useRef<BrowserAudioHandle | null>(null);
  const musicPlayTokenRef = useRef(0);
  const sfxPlayTokenRef = useRef(0);
  const duckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const [newSourceType, setNewSourceType] = useState<"uploaded" | "url">("uploaded");
  const [newTitle, setNewTitle] = useState("");
  const [newMaqam, setNewMaqam] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");
  const [newExternalUrl, setNewExternalUrl] = useState("");
  const [newMediaAssetId, setNewMediaAssetId] = useState<string | null>(null);
  const [newUnlockLevel, setNewUnlockLevel] = useState("1");
  const [newStageTag, setNewStageTag] = useState<PublicMusicTrack["stageTag"]>("any");
  const [newIsDefault, setNewIsDefault] = useState(false);

  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editMaqam, setEditMaqam] = useState("");
  const [editSubtitle, setEditSubtitle] = useState("");
  const [editUnlockLevel, setEditUnlockLevel] = useState("1");
  const [editStageTag, setEditStageTag] = useState<PublicMusicTrack["stageTag"]>("any");

  const [mediaFilter, setMediaFilter] = useState<"all" | AdminMediaCategory>("all");

  useEffect(() => {
    setSimPlayerVolume(defaults.musicVolume);
  }, [defaults.musicVolume]);

  useEffect(() => {
    setSimSoundProfile(defaults.soundProfile);
  }, [defaults.soundProfile]);

  useEffect(() => {
    setSimAutoDuck(defaults.musicAutoDuck);
  }, [defaults.musicAutoDuck]);

  const stopMusicHandle = useCallback(() => {
    musicPlayTokenRef.current += 1;
    if (musicHandleRef.current) {
      musicHandleRef.current.stop();
      musicHandleRef.current = null;
    }
  }, []);

  const stopSfxHandle = useCallback(() => {
    sfxPlayTokenRef.current += 1;
    if (sfxHandleRef.current) {
      sfxHandleRef.current.stop();
      sfxHandleRef.current = null;
    }
    setActiveSfxKey(null);
  }, []);

  const clearDuckTimer = useCallback(() => {
    if (duckTimerRef.current) {
      clearTimeout(duckTimerRef.current);
      duckTimerRef.current = null;
    }
  }, []);

  const stopAllPreviews = useCallback(() => {
    clearDuckTimer();
    setIsDuckingForSfx(false);
    stopMusicHandle();
    stopSfxHandle();
    setMusicPlayingMode(null);
  }, [clearDuckTimer, stopMusicHandle, stopSfxHandle]);

  useEffect(() => {
    return () => {
      clearDuckTimer();
      stopMusicHandle();
      stopSfxHandle();
    };
  }, [clearDuckTimer, stopMusicHandle, stopSfxHandle]);

  const forcedTrackId =
    musicPlayingMode && musicPlayingMode !== "studio" ? musicPlayingMode : null;

  const liveMusicState = useMemo(
    () =>
      computePreviewMusicState({
        audio,
        defaults,
        tracks: musicTracks,
        stage: previewStage,
        playerVolumePercent: simPlayerVolume,
        playerAutoDuck: simAutoDuck,
        isDuckingForSfx,
        forcedTrackId,
        bypassMute,
      }),
    [audio, bypassMute, defaults, forcedTrackId, isDuckingForSfx, musicTracks, previewStage, simAutoDuck, simPlayerVolume],
  );

  const liveAmbienceState = useMemo(
    () =>
      computePreviewSfxState({
        cueId: "majlisAmbience",
        audio,
        defaults,
        profileOverride: simSoundProfile,
        bypassMute,
      }),
    [audio, bypassMute, defaults, simSoundProfile],
  );

  const triggerMusicDuck = useCallback(
    (durationMs = 1400) => {
      if (musicPlayingMode === null || !simAutoDuck) return;
      clearDuckTimer();
      setIsDuckingForSfx(true);
      duckTimerRef.current = setTimeout(() => {
        duckTimerRef.current = null;
        setIsDuckingForSfx(false);
      }, durationMs);
    },
    [clearDuckTimer, musicPlayingMode, simAutoDuck],
  );

  // Sync live music channel whenever settings, stage, routing, cap, mute, speed, or ducking change.
  useEffect(() => {
    if (musicPlayingMode === null) {
      stopMusicHandle();
      return;
    }
    if (!liveMusicState.shouldPlay || !liveMusicState.url) {
      if (musicHandleRef.current) {
        musicHandleRef.current.setVolume(0);
      }
      return;
    }
    const current = musicHandleRef.current;
    if (current && current.url === liveMusicState.url) {
      current.setVolume(liveMusicState.volume);
      current.setPlaybackRate(liveMusicState.playbackRate);
      return;
    }
    stopMusicHandle();
    const token = musicPlayTokenRef.current;
    try {
      const handle = createBrowserAudioHandle(liveMusicState.url, {
        loop: true,
        volume: liveMusicState.volume,
        playbackRate: liveMusicState.playbackRate,
        onError: () => {
          if (musicPlayTokenRef.current !== token) return;
          stopMusicHandle();
          setMusicPlayingMode(null);
          onErrorRef.current("تعذر تشغيل المعاينة الصوتية لهذه المقطوعة.");
        },
      });
      musicHandleRef.current = handle;
      void handle.play().catch(() => {
        if (musicPlayTokenRef.current !== token) return;
        stopMusicHandle();
        setMusicPlayingMode(null);
        onErrorRef.current("المتصفح منع تشغيل المعاينة الصوتية — حاول الضغط مجددًا.");
      });
    } catch {
      setMusicPlayingMode(null);
      onErrorRef.current("المعاينة الصوتية غير متاحة في هذا المتصفح.");
    }
  }, [
    liveMusicState.playbackRate,
    liveMusicState.shouldPlay,
    liveMusicState.url,
    liveMusicState.volume,
    musicPlayingMode,
    stopMusicHandle,
  ]);

  // Keep looping majlis ambience volume & playbackRate live-synced while active.
  useEffect(() => {
    if (activeSfxKey !== "sfx:majlisAmbience") return;
    const current = sfxHandleRef.current;
    if (!current) return;
    current.setVolume(liveAmbienceState.shouldPlay ? liveAmbienceState.volume : 0);
    current.setPlaybackRate(liveAmbienceState.playbackRate);
  }, [
    activeSfxKey,
    liveAmbienceState.playbackRate,
    liveAmbienceState.shouldPlay,
    liveAmbienceState.volume,
  ]);

  const startMusicPreview = (mode: "studio" | string, playbackRateOverride?: number) => {
    const nextForced = mode === "studio" ? null : mode;
    const nextState = computePreviewMusicState({
      audio,
      defaults,
      tracks: musicTracks,
      stage: previewStage,
      playerVolumePercent: simPlayerVolume,
      playerAutoDuck: simAutoDuck,
      isDuckingForSfx,
      forcedTrackId: nextForced,
      playbackRateOverride,
      bypassMute,
    });
    if (!nextState.url) {
      onError("لا يوجد ملف صوتي أو رابط صالح للمعاينة.");
      return;
    }
    if (!nextState.shouldPlay && nextState.muteReason) {
      onNotify(`${nextState.muteReason} — فعّل «تجاوز الكتم للاستماع» إن أردت سماع الملف رغم ذلك.`);
      return;
    }
    if (typeof Audio === "undefined") {
      onError("المعاينة الصوتية غير متاحة في هذا المتصفح.");
      return;
    }
    // Start synchronously from click gesture so browsers satisfy autoplay rules.
    stopMusicHandle();
    const token = musicPlayTokenRef.current;
    try {
      const handle = createBrowserAudioHandle(nextState.url, {
        loop: true,
        volume: nextState.volume,
        playbackRate: nextState.playbackRate,
        onError: () => {
          if (musicPlayTokenRef.current !== token) return;
          stopMusicHandle();
          setMusicPlayingMode(null);
          onErrorRef.current("تعذر تشغيل المعاينة الصوتية لهذه المقطوعة.");
        },
      });
      musicHandleRef.current = handle;
      setMusicPlayingMode(mode);
      void handle.play().catch(() => {
        if (musicPlayTokenRef.current !== token) return;
        stopMusicHandle();
        setMusicPlayingMode(null);
        onErrorRef.current("المتصفح منع تشغيل المعاينة الصوتية — حاول الضغط مجددًا.");
      });
    } catch {
      onError("تعذر إنشاء مشغل المعاينة الصوتية.");
    }
  };

  const toggleMusicPreview = (mode: "studio" | string) => {
    if (musicPlayingMode === mode) {
      clearDuckTimer();
      setIsDuckingForSfx(false);
      stopMusicHandle();
      setMusicPlayingMode(null);
      return;
    }
    startMusicPreview(mode);
  };

  const handleSelectMusicPlaybackRate = (rate: number) => {
    onChangeAudio((current) => ({ ...current, musicPlaybackRate: rate }));
    if (musicPlayingMode !== null && musicHandleRef.current) {
      musicHandleRef.current.setPlaybackRate(rate);
      return;
    }
    startMusicPreview("studio", rate);
  };

  const playSfxCuePreview = (
    cueId: SfxCueId,
    overrides?: { volumeScale?: number; playbackRate?: number },
  ) => {
    const key = `sfx:${cueId}`;
    const sfxState = computePreviewSfxState({
      cueId,
      audio,
      defaults,
      profileOverride: simSoundProfile,
      volumeScaleOverride: overrides?.volumeScale,
      playbackRateOverride: overrides?.playbackRate,
      bypassMute,
    });
    if (!sfxState.shouldPlay && sfxState.muteReason) {
      onNotify(`${sfxState.muteReason} — فعّل «تجاوز الكتم للاستماع» إن أردت سماع الملف رغم ذلك.`);
      return;
    }
    if (typeof Audio === "undefined") {
      onError("المعاينة الصوتية غير متاحة في هذا المتصفح.");
      return;
    }
    // للأصوات المتكررة (أجواء المجلس) نحدّث العلو والسرعة مباشرة دون إعادة تشغيل مزعجة.
    if (sfxState.isLooping && activeSfxKey === key && sfxHandleRef.current && sfxHandleRef.current.url === sfxState.url) {
      sfxHandleRef.current.setVolume(sfxState.volume);
      sfxHandleRef.current.setPlaybackRate(sfxState.playbackRate);
      return;
    }
    stopSfxHandle();
    const token = sfxPlayTokenRef.current;
    try {
      const handle = createBrowserAudioHandle(sfxState.url, {
        loop: sfxState.isLooping,
        volume: sfxState.volume,
        playbackRate: sfxState.playbackRate,
        onEnded: () => {
          if (sfxPlayTokenRef.current !== token) return;
          stopSfxHandle();
        },
        onError: () => {
          if (sfxPlayTokenRef.current !== token) return;
          stopSfxHandle();
          onErrorRef.current("تعذر تشغيل المعاينة الصوتية لهذا المؤثر.");
        },
      });
      sfxHandleRef.current = handle;
      setActiveSfxKey(key);
      if (!sfxState.isLooping) {
        triggerMusicDuck(1400);
      }
      void handle.play().catch(() => {
        if (sfxPlayTokenRef.current !== token) return;
        stopSfxHandle();
        onErrorRef.current("المتصفح منع تشغيل المعاينة الصوتية — حاول الضغط مجددًا.");
      });
    } catch {
      onError("تعذر إنشاء مشغل المعاينة الصوتية.");
    }
  };

  const toggleSfxCuePreview = (cueId: SfxCueId) => {
    const key = `sfx:${cueId}`;
    if (activeSfxKey === key) {
      stopSfxHandle();
      return;
    }
    playSfxCuePreview(cueId);
  };

  const toggleMediaAssetPreview = (asset: AdminMediaAssetItem) => {
    const key = `asset:${asset.id}`;
    if (activeSfxKey === key) {
      stopSfxHandle();
      return;
    }
    const resolved = resolveMediaPreviewUrl(asset.url);
    if (!resolved) {
      onError("لا يوجد ملف صوتي أو رابط صالح للمعاينة.");
      return;
    }
    if (asset.category === "sfx" && !audio.sfxGlobalEnabled && !bypassMute) {
      onNotify("المؤثرات الصوتية مكتومة عالميًا — فعّل «تجاوز الكتم للاستماع» للاستماع.");
      return;
    }
    if (asset.category === "music" && !liveMusicState.shouldPlay && liveMusicState.muteReason && !bypassMute) {
      onNotify(`${liveMusicState.muteReason} — فعّل «تجاوز الكتم للاستماع» للاستماع.`);
      return;
    }
    if (typeof Audio === "undefined") {
      onError("المعاينة الصوتية غير متاحة في هذا المتصفح.");
      return;
    }
    const previewVol =
      asset.category === "music"
        ? liveMusicState.unmutedVolume
        : PREVIEW_SFX_PROFILE_VOLUMES[simSoundProfile] ?? 0.7;

    stopSfxHandle();
    const token = sfxPlayTokenRef.current;
    try {
      const handle = createBrowserAudioHandle(resolved, {
        loop: false,
        volume: previewVol,
        onEnded: () => {
          if (sfxPlayTokenRef.current !== token) return;
          stopSfxHandle();
        },
        onError: () => {
          if (sfxPlayTokenRef.current !== token) return;
          stopSfxHandle();
          onErrorRef.current("تعذر تشغيل المعاينة الصوتية لهذا الملف.");
        },
      });
      sfxHandleRef.current = handle;
      setActiveSfxKey(key);
      if (asset.category === "sfx") {
        triggerMusicDuck(1400);
      }
      void handle.play().catch(() => {
        if (sfxPlayTokenRef.current !== token) return;
        stopSfxHandle();
        onErrorRef.current("المتصفح منع تشغيل المعاينة الصوتية — حاول الضغط مجددًا.");
      });
    } catch {
      onError("تعذر إنشاء مشغل المعاينة الصوتية.");
    }
  };

  const handleUpload = async (
    category: AdminMediaCategory,
    key: string,
    onDone: (uploaded: { id: string; url: string; originalName: string }) => void,
  ) => {
    const picked = await pickLocalMediaFile(category);
    if (!picked) return;
    setUploadingKey(key);
    try {
      const uploaded = await uploadAdminMedia({
        category,
        fileName: picked.fileName,
        bytes: picked.bytes,
      });
      await onRefreshData();
      onDone({ id: uploaded.id, url: uploaded.url, originalName: uploaded.originalName });
      onNotify(`تم رفع «${uploaded.originalName}» بنجاح.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "تعذر رفع الملف.");
    } finally {
      setUploadingKey(null);
    }
  };

  const beginEditTrack = (track: PublicMusicTrack) => {
    setEditingTrackId(track.id);
    setEditTitle(track.title);
    setEditMaqam(track.maqam);
    setEditSubtitle(track.subtitle);
    setEditUnlockLevel(String(track.unlockLevel));
    setEditStageTag(track.stageTag);
  };

  const commitEditTrack = async (trackId: string) => {
    const trimmed = editTitle.trim();
    if (!trimmed) {
      onError("عنوان المقطوعة مطلوب.");
      return;
    }
    const parsedLevel = Number.parseInt(editUnlockLevel.trim(), 10);
    const unlockLevel = Number.isInteger(parsedLevel) ? Math.min(100, Math.max(1, parsedLevel)) : 1;
    await onUpdateMusicTrack({
      id: trackId,
      title: trimmed,
      maqam: editMaqam.trim(),
      subtitle: editSubtitle.trim(),
      unlockLevel,
      stageTag: editStageTag,
    });
    setEditingTrackId(null);
  };

  const moveTrack = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= musicTracks.length) return;
    const current = musicTracks[index];
    const neighbor = musicTracks[targetIdx];
    const currOrder = current.sortOrder === neighbor.sortOrder ? index : current.sortOrder;
    const neighOrder = current.sortOrder === neighbor.sortOrder ? targetIdx : neighbor.sortOrder;
    await onUpdateMusicTrack({ id: current.id, sortOrder: neighOrder });
    await onUpdateMusicTrack({ id: neighbor.id, sortOrder: currOrder });
  };

  const handleAddTrack = async () => {
    const title = newTitle.trim();
    if (!title) {
      onError("أدخل عنوان المقطوعة الجديدة أولًا.");
      return;
    }
    if (newSourceType === "uploaded" && !newMediaAssetId) {
      onError("ارفع ملفًا صوتيًا أو اختر ملفًا مرفوعًا من المكتبة.");
      return;
    }
    if (newSourceType === "url" && !isSafeHttpsUrl(newExternalUrl.trim())) {
      onError("أدخل رابط HTTPS آمن للمقطوعة الخارجية.");
      return;
    }
    const parsedLevel = Number.parseInt(newUnlockLevel.trim(), 10);
    const unlockLevel = Number.isInteger(parsedLevel) ? Math.min(100, Math.max(1, parsedLevel)) : 1;
    await onCreateMusicTrack({
      title,
      maqam: newMaqam.trim() || "موسيقى مضافة",
      subtitle: newSubtitle.trim(),
      sourceType: newSourceType,
      mediaAssetId: newSourceType === "uploaded" ? newMediaAssetId : null,
      externalUrl: newSourceType === "url" ? newExternalUrl.trim() : null,
      enabled: true,
      isDefault: newIsDefault,
      unlockLevel,
      sortOrder: musicTracks.length,
      stageTag: newStageTag,
    });
    setNewTitle("");
    setNewMaqam("");
    setNewSubtitle("");
    setNewExternalUrl("");
    setNewMediaAssetId(null);
    setNewUnlockLevel("1");
    setNewStageTag("any");
    setNewIsDefault(false);
  };

  const updateSfxCue = (
    cueId: SfxCueId,
    patch: Partial<{
      enabled: boolean;
      volumeScale: number;
      playbackRate: number;
      customUrl: string | null;
      mediaAssetId: string | null;
    }>,
  ) => {
    onChangeAudio((current) => {
      const existing = current.sfxOverrides[cueId] ?? {
        enabled: true,
        volumeScale: 1,
        playbackRate: 1,
        customUrl: null,
        mediaAssetId: null,
      };
      return {
        ...current,
        sfxOverrides: {
          ...current.sfxOverrides,
          [cueId]: { ...existing, ...patch },
        },
      };
    });
  };

  const enabledTracks = musicTracks.filter((t) => t.enabled);
  const uploadedMusicAssets = mediaAssets.filter((a) => a.category === "music");
  const filteredAssets =
    mediaFilter === "all" ? mediaAssets : mediaAssets.filter((a) => a.category === mediaFilter);
  const actionDisabled = busy || uploadingKey !== null;

  const activeDuckLabel =
    DUCK_INTENSITIES.find((item) => item.value === audio.musicAutoDuckIntensity)?.label ?? "متوازن";
  const hasAnyPreviewPlaying = musicPlayingMode !== null || activeSfxKey !== null;
  const meterPercent = Math.round(Math.min(100, (liveMusicState.volume / 0.52) * 100));
  const enabledTrackOptions =
    enabledTracks.length > 0
      ? enabledTracks.map((t) => ({ value: t.id, label: t.title }))
      : MUSIC_TRACKS_FALLBACK;

  return (
    <div className="adm-stack">
      <SubTabBar
        items={AUDIO_SUB_TABS}
        activeId={subTab}
        onSelect={(id) => setSubTab(id as AudioSubTab)}
        ariaLabel="أقسام الصوت والوسائط"
      />

      {/* 0. استوديو معاينة الصوت الحي بالإعدادات المخصصة */}
      {subTab === "controls" ? (
      <>
      <section className="adm-card">
        <h2 className="adm-card-title">استوديو معاينة الصوت الحي</h2>
        <p className="adm-hint">
          اسمع الموسيقى والمؤثرات الصوتية المدمجة والمرفوعة مع تطبيق كل الإعدادات المخصصة فورًا (السقف، الكتم، التوجيه حسب المرحلة، شدة المؤثرات، والخفض التلقائي) حتى قبل الحفظ.
        </p>

        <div className="adm-audio-studio">
          <div className="adm-actions-wrap">
            <button
              type="button"
              className={`adm-btn ${musicPlayingMode !== null ? "adm-btn-playing" : "adm-btn-primary"}`}
              onClick={() => toggleMusicPreview(musicPlayingMode !== null ? musicPlayingMode : "studio")}
            >
              {musicPlayingMode !== null ? "إيقاف معاينة الموسيقى" : "تشغيل معاينة الموسيقى"}
            </button>
            {hasAnyPreviewPlaying ? (
              <button
                type="button"
                className="adm-btn adm-btn-danger adm-btn-sm"
                onClick={stopAllPreviews}
              >
                إيقاف الكل
              </button>
            ) : null}
          </div>

          <div className="adm-audio-telemetry">
            <span className="adm-badge adm-badge-neutral">
              {liveMusicState.resolvedTrack ? liveMusicState.resolvedTrack.title : "بدون مقطوعة"}
            </span>
            {liveMusicState.routedByStage ? (
              <span className="adm-badge adm-badge-gold">توجيه مرحلة</span>
            ) : musicPlayingMode && musicPlayingMode !== "studio" ? (
              <span className="adm-badge adm-badge-gold">معاينة مقطوعة محددة</span>
            ) : null}
            <span className="adm-badge adm-badge-neutral">
              الناتج الفعلي للموسيقى: {formatVolumePercent(liveMusicState.volume)}
            </span>
            <span className="adm-badge adm-badge-neutral">
              سرعة الموسيقى: {formatPlaybackRate(liveMusicState.playbackRate)}
            </span>
            {liveMusicState.wasCapped ? (
              <span className="adm-badge adm-badge-gold">
                مقصوص عند السقف {liveMusicState.maxVolumeCap}%
              </span>
            ) : null}
            {isDuckingForSfx && simAutoDuck ? (
              <span className="adm-badge adm-badge-gold">خفض تلقائي نشط ({activeDuckLabel})</span>
            ) : null}
            {liveMusicState.muteReason ? (
              <span className="adm-badge adm-badge-danger">{liveMusicState.muteReason}</span>
            ) : null}
          </div>

          <div className="adm-audio-meter" aria-label="مؤشر شدة الموسيقى الفعلية">
            <div className="adm-audio-meter-fill" style={{ width: `${meterPercent}%` }} />
          </div>

          <div className="adm-field">
            <span className="adm-sub-label">محاكاة مرحلة اللعب</span>
            <div className="adm-chip-row">
              {PREVIEW_STAGES.map((stage) => (
                <button
                  key={stage.id}
                  type="button"
                  className={`adm-chip${previewStage === stage.id ? " adm-chip-active" : ""}`}
                  onClick={() => setPreviewStage(stage.id)}
                >
                  {stage.label}
                </button>
              ))}
            </div>
          </div>

          <div className="adm-grid-2">
            <div className="adm-field">
              <span className="adm-sub-label">مستوى صوت اللاعب المحاكى ({simPlayerVolume}%)</span>
              <div className="adm-volume-row">
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  aria-label="خفض صوت المحاكاة"
                  onClick={() => setSimPlayerVolume((v) => Math.max(0, v - 5))}
                >
                  −
                </button>
                <input
                  type="range"
                  className="adm-range"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="مستوى صوت اللاعب المحاكى"
                  value={simPlayerVolume}
                  onChange={(e) => setSimPlayerVolume(Number(e.target.value))}
                />
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  aria-label="رفع صوت المحاكاة"
                  onClick={() => setSimPlayerVolume((v) => Math.min(100, v + 5))}
                >
                  +
                </button>
              </div>
            </div>

            <div className="adm-field">
              <span className="adm-sub-label">
                شدة المؤثرات المحاكاة ({formatVolumePercent(PREVIEW_SFX_PROFILE_VOLUMES[simSoundProfile])})
              </span>
              <div className="adm-chip-row">
                {SOUND_PROFILES.map((profile) => (
                  <button
                    key={profile}
                    type="button"
                    className={`adm-chip${simSoundProfile === profile ? " adm-chip-active" : ""}`}
                    onClick={() => setSimSoundProfile(profile)}
                  >
                    {profile}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="adm-chip-row">
            <button
              type="button"
              className={`adm-chip${simAutoDuck ? " adm-chip-active" : ""}`}
              onClick={() => setSimAutoDuck((v) => !v)}
            >
              خفض ذكي للاعب: {simAutoDuck ? "مفعّل" : "موقف"}
            </button>
            <button
              type="button"
              className={`adm-chip${bypassMute ? " adm-chip-active" : ""}`}
              onClick={() => setBypassMute((v) => !v)}
            >
              تجاوز الكتم للاستماع: {bypassMute ? "مفعّل" : "موقف"}
            </button>
          </div>

          <div className="adm-divider" />

          <div className="adm-field">
            <span className="adm-sub-label">تجربة المؤثرات مع الخفض التلقائي للموسيقى</span>
            <div className="adm-actions-wrap">
              {QUICK_TEST_SFX_CUES.map(({ cueId, label }) => {
                const isPlaying = activeSfxKey === `sfx:${cueId}`;
                return (
                  <button
                    key={cueId}
                    type="button"
                    className={`adm-btn adm-btn-sm ${isPlaying ? "adm-btn-playing" : "adm-btn-secondary"}`}
                    onClick={() => toggleSfxCuePreview(cueId)}
                  >
                    {isPlaying ? `إيقاف ${label}` : label}
                  </button>
                );
              })}
              <button
                type="button"
                className={`adm-btn adm-btn-sm ${activeSfxKey === "sfx:majlisAmbience" ? "adm-btn-playing" : "adm-btn-secondary"}`}
                onClick={() => toggleSfxCuePreview("majlisAmbience")}
              >
                {activeSfxKey === "sfx:majlisAmbience" ? "إيقاف أجواء المجلس" : "أجواء المجلس"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 1. التحكم العام بالموسيقى وتوجيه المراحل */}
      <section id="sec-audio-global" className="adm-card">
        <h2 className="adm-card-title">التحكم العام بالموسيقى وتوجيه المراحل</h2>
        <ToggleSwitch
          label="كتم الموسيقى لجميع اللاعبين فورًا"
          description="يُوقف موسيقى الخلفية مركزيًا دون حذف تفضيلات اللاعبين."
          scopeBadge="live"
          checked={audio.musicGlobalMute}
          onChange={(musicGlobalMute) => onChangeAudio((current) => ({ ...current, musicGlobalMute }))}
        />
        <ToggleSwitch
          label="إخفاء خيارات موسيقى الخلفية عن الأعضاء"
          description="يُخفي قسم «موسيقى الخلفية» من الإعدادات وزر الموسيقى السريع وقائمة المباراة عن جميع اللاعبين غير المشرف العام."
          scopeBadge="live"
          checked={audio.hideMusicControlsForPlayers}
          onChange={(hideMusicControlsForPlayers) =>
            onChangeAudio((current) => ({ ...current, hideMusicControlsForPlayers }))
          }
        />

        <div className="adm-field">
          <span className="adm-sub-label">سقف مستوى الموسيقى الأقصى</span>
          <div className="adm-volume-row">
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              disabled={actionDisabled}
              onClick={() =>
                onChangeAudio((current) => ({
                  ...current,
                  musicMaxVolumeCap: Math.max(0, current.musicMaxVolumeCap - 5),
                }))
              }
            >
              −
            </button>
            <span className="adm-volume-value">{audio.musicMaxVolumeCap}%</span>
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              disabled={actionDisabled}
              onClick={() =>
                onChangeAudio((current) => ({
                  ...current,
                  musicMaxVolumeCap: Math.min(100, current.musicMaxVolumeCap + 5),
                }))
              }
            >
              +
            </button>
          </div>
        </div>

        <div className="adm-field">
          <span className="adm-sub-label">
            سرعة تشغيل الموسيقى ({formatPlaybackRate(audio.musicPlaybackRate ?? 1)}) — معاينة فورية عند الاختيار
          </span>
          <div className="adm-chip-row">
            {MUSIC_PLAYBACK_RATES.map((rate) => {
              const currentRate = audio.musicPlaybackRate ?? 1;
              return (
                <button
                  key={rate}
                  type="button"
                  className={`adm-chip${Math.abs(currentRate - rate) < 0.01 ? " adm-chip-active" : ""}`}
                  onClick={() => handleSelectMusicPlaybackRate(rate)}
                >
                  {formatPlaybackRate(rate)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="adm-field">
          <span className="adm-sub-label">شدة الخفض التلقائي أثناء اللعب والمؤثرات</span>
          <div className="adm-chip-row">
            {DUCK_INTENSITIES.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`adm-chip${audio.musicAutoDuckIntensity === opt.value ? " adm-chip-active" : ""}`}
                onClick={() =>
                  onChangeAudio((current) => ({ ...current, musicAutoDuckIntensity: opt.value }))
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <ToggleSwitch
          label="توجيه المقطوعات حسب مرحلة اللعب"
          description="يفرض مقطوعة مخصصة للشاشة الأولى أو اللعب أو اللحظات الحاسمة."
          checked={audio.stageMusicRouting.enabled}
          onChange={(enabled) =>
            onChangeAudio((current) => ({
              ...current,
              stageMusicRouting: { ...current.stageMusicRouting, enabled },
            }))
          }
        />

        {audio.stageMusicRouting.enabled ? (
          <div className="adm-item-box">
            <StageTrackPicker
              label="مقطوعة الشاشة الأولى"
              tracks={enabledTracks}
              selectedId={audio.stageMusicRouting.homeTrackId}
              onSelect={(homeTrackId) =>
                onChangeAudio((current) => ({
                  ...current,
                  stageMusicRouting: { ...current.stageMusicRouting, homeTrackId },
                }))
              }
            />
            <StageTrackPicker
              label="مقطوعة اللعب العادي"
              tracks={enabledTracks}
              selectedId={audio.stageMusicRouting.matchTrackId}
              onSelect={(matchTrackId) =>
                onChangeAudio((current) => ({
                  ...current,
                  stageMusicRouting: { ...current.stageMusicRouting, matchTrackId },
                }))
              }
            />
            <StageTrackPicker
              label="مقطوعة اللحظات الحاسمة (طلب 10+ أو آخر 3 لطوش)"
              tracks={enabledTracks}
              selectedId={audio.stageMusicRouting.tensionTrackId}
              onSelect={(tensionTrackId) =>
                onChangeAudio((current) => ({
                  ...current,
                  stageMusicRouting: { ...current.stageMusicRouting, tensionTrackId },
                }))
              }
            />
          </div>
        ) : null}

        <div>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={actionDisabled}
            onClick={onSaveConfig}
          >
            {busy ? "جارٍ الحفظ…" : "حفظ إعدادات الصوت"}
          </button>
        </div>
      </section>

      {/* 1.5 الإعدادات الافتراضية للصوت والموسيقى (منقولة من إعدادات اللعبة) */}
      <section id="sec-audio-defaults" className="adm-card">
        <h2 className="adm-card-title">الإعدادات الافتراضية للصوت والموسيقى</h2>
        <p className="adm-hint">
          مُجمّعة هنا بدل «إعدادات اللعبة» لتكون كل خيارات الصوت والموسيقى في مكان واحد.
        </p>
        <ToggleSwitch
          label="تشغيل الموسيقى"
          description="موسيقى الخلفية مفعّلة افتراضيًا للاعبين الجدد."
          scopeBadge="default"
          checked={defaults.musicEnabled}
          onChange={(v) => updateDefault("musicEnabled", v)}
        />
        <AudioChipGroup
          label="المقطوعة الموسيقية الافتراضية"
          scopeBadge="default"
          options={enabledTrackOptions}
          value={defaults.musicTrack}
          onChange={(v) => updateDefault("musicTrack", v)}
        />
        <div className="adm-field">
          <div className="adm-label-with-badge">
            <span className="adm-sub-label">مستوى صوت الموسيقى الافتراضي</span>
            <ScopeBadge scope="default" />
          </div>
          <div className="adm-volume-row">
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              aria-label="خفض مستوى الصوت"
              onClick={() => updateDefault("musicVolume", Math.max(0, defaults.musicVolume - 5))}
            >
              −
            </button>
            <span className="adm-volume-value">{defaults.musicVolume}%</span>
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              aria-label="رفع مستوى الصوت"
              onClick={() => updateDefault("musicVolume", Math.min(100, defaults.musicVolume + 5))}
            >
              +
            </button>
          </div>
        </div>
        <AudioChipGroup
          label="موضع تشغيل الموسيقى"
          scopeBadge="live"
          options={MUSIC_PLACEMENTS}
          value={defaults.musicPlacement}
          onChange={(v) => updateDefault("musicPlacement", v)}
        />
        <ToggleSwitch
          label="خفض الموسيقى الذكي"
          description="يخفض الموسيقى تلقائيًا أثناء اللعب والمؤثرات الكبرى لجميع اللاعبين العاديين."
          scopeBadge="live"
          checked={defaults.musicAutoDuck}
          onChange={(v) => updateDefault("musicAutoDuck", v)}
        />
        <ToggleSwitch
          label="تفعيل المؤثرات الصوتية افتراضيًا"
          description="أصوات توزيع الورق ولعبه وحسم اللطشة للاعبين الجدد."
          scopeBadge="default"
          checked={defaults.soundEnabled}
          onChange={(v) => updateDefault("soundEnabled", v)}
        />
        <AudioChipGroup
          label="شدة المؤثرات الصوتية الافتراضية"
          scopeBadge="default"
          options={SOUND_PROFILES.map((p) => ({ value: p, label: p }))}
          value={defaults.soundProfile}
          onChange={(v) => updateDefault("soundProfile", v)}
        />
        <ToggleSwitch
          label="أجواء المجلس الخلفية افتراضيًا"
          description="صوت المجلس الهادئ عند إيقاف الموسيقى للاعبين الجدد."
          scopeBadge="default"
          checked={defaults.ambientAudioEnabled}
          onChange={(v) => updateDefault("ambientAudioEnabled", v)}
        />
        <div>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={actionDisabled}
            onClick={onSaveConfig}
          >
            {busy ? "جارٍ الحفظ…" : "حفظ افتراضيات الصوت"}
          </button>
        </div>
      </section>
      </>
      ) : null}

      {/* 2. مكتبة المقطوعات الموسيقية */}
      {subTab === "tracks" ? (
      <section id="sec-music-tracks" className="adm-card">
        <h2 className="adm-card-title">مكتبة المقطوعات الموسيقية ({musicTracks.length})</h2>
        <p className="adm-hint">
          المقطوعات المدمجة قابلة لإعادة التسمية والتعطيل والترتيب دون حذف. المقطوعات المضافة أو المرفوعة قابلة للحذف الكامل.
        </p>

        <div className="adm-stack">
          {musicTracks.map((track, idx) => {
            const isEditing = editingTrackId === track.id;
            const previewing = musicPlayingMode === track.id;
            const hasPreviewUrl = resolveMusicTrackPreviewUrl(track) !== null;
            return (
              <div key={track.id} className="adm-item-box">
                <div className="adm-row-between">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{track.title}</strong>
                    <p className="adm-hint">
                      {track.maqam}
                      {track.subtitle ? ` · ${track.subtitle}` : ""}
                    </p>
                    <div className="adm-badge-row" style={{ marginTop: 4 }}>
                      <span className="adm-badge adm-badge-neutral">{SOURCE_LABELS[track.sourceType]}</span>
                      {track.isDefault ? <span className="adm-badge adm-badge-gold">افتراضية</span> : null}
                      {!track.enabled ? <span className="adm-badge adm-badge-danger">معطّلة</span> : null}
                      {previewing ? (
                        <span className="adm-badge adm-badge-gold">
                          قيد المعاينة · {formatVolumePercent(liveMusicState.volume)}
                        </span>
                      ) : null}
                      <span className="adm-hint">مستوى الفتح: {track.unlockLevel}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={track.enabled}
                    aria-label={`تفعيل ${track.title}`}
                    disabled={actionDisabled}
                    className="adm-switch"
                    onClick={() => void onUpdateMusicTrack({ id: track.id, enabled: !track.enabled })}
                  >
                    <span className="adm-switch-thumb" />
                  </button>
                </div>

                {isEditing ? (
                  <div className="adm-stack">
                    <input
                      className="adm-input"
                      maxLength={80}
                      placeholder="عنوان المقطوعة"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                    <input
                      className="adm-input"
                      maxLength={80}
                      placeholder="المقام / التصنيف"
                      value={editMaqam}
                      onChange={(e) => setEditMaqam(e.target.value)}
                    />
                    <input
                      className="adm-input"
                      maxLength={160}
                      placeholder="وصف مختصر"
                      value={editSubtitle}
                      onChange={(e) => setEditSubtitle(e.target.value)}
                    />
                    <label className="adm-field">
                      <span className="adm-sub-label">مستوى الفتح (1–100)</span>
                      <input
                        className="adm-input adm-ltr"
                        inputMode="numeric"
                        maxLength={3}
                        value={editUnlockLevel}
                        onChange={(e) => setEditUnlockLevel(e.target.value)}
                      />
                    </label>
                    <div className="adm-field">
                      <span className="adm-sub-label">المرحلة الموصى بها</span>
                      <div className="adm-chip-row">
                        {STAGE_TAGS.map((tag) => (
                          <button
                            key={tag.value}
                            type="button"
                            className={`adm-chip${editStageTag === tag.value ? " adm-chip-active" : ""}`}
                            onClick={() => setEditStageTag(tag.value)}
                          >
                            {tag.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="adm-actions-wrap">
                      <button
                        type="button"
                        className="adm-btn adm-btn-primary adm-btn-sm"
                        disabled={actionDisabled}
                        onClick={() => void commitEditTrack(track.id)}
                      >
                        حفظ
                      </button>
                      <button
                        type="button"
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        onClick={() => setEditingTrackId(null)}
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="adm-actions-wrap">
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      disabled={actionDisabled}
                      onClick={() => beginEditTrack(track)}
                    >
                      تعديل
                    </button>
                    {track.enabled && !track.isDefault ? (
                      <button
                        type="button"
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        disabled={actionDisabled}
                        onClick={() => void onUpdateMusicTrack({ id: track.id, isDefault: true })}
                      >
                        تعيين كافتراضية
                      </button>
                    ) : null}
                    {hasPreviewUrl ? (
                      <button
                        type="button"
                        className={`adm-btn adm-btn-sm ${previewing ? "adm-btn-playing" : "adm-btn-secondary"}`}
                        onClick={() => toggleMusicPreview(track.id)}
                      >
                        {previewing ? "إيقاف" : "معاينة"}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="adm-chip"
                      aria-label="تحريك لأعلى"
                      disabled={actionDisabled || idx === 0}
                      onClick={() => void moveTrack(idx, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="adm-chip"
                      aria-label="تحريك لأسفل"
                      disabled={actionDisabled || idx === musicTracks.length - 1}
                      onClick={() => void moveTrack(idx, 1)}
                    >
                      ↓
                    </button>
                    {track.sourceType !== "builtin" ? (
                      <button
                        type="button"
                        className="adm-btn adm-btn-danger adm-btn-sm"
                        disabled={actionDisabled}
                        onClick={() => void onDeleteMusicTrack(track.id)}
                      >
                        حذف
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="adm-item-box">
          <h3 className="adm-sub-label">إضافة مقطوعة موسيقية جديدة</h3>
          <div className="adm-chip-row">
            <button
              type="button"
              className={`adm-chip${newSourceType === "uploaded" ? " adm-chip-active" : ""}`}
              onClick={() => setNewSourceType("uploaded")}
            >
              رفع ملف صوتي
            </button>
            <button
              type="button"
              className={`adm-chip${newSourceType === "url" ? " adm-chip-active" : ""}`}
              onClick={() => setNewSourceType("url")}
            >
              رابط HTTPS خارجي
            </button>
          </div>
          <div className="adm-grid-2">
            <input
              className="adm-input"
              maxLength={80}
              placeholder="عنوان المقطوعة (مثال: سهرة أندلسية)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
            <input
              className="adm-input"
              maxLength={80}
              placeholder="المقام / الطابع (مثال: مقام الراست)"
              value={newMaqam}
              onChange={(e) => setNewMaqam(e.target.value)}
            />
          </div>
          <input
            className="adm-input"
            maxLength={160}
            placeholder="وصف مختصر يظهر للاعب"
            value={newSubtitle}
            onChange={(e) => setNewSubtitle(e.target.value)}
          />

          {newSourceType === "uploaded" ? (
            <div className="adm-stack">
              <div>
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  disabled={actionDisabled}
                  onClick={() =>
                    void handleUpload("music", "new-music", (uploaded) => {
                      setNewMediaAssetId(uploaded.id);
                    })
                  }
                >
                  {uploadingKey === "new-music"
                    ? "جارٍ الرفع…"
                    : "اختيار ورفع ملف (MP3/M4A/OGG/WAV — حد 10 م.ب)"}
                </button>
              </div>
              {uploadedMusicAssets.length > 0 ? (
                <div className="adm-chip-row">
                  {uploadedMusicAssets.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      className={`adm-chip${newMediaAssetId === asset.id ? " adm-chip-active" : ""}`}
                      onClick={() => setNewMediaAssetId(asset.id)}
                    >
                      {asset.originalName}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="adm-hint">لا توجد ملفات موسيقى مرفوعة بعد.</p>
              )}
            </div>
          ) : (
            <input
              className="adm-input adm-ltr"
              maxLength={500}
              placeholder="https://example.com/audio/track.mp3"
              value={newExternalUrl}
              onChange={(e) => setNewExternalUrl(e.target.value)}
            />
          )}

          <div className="adm-grid-2">
            <label className="adm-field">
              <span className="adm-sub-label">مستوى الفتح (1–100)</span>
              <input
                className="adm-input adm-ltr"
                inputMode="numeric"
                maxLength={3}
                value={newUnlockLevel}
                onChange={(e) => setNewUnlockLevel(e.target.value)}
              />
            </label>
          </div>
          <div className="adm-field">
            <span className="adm-sub-label">المرحلة الموصى بها</span>
            <div className="adm-chip-row">
              {STAGE_TAGS.map((tag) => (
                <button
                  key={tag.value}
                  type="button"
                  className={`adm-chip${newStageTag === tag.value ? " adm-chip-active" : ""}`}
                  onClick={() => setNewStageTag(tag.value)}
                >
                  {tag.label}
                </button>
              ))}
            </div>
          </div>
          <ToggleSwitch
            label="تعيين كمقطوعة افتراضية بعد الإضافة"
            checked={newIsDefault}
            onChange={setNewIsDefault}
          />
          <div>
            <button
              type="button"
              className="adm-btn adm-btn-primary"
              disabled={actionDisabled}
              onClick={() => void handleAddTrack()}
            >
              إضافة المقطوعة للمكتبة
            </button>
          </div>
        </div>
      </section>
      ) : null}

      {/* 3. المؤثرات الصوتية (17 مؤثرًا) */}
      {subTab === "sfxMedia" ? (
      <>
      <section id="sec-sfx-studio" className="adm-card">
        <h2 className="adm-card-title">استوديو المؤثرات الصوتية ({SFX_CUE_IDS.length})</h2>
        <ToggleSwitch
          label="تفعيل المؤثرات الصوتية عالميًا"
          description="عند الإيقاف تُكتم كل مؤثرات اللعب مؤقتًا لجميع اللاعبين."
          scopeBadge="live"
          checked={audio.sfxGlobalEnabled}
          onChange={(sfxGlobalEnabled) => onChangeAudio((current) => ({ ...current, sfxGlobalEnabled }))}
        />

        <div className="adm-stack">
          {SFX_CUE_IDS.map((cueId) => {
            const override = audio.sfxOverrides[cueId] ?? {
              enabled: true,
              volumeScale: 1,
              playbackRate: 1,
              customUrl: null,
              mediaAssetId: null,
            };
            const currentRate = override.playbackRate ?? 1;
            const previewing = activeSfxKey === `sfx:${cueId}`;
            const sfxState = computePreviewSfxState({
              cueId,
              audio,
              defaults,
              profileOverride: simSoundProfile,
              bypassMute,
            });
            return (
              <div key={cueId} className="adm-item-box">
                <div className="adm-row-between">
                  <div>
                    <strong>{SFX_CUE_LABELS[cueId]}</strong>
                    <p className="adm-hint">
                      {override.customUrl ? "ملف مخصّص" : "الصوت المدمج"} · العلو {Math.round(override.volumeScale * 100)}% · السرعة{" "}
                      {formatPlaybackRate(currentRate)} · الفعلي{" "}
                      {sfxState.muteReason ? `مكتوم (${formatVolumePercent(sfxState.unmutedVolume)})` : formatVolumePercent(sfxState.volume)}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={override.enabled}
                    aria-label={`تفعيل ${SFX_CUE_LABELS[cueId]}`}
                    disabled={actionDisabled}
                    className="adm-switch"
                    onClick={() => updateSfxCue(cueId, { enabled: !override.enabled })}
                  >
                    <span className="adm-switch-thumb" />
                  </button>
                </div>
                <div className="adm-field">
                  <span className="adm-hint">علوّ الصوت (معاينة فورية)</span>
                  <div className="adm-chip-row">
                    {SFX_VOLUME_SCALES.map((scale) => (
                      <button
                        key={scale}
                        type="button"
                        className={`adm-chip${Math.abs(override.volumeScale - scale) < 0.01 ? " adm-chip-active" : ""}`}
                        onClick={() => {
                          updateSfxCue(cueId, { volumeScale: scale });
                          playSfxCuePreview(cueId, { volumeScale: scale, playbackRate: currentRate });
                        }}
                      >
                        {Math.round(scale * 100)}%
                      </button>
                    ))}
                  </div>
                </div>
                <div className="adm-field">
                  <span className="adm-hint">سرعة التشغيل (معاينة فورية)</span>
                  <div className="adm-chip-row">
                    {SFX_PLAYBACK_RATES.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        className={`adm-chip${Math.abs(currentRate - rate) < 0.01 ? " adm-chip-active" : ""}`}
                        onClick={() => {
                          updateSfxCue(cueId, { playbackRate: rate });
                          playSfxCuePreview(cueId, { volumeScale: override.volumeScale, playbackRate: rate });
                        }}
                      >
                        {formatPlaybackRate(rate)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="adm-actions-wrap">
                  <button
                    type="button"
                    className={`adm-btn adm-btn-sm ${previewing ? "adm-btn-playing" : "adm-btn-secondary"}`}
                    onClick={() => toggleSfxCuePreview(cueId)}
                  >
                    {previewing ? "إيقاف" : "معاينة"}
                  </button>
                  <button
                    type="button"
                    className="adm-btn adm-btn-secondary adm-btn-sm"
                    disabled={actionDisabled}
                    onClick={() =>
                      void handleUpload("sfx", `sfx:${cueId}`, (uploaded) => {
                        updateSfxCue(cueId, { customUrl: uploaded.url, mediaAssetId: uploaded.id });
                      })
                    }
                  >
                    {uploadingKey === `sfx:${cueId}` ? "جارٍ الرفع…" : "رفع بديل"}
                  </button>
                  {override.customUrl ? (
                    <button
                      type="button"
                      className="adm-btn adm-btn-danger adm-btn-sm"
                      disabled={actionDisabled}
                      onClick={() => updateSfxCue(cueId, { customUrl: null, mediaAssetId: null })}
                    >
                      استعادة المدمج
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <div>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={actionDisabled}
            onClick={onSaveConfig}
          >
            {busy ? "جارٍ الحفظ…" : "حفظ تخصيص المؤثرات"}
          </button>
        </div>
      </section>

      {/* 4. مكتبة الوسائط المرفوعة */}
      <section id="sec-media-library" className="adm-card">
        <h2 className="adm-card-title">
          مكتبة الوسائط ({mediaAssets.length} · {formatBytesArabic(mediaTotalBytes)})
        </h2>
        <p className="adm-hint">
          الملفات تُحفظ في تخزين دائم خارج مجلد التطبيق، ولا تُفقد عند التحديثات أو إعادة البناء.
        </p>

        <div className="adm-actions-wrap">
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            disabled={actionDisabled}
            onClick={() => void handleUpload("image", "lib-img", () => undefined)}
          >
            {uploadingKey === "lib-img" ? "جارٍ الرفع…" : "رفع صورة"}
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            disabled={actionDisabled}
            onClick={() => void handleUpload("music", "lib-music", () => undefined)}
          >
            {uploadingKey === "lib-music" ? "جارٍ الرفع…" : "رفع موسيقى"}
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            disabled={actionDisabled}
            onClick={() => void handleUpload("sfx", "lib-sfx", () => undefined)}
          >
            {uploadingKey === "lib-sfx" ? "جارٍ الرفع…" : "رفع مؤثر"}
          </button>
        </div>

        <div className="adm-chip-row">
          {(["all", "music", "sfx", "image"] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              className={`adm-chip${mediaFilter === cat ? " adm-chip-active" : ""}`}
              onClick={() => setMediaFilter(cat)}
            >
              {cat === "all" ? "الكل" : CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        {filteredAssets.length === 0 ? (
          <p className="adm-empty">لا توجد ملفات مرفوعة في هذا التصنيف حاليًا.</p>
        ) : (
          <div className="adm-stack">
            {filteredAssets.map((asset) => {
              const previewing = activeSfxKey === `asset:${asset.id}`;
              return (
                <div key={asset.id} className="adm-item-box">
                  <div className="adm-media-row">
                    {asset.category === "image" ? (
                      <img src={resolveMediaPreviewUrl(asset.url) ?? asset.url} alt={asset.originalName} className="adm-media-thumb" />
                    ) : null}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong style={{ overflowWrap: "anywhere" }}>{asset.originalName}</strong>
                      <p className="adm-hint">
                        {CATEGORY_LABELS[asset.category]} · {asset.mimeType} · {formatBytesArabic(asset.sizeBytes)}
                      </p>
                    </div>
                  </div>
                  <div className="adm-actions-wrap">
                    {asset.category === "image" ? (
                      <>
                        <button
                          type="button"
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          disabled={actionDisabled}
                          onClick={() => onAssignImageTarget("homeLogo", asset.url)}
                        >
                          شعار الرئيسية
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          disabled={actionDisabled}
                          onClick={() => onAssignImageTarget("homeBackdrop", asset.url)}
                        >
                          خلفية الرئيسية
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          disabled={actionDisabled}
                          onClick={() => onAssignImageTarget("bootLogo", asset.url)}
                        >
                          شعار التحميل
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={`adm-btn adm-btn-sm ${previewing ? "adm-btn-playing" : "adm-btn-secondary"}`}
                        onClick={() => toggleMediaAssetPreview(asset)}
                      >
                        {previewing ? "إيقاف" : "معاينة"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="adm-btn adm-btn-danger adm-btn-sm"
                      disabled={actionDisabled}
                      onClick={() => void onDeleteMediaAsset(asset.id)}
                    >
                      حذف
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      </>
      ) : null}
    </div>
  );
}

function AudioChipGroup<T extends string | number>({
  label,
  options,
  value,
  scopeBadge,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  scopeBadge?: SettingScope;
  onChange: (next: T) => void;
}) {
  return (
    <div className="adm-field">
      <div className="adm-label-with-badge">
        <span className="adm-sub-label">{label}</span>
        {scopeBadge ? <ScopeBadge scope={scopeBadge} /> : null}
      </div>
      <div className="adm-chip-row">
        {options.map((opt) => (
          <button
            key={String(opt.value)}
            type="button"
            className={`adm-chip${value === opt.value ? " adm-chip-active" : ""}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function StageTrackPicker({
  label,
  tracks,
  selectedId,
  onSelect,
}: {
  label: string;
  tracks: PublicMusicTrack[];
  selectedId: string | null;
  onSelect: (trackId: string | null) => void;
}) {
  return (
    <div className="adm-field">
      <span className="adm-sub-label">{label}</span>
      <div className="adm-chip-row">
        <button
          type="button"
          className={`adm-chip${selectedId === null ? " adm-chip-active" : ""}`}
          onClick={() => onSelect(null)}
        >
          اختيار اللاعب
        </button>
        {tracks.map((track) => (
          <button
            key={track.id}
            type="button"
            className={`adm-chip${selectedId === track.id ? " adm-chip-active" : ""}`}
            onClick={() => onSelect(track.id)}
          >
            {track.title}
          </button>
        ))}
      </div>
    </div>
  );
}

export default AudioMediaTab;
