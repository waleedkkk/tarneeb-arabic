import { useMemo, useState } from "react";

import { formatAdminHandle } from "../../../components/admin/admin-format";
import { AUDIT_LABELS, formatDate } from "../lib/format";
import type { AuditLogs } from "../lib/trpc";

export interface AuditTabProps {
  auditLogs: AuditLogs;
  busy: boolean;
  onRefresh: () => void;
}

export function AuditTab({ auditLogs, busy, onRefresh }: AuditTabProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((entry) => {
      const label = (AUDIT_LABELS[entry.action] ?? entry.action).toLowerCase();
      return (
        label.includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        (entry.actorUsername ?? "").toLowerCase().includes(q) ||
        (entry.actorName ?? "").toLowerCase().includes(q) ||
        (entry.details ?? "").toLowerCase().includes(q) ||
        (entry.targetUserId ? `#${entry.targetUserId}`.includes(q) : false)
      );
    });
  }, [auditLogs, query]);

  return (
    <section className="adm-card">
      <div className="adm-card-header">
        <div className="adm-title-group">
          <h2 className="adm-card-title">سجل التدقيق الإداري</h2>
          <span className="adm-count-pill">{filtered.length}</span>
        </div>
        <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={busy} onClick={onRefresh}>
          {busy ? "جارٍ التحديث…" : "تحديث"}
        </button>
      </div>

      <input
        type="search"
        className="adm-input"
        placeholder="تصفية سجل التدقيق (العملية، المنفّذ، #id، التفاصيل)…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {filtered.length === 0 ? (
        <p className="adm-empty">
          {auditLogs.length === 0
            ? "لا توجد عمليات إدارية مسجّلة حتى الآن."
            : "لا توجد نتائج مطابقة لعبارة التصفية."}
        </p>
      ) : (
        <div className="adm-stack">
          {filtered.map((entry) => (
            <div key={entry.id} className="adm-item-box">
              <div className="adm-row-between">
                <span className="adm-audit-title">{AUDIT_LABELS[entry.action] ?? entry.action}</span>
                <span className="adm-audit-time">{formatDate(entry.createdAt)}</span>
              </div>
              <p className="adm-hint">
                المنفّذ:{" "}
                {entry.actorUsername
                  ? formatAdminHandle(entry.actorUsername)
                  : entry.actorName ?? `#${entry.actorUserId}`}
                {entry.targetUserId ? ` · الهدف: #${entry.targetUserId}` : ""}
              </p>
              {entry.details ? <pre className="adm-audit-details adm-ltr">{entry.details}</pre> : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default AuditTab;
