import { usePathname } from "expo-router";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { arabicRow } from "@/lib/rtl-style";
import { resolvePwaStatusBannerKind, usePwaStatus } from "@/lib/pwa/use-pwa-status";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useOptionalGame } from "@/lib/tarneeb/game-context";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";

/**
 * شريط علوي لطيف وغير معطّل للعب يعرض:
 * 1) إشعار توفر تحديث جديد لنسخة PWA مع زر «حدّث الآن»
 * 2) حالة تطبيق التحديث
 * 3) شارة هادئة لوضع الأوفلاين خارج طور اللعب الفعلي
 */
export function PwaStatusBanner() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const pathname = usePathname();
  const {
    updateStatus,
    isOffline,
    offlineNoticeVisible,
    dismissedUpdate,
    activateUpdate,
    dismissUpdate,
  } = usePwaStatus();
  const game = useOptionalGame();
  const insets = useSafeAreaInsets();
  const phase = game?.state.phase;
  const isInActiveMatch = Boolean(phase && phase !== "home");
  const hideOfflineInPlay = phase === "playing" || phase === "trickResult";

  const kind = resolvePwaStatusBannerKind({
    updateStatus,
    isOffline,
    offlineNoticeVisible,
    dismissedUpdate,
    hideOfflineInPlay,
  });

  if (pathname?.startsWith("/admin") || !kind) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.overlay,
        { bottom: Math.max(insets.bottom, 10) + (isInActiveMatch ? 12 : 84) },
      ]}
    >
      {kind === "update" ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            styles.updateBanner,
            {
              backgroundColor: isTactile ? appTheme.chrome.hudStrongBg : appTheme.colors.deepGreen,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
              borderWidth: isTactile ? 1.5 : 1,
              borderBottomWidth: isTactile ? 3.5 : 1,
              shadowColor: appTheme.surfaces.cardShadow,
              shadowOpacity: isTactile ? 0.14 : 0.36,
            },
          ]}
        >
          <View style={[styles.updateDot, { backgroundColor: appTheme.colors.gold }]} />
          <Text style={[styles.updateText, { color: appTheme.colors.cream }]} numberOfLines={1}>
            تحديث جديد جاهز لطرنيب
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="حدّث الآن"
            activeOpacity={0.85}
            onPress={activateUpdate}
            style={[
              styles.updateButton,
              { backgroundColor: appTheme.colors.gold },
              isTactile && { borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: appTheme.style.cardBorderColor },
            ]}
          >
            <Text style={[styles.updateButtonText, { color: appTheme.colors.night }]}>حدّث الآن</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="إغلاق إشعار التحديث"
            hitSlop={TOUCH_SLOP}
            activeOpacity={0.8}
            onPress={dismissUpdate}
            style={[
              styles.dismissButton,
              {
                backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.1)",
              },
            ]}
          >
            <Text style={[styles.dismissText, { color: appTheme.colors.cream }]}>×</Text>
          </TouchableOpacity>
        </View>
      ) : kind === "activating" ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[
            styles.banner,
            styles.updateBanner,
            {
              backgroundColor: isTactile ? appTheme.chrome.hudStrongBg : appTheme.colors.deepGreen,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
              borderWidth: isTactile ? 1.5 : 1,
              borderBottomWidth: isTactile ? 3.5 : 1,
              shadowColor: appTheme.surfaces.cardShadow,
              shadowOpacity: isTactile ? 0.14 : 0.36,
            },
          ]}
        >
          <Text style={[styles.updateText, { color: appTheme.colors.cream }]}>جارٍ تطبيق التحديث…</Text>
        </View>
      ) : (
        <View
          accessibilityRole="text"
          accessibilityLiveRegion="polite"
          style={[
            styles.offlinePill,
            {
              backgroundColor: appTheme.chrome.hudStrongBg,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
              borderWidth: isTactile ? 1.5 : 1,
              borderBottomWidth: isTactile ? 3 : 1,
            },
          ]}
        >
          <View style={[styles.offlineDot, { backgroundColor: appTheme.colors.mint }]} />
          <Text style={[styles.offlineText, { color: appTheme.colors.mintPale }]}>وضع الأوفلاين · لعبك محفوظ محليًا</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 900,
    alignItems: "center",
    direction: "ltr",
  },
  banner: {
    width: "100%",
    maxWidth: 420,
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
    shadowColor: APP_COLORS.night,
    shadowOpacity: 0.36,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  updateBanner: {
    backgroundColor: APP_COLORS.deepGreen,
    borderColor: APP_COLORS.gold,
  },
  updateDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: APP_COLORS.gold,
  },
  updateText: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 12.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "right",
    writingDirection: "rtl",
  },
  updateButton: {
    minHeight: 30,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  updateButtonText: {
    color: APP_COLORS.night,
    fontSize: 11.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
  dismissButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,248,231,0.1)",
  },
  dismissText: {
    color: APP_COLORS.cream,
    fontSize: 16,
    fontWeight: "800",
    lineHeight: 18,
  },
  offlinePill: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(9,34,27,0.92)",
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.34)",
  },
  offlineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: APP_COLORS.mint,
  },
  offlineText: {
    color: APP_COLORS.mintPale,
    fontSize: 11,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
});
