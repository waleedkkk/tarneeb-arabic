import { useState } from "react";

import { errorMessage } from "../lib/format";
import { adminApi, type AdminDiagnosticsData } from "../lib/trpc";

type ServerCachesSummary = AdminDiagnosticsData["serverCaches"];
export type ServerCacheScope = "all" | "config" | "music" | "media" | "stats" | "semantic";

const SCOPE_LABELS: Record<ServerCacheScope, string> = {
  all: "كل كاشات الذاكرة",
  config: "إعدادات اللعبة",
  music: "كتالوج الموسيقى",
  media: "ميتاداتا الوسائط",
  stats: "ملخص اللوحة والتحليلات",
  semantic: "كاش المصنّف الدلالي",
};

function formatTtlArabic(ttlMs: number): string {
  const sec = Math.round(ttlMs / 1000);
  if (sec < 60) return `${sec}ث`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}د`;
  const hr = Math.round(min / 60);
  return `${hr}س`;
}

export interface ServerCacheCardProps {
  initialSummary?: ServerCachesSummary | null;
  canManage: boolean;
  onCleared?: (scope: ServerCacheScope) => void;
  onNotify?: (message: string) => void;
  onError?: (message: string) => void;
}

/**
 * بطاقة «إدارة كاش الخادم»: تعرض حالة وعمر وحجم كاشات الذاكرة الخمسة،
 * وتتيح للمشرف العام تفريغ أي كاش محدد أو تفريغ الكل بنقرة.
 */
export function ServerCacheCard({
  initialSummary,
  canManage,
  onCleared,
  onNotify,
  onError,
}: ServerCacheCardProps) {
  const [overrideSummary, setOverrideSummary] = useState<ServerCachesSummary | null>(null);
  const [busyScope, setBusyScope] = useState<ServerCacheScope | "refresh" | null>(null);

  const summary = overrideSummary ?? initialSummary ?? null;
  const warmCount = summary ? summary.items.filter((item) => item.warm).length : 0;

  const handleRefresh = async () => {
    setBusyScope("refresh");
    try {
      const next = await adminApi.admin.getServerCaches.query();
      setOverrideSummary(next);
    } catch (cause) {
      onError?.(errorMessage(cause));
    } finally {
      setBusyScope(null);
    }
  };

  const handleClear = async (scope: ServerCacheScope) => {
    setBusyScope(scope);
    try {
      const res = await adminApi.admin.clearServerCaches.mutate({ scope });
      setOverrideSummary(res.summary);
      onCleared?.(scope);
      onNotify?.(`تم تفريغ ${SCOPE_LABELS[scope]} بنجاح.`);
    } catch (cause) {
      onError?.(errorMessage(cause));
    } finally {
      setBusyScope(null);
    }
  };

  return (
    <section className="adm-card">
      <div className="adm-card-header">
        <div className="adm-title-group">
          <h2 className="adm-card-title">إدارة كاش الخادم</h2>
          {summary ? (
            <span className="adm-count-pill">
              {warmCount} / {summary.items.length} دافئ
            </span>
          ) : null}
        </div>
        <div className="adm-chip-row">
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            disabled={busyScope !== null}
            onClick={() => void handleRefresh()}
          >
            {busyScope === "refresh" ? "جارٍ الفحص…" : "فحص الآن"}
          </button>
          {canManage ? (
            <button
              type="button"
              className="adm-btn adm-btn-danger adm-btn-sm"
              disabled={busyScope !== null}
              onClick={() => void handleClear("all")}
            >
              {busyScope === "all" ? "جارٍ التفريغ…" : "تفريغ كل الكاشات"}
            </button>
          ) : null}
        </div>
      </div>

      <p className="adm-hint">
        كاشات الذاكرة السريعة على الخادم مع توحيد الطلبات المتزامنة (Single-Flight) وإبطال فوري عند الحفظ.
        تفريغها آمن تمامًا ولا يحذف أي بيانات من قاعدة البيانات أو ملف النموذج المحفوظ على القرص.
        {canManage ? "" : " (أزرار التفريغ للمشرف العام فقط.)"}
      </p>

      {!summary ? (
        <p className="adm-empty">لا تتوفر بيانات الكاش حاليًا.</p>
      ) : (
        <div className="adm-stack">
          {summary.items.map((item) => (
            <div key={item.id} className="adm-item-box">
              <div className="adm-row-between">
                <span className="adm-audit-title">{item.label}</span>
                <div className="adm-chip-row">
                  <span className={`adm-badge ${item.warm ? "adm-badge-active" : "adm-badge-neutral"}`}>
                    {item.warm ? "دافئ ✓" : "فارغ"}
                  </span>
                  <span className="adm-badge adm-badge-neutral">TTL {formatTtlArabic(item.ttlMs)}</span>
                  {canManage ? (
                    <button
                      type="button"
                      className="adm-chip"
                      disabled={busyScope !== null || !item.warm}
                      onClick={() => void handleClear(item.id)}
                    >
                      {busyScope === item.id ? "…" : "تفريغ"}
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="adm-hint">
                {item.detail}
                {item.ageMs !== null ? ` · العمر: ${Math.max(0, Math.floor(item.ageMs / 1000))}ث` : ""}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
