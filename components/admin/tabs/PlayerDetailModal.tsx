import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { formatAdminHandle } from "@/components/admin/admin-format";
import { adminSharedStyles as s } from "@/components/admin/admin-styles";
import { getAppApi } from "@/lib/admin-client";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { APP_COLORS, APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import {
  GRANTABLE_REWARD_IDS,
  GRANTABLE_REWARD_LABELS,
  ROLE_LABELS,
  type GrantableRewardId,
  type UserRole,
} from "@/shared/admin-rbac";

const api = getAppApi();

type PlayerDetailData = Awaited<ReturnType<typeof api.admin.getPlayerDetail.query>>;
type DetailSubTab = "profile" | "gameplay" | "grants_inbox" | "audit";

const PLACEHOLDER_COLOR = "rgba(180,214,199,0.52)";

const MUTE_DURATIONS: { label: string; hours: number | null }[] = [
  { label: "1 ساعة", hours: 1 },
  { label: "24 ساعة", hours: 24 },
  { label: "7 أيام", hours: 168 },
  { label: "دائم", hours: null },
];

const AUDIT_LABELS_LOCAL: Record<string, string> = {
  "user.role_changed": "تغيير صلاحية",
  "user.suspended": "إيقاف حساب",
  "user.reactivated": "إعادة تفعيل",
  "user.password_reset": "إعادة تعيين كلمة مرور",
  "user.deleted": "حذف حساب",
  "user.leaderboard_visibility_changed": "تغيير ظهور بالمتصدرين",
  "user.progression_adjusted": "تعديل تقدم لاعب",
  "user.profile_updated": "تحديث ملف لاعب",
  "user.notes_updated": "تحديث ملاحظات إدارية",
  "user.chat_muted": "كتم الدردشة",
  "user.chat_unmuted": "فك كتم الدردشة",
  "user.sessions_revoked": "إنهاء الجلسات",
  "user.reward_granted": "منح امتياز/مكافأة",
  "user.reward_revoked": "إلغاء منحة",
  "user.inbox_sent": "إرسال رسالة/هدية",
  "user.gift_claimed": "استلام هدية",
};

export interface PlayerDetailModalProps {
  userId: number | null;
  isSuperAdmin: boolean;
  currentAdminId: number | null;
  onClose: () => void;
  onChanged: () => void;
  formatDate: (value: Date | string | number | null | undefined) => string;
}

function errMsg(cause: unknown): string {
  if (cause && typeof cause === "object" && "message" in cause) {
    const msg = String((cause as { message?: unknown }).message ?? "").trim();
    if (msg.length > 0 && msg.length < 220) return msg;
  }
  return "تعذر تنفيذ العملية.";
}

function isFuture(value: Date | string | null | undefined): boolean {
  if (!value) return false;
  const d = value instanceof Date ? value : new Date(value);
  return !Number.isNaN(d.getTime()) && d.getTime() > Date.now();
}

export function PlayerDetailModal({
  userId,
  isSuperAdmin,
  currentAdminId,
  onClose,
  onChanged,
  formatDate,
}: PlayerDetailModalProps) {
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
      const data = await api.admin.getPlayerDetail.query({ userId: id });
      setDetail(data);
      setEditName(data.user.name ?? "");
      setEditEmail(data.user.email ?? "");
      setEditPhone(data.user.phone ?? "");
      setEditCountry(data.user.phoneCountryCode ?? "");
      setNotesDraft(data.user.adminNotes ?? "");
    } catch (cause) {
      setError(errMsg(cause));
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
      setError(errMsg(cause));
    } finally {
      setBusy(false);
    }
  };

  if (userId === null) return null;

  const target = detail?.user;
  const isSelf = target ? currentAdminId === target.id : false;
  const modBlockedOnStaff =
    !isSuperAdmin && !!target && (target.role === "admin" || target.role === "moderator");
  const isChatMuted = target ? isFuture(target.chatMutedUntil) : false;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, WEB_MODAL_SHEET_FRAME]}>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text style={styles.title}>
                {target ? `ملف اللاعب: ${target.name || target.username || `#${target.id}`}` : `ملف اللاعب #${userId}`}
              </Text>
              {target ? (
                <Text style={styles.subtitle}>
                  #{target.id}
                  {target.username ? ` · ${formatAdminHandle(target.username)}` : ""}
                  {` · ${ROLE_LABELS[target.role as UserRole] ?? target.role}`}
                  {` · TV v${target.tokenVersion}`}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="إغلاق ملف اللاعب"
              onPress={onClose}
              style={s.secondaryBtn}
            >
              <Text style={s.secondaryBtnText}>إغلاق</Text>
            </TouchableOpacity>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          {notice ? (
            <View style={styles.noticeBox}>
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          ) : null}

          <View style={styles.subTabs}>
            <SubTabPill label="الملف والأمان" active={subTab === "profile"} onPress={() => setSubTab("profile")} />
            <SubTabPill label="بيانات اللعب" active={subTab === "gameplay"} onPress={() => setSubTab("gameplay")} />
            <SubTabPill label="الامتيازات والرسائل" active={subTab === "grants_inbox"} onPress={() => setSubTab("grants_inbox")} />
            <SubTabPill label="التدقيق" active={subTab === "audit"} onPress={() => setSubTab("audit")} />
          </View>

          {loading && !detail ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator color={APP_COLORS.gold} size="large" />
              <Text style={s.hint}>جارٍ تحميل بيانات اللاعب الشاملة…</Text>
            </View>
          ) : !detail ? (
            <View style={styles.loadingWrap}>
              <Text style={s.hint}>تعذر جلب ملف اللاعب.</Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
              {subTab === "profile" ? (
                <View style={s.tabWrap}>
                  <View style={s.card}>
                    <Text style={s.cardTitle}>ملخص الحساب والأمان</Text>
                    <InfoLine label="الحالة" value={detail.user.status === "suspended" ? "موقوف" : "نشط"} />
                    {detail.user.suspendedUntil ? (
                      <InfoLine label="ينتهي الإيقاف" value={formatDate(detail.user.suspendedUntil)} />
                    ) : null}
                    {detail.user.suspensionReason ? (
                      <InfoLine label="سبب الإيقاف" value={detail.user.suspensionReason} />
                    ) : null}
                    <InfoLine label="كتم الدردشة" value={isChatMuted ? `مكتوم حتى ${formatDate(detail.user.chatMutedUntil)}` : "غير مكتوم"} />
                    {isChatMuted && detail.user.chatMuteReason ? (
                      <InfoLine label="سبب الكتم" value={detail.user.chatMuteReason} />
                    ) : null}
                    <InfoLine label="نسخة الجلسة" value={`v${detail.user.tokenVersion}`} />
                    <InfoLine label="طريقة الدخول" value={detail.user.loginMethod ?? "غير محدد"} />
                    <InfoLine label="تاريخ التسجيل" value={formatDate(detail.user.createdAt)} />
                    <InfoLine label="آخر دخول" value={formatDate(detail.user.lastSignedIn)} />
                  </View>

                  {isSuperAdmin ? (
                    <View style={s.card}>
                      <Text style={s.cardTitle}>تعديل بيانات الحساب (مشرف عام)</Text>
                      <Text style={s.subLabel}>الاسم المعروض</Text>
                      <TextInput value={editName} onChangeText={setEditName} maxLength={30} style={s.input} />
                      <Text style={s.subLabel}>البريد الإلكتروني</Text>
                      <TextInput
                        value={editEmail}
                        onChangeText={setEditEmail}
                        autoCapitalize="none"
                        placeholder="فارغ لإزالة البريد"
                        placeholderTextColor={PLACEHOLDER_COLOR}
                        style={[s.input, s.ltrInput]}
                      />
                      <Text style={s.subLabel}>رقم الهاتف</Text>
                      <TextInput
                        value={editPhone}
                        onChangeText={setEditPhone}
                        autoCapitalize="none"
                        placeholder="+97059..."
                        placeholderTextColor={PLACEHOLDER_COLOR}
                        style={[s.input, s.ltrInput]}
                      />
                      <Text style={s.subLabel}>رمز الدولة (ISO)</Text>
                      <TextInput
                        value={editCountry}
                        onChangeText={setEditCountry}
                        autoCapitalize="characters"
                        maxLength={8}
                        placeholder="PS"
                        placeholderTextColor={PLACEHOLDER_COLOR}
                        style={[s.input, s.ltrInput]}
                      />
                      <TouchableOpacity
                        disabled={busy || editName.trim().length === 0}
                        onPress={() =>
                          void runOp("تم تحديث بيانات اللاعب.", () =>
                            api.admin.updateUserProfile.mutate({
                              userId: detail.user.id,
                              name: editName.trim(),
                              email: editEmail.trim() || null,
                              phone: editPhone.trim() || null,
                              phoneCountryCode: editCountry.trim() || null,
                            }),
                          )
                        }
                        style={[s.primaryBtn, busy && s.disabled]}
                      >
                        <Text style={s.primaryBtnText}>حفظ البيانات</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  <View style={s.card}>
                    <Text style={s.cardTitle}>ملاحظات الإدارة الداخلية</Text>
                    <Text style={s.hint}>تظهر للمشرفين والمراقبين فقط ولا تُرسل للاعب أبدًا.</Text>
                    <TextInput
                      value={notesDraft}
                      onChangeText={setNotesDraft}
                      multiline
                      maxLength={4000}
                      placeholder="أضف ملاحظة حول الحساب أو المتابعة…"
                      placeholderTextColor={PLACEHOLDER_COLOR}
                      style={[s.input, s.multiline]}
                    />
                    <TouchableOpacity
                      disabled={busy}
                      onPress={() =>
                        void runOp("تم حفظ الملاحظات الإدارية.", () =>
                          api.admin.updateUserAdminNotes.mutate({
                            userId: detail.user.id,
                            notes: notesDraft,
                          }),
                        )
                      }
                      style={[s.secondaryBtn, busy && s.disabled]}
                    >
                      <Text style={s.secondaryBtnText}>حفظ الملاحظات</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={s.card}>
                    <Text style={s.cardTitle}>كتم الدردشة</Text>
                    <View style={s.row}>
                      {MUTE_DURATIONS.map((opt) => (
                        <TouchableOpacity
                          key={opt.label}
                          onPress={() => setMuteHours(opt.hours)}
                          style={[s.chip, muteHours === opt.hours && s.chipActive]}
                        >
                          <Text style={[s.chipText, muteHours === opt.hours && s.chipTextActive]}>
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput
                      value={muteReason}
                      onChangeText={setMuteReason}
                      maxLength={300}
                      placeholder="سبب كتم الدردشة (اختياري)"
                      placeholderTextColor={PLACEHOLDER_COLOR}
                      style={s.input}
                    />
                    <View style={s.row}>
                      <TouchableOpacity
                        disabled={busy || isSelf || modBlockedOnStaff || (detail.user.isProtectedOwner && !isChatMuted)}
                        onPress={() =>
                          void runOp("تم كتم دردشة اللاعب.", () =>
                            api.admin.setUserChatMuted.mutate({
                              userId: detail.user.id,
                              muted: true,
                              durationHours: muteHours,
                              reason: muteReason.trim() || undefined,
                            }),
                          )
                        }
                        style={[
                          s.dangerBtn,
                          (busy || isSelf || modBlockedOnStaff || detail.user.isProtectedOwner) && s.disabled,
                        ]}
                      >
                        <Text style={s.dangerBtnText}>تطبيق الكتم</Text>
                      </TouchableOpacity>
                      {isChatMuted ? (
                        <TouchableOpacity
                          disabled={busy || modBlockedOnStaff}
                          onPress={() =>
                            void runOp("تم فك كتم الدردشة.", () =>
                              api.admin.setUserChatMuted.mutate({
                                userId: detail.user.id,
                                muted: false,
                              }),
                            )
                          }
                          style={[s.secondaryBtn, (busy || modBlockedOnStaff) && s.disabled]}
                        >
                          <Text style={s.secondaryBtnText}>فك الكتم</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>

                  <View style={s.card}>
                    <Text style={s.cardTitle}>إنهاء جميع الجلسات النشطة</Text>
                    <Text style={s.hint}>يرفع رقم نسخة الجلسة (tokenVersion) فيُبطل كل أجهزة اللاعب فورًا.</Text>
                    <TextInput
                      value={revokeReason}
                      onChangeText={setRevokeReason}
                      maxLength={300}
                      placeholder="سبب إنهاء الجلسات (إلزامي)"
                      placeholderTextColor={PLACEHOLDER_COLOR}
                      style={s.input}
                    />
                    <TouchableOpacity
                      disabled={busy || modBlockedOnStaff || revokeReason.trim().length === 0}
                      onPress={() =>
                        void runOp("تم إنهاء جميع جلسات اللاعب.", async () => {
                          await api.admin.revokeUserSessions.mutate({
                            userId: detail.user.id,
                            reason: revokeReason.trim(),
                          });
                          setRevokeReason("");
                        })
                      }
                      style={[
                        s.dangerBtn,
                        (busy || modBlockedOnStaff || revokeReason.trim().length === 0) && s.disabled,
                      ]}
                    >
                      <Text style={s.dangerBtnText}>إنهاء الجلسات فورًا</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {subTab === "gameplay" ? (
                <View style={s.tabWrap}>
                  <View style={s.card}>
                    <Text style={s.cardTitle}>الملف والتقدّم (8 جداول)</Text>
                    <InfoLine label="الاسم في اللعبة" value={detail.profile?.name ?? "غير منشأ"} />
                    <InfoLine label="الصورة / اللقب" value={`${detail.profile?.avatarKey ?? "—"} · ${detail.profile?.titleKey ?? "افتراضي"}`} />
                    <InfoLine label="المستوى / XP" value={`المستوى ${detail.progression.level} · ${detail.progression.totalXp} XP`} />
                    <InfoLine label="السلسلة الحالية / الأفضل" value={`${detail.progression.streak} / ${detail.progression.bestStreak} يوم`} />
                    <InfoLine label="مراجعة الإدارة (adminRevision)" value={`${detail.progression.adminRevision}`} />
                    <InfoLine label="نجوم رحلة المجلس" value={`${detail.campaign.totalStars} نجمة · ${detail.campaign.completedStages} مرحلة`} />
                    <InfoLine label="الألغاز المحلولة" value={`${detail.puzzles.solvedCount}`} />
                  </View>

                  <View style={s.card}>
                    <Text style={s.cardTitle}>إحصاءات الجولات</Text>
                    <InfoLine label="إجمالي الجولات المسجلة" value={`${detail.roundStats.totalRounds}`} />
                    <InfoLine label="طلبات فريق اللاعب / الناجحة" value={`${detail.roundStats.team0Contracts} / ${detail.roundStats.team0Made}`} />
                    <InfoLine label="جولات متفوقة للفريق" value={`${detail.roundStats.team0PositiveRounds}`} />
                    {detail.roundStats.recentRounds.length > 0 ? (
                      <View style={styles.listGap}>
                        <Text style={s.subLabel}>آخر الجولات</Text>
                        {detail.roundStats.recentRounds.map((round, idx) => (
                          <View key={idx} style={s.itemBox}>
                            <Text style={s.hint}>
                              فريق الطلب: {round.bidderTeam === 0 ? "اللاعب" : "الخصم"} ·{" "}
                              {round.madeContract ? "ناجح" : "مكسور"} · ({round.scoreChange0 ?? 0} / {round.scoreChange1 ?? 0})
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>

                  <View style={s.card}>
                    <Text style={s.cardTitle}>الشخصيات المتطورة ({detail.evolvedPersonas.length})</Text>
                    {detail.evolvedPersonas.length === 0 ? (
                      <Text style={s.hint}>لا توجد شخصيات متطورة محفوظة.</Text>
                    ) : (
                      detail.evolvedPersonas.map((p) => (
                        <View key={p.personaId} style={s.itemBox}>
                          <Text style={s.toggleLabel}>
                            {p.personaId} · الجيل {p.generation} · الكفاءة {Math.round(p.lastFitness * 100)}%
                          </Text>
                        </View>
                      ))
                    )}
                  </View>

                  <View style={s.card}>
                    <Text style={s.cardTitle}>الشركاء المخصصون ({detail.customPartners.length})</Text>
                    {detail.customPartners.length === 0 ? (
                      <Text style={s.hint}>لا يوجد شركاء مخصصون محفوظون.</Text>
                    ) : (
                      detail.customPartners.map((cp) => (
                        <View key={cp.id} style={s.itemBox}>
                          <Text style={s.toggleLabel}>{cp.name}</Text>
                          <Text style={s.hint}>
                            الجيل {cp.generation} · ركود {cp.stagnantGenerations} · {formatDate(cp.updatedAt)}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>
                </View>
              ) : null}

              {subTab === "grants_inbox" ? (
                <View style={s.tabWrap}>
                  <View style={s.card}>
                    <Text style={s.cardTitle}>الامتيازات والمنح المباشرة ({detail.grants.length})</Text>
                    {isSuperAdmin ? (
                      <View style={styles.formGap}>
                        <Text style={s.subLabel}>منح امتياز جديد</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
                          {GRANTABLE_REWARD_IDS.map((rid) => (
                            <TouchableOpacity
                              key={rid}
                              onPress={() => setGrantRewardId(rid)}
                              style={[s.chip, grantRewardId === rid && s.chipActive]}
                            >
                              <Text style={[s.chipText, grantRewardId === rid && s.chipTextActive]}>
                                {rid === "vip-all" ? "VIP شامل" : GRANTABLE_REWARD_LABELS[rid]}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                        <TextInput
                          value={grantReason}
                          onChangeText={setGrantReason}
                          maxLength={240}
                          placeholder="سبب المنحة (اختياري)"
                          placeholderTextColor={PLACEHOLDER_COLOR}
                          style={s.input}
                        />
                        <TextInput
                          value={grantExpiresAt}
                          onChangeText={setGrantExpiresAt}
                          autoCapitalize="none"
                          placeholder="تاريخ الانتهاء ISO (اختياري، فارغ = دائم)"
                          placeholderTextColor={PLACEHOLDER_COLOR}
                          style={[s.input, s.ltrInput]}
                        />
                        <TouchableOpacity
                          disabled={busy}
                          onPress={() =>
                            void runOp("تم منح الامتياز للاعب بنجاح.", async () => {
                              await api.admin.grantPlayerReward.mutate({
                                userId: detail.user.id,
                                rewardId: grantRewardId,
                                reason: grantReason.trim() || undefined,
                                expiresAt: grantExpiresAt.trim() || null,
                              });
                              setGrantReason("");
                              setGrantExpiresAt("");
                            })
                          }
                          style={[s.primaryBtn, busy && s.disabled]}
                        >
                          <Text style={s.primaryBtnText}>منح: {GRANTABLE_REWARD_LABELS[grantRewardId]}</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <Text style={s.hint}>منح وإلغاء الامتيازات متاح للمشرف العام فقط.</Text>
                    )}

                    {detail.grants.length === 0 ? (
                      <Text style={s.hint}>لا توجد منح مسجلة لهذا الحساب.</Text>
                    ) : (
                      detail.grants.map((g) => {
                        const expired = g.expiresAt !== null && !isFuture(g.expiresAt);
                        const statusLabel = g.revokedAt ? "ملغى" : expired ? "منتهي" : "نشط";
                        return (
                          <View key={g.id} style={s.itemBox}>
                            <View style={styles.itemHeader}>
                              <Text style={s.toggleLabel}>
                                {GRANTABLE_REWARD_LABELS[g.rewardId as GrantableRewardId] ?? g.rewardId}
                              </Text>
                              <Text style={statusLabel === "نشط" ? styles.statusActive : styles.statusMuted}>
                                {statusLabel}
                              </Text>
                            </View>
                            <Text style={s.hint}>
                              {g.reason ? `${g.reason} · ` : ""}
                              {g.expiresAt ? `ينتهي: ${formatDate(g.expiresAt)}` : "دائم"}
                            </Text>
                            {isSuperAdmin && statusLabel === "نشط" ? (
                              <TouchableOpacity
                                disabled={busy}
                                onPress={() =>
                                  void runOp("تم إلغاء المنحة.", () =>
                                    api.admin.revokePlayerGrant.mutate({ grantId: g.id }),
                                  )
                                }
                                style={[s.dangerBtn, busy && s.disabled]}
                              >
                                <Text style={s.dangerBtnText}>إلغاء المنحة</Text>
                              </TouchableOpacity>
                            ) : null}
                          </View>
                        );
                      })
                    )}
                  </View>

                  <View style={s.card}>
                    <Text style={s.cardTitle}>إرسال رسالة أو هدية لصندوق اللاعب</Text>
                    <View style={s.row}>
                      <TouchableOpacity
                        onPress={() => setInboxKind("notice")}
                        style={[s.chip, inboxKind === "notice" && s.chipActive]}
                      >
                        <Text style={[s.chipText, inboxKind === "notice" && s.chipTextActive]}>تنبيه</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => setInboxKind("warning")}
                        style={[s.chip, inboxKind === "warning" && s.chipActive]}
                      >
                        <Text style={[s.chipText, inboxKind === "warning" && s.chipTextActive]}>تحذير</Text>
                      </TouchableOpacity>
                      {isSuperAdmin ? (
                        <TouchableOpacity
                          onPress={() => setInboxKind("gift")}
                          style={[s.chip, inboxKind === "gift" && s.chipActive]}
                        >
                          <Text style={[s.chipText, inboxKind === "gift" && s.chipTextActive]}>هدية (XP / مكافأة)</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    <TextInput
                      value={inboxTitle}
                      onChangeText={setInboxTitle}
                      maxLength={100}
                      placeholder="عنوان الرسالة"
                      placeholderTextColor={PLACEHOLDER_COLOR}
                      style={s.input}
                    />
                    <TextInput
                      value={inboxBody}
                      onChangeText={setInboxBody}
                      multiline
                      maxLength={2000}
                      placeholder="نص الرسالة…"
                      placeholderTextColor={PLACEHOLDER_COLOR}
                      style={[s.input, s.multiline]}
                    />
                    {isSuperAdmin && inboxKind === "gift" ? (
                      <>
                        <TextInput
                          value={inboxGiftXp}
                          onChangeText={(t) => setInboxGiftXp(t.replace(/[^\d]/g, ""))}
                          keyboardType="number-pad"
                          placeholder="XP هدية (اختياري، مثال: 250)"
                          placeholderTextColor={PLACEHOLDER_COLOR}
                          style={[s.input, s.ltrInput]}
                        />
                        <Text style={s.subLabel}>مكافأة مرفقة (اختياري)</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
                          <TouchableOpacity
                            onPress={() => setInboxGiftRewardId(null)}
                            style={[s.chip, inboxGiftRewardId === null && s.chipActive]}
                          >
                            <Text style={[s.chipText, inboxGiftRewardId === null && s.chipTextActive]}>بدون</Text>
                          </TouchableOpacity>
                          {GRANTABLE_REWARD_IDS.map((rid) => (
                            <TouchableOpacity
                              key={rid}
                              onPress={() => setInboxGiftRewardId(rid)}
                              style={[s.chip, inboxGiftRewardId === rid && s.chipActive]}
                            >
                              <Text style={[s.chipText, inboxGiftRewardId === rid && s.chipTextActive]}>
                                {rid === "vip-all" ? "VIP شامل" : GRANTABLE_REWARD_LABELS[rid]}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                        <TextInput
                          value={inboxExpiresAt}
                          onChangeText={setInboxExpiresAt}
                          autoCapitalize="none"
                          placeholder="تاريخ انتهاء الهدية ISO (اختياري)"
                          placeholderTextColor={PLACEHOLDER_COLOR}
                          style={[s.input, s.ltrInput]}
                        />
                      </>
                    ) : null}
                    <TouchableOpacity
                      disabled={busy || inboxTitle.trim().length === 0 || inboxBody.trim().length === 0}
                      onPress={() =>
                        void runOp("تم إرسال الرسالة إلى صندوق اللاعب.", async () => {
                          await api.admin.sendPlayerInboxMessage.mutate({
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
                      style={[
                        s.primaryBtn,
                        (busy || inboxTitle.trim().length === 0 || inboxBody.trim().length === 0) && s.disabled,
                      ]}
                    >
                      <Text style={s.primaryBtnText}>إرسال الآن</Text>
                    </TouchableOpacity>

                    <Text style={s.subLabel}>الرسائل السابقة ({detail.inbox.length})</Text>
                    {detail.inbox.length === 0 ? (
                      <Text style={s.hint}>لا توجد رسائل مرسلة سابقًا.</Text>
                    ) : (
                      detail.inbox.map((m) => (
                        <View key={m.id} style={s.itemBox}>
                          <View style={styles.itemHeader}>
                            <Text style={s.toggleLabel}>{m.title}</Text>
                            <Text style={s.hint}>
                              {m.kind === "gift" ? "هدية" : m.kind === "warning" ? "تحذير" : "تنبيه"}
                            </Text>
                          </View>
                          <Text style={s.hint}>{m.body}</Text>
                          <Text style={s.hint}>
                            {m.kind === "gift" ? `XP: ${m.giftXp}${m.giftRewardId ? ` · ${m.giftRewardId}` : ""} · ` : ""}
                            {m.claimedAt ? `استُلمت ${formatDate(m.claimedAt)}` : m.readAt ? `قُرئت ${formatDate(m.readAt)}` : "غير مقروءة"}
                          </Text>
                        </View>
                      ))
                    )}
                  </View>
                </View>
              ) : null}

              {subTab === "audit" ? (
                <View style={s.card}>
                  <Text style={s.cardTitle}>آخر 20 حدث تدقيق لهذا اللاعب</Text>
                  {detail.auditLogs.length === 0 ? (
                    <Text style={s.hint}>لا توجد أحداث تدقيق مسجلة لهذا الحساب.</Text>
                  ) : (
                    detail.auditLogs.map((log) => (
                      <View key={log.id} style={s.itemBox}>
                        <View style={styles.itemHeader}>
                          <Text style={s.toggleLabel}>{AUDIT_LABELS_LOCAL[log.action] ?? log.action}</Text>
                          <Text style={s.hint}>{formatDate(log.createdAt)}</Text>
                        </View>
                        <Text style={s.hint}>
                          المنفّذ: {log.actorUsername ? formatAdminHandle(log.actorUsername) : log.actorName ?? `#${log.actorUserId}`}
                        </Text>
                        {log.details ? <Text style={[s.hint, s.ltrInput]}>{log.details}</Text> : null}
                      </View>
                    ))
                  )}
                </View>
              ) : null}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

function SubTabPill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.subTab, active && styles.subTabActive]}
    >
      <Text style={[styles.subTabText, active && styles.subTabTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoLine}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    direction: "ltr",
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.72)",
  },
  sheet: {
    maxHeight: "90%",
    backgroundColor: APP_COLORS.deepGreen,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1.5,
    borderColor: APP_COLORS.gold,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
    gap: SPACING.xs,
    direction: "ltr",
  },
  header: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  headerCopy: {
    flex: 1,
    alignItems: "flex-end",
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 17,
    fontFamily: APP_FONTS.extraBold,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  subtitle: {
    color: APP_COLORS.mint,
    fontSize: 11.5,
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  errorBox: {
    backgroundColor: "rgba(211,47,47,0.2)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: APP_COLORS.dangerSoft,
    padding: 8,
  },
  errorText: {
    color: APP_COLORS.dangerSoft,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  noticeBox: {
    backgroundColor: "rgba(227,179,65,0.16)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    padding: 8,
  },
  noticeText: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  subTabs: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 6,
    marginVertical: 4,
  },
  subTab: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.18)",
    backgroundColor: APP_COLORS.ink,
  },
  subTabActive: {
    backgroundColor: APP_COLORS.gold,
    borderColor: APP_COLORS.gold,
  },
  subTabText: {
    color: APP_COLORS.mintPale,
    fontSize: 11.5,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  subTabTextActive: {
    color: APP_COLORS.night,
    fontWeight: "900",
  },
  loadingWrap: {
    paddingVertical: 40,
    alignItems: "center",
    gap: 10,
  },
  scrollBody: {
    paddingBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  infoLine: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(180,214,199,0.16)",
  },
  infoLabel: {
    color: APP_COLORS.mint,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  infoValue: {
    color: APP_COLORS.cream,
    fontSize: 12.5,
    fontFamily: APP_FONTS.regular,
    textAlign: "left",
    flexShrink: 1,
  },
  listGap: { gap: 6, marginTop: 6 },
  formGap: { gap: 8, marginBottom: 8 },
  chipsScroll: { flexDirection: arabicRow(), gap: 6, paddingVertical: 4 },
  itemHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  statusActive: {
    color: APP_COLORS.mintPale,
    fontSize: 11.5,
    fontFamily: APP_FONTS.bold,
  },
  statusMuted: {
    color: APP_COLORS.dangerSoft,
    fontSize: 11.5,
    fontFamily: APP_FONTS.bold,
  },
});
