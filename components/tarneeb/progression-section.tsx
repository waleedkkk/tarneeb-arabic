import { HomeCardCrestFinial } from "@/components/tarneeb/home-majlis-stage";
import { SectionCard } from "@/components/ui/section-card";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { getEffectiveRewards, isRewardGranted, isRewardUnlocked } from "@/lib/tarneeb/progression/rewards";
import { DAILY_ALL_CHALLENGES_BONUS_XP } from "@/lib/tarneeb/progression/state";
import { levelFromXp } from "@/lib/tarneeb/progression/xp";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS, APP_SURFACES } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { RoyalBadgeArt, RoyalSvgIcon } from "./royal-icons";

export function ProgressionSection() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const { state, daily, weekly, prestige, attendanceCalendar, claimDailyAttendance } = useProgression();
  const remoteConfig = useRemoteGameConfig();
  const { grantedRewardIds } = usePlayerAccountLive();
  const [rewardsExpanded, setRewardsExpanded] = useState(false);
  const rewardOverrides = remoteConfig.config.progression.unlockMatrix.rewardOverrides;
  const xpEconomy = remoteConfig.config.progression.xpEconomy;
  const level = levelFromXp(state.totalXp, xpEconomy);
  const ratio = level.xpForNext > 0 ? Math.min(1, Math.max(0, level.xpIntoLevel / level.xpForNext)) : 0;
  const dailyCompletedCount = daily.filter((item) => item.completed).length;
  const dailyChestClaimed = state.day?.allBonusClaimed === true;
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
  const accentLabelColor = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;

  return (
    <View style={styles.container}>
      <View style={styles.heroWrap}>
        <HomeCardCrestFinial />
        <SectionCard index={0} featured>
          <View style={styles.levelHeader}>
            <View
              style={[
                styles.levelBadgeRing,
                { borderColor: appTheme.surfaces.cardBorderStrong, backgroundColor: appTheme.surfaces.accentSoft },
              ]}
            >
              <View style={[styles.levelBadge, { backgroundColor: appTheme.colors.gold }]}>
                <Text style={[styles.levelBadgeText, { color: appTheme.colors.night }]}>{level.level}</Text>
              </View>
            </View>
            <View style={styles.levelTitles}>
              <Text style={[styles.levelTitle, { color: appTheme.colors.cream }]}>المستوى {level.level}</Text>
              <Text style={[styles.levelSub, { color: appTheme.colors.mint }]}>
                {state.totalXp} XP إجمالي · {level.xpIntoLevel} / {level.xpForNext} للمستوى التالي
              </Text>
              {prestige.unlocked ? (
                <View style={styles.prestigeRow}>
                  <View
                    style={[
                      styles.prestigePill,
                      {
                        backgroundColor: appTheme.surfaces.accentSoft,
                        borderColor: appTheme.colors.gold,
                      },
                    ]}
                  >
                    <Text maxFontSizeMultiplier={1.25} style={[styles.prestigeText, { color: accentLabelColor }]}>
                      {`★ ${prestige.title}`}
                    </Text>
                  </View>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.prestigeHint, { color: appTheme.colors.mint }]}>
                    التالي: مستوى {prestige.nextTierLevel}
                  </Text>
                </View>
              ) : null}
            </View>
            <View
              style={[
                styles.streakPill,
                { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
              ]}
            >
              <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={13} />
              <Text style={[styles.streakText, { color: accentLabelColor }]}>{state.streak} يوم</Text>
            </View>
          </View>
          <View style={[styles.barTrack, { backgroundColor: appTheme.chrome.barTrackBg }]}>
            <View style={[styles.barFill, { backgroundColor: appTheme.colors.gold, width: `${Math.round(ratio * 100)}%` }]} />
          </View>
        </SectionCard>
      </View>

      <SectionCard title="تقويم الحضور (7 أيام)" hint="ادخل كل يوم لاستلام مكافأتك دون فقدان التقدّم." index={1}>
        <View style={styles.attendanceGrid}>
          {attendanceCalendar.slots.map((slot) => {
            const isClaimed = slot.status === "claimed";
            const isClaimable = slot.status === "claimable";
            return (
              <View
                key={slot.day}
                style={[
                  styles.attendanceSlot,
                  {
                    backgroundColor: isClaimable
                      ? appTheme.surfaces.accentSoft
                      : isClaimed
                        ? appTheme.chrome.homeCardSolvedBg
                        : appTheme.surfaces.cardSurfaceSubtle,
                    borderColor: isClaimable
                      ? appTheme.colors.gold
                      : isClaimed
                        ? appTheme.chrome.memberActiveBorder
                        : appTheme.surfaces.divider,
                  },
                ]}
              >
                <Text maxFontSizeMultiplier={1.2} style={[styles.attendanceDay, { color: isClaimable ? accentLabelColor : appTheme.colors.mint }]}>
                  {slot.day}
                </Text>
                <Text maxFontSizeMultiplier={1.15} style={[styles.attendanceXp, { color: appTheme.colors.cream }]}>
                  {isClaimed ? "✓" : `+${slot.xp}`}
                </Text>
              </View>
            );
          })}
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={
            attendanceCalendar.canClaimToday
              ? `استلام مكافأة حضور اليوم ${attendanceCalendar.nextReward.day} بقيمة ${attendanceCalendar.nextReward.xp} نقطة خبرة`
              : "تم استلام حضور اليوم"
          }
          disabled={!attendanceCalendar.canClaimToday}
          activeOpacity={0.82}
          onPress={() => claimDailyAttendance()}
          style={[
            styles.attendanceClaimButton,
            {
              backgroundColor: attendanceCalendar.canClaimToday ? appTheme.colors.gold : appTheme.surfaces.cardSurfaceSubtle,
              borderColor: attendanceCalendar.canClaimToday ? appTheme.colors.goldDeep : appTheme.surfaces.divider,
              borderBottomWidth: attendanceCalendar.canClaimToday && isTactile ? 3 : 1,
            },
          ]}
        >
          <Text
            maxFontSizeMultiplier={1.25}
            style={[
              styles.attendanceClaimText,
              { color: attendanceCalendar.canClaimToday ? appTheme.colors.night : appTheme.colors.mint },
            ]}
          >
            {attendanceCalendar.canClaimToday
              ? `استلام مكافأة اليوم (+${attendanceCalendar.nextReward.xp} XP)`
              : "تم استلام حضور اليوم ✓"}
          </Text>
        </TouchableOpacity>
      </SectionCard>

      <SectionCard title="التحديات" index={2}>
        <View style={styles.challengesList}>
          {daily.length >= 3 ? (
            <View
              style={[
                styles.dailyChestBanner,
                {
                  backgroundColor: dailyChestClaimed ? appTheme.chrome.homeCardSolvedBg : appTheme.surfaces.accentSoft,
                  borderColor: dailyChestClaimed ? appTheme.chrome.memberActiveBorder : appTheme.colors.gold,
                },
              ]}
            >
              <RoyalSvgIcon name="trophy" size={16} color={accentLabelColor} />
              <Text maxFontSizeMultiplier={1.25} style={[styles.dailyChestText, { color: appTheme.colors.cream }]}>
                {`صندوق التحديات الثلاثة (+${DAILY_ALL_CHALLENGES_BONUS_XP} XP)`}
              </Text>
              <Text maxFontSizeMultiplier={1.25} style={[styles.dailyChestCount, { color: accentLabelColor }]}>
                {dailyChestClaimed ? "تم استلام الصندوق ✓" : `${dailyCompletedCount}/3`}
              </Text>
            </View>
          ) : null}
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
      </SectionCard>

      <SectionCard title="أفضل أرقامي" index={3}>
        <View style={styles.bestsGrid}>
          <BestMetric label="أفضل سلسلة أيام" value={`${state.bestStreak}`} />
          <BestMetric label="أعلى طلب محقق" value={state.bests.bestBidMade > 0 ? `${state.bests.bestBidMade}` : "—"} />
          <BestMetric label="أطول سلسلة جولات رابحة" value={`${state.bests.bestRoundWinStreak}`} />
          <BestMetric label="أكثر XP بيوم" value={`${state.bests.mostXpInDay}`} />
        </View>
      </SectionCard>

      <SectionCard
        title={`المكافآت · ${unlockedRewards.length}/${visibleRewards.length}`}
        index={3}
        action={
          canToggleRewards ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={rewardsExpanded ? "طي قائمة المكافآت" : "عرض جميع المكافآت"}
              activeOpacity={0.8}
              onPress={() => setRewardsExpanded((prev) => !prev)}
              style={[
                styles.rewardsToggle,
                { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
              ]}
            >
              <Text style={[styles.rewardsToggleText, { color: accentLabelColor }]}>
                {rewardsExpanded ? "طي" : `عرض الكل (${visibleRewards.length})`}
              </Text>
            </TouchableOpacity>
          ) : null
        }
      >
        <View style={styles.rewardsList}>
          {shownRewards.map((reward) => {
            const granted = isRewardGranted(reward.id, grantedRewardIds);
            const unlocked = isRewardUnlocked(reward.id, level.level, rewardOverrides, grantedRewardIds);
            return (
              <View
                key={reward.id}
                style={[
                  styles.rewardRow,
                  unlocked
                    ? [
                        styles.rewardUnlocked,
                        { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
                      ]
                    : [
                        styles.rewardLocked,
                        {
                          backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                          borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
                        },
                      ],
                ]}
              >
                <View style={styles.rewardIconWrap}>
                  <RoyalSvgIcon
                    name={unlocked ? "check" : "lock"}
                    size={15}
                    color={unlocked ? accentLabelColor : appTheme.colors.mint}
                  />
                </View>
                <Text
                  style={[
                    styles.rewardLabel,
                    { color: appTheme.colors.cream },
                    !unlocked && [styles.rewardLabelLocked, { color: appTheme.colors.mint }],
                  ]}
                >
                  {reward.label}
                </Text>
                <Text
                  style={[
                    styles.rewardStatus,
                    unlocked
                      ? [styles.rewardStatusOpen, { color: accentLabelColor }]
                      : [styles.rewardStatusLocked, { color: appTheme.colors.mint }],
                  ]}
                >
                  {granted ? "ممنوح VIP" : unlocked ? "مفتوح" : `يُفتح بالمستوى ${reward.level}`}
                </Text>
              </View>
            );
          })}
        </View>
      </SectionCard>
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
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const ratio = target > 0 ? Math.min(1, Math.max(0, progress / target)) : 0;
  const accentLabelColor = isTactile ? appTheme.colors.gold : appTheme.colors.goldPale;
  const doneColor = isLight ? appTheme.colors.slate : appTheme.colors.mintPale;

  return (
    <View
      style={[
        styles.challengeCard,
        {
          backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
          borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
        },
        weekly && [
          styles.challengeWeekly,
          { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.cardBorderStrong },
        ],
        completed && [
          styles.challengeDone,
          {
            backgroundColor: isLight ? appTheme.tokens.successSoft : appTheme.surfaces.cardSurfaceSubtle,
            borderColor: isLight ? appTheme.tokens.successBorder : "rgba(180,214,199,0.5)",
          },
        ],
      ]}
    >
      <View style={styles.challengeTop}>
        <Text style={[styles.challengeTitle, { color: appTheme.colors.cream }]}>
          {weekly ? "الأسبوعي: " : ""}
          {title}
        </Text>
        <Text style={[styles.challengeBadge, { color: accentLabelColor }, completed && [styles.challengeBadgeDone, { color: doneColor }]]}>
          {completed ? "مكتمل ✓" : `+${xp} XP`}
        </Text>
      </View>
      <View style={styles.challengeProgressRow}>
        <View style={[styles.barTrackSmall, { backgroundColor: appTheme.surfaces.segmentedTrack }]}>
          <View
            style={[
              styles.barFill,
              { backgroundColor: appTheme.colors.gold },
              completed && [styles.barFillDone, { backgroundColor: isLight ? appTheme.colors.slate : appTheme.colors.mint }],
              { width: `${Math.round(ratio * 100)}%` },
            ]}
          />
        </View>
        <Text style={[styles.challengeCount, { color: appTheme.colors.mint }]}>
          {progress} / {target}
        </Text>
      </View>
    </View>
  );
}

function BestMetric({ label, value }: { label: string; value: string }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  return (
    <View
      style={[
        styles.bestCard,
        {
          backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
          borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.cardBorder,
        },
      ]}
    >
      <Text style={[styles.bestValue, { color: isTactile ? appTheme.colors.cream : appTheme.colors.goldPale }]}>{value}</Text>
      <Text style={[styles.bestLabel, { color: appTheme.colors.mint }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 12,
    direction: "ltr",
  },
  heroWrap: {
    position: "relative",
    paddingTop: 6,
  },
  levelHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  levelBadgeRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: APP_SURFACES.cardBorderStrong,
    backgroundColor: APP_SURFACES.accentSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  levelBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  levelBadgeText: {
    color: APP_COLORS.night,
    fontSize: 17,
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
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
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
    backgroundColor: APP_SURFACES.segmentedTrack,
    overflow: "hidden",
    flexDirection: arabicRow(),
  },
  barTrackSmall: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    backgroundColor: APP_SURFACES.segmentedTrack,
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
  challengesList: {
    gap: 8,
    marginTop: 4,
  },
  challengeCard: {
    borderRadius: 14,
    padding: 12,
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderWidth: 1,
    borderColor: APP_SURFACES.pillBorder,
    gap: 7,
  },
  challengeWeekly: {
    borderColor: APP_SURFACES.cardBorderStrong,
    backgroundColor: APP_SURFACES.accentSoft,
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
    marginTop: 4,
  },
  bestCard: {
    width: "48%",
    flexGrow: 1,
    minHeight: 74,
    borderRadius: 14,
    padding: 12,
    alignItems: "stretch",
    justifyContent: "center",
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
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
  rewardsToggle: {
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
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
    marginTop: 4,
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
    backgroundColor: APP_SURFACES.accentSoft,
    borderColor: APP_SURFACES.accentBorder,
  },
  rewardLocked: {
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderColor: APP_SURFACES.pillBorder,
  },
  rewardIconWrap: {
    width: 20,
    alignItems: "center",
    justifyContent: "center",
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
  prestigeRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
    marginTop: 5,
    flexWrap: "wrap",
  },
  prestigePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  prestigeText: {
    fontSize: 10.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  prestigeHint: {
    fontSize: 10.5,
    writingDirection: "rtl",
  },
  attendanceGrid: {
    flexDirection: arabicRow(),
    gap: 5,
    marginBottom: 10,
  },
  attendanceSlot: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 4,
  },
  attendanceDay: {
    fontSize: 10,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
  },
  attendanceXp: {
    fontSize: 11,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
  },
  attendanceClaimButton: {
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  attendanceClaimText: {
    fontSize: 13,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
  dailyChestBanner: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  dailyChestText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  dailyChestCount: {
    fontSize: 11.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
});
