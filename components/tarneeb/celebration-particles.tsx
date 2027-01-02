import { useEffect, useState, type JSX } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { useReduceMotion } from "@/components/ui/section-card";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import type { AnimationSpeed } from "@/lib/tarneeb/types";

export type CelebrationVariant = "victory" | "levelUp" | "contract13";

export interface CelebrationParticlesProps {
  active: boolean;
  variant: CelebrationVariant;
  animationSpeed?: AnimationSpeed;
  triggerKey?: string;
}

type ParticleGlyph = "✦" | "♠" | "♥" | "♣" | "♦" | "dot";

interface ParticleSpec {
  id: number;
  glyph: ParticleGlyph;
  angleDeg: number;
  distance: number;
  gravity: number;
  size: number;
  spinDeg: number;
  delayFrac: number;
  lifeFrac: number;
}

const BURST_DURATION_MS = 1800;

const TACTILE_PARTICLE_COLORS = {
  emerald: "#176B57",
  royalGold: "#D6A33A",
  deepEmerald: "#124B3F",
  terracotta: "#B94A35",
} as const;

const PARTICLE_SPECS: readonly ParticleSpec[] = [
  { id: 0, glyph: "✦", angleDeg: -90, distance: 148, gravity: 58, size: 20, spinDeg: 140, delayFrac: 0, lifeFrac: 0.86 },
  { id: 1, glyph: "dot", angleDeg: -108, distance: 122, gravity: 48, size: 9, spinDeg: 0, delayFrac: 0.04, lifeFrac: 0.78 },
  { id: 2, glyph: "♠", angleDeg: -72, distance: 158, gravity: 68, size: 17, spinDeg: -120, delayFrac: 0.02, lifeFrac: 0.88 },
  { id: 3, glyph: "♥", angleDeg: -126, distance: 142, gravity: 64, size: 17, spinDeg: 110, delayFrac: 0.05, lifeFrac: 0.86 },
  { id: 4, glyph: "✦", angleDeg: -54, distance: 134, gravity: 54, size: 18, spinDeg: -165, delayFrac: 0.06, lifeFrac: 0.84 },
  { id: 5, glyph: "♣", angleDeg: -144, distance: 152, gravity: 74, size: 16, spinDeg: 155, delayFrac: 0.03, lifeFrac: 0.9 },
  { id: 6, glyph: "♦", angleDeg: -36, distance: 146, gravity: 70, size: 16, spinDeg: -135, delayFrac: 0.07, lifeFrac: 0.85 },
  { id: 7, glyph: "dot", angleDeg: -160, distance: 118, gravity: 52, size: 8, spinDeg: 0, delayFrac: 0.1, lifeFrac: 0.76 },
  { id: 8, glyph: "✦", angleDeg: -20, distance: 128, gravity: 62, size: 19, spinDeg: 180, delayFrac: 0.08, lifeFrac: 0.84 },
  { id: 9, glyph: "dot", angleDeg: -82, distance: 108, gravity: 44, size: 10, spinDeg: 0, delayFrac: 0.12, lifeFrac: 0.74 },
  { id: 10, glyph: "♠", angleDeg: -116, distance: 172, gravity: 82, size: 18, spinDeg: -145, delayFrac: 0.09, lifeFrac: 0.88 },
  { id: 11, glyph: "♥", angleDeg: -64, distance: 168, gravity: 78, size: 18, spinDeg: 130, delayFrac: 0.11, lifeFrac: 0.86 },
  { id: 12, glyph: "✦", angleDeg: -152, distance: 166, gravity: 76, size: 16, spinDeg: -195, delayFrac: 0.14, lifeFrac: 0.82 },
  { id: 13, glyph: "♣", angleDeg: -28, distance: 162, gravity: 84, size: 15, spinDeg: 170, delayFrac: 0.15, lifeFrac: 0.82 },
  { id: 14, glyph: "dot", angleDeg: -136, distance: 114, gravity: 50, size: 9, spinDeg: 0, delayFrac: 0.16, lifeFrac: 0.72 },
  { id: 15, glyph: "♦", angleDeg: -46, distance: 156, gravity: 72, size: 16, spinDeg: -115, delayFrac: 0.13, lifeFrac: 0.84 },
  { id: 16, glyph: "✦", angleDeg: -98, distance: 180, gravity: 66, size: 21, spinDeg: 210, delayFrac: 0.18, lifeFrac: 0.8 },
  { id: 17, glyph: "dot", angleDeg: -8, distance: 126, gravity: 60, size: 8, spinDeg: 0, delayFrac: 0.2, lifeFrac: 0.72 },
];

function motionScaleOf(animationSpeed: AnimationSpeed): number {
  return animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;
}

function spreadMultiplierOf(variant: CelebrationVariant): number {
  if (variant === "levelUp") return 1.18;
  if (variant === "contract13") return 1.08;
  return 1;
}

