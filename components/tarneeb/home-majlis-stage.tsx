import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path, Polygon } from "react-native-svg";

import { arabicRow } from "@/lib/rtl-style";
import { getAppTheme, useAppTheme, type AppThemeId } from "@/lib/tarneeb/app-themes";
import { HOME_AMBIENT_MOTES, type HomeAmbientMote } from "@/lib/tarneeb/home-intro";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { getHomeLogoAsset, getHomeLogoHaloAsset, getHomeMajlisBgAsset } from "@/lib/tarneeb/ui-art";

const HOME_LOGO_ASSET = require("@/assets/images/tarneeb-home-logo.png");

export interface HomeMajlisBackdropProps {
  shouldAnimate: boolean;
  allowAmbientMotion: boolean;
  backdropDurationMs: number;
  customBackdropUrl?: string | null;
  appThemeId?: AppThemeId;
}

/**
 * خلفية ديوان الطرنيب الملكية:
 * مخمل ملكي بإضاءة فانوس دافئة وزخرفة عربية دقيقة في الزوايا،
 * مع ست ذرات ضوء ذهبية تطفو بهدوء في الثلث العلوي.
 */
export function HomeMajlisBackdrop({
  shouldAnimate,
  allowAmbientMotion,
  backdropDurationMs,
  customBackdropUrl,
  appThemeId,
}: HomeMajlisBackdropProps) {
  const activeTheme = useAppTheme();
  const resolvedTheme = appThemeId ? getAppTheme(appThemeId) : activeTheme;
  const defaultBgSource = getHomeMajlisBgAsset(resolvedTheme.id);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const useCustom = Boolean(customBackdropUrl && customBackdropUrl !== failedUrl);
  const bgSource = useCustom ? { uri: customBackdropUrl as string } : defaultBgSource;
  const fade = useSharedValue(shouldAnimate ? 0.52 : 1);

  useEffect(() => {
    if (!shouldAnimate) {
      fade.value = 1;
      return;
    }
    fade.value = withTiming(1, {
      duration: Math.max(180, backdropDurationMs),
      easing: Easing.out(Easing.cubic),
    });
  }, [backdropDurationMs, fade, shouldAnimate]);

  const fadeStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
  }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {bgSource && (
        <Animated.View style={[StyleSheet.absoluteFill, fadeStyle]}>
          <Image
            source={bgSource}
            resizeMode="cover"
            style={styles.backdropImage}
            onError={useCustom ? () => setFailedUrl(customBackdropUrl ?? null) : undefined}
            accessible={false}
            importantForAccessibility="no"
            accessibilityElementsHidden
          />
        </Animated.View>
      )}
      <View style={[styles.contrastVeil, { backgroundColor: resolvedTheme.chrome.homeContrastVeil }]} />
      {allowAmbientMotion && (
        <View style={StyleSheet.absoluteFill}>
          {HOME_AMBIENT_MOTES.map((mote) => (
            <AmbientGoldMote key={mote.id} mote={mote} />
          ))}
        </View>
      )}
    </View>
  );
}

function AmbientGoldMote({ mote }: { mote: HomeAmbientMote }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      mote.delayMs,
      withRepeat(
        withSequence(
          withTiming(1, { duration: mote.durationMs, easing: Easing.inOut(Easing.quad) }),
          withTiming(0, { duration: mote.durationMs, easing: Easing.inOut(Easing.quad) }),
        ),
        -1,
        false,
      ),
    );
  }, [mote.delayMs, mote.durationMs, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: mote.peakOpacity * (0.2 + progress.value * 0.8),
    transform: [
      { translateY: progress.value * mote.driftY },
      { scale: 0.78 + progress.value * 0.34 },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.goldMote,
        {
          left: `${mote.leftPct}%`,
          top: `${mote.topPct}%`,
          width: mote.size,
          height: mote.size,
          borderRadius: mote.size / 2,
        },
        style,
      ]}
    />
  );
}

