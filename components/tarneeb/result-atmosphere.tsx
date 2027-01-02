import { useEffect, useState, type JSX } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { useAppTheme } from "@/lib/tarneeb/app-themes";
import type { AnimationSpeed } from "@/lib/tarneeb/types";
import {
  getHomeLogoHaloAsset,
  getResultBackdropAsset,
  type ResultBackdropMood,
} from "@/lib/tarneeb/ui-art";
import { RoyalSvgIcon } from "./royal-icons";

export interface ResultAtmosphereProps {
  mood: ResultBackdropMood;
  isWin: boolean;
  isMatchEnd: boolean;
  animationSpeed: AnimationSpeed;
  reduceMotion: boolean;
  triggerKey: string;
}

interface MoteSpec {
  id: number;
  xPercent: number;
  startY: number;
  driftY: number;
  driftX: number;
  size: number;
  kind: "sparkle" | "dot";
  delayFrac: number;
  lifeFrac: number;
}

const AMBIENT_MOTES: readonly MoteSpec[] = [
  { id: 0, xPercent: 14, startY: 220, driftY: -135, driftX: 12, size: 13, kind: "sparkle", delayFrac: 0.0, lifeFrac: 0.85 },
  { id: 1, xPercent: 86, startY: 235, driftY: -145, driftX: -14, size: 12, kind: "sparkle", delayFrac: 0.06, lifeFrac: 0.82 },
  { id: 2, xPercent: 26, startY: 280, driftY: -120, driftX: -10, size: 6, kind: "dot", delayFrac: 0.1, lifeFrac: 0.78 },
  { id: 3, xPercent: 74, startY: 265, driftY: -130, driftX: 10, size: 7, kind: "dot", delayFrac: 0.14, lifeFrac: 0.8 },
  { id: 4, xPercent: 38, startY: 195, driftY: -115, driftX: 16, size: 10, kind: "sparkle", delayFrac: 0.08, lifeFrac: 0.76 },
  { id: 5, xPercent: 62, startY: 185, driftY: -125, driftX: -16, size: 11, kind: "sparkle", delayFrac: 0.12, lifeFrac: 0.78 },
  { id: 6, xPercent: 19, startY: 340, driftY: -110, driftX: 8, size: 5, kind: "dot", delayFrac: 0.18, lifeFrac: 0.74 },
  { id: 7, xPercent: 81, startY: 330, driftY: -118, driftX: -8, size: 6, kind: "dot", delayFrac: 0.22, lifeFrac: 0.72 },
  { id: 8, xPercent: 48, startY: 155, driftY: -95, driftX: 10, size: 9, kind: "sparkle", delayFrac: 0.04, lifeFrac: 0.76 },
  { id: 9, xPercent: 54, startY: 310, driftY: -128, driftX: -12, size: 5, kind: "dot", delayFrac: 0.16, lifeFrac: 0.75 },
];

function motionScaleOf(animationSpeed: AnimationSpeed): number {
  return animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;
}

function AmbientMote({
  spec,
  progress,
  isWin,
  color,
}: {
  spec: MoteSpec;
  progress: SharedValue<number>;
  isWin: boolean;
  color: string;
}): JSX.Element {
  const dir = isWin ? 1 : -0.65;
  const animatedStyle = useAnimatedStyle(() => {
    const raw = (progress.value - spec.delayFrac) / spec.lifeFrac;
    const t = Math.min(1, Math.max(0, raw));
    const ease = 1 - Math.pow(1 - t, 1.9);
    const fadeIn = t < 0.16 ? t / 0.16 : 1;
    const fadeOut = t > 0.58 ? 1 - (t - 0.58) / 0.42 : 1;
    const opacity = t <= 0 || t >= 1 ? 0 : fadeIn * fadeOut * (isWin ? 0.85 : 0.55);
    return {
      opacity,
      transform: [
        { translateX: spec.driftX * ease },
        { translateY: spec.driftY * dir * ease },
        { scale: isWin ? 0.75 + ease * 0.4 : 1 - ease * 0.25 },
        { rotate: `${spec.kind === "sparkle" ? 65 * t * dir : 0}deg` },
      ],
    };
  });

  const topAnchor = isWin ? spec.startY : spec.startY - 75;
  return (
    <Animated.View
      style={[
        styles.mote,
        { left: `${spec.xPercent}%`, top: topAnchor },
        animatedStyle,
      ]}
    >
      {spec.kind === "sparkle" && isWin ? (
        <RoyalSvgIcon name="sparkle" size={spec.size} color={color} />
      ) : (
        <View
          style={{
            width: spec.size,
            height: spec.size,
            borderRadius: spec.size / 2,
            backgroundColor: color,
          }}
        />
      )}
    </Animated.View>
  );
}

