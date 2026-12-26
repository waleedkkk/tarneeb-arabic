import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { arabicRow } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";
import { usePwaInstall } from "@/lib/pwa/use-pwa-install";

/**
 * بانر تثبيت PWA عربي — يظهر على الشاشة الرئيسية فقط (قبل المباراة)،
 * ولا يقاطع اللعب أبدًا. نفس ألوان وخطوط وحواف Design System.
 */
export function PwaInstallBanner() {
  const appTheme = useAppTheme();
  const { visible, mode, install, dismiss } = usePwaInstall();
  if (!visible) return null;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: appTheme.chrome.homeCardBg,
          borderColor: appTheme.surfaces.cardBorderStrong,
        },
      ]}
      accessibilityRole="alert"
      accessibilityLabel="تثبيت تطبيق طرنيب"
    >
      <View style={styles.row}>
        <Text style={styles.icon} accessibilityElementsHidden>
          🎴
        </Text>
        <View style={styles.texts}>
          <Text style={styles.title}>ثبّت طرنيب على هاتفك</Text>
          {mode === "prompt" ? (
            <Text style={[styles.body, { color: appTheme.colors.mint }]}>افتح اللعبة بسرعة من الشاشة الرئيسية مثل أي تطبيق.</Text>
          ) : mode === "ios" ? (
            <Text style={[styles.body, { color: appTheme.colors.mint }]}>
              من زر المشاركة اختر «إضافة إلى الشاشة الرئيسية» لتظهر أيقونة طرنيب على هاتفك.
            </Text>
          ) : (
            <Text style={[styles.body, { color: appTheme.colors.mint }]}>
              من قائمة المتصفح (⋮) اختر «تثبيت التطبيق» لتظهر أيقونة طرنيب على شاشتك الرئيسية.
            </Text>
          )}
        </View>
      </View>
      <View style={styles.actions}>
        {mode === "prompt" ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="تثبيت تطبيق طرنيب"
            activeOpacity={0.82}
            onPress={install}
            style={styles.primary}
          >
            <Text style={styles.primaryText}>تثبيت</Text>
          </TouchableOpacity>
        ) : mode === "ios" ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="فهمت، إغلاق"
            activeOpacity={0.82}
            onPress={dismiss}
            style={styles.primary}
          >
            <Text style={styles.primaryText}>مشاركة ← إضافة للرئيسية</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="فهمت، إغلاق"
            activeOpacity={0.82}
            onPress={dismiss}
            style={styles.primary}
          >
            <Text style={styles.primaryText}>⋮ ← تثبيت التطبيق</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={mode === "prompt" ? "تأجيل التثبيت" : "فهمت، إغلاق"}
          activeOpacity={0.82}
          onPress={dismiss}
          style={[styles.secondary, { backgroundColor: appTheme.surfaces.accentSoft }]}
        >
          <Text style={styles.secondaryText}>{mode === "prompt" ? "لاحقًا" : "فهمت"}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.45)",
    backgroundColor: "rgba(22,98,74,0.45)",
    padding: SPACING.md,
    marginTop: SPACING.sm,
  },
  row: { flexDirection: arabicRow(), alignItems: "center", gap: 10 },
  icon: { fontSize: 30 },
  texts: { flex: 1 },
  title: {
    color: APP_COLORS.cream,
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "right",
    writingDirection: "rtl",
  },
  body: {
    color: APP_COLORS.mint,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 3,
    textAlign: "right",
    writingDirection: "rtl",
  },
  actions: { flexDirection: arabicRow(), gap: 8, marginTop: 12 },
  primary: {
    flex: 1,
    minHeight: 48,
    borderRadius: 13,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryText: {
    color: APP_COLORS.night,
    fontSize: 15,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
  secondary: {
    minHeight: 48,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: APP_COLORS.gold,
    backgroundColor: "rgba(227,179,65,0.18)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  secondaryText: {
    color: APP_COLORS.goldPale,
    fontSize: 14,
    fontWeight: "900",
    writingDirection: "rtl",
  },
});
