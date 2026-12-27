import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  parseBlockedWordsDraft,
  resolveActiveXpMultiplier,
  type GameAdminConfig,
  type PublicMusicTrack,
} from "../../../shared/game-admin-config";
import { Modal } from "../components/Modal";
import { ToggleSwitch } from "../components/ToggleSwitch";
import {
  computePreviewMusicState,
  computePreviewSfxState,
  createBrowserAudioHandle,
  formatVolumePercent,
  type BrowserAudioHandle,
} from "../lib/audio-preview";
import { formatDate } from "../lib/format";
import type { SeasonList } from "../lib/trpc";

const XP_MULTIPLIERS: { value: GameAdminConfig["events"]["xpMultiplier"]; label: string }[] = [
  { value: 1, label: "×1 (بدون مضاعف)" },
  { value: 1.25, label: "×1.25" },
  { value: 1.5, label: "×1.5" },
  { value: 2, label: "×2" },
];

const TARGET_SCORES: (31 | 41 | 61)[] = [31, 41, 61];
const TURN_TIMERS: (0 | 30 | 45 | 60)[] = [0, 30, 45, 60];
const AI_LEVELS: GameAdminConfig["defaults"]["aiLevel"][] = ["مبتدئ", "متوازن", "خبير"];
const AI_STYLES: GameAdminConfig["defaults"]["aiStyle"][] = ["حذر", "متوازن", "مبادر"];
const APP_THEME_LABELS: Record<GameAdminConfig["defaults"]["appTheme"], string> = {
  emerald: "الزمرّد الملكي",
  sapphire: "الكحلي الملكي",
  ishraqa: "إشراقة",
};
const RECOMMENDED_TABLE_PACK_BY_THEME: Record<
  GameAdminConfig["defaults"]["appTheme"],
  GameAdminConfig["defaults"]["themePack"]
> = {
  emerald: "classic",
  sapphire: "midnight",
  ishraqa: "ishraqa",
};
const THEME_PACKS: { value: GameAdminConfig["defaults"]["themePack"]; label: string }[] = [
  { value: "classic", label: "كلاسيكي" },
  { value: "cafe", label: "مقهى" },
  { value: "midnight", label: "منتصف الليل" },
  { value: "majesty", label: "ملكي" },
  { value: "ishraqa", label: "إشراقة المشمسة" },
];
const CARD_BACK_OVERRIDES: { value: GameAdminConfig["defaults"]["cardBackOverride"]; label: string }[] = [
  { value: "auto", label: "حسب الطاولة" },
  { value: "ishraqa", label: "بلاط إشراقة" },
  { value: "emerald", label: "زمرّدي" },
  { value: "navy", label: "كحلي" },
  { value: "walnut", label: "جوزي" },
  { value: "majesty", label: "فخامة" },
  { value: "royal", label: "ملكي" },
];
const CARD_FACE_COLORS: { value: GameAdminConfig["defaults"]["cardFaceColor"]; label: string }[] = [
  { value: "ivory", label: "عاجي" },
  { value: "white", label: "أبيض" },
];
const CARD_FACE_STYLES: { value: GameAdminConfig["defaults"]["cardFaceStyle"]; label: string }[] = [
  { value: "auto", label: "تلقائي (حسب الهوية)" },
  { value: "majlis", label: "مجلس (الرمز الكبير)" },
  { value: "illustrated", label: "كلاسيكي مرسوم (إشراقة)" },
];
const ANIMATION_SPEEDS: GameAdminConfig["defaults"]["animationSpeed"][] = ["هادئة", "متوازنة", "سريعة"];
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
const CHAT_DENSITIES: GameAdminConfig["defaults"]["chatDensity"][] = ["هادئ", "متوازن", "حيوي"];
const ANNOUNCEMENT_TONES: { value: GameAdminConfig["announcement"]["tone"]; label: string }[] = [
  { value: "gold", label: "ذهبي" },
  { value: "theme", label: "بلون الهوية (تلقائي)" },
  { value: "emerald", label: "زمردي" },
  { value: "sapphire", label: "كحلي ملكي" },
  { value: "ishraqa", label: "إشراقة" },
  { value: "warning", label: "تحذيري" },
];
const SOUND_PROFILES: GameAdminConfig["defaults"]["soundProfile"][] = ["هادئة", "متوازنة", "بارزة"];
const FONT_THEMES_OPTS: { value: GameAdminConfig["defaults"]["fontTheme"]; label: string }[] = [
  { value: "plex-cairo", label: "Plex + Cairo" },
  { value: "plex", label: "IBM Plex" },
  { value: "noto", label: "Noto Kufi" },
];
const CARD_SYMBOL_SIZES: { value: GameAdminConfig["defaults"]["cardPipSize"]; label: string }[] = [
  { value: "small", label: "صغير" },
  { value: "medium", label: "متوسط" },
  { value: "large", label: "كبير" },
];
const CARD_FAN_CURVES: { value: GameAdminConfig["defaults"]["cardFanCurve"]; label: string }[] = [
  { value: "gentle", label: "خفيف" },
  { value: "balanced", label: "متوازن" },
  { value: "deep", label: "عميق" },
];
const TABLE_TEXT_SIZES: { value: GameAdminConfig["defaults"]["tableTextSize"]; label: string }[] = [
  { value: "normal", label: "عادي" },
  { value: "large", label: "كبير" },
];
const OPPONENT_CARD_DENSITIES: { value: GameAdminConfig["defaults"]["opponentCardDensity"]; label: string }[] = [
  { value: "compact", label: "متقارب" },
  { value: "balanced", label: "متوازن" },
  { value: "spacious", label: "متباعد" },
];

export interface GameConfigTabProps {
  config: GameAdminConfig;
  configVersion: number;
  configUpdatedAt: Date | string | null;
  seasons: SeasonList;
  musicTracks: PublicMusicTrack[];
  blockedWordsDraft: string;
  maxRoomsDraft: string;
  shortCodeTtlDraft: string;
  chatMinIntervalDraft: string;
  chatMaxWindowDraft: string;
  busy: boolean;
  onChangeConfig: (updater: (current: GameAdminConfig) => GameAdminConfig) => void;
  onChangeBlockedWordsDraft: (next: string) => void;
  onChangeMaxRoomsDraft: (next: string) => void;
  onChangeShortCodeTtlDraft: (next: string) => void;
  onChangeChatMinIntervalDraft: (next: string) => void;
  onChangeChatMaxWindowDraft: (next: string) => void;
  onSave: () => void;
  onStartSeason: (name: string) => Promise<void>;
  onOpenUiBranding: () => void;
}