function resolveParticleColor(
  variant: CelebrationVariant,
  glyph: ParticleGlyph,
  id: number,
  isTactile: boolean,
): string {
  const alt = id % 2 === 0;
  if (isTactile) {
    if (glyph === "✦") {
      if (variant === "contract13") {
        return alt ? TACTILE_PARTICLE_COLORS.royalGold : TACTILE_PARTICLE_COLORS.emerald;
      }
      return alt ? TACTILE_PARTICLE_COLORS.royalGold : TACTILE_PARTICLE_COLORS.emerald;
    }
    if (glyph === "dot") {
      if (variant === "levelUp") {
        return alt ? TACTILE_PARTICLE_COLORS.emerald : TACTILE_PARTICLE_COLORS.royalGold;
      }
      return alt ? TACTILE_PARTICLE_COLORS.royalGold : TACTILE_PARTICLE_COLORS.emerald;
    }
    if (glyph === "♥" || glyph === "♦") {
      return TACTILE_PARTICLE_COLORS.terracotta;
    }
    if (variant === "levelUp") return TACTILE_PARTICLE_COLORS.emerald;
    if (variant === "contract13") return alt ? TACTILE_PARTICLE_COLORS.royalGold : TACTILE_PARTICLE_COLORS.deepEmerald;
    return alt ? TACTILE_PARTICLE_COLORS.emerald : TACTILE_PARTICLE_COLORS.deepEmerald;
  }
  if (glyph === "✦") {
    if (variant === "contract13") return alt ? APP_COLORS.goldBright : APP_COLORS.goldDeep;
    return alt ? APP_COLORS.goldBright : APP_COLORS.goldPale;
  }
  if (glyph === "dot") {
    if (variant === "levelUp") return alt ? APP_COLORS.gold : APP_COLORS.mintPale;
    if (variant === "contract13") return alt ? APP_COLORS.goldDeep : APP_COLORS.goldPale;
    return alt ? APP_COLORS.gold : APP_COLORS.goldBright;
  }
  if (glyph === "♥" || glyph === "♦") {
    return variant === "contract13" ? APP_COLORS.danger : APP_COLORS.dangerSoft;
  }
  if (variant === "levelUp") return APP_COLORS.mintPale;
  if (variant === "contract13") return APP_COLORS.goldPale;
  return APP_COLORS.cream;
}

function ParticleItem({
  spec,
  progress,
  variant,
  isTactile,
}: {
  spec: ParticleSpec;
  progress: SharedValue<number>;
  variant: CelebrationVariant;
  isTactile: boolean;
}): JSX.Element {
  const spread = spreadMultiplierOf(variant);
  const angleRad = (spec.angleDeg * Math.PI) / 180;
  const vx = Math.cos(angleRad) * spec.distance * spread;
  const vy = Math.sin(angleRad) * spec.distance * spread;
  const color = resolveParticleColor(variant, spec.glyph, spec.id, isTactile);

  const animatedStyle = useAnimatedStyle(() => {
    const raw = (progress.value - spec.delayFrac) / spec.lifeFrac;
    const t = Math.min(1, Math.max(0, raw));
    const easeOut = 1 - Math.pow(1 - t, 2.2);
    const translateX = vx * easeOut;
    const translateY = vy * easeOut + spec.gravity * t * t;
    const scale = t < 0.16 ? (t / 0.16) * 1.1 : 1.1 - ((t - 0.16) / 0.84) * 0.45;
    const fadeIn = t < 0.12 ? t / 0.12 : 1;
    const fadeOut = t > 0.62 ? 1 - (t - 0.62) / 0.38 : 1;
    const opacity = t <= 0 || t >= 1 ? 0 : fadeIn * fadeOut;

    return {
      opacity,
      transform: [
        { translateX },
        { translateY },
        { scale },
        { rotate: `${spec.spinDeg * t}deg` },
      ],
    };
  });

  if (spec.glyph === "dot") {
    return (
      <Animated.View
        style={[
          styles.particle,
          animatedStyle,
          {
            width: spec.size,
            height: spec.size,
            borderRadius: spec.size / 2,
            backgroundColor: color,
          },
        ]}
      />
    );
  }

  return (
    <Animated.View style={[styles.particle, animatedStyle]}>
      <Text style={[styles.glyph, { color, fontSize: spec.size, lineHeight: spec.size + 4 }]}>
        {spec.glyph}
      </Text>
    </Animated.View>
  );
}

/**
 * طبقة جسيمات احتفالية خفيفة (18 عنصرًا محددًا مسبقًا) تنطلق دفعة واحدة
 * عند الفوز بالمباراة أو نجاح طلب 13 أو الترقية، مع احترام سرعة الحركة وتفضيل تقليل الحركة ومنع اعتراض اللمس.
 */
export function CelebrationParticles({
  active,
  variant,
  animationSpeed = "متوازنة",
  triggerKey,
}: CelebrationParticlesProps): JSX.Element | null {
  const appTheme = useAppTheme();
  const reduceMotion = useReduceMotion();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const [visible, setVisible] = useState(false);
  const progress = useSharedValue(0);
  const motion = motionScaleOf(animationSpeed);

  useEffect(() => {
    if (!active || reduceMotion) {
      cancelAnimation(progress);
      progress.value = 0;
      setVisible(false);
      return;
    }

    const duration = Math.round(BURST_DURATION_MS * motion);
    setVisible(true);
    cancelAnimation(progress);
    progress.value = 0;
    progress.value = withTiming(1, {
      duration,
      easing: Easing.linear,
    });

    const hideTimer = setTimeout(() => {
      setVisible(false);
    }, duration + 60);

    return () => {
      clearTimeout(hideTimer);
      cancelAnimation(progress);
    };
  }, [active, motion, progress, reduceMotion, triggerKey, variant]);

  if (reduceMotion) return null;
  if (!visible) return null;

  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={styles.overlay}
    >
      {PARTICLE_SPECS.map((spec) => (
        <ParticleItem key={spec.id} spec={spec} progress={progress} variant={variant} isTactile={isTactile} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  particle: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: {
    fontWeight: "900",
    textAlign: "center",
  },
});
