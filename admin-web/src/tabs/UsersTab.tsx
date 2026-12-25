import { useState, type FormEvent } from "react";

import { formatAdminHandle } from "../../../components/admin/admin-format";
import { levelFromXp } from "../../../lib/tarneeb/progression/xp";
import { ROLE_LABELS, type UserRole } from "../../../shared/admin-rbac";
import { CompactKpiStrip } from "../components/CompactKpiStrip";
import { AdminIcon } from "../components/Icons";
import { Modal } from "../components/Modal";
import { downloadCsv, errorMessage, formatDate, generateTempPassword, isFutureDate } from "../lib/format";
import { adminApi, type AdminUser, type OverviewData } from "../lib/trpc";

export type StatusFilter = "all" | "active" | "suspended";
export type RoleFilter = "all" | "admin" | "moderator" | "user";
type BulkActionId = "suspend" | "unsuspend" | "mute_chat" | "unmute_chat" | "revoke_sessions" | "send_notice";
type ProgressionAdjustMode = "grant_xp" | "set_xp" | "reset";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "الكل" },
  { value: "active", label: "نشط" },
  { value: "suspended", label: "موقوف" },
];

const ROLE_OPTIONS: { value: RoleFilter; label: string }[] = [
  { value: "all", label: "الكل" },
  { value: "admin", label: "مشرف عام" },
  { value: "moderator", label: "مراقب" },
  { value: "user", label: "لاعب" },
];

const ASSIGNABLE_ROLES: { value: UserRole; label: string }[] = [
  { value: "user", label: "لاعب" },
  { value: "moderator", label: "مراقب" },
  { value: "admin", label: "مشرف عام" },
];

const SUSPEND_DURATIONS: { label: string; hours: number | null }[] = [
  { label: "24 ساعة", hours: 24 },
  { label: "7 أيام", hours: 168 },
  { label: "30 يومًا", hours: 720 },
  { label: "دائم", hours: null },
];

const BULK_ACTIONS: { value: BulkActionId; label: string }[] = [
  { value: "suspend", label: "إيقاف" },
  { value: "unsuspend", label: "تفعيل" },
  { value: "mute_chat", label: "كتم دردشة" },
  { value: "unmute_chat", label: "فك كتم" },
  { value: "revoke_sessions", label: "إنهاء الجلسات" },
  { value: "send_notice", label: "إرسال تنبيه" },
];

const PROGRESSION_MODES: { value: ProgressionAdjustMode; label: string }[] = [
  { value: "grant_xp", label: "منح XP" },
  { value: "set_xp", label: "تعيين XP" },
  { value: "reset", label: "تصفير" },
];

export interface UsersTabProps {
  overview: OverviewData | null;
  users: AdminUser[];
  nextCursor: number | null;
  search: string;
  statusFilter: StatusFilter;
  roleFilter: RoleFilter;
  currentAdminId: number | null;
  isSuperAdmin: boolean;
  busy: boolean;
  onChangeSearch: (next: string) => void;
  onChangeStatusFilter: (next: StatusFilter) => void;
  onChangeRoleFilter: (next: RoleFilter) => void;
  onApplyFilters: (search: string, status: StatusFilter, role: RoleFilter) => Promise<void>;
  onLoadMore: (cursor: number) => Promise<void>;
  onOpenDetail: (userId: number) => void;
  onRunAction: (
    successText: string,
    action: () => Promise<unknown>,
    opts?: { reload?: readonly ("users")[]; invalidate?: readonly ("audit" | "analytics")[] },
  ) => Promise<void>;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
  onSetBusy: (busy: boolean) => void;
}

