import { StyleSheet, Text, View } from "react-native";

import { SectionCard } from "@/components/ui/section-card";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { buildRecentScoreTrend } from "@/lib/tarneeb/stats";
import { APP_COLORS, APP_FONTS, APP_SURFACES } from "@/lib/tarneeb/theme-tokens";
import type { RoundRecord } from "@/lib/tarneeb/types";

const MAX_BAR_HEIGHT = 44;

export function StatsTrendChart({ records }: { records: readonly RoundRecord[] }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { points, wins, losses } = buildRecentScoreTrend(records, 10);
  if (points.length < 2) return null;

  return (
    <SectionCard index={0}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: appTheme.colors.cream }]}>مسار آخر {points.length} جولات</Text>
        <View style={[styles.summaryPill, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
          <Text style={[styles.summary, { color: accentText }]}>
            {wins} رابحة · {losses} خاسرة
          </Text>
        </View>
      </View>

      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`مسار نقاط آخر ${points.length} جولات: ${wins} رابحة و${losses} خاسرة`}
        style={[
          styles.chartWrap,
          {
            backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
            borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.cardBorder,
          },
        ]}
      >
        <View style={[styles.baseline, { backgroundColor: appTheme.surfaces.accentBorder }]} pointerEvents="none" />
        <View style={styles.barsRow}>
          {points.map((point) => {
            const barHeight = Math.max(6, Math.round(point.heightRatio * MAX_BAR_HEIGHT));
            const label = `${point.delta > 0 ? "+" : ""}${point.delta}`;
            return (
              <View key={point.key} style={styles.column}>
                <View style={styles.upperHalf}>
                  {point.isPositive ? (
                    <>
                      <Text style={[styles.deltaPos, { color: appTheme.colors.mintPale }]} numberOfLines={1}>
                        {label}
                      </Text>
                      <View style={[styles.barPos, { height: barHeight }, isTactile && { backgroundColor: appTheme.colors.slate }]} />
                    </>
                  ) : null}
                </View>
                <View style={styles.lowerHalf}>
                  {!point.isPositive ? (
                    <>
                      <View style={[styles.barNeg, { height: barHeight, backgroundColor: appTheme.colors.dangerSoft }]} />
                      <Text style={[styles.deltaNeg, { color: appTheme.colors.dangerSoft }]} numberOfLines={1}>
                        {label}
                      </Text>
                    </>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      </View>
      <Text style={[styles.caption, { color: appTheme.colors.mint }]}>من الأقدم (يسارًا) إلى الأحدث (يمينًا)</Text>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 12,
  },
  title: {
    color: APP_COLORS.cream,
    fontSize: 15,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  summaryPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
  },
  summary: {
    color: APP_COLORS.goldPale,
    fontSize: 11,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  chartWrap: {
    position: "relative",
    height: (MAX_BAR_HEIGHT + 22) * 2,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 14,
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
    justifyContent: "center",
    direction: "ltr",
  },
  baseline: {
    position: "absolute",
    left: 8,
    right: 8,
    top: "50%",
    height: 1,
    backgroundColor: APP_SURFACES.accentBorder,
  },
  barsRow: {
    flexDirection: "row",
    alignItems: "stretch",
    height: "100%",
    gap: 4,
  },
  column: {
    flex: 1,
    alignItems: "center",
  },
  upperHalf: {
    flex: 1,
    width: "100%",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 2,
  },
  lowerHalf: {
    flex: 1,
    width: "100%",
    justifyContent: "flex-start",
    alignItems: "center",
    paddingTop: 2,
  },
  barPos: {
    width: "68%",
    maxWidth: 18,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    backgroundColor: "rgba(74, 222, 128, 0.85)",
  },
  barNeg: {
    width: "68%",
    maxWidth: 18,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
    backgroundColor: APP_COLORS.dangerSoft,
  },
  deltaPos: {
    color: APP_COLORS.mintPale,
    fontSize: 10.5,
    fontWeight: "800",
    marginBottom: 2,
    writingDirection: "ltr",
  },
  deltaNeg: {
    color: APP_COLORS.dangerSoft,
    fontSize: 10.5,
    fontWeight: "800",
    marginTop: 2,
    writingDirection: "ltr",
  },
  caption: {
    color: APP_COLORS.mint,
    fontSize: 10.5,
    textAlign: "center",
    marginTop: 6,
    writingDirection: "rtl",
  },
});
