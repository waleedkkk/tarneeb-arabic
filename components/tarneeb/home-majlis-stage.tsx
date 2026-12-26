import { useEffect, useId, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Path, Polygon, RadialGradient, Stop } from "react-native-svg";

import { useReduceMotion } from "@/components/ui/section-card";
import { arabicRow } from "@/lib/rtl-style";
import { getAppTheme, useAppTheme, type AppThemeId } from "@/lib/tarneeb/app-themes";
import { HOME_AMBIENT_MOTES, type HomeAmbientMote } from "@/lib/tarneeb/home-intro";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { getHomeLogoAsset, getHomeLogoHaloAsset, getHomeMajlisBgAsset } from "@/lib/tarneeb/ui-art";

const HOME_LOGO_ASSET = require("@/assets/images/tarneeb-home-logo.png");

function useSafeSvgId(prefix: string): string {
  const raw = useId();
  return `${prefix}_${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

interface SunlitSparkleSpec {
  id: string;
  leftPct: number;
  topPct: number;
  size: number;
  kind: "star" | "dot";
  color: string;
  driftX: number;
  driftY: number;
  durationMs: number;
  delayMs: number;
  peakOpacity: number;
}

const SUNLIT_AMBIENT_SPARKLES: readonly SunlitSparkleSpec[] = [
  { id: "sun-1", leftPct: 14, topPct: 16, size: 11, kind: "star", color: "#E9A432", driftX: 4, driftY: -12, durationMs: 4800, delayMs: 0, peakOpacity: 0.36 },
  { id: "sun-2", leftPct: 28, topPct: 28, size: 6, kind: "dot", color: "#D6684E", driftX: -5, driftY: -14, durationMs: 5600, delayMs: 750, peakOpacity: 0.24 },
  { id: "sun-3", leftPct: 76, topPct: 14, size: 10, kind: "star", color: "#D6684E", driftX: -4, driftY: -11, durationMs: 5200, delayMs: 1200, peakOpacity: 0.32 },
  { id: "sun-4", leftPct: 86, topPct: 27, size: 5.5, kind: "dot", color: "#2B6B5A", driftX: -6, driftY: -15, durationMs: 6100, delayMs: 380, peakOpacity: 0.26 },
  { id: "sun-5", leftPct: 20, topPct: 40, size: 7, kind: "dot", color: "#E9A432", driftX: 5, driftY: -13, durationMs: 5900, delayMs: 1650, peakOpacity: 0.22 },
  { id: "sun-6", leftPct: 82, topPct: 42, size: 9, kind: "star", color: "#2B6B5A", driftX: 3, driftY: -10, durationMs: 5000, delayMs: 980, peakOpacity: 0.3 },
] as const;

interface CornerSparkleSpec {
  id: string;
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  size: number;
  color: string;
  durationMs: number;
  delayMs: number;
}

const LOGO_CORNER_SPARKLES: readonly CornerSparkleSpec[] = [
  { id: "corner-1", top: 10, right: 24, size: 13, color: "#E9A432", durationMs: 2600, delayMs: 0 },
  { id: "corner-2", top: 24, left: 26, size: 10, color: "#D6684E", durationMs: 3100, delayMs: 900 },
  { id: "corner-3", bottom: 16, right: 34, size: 11, color: "#2B6B5A", durationMs: 2900, delayMs: 1450 },
] as const;

function SparkleStar({ size, color, opacity = 1 }: { size: number; color: string; opacity?: number }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Path
        d="M12 1.5C12.8 7.5 16.5 11.2 22.5 12C16.5 12.8 12.8 16.5 12 22.5C11.2 16.5 7.5 12.8 1.5 12C7.5 11.2 11.2 7.5 12 1.5Z"
        fill={color}
        fillOpacity={opacity}
      />
    </Svg>
  );
}

function TactileSuitPip({ suit, color }: { suit: "spade" | "heart"; color: string }) {
  return (
    <Svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {suit === "spade" ? (
        <Path
          d="M12 3C9.6 6.8 4.5 9.8 4.5 14c0 2.5 1.85 4.2 4.1 4.2 1.4 0 2.4-.65 3.1-1.6-.25 2-.85 3.3-1.85 4.4h4.3c-1-1.1-1.6-2.4-1.85-4.4.7.95 1.7 1.6 3.1 1.6 2.25 0 4.1-1.7 4.1-4.2 0-4.2-5.1-7.2-7.5-11Z"
          fill={color}
          fillOpacity={0.9}
        />
      ) : (
        <Path
          d="M12 20.5s-7.5-4.65-7.5-10.2C4.5 7.2 6.85 5 9.65 5c1.55 0 2.9.8 3.65 2 .75-1.2 2.1-2 3.65-2 2.8 0 5.15 2.2 5.15 5.3 0 5.55-7.5 10.2-7.5 10.2Z"
          fill={color}
          fillOpacity={0.9}
        />
      )}
    </Svg>
  );
}

export interface HomeMajlisBackdropProps {
  shouldAnimate: boolean;
  allowAmbientMotion: boolean;
  backdropDurationMs: number;
  customBackdropUrl?: string | null;
  appThemeId?: AppThemeId;
}

/**
 * خلفية الشاشة الرئيسية:
 * - في الهويات الملكية: مخمل بإضاءة فانوس وست ذرات ضوء ذهبية تطفو بهدوء.
 * - في الهوية الملموسة: إضاءة صباحية دافئة وشرارات نسيم هادئة بألوان ناعمة مريحة للعين.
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
      {allowAmbientMotion && resolvedTheme.style.showAmbientMotes && (
        <View style={StyleSheet.absoluteFill}>
          {HOME_AMBIENT_MOTES.map((mote) => (
            <AmbientGoldMote key={mote.id} mote={mote} />
          ))}
        </View>
      )}
      {allowAmbientMotion && resolvedTheme.style.styleFamily === "tactile" && (
        <SunlitAmbientSparkles />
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
    return () => {
      cancelAnimation(progress);
    };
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

function SunlitAmbientSparkles() {
  return (
    <View style={StyleSheet.absoluteFill}>
      {SUNLIT_AMBIENT_SPARKLES.map((sparkle) => (
        <SunlitSparkleItem key={sparkle.id} sparkle={sparkle} />
      ))}
    </View>
  );
}

function SunlitSparkleItem({ sparkle }: { sparkle: SunlitSparkleSpec }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      sparkle.delayMs,
      withRepeat(
        withSequence(
          withTiming(1, { duration: sparkle.durationMs, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: sparkle.durationMs, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    );
    return () => {
      cancelAnimation(progress);
    };
  }, [progress, sparkle.delayMs, sparkle.durationMs]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: sparkle.peakOpacity * (0.22 + progress.value * 0.78),
    transform: [
      { translateX: progress.value * sparkle.driftX },
      { translateY: progress.value * sparkle.driftY },
      { scale: 0.8 + progress.value * 0.28 },
      { rotate: sparkle.kind === "star" ? `${-12 + progress.value * 24}deg` : "0deg" },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.sunlitSparkle,
        {
          left: `${sparkle.leftPct}%`,
          top: `${sparkle.topPct}%`,
        },
        animStyle,
      ]}
    >
      {sparkle.kind === "star" ? (
        <SparkleStar size={sparkle.size} color={sparkle.color} />
      ) : (
        <View
          style={{
            width: sparkle.size,
            height: sparkle.size,
            borderRadius: sparkle.size / 2,
            backgroundColor: sparkle.color,
          }}
        />
      )}
    </Animated.View>
  );
}

function SunlitCornerSparkle({ spec }: { spec: CornerSparkleSpec }) {
  const twinkle = useSharedValue(0);

  useEffect(() => {
    twinkle.value = withDelay(
      spec.delayMs,
      withRepeat(
        withSequence(
          withTiming(1, { duration: spec.durationMs, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: spec.durationMs, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    );
    return () => {
      cancelAnimation(twinkle);
    };
  }, [spec.delayMs, spec.durationMs, twinkle]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: 0.16 + twinkle.value * 0.44,
    transform: [
      { scale: 0.62 + twinkle.value * 0.44 },
      { rotate: `${-10 + twinkle.value * 20}deg` },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.cornerSparkle,
        {
          top: spec.top,
          bottom: spec.bottom,
          left: spec.left,
          right: spec.right,
        },
        animStyle,
      ]}
    >
      <SparkleStar size={spec.size} color={spec.color} />
    </Animated.View>
  );
}

/** فاصل زخرفي ذهبي رفيع أسفل «مجلس طرنيب» (يظهر في الهوية الملكية فقط). */
export function HomeEyebrowOrnament() {
  const appTheme = useAppTheme();
  if (appTheme.style.headerOrnament !== "royal-diamond") return null;
  return (
    <Svg
      width={94}
      height={10}
      viewBox="0 0 94 10"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <Path d="M2 5H34M60 5H92" stroke={appTheme.colors.gold} strokeWidth={1} strokeOpacity={0.72} strokeLinecap="round" />
      <Polygon points="47,1.2 51.5,5 47,8.8 42.5,5" fill="#F6D986" fillOpacity={0.85} />
      <Path d="M36 5C38.5 2.4 40 2.4 41.5 5M52.5 5C54 2.4 55.5 2.4 58 5" stroke={appTheme.colors.gold} strokeWidth={1} strokeOpacity={0.62} strokeLinecap="round" />
    </Svg>
  );
}

/** تاج زخرفي دقيق يتربّع على الحافة العلوية لبطاقة المستوى والتقدّم (يظهر في الهوية الملكية فقط). */
export function HomeCardCrestFinial() {
  const appTheme = useAppTheme();
  if (!appTheme.style.showCardCrestFinial) return null;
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
 * منصة الشعار:
 * - الهويات الملكية: هالة هندسية ذهبية تدور ببطء ولمعة ضوئية ذهبية عابرة.
 * - الهوية الملموسة: دخول ارتدادي مرح مع طفو ناعم وهالة مشمشية دافئة وشرارات زاوية متناغمة.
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
  const reduceMotion = useReduceMotion();
  const isTactile = appTheme.style.logoStageVariant === "tactile-cards";
  const effectiveAmbient = allowAmbientMotion && !reduceMotion;
  const effectiveAnimate = shouldAnimate && !reduceMotion;
  const glowGradId = useSafeSvgId("sunGlowGrad");
  const haloSource = isTactile ? null : getHomeLogoHaloAsset();
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const useCustomLogo = Boolean(customLogoUrl && customLogoUrl !== failedLogoUrl);
  const themedLogoAsset = getHomeLogoAsset(appTheme.id) ?? HOME_LOGO_ASSET;
  const logoSource = useCustomLogo ? { uri: customLogoUrl as string } : themedLogoAsset;
  const haloSize = Math.round(logoSize * 1.44);
  const warmGlowSize = Math.round(logoSize * 1.38);

  const haloScale = useSharedValue(effectiveAnimate ? 0.84 : 1);
  const haloOpacity = useSharedValue(effectiveAnimate ? 0 : 0.86);
  const haloRotate = useSharedValue(0);
  const logoProgress = useSharedValue(effectiveAnimate ? 0 : 1);
  const logoSheen = useSharedValue(effectiveAnimate ? -1 : 1.4);
  const bobProgress = useSharedValue(0);
  const glowBreath = useSharedValue(0);

  useEffect(() => {
    if (isTactile) {
      cancelAnimation(haloRotate);
      cancelAnimation(haloOpacity);
      if (effectiveAnimate) {
        logoProgress.value = withDelay(
          logoDelayMs,
          withSpring(1, { damping: 12, stiffness: 155, mass: 0.85 }),
        );
      } else {
        logoProgress.value = 1;
      }

      if (effectiveAmbient) {
        bobProgress.value = withRepeat(
          withSequence(
            withTiming(1, { duration: 1700, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 1700, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          false,
        );
        glowBreath.value = withRepeat(
          withSequence(
            withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          false,
        );
      } else {
        cancelAnimation(bobProgress);
        cancelAnimation(glowBreath);
        bobProgress.value = 0;
        glowBreath.value = 0;
      }
      return () => {
        cancelAnimation(bobProgress);
        cancelAnimation(glowBreath);
      };
    }

    cancelAnimation(bobProgress);
    cancelAnimation(glowBreath);
    bobProgress.value = 0;
    glowBreath.value = 0;

    if (effectiveAnimate) {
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

    if (effectiveAmbient) {
      haloRotate.value = withRepeat(
        withTiming(360, { duration: Math.max(12000, haloRotationMs), easing: Easing.linear }),
        -1,
        false,
      );
      haloOpacity.value = withDelay(
        effectiveAnimate ? haloDelayMs + haloDurationMs : 0,
        withRepeat(
          withSequence(
            withTiming(0.94, { duration: 2900, easing: Easing.inOut(Easing.quad) }),
            withTiming(0.74, { duration: 2900, easing: Easing.inOut(Easing.quad) }),
          ),
          -1,
          false,
        ),
      );
    } else {
      cancelAnimation(haloRotate);
      haloRotate.value = 0;
    }
    return () => {
      cancelAnimation(haloRotate);
      cancelAnimation(haloOpacity);
    };
  }, [
    bobProgress,
    effectiveAmbient,
    effectiveAnimate,
    glowBreath,
    haloDelayMs,
    haloDurationMs,
    haloOpacity,
    haloRotate,
    haloRotationMs,
    haloScale,
    isTactile,
    logoDelayMs,
    logoProgress,
    logoSheen,
  ]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [
      { scale: haloScale.value },
      { rotate: `${haloRotate.value}deg` },
    ],
  }));

  const warmGlowStyle = useAnimatedStyle(() => ({
    opacity: 0.42 + glowBreath.value * 0.24,
    transform: [
      { scale: 0.95 + glowBreath.value * 0.11 },
    ],
  }));

  const logoStyle = useAnimatedStyle(() => {
    if (isTactile) {
      return {
        opacity: Math.min(1, Math.max(0, logoProgress.value * 1.18)),
        transform: [
          { translateY: (1 - logoProgress.value) * 16 + bobProgress.value * -5 },
          { scale: 0.72 + logoProgress.value * 0.28 },
          { rotate: `${(1 - logoProgress.value) * -4}deg` },
        ],
      };
    }
    return {
      opacity: Math.min(1, Math.max(0, logoProgress.value * 1.15)),
      transform: [
        { translateY: (1 - logoProgress.value) * 12 },
        { scale: 0.78 + logoProgress.value * 0.22 },
      ],
    };
  });

  const sheenStyle = useAnimatedStyle(() => ({
    opacity: logoSheen.value > -0.95 && logoSheen.value < 1.25 ? 0.42 : 0,
    transform: [
      { translateX: logoSheen.value * logoSize },
      { rotate: "24deg" },
    ],
  }));

  return (
    <View style={[styles.logoStage, { width: haloSize, height: Math.round(logoSize * 1.06) }]}>
      {isTactile ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.warmGlowWrap,
            { width: warmGlowSize, height: warmGlowSize },
            warmGlowStyle,
          ]}
        >
          <Svg
            width={warmGlowSize}
            height={warmGlowSize}
            viewBox="0 0 120 120"
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            <Defs>
              <RadialGradient id={glowGradId} cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#FCE2B8" stopOpacity={0.78} />
                <Stop offset="55%" stopColor="#FCE2B8" stopOpacity={0.32} />
                <Stop offset="100%" stopColor="#FCE2B8" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx="60" cy="60" r="60" fill={`url(#${glowGradId})`} />
          </Svg>
        </Animated.View>
      ) : (
        haloSource && (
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
        )
      )}

      {isTactile && effectiveAmbient && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {LOGO_CORNER_SPARKLES.map((spec) => (
            <SunlitCornerSparkle key={spec.id} spec={spec} />
          ))}
        </View>
      )}

      <Animated.View style={[styles.logoWrap, { width: logoSize, height: logoSize }, logoStyle]}>
        <Image
          source={logoSource}
          style={{ width: logoSize, height: logoSize }}
          resizeMode="contain"
          onError={useCustomLogo ? () => setFailedLogoUrl(customLogoUrl ?? null) : undefined}
          accessibilityLabel="شعار طرنيب"
        />
        {!isTactile && (
          <View pointerEvents="none" style={[styles.logoSheenMask, { width: logoSize, height: logoSize }]}>
            <Animated.View style={[styles.logoSheenBeam, sheenStyle]} />
          </View>
        )}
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

