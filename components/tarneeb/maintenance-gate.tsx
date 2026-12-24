import { usePathname } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { getUserInfo } from "@/lib/_core/auth";
import { rtlTextAlign } from "@/lib/rtl-style";
import { APP_COLORS, APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";

/**
 * بوابة الصيانة (LiveOps): عند تفعيل الصيانة من لوحة الإدارة يُحجب التطبيق
 * عن غير المشرفين بشاشة صيانة ملكية، بينما يمرّ المشرف (أو مسار /admin)
 * مع شريط رفيع يذكّره بأن وضع الصيانة مفعّل للمشتركين.
 */
export function MaintenanceGate({ children }: { children: ReactNode }) {
  const { config, refreshRemoteConfig } = useRemoteGameConfig();
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    void getUserInfo()
      .catch(() => null)
      .then((user) => {
        if (mounted) setIsAdmin(user?.role === "admin");
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (!config.maintenance.enabled) return <>{children}</>;

  // داخل /admin أو بحساب مشرف: مرور مع شريط تنبيه رفيع.
  if (pathname === "/admin" || isAdmin !== false) {
    return (
      <View style={styles.passThrough}>
        {isAdmin ? (
          <View style={styles.adminStrip}>
            <Text style={styles.adminStripText}>وضع الصيانة مفعّل للمشتركين — أنت تتصفح بصلاحية المشرف</Text>
          </View>
        ) : null}
        {children}
      </View>
    );
  }

  return (
    <View style={styles.safe}>
      <View style={styles.card}>
        <Text style={styles.title}>اللعبة في وضع الصيانة</Text>
        <Text style={styles.message}>{config.maintenance.message}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="إعادة المحاولة"
          onPress={() => void refreshRemoteConfig(true)}
          style={styles.retryBtn}
        >
          <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
        </TouchableOpacity>
      </View>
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
  retryBtn: {
    backgroundColor: APP_COLORS.gold,
    borderRadius: 14,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    minHeight: 44,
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
});
