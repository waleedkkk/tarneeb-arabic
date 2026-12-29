import { AdminIcon } from "./Icons";

export interface TopBarProps {
  roleLabel: string;
  adminHandle: string;
  activeTabLabel: string;
  freshnessLabel?: string | null;
  revalidating?: boolean;
  busy: boolean;
  isConfigDirty: boolean;
  onOpenSections: () => void;
  onOpenQuickSearch: () => void;
  onRefresh: () => void;
  onLogout: () => void;
}

export function TopBar({
  roleLabel,
  adminHandle,
  activeTabLabel,
  freshnessLabel,
  revalidating = false,
  busy,
  isConfigDirty,
  onOpenSections,
  onOpenQuickSearch,
  onRefresh,
  onLogout,
}: TopBarProps) {
  return (
    <header className="adm-topbar">
      <div className="adm-topbar-start">
        <button
          type="button"
          className="adm-icon-btn adm-mobile-only"
          aria-label="الأقسام"
          title="الأقسام"
          onClick={onOpenSections}
        >
          <AdminIcon name="menu" size={18} />
        </button>
        <div className="adm-topbar-title-wrap">
          <div className="adm-topbar-title-row">
            <h1 className="adm-topbar-title">لوحة إدارة طرنيب</h1>
            {isConfigDirty ? (
              <span className="adm-dirty-dot" title="تعديلات غير محفوظة">
                غير محفوظ
              </span>
            ) : null}
          </div>
          <div className="adm-topbar-meta">
            <span>{activeTabLabel}</span>
            {revalidating ? (
              <>
                <span>·</span>
                <span>تحديث تلقائي…</span>
              </>
            ) : freshnessLabel ? (
              <>
                <span>·</span>
                <span>{freshnessLabel}</span>
              </>
            ) : null}
            <span>·</span>
            <span>{adminHandle}</span>
            <span className="adm-badge adm-badge-gold">{roleLabel}</span>
          </div>
        </div>
      </div>

      <div className="adm-topbar-actions">
        <button
          type="button"
          className="adm-btn adm-btn-secondary adm-btn-sm adm-search-trigger"
          aria-label="بحث سريع في الإعدادات"
          title="بحث سريع (Ctrl+K)"
          onClick={onOpenQuickSearch}
        >
          <AdminIcon name="search" size={15} />
          <span className="adm-desktop-label">بحث</span>
          <kbd className="adm-kbd adm-desktop-label">⌘K</kbd>
        </button>
        <button
          type="button"
          className="adm-icon-btn"
          aria-label="تحديث"
          title={freshnessLabel ? `تحديث (${freshnessLabel})` : "تحديث"}
          disabled={busy}
          onClick={onRefresh}
        >
          <AdminIcon name="refresh" size={16} className={busy || revalidating ? "adm-spin" : undefined} />
        </button>
        <button
          type="button"
          className="adm-icon-btn"
          aria-label="تسجيل الخروج"
          title="تسجيل الخروج"
          onClick={onLogout}
        >
          <AdminIcon name="logout" size={16} />
        </button>
        <a href="/" className="adm-btn adm-btn-secondary adm-btn-sm" aria-label="العودة إلى اللعبة">
          <AdminIcon name="home" size={15} />
          <span>اللعبة</span>
        </a>
      </div>
    </header>
  );
}
