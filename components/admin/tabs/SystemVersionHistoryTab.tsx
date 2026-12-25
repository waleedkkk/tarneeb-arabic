import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

import { formatAdminHandle } from "@/components/admin/admin-format";
import { adminSharedStyles as s } from "@/components/admin/admin-styles";
import { APP_COLORS, SPACING } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import type { GameAdminConfig } from "@/shared/game-admin-config";

const PLACEHOLDER_COLOR = "rgba(180,214,199,0.52)";

const UPDATE_MODES: { value: GameAdminConfig["appVersion"]["updateMode"]; label: string }[] = [
  { value: "off", label: "معطّل" },
  { value: "optional", label: "اختياري" },
  { value: "force", label: "إجباري للأقدم" },
];

export interface ConfigHistoryEntry {
  id: number;
  configVersion: number;
  summary: string;
  actorUserId: number;
  actorName: string | null;
  actorUsername: string | null;
  createdAt: Date | string;
}

export interface SystemVersionHistoryTabProps {
  appVersion: GameAdminConfig["appVersion"];
  currentConfigVersion: number;
  history: ConfigHistoryEntry[];
  busy: boolean;
  onChangeAppVersion: (next: GameAdminConfig["appVersion"]) => void;
  onSave: () => void;
  onRefreshHistory: () => void;
  onRollback: (historyId: number, reason: string) => Promise<void>;
  formatDate: (value: Date | string | null | undefined) => string;
}

