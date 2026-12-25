import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";

import { adminSharedStyles as s } from "@/components/admin/admin-styles";
import { arabicRow } from "@/lib/rtl-style";
import {
  formatBytesArabic,
  pickLocalMediaFile,
  resolveMediaPreviewUrl,
  uploadAdminMedia,
  type AdminMediaCategory,
} from "@/lib/admin-media-client";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import {
  SFX_CUE_IDS,
  SFX_CUE_LABELS,
  isSafeHttpsUrl,
  type GameAdminConfig,
  type PublicMusicTrack,
  type SfxCueId,
} from "@/shared/game-admin-config";

export interface AdminMediaAssetItem {
  id: string;
  category: AdminMediaCategory;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: number;
  createdAt: Date | string;
  url: string;
}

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
  const previewAudioRef = useRef<any>(null);

  // مسودة إضافة مقطوعة موسيقية جديدة
  const [newSourceType, setNewSourceType] = useState<"uploaded" | "url">("uploaded");
  const [newTitle, setNewTitle] = useState("");
  const [newMaqam, setNewMaqam] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");
  const [newExternalUrl, setNewExternalUrl] = useState("");
  const [newMediaAssetId, setNewMediaAssetId] = useState<string | null>(null);
  const [newUnlockLevel, setNewUnlockLevel] = useState("1");
  const [newStageTag, setNewStageTag] = useState<PublicMusicTrack["stageTag"]>("any");
  const [newIsDefault, setNewIsDefault] = useState(false);

  // تعديل مقطوعة حالية
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editMaqam, setEditMaqam] = useState("");
  const [editSubtitle, setEditSubtitle] = useState("");
  const [editUnlockLevel, setEditUnlockLevel] = useState("1");
  const [editStageTag, setEditStageTag] = useState<PublicMusicTrack["stageTag"]>("any");

  // فلتر مكتبة الوسائط
  const [mediaFilter, setMediaFilter] = useState<"all" | AdminMediaCategory>("all");

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        try {
          previewAudioRef.current.pause();
        } catch {
          // تجاهل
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
        // تجاهل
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
    if (Platform.OS !== "web" || typeof Audio === "undefined") {
      onNotify("معاينة الصوت متاحة مباشرة من لوحة الويب.");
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
    if (Platform.OS !== "web") {
      onError("رفع الملفات متاح من لوحة التحكم عبر الويب — يمكنك هنا لصق رابط HTTPS آمن.");
      return;
    }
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
          [cueId]: {
            ...existing,
            ...patch,
          },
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
    <View style={s.tabWrap}>
      {/* القسم 1: التحكم العام بالموسيقى وتوجيه المراحل */}
      <View style={s.card}>
        <Text style={s.cardTitle}>التحكم العام بالموسيقى وتوجيه المراحل</Text>
        <View style={s.toggleRow}>
          <Switch
            value={audio.musicGlobalMute}
            onValueChange={(musicGlobalMute) =>
              onChangeAudio((current) => ({ ...current, musicGlobalMute }))
            }
            trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.gold }}
            thumbColor={APP_COLORS.cream}
          />
          <View style={s.toggleCopy}>
            <Text style={s.toggleLabel}>كتم الموسيقى لجميع اللاعبين فورًا</Text>
            <Text style={s.toggleDesc}>يُوقف موسيقى الخلفية مركزيًا دون حذف تفضيلات اللاعبين.</Text>
          </View>
        </View>

        <Text style={s.subLabel}>سقف مستوى الموسيقى الأقصى</Text>
        <View style={s.row}>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={actionDisabled}
            onPress={() =>
              onChangeAudio((current) => ({
                ...current,
                musicMaxVolumeCap: Math.max(0, current.musicMaxVolumeCap - 5),
              }))
            }
            style={s.secondaryBtn}
          >
            <Text style={s.secondaryBtnText}>−</Text>
          </TouchableOpacity>
          <Text style={localStyles.capValue}>{audio.musicMaxVolumeCap}%</Text>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={actionDisabled}
            onPress={() =>
              onChangeAudio((current) => ({
                ...current,
                musicMaxVolumeCap: Math.min(100, current.musicMaxVolumeCap + 5),
              }))
            }
            style={s.secondaryBtn}
          >
            <Text style={s.secondaryBtnText}>+</Text>
          </TouchableOpacity>
        </View>

        <Text style={s.subLabel}>شدة الخفض التلقائي أثناء اللعب والمؤثرات</Text>
        <View style={s.row}>
          {DUCK_INTENSITIES.map((opt) => {
            const active = audio.musicAutoDuckIntensity === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                accessibilityRole="button"
                onPress={() =>
                  onChangeAudio((current) => ({ ...current, musicAutoDuckIntensity: opt.value }))
                }
                style={[s.chip, active && s.chipActive]}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{opt.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={s.toggleRow}>
          <Switch
            value={audio.stageMusicRouting.enabled}
            onValueChange={(enabled) =>
              onChangeAudio((current) => ({
                ...current,
                stageMusicRouting: { ...current.stageMusicRouting, enabled },
              }))
            }
            trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.gold }}
            thumbColor={APP_COLORS.cream}
          />
          <View style={s.toggleCopy}>
            <Text style={s.toggleLabel}>توجيه المقطوعات حسب مرحلة اللعب</Text>
            <Text style={s.toggleDesc}>يفرض مقطوعة مخصصة للشاشة الأولى أو اللعب أو اللحظات الحاسمة.</Text>
          </View>
        </View>

        {audio.stageMusicRouting.enabled ? (
          <View style={s.itemBox}>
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
          </View>
        ) : null}

        <TouchableOpacity
          accessibilityRole="button"
          disabled={actionDisabled}
          onPress={onSaveConfig}
          style={[s.primaryBtn, actionDisabled && s.disabled]}
        >
          <Text style={s.primaryBtnText}>{busy ? "جارٍ الحفظ…" : "حفظ إعدادات الصوت"}</Text>
        </TouchableOpacity>
      </View>

      {/* القسم 2: مكتبة المقطوعات الموسيقية الهجينة */}
      <View style={s.card}>
        <Text style={s.cardTitle}>مكتبة المقطوعات الموسيقية ({musicTracks.length})</Text>
        <Text style={s.hint}>
          المقطوعات المدمجة قابلة لإعادة التسمية والتعطيل والترتيب دون حذف. المقطوعات المضافة أو المرفوعة قابلة للحذف الكامل.
        </Text>

        {musicTracks.map((track, idx) => {
          const isEditing = editingTrackId === track.id;
          const previewing = previewKey === `track:${track.id}`;
          return (
            <View key={track.id} style={s.itemBox}>
              <View style={localStyles.trackHeader}>
                <Switch
                  value={track.enabled}
                  disabled={actionDisabled}
                  onValueChange={(enabled) => void onUpdateMusicTrack({ id: track.id, enabled })}
                  trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.gold }}
                  thumbColor={APP_COLORS.cream}
                />
                <View style={localStyles.trackInfo}>
                  <Text style={s.toggleLabel}>{track.title}</Text>
                  <Text style={s.hint}>
                    {track.maqam}{track.subtitle ? ` · ${track.subtitle}` : ""}
                  </Text>
                  <View style={s.row}>
                    <View style={localStyles.badge}>
                      <Text style={localStyles.badgeText}>{SOURCE_LABELS[track.sourceType]}</Text>
                    </View>
                    {track.isDefault ? (
                      <View style={[localStyles.badge, localStyles.badgeGold]}>
                        <Text style={[localStyles.badgeText, localStyles.badgeTextGold]}>افتراضية</Text>
                      </View>
                    ) : null}
                    {!track.enabled ? (
                      <View style={[localStyles.badge, localStyles.badgeDanger]}>
                        <Text style={[localStyles.badgeText, localStyles.badgeTextDanger]}>معطّلة</Text>
                      </View>
                    ) : null}
                    <Text style={s.hint}>مستوى الفتح: {track.unlockLevel}</Text>
                  </View>
                </View>
              </View>

              {isEditing ? (
                <View style={localStyles.editStack}>
                  <TextInput
                    value={editTitle}
                    onChangeText={setEditTitle}
                    maxLength={80}
                    placeholder="عنوان المقطوعة"
                    placeholderTextColor="rgba(180,214,199,0.5)"
                    style={s.input}
                  />
                  <TextInput
                    value={editMaqam}
                    onChangeText={setEditMaqam}
                    maxLength={80}
                    placeholder="المقام / التصنيف"
                    placeholderTextColor="rgba(180,214,199,0.5)"
                    style={s.input}
                  />
                  <TextInput
                    value={editSubtitle}
                    onChangeText={setEditSubtitle}
                    maxLength={160}
                    placeholder="وصف مختصر"
                    placeholderTextColor="rgba(180,214,199,0.5)"
                    style={s.input}
                  />
                  <Text style={s.subLabel}>مستوى الفتح (1–100)</Text>
                  <TextInput
                    value={editUnlockLevel}
                    onChangeText={setEditUnlockLevel}
                    keyboardType="number-pad"
                    maxLength={3}
                    style={[s.input, s.ltrInput]}
                  />
                  <Text style={s.subLabel}>المرحلة الموصى بها</Text>
                  <View style={s.row}>
                    {STAGE_TAGS.map((tag) => (
                      <TouchableOpacity
                        key={tag.value}
                        onPress={() => setEditStageTag(tag.value)}
                        style={[s.chip, editStageTag === tag.value && s.chipActive]}
                      >
                        <Text style={[s.chipText, editStageTag === tag.value && s.chipTextActive]}>
                          {tag.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={s.row}>
                    <TouchableOpacity
                      disabled={actionDisabled}
                      onPress={() => void commitEditTrack(track.id)}
                      style={[s.primaryBtn, localStyles.compactBtn]}
                    >
                      <Text style={s.primaryBtnText}>حفظ</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => setEditingTrackId(null)}
                      style={s.secondaryBtn}
                    >
                      <Text style={s.secondaryBtnText}>إلغاء</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={s.row}>
                  <TouchableOpacity
                    disabled={actionDisabled}
                    onPress={() => beginEditTrack(track)}
                    style={s.secondaryBtn}
                  >
                    <Text style={s.secondaryBtnText}>تعديل</Text>
                  </TouchableOpacity>
                  {track.enabled && !track.isDefault ? (
                    <TouchableOpacity
                      disabled={actionDisabled}
                      onPress={() => void onUpdateMusicTrack({ id: track.id, isDefault: true })}
                      style={s.secondaryBtn}
                    >
                      <Text style={s.secondaryBtnText}>تعيين كافتراضية</Text>
                    </TouchableOpacity>
                  ) : null}
                  {track.audioUrl ? (
                    <TouchableOpacity
                      onPress={() => togglePreview(`track:${track.id}`, track.audioUrl)}
                      style={s.secondaryBtn}
                    >
                      <Text style={s.secondaryBtnText}>{previewing ? "إيقاف" : "معاينة"}</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    disabled={actionDisabled || idx === 0}
                    onPress={() => void moveTrack(idx, -1)}
                    style={[s.chip, idx === 0 && s.disabled]}
                  >
                    <Text style={s.chipText}>↑</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={actionDisabled || idx === musicTracks.length - 1}
                    onPress={() => void moveTrack(idx, 1)}
                    style={[s.chip, idx === musicTracks.length - 1 && s.disabled]}
                  >
                    <Text style={s.chipText}>↓</Text>
                  </TouchableOpacity>
                  {track.sourceType !== "builtin" ? (
                    <TouchableOpacity
                      disabled={actionDisabled}
                      onPress={() => void onDeleteMusicTrack(track.id)}
                      style={s.dangerBtn}
                    >
                      <Text style={s.dangerBtnText}>حذف</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              )}
            </View>
          );
        })}

        <View style={s.itemBox}>
          <Text style={s.subLabel}>إضافة مقطوعة موسيقية جديدة</Text>
          <View style={s.row}>
            <TouchableOpacity
              onPress={() => setNewSourceType("uploaded")}
              style={[s.chip, newSourceType === "uploaded" && s.chipActive]}
            >
              <Text style={[s.chipText, newSourceType === "uploaded" && s.chipTextActive]}>
                رفع ملف صوتي
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setNewSourceType("url")}
              style={[s.chip, newSourceType === "url" && s.chipActive]}
            >
              <Text style={[s.chipText, newSourceType === "url" && s.chipTextActive]}>
                رابط HTTPS خارجي
              </Text>
            </TouchableOpacity>
          </View>

          <TextInput
            value={newTitle}
            onChangeText={setNewTitle}
            maxLength={80}
            placeholder="عنوان المقطوعة (مثال: سهرة أندلسية)"
            placeholderTextColor="rgba(180,214,199,0.5)"
            style={s.input}
          />
          <TextInput
            value={newMaqam}
            onChangeText={setNewMaqam}
            maxLength={80}
            placeholder="المقام / الطابع (مثال: مقام الراست)"
            placeholderTextColor="rgba(180,214,199,0.5)"
            style={s.input}
          />
          <TextInput
            value={newSubtitle}
            onChangeText={setNewSubtitle}
            maxLength={160}
            placeholder="وصف مختصر يظهر للاعب"
            placeholderTextColor="rgba(180,214,199,0.5)"
            style={s.input}
          />

          {newSourceType === "uploaded" ? (
            <View style={localStyles.editStack}>
              <TouchableOpacity
                disabled={actionDisabled}
                onPress={() =>
                  void handleUpload("music", "new-music", (uploaded) => {
                    setNewMediaAssetId(uploaded.id);
                  })
                }
                style={[s.secondaryBtn, actionDisabled && s.disabled]}
              >
                <Text style={s.secondaryBtnText}>
                  {uploadingKey === "new-music"
                    ? "جارٍ الرفع…"
                    : "اختيار ورفع ملف (MP3/M4A/OGG/WAV — حد 10 م.ب)"}
                </Text>
              </TouchableOpacity>
              {uploadedMusicAssets.length > 0 ? (
                <View style={s.row}>
                  {uploadedMusicAssets.map((asset) => {
                    const selected = newMediaAssetId === asset.id;
                    return (
                      <TouchableOpacity
                        key={asset.id}
                        onPress={() => setNewMediaAssetId(asset.id)}
                        style={[s.chip, selected && s.chipActive]}
                      >
                        <Text style={[s.chipText, selected && s.chipTextActive]} numberOfLines={1}>
                          {asset.originalName}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : (
                <Text style={s.hint}>لا توجد ملفات موسيقى مرفوعة بعد.</Text>
              )}
            </View>
          ) : (
            <TextInput
              value={newExternalUrl}
              onChangeText={setNewExternalUrl}
              maxLength={500}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://example.com/audio/track.mp3"
              placeholderTextColor="rgba(180,214,199,0.5)"
              style={[s.input, s.ltrInput]}
            />
          )}

          <Text style={s.subLabel}>مستوى الفتح (1–100)</Text>
          <TextInput
            value={newUnlockLevel}
            onChangeText={setNewUnlockLevel}
            keyboardType="number-pad"
            maxLength={3}
            style={[s.input, s.ltrInput]}
          />

          <Text style={s.subLabel}>المرحلة الموصى بها</Text>
          <View style={s.row}>
            {STAGE_TAGS.map((tag) => (
              <TouchableOpacity
                key={tag.value}
                onPress={() => setNewStageTag(tag.value)}
                style={[s.chip, newStageTag === tag.value && s.chipActive]}
              >
                <Text style={[s.chipText, newStageTag === tag.value && s.chipTextActive]}>
                  {tag.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={s.toggleRow}>
            <Switch
              value={newIsDefault}
              onValueChange={setNewIsDefault}
              trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.gold }}
              thumbColor={APP_COLORS.cream}
            />
            <View style={s.toggleCopy}>
              <Text style={s.toggleLabel}>تعيين كمقطوعة افتراضية بعد الإضافة</Text>
            </View>
          </View>

          <TouchableOpacity
            disabled={actionDisabled}
            onPress={() => void handleAddTrack()}
            style={[s.primaryBtn, actionDisabled && s.disabled]}
          >
            <Text style={s.primaryBtnText}>إضافة المقطوعة للمكتبة</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* القسم 3: المؤثرات الصوتية (17 مؤثرًا) */}
      <View style={s.card}>
        <Text style={s.cardTitle}>استوديو المؤثرات الصوتية ({SFX_CUE_IDS.length})</Text>
        <View style={s.toggleRow}>
          <Switch
            value={audio.sfxGlobalEnabled}
            onValueChange={(sfxGlobalEnabled) =>
              onChangeAudio((current) => ({ ...current, sfxGlobalEnabled }))
            }
            trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.gold }}
            thumbColor={APP_COLORS.cream}
          />
          <View style={s.toggleCopy}>
            <Text style={s.toggleLabel}>تفعيل المؤثرات الصوتية عالميًا</Text>
            <Text style={s.toggleDesc}>عند الإيقاف تُكتم كل مؤثرات اللعب مؤقتًا لجميع اللاعبين.</Text>
          </View>
        </View>

        {SFX_CUE_IDS.map((cueId) => {
          const override = audio.sfxOverrides[cueId] ?? {
            enabled: true,
            volumeScale: 1,
            customUrl: null,
            mediaAssetId: null,
          };
          const previewing = previewKey === `sfx:${cueId}`;
          return (
            <View key={cueId} style={s.itemBox}>
              <View style={localStyles.trackHeader}>
                <Switch
                  value={override.enabled}
                  disabled={actionDisabled}
                  onValueChange={(enabled) => updateSfxCue(cueId, { enabled })}
                  trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.gold }}
                  thumbColor={APP_COLORS.cream}
                />
                <View style={localStyles.trackInfo}>
                  <Text style={s.toggleLabel}>{SFX_CUE_LABELS[cueId]}</Text>
                  <Text style={s.hint}>
                    {override.customUrl ? "ملف مخصّص" : "الصوت المدمج"} · معامل الشدة {override.volumeScale}×
                  </Text>
                </View>
              </View>
              <View style={s.row}>
                {SFX_VOLUME_SCALES.map((scale) => {
                  const active = Math.abs(override.volumeScale - scale) < 0.01;
                  return (
                    <TouchableOpacity
                      key={scale}
                      onPress={() => updateSfxCue(cueId, { volumeScale: scale })}
                      style={[s.chip, active && s.chipActive]}
                    >
                      <Text style={[s.chipText, active && s.chipTextActive]}>{scale}×</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <View style={s.row}>
                <TouchableOpacity
                  disabled={actionDisabled}
                  onPress={() =>
                    void handleUpload("sfx", `sfx:${cueId}`, (uploaded) => {
                      updateSfxCue(cueId, { customUrl: uploaded.url, mediaAssetId: uploaded.id });
                    })
                  }
                  style={s.secondaryBtn}
                >
                  <Text style={s.secondaryBtnText}>
                    {uploadingKey === `sfx:${cueId}` ? "جارٍ الرفع…" : "رفع بديل"}
                  </Text>
                </TouchableOpacity>
                {override.customUrl ? (
                  <>
                    <TouchableOpacity
                      onPress={() => togglePreview(`sfx:${cueId}`, override.customUrl)}
                      style={s.secondaryBtn}
                    >
                      <Text style={s.secondaryBtnText}>{previewing ? "إيقاف" : "معاينة"}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      disabled={actionDisabled}
                      onPress={() => updateSfxCue(cueId, { customUrl: null, mediaAssetId: null })}
                      style={s.dangerBtn}
                    >
                      <Text style={s.dangerBtnText}>استعادة المدمج</Text>
                    </TouchableOpacity>
                  </>
                ) : null}
              </View>
            </View>
          );
        })}

        <TouchableOpacity
          accessibilityRole="button"
          disabled={actionDisabled}
          onPress={onSaveConfig}
          style={[s.primaryBtn, actionDisabled && s.disabled]}
        >
          <Text style={s.primaryBtnText}>{busy ? "جارٍ الحفظ…" : "حفظ تخصيص المؤثرات"}</Text>
        </TouchableOpacity>
      </View>

      {/* القسم 4: مكتبة الوسائط المرفوعة */}
      <View style={s.card}>
        <Text style={s.cardTitle}>
          مكتبة الوسائط ({mediaAssets.length} · {formatBytesArabic(mediaTotalBytes)})
        </Text>
        <Text style={s.hint}>
          الملفات تُحفظ في تخزين دائم خارج مجلد التطبيق، ولا تُفقد عند التحديثات أو إعادة البناء.
        </Text>

        <View style={s.row}>
          <TouchableOpacity
            disabled={actionDisabled}
            onPress={() => void handleUpload("image", "lib-img", () => undefined)}
            style={s.secondaryBtn}
          >
            <Text style={s.secondaryBtnText}>
              {uploadingKey === "lib-img" ? "جارٍ الرفع…" : "رفع صورة"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={actionDisabled}
            onPress={() => void handleUpload("music", "lib-music", () => undefined)}
            style={s.secondaryBtn}
          >
            <Text style={s.secondaryBtnText}>
              {uploadingKey === "lib-music" ? "جارٍ الرفع…" : "رفع موسيقى"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={actionDisabled}
            onPress={() => void handleUpload("sfx", "lib-sfx", () => undefined)}
            style={s.secondaryBtn}
          >
            <Text style={s.secondaryBtnText}>
              {uploadingKey === "lib-sfx" ? "جارٍ الرفع…" : "رفع مؤثر"}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={s.row}>
          {(["all", "music", "sfx", "image"] as const).map((cat) => (
            <TouchableOpacity
              key={cat}
              onPress={() => setMediaFilter(cat)}
              style={[s.chip, mediaFilter === cat && s.chipActive]}
            >
              <Text style={[s.chipText, mediaFilter === cat && s.chipTextActive]}>
                {cat === "all" ? "الكل" : CATEGORY_LABELS[cat]}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {filteredAssets.length === 0 ? (
          <Text style={s.hint}>لا توجد ملفات مرفوعة في هذا التصنيف حاليًا.</Text>
        ) : (
          filteredAssets.map((asset) => {
            const previewing = previewKey === `asset:${asset.id}`;
            return (
              <View key={asset.id} style={s.itemBox}>
                <Text style={s.toggleLabel}>{asset.originalName}</Text>
                <Text style={s.hint}>
                  {CATEGORY_LABELS[asset.category]} · {asset.mimeType} · {formatBytesArabic(asset.sizeBytes)}
                </Text>
                <View style={s.row}>
                  {asset.category === "image" ? (
                    <>
                      <TouchableOpacity
                        disabled={actionDisabled}
                        onPress={() => onAssignImageTarget("homeLogo", asset.url)}
                        style={s.secondaryBtn}
                      >
                        <Text style={s.secondaryBtnText}>شعار الرئيسية</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={actionDisabled}
                        onPress={() => onAssignImageTarget("homeBackdrop", asset.url)}
                        style={s.secondaryBtn}
                      >
                        <Text style={s.secondaryBtnText}>خلفية الرئيسية</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        disabled={actionDisabled}
                        onPress={() => onAssignImageTarget("bootLogo", asset.url)}
                        style={s.secondaryBtn}
                      >
                        <Text style={s.secondaryBtnText}>شعار التحميل</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity
                      onPress={() => togglePreview(`asset:${asset.id}`, asset.url)}
                      style={s.secondaryBtn}
                    >
                      <Text style={s.secondaryBtnText}>{previewing ? "إيقاف" : "معاينة"}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    disabled={actionDisabled}
                    onPress={() => void onDeleteMediaAsset(asset.id)}
                    style={s.dangerBtn}
                  >
                    <Text style={s.dangerBtnText}>حذف</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
      </View>
    </View>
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
    <View style={localStyles.pickerBlock}>
      <Text style={s.subLabel}>{label}</Text>
      <View style={s.row}>
        <TouchableOpacity
          onPress={() => onSelect(null)}
          style={[s.chip, selectedId === null && s.chipActive]}
        >
          <Text style={[s.chipText, selectedId === null && s.chipTextActive]}>اختيار اللاعب</Text>
        </TouchableOpacity>
        {tracks.map((track) => {
          const active = selectedId === track.id;
          return (
            <TouchableOpacity
              key={track.id}
              onPress={() => onSelect(track.id)}
              style={[s.chip, active && s.chipActive]}
            >
              <Text style={[s.chipText, active && s.chipTextActive]}>{track.title}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const localStyles = StyleSheet.create({
  capValue: {
    color: APP_COLORS.goldPale,
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    minWidth: 52,
    textAlign: "center",
  },
  trackHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  trackInfo: {
    flex: 1,
    alignItems: "flex-end",
    gap: 3,
  },
  badge: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.35)",
    backgroundColor: APP_COLORS.deepGreen,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeGold: {
    borderColor: APP_COLORS.gold,
    backgroundColor: "rgba(227,179,65,0.18)",
  },
  badgeDanger: {
    borderColor: "rgba(245,152,146,0.6)",
    backgroundColor: "rgba(211,47,47,0.22)",
  },
  badgeText: {
    color: APP_COLORS.mintPale,
    fontSize: 10.5,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
  },
  badgeTextGold: {
    color: APP_COLORS.goldPale,
  },
  badgeTextDanger: {
    color: APP_COLORS.dangerSoft,
  },
  editStack: {
    gap: 6,
    marginTop: 4,
  },
  compactBtn: {
    minHeight: 38,
    paddingHorizontal: 18,
  },
  pickerBlock: {
    gap: 4,
  },
});
