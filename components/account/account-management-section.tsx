import { useMemo, useState } from "react";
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
import { AI_PERSONAS, AVAILABLE_AI_PERSONAS, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import type { CustomPartnerData } from "@/lib/tarneeb/storage";
import type { AiPersonaId } from "@/lib/tarneeb/types";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { SectionCard } from "@/components/ui/section-card";
import type { AccountController } from "@/hooks/useAccountController";

/** محاذاة عناوين البطاقات المشتركة — هذا الملف شجرة RTL غير مثبتة. */
const sectionTextAlign = { textAlign: rtlTextAlign() };

function conflictFieldLabel(field: string): string {
  const labels: Record<string, string> = {
    name: "الاسم",
    avatarKey: "الصورة",
    genome: "أسلوب اللعب",
    generation: "جيل التطور",
    stagnantGenerations: "ثبات التطور",
  };
  return labels[field] ?? "بيانات الشريك";
}

interface PartnerEditorState {
  mode: "create" | "rename";
  partner: CustomPartnerData | null;
  name: string;
  avatarKey: string;
  avatarUri?: string;
  templateId: AiPersonaId;
}

export function AccountManagementSection({ controller }: { controller: AccountController }) {
  const { snapshot, pendingAction, setActivePartner, partnerConflicts } = controller;
  const [editor, setEditor] = useState<PartnerEditorState | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const partners = useMemo(() => [...snapshot.partners].sort((left, right) => {
    if (left.id === snapshot.activePartnerId) return -1;
    if (right.id === snapshot.activePartnerId) return 1;
    return right.updatedAt - left.updatedAt;
  }), [snapshot.activePartnerId, snapshot.partners]);

  const openCreate = () => setEditor({
    mode: "create",
    partner: null,
    name: "",
    avatarKey: "male",
    avatarUri: undefined,
    templateId: "walid",
  });
  const openRename = (partner: CustomPartnerData) => setEditor({
    mode: "rename",
    partner,
    name: partner.name,
    avatarKey: partner.avatarKey,
    avatarUri: partner.avatarUri,
    templateId: partner.templateId ?? "walid",
  });

  const saveEditor = async () => {
    if (!editor) return;
    const ok = editor.mode === "create"
      ? await controller.createPartner(editor)
      : editor.partner
        ? await controller.renamePartner(editor.partner.id, editor.name)
        : false;
    if (ok) setEditor(null);
  };

  return (
    <SectionCard title="إدارة الشركاء" hint="اختر شريكك أو أنشئ شريكًا بأسلوبك." titleStyle={sectionTextAlign} hintStyle={sectionTextAlign}>
      <View style={styles.authRow}>
        <View style={styles.authCopy}>
          <Text style={styles.authTitle}>{snapshot.user ? "الحساب مسجّل" : "وضع الضيف"}</Text>
          <Text style={styles.authDescription}>{snapshot.user ? `مرتبط باسم ${snapshot.user.name ?? "لاعب طرنيب"}` : "البيانات محلية على هذا الجهاز."}</Text>
        </View>
        {snapshot.user ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="تسجيل الخروج"
            accessibilityState={{ busy: pendingAction === "logout" }}
            disabled={pendingAction === "logout"}
            onPress={() => void controller.logout()}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>{pendingAction === "logout" ? "جارٍ الخروج…" : "تسجيل الخروج"}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="تسجيل الدخول"
            accessibilityState={{ busy: pendingAction === "login" }}
            disabled={pendingAction === "login"}
            onPress={() => void controller.login()}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>{pendingAction === "login" ? "جارٍ الفتح…" : "تسجيل الدخول"}</Text>
          </TouchableOpacity>
        )}
      </View>

      {partners.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>لا يوجد شريك مخصص بعد</Text>
          <Text style={styles.emptyText}>أنشئ شريكًا بالاسم والأسلوب، أو اترك الأمر للاختيار العشوائي.</Text>
        </View>
      ) : partners.map((partner) => {
        const active = partner.id === snapshot.activePartnerId;
        const deleting = deleteId === partner.id;
        const conflict = partnerConflicts.find((entry) => entry.id === partner.id);
        const conflictFieldLabels = conflict?.fields
          .map(conflictFieldLabel)
          .filter((label, index, labels) => labels.indexOf(label) === index)
          .join("، ");
        return (
          <View key={partner.id} style={[styles.partnerRow, active && styles.partnerRowActive]}>
            <Image source={resolveAvatarSource(partner)} style={styles.avatar} />
            <View style={styles.partnerCopy}>
              <Text style={styles.partnerName} numberOfLines={2}>{partner.name}</Text>
              <Text style={styles.partnerMeta}>
                {partner.templateId && partner.templateId in AI_PERSONAS ? AI_PERSONAS[partner.templateId].tendency : "دعم"} · الجيل {partner.generation}
                {partner.lastTrainedAt ? " · تدرّب على أسلوبك" : " · بانتظار أول تدريب"}
                {active ? " · شريكك النشط" : ""}
              </Text>
            </View>
            <View style={styles.partnerActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={active ? `إيقاف ${partner.name}` : `تفعيل ${partner.name} كشريك`}
                accessibilityState={{ selected: active, busy: false }}
                onPress={() => setActivePartner(active ? null : partner.id)}
                style={[styles.compactButton, active && styles.compactButtonActive]}
              >
                <Text style={[styles.compactButtonText, active && styles.compactButtonTextActive]}>{active ? "إيقاف" : "تفعيل"}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`إعادة تسمية ${partner.name}`}
                onPress={() => openRename(partner)}
                style={styles.compactButton}
              >
                <Text style={styles.compactButtonText}>تسمية</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`حذف ${partner.name}`}
                onPress={() => setDeleteId(partner.id)}
                style={[styles.compactButton, styles.deleteButton]}
              >
                <Text style={styles.deleteButtonText}>{deleting ? "تأكيد؟" : "حذف"}</Text>
              </TouchableOpacity>
            </View>
            {conflict && (
              <View style={styles.conflictPanel}>
                <Text style={styles.conflictText}>تعارضت حقول {conflictFieldLabels || "بيانات الشريك"} بين الجهاز والخادم. اختر النسخة التي تريد الاحتفاظ بها.</Text>
                <View style={styles.conflictActions}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`الاحتفاظ بنسخة الجهاز من ${partner.name}`}
                    accessibilityState={{ busy: pendingAction === "partner-conflict", disabled: pendingAction === "partner-conflict" }}
                    disabled={pendingAction === "partner-conflict"}
                    onPress={() => void controller.resolvePartnerConflict(partner.id, "local")}
                    style={styles.compactButton}
                  >
                    <Text style={styles.compactButtonText}>الاحتفاظ بنسخة الجهاز</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={conflict.serverPartner ? `اعتماد نسخة الخادم من ${partner.name}` : `اعتماد حذف ${partner.name} من الخادم`}
                    accessibilityState={{ busy: pendingAction === "partner-conflict", disabled: pendingAction === "partner-conflict" }}
                    disabled={pendingAction === "partner-conflict"}
                    onPress={() => void controller.resolvePartnerConflict(partner.id, "server")}
                    style={[styles.compactButton, styles.compactButtonActive]}
                  >
                    <Text style={styles.compactButtonTextActive}>{conflict.serverPartner ? "اعتماد نسخة الخادم" : "اعتماد الحذف"}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
            {deleting && (
              <View style={styles.confirmRow}>
                <Text style={styles.confirmText}>لا يمكن التراجع عن الحذف المحلي.</Text>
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
                  style={styles.deleteButton}
                >
                  <Text style={styles.deleteButtonText}>تأكيد الحذف</Text>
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
        style={styles.createButton}
      >
        <Text style={styles.createButtonText}>＋ إنشاء شريك مخصص</Text>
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
  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalRoot}>
        <Pressable accessibilityLabel="إغلاق محرر الشريك" onPress={onClose} style={styles.backdrop} />
        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>{editor.mode === "create" ? "إنشاء شريك" : "إعادة تسمية الشريك"}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
            <Text style={styles.fieldLabel}>الاسم</Text>
            <TextInput
              accessibilityLabel={editor.mode === "create" ? "اسم الشريك الجديد" : "الاسم الجديد"}
              value={editor.name}
              onChangeText={(name) => onChange({ ...editor, name })}
              maxLength={30}
              placeholder="اسم الشريك"
              placeholderTextColor={APP_COLORS.slate}
              style={styles.input}
            />
            <Text style={styles.fieldLabel}>الصورة</Text>
            <View style={styles.avatarRow}>
              {(["male", "female"] as const).map((key) => (
                <TouchableOpacity
                  key={key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: !editor.avatarUri && editor.avatarKey === key }}
                  accessibilityLabel={key === "male" ? "صورة رجل" : "صورة امرأة"}
                  onPress={() => onChange({ ...editor, avatarKey: key, avatarUri: undefined })}
                  style={styles.avatarChoice}
                >
                  <Image source={key === "male" ? require("../../assets/images/avatars/default-man.jpg") : require("../../assets/images/avatars/default-woman.jpg")} style={styles.avatarImage} />
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="اختيار صورة شريك مخصصة"
                onPress={() => {
                  void pickCustomAvatar().then((uri) => {
                    if (uri) onChange({ ...editor, avatarUri: uri });
                  });
                }}
                style={styles.avatarChoice}
              >
                {editor.avatarUri
                  ? <Image source={{ uri: editor.avatarUri }} style={styles.avatarImage} />
                  : <Text style={styles.uploadText}>＋</Text>}
              </TouchableOpacity>
            </View>
            {editor.mode === "create" && (
              <>
                <Text style={styles.fieldLabel}>أسلوب البداية</Text>
                <View style={styles.tendencyGrid}>
                  {AVAILABLE_AI_PERSONAS.map((persona) => (
                    <TouchableOpacity
                      key={persona.id}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: editor.templateId === persona.id }}
                      accessibilityLabel={`أسلوب ${persona.tendency}`}
                      onPress={() => onChange({ ...editor, templateId: persona.id })}
                      style={[styles.tendencyButton, editor.templateId === persona.id && styles.tendencyButtonActive]}
                    >
                      <Text style={[styles.tendencyText, editor.templateId === persona.id && styles.tendencyTextActive]}>{persona.tendency}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
          </ScrollView>
          <View style={styles.sheetActions}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="إلغاء" onPress={onClose} style={styles.secondaryButton}>
              <Text style={styles.secondaryButtonText}>إلغاء</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={editor.mode === "create" ? "حفظ الشريك" : "حفظ الاسم"}
              accessibilityState={{ busy, disabled: busy }}
              disabled={busy}
              onPress={onSave}
              style={[styles.primaryButton, busy && styles.disabledButton]}
            >
              <Text style={styles.primaryButtonText}>{busy ? "جارٍ الحفظ…" : "حفظ"}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  authRow: { flexDirection: arabicRow(), alignItems: "center", gap: 10, marginBottom: 14 },
  authCopy: { flex: 1, alignItems: "flex-end" },
  authTitle: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  authDescription: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  primaryButton: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  primaryButtonText: { color: APP_COLORS.night, fontSize: 12, fontWeight: "900", writingDirection: "rtl" },
  secondaryButton: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)" },
  secondaryButtonText: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  disabledButton: { opacity: 0.5 },
  emptyState: { paddingVertical: 18, alignItems: "center" },
  emptyTitle: { color: APP_COLORS.goldPale, fontSize: 15, fontWeight: "900", writingDirection: "rtl" },
  emptyText: { color: APP_COLORS.mint, fontSize: 12, lineHeight: 19, marginTop: 4, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  partnerRow: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: "rgba(255,248,231,0.12)", gap: 8 },
  partnerRowActive: { borderRadius: 14, paddingHorizontal: 10, backgroundColor: "rgba(227,179,65,0.09)", borderWidth: 1, borderColor: APP_COLORS.gold },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: APP_COLORS.pine },
  partnerCopy: { alignItems: "flex-end" },
  partnerName: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  partnerMeta: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  partnerActions: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  compactButton: { minWidth: 72, minHeight: 44, borderRadius: 12, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)" },
  compactButtonActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  compactButtonText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  compactButtonTextActive: { color: APP_COLORS.night },
  deleteButton: { backgroundColor: "rgba(220,80,80,0.12)", borderColor: APP_COLORS.danger },
  deleteButtonText: { color: APP_COLORS.danger, fontSize: 11, fontWeight: "900", writingDirection: "rtl" },
  confirmRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 10, padding: 8, borderRadius: 10, backgroundColor: "rgba(220,80,80,0.08)" },
  confirmText: { flex: 1, color: APP_COLORS.mint, fontSize: 11, writingDirection: "rtl" },
  conflictPanel: { gap: 8, padding: 10, borderRadius: 12, backgroundColor: "rgba(220,80,80,0.1)", borderWidth: 1, borderColor: APP_COLORS.danger },
  conflictText: { color: APP_COLORS.cream, fontSize: 11, lineHeight: 18, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  conflictActions: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  createButton: { minHeight: 48, marginTop: 14, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  createButtonText: { color: APP_COLORS.night, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(5,25,18,0.72)" },
  sheet: { maxHeight: "88%", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 24, backgroundColor: APP_COLORS.ink, borderTopWidth: 1, borderColor: APP_COLORS.gold },
  sheetHandle: { alignSelf: "center", width: 42, height: 4, borderRadius: 2, backgroundColor: APP_COLORS.gold, marginBottom: 10 },
  sheetTitle: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  sheetContent: { paddingTop: 14, paddingBottom: 18, gap: 8 },
  fieldLabel: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: 12, color: APP_COLORS.cream, backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.25)", textAlign: "right", writingDirection: "rtl" },
  avatarRow: { flexDirection: arabicRow(), gap: 10 },
  avatarChoice: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 2, borderColor: "transparent", backgroundColor: "rgba(255,248,231,0.08)" },
  avatarImage: { width: "100%", height: "100%" },
  uploadText: { color: APP_COLORS.gold, fontSize: 22, fontWeight: "900" },
  tendencyGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  tendencyButton: { minHeight: 44, minWidth: 96, paddingHorizontal: 10, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)" },
  tendencyButtonActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  tendencyText: { color: APP_COLORS.mintPale, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  tendencyTextActive: { color: APP_COLORS.night },
  sheetActions: { flexDirection: arabicRow(), gap: 10, borderTopWidth: 1, borderTopColor: "rgba(255,248,231,0.12)", paddingTop: 12 },
});
