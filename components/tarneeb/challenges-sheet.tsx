import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { RoyalBadgeArt } from "./royal-icons";

export function ChallengesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const appTheme = useAppTheme();
  const { daily, weekly, state } = useProgression();

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق ورقة التحديات"
          style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}
          onPress={onClose}
        />
        <View style={[styles.sheet, WEB_MODAL_SHEET_FRAME]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerTitles}>
              <Text style={styles.title}>تحديات اليوم</Text>
              <View style={styles.subtitleRow}>
                <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={14} />
                <Text style={styles.subtitle}>{state.streak} يوم · أكمل التحديات لكسب نقاط خبرة إضافية</Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق التحديات"
              hitSlop={TOUCH_SLOP}
              onPress={onClose}
              style={styles.closeButton}
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            {daily.map((item) => (
              <ChallengeRow
                key={item.id}
                title={item.def.title}
                progress={item.progress}
                target={item.def.target}
                xp={item.def.xp}
                completed={item.completed}
              />
            ))}

            {weekly && (
              <>
                <Text style={styles.sectionTitle}>تحدي الأسبوع</Text>
                <ChallengeRow
                  title={weekly.def.title}
                  progress={weekly.progress}
                  target={weekly.def.target}
                  xp={weekly.def.xp}
                  completed={weekly.completed}
                  weekly
                />
              </>
            )}
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إغلاق والعودة للرئيسية"
            onPress={onClose}
            style={({ pressed }) => [styles.doneButton, { backgroundColor: appTheme.colors.ink }, pressed && styles.pressed]}
          >
            <Text style={styles.doneText}>حسناً</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function ChallengeRow({
  title,
  progress,
  target,
  xp,
  completed,
  weekly = false,
}: {
  title: string;
  progress: number;
  target: number;
  xp: number;
  completed: boolean;
  weekly?: boolean;
}) {
  const appTheme = useAppTheme();
  const ratio = target > 0 ? Math.min(1, Math.max(0, progress / target)) : 0;
  return (
    <View style={[styles.rowCard, weekly && styles.rowCardWeekly, completed && [styles.rowCardDone, { borderColor: appTheme.chrome.memberActiveBorder }]]}>
      <View style={styles.rowTop}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={[styles.rowBadge, completed && styles.rowBadgeDone]}>
          {completed ? "مكتمل ✓" : `+${xp} XP`}
        </Text>
      </View>
      <View style={styles.rowProgressWrap}>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, completed && [styles.progressFillDone, { backgroundColor: appTheme.colors.pine }], { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
        <Text style={styles.progressText}>
          {progress} / {target}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 16,
    direction: "ltr",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,34,27,0.78)",
  },
  sheet: {
    width: "100%",
    maxWidth: 520,
    maxHeight: "82%",
    alignSelf: "center",
    backgroundColor: APP_COLORS.cream,
    borderRadius: 24,
    padding: 20,
    direction: "ltr",
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(82,99,92,0.35)",
    alignSelf: "center",
    marginBottom: 14,
  },
  header: {
    flexDirection: arabicRow(),
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 14,
    gap: 12,
  },
  headerTitles: {
    flex: 1,
    alignItems: "stretch",
  },
  title: {
    color: APP_COLORS.ink,
    fontSize: 20,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  subtitleRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  subtitle: {
    flex: 1,
    color: APP_COLORS.slate,
    fontSize: 12,
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(23,33,29,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: {
    color: APP_COLORS.ink,
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 26,
  },
  content: {
    gap: 10,
    paddingBottom: 8,
  },
  sectionTitle: {
    color: APP_COLORS.ink,
    fontSize: 15,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    marginTop: 8,
  },
  rowCard: {
    borderRadius: 14,
    padding: 12,
    backgroundColor: APP_COLORS.parchment,
    borderWidth: 1,
    borderColor: "rgba(23,33,29,0.14)",
    gap: 8,
  },
  rowCardWeekly: {
    borderColor: "rgba(212,175,55,0.55)",
    backgroundColor: "rgba(245,216,137,0.16)",
  },
  rowCardDone: {
    borderColor: "rgba(22,98,74,0.4)",
    backgroundColor: "rgba(217,238,228,0.45)",
  },
  rowTop: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  rowTitle: {
    flex: 1,
    color: APP_COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  rowBadge: {
    color: APP_COLORS.pine,
    fontSize: 12,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  rowBadgeDone: {
    color: APP_COLORS.ink,
  },
  rowProgressWrap: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
  },
  progressTrack: {
    flex: 1,
    height: 7,
    borderRadius: 999,
    backgroundColor: "rgba(23,33,29,0.10)",
    overflow: "hidden",
    flexDirection: arabicRow(),
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: APP_COLORS.gold,
  },
  progressFillDone: {
    backgroundColor: APP_COLORS.pine,
  },
  progressText: {
    color: APP_COLORS.slate,
    fontSize: 12,
    fontWeight: "700",
    fontFamily: APP_FONTS.regular,
    minWidth: 38,
    textAlign: "left",
  },
  doneButton: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: APP_COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
  },
  doneText: {
    color: APP_COLORS.cream,
    fontSize: 15,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  pressed: {
    opacity: 0.85,
  },
});