/** فاصل زخرفي ذهبي رفيع أسفل «مجلس طرنيب». */
export function HomeEyebrowOrnament() {
  return (
    <Svg
      width={94}
      height={10}
      viewBox="0 0 94 10"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Path d="M2 5H34M60 5H92" stroke={APP_COLORS.gold} strokeWidth={1} strokeOpacity={0.72} strokeLinecap="round" />
      <Polygon points="47,1.2 51.5,5 47,8.8 42.5,5" fill="#F6D986" fillOpacity={0.85} />
      <Path d="M36 5C38.5 2.4 40 2.4 41.5 5M52.5 5C54 2.4 55.5 2.4 58 5" stroke={APP_COLORS.gold} strokeWidth={1} strokeOpacity={0.62} strokeLinecap="round" />
    </Svg>
  );
}

/** تاج زخرفي دقيق يتربّع على الحافة العلوية لبطاقة المستوى والتقدّم. */
export function HomeCardCrestFinial() {
  const appTheme = useAppTheme();
  return (
    <View pointerEvents="none" style={styles.cardFinialWrap}>
      <Svg
        width={62}
        height={12}
        viewBox="0 0 62 12"
        fill="none"
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        <Path d="M2 6H22M40 6H60" stroke={APP_COLORS.gold} strokeWidth={1.1} strokeOpacity={0.75} strokeLinecap="round" />
        <Polygon points="31,1 37,6 31,11 25,6" fill={appTheme.chrome.finialFill} stroke="#F6D986" strokeWidth={1.2} />
        <Polygon points="31,3.7 33.6,6 31,8.3 28.4,6" fill="#F6D986" />
      </Svg>
    </View>
  );
}

export interface HomeRoyalLogoStageProps {
  logoSize: number;
  shouldAnimate: boolean;
  allowAmbientMotion: boolean;
  haloDelayMs: number;
  haloDurationMs: number;
  logoDelayMs: number;
  haloRotationMs: number;
  customLogoUrl?: string | null;
}

/**
 * منصة الشعار الملكي: هالة هندسية ذهبية تدور ببطء شديد خلف شعار «طرنيب»،
 * مع دخول نابض ولمعة ضوئية ذهبية عابرة عند أول فتح للجلسة.
 */
