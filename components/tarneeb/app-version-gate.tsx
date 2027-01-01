import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { router, usePathname } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Linking, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { getUserInfo } from "@/lib/_core/auth";
import { openAdminRoute } from "@/lib/admin-navigation";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";
import { isStaffRole } from "@/shared/admin-rbac";
import { isSafeHttpsUrl, resolveAppUpdateStatus } from "@/shared/game-admin-runtime";

const DISMISSED_VERSION_KEY = "tarneeb.dismissed_update_version.v1";

/**
 * بوابة إصدارات التطبيق (LiveOps V4):
 * - تعمل على التطبيق الأصلي (Android/iOS) فقط؛ نسخة الويب تتحدث تلقائيًا عند النشر.
 * - تتجاوز مسار `/admin` والمشرفين المسجلين حتى لا يُحبس المشرف.
 */
export function AppVersionGate({ children }: { children: ReactNode }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { config } = useRemoteGameConfig();
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [loadedDismiss, setLoadedDismiss] = useState(Platform.OS === "web");

  useEffect(() => {
    if (Platform.OS === "web") return;
    let active = true;
    void Promise.all([
      getUserInfo().catch(() => null),
      AsyncStorage.getItem(DISMISSED_VERSION_KEY).catch(() => null),
    ]).then(([user, dismissed]) => {
      if (!active) return;
      setIsAdmin(isStaffRole(user?.role));
      setDismissedVersion(dismissed);
      setLoadedDismiss(true);
    });
    return () => {
      active = false;
    };
  }, [pathname, config.appVersion.latestVersion, config.appVersion.updateMode]);

  if (Platform.OS === "web" || pathname === "/admin" || isAdmin) {
    return <>{children}</>;
  }

  const currentVersion = Constants.expoConfig?.version ?? "1.0.48";
  const status = resolveAppUpdateStatus(config.appVersion, currentVersion);
  const canOpenDownload = isSafeHttpsUrl(config.appVersion.androidDownloadUrl);

  const openDownload = () => {
    if (!canOpenDownload) return;
    void Linking.openURL(config.appVersion.androidDownloadUrl).catch(() => undefined);
  };

  const cardSurfaceStyle = {
    backgroundColor: appTheme.surfaces.cardSurfaceElevated,
    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
    borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1,
    borderBottomWidth: isTactile ? appTheme.style.cardBottomLedgeWidth : 1,
    borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.colors.gold,
    borderRadius: appTheme.style.cardRadius,
  };
  const primaryBtnStyle = {
    backgroundColor: appTheme.colors.gold,
    ...(isTactile ? { borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: appTheme.style.cardBorderColor } : null),
  };
  const secondaryBtnStyle = {
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine,
    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
    borderWidth: isTactile ? 1.5 : 1,
    borderBottomWidth: isTactile ? 3 : 1,
  };

  if (status === "force") {
    return (
      <View style={[styles.safe, { backgroundColor: appTheme.colors.ink }]}>
        <View style={[styles.card, cardSurfaceStyle, { backgroundColor: appTheme.surfaces.cardSurfaceElevated }]}>
          <Text style={[styles.kicker, { color: accentText }]}>إصدار {config.appVersion.latestVersion}</Text>
          <Text style={[styles.title, { color: appTheme.colors.cream }]}>يتوفر تحديث مطلوب للتطبيق</Text>
          <Text style={[styles.message, { color: appTheme.colors.mint }]}>
            {config.appVersion.releaseNotes.trim() ||
              `إصدارك الحالي (${currentVersion}) أقدم من الحد الأدنى المدعوم (${config.appVersion.minSupportedVersion}).`}
          </Text>
          {canOpenDownload ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="تحميل أحدث إصدار"
              onPress={openDownload}
              style={[styles.primaryBtn, primaryBtnStyle]}
            >
              <Text style={[styles.primaryBtnText, { color: appTheme.colors.night }]}>تحميل التحديث الآن</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="الانتقال لإدارة التطبيق"
            onPress={() => openAdminRoute(router)}
            style={[
              styles.secondaryBtn,
              secondaryBtnStyle,
              { backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine },
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: accentText }]}>دخول المشرف</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const showOptional =
    status === "optional" &&
    loadedDismiss &&
    dismissedVersion !== config.appVersion.latestVersion;

  return (
    <>
      {children}
      {showOptional ? (
        <Modal transparent visible animationType="fade">
          <View style={[styles.modalBackdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}>
            <View style={[styles.card, cardSurfaceStyle, { backgroundColor: appTheme.surfaces.cardSurfaceElevated }]}>
              <Text style={[styles.kicker, { color: accentText }]}>إصدار {config.appVersion.latestVersion}</Text>
              <Text style={[styles.title, { color: appTheme.colors.cream }]}>تحديث جديد متاح</Text>
              <Text style={[styles.message, { color: appTheme.colors.mint }]}>
                {config.appVersion.releaseNotes.trim() ||
                  "أطلقنا تحسينات وإصلاحات جديدة. نوصي بالتحديث لأفضل تجربة."}
              </Text>
              {canOpenDownload ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="تحميل التحديث الجديد"
                  onPress={openDownload}
                  style={[styles.primaryBtn, primaryBtnStyle]}
                >
                  <Text style={[styles.primaryBtnText, { color: appTheme.colors.night }]}>تحميل التحديث</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="لاحقًا"
                onPress={() => {
                  setDismissedVersion(config.appVersion.latestVersion);
                  void AsyncStorage.setItem(DISMISSED_VERSION_KEY, config.appVersion.latestVersion).catch(() => undefined);
                }}
                style={[
                  styles.secondaryBtn,
                  secondaryBtnStyle,
                  { backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: accentText }]}>لاحقًا</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    direction: "ltr",
    backgroundColor: APP_COLORS.deepGreen,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.lg,
  },
  modalBackdrop: {
    flex: 1,
    direction: "ltr",
    backgroundColor: "rgba(4, 16, 12, 0.78)",
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.lg,
  },
  card: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: APP_COLORS.ink,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    padding: SPACING.lg,
    alignItems: "center",
    gap: SPACING.sm,
  },
  kicker: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
  },
  title: {
    color: APP_COLORS.cream,
    fontSize: 20,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  message: {
    color: APP_COLORS.mintPale,
    fontSize: 13.5,
    lineHeight: 21,
    textAlign: "center",
    writingDirection: "rtl",
  },
  primaryBtn: {
    marginTop: SPACING.xs,
    width: "100%",
    minHeight: 46,
    borderRadius: 14,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.md,
  },
  primaryBtnText: {
    color: APP_COLORS.night,
    fontSize: 14.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  secondaryBtn: {
    width: "100%",
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.45)",
    backgroundColor: APP_COLORS.pine,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.md,
  },
  secondaryBtnText: {
    color: APP_COLORS.goldPale,
    fontSize: 13.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
  },
});
