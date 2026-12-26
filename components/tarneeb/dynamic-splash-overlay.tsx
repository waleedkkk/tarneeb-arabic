import { usePathname } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";

import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";
import { getHomeLogoAsset } from "@/lib/tarneeb/ui-art";

const DEFAULT_LOGO_ASSET = require("@/assets/images/tarneeb-home-logo.png");

/**
 * طبقة تحميل ديناميكية داخل التطبيق (تعمل على الويب وAndroid APK):
 * تبقى معطّلة افتراضياً (inAppOverlayMinMs === 0) حتى لا تضيف أي تأخير عند الفتح،
 * وتظهر فقط عندما يضبط المشرف مدة موجبة لعرض الشعار والنصائح الموسمية أثناء الإقلاع.
 */
export function DynamicSplashOverlay() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { config, loaded } = useRemoteGameConfig();
  const pathname = usePathname();
  const boot = config.ui.bootSplash;
  const [dismissed, setDismissed] = useState(false);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const startedRef = useRef(false);

  const selectedTip = useMemo(() => {
    if (!boot.showTips || boot.loadingTips.length === 0) return null;
    const idx = Math.floor(Math.random() * boot.loadingTips.length);
    return boot.loadingTips[idx] ?? boot.loadingTips[0] ?? null;
  }, [boot.showTips, boot.loadingTips]);

  useEffect(() => {
    if (!loaded || dismissed) return;
    if (pathname === "/admin" || boot.inAppOverlayMinMs <= 0) {
      setDismissed(true);
      return;
    }
    if (startedRef.current) return;
    startedRef.current = true;
    const timer = setTimeout(() => {
      setDismissed(true);
    }, boot.inAppOverlayMinMs);
    return () => clearTimeout(timer);
  }, [loaded, dismissed, pathname, boot.inAppOverlayMinMs]);

  if (!loaded || dismissed || pathname === "/admin" || boot.inAppOverlayMinMs <= 0) {
    return null;
  }

  const useCustomLogo = Boolean(boot.customLogoUrl && boot.customLogoUrl !== failedLogoUrl);
  const defaultLogo = getHomeLogoAsset(appTheme.id) ?? DEFAULT_LOGO_ASSET;
  const accent = boot.accentColor ?? appTheme.colors.gold;

  return (
    <View style={[styles.overlay, { backgroundColor: appTheme.colors.deepGreen }]} accessibilityRole="progressbar" accessibilityLabel={boot.statusTitle}>
      <View style={styles.stage}>
        <View style={[styles.logoRing, { borderColor: isTactile ? appTheme.style.cardBorderColor : accent, backgroundColor: appTheme.colors.ink }]}>
          <Image
            source={useCustomLogo ? { uri: boot.customLogoUrl as string } : defaultLogo}
            style={styles.logo}
            resizeMode="contain"
            onError={useCustomLogo ? () => setFailedLogoUrl(boot.customLogoUrl ?? null) : undefined}
          />
        </View>
        <Text style={[styles.brand, { color: appTheme.colors.cream }]}>{boot.brandTitle}</Text>
        {boot.tagline.trim().length > 0 ? <Text style={[styles.tagline, { color: appTheme.colors.mintPale }]}>{boot.tagline}</Text> : null}
        <View
          style={[
            styles.statusBox,
            {
              borderColor: isTactile ? appTheme.style.cardBorderColor : accent,
              backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.ink,
              borderWidth: isTactile ? 1.5 : 1,
              borderBottomWidth: isTactile ? 3 : 1,
            },
          ]}
        >
          <ActivityIndicator size="small" color={accent} />
          <View style={styles.statusCopy}>
            <Text style={[styles.statusTitle, { color: appTheme.colors.cream }]}>{boot.statusTitle}</Text>
            {boot.statusSubtitle.trim().length > 0 ? (
              <Text style={[styles.statusSubtitle, { color: appTheme.colors.mint }]}>{boot.statusSubtitle}</Text>
            ) : null}
          </View>
        </View>
        {selectedTip ? (
          <View
            style={[
              styles.tipBox,
              {
                backgroundColor: appTheme.chrome.hudPodBg,
                borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
                borderWidth: isTactile ? 1.5 : 1,
                borderBottomWidth: isTactile ? 3 : 1,
              },
            ]}
          >
            <Text style={[styles.tipLabel, { color: accentText }]}>نصيحة المجلس</Text>
            <Text style={[styles.tipText, { color: appTheme.colors.mintPale }]}>{selectedTip}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9999,
    direction: "ltr",
    backgroundColor: APP_COLORS.deepGreen,
    alignItems: "center",
    justifyContent: "center",
    padding: SPACING.lg,
  },
  stage: {
    width: "100%",
    maxWidth: 340,
    alignItems: "center",
    gap: SPACING.sm,
  },
  logoRing: {
    width: 112,
    height: 112,
    borderRadius: 28,
    borderWidth: 2,
    backgroundColor: APP_COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    padding: 8,
  },
  logo: {
    width: "100%",
    height: "100%",
  },
  brand: {
    color: APP_COLORS.cream,
    fontSize: 30,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  tagline: {
    color: APP_COLORS.mintPale,
    fontSize: 13.5,
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  statusBox: {
    marginTop: SPACING.xs,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: APP_COLORS.ink,
    minWidth: 230,
  },
  statusCopy: {
    flex: 1,
    alignItems: "flex-end",
  },
  statusTitle: {
    color: APP_COLORS.cream,
    fontSize: 14,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "right",
    writingDirection: "rtl",
  },
  statusSubtitle: {
    color: APP_COLORS.mint,
    fontSize: 12,
    textAlign: "right",
    writingDirection: "rtl",
  },
  tipBox: {
    marginTop: SPACING.sm,
    width: "100%",
    borderRadius: 14,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    backgroundColor: "rgba(9, 34, 27, 0.72)",
    borderWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.25)",
    gap: 3,
  },
  tipLabel: {
    color: APP_COLORS.goldPale,
    fontSize: 11.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  tipText: {
    color: APP_COLORS.mintPale,
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: "center",
    writingDirection: "rtl",
  },
});
