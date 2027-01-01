import { useEffect, useState } from "react";
import {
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
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import type { AccountController } from "@/hooks/useAccountController";
import { useGame } from "@/lib/tarneeb/game-context";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { AvatarFramePicker } from "@/components/account/avatar-frame-picker";
import { AvatarPickerGrid } from "@/components/account/avatar-picker-grid";
import { GUEST_DEFAULT_AVATAR_KEY } from "@/lib/tarneeb/personas";
import { useWebModalEscape } from "@/hooks/useWebModalEscape";

export function ProfileEditorSheet({
  visible,
  controller,
  onClose,
}: {
  visible: boolean;
  controller: AccountController;
  onClose: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { settings, updateSettings } = useGame();
  const { level: progressionLevelInfo, setAvatarFrame } = useProgression();
  const remoteConfig = useRemoteGameConfig();
  const { grantedRewardIds } = usePlayerAccountLive();
  const [name, setName] = useState("");
  const [avatarKey, setAvatarKey] = useState<string>(GUEST_DEFAULT_AVATAR_KEY);
  const [avatarUri, setAvatarUri] = useState<string | undefined>();
  const [localError, setLocalError] = useState<string | null>(null);
  useWebModalEscape(visible, onClose);

  useEffect(() => {
    if (!visible) return;
    const profile = controller.snapshot.profile;
    setName(profile?.name ?? "");
    setAvatarKey(profile?.avatarKey ?? GUEST_DEFAULT_AVATAR_KEY);
    setAvatarUri(profile?.avatarUri);
    setLocalError(null);
  }, [controller.snapshot.profile, visible]);

  const save = async () => {
    if (controller.pendingAction === "profile") return;
    if (!name.trim()) {
      setLocalError("أدخل اسمًا للبروفايل أولًا.");
      return;
    }
    const ok = await controller.saveProfile({ name, avatarKey, avatarUri });
    if (ok) onClose();
  };

  return (
    <Modal transparent visible={visible} animationType={WEB_SAFE_MODAL_ANIMATION} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalRoot}>
        <Pressable accessibilityLabel="إغلاق تعديل البروفايل" onPress={onClose} style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]} />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: appTheme.chrome.modalSheetBg,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
              borderTopWidth: isTactile ? 2 : 1,
            },
            WEB_MODAL_SHEET_FRAME,
          ]}
        >
          <View style={[styles.handle, { backgroundColor: isTactile ? appTheme.surfaces.divider : appTheme.colors.gold }]} />
          <Text style={[styles.title, { color: appTheme.colors.cream }]}>تعديل البروفايل</Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text style={[styles.label, { color: accentText }]}>اسم اللاعب</Text>
            <TextInput
              accessibilityLabel="اسم اللاعب"
              value={name}
              onChangeText={setName}
              maxLength={30}
              placeholder="اسم اللاعب"
              placeholderTextColor={appTheme.colors.mint}
              style={[
                styles.input,
                {
                  color: appTheme.colors.cream,
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.08)",
                  borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(255,248,231,0.25)",
                  borderWidth: isTactile ? 1.5 : 1,
                },
              ]}
            />
            <Text style={[styles.label, { color: accentText }]}>الصورة الرمزية</Text>
            <AvatarPickerGrid
              audience="member"
              selectedKey={avatarKey}
              customUri={avatarUri}
              uploadAccessibilityLabel="اختيار صورة مخصصة"
              onSelectKey={(key) => {
                setAvatarKey(key);
                setAvatarUri(undefined);
              }}
              onPickLocalPhoto={() => {
                void pickCustomAvatar().then((uri) => {
                  if (uri) setAvatarUri(uri);
                });
              }}
            />
            <Text style={[styles.localHint, { color: appTheme.colors.mint }]}>الصورة المخصصة تبقى على هذا الجهاز فقط، أما الصور المدمجة وإضافات الإدارة فتتزامن مع حسابك.</Text>
            <AvatarFramePicker
              selected={settings.avatarFrame}
              level={progressionLevelInfo.level}
              rewardOverrides={remoteConfig.config.progression.unlockMatrix.rewardOverrides}
              grantedRewardIds={grantedRewardIds}
              onSelect={(avatarFrame) => {
                updateSettings({ avatarFrame });
                setAvatarFrame(avatarFrame);
              }}
            />
            {localError && <Text accessibilityLiveRegion="polite" style={[styles.error, { color: appTheme.colors.dangerSoft }]}>{localError}</Text>}
          </ScrollView>
          <View style={[styles.actions, { borderTopColor: appTheme.surfaces.divider }]}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="إلغاء تعديل البروفايل"
              onPress={onClose}
              style={[
                styles.secondaryButton,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.08)",
                  borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(255,248,231,0.24)",
                  borderWidth: isTactile ? 1.5 : 1,
                  borderBottomWidth: isTactile ? 3 : 1,
                },
              ]}
            >
              <Text style={[styles.secondaryText, { color: appTheme.colors.cream }]}>إلغاء</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="حفظ البروفايل"
              accessibilityState={{ busy: controller.pendingAction === "profile", disabled: controller.pendingAction === "profile" }}
              disabled={controller.pendingAction === "profile"}
              onPress={() => void save()}
              style={[
                styles.primaryButton,
                { backgroundColor: appTheme.colors.gold },
                isTactile && { borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: appTheme.style.cardBorderColor },
                controller.pendingAction === "profile" && styles.disabled,
              ]}
            >
              <Text style={[styles.primaryText, { color: appTheme.colors.night }]}>{controller.pendingAction === "profile" ? "جارٍ الحفظ…" : "حفظ"}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(5,25,18,0.72)" },
  sheet: { maxHeight: "82%", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 24, backgroundColor: APP_COLORS.ink, borderTopWidth: 1, borderColor: APP_COLORS.gold },
  handle: { alignSelf: "center", width: 42, height: 4, borderRadius: 2, backgroundColor: APP_COLORS.gold, marginBottom: 10 },
  title: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  content: { paddingTop: 14, paddingBottom: 18, gap: 8 },
  label: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: 12, color: APP_COLORS.cream, backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.25)", textAlign: "right", writingDirection: "rtl" },
  avatarRow: { flexDirection: arabicRow(), gap: 10 },
  avatarChoice: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 2, borderColor: "transparent", backgroundColor: "rgba(255,248,231,0.08)" },
  avatarChoiceActive: { borderColor: APP_COLORS.gold },
  avatarImage: { width: "100%", height: "100%" },
  upload: { color: APP_COLORS.gold, fontSize: 22, fontWeight: "900" },
  localHint: { color: APP_COLORS.mint, fontSize: 11, writingDirection: "rtl" },
  error: { color: APP_COLORS.dangerSoft, fontSize: 12, writingDirection: "rtl" },
  actions: { flexDirection: arabicRow(), gap: 10, borderTopWidth: 1, borderTopColor: "rgba(255,248,231,0.12)", paddingTop: 12 },
  primaryButton: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  primaryText: { color: APP_COLORS.night, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  secondaryButton: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)" },
  secondaryText: { color: APP_COLORS.cream, fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  disabled: { opacity: 0.5 },
});
