import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useGame } from "@/lib/tarneeb/game-context";
import { buildCouncilLeaderboard } from "@/lib/tarneeb/leaderboard/council";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { VICTORY_CREST_ASSET } from "@/lib/tarneeb/card-art";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset, getRankMedalAsset } from "@/lib/tarneeb/ui-art";
import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { RoyalBadgeArt } from "./royal-icons";

export function LeaderboardCard({ onOpen }: { onOpen: () => void }) {
  const { state } = useProgression();
  const { settings } = useGame();

  const council = useMemo(
    () =>
      buildCouncilLeaderboard({
        displayName: "أنت",
        avatarKey: "male",
        avatarFrame: settings.avatarFrame ?? state.avatarFrame ?? null,
        totalXp: state.totalXp,
        streak: state.streak,
      }),
    [settings.avatarFrame, state.avatarFrame, state.totalXp, state.streak],
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`لوحة المتصدرين: مركزك رقم ${council.selfEntry.rank} في المجلس، افتح اللوحة الكاملة`}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.topRow}>
        <View style={styles.titleBlock}>
          <View style={styles.titleRow}>
            <RoyalBadgeArt source={getHubIconAsset("leaderboard")} fallback="🏅" size={18} />
            <Text style={styles.title}>لوحة المتصدرين</Text>
          </View>
          {council.nextRival ? (
            <Text style={styles.subtitle}>
              {`تبقّى ${council.xpToNextRival} XP لتجاوز ${council.nextRival.displayName}`}
            </Text>
          ) : (
            <View style={styles.subtitleRow}>
              <RoyalBadgeArt source={VICTORY_CREST_ASSET} fallback="🏆" size={15} />
              <Text style={styles.subtitle}>أنت في صدارة المجلس!</Text>
            </View>
          )}
        </View>
        <View style={styles.rankBadge}>
          <Text style={styles.rankBadgeValue}>#{council.selfEntry.rank}</Text>
          <Text style={styles.rankBadgeLabel}>في المجلس</Text>
        </View>
      </View>

      <View style={styles.topThreeRow}>
        {council.entries.slice(0, 3).map((entry) => (
          <View key={entry.id} style={styles.podiumChip}>
            <RoyalBadgeArt
              source={getRankMedalAsset(entry.rank)}
              fallback={entry.rank === 1 ? "🥇" : entry.rank === 2 ? "🥈" : "🥉"}
              size={24}
              fallbackStyle={styles.podiumRank}
            />
            <Text style={styles.podiumName} numberOfLines={1}>
              {entry.displayName}
            </Text>
            <Text style={styles.podiumXp}>{entry.totalXp} XP</Text>
          </View>
        ))}
      </View>

      <View style={styles.footerRow}>
        <Text style={styles.footerLink}>عرض ترتيب المجلس والمتصدرين عالميًا ←</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 14,
    borderRadius: 18,
    padding: 14,
    backgroundColor: APP_COLORS.pine,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.36)",
    gap: 10,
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
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    alignItems: "stretch",
  },
  titleRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  subtitleRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  subtitle: {
    color: APP_COLORS.mintPale,
    fontSize: 12,
    marginTop: 2,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  rankBadge: {
    minWidth: 68,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "rgba(227,179,65,0.18)",
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    alignItems: "center",
  },
  rankBadgeValue: {
    color: APP_COLORS.goldPale,
    fontSize: 17,
    fontWeight: "900",
  },
  rankBadgeLabel: {
    color: APP_COLORS.mint,
    fontSize: 9,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  topThreeRow: {
    flexDirection: arabicRow(),
    gap: 8,
  },
  podiumChip: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 7,
    paddingHorizontal: 6,
    backgroundColor: "rgba(255,248,231,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.12)",
    alignItems: "center",
  },
  podiumRank: {
    fontSize: 15,
  },
  podiumName: {
    color: APP_COLORS.cream,
    fontSize: 11,
    fontWeight: "900",
    marginTop: 2,
    writingDirection: "rtl",
  },
  podiumXp: {
    color: APP_COLORS.goldPale,
    fontSize: 10,
    fontWeight: "800",
    marginTop: 1,
  },
  footerRow: {
    alignItems: "flex-end",
  },
  footerLink: {
    color: APP_COLORS.gold,
    fontSize: 12,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
});
