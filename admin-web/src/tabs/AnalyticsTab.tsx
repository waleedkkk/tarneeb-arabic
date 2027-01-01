import { ServerCacheCard, type ServerCacheScope } from "../components/ServerCacheCard";
import { formatUptime } from "../lib/format";
import type {
  AdminAnalyticsData,
  AdminCrashSummaryData,
  AdminDiagnosticsData,
  AdminTelemetrySummaryData,
} from "../lib/trpc";

export type TelemetryDaysRange = 7 | 14 | 30;

export interface AnalyticsTabProps {
  analytics: AdminAnalyticsData | null;
  diagnostics: AdminDiagnosticsData | null;
  telemetrySummary?: AdminTelemetrySummaryData | null;
  crashSummary?: AdminCrashSummaryData | null;
  telemetryDays?: TelemetryDaysRange;
  onChangeTelemetryDays?: (days: TelemetryDaysRange) => void;
  busy: boolean;
  canManageCaches?: boolean;
  onRefresh: () => void;
  onServerCachesCleared?: (scope: ServerCacheScope) => void;
  onNotify?: (message: string) => void;
  onError?: (message: string) => void;
}

const TELEMETRY_RANGE_OPTIONS: readonly { days: TelemetryDaysRange; label: string }[] = [
  { days: 7, label: "7 أيام" },
  { days: 14, label: "14 يومًا" },
  { days: 30, label: "30 يومًا" },
];

