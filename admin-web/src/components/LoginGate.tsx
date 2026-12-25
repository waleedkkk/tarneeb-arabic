import { useState, type FormEvent } from "react";

import { formatAdminHandle } from "../../../components/admin/admin-format";
import { isStaffRole } from "../../../shared/admin-rbac";
import { loginAdmin, logoutAdmin } from "../lib/auth-api";
import { errorMessage } from "../lib/format";
import { AdminIcon } from "./Icons";

export interface LoginGateProps {
  mode: "login" | "denied";
  currentUserLabel?: string | null;
  currentUsername?: string | null;
  onAuthenticated: () => void;
  onSwitchToLogin: () => void;
}

export function LoginGate({
  mode,
  currentUserLabel,
  currentUsername,
  onAuthenticated,
  onSwitchToLogin,
}: LoginGateProps) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!identifier.trim() || !password) {
      setError("يرجى إدخال اسم المستخدم وكلمة المرور.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const user = await loginAdmin(identifier, password);
      if (!isStaffRole(user.role)) {
        await logoutAdmin().catch(() => undefined);
        setError("هذا الحساب لا يملك صلاحيات الإدارة.");
        return;
      }
      setPassword("");
      onAuthenticated();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutSwitch = async () => {
    setBusy(true);
    setError(null);
    try {
      await logoutAdmin();
      onSwitchToLogin();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  if (mode === "denied") {
    const accountHandle = currentUsername
      ? formatAdminHandle(currentUsername)
      : currentUserLabel || "الحساب الحالي";

    return (
      <div className="adm-auth-wrap">
        <div className="adm-auth-card">
          <div className="adm-auth-badge">
            <AdminIcon name="lock" size={24} />
          </div>
          <h1 className="adm-auth-title">صلاحية المشرفين فقط</h1>
          <p className="adm-auth-sub">
            أنت مسجّل الدخول باسم <strong>{accountHandle}</strong>، ولكن هذا الحساب لا يملك صلاحية الوصول إلى لوحة الإدارة.
          </p>
          {error ? <div className="adm-banner adm-banner-error">{error}</div> : null}
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={busy}
            onClick={() => void handleLogoutSwitch()}
          >
            {busy ? "جارٍ الخروج…" : "تسجيل الخروج والدخول بحساب مشرف"}
          </button>
          <a href="/" className="adm-btn adm-btn-secondary">
            العودة إلى اللعبة
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="adm-auth-wrap">
      <form className="adm-auth-card" onSubmit={(e) => void handleSubmit(e)}>
        <div className="adm-auth-badge">
          <AdminIcon name="crown" size={26} />
        </div>
        <h1 className="adm-auth-title">لوحة إدارة طرنيب</h1>
        <p className="adm-auth-sub">
          سجّل الدخول بحساب مشرف أو مراقب لإدارة اللاعبين والغرف وإعدادات اللعبة.
        </p>

        {error ? (
          <div className="adm-banner adm-banner-error" role="alert">
            {error}
          </div>
        ) : null}

        <label className="adm-field">
          <span className="adm-sub-label">اسم المستخدم أو البريد أو الهاتف</span>
          <input
            type="text"
            className="adm-input adm-ltr"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="username أو email@example.com"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            disabled={busy}
          />
        </label>

        <label className="adm-field">
          <span className="adm-sub-label">كلمة المرور</span>
          <div className="adm-password-wrap">
            <input
              type={showPassword ? "text" : "password"}
              className="adm-input adm-ltr"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
            />
            <button
              type="button"
              className="adm-password-toggle"
              aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              <AdminIcon name={showPassword ? "eye-off" : "eye"} size={17} />
            </button>
          </div>
        </label>

        <button type="submit" className="adm-btn adm-btn-primary" disabled={busy}>
          {busy ? "جارٍ التحقق…" : "تسجيل الدخول إلى لوحة الإدارة"}
        </button>

        <a href="/" className="adm-btn adm-btn-ghost">
          العودة إلى اللعبة
        </a>
      </form>
    </div>
  );
}