export function HomeRoyalLogoStage({
  logoSize,
  shouldAnimate,
  allowAmbientMotion,
  haloDelayMs,
  haloDurationMs,
  logoDelayMs,
  haloRotationMs,
  customLogoUrl,
}: HomeRoyalLogoStageProps) {
  const appTheme = useAppTheme();
  const haloSource = getHomeLogoHaloAsset();
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const useCustomLogo = Boolean(customLogoUrl && customLogoUrl !== failedLogoUrl);
  const themedLogoAsset = getHomeLogoAsset(appTheme.id) ?? HOME_LOGO_ASSET;
  const logoSource = useCustomLogo ? { uri: customLogoUrl as string } : themedLogoAsset;
  const haloSize = Math.round(logoSize * 1.44);

  const haloScale = useSharedValue(shouldAnimate ? 0.84 : 1);
  const haloOpacity = useSharedValue(shouldAnimate ? 0 : 0.86);
  const haloRotate = useSharedValue(0);
  const logoProgress = useSharedValue(shouldAnimate ? 0 : 1);
  const logoSheen = useSharedValue(shouldAnimate ? -1 : 1.4);

  useEffect(() => {
    if (shouldAnimate) {
      haloScale.value = withDelay(
        haloDelayMs,
        withTiming(1, { duration: Math.max(200, haloDurationMs), easing: Easing.out(Easing.cubic) }),
      );
      haloOpacity.value = withDelay(
        haloDelayMs,
        withTiming(0.86, { duration: Math.max(200, haloDurationMs), easing: Easing.out(Easing.cubic) }),
      );
      logoProgress.value = withDelay(
        logoDelayMs,
        withSpring(1, { damping: 14, stiffness: 150, mass: 0.9 }),
      );
      logoSheen.value = withDelay(
        logoDelayMs + 220,
        withTiming(1.4, { duration: 760, easing: Easing.out(Easing.cubic) }),
      );
    } else {
      haloScale.value = 1;
      haloOpacity.value = 0.86;
      logoProgress.value = 1;
      logoSheen.value = 1.4;
    }

    if (allowAmbientMotion) {
      haloRotate.value = withRepeat(
        withTiming(360, { duration: Math.max(12000, haloRotationMs), easing: Easing.linear }),
        -1,
        false,
      );
      haloOpacity.value = withDelay(
        shouldAnimate ? haloDelayMs + haloDurationMs : 0,
        withRepeat(
          withSequence(
            withTiming(0.94, { duration: 2900, easing: Easing.inOut(Easing.quad) }),
            withTiming(0.74, { duration: 2900, easing: Easing.inOut(Easing.quad) }),
          ),
          -1,
          false,
        ),
      );
    }
  }, [
    allowAmbientMotion,
    haloDelayMs,
    haloDurationMs,
    haloOpacity,
    haloRotate,
    haloRotationMs,
    haloScale,
    logoDelayMs,
    logoProgress,
    logoSheen,
    shouldAnimate,
  ]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [
      { scale: haloScale.value },
      { rotate: `${haloRotate.value}deg` },
    ],
  }));

  const logoStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, logoProgress.value * 1.15)),
    transform: [
      { translateY: (1 - logoProgress.value) * 12 },
      { scale: 0.78 + logoProgress.value * 0.22 },
    ],
  }));

  const sheenStyle = useAnimatedStyle(() => ({
    opacity: logoSheen.value > -0.95 && logoSheen.value < 1.25 ? 0.42 : 0,
    transform: [
      { translateX: logoSheen.value * logoSize },
      { rotate: "24deg" },
    ],
  }));

  return (
    <View style={[styles.logoStage, { width: haloSize, height: Math.round(logoSize * 1.06) }]}>
      {haloSource && (
        <Animated.View pointerEvents="none" style={[styles.haloWrap, { width: haloSize, height: haloSize }, haloStyle]}>
          <Image
            source={haloSource}
            resizeMode="contain"
            style={{ width: haloSize, height: haloSize }}
            accessible={false}
            importantForAccessibility="no"
            accessibilityElementsHidden
          />
        </Animated.View>
      )}
      <Animated.View style={[styles.logoWrap, { width: logoSize, height: logoSize }, logoStyle]}>
        <Image
          source={logoSource}
          style={{ width: logoSize, height: logoSize }}
          resizeMode="contain"
          onError={useCustomLogo ? () => setFailedLogoUrl(customLogoUrl ?? null) : undefined}
          accessibilityLabel="شعار طرنيب"
        />
        <View pointerEvents="none" style={[styles.logoSheenMask, { width: logoSize, height: logoSize }]}>
          <Animated.View style={[styles.logoSheenBeam, sheenStyle]} />
        </View>
      </Animated.View>
    </View>
  );
}

export interface HomeRoyalCtaButtonProps {
  label: string;
  onPress: () => void;
  allowAmbientMotion: boolean;
  sheenIntervalMs: number;
}

