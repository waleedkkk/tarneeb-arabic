import { type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { HomeEyebrowOrnament, HomeMajlisBackdrop } from "@/components/tarneeb/home-majlis-stage";
import { useReduceMotion } from "@/components/ui/section-card";
import { getApiBaseUrl } from "@/constants/oauth";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { resolveMediaAssetUri } from "@/lib/tarneeb/music";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS, APP_SURFACES } from "@/lib/tarneeb/theme-tokens";

/**
 * خلفية موحّدة للشاشات الثانوية (الإحصاءات، الإعدادات، القواعد، حسابي)
 * تعيد استخدام خلفية مجلس طرنيب مع طبقة تعتيم متوازنة لتعزيز تباين البطاقات.
 */
export function RoyalScreenBackdrop() {
  const appTheme = useAppTheme();
  const { config } = useRemoteGameConfig();
  const reduceMotion = useReduceMotion();
  const customBackdropUrl = resolveMediaAssetUri(
    config.ui.home.customBackdropUrl,
    getApiBaseUrl(),
  );

  return (
    <>
      <HomeMajlisBackdrop
        shouldAnimate={false}
        allowAmbientMotion={!reduceMotion && config.ui.home.enableAmbientMotes}
        backdropDurationMs={0}
        customBackdropUrl={customBackdropUrl}
        appThemeId={appTheme.id}
      />
      <View pointerEvents="none" style={[styles.screenVeil, { backgroundColor: appTheme.surfaces.screenVeil }]} />
    </>
  );
}

export interface RoyalScreenHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  compact?: boolean;
  showOrnament?: boolean;
}

/**
 * ترويسة ملكية موحدة للشاشات الثانوية تتبع روح وهوية الشاشة الرئيسية
 * (سطر تمهيدي ذهبي + عنوان قاهرة عريض + زخرفة دقيقة اختيارية).
 */
export function RoyalScreenHeader({
  eyebrow = "مجلس طرنيب",
  title,
  subtitle,
  trailing,
  compact = false,
  showOrnament = true,
}: RoyalScreenHeaderProps) {
  const appTheme = useAppTheme();
  const isTactilePill = appTheme.style.headerOrnament === "tactile-pill";
  return (
    <View style={[styles.headerRoot, compact && styles.headerRootCompact]}>
      <View style={styles.topRow}>
        <View style={styles.titleBlock}>
          {isTactilePill ? (
            <View
              style={[
                styles.eyebrowPill,
                {
                  backgroundColor: appTheme.surfaces.accentSoft,
                  borderColor: appTheme.surfaces.accentBorder,
                },
              ]}
            >
              <View style={[styles.eyebrowDot, { backgroundColor: appTheme.colors.gold }]} />
              <Text style={[styles.eyebrow, { color: appTheme.colors.goldDeep }]} numberOfLines={1}>
                {eyebrow}
              </Text>
            </View>
          ) : (
            <Text style={[styles.eyebrow, { color: appTheme.colors.goldPale }]} numberOfLines={1}>
              {eyebrow}
            </Text>
          )}
          <Text
            style={[styles.title, compact && styles.titleCompact, { color: appTheme.colors.cream }]}
            numberOfLines={1}
          >
            {title}
          </Text>
        </View>
        {trailing ? <View style={styles.trailingWrap}>{trailing}</View> : null}
      </View>
      {showOrnament && !isTactilePill ? (
        <View style={styles.ornamentRow}>
          <HomeEyebrowOrnament />
        </View>
      ) : null}
      {subtitle ? <Text style={[styles.subtitle, { color: appTheme.colors.mintPale }]}>{subtitle}</Text> : null}
    </View>
  );
}

/**
 * زخرفة داخلية خفيفة للبطاقات الملكية المميّزة (لمعة علوية ذهبية وإطار داخلي دقيق).
 */
export function RoyalCardChrome({ borderRadius = 20 }: { borderRadius?: number }) {
  const appTheme = useAppTheme();
  if (!appTheme.style.showInnerRim && !appTheme.style.showTopSheen) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {appTheme.style.showInnerRim ? (
        <View
          style={[
            styles.innerRim,
            { borderRadius: Math.max(0, borderRadius - 4), borderColor: appTheme.surfaces.cardInnerRim },
          ]}
        />
      ) : null}
      {appTheme.style.showTopSheen ? (
        <View style={[styles.topSheen, { backgroundColor: appTheme.surfaces.cardTopSheen }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screenVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: APP_SURFACES.screenVeil,
  },
  headerRoot: {
    marginBottom: 12,
    gap: 4,
  },
  headerRootCompact: {
    marginBottom: 8,
    gap: 2,
  },
  topRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    alignItems: "flex-end",
  },
  trailingWrap: {
    flexShrink: 0,
  },
  eyebrowPill: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 3,
  },
  eyebrowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrow: {
    color: APP_COLORS.goldPale,
    fontSize: 10.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    letterSpacing: 0.3,
  },
  title: {
    color: APP_COLORS.cream,
    fontSize: 27,
    lineHeight: 34,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  titleCompact: {
    fontSize: 23,
    lineHeight: 30,
  },
  ornamentRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    marginTop: 1,
  },
  subtitle: {
    color: APP_COLORS.mintPale,
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    marginTop: 2,
  },
  innerRim: {
    position: "absolute",
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardInnerRim,
  },
  topSheen: {
    position: "absolute",
    top: 0,
    left: 18,
    right: 18,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: APP_SURFACES.cardTopSheen,
  },
});
