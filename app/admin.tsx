import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link } from "expo-router";

import { getAppApi } from "@/lib/admin-client";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { DEFAULT_GAME_ADMIN_CONFIG, type GameAdminConfig } from "@/shared/game-admin-config";

const api = getAppApi();
type UserPage = Awaited<ReturnType<typeof api.admin.listUsers.query>>;
type AuditLogs = Awaited<ReturnType<typeof api.admin.listAuditLogs.query>>;
type AdminUser = UserPage["items"][number];
type AdminScreenState = "loading" | "ready" | "denied" | "error";

const STATUS_OPTIONS = [
  { value: "all" as const, label: "الكل" },
  { value: "active" as const, label: "نشط" },
  { value: "suspended" as const, label: "موقوف" },
];

export default function AdminDashboardScreen() {
  const [screenState, setScreenState] = useState<AdminScreenState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_OPTIONS)[number]["value"]>("all");
  const searchRef = useRef("");
  const statusFilterRef = useRef<(typeof STATUS_OPTIONS)[number]["value"]>("all");
  const [currentAdminId, setCurrentAdminId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [config, setConfig] = useState<GameAdminConfig>(DEFAULT_GAME_ADMIN_CONFIG);
  const [auditLogs, setAuditLogs] = useState<AuditLogs>([]);

  const loadUsers = useCallback(async (append = false) => {
    const page = await api.admin.listUsers.query({
      search: searchRef.current.trim() || undefined,
      status: statusFilterRef.current,
      cursor: append ? nextCursor ?? undefined : undefined,
      limit: 30,
    });
    setUsers((current) => append ? [...current, ...page.items] : page.items);
    setNextCursor(page.nextCursor);
  }, [nextCursor]);

  const refresh = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      const currentUser = await api.auth.me.query();
      if (!currentUser || currentUser.role !== "admin") {
        setCurrentAdminId(null);
        setScreenState("denied");
        return;
      }
      setCurrentAdminId(currentUser.id);
      const [page, savedConfig, logs] = await Promise.all([
        api.admin.listUsers.query({ status: statusFilterRef.current, search: searchRef.current.trim() || undefined, limit: 30 }),
        api.admin.getGameConfig.query(),
        api.admin.listAuditLogs.query({ limit: 40 }),
      ]);
      setUsers(page.items);
      setNextCursor(page.nextCursor);
      setConfig(savedConfig);
      setAuditLogs(logs);
      setScreenState("ready");
    } catch (cause) {
      setError(errorMessage(cause));
      setScreenState("error");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const runUserAction = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const updateFeature = (key: keyof GameAdminConfig["features"], value: boolean) => {
    setConfig((current) => ({ ...current, features: { ...current.features, [key]: value } }));
  };

  const saveConfig = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await api.admin.updateGameConfig.mutate(config);
      setConfig(saved);
      const logs = await api.admin.listAuditLogs.query({ limit: 40 });
      setAuditLogs(logs);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  if (Platform.OS !== "web") {
    return <SafeAreaView style={styles.safe}><Panel><Text style={styles.title}>لوحة الإدارة متاحة عبر الويب فقط</Text><Text style={styles.muted}>افتح نسخة الويب ثم انتقل إلى ‎/admin.</Text></Panel></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.topLine}>
          <View>
            <Text style={styles.eyebrow}>إدارة طرنيب</Text>
            <Text style={styles.title}>لوحة التحكم</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" onPress={() => void refresh()} disabled={busy} style={styles.outlineButton}>
            <Text style={styles.outlineButtonText}>تحديث</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.subtitle}>إدارة حسابات اللاعبين والسياسات الافتراضية للميزات والمباريات الجديدة.</Text>
        <View style={styles.navLine}><Link href="/(tabs)" style={styles.link}>العودة إلى اللعبة</Link><Text style={styles.muted}>التغييرات تسجل في سجل التدقيق.</Text></View>

        {screenState === "loading" && <Panel><ActivityIndicator color={APP_COLORS.gold} /><Text style={styles.muted}>جارٍ التحقق من صلاحيات المسؤول…</Text></Panel>}
        {screenState === "denied" && <Panel><Text style={styles.sectionTitle}>لا تملك صلاحية الوصول</Text><Text style={styles.muted}>هذه الصفحة محمية من الخادم وتتطلب حسابًا بدور مسؤول.</Text></Panel>}
        {screenState === "error" && <Panel><Text style={styles.sectionTitle}>تعذر تحميل اللوحة</Text><Text style={styles.error}>{error ?? "تحقق من الاتصال وقاعدة البيانات ثم أعد المحاولة."}</Text><ActionButton label="إعادة المحاولة" onPress={() => void refresh()} /></Panel>}

        {screenState === "ready" && <>
          {error && <Text accessibilityLiveRegion="polite" style={styles.errorBanner}>{error}</Text>}
          <View style={styles.grid}>
            <View style={styles.mainColumn}>
              <Panel>
                <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>المستخدمون</Text><Text style={styles.muted}>عرض محدود للبيانات؛ لا تظهر معرفات OAuth الداخلية.</Text></View><Text style={styles.count}>{users.length}</Text></View>
                <View style={styles.filters}>
                  <TextInput value={search} onChangeText={(value) => { searchRef.current = value; setSearch(value); }} onSubmitEditing={() => void refresh()} placeholder="ابحث بالاسم أو البريد" placeholderTextColor={APP_COLORS.mint} style={styles.search} accessibilityLabel="البحث عن مستخدم" />
                  <View style={styles.filterButtons}>{STATUS_OPTIONS.map((option) => <TouchableOpacity key={option.value} accessibilityRole="button" accessibilityState={{ selected: statusFilter === option.value }} onPress={() => { statusFilterRef.current = option.value; setStatusFilter(option.value); void refresh(); }} style={[styles.filterButton, statusFilter === option.value && styles.filterButtonActive]}><Text style={[styles.filterText, statusFilter === option.value && styles.filterTextActive]}>{option.label}</Text></TouchableOpacity>)}</View>
                </View>
                {busy && <ActivityIndicator color={APP_COLORS.gold} />}
                {users.length === 0 ? <Text style={styles.muted}>لا توجد حسابات مطابقة.</Text> : users.map((user) => <UserRow key={user.id} user={user} isSelf={user.id === currentAdminId} reason={reason} setReason={setReason} disabled={busy} onRoleChange={(role) => void runUserAction(() => api.admin.changeUserRole.mutate({ userId: user.id, role }))} onSuspend={(suspended) => void runUserAction(() => api.admin.setUserSuspended.mutate({ userId: user.id, suspended, reason }))} />)}
                {nextCursor !== null && <ActionButton label="تحميل المزيد" onPress={() => void loadUsers(true)} disabled={busy} secondary />}
              </Panel>
            </View>
            <View style={styles.sideColumn}>
              <Panel>
                <Text style={styles.sectionTitle}>إعدادات اللعبة العامة</Text>
                <Text style={styles.muted}>تُطبّق القيم الافتراضية عندما لا توجد تفضيلات محلية محفوظة. لا تغيّر الإعدادات المرئية المحفوظة للاعبين.</Text>
                <FeatureToggle label="إنشاء الغرف الشبكية" hint="إيقافه يمنع إنشاء أو حل رموز غرف LAN وRTC الجديدة." value={config.features.networkRoomsEnabled} onChange={(value) => updateFeature("networkRoomsEnabled", value)} />
                <FeatureToggle label="مزامنة الشريك المخصص" hint="يعطّل القراءة والكتابة السحابية؛ تبقى النسخ المحلية قابلة للاستخدام." value={config.features.customPartnerSyncEnabled} onChange={(value) => updateFeature("customPartnerSyncEnabled", value)} />
                <FeatureToggle label="تدريب الشريك المخصص" hint="إيقافه يوقف دفعات التدريب المحلية مع الاحتفاظ بنقطة الاستئناف." value={config.features.customPartnerTrainingEnabled} onChange={(value) => updateFeature("customPartnerTrainingEnabled", value)} />
                <Text style={styles.fieldLabel}>هدف المباراة الافتراضي</Text>
                <View style={styles.choiceRow}>{([31, 41, 61] as const).map((score) => <Choice key={score} label={`${score}`} selected={config.defaults.targetScore === score} onPress={() => setConfig((current) => ({ ...current, defaults: { ...current.defaults, targetScore: score } }))} />)}</View>
                <Text style={styles.fieldLabel}>مؤقت الدور الافتراضي</Text>
                <View style={styles.choiceRow}>{([0, 30, 45, 60] as const).map((seconds) => <Choice key={seconds} label={seconds === 0 ? "معطّل" : `${seconds}ث`} selected={config.defaults.turnTimerSeconds === seconds} onPress={() => setConfig((current) => ({ ...current, defaults: { ...current.defaults, turnTimerSeconds: seconds } }))} />)}</View>
                <ActionButton label={busy ? "جارٍ الحفظ…" : "حفظ إعدادات اللعبة"} onPress={() => void saveConfig()} disabled={busy} />
              </Panel>
              <Panel>
                <Text style={styles.sectionTitle}>سجل التدقيق</Text>
                <Text style={styles.muted}>آخر التغييرات الإدارية المحفوظة.</Text>
                {auditLogs.length === 0 ? <Text style={styles.muted}>لا توجد تغييرات بعد.</Text> : auditLogs.map((log) => <View key={log.id} style={styles.auditRow}><Text style={styles.auditAction}>{auditLabel(log.action)}</Text><Text style={styles.auditMeta}>#{log.actorUserId} → {log.targetUserId ? `#${log.targetUserId}` : "إعدادات اللعبة"}</Text><Text style={styles.auditMeta}>{formatDate(log.createdAt)}</Text></View>)}
              </Panel>
            </View>
          </View>
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}

function UserRow({ user, isSelf, reason, setReason, disabled, onRoleChange, onSuspend }: { user: AdminUser; isSelf: boolean; reason: string; setReason: (value: string) => void; disabled: boolean; onRoleChange: (role: "user" | "admin") => void; onSuspend: (suspended: boolean) => void }) {
  const ask = (message: string) => typeof window === "undefined" || window.confirm(message);
  return (
    <View style={styles.userRow}>
      <View style={styles.userInfo}>
        <Text style={styles.userName}>{user.name?.trim() || "لاعب بلا اسم"} <Text style={styles.userId}>#{user.id}</Text></Text>
        <Text style={styles.userMeta}>{user.email || "بلا بريد"} · {user.loginMethod || "غير محدد"}</Text>
        <Text style={styles.userMeta}>آخر دخول: {formatDate(user.lastSignedIn)} · أُنشئ: {formatDate(user.createdAt)}</Text>
        {user.status === "suspended" && <Text style={styles.suspensionText}>موقوف{user.suspensionReason ? ` · ${user.suspensionReason}` : ""}</Text>}
      </View>
      <View style={styles.userActions}>
        <Text style={[styles.rolePill, user.role === "admin" && styles.adminPill]}>{user.role === "admin" ? "مسؤول" : "لاعب"}</Text>
        {!isSelf && <TouchableOpacity disabled={disabled} onPress={() => {
          const role = user.role === "admin" ? "user" : "admin";
          if (ask(role === "admin" ? `ترقية ${user.name || `المستخدم #${user.id}`} إلى مسؤول؟ سيتمكن من إدارة المستخدمين والإعدادات.` : `خفض صلاحية ${user.name || `المستخدم #${user.id}`} إلى لاعب؟`)) onRoleChange(role);
        }} style={styles.smallButton}><Text style={styles.smallButtonText}>{user.role === "admin" ? "خفض" : "ترقية"}</Text></TouchableOpacity>}
        {!isSelf && <TouchableOpacity disabled={disabled} onPress={() => {
          const suspended = user.status !== "suspended";
          const message = suspended ? `إيقاف حساب ${user.name || `المستخدم #${user.id}`}؟ سيُمنع من استخدام واجهات الحساب المصادقة.` : `إعادة تفعيل حساب ${user.name || `المستخدم #${user.id}`}؟`;
          if (ask(message)) onSuspend(suspended);
        }} style={[styles.smallButton, user.status === "suspended" && styles.reactivateButton]}><Text style={styles.smallButtonText}>{user.status === "suspended" ? "تفعيل" : "إيقاف"}</Text></TouchableOpacity>}
      </View>
      {user.status !== "suspended" && <TextInput value={reason} onChangeText={setReason} placeholder="سبب الإيقاف (اختياري)" placeholderTextColor={APP_COLORS.mint} style={styles.reasonInput} maxLength={300} accessibilityLabel={`سبب إيقاف المستخدم ${user.id}`} />}
    </View>
  );
}

function FeatureToggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (value: boolean) => void }) {
  return <View style={styles.featureRow}><View style={styles.featureCopy}><Text style={styles.featureLabel}>{label}</Text><Text style={styles.featureHint}>{hint}</Text></View><Switch value={value} onValueChange={onChange} trackColor={{ false: "#35433f", true: "#698d65" }} thumbColor={value ? APP_COLORS.gold : APP_COLORS.cream} /></View>;
}

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.choice, selected && styles.choiceActive]}><Text style={[styles.choiceText, selected && styles.choiceTextActive]}>{label}</Text></TouchableOpacity>;
}

