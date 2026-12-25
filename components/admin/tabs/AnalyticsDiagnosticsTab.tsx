import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { adminSharedStyles as s } from "@/components/admin/admin-styles";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";

export interface AdminAnalyticsData {
  dau: number;
  wau: number;
  mau: number;
  mutedUsersCount: number;
  roleBreakdown: { user: number; moderator: number; admin: number };
  signupsLast14Days: { date: string; count: number }[];
  levelBuckets: { range: string; count: number }[];
  activeGrantsCount: number;
  totalMessagesSent: number;
  claimedGiftsCount: number;
  pendingGiftsCount: number;
}

export interface AdminDiagnosticsData {
  uptimeSeconds: number;
  nodeVersion: string;
  memoryRssMb: number;
  memoryHeapUsedMb: number;
  memoryHeapTotalMb: number;
  dbOk: boolean;
  dbLatencyMs: number | null;
  activeRooms: { ws: number; lan: number; rtc: number; total: number };
  mediaAssetCount: number;
  mediaTotalBytes: number;
  configVersion: number;
}

export interface AnalyticsDiagnosticsTabProps {
  analytics: AdminAnalyticsData | null;
  diagnostics: AdminDiagnosticsData | null;
  busy: boolean;
  onRefresh: () => void;
}

function formatUptime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const d = Math.floor(safe / 86400);
  const h = Math.floor((safe % 86400) / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}ي`);
  if (h > 0 || d > 0) parts.push(`${h}س`);
  parts.push(`${m}د`);
  return parts.join(" ");
}

export function AnalyticsDiagnosticsTab({
  analytics,
  diagnostics,
  busy,
  onRefresh,
}: AnalyticsDiagnosticsTabProps) {
  const maxSignup = Math.max(
    1,
    ...(analytics?.signupsLast14Days.map((item) => item.count) ?? [0]),
  );
  const maxBucket = Math.max(
    1,
    ...(analytics?.levelBuckets.map((item) => item.count) ?? [0]),
  );

  return (
    <View style={s.tabWrap}>
      <View style={s.card}>
        <View style={styles.headerRow}>
          <Text style={s.cardTitle}>التحليلات الحية ومؤشرات التفاعل</Text>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={busy}
            onPress={onRefresh}
            style={[s.secondaryBtn, busy && s.disabled]}
          >
            <Text style={s.secondaryBtnText}>تحديث</Text>
          </TouchableOpacity>
        </View>

        {!analytics ? (
          <Text style={s.hint}>لا توجد بيانات تحليلات متاحة حاليًا.</Text>
        ) : (
          <>
            <View style={styles.grid}>
              <StatTile label="نشط يوميًا (DAU)" value={`${analytics.dau}`} tone="gold" />
              <StatTile label="نشط أسبوعيًا (WAU)" value={`${analytics.wau}`} />
              <StatTile label="نشط شهريًا (MAU)" value={`${analytics.mau}`} />
              <StatTile label="مكتومو الدردشة" value={`${analytics.mutedUsersCount}`} tone={analytics.mutedUsersCount > 0 ? "danger" : "default"} />
              <StatTile label="المنح النشطة (VIP)" value={`${analytics.activeGrantsCount}`} tone="gold" />
              <StatTile label="رسائل مرسلة" value={`${analytics.totalMessagesSent}`} />
              <StatTile label="هدايا مستلمة" value={`${analytics.claimedGiftsCount}`} />
              <StatTile label="هدايا معلّقة" value={`${analytics.pendingGiftsCount}`} />
            </View>

            <View style={s.itemBox}>
              <Text style={s.subLabel}>توزيع الصلاحيات</Text>
              <View style={s.row}>
                <Text style={styles.rolePill}>لاعبون: {analytics.roleBreakdown.user}</Text>
                <Text style={styles.rolePill}>مراقبون: {analytics.roleBreakdown.moderator}</Text>
                <Text style={styles.rolePillGold}>مشرفون عامون: {analytics.roleBreakdown.admin}</Text>
              </View>
            </View>

            <View style={s.itemBox}>
              <Text style={s.subLabel}>التسجيلات الجديدة (آخر 14 يومًا)</Text>
              <View style={styles.barsWrap}>
                {analytics.signupsLast14Days.map((item) => {
                  const pct = Math.max(item.count > 0 ? 6 : 0, Math.round((item.count / maxSignup) * 100));
                  return (
                    <View key={item.date} style={styles.barRow}>
                      <Text style={styles.barLabel}>{item.date.slice(5)}</Text>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: `${pct}%` }]} />
                      </View>
                      <Text style={styles.barValue}>{item.count}</Text>
                    </View>
                  );
                })}
              </View>
            </View>

            <View style={s.itemBox}>
              <Text style={s.subLabel}>توزيع مستويات اللاعبين</Text>
              <View style={styles.barsWrap}>
                {analytics.levelBuckets.map((bucket) => {
                  const pct = Math.max(bucket.count > 0 ? 6 : 0, Math.round((bucket.count / maxBucket) * 100));
                  return (
                    <View key={bucket.range} style={styles.barRow}>
                      <Text style={styles.barLabel}>مستوى {bucket.range}</Text>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFillMint, { width: `${pct}%` }]} />
                      </View>
                      <Text style={styles.barValue}>{bucket.count}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </>
        )}
      </View>

      <View style={s.card}>
        <Text style={s.cardTitle}>تشخيص الخادم وصحة النظام</Text>
        {!diagnostics ? (
          <Text style={s.hint}>تعذر قراءة مؤشرات تشخيص الخادم حاليًا.</Text>
        ) : (
          <View style={styles.diagList}>
            <DiagRow
              label="قاعدة البيانات (MySQL)"
              value={
                diagnostics.dbOk
                  ? `متصل${diagnostics.dbLatencyMs !== null ? ` · ${diagnostics.dbLatencyMs} ms` : ""}`
                  : "غير متصل"
              }
              tone={diagnostics.dbOk ? "ok" : "danger"}
            />
            <DiagRow label="نسخة Node.js" value={diagnostics.nodeVersion} />
            <DiagRow label="مدة التشغيل (Uptime)" value={formatUptime(diagnostics.uptimeSeconds)} />
            <DiagRow
              label="استهلاك الذاكرة (RSS / Heap)"
              value={`${diagnostics.memoryRssMb} MB / ${diagnostics.memoryHeapUsedMb}–${diagnostics.memoryHeapTotalMb} MB`}
            />
            <DiagRow
              label="الغرف النشطة"
              value={`${diagnostics.activeRooms.total} (WS ${diagnostics.activeRooms.ws} · LAN ${diagnostics.activeRooms.lan} · RTC ${diagnostics.activeRooms.rtc})`}
            />
            <DiagRow
              label="مكتبة الوسائط المرفوعة"
              value={`${diagnostics.mediaAssetCount} ملف · ${(diagnostics.mediaTotalBytes / (1024 * 1024)).toFixed(2)} MB`}
            />
            <DiagRow label="نسخة إعدادات LiveOps" value={`v${diagnostics.configVersion}`} />
          </View>
        )}
      </View>
    </View>
  );
}

function StatTile({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "gold" | "danger";
}) {
  return (
    <View
      style={[
        styles.tile,
        tone === "gold" && styles.tileGold,
        tone === "danger" && styles.tileDanger,
      ]}
    >
      <Text style={styles.tileLabel}>{label}</Text>
      <Text
        style={[
          styles.tileValue,
          tone === "gold" && styles.tileValueGold,
          tone === "danger" && styles.tileValueDanger,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function DiagRow({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "ok" | "danger";
}) {
  return (
    <View style={styles.diagRow}>
      <Text style={styles.diagLabel}>{label}</Text>
      <Text
        style={[
          styles.diagValue,
          tone === "ok" && styles.diagOk,
          tone === "danger" && styles.diagDanger,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 6,
  },
  grid: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 8,
  },
  tile: {
    width: "48%",
    flexGrow: 1,
    minWidth: 112,
    backgroundColor: APP_COLORS.deepGreen,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.22)",
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: "flex-end",
  },
  tileGold: {
    borderColor: "rgba(227,179,65,0.5)",
    backgroundColor: "rgba(227,179,65,0.1)",
  },
  tileDanger: {
    borderColor: "rgba(245,152,146,0.5)",
    backgroundColor: "rgba(211,47,47,0.12)",
  },
  tileLabel: {
    color: APP_COLORS.mint,
    fontSize: 11,
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  tileValue: {
    color: APP_COLORS.cream,
    fontSize: 18,
    fontFamily: APP_FONTS.extraBold,
    fontWeight: "900",
    marginTop: 2,
  },
  tileValueGold: { color: APP_COLORS.goldPale },
  tileValueDanger: { color: APP_COLORS.dangerSoft },
  rolePill: {
    color: APP_COLORS.mintPale,
    backgroundColor: APP_COLORS.deepGreen,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.28)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
  },
  rolePillGold: {
    color: APP_COLORS.goldPale,
    backgroundColor: "rgba(227,179,65,0.16)",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
  },
  barsWrap: { gap: 5, marginTop: 4 },
  barRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },
  barLabel: {
    width: 72,
    color: APP_COLORS.mintPale,
    fontSize: 11,
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
  },
  barTrack: {
    flex: 1,
    height: 10,
    borderRadius: 999,
    backgroundColor: "rgba(255,248,231,0.1)",
    overflow: "hidden",
    flexDirection: arabicRow(),
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: APP_COLORS.gold,
  },
  barFillMint: {
    height: "100%",
    borderRadius: 999,
    backgroundColor: APP_COLORS.mint,
  },
  barValue: {
    width: 30,
    color: APP_COLORS.cream,
    fontSize: 11.5,
    fontFamily: APP_FONTS.bold,
    textAlign: "left",
  },
  diagList: { gap: 4 },
  diagRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(180,214,199,0.16)",
  },
  diagLabel: {
    color: APP_COLORS.mint,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  diagValue: {
    color: APP_COLORS.cream,
    fontSize: 12,
    fontFamily: APP_FONTS.regular,
    textAlign: "left",
    flexShrink: 1,
  },
  diagOk: { color: APP_COLORS.mintPale, fontFamily: APP_FONTS.bold },
  diagDanger: { color: APP_COLORS.dangerSoft, fontFamily: APP_FONTS.bold },
});
