import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";

import { RoyalSvgIcon } from "@/components/tarneeb/royal-icons";
import { resolveStandaloneAdminUrl } from "@/lib/admin-navigation";
import { rtlTextAlign } from "@/lib/rtl-style";
import { APP_COLORS, APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";

export default function AdminLauncherScreen() {
  const launchedRef = useRef(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const adminUrl = resolveStandaloneAdminUrl();

  const launchBrowser = useCallback(async () => {
    setOpenError(null);
    if (Platform.OS === "web" && typeof window !== "undefined" && window.location) {
      window.location.assign("/admin");
      return;
    }
    try {
      await Linking.openURL(adminUrl);
    } catch {
      setOpenError("تعذر فتح المتصفح تلقائيًا. انسخ الرابط وافتحه يدويًا.");
    }
  }, [adminUrl]);

  useEffect(() => {
    if (Platform.OS === "web" && typeof window !== "undefined" && window.location) {
      window.location.assign("/admin");
      return;
    }
    if (!launchedRef.current) {
      launchedRef.current = true;
      void launchBrowser();
    }
  }, [launchBrowser]);

  if (Platform.OS === "web") {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
        <View style={styles.wrap}>
          <Text style={styles.subtitle}>جارٍ الانتقال إلى لوحة الإدارة المستقلة…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
      <View style={styles.wrap}>
        <View style={styles.card}>
          <View style={styles.iconBadge}>
            <RoyalSvgIcon name="settings" size={26} color={APP_COLORS.goldPale} />
          </View>
          <Text style={styles.title}>لوحة إدارة طرنيب المستقلة</Text>
          <Text style={styles.subtitle}>
            تعمل لوحة الإدارة الآن كتطبيق ويب مستقل وخفيف لضمان أسرع أداء وتحديث فوري دون الحاجة لبناء APK جديد.
          </Text>
          <View style={styles.urlBox}>
            <Text style={styles.urlText} selectable>
              {adminUrl}
            </Text>
          </View>
          {openError ? <Text style={styles.errorText}>{openError}</Text> : null}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="فتح لوحة الإدارة في المتصفح"
            onPress={() => void launchBrowser()}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>فتح لوحة الإدارة في المتصفح</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="العودة إلى اللعبة"
            onPress={() => router.replace("/")}
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>العودة إلى اللعبة</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: APP_COLORS.night,
    direction: "ltr",
  },
  wrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.md,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: APP_COLORS.ink,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: APP_COLORS.gold,
    padding: SPACING.lg,
    gap: SPACING.sm,
    alignItems: "stretch",
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    backgroundColor: APP_COLORS.deepGreen,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 19,
    fontFamily: APP_FONTS.extraBold,
    fontWeight: "900",
    textAlign: "center",
  },
  subtitle: {
    color: APP_COLORS.mint,
    fontSize: 13.5,
    lineHeight: 21,
    fontFamily: APP_FONTS.regular,
    textAlign: "center",
  },
  urlBox: {
    backgroundColor: APP_COLORS.deepGreen,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: APP_COLORS.pine,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  urlText: {
    color: APP_COLORS.cream,
    fontSize: 12.5,
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "ltr",
  },
  errorText: {
    color: APP_COLORS.dangerSoft,
    fontSize: 12.5,
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  primaryBtn: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.md,
  },
  primaryBtnText: {
    color: APP_COLORS.night,
    fontSize: 14,
    fontFamily: APP_FONTS.extraBold,
    fontWeight: "900",
  },
  secondaryBtn: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: APP_COLORS.pine,
    backgroundColor: APP_COLORS.deepGreen,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.md,
  },
  secondaryBtnText: {
    color: APP_COLORS.cream,
    fontSize: 13.5,
    fontFamily: APP_FONTS.bold,
  },
});
