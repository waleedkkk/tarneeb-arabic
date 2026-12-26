import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { RoyalSvgIcon } from "@/components/tarneeb/royal-icons";
import { RoyalCardChrome, RoyalScreenBackdrop } from "@/components/ui/royal-screen-shell";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS, APP_SURFACES } from "@/lib/tarneeb/theme-tokens";
import { getHomeLogoAsset } from "@/lib/tarneeb/ui-art";
import { useEffectiveViewportWidth } from "@/lib/tarneeb/viewport-width";

interface WelcomeAuthGateProps {
  onOpenAuth: (mode: "login" | "register") => void;
  onContinueAsGuest: () => void;
  /** عند التعطيل من لوحة الإدارة يُخفى خيار الضيف (لا تُحذف الجلسة الحالية). */
  guestEnabled?: boolean;
  /** عند التعطيل من لوحة الإدارة يُخفى زر إنشاء الحساب. */
  registrationEnabled?: boolean;
}

export function WelcomeAuthGate({ onOpenAuth, onContinueAsGuest, guestEnabled = true, registrationEnabled = true }: WelcomeAuthGateProps) {
  const { height } = useEffectiveViewportWidth();
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { config } = useRemoteGameConfig();
  const welcome = config.ui.welcomeGate;
  const logoSize = Math.min(168, Math.max(118, Math.round(height * 0.2)));
  const logoSource = getHomeLogoAsset(appTheme.id) ?? require("@/assets/images/tarneeb-home-logo.png");

  return (
    <SafeAreaView edges={["top", "left", "right", "bottom"]} style={[styles.safe, { backgroundColor: appTheme.colors.ink }]}>
      <RoyalScreenBackdrop />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        <View style={styles.hero}>
          <View style={[styles.eyebrowPill, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
            <Text style={[styles.eyebrowText, { color: accentText }]}>{welcome.eyebrow}</Text>
          </View>
          <Image
            source={logoSource}
            style={[styles.logo, { width: logoSize, height: logoSize }]}
            resizeMode="contain"
            accessibilityLabel="شعار طرنيب"
          />
          <Text style={[styles.title, { color: appTheme.colors.cream }]}>{welcome.title}</Text>
          {welcome.subtitle.trim().length > 0 ? (
            <Text style={[styles.subtitle, { color: appTheme.colors.mint }]}>{welcome.subtitle}</Text>
          ) : null}
        </View>

        <View
          style={[
            styles.benefitsCard,
            {
              backgroundColor: appTheme.surfaces.cardSurfaceElevated,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorderStrong,
              borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1,
              borderBottomWidth: isTactile ? appTheme.style.cardBottomLedgeWidth : 1,
              borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.cardBorderStrong,
              borderRadius: appTheme.style.cardRadius,
              shadowColor: appTheme.surfaces.cardShadow,
            },
          ]}
        >
          <RoyalCardChrome borderRadius={appTheme.style.cardRadius} />
          {welcome.benefits.map((item, idx) => (
            <View key={`${idx}-${item.text}`} style={styles.benefitRow}>
              <View style={[styles.benefitIconBadge, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
                <RoyalSvgIcon name={item.icon} size={15} color={isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldBright} />
              </View>
              <Text style={[styles.benefitText, { color: appTheme.colors.cream }]}>{item.text}</Text>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          {registrationEnabled ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={welcome.registerBtnLabel || "إنشاء حساب جديد"}
              activeOpacity={0.85}
              onPress={() => onOpenAuth("register")}
              style={[
                styles.primaryButton,
                { backgroundColor: appTheme.colors.gold },
                isTactile && { borderWidth: 1.5, borderBottomWidth: 4, borderColor: appTheme.style.cardBorderColor, shadowOpacity: 0.12 },
              ]}
            >
              <Text style={[styles.primaryButtonText, { color: appTheme.colors.night }]}>{welcome.registerBtnLabel || "إنشاء حساب جديد"}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={[styles.registrationPausedText, { color: appTheme.colors.mint }]}>{welcome.registrationPausedMessage}</Text>
          )}

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={welcome.loginBtnLabel || "تسجيل الدخول"}
            activeOpacity={0.85}
            onPress={() => onOpenAuth("login")}
            style={[
              styles.secondaryButton,
              {
                backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
                borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
                borderBottomWidth: isTactile ? 3.5 : 1.4,
              },
            ]}
          >
            <Text style={[styles.secondaryButtonText, { color: accentText }]}>{welcome.loginBtnLabel || "تسجيل الدخول"}</Text>
          </TouchableOpacity>

          {guestEnabled ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={welcome.guestBtnLabel || "الدخول كضيف"}
              activeOpacity={0.82}
              onPress={onContinueAsGuest}
              style={[
                styles.guestButton,
                {
                  backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                  borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
                },
              ]}
            >
              <Text style={[styles.guestButtonText, { color: appTheme.colors.cream }]}>{welcome.guestBtnLabel || "الدخول كضيف"}</Text>
              {welcome.guestBtnHint.trim().length > 0 ? (
                <Text style={[styles.guestButtonHint, { color: appTheme.colors.mint }]}>{welcome.guestBtnHint}</Text>
              ) : null}
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: APP_COLORS.ink,
    overflow: "hidden",
    direction: "ltr",
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 24,
    gap: 18,
  },
  hero: {
    alignItems: "center",
    paddingTop: 8,
  },
  eyebrowPill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
    marginBottom: 14,
  },
  eyebrowText: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
    textAlign: "center",
  },
  logo: {
    marginBottom: 14,
  },
  title: {
    color: APP_COLORS.cream,
    fontSize: 25,
    lineHeight: 34,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  subtitle: {
    color: APP_COLORS.mint,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
    textAlign: "center",
    writingDirection: "rtl",
    marginTop: 8,
    maxWidth: 320,
  },
  benefitsCard: {
    position: "relative",
    overflow: "hidden",
    backgroundColor: APP_SURFACES.cardSurface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorderStrong,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  benefitRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 11,
  },
  benefitIconBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  benefitText: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  actions: {
    gap: 11,
  },
  primaryButton: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 12,
    shadowColor: "#000",
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  primaryButtonText: {
    color: APP_COLORS.night,
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  secondaryButton: {
    minHeight: 50,
    borderRadius: 16,
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderWidth: 1.4,
    borderColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  secondaryButtonText: {
    color: APP_COLORS.goldPale,
    fontSize: 15.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  guestButton: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderWidth: 1,
    borderColor: APP_SURFACES.pillBorder,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 9,
    gap: 2,
  },
  registrationPausedText: {
    color: APP_COLORS.mint,
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: "center",
    writingDirection: "rtl",
    paddingHorizontal: 8,
  },
  guestButtonText: {
    color: APP_COLORS.cream,
    fontSize: 14.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  guestButtonHint: {
    color: APP_COLORS.mint,
    fontSize: 11.5,
    fontWeight: "600",
    textAlign: "center",
    writingDirection: "rtl",
    opacity: 0.88,
  },
});
