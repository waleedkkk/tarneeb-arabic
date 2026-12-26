import { useEffect } from "react";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useGame } from "@/lib/tarneeb/game-context";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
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
  const { settings } = useGame();
  const { state, level, daily, xpEvent } = useProgression();
  const reduceMotion = useReduceMotion();
  const ratio = level.xpForNext > 0 ? Math.min(1, Math.max(0, level.xpIntoLevel / level.xpForNext)) : 0;
  const targetPct = Math.round(ratio * 100);
  const completedCount = daily.filter((c) => c.completed).length;

  const fillPct = useSharedValue(animateFill && !reduceMotion ? 0 : targetPct);
  useEffect(() => {
    if (reduceMotion) {
      fillPct.value = targetPct;
      return;
    }
    fillPct.value = animateFill
      ? withDelay(440, withTiming(targetPct, { duration: 640, easing: Easing.out(Easing.cubic) }))
      : withTiming(targetPct, { duration: 320, easing: Easing.out(Easing.cubic) });
  }, [animateFill, fillPct, reduceMotion, targetPct]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${fillPct.value}%`,
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`المستوى ${level.level}، ${level.xpIntoLevel} من ${level.xpForNext} نقطة خبرة، افتح تحديات اليوم`}
      onPress={onOpenChallenges}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: appTheme.chrome.homeCardBg, shadowColor: appTheme.surfaces.cardShadow },
        pressed && styles.pressed,
      ]}
    >
      <HomeCardCrestFinial />
      <View pointerEvents="none" style={styles.innerRim} />
      <View pointerEvents="none" style={styles.topSheen} />

      <View style={styles.topRow}>
        <View style={styles.levelGroup}>
          <AvatarFrameRing frame={settings.avatarFrame} style={styles.levelBadgeRing}>
            <View style={styles.levelBadge}>
              <Text maxFontSizeMultiplier={1.35} style={[styles.levelBadgeText, { color: appTheme.colors.night }]}>{level.level}</Text>
            </View>
          </AvatarFrameRing>
          <View style={styles.levelMeta}>
            <Text maxFontSizeMultiplier={1.35} style={styles.levelTitle}>المستوى {level.level}</Text>
            <Text maxFontSizeMultiplier={1.35} style={styles.xpText}>
              {level.xpIntoLevel} / {level.xpForNext} XP
            </Text>
          </View>
        </View>

        <View style={styles.rightMeta}>
          <View style={styles.streakPill}>
            <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={13} />
            <Text maxFontSizeMultiplier={1.35} style={styles.streakText}>{state.streak} يوم</Text>
          </View>
          <View style={styles.dotsRow} accessible accessibilityLabel={`مكتمل ${completedCount} من ${daily.length} من تحديات اليوم`}>
            {daily.slice(0, 3).map((item) => (
              <View
                key={item.id}
                style={[styles.dot, item.completed && styles.dotDone]}
              />
            ))}
          </View>
        </View>
      </View>

      <View style={styles.bottomRow}>
        <View style={[styles.barTrack, { backgroundColor: appTheme.chrome.barTrackBg }]}>
          <Animated.View style={[styles.barFill, fillStyle]} />
        </View>
        {xpEvent.active ? (
          <View
            style={styles.eventPill}
            accessible
            accessibilityLabel={`مضاعف خبرة ${xpEvent.multiplier}${xpEvent.label ? ` — ${xpEvent.label}` : ""}`}
          >
            <Text maxFontSizeMultiplier={1.35} style={styles.eventPillText} numberOfLines={1}>
              مضاعف خبرة ×{xpEvent.multiplier}{xpEvent.label ? ` — ${xpEvent.label}` : ""}
            </Text>
          </View>
        ) : null}
        <Text maxFontSizeMultiplier={1.35} style={[styles.challengesLink, { color: appTheme.colors.mintPale }]}>تحديات اليوم</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: 336,
    height: PROGRESSION_CARD_HEIGHT,
    borderRadius: 17,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: "rgba(9, 44, 33, 0.84)",
    borderWidth: 1.2,
    borderColor: "rgba(227, 179, 65, 0.56)",
    justifyContent: "space-between",
    direction: "ltr",
    shadowColor: "#02120C",
    shadowOpacity: 0.42,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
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
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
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
    shadowColor: APP_COLORS.gold,
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  levelBadgeText: {
    color: APP_COLORS.night,
    fontSize: 15.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
  },
  levelMeta: {
    alignItems: "stretch",
  },
  levelTitle: {
    color: APP_COLORS.cream,
    fontSize: 13.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    lineHeight: 17,
  },
  xpText: {
    color: APP_COLORS.goldPale,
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
    color: APP_COLORS.goldPale,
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
    backgroundColor: APP_COLORS.gold,
    borderColor: "#F6D986",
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
    backgroundColor: "rgba(2, 16, 11, 0.56)",
    borderWidth: 0.75,
    borderColor: "rgba(246, 217, 134, 0.22)",
    overflow: "hidden",
    flexDirection: arabicRow(),
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: "#E8BA4A",
  },
  eventPill: {
    maxWidth: 132,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: APP_COLORS.gold,
    borderWidth: 1,
    borderColor: APP_COLORS.goldPale,
    alignItems: "center",
    justifyContent: "center",
  },
  eventPillText: {
    color: APP_COLORS.night,
    fontSize: 10,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  challengesLink: {
    color: APP_COLORS.mintPale,
    fontSize: 11,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
});
