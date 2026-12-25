import { useState } from "react";

import { AdminIcon } from "./Icons";

export interface CompactKpiStripProps {
  totalUsers: number;
  activeLast7Days: number;
  suspendedUsers: number;
  adminCount: number;
  totalRoundsRecorded: number;
  totalPuzzlesSolved: number;
  totalPartners: number;
  topXpValue: string;
  topXpCaption?: string;
}

export function CompactKpiStrip({
  totalUsers,
  activeLast7Days,
  suspendedUsers,
  adminCount,
  totalRoundsRecorded,
  totalPuzzlesSolved,
  totalPartners,
  topXpValue,
  topXpCaption,
}: CompactKpiStripProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <section className="adm-kpi-wrap" aria-label="ملخص المؤشرات">
      <div className="adm-kpi-grid">
        <div className="adm-kpi-tile adm-kpi-tile-gold">
          <span className="adm-kpi-label">إجمالي المشتركين</span>
          <span className="adm-kpi-value">{totalUsers}</span>
        </div>
        <div className="adm-kpi-tile">
          <span className="adm-kpi-label">نشط آخر 7 أيام</span>
          <span className="adm-kpi-value">{activeLast7Days}</span>
        </div>
        <div className={`adm-kpi-tile${suspendedUsers > 0 ? " adm-kpi-tile-danger" : ""}`}>
          <span className="adm-kpi-label">الحسابات الموقوفة</span>
          <span className="adm-kpi-value">{suspendedUsers}</span>
        </div>
        <div className="adm-kpi-tile">
          <span className="adm-kpi-label">المشرفون</span>
          <span className="adm-kpi-value">{adminCount}</span>
        </div>
      </div>

      {expanded ? (
        <div className="adm-kpi-grid">
          <div className="adm-kpi-tile">
            <span className="adm-kpi-label">الجولات المسجلة</span>
            <span className="adm-kpi-value">{totalRoundsRecorded}</span>
          </div>
          <div className="adm-kpi-tile">
            <span className="adm-kpi-label">الألغاز المحلولة</span>
            <span className="adm-kpi-value">{totalPuzzlesSolved}</span>
          </div>
          <div className="adm-kpi-tile">
            <span className="adm-kpi-label">الشركاء المخصصون</span>
            <span className="adm-kpi-value">{totalPartners}</span>
          </div>
          <div className="adm-kpi-tile adm-kpi-tile-gold">
            <span className="adm-kpi-label">أعلى XP</span>
            <span className="adm-kpi-value">{topXpValue}</span>
            {topXpCaption ? <span className="adm-kpi-caption">{topXpCaption}</span> : null}
          </div>
        </div>
      ) : null}

      <button
        type="button"
        className="adm-kpi-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <AdminIcon name={expanded ? "chevron-up" : "chevron-down"} size={14} />
        <span>{expanded ? "إخفاء التفاصيل" : "المزيد من الإحصاءات"}</span>
      </button>
    </section>
  );
}