/**
 * زر البدء الرئيسي:
 * - في الهويات الملكية: معدني ذهبي بزخارف جانبية وبريق عابر هادئ.
 * - في الهوية الملموسة: زر ثلاثي الأبعاد بضغط مرن فوري على خيط الواجهة ولمعة صباحية دافئة.
 */
export function HomeRoyalCtaButton({
  label,
  onPress,
  allowAmbientMotion,
  sheenIntervalMs,
}: HomeRoyalCtaButtonProps) {
  const appTheme = useAppTheme();
  const reduceMotion = useReduceMotion();
  const isTactile = appTheme.style.ctaVariant === "tactile-press";
  const effectiveAmbient = allowAmbientMotion && !reduceMotion;

  const sheen = useSharedValue(-1);
  const pressProgress = useSharedValue(0);
  const pipBreath = useSharedValue(0);

  useEffect(() => {
    if (!effectiveAmbient) {
      cancelAnimation(sheen);
      cancelAnimation(pipBreath);
      sheen.value = -1;
      pipBreath.value = 0;
      return;
    }
    const pauseMs = Math.max(1800, sheenIntervalMs);
    sheen.value = withDelay(
      1100,
      withRepeat(
        withSequence(
          withTiming(-1, { duration: 0 }),
          withTiming(1, { duration: isTactile ? 900 : 820, easing: Easing.inOut(Easing.cubic) }),
          withTiming(1, { duration: pauseMs }),
        ),
        -1,
        false,
      ),
    );
    if (isTactile) {
      pipBreath.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1450, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 1450, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      );
    }
    return () => {
      cancelAnimation(sheen);
      cancelAnimation(pipBreath);
    };
  }, [effectiveAmbient, isTactile, pipBreath, sheen, sheenIntervalMs]);

  const sheenStyle = useAnimatedStyle(() => ({
    opacity: sheen.value > -0.96 && sheen.value < 0.96 ? (isTactile ? 0.34 : 0.42) : 0,
    transform: [
      { translateX: sheen.value * 260 },
      { rotate: "20deg" },
    ],
  }));

  const tactileFaceStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: pressProgress.value * 2.5 },
      { scale: 1 - pressProgress.value * 0.015 },
    ],
  }));

  const pipStyle = useAnimatedStyle(() => ({
    opacity: 0.78 + pipBreath.value * 0.22,
    transform: [{ scale: 0.94 + pipBreath.value * 0.1 }],
  }));

  if (isTactile) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        onPressIn={() => {
          if (reduceMotion) {
            pressProgress.value = 1;
            return;
          }
          pressProgress.value = withTiming(1, { duration: 105, easing: Easing.out(Easing.quad) });
        }}
        onPressOut={() => {
          if (reduceMotion) {
            pressProgress.value = 0;
            return;
          }
          pressProgress.value = withSpring(0, { damping: 13, stiffness: 300, mass: 0.7 });
        }}
        style={styles.ctaTactileOuter}
      >
        <View
          pointerEvents="none"
          style={[
            styles.ctaTactileLedge,
            {
              backgroundColor: appTheme.colors.goldDeep,
              borderColor: appTheme.style.cardBorderColor,
              borderBottomColor: appTheme.colors.goldDeep,
            },
          ]}
        />
        <Animated.View
          style={[
            styles.ctaTactileFace,
            {
              backgroundColor: appTheme.colors.gold,
              borderColor: appTheme.style.cardBorderColor,
              shadowColor: appTheme.style.cardBorderColor,
            },
            tactileFaceStyle,
          ]}
        >
          <View pointerEvents="none" style={styles.ctaTactileTopHighlight} />
          {effectiveAmbient && (
            <View pointerEvents="none" style={styles.ctaSheenClip}>
              <Animated.View style={[styles.ctaWarmSheenBeam, sheenStyle]} />
            </View>
          )}
          <View style={styles.ctaLabelRow}>
            <Animated.View style={pipStyle}>
              <TactileSuitPip suit="spade" color={appTheme.colors.night} />
            </Animated.View>
            <Text style={[styles.ctaText, { color: appTheme.colors.night }]}>{label}</Text>
            <Animated.View style={pipStyle}>
              <TactileSuitPip suit="heart" color={appTheme.colors.night} />
            </Animated.View>
          </View>
        </Animated.View>
      </Pressable>
    );
  }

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
      {effectiveAmbient && (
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
  sunlitSparkle: {
    position: "absolute",
  },
  cornerSparkle: {
    position: "absolute",
    zIndex: 2,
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
  warmGlowWrap: {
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
  ctaTactileOuter: {
    alignSelf: "stretch",
    paddingBottom: 4,
    position: "relative",
  },
  ctaTactileLedge: {
    position: "absolute",
    top: 4,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 18,
    borderWidth: 1.5,
    borderBottomWidth: 5,
  },
  ctaTactileFace: {
    alignSelf: "stretch",
    minHeight: 54,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    overflow: "hidden",
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  ctaTactileTopHighlight: {
    position: "absolute",
    top: 2,
    left: 16,
    right: 16,
    height: 3,
    borderRadius: 999,
    backgroundColor: "rgba(255, 253, 249, 0.2)",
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
  ctaWarmSheenBeam: {
    position: "absolute",
    top: -36,
    bottom: -36,
    left: "50%",
    width: 56,
    backgroundColor: "rgba(255, 244, 224, 0.42)",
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
