import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { RoyalSvgIcon } from "@/components/tarneeb/royal-icons";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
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
  const { config } = useRemoteGameConfig();
  const welcome = config.ui.welcomeGate;
  const logoSize = Math.min(168, Math.max(118, Math.round(height * 0.2)));

  return (
    <SafeAreaView edges={["top", "left", "right", "bottom"]} style={styles.safe}>
      <View pointerEvents="none" style={styles.ambientTop} />
      <View pointerEvents="none" style={styles.ambientBottom} />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        <View style={styles.hero}>
          <View style={styles.eyebrowPill}>
            <Text style={styles.eyebrowText}>{welcome.eyebrow}</Text>
          </View>
          <Image
            source={require("@/assets/images/tarneeb-home-logo.png")}
            style={[styles.logo, { width: logoSize, height: logoSize }]}
            resizeMode="contain"
            accessibilityLabel="شعار طرنيب"
          />
          <Text style={styles.title}>{welcome.title}</Text>
          {welcome.subtitle.trim().length > 0 ? (
            <Text style={styles.subtitle}>{welcome.subtitle}</Text>
          ) : null}
        </View>

        <View style={styles.benefitsCard}>
          {welcome.benefits.map((item, idx) => (
            <View key={`${idx}-${item.text}`} style={styles.benefitRow}>
              <View style={styles.benefitIconBadge}>
                <RoyalSvgIcon name={item.icon} size={15} color={APP_COLORS.goldBright} />
              </View>
              <Text style={styles.benefitText}>{item.text}</Text>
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
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>{welcome.registerBtnLabel || "إنشاء حساب جديد"}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.registrationPausedText}>{welcome.registrationPausedMessage}</Text>
          )}

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={welcome.loginBtnLabel || "تسجيل الدخول"}
            activeOpacity={0.85}
            onPress={() => onOpenAuth("login")}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>{welcome.loginBtnLabel || "تسجيل الدخول"}</Text>
          </TouchableOpacity>

          {guestEnabled ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={welcome.guestBtnLabel || "الدخول كضيف"}
              activeOpacity={0.82}
              onPress={onContinueAsGuest}
              style={styles.guestButton}
            >
              <Text style={styles.guestButtonText}>{welcome.guestBtnLabel || "الدخول كضيف"}</Text>
              {welcome.guestBtnHint.trim().length > 0 ? (
                <Text style={styles.guestButtonHint}>{welcome.guestBtnHint}</Text>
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
    direction: "ltr",
  },
  ambientTop: {
    position: "absolute",
    top: -110,
    right: -70,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(227, 179, 65, 0.11)",
  },
  ambientBottom: {
    position: "absolute",
    bottom: -120,
    left: -80,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: "rgba(20, 92, 66, 0.28)",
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
    backgroundColor: "rgba(227, 179, 65, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.36)",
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
    backgroundColor: "rgba(10, 42, 32, 0.78)",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.28)",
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
    backgroundColor: "rgba(227, 179, 65, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.35)",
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
    color: APP_COLORS.ink,
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  secondaryButton: {
    minHeight: 50,
    borderRadius: 16,
    backgroundColor: "rgba(15, 58, 44, 0.92)",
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
    backgroundColor: "rgba(255, 248, 231, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(158, 224, 198, 0.28)",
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
