import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { APP_THEMES, useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, SPACING, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { REMOTE_ANNOUNCEMENT_DISMISSED_KEY } from "@/lib/tarneeb/remote-config-store";
import { isScheduledWindowActive, type GameAdminConfig } from "@/shared/game-admin-runtime";

type AnnouncementTone = GameAdminConfig["announcement"]["tone"];

function resolveToneStyle(
  tone: AnnouncementTone,
  appTheme: ReturnType<typeof useAppTheme>,
): { background: string; text: string; border?: string } {
  switch (tone) {
    case "theme":
      return {
        background: appTheme.colors.pine,
        text: appTheme.colors.cream,
        border: appTheme.style.styleFamily === "tactile" ? appTheme.style.cardBorderColor : undefined,
      };
    case "emerald":
      return { background: APP_COLORS.pine, text: APP_COLORS.cream };
    case "sapphire":
      return { background: APP_THEMES.sapphire.colors.pine, text: APP_COLORS.cream };
    case "ishraqa":
      return { background: "#FFF8E6", text: "#1F2421", border: "#B83E25" };
    case "warning":
      return { background: APP_COLORS.danger, text: APP_COLORS.cream };
    case "gold":
    default:
      return { background: APP_COLORS.gold, text: APP_COLORS.night };
  }
}

const announcementDismissListeners = new Set<(id: string) => void>();

export function useAnnouncementBannerState() {
  const { config } = useRemoteGameConfig();
  const announcement = config.announcement;
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [dismissedLoaded, setDismissedLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    const onDismissed = (id: string) => {
      if (mounted) {
        setDismissedId(id);
        setDismissedLoaded(true);
      }
    };
    announcementDismissListeners.add(onDismissed);
    void AsyncStorage.getItem(REMOTE_ANNOUNCEMENT_DISMISSED_KEY)
      .catch(() => null)
      .then((value) => {
        if (mounted) {
          setDismissedId(value);
          setDismissedLoaded(true);
        }
      });
    return () => {
      mounted = false;
      announcementDismissListeners.delete(onDismissed);
    };
  }, []);

  const isWindowActive = isScheduledWindowActive(
    announcement.enabled,
    announcement.startsAt,
    announcement.endsAt,
  );
  const visible =
    dismissedLoaded &&
    isWindowActive &&
    Boolean(announcement.title.trim() || announcement.message.trim()) &&
    !(announcement.dismissible && dismissedId === announcement.id);

  const dismiss = () => {
    void AsyncStorage.setItem(REMOTE_ANNOUNCEMENT_DISMISSED_KEY, announcement.id).catch(() => undefined);
    setDismissedId(announcement.id);
    for (const listener of Array.from(announcementDismissListeners)) {
      try {
        listener(announcement.id);
      } catch {
        // لا نُفشل الإغلاق بسبب مستمع واجهة.
      }
    }
  };

  return { visible, announcement, dismissedId, dismiss };
}

/**
 * شريط الإعلان العام (LiveOps): يظهر أسفل صف الأدوات العلوي في الرئيسية
 * عندما يفعّل المشرف إعلاناً. زر الإغلاق يحفظ معرّف الإعلان عند
 * `dismissible: true`؛ وتغيير المعرّف من لوحة الإدارة يُعيد إظهاره للجميع.
 */
export function AnnouncementBanner() {
  const appTheme = useAppTheme();
  const { visible, announcement, dismissedId, dismiss: handleDismiss } = useAnnouncementBannerState();
  if (!visible) return null;
  if (announcement.dismissible && dismissedId === announcement.id) return null;

  const tone = resolveToneStyle(announcement.tone, appTheme);

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        { backgroundColor: tone.background },
        tone.border
          ? { borderWidth: 1.5, borderBottomWidth: 3, borderColor: tone.border }
          : null,
      ]}
    >
      <View style={styles.textWrap}>
        {announcement.title.trim() ? (
          <Text style={[styles.title, { color: tone.text }]} numberOfLines={1}>
            {announcement.title}
          </Text>
        ) : null}
        {announcement.message.trim() ? (
          <Text style={[styles.message, { color: tone.text }]} numberOfLines={2}>
            {announcement.message}
          </Text>
        ) : null}
      </View>
      {announcement.dismissible ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="إغلاق الإعلان"
          hitSlop={TOUCH_SLOP}
          onPress={handleDismiss}
          style={styles.closeBtn}
        >
          <Text style={[styles.closeText, { color: tone.text }]}>×</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: SPACING.sm,
    borderRadius: 14,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    direction: "ltr",
  },
  textWrap: { flex: 1, gap: 2, alignItems: "flex-end" },
  title: {
    fontSize: 14,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  message: {
    fontSize: 12.5,
    lineHeight: 19,
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { fontSize: 20, fontWeight: "900", lineHeight: 22 },
});
