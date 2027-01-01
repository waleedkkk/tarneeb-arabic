import { router, usePathname } from "expo-router";
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { useAccountController } from "@/hooks/useAccountController";
import { getUserInfo } from "@/lib/_core/auth";
import { openAdminRoute } from "@/lib/admin-navigation";
import { rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { isStaffRole } from "@/shared/admin-rbac";
import { isScheduledWindowActive } from "@/shared/game-admin-runtime";

const MembershipAuthSheet = lazy(() =>
  import("@/components/account/membership-auth-sheet").then((m) => ({ default: m.MembershipAuthSheet })),
);

/**
 * نافذة دخول المشرف أثناء الصيانة — مُركَّبة فقط عند طلبها حتى لا نُشغّل
 * useAccountController() أثناء التصفّح العادي للتطبيق.
 */
function AdminMaintenanceAuthModal({
  visible,
  onClose,
  onResult,
}: {
  visible: boolean;
  onClose: () => void;
  onResult: (isAdmin: boolean) => void;
}) {
  const controller = useAccountController();

  const handleSuccess = async () => {
    const user = await getUserInfo().catch(() => null);
    onResult(isStaffRole(user?.role));
  };

  if (!visible) return null;

  return (
    <Suspense fallback={null}>
      <MembershipAuthSheet
        visible={visible}
        initialMode="login"
        registrationEnabled={false}
        controller={controller}
        onClose={onClose}
        onSuccess={() => void handleSuccess()}
      />
    </Suspense>
  );
}

/**
 * بوابة الصيانة (LiveOps): عند تفعيل الصيانة من لوحة الإدارة يُحجب التطبيق
 * عن غير المشرفين بشاشة صيانة ملكية مع زر «دخول المشرف» (مهم لنسخة APK
 * حيث لا يوجد شريط عنوان لكتابة /admin)، بينما يمرّ المشرف (أو مسار /admin)
 * مع شريط رفيع يذكّره بأن وضع الصيانة مفعّل للمشتركين.
 */
export function MaintenanceGate({ children }: { children: ReactNode }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { config, refreshRemoteConfig } = useRemoteGameConfig();
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const recheckAdmin = useCallback(async () => {
    const user = await getUserInfo().catch(() => null);
    setIsAdmin(isStaffRole(user?.role));
  }, []);

  const maintenanceActive = isScheduledWindowActive(
    config.maintenance.enabled,
    config.maintenance.startsAt,
    config.maintenance.endsAt,
  );

  useEffect(() => {
    let active = true;
    void getUserInfo()
      .catch(() => null)
      .then((user) => {
        if (active) setIsAdmin(isStaffRole(user?.role));
      });
    return () => {
      active = false;
    };
  }, [pathname, maintenanceActive, recheckAdmin]);

  if (!maintenanceActive) return <>{children}</>;

  // داخل /admin نمرّر فورًا؛ خارج /admin ننتظر حسم الصلاحية لتفادي وميض التطبيق.
  if (pathname !== "/admin" && isAdmin === null) {
    return (
      <View style={[styles.safe, { backgroundColor: appTheme.colors.ink }]}>
        <ActivityIndicator color={appTheme.colors.gold} size="large" />
      </View>
    );
  }

  // داخل /admin أو بحساب مشرف: مرور مع شريط تنبيه رفيع.
  if (pathname === "/admin" || isAdmin === true) {
    return (
      <View style={styles.passThrough}>
        {isAdmin ? (
          <View style={[styles.adminStrip, { backgroundColor: appTheme.colors.gold }]}>
            <Text style={[styles.adminStripText, { color: appTheme.colors.night }]}>وضع الصيانة مفعّل للمشتركين — أنت تتصفح بصلاحية المشرف</Text>
          </View>
        ) : null}
        {children}
      </View>
    );
  }

  return (
    <View style={[styles.safe, { backgroundColor: appTheme.colors.ink }]}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: appTheme.surfaces.cardSurfaceElevated,
            borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
            borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1,
            borderBottomWidth: isTactile ? appTheme.style.cardBottomLedgeWidth : 1,
            borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.colors.gold,
            borderRadius: appTheme.style.cardRadius,
          },
        ]}
      >
        <Text style={[styles.title, { color: accentText }]}>اللعبة في وضع الصيانة</Text>
        <Text style={[styles.message, { color: appTheme.colors.mint }]}>{config.maintenance.message}</Text>
        {authError ? <Text style={[styles.errorText, { color: appTheme.colors.dangerSoft }]}>{authError}</Text> : null}
        <View style={styles.actions}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="إعادة المحاولة"
            onPress={() => {
              setAuthError(null);
              void refreshRemoteConfig(true);
              void recheckAdmin();
            }}
            style={[
              styles.retryBtn,
              { backgroundColor: appTheme.colors.gold },
              isTactile && { borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: appTheme.style.cardBorderColor },
            ]}
          >
            <Text style={[styles.retryBtnText, { color: appTheme.colors.night }]}>إعادة المحاولة</Text>
          </TouchableOpacity>
          {Platform.OS !== "web" ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="دخول المشرف"
              onPress={() => {
                setAuthError(null);
                setAuthOpen(true);
              }}
              style={[
                styles.adminBtn,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine,
                  borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
                  borderWidth: isTactile ? 1.5 : 1,
                  borderBottomWidth: isTactile ? 3 : 1,
                },
              ]}
            >
              <Text style={[styles.adminBtnText, { color: accentText }]}>دخول المشرف</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      {authOpen ? (
        <AdminMaintenanceAuthModal
          visible={authOpen}
          onClose={() => setAuthOpen(false)}
          onResult={(admin) => {
            setAuthOpen(false);
            if (admin) {
              setAuthError(null);
              setIsAdmin(true);
              openAdminRoute(router);
            } else {
              setIsAdmin(false);
              setAuthError("هذا الحساب لا يملك صلاحية المشرف.");
            }
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  passThrough: { flex: 1, direction: "ltr" },
  adminStrip: {
    backgroundColor: APP_COLORS.gold,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    alignItems: "center",
  },
  adminStripText: {
    color: APP_COLORS.night,
    fontSize: 12,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  safe: {
    flex: 1,
    direction: "ltr",
    backgroundColor: APP_COLORS.deepGreen,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.lg,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: APP_COLORS.ink,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    padding: SPACING.lg,
    alignItems: "center",
    gap: SPACING.md,
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 20,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  message: {
    color: APP_COLORS.mintPale,
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    writingDirection: "rtl",
  },
  errorText: {
    color: APP_COLORS.dangerSoft,
    fontSize: 12.5,
    lineHeight: 19,
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  actions: {
    width: "100%",
    gap: SPACING.sm,
    alignItems: "center",
  },
  retryBtn: {
    backgroundColor: APP_COLORS.gold,
    borderRadius: 14,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    minHeight: 44,
    minWidth: 180,
    alignItems: "center",
    justifyContent: "center",
  },
  retryBtnText: {
    color: APP_COLORS.night,
    fontSize: 14,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  adminBtn: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    minHeight: 44,
    minWidth: 180,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: APP_COLORS.pine,
  },
  adminBtnText: {
    color: APP_COLORS.goldPale,
    fontSize: 13.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
  },
});