export function AnalyticsTab({
  analytics,
  diagnostics,
  telemetrySummary = null,
  crashSummary = null,
  telemetryDays = 14,
  onChangeTelemetryDays,
  busy,
  canManageCaches = false,
  onRefresh,
  onServerCachesCleared,
  onNotify,
  onError,
}: AnalyticsTabProps) {
  const maxSignup = Math.max(1, ...(analytics?.signupsLast14Days.map((item) => item.count) ?? [0]));
  const maxBucket = Math.max(1, ...(analytics?.levelBuckets.map((item) => item.count) ?? [0]));
  const maxFunnel = Math.max(1, ...(telemetrySummary?.funnel.map((step) => step.count) ?? [0]));

  return (
    <div className="adm-stack">
      <section className="adm-card">
        <div className="adm-card-header">
          <h2 className="adm-card-title">التحليلات الحية ومؤشرات التفاعل</h2>
          <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={busy} onClick={onRefresh}>
            {busy ? "جارٍ التحديث…" : "تحديث"}
          </button>
        </div>

        {!analytics ? (
          <p className="adm-empty">لا توجد بيانات تحليلات متاحة حاليًا.</p>
        ) : (
          <>
            <div className="adm-kpi-grid">
              <StatTile label="نشط يوميًا (DAU)" value={`${analytics.dau}`} tone="gold" />
              <StatTile label="نشط أسبوعيًا (WAU)" value={`${analytics.wau}`} />
              <StatTile label="نشط شهريًا (MAU)" value={`${analytics.mau}`} />
              <StatTile
                label="مكتومو الدردشة"
                value={`${analytics.mutedUsersCount}`}
                tone={analytics.mutedUsersCount > 0 ? "danger" : "default"}
              />
              <StatTile label="المنح النشطة (VIP)" value={`${analytics.activeGrantsCount}`} tone="gold" />
              <StatTile label="رسائل مرسلة" value={`${analytics.totalMessagesSent}`} />
              <StatTile label="هدايا مستلمة" value={`${analytics.claimedGiftsCount}`} />
              <StatTile label="هدايا معلّقة" value={`${analytics.pendingGiftsCount}`} />
            </div>

            <div className="adm-item-box">
              <h3 className="adm-sub-label">توزيع الصلاحيات</h3>
              <div className="adm-badge-row">
                <span className="adm-badge adm-badge-neutral">لاعبون: {analytics.roleBreakdown.user}</span>
                <span className="adm-badge adm-badge-neutral">مراقبون: {analytics.roleBreakdown.moderator}</span>
                <span className="adm-badge adm-badge-gold">مشرفون عامون: {analytics.roleBreakdown.admin}</span>
              </div>
            </div>

            <div className="adm-item-box">
              <h3 className="adm-sub-label">التسجيلات الجديدة (آخر 14 يومًا)</h3>
              <div className="adm-bars-list">
                {analytics.signupsLast14Days.map((item) => {
                  const pct = Math.max(item.count > 0 ? 6 : 0, Math.round((item.count / maxSignup) * 100));
                  return (
                    <div key={item.date} className="adm-bar-row">
                      <span className="adm-bar-label adm-ltr">{item.date.slice(5)}</span>
                      <div className="adm-bar-track">
                        <div className="adm-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="adm-bar-value">{item.count}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="adm-item-box">
              <h3 className="adm-sub-label">توزيع مستويات اللاعبين</h3>
              <div className="adm-bars-list">
                {analytics.levelBuckets.map((bucket) => {
                  const pct = Math.max(bucket.count > 0 ? 6 : 0, Math.round((bucket.count / maxBucket) * 100));
                  return (
                    <div key={bucket.range} className="adm-bar-row">
                      <span className="adm-bar-label">مستوى {bucket.range}</span>
                      <div className="adm-bar-track">
                        <div className="adm-bar-fill-mint" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="adm-bar-value">{bucket.count}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </section>

      <section className="adm-card">
        <div className="adm-card-header">
          <h2 className="adm-card-title">قمع التجربة الأولى والاحتفاظ (Telemetry مجهول)</h2>
          <div className="adm-badge-row">
            {TELEMETRY_RANGE_OPTIONS.map((option) => (
              <button
                key={option.days}
                type="button"
                className={`adm-btn adm-btn-sm ${
                  telemetryDays === option.days ? "adm-btn-primary" : "adm-btn-secondary"
                }`}
                disabled={busy}
                onClick={() => onChangeTelemetryDays?.(option.days)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <p className="adm-hint">
          تجميعات يومية مجهولة بالكامل لكل (اليوم · المنصة · الحدث) — لا يُحفظ أي معرّف مستخدم أو IP أو نصوص حرة.
        </p>

        {!telemetrySummary ? (
          <p className="adm-empty">لا توجد بيانات قمع متاحة حاليًا.</p>
        ) : (
          <>
            <div className="adm-kpi-grid">
              <StatTile label="فتحات التطبيق" value={`${telemetrySummary.retention.appOpen}`} tone="gold" />
              <StatTile label="عودة D1" value={`${telemetrySummary.retention.d1Pct}%`} tone="gold" />
              <StatTile label="عودة D7" value={`${telemetrySummary.retention.d7Pct}%`} />
              <StatTile
                label="إكمال أول جولة"
                value={`${telemetrySummary.totals.first_round_completed}`}
              />
              <StatTile
                label="التسجيلات المكتملة"
                value={`${telemetrySummary.totals.signup_completed}`}
              />
              <StatTile
                label="دخول غرف أونلاين"
                value={`${telemetrySummary.totals.online_room_joined}`}
              />
              <StatTile
                label="حل لغز التدريب"
                value={`${telemetrySummary.totals.training_puzzle_solved}`}
              />
            </div>

            <div className="adm-item-box">
              <h3 className="adm-sub-label">معدّل التحويل عبر القمع ({telemetrySummary.days} يومًا)</h3>
              <div className="adm-bars-list">
                {telemetrySummary.funnel.map((step) => {
                  const pct = Math.max(step.count > 0 ? 6 : 0, Math.round((step.count / maxFunnel) * 100));
                  return (
                    <div key={step.event} className="adm-bar-row">
                      <span className="adm-bar-label">{step.label}</span>
                      <div className="adm-bar-track">
                        <div className="adm-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="adm-bar-value">
                        {step.count} ({step.conversionPct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="adm-item-box">
              <h3 className="adm-sub-label">توزيع المنصات (ويب · PWA · أندرويد · iOS)</h3>
              <div className="adm-diag-list">
                {telemetrySummary.byPlatform.map((item) => (
                  <DiagRow
                    key={item.platform}
                    label={item.label}
                    value={`فتح ${item.appOpen} · جولة ${item.firstRoundCompleted} · تسجيل ${item.signupCompleted} · أونلاين ${item.onlineRoomJoined} · D1 ${item.returnD1} · D7 ${item.returnD7}`}
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </section>

      <section className="adm-card">
        <div className="adm-card-header">
          <h2 className="adm-card-title">مراقبة الأعطال المجهولة (Crash Telemetry)</h2>
          <span className="adm-badge adm-badge-neutral">{telemetryDays} يومًا</span>
        </div>
        <p className="adm-hint">
          بصمات أعطال مجمّعة ومقنّعة بدون أي معرّفات مستخدم أو عناوين IP أو نصوص خام.
        </p>
        {!crashSummary ? (
          <p className="adm-empty">لا توجد تقارير أعطال مسجّلة حاليًا.</p>
        ) : (
          <>
            <div className="adm-kpi-grid">
              <StatTile
                label="إجمالي الأعطال"
                value={`${crashSummary.totalCrashes}`}
                tone={crashSummary.totalCrashes > 0 ? "danger" : "default"}
              />
              <StatTile
                label="الأعطال الحرجة (Fatal)"
                value={`${crashSummary.fatalCrashes}`}
                tone={crashSummary.fatalCrashes > 0 ? "danger" : "default"}
              />
              <StatTile label="البصمات الفريدة" value={`${crashSummary.uniqueFingerprints}`} />
            </div>

            {crashSummary.topFingerprints.length === 0 ? (
              <p className="adm-empty">لا توجد أعطال في الفترة المحددة — الحالة ممتازة.</p>
            ) : (
              <div className="adm-item-box">
                <h3 className="adm-sub-label">أكثر البصمات تكرارًا</h3>
                <div className="adm-diag-list">
                  {crashSummary.topFingerprints.map((item) => (
                    <DiagRow
                      key={`${item.platform}-${item.appVersion}-${item.fingerprint}`}
                      label={`${item.kind} · ${item.platform} v${item.appVersion}${item.fatal ? " (حرج)" : ""}`}
                      value={`${item.hits}× · ${item.sampleMessage}`}
                      tone={item.fatal ? "danger" : "default"}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      <section className="adm-card">
        <h2 className="adm-card-title">تشخيص الخادم وصحة النظام</h2>
        {!diagnostics ? (
          <p className="adm-empty">تعذر قراءة مؤشرات تشخيص الخادم حاليًا.</p>
        ) : (
          <div className="adm-diag-list">
            <DiagRow
              label="قاعدة البيانات (MySQL)"
              value={
                diagnostics.dbOk
                  ? `متصل${diagnostics.dbLatencyMs !== null ? ` · ${diagnostics.dbLatencyMs} ms` : ""}`
                  : "غير متصل"
              }
              tone={diagnostics.dbOk ? "ok" : "danger"}
            />
            <DiagRow label="نسخة Node.js" value={diagnostics.nodeVersion} ltr />
            <DiagRow label="مدة التشغيل (Uptime)" value={formatUptime(diagnostics.uptimeSeconds)} />
            <DiagRow
              label="استهلاك الذاكرة (RSS / Heap)"
              value={`${diagnostics.memoryRssMb} MB / ${diagnostics.memoryHeapUsedMb}–${diagnostics.memoryHeapTotalMb} MB`}
              ltr
            />
            <DiagRow
              label="الغرف النشطة"
              value={`${diagnostics.activeRooms.total} (WS ${diagnostics.activeRooms.ws} · LAN ${diagnostics.activeRooms.lan} · RTC ${diagnostics.activeRooms.rtc})`}
            />
            <DiagRow
              label="مكتبة الوسائط المرفوعة"
              value={`${diagnostics.mediaAssetCount} ملف · ${(diagnostics.mediaTotalBytes / (1024 * 1024)).toFixed(2)} MB`}
            />
            {diagnostics.chatClassifier ? (
              <DiagRow
                label="المصنّف الدلالي (ONNX)"
                value={`${diagnostics.chatClassifier.status} · ${
                  diagnostics.chatClassifier.workerIsolated ? "Worker Thread معزول" : "داخل العملية"
                }${diagnostics.chatClassifier.backend ? ` · ${diagnostics.chatClassifier.backend}` : ""} · إعادة تشغيل: ${
                  diagnostics.chatClassifier.workerRestarts ?? 0
                }`}
                tone={diagnostics.chatClassifier.status === "ready" ? "ok" : "default"}
              />
            ) : null}
            <DiagRow label="نسخة إعدادات LiveOps" value={`v${diagnostics.configVersion}`} ltr />
          </div>
        )}
      </section>

      <ServerCacheCard
        initialSummary={diagnostics?.serverCaches ?? null}
        canManage={canManageCaches}
        onCleared={onServerCachesCleared}
        onNotify={onNotify}
        onError={onError}
      />
    </div>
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
    <div
      className={`adm-kpi-tile${
        tone === "gold" ? " adm-kpi-tile-gold" : tone === "danger" ? " adm-kpi-tile-danger" : ""
      }`}
    >
      <span className="adm-kpi-label">{label}</span>
      <span className="adm-kpi-value">{value}</span>
    </div>
  );
}

function DiagRow({
  label,
  value,
  tone = "default",
  ltr = false,
}: {
  label: string;
  value: string;
  tone?: "default" | "ok" | "danger";
  ltr?: boolean;
}) {
  const toneClass = tone === "ok" ? " adm-diag-ok" : tone === "danger" ? " adm-diag-danger" : "";
  return (
    <div className="adm-diag-row">
      <span className="adm-diag-label">{label}</span>
      <span className={`adm-diag-value${toneClass}${ltr ? " adm-ltr" : ""}`}>{value}</span>
    </div>
  );
}

export default AnalyticsTab;
