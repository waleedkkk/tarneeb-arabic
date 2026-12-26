import { SectionCard } from "@/components/ui/section-card";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { getEffectiveRewards, isRewardGranted, isRewardUnlocked } from "@/lib/tarneeb/progression/rewards";
import { levelFromXp } from "@/lib/tarneeb/progression/xp";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { RoyalBadgeArt, RoyalSvgIcon } from "./royal-icons";

export function ProgressionSection() {
  const { state, daily, weekly } = useProgression();
  const remoteConfig = useRemoteGameConfig();
  const { grantedRewardIds } = usePlayerAccountLive();
  const [rewardsExpanded, setRewardsExpanded] = useState(false);
  const rewardOverrides = remoteConfig.config.progression.unlockMatrix.rewardOverrides;
  const xpEconomy = remoteConfig.config.progression.xpEconomy;
  const level = levelFromXp(state.totalXp, xpEconomy);
  const ratio = level.xpForNext > 0 ? Math.min(1, Math.max(0, level.xpIntoLevel / level.xpForNext)) : 0;
  const visibleRewards = getEffectiveRewards(rewardOverrides).filter(
    (reward) => !reward.disabled || isRewardGranted(reward.id, grantedRewardIds),
  );
  const unlockedRewards = visibleRewards.filter((reward) =>
    isRewardUnlocked(reward.id, level.level, rewardOverrides, grantedRewardIds),
  );
  const lockedRewards = visibleRewards.filter(
    (reward) => !isRewardUnlocked(reward.id, level.level, rewardOverrides, grantedRewardIds),
  );
  const previewRewards = [
    ...unlockedRewards.slice(-2),
    ...lockedRewards.slice(0, 2),
  ];
  const shownRewards = rewardsExpanded ? visibleRewards : previewRewards;
  const canToggleRewards = visibleRewards.length > previewRewards.length;

  return (
    <View style={styles.container}>
      <SectionCard index={0}>
        <View style={styles.levelHeader}>
          <View style={styles.levelBadge}>
            <Text style={styles.levelBadgeText}>{level.level}</Text>
          </View>
          <View style={styles.levelTitles}>
            <Text style={styles.levelTitle}>المستوى {level.level}</Text>
            <Text style={styles.levelSub}>
              {state.totalXp} XP إجمالي · {level.xpIntoLevel} / {level.xpForNext} للمستوى التالي
            </Text>
          </View>
          <View style={styles.streakPill}>
            <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={13} />
            <Text style={styles.streakText}>{state.streak} يوم</Text>
          </View>
        </View>
        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
      </SectionCard>

      <Text style={styles.sectionTitle}>التحديات</Text>
      <View style={styles.challengesList}>
        {daily.map((item) => (
          <ChallengeItem
            key={item.id}
            title={item.def.title}
            progress={item.progress}
            target={item.def.target}
            xp={item.def.xp}
            completed={item.completed}
          />
        ))}
        {weekly && (
          <ChallengeItem
            title={weekly.def.title}
            progress={weekly.progress}
            target={weekly.def.target}
            xp={weekly.def.xp}
            completed={weekly.completed}
            weekly
          />
        )}
      </View>

      <Text style={styles.sectionTitle}>أفضل أرقامي</Text>
      <View style={styles.bestsGrid}>
        <BestMetric label="أفضل سلسلة أيام" value={`${state.bestStreak}`} />
        <BestMetric label="أعلى طلب محقق" value={state.bests.bestBidMade > 0 ? `${state.bests.bestBidMade}` : "—"} />
        <BestMetric label="أطول سلسلة جولات رابحة" value={`${state.bests.bestRoundWinStreak}`} />
        <BestMetric label="أكثر XP بيوم" value={`${state.bests.mostXpInDay}`} />
      </View>

      <View style={styles.rewardsHeader}>
        <Text style={styles.rewardsTitle}>المكافآت</Text>
        {canToggleRewards ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={rewardsExpanded ? "طي قائمة المكافآت" : "عرض جميع المكافآت"}
            activeOpacity={0.8}
            onPress={() => setRewardsExpanded((prev) => !prev)}
            style={styles.rewardsToggle}
          >
            <Text style={styles.rewardsToggleText}>
              {rewardsExpanded ? "طي" : `عرض الكل (${visibleRewards.length})`}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <View style={styles.rewardsList}>
        {shownRewards.map((reward) => {
          const granted = isRewardGranted(reward.id, grantedRewardIds);
          const unlocked = isRewardUnlocked(reward.id, level.level, rewardOverrides, grantedRewardIds);
          return (
            <View key={reward.id} style={[styles.rewardRow, unlocked ? styles.rewardUnlocked : styles.rewardLocked]}>
              <View style={styles.rewardIconWrap}>
                <RoyalSvgIcon
                  name={unlocked ? "check" : "lock"}
                  size={15}
                  color={unlocked ? APP_COLORS.goldPale : APP_COLORS.mint}
                />
              </View>
              <Text style={[styles.rewardLabel, !unlocked && styles.rewardLabelLocked]}>{reward.label}</Text>
              <Text style={[styles.rewardStatus, unlocked ? styles.rewardStatusOpen : styles.rewardStatusLocked]}>
                {granted ? "ممنوح VIP" : unlocked ? "مفتوح" : `يُفتح بالمستوى ${reward.level}`}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function ChallengeItem({
  title,
  progress,
  target,
  xp,
  completed,
  weekly = false,
}: {
  title: string;
  progress: number;
  target: number;
  xp: number;
  completed: boolean;
  weekly?: boolean;
}) {
  const ratio = target > 0 ? Math.min(1, Math.max(0, progress / target)) : 0;
  return (
    <View style={[styles.challengeCard, weekly && styles.challengeWeekly, completed && styles.challengeDone]}>
      <View style={styles.challengeTop}>
        <Text style={styles.challengeTitle}>
          {weekly ? "الأسبوعي: " : ""}
          {title}
        </Text>
        <Text style={[styles.challengeBadge, completed && styles.challengeBadgeDone]}>
          {completed ? "مكتمل ✓" : `+${xp} XP`}
        </Text>
      </View>
      <View style={styles.challengeProgressRow}>
        <View style={styles.barTrackSmall}>
          <View style={[styles.barFill, completed && styles.barFillDone, { width: `${Math.round(ratio * 100)}%` }]} />
        </View>
        <Text style={styles.challengeCount}>
          {progress} / {target}
        </Text>
      </View>
    </View>
  );
}

function BestMetric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.bestCard}>
      <Text style={styles.bestValue}>{value}</Text>
      <Text style={styles.bestLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
    direction: "ltr",
  },
  levelHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  levelBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  levelBadgeText: {
    color: APP_COLORS.night,
    fontSize: 18,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
  },
  levelTitles: {
    flex: 1,
    alignItems: "stretch",
  },
  levelTitle: {
    color: APP_COLORS.cream,
    fontSize: 17,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  levelSub: {
    color: APP_COLORS.mint,
    fontSize: 11,
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    marginTop: 2,
  },
  streakPill: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(227,179,65,0.14)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.38)",
  },
  streakText: {
    color: APP_COLORS.goldPale,
    fontSize: 11,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  barTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,248,231,0.14)",
    overflow: "hidden",
    flexDirection: arabicRow(),
  },
  barTrackSmall: {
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
  barFillDone: {
    backgroundColor: APP_COLORS.mint,
  },
  sectionTitle: {
    color: APP_COLORS.cream,
    fontSize: 17,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    marginTop: 18,
    marginBottom: 8,
  },
  challengesList: {
    gap: 8,
  },
  challengeCard: {
    borderRadius: 14,
    padding: 12,
    backgroundColor: APP_COLORS.pine,
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.14)",
    gap: 7,
  },
  challengeWeekly: {
    borderColor: "rgba(227,179,65,0.5)",
    backgroundColor: "rgba(227,179,65,0.08)",
  },
  challengeDone: {
    borderColor: "rgba(180,214,199,0.5)",
  },
  challengeTop: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  challengeTitle: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  challengeBadge: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  challengeBadgeDone: {
    color: APP_COLORS.mintPale,
  },
  challengeProgressRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
  },
  challengeCount: {
    color: APP_COLORS.mint,
    fontSize: 11,
    fontWeight: "700",
    minWidth: 36,
    textAlign: "left",
  },
  bestsGrid: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 10,
  },
  bestCard: {
    width: "48%",
    minHeight: 74,
    borderRadius: 14,
    padding: 12,
    alignItems: "stretch",
    justifyContent: "center",
    backgroundColor: APP_COLORS.pine,
    borderWidth: 1,
    borderColor: "rgba(245,216,137,0.2)",
  },
  bestValue: {
    color: APP_COLORS.goldPale,
    fontSize: 22,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
  },
  bestLabel: {
    color: APP_COLORS.mint,
    fontSize: 11,
    fontWeight: "700",
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    marginTop: 2,
  },
  rewardsHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 18,
    marginBottom: 8,
  },
  rewardsTitle: {
    color: APP_COLORS.cream,
    fontSize: 17,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  rewardsToggle: {
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,248,231,0.08)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.34)",
  },
  rewardsToggleText: {
    color: APP_COLORS.goldPale,
    fontSize: 11.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  rewardsList: {
    gap: 6,
  },
  rewardRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  rewardUnlocked: {
    backgroundColor: "rgba(22,98,74,0.65)",
    borderColor: "rgba(227,179,65,0.45)",
  },
  rewardLocked: {
    backgroundColor: "rgba(255,248,231,0.05)",
    borderColor: "rgba(255,248,231,0.12)",
  },
  rewardIconWrap: {
    width: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  rewardIcon: {
    color: APP_COLORS.goldPale,
    fontSize: 14,
    fontWeight: "900",
    width: 20,
    textAlign: "center",
  },
  rewardLabel: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  rewardLabelLocked: {
    color: APP_COLORS.mint,
  },
  rewardStatus: {
    fontSize: 11,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  rewardStatusOpen: {
    color: APP_COLORS.goldPale,
  },
  rewardStatusLocked: {
    color: APP_COLORS.mint,
  },
});
