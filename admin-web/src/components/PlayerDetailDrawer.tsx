import { useCallback, useEffect, useState } from "react";

import { formatAdminHandle } from "../../../components/admin/admin-format";
import {
  GRANTABLE_REWARD_IDS,
  GRANTABLE_REWARD_LABELS,
  ROLE_LABELS,
  type GrantableRewardId,
  type UserRole,
} from "../../../shared/admin-rbac";
import { AUDIT_LABELS, errorMessage, formatDate, isFutureDate } from "../lib/format";
import { adminApi, type PlayerDetailData } from "../lib/trpc";
import { Modal } from "./Modal";

type DetailSubTab = "profile" | "gameplay" | "grants_inbox" | "audit";

const MUTE_DURATIONS: { label: string; hours: number | null }[] = [
  { label: "1 ساعة", hours: 1 },
  { label: "24 ساعة", hours: 24 },
  { label: "7 أيام", hours: 168 },
  { label: "دائم", hours: null },
];

export interface PlayerDetailDrawerProps {
  userId: number | null;
  isSuperAdmin: boolean;
  currentAdminId: number | null;
  onClose: () => void;
  onChanged: () => void;
}

export function PlayerDetailDrawer({
  userId,
  isSuperAdmin,
  currentAdminId,
  onClose,
  onChanged,
}: PlayerDetailDrawerProps) {
  const [subTab, setSubTab] = useState<DetailSubTab>("profile");
  const [detail, setDetail] = useState<PlayerDetailData | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editCountry, setEditCountry] = useState("");
  const [notesDraft, setNotesDraft] = useState("");

  const [muteHours, setMuteHours] = useState<number | null>(24);
  const [muteReason, setMuteReason] = useState("");
  const [revokeReason, setRevokeReason] = useState("");

  const [grantRewardId, setGrantRewardId] = useState<GrantableRewardId>("vip-all");
  const [grantReason, setGrantReason] = useState("");
  const [grantExpiresAt, setGrantExpiresAt] = useState("");

  const [inboxKind, setInboxKind] = useState<"notice" | "warning" | "gift">("notice");
  const [inboxTitle, setInboxTitle] = useState("");
  const [inboxBody, setInboxBody] = useState("");
  const [inboxGiftXp, setInboxGiftXp] = useState("");
  const [inboxGiftRewardId, setInboxGiftRewardId] = useState<GrantableRewardId | null>(null);
  const [inboxExpiresAt, setInboxExpiresAt] = useState("");

  const loadDetail = useCallback(async (id: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.admin.getPlayerDetail.query({ userId: id });
      setDetail(data);
      setEditName(data.user.name ?? "");
      setEditEmail(data.user.email ?? "");
      setEditPhone(data.user.phone ?? "");
      setEditCountry(data.user.phoneCountryCode ?? "");
      setNotesDraft(data.user.adminNotes ?? "");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (userId === null) {
      setDetail(null);
      setNotice(null);
      setError(null);
      setSubTab("profile");
      return;
    }
    setNotice(null);
    setError(null);
    setInboxKind("notice");
    void loadDetail(userId);
  }, [userId, loadDetail]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const runOp = async (okText: string, fn: () => Promise<unknown>) => {
    if (userId === null) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(okText);
      await loadDetail(userId);
      onChanged();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  if (userId === null) return null;

  const target = detail?.user;
  const isSelf = target ? currentAdminId === target.id : false;
  const modBlockedOnStaff =
    !isSuperAdmin && !!target && (target.role === "admin" || target.role === "moderator");
  const isChatMuted = target ? isFutureDate(target.chatMutedUntil) : false;

  const title = target
    ? `ملف اللاعب: ${target.name || target.username || `#${target.id}`}`
    : `ملف اللاعب #${userId}`;

  const subtitle = target
    ? `#${target.id}${target.username ? ` · ${formatAdminHandle(target.username)}` : ""} · ${
        ROLE_LABELS[target.role as UserRole] ?? target.role
      } · TV v${target.tokenVersion}`
    : undefined;

  return (
    <Modal open title={title} subtitle={subtitle} wide onClose={onClose}>
      {error ? (
        <div className="adm-banner adm-banner-error" role="alert">
          <span>{error}</span>
        </div>
      ) : null}
      {notice ? (
        <div className="adm-banner adm-banner-notice" role="status">
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="adm-subtabs" role="tablist" aria-label="أقسام ملف اللاعب">
        <SubTabButton label="الملف والأمان" active={subTab === "profile"} onClick={() => setSubTab("profile")} />
        <SubTabButton label="بيانات اللعب" active={subTab === "gameplay"} onClick={() => setSubTab("gameplay")} />
        <SubTabButton
          label="الامتيازات والرسائل"
          active={subTab === "grants_inbox"}
          onClick={() => setSubTab("grants_inbox")}
        />
        <SubTabButton label="التدقيق" active={subTab === "audit"} onClick={() => setSubTab("audit")} />
      </div>

      {loading && !detail ? (
        <div className="adm-banner adm-banner-loading">
          <div className="adm-spinner" />
          <span>جارٍ تحميل بيانات اللاعب الشاملة…</span>
        </div>
      ) : !detail ? (
        <p className="adm-empty">تعذر جلب ملف اللاعب.</p>
      ) : (
        <div className="adm-stack">
          {subTab === "profile" ? (
            <>
              <div className="adm-item-box">
                <h3 className="adm-card-title">ملخص الحساب والأمان</h3>
                <InfoLine label="الحالة" value={detail.user.status === "suspended" ? "موقوف" : "نشط"} />
                {detail.user.suspendedUntil ? (
                  <InfoLine label="ينتهي الإيقاف" value={formatDate(detail.user.suspendedUntil)} />
                ) : null}
                {detail.user.suspensionReason ? (
                  <InfoLine label="سبب الإيقاف" value={detail.user.suspensionReason} />
                ) : null}
                <InfoLine
                  label="كتم الدردشة"
                  value={isChatMuted ? `مكتوم حتى ${formatDate(detail.user.chatMutedUntil)}` : "غير مكتوم"}
                />
                {isChatMuted && detail.user.chatMuteReason ? (
                  <InfoLine label="سبب الكتم" value={detail.user.chatMuteReason} />
                ) : null}
                <InfoLine label="نسخة الجلسة" value={`v${detail.user.tokenVersion}`} />
                <InfoLine label="طريقة الدخول" value={detail.user.loginMethod ?? "غير محدد"} />
                <InfoLine label="تاريخ التسجيل" value={formatDate(detail.user.createdAt)} />
                <InfoLine label="آخر دخول" value={formatDate(detail.user.lastSignedIn)} />
              </div>

              {isSuperAdmin ? (
                <div className="adm-item-box">
                  <h3 className="adm-card-title">تعديل بيانات الحساب (مشرف عام)</h3>
                  <label className="adm-field">
                    <span className="adm-sub-label">الاسم المعروض</span>
                    <input
                      className="adm-input"
                      maxLength={30}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                    />
                  </label>
                  <label className="adm-field">
                    <span className="adm-sub-label">البريد الإلكتروني</span>
                    <input
                      className="adm-input adm-ltr"
                      placeholder="فارغ لإزالة البريد"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                    />
                  </label>
                  <div className="adm-input-row">
                    <label className="adm-field" style={{ flex: 2 }}>
                      <span className="adm-sub-label">رقم الهاتف</span>
                      <input
                        className="adm-input adm-ltr"
                        placeholder="+97059..."
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                      />
                    </label>
                    <label className="adm-field" style={{ flex: 1 }}>
                      <span className="adm-sub-label">رمز الدولة (ISO)</span>
                      <input
                        className="adm-input adm-ltr"
                        maxLength={8}
                        placeholder="PS"
                        value={editCountry}
                        onChange={(e) => setEditCountry(e.target.value.toUpperCase())}
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    disabled={busy || editName.trim().length === 0}
                    onClick={() =>
                      void runOp("تم تحديث بيانات اللاعب.", () =>
                        adminApi.admin.updateUserProfile.mutate({
                          userId: detail.user.id,
                          name: editName.trim(),
                          email: editEmail.trim() || null,
                          phone: editPhone.trim() || null,
                          phoneCountryCode: editCountry.trim() || null,
                        }),
                      )
                    }
                  >
                    حفظ البيانات
                  </button>
                </div>
              ) : null}

              <div className="adm-item-box">
                <h3 className="adm-card-title">ملاحظات الإدارة الداخلية</h3>
                <p className="adm-hint">تظهر للمشرفين والمراقبين فقط ولا تُرسل للاعب أبدًا.</p>
                <textarea
                  className="adm-textarea"
                  maxLength={4000}
                  placeholder="أضف ملاحظة حول الحساب أو المتابعة…"
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                />
                <button
                  type="button"
                  className="adm-btn adm-btn-secondary"
                  disabled={busy}
                  onClick={() =>
                    void runOp("تم حفظ الملاحظات الإدارية.", () =>
                      adminApi.admin.updateUserAdminNotes.mutate({
                        userId: detail.user.id,
                        notes: notesDraft,
                      }),
                    )
                  }
                >
                  حفظ الملاحظات
                </button>
              </div>

              <div className="adm-item-box">
                <h3 className="adm-card-title">كتم الدردشة</h3>
                <div className="adm-chip-row">
                  {MUTE_DURATIONS.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      className={`adm-chip${muteHours === opt.hours ? " adm-chip-active" : ""}`}
                      onClick={() => setMuteHours(opt.hours)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <input
                  className="adm-input"
                  maxLength={300}
                  placeholder="سبب كتم الدردشة (اختياري)"
                  value={muteReason}
                  onChange={(e) => setMuteReason(e.target.value)}
                />
                <div className="adm-actions-wrap">
                  <button
                    type="button"
                    className="adm-btn adm-btn-danger"
                    disabled={busy || isSelf || modBlockedOnStaff || (detail.user.isProtectedOwner && !isChatMuted)}
                    onClick={() =>
                      void runOp("تم كتم دردشة اللاعب.", () =>
                        adminApi.admin.setUserChatMuted.mutate({
                          userId: detail.user.id,
                          muted: true,
                          durationHours: muteHours,
                          reason: muteReason.trim() || undefined,
                        }),
                      )
                    }
                  >
                    تطبيق الكتم
                  </button>
                  {isChatMuted ? (
                    <button
                      type="button"
                      className="adm-btn adm-btn-secondary"
                      disabled={busy || modBlockedOnStaff}
                      onClick={() =>
                        void runOp("تم فك كتم الدردشة.", () =>
                          adminApi.admin.setUserChatMuted.mutate({
                            userId: detail.user.id,
                            muted: false,
                          }),
                        )
                      }
                    >
                      فك الكتم
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="adm-item-box">
                <h3 className="adm-card-title">إنهاء جميع الجلسات النشطة</h3>
                <p className="adm-hint">يرفع رقم نسخة الجلسة (tokenVersion) فيُبطل كل أجهزة اللاعب فورًا.</p>
                <input
                  className="adm-input"
                  maxLength={300}
                  placeholder="سبب إنهاء الجلسات (إلزامي)"
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                />
                <button
                  type="button"
                  className="adm-btn adm-btn-danger"
                  disabled={busy || modBlockedOnStaff || revokeReason.trim().length === 0}
                  onClick={() =>
                    void runOp("تم إنهاء جميع جلسات اللاعب.", async () => {
                      await adminApi.admin.revokeUserSessions.mutate({
                        userId: detail.user.id,
                        reason: revokeReason.trim(),
                      });
                      setRevokeReason("");
                    })
                  }
                >
                  إنهاء الجلسات فورًا
                </button>
              </div>
            </>
          ) : null}

          {subTab === "gameplay" ? (
            <>
              <div className="adm-item-box">
                <h3 className="adm-card-title">الملف والتقدّم (8 جداول)</h3>
                <InfoLine label="الاسم في اللعبة" value={detail.profile?.name ?? "غير منشأ"} />
                <InfoLine
                  label="الصورة / اللقب"
                  value={`${detail.profile?.avatarKey ?? "—"} · ${detail.profile?.titleKey ?? "افتراضي"}`}
                />
                <InfoLine
                  label="المستوى / XP"
                  value={`المستوى ${detail.progression.level} · ${detail.progression.totalXp} XP`}
                />
                <InfoLine
                  label="السلسلة الحالية / الأفضل"
                  value={`${detail.progression.streak} / ${detail.progression.bestStreak} يوم`}
                />
                <InfoLine label="مراجعة الإدارة (adminRevision)" value={`${detail.progression.adminRevision}`} />
                <InfoLine
                  label="نجوم رحلة المجلس"
                  value={`${detail.campaign.totalStars} نجمة · ${detail.campaign.completedStages} مرحلة`}
                />
                <InfoLine label="الألغاز المحلولة" value={`${detail.puzzles.solvedCount}`} />
              </div>

              <div className="adm-item-box">
                <h3 className="adm-card-title">إحصاءات الجولات</h3>
                <InfoLine label="إجمالي الجولات المسجلة" value={`${detail.roundStats.totalRounds}`} />
                <InfoLine
                  label="طلبات فريق اللاعب / الناجحة"
                  value={`${detail.roundStats.team0Contracts} / ${detail.roundStats.team0Made}`}
                />
                <InfoLine label="جولات متفوقة للفريق" value={`${detail.roundStats.team0PositiveRounds}`} />
                {detail.roundStats.recentRounds.length > 0 ? (
                  <div className="adm-stack">
                    <span className="adm-sub-label">آخر الجولات</span>
                    {detail.roundStats.recentRounds.map((round, idx) => (
                      <div key={idx} className="adm-audit-details">
                        فريق الطلب: {round.bidderTeam === 0 ? "اللاعب" : "الخصم"} ·{" "}
                        {round.madeContract ? "ناجح" : "مكسور"} · ({round.scoreChange0 ?? 0} / {round.scoreChange1 ?? 0})
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="adm-item-box">
                <h3 className="adm-card-title">الشخصيات المتطورة ({detail.evolvedPersonas.length})</h3>
                {detail.evolvedPersonas.length === 0 ? (
                  <p className="adm-hint">لا توجد شخصيات متطورة محفوظة.</p>
                ) : (
                  detail.evolvedPersonas.map((p) => (
                    <div key={p.personaId} className="adm-audit-details">
                      {p.personaId} · الجيل {p.generation} · الكفاءة {Math.round(p.lastFitness * 100)}%
                    </div>
                  ))
                )}
              </div>

              <div className="adm-item-box">
                <h3 className="adm-card-title">الشركاء المخصصون ({detail.customPartners.length})</h3>
                {detail.customPartners.length === 0 ? (
                  <p className="adm-hint">لا يوجد شركاء مخصصون محفوظون.</p>
                ) : (
                  detail.customPartners.map((cp) => (
                    <div key={cp.id} className="adm-audit-details">
                      <strong>{cp.name}</strong> — الجيل {cp.generation} · ركود {cp.stagnantGenerations} ·{" "}
                      {formatDate(cp.updatedAt)}
                    </div>
                  ))
                )}
              </div>
            </>
          ) : null}

          {subTab === "grants_inbox" ? (
            <>
              <div className="adm-item-box">
                <h3 className="adm-card-title">الامتيازات والمنح المباشرة ({detail.grants.length})</h3>
                {isSuperAdmin ? (
                  <div className="adm-stack">
                    <span className="adm-sub-label">منح امتياز جديد</span>
                    <div className="adm-chip-row">
                      {GRANTABLE_REWARD_IDS.map((rid) => (
                        <button
                          key={rid}
                          type="button"
                          className={`adm-chip${grantRewardId === rid ? " adm-chip-active" : ""}`}
                          onClick={() => setGrantRewardId(rid)}
                        >
                          {rid === "vip-all" ? "VIP شامل" : GRANTABLE_REWARD_LABELS[rid]}
                        </button>
                      ))}
                    </div>
                    <input
                      className="adm-input"
                      maxLength={240}
                      placeholder="سبب المنحة (اختياري)"
                      value={grantReason}
                      onChange={(e) => setGrantReason(e.target.value)}
                    />
                    <input
                      className="adm-input adm-ltr"
                      placeholder="تاريخ الانتهاء ISO (اختياري، فارغ = دائم)"
                      value={grantExpiresAt}
                      onChange={(e) => setGrantExpiresAt(e.target.value)}
                    />
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary"
                      disabled={busy}
                      onClick={() =>
                        void runOp("تم منح الامتياز للاعب بنجاح.", async () => {
                          await adminApi.admin.grantPlayerReward.mutate({
                            userId: detail.user.id,
                            rewardId: grantRewardId,
                            reason: grantReason.trim() || undefined,
                            expiresAt: grantExpiresAt.trim() || null,
                          });
                          setGrantReason("");
                          setGrantExpiresAt("");
                        })
                      }
                    >
                      منح: {GRANTABLE_REWARD_LABELS[grantRewardId]}
                    </button>
                  </div>
                ) : (
                  <p className="adm-hint">منح وإلغاء الامتيازات متاح للمشرف العام فقط.</p>
                )}

                {detail.grants.length === 0 ? (
                  <p className="adm-hint">لا توجد منح مسجلة لهذا الحساب.</p>
                ) : (
                  detail.grants.map((g) => {
                    const expired = g.expiresAt !== null && !isFutureDate(g.expiresAt);
                    const statusLabel = g.revokedAt ? "ملغى" : expired ? "منتهي" : "نشط";
                    return (
                      <div key={g.id} className="adm-item-box">
                        <div className="adm-row-between">
                          <strong>{GRANTABLE_REWARD_LABELS[g.rewardId as GrantableRewardId] ?? g.rewardId}</strong>
                          <span
                            className={`adm-badge ${statusLabel === "نشط" ? "adm-badge-active" : "adm-badge-neutral"}`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="adm-hint">
                          {g.reason ? `${g.reason} · ` : ""}
                          {g.expiresAt ? `ينتهي: ${formatDate(g.expiresAt)}` : "دائم"}
                        </p>
                        {isSuperAdmin && statusLabel === "نشط" ? (
                          <button
                            type="button"
                            className="adm-btn adm-btn-danger adm-btn-sm"
                            disabled={busy}
                            onClick={() =>
                              void runOp("تم إلغاء المنحة.", () =>
                                adminApi.admin.revokePlayerGrant.mutate({ grantId: g.id }),
                              )
                            }
                          >
                            إلغاء المنحة
                          </button>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="adm-item-box">
                <h3 className="adm-card-title">إرسال رسالة أو هدية لصندوق اللاعب</h3>
                <div className="adm-chip-row">
                  <button
                    type="button"
                    className={`adm-chip${inboxKind === "notice" ? " adm-chip-active" : ""}`}
                    onClick={() => setInboxKind("notice")}
                  >
                    تنبيه
                  </button>
                  <button
                    type="button"
                    className={`adm-chip${inboxKind === "warning" ? " adm-chip-active" : ""}`}
                    onClick={() => setInboxKind("warning")}
                  >
                    تحذير
                  </button>
                  {isSuperAdmin ? (
                    <button
                      type="button"
                      className={`adm-chip${inboxKind === "gift" ? " adm-chip-active" : ""}`}
                      onClick={() => setInboxKind("gift")}
                    >
                      هدية (XP / مكافأة)
                    </button>
                  ) : null}
                </div>
                <input
                  className="adm-input"
                  maxLength={100}
                  placeholder="عنوان الرسالة"
                  value={inboxTitle}
                  onChange={(e) => setInboxTitle(e.target.value)}
                />
                <textarea
                  className="adm-textarea"
                  maxLength={2000}
                  placeholder="نص الرسالة…"
                  value={inboxBody}
                  onChange={(e) => setInboxBody(e.target.value)}
                />
                {isSuperAdmin && inboxKind === "gift" ? (
                  <div className="adm-stack">
                    <input
                      className="adm-input adm-ltr"
                      inputMode="numeric"
                      placeholder="XP هدية (اختياري، مثال: 250)"
                      value={inboxGiftXp}
                      onChange={(e) => setInboxGiftXp(e.target.value.replace(/[^\d]/g, ""))}
                    />
                    <span className="adm-sub-label">مكافأة مرفقة (اختياري)</span>
                    <div className="adm-chip-row">
                      <button
                        type="button"
                        className={`adm-chip${inboxGiftRewardId === null ? " adm-chip-active" : ""}`}
                        onClick={() => setInboxGiftRewardId(null)}
                      >
                        بدون
                      </button>
                      {GRANTABLE_REWARD_IDS.map((rid) => (
                        <button
                          key={rid}
                          type="button"
                          className={`adm-chip${inboxGiftRewardId === rid ? " adm-chip-active" : ""}`}
                          onClick={() => setInboxGiftRewardId(rid)}
                        >
                          {rid === "vip-all" ? "VIP شامل" : GRANTABLE_REWARD_LABELS[rid]}
                        </button>
                      ))}
                    </div>
                    <input
                      className="adm-input adm-ltr"
                      placeholder="تاريخ انتهاء الهدية ISO (اختياري)"
                      value={inboxExpiresAt}
                      onChange={(e) => setInboxExpiresAt(e.target.value)}
                    />
                  </div>
                ) : null}
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  disabled={busy || inboxTitle.trim().length === 0 || inboxBody.trim().length === 0}
                  onClick={() =>
                    void runOp("تم إرسال الرسالة إلى صندوق اللاعب.", async () => {
                      await adminApi.admin.sendPlayerInboxMessage.mutate({
                        userId: detail.user.id,
                        kind: inboxKind,
                        title: inboxTitle.trim(),
                        body: inboxBody.trim(),
                        giftXp: inboxKind === "gift" && inboxGiftXp ? Number(inboxGiftXp) : undefined,
                        giftRewardId: inboxKind === "gift" ? inboxGiftRewardId : null,
                        expiresAt: inboxKind === "gift" && inboxExpiresAt.trim() ? inboxExpiresAt.trim() : null,
                      });
                      setInboxTitle("");
                      setInboxBody("");
                      setInboxGiftXp("");
                      setInboxGiftRewardId(null);
                      setInboxExpiresAt("");
                    })
                  }
                >
                  إرسال الآن
                </button>

                <span className="adm-sub-label">الرسائل السابقة ({detail.inbox.length})</span>
                {detail.inbox.length === 0 ? (
                  <p className="adm-hint">لا توجد رسائل مرسلة سابقًا.</p>
                ) : (
                  detail.inbox.map((m) => (
                    <div key={m.id} className="adm-item-box">
                      <div className="adm-row-between">
                        <strong>{m.title}</strong>
                        <span className="adm-badge adm-badge-neutral">
                          {m.kind === "gift" ? "هدية" : m.kind === "warning" ? "تحذير" : "تنبيه"}
                        </span>
                      </div>
                      <p className="adm-hint">{m.body}</p>
                      <p className="adm-hint">
                        {m.kind === "gift"
                          ? `XP: ${m.giftXp}${m.giftRewardId ? ` · ${m.giftRewardId}` : ""} · `
                          : ""}
                        {m.claimedAt
                          ? `استُلمت ${formatDate(m.claimedAt)}`
                          : m.readAt
                            ? `قُرئت ${formatDate(m.readAt)}`
                            : "غير مقروءة"}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : null}

          {subTab === "audit" ? (
            <div className="adm-item-box">
              <h3 className="adm-card-title">آخر 20 حدث تدقيق لهذا اللاعب</h3>
              {detail.auditLogs.length === 0 ? (
                <p className="adm-hint">لا توجد أحداث تدقيق مسجلة لهذا الحساب.</p>
              ) : (
                detail.auditLogs.map((log) => (
                  <div key={log.id} className="adm-item-box">
                    <div className="adm-row-between">
                      <span className="adm-audit-title">{AUDIT_LABELS[log.action] ?? log.action}</span>
                      <span className="adm-audit-time">{formatDate(log.createdAt)}</span>
                    </div>
                    <p className="adm-hint">
                      المنفّذ:{" "}
                      {log.actorUsername
                        ? formatAdminHandle(log.actorUsername)
                        : log.actorName ?? `#${log.actorUserId}`}
                    </p>
                    {log.details ? <pre className="adm-audit-details adm-ltr">{log.details}</pre> : null}
                  </div>
                ))
              )}
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

function SubTabButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={`adm-subtab${active ? " adm-subtab-active" : ""}`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="adm-info-line">
      <span className="adm-info-label">{label}</span>
      <span className="adm-info-value">{value}</span>
    </div>
  );
}

export default PlayerDetailDrawer;
