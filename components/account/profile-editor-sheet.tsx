import { useEffect, useState } from "react";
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
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import type { AccountController } from "@/hooks/useAccountController";
import { useGame } from "@/lib/tarneeb/game-context";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { AvatarFramePicker } from "@/components/account/avatar-frame-picker";

export function ProfileEditorSheet({
  visible,
  controller,
  onClose,
}: {
  visible: boolean;
  controller: AccountController;
  onClose: () => void;
}) {
  const { settings, updateSettings } = useGame();
  const { level: progressionLevelInfo } = useProgression();
  const remoteConfig = useRemoteGameConfig();
  const { grantedRewardIds } = usePlayerAccountLive();
  const [name, setName] = useState("");
  const [avatarKey, setAvatarKey] = useState("male");
  const [avatarUri, setAvatarUri] = useState<string | undefined>();
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const profile = controller.snapshot.profile;
    setName(profile?.name ?? "");
    setAvatarKey(profile?.avatarKey ?? "male");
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
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalRoot}>
        <Pressable accessibilityLabel="إغلاق تعديل البروفايل" onPress={onClose} style={styles.backdrop} />
        <View accessibilityViewIsModal style={[styles.sheet, WEB_MODAL_SHEET_FRAME]}>
          <View style={styles.handle} />
          <Text style={styles.title}>تعديل البروفايل</Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text style={styles.label}>اسم اللاعب</Text>
            <TextInput
              accessibilityLabel="اسم اللاعب"
              value={name}
              onChangeText={setName}
              maxLength={30}
              placeholder="اسم اللاعب"
              placeholderTextColor={APP_COLORS.slate}
              style={styles.input}
            />
            <Text style={styles.label}>الصورة</Text>
            <View style={styles.avatarRow}>
              {(["male", "female"] as const).map((key) => (
                <TouchableOpacity
                  key={key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: !avatarUri && avatarKey === key }}
                  accessibilityLabel={key === "male" ? "صورة رجل" : "صورة امرأة"}
                  onPress={() => {
                    setAvatarKey(key);
                    setAvatarUri(undefined);
                  }}
                  style={[styles.avatarChoice, !avatarUri && avatarKey === key && styles.avatarChoiceActive]}
                >
                  <Image source={key === "male" ? require("../../assets/images/avatars/default-man.jpg") : require("../../assets/images/avatars/default-woman.jpg")} style={styles.avatarImage} />
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="اختيار صورة مخصصة"
                onPress={() => {
                  void pickCustomAvatar().then((uri) => {
                    if (uri) setAvatarUri(uri);
                  });
                }}
                style={[styles.avatarChoice, avatarUri && styles.avatarChoiceActive]}
              >
                {avatarUri ? <Image source={{ uri: avatarUri }} style={styles.avatarImage} /> : <Text style={styles.upload}>＋</Text>}
              </TouchableOpacity>
            </View>
            <Text style={styles.localHint}>الصورة المخصصة تبقى على هذا الجهاز فقط.</Text>
            <AvatarFramePicker
              selected={settings.avatarFrame}
              level={progressionLevelInfo.level}
              rewardOverrides={remoteConfig.config.progression.unlockMatrix.rewardOverrides}
              grantedRewardIds={grantedRewardIds}
              onSelect={(avatarFrame) => updateSettings({ avatarFrame })}
            />
            {localError && <Text accessibilityLiveRegion="polite" style={styles.error}>{localError}</Text>}
          </ScrollView>
          <View style={styles.actions}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="إلغاء تعديل البروفايل" onPress={onClose} style={styles.secondaryButton}>
              <Text style={styles.secondaryText}>إلغاء</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="حفظ البروفايل"
              accessibilityState={{ busy: controller.pendingAction === "profile", disabled: controller.pendingAction === "profile" }}
              disabled={controller.pendingAction === "profile"}
              onPress={() => void save()}
              style={[styles.primaryButton, controller.pendingAction === "profile" && styles.disabled]}
            >
              <Text style={styles.primaryText}>{controller.pendingAction === "profile" ? "جارٍ الحفظ…" : "حفظ"}</Text>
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
  error: { color: APP_COLORS.danger, fontSize: 12, writingDirection: "rtl" },
  actions: { flexDirection: arabicRow(), gap: 10, borderTopWidth: 1, borderTopColor: "rgba(255,248,231,0.12)", paddingTop: 12 },
  primaryButton: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  primaryText: { color: APP_COLORS.night, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  secondaryButton: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)" },
  secondaryText: { color: APP_COLORS.cream, fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  disabled: { opacity: 0.5 },
});