export function SystemVersionHistoryTab({
  appVersion,
  currentConfigVersion,
  history,
  busy,
  onChangeAppVersion,
  onSave,
  onRefreshHistory,
  onRollback,
  formatDate,
}: SystemVersionHistoryTabProps) {
  const [targetEntry, setTargetEntry] = useState<ConfigHistoryEntry | null>(null);
  const [reason, setReason] = useState("");

  const updateField = <K extends keyof GameAdminConfig["appVersion"]>(
    key: K,
    value: GameAdminConfig["appVersion"][K],
  ) => onChangeAppVersion({ ...appVersion, [key]: value });

  return (
    <View style={s.tabWrap}>
      <View style={s.card}>
        <Text style={s.cardTitle}>بوابة إصدارات التطبيق (APK)</Text>
        <Text style={s.hint}>
          تعمل على تطبيق Android فقط؛ نسخة الويب تتحدّث تلقائيًا مع كل نشر. المشرفون ومسار /admin مستثنون دائمًا من الحجب.
        </Text>

        <Text style={s.subLabel}>وضع التنبيه بالتحديث</Text>
        <View style={s.row}>
          {UPDATE_MODES.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              onPress={() => updateField("updateMode", opt.value)}
              style={[s.chip, appVersion.updateMode === opt.value && s.chipActive]}
            >
              <Text style={[s.chipText, appVersion.updateMode === opt.value && s.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={s.subLabel}>أقل إصدار مدعوم (SemVer، مثال: 1.0.45)</Text>
        <TextInput
          value={appVersion.minSupportedVersion}
          onChangeText={(v) => updateField("minSupportedVersion", v.trim())}
          placeholder="1.0.0"
          placeholderTextColor={PLACEHOLDER_COLOR}
          autoCapitalize="none"
          style={[s.input, s.ltrInput]}
        />

        <Text style={s.subLabel}>أحدث إصدار متاح (SemVer، مثال: 1.0.47)</Text>
        <TextInput
          value={appVersion.latestVersion}
          onChangeText={(v) => updateField("latestVersion", v.trim())}
          placeholder="1.0.47"
          placeholderTextColor={PLACEHOLDER_COLOR}
          autoCapitalize="none"
          style={[s.input, s.ltrInput]}
        />

        <Text style={s.subLabel}>رابط تحميل أحدث APK (https://...)</Text>
        <TextInput
          value={appVersion.androidDownloadUrl}
          onChangeText={(v) => updateField("androidDownloadUrl", v.trim())}
          placeholder="https://github.com/waleedkkk/tarneeb-arabic/releases/latest"
          placeholderTextColor={PLACEHOLDER_COLOR}
          autoCapitalize="none"
          style={[s.input, s.ltrInput]}
        />

        <Text style={s.subLabel}>ملاحظات الإصدار («ما الجديد»)</Text>
        <TextInput
          value={appVersion.releaseNotes}
          onChangeText={(v) => updateField("releaseNotes", v)}
          maxLength={400}
          multiline
          placeholder="أبرز الإصلاحات والتحسينات…"
          placeholderTextColor={PLACEHOLDER_COLOR}
          style={[s.input, s.multiline]}
        />

        <View style={s.actionsFooter}>
          <Text style={s.hint}>نسخة الإعدادات الحالية: v{currentConfigVersion}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={onSave}
            style={[s.primaryBtn, busy && s.disabled]}
          >
            <Text style={s.primaryBtnText}>حفظ بوابة الإصدار</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={s.card}>
        <View style={s.actionsFooter}>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={onRefreshHistory}
            style={[s.secondaryBtn, busy && s.disabled]}
          >
            <Text style={s.secondaryBtnText}>تحديث السجل</Text>
          </TouchableOpacity>
          <Text style={s.cardTitle}>سجل نسخ الإعدادات والاسترجاع</Text>
        </View>
        <Text style={s.hint}>
          يُحفظ آخر 50 تعديلًا تلقائيًا قبل كل حفظ. عند الاسترجاع تُؤرشَف النسخة الحالية أيضًا لحمايتك من فقدان أي تغيير.
        </Text>

        {history.length === 0 ? (
          <Text style={s.hint}>لا توجد نسخ سابقة محفوظة بعد — ستظهر تلقائيًا بعد أول حفظ جديد.</Text>
        ) : (
          history.map((entry) => (
            <View key={entry.id} style={s.itemBox}>
              <View style={s.actionsFooter}>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    setReason("");
                    setTargetEntry(entry);
                  }}
                  style={[s.secondaryBtn, busy && s.disabled]}
                >
                  <Text style={s.secondaryBtnText}>استعادة v{entry.configVersion}</Text>
                </TouchableOpacity>
                <View style={s.toggleCopy}>
                  <Text style={s.toggleLabel}>
                    نسخة v{entry.configVersion} — {entry.summary}
                  </Text>
                  <Text style={s.toggleDesc}>
                    {entry.actorUsername ? formatAdminHandle(entry.actorUsername) : entry.actorName ?? `مشرف #${entry.actorUserId}`} ·{" "}
                    {formatDate(entry.createdAt)}
                  </Text>
                </View>
              </View>
            </View>
          ))
        )}
      </View>

      <Modal
        transparent
        visible={targetEntry !== null}
        animationType="fade"
        onRequestClose={() => setTargetEntry(null)}
      >
        <View style={localStyles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setTargetEntry(null)} />
          <View style={[localStyles.modalCard, WEB_MODAL_SHEET_FRAME]}>
            <Text style={s.cardTitle}>
              تأكيد استعادة النسخة v{targetEntry?.configVersion}
            </Text>
            <Text style={s.hint}>
              ستُستبدل الإعدادات الحالية بهذه النسخة فورًا مع حفظ نسخة احتياطية قبل الاسترجاع.
            </Text>
            <Text style={s.subLabel}>سبب الاسترجاع (إلزامي لسجل التدقيق)</Text>
            <TextInput
              value={reason}
              onChangeText={setReason}
              maxLength={300}
              placeholder="مثال: تراجع عن تعديل نص الشاشة الأولى"
              placeholderTextColor={PLACEHOLDER_COLOR}
              style={s.input}
            />
            <View style={s.actionsFooter}>
              <TouchableOpacity
                onPress={() => setTargetEntry(null)}
                style={s.secondaryBtn}
              >
                <Text style={s.secondaryBtnText}>إلغاء</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={busy || reason.trim().length === 0 || !targetEntry}
                onPress={async () => {
                  if (!targetEntry || !reason.trim()) return;
                  const id = targetEntry.id;
                  const cleanReason = reason.trim();
                  setTargetEntry(null);
                  await onRollback(id, cleanReason);
                }}
                style={[s.primaryBtn, (busy || reason.trim().length === 0) && s.disabled]}
              >
                <Text style={s.primaryBtnText}>تأكيد الاستعادة</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const localStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    direction: "ltr",
    backgroundColor: "rgba(4,16,12,0.78)",
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.md,
  },
  modalCard: {
    width: "100%",
    maxWidth: 440,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    backgroundColor: APP_COLORS.ink,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
});
