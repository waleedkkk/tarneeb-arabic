import { arabicRow } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, APP_SURFACES } from "@/lib/tarneeb/theme-tokens";
import { useFocusEffect } from "@react-navigation/native";
import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { suitName, suitSymbol } from "@/lib/tarneeb/engine";
import { RoyalScreenBackdrop, RoyalScreenHeader } from "@/components/ui/royal-screen-shell";
import { SectionCard, useTactilePress } from "@/components/ui/section-card";
import { TabTransitionView } from "@/components/ui/tab-transition-view";
import { ProgressionSection } from "@/components/tarneeb/progression-section";
import { StatsTrendChart } from "@/components/tarneeb/stats-trend-chart";
import { LeaderboardCard } from "@/components/tarneeb/leaderboard-card";
import { loadLifetimeCareer, loadStoredStats } from "@/lib/tarneeb/storage";
import {
  seedLifetimeCareerFromRecords,
  summarizeLifetimeCareer,
  type LifetimeCareerState,
} from "@/lib/tarneeb/career-stats";
import type { RoundRecord } from "@/lib/tarneeb/types";

const LeaderboardSheet = lazy(() =>
  import("@/components/tarneeb/leaderboard-sheet").then((m) => ({ default: m.LeaderboardSheet })),
);

type StatsTabId = "progress" | "history";
type MetricTone = "default" | "olive" | "warm" | "negative";

function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat("ar", { day: "numeric", month: "short" }).format(new Date(timestamp));
}