/** زر البدء الملكي المعدني الذهبي مع زخارف جانبية متماثلة وبريق عابر هادئ. */
export function HomeRoyalCtaButton({
  label,
  onPress,
  allowAmbientMotion,
  sheenIntervalMs,
}: HomeRoyalCtaButtonProps) {
  const sheen = useSharedValue(-1);

  useEffect(() => {
    if (!allowAmbientMotion) {
      sheen.value = -1;
      return;
    }
    const pauseMs = Math.max(1800, sheenIntervalMs);
    sheen.value = withDelay(
      1100,
      withRepeat(
        withSequence(
          withTiming(-1, { duration: 0 }),
          withTiming(1, { duration: 820, easing: Easing.inOut(Easing.cubic) }),
          withTiming(1, { duration: pauseMs }),
        ),
        -1,
        false,
      ),
    );
  }, [allowAmbientMotion, sheen, sheenIntervalMs]);

  const sheenStyle = useAnimatedStyle(() => ({
    opacity: sheen.value > -0.96 && sheen.value < 0.96 ? 0.42 : 0,
    transform: [
      { translateX: sheen.value * 260 },
      { rotate: "20deg" },
    ],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.ctaOuter, pressed && styles.ctaPressed]}
    >
      <View pointerEvents="none" style={styles.ctaInnerRim} />
      <View pointerEvents="none" style={styles.ctaTopGloss} />
      <View pointerEvents="none" style={styles.ctaBottomShade} />
      {allowAmbientMotion && (
        <View pointerEvents="none" style={styles.ctaSheenClip}>
          <Animated.View style={[styles.ctaSheenBeam, sheenStyle]} />
        </View>
      )}
      <View style={styles.ctaLabelRow}>
        <CtaFlourish side="right" />
        <Text style={styles.ctaText}>{label}</Text>
        <CtaFlourish side="left" />
      </View>
    </Pressable>
  );
}

function CtaFlourish({ side }: { side: "left" | "right" }) {
  return (
    <Svg
      width={22}
      height={12}
      viewBox="0 0 22 12"
      fill="none"
      style={side === "left" ? { transform: [{ scaleX: -1 }] } : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Path
        d="M20 6H9M13 6C11 2.8 8.5 1.8 5.5 2.5C7.2 4.2 7.2 7.8 5.5 9.5C8.5 10.2 11 9.2 13 6Z"
        stroke="#4D3305"
        strokeWidth={1.2}
        strokeOpacity={0.62}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Polygon points="4,6 2,4.5 1,6 2,7.5" fill="#4D3305" fillOpacity={0.62} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  backdropImage: {
    width: "100%",
    height: "100%",
  },
  contrastVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(3, 20, 14, 0.14)",
  },
  goldMote: {
    position: "absolute",
    backgroundColor: "#F9E29C",
    shadowColor: "#F6D986",
    shadowOpacity: 0.75,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
  cardFinialWrap: {
    position: "absolute",
    top: -6,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 3,
  },
  logoStage: {
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 4,
  },
  haloWrap: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  logoWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  logoSheenMask: {
    position: "absolute",
    overflow: "hidden",
    borderRadius: 999,
  },
  logoSheenBeam: {
    position: "absolute",
    top: -30,
    bottom: -30,
    width: 34,
    backgroundColor: "rgba(255, 246, 204, 0.55)",
  },
  ctaOuter: {
    alignSelf: "stretch",
    minHeight: 54,
    borderRadius: 17,
    backgroundColor: "#D1A237",
    borderWidth: 1.5,
    borderColor: "#F6DA86",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    overflow: "hidden",
    shadowColor: APP_COLORS.gold,
    shadowOpacity: 0.36,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  ctaPressed: {
    transform: [{ scale: 0.975 }],
    opacity: 0.9,
    elevation: 2,
  },
  ctaInnerRim: {
    position: "absolute",
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "rgba(255, 248, 224, 0.42)",
  },
  ctaTopGloss: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "46%",
    backgroundColor: "rgba(255, 245, 204, 0.34)",
  },
  ctaBottomShade: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: "36%",
    backgroundColor: "rgba(116, 74, 10, 0.28)",
  },
  ctaSheenClip: {
    ...StyleSheet.absoluteFillObject,
    overflow: "hidden",
  },
  ctaSheenBeam: {
    position: "absolute",
    top: -36,
    bottom: -36,
    left: "50%",
    width: 44,
    backgroundColor: "rgba(255, 251, 228, 0.72)",
  },
  ctaLabelRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    zIndex: 2,
  },
  ctaText: {
    color: APP_COLORS.night,
    fontSize: 17,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
});
