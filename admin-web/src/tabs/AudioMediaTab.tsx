import { useEffect, useRef, useState } from "react";

import {
  SFX_CUE_IDS,
  SFX_CUE_LABELS,
  isSafeHttpsUrl,
  type GameAdminConfig,
  type PublicMusicTrack,
  type SfxCueId,
} from "../../../shared/game-admin-config";
import { ToggleSwitch } from "../components/ToggleSwitch";
import {
  formatBytesArabic,
  pickLocalMediaFile,
  resolveMediaPreviewUrl,
  uploadAdminMedia,
  type AdminMediaCategory,
} from "../lib/media-client";
import type { AdminMediaAssetItem } from "../lib/trpc";

export interface AudioMediaTabProps {
  audio: GameAdminConfig["audio"];
  musicTracks: PublicMusicTrack[];
  mediaAssets: AdminMediaAssetItem[];
  mediaTotalBytes: number;
  busy: boolean;
  onChangeAudio: (updater: (current: GameAdminConfig["audio"]) => GameAdminConfig["audio"]) => void;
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

const STAGE_TAGS: { value: PublicMusicTrack["stageTag"]; label: string }[] = [
  { value: "any", label: "كل المراحل" },
  { value: "home", label: "الشاشة الأولى" },
  { value: "match", label: "أثناء اللعب" },
  { value: "tension", label: "اللحظات الحاسمة" },
];

const SFX_VOLUME_SCALES = [0.5, 0.8, 1, 1.2, 1.5] as const;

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
  musicTracks,
  mediaAssets,
  mediaTotalBytes,
  busy,
  onChangeAudio,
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
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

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
    return () => {
      if (previewAudioRef.current) {
        try {
          previewAudioRef.current.pause();
        } catch {
          // ignore
        }
        previewAudioRef.current = null;
      }
    };
  }, []);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      try {
        previewAudioRef.current.pause();
      } catch {
        // ignore
      }
      previewAudioRef.current = null;
    }
    setPreviewKey(null);
  };

  const togglePreview = (key: string, rawUrl: string | null | undefined) => {
    if (previewKey === key) {
      stopPreview();
      return;
    }
    const resolved = resolveMediaPreviewUrl(rawUrl);
    if (!resolved) {
      onError("لا يوجد ملف صوتي أو رابط صالح للمعاينة.");
      return;
    }
    if (typeof Audio === "undefined") {
      onError("المعاينة الصوتية غير متاحة في هذا المتصفح.");
      return;
    }
    stopPreview();
    try {
      const player = new Audio(resolved);
      player.volume = 0.65;
      player.onended = () => setPreviewKey(null);
      player.onerror = () => {
        setPreviewKey(null);
        onError("تعذر تشغيل المعاينة الصوتية لهذا الملف.");
      };
      previewAudioRef.current = player;
      setPreviewKey(key);
      void player.play().catch(() => {
        setPreviewKey(null);
        onError("المتصفح منع تشغيل المعاينة الصوتية — حاول الضغط مجددًا.");
      });
    } catch {
      setPreviewKey(null);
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
      customUrl: string | null;
      mediaAssetId: string | null;
    }>,
  ) => {
    onChangeAudio((current) => {
      const existing = current.sfxOverrides[cueId] ?? {
        enabled: true,
        volumeScale: 1,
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

  return (
    <div className="adm-stack">
      {/* 1. التحكم العام بالموسيقى وتوجيه المراحل */}
      <section className="adm-card">
        <h2 className="adm-card-title">التحكم العام بالموسيقى وتوجيه المراحل</h2>
        <ToggleSwitch
          label="كتم الموسيقى لجميع اللاعبين فورًا"
          description="يُوقف موسيقى الخلفية مركزيًا دون حذف تفضيلات اللاعبين."
          checked={audio.musicGlobalMute}
          onChange={(musicGlobalMute) => onChangeAudio((current) => ({ ...current, musicGlobalMute }))}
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

      {/* 2. مكتبة المقطوعات الموسيقية */}
      <section className="adm-card">
        <h2 className="adm-card-title">مكتبة المقطوعات الموسيقية ({musicTracks.length})</h2>
        <p className="adm-hint">
          المقطوعات المدمجة قابلة لإعادة التسمية والتعطيل والترتيب دون حذف. المقطوعات المضافة أو المرفوعة قابلة للحذف الكامل.
        </p>

        <div className="adm-stack">
          {musicTracks.map((track, idx) => {
            const isEditing = editingTrackId === track.id;
            const previewing = previewKey === `track:${track.id}`;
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
                    {track.audioUrl ? (
                      <button
                        type="button"
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        onClick={() => togglePreview(`track:${track.id}`, track.audioUrl)}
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

      {/* 3. المؤثرات الصوتية (17 مؤثرًا) */}
      <section className="adm-card">
        <h2 className="adm-card-title">استوديو المؤثرات الصوتية ({SFX_CUE_IDS.length})</h2>
        <ToggleSwitch
          label="تفعيل المؤثرات الصوتية عالميًا"
          description="عند الإيقاف تُكتم كل مؤثرات اللعب مؤقتًا لجميع اللاعبين."
          checked={audio.sfxGlobalEnabled}
          onChange={(sfxGlobalEnabled) => onChangeAudio((current) => ({ ...current, sfxGlobalEnabled }))}
        />

        <div className="adm-stack">
          {SFX_CUE_IDS.map((cueId) => {
            const override = audio.sfxOverrides[cueId] ?? {
              enabled: true,
              volumeScale: 1,
              customUrl: null,
              mediaAssetId: null,
            };
            const previewing = previewKey === `sfx:${cueId}`;
            return (
              <div key={cueId} className="adm-item-box">
                <div className="adm-row-between">
                  <div>
                    <strong>{SFX_CUE_LABELS[cueId]}</strong>
                    <p className="adm-hint">
                      {override.customUrl ? "ملف مخصّص" : "الصوت المدمج"} · معامل الشدة {override.volumeScale}×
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
                <div className="adm-chip-row">
                  {SFX_VOLUME_SCALES.map((scale) => (
                    <button
                      key={scale}
                      type="button"
                      className={`adm-chip${Math.abs(override.volumeScale - scale) < 0.01 ? " adm-chip-active" : ""}`}
                      onClick={() => updateSfxCue(cueId, { volumeScale: scale })}
                    >
                      {scale}×
                    </button>
                  ))}
                </div>
                <div className="adm-actions-wrap">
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
                    <>
                      <button
                        type="button"
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        onClick={() => togglePreview(`sfx:${cueId}`, override.customUrl)}
                      >
                        {previewing ? "إيقاف" : "معاينة"}
                      </button>
                      <button
                        type="button"
                        className="adm-btn adm-btn-danger adm-btn-sm"
                        disabled={actionDisabled}
                        onClick={() => updateSfxCue(cueId, { customUrl: null, mediaAssetId: null })}
                      >
                        استعادة المدمج
                      </button>
                    </>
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
      <section className="adm-card">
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
              const previewing = previewKey === `asset:${asset.id}`;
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
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        onClick={() => togglePreview(`asset:${asset.id}`, asset.url)}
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