function StatsSubTab({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const press = useTactilePress(isTactile);
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={styles.subTabOuter}
    >
      <View
        style={[
          styles.subTab,
          active && [
            styles.subTabActive,
            {
              backgroundColor: appTheme.colors.gold,
              shadowColor: appTheme.colors.gold,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
              borderWidth: isTactile ? 1.5 : 0,
              borderBottomWidth: isTactile ? 3 : 0,
              borderBottomColor: appTheme.colors.goldDeep,
              shadowOpacity: isTactile ? 0.14 : 0.28,
            },
          ],
          press.animatedStyle,
        ]}
      >
        <Text
          style={[
            styles.subTabText,
            { color: appTheme.colors.mintPale },
            active && [styles.subTabTextActive, { color: appTheme.colors.night }],
          ]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export default function StatsScreen() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const [records, setRecords] = useState<RoundRecord[]>([]);
  const [lifetimeCareer, setLifetimeCareer] = useState<LifetimeCareerState | null>(null);
  const [loading, setLoading] = useState(true);
  const [leaderboardVisible, setLeaderboardVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<StatsTabId>("progress");
  const loadStats = useCallback(async () => {
    setLoading(true);
    const nextRecords = await loadStoredStats();
    const nextCareer = await loadLifetimeCareer(nextRecords);
    setRecords(nextRecords);
    setLifetimeCareer(nextCareer);
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { void loadStats(); }, [loadStats]));
  const summary = useMemo(
    () => summarizeLifetimeCareer(lifetimeCareer ?? seedLifetimeCareerFromRecords(records)),
    [lifetimeCareer, records],
  );
  const ratePct =
    summary.ownContractAttempts === 0
      ? 0
      : Math.min(100, Math.max(0, Number.isFinite(summary.ownContractRate) ? summary.ownContractRate : 0));

  const activeBidRows = summary.bidBreakdown.filter((item) => item.ownAttempts > 0 || item.opponentBroken > 0);
  const historyLabel = summary.totalRounds > 0 ? `سجل الجولات (${summary.totalRounds})` : "سجل الجولات";

  return <TabTransitionView><SafeAreaView edges={["top", "left", "right"]} style={[styles.safe, { backgroundColor: appTheme.colors.ink }]}>
    <RoyalScreenBackdrop />
    <FlatList
      data={activeTab === "history" ? records : []}
      keyExtractor={(item) => `${item.timestamp}-${item.roundNumber}`}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={<>
        <RoyalScreenHeader
          eyebrow="ديوان الإحصاءات"
          title="إحصاءاتك"
          subtitle="تقدّمك وملخص جولاتك على هذا الجهاز."
        />
        <View
          style={[
            styles.subTabBar,
            {
              backgroundColor: appTheme.surfaces.segmentedTrack,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
              borderWidth: appTheme.style.cardBorderWidth,
              borderBottomWidth: isTactile ? 3 : 1,
              borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.cardBorder,
            },
          ]}
          accessibilityRole="tablist"
        >
          <StatsSubTab
            label="التقدّم والتحديات"
            active={activeTab === "progress"}
            onPress={() => setActiveTab("progress")}
          />
          <StatsSubTab
            label={historyLabel}
            active={activeTab === "history"}
            onPress={() => setActiveTab("history")}
          />
        </View>
        {activeTab === "progress" ? (
          <>
            <ProgressionSection />
            <LeaderboardCard onOpen={() => setLeaderboardVisible(true)} />
          </>
        ) : (
          <>
            <View style={styles.metricGrid}>
              <Metric label="الجولات" value={String(summary.totalRounds)} detail={summary.roundWins > 0 ? `${summary.roundWins} فوز (${summary.roundWinRate}%)` : undefined} tone="default" />
              <Metric
                label="نجاح طلباتك"
                value={summary.ownContractAttempts === 0 ? "—" : `${summary.ownContractRate}%`}
                detail={summary.ownContractAttempts === 0 ? "لم تطلب بعد" : `${summary.ownContractsMade} من ${summary.ownContractAttempts}`}
                progressPct={ratePct}
                tone="olive"
              />
              <Metric
                label="لطوش فريقك"
                value={String(summary.tricksTeam0)}
                detail={`مقابل ${summary.tricksTeam1}`}
                tone="warm"
              />
              <Metric
                label="صافي النقاط"
                value={`${summary.netScoreTeam0 >= 0 ? "+" : ""}${summary.netScoreTeam0}`}
                positive={summary.netScoreTeam0 >= 0}
                tone={summary.netScoreTeam0 >= 0 ? "olive" : "negative"}
              />
            </View>
            {summary.totalRounds > 0 ? (
              <View
                style={[
                  styles.highlightsStrip,
                  {
                    backgroundColor: appTheme.surfaces.cardSurface,
                    borderRadius: appTheme.style.cardRadius,
                    borderWidth: appTheme.style.cardBorderWidth,
                    borderBottomWidth: isTactile ? 3 : 1,
                    borderColor: appTheme.style.cardBorderColor,
                    borderBottomColor: appTheme.style.cardLedgeColor,
                  },
                ]}
              >
                <View style={styles.highlightItem}>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.highlightValue, { color: appTheme.colors.cream }]}>{summary.longestWinStreak}</Text>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.highlightLabel, { color: appTheme.colors.mint }]}>أطول سلسلة</Text>
                </View>
                <View style={[styles.highlightDivider, { backgroundColor: appTheme.surfaces.divider }]} />
                <View style={styles.highlightItem}>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.highlightValue, { color: appTheme.colors.cream }]}>{summary.bestBidMade > 0 ? summary.bestBidMade : "—"}</Text>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.highlightLabel, { color: appTheme.colors.mint }]}>أعلى طلب ناجح</Text>
                </View>
                <View style={[styles.highlightDivider, { backgroundColor: appTheme.surfaces.divider }]} />
                <View style={styles.highlightItem}>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.highlightValue, { color: appTheme.colors.cream }]}>{summary.opponentBreaks}</Text>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.highlightLabel, { color: appTheme.colors.mint }]}>كسرات الخصم</Text>
                </View>
                <View style={[styles.highlightDivider, { backgroundColor: appTheme.surfaces.divider }]} />
                <View style={styles.highlightItem}>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.highlightValue, { color: appTheme.colors.cream }]}>{summary.kabwaCount}</Text>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.highlightLabel, { color: appTheme.colors.mint }]}>الكبوات</Text>
                </View>
              </View>
            ) : null}
            {records.length >= 2 && <StatsTrendChart records={records} />}
            {summary.totalRounds > 0 ? (
              <SectionCard
                title="أداؤك حسب نوع الطرنيب"
                hint="نسبة الفوز ونجاح طلبات فريقك لكل طرنيب عبر مسيرتك كاملة."
                titleStyle={{ textAlign: "right" }}
                hintStyle={{ textAlign: "right" }}
              >
                <View style={styles.breakdownList}>
                  {summary.suitBreakdown.map((item) => {
                    const isRedSuit = item.suit === "hearts" || item.suit === "diamonds";
                    const suitPct = item.rounds === 0 ? 0 : Math.min(100, Math.max(0, item.winRate));
                    return (
                      <View key={item.suit} style={styles.breakdownRow}>
                        <View style={styles.breakdownTop}>
                          <View style={styles.breakdownLabelWrap}>
                            <Text
                              style={[
                                styles.breakdownSuitSymbol,
                                {
                                  color: isRedSuit
                                    ? appTheme.colors.dangerSoft
                                    : appTheme.colors.cream,
                                },
                              ]}
                            >
                              {suitSymbol(item.suit)}
                            </Text>
                            <Text maxFontSizeMultiplier={1.25} style={[styles.breakdownTitle, { color: appTheme.colors.cream }]}>
                              {suitName(item.suit)}
                            </Text>
                          </View>
                          <Text maxFontSizeMultiplier={1.25} style={[styles.breakdownMeta, { color: appTheme.colors.mint }]}>
                            {item.rounds === 0
                              ? "بلا جولات"
                              : `${item.winRate}% فوز · ${item.ownMade}/${item.ownAttempts} طلب`}
                          </Text>
                        </View>
                        <View
                          accessible
                          accessibilityRole="progressbar"
                          accessibilityLabel={`أداؤك في ${suitName(item.suit)}: ${suitPct}%`}
                          accessibilityValue={{ min: 0, max: 100, now: suitPct }}
                          style={[styles.breakdownTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]}
                        >
                          <View
                            style={[
                              styles.breakdownFill,
                              {
                                width: `${suitPct}%`,
                                backgroundColor: isRedSuit
                                  ? appTheme.colors.dangerSoft
                                  : isTactile
                                    ? appTheme.colors.slate
                                    : appTheme.colors.gold,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </SectionCard>
            ) : null}
            {summary.totalRounds > 0 ? (
              <SectionCard
                title="دقة طلباتك حسب المستوى (7–13)"
                hint="يُحتسب كل طلب قمت به أو كسرته على الخصم في مسيرتك الدائمة."
                titleStyle={{ textAlign: "right" }}
                hintStyle={{ textAlign: "right" }}
              >
                {activeBidRows.length === 0 ? (
                  <Text style={[styles.breakdownEmpty, { color: appTheme.colors.mint }]}>
                    لم تُسجَّل طلبات بعد — اطلب أول عقد لك لتظهر الدقة هنا.
                  </Text>
                ) : (
                  <View style={styles.breakdownList}>
                    {activeBidRows.map((item) => {
                      const bidPct = item.ownAttempts === 0 ? 0 : Math.min(100, Math.max(0, item.ownContractRate));
                      return (
                        <View key={item.bid} style={styles.breakdownRow}>
                          <View style={styles.breakdownTop}>
                            <View style={styles.breakdownLabelWrap}>
                              <View
                                style={[
                                  styles.bidLevelPill,
                                  {
                                    backgroundColor: appTheme.surfaces.accentSoft,
                                    borderColor: appTheme.surfaces.accentBorder,
                                  },
                                ]}
                              >
                                <Text
                                  maxFontSizeMultiplier={1.25}
                                  style={[styles.bidLevelPillText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}
                                >
                                  طلب {item.bid}
                                </Text>
                              </View>
                              {item.opponentBroken > 0 ? (
                                <Text maxFontSizeMultiplier={1.25} style={[styles.bidBreakBadge, { color: appTheme.colors.gold }]}>
                                  كسر {item.opponentBroken}
                                </Text>
                              ) : null}
                            </View>
                            <Text maxFontSizeMultiplier={1.25} style={[styles.breakdownMeta, { color: appTheme.colors.mint }]}>
                              {item.ownAttempts === 0
                                ? "دفاع فقط"
                                : `${item.ownContractRate}% (${item.ownMade}/${item.ownAttempts})`}
                            </Text>
                          </View>
                          <View
                            accessible
                            accessibilityRole="progressbar"
                            accessibilityLabel={`دقة طلب ${item.bid}: ${bidPct}%`}
                            accessibilityValue={{ min: 0, max: 100, now: bidPct }}
                            style={[styles.breakdownTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]}
                          >
                            <View
                              style={[
                                styles.breakdownFill,
                                {
                                  width: `${bidPct}%`,
                                  backgroundColor: isTactile ? appTheme.colors.slate : appTheme.colors.gold,
                                },
                              ]}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </SectionCard>
            ) : null}
            <View style={styles.historyHeader}>
              <Text style={[styles.historyTitle, { color: appTheme.colors.cream }]}>سجل الجولات</Text>
              {records.length > 0 ? (
                <View
                  style={[
                    styles.historyCountPill,
                    { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
                  ]}
                >
                  <Text style={[styles.historyCountText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}>
                    {summary.totalRounds > records.length
                      ? `آخر ${records.length} من ${summary.totalRounds} جولة`
                      : `${records.length} جولة`}
                  </Text>
                </View>
              ) : null}
            </View>
          </>
        )}
      </>}
      renderItem={({ item, index }) => <RoundHistoryCard record={item} index={index} />}
      ListEmptyComponent={
        activeTab === "history" ? (
          <View
            style={[
              styles.empty,
              {
                backgroundColor: appTheme.surfaces.cardSurface,
                borderRadius: appTheme.style.cardRadius,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
                borderColor: appTheme.style.cardBorderColor,
                borderBottomColor: appTheme.style.cardLedgeColor,
              },
            ]}
          >
            <Text style={[styles.emptyTitle, { color: appTheme.colors.cream }]}>{loading ? "جارٍ تحميل الإحصاءات…" : "لا توجد جولات محفوظة بعد"}</Text>
            <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>{loading ? "" : "أكمل جولة لعب فردي لتظهر نتيجة الطلب واللطوش والنقاط هنا."}</Text>
          </View>
        ) : null
      }
    />
    {leaderboardVisible ? (
      <Suspense fallback={null}>
        <LeaderboardSheet visible onClose={() => setLeaderboardVisible(false)} />
      </Suspense>
    ) : null}
  </SafeAreaView></TabTransitionView>;
}

function Metric({
  label,
  value,
  detail,
  positive,
  progressPct,
  tone = "default",
}: {
  label: string;
  value: string;
  detail?: string;
  positive?: boolean;
  progressPct?: number;
  tone?: MetricTone;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const safePct =
    typeof progressPct === "number" && Number.isFinite(progressPct)
      ? Math.min(100, Math.max(0, progressPct))
      : null;
  const tileBg = !isTactile
    ? appTheme.surfaces.cardSurface
    : tone === "olive"
      ? appTheme.tokens.successSoft
      : tone === "warm"
        ? appTheme.tokens.warningSoft
        : tone === "negative"
          ? appTheme.tokens.dangerSoft
          : appTheme.surfaces.cardSurface;
  const positiveColor = isLight ? appTheme.tokens.success : "#9EE0C6";
  const valueColor =
    positive === false
      ? appTheme.colors.dangerSoft
      : positive === true
        ? positiveColor
        : isTactile && tone === "olive"
          ? appTheme.tokens.success
          : appTheme.colors.cream;
  const labelColor = isTactile && tone === "olive" ? appTheme.tokens.success : appTheme.colors.goldPale;

  return (
    <View
      style={[
        styles.metric,
        {
          backgroundColor: tileBg,
          borderRadius: appTheme.style.cardRadius,
          borderWidth: appTheme.style.cardBorderWidth,
          borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
          borderColor: appTheme.style.cardBorderColor,
          borderBottomColor: appTheme.style.cardLedgeColor,
          shadowColor: appTheme.surfaces.cardShadow,
          shadowOpacity: isTactile ? 0.12 : 0.3,
        },
      ]}
    >
      {appTheme.style.showTopSheen ? (
        <View pointerEvents="none" style={[styles.metricSheen, { backgroundColor: appTheme.surfaces.cardTopSheen }]} />
      ) : null}
      <Text style={[styles.metricValue, { color: valueColor }]}>{value}</Text>
      <Text style={[styles.metricLabel, { color: labelColor }]}>{label}</Text>
      {detail && <Text style={[styles.metricDetail, { color: appTheme.colors.mint }]}>{detail}</Text>}
      {safePct !== null && (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`${label}: ${Math.round(safePct)}%`}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(safePct) }}
          style={[styles.rateBarTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]}
        >
          <View
            style={[
              styles.rateBarFill,
              {
                width: `${safePct}%`,
                backgroundColor: isTactile ? appTheme.colors.slate : appTheme.colors.gold,
              },
            ]}
          />
        </View>
      )}
    </View>
  );
}

function RoundHistoryCard({ record, index }: { record: RoundRecord; index: number }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const score = record.scoreChange0;
  const total = record.tricksTeam0 + record.tricksTeam1 > 0 ? record.tricksTeam0 + record.tricksTeam1 : 13;
  const team0Raw = Number.isFinite(record.tricksTeam0) ? Math.round((record.tricksTeam0 / total) * 100) : 0;
  const team1Raw = Number.isFinite(record.tricksTeam1) ? Math.round((record.tricksTeam1 / total) * 100) : 0;
  const team0Pct = Math.min(100, Math.max(0, team0Raw));
  const team1Pct = Math.min(100 - team0Pct, Math.max(0, team1Raw));
  const positiveColor = isLight ? appTheme.tokens.success : "#9EE0C6";
  const badgeStyle = record.madeContract
    ? isLight
      ? { backgroundColor: appTheme.tokens.successSoft, borderColor: appTheme.tokens.successBorder }
      : styles.resultSuccess
    : isLight
      ? { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.dangerBorder }
      : styles.resultFailed;
  const badgeTextColor = isLight
    ? record.madeContract
      ? appTheme.tokens.success
      : appTheme.tokens.dangerHover
    : appTheme.colors.cream;

  return <SectionCard index={index}>
    <View style={styles.cardTop}>
      <View>
        <Text style={[styles.roundTitle, { color: appTheme.colors.cream }]}>الجولة {record.roundNumber}</Text>
        <Text style={[styles.date, { color: appTheme.colors.mint }]}>{formatDate(record.timestamp)}</Text>
      </View>
      <View style={[styles.resultBadge, badgeStyle]}>
        <Text style={[styles.resultText, { color: badgeTextColor }]}>
          {record.madeContract ? "التزم بالطلب" : "لم يلتزم بالطلب"}
        </Text>
      </View>
    </View>
    <Text style={[styles.contract, { color: appTheme.colors.goldPale }]}>
      {record.bidderName} طلب {record.bid} · {record.isSun ? "صن ☀" : `${suitName(record.trump)} ${suitSymbol(record.trump)}`}{record.kaboot ? " · كبوت" : ""}
    </Text>
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`توزيع اللطوش: فريقك ${record.tricksTeam0} والخصم ${record.tricksTeam1}`}
      accessibilityValue={{ min: 0, max: 100, now: team0Pct }}
      style={[styles.tricksRatioBar, { backgroundColor: appTheme.surfaces.segmentedTrack }]}
    >
      {team0Pct > 0 && (
        <View
          style={[
            styles.tricksRatioTeam0,
            { width: `${team0Pct}%`, backgroundColor: isTactile ? appTheme.tokens.success : "#4ADE80" },
          ]}
        />
      )}
      {team1Pct > 0 && (
        <View
          style={[
            styles.tricksRatioTeam1,
            { width: `${team1Pct}%`, backgroundColor: isTactile ? "rgba(185, 74, 53, 0.72)" : "rgba(245,152,146,0.58)" },
          ]}
        />
      )}
    </View>
    <View style={[styles.cardStats, { borderTopColor: appTheme.surfaces.divider }]}>
      <View>
        <Text style={[styles.cardStatValue, { color: appTheme.colors.cream }]}>{record.tricksTeam0}–{record.tricksTeam1}</Text>
        <Text style={[styles.cardStatLabel, { color: appTheme.colors.mint }]}>اللطوش: فريقك / الخصم</Text>
      </View>
      <View>
        <Text style={[styles.cardStatValue, { color: score < 0 ? appTheme.colors.dangerSoft : positiveColor }]}>
          {score >= 0 ? "+" : ""}{score}
        </Text>
        <Text style={[styles.cardStatLabel, { color: appTheme.colors.mint }]}>نقاط فريقك</Text>
      </View>
    </View>
  </SectionCard>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  content: { padding: 18, paddingBottom: 34 },
  subTabBar: { flexDirection: arabicRow(), gap: 6, marginTop: 4, marginBottom: 6, padding: 4, borderRadius: 16, backgroundColor: APP_SURFACES.segmentedTrack, borderWidth: 1, borderColor: APP_SURFACES.cardBorder },
  subTabOuter: { flex: 1 },
  subTab: { minHeight: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  subTabActive: { backgroundColor: APP_COLORS.gold, shadowColor: APP_COLORS.gold, shadowOpacity: 0.28, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  subTabText: { color: APP_COLORS.mintPale, fontSize: 12.5, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  subTabTextActive: { color: APP_COLORS.night, fontWeight: "900" },
  metricGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 10, marginTop: 14, marginBottom: 14 },
  metric: { width: "48%", flexGrow: 1, minHeight: 104, borderRadius: 18, padding: 14, alignItems: "flex-end", backgroundColor: APP_SURFACES.cardSurface, borderWidth: 1, borderColor: APP_SURFACES.cardBorder, overflow: "hidden", shadowColor: APP_SURFACES.cardShadow, shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  metricSheen: { position: "absolute", top: 0, left: 16, right: 16, height: 1.2, borderRadius: 1, backgroundColor: APP_SURFACES.cardTopSheen, opacity: 0.72 },
  metricValue: { color: APP_COLORS.cream, fontSize: 25, lineHeight: 30, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  metricLabel: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", fontFamily: APP_FONTS.bold, marginTop: 4, writingDirection: "rtl" },
  metricDetail: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  rateBarTrack: { width: "100%", height: 6, borderRadius: 999, marginTop: 8, backgroundColor: APP_SURFACES.segmentedTrack, overflow: "hidden", flexDirection: arabicRow() },
  rateBarFill: { height: "100%", borderRadius: 999, backgroundColor: APP_COLORS.gold },
  positive: { color: "#9EE0C6" }, negative: { color: APP_COLORS.dangerSoft },
  historyHeader: { flexDirection: arabicRow(), justifyContent: "space-between", alignItems: "center", marginTop: 18, marginBottom: 10 },
  historyTitle: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  historyCountPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: APP_SURFACES.accentSoft, borderWidth: 1, borderColor: APP_SURFACES.accentBorder },
  historyCountText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  cardTop: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between" },
  roundTitle: { color: APP_COLORS.cream, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  date: { color: APP_COLORS.mint, fontSize: 11, textAlign: "right", marginTop: 2, writingDirection: "rtl" },
  resultBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1 },
  resultSuccess: { backgroundColor: "rgba(158,224,198,0.16)", borderColor: "rgba(158,224,198,0.42)" },
  resultFailed: { backgroundColor: "rgba(245,152,146,0.14)", borderColor: "rgba(245,152,146,0.42)" },
  resultText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  contract: { color: APP_COLORS.goldPale, fontSize: 13, textAlign: "right", marginTop: 12, writingDirection: "rtl" },
  tricksRatioBar: { width: "100%", height: 7, borderRadius: 999, marginTop: 10, backgroundColor: APP_SURFACES.segmentedTrack, overflow: "hidden", flexDirection: arabicRow() },
  tricksRatioTeam0: { height: "100%", backgroundColor: "#4ADE80" },
  tricksRatioTeam1: { height: "100%", backgroundColor: "rgba(245,152,146,0.58)" },
  cardStats: { flexDirection: arabicRow(), justifyContent: "space-between", marginTop: 13, paddingTop: 11, borderTopWidth: 1, borderTopColor: APP_SURFACES.divider },
  cardStatValue: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  cardStatLabel: { color: APP_COLORS.mint, fontSize: 10, marginTop: 2, writingDirection: "rtl" },
  empty: { alignItems: "center", backgroundColor: APP_SURFACES.cardSurface, borderRadius: 20, borderWidth: 1, borderColor: APP_SURFACES.cardBorder, padding: 26, marginTop: 6 },
  emptyTitle: { color: APP_COLORS.cream, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "center", writingDirection: "rtl" },
  emptyText: { color: APP_COLORS.mint, fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 7, writingDirection: "rtl" },
  highlightsStrip: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", paddingVertical: 12, paddingHorizontal: 8, marginBottom: 14 },
  highlightItem: { flex: 1, alignItems: "center", gap: 2 },
  highlightValue: { fontSize: 17, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  highlightLabel: { fontSize: 10.5, fontWeight: "700", fontFamily: APP_FONTS.bold, writingDirection: "rtl", textAlign: "center" },
  highlightDivider: { width: 1, height: 28, opacity: 0.7 },
  breakdownList: { gap: 11, marginTop: 4 },
  breakdownRow: { gap: 5 },
  breakdownTop: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 8 },
  breakdownLabelWrap: { flexDirection: arabicRow(), alignItems: "center", gap: 6 },
  breakdownSuitSymbol: { fontSize: 15, fontWeight: "800", writingDirection: "ltr" },
  breakdownTitle: { fontSize: 13.5, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  breakdownMeta: { fontSize: 11.5, fontWeight: "700", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  breakdownTrack: { width: "100%", height: 7, borderRadius: 999, overflow: "hidden", flexDirection: arabicRow() },
  breakdownFill: { height: "100%", borderRadius: 999 },
  breakdownEmpty: { fontSize: 12.5, lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  bidLevelPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  bidLevelPillText: { fontSize: 11.5, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  bidBreakBadge: { fontSize: 11, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
});
