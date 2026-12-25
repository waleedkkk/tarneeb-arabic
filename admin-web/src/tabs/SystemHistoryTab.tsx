import { useState } from "react";

import { formatAdminHandle } from "../../../components/admin/admin-format";
import type { GameAdminConfig } from "../../../shared/game-admin-config";
import { Modal } from "../components/Modal";
import { formatDate } from "../lib/format";
import type { ConfigHistoryEntry } from "../lib/trpc";

const UPDATE_MODES: { value: GameAdminConfig["appVersion"]["updateMode"]; label: string }[] = [
  { value: "off", label: "معطّل" },
  { value: "optional", label: "اختياري" },
  { value: "force", label: "إجباري للأقدم" },
];

export interface SystemHistoryTabProps {
  appVersion: GameAdminConfig["appVersion"];
  currentConfigVersion: number;
  history: ConfigHistoryEntry[];
  busy: boolean;
  onChangeAppVersion: (next: GameAdminConfig["appVersion"]) => void;
  onSave: () => void;
  onRefreshHistory: () => void;
  onRollback: (historyId: number, reason: string) => Promise<void>;
}

export function SystemHistoryTab({
  appVersion,
  currentConfigVersion,
  history,
  busy,
  onChangeAppVersion,
  onSave,
  onRefreshHistory,
  onRollback,
}: SystemHistoryTabProps) {
  const [targetEntry, setTargetEntry] = useState<ConfigHistoryEntry | null>(null);
  const [reason, setReason] = useState("");

  const updateField = <K extends keyof GameAdminConfig["appVersion"]>(
    key: K,
    value: GameAdminConfig["appVersion"][K],
  ) => onChangeAppVersion({ ...appVersion, [key]: value });

  return (
    <div className="adm-stack">
      <section className="adm-card">
        <h2 className="adm-card-title">بوابة إصدارات التطبيق (APK)</h2>
        <p className="adm-hint">
          تعمل على تطبيق Android فقط؛ نسخة الويب تتحدّث تلقائيًا مع كل نشر. المشرفون ومسار /admin مستثنون دائمًا من الحجب.
        </p>

        <div className="adm-field">
          <span className="adm-sub-label">وضع التنبيه بالتحديث</span>
          <div className="adm-chip-row">
            {UPDATE_MODES.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`adm-chip${appVersion.updateMode === opt.value ? " adm-chip-active" : ""}`}
                onClick={() => updateField("updateMode", opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="adm-grid-2">
          <label className="adm-field">
            <span className="adm-sub-label">أقل إصدار مدعوم (SemVer، مثال: 1.0.45)</span>
            <input
              className="adm-input adm-ltr"
              placeholder="1.0.0"
              value={appVersion.minSupportedVersion}
              onChange={(e) => updateField("minSupportedVersion", e.target.value.trim())}
            />
          </label>
          <label className="adm-field">
            <span className="adm-sub-label">أحدث إصدار متاح (SemVer، مثال: 1.0.47)</span>
            <input
              className="adm-input adm-ltr"
              placeholder="1.0.47"
              value={appVersion.latestVersion}
              onChange={(e) => updateField("latestVersion", e.target.value.trim())}
            />
          </label>
        </div>

        <label className="adm-field">
          <span className="adm-sub-label">رابط تحميل أحدث APK (https://...)</span>
          <input
            className="adm-input adm-ltr"
            placeholder="https://github.com/waleedkkk/tarneeb-arabic/releases/latest"
            value={appVersion.androidDownloadUrl}
            onChange={(e) => updateField("androidDownloadUrl", e.target.value.trim())}
          />
        </label>

        <label className="adm-field">
          <span className="adm-sub-label">ملاحظات الإصدار («ما الجديد»)</span>
          <textarea
            className="adm-textarea"
            maxLength={400}
            placeholder="أبرز الإصلاحات والتحسينات…"
            value={appVersion.releaseNotes}
            onChange={(e) => updateField("releaseNotes", e.target.value)}
          />
        </label>

        <div className="adm-row-between">
          <span className="adm-hint">نسخة الإعدادات الحالية: v{currentConfigVersion}</span>
          <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={onSave}>
            حفظ بوابة الإصدار
          </button>
        </div>
      </section>

      <section className="adm-card">
        <div className="adm-card-header">
          <h2 className="adm-card-title">سجل نسخ الإعدادات والاسترجاع</h2>
          <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={busy} onClick={onRefreshHistory}>
            تحديث السجل
          </button>
        </div>
        <p className="adm-hint">
          يُحفظ آخر 50 تعديلًا تلقائيًا قبل كل حفظ. عند الاسترجاع تُؤرشَف النسخة الحالية أيضًا لحمايتك من فقدان أي تغيير.
        </p>

        {history.length === 0 ? (
          <p className="adm-empty">لا توجد نسخ سابقة محفوظة بعد — ستظهر تلقائيًا بعد أول حفظ جديد.</p>
        ) : (
          <div className="adm-stack">
            {history.map((entry) => (
              <div key={entry.id} className="adm-item-box">
                <div className="adm-row-between">
                  <div>
                    <div className="adm-audit-title">
                      نسخة v{entry.configVersion} — {entry.summary}
                    </div>
                    <p className="adm-hint">
                      {entry.actorUsername
                        ? formatAdminHandle(entry.actorUsername)
                        : entry.actorName ?? `مشرف #${entry.actorUserId}`}{" "}
                      · {formatDate(entry.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="adm-btn adm-btn-secondary adm-btn-sm"
                    disabled={busy}
                    onClick={() => {
                      setReason("");
                      setTargetEntry(entry);
                    }}
                  >
                    استعادة v{entry.configVersion}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal
        open={targetEntry !== null}
        title={`تأكيد استعادة النسخة v${targetEntry?.configVersion ?? ""}`}
        onClose={() => setTargetEntry(null)}
      >
        <p className="adm-hint">
          ستُستبدل الإعدادات الحالية بهذه النسخة فورًا مع حفظ نسخة احتياطية قبل الاسترجاع.
        </p>
        <label className="adm-field">
          <span className="adm-sub-label">سبب الاسترجاع (إلزامي لسجل التدقيق)</span>
          <input
            className="adm-input"
            maxLength={300}
            placeholder="مثال: تراجع عن تعديل نص الشاشة الأولى"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <div className="adm-modal-footer">
          <button type="button" className="adm-btn adm-btn-secondary" onClick={() => setTargetEntry(null)}>
            إلغاء
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={busy || reason.trim().length === 0 || !targetEntry}
            onClick={() => {
              if (!targetEntry || !reason.trim()) return;
              const id = targetEntry.id;
              const cleanReason = reason.trim();
              setTargetEntry(null);
              void onRollback(id, cleanReason);
            }}
          >
            تأكيد الاستعادة
          </button>
        </div>
      </Modal>
    </div>
  );
}

export default SystemHistoryTab;