function ActionButton({ label, onPress, disabled = false, secondary = false }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={disabled} style={[styles.actionButton, secondary && styles.secondaryAction, disabled && styles.disabled]}><Text style={[styles.actionText, secondary && styles.secondaryActionText]}>{label}</Text></TouchableOpacity>;
}

function Panel({ children }: { children: React.ReactNode }) { return <View style={styles.panel}>{children}</View>; }

function formatDate(value: Date | string | number) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("ar");
}

function auditLabel(action: string) {
  return ({ "user.role_changed": "تغيير دور مستخدم", "user.suspended": "إيقاف مستخدم", "user.reactivated": "إعادة تفعيل مستخدم", "game.config_updated": "تحديث إعدادات اللعبة" } as Record<string, string>)[action] ?? action;
}

function errorMessage(error: unknown) {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  return "حدث خطأ غير متوقع. حاول مجددًا.";
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink },
  page: { width: "100%", maxWidth: 1500, alignSelf: "center", padding: 28, paddingBottom: 80, gap: 18 },
  topLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  eyebrow: { color: APP_COLORS.gold, fontFamily: APP_FONTS.bold, fontSize: 13, textAlign: "right" },
  title: { color: APP_COLORS.cream, fontFamily: APP_FONTS.bold, fontSize: 32, textAlign: "right", marginTop: 4 },
  subtitle: { color: APP_COLORS.mint, fontFamily: APP_FONTS.regular, fontSize: 15, textAlign: "right", lineHeight: 24 },
  navLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: APP_COLORS.pine, paddingBottom: 14 },
  link: { color: APP_COLORS.goldPale, textDecorationLine: "underline", fontFamily: APP_FONTS.bold },
  grid: { flexDirection: "row", alignItems: "flex-start", gap: 18, flexWrap: "wrap" },
  mainColumn: { flex: 1.5, minWidth: 360, gap: 18 },
  sideColumn: { flex: 1, minWidth: 320, gap: 18 },
  panel: { backgroundColor: "#132722", borderWidth: 1, borderColor: "#29453e", borderRadius: 18, padding: 20, gap: 14 },
  sectionHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { color: APP_COLORS.cream, fontFamily: APP_FONTS.bold, fontSize: 20, textAlign: "right" },
  muted: { color: APP_COLORS.mint, fontFamily: APP_FONTS.regular, fontSize: 12, lineHeight: 19, textAlign: "right" },
  count: { color: APP_COLORS.gold, fontFamily: APP_FONTS.bold, fontSize: 20 },
  filters: { gap: 10 },
  search: { color: APP_COLORS.cream, borderColor: "#46665c", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, textAlign: "right", writingDirection: "rtl" },
  filterButtons: { flexDirection: "row", gap: 8, justifyContent: "flex-start" },
  filterButton: { borderWidth: 1, borderColor: "#46665c", borderRadius: 20, paddingVertical: 6, paddingHorizontal: 14 },
  filterButtonActive: { borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.16)" },
  filterText: { color: APP_COLORS.mint, fontFamily: APP_FONTS.bold, fontSize: 12 },
  filterTextActive: { color: APP_COLORS.goldPale },
  userRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 10, paddingVertical: 14, borderTopWidth: 1, borderTopColor: "#29453e" },
  userInfo: { flex: 1, minWidth: 210, gap: 4 },
  userName: { color: APP_COLORS.cream, fontFamily: APP_FONTS.bold, fontSize: 15, textAlign: "right" },
  userId: { color: APP_COLORS.gold, fontSize: 12 },
  userMeta: { color: APP_COLORS.mint, fontSize: 11, textAlign: "right" },
  suspensionText: { color: "#ff9d89", fontSize: 11, textAlign: "right" },
  userActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  rolePill: { color: APP_COLORS.mint, borderWidth: 1, borderColor: "#49685e", borderRadius: 20, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 4, fontSize: 11 },
  adminPill: { color: APP_COLORS.goldPale, borderColor: "#927637" },
  smallButton: { borderWidth: 1, borderColor: "#668377", borderRadius: 9, paddingVertical: 6, paddingHorizontal: 10 },
  reactivateButton: { borderColor: "#7c9e74" },
  smallButtonText: { color: APP_COLORS.cream, fontSize: 11, fontFamily: APP_FONTS.bold },
  reasonInput: { width: "100%", color: APP_COLORS.cream, borderColor: "#38554d", borderWidth: 1, borderRadius: 8, padding: 8, textAlign: "right", fontSize: 11 },
  featureRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#29453e" },
  featureCopy: { flex: 1, gap: 3 },
  featureLabel: { color: APP_COLORS.cream, fontFamily: APP_FONTS.bold, fontSize: 13, textAlign: "right" },
  featureHint: { color: APP_COLORS.mint, fontSize: 10, lineHeight: 16, textAlign: "right" },
  fieldLabel: { color: APP_COLORS.cream, fontFamily: APP_FONTS.bold, fontSize: 13, textAlign: "right", marginTop: 2 },
  choiceRow: { flexDirection: "row", gap: 7, flexWrap: "wrap", justifyContent: "flex-start" },
  choice: { borderWidth: 1, borderColor: "#46665c", borderRadius: 9, paddingVertical: 8, paddingHorizontal: 12 },
  choiceActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.gold },
  choiceText: { color: APP_COLORS.cream, fontFamily: APP_FONTS.bold, fontSize: 12 },
  choiceTextActive: { color: APP_COLORS.ink },
  actionButton: { alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 18, marginTop: 6 },
  actionText: { color: APP_COLORS.ink, fontFamily: APP_FONTS.bold, fontSize: 13 },
  secondaryAction: { backgroundColor: "transparent", borderColor: "#46665c", borderWidth: 1 },
  secondaryActionText: { color: APP_COLORS.cream },
  disabled: { opacity: 0.55 },
  outlineButton: { borderWidth: 1, borderColor: APP_COLORS.gold, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9 },
  outlineButtonText: { color: APP_COLORS.goldPale, fontFamily: APP_FONTS.bold },
  auditRow: { borderTopWidth: 1, borderTopColor: "#29453e", paddingTop: 9, gap: 3 },
  auditAction: { color: APP_COLORS.cream, fontFamily: APP_FONTS.bold, fontSize: 12, textAlign: "right" },
  auditMeta: { color: APP_COLORS.mint, fontSize: 10, textAlign: "right" },
  error: { color: "#ff9d89", textAlign: "right", lineHeight: 22 },
  errorBanner: { color: "#ffb1a3", backgroundColor: "rgba(150,30,20,0.2)", borderRadius: 10, padding: 11, textAlign: "right" },
});
