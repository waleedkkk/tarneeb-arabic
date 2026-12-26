import {
  getAdminThemePreferenceLabel,
  type AdminThemePreference,
  type ResolvedAdminTheme,
} from "../lib/admin-theme";
import { AdminIcon } from "./Icons";

export interface TopBarProps {
  roleLabel: string;
  adminHandle: string;
  activeTabLabel: string;
  busy: boolean;
  isConfigDirty: boolean;
  themePreference: AdminThemePreference;
  resolvedTheme: ResolvedAdminTheme;
  onCycleTheme: () => void;
  onOpenSections: () => void;
  onRefresh: () => void;
  onLogout: () => void;
}

export function TopBar({
  roleLabel,
  adminHandle,
  activeTabLabel,
  busy,
  isConfigDirty,
  themePreference,
  resolvedTheme,
  onCycleTheme,
  onOpenSections,
  onRefresh,
  onLogout,
}: TopBarProps) {
  const themeLabel = `${getAdminThemePreferenceLabel(themePreference, resolvedTheme)} — اضغط للتبديل`;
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
            <span>·</span>
            <span>{adminHandle}</span>
            <span className="adm-badge adm-badge-gold">{roleLabel}</span>
          </div>
        </div>
      </div>

      <div className="adm-topbar-actions">
        <button
          type="button"
          className="adm-icon-btn adm-theme-btn"
          aria-label={themeLabel}
          title={themeLabel}
          onClick={onCycleTheme}
        >
          <AdminIcon name="palette" size={16} />
          <span
            className={`adm-theme-dot adm-theme-dot--${resolvedTheme}`}
            aria-hidden="true"
          />
        </button>
        <button
          type="button"
          className="adm-icon-btn"
          aria-label="تحديث"
          title="تحديث"
          disabled={busy}
          onClick={onRefresh}
        >
          <AdminIcon name="refresh" size={16} className={busy ? "adm-spin" : undefined} />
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