export function GameConfigTab({
  config,
  configVersion,
  configUpdatedAt,
  seasons,
  musicTracks,
  blockedWordsDraft,
  maxRoomsDraft,
  shortCodeTtlDraft,
  chatMinIntervalDraft,
  chatMaxWindowDraft,
  busy,
  onChangeConfig,
  onChangeBlockedWordsDraft,
  onChangeMaxRoomsDraft,
  onChangeShortCodeTtlDraft,
  onChangeChatMinIntervalDraft,
  onChangeChatMaxWindowDraft,
  onSave,
  onStartSeason,
  onOpenUiBranding,
}: GameConfigTabProps) {
  const [seasonName, setSeasonName] = useState("");
  const [seasonConfirmOpen, setSeasonConfirmOpen] = useState(false);

  const [previewMusicPlaying, setPreviewMusicPlaying] = useState(false);
  const [previewAmbiencePlaying, setPreviewAmbiencePlaying] = useState(false);
  const [previewDucking, setPreviewDucking] = useState(false);
  const [previewAudioMessage, setPreviewAudioMessage] = useState<string | null>(null);

  const previewMusicRef = useRef<BrowserAudioHandle | null>(null);
  const previewSfxRef = useRef<BrowserAudioHandle | null>(null);
  const previewAmbienceRef = useRef<BrowserAudioHandle | null>(null);
  const previewMusicTokenRef = useRef(0);
  const previewSfxTokenRef = useRef(0);
  const previewAmbienceTokenRef = useRef(0);
  const previewDuckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPreviewMusic = useCallback(() => {
    previewMusicTokenRef.current += 1;
    previewMusicRef.current?.stop();
    previewMusicRef.current = null;
  }, []);

  const stopPreviewSfx = useCallback(() => {
    previewSfxTokenRef.current += 1;
    previewSfxRef.current?.stop();
    previewSfxRef.current = null;
  }, []);

  const stopPreviewAmbience = useCallback(() => {
    previewAmbienceTokenRef.current += 1;
    previewAmbienceRef.current?.stop();
    previewAmbienceRef.current = null;
  }, []);

  const clearPreviewDuck = useCallback(() => {
    if (previewDuckTimerRef.current) {
      clearTimeout(previewDuckTimerRef.current);
      previewDuckTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPreviewDuck();
      stopPreviewMusic();
      stopPreviewSfx();
      stopPreviewAmbience();
    };
  }, [clearPreviewDuck, stopPreviewAmbience, stopPreviewMusic, stopPreviewSfx]);

  const defaultPreviewStage = config.defaults.musicPlacement === "matchOnly" ? "playing" : "home";
  const defaultMusicState = useMemo(
    () =>
      computePreviewMusicState({
        audio: config.audio,
        defaults: config.defaults,
        tracks: musicTracks,
        stage: defaultPreviewStage,
        isDuckingForSfx: previewDucking,
      }),
    [config.audio, config.defaults, defaultPreviewStage, musicTracks, previewDucking],
  );
  const defaultCardSfxState = useMemo(
    () =>
      computePreviewSfxState({
        cueId: "cardPlay",
        audio: config.audio,
        defaults: config.defaults,
      }),
    [config.audio, config.defaults],
  );
  const defaultAmbienceState = useMemo(
    () =>
      computePreviewSfxState({
        cueId: "majlisAmbience",
        audio: config.audio,
        defaults: config.defaults,
        requireAmbientDefault: true,
      }),
    [config.audio, config.defaults],
  );

  useEffect(() => {
    if (!previewMusicPlaying) {
      stopPreviewMusic();
      return;
    }
    if (!defaultMusicState.shouldPlay || !defaultMusicState.url) {
      previewMusicRef.current?.setVolume(0);
      return;
    }
    const current = previewMusicRef.current;
    if (current && current.url === defaultMusicState.url) {
      current.setVolume(defaultMusicState.volume);
      return;
    }
    stopPreviewMusic();
    const token = previewMusicTokenRef.current;
    try {
      const handle = createBrowserAudioHandle(defaultMusicState.url, {
        loop: true,
        volume: defaultMusicState.volume,
        onError: () => {
          if (previewMusicTokenRef.current !== token) return;
          stopPreviewMusic();
          setPreviewMusicPlaying(false);
          setPreviewAudioMessage("تعذر تشغيل معاينة الموسيقى الافتراضية.");
        },
      });
      previewMusicRef.current = handle;
      void handle.play().catch(() => {
        if (previewMusicTokenRef.current !== token) return;
        stopPreviewMusic();
        setPreviewMusicPlaying(false);
        setPreviewAudioMessage("المتصفح منع تشغيل الصوت — حاول الضغط مجددًا.");
      });
    } catch {
      setPreviewMusicPlaying(false);
      setPreviewAudioMessage("المعاينة الصوتية غير متاحة في هذا المتصفح.");
    }
  }, [defaultMusicState.shouldPlay, defaultMusicState.url, defaultMusicState.volume, previewMusicPlaying, stopPreviewMusic]);

  useEffect(() => {
    if (!previewAmbiencePlaying) {
      stopPreviewAmbience();
      return;
    }
    previewAmbienceRef.current?.setVolume(
      defaultAmbienceState.shouldPlay ? defaultAmbienceState.volume : 0,
    );
  }, [defaultAmbienceState.shouldPlay, defaultAmbienceState.volume, previewAmbiencePlaying, stopPreviewAmbience]);

  const toggleDefaultMusicPreview = () => {
    setPreviewAudioMessage(null);
    if (previewMusicPlaying) {
      clearPreviewDuck();
      setPreviewDucking(false);
      stopPreviewMusic();
      setPreviewMusicPlaying(false);
      return;
    }
    if (!defaultMusicState.shouldPlay || !defaultMusicState.url) {
      setPreviewAudioMessage(defaultMusicState.muteReason ?? "لا توجد مقطوعة افتراضية صالحة للتشغيل.");
      return;
    }
    stopPreviewMusic();
    const token = previewMusicTokenRef.current;
    try {
      const handle = createBrowserAudioHandle(defaultMusicState.url, {
        loop: true,
        volume: defaultMusicState.volume,
        onError: () => {
          if (previewMusicTokenRef.current !== token) return;
          stopPreviewMusic();
          setPreviewMusicPlaying(false);
          setPreviewAudioMessage("تعذر تشغيل معاينة الموسيقى الافتراضية.");
        },
      });
      previewMusicRef.current = handle;
      setPreviewMusicPlaying(true);
      void handle.play().catch(() => {
        if (previewMusicTokenRef.current !== token) return;
        stopPreviewMusic();
        setPreviewMusicPlaying(false);
        setPreviewAudioMessage("المتصفح منع تشغيل الصوت — حاول الضغط مجددًا.");
      });
    } catch {
      setPreviewAudioMessage("المعاينة الصوتية غير متاحة في هذا المتصفح.");
    }
  };

  const playDefaultCardSfxPreview = () => {
    setPreviewAudioMessage(null);
    if (!defaultCardSfxState.shouldPlay) {
      setPreviewAudioMessage(defaultCardSfxState.muteReason ?? "المؤثر الصوتي مكتوم حاليًا.");
      return;
    }
    stopPreviewSfx();
    const token = previewSfxTokenRef.current;
    try {
      const handle = createBrowserAudioHandle(defaultCardSfxState.url, {
        loop: false,
        volume: defaultCardSfxState.volume,
        onEnded: () => {
          if (previewSfxTokenRef.current !== token) return;
          stopPreviewSfx();
        },
        onError: () => {
          if (previewSfxTokenRef.current !== token) return;
          stopPreviewSfx();
          setPreviewAudioMessage("تعذر تشغيل المؤثر الصوتي.");
        },
      });
      previewSfxRef.current = handle;
      if (previewMusicPlaying && config.defaults.musicAutoDuck) {
        clearPreviewDuck();
        setPreviewDucking(true);
        previewDuckTimerRef.current = setTimeout(() => {
          previewDuckTimerRef.current = null;
          setPreviewDucking(false);
        }, 1400);
      }
      void handle.play().catch(() => {
        if (previewSfxTokenRef.current !== token) return;
        stopPreviewSfx();
        setPreviewAudioMessage("المتصفح منع تشغيل المؤثر الصوتي.");
      });
    } catch {
      setPreviewAudioMessage("المعاينة الصوتية غير متاحة في هذا المتصفح.");
    }
  };

  const toggleDefaultAmbiencePreview = () => {
    setPreviewAudioMessage(null);
    if (previewAmbiencePlaying) {
      stopPreviewAmbience();
      setPreviewAmbiencePlaying(false);
      return;
    }
    if (!defaultAmbienceState.shouldPlay) {
      setPreviewAudioMessage(defaultAmbienceState.muteReason ?? "أجواء المجلس مكتومة حاليًا.");
      return;
    }
    stopPreviewAmbience();
    const token = previewAmbienceTokenRef.current;
    try {
      const handle = createBrowserAudioHandle(defaultAmbienceState.url, {
        loop: true,
        volume: defaultAmbienceState.volume,
        onError: () => {
          if (previewAmbienceTokenRef.current !== token) return;
          stopPreviewAmbience();
          setPreviewAmbiencePlaying(false);
          setPreviewAudioMessage("تعذر تشغيل أجواء المجلس.");
        },
      });
      previewAmbienceRef.current = handle;
      setPreviewAmbiencePlaying(true);
      void handle.play().catch(() => {
        if (previewAmbienceTokenRef.current !== token) return;
        stopPreviewAmbience();
        setPreviewAmbiencePlaying(false);
        setPreviewAudioMessage("المتصفح منع تشغيل أجواء المجلس.");
      });
    } catch {
      setPreviewAudioMessage("المعاينة الصوتية غير متاحة في هذا المتصفح.");
    }
  };

  const updateMaintenance = <K extends keyof GameAdminConfig["maintenance"]>(
    key: K,
    value: GameAdminConfig["maintenance"][K],
  ) => onChangeConfig((cur) => ({ ...cur, maintenance: { ...cur.maintenance, [key]: value } }));

  const updateAnnouncement = <K extends keyof GameAdminConfig["announcement"]>(
    key: K,
    value: GameAdminConfig["announcement"][K],
  ) => onChangeConfig((cur) => ({ ...cur, announcement: { ...cur.announcement, [key]: value } }));

  const updateFeature = (key: keyof GameAdminConfig["features"], value: boolean) =>
    onChangeConfig((cur) => ({ ...cur, features: { ...cur.features, [key]: value } }));

  const updateDefault = <K extends keyof GameAdminConfig["defaults"]>(
    key: K,
    value: GameAdminConfig["defaults"][K],
  ) => onChangeConfig((cur) => ({ ...cur, defaults: { ...cur.defaults, [key]: value } }));

  const updateEvents = <K extends keyof GameAdminConfig["events"]>(
    key: K,
    value: GameAdminConfig["events"][K],
  ) => onChangeConfig((cur) => ({ ...cur, events: { ...cur.events, [key]: value } }));

  const applyEventQuickRange = (kind: "day" | "weekend") => {
    const start = new Date();
    const end = new Date(start.getTime());
    if (kind === "day") {
      end.setTime(start.getTime() + 24 * 60 * 60 * 1000);
    } else {
      end.setDate(start.getDate() + ((7 - start.getDay()) % 7));
      end.setHours(23, 59, 59, 0);
    }
    onChangeConfig((cur) => ({
      ...cur,
      events: { ...cur.events, startsAt: start.toISOString(), endsAt: end.toISOString() },
    }));
  };

  const eventPreview = resolveActiveXpMultiplier(config.events);
  const currentSeason = seasons.find((s) => !s.endedAt);
  const enabledTrackOptions =
    musicTracks.filter((t) => t.enabled).length > 0
      ? musicTracks.filter((t) => t.enabled).map((t) => ({ value: t.id, label: t.title }))
      : MUSIC_TRACKS_FALLBACK;

  return (
    <div className="adm-stack">
      {/* 1. الصيانة والإعلان العام */}
      <section className="adm-card">
        <h2 className="adm-card-title">الصيانة والإعلان العام</h2>
        <ToggleSwitch
          label="وضع الصيانة"
          description="يحجب التطبيق عن المشتركين ويعرض رسالة الصيانة؛ المشرفون يستمرون بالدخول."
          checked={config.maintenance.enabled}
          onChange={(val) => updateMaintenance("enabled", val)}
        />
        <label className="adm-field">
          <span className="adm-sub-label">رسالة الصيانة</span>
          <textarea
            className="adm-textarea"
            maxLength={300}
            placeholder="نجري صيانة سريعة لتحسين تجربة اللعب…"
            value={config.maintenance.message}
            onChange={(e) => updateMaintenance("message", e.target.value)}
          />
        </label>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">بدء الصيانة المجدولة (ISO، اختياري)</span>
            <input
              className="adm-input adm-ltr"
              placeholder="2026-12-25T18:00:00Z"
              value={config.maintenance.startsAt ?? ""}
              onChange={(e) => updateMaintenance("startsAt", e.target.value.trim() === "" ? null : e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">انتهاء الصيانة المجدولة (ISO، اختياري)</span>
            <input
              className="adm-input adm-ltr"
              placeholder="2026-12-25T20:00:00Z"
              value={config.maintenance.endsAt ?? ""}
              onChange={(e) => updateMaintenance("endsAt", e.target.value.trim() === "" ? null : e.target.value)}
            />
          </label>
        </div>
        <div>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            disabled={busy}
            onClick={() => {
              updateMaintenance("startsAt", null);
              updateMaintenance("endsAt", null);
            }}
          >
            مسح جدولة الصيانة
          </button>
        </div>

        <div className="adm-divider" />

        <ToggleSwitch
          label="إظهار الإعلان العام"
          description="يعرض شريط إعلان في الشاشة الرئيسية لجميع اللاعبين."
          checked={config.announcement.enabled}
          onChange={(val) => updateAnnouncement("enabled", val)}
        />
        <label className="adm-field">
          <span className="adm-sub-label">عنوان الإعلان</span>
          <input
            className="adm-input"
            maxLength={80}
            placeholder="عنوان قصير (اختياري)"
            value={config.announcement.title}
            onChange={(e) => updateAnnouncement("title", e.target.value)}
          />
        </label>
        <label className="adm-field">
          <span className="adm-sub-label">نص الإعلان</span>
          <textarea
            className="adm-textarea"
            maxLength={280}
            placeholder="نص الإعلان الذي يظهر للاعبين…"
            value={config.announcement.message}
            onChange={(e) => updateAnnouncement("message", e.target.value)}
          />
        </label>
        <div className="adm-field">
          <span className="adm-sub-label">لون الإعلان</span>
          <div className="adm-chip-row">
            {ANNOUNCEMENT_TONES.map((tone) => (
              <button
                key={tone.value}
                type="button"
                className={`adm-chip${config.announcement.tone === tone.value ? " adm-chip-active" : ""}`}
                onClick={() => updateAnnouncement("tone", tone.value)}
              >
                {tone.label}
              </button>
            ))}
          </div>
        </div>
        <ToggleSwitch
          label="يسمح بإغلاق الإعلان"
          description="عند التفعيل يستطيع اللاعب إغلاق الإعلان؛ إيقافه يجعله ثابتًا."
          checked={config.announcement.dismissible}
          onChange={(val) => updateAnnouncement("dismissible", val)}
        />
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">بدء الإعلان المجدول (ISO، اختياري)</span>
            <input
              className="adm-input adm-ltr"
              placeholder="2026-12-25T18:00:00Z"
              value={config.announcement.startsAt ?? ""}
              onChange={(e) => updateAnnouncement("startsAt", e.target.value.trim() === "" ? null : e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">انتهاء الإعلان المجدول (ISO، اختياري)</span>
            <input
              className="adm-input adm-ltr"
              placeholder="2026-12-28T23:59:59Z"
              value={config.announcement.endsAt ?? ""}
              onChange={(e) => updateAnnouncement("endsAt", e.target.value.trim() === "" ? null : e.target.value)}
            />
          </label>
        </div>
        <div className="adm-row-between">
          <span className="adm-hint">
            المعرّف الحالي: <span className="adm-ltr">{config.announcement.id}</span>
          </span>
          <div className="adm-actions-wrap">
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              disabled={busy}
              onClick={() => {
                updateAnnouncement("startsAt", null);
                updateAnnouncement("endsAt", null);
              }}
            >
              مسح الجدولة
            </button>
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              disabled={busy}
              onClick={() => updateAnnouncement("id", `ann-${Date.now().toString(36)}`)}
            >
              توليد معرّف جديد
            </button>
          </div>
        </div>
      </section>

      {/* 2. أوضاع اللعبة وبوابة الدخول */}
      <section className="adm-card">
        <h2 className="adm-card-title">أوضاع اللعبة وبوابة الدخول</h2>
        <ToggleSwitch
          label="تفعيل الغرف الشبكية"
          description="يسمح بإنشاء غرف اللعب الجماعي عبر LAN وWebRTC."
          checked={config.features.networkRoomsEnabled}
          onChange={(v) => updateFeature("networkRoomsEnabled", v)}
        />
        <ToggleSwitch
          label="مزامنة الشريك المخصص"
          description="يتحكم في حفظ وحذف الشركاء المخصصين على السحابة."
          checked={config.features.customPartnerSyncEnabled}
          onChange={(v) => updateFeature("customPartnerSyncEnabled", v)}
        />
        <ToggleSwitch
          label="تدريب الشريك المخصص"
          description="يتحكم في إتاحة ميزة التدريب السريع للشريك المخصص."
          checked={config.features.customPartnerTrainingEnabled}
          onChange={(v) => updateFeature("customPartnerTrainingEnabled", v)}
        />
        <ToggleSwitch
          label="رحلة المجلس"
          description="يتحكم في إتاحة طور الحملة (رحلة المجلس) من الشاشة الرئيسية."
          checked={config.features.campaignEnabled}
          onChange={(v) => updateFeature("campaignEnabled", v)}
        />
        <ToggleSwitch
          label="لغز اليوم"
          description="يتحكم في إظهار بطاقة لغز اليوم في الشاشة الرئيسية."
          checked={config.features.dailyPuzzlesEnabled}
          onChange={(v) => updateFeature("dailyPuzzlesEnabled", v)}
        />
        <ToggleSwitch
          label="لوحة المتصدرين"
          description="يتحكم في إتاحة الترتيب العالمي للاعبين."
          checked={config.features.leaderboardEnabled}
          onChange={(v) => updateFeature("leaderboardEnabled", v)}
        />
        <ToggleSwitch
          label="دردشة الأصدقاء في الغرف"
          description="يتحكم في إدخال رسائل الأصدقاء داخل الغرف الجماعية فقط."
          checked={config.features.roomChatEnabled}
          onChange={(v) => updateFeature("roomChatEnabled", v)}
        />
        <ToggleSwitch
          label="تسجيل الحسابات الجديدة"
          description="عند الإيقاف يُرفض إنشاء أي حساب جديد برسالة واضحة."
          checked={config.features.registrationEnabled}
          onChange={(v) => updateFeature("registrationEnabled", v)}
        />
        <ToggleSwitch
          label="الدخول كضيف"
          description="يتحكم في إظهار خيار اللعب كضيف في بوابة الترحيب."
          checked={config.features.guestPlayEnabled}
          onChange={(v) => updateFeature("guestPlayEnabled", v)}
        />
        <ToggleSwitch
          label="بوابة الترحيب"
          description="عند الإيقاف يتخطى اللاعبون الجدد شاشة الترحيب مباشرة."
          checked={config.features.welcomeGateEnabled}
          onChange={(v) => updateFeature("welcomeGateEnabled", v)}
        />
      </section>

      {/* 3. الإعدادات الافتراضية للاعبين الجدد */}
      <section className="adm-card">
        <h2 className="adm-card-title">الإعدادات الافتراضية للاعبين الجدد</h2>
        <p className="adm-hint">
          الخيارات الـ14 المخفية عن اللاعبين العاديين (أسلوب الخصوم، الخط، تقوّس ورموز الورق، تكديس أوراق الخصوم،
          موضع وخفض الموسيقى، اهتزاز العقد، مؤشر القوة، بطاقات الخصوم، إشعار اللطشة، وتموضع فقاعات الدردشة) تُفرض حيًا
          فور الحفظ على جميع اللاعبين العاديين، بينما تبقى بقية الخيارات افتراضيات لأول فتح فقط.
        </p>

        <ChipGroup
          label="هدف المباراة الافتراضي"
          options={TARGET_SCORES.map((s) => ({ value: s, label: `${s}` }))}
          value={config.defaults.targetScore}
          onChange={(v) => updateDefault("targetScore", v)}
        />
        <ChipGroup
          label="مؤقت الدور الافتراضي (ثانية)"
          options={TURN_TIMERS.map((s) => ({ value: s, label: s === 0 ? "بلا مؤقت" : `${s} ث` }))}
          value={config.defaults.turnTimerSeconds}
          onChange={(v) => updateDefault("turnTimerSeconds", v)}
        />
        <ChipGroup
          label="مستوى الذكاء الاصطناعي الافتراضي"
          options={AI_LEVELS.map((l) => ({ value: l, label: l }))}
          value={config.defaults.aiLevel}
          onChange={(v) => updateDefault("aiLevel", v)}
        />
        <ChipGroup
          label="أسلوب الذكاء الاصطناعي الافتراضي"
          options={AI_STYLES.map((s) => ({ value: s, label: s }))}
          value={config.defaults.aiStyle}
          onChange={(v) => updateDefault("aiStyle", v)}
        />
        <div className="adm-theme-link-row">
          <div className="adm-theme-link-info">
            <span className="adm-sub-label">هوية التطبيق الافتراضية</span>
            <div className="adm-theme-link-value">
              <span>{APP_THEME_LABELS[config.defaults.appTheme]}</span>
              <span className="adm-badge adm-badge-gold">
                {!config.ui.appThemePolicy.allowPlayerSwitch
                  ? "مفروضة على جميع اللاعبين"
                  : "يسمح للاعبين بالتبديل"}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            onClick={onOpenUiBranding}
          >
            تعديل من تبويب «الواجهات»
          </button>
        </div>
        <ChipGroup
          label="حزمة الثيم الافتراضية"
          options={THEME_PACKS}
          value={config.defaults.themePack}
          onChange={(v) =>
            onChangeConfig((current) => {
              const recommended = RECOMMENDED_TABLE_PACK_BY_THEME[current.defaults.appTheme];
              return {
                ...current,
                defaults: {
                  ...current.defaults,
                  themePack: v,
                  ...(v !== recommended ? { unifyTablePackAcrossThemes: true } : null),
                },
              };
            })
          }
        />
        <ToggleSwitch
          label="تطبيق الطاولة المختارة على جميع الثيمات"
          description="عند التفعيل، تبقى الطاولة المختارة افتراضية عبر الزمرّد والكحلي وإشراقة بدل تبديلها تلقائيًا مع هوية التطبيق، مع بقاء حرية التغيير للاعب."
          checked={config.defaults.unifyTablePackAcrossThemes}
          onChange={(v) => updateDefault("unifyTablePackAcrossThemes", v)}
        />
        <p className="adm-hint">
          تتحكم بشكل طاولة اللعب والأوراق داخل المباراة فقط (لتغيير لون التطبيق كاملًا استخدم تبويب «الواجهات»).
          {!config.defaults.unifyTablePackAcrossThemes && config.defaults.appTheme === "sapphire" && config.defaults.themePack === "classic"
            ? " نصيحة: اختر «منتصف الليل» لتتناسق طاولة اللعب مع الكحلي الملكي."
            : !config.defaults.unifyTablePackAcrossThemes && config.defaults.appTheme === "ishraqa" && config.defaults.themePack !== "ishraqa"
              ? " نصيحة: اختر «إشراقة المشمسة» لتتناسق طاولة اللعب مع هوية إشراقة."
              : ""}
        </p>
        <ChipGroup
          label="ظهر الورق الافتراضي"
          options={CARD_BACK_OVERRIDES}
          value={config.defaults.cardBackOverride}
          onChange={(v) => updateDefault("cardBackOverride", v)}
        />
        <p className="adm-hint">
          اختيار ظهر محدد (مثل «بلاط إشراقة») يُطبَّق افتراضيًا على جميع الثيمات للاعبين الجدد، بينما «حسب الطاولة» يتبع ظهر الطاولة الفعّالة.
        </p>
        <ChipGroup
          label="لون وجه الورق الافتراضي"
          options={CARD_FACE_COLORS}
          value={config.defaults.cardFaceColor}
          onChange={(v) => updateDefault("cardFaceColor", v)}
        />
        <ChipGroup
          label="نمط وجه الورق الافتراضي"
          options={CARD_FACE_STYLES}
          value={config.defaults.cardFaceStyle}
          onChange={(v) => updateDefault("cardFaceStyle", v)}
        />
        <ChipGroup
          label="سرعة الحركات الافتراضية"
          options={ANIMATION_SPEEDS.map((s) => ({ value: s, label: s }))}
          value={config.defaults.animationSpeed}
          onChange={(v) => updateDefault("animationSpeed", v)}
        />

        <ToggleSwitch
          label="تقليل الحركة"
          description="يقلل المؤثرات الحركية داخل اللعبة للاعبين الجدد."
          checked={config.defaults.reduceMotion}
          onChange={(v) => updateDefault("reduceMotion", v)}
        />
        <ToggleSwitch
          label="تشغيل الموسيقى"
          description="موسيقى الخلفية مفعّلة افتراضيًا للاعبين الجدد."
          checked={config.defaults.musicEnabled}
          onChange={(v) => updateDefault("musicEnabled", v)}
        />

        <ChipGroup
          label="المقطوعة الموسيقية الافتراضية"
          options={enabledTrackOptions}
          value={config.defaults.musicTrack}
          onChange={(v) => updateDefault("musicTrack", v)}
        />

        <div className="adm-field">
          <span className="adm-sub-label">مستوى صوت الموسيقى الافتراضي</span>
          <div className="adm-volume-row">
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              aria-label="خفض مستوى الصوت"
              onClick={() => updateDefault("musicVolume", Math.max(0, config.defaults.musicVolume - 5))}
            >
              −
            </button>
            <span className="adm-volume-value">{config.defaults.musicVolume}%</span>
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              aria-label="رفع مستوى الصوت"
              onClick={() => updateDefault("musicVolume", Math.min(100, config.defaults.musicVolume + 5))}
            >
              +
            </button>
          </div>
        </div>

        <ChipGroup
          label="موضع تشغيل الموسيقى الافتراضي"
          options={MUSIC_PLACEMENTS}
          value={config.defaults.musicPlacement}
          onChange={(v) => updateDefault("musicPlacement", v)}
        />
        <ToggleSwitch
          label="خفض الموسيقى الذكي افتراضيًا"
          description="يخفض الموسيقى تلقائيًا أثناء اللعب والمؤثرات الكبرى للاعبين الجدد."
          checked={config.defaults.musicAutoDuck}
          onChange={(v) => updateDefault("musicAutoDuck", v)}
        />
        <ToggleSwitch
          label="تفعيل المؤثرات الصوتية افتراضيًا"
          description="أصوات توزيع الورق ولعبه وحسم اللطشة للاعبين الجدد."
          checked={config.defaults.soundEnabled}
          onChange={(v) => updateDefault("soundEnabled", v)}
        />
        <ChipGroup
          label="شدة المؤثرات الصوتية الافتراضية"
          options={SOUND_PROFILES.map((p) => ({ value: p, label: p }))}
          value={config.defaults.soundProfile}
          onChange={(v) => updateDefault("soundProfile", v)}
        />
        <ToggleSwitch
          label="أجواء المجلس الخلفية افتراضيًا"
          description="صوت المجلس الهادئ عند إيقاف الموسيقى للاعبين الجدد."
          checked={config.defaults.ambientAudioEnabled}
          onChange={(v) => updateDefault("ambientAudioEnabled", v)}
        />
        <div className="adm-audio-studio">
          <span className="adm-sub-label">معاينة سريعة لإعدادات الصوت الافتراضية</span>
          <div className="adm-actions-wrap">
            <button
              type="button"
              className={`adm-btn adm-btn-sm ${previewMusicPlaying ? "adm-btn-playing" : "adm-btn-secondary"}`}
              onClick={toggleDefaultMusicPreview}
            >
              {previewMusicPlaying ? "إيقاف الموسيقى" : "معاينة الموسيقى الافتراضية"}
            </button>
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              onClick={playDefaultCardSfxPreview}
            >
              تجربة مؤثر صوتي
            </button>
            <button
              type="button"
              className={`adm-btn adm-btn-sm ${previewAmbiencePlaying ? "adm-btn-playing" : "adm-btn-secondary"}`}
              onClick={toggleDefaultAmbiencePreview}
            >
              {previewAmbiencePlaying ? "إيقاف الأجواء" : "معاينة أجواء المجلس"}
            </button>
          </div>
          <p className="adm-hint">
            المقطوعة: {defaultMusicState.resolvedTrack?.title ?? "—"} · الموسيقى الفعلية:{" "}
            {defaultMusicState.muteReason
              ? `مكتومة (${defaultMusicState.muteReason})`
              : formatVolumePercent(defaultMusicState.volume)}{" "}
            · شدة المؤثر:{" "}
            {defaultCardSfxState.muteReason
              ? "مكتوم"
              : formatVolumePercent(defaultCardSfxState.volume)}
          </p>
          {previewAudioMessage ? (
            <p className="adm-hint" style={{ color: "var(--gold-pale)" }}>
              {previewAudioMessage}
            </p>
          ) : null}
        </div>
        <ToggleSwitch
          label="تفعيل الاهتزازات افتراضيًا"
          description="اهتزازات اللمس العامة على الأجهزة الداعمة."
          checked={config.defaults.hapticsEnabled}
          onChange={(v) => updateDefault("hapticsEnabled", v)}
        />
        <ToggleSwitch
          label="اهتزاز حسم العقد افتراضيًا"
          description="اهتزاز مستقل عند نجاح أو كسر العقد."
          checked={config.defaults.contractHapticsEnabled}
          onChange={(v) => updateDefault("contractHapticsEnabled", v)}
        />
        <ChipGroup
          label="شدة اهتزاز العقد الافتراضية"
          options={SOUND_PROFILES.map((s) => ({ value: s, label: s }))}
          value={config.defaults.contractHapticsStrength}
          onChange={(v) => updateDefault("contractHapticsStrength", v)}
        />
        <ChipGroup
          label="حزمة الخطوط الافتراضية"
          options={FONT_THEMES_OPTS}
          value={config.defaults.fontTheme}
          onChange={(v) => updateDefault("fontTheme", v)}
        />
        <ChipGroup
          label="حجم الرمز الصغير (الزاوية) الافتراضي"
          options={CARD_SYMBOL_SIZES}
          value={config.defaults.cardPipSize}
          onChange={(v) => updateDefault("cardPipSize", v)}
        />
        <ChipGroup
          label="حجم الشعار الأوسط للبطاقة الافتراضي"
          options={CARD_SYMBOL_SIZES}
          value={config.defaults.cardEmblemSize}
          onChange={(v) => updateDefault("cardEmblemSize", v)}
        />
        <ChipGroup
          label="انحناء مروحة الأوراق الافتراضي"
          options={CARD_FAN_CURVES}
          value={config.defaults.cardFanCurve}
          onChange={(v) => updateDefault("cardFanCurve", v)}
        />
        <ChipGroup
          label="حجم نص الطاولة الافتراضي"
          options={TABLE_TEXT_SIZES}
          value={config.defaults.tableTextSize}
          onChange={(v) => updateDefault("tableTextSize", v)}
        />
        <ChipGroup
          label="كثافة عرض أوراق الخصوم الافتراضية"
          options={OPPONENT_CARD_DENSITIES}
          value={config.defaults.opponentCardDensity}
          onChange={(v) => updateDefault("opponentCardDensity", v)}
        />
        <ToggleSwitch
          label="إظهار مؤشر قوة اليد افتراضيًا"
          description="يعرض تلميح قوة اليد أثناء المزايدة للاعبين الجدد."
          checked={config.defaults.showStrengthIndicator}
          onChange={(v) => updateDefault("showStrengthIndicator", v)}
        />
        <ToggleSwitch
          label="إظهار بطاقات ملفات الخصوم افتراضيًا"
          description="يعرض اسم وشخصية كل خصم على الطاولة."
          checked={config.defaults.showOpponentProfileCards}
          onChange={(v) => updateDefault("showOpponentProfileCards", v)}
        />
        <ToggleSwitch
          label="إشعار انتقال اللطشة التلقائي افتراضيًا"
          description="يعرض تنبيه الانتقال التلقائي بعد حسم اللمّة."
          checked={config.defaults.showTrickAdvanceNotice}
          onChange={(v) => updateDefault("showTrickAdvanceNotice", v)}
        />
        <ChipGroup
          label="كثافة حوار الشخصيات الافتراضية"
          options={CHAT_DENSITIES.map((d) => ({ value: d, label: d }))}
          value={config.defaults.chatDensity}
          onChange={(v) => updateDefault("chatDensity", v)}
        />
        <ToggleSwitch
          label="تموضع فقاعات الدردشة الديناميكي"
          description="يغيّر مكان ظهور فقاعات الدردشة حول اللاعبين للاعبين الجدد."
          checked={config.defaults.dynamicBubblePlacement}
          onChange={(v) => updateDefault("dynamicBubblePlacement", v)}
        />
      </section>

      {/* 4. مضاعف الخبرة والفعاليات */}
      <section className="adm-card">
        <h2 className="adm-card-title">مضاعف الخبرة والفعاليات</h2>
        <ChipGroup
          label="مضاعف الخبرة"
          options={XP_MULTIPLIERS}
          value={config.events.xpMultiplier}
          onChange={(v) => updateEvents("xpMultiplier", v)}
        />
        <label className="adm-field">
          <span className="adm-sub-label">عنوان الفعالية</span>
          <input
            className="adm-input"
            maxLength={80}
            placeholder="مثال: سهرة الجمعة"
            value={config.events.label}
            onChange={(e) => updateEvents("label", e.target.value)}
          />
        </label>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">بدء الفعالية (ISO، اختياري)</span>
            <input
              className="adm-input adm-ltr"
              placeholder="2026-12-25T18:00:00Z"
              value={config.events.startsAt ?? ""}
              onChange={(e) => updateEvents("startsAt", e.target.value.trim() === "" ? null : e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">انتهاء الفعالية (ISO، اختياري)</span>
            <input
              className="adm-input adm-ltr"
              placeholder="2026-12-28T23:59:59Z"
              value={config.events.endsAt ?? ""}
              onChange={(e) => updateEvents("endsAt", e.target.value.trim() === "" ? null : e.target.value)}
            />
          </label>
        </div>
        <div className="adm-actions-wrap">
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            disabled={busy}
            onClick={() => applyEventQuickRange("day")}
          >
            24 ساعة
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            disabled={busy}
            onClick={() => applyEventQuickRange("weekend")}
          >
            نهاية الأسبوع
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            disabled={busy}
            onClick={() => {
              updateEvents("startsAt", null);
              updateEvents("endsAt", null);
            }}
          >
            مسح التواريخ
          </button>
        </div>
        {eventPreview.active ? (
          <div className="adm-banner adm-banner-notice">
            <span>
              الفعالية نشطة الآن: مضاعف خبرة ×{eventPreview.multiplier}
              {eventPreview.label ? ` — ${eventPreview.label}` : ""}
            </span>
          </div>
        ) : null}
      </section>

      {/* 5. مواسم لوحة المتصدرين */}
      <section className="adm-card">
        <h2 className="adm-card-title">مواسم لوحة المتصدرين</h2>
        <p className="adm-hint">
          {currentSeason
            ? `الموسم الحالي: ${currentSeason.name} · بدأ ${formatDate(currentSeason.startedAt)}`
            : "لا يوجد موسم مفتوح حاليًا."}
        </p>
        <div className="adm-input-row">
          <input
            className="adm-input"
            maxLength={80}
            placeholder="اسم الموسم الجديد، مثال: موسم رمضان"
            value={seasonName}
            onChange={(e) => setSeasonName(e.target.value)}
          />
          <button
            type="button"
            className="adm-btn adm-btn-primary adm-btn-sm"
            disabled={busy || seasonName.trim().length === 0}
            onClick={() => setSeasonConfirmOpen(true)}
          >
            بدء موسم جديد
          </button>
        </div>
        {seasons.length === 0 ? (
          <p className="adm-empty">لا توجد مواسم مسجّلة بعد.</p>
        ) : (
          <div className="adm-stack">
            {seasons.map((season) => (
              <div key={season.id} className="adm-item-box">
                <div className="adm-row-between">
                  <span className="adm-audit-title">{season.name}</span>
                  <span className={`adm-badge ${season.endedAt ? "adm-badge-neutral" : "adm-badge-active"}`}>
                    {season.endedAt ? `أُغلق ${formatDate(season.endedAt)}` : "مفتوح"}
                  </span>
                </div>
                <p className="adm-hint">
                  بدأ {formatDate(season.startedAt)} · أرشيف أعلى {season.topSnapshot.length} متصدرًا
                </p>
                {season.topSnapshot.length > 0 ? (
                  <div className="adm-audit-details">
                    {season.topSnapshot
                      .slice(0, 3)
                      .map((entry) => `${entry.rank}. ${entry.displayName}`)
                      .join(" · ")}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 6. حدود الغرف */}
      <section className="adm-card">
        <h2 className="adm-card-title">حدود الغرف</h2>
        <p className="adm-hint">
          الحد الأقصى لإجمالي الغرف النشطة (WS + LAN + RTC) — عند بلوغه ترفض بوابتا إنشاء الغرف الطلبات الجديدة برسالة «حاول بعد قليل».
        </p>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">الحد الأقصى للغرف النشطة (1–1000)</span>
            <input
              className="adm-input adm-ltr"
              inputMode="numeric"
              maxLength={4}
              placeholder="1000"
              value={maxRoomsDraft}
              onChange={(e) => onChangeMaxRoomsDraft(e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">عمر رمز الدعوة القصير بالدقائق (5–180)</span>
            <input
              className="adm-input adm-ltr"
              inputMode="numeric"
              maxLength={3}
              placeholder="30"
              value={shortCodeTtlDraft}
              onChange={(e) => onChangeShortCodeTtlDraft(e.target.value)}
            />
          </label>
        </div>
        <p className="adm-hint">يُطبَّق عمر الرمز الجديد فورًا على كل غرفة جديدة تُنشأ.</p>
      </section>

      {/* 7. إشراف دردشة الأصدقاء */}
      <section className="adm-card">
        <h2 className="adm-card-title">إشراف دردشة الأصدقاء</h2>
        <p className="adm-hint">
          كلمات محظورة تُرفض رسائل الأصدقاء التي تحويها — مع مراعاة التشكيل والتطويل وتبديل أ/إ/آ وة/ه وى/ي. المرسِل يبقى في الغرفة.
        </p>
        <label className="adm-field">
          <span className="adm-sub-label">
            الكلمات المحظورة ({parseBlockedWordsDraft(blockedWordsDraft).length} / 200)
          </span>
          <textarea
            className="adm-textarea"
            rows={4}
            placeholder="كلمة في كل سطر أو مفصولة بفاصلة"
            value={blockedWordsDraft}
            onChange={(e) => onChangeBlockedWordsDraft(e.target.value)}
          />
        </label>
        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">أدنى فاصل بين رسالتين بالمللي ثانية (500–15000)</span>
            <input
              className="adm-input adm-ltr"
              inputMode="numeric"
              maxLength={5}
              placeholder="1500"
              value={chatMinIntervalDraft}
              onChange={(e) => onChangeChatMinIntervalDraft(e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">أقصى رسائل في النافذة (1–20)</span>
            <input
              className="adm-input adm-ltr"
              inputMode="numeric"
              maxLength={2}
              placeholder="5"
              value={chatMaxWindowDraft}
              onChange={(e) => onChangeChatMaxWindowDraft(e.target.value)}
            />
          </label>
        </div>
      </section>

      <section className="adm-card">
        <div className="adm-row-between">
          <span className="adm-hint">
            النسخة v{configVersion} · آخر تحديث: {formatDate(configUpdatedAt)}
          </span>
          <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={onSave}>
            {busy ? "جارٍ الحفظ…" : "حفظ إعدادات اللعبة"}
          </button>
        </div>
      </section>

      <Modal
        open={seasonConfirmOpen}
        title={`بدء موسم جديد: ${seasonName.trim()}`}
        onClose={() => setSeasonConfirmOpen(false)}
      >
        <p className="adm-hint">
          سيتم أرشفة أعلى 25 متصدرًا حاليًا في هذا الموسم وإغلاق الموسم الحالي إن وُجد. لن يُحذف تقدّم أي لاعب ولا أوسمته ولا إطاراته.
        </p>
        <div className="adm-modal-footer">
          <button
            type="button"
            className="adm-btn adm-btn-secondary"
            onClick={() => setSeasonConfirmOpen(false)}
          >
            تراجع
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={busy}
            onClick={() => {
              const name = seasonName.trim();
              setSeasonConfirmOpen(false);
              if (!name) return;
              setSeasonName("");
              void onStartSeason(name);
            }}
          >
            تأكيد بدء الموسم
          </button>
        </div>
      </Modal>
    </div>
  );
}

function ChipGroup<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="adm-field">
      <span className="adm-sub-label">{label}</span>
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

export default GameConfigTab;