/**
 * طبقة خلفية ومؤثرات خفيفة أحادية الطلقة لشاشات نهاية الجولة والمباراة.
 * دون حلقات لا نهائية وبقيم حتمية وبلا اعتراض اللمس، وتحترم `reduceMotion` و`animationSpeed`.
 */
export function ResultAtmosphere({
  mood,
  isWin,
  isMatchEnd,
  animationSpeed,
  reduceMotion,
  triggerKey,
}: ResultAtmosphereProps): JSX.Element {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const backdropSource = getResultBackdropAsset(mood);
  const haloSource = getHomeLogoHaloAsset();
  const motion = motionScaleOf(animationSpeed);

  const targetBackdropOpacity = isTactile
    ? isMatchEnd
      ? 0.24
      : 0.14
    : isMatchEnd
      ? 0.58
      : 0.38;
  const targetHaloOpacity = isTactile ? 0.22 : isMatchEnd ? 0.36 : 0.26;
  const haloSize = isMatchEnd ? 188 : 138;
  const ringBaseSize = isMatchEnd ? 116 : 92;
  const moteColor = isWin
    ? isTactile
      ? appTheme.tokens.secondary
      : appTheme.colors.goldBright
    : isTactile
      ? appTheme.colors.danger
      : appTheme.colors.dangerSoft;
  const ringColor = isWin ? appTheme.colors.goldBright : isTactile ? appTheme.colors.danger : appTheme.colors.dangerSoft;

  const backdropOpacity = useSharedValue(reduceMotion ? targetBackdropOpacity : 0);
  const haloOpacity = useSharedValue(reduceMotion ? targetHaloOpacity : 0);
  const haloRotate = useSharedValue(0);
  const haloScale = useSharedValue(reduceMotion ? 1 : 0.84);
  const ring1 = useSharedValue(0);
  const ring2 = useSharedValue(0);
  const moteProgress = useSharedValue(0);
  const [motesVisible, setMotesVisible] = useState(!reduceMotion);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(backdropOpacity);
      cancelAnimation(haloOpacity);
      cancelAnimation(haloRotate);
      cancelAnimation(haloScale);
      cancelAnimation(ring1);
      cancelAnimation(ring2);
      cancelAnimation(moteProgress);
      backdropOpacity.value = targetBackdropOpacity;
      haloOpacity.value = targetHaloOpacity;
      haloRotate.value = 0;
      haloScale.value = 1;
      ring1.value = 1;
      ring2.value = 1;
      moteProgress.value = 0;
      setMotesVisible(false);
      return;
    }

    setMotesVisible(true);
    backdropOpacity.value = 0;
    haloOpacity.value = 0;
    haloRotate.value = 0;
    haloScale.value = 0.84;
    ring1.value = 0;
    ring2.value = 0;
    moteProgress.value = 0;

    backdropOpacity.value = withTiming(targetBackdropOpacity, {
      duration: Math.round(420 * motion),
      easing: Easing.out(Easing.cubic),
    });

    if (isWin) {
      haloOpacity.value = withTiming(targetHaloOpacity, {
        duration: Math.round(520 * motion),
        easing: Easing.out(Easing.cubic),
      });
      haloScale.value = withTiming(1.04, {
        duration: Math.round(1400 * motion),
        easing: Easing.out(Easing.cubic),
      });
      haloRotate.value = withTiming(42, {
        duration: Math.round(2200 * motion),
        easing: Easing.out(Easing.cubic),
      });
    }

    ring1.value = withTiming(1, {
      duration: Math.round(720 * motion),
      easing: Easing.out(Easing.cubic),
    });

    if (isMatchEnd && isWin) {
      ring2.value = withDelay(
        Math.round(170 * motion),
        withTiming(1, {
          duration: Math.round(820 * motion),
          easing: Easing.out(Easing.cubic),
        }),
      );
    }

    const moteDuration = Math.round(1650 * motion);
    moteProgress.value = withTiming(1, {
      duration: moteDuration,
      easing: Easing.linear,
    });

    const hideTimer = setTimeout(() => {
      setMotesVisible(false);
    }, moteDuration + 80);

    return () => {
      clearTimeout(hideTimer);
      cancelAnimation(backdropOpacity);
      cancelAnimation(haloOpacity);
      cancelAnimation(haloRotate);
      cancelAnimation(haloScale);
      cancelAnimation(ring1);
      cancelAnimation(ring2);
      cancelAnimation(moteProgress);
    };
  }, [
    backdropOpacity,
    haloOpacity,
    haloRotate,
    haloScale,
    isMatchEnd,
    isWin,
    moteProgress,
    motion,
    reduceMotion,
    ring1,
    ring2,
    targetBackdropOpacity,
    targetHaloOpacity,
    triggerKey,
  ]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));
  const haloStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.value,
    transform: [{ scale: haloScale.value }, { rotate: `${haloRotate.value}deg` }],
  }));
  const ring1Style = useAnimatedStyle(() => ({
    opacity: ring1.value <= 0 || ring1.value >= 1 ? 0 : (1 - ring1.value) * 0.72,
    transform: [{ scale: 0.55 + ring1.value * 1.3 }],
  }));
  const ring2Style = useAnimatedStyle(() => ({
    opacity: ring2.value <= 0 || ring2.value >= 1 ? 0 : (1 - ring2.value) * 0.56,
    transform: [{ scale: 0.55 + ring2.value * 1.65 }],
  }));

  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={StyleSheet.absoluteFillObject}
    >
      {backdropSource && (
        <Animated.View style={[StyleSheet.absoluteFillObject, backdropStyle]}>
          <Image
            source={backdropSource}
            resizeMode="cover"
            style={StyleSheet.absoluteFillObject}
            accessible={false}
          />
        </Animated.View>
      )}
      <View
        style={[
          StyleSheet.absoluteFillObject,
          isTactile ? styles.tactileVeil : styles.darkVeil,
        ]}
      />
      {isWin && haloSource && (
        <View style={[styles.upperFocalHost, { top: isMatchEnd ? 46 : 58 }]}>
          <Animated.View style={[{ width: haloSize, height: haloSize }, haloStyle]}>
            <Image
              source={haloSource}
              resizeMode="contain"
              style={styles.haloImage}
              accessible={false}
            />
          </Animated.View>
        </View>
      )}
      <View style={[styles.upperFocalHost, { top: isMatchEnd ? 82 : 80 }]}>
        <Animated.View
          style={[
            styles.shockRing,
            {
              width: ringBaseSize,
              height: ringBaseSize,
              borderRadius: ringBaseSize / 2,
              borderColor: ringColor,
            },
            ring1Style,
          ]}
        />
        {isMatchEnd && isWin && (
          <Animated.View
            style={[
              styles.shockRing,
              {
                width: ringBaseSize,
                height: ringBaseSize,
                borderRadius: ringBaseSize / 2,
                borderColor: appTheme.colors.goldPale,
                borderWidth: 1.5,
              },
              ring2Style,
            ]}
          />
        )}
      </View>
      {motesVisible &&
        AMBIENT_MOTES.map((spec) => (
          <AmbientMote
            key={spec.id}
            spec={spec}
            progress={moteProgress}
            isWin={isWin}
            color={moteColor}
          />
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  darkVeil: {
    backgroundColor: "rgba(5, 16, 14, 0.34)",
  },
  tactileVeil: {
    backgroundColor: "rgba(247, 241, 228, 0.76)",
  },
  upperFocalHost: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  haloImage: {
    width: "100%",
    height: "100%",
  },
  shockRing: {
    position: "absolute",
    borderWidth: 2.2,
  },
  mote: {
    position: "absolute",
  },
});
