import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useGame } from "@/lib/tarneeb/game-context";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AvatarFrameRing } from "./avatar-frame-ring";
import { RoyalBadgeArt } from "./royal-icons";

export const PROGRESSION_CARD_HEIGHT = 76;

export function ProgressionCard({ onOpenChallenges }: { onOpenChallenges: () => void }) {
  const { settings } = useGame();
  const { state, level, daily } = useProgression();
  const ratio = level.xpForNext > 0 ? Math.min(1, Math.max(0, level.xpIntoLevel / level.xpForNext)) : 0;
  const completedCount = daily.filter((c) => c.completed).length;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`المستوى ${level.level}، ${level.xpIntoLevel} من ${level.xpForNext} نقطة خبرة، افتح تحديات اليوم`}
      onPress={onOpenChallenges}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.topRow}>
        <View style={styles.levelGroup}>
          <AvatarFrameRing frame={settings.avatarFrame} style={styles.levelBadgeRing}>
            <View style={styles.levelBadge}>
              <Text style={styles.levelBadgeText}>{level.level}</Text>
            </View>
          </AvatarFrameRing>
          <View style={styles.levelMeta}>
            <Text style={styles.levelTitle}>المستوى {level.level}</Text>
            <Text style={styles.xpText}>
              {level.xpIntoLevel} / {level.xpForNext} XP
            </Text>
          </View>
        </View>

        <View style={styles.rightMeta}>
          <View style={styles.streakPill}>
            <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={13} />
            <Text style={styles.streakText}>{state.streak} يوم</Text>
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
        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
        <Text style={styles.challengesLink}>تحديات اليوم</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: 332,
    height: PROGRESSION_CARD_HEIGHT,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "rgba(255,248,231,0.08)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.4)",
    justifyContent: "space-between",
    direction: "ltr",
  },
  pressed: {
    opacity: 0.85,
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
    gap: 9,
  },
  levelBadgeRing: {
    padding: 2,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  levelBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  levelBadgeText: {
    color: APP_COLORS.night,
    fontSize: 15,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
  },
  levelMeta: {
    alignItems: "stretch",
  },
  levelTitle: {
    color: APP_COLORS.cream,
    fontSize: 13,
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
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(227,179,65,0.14)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.35)",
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
    backgroundColor: "rgba(217,238,228,0.28)",
  },
  dotDone: {
    backgroundColor: APP_COLORS.gold,
  },
  bottomRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
  },
  barTrack: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,248,231,0.14)",
    overflow: "hidden",
    flexDirection: arabicRow(),
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: APP_COLORS.gold,
  },
  challengesLink: {
    color: APP_COLORS.mintPale,
    fontSize: 11,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
});
