import { arabicRow } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, APP_SURFACES } from "@/lib/tarneeb/theme-tokens";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { suitName, suitSymbol } from "@/lib/tarneeb/engine";
import { RoyalScreenBackdrop, RoyalScreenHeader } from "@/components/ui/royal-screen-shell";
import { SectionCard } from "@/components/ui/section-card";
import { ProgressionSection } from "@/components/tarneeb/progression-section";
import { StatsTrendChart } from "@/components/tarneeb/stats-trend-chart";
import { LeaderboardCard } from "@/components/tarneeb/leaderboard-card";
import { LeaderboardSheet } from "@/components/tarneeb/leaderboard-sheet";
import { loadStoredStats } from "@/lib/tarneeb/storage";
import { summarizeRoundRecords } from "@/lib/tarneeb/stats";
import type { RoundRecord } from "@/lib/tarneeb/types";

type StatsTabId = "progress" | "history";

function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat("ar", { day: "numeric", month: "short" }).format(new Date(timestamp));
}

export default function StatsScreen() {
  const appTheme = useAppTheme();
  const [records, setRecords] = useState<RoundRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [leaderboardVisible, setLeaderboardVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<StatsTabId>("progress");
  const loadStats = useCallback(async () => {
    setLoading(true);
    setRecords(await loadStoredStats());
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { void loadStats(); }, [loadStats]));
  const summary = summarizeRoundRecords(records);
  const ratePct =
    summary.ownContractAttempts === 0
      ? 0
      : Math.min(100, Math.max(0, Number.isFinite(summary.ownContractRate) ? summary.ownContractRate : 0));

  const historyLabel = records.length > 0 ? `سجل الجولات (${records.length})` : "سجل الجولات";

  return <SafeAreaView edges={["top", "left", "right"]} style={[styles.safe, { backgroundColor: appTheme.colors.ink }]}>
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
        <View style={[styles.subTabBar, { backgroundColor: appTheme.surfaces.segmentedTrack }]} accessibilityRole="tablist">
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityLabel="التقدّم والتحديات"
            accessibilityState={{ selected: activeTab === "progress" }}
            activeOpacity={0.82}
            onPress={() => setActiveTab("progress")}
            style={[styles.subTab, activeTab === "progress" && styles.subTabActive]}
          >
            <Text style={[styles.subTabText, { color: appTheme.colors.mintPale }, activeTab === "progress" && [styles.subTabTextActive, { color: appTheme.colors.night }]]}>
              التقدّم والتحديات
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityLabel={historyLabel}
            accessibilityState={{ selected: activeTab === "history" }}
            activeOpacity={0.82}
            onPress={() => setActiveTab("history")}
            style={[styles.subTab, activeTab === "history" && styles.subTabActive]}
          >
            <Text style={[styles.subTabText, { color: appTheme.colors.mintPale }, activeTab === "history" && [styles.subTabTextActive, { color: appTheme.colors.night }]]}>
              {historyLabel}
            </Text>
          </TouchableOpacity>
        </View>
        {activeTab === "progress" ? (
          <>
            <ProgressionSection />
            <LeaderboardCard onOpen={() => setLeaderboardVisible(true)} />
          </>
        ) : (
          <>
            <View style={styles.metricGrid}>
              <Metric label="الجولات" value={String(summary.totalRounds)} />
              <Metric
                label="نجاح طلباتك"
                value={summary.ownContractAttempts === 0 ? "—" : `${summary.ownContractRate}%`}
                detail={summary.ownContractAttempts === 0 ? "لم تطلب بعد" : `${summary.ownContractsMade} من ${summary.ownContractAttempts}`}
                progressPct={ratePct}
              />
              <Metric label="لطوش فريقك" value={String(summary.tricksTeam0)} detail={`مقابل ${summary.tricksTeam1}`} />
              <Metric label="صافي النقاط" value={`${summary.netScoreTeam0 >= 0 ? "+" : ""}${summary.netScoreTeam0}`} positive={summary.netScoreTeam0 >= 0} />
            </View>
            {records.length >= 2 && <StatsTrendChart records={records} />}
            <View style={styles.historyHeader}>
              <Text style={styles.historyTitle}>سجل الجولات</Text>
              {records.length > 0 ? (
                <View style={styles.historyCountPill}>
                  <Text style={styles.historyCountText}>{records.length} جولة</Text>
                </View>
              ) : null}
            </View>
          </>
        )}
      </>}
      renderItem={({ item, index }) => <RoundHistoryCard record={item} index={index} />}
      ListEmptyComponent={
        activeTab === "history" ? (
          <View style={[styles.empty, { backgroundColor: appTheme.surfaces.cardSurface }]}>
            <Text style={styles.emptyTitle}>{loading ? "جارٍ تحميل الإحصاءات…" : "لا توجد جولات محفوظة بعد"}</Text>
            <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>{loading ? "" : "أكمل جولة لعب فردي لتظهر نتيجة الطلب واللطوش والنقاط هنا."}</Text>
          </View>
        ) : null
      }
    />
    <LeaderboardSheet visible={leaderboardVisible} onClose={() => setLeaderboardVisible(false)} />
  </SafeAreaView>;
}

