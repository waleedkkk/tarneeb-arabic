import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { arabicRow } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";
import { usePwaInstall } from "@/lib/pwa/use-pwa-install";

/**
 * بانر تثبيت PWA عربي — يظهر على الشاشة الرئيسية فقط (قبل المباراة)،
 * ولا يقاطع اللعب أبدًا. نفس ألوان وخطوط وحواف Design System.
 */
export function PwaInstallBanner() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const { visible, mode, install, dismiss } = usePwaInstall();
  if (!visible) return null;

  const primaryButtonStyle = [
    styles.primary,
    { backgroundColor: appTheme.colors.gold },
    isTactile && {
      borderWidth: 1.5,
      borderBottomWidth: 3.5,
      borderColor: appTheme.style.cardBorderColor,
      borderBottomColor: appTheme.colors.goldDeep,
    },
  ];
  const primaryTextStyle = [styles.primaryText, { color: appTheme.colors.night }];

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: appTheme.chrome.homeCardBg,
          borderRadius: appTheme.style.cardRadius,
          borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1,
          borderBottomWidth: isTactile ? appTheme.style.cardBottomLedgeWidth : 1,
          borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorderStrong,
          borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.cardBorderStrong,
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
          <Text style={[styles.title, { color: appTheme.colors.cream }]}>ثبّت طرنيب على هاتفك</Text>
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
            style={primaryButtonStyle}
          >
            <Text style={primaryTextStyle}>تثبيت</Text>
          </TouchableOpacity>
        ) : mode === "ios" ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="فهمت، إغلاق"
            activeOpacity={0.82}
            onPress={dismiss}
            style={primaryButtonStyle}
          >
            <Text style={primaryTextStyle}>مشاركة ← إضافة للرئيسية</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="فهمت، إغلاق"
            activeOpacity={0.82}
            onPress={dismiss}
            style={primaryButtonStyle}
          >
            <Text style={primaryTextStyle}>⋮ ← تثبيت التطبيق</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={mode === "prompt" ? "تأجيل التثبيت" : "فهمت، إغلاق"}
          activeOpacity={0.82}
          onPress={dismiss}
          style={[
            styles.secondary,
            {
              backgroundColor: appTheme.surfaces.accentSoft,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
            },
          ]}
        >
          <Text style={[styles.secondaryText, { color: appTheme.colors.goldPale }]}>
            {mode === "prompt" ? "لاحقًا" : "فهمت"}
          </Text>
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
    padding: SPACING.md,
    marginTop: SPACING.sm,
  },
  row: { flexDirection: arabicRow(), alignItems: "center", gap: 10 },
  icon: { fontSize: 30 },
  texts: { flex: 1 },
  title: {
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "right",
    writingDirection: "rtl",
  },
  body: {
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
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
  secondary: {
    minHeight: 48,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: "900",
    writingDirection: "rtl",
  },
});