export function UsersTab({
  overview,
  users,
  nextCursor,
  search,
  statusFilter,
  roleFilter,
  currentAdminId,
  isSuperAdmin,
  busy,
  onChangeSearch,
  onChangeStatusFilter,
  onChangeRoleFilter,
  onApplyFilters,
  onLoadMore,
  onOpenDetail,
  onRunAction,
  onNotify,
  onError,
  onSetBusy,
}: UsersTabProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);

  const [roleTarget, setRoleTarget] = useState<AdminUser | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<AdminUser | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [suspendDurationHours, setSuspendDurationHours] = useState<number | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);

  const [progressionTarget, setProgressionTarget] = useState<AdminUser | null>(null);
  const [progressionMode, setProgressionMode] = useState<ProgressionAdjustMode>("grant_xp");
  const [progressionAmount, setProgressionAmount] = useState("");
  const [progressionReason, setProgressionReason] = useState("");

  const [bulkActionTarget, setBulkActionTarget] = useState<BulkActionId | null>(null);
  const [bulkReason, setBulkReason] = useState("");
  const [bulkTitle, setBulkTitle] = useState("");
  const [bulkBody, setBulkBody] = useState("");
  const [bulkDurationHours, setBulkDurationHours] = useState<number | null>(24);

  const activeFilterCount = (statusFilter !== "all" ? 1 : 0) + (roleFilter !== "all" ? 1 : 0);
  const activeStatusLabel = STATUS_OPTIONS.find((opt) => opt.value === statusFilter)?.label ?? "";
  const activeRoleLabel = ROLE_OPTIONS.find((opt) => opt.value === roleFilter)?.label ?? "";

  const toggleSelectUser = (userId: number) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onApplyFilters(search, statusFilter, roleFilter);
  };

  const handleExportCsv = async () => {
    onSetBusy(true);
    try {
      const res = await adminApi.admin.exportUsersCsv.query({
        search: search.trim() || undefined,
        status: statusFilter,
        role: roleFilter,
      });
      downloadCsv(res.csv, res.filename);
      onNotify(`تم تصدير ${res.rowCount} حساب إلى ملف CSV.`);
    } catch (cause) {
      onError(errorMessage(cause));
    } finally {
      onSetBusy(false);
    }
  };

  return (
    <div className="adm-stack">
      {overview ? (
        <CompactKpiStrip
          totalUsers={overview.totalUsers}
          activeLast7Days={overview.activeLast7Days}
          suspendedUsers={overview.suspendedUsers}
          adminCount={overview.adminCount}
          totalRoundsRecorded={overview.totalRoundsRecorded}
          totalPuzzlesSolved={overview.totalPuzzlesSolved}
          totalPartners={overview.totalPartners}
          topXpValue={overview.topXpPlayer ? `${overview.topXpPlayer.totalXp} XP` : "—"}
          topXpCaption={
            overview.topXpPlayer?.username
              ? formatAdminHandle(overview.topXpPlayer.username)
              : overview.topXpPlayer?.name ?? undefined
          }
        />
      ) : null}

      <section className="adm-card">
        <div className="adm-card-header">
          <div className="adm-title-group">
            <h2 className="adm-card-title">إدارة حسابات المشتركين</h2>
            <span className="adm-count-pill">{users.length}</span>
          </div>
          {isSuperAdmin ? (
            <button
              type="button"
              className="adm-btn adm-btn-secondary adm-btn-sm"
              disabled={busy}
              onClick={() => void handleExportCsv()}
            >
              <AdminIcon name="download" size={14} />
              <span>تصدير CSV</span>
            </button>
          ) : null}
        </div>

        <form className="adm-search-bar" onSubmit={handleSearchSubmit}>
          <input
            type="search"
            className="adm-input"
            placeholder="ابحث بالاسم أو @username أو البريد"
            value={search}
            onChange={(e) => onChangeSearch(e.target.value)}
          />
          <button type="submit" className="adm-btn adm-btn-primary adm-btn-sm" disabled={busy}>
            بحث
          </button>
          <button
            type="button"
            className={`adm-btn adm-btn-sm ${
              filtersOpen || activeFilterCount > 0 ? "adm-btn-warn" : "adm-btn-secondary"
            }`}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((prev) => !prev)}
          >
            <AdminIcon name="filter" size={14} />
            <span>{activeFilterCount > 0 ? `تصفية (${activeFilterCount})` : "تصفية"}</span>
          </button>
        </form>

        {filtersOpen ? (
          <div className="adm-filter-panel">
            <div className="adm-field">
              <span className="adm-sub-label">الحالة:</span>
              <div className="adm-chip-row">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`adm-chip${statusFilter === opt.value ? " adm-chip-active" : ""}`}
                    onClick={() => {
                      onChangeStatusFilter(opt.value);
                      void onApplyFilters(search, opt.value, roleFilter);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="adm-field">
              <span className="adm-sub-label">الصلاحية:</span>
              <div className="adm-chip-row">
                {ROLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`adm-chip${roleFilter === opt.value ? " adm-chip-active" : ""}`}
                    onClick={() => {
                      onChangeRoleFilter(opt.value);
                      void onApplyFilters(search, statusFilter, opt.value);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            {activeFilterCount > 0 ? (
              <div>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost adm-btn-sm"
                  onClick={() => {
                    onChangeStatusFilter("all");
                    onChangeRoleFilter("all");
                    void onApplyFilters(search, "all", "all");
                  }}
                >
                  إعادة ضبط التصفية
                </button>
              </div>
            ) : null}
          </div>
        ) : activeFilterCount > 0 ? (
          <div className="adm-filter-summary">
            <span>
              المُصفّى:{" "}
              {[statusFilter !== "all" ? activeStatusLabel : null, roleFilter !== "all" ? activeRoleLabel : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <button
              type="button"
              className="adm-btn adm-btn-ghost adm-btn-sm"
              onClick={() => {
                onChangeStatusFilter("all");
                onChangeRoleFilter("all");
                void onApplyFilters(search, "all", "all");
              }}
            >
              مسح
            </button>
          </div>
        ) : null}

        {isSuperAdmin && selectedUserIds.length > 0 ? (
          <div className="adm-bulk-bar">
            <span className="adm-sub-label">محدد: {selectedUserIds.length} حساب</span>
            <div className="adm-actions-wrap">
              {BULK_ACTIONS.map((ba) => (
                <button
                  key={ba.value}
                  type="button"
                  className="adm-btn adm-btn-secondary adm-btn-sm"
                  disabled={busy}
                  onClick={() => {
                    setBulkReason("");
                    setBulkTitle("");
                    setBulkBody("");
                    setBulkDurationHours(24);
                    setBulkActionTarget(ba.value);
                  }}
                >
                  {ba.label}
                </button>
              ))}
              <button
                type="button"
                className="adm-btn adm-btn-ghost adm-btn-sm"
                onClick={() => setSelectedUserIds([])}
              >
                إلغاء التحديد
              </button>
            </div>
          </div>
        ) : null}

        {users.length === 0 ? (
          <p className="adm-empty">لا توجد حسابات مطابقة للبحث الحالي.</p>
        ) : (
          <div className="adm-users-grid">
            {users.map((user) => {
              const isSelf = currentAdminId === user.id;
              const levelInfo = levelFromXp(user.totalXp);
              const isSuspended = user.status === "suspended";
              const isChatMuted = isFutureDate((user as { chatMutedUntil?: Date | string | null }).chatMutedUntil);
              const activeGrantsCount = Number((user as { activeGrantsCount?: number }).activeGrantsCount ?? 0);
              const suspendedUntil = (user as { suspendedUntil?: Date | string | null }).suspendedUntil ?? null;
              const isSelected = selectedUserIds.includes(user.id);
              const modBlockedOnStaff =
                !isSuperAdmin && (user.role === "admin" || user.role === "moderator");
              const hasExtraBadges = isChatMuted || activeGrantsCount > 0 || user.leaderboardHidden === 1;

              return (
                <article
                  key={user.id}
                  className={`adm-item-box${isSuspended ? " adm-card-suspended" : ""}${
                    isSelected ? " adm-card-selected" : ""
                  }`}
                >
                  <div className="adm-user-head">
                    <div className="adm-user-id-wrap">
                      {isSuperAdmin ? (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isSelected}
                          aria-label={`تحديد ${user.name}`}
                          className={`adm-checkbox${isSelected ? " adm-checkbox-checked" : ""}`}
                          onClick={() => toggleSelectUser(user.id)}
                        >
                          {isSelected ? <AdminIcon name="check" size={14} /> : null}
                        </button>
                      ) : null}
                      <div className="adm-user-identity">
                        <span className="adm-user-name">{user.name}</span>
                        {user.username ? (
                          <span className="adm-user-handle">{formatAdminHandle(user.username)}</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="adm-badge-row">
                      <span
                        className={`adm-badge ${
                          user.role === "admin" || user.role === "moderator"
                            ? "adm-badge-gold"
                            : "adm-badge-neutral"
                        }`}
                      >
                        {ROLE_LABELS[user.role as UserRole] ?? user.role}
                      </span>
                      <span className={`adm-badge ${isSuspended ? "adm-badge-danger" : "adm-badge-active"}`}>
                        {isSuspended ? "موقوف" : "نشط"}
                      </span>
                    </div>
                  </div>

                  {hasExtraBadges ? (
                    <div className="adm-badge-row">
                      {isChatMuted ? <span className="adm-badge adm-badge-danger">مكتوم دردشة</span> : null}
                      {activeGrantsCount > 0 ? (
                        <span className="adm-badge adm-badge-gold">VIP · {activeGrantsCount}</span>
                      ) : null}
                      {user.leaderboardHidden === 1 ? (
                        <span className="adm-badge adm-badge-gold">مخفي من الترتيب</span>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="adm-user-meta">
                    {user.email ? <span className="adm-ltr">{user.email}</span> : null}
                    {user.phone ? <span className="adm-ltr">{user.phone}</span> : null}
                    <span>آخر دخول: {formatDate(user.lastSignedIn)}</span>
                  </div>

                  <div className="adm-mini-grid-5">
                    <MiniStat label="المستوى" value={`${levelInfo.level}`} />
                    <MiniStat label="XP" value={`${user.totalXp}`} />
                    <MiniStat label="النجوم" value={`${user.totalStars}`} />
                    <MiniStat label="الألغاز" value={`${user.solvedPuzzles}`} />
                    <MiniStat label="الجولات" value={`${user.totalRounds}`} />
                  </div>

                  {isSuspended && (user.suspensionReason || suspendedUntil) ? (
                    <p className="adm-suspension-note">
                      {user.suspensionReason ? `سبب الإيقاف: ${user.suspensionReason}` : "حساب موقوف"}
                      {suspendedUntil ? ` · ينتهي: ${formatDate(suspendedUntil)}` : " · دائم"}
                    </p>
                  ) : null}

                  <div className="adm-actions-wrap">
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary adm-btn-sm"
                      onClick={() => onOpenDetail(user.id)}
                    >
                      ملف اللاعب
                    </button>

                    {isSuperAdmin ? (
                      <button
                        type="button"
                        className="adm-btn adm-btn-secondary adm-btn-sm"
                        disabled={busy || isSelf || (user.isProtectedOwner && user.role === "admin")}
                        onClick={() => setRoleTarget(user)}
                      >
                        تغيير الصلاحية
                      </button>
                    ) : null}

                    <button
                      type="button"
                      className={`adm-btn adm-btn-sm ${isSuspended ? "adm-btn-success" : "adm-btn-warn"}`}
                      disabled={busy || isSelf || modBlockedOnStaff || (user.isProtectedOwner && !isSuspended)}
                      onClick={() => {
                        if (isSuspended) {
                          void onRunAction(
                            "تمت إعادة تفعيل الحساب.",
                            () => adminApi.admin.setUserSuspended.mutate({ userId: user.id, suspended: false }),
                            { reload: ["users"], invalidate: ["audit", "analytics"] },
                          );
                        } else {
                          setSuspendReason("");
                          setSuspendDurationHours(null);
                          setSuspendTarget(user);
                        }
                      }}
                    >
                      {isSuspended ? "إعادة تفعيل" : "إيقاف"}
                    </button>

                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary adm-btn-sm"
                      disabled={busy}
                      onClick={() => {
                        const hidden = user.leaderboardHidden !== 1;
                        void onRunAction(
                          hidden
                            ? "تم إخفاء الحساب من لوحة المتصدرين."
                            : "تمت إعادة إظهار الحساب في لوحة المتصدرين.",
                          () => adminApi.admin.setUserLeaderboardHidden.mutate({ userId: user.id, hidden }),
                          { reload: ["users"], invalidate: ["audit", "analytics"] },
                        );
                      }}
                    >
                      {user.leaderboardHidden === 1 ? "إظهار بالمتصدرين" : "إخفاء من الترتيب"}
                    </button>

                    {isSuperAdmin ? (
                      <>
                        <button
                          type="button"
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          disabled={busy}
                          onClick={() => {
                            setProgressionMode("grant_xp");
                            setProgressionAmount("");
                            setProgressionReason("");
                            setProgressionTarget(user);
                          }}
                        >
                          تعديل التقدم
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          disabled={busy || (user.isProtectedOwner && !isSelf)}
                          onClick={() => {
                            setNewPassword(generateTempPassword());
                            setPasswordTarget(user);
                          }}
                        >
                          كلمة المرور
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-danger adm-btn-sm"
                          disabled={busy || isSelf || user.isProtectedOwner}
                          onClick={() => setDeleteTarget(user)}
                        >
                          حذف
                        </button>
                      </>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {nextCursor !== null ? (
          <button
            type="button"
            className="adm-btn adm-btn-secondary"
            disabled={busy}
            onClick={() => void onLoadMore(nextCursor)}
          >
            {busy ? "جارٍ التحميل…" : "تحميل المزيد"}
          </button>
        ) : null}
      </section>

      {/* Suspend modal */}
      <Modal
        open={suspendTarget !== null}
        title={`إيقاف حساب ${suspendTarget?.name ?? ""}`}
        onClose={() => setSuspendTarget(null)}
      >
        <p className="adm-hint">سيُمنع هذا الحساب من تسجيل الدخول وتُبطَل جلساته النشطة فورًا.</p>
        <span className="adm-sub-label">مدة الإيقاف</span>
        <div className="adm-chip-row">
          {SUSPEND_DURATIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              className={`adm-chip${suspendDurationHours === opt.hours ? " adm-chip-active" : ""}`}
              onClick={() => setSuspendDurationHours(opt.hours)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <input
          className="adm-input"
          placeholder="سبب الإيقاف (اختياري)"
          value={suspendReason}
          onChange={(e) => setSuspendReason(e.target.value)}
        />
        <div className="adm-modal-footer">
          <button type="button" className="adm-btn adm-btn-secondary" onClick={() => setSuspendTarget(null)}>
            إلغاء
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-danger-solid"
            disabled={busy}
            onClick={() => {
              const target = suspendTarget;
              const durationHours = suspendDurationHours;
              setSuspendTarget(null);
              if (!target) return;
              void onRunAction(
                "تم إيقاف الحساب وحظر دخوله.",
                () =>
                  adminApi.admin.setUserSuspended.mutate({
                    userId: target.id,
                    suspended: true,
                    reason: suspendReason.trim() || undefined,
                    durationHours,
                  }),
                { reload: ["users"], invalidate: ["audit", "analytics"] },
              );
            }}
          >
            تأكيد الإيقاف
          </button>
        </div>
      </Modal>

      {/* Reset password modal */}
      <Modal
        open={passwordTarget !== null}
        title={`إعادة تعيين كلمة مرور ${passwordTarget?.name ?? ""}`}
        onClose={() => setPasswordTarget(null)}
      >
        <p className="adm-hint">أدخل كلمة مرور جديدة (6 أحرف على الأقل) وسلّمها للاعب بشكل آمن.</p>
        <div className="adm-input-row">
          <input
            className="adm-input adm-ltr"
            autoCapitalize="none"
            placeholder="كلمة المرور الجديدة"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            onClick={() => setNewPassword(generateTempPassword())}
          >
            توليد
          </button>
        </div>
        <div className="adm-modal-footer">
          <button type="button" className="adm-btn adm-btn-secondary" onClick={() => setPasswordTarget(null)}>
            إلغاء
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={busy || newPassword.length < 6}
            onClick={() => {
              const target = passwordTarget;
              const pwd = newPassword;
              setPasswordTarget(null);
              if (!target) return;
              void onRunAction(
                "تم تحديث كلمة المرور بنجاح.",
                () => adminApi.admin.resetUserPassword.mutate({ userId: target.id, newPassword: pwd }),
                { reload: ["users"], invalidate: ["audit", "analytics"] },
              );
            }}
          >
            حفظ كلمة المرور
          </button>
        </div>
      </Modal>

      {/* Delete confirmation modal */}
      <Modal
        open={deleteTarget !== null}
        title="حذف الحساب نهائيًا"
        onClose={() => setDeleteTarget(null)}
      >
        <p className="adm-hint">
          سيتم حذف حساب {deleteTarget?.name}
          {deleteTarget?.username ? ` (${formatAdminHandle(deleteTarget.username)})` : ""} مع كامل بيانات تقدّمه وشركائه وإحصاءاته ولا يمكن التراجع.
        </p>
        <div className="adm-modal-footer">
          <button type="button" className="adm-btn adm-btn-secondary" onClick={() => setDeleteTarget(null)}>
            تراجع
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-danger-solid"
            disabled={busy}
            onClick={() => {
              const target = deleteTarget;
              setDeleteTarget(null);
              if (!target) return;
              void onRunAction(
                "تم حذف الحساب وبياناته نهائيًا.",
                () => adminApi.admin.deleteUser.mutate({ userId: target.id }),
                { reload: ["users"], invalidate: ["audit", "analytics"] },
              );
            }}
          >
            تأكيد الحذف النهائي
          </button>
        </div>
      </Modal>

      {/* Adjust progression modal */}
      <Modal
        open={progressionTarget !== null}
        title={`تعديل تقدم ${progressionTarget?.name ?? ""}`}
        onClose={() => setProgressionTarget(null)}
      >
        <p className="adm-hint">
          التقدم الحالي: {progressionTarget?.totalXp ?? 0} XP. يُسجَّل هذا التعديل في سجل التدقيق مع السبب.
        </p>
        <div className="adm-chip-row">
          {PROGRESSION_MODES.map((mode) => (
            <button
              key={mode.value}
              type="button"
              className={`adm-chip${progressionMode === mode.value ? " adm-chip-active" : ""}`}
              onClick={() => setProgressionMode(mode.value)}
            >
              {mode.label}
            </button>
          ))}
        </div>
        {progressionMode !== "reset" ? (
          <label className="adm-field">
            <span className="adm-sub-label">قيمة XP (0 – 100,000)</span>
            <input
              className="adm-input adm-ltr"
              inputMode="numeric"
              placeholder="مثال: 500"
              value={progressionAmount}
              onChange={(e) => setProgressionAmount(e.target.value.replace(/[^0-9]/g, ""))}
            />
          </label>
        ) : (
          <p className="adm-hint">سيُصفَّر إجمالي XP إلى 0 مع إبقاء الأوسمة والإطارات والتحديات كما هي.</p>
        )}
        <label className="adm-field">
          <span className="adm-sub-label">سبب التعديل (إلزامي)</span>
          <input
            className="adm-input"
            maxLength={300}
            placeholder="مثال: تعويض عن خطأ تقني"
            value={progressionReason}
            onChange={(e) => setProgressionReason(e.target.value)}
          />
        </label>
        <div className="adm-modal-footer">
          <button type="button" className="adm-btn adm-btn-secondary" onClick={() => setProgressionTarget(null)}>
            إلغاء
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={
              busy ||
              progressionReason.trim().length === 0 ||
              (progressionMode !== "reset" &&
                (progressionAmount.trim().length === 0 || Number(progressionAmount) > 100_000))
            }
            onClick={() => {
              const target = progressionTarget;
              const mode = progressionMode;
              const amountText = progressionAmount;
              const reason = progressionReason;
              setProgressionTarget(null);
              if (!target) return;
              void onRunAction(
                "تم تعديل تقدم اللاعب بنجاح.",
                () =>
                  adminApi.admin.adjustUserProgression.mutate({
                    userId: target.id,
                    mode,
                    amount: mode === "reset" ? undefined : Number(amountText),
                    reason: reason.trim(),
                  }),
                { reload: ["users"], invalidate: ["audit", "analytics"] },
              );
            }}
          >
            تأكيد التعديل
          </button>
        </div>
      </Modal>

      {/* Role picker modal */}
      <Modal
        open={roleTarget !== null}
        title={`تغيير صلاحية ${roleTarget?.name ?? ""}`}
        onClose={() => setRoleTarget(null)}
      >
        <p className="adm-hint">اختر الصلاحية الجديدة للحساب:</p>
        <div className="adm-chip-row">
          {ASSIGNABLE_ROLES.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`adm-chip${roleTarget?.role === opt.value ? " adm-chip-active" : ""}`}
              onClick={() => {
                const target = roleTarget;
                setRoleTarget(null);
                if (!target || target.role === opt.value) return;
                void onRunAction(
                  `تم تحديث صلاحية الحساب إلى ${opt.label}.`,
                  () => adminApi.admin.changeUserRole.mutate({ userId: target.id, role: opt.value }),
                  { reload: ["users"], invalidate: ["audit", "analytics"] },
                );
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="adm-modal-footer">
          <button type="button" className="adm-btn adm-btn-secondary" onClick={() => setRoleTarget(null)}>
            إلغاء
          </button>
        </div>
      </Modal>

      {/* Bulk action modal */}
      <Modal
        open={bulkActionTarget !== null}
        title={`تنفيذ إجراء جماعي (${selectedUserIds.length} حساب)`}
        onClose={() => setBulkActionTarget(null)}
      >
        <p className="adm-hint">
          الإجراء: {BULK_ACTIONS.find((b) => b.value === bulkActionTarget)?.label ?? bulkActionTarget}
        </p>
        {bulkActionTarget === "suspend" || bulkActionTarget === "mute_chat" ? (
          <>
            <span className="adm-sub-label">المدة</span>
            <div className="adm-chip-row">
              {SUSPEND_DURATIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  className={`adm-chip${bulkDurationHours === opt.hours ? " adm-chip-active" : ""}`}
                  onClick={() => setBulkDurationHours(opt.hours)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </>
        ) : null}
        {bulkActionTarget === "send_notice" ? (
          <div className="adm-stack">
            <input
              className="adm-input"
              maxLength={100}
              placeholder="عنوان التنبيه"
              value={bulkTitle}
              onChange={(e) => setBulkTitle(e.target.value)}
            />
            <textarea
              className="adm-textarea"
              maxLength={2000}
              placeholder="نص التنبيه…"
              value={bulkBody}
              onChange={(e) => setBulkBody(e.target.value)}
            />
          </div>
        ) : (
          <input
            className="adm-input"
            maxLength={300}
            placeholder="السبب (اختياري)"
            value={bulkReason}
            onChange={(e) => setBulkReason(e.target.value)}
          />
        )}
        <div className="adm-modal-footer">
          <button type="button" className="adm-btn adm-btn-secondary" onClick={() => setBulkActionTarget(null)}>
            إلغاء
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            disabled={busy || (bulkActionTarget === "send_notice" && bulkBody.trim().length === 0)}
            onClick={() => {
              const action = bulkActionTarget;
              const ids = [...selectedUserIds];
              setBulkActionTarget(null);
              if (!action || ids.length === 0) return;
              void onRunAction(
                "تم تنفيذ الإجراء الجماعي.",
                async () => {
                  const res = await adminApi.admin.bulkUserAction.mutate({
                    userIds: ids,
                    action,
                    reason: bulkReason.trim() || undefined,
                    durationHours:
                      action === "suspend" || action === "mute_chat" ? bulkDurationHours : undefined,
                    title: action === "send_notice" ? bulkTitle.trim() || "تنبيه إداري" : undefined,
                    body: action === "send_notice" ? bulkBody.trim() : undefined,
                  });
                  setSelectedUserIds([]);
                  onNotify(`نجح: ${res.succeeded} · فشل: ${res.failed}`);
                },
                { reload: ["users"], invalidate: ["audit", "analytics"] },
              );
            }}
          >
            تأكيد التنفيذ
          </button>
        </div>
      </Modal>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="adm-mini-tile">
      <span className="adm-mini-label">{label}</span>
      <span className="adm-mini-value">{value}</span>
    </div>
  );
}