function Metric({
  label,
  value,
  detail,
  positive,
  progressPct,
}: {
  label: string;
  value: string;
  detail?: string;
  positive?: boolean;
  progressPct?: number;
}) {
  const appTheme = useAppTheme();
  const safePct =
    typeof progressPct === "number" && Number.isFinite(progressPct)
      ? Math.min(100, Math.max(0, progressPct))
      : null;
  return (
    <View style={[styles.metric, { backgroundColor: appTheme.surfaces.cardSurface, shadowColor: appTheme.surfaces.cardShadow }]}>
      <View pointerEvents="none" style={styles.metricSheen} />
      <Text style={[styles.metricValue, positive === false && styles.negative, positive === true && styles.positive]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
      {detail && <Text style={[styles.metricDetail, { color: appTheme.colors.mint }]}>{detail}</Text>}
      {safePct !== null && (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`${label}: ${Math.round(safePct)}%`}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(safePct) }}
          style={[styles.rateBarTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]}
        >
          <View style={[styles.rateBarFill, { width: `${safePct}%` }]} />
        </View>
      )}
    </View>
  );
}

function RoundHistoryCard({ record, index }: { record: RoundRecord; index: number }) {
  const appTheme = useAppTheme();
  const score = record.scoreChange0;
  const total = record.tricksTeam0 + record.tricksTeam1 > 0 ? record.tricksTeam0 + record.tricksTeam1 : 13;
  const team0Raw = Number.isFinite(record.tricksTeam0) ? Math.round((record.tricksTeam0 / total) * 100) : 0;
  const team1Raw = Number.isFinite(record.tricksTeam1) ? Math.round((record.tricksTeam1 / total) * 100) : 0;
  const team0Pct = Math.min(100, Math.max(0, team0Raw));
  const team1Pct = Math.min(100 - team0Pct, Math.max(0, team1Raw));
  return <SectionCard index={index}>
    <View style={styles.cardTop}><View><Text style={styles.roundTitle}>الجولة {record.roundNumber}</Text><Text style={[styles.date, { color: appTheme.colors.mint }]}>{formatDate(record.timestamp)}</Text></View><View style={[styles.resultBadge, record.madeContract ? styles.resultSuccess : styles.resultFailed]}><Text style={styles.resultText}>{record.madeContract ? "التزم بالطلب" : "لم يلتزم بالطلب"}</Text></View></View>
    <Text style={styles.contract}>{record.bidderName} طلب {record.bid} · {suitName(record.trump)} {suitSymbol(record.trump)}</Text>
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`توزيع اللطوش: فريقك ${record.tricksTeam0} والخصم ${record.tricksTeam1}`}
      accessibilityValue={{ min: 0, max: 100, now: team0Pct }}
      style={[styles.tricksRatioBar, { backgroundColor: appTheme.surfaces.segmentedTrack }]}
    >
      {team0Pct > 0 && <View style={[styles.tricksRatioTeam0, { width: `${team0Pct}%` }]} />}
      {team1Pct > 0 && <View style={[styles.tricksRatioTeam1, { width: `${team1Pct}%` }]} />}
    </View>
    <View style={styles.cardStats}><View><Text style={styles.cardStatValue}>{record.tricksTeam0}–{record.tricksTeam1}</Text><Text style={[styles.cardStatLabel, { color: appTheme.colors.mint }]}>اللطوش: فريقك / الخصم</Text></View><View><Text style={[styles.cardStatValue, score < 0 && styles.negative, score >= 0 && styles.positive]}>{score >= 0 ? "+" : ""}{score}</Text><Text style={[styles.cardStatLabel, { color: appTheme.colors.mint }]}>نقاط فريقك</Text></View></View>
  </SectionCard>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  content: { padding: 18, paddingBottom: 34 },
  subTabBar: { flexDirection: arabicRow(), gap: 6, marginTop: 4, marginBottom: 6, padding: 4, borderRadius: 16, backgroundColor: APP_SURFACES.segmentedTrack, borderWidth: 1, borderColor: APP_SURFACES.cardBorder },
  subTab: { flex: 1, minHeight: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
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
});
