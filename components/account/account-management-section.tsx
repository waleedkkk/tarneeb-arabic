import { useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { pickCustomAvatar } from "@/lib/tarneeb/avatar-upload";
import { useGame } from "@/lib/tarneeb/game-context";
import {
  AI_PERSONAS,
  AVAILABLE_AI_PERSONAS,
  resolveAvatarSource,
  resolveCustomPartnerGender,
} from "@/lib/tarneeb/personas";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, APP_SURFACES } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import type { CustomPartnerData } from "@/lib/tarneeb/storage";
import type { AiPersonaId } from "@/lib/tarneeb/types";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { SectionCard } from "@/components/ui/section-card";
import { AvatarPickerGrid } from "@/components/account/avatar-picker-grid";
import type { AccountController } from "@/hooks/useAccountController";

/** محاذاة عناوين البطاقات المشتركة — هذا الملف شجرة RTL غير مثبتة. */
const sectionTextAlign = { textAlign: rtlTextAlign() };

interface PartnerEditorState {
  mode: "create" | "rename";
  partner: CustomPartnerData | null;
  name: string;
  avatarKey: string;
  avatarUri?: string;
  gender: "male" | "female";
  templateId: AiPersonaId;
}

export function AccountManagementSection({ controller }: { controller: AccountController }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const accentLabelColor = isTactile ? appTheme.colors.gold : appTheme.colors.goldPale;
  const { snapshot, pendingAction, setActivePartner, setNotice, refresh } = controller;
  const { state: gameState, quickTrainingState, evolutionRevision, startQuickTrainPartner } = useGame();
  const [editor, setEditor] = useState<PartnerEditorState | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [startingTrainId, setStartingTrainId] = useState<string | null>(null);
  const lastRevisionRef = useRef(evolutionRevision);
  useEffect(() => {
    if (evolutionRevision > lastRevisionRef.current) {
      lastRevisionRef.current = evolutionRevision;
      void refresh();
    }
  }, [evolutionRevision, refresh]);
  const partners = useMemo(() => [...snapshot.partners].sort((left, right) => {
    if (left.id === snapshot.activePartnerId) return -1;
    if (right.id === snapshot.activePartnerId) return 1;
    return right.updatedAt - left.updatedAt;
  }), [snapshot.activePartnerId, snapshot.partners]);

  const handleQuickTrain = async (partner: CustomPartnerData) => {
    if (startingTrainId || quickTrainingState) return;
    if (gameState.phase !== "home" && gameState.phase !== "roundResult") {
      setNotice("أكمل الجولة الحالية أو عد للرئيسية لبدء التدريب السريع.");
      return;
    }
    setStartingTrainId(partner.id);
    try {
      const result = await startQuickTrainPartner(partner.id);
      if (result.started) {
        setNotice(
          result.usedShadow
            ? `بدأت جلسة التدريب السريع لـ ${partner.name} على أسلوبك في الخلفية…`
            : `بدأت جلسة التدريب السريع العامة لـ ${partner.name} في الخلفية…`,
        );
      } else if (result.reason === "in_match") {
        setNotice("أكمل الجولة الحالية أو عد للرئيسية لبدء التدريب السريع.");
      } else if (result.reason === "busy") {
        setNotice("توجد عملية تدريب جارية حاليًا، انتظر قليلًا ثم حاول مجددًا.");
      } else {
        setNotice("تعذر العثور على بيانات الشريك لبدء التدريب.");
      }
    } finally {
      setStartingTrainId(null);
    }
  };

  const openCreate = () => setEditor({
    mode: "create",
    partner: null,
    name: "",
    avatarKey: "male",
    avatarUri: undefined,
    gender: "male",
    templateId: "walid",
  });
  const openRename = (partner: CustomPartnerData) => setEditor({
    mode: "rename",
    partner,
    name: partner.name,
    avatarKey: partner.avatarKey,
    avatarUri: partner.avatarUri,
    gender: resolveCustomPartnerGender(partner),
    templateId: partner.templateId ?? "walid",
  });

  const saveEditor = async () => {
    if (!editor) return;
    const ok = editor.mode === "create"
      ? await controller.createPartner(editor)
      : editor.partner
        ? await controller.renamePartner(editor.partner.id, editor.name, {
            avatarKey: editor.avatarKey,
            avatarUri: editor.avatarUri,
            gender: editor.gender,
          })
        : false;
    if (ok) setEditor(null);
  };

  return (
    <SectionCard title="شريكك في الطاولة" hint="اختر شريكك النشط أو أنشئ شريكًا مخصصًا بأسلوبك." titleStyle={sectionTextAlign} hintStyle={sectionTextAlign}>
      {partners.length === 0 ? (
        <View
          style={[
            styles.emptyState,
            {
              backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
              borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
            },
          ]}
        >
          <Text style={[styles.emptyTitle, { color: accentLabelColor }]}>لا يوجد شريك مخصص بعد</Text>
          <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>أنشئ شريكًا بالاسم والأسلوب، أو اترك الاختيار عشوائيًا في كل مباراة.</Text>
        </View>
      ) : partners.map((partner) => {
        const active = partner.id === snapshot.activePartnerId;
        const deleting = deleteId === partner.id;
        const isTrainingThis = quickTrainingState?.partnerId === partner.id;
        const trainBusy = Boolean(quickTrainingState) || startingTrainId !== null;
        const fitnessPercent = typeof partner.lastFitness === "number" && Number.isFinite(partner.lastFitness)
          ? Math.min(100, Math.max(0, Math.round(partner.lastFitness * 100)))
          : null;
        return (
          <View
            key={partner.id}
            style={[
              styles.partnerRow,
              {
                backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.cardBorder,
              },
              active && [
                styles.partnerRowActive,
                { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.cardBorderStrong },
              ],
            ]}
          >
            <View style={styles.partnerHeaderRow}>
              <Image
                source={resolveAvatarSource(partner)}
                style={[styles.avatar, { backgroundColor: appTheme.colors.pine, borderColor: appTheme.surfaces.accentBorder }]}
              />
              <View style={styles.partnerCopy}>
                <View style={styles.partnerNameLine}>
                  <Text style={[styles.partnerName, { color: appTheme.colors.cream }]} numberOfLines={1}>{partner.name}</Text>
                  {active && (
                    <View style={[styles.activePill, { backgroundColor: appTheme.colors.gold }]}>
                      <Text style={[styles.activePillText, { color: appTheme.colors.night }]}>شريكك النشط</Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.partnerMeta, { color: appTheme.colors.mint }]}>
                  {partner.templateId && partner.templateId in AI_PERSONAS ? AI_PERSONAS[partner.templateId].tendency : "دعم"} · الجيل {partner.generation}
                  {fitnessPercent !== null ? ` · اللياقة ${fitnessPercent}%` : ""}
                  {partner.lastTrainedAt ? " · تدرّب على أسلوبك" : " · بانتظار أول تدريب"}
                </Text>
                {partner.lastNote ? (
                  <Text style={[styles.partnerNote, { color: appTheme.colors.goldPale }]} numberOfLines={2}>{partner.lastNote}</Text>
                ) : null}
              </View>
            </View>
            {isTrainingThis && quickTrainingState ? (
              <View style={styles.quickTrainProgressWrap} accessibilityLiveRegion="polite">
                <View style={[styles.quickTrainTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]}>
                  <View
                    style={[
                      styles.quickTrainFill,
                      {
                        backgroundColor: appTheme.colors.gold,
                        width: `${Math.min(100, Math.max(0, quickTrainingState.percent))}%`,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.quickTrainProgressText, { color: appTheme.colors.goldPale }]}>
                  جارٍ التدريب السريع… {quickTrainingState.percent}% ({quickTrainingState.completedSteps}/{quickTrainingState.totalSteps})
                </Text>
              </View>
            ) : null}
            <View style={styles.partnerActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={active ? `إيقاف ${partner.name}` : `تفعيل ${partner.name} كشريك`}
                accessibilityState={{ selected: active, busy: false }}
                onPress={() => setActivePartner(active ? null : partner.id)}
                style={[
                  styles.compactButton,
                  {
                    backgroundColor: appTheme.surfaces.pillSurface,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
                  },
                  active && [styles.compactButtonActive, { backgroundColor: appTheme.colors.gold, borderColor: appTheme.colors.gold }],
                ]}
              >
                <Text style={[styles.compactButtonText, { color: appTheme.colors.cream }, active && [styles.compactButtonTextActive, { color: appTheme.colors.night }]]}>
                  {active ? "إيقاف" : "تفعيل"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`تدريب سريع لـ ${partner.name}`}
                accessibilityState={{ busy: isTrainingThis || startingTrainId === partner.id, disabled: trainBusy }}
                disabled={trainBusy}
                onPress={() => void handleQuickTrain(partner)}
                style={[
                  styles.compactButton,
                  styles.quickTrainButton,
                  { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.cardBorderStrong },
                  trainBusy && styles.disabledButton,
                ]}
              >
                <Text style={[styles.quickTrainButtonText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}>
                  {isTrainingThis ? "يتدرّب…" : "تدريب سريع"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`إعادة تسمية ${partner.name}`}
                onPress={() => openRename(partner)}
                style={[
                  styles.compactButton,
                  {
                    backgroundColor: appTheme.surfaces.pillSurface,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
                  },
                ]}
              >
                <Text style={[styles.compactButtonText, { color: appTheme.colors.cream }]}>تسمية</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`حذف ${partner.name}`}
                onPress={() => setDeleteId(deleting ? null : partner.id)}
                style={[
                  styles.compactButton,
                  styles.deleteButton,
                  isLight && { backgroundColor: "rgba(185,28,28,0.08)", borderColor: "rgba(185,28,28,0.42)" },
                ]}
              >
                <Text style={[styles.deleteButtonText, { color: appTheme.colors.dangerSoft }]}>{deleting ? "إلغاء" : "حذف"}</Text>
              </TouchableOpacity>
            </View>
            {deleting && (
              <View
                style={[
                  styles.confirmRow,
                  isLight && { backgroundColor: "rgba(185,28,28,0.08)", borderColor: "rgba(185,28,28,0.35)" },
                ]}
              >
                <Text style={[styles.confirmText, { color: appTheme.colors.cream }]}>هل تريد حذف {partner.name} نهائيًا؟</Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`تأكيد حذف ${partner.name}`}
                  accessibilityState={{ busy: pendingAction === "partner-delete" }}
                  disabled={pendingAction === "partner-delete"}
                  onPress={() => {
                    void controller.deletePartner(partner.id).then((deleted) => {
                      if (deleted) setDeleteId(null);
                    });
                  }}
                  style={[styles.confirmDeleteBtn, { backgroundColor: appTheme.colors.danger }]}
                >
                  <Text style={[styles.confirmDeleteBtnText, { color: isLight ? appTheme.colors.night : APP_COLORS.cream }]}>تأكيد الحذف</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        );
      })}

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="إنشاء شريك مخصص"
        onPress={openCreate}
        style={[
          styles.createButton,
          {
            backgroundColor: appTheme.colors.gold,
            borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
            borderWidth: isTactile ? 1.5 : 0,
            borderBottomWidth: isTactile ? 4 : 0,
            borderBottomColor: appTheme.colors.goldDeep,
          },
        ]}
      >
        <Text style={[styles.createButtonText, { color: appTheme.colors.night }]}>＋ إنشاء شريك مخصص</Text>
      </TouchableOpacity>

      <PartnerEditorSheet
        editor={editor}
        busy={pendingAction === "partner-create" || pendingAction === "partner-rename"}
        onChange={setEditor}
        onClose={() => setEditor(null)}
        onSave={() => void saveEditor()}
      />
    </SectionCard>
  );
}

function PartnerEditorSheet({
  editor,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  editor: PartnerEditorState | null;
  busy: boolean;
  onChange: (editor: PartnerEditorState | null) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  if (!editor) return null;
  return <PartnerEditorSheetContent editor={editor} busy={busy} onChange={onChange} onClose={onClose} onSave={onSave} />;
}

function PartnerEditorSheetContent({
  editor,
  busy,
  onChange,
  onClose,
  onSave,
}: {
  editor: PartnerEditorState;
  busy: boolean;
  onChange: (editor: PartnerEditorState | null) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  return (
    <Modal transparent visible animationType={WEB_SAFE_MODAL_ANIMATION} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalRoot}>
        <Pressable accessibilityLabel="إغلاق محرر الشريك" onPress={onClose} style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]} />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: appTheme.chrome.modalSheetBg, borderColor: appTheme.colors.gold },
            WEB_MODAL_SHEET_FRAME,
          ]}
        >
          <View style={[styles.sheetHandle, { backgroundColor: appTheme.colors.gold }]} />
          <Text style={[styles.sheetTitle, { color: appTheme.colors.cream }]}>{editor.mode === "create" ? "إنشاء شريك" : "تعديل الشريك"}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
            <Text style={[styles.fieldLabel, { color: appTheme.colors.goldPale }]}>الاسم</Text>
            <TextInput
              accessibilityLabel={editor.mode === "create" ? "اسم الشريك الجديد" : "الاسم الجديد"}
              value={editor.name}
              onChangeText={(name) => onChange({ ...editor, name })}
              maxLength={30}
              placeholder="اسم الشريك"
              placeholderTextColor={isLight ? "rgba(75,70,63,0.68)" : "rgba(180,214,199,0.58)"}
              style={[
                styles.input,
                {
                  color: appTheme.colors.cream,
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
                },
              ]}
            />
            <Text style={[styles.fieldLabel, { color: appTheme.colors.goldPale }]}>جنس الشريك</Text>
            <View style={styles.genderRow}>
              {([
                { value: "male" as const, label: "ذكر" },
                { value: "female" as const, label: "أنثى" },
              ]).map((option) => {
                const selected = editor.gender === option.value;
                return (
                  <TouchableOpacity
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`جنس الشريك ${option.label}`}
                    onPress={() => onChange({ ...editor, gender: option.value })}
                    style={[
                      styles.genderButton,
                      {
                        backgroundColor: appTheme.surfaces.pillSurface,
                        borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
                      },
                      selected && [styles.genderButtonActive, { backgroundColor: appTheme.colors.gold, borderColor: appTheme.colors.gold }],
                    ]}
                  >
                    <Text
                      style={[
                        styles.genderButtonText,
                        { color: appTheme.colors.mintPale },
                        selected && [styles.genderButtonTextActive, { color: appTheme.colors.night }],
                      ]}
                    >
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[styles.genderHint, { color: appTheme.colors.mint }]}>يحدد صيغة حديث الشريك في الدردشة وأثناء المزايدة.</Text>
            <Text style={[styles.fieldLabel, { color: appTheme.colors.goldPale }]}>الصورة الرمزية</Text>
            <AvatarPickerGrid
              audience="partner"
              selectedKey={editor.avatarKey}
              customUri={editor.avatarUri}
              uploadAccessibilityLabel="اختيار صورة شريك مخصصة"
              onSelectKey={(key, inferredGender) =>
                onChange({
                  ...editor,
                  avatarKey: key,
                  avatarUri: undefined,
                  gender: inferredGender ?? editor.gender,
                })
              }
              onPickLocalPhoto={() => {
                void pickCustomAvatar().then((uri) => {
                  if (uri) onChange({ ...editor, avatarUri: uri });
                });
              }}
            />
            {editor.mode === "create" && (
              <>
                <Text style={[styles.fieldLabel, { color: appTheme.colors.goldPale }]}>أسلوب البداية</Text>
                <View style={styles.tendencyGrid}>
                  {AVAILABLE_AI_PERSONAS.map((persona) => (
                    <TouchableOpacity
                      key={persona.id}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: editor.templateId === persona.id }}
                      accessibilityLabel={`أسلوب ${persona.tendency}`}
                      onPress={() => onChange({ ...editor, templateId: persona.id })}
                      style={[
                        styles.tendencyButton,
                        {
                          backgroundColor: appTheme.surfaces.pillSurface,
                          borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
                        },
                        editor.templateId === persona.id && [
                          styles.tendencyButtonActive,
                          { backgroundColor: appTheme.colors.gold, borderColor: appTheme.colors.gold },
                        ],
                      ]}
                    >
                      <Text
                        style={[
                          styles.tendencyText,
                          { color: appTheme.colors.mintPale },
                          editor.templateId === persona.id && [styles.tendencyTextActive, { color: appTheme.colors.night }],
                        ]}
                      >
                        {persona.tendency}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
          </ScrollView>
          <View style={[styles.sheetActions, { borderTopColor: appTheme.surfaces.divider }]}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="إلغاء"
              onPress={onClose}
              style={[
                styles.secondaryButton,
                {
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
                },
              ]}
            >
              <Text style={[styles.secondaryButtonText, { color: appTheme.colors.cream }]}>إلغاء</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={editor.mode === "create" ? "حفظ الشريك" : "حفظ الاسم"}
              accessibilityState={{ busy, disabled: busy }}
              disabled={busy}
              onPress={onSave}
              style={[styles.primaryButton, { backgroundColor: appTheme.colors.gold }, busy && styles.disabledButton]}
            >
              <Text style={[styles.primaryButtonText, { color: appTheme.colors.night }]}>{busy ? "جارٍ الحفظ…" : "حفظ"}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  primaryButton: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  primaryButtonText: { color: APP_COLORS.night, fontSize: 12.5, fontWeight: "900", writingDirection: "rtl" },
  secondaryButton: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_SURFACES.pillSurface, borderWidth: 1, borderColor: APP_SURFACES.pillBorder },
  secondaryButtonText: { color: APP_COLORS.cream, fontSize: 12.5, fontWeight: "800", writingDirection: "rtl" },
  disabledButton: { opacity: 0.5 },
  emptyState: { paddingVertical: 14, paddingHorizontal: 12, borderRadius: 14, backgroundColor: APP_SURFACES.cardSurfaceSubtle, borderWidth: 1, borderColor: APP_SURFACES.pillBorder, alignItems: "center", marginBottom: 10 },
  emptyTitle: { color: APP_COLORS.goldPale, fontSize: 14.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  emptyText: { color: APP_COLORS.mint, fontSize: 12, lineHeight: 19, marginTop: 4, textAlign: "center", writingDirection: "rtl" },
  partnerRow: { padding: 12, borderRadius: 16, backgroundColor: APP_SURFACES.cardSurfaceSubtle, borderWidth: 1, borderColor: APP_SURFACES.cardBorder, gap: 10, marginBottom: 10 },
  partnerRowActive: { backgroundColor: APP_SURFACES.accentSoft, borderColor: APP_SURFACES.cardBorderStrong },
  partnerHeaderRow: { flexDirection: arabicRow(), alignItems: "center", gap: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: APP_COLORS.pine, borderWidth: 1.5, borderColor: APP_SURFACES.accentBorder },
  partnerCopy: { flex: 1, alignItems: "flex-end" },
  partnerNameLine: { flexDirection: arabicRow(), alignItems: "center", gap: 7 },
  partnerName: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  activePill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: APP_COLORS.gold },
  activePillText: { color: APP_COLORS.night, fontSize: 10, fontWeight: "900", writingDirection: "rtl" },
  partnerMeta: { color: APP_COLORS.mint, fontSize: 11.5, lineHeight: 17, marginTop: 3, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  partnerNote: { color: APP_COLORS.goldPale, fontSize: 11, lineHeight: 16, marginTop: 3, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  quickTrainProgressWrap: { gap: 5, paddingTop: 2 },
  quickTrainTrack: { flexDirection: arabicRow(), height: 6, borderRadius: 999, backgroundColor: APP_SURFACES.segmentedTrack, overflow: "hidden" },
  quickTrainFill: { height: "100%", borderRadius: 999, backgroundColor: APP_COLORS.gold },
  quickTrainProgressText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "700", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  partnerActions: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  compactButton: { flexGrow: 1, minWidth: 68, minHeight: 40, borderRadius: 11, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", backgroundColor: APP_SURFACES.pillSurface, borderWidth: 1, borderColor: APP_SURFACES.pillBorder },
  compactButtonActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  compactButtonText: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  compactButtonTextActive: { color: APP_COLORS.night, fontWeight: "900" },
  quickTrainButton: { backgroundColor: APP_SURFACES.accentSoft, borderColor: APP_SURFACES.cardBorderStrong },
  quickTrainButtonText: { color: APP_COLORS.goldPale, fontSize: 11.5, fontWeight: "900", writingDirection: "rtl" },
  deleteButton: { backgroundColor: "rgba(245,152,146,0.14)", borderColor: "rgba(245,152,146,0.48)" },
  deleteButtonText: { color: APP_COLORS.dangerSoft, fontSize: 12, fontWeight: "900", writingDirection: "rtl" },
  confirmRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 10, padding: 10, borderRadius: 12, backgroundColor: "rgba(245,152,146,0.12)", borderWidth: 1, borderColor: "rgba(245,152,146,0.35)" },
  confirmText: { flex: 1, color: APP_COLORS.cream, fontSize: 11.5, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  confirmDeleteBtn: { minHeight: 36, paddingHorizontal: 12, borderRadius: 10, backgroundColor: APP_COLORS.danger, alignItems: "center", justifyContent: "center" },
  confirmDeleteBtnText: { color: APP_COLORS.cream, fontSize: 11.5, fontWeight: "900", writingDirection: "rtl" },
  createButton: { minHeight: 46, marginTop: 4, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  createButtonText: { color: APP_COLORS.night, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(5,25,18,0.72)" },
  sheet: { maxHeight: "88%", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 24, backgroundColor: APP_COLORS.ink, borderTopWidth: 1, borderColor: APP_COLORS.gold },
  sheetHandle: { alignSelf: "center", width: 42, height: 4, borderRadius: 2, backgroundColor: APP_COLORS.gold, marginBottom: 10 },
  sheetTitle: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  sheetContent: { paddingTop: 14, paddingBottom: 18, gap: 8 },
  fieldLabel: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: 12, color: APP_COLORS.cream, backgroundColor: APP_SURFACES.pillSurface, borderWidth: 1, borderColor: APP_SURFACES.pillBorder, textAlign: "right", writingDirection: "rtl" },
  genderRow: { flexDirection: arabicRow(), gap: 8 },
  genderButton: { flex: 1, minHeight: 42, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_SURFACES.pillSurface, borderWidth: 1, borderColor: APP_SURFACES.pillBorder },
  genderButtonActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  genderButtonText: { color: APP_COLORS.mintPale, fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  genderButtonTextActive: { color: APP_COLORS.night, fontWeight: "900" },
  genderHint: { color: APP_COLORS.mint, fontSize: 11, textAlign: rtlTextAlign(), writingDirection: "rtl", marginBottom: 4 },
  avatarRow: { flexDirection: arabicRow(), gap: 10 },
  avatarChoice: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 2, borderColor: "transparent", backgroundColor: APP_SURFACES.pillSurface },
  avatarImage: { width: "100%", height: "100%" },
  uploadText: { color: APP_COLORS.gold, fontSize: 22, fontWeight: "900" },
  tendencyGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  tendencyButton: { minHeight: 44, minWidth: 96, paddingHorizontal: 10, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_SURFACES.pillSurface, borderWidth: 1, borderColor: APP_SURFACES.pillBorder },
  tendencyButtonActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  tendencyText: { color: APP_COLORS.mintPale, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  tendencyTextActive: { color: APP_COLORS.night },
  sheetActions: { flexDirection: arabicRow(), gap: 10, borderTopWidth: 1, borderTopColor: APP_SURFACES.divider, paddingTop: 12 },
});
