import { useEffect } from "react";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useGame } from "@/lib/tarneeb/game-context";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import { Pressable, StyleSheet, Text, View } from "react-native";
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
import { useReduceMotion } from "@/components/ui/section-card";
import { AvatarFrameRing } from "./avatar-frame-ring";
import { HomeCardCrestFinial } from "./home-majlis-stage";
import { RoyalBadgeArt } from "./royal-icons";

export const PROGRESSION_CARD_HEIGHT = 80;

export function ProgressionCard({
  onOpenChallenges,
  animateFill = false,
}: {
  onOpenChallenges: () => void;
  animateFill?: boolean;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const { settings } = useGame();
  const { state, level, daily, xpEvent } = useProgression();
  const reduceMotion = useReduceMotion();
  const ratio = level.xpForNext > 0 ? Math.min(1, Math.max(0, level.xpIntoLevel / level.xpForNext)) : 0;
  const targetPct = Math.round(ratio * 100);
  const completedCount = daily.filter((c) => c.completed).length;

  const fillPct = useSharedValue(animateFill && !reduceMotion ? 0 : targetPct);
  const pressProgress = useSharedValue(0);
  const glintPulse = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      fillPct.value = targetPct;
      return;
    }
    fillPct.value = animateFill
      ? withDelay(440, withTiming(targetPct, { duration: 640, easing: Easing.out(Easing.cubic) }))
      : withTiming(targetPct, { duration: 320, easing: Easing.out(Easing.cubic) });
  }, [animateFill, fillPct, reduceMotion, targetPct]);

  useEffect(() => {
    if (!isTactile || reduceMotion || targetPct <= 0 || targetPct >= 100) {
      cancelAnimation(glintPulse);
      glintPulse.value = 0;
      return;
    }
    glintPulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(glintPulse);
    };
  }, [glintPulse, isTactile, reduceMotion, targetPct]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${fillPct.value}%`,
  }));

  const pressStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: pressProgress.value * (isTactile ? 1.5 : 0) },
      { scale: 1 - pressProgress.value * 0.015 },
    ],
  }));

  const glintStyle = useAnimatedStyle(() => ({
    opacity: 0.36 + glintPulse.value * 0.42,
  }));

  const barFillColor = isTactile ? appTheme.colors.slate : appTheme.colors.goldBright;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`المستوى ${level.level}، ${level.xpIntoLevel} من ${level.xpForNext} نقطة خبرة، افتح تحديات اليوم`}
      onPress={onOpenChallenges}
      onPressIn={() => {
        if (reduceMotion) {
          pressProgress.value = 1;
          return;
        }
        pressProgress.value = withTiming(1, { duration: 95, easing: Easing.out(Easing.quad) });
      }}
      onPressOut={() => {
        if (reduceMotion) {
          pressProgress.value = 0;
          return;
        }
        pressProgress.value = withSpring(0, { damping: 14, stiffness: 280, mass: 0.75 });
      }}
      style={styles.cardOuter}
    >
      <Animated.View
        style={[
          styles.card,
          {
            backgroundColor: appTheme.chrome.homeCardBg,
            shadowColor: appTheme.surfaces.cardShadow,
            borderRadius: isTactile ? appTheme.style.cardRadius : 17,
            borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1.2,
            borderBottomWidth: isTactile ? appTheme.style.cardBottomLedgeWidth : 1.2,
            borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(227, 179, 65, 0.56)",
            borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : "rgba(227, 179, 65, 0.56)",
          },
          isTactile && styles.tactileShadow,
          pressStyle,
        ]}
      >
        {appTheme.style.showCardCrestFinial ? <HomeCardCrestFinial /> : null}
        {appTheme.style.showInnerRim ? <View pointerEvents="none" style={styles.innerRim} /> : null}
        {appTheme.style.showTopSheen ? <View pointerEvents="none" style={styles.topSheen} /> : null}

        <View style={styles.topRow}>
          <View style={styles.levelGroup}>
            <AvatarFrameRing frame={settings.avatarFrame} style={styles.levelBadgeRing}>
              <View
                style={[
                  styles.levelBadge,
                  isTactile
                    ? {
                        backgroundColor: appTheme.colors.goldBright,
                        borderColor: appTheme.style.cardBorderColor,
                        borderWidth: 1.5,
                        shadowColor: appTheme.style.cardBorderColor,
                        shadowOpacity: 0.14,
                        shadowRadius: 4,
                      }
                    : { shadowColor: appTheme.colors.gold },
                ]}
              >
                <Text
                  maxFontSizeMultiplier={1.35}
                  style={[
                    styles.levelBadgeText,
                    { color: isTactile ? appTheme.colors.cream : appTheme.colors.night },
                  ]}
                >
                  {level.level}
                </Text>
              </View>
            </AvatarFrameRing>
            <View style={styles.levelMeta}>
              <Text maxFontSizeMultiplier={1.35} style={[styles.levelTitle, { color: appTheme.colors.cream }]}>
                المستوى {level.level}
              </Text>
              <Text maxFontSizeMultiplier={1.35} style={[styles.xpText, { color: appTheme.colors.goldPale }]}>
                {level.xpIntoLevel} / {level.xpForNext} XP
              </Text>
            </View>
          </View>

          <View style={styles.rightMeta}>
            <View
              style={[
                styles.streakPill,
                isTactile && {
                  backgroundColor: "rgba(233, 164, 50, 0.2)",
                  borderColor: "rgba(184, 62, 37, 0.36)",
                },
              ]}
            >
              <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={13} />
              <Text maxFontSizeMultiplier={1.35} style={[styles.streakText, { color: appTheme.colors.goldPale }]}>
                {state.streak} يوم
              </Text>
            </View>
            <View style={styles.dotsRow} accessible accessibilityLabel={`مكتمل ${completedCount} من ${daily.length} من تحديات اليوم`}>
              {daily.slice(0, 3).map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.dot,
                    isTactile && {
                      backgroundColor: appTheme.chrome.barTrackBg,
                      borderColor: "rgba(51, 41, 34, 0.28)",
                    },
                    item.completed && [
                      styles.dotDone,
                      {
                        backgroundColor: isTactile ? appTheme.colors.slate : appTheme.colors.gold,
                        borderColor: isTactile ? appTheme.style.cardBorderColor : "#F6D986",
                      },
                    ],
                  ]}
                />
              ))}
            </View>
          </View>
        </View>

        <View style={styles.bottomRow}>
          <View
            style={[
              styles.barTrack,
              { backgroundColor: appTheme.chrome.barTrackBg },
              isTactile && { borderColor: "rgba(51, 41, 34, 0.22)" },
            ]}
          >
            <Animated.View style={[styles.barFill, { backgroundColor: barFillColor }, fillStyle]}>
              {isTactile && targetPct > 0 ? (
                <Animated.View pointerEvents="none" style={[styles.barGlint, glintStyle]} />
              ) : null}
            </Animated.View>
          </View>
          {xpEvent.active ? (
            <View
              style={[
                styles.eventPill,
                {
                  backgroundColor: appTheme.colors.gold,
                  borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.goldPale,
                },
              ]}
              accessible
              accessibilityLabel={`مضاعف خبرة ${xpEvent.multiplier}${xpEvent.label ? ` — ${xpEvent.label}` : ""}`}
            >
              <Text
                maxFontSizeMultiplier={1.35}
                style={[styles.eventPillText, { color: appTheme.colors.night }]}
                numberOfLines={1}
              >
                مضاعف خبرة ×{xpEvent.multiplier}{xpEvent.label ? ` — ${xpEvent.label}` : ""}
              </Text>
            </View>
          ) : null}
          <Text maxFontSizeMultiplier={1.35} style={[styles.challengesLink, { color: appTheme.colors.mintPale }]}>
            تحديات اليوم
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cardOuter: {
    width: "100%",
    maxWidth: 336,
  },
  card: {
    width: "100%",
    height: PROGRESSION_CARD_HEIGHT,
    borderRadius: 17,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1.2,
    borderColor: "rgba(227, 179, 65, 0.56)",
    justifyContent: "space-between",
    direction: "ltr",
    shadowOpacity: 0.42,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  tactileShadow: {
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  innerRim: {
    position: "absolute",
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 13.5,
    borderWidth: 1,
    borderColor: "rgba(246, 217, 134, 0.16)",
  },
  topSheen: {
    position: "absolute",
    top: 0,
    left: 16,
    right: 16,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: "rgba(246, 217, 134, 0.42)",
  },
  topRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
  },
  levelGroup: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
  },
  levelBadgeRing: {
    padding: 2,
    borderRadius: 21,
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  levelBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#D1A237",
    borderWidth: 2,
    borderColor: "#F6D986",
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  levelBadgeText: {
    fontSize: 15.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
  },
  levelMeta: {
    alignItems: "stretch",
  },
  levelTitle: {
    fontSize: 13.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    lineHeight: 17,
  },
  xpText: {
    fontSize: 11,
    fontWeight: "700",
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
    lineHeight: 14,
  },
  rightMeta: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },
  streakPill: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(227, 179, 65, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(246, 217, 134, 0.42)",
  },
  streakText: {
    fontSize: 11,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  dotsRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(217, 238, 228, 0.24)",
    borderWidth: 1,
    borderColor: "rgba(246, 217, 134, 0.26)",
  },
  dotDone: {
    borderWidth: 1,
  },
  bottomRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
  },
  barTrack: {
    flex: 1,
    height: 6.5,
    borderRadius: 999,
    borderWidth: 0.75,
    borderColor: "rgba(246, 217, 134, 0.22)",
    overflow: "hidden",
    flexDirection: arabicRow(),
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
    overflow: "hidden",
  },
  barGlint: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 14,
    borderRadius: 999,
    backgroundColor: "rgba(255, 248, 230, 0.72)",
  },
  eventPill: {
    maxWidth: 132,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  eventPillText: {
    fontSize: 10,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  challengesLink: {
    fontSize: 11,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
});
