import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";

import { RoyalSvgIcon } from "@/components/tarneeb/royal-icons";
import {
  formatAdminHandle,
  getAdminTabMeta,
  getAdminTabScopes,
  getVisibleAdminGroups,
  getVisibleAdminTabs,
  type AdminDataScope,
  type AdminTabId,
} from "@/components/admin/admin-format";
import {
  AdminCompactKpiStrip,
  AdminGlyph,
  AdminMiniMetricStrip,
  AdminSectionsModal,
  AdminStickySaveBar,
  AdminTabStrip,
  AdminTopBar,
} from "@/components/admin/admin-mobile-chrome";
import { UiBrandingTab } from "@/components/admin/tabs/UiBrandingTab";
import {
  SystemVersionHistoryTab,
  type ConfigHistoryEntry,
} from "@/components/admin/tabs/SystemVersionHistoryTab";
import {
  AudioMediaTab,
  type AdminMediaAssetItem,
} from "@/components/admin/tabs/AudioMediaTab";
import { ProgressionCosmeticsTab } from "@/components/admin/tabs/ProgressionCosmeticsTab";
import { ContentPersonasTab } from "@/components/admin/tabs/ContentPersonasTab";
import { PlayerDetailModal } from "@/components/admin/tabs/PlayerDetailModal";
import {
  AnalyticsDiagnosticsTab,
  type AdminAnalyticsData,
  type AdminDiagnosticsData,
} from "@/components/admin/tabs/AnalyticsDiagnosticsTab";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { getAppApi } from "@/lib/admin-client";
import { levelFromXp } from "@/lib/tarneeb/progression/xp";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import {
  ROLE_LABELS,
  isStaffRole,
  isSuperAdminRole,
  type UserRole,
} from "@/shared/admin-rbac";
import {
  DEFAULT_GAME_ADMIN_CONFIG,
  gameAdminConfigSchema,
  parseBlockedWordsDraft,
  parseDraftIntInRange,
  parseLinesDraft,
  resolveActiveXpMultiplier,
  type GameAdminConfig,
  type PublicMusicTrack,
} from "@/shared/game-admin-config";

const api = getAppApi();

type OverviewData = Awaited<ReturnType<typeof api.admin.overview.query>>;
type UserPage = Awaited<ReturnType<typeof api.admin.listUsers.query>>;
type AuditLogs = Awaited<ReturnType<typeof api.admin.listAuditLogs.query>>;
type SeasonList = Awaited<ReturnType<typeof api.admin.listLeaderboardSeasons.query>>;
type ActiveRoomsData = Awaited<ReturnType<typeof api.admin.listActiveRooms.query>>;
type ActiveRoomItem = ActiveRoomsData["rooms"][number];
type AdminUser = UserPage["items"][number];
type AdminScreenState = "loading" | "ready" | "denied" | "error";
type StatusFilter = "all" | "active" | "suspended";
type RoleFilter = "all" | "admin" | "moderator" | "user";
type BulkActionId = "suspend" | "unsuspend" | "mute_chat" | "unmute_chat" | "revoke_sessions" | "send_notice";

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

const AUDIT_LABELS: Record<string, string> = {
  "user.role_changed": "تغيير صلاحية",
  "user.suspended": "إيقاف حساب",
  "user.reactivated": "إعادة تفعيل حساب",
  "user.password_reset": "إعادة تعيين كلمة مرور",
  "user.deleted": "حذف حساب",
  "user.leaderboard_visibility_changed": "تغيير ظهور بالمتصدرين",
  "user.progression_adjusted": "تعديل تقدم لاعب",
  "user.profile_updated": "تحديث ملف لاعب",
  "user.notes_updated": "تحديث ملاحظات إدارية",
  "user.chat_muted": "كتم الدردشة",
  "user.chat_unmuted": "فك كتم الدردشة",
  "user.sessions_revoked": "إنهاء جلسات اللاعب",
  "user.reward_granted": "منح امتياز VIP/مكافأة",
  "user.reward_revoked": "إلغاء منحة",
  "user.inbox_sent": "إرسال رسالة/هدية",
  "user.gift_claimed": "استلام هدية",
  "leaderboard.season_started": "بدء موسم متصدرين جديد",
  "room.closed": "إغلاق غرفة نشطة",
  "game.config_updated": "تحديث إعدادات اللعبة",
  "game.config_rolled_back": "استعادة نسخة إعدادات",
  "music.created": "إضافة مقطوعة موسيقية",
  "music.updated": "تحديث مقطوعة موسيقية",
  "music.deleted": "حذف مقطوعة موسيقية",
  "media.uploaded": "رفع ملف وسائط",
  "media.deleted": "حذف ملف وسائط",
};

const XP_MULTIPLIERS: { value: GameAdminConfig["events"]["xpMultiplier"]; label: string }[] = [
  { value: 1, label: "×1 (بدون مضاعف)" },
  { value: 1.25, label: "×1.25" },
  { value: 1.5, label: "×1.5" },
  { value: 2, label: "×2" },
];

type ProgressionAdjustMode = "grant_xp" | "set_xp" | "reset";
const PROGRESSION_MODES: { value: ProgressionAdjustMode; label: string }[] = [
  { value: "grant_xp", label: "منح XP" },
  { value: "set_xp", label: "تعيين XP" },
  { value: "reset", label: "تصفير" },
];

const TARGET_SCORES: (31 | 41 | 61)[] = [31, 41, 61];
const TURN_TIMERS: (0 | 30 | 45 | 60)[] = [0, 30, 45, 60];
const AI_LEVELS: GameAdminConfig["defaults"]["aiLevel"][] = ["مبتدئ", "متوازن", "خبير"];
const AI_STYLES: GameAdminConfig["defaults"]["aiStyle"][] = ["حذر", "متوازن", "مبادر"];
const THEME_PACKS: { value: GameAdminConfig["defaults"]["themePack"]; label: string }[] = [
  { value: "classic", label: "كلاسيكي" },
  { value: "cafe", label: "مقهى" },
  { value: "midnight", label: "منتصف الليل" },
  { value: "majesty", label: "ملكي" },
];
const CARD_FACE_COLORS: { value: GameAdminConfig["defaults"]["cardFaceColor"]; label: string }[] = [
  { value: "ivory", label: "عاجي" },
  { value: "white", label: "أبيض" },
];
const ANIMATION_SPEEDS: GameAdminConfig["defaults"]["animationSpeed"][] = ["هادئة", "متوازنة", "سريعة"];
const MUSIC_TRACKS: { value: GameAdminConfig["defaults"]["musicTrack"]; label: string }[] = [
  { value: "cafe-nights", label: "ليالي المقهى" },
  { value: "tarab-evening", label: "أمسية طرب" },
  { value: "oud-taqasim", label: "تقاسيم عود" },
];
const MUSIC_PLACEMENTS: { value: GameAdminConfig["defaults"]["musicPlacement"]; label: string }[] = [
  { value: "always", label: "دائمًا" },
  { value: "homeOnly", label: "البداية فقط" },
  { value: "matchOnly", label: "أثناء اللعب فقط" },
];
const CHAT_DENSITIES: GameAdminConfig["defaults"]["chatDensity"][] = ["هادئ", "متوازن", "حيوي"];
const ANNOUNCEMENT_TONES: { value: GameAdminConfig["announcement"]["tone"]; label: string }[] = [
  { value: "gold", label: "ذهبي" },
  { value: "emerald", label: "زمردي" },
  { value: "warning", label: "تحذيري" },
];
const SOUND_PROFILES: GameAdminConfig["defaults"]["soundProfile"][] = ["هادئة", "متوازنة", "بارزة"];
const FONT_THEMES_OPTS: { value: GameAdminConfig["defaults"]["fontTheme"]; label: string }[] = [
  { value: "plex-cairo", label: "Plex + Cairo" },
  { value: "plex", label: "IBM Plex" },
  { value: "noto", label: "Noto Kufi" },
];
const CARD_SYMBOL_SIZES: { value: GameAdminConfig["defaults"]["cardPipSize"]; label: string }[] = [
  { value: "small", label: "صغير" },
  { value: "medium", label: "متوسط" },
  { value: "large", label: "كبير" },
];
const CARD_FAN_CURVES: { value: GameAdminConfig["defaults"]["cardFanCurve"]; label: string }[] = [
  { value: "gentle", label: "خفيف" },
  { value: "balanced", label: "متوازن" },
  { value: "deep", label: "عميق" },
];
const TABLE_TEXT_SIZES: { value: GameAdminConfig["defaults"]["tableTextSize"]; label: string }[] = [
  { value: "normal", label: "عادي" },
  { value: "large", label: "كبير" },
];
const OPPONENT_CARD_DENSITIES: { value: GameAdminConfig["defaults"]["opponentCardDensity"]; label: string }[] = [
  { value: "compact", label: "متقارب" },
  { value: "balanced", label: "متوازن" },
  { value: "spacious", label: "متباعد" },
];

function errorMessage(cause: unknown): string {
  if (cause && typeof cause === "object" && "message" in cause) {
    const msg = String((cause as { message?: unknown }).message ?? "").trim();
    if (msg.length > 0 && msg.length < 220) return msg;
  }
  return "تعذر الاتصال بالخادم الإداري، حاول مجددًا.";
}

function formatDate(value: Date | string | number | null | undefined): string {
  if (!value && value !== 0) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return date.toLocaleString("ar-EG", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

function generateTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let out = "Trn-";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function isFutureDate(value: Date | string | null | undefined): boolean {
  if (!value) return false;
  const d = value instanceof Date ? value : new Date(value);
  return !Number.isNaN(d.getTime()) && d.getTime() > Date.now();
}

export default function AdminDashboardScreen() {
  const contentScrollRef = useRef<ScrollView | null>(null);
  const [screenState, setScreenState] = useState<AdminScreenState>("loading");
  const [activeTab, setActiveTab] = useState<AdminTabId>("users");
  const activeTabRef = useRef<AdminTabId>("users");
  activeTabRef.current = activeTab;
  const bootstrappedRef = useRef(false);
  const loadedScopesRef = useRef<Set<AdminDataScope>>(new Set());
  const inFlightScopesRef = useRef<Set<AdminDataScope>>(new Set());
  const [tabLoading, setTabLoading] = useState(false);
  const [sectionsModalOpen, setSectionsModalOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [currentAdmin, setCurrentAdmin] = useState<{
    id: number;
    username: string | null;
    name: string | null;
    role: UserRole;
  } | null>(null);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [diagnostics, setDiagnostics] = useState<AdminDiagnosticsData | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const searchRef = useRef("");
  const statusRef = useRef<StatusFilter>("all");
  const roleRef = useRef<RoleFilter>("all");

  const [config, setConfig] = useState<GameAdminConfig>(DEFAULT_GAME_ADMIN_CONFIG);
  const [savedConfigSnapshot, setSavedConfigSnapshot] = useState<GameAdminConfig>(DEFAULT_GAME_ADMIN_CONFIG);
  const [configVersion, setConfigVersion] = useState(1);
  const [configUpdatedAt, setConfigUpdatedAt] = useState<Date | string | null>(null);
  const [configHistory, setConfigHistory] = useState<ConfigHistoryEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogs>([]);

  const [detailUserId, setDetailUserId] = useState<number | null>(null);
  const [roleTarget, setRoleTarget] = useState<AdminUser | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<AdminUser | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [suspendDurationHours, setSuspendDurationHours] = useState<number | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);

  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [bulkActionTarget, setBulkActionTarget] = useState<BulkActionId | null>(null);
  const [bulkReason, setBulkReason] = useState("");
  const [bulkTitle, setBulkTitle] = useState("");
  const [bulkBody, setBulkBody] = useState("");
  const [bulkDurationHours, setBulkDurationHours] = useState<number | null>(24);

  const [seasons, setSeasons] = useState<SeasonList>([]);
  const [seasonName, setSeasonName] = useState("");
  const [seasonConfirmOpen, setSeasonConfirmOpen] = useState(false);
  const [progressionTarget, setProgressionTarget] = useState<AdminUser | null>(null);
  const [progressionMode, setProgressionMode] = useState<ProgressionAdjustMode>("grant_xp");
  const [progressionAmount, setProgressionAmount] = useState("");
  const [progressionReason, setProgressionReason] = useState("");

  const [activeRooms, setActiveRooms] = useState<ActiveRoomsData | null>(null);
  const [closeRoomTarget, setCloseRoomTarget] = useState<ActiveRoomItem | null>(null);
  const [closeRoomReason, setCloseRoomReason] = useState("");
  const [blockedWordsDraft, setBlockedWordsDraft] = useState("");
  const [maxRoomsDraft, setMaxRoomsDraft] = useState(String(DEFAULT_GAME_ADMIN_CONFIG.limits.maxConcurrentRooms));
  const [shortCodeTtlDraft, setShortCodeTtlDraft] = useState(String(DEFAULT_GAME_ADMIN_CONFIG.limits.shortCodeTtlMinutes));
  const [chatMinIntervalDraft, setChatMinIntervalDraft] = useState(String(DEFAULT_GAME_ADMIN_CONFIG.moderation.friendChatMinIntervalMs));
  const [chatMaxWindowDraft, setChatMaxWindowDraft] = useState(String(DEFAULT_GAME_ADMIN_CONFIG.moderation.friendChatMaxPerWindow));
  const [bootTipsDraft, setBootTipsDraft] = useState(DEFAULT_GAME_ADMIN_CONFIG.ui.bootSplash.loadingTips.join("\n"));
  const [bootOverlayMsDraft, setBootOverlayMsDraft] = useState(String(DEFAULT_GAME_ADMIN_CONFIG.ui.bootSplash.inAppOverlayMinMs));
  const [musicTracks, setMusicTracks] = useState<PublicMusicTrack[]>([]);
  const [mediaAssets, setMediaAssets] = useState<AdminMediaAssetItem[]>([]);
  const [mediaTotalBytes, setMediaTotalBytes] = useState(0);

  const isSuperAdmin = isSuperAdminRole(currentAdmin?.role);

  const toggleSelectUser = (userId: number) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const handleExportCsv = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.admin.exportUsersCsv.query({
        search: searchRef.current.trim() || undefined,
        status: statusRef.current,
        role: roleRef.current,
      });
      if (Platform.OS === "web" && typeof document !== "undefined" && typeof Blob !== "undefined") {
        const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = res.filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({
          title: res.filename,
          message: res.csv,
        });
      }
      setNotice(`تم تصدير ${res.rowCount} حساب إلى ملف CSV.`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const loadUsers = useCallback(async (append = false, cursor?: number | null) => {
    const page = await api.admin.listUsers.query({
      search: searchRef.current.trim() || undefined,
      status: statusRef.current,
      role: roleRef.current,
      cursor: append ? cursor ?? undefined : undefined,
      limit: 25,
    });
    setUsers((current) => (append ? [...current, ...page.items] : page.items));
    setNextCursor(page.nextCursor);
  }, []);

  const applySavedConfig = useCallback((savedConfig: Awaited<ReturnType<typeof api.admin.getGameConfig.query>>) => {
    const { version: savedVersion, updatedAt: savedUpdatedAt, ...savedConfigFields } = savedConfig;
    setConfig(savedConfigFields);
    setSavedConfigSnapshot(savedConfigFields);
    setBlockedWordsDraft(savedConfigFields.moderation.blockedWords.join("\n"));
    setMaxRoomsDraft(String(savedConfigFields.limits.maxConcurrentRooms));
    setShortCodeTtlDraft(String(savedConfigFields.limits.shortCodeTtlMinutes));
    setChatMinIntervalDraft(String(savedConfigFields.moderation.friendChatMinIntervalMs));
    setChatMaxWindowDraft(String(savedConfigFields.moderation.friendChatMaxPerWindow));
    setBootTipsDraft(savedConfigFields.ui.bootSplash.loadingTips.join("\n"));
    setBootOverlayMsDraft(String(savedConfigFields.ui.bootSplash.inAppOverlayMinMs));
    setConfigVersion(savedVersion);
    setConfigUpdatedAt(savedUpdatedAt ?? null);
  }, []);

  const loadScopes = useCallback(
    async (
      requestedScopes: readonly AdminDataScope[],
      options?: { force?: boolean; showInlineLoader?: boolean },
    ) => {
      const unique = Array.from(new Set(requestedScopes));
      const toFetch = unique.filter((scope) => {
        if (inFlightScopesRef.current.has(scope)) return false;
        if (options?.force) return true;
        return !loadedScopesRef.current.has(scope);
      });
      if (toFetch.length === 0) return;

      for (const scope of toFetch) inFlightScopesRef.current.add(scope);
      const useInlineLoader = Boolean(options?.showInlineLoader);
      if (useInlineLoader) {
        setTabLoading(true);
      } else {
        setBusy(true);
      }
      setError(null);

      try {
        const tasks: Promise<void>[] = [];
        for (const scope of toFetch) {
          if (scope === "users") {
            tasks.push(
              Promise.all([
                api.admin.overview.query(),
                api.admin.listUsers.query({
                  search: searchRef.current.trim() || undefined,
                  status: statusRef.current,
                  role: roleRef.current,
                  limit: 25,
                }),
              ]).then(([ov, page]) => {
                setOverview(ov);
                setUsers(page.items);
                setNextCursor(page.nextCursor);
                loadedScopesRef.current.add("users");
              }),
            );
          } else if (scope === "analytics") {
            tasks.push(
              Promise.all([
                api.admin.getAnalytics.query().catch(() => null),
                api.admin.getDiagnosticsSummary.query().catch(() => null),
              ]).then(([analyticsData, diagnosticsData]) => {
                setAnalytics(analyticsData);
                setDiagnostics(diagnosticsData);
                loadedScopesRef.current.add("analytics");
              }),
            );
          } else if (scope === "config") {
            tasks.push(
              api.admin.getGameConfig.query().then((savedConfig) => {
                applySavedConfig(savedConfig);
                loadedScopesRef.current.add("config");
              }),
            );
          } else if (scope === "seasons") {
            tasks.push(
              api.admin.listLeaderboardSeasons.query({ limit: 20 }).then((seasonList) => {
                setSeasons(seasonList);
                loadedScopesRef.current.add("seasons");
              }),
            );
          } else if (scope === "rooms") {
            tasks.push(
              api.admin.listActiveRooms.query().then((roomsData) => {
                setActiveRooms(roomsData);
                loadedScopesRef.current.add("rooms");
              }),
            );
          } else if (scope === "history") {
            tasks.push(
              api.admin.listConfigHistory.query({ limit: 25 }).then((historyData) => {
                setConfigHistory(historyData);
                loadedScopesRef.current.add("history");
              }),
            );
          } else if (scope === "music") {
            tasks.push(
              api.admin.listMusicTracks.query().then((tracksData) => {
                setMusicTracks(tracksData);
                loadedScopesRef.current.add("music");
              }),
            );
          } else if (scope === "media") {
            tasks.push(
              api.admin.listMediaAssets.query().then((mediaData) => {
                setMediaAssets(mediaData.items);
                setMediaTotalBytes(mediaData.totalBytes);
                loadedScopesRef.current.add("media");
              }),
            );
          } else if (scope === "audit") {
            tasks.push(
              api.admin.listAuditLogs.query({ limit: 50 }).then((logs) => {
                setAuditLogs(logs);
                loadedScopesRef.current.add("audit");
              }),
            );
          }
        }
        await Promise.all(tasks);
      } catch (cause) {
        setError(errorMessage(cause));
      } finally {
        for (const scope of toFetch) inFlightScopesRef.current.delete(scope);
        if (useInlineLoader) {
          if (inFlightScopesRef.current.size === 0) setTabLoading(false);
        } else {
          setBusy(false);
        }
      }
    },
    [applySavedConfig],
  );

  const bootstrapAdmin = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      const [currentUser, ov, page] = await Promise.all([
        api.auth.me.query(),
        api.admin.overview.query().catch(() => null),
        api.admin.listUsers
          .query({
            search: searchRef.current.trim() || undefined,
            status: statusRef.current,
            role: roleRef.current,
            limit: 25,
          })
          .catch(() => null),
      ]);
      if (!currentUser || !isStaffRole(currentUser.role)) {
        setCurrentAdmin(null);
        setScreenState("denied");
        return;
      }
      setCurrentAdmin({
        id: currentUser.id,
        username: currentUser.username ?? null,
        name: currentUser.name ?? null,
        role: currentUser.role,
      });

      const [finalOv, finalPage] =
        ov && page
          ? [ov, page]
          : await Promise.all([
              api.admin.overview.query(),
              api.admin.listUsers.query({
                search: searchRef.current.trim() || undefined,
                status: statusRef.current,
                role: roleRef.current,
                limit: 25,
              }),
            ]);

      setOverview(finalOv);
      setUsers(finalPage.items);
      setNextCursor(finalPage.nextCursor);
      loadedScopesRef.current.add("users");
      bootstrappedRef.current = true;
      setScreenState("ready");

      if (activeTabRef.current !== "users") {
        void loadScopes(getAdminTabScopes(activeTabRef.current), { showInlineLoader: true });
      }
    } catch (cause) {
      setError(errorMessage(cause));
      setScreenState("error");
    } finally {
      setBusy(false);
    }
  }, [loadScopes]);

  const refreshActiveTab = useCallback(async () => {
    if (!bootstrappedRef.current) {
      await bootstrapAdmin();
      return;
    }
    await loadScopes(getAdminTabScopes(activeTabRef.current), { force: true });
  }, [bootstrapAdmin, loadScopes]);

  useFocusEffect(
    useCallback(() => {
      void (bootstrappedRef.current ? refreshActiveTab() : bootstrapAdmin());
    }, [bootstrapAdmin, refreshActiveTab]),
  );

  const runAction = async (
    successText: string,
    action: () => Promise<unknown>,
    opts?: { reload?: readonly AdminDataScope[]; invalidate?: readonly AdminDataScope[] },
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(successText);
      const reloadScopes = opts?.reload ?? getAdminTabScopes(activeTabRef.current);
      const invalidateScopes = opts?.invalidate ?? ["audit"];
      for (const scope of invalidateScopes) {
        if (!reloadScopes.includes(scope)) {
          loadedScopesRef.current.delete(scope);
        }
      }
      await loadScopes(reloadScopes, { force: true });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const applySearchAndFilters = async (
    nextSearch: string,
    nextStatus: StatusFilter,
    nextRole: RoleFilter,
  ) => {
    searchRef.current = nextSearch;
    statusRef.current = nextStatus;
    roleRef.current = nextRole;
    setBusy(true);
    setError(null);
    try {
      await loadUsers(false, null);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const updateFeature = (key: keyof GameAdminConfig["features"], value: boolean) => {
    setConfig((current) => ({ ...current, features: { ...current.features, [key]: value } }));
  };

  const updateMaintenance = <K extends keyof GameAdminConfig["maintenance"]>(
    key: K,
    value: GameAdminConfig["maintenance"][K],
  ) => {
    setConfig((current) => ({ ...current, maintenance: { ...current.maintenance, [key]: value } }));
  };

  const updateAnnouncement = <K extends keyof GameAdminConfig["announcement"]>(
    key: K,
    value: GameAdminConfig["announcement"][K],
  ) => {
    setConfig((current) => ({ ...current, announcement: { ...current.announcement, [key]: value } }));
  };

  const updateEvents = <K extends keyof GameAdminConfig["events"]>(
    key: K,
    value: GameAdminConfig["events"][K],
  ) => {
    setConfig((current) => ({ ...current, events: { ...current.events, [key]: value } }));
  };

  /** يضبط فعالية 24 ساعة من الآن، أو حتى نهاية الأسبوع الحالي. */
  const applyEventQuickRange = (kind: "day" | "weekend") => {
    const start = new Date();
    const end = new Date(start.getTime());
    if (kind === "day") {
      end.setTime(start.getTime() + 24 * 60 * 60 * 1000);
    } else {
      end.setDate(start.getDate() + ((7 - start.getDay()) % 7));
      end.setHours(23, 59, 59, 0);
    }
    setConfig((current) => ({
      ...current,
      events: { ...current.events, startsAt: start.toISOString(), endsAt: end.toISOString() },
    }));
  };

  const updateDefault = <K extends keyof GameAdminConfig["defaults"]>(
    key: K,
    value: GameAdminConfig["defaults"][K],
  ) => {
    setConfig((current) => ({ ...current, defaults: { ...current.defaults, [key]: value } }));
  };

  const regenerateAnnouncementId = () => {
    updateAnnouncement("id", `ann-${Date.now().toString(36)}`);
  };

  const saveConfig = async () => {
    const maxConcurrentRooms = parseDraftIntInRange(maxRoomsDraft, 1, 1000);
    if (maxConcurrentRooms === null) {
      setError("الحد الأقصى للغرف النشطة يجب أن يكون رقمًا صحيحًا بين 1 و1000.");
      return;
    }
    const shortCodeTtlMinutes = parseDraftIntInRange(shortCodeTtlDraft, 5, 180);
    if (shortCodeTtlMinutes === null) {
      setError("عمر رمز الدعوة القصير يجب أن يكون رقمًا صحيحًا بين 5 و180 دقيقة.");
      return;
    }
    const friendChatMinIntervalMs = parseDraftIntInRange(chatMinIntervalDraft, 500, 15_000);
    if (friendChatMinIntervalMs === null) {
      setError("أدنى فاصل بين رسالتين يجب أن يكون رقمًا صحيحًا بين 500 و15000 مللي ثانية.");
      return;
    }
    const friendChatMaxPerWindow = parseDraftIntInRange(chatMaxWindowDraft, 1, 20);
    if (friendChatMaxPerWindow === null) {
      setError("أقصى رسائل في النافذة يجب أن يكون رقمًا صحيحًا بين 1 و20.");
      return;
    }
    const inAppOverlayMinMs = parseDraftIntInRange(bootOverlayMsDraft, 0, 2500);
    if (inAppOverlayMinMs === null) {
      setError("مدة طبقة التحميل داخل التطبيق يجب أن تكون رقمًا صحيحًا بين 0 و2500 مللي ثانية.");
      return;
    }
    const blockedWords = parseBlockedWordsDraft(blockedWordsDraft);
    const loadingTips = parseLinesDraft(bootTipsDraft, 20, 140);
    const nextConfig: GameAdminConfig = {
      ...config,
      limits: {
        maxConcurrentRooms,
        shortCodeTtlMinutes,
      },
      moderation: {
        blockedWords,
        friendChatMinIntervalMs,
        friendChatMaxPerWindow,
      },
      ui: {
        ...config.ui,
        bootSplash: {
          ...config.ui.bootSplash,
          loadingTips,
          inAppOverlayMinMs,
        },
      },
    };
    const parsed = gameAdminConfigSchema.safeParse(nextConfig);
    if (!parsed.success) {
      setError("صيغة بعض حقول الإعدادات غير صالحة — تحقق من التواريخ (ISO)، الروابط (https://)، أرقام الإصدار (X.Y.Z)، أو لون Hex (#RRGGBB).");
      return;
    }
    setConfig(parsed.data);
    await runAction(
      "تم حفظ إعدادات اللعبة العامة بنجاح.",
      () => api.admin.updateGameConfig.mutate(parsed.data),
      { reload: ["config", "history"], invalidate: ["audit"] },
    );
  };

  const handleRollbackConfig = async (historyId: number, reason: string) => {
    await runAction(
      "تمت استعادة النسخة السابقة وحفظ نسخة احتياطية قبل الاسترجاع.",
      () => api.admin.rollbackConfig.mutate({ historyId, reason }),
      { reload: ["config", "history"], invalidate: ["audit"] },
    );
  };

  const discardUnsavedChanges = () => {
    setConfig(savedConfigSnapshot);
    setBlockedWordsDraft(savedConfigSnapshot.moderation.blockedWords.join("\n"));
    setMaxRoomsDraft(String(savedConfigSnapshot.limits.maxConcurrentRooms));
    setShortCodeTtlDraft(String(savedConfigSnapshot.limits.shortCodeTtlMinutes));
    setChatMinIntervalDraft(String(savedConfigSnapshot.moderation.friendChatMinIntervalMs));
    setChatMaxWindowDraft(String(savedConfigSnapshot.moderation.friendChatMaxPerWindow));
    setBootTipsDraft(savedConfigSnapshot.ui.bootSplash.loadingTips.join("\n"));
    setBootOverlayMsDraft(String(savedConfigSnapshot.ui.bootSplash.inAppOverlayMinMs));
    setError(null);
    setNotice("تم التراجع عن التعديلات غير المحفوظة.");
  };

  const isConfigDirty =
    JSON.stringify(config) !== JSON.stringify(savedConfigSnapshot) ||
    blockedWordsDraft !== savedConfigSnapshot.moderation.blockedWords.join("\n") ||
    maxRoomsDraft !== String(savedConfigSnapshot.limits.maxConcurrentRooms) ||
    shortCodeTtlDraft !== String(savedConfigSnapshot.limits.shortCodeTtlMinutes) ||
    chatMinIntervalDraft !== String(savedConfigSnapshot.moderation.friendChatMinIntervalMs) ||
    chatMaxWindowDraft !== String(savedConfigSnapshot.moderation.friendChatMaxPerWindow) ||
    bootTipsDraft !== savedConfigSnapshot.ui.bootSplash.loadingTips.join("\n") ||
    bootOverlayMsDraft !== String(savedConfigSnapshot.ui.bootSplash.inAppOverlayMinMs);

  const goHome = () => {
    router.replace("/");
  };

  const handleSelectTab = (nextTab: AdminTabId) => {
    activeTabRef.current = nextTab;
    setActiveTab(nextTab);
    setSectionsModalOpen(false);
    contentScrollRef.current?.scrollTo({ y: 0, animated: true });
    void loadScopes(getAdminTabScopes(nextTab), { force: false, showInlineLoader: true });
  };

  const visibleTabs = getVisibleAdminTabs(isSuperAdmin);
  const visibleGroups = getVisibleAdminGroups(isSuperAdmin);
  const activeTabMeta = getAdminTabMeta(activeTab);
  const activeFilterCount =
    (statusFilter !== "all" ? 1 : 0) + (roleFilter !== "all" ? 1 : 0);
  const activeStatusLabel =
    STATUS_OPTIONS.find((opt) => opt.value === statusFilter)?.label ?? "";
  const activeRoleLabel =
    ROLE_OPTIONS.find((opt) => opt.value === roleFilter)?.label ?? "";
  const adminHandleText = currentAdmin?.username
    ? formatAdminHandle(currentAdmin.username)
    : currentAdmin?.name ?? "المدير";

  const eventPreview = resolveActiveXpMultiplier(config.events);
  const currentSeason = seasons.find((season) => !season.endedAt);

  if (screenState === "loading") {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
        <View style={styles.centerCardWrap}>
          <ActivityIndicator color={APP_COLORS.gold} size="large" />
          <Text style={styles.loadingText}>جارٍ التحقق من صلاحيات الإدارة…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (screenState === "denied") {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
        <View style={styles.centerCardWrap}>
          <View style={styles.guardCard}>
            <View style={styles.guardIconWrap}>
              <RoyalSvgIcon name="lock" size={26} color={APP_COLORS.goldPale} />
            </View>
            <Text style={styles.guardTitle}>صلاحية المشرفين فقط</Text>
            <Text style={styles.guardBody}>
              هذه اللوحة مخصصة لإدارة لعبة طرنيب وحسابات المشتركين. سجّل الدخول بحساب مشرف للمتابعة.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="العودة إلى اللعبة"
              onPress={goHome}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>العودة إلى اللعبة</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (screenState === "error") {
    return (
      <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
        <View style={styles.centerCardWrap}>
          <View style={styles.guardCard}>
            <Text style={styles.guardTitle}>تعذر تحميل لوحة الإدارة</Text>
            <Text style={styles.guardBody}>{error ?? "تحقق من الاتصال بالخادم ثم أعد المحاولة."}</Text>
            <View style={styles.guardButtons}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="إعادة المحاولة"
                onPress={() => void bootstrapAdmin()}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>إعادة المحاولة</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="العودة إلى اللعبة"
                onPress={goHome}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>العودة إلى اللعبة</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
      <AdminTopBar
        roleLabel={currentAdmin ? ROLE_LABELS[currentAdmin.role] : "مشرف"}
        adminHandle={adminHandleText}
        activeTabLabel={activeTabMeta.label}
        busy={busy || tabLoading}
        isConfigDirty={isSuperAdmin && isConfigDirty}
        onOpenSections={() => setSectionsModalOpen(true)}
        onRefresh={() => void refreshActiveTab()}
        onGoHome={goHome}
      />

      <AdminTabStrip
        tabs={visibleTabs}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
      />

      <ScrollView
        ref={contentScrollRef}
        contentContainerStyle={[
          styles.scrollContent,
          isSuperAdmin && isConfigDirty && styles.scrollContentWithSaveBar,
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {error ? (
          <View style={styles.errorBanner}>
            <Text style={[styles.errorBannerText, styles.bannerTextFlex]}>{error}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="إخفاء رسالة الخطأ"
              hitSlop={TOUCH_SLOP}
              onPress={() => setError(null)}
              style={styles.bannerCloseBtn}
            >
              <AdminGlyph name="close" size={14} color={APP_COLORS.dangerSoft} />
            </TouchableOpacity>
          </View>
        ) : null}
        {notice ? (
          <View style={styles.noticeBanner}>
            <Text style={[styles.noticeBannerText, styles.bannerTextFlex]}>{notice}</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="إخفاء التنبيه"
              hitSlop={TOUCH_SLOP}
              onPress={() => setNotice(null)}
              style={styles.bannerCloseBtn}
            >
              <AdminGlyph name="close" size={14} color={APP_COLORS.goldPale} />
            </TouchableOpacity>
          </View>
        ) : null}

        {tabLoading ? (
          <View style={styles.tabLoadingBanner}>
            <ActivityIndicator size="small" color={APP_COLORS.gold} />
            <Text style={styles.tabLoadingText}>جارٍ تحميل بيانات القسم…</Text>
          </View>
        ) : null}

        {overview && activeTab === "users" ? (
          <AdminCompactKpiStrip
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

        {activeTab === "users" ? (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionTitleGroup}>
                <Text style={styles.sectionTitle}>إدارة حسابات المشتركين</Text>
                <View style={styles.countPill}>
                  <Text style={styles.countPillText}>{users.length}</Text>
                </View>
              </View>
              {isSuperAdmin ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="تصدير CSV"
                  disabled={busy}
                  onPress={() => void handleExportCsv()}
                  style={styles.secondaryBtnCompact}
                >
                  <Text style={styles.secondaryBtnText}>تصدير CSV</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={styles.searchRow}>
              <TextInput
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={() => void applySearchAndFilters(search, statusFilter, roleFilter)}
                placeholder="ابحث بالاسم أو @username أو البريد"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={styles.searchInput}
                returnKeyType="search"
              />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="تنفيذ البحث"
                disabled={busy}
                onPress={() => void applySearchAndFilters(search, statusFilter, roleFilter)}
                style={styles.primaryBtnCompact}
              >
                <Text style={styles.primaryBtnText}>بحث</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="تصفية الحسابات"
                accessibilityState={{ expanded: filtersOpen }}
                hitSlop={TOUCH_SLOP}
                onPress={() => setFiltersOpen((prev) => !prev)}
                style={[
                  styles.filterToggleBtn,
                  (filtersOpen || activeFilterCount > 0) && styles.filterToggleBtnActive,
                ]}
              >
                <AdminGlyph
                  name="filter"
                  size={14}
                  color={filtersOpen || activeFilterCount > 0 ? APP_COLORS.night : APP_COLORS.goldPale}
                />
                <Text
                  style={[
                    styles.filterToggleText,
                    (filtersOpen || activeFilterCount > 0) && styles.filterToggleTextActive,
                  ]}
                >
                  {activeFilterCount > 0 ? `تصفية (${activeFilterCount})` : "تصفية"}
                </Text>
              </TouchableOpacity>
            </View>

            {filtersOpen ? (
              <View style={styles.filterPanel}>
                <View style={styles.filterGroup}>
                  <Text style={styles.filterLabel}>الحالة:</Text>
                  <View style={styles.filterRow}>
                    {STATUS_OPTIONS.map((opt) => (
                      <FilterChip
                        key={opt.value}
                        label={opt.label}
                        active={statusFilter === opt.value}
                        onPress={() => {
                          setStatusFilter(opt.value);
                          void applySearchAndFilters(search, opt.value, roleFilter);
                        }}
                      />
                    ))}
                  </View>
                </View>

                <View style={styles.filterGroup}>
                  <Text style={styles.filterLabel}>الصلاحية:</Text>
                  <View style={styles.filterRow}>
                    {ROLE_OPTIONS.map((opt) => (
                      <FilterChip
                        key={opt.value}
                        label={opt.label}
                        active={roleFilter === opt.value}
                        onPress={() => {
                          setRoleFilter(opt.value);
                          void applySearchAndFilters(search, statusFilter, opt.value);
                        }}
                      />
                    ))}
                  </View>
                </View>

                {activeFilterCount > 0 ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => {
                      setStatusFilter("all");
                      setRoleFilter("all");
                      void applySearchAndFilters(search, "all", "all");
                    }}
                    style={styles.resetFilterBtn}
                  >
                    <Text style={styles.resetFilterBtnText}>إعادة ضبط التصفية</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : activeFilterCount > 0 ? (
              <View style={styles.activeFilterSummary}>
                <Text style={styles.activeFilterSummaryText} numberOfLines={1}>
                  {`المُصفّى: ${[
                    statusFilter !== "all" ? activeStatusLabel : null,
                    roleFilter !== "all" ? activeRoleLabel : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}`}
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    setStatusFilter("all");
                    setRoleFilter("all");
                    void applySearchAndFilters(search, "all", "all");
                  }}
                  style={styles.clearFilterPill}
                >
                  <Text style={styles.clearFilterPillText}>مسح</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {isSuperAdmin && selectedUserIds.length > 0 ? (
              <View style={styles.bulkBar}>
                <Text style={styles.saveBarText}>محدد: {selectedUserIds.length} حساب</Text>
                <View style={styles.filterRow}>
                  {BULK_ACTIONS.map((ba) => (
                    <TouchableOpacity
                      key={ba.value}
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => {
                        setBulkReason("");
                        setBulkTitle("");
                        setBulkBody("");
                        setBulkDurationHours(24);
                        setBulkActionTarget(ba.value);
                      }}
                      style={styles.actionBtn}
                    >
                      <Text style={styles.actionBtnText}>{ba.label}</Text>
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => setSelectedUserIds([])}
                    style={styles.secondaryBtnCompact}
                  >
                    <Text style={styles.secondaryBtnText}>إلغاء التحديد</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {users.length === 0 ? (
              <Text style={styles.emptyText}>لا توجد حسابات مطابقة للبحث الحالي.</Text>
            ) : (
              <View style={styles.userList}>
                {users.map((user) => {
                  const isSelf = currentAdmin?.id === user.id;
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
                    <View
                      key={user.id}
                      style={[
                        styles.userCard,
                        isSuspended && styles.userCardSuspended,
                        isSelected && styles.userCardSelected,
                      ]}
                    >
                      <View style={styles.userHeaderRow}>
                        {isSuperAdmin ? (
                          <TouchableOpacity
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: isSelected }}
                            accessibilityLabel={`تحديد ${user.name}`}
                            onPress={() => toggleSelectUser(user.id)}
                            style={[styles.selectBox, isSelected && styles.selectBoxActive]}
                          >
                            <Text style={styles.selectBoxText}>{isSelected ? "✓" : ""}</Text>
                          </TouchableOpacity>
                        ) : null}
                        <View style={styles.userIdentity}>
                          <Text style={styles.userName} numberOfLines={1}>{user.name}</Text>
                          {user.username ? (
                            <Text style={styles.userHandle} numberOfLines={1}>
                              {formatAdminHandle(user.username)}
                            </Text>
                          ) : null}
                        </View>
                        <View style={styles.badgeRow}>
                          <View
                            style={[
                              styles.badge,
                              user.role === "admin" || user.role === "moderator"
                                ? styles.badgeGold
                                : styles.badgeNeutral,
                            ]}
                          >
                            <Text
                              style={[
                                styles.badgeText,
                                (user.role === "admin" || user.role === "moderator") && styles.badgeTextGold,
                              ]}
                            >
                              {ROLE_LABELS[user.role as UserRole] ?? user.role}
                            </Text>
                          </View>
                          <View style={[styles.badge, isSuspended ? styles.badgeDanger : styles.badgeActive]}>
                            <Text style={[styles.badgeText, isSuspended && styles.badgeTextDanger]}>
                              {isSuspended ? "موقوف" : "نشط"}
                            </Text>
                          </View>
                        </View>
                      </View>

                      {hasExtraBadges ? (
                        <View style={styles.extraBadgeRow}>
                          {isChatMuted ? (
                            <View style={[styles.badge, styles.badgeDanger]}>
                              <Text style={[styles.badgeText, styles.badgeTextDanger]}>مكتوم دردشة</Text>
                            </View>
                          ) : null}
                          {activeGrantsCount > 0 ? (
                            <View style={[styles.badge, styles.badgeGold]}>
                              <Text style={[styles.badgeText, styles.badgeTextGold]}>VIP · {activeGrantsCount}</Text>
                            </View>
                          ) : null}
                          {user.leaderboardHidden === 1 ? (
                            <View style={[styles.badge, styles.badgeGold]}>
                              <Text style={[styles.badgeText, styles.badgeTextGold]}>مخفي من الترتيب</Text>
                            </View>
                          ) : null}
                        </View>
                      ) : null}

                      <View style={styles.userMetaWrap}>
                        {user.email ? <Text style={styles.userMeta} numberOfLines={1}>{user.email}</Text> : null}
                        {user.phone ? <Text style={styles.userMeta} numberOfLines={1}>{user.phone}</Text> : null}
                        <Text style={styles.userMeta}>آخر دخول: {formatDate(user.lastSignedIn)}</Text>
                      </View>

                      <View style={styles.userStatsRow}>
                        <MiniStat label="المستوى" value={`${levelInfo.level}`} />
                        <MiniStat label="XP" value={`${user.totalXp}`} />
                        <MiniStat label="النجوم" value={`${user.totalStars}`} />
                        <MiniStat label="الألغاز" value={`${user.solvedPuzzles}`} />
                        <MiniStat label="الجولات" value={`${user.totalRounds}`} />
                      </View>

                      {isSuspended && (user.suspensionReason || suspendedUntil) ? (
                        <Text style={styles.suspensionReasonText}>
                          {user.suspensionReason ? `سبب الإيقاف: ${user.suspensionReason}` : "حساب موقوف"}
                          {suspendedUntil ? ` · ينتهي: ${formatDate(suspendedUntil)}` : " · دائم"}
                        </Text>
                      ) : null}

                      <View style={styles.userActionRow}>
                        <TouchableOpacity
                          accessibilityRole="button"
                          onPress={() => setDetailUserId(user.id)}
                          style={[styles.actionBtn, styles.actionBtnPrimary]}
                        >
                          <Text style={[styles.actionBtnText, styles.actionBtnTextPrimary]}>ملف اللاعب</Text>
                        </TouchableOpacity>

                        {isSuperAdmin ? (
                          <TouchableOpacity
                            accessibilityRole="button"
                            disabled={busy || isSelf || (user.isProtectedOwner && user.role === "admin")}
                            onPress={() => setRoleTarget(user)}
                            style={[
                              styles.actionBtn,
                              (isSelf || (user.isProtectedOwner && user.role === "admin")) && styles.actionBtnDisabled,
                            ]}
                          >
                            <Text style={styles.actionBtnText}>تغيير الصلاحية</Text>
                          </TouchableOpacity>
                        ) : null}

                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={busy || isSelf || modBlockedOnStaff || (user.isProtectedOwner && !isSuspended)}
                          onPress={() => {
                            if (isSuspended) {
                              void runAction(
                                "تمت إعادة تفعيل الحساب.",
                                () => api.admin.setUserSuspended.mutate({ userId: user.id, suspended: false }),
                                { reload: ["users"], invalidate: ["audit", "analytics"] },
                              );
                            } else {
                              setSuspendReason("");
                              setSuspendDurationHours(null);
                              setSuspendTarget(user);
                            }
                          }}
                          style={[
                            styles.actionBtn,
                            isSuspended ? styles.actionBtnSuccess : styles.actionBtnWarn,
                            (isSelf || modBlockedOnStaff || (user.isProtectedOwner && !isSuspended)) && styles.actionBtnDisabled,
                          ]}
                        >
                          <Text style={[styles.actionBtnText, isSuspended && styles.actionBtnTextSuccess]}>
                            {isSuspended ? "إعادة تفعيل" : "إيقاف"}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          accessibilityRole="button"
                          disabled={busy}
                          onPress={() => {
                            const hidden = user.leaderboardHidden !== 1;
                            void runAction(
                              hidden ? "تم إخفاء الحساب من لوحة المتصدرين." : "تمت إعادة إظهار الحساب في لوحة المتصدرين.",
                              () => api.admin.setUserLeaderboardHidden.mutate({ userId: user.id, hidden }),
                              { reload: ["users"], invalidate: ["audit", "analytics"] },
                            );
                          }}
                          style={styles.actionBtn}
                        >
                          <Text style={styles.actionBtnText}>
                            {user.leaderboardHidden === 1 ? "إظهار بالمتصدرين" : "إخفاء من الترتيب"}
                          </Text>
                        </TouchableOpacity>

                        {isSuperAdmin ? (
                          <>
                            <TouchableOpacity
                              accessibilityRole="button"
                              disabled={busy}
                              onPress={() => {
                                setProgressionMode("grant_xp");
                                setProgressionAmount("");
                                setProgressionReason("");
                                setProgressionTarget(user);
                              }}
                              style={styles.actionBtn}
                            >
                              <Text style={styles.actionBtnText}>تعديل التقدم</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              accessibilityRole="button"
                              disabled={busy || (user.isProtectedOwner && !isSelf)}
                              onPress={() => {
                                setNewPassword(generateTempPassword());
                                setPasswordTarget(user);
                              }}
                              style={[styles.actionBtn, user.isProtectedOwner && !isSelf && styles.actionBtnDisabled]}
                            >
                              <Text style={styles.actionBtnText}>كلمة المرور</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              accessibilityRole="button"
                              disabled={busy || isSelf || user.isProtectedOwner}
                              onPress={() => setDeleteTarget(user)}
                              style={[
                                styles.actionBtn,
                                styles.actionBtnDanger,
                                (isSelf || user.isProtectedOwner) && styles.actionBtnDisabled,
                              ]}
                            >
                              <Text style={[styles.actionBtnText, styles.actionBtnTextDanger]}>حذف</Text>
                            </TouchableOpacity>
                          </>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {nextCursor !== null ? (
              <TouchableOpacity
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void loadUsers(true, nextCursor)}
                style={styles.loadMoreBtn}
              >
                <Text style={styles.secondaryBtnText}>تحميل المزيد</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {activeTab === "analytics" ? (
          <AnalyticsDiagnosticsTab
            analytics={analytics}
            diagnostics={diagnostics}
            busy={busy || tabLoading}
            onRefresh={() => void loadScopes(["analytics"], { force: true })}
          />
        ) : null}

        {isSuperAdmin && activeTab === "config" ? (
          <View style={styles.configTabWrap}>
            <Text style={styles.sectionTitle}>إعدادات اللعبة العامة</Text>
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>الصيانة والإعلان العام</Text>

              <ConfigToggle
                label="وضع الصيانة"
                description="يحجب التطبيق عن المشتركين ويعرض رسالة الصيانة؛ المشرفون يستمرون بالدخول."
                value={config.maintenance.enabled}
                onChange={(val) => updateMaintenance("enabled", val)}
              />
              <Text style={styles.subLabel}>رسالة الصيانة</Text>
              <TextInput
                value={config.maintenance.message}
                onChangeText={(val) => updateMaintenance("message", val)}
                maxLength={300}
                multiline
                placeholder="نجري صيانة سريعة لتحسين تجربة اللعب…"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={styles.searchInput}
              />
              <Text style={styles.subLabel}>بدء الصيانة المجدولة (ISO، اختياري)</Text>
              <TextInput
                value={config.maintenance.startsAt ?? ""}
                onChangeText={(val) => updateMaintenance("startsAt", val.trim() === "" ? null : val)}
                placeholder="2026-12-25T18:00:00Z"
                placeholderTextColor="rgba(180,214,199,0.55)"
                autoCapitalize="none"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <Text style={styles.subLabel}>انتهاء الصيانة المجدولة (ISO، اختياري)</Text>
              <TextInput
                value={config.maintenance.endsAt ?? ""}
                onChangeText={(val) => updateMaintenance("endsAt", val.trim() === "" ? null : val)}
                placeholder="2026-12-25T20:00:00Z"
                placeholderTextColor="rgba(180,214,199,0.55)"
                autoCapitalize="none"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <TouchableOpacity
                accessibilityRole="button"
                disabled={busy}
                onPress={() => {
                  updateMaintenance("startsAt", null);
                  updateMaintenance("endsAt", null);
                }}
                style={styles.secondaryBtnCompact}
              >
                <Text style={styles.secondaryBtnText}>مسح جدولة الصيانة</Text>
              </TouchableOpacity>

              <ConfigToggle
                label="إظهار الإعلان العام"
                description="يعرض شريط إعلان في الشاشة الرئيسية لجميع اللاعبين."
                value={config.announcement.enabled}
                onChange={(val) => updateAnnouncement("enabled", val)}
              />
              <Text style={styles.subLabel}>عنوان الإعلان</Text>
              <TextInput
                value={config.announcement.title}
                onChangeText={(val) => updateAnnouncement("title", val)}
                maxLength={80}
                placeholder="عنوان قصير (اختياري)"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={styles.searchInput}
              />
              <Text style={styles.subLabel}>نص الإعلان</Text>
              <TextInput
                value={config.announcement.message}
                onChangeText={(val) => updateAnnouncement("message", val)}
                maxLength={280}
                multiline
                placeholder="نص الإعلان الذي يظهر للاعبين…"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={styles.searchInput}
              />
              <Text style={styles.subLabel}>لون الإعلان</Text>
              <View style={styles.filterRow}>
                {ANNOUNCEMENT_TONES.map((tone) => (
                  <FilterChip
                    key={tone.value}
                    label={tone.label}
                    active={config.announcement.tone === tone.value}
                    onPress={() => updateAnnouncement("tone", tone.value)}
                  />
                ))}
              </View>
              <ConfigToggle
                label="يسمح بإغلاق الإعلان"
                description="عند التفعيل يستطيع اللاعب إغلاق الإعلان؛ إيقافه يجعله ثابتًا."
                value={config.announcement.dismissible}
                onChange={(val) => updateAnnouncement("dismissible", val)}
              />
              <Text style={styles.subLabel}>بدء الإعلان المجدول (ISO، اختياري)</Text>
              <TextInput
                value={config.announcement.startsAt ?? ""}
                onChangeText={(val) => updateAnnouncement("startsAt", val.trim() === "" ? null : val)}
                placeholder="2026-12-25T18:00:00Z"
                placeholderTextColor="rgba(180,214,199,0.55)"
                autoCapitalize="none"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <Text style={styles.subLabel}>انتهاء الإعلان المجدول (ISO، اختياري)</Text>
              <TextInput
                value={config.announcement.endsAt ?? ""}
                onChangeText={(val) => updateAnnouncement("endsAt", val.trim() === "" ? null : val)}
                placeholder="2026-12-28T23:59:59Z"
                placeholderTextColor="rgba(180,214,199,0.55)"
                autoCapitalize="none"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <View style={styles.saveBarRow}>
                <Text style={styles.saveBarText}>المعرّف الحالي: {config.announcement.id}</Text>
                <View style={styles.filterRow}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => {
                      updateAnnouncement("startsAt", null);
                      updateAnnouncement("endsAt", null);
                    }}
                    style={styles.secondaryBtnCompact}
                  >
                    <Text style={styles.secondaryBtnText}>مسح الجدولة</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="توليد معرّف إعلان جديد"
                    disabled={busy}
                    onPress={regenerateAnnouncementId}
                    style={styles.secondaryBtnCompact}
                  >
                    <Text style={styles.secondaryBtnText}>توليد معرّف جديد</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>أوضاع اللعبة وبوابة الدخول</Text>

              <ConfigToggle
                label="تفعيل الغرف الشبكية"
                description="يسمح بإنشاء غرف اللعب الجماعي عبر LAN وWebRTC."
                value={config.features.networkRoomsEnabled}
                onChange={(val) => updateFeature("networkRoomsEnabled", val)}
              />
              <ConfigToggle
                label="مزامنة الشريك المخصص"
                description="يتحكم في حفظ وحذف الشركاء المخصصين على السحابة."
                value={config.features.customPartnerSyncEnabled}
                onChange={(val) => updateFeature("customPartnerSyncEnabled", val)}
              />
              <ConfigToggle
                label="تدريب الشريك المخصص"
                description="يتحكم في إتاحة ميزة التدريب السريع للشريك المخصص."
                value={config.features.customPartnerTrainingEnabled}
                onChange={(val) => updateFeature("customPartnerTrainingEnabled", val)}
              />
              <ConfigToggle
                label="رحلة المجلس"
                description="يتحكم في إتاحة طور الحملة (رحلة المجلس) من الشاشة الرئيسية."
                value={config.features.campaignEnabled}
                onChange={(val) => updateFeature("campaignEnabled", val)}
              />
              <ConfigToggle
                label="لغز اليوم"
                description="يتحكم في إظهار بطاقة لغز اليوم في الشاشة الرئيسية."
                value={config.features.dailyPuzzlesEnabled}
                onChange={(val) => updateFeature("dailyPuzzlesEnabled", val)}
              />
              <ConfigToggle
                label="لوحة المتصدرين"
                description="يتحكم في إتاحة الترتيب العالمي للاعبين."
                value={config.features.leaderboardEnabled}
                onChange={(val) => updateFeature("leaderboardEnabled", val)}
              />
              <ConfigToggle
                label="دردشة الأصدقاء في الغرف"
                description="يتحكم في إدخال رسائل الأصدقاء داخل الغرف الجماعية فقط."
                value={config.features.roomChatEnabled}
                onChange={(val) => updateFeature("roomChatEnabled", val)}
              />
              <ConfigToggle
                label="تسجيل الحسابات الجديدة"
                description="عند الإيقاف يُرفض إنشاء أي حساب جديد برسالة واضحة."
                value={config.features.registrationEnabled}
                onChange={(val) => updateFeature("registrationEnabled", val)}
              />
              <ConfigToggle
                label="الدخول كضيف"
                description="يتحكم في إظهار خيار اللعب كضيف في بوابة الترحيب."
                value={config.features.guestPlayEnabled}
                onChange={(val) => updateFeature("guestPlayEnabled", val)}
              />
              <ConfigToggle
                label="بوابة الترحيب"
                description="عند الإيقاف يتخطى اللاعبون الجدد شاشة الترحيب مباشرة."
                value={config.features.welcomeGateEnabled}
                onChange={(val) => updateFeature("welcomeGateEnabled", val)}
              />
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>الإعدادات الافتراضية للاعبين الجدد</Text>

              <Text style={styles.subLabel}>هدف المباراة الافتراضي</Text>
              <View style={styles.filterRow}>
                {TARGET_SCORES.map((score) => (
                  <FilterChip
                    key={score}
                    label={`${score}`}
                    active={config.defaults.targetScore === score}
                    onPress={() => updateDefault("targetScore", score)}
                  />
                ))}
              </View>

              <Text style={styles.subLabel}>مؤقت الدور الافتراضي (ثانية)</Text>
              <View style={styles.filterRow}>
                {TURN_TIMERS.map((sec) => (
                  <FilterChip
                    key={sec}
                    label={sec === 0 ? "بلا مؤقت" : `${sec} ث`}
                    active={config.defaults.turnTimerSeconds === sec}
                    onPress={() => updateDefault("turnTimerSeconds", sec)}
                  />
                ))}
              </View>

              <Text style={styles.subLabel}>مستوى الذكاء الاصطناعي الافتراضي</Text>
              <View style={styles.filterRow}>
                {AI_LEVELS.map((level) => (
                  <FilterChip
                    key={level}
                    label={level}
                    active={config.defaults.aiLevel === level}
                    onPress={() => updateDefault("aiLevel", level)}
                  />
                ))}
              </View>

              <Text style={styles.subLabel}>أسلوب الذكاء الاصطناعي الافتراضي</Text>
              <View style={styles.filterRow}>
                {AI_STYLES.map((style) => (
                  <FilterChip
                    key={style}
                    label={style}
                    active={config.defaults.aiStyle === style}
                    onPress={() => updateDefault("aiStyle", style)}
                  />
                ))}
              </View>

              <Text style={styles.subLabel}>حزمة الثيم الافتراضية</Text>
              <View style={styles.filterRow}>
                {THEME_PACKS.map((pack) => (
                  <FilterChip
                    key={pack.value}
                    label={pack.label}
                    active={config.defaults.themePack === pack.value}
                    onPress={() => updateDefault("themePack", pack.value)}
                  />
                ))}
              </View>

              <Text style={styles.subLabel}>لون وجه الورق الافتراضي</Text>
              <View style={styles.filterRow}>
                {CARD_FACE_COLORS.map((face) => (
                  <FilterChip
                    key={face.value}
                    label={face.label}
                    active={config.defaults.cardFaceColor === face.value}
                    onPress={() => updateDefault("cardFaceColor", face.value)}
                  />
                ))}
              </View>

              <Text style={styles.subLabel}>سرعة الحركات الافتراضية</Text>
              <View style={styles.filterRow}>
                {ANIMATION_SPEEDS.map((speed) => (
                  <FilterChip
                    key={speed}
                    label={speed}
                    active={config.defaults.animationSpeed === speed}
                    onPress={() => updateDefault("animationSpeed", speed)}
                  />
                ))}
              </View>

              <ConfigToggle
                label="تقليل الحركة"
                description="يقلل المؤثرات الحركية داخل اللعبة للاعبين الجدد."
                value={config.defaults.reduceMotion}
                onChange={(val) => updateDefault("reduceMotion", val)}
              />
              <ConfigToggle
                label="تشغيل الموسيقى"
                description="موسيقى الخلفية مفعّلة افتراضيًا للاعبين الجدد."
                value={config.defaults.musicEnabled}
                onChange={(val) => updateDefault("musicEnabled", val)}
              />

              <Text style={styles.subLabel}>المقطوعة الموسيقية الافتراضية</Text>
              <View style={styles.filterRow}>
                {(musicTracks.filter((t) => t.enabled).length > 0
                  ? musicTracks.filter((t) => t.enabled).map((t) => ({ value: t.id, label: t.title }))
                  : MUSIC_TRACKS
                ).map((track) => (
                  <FilterChip
                    key={track.value}
                    label={track.label}
                    active={config.defaults.musicTrack === track.value}
                    onPress={() => updateDefault("musicTrack", track.value)}
                  />
                ))}
              </View>

              <Text style={styles.subLabel}>مستوى صوت الموسيقى الافتراضي</Text>
              <View style={styles.volumeRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="خفض مستوى الصوت"
                  onPress={() => updateDefault("musicVolume", Math.max(0, config.defaults.musicVolume - 5))}
                  style={styles.secondaryBtnCompact}
                >
                  <Text style={styles.secondaryBtnText}>−</Text>
                </TouchableOpacity>
                <Text style={styles.volumeValue}>{config.defaults.musicVolume}%</Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="رفع مستوى الصوت"
                  onPress={() => updateDefault("musicVolume", Math.min(100, config.defaults.musicVolume + 5))}
                  style={styles.secondaryBtnCompact}
                >
                  <Text style={styles.secondaryBtnText}>+</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.subLabel}>موضع تشغيل الموسيقى الافتراضي</Text>
              <View style={styles.filterRow}>
                {MUSIC_PLACEMENTS.map((placement) => (
                  <FilterChip
                    key={placement.value}
                    label={placement.label}
                    active={config.defaults.musicPlacement === placement.value}
                    onPress={() => updateDefault("musicPlacement", placement.value)}
                  />
                ))}
              </View>

              <ConfigToggle
                label="خفض الموسيقى الذكي افتراضيًا"
                description="يخفض الموسيقى تلقائيًا أثناء اللعب والمؤثرات الكبرى للاعبين الجدد."
                value={config.defaults.musicAutoDuck}
                onChange={(val) => updateDefault("musicAutoDuck", val)}
              />
              <ConfigToggle
                label="تفعيل المؤثرات الصوتية افتراضيًا"
                description="أصوات توزيع الورق ولعبه وحسم اللطشة للاعبين الجدد."
                value={config.defaults.soundEnabled}
                onChange={(val) => updateDefault("soundEnabled", val)}
              />
              <Text style={styles.subLabel}>شدة المؤثرات الصوتية الافتراضية</Text>
              <View style={styles.filterRow}>
                {SOUND_PROFILES.map((profile) => (
                  <FilterChip
                    key={profile}
                    label={profile}
                    active={config.defaults.soundProfile === profile}
                    onPress={() => updateDefault("soundProfile", profile)}
                  />
                ))}
              </View>
              <ConfigToggle
                label="أجواء المجلس الخلفية افتراضيًا"
                description="صوت المجلس الهادئ عند إيقاف الموسيقى للاعبين الجدد."
                value={config.defaults.ambientAudioEnabled}
                onChange={(val) => updateDefault("ambientAudioEnabled", val)}
              />
              <ConfigToggle
                label="تفعيل الاهتزازات افتراضيًا"
                description="اهتزازات اللمس العامة على الأجهزة الداعمة."
                value={config.defaults.hapticsEnabled}
                onChange={(val) => updateDefault("hapticsEnabled", val)}
              />
              <ConfigToggle
                label="اهتزاز حسم العقد افتراضيًا"
                description="اهتزاز مستقل عند نجاح أو كسر العقد."
                value={config.defaults.contractHapticsEnabled}
                onChange={(val) => updateDefault("contractHapticsEnabled", val)}
              />
              <Text style={styles.subLabel}>شدة اهتزاز العقد الافتراضية</Text>
              <View style={styles.filterRow}>
                {SOUND_PROFILES.map((strength) => (
                  <FilterChip
                    key={strength}
                    label={strength}
                    active={config.defaults.contractHapticsStrength === strength}
                    onPress={() => updateDefault("contractHapticsStrength", strength)}
                  />
                ))}
              </View>

              <Text style={styles.subLabel}>حزمة الخطوط الافتراضية</Text>
              <View style={styles.filterRow}>
                {FONT_THEMES_OPTS.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    active={config.defaults.fontTheme === opt.value}
                    onPress={() => updateDefault("fontTheme", opt.value)}
                  />
                ))}
              </View>
              <Text style={styles.subLabel}>حجم الرمز الصغير (الزاوية) الافتراضي</Text>
              <View style={styles.filterRow}>
                {CARD_SYMBOL_SIZES.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    active={config.defaults.cardPipSize === opt.value}
                    onPress={() => updateDefault("cardPipSize", opt.value)}
                  />
                ))}
              </View>
              <Text style={styles.subLabel}>حجم الشعار الأوسط للبطاقة الافتراضي</Text>
              <View style={styles.filterRow}>
                {CARD_SYMBOL_SIZES.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    active={config.defaults.cardEmblemSize === opt.value}
                    onPress={() => updateDefault("cardEmblemSize", opt.value)}
                  />
                ))}
              </View>
              <Text style={styles.subLabel}>انحناء مروحة الأوراق الافتراضي</Text>
              <View style={styles.filterRow}>
                {CARD_FAN_CURVES.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    active={config.defaults.cardFanCurve === opt.value}
                    onPress={() => updateDefault("cardFanCurve", opt.value)}
                  />
                ))}
              </View>
              <Text style={styles.subLabel}>حجم نص الطاولة الافتراضي</Text>
              <View style={styles.filterRow}>
                {TABLE_TEXT_SIZES.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    active={config.defaults.tableTextSize === opt.value}
                    onPress={() => updateDefault("tableTextSize", opt.value)}
                  />
                ))}
              </View>
              <Text style={styles.subLabel}>كثافة عرض أوراق الخصوم الافتراضية</Text>
              <View style={styles.filterRow}>
                {OPPONENT_CARD_DENSITIES.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    active={config.defaults.opponentCardDensity === opt.value}
                    onPress={() => updateDefault("opponentCardDensity", opt.value)}
                  />
                ))}
              </View>

              <ConfigToggle
                label="إظهار مؤشر قوة اليد افتراضيًا"
                description="يعرض تلميح قوة اليد أثناء المزايدة للاعبين الجدد."
                value={config.defaults.showStrengthIndicator}
                onChange={(val) => updateDefault("showStrengthIndicator", val)}
              />
              <ConfigToggle
                label="إظهار بطاقات ملفات الخصوم افتراضيًا"
                description="يعرض اسم وشخصية كل خصم على الطاولة."
                value={config.defaults.showOpponentProfileCards}
                onChange={(val) => updateDefault("showOpponentProfileCards", val)}
              />
              <ConfigToggle
                label="إشعار انتقال اللطشة التلقائي افتراضيًا"
                description="يعرض تنبيه الانتقال التلقائي بعد حسم اللمّة."
                value={config.defaults.showTrickAdvanceNotice}
                onChange={(val) => updateDefault("showTrickAdvanceNotice", val)}
              />

              <Text style={styles.subLabel}>كثافة حوار الشخصيات الافتراضية</Text>
              <View style={styles.filterRow}>
                {CHAT_DENSITIES.map((density) => (
                  <FilterChip
                    key={density}
                    label={density}
                    active={config.defaults.chatDensity === density}
                    onPress={() => updateDefault("chatDensity", density)}
                  />
                ))}
              </View>

              <ConfigToggle
                label="تموضع فقاعات الدردشة الديناميكي"
                description="يغيّر مكان ظهور فقاعات الدردشة حول اللاعبين للاعبين الجدد."
                value={config.defaults.dynamicBubblePlacement}
                onChange={(val) => updateDefault("dynamicBubblePlacement", val)}
              />
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>مضاعف الخبرة والفعاليات</Text>
              <Text style={styles.subLabel}>مضاعف الخبرة</Text>
              <View style={styles.filterRow}>
                {XP_MULTIPLIERS.map((opt) => (
                  <FilterChip
                    key={opt.value}
                    label={opt.label}
                    active={config.events.xpMultiplier === opt.value}
                    onPress={() => updateEvents("xpMultiplier", opt.value)}
                  />
                ))}
              </View>
              <Text style={styles.subLabel}>عنوان الفعالية</Text>
              <TextInput
                value={config.events.label}
                onChangeText={(val) => updateEvents("label", val)}
                maxLength={80}
                placeholder="مثال: سهرة الجمعة"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={styles.searchInput}
              />
              <Text style={styles.subLabel}>بدء الفعالية (ISO، اختياري)</Text>
              <TextInput
                value={config.events.startsAt ?? ""}
                onChangeText={(val) => updateEvents("startsAt", val.trim() === "" ? null : val)}
                placeholder="2026-12-25T18:00:00Z"
                placeholderTextColor="rgba(180,214,199,0.55)"
                autoCapitalize="none"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <Text style={styles.subLabel}>انتهاء الفعالية (ISO، اختياري)</Text>
              <TextInput
                value={config.events.endsAt ?? ""}
                onChangeText={(val) => updateEvents("endsAt", val.trim() === "" ? null : val)}
                placeholder="2026-12-28T23:59:59Z"
                placeholderTextColor="rgba(180,214,199,0.55)"
                autoCapitalize="none"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <View style={styles.filterRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => applyEventQuickRange("day")}
                  style={styles.secondaryBtnCompact}
                >
                  <Text style={styles.secondaryBtnText}>24 ساعة</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => applyEventQuickRange("weekend")}
                  style={styles.secondaryBtnCompact}
                >
                  <Text style={styles.secondaryBtnText}>نهاية الأسبوع</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    updateEvents("startsAt", null);
                    updateEvents("endsAt", null);
                  }}
                  style={styles.secondaryBtnCompact}
                >
                  <Text style={styles.secondaryBtnText}>مسح التواريخ</Text>
                </TouchableOpacity>
              </View>
              {eventPreview.active ? (
                <Text style={styles.noticeBannerText}>
                  الفعالية نشطة الآن: مضاعف خبرة ×{eventPreview.multiplier}
                  {eventPreview.label ? ` — ${eventPreview.label}` : ""}
                </Text>
              ) : null}
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>مواسم لوحة المتصدرين</Text>
              <Text style={styles.saveBarText}>
                {currentSeason
                  ? `الموسم الحالي: ${currentSeason.name} · بدأ ${formatDate(currentSeason.startedAt)}`
                  : "لا يوجد موسم مفتوح حالياً."}
              </Text>
              <Text style={styles.subLabel}>بدء موسم جديد</Text>
              <TextInput
                value={seasonName}
                onChangeText={setSeasonName}
                maxLength={80}
                placeholder="اسم الموسم الجديد، مثال: موسم رمضان"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={styles.searchInput}
              />
              <TouchableOpacity
                accessibilityRole="button"
                disabled={busy || seasonName.trim().length === 0}
                onPress={() => setSeasonConfirmOpen(true)}
                style={[styles.primaryBtn, seasonName.trim().length === 0 && styles.actionBtnDisabled]}
              >
                <Text style={styles.primaryBtnText}>بدء موسم جديد</Text>
              </TouchableOpacity>
              {seasons.length === 0 ? (
                <Text style={styles.emptyText}>لا توجد مواسم مسجّلة بعد.</Text>
              ) : (
                <View style={styles.auditList}>
                  {seasons.map((season) => (
                    <View key={season.id} style={styles.auditCard}>
                      <View style={styles.auditHeader}>
                        <Text style={styles.auditAction}>{season.name}</Text>
                        <Text style={styles.auditTime}>
                          {season.endedAt ? `أُغلق ${formatDate(season.endedAt)}` : "مفتوح"}
                        </Text>
                      </View>
                      <Text style={styles.auditMeta}>
                        بدأ {formatDate(season.startedAt)} · أرشيف أعلى {season.topSnapshot.length} متصدراً
                      </Text>
                      {season.topSnapshot.length > 0 ? (
                        <Text style={styles.auditDetails}>
                          {season.topSnapshot
                            .slice(0, 3)
                            .map((entry) => `${entry.rank}. ${entry.displayName}`)
                            .join(" · ")}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>حدود الغرف</Text>
              <Text style={styles.auditMeta}>
                الحد الأقصى لإجمالي الغرف النشطة (WS + LAN + RTC) — عند بلوغه ترفض بوابتا إنشاء الغرف الطلبات الجديدة برسالة «حاول بعد قليل».
              </Text>
              <Text style={styles.subLabel}>الحد الأقصى للغرف النشطة (1–1000)</Text>
              <TextInput
                value={maxRoomsDraft}
                onChangeText={setMaxRoomsDraft}
                keyboardType="number-pad"
                maxLength={4}
                placeholder="1000"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <Text style={styles.subLabel}>عمر رمز الدعوة القصير بالدقائق (5–180)</Text>
              <TextInput
                value={shortCodeTtlDraft}
                onChangeText={setShortCodeTtlDraft}
                keyboardType="number-pad"
                maxLength={3}
                placeholder="30"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <Text style={styles.auditMeta}>يُطبَّق عمر الرمز الجديد فورًا على كل غرفة جديدة تُنشأ.</Text>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>إشراف دردشة الأصدقاء</Text>
              <Text style={styles.auditMeta}>
                كلمات محظورة تُرفض رسائل الأصدقاء التي تحويها — مع مراعاة التشكيل والتطويل وتبديل أ/إ/آ وة/ه وى/ي. المرسِل يبقى في الغرفة.
              </Text>
              <Text style={styles.subLabel}>الكلمات المحظورة ({parseBlockedWordsDraft(blockedWordsDraft).length} / 200)</Text>
              <TextInput
                value={blockedWordsDraft}
                onChangeText={setBlockedWordsDraft}
                multiline
                numberOfLines={4}
                placeholder={"كلمة في كل سطر أو مفصولة بفاصلة"}
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={[styles.searchInput, { minHeight: 96, textAlignVertical: "top" }]}
              />
              <Text style={styles.subLabel}>أدنى فاصل بين رسالتين بالمللي ثانية (500–15000)</Text>
              <TextInput
                value={chatMinIntervalDraft}
                onChangeText={setChatMinIntervalDraft}
                keyboardType="number-pad"
                maxLength={5}
                placeholder="1500"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <Text style={styles.subLabel}>أقصى رسائل في النافذة (1–20)</Text>
              <TextInput
                value={chatMaxWindowDraft}
                onChangeText={setChatMaxWindowDraft}
                keyboardType="number-pad"
                maxLength={2}
                placeholder="5"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={[styles.searchInput, styles.ltrInput]}
              />
            </View>

            <View style={styles.sectionCard}>
              <View style={styles.saveBarRow}>
                <Text style={styles.saveBarText}>
                  النسخة v{configVersion} · آخر تحديث: {formatDate(configUpdatedAt)}
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void saveConfig()}
                  style={[styles.primaryBtn, styles.saveConfigBtn]}
                >
                  <Text style={styles.primaryBtnText}>{busy ? "جارٍ الحفظ…" : "حفظ إعدادات اللعبة"}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : null}

        {activeTab === "rooms" ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>الغرف المباشرة</Text>
            <Text style={styles.auditMeta}>
              مراقبة لحظية للغرف النشطة عبر الأنواع الثلاثة — بلا أي بيانات حساسة (لا رموز إعادة اتصال ولا عناوين IP ولا مفاتيح جلسة).
            </Text>
            <AdminMiniMetricStrip
              items={[
                { label: "غرف WS", value: activeRooms?.totals.ws ?? 0 },
                { label: "غرف LAN", value: activeRooms?.totals.lan ?? 0 },
                { label: "غرف RTC", value: activeRooms?.totals.rtc ?? 0 },
                { label: "الإجمالي", value: activeRooms?.totals.total ?? 0, tone: "gold" },
              ]}
            />
            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy || tabLoading}
              onPress={() => void loadScopes(["rooms"], { force: true })}
              style={[styles.primaryBtn, (busy || tabLoading) && styles.actionBtnDisabled]}
            >
              <Text style={styles.primaryBtnText}>{busy || tabLoading ? "جارٍ التحديث…" : "تحديث القائمة"}</Text>
            </TouchableOpacity>
            {!activeRooms || activeRooms.rooms.length === 0 ? (
              <Text style={styles.emptyText}>لا توجد غرف نشطة حالياً.</Text>
            ) : (
              <View style={styles.auditList}>
                {activeRooms.rooms.map((room) => (
                  <View key={`${room.kind}:${room.id}`} style={styles.auditCard}>
                    <View style={styles.auditHeader}>
                      <Text style={styles.auditAction}>
                        {room.kind === "ws" ? "غرفة ويب" : room.kind === "lan" ? "غرفة محلية" : "غرفة WebRTC"}
                        {` · ${room.playerCount} لاعبين`}
                      </Text>
                      <Text style={styles.auditTime}>
                        {room.phase === "waiting"
                          ? "بانتظار اللاعبين"
                          : room.phase === "in_game"
                            ? "مباراة جارية"
                            : room.phase === "finished"
                              ? "منتهية"
                              : "نشطة"}
                      </Text>
                    </View>
                    <Text style={styles.auditMeta}>
                      أُنشئت {formatDate(room.createdAt)} · آخر نشاط {formatDate(room.lastActivityAt)}
                      {room.shortCodeHint ? ` · الرمز ${room.shortCodeHint}` : ""}
                    </Text>
                    <Text style={styles.auditDetails} numberOfLines={1}>
                      {room.id}
                    </Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      disabled={busy}
                      onPress={() => {
                        setCloseRoomTarget(room);
                        setCloseRoomReason("");
                      }}
                      style={[styles.primaryBtn, styles.dangerSolidBtn]}
                    >
                      <Text style={styles.dangerSolidBtnText}>إغلاق الغرفة</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : null}

        {isSuperAdmin && activeTab === "ui" ? (
          <UiBrandingTab
            ui={config.ui}
            bootTipsDraft={bootTipsDraft}
            bootOverlayMsDraft={bootOverlayMsDraft}
            busy={busy}
            onChangeUi={(updater) =>
              setConfig((current) => ({ ...current, ui: updater(current.ui) }))
            }
            onChangeBootTipsDraft={setBootTipsDraft}
            onChangeBootOverlayMsDraft={setBootOverlayMsDraft}
            onResetUiDefaults={() =>
              setConfig((current) => ({ ...current, ui: DEFAULT_GAME_ADMIN_CONFIG.ui }))
            }
            onSave={() => void saveConfig()}
          />
        ) : null}

        {isSuperAdmin && activeTab === "audio" ? (
          <AudioMediaTab
            audio={config.audio}
            musicTracks={musicTracks}
            mediaAssets={mediaAssets}
            mediaTotalBytes={mediaTotalBytes}
            busy={busy}
            onChangeAudio={(updater) =>
              setConfig((current) => ({ ...current, audio: updater(current.audio) }))
            }
            onAssignImageTarget={(target, url) => {
              setConfig((current) => {
                if (target === "homeLogo") {
                  return { ...current, ui: { ...current.ui, home: { ...current.ui.home, customLogoUrl: url } } };
                }
                if (target === "homeBackdrop") {
                  return { ...current, ui: { ...current.ui, home: { ...current.ui.home, customBackdropUrl: url } } };
                }
                return { ...current, ui: { ...current.ui, bootSplash: { ...current.ui.bootSplash, customLogoUrl: url } } };
              });
              setNotice("تم ربط الصورة بالواجهة — اضغط «حفظ» من شريط الحفظ بالأسفل لتطبيق التغيير.");
            }}
            onSaveConfig={() => void saveConfig()}
            onRefreshData={async () => {
              loadedScopesRef.current.delete("audit");
              await loadScopes(["media"], { force: true });
            }}
            onCreateMusicTrack={async (input) => {
              await runAction(
                "تمت إضافة المقطوعة الموسيقية للمكتبة.",
                () => api.admin.createMusicTrack.mutate(input),
                { reload: ["music"], invalidate: ["audit"] },
              );
            }}
            onUpdateMusicTrack={async (input) => {
              await runAction(
                "تم تحديث المقطوعة الموسيقية.",
                () => api.admin.updateMusicTrack.mutate(input),
                { reload: ["music"], invalidate: ["audit"] },
              );
            }}
            onDeleteMusicTrack={async (id) => {
              await runAction(
                "تم حذف المقطوعة الموسيقية.",
                () => api.admin.deleteMusicTrack.mutate({ id }),
                { reload: ["music"], invalidate: ["audit"] },
              );
            }}
            onDeleteMediaAsset={async (id) => {
              await runAction(
                "تم حذف ملف الوسائط.",
                () => api.admin.deleteMediaAsset.mutate({ id }),
                { reload: ["media"], invalidate: ["audit"] },
              );
            }}
            onNotify={(message) => {
              setError(null);
              setNotice(message);
            }}
            onError={(message) => {
              setNotice(null);
              setError(message);
            }}
          />
        ) : null}

        {isSuperAdmin && activeTab === "progression" ? (
          <ProgressionCosmeticsTab
            progression={config.progression}
            mediaAssets={mediaAssets}
            busy={busy}
            onChangeProgression={(updater) =>
              setConfig((current) => ({ ...current, progression: updater(current.progression) }))
            }
            onSave={() => void saveConfig()}
          />
        ) : null}

        {isSuperAdmin && activeTab === "content" ? (
          <ContentPersonasTab
            content={config.content}
            mediaAssets={mediaAssets}
            busy={busy}
            onChangeContent={(updater) =>
              setConfig((current) => ({ ...current, content: updater(current.content) }))
            }
            onSave={() => void saveConfig()}
          />
        ) : null}

        {isSuperAdmin && activeTab === "system" ? (
          <SystemVersionHistoryTab
            appVersion={config.appVersion}
            currentConfigVersion={configVersion}
            history={configHistory}
            busy={busy}
            onChangeAppVersion={(nextAppVersion) =>
              setConfig((current) => ({ ...current, appVersion: nextAppVersion }))
            }
            onSave={() => void saveConfig()}
            onRefreshHistory={() => void loadScopes(["history"], { force: true })}
            onRollback={handleRollbackConfig}
            formatDate={formatDate}
          />
        ) : null}

        {activeTab === "audit" ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>سجل التدقيق الإداري</Text>
            {auditLogs.length === 0 ? (
              <Text style={styles.emptyText}>لا توجد عمليات إدارية مسجّلة حتى الآن.</Text>
            ) : (
              <View style={styles.auditList}>
                {auditLogs.map((entry) => (
                  <View key={entry.id} style={styles.auditCard}>
                    <View style={styles.auditHeader}>
                      <Text style={styles.auditAction}>{AUDIT_LABELS[entry.action] ?? entry.action}</Text>
                      <Text style={styles.auditTime}>{formatDate(entry.createdAt)}</Text>
                    </View>
                    <Text style={styles.auditMeta}>
                      المنفّذ: {entry.actorUsername ? formatAdminHandle(entry.actorUsername) : entry.actorName ?? `#${entry.actorUserId}`}
                      {entry.targetUserId ? ` · الهدف: #${entry.targetUserId}` : ""}
                    </Text>
                    {entry.details ? <Text style={styles.auditDetails}>{entry.details}</Text> : null}
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>

      {isSuperAdmin && isConfigDirty ? (
        <AdminStickySaveBar
          busy={busy}
          onDiscard={discardUnsavedChanges}
          onSave={() => void saveConfig()}
        />
      ) : null}

      <AdminSectionsModal
        visible={sectionsModalOpen}
        groups={visibleGroups}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onClose={() => setSectionsModalOpen(false)}
      />

      {/* Suspend modal */}
      <Modal transparent visible={suspendTarget !== null} animationType="fade" onRequestClose={() => setSuspendTarget(null)}>
        <View style={styles.modalWrap}>
          <Pressable style={styles.modalBackdrop} onPress={() => setSuspendTarget(null)} />
          <View style={[styles.modalSheet, WEB_MODAL_SHEET_FRAME]}>
            <Text style={styles.modalTitle}>إيقاف حساب {suspendTarget?.name}</Text>
            <Text style={styles.modalBody}>سيُمنع هذا الحساب من تسجيل الدخول وتُبطَل جلساته النشطة فورًا.</Text>
            <Text style={styles.subLabel}>مدة الإيقاف</Text>
            <View style={styles.filterRow}>
              {SUSPEND_DURATIONS.map((opt) => (
                <FilterChip
                  key={opt.label}
                  label={opt.label}
                  active={suspendDurationHours === opt.hours}
                  onPress={() => setSuspendDurationHours(opt.hours)}
                />
              ))}
            </View>
            <TextInput
              value={suspendReason}
              onChangeText={setSuspendReason}
              placeholder="سبب الإيقاف (اختياري)"
              placeholderTextColor="rgba(180,214,199,0.55)"
              style={styles.searchInput}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity onPress={() => setSuspendTarget(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>إلغاء</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={busy}
                onPress={() => {
                  const target = suspendTarget;
                  const durationHours = suspendDurationHours;
                  setSuspendTarget(null);
                  if (!target) return;
                  void runAction(
                    "تم إيقاف الحساب وحظر دخوله.",
                    () =>
                      api.admin.setUserSuspended.mutate({
                        userId: target.id,
                        suspended: true,
                        reason: suspendReason.trim() || undefined,
                        durationHours,
                      }),
                    { reload: ["users"], invalidate: ["audit", "analytics"] },
                  );
                }}
                style={[styles.primaryBtn, styles.dangerSolidBtn]}
              >
                <Text style={styles.dangerSolidBtnText}>تأكيد الإيقاف</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Reset password modal */}
      <Modal transparent visible={passwordTarget !== null} animationType="fade" onRequestClose={() => setPasswordTarget(null)}>
        <View style={styles.modalWrap}>
          <Pressable style={styles.modalBackdrop} onPress={() => setPasswordTarget(null)} />
          <View style={[styles.modalSheet, WEB_MODAL_SHEET_FRAME]}>
            <Text style={styles.modalTitle}>إعادة تعيين كلمة مرور {passwordTarget?.name}</Text>
            <Text style={styles.modalBody}>أدخل كلمة مرور جديدة (6 أحرف على الأقل) وسلمها للاعب بشكل آمن.</Text>
            <View style={styles.searchRow}>
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="كلمة المرور الجديدة"
                placeholderTextColor="rgba(180,214,199,0.55)"
                autoCapitalize="none"
                style={[styles.searchInput, styles.ltrInput]}
              />
              <TouchableOpacity
                onPress={() => setNewPassword(generateTempPassword())}
                style={styles.secondaryBtnCompact}
              >
                <Text style={styles.secondaryBtnText}>توليد</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.modalButtons}>
              <TouchableOpacity onPress={() => setPasswordTarget(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>إلغاء</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={busy || newPassword.length < 6}
                onPress={() => {
                  const target = passwordTarget;
                  const pwd = newPassword;
                  setPasswordTarget(null);
                  if (!target) return;
                  void runAction(
                    "تم تحديث كلمة المرور بنجاح.",
                    () => api.admin.resetUserPassword.mutate({ userId: target.id, newPassword: pwd }),
                    { reload: ["users"], invalidate: ["audit", "analytics"] },
                  );
                }}
                style={[styles.primaryBtn, newPassword.length < 6 && styles.actionBtnDisabled]}
              >
                <Text style={styles.primaryBtnText}>حفظ كلمة المرور</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Delete confirmation modal */}
      <Modal transparent visible={deleteTarget !== null} animationType="fade" onRequestClose={() => setDeleteTarget(null)}>
        <View style={styles.modalWrap}>
          <Pressable style={styles.modalBackdrop} onPress={() => setDeleteTarget(null)} />
          <View style={[styles.modalSheet, WEB_MODAL_SHEET_FRAME]}>
            <Text style={styles.modalTitle}>حذف الحساب نهائيًا</Text>
            <Text style={styles.modalBody}>
              سيتم حذف حساب {deleteTarget?.name}
              {deleteTarget?.username ? ` (${formatAdminHandle(deleteTarget.username)})` : ""} مع كامل بيانات تقدّمه وشركائه وإحصاءاته ولا يمكن التراجع.
            </Text>
            <View style={styles.modalButtons}>
              <TouchableOpacity onPress={() => setDeleteTarget(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>تراجع</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={busy}
                onPress={() => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  if (!target) return;
                  void runAction(
                    "تم حذف الحساب وبياناته نهائيًا.",
                    () => api.admin.deleteUser.mutate({ userId: target.id }),
                    { reload: ["users"], invalidate: ["audit", "analytics"] },
                  );
                }}
                style={[styles.primaryBtn, styles.dangerSolidBtn]}
              >
                <Text style={styles.dangerSolidBtnText}>تأكيد الحذف النهائي</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      {/* Adjust progression modal */}
      <Modal transparent visible={progressionTarget !== null} animationType="fade" onRequestClose={() => setProgressionTarget(null)}>
        <View style={styles.modalWrap}>
          <Pressable style={styles.modalBackdrop} onPress={() => setProgressionTarget(null)} />
          <View style={[styles.modalSheet, WEB_MODAL_SHEET_FRAME]}>
            <Text style={styles.modalTitle}>تعديل تقدم {progressionTarget?.name}</Text>
            <Text style={styles.modalBody}>
              التقدم الحالي: {progressionTarget?.totalXp ?? 0} XP. يُسجَّل هذا التعديل في سجل التدقيق مع السبب.
            </Text>
            <View style={styles.filterRow}>
              {PROGRESSION_MODES.map((mode) => (
                <FilterChip
                  key={mode.value}
                  label={mode.label}
                  active={progressionMode === mode.value}
                  onPress={() => setProgressionMode(mode.value)}
                />
              ))}
            </View>
            {progressionMode !== "reset" ? (
              <>
                <Text style={styles.subLabel}>قيمة XP (0 – 100,000)</Text>
                <TextInput
                  value={progressionAmount}
                  onChangeText={(val) => setProgressionAmount(val.replace(/[^0-9]/g, ""))}
                  placeholder="مثال: 500"
                  placeholderTextColor="rgba(180,214,199,0.55)"
                  keyboardType="number-pad"
                  style={[styles.searchInput, styles.ltrInput]}
                />
              </>
            ) : (
              <Text style={styles.modalBody}>سيُصفَّر إجمالي XP إلى 0 مع إبقاء الأوسمة والإطارات والتحديات كما هي.</Text>
            )}
            <Text style={styles.subLabel}>سبب التعديل (إلزامي)</Text>
            <TextInput
              value={progressionReason}
              onChangeText={setProgressionReason}
              placeholder="مثال: تعويض عن خطأ تقني"
              placeholderTextColor="rgba(180,214,199,0.55)"
              maxLength={300}
              style={styles.searchInput}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity onPress={() => setProgressionTarget(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>إلغاء</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={
                  busy ||
                  progressionReason.trim().length === 0 ||
                  (progressionMode !== "reset" &&
                    (progressionAmount.trim().length === 0 || Number(progressionAmount) > 100_000))
                }
                onPress={() => {
                  const target = progressionTarget;
                  const mode = progressionMode;
                  const amountText = progressionAmount;
                  const reason = progressionReason;
                  setProgressionTarget(null);
                  if (!target) return;
                  void runAction(
                    "تم تعديل تقدم اللاعب بنجاح.",
                    () =>
                      api.admin.adjustUserProgression.mutate({
                        userId: target.id,
                        mode,
                        amount: mode === "reset" ? undefined : Number(amountText),
                        reason: reason.trim(),
                      }),
                    { reload: ["users"], invalidate: ["audit", "analytics"] },
                  );
                }}
                style={[styles.primaryBtn, (busy || progressionReason.trim().length === 0) && styles.actionBtnDisabled]}
              >
                <Text style={styles.primaryBtnText}>تأكيد التعديل</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Close active room modal */}
      <Modal transparent visible={closeRoomTarget !== null} animationType="fade" onRequestClose={() => setCloseRoomTarget(null)}>
        <View style={styles.modalWrap}>
          <Pressable style={styles.modalBackdrop} onPress={() => setCloseRoomTarget(null)} />
          <View style={[styles.modalSheet, WEB_MODAL_SHEET_FRAME]}>
            <Text style={styles.modalTitle}>إغلاق الغرفة النشطة</Text>
            <Text style={styles.modalBody}>
              سيتم قطع اتصال كل اللاعبين في هذه الغرفة فورًا برسالة «تم إغلاق الغرفة من إدارة اللعبة.» وحذف الغرفة من السيرفر. يُسجَّل الإغلاق في سجل التدقيق.
            </Text>
            <Text style={styles.auditDetails} numberOfLines={1}>
              {closeRoomTarget ? `${closeRoomTarget.kind === "ws" ? "غرفة ويب" : closeRoomTarget.kind === "lan" ? "غرفة محلية" : "غرفة WebRTC"} · ${closeRoomTarget.id}` : ""}
            </Text>
            <TextInput
              value={closeRoomReason}
              onChangeText={setCloseRoomReason}
              maxLength={300}
              placeholder="سبب الإغلاق (إلزامي)"
              placeholderTextColor="rgba(180,214,199,0.55)"
              style={styles.searchInput}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity onPress={() => setCloseRoomTarget(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>تراجع</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={busy || closeRoomReason.trim().length === 0}
                onPress={() => {
                  const target = closeRoomTarget;
                  const reason = closeRoomReason.trim();
                  setCloseRoomTarget(null);
                  setCloseRoomReason("");
                  if (!target || !reason) return;
                  void runAction(
                    "تم إغلاق الغرفة وإشعار اللاعبين.",
                    () =>
                      api.admin.closeActiveRoom.mutate({
                        kind: target.kind,
                        roomId: target.id,
                        reason,
                      }),
                    { reload: ["rooms"], invalidate: ["audit"] },
                  );
                }}
                style={[styles.primaryBtn, styles.dangerSolidBtn, closeRoomReason.trim().length === 0 && styles.actionBtnDisabled]}
              >
                <Text style={styles.dangerSolidBtnText}>تأكيد الإغلاق</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Start season confirmation modal */}
      <Modal transparent visible={seasonConfirmOpen} animationType="fade" onRequestClose={() => setSeasonConfirmOpen(false)}>
        <View style={styles.modalWrap}>
          <Pressable style={styles.modalBackdrop} onPress={() => setSeasonConfirmOpen(false)} />
          <View style={[styles.modalSheet, WEB_MODAL_SHEET_FRAME]}>
            <Text style={styles.modalTitle}>بدء موسم جديد: {seasonName.trim()}</Text>
            <Text style={styles.modalBody}>
              سيتم أرشفة أعلى 25 متصدراً حالياً في هذا الموسم وإغلاق الموسم الحالي إن وُجد. لن يُحذف تقدّم أي لاعب ولا أوسمته ولا إطاراته.
            </Text>
            <View style={styles.modalButtons}>
              <TouchableOpacity onPress={() => setSeasonConfirmOpen(false)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>تراجع</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={busy}
                onPress={() => {
                  const name = seasonName.trim();
                  setSeasonConfirmOpen(false);
                  if (!name) return;
                  setSeasonName("");
                  void runAction(
                    "تم بدء الموسم الجديد وأرشفة المتصدرين.",
                    () => api.admin.startNewLeaderboardSeason.mutate({ name }),
                    { reload: ["seasons"], invalidate: ["audit"] },
                  );
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>تأكيد بدء الموسم</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Role picker modal */}
      <Modal transparent visible={roleTarget !== null} animationType="fade" onRequestClose={() => setRoleTarget(null)}>
        <View style={styles.modalWrap}>
          <Pressable style={styles.modalBackdrop} onPress={() => setRoleTarget(null)} />
          <View style={[styles.modalSheet, WEB_MODAL_SHEET_FRAME]}>
            <Text style={styles.modalTitle}>تغيير صلاحية {roleTarget?.name}</Text>
            <Text style={styles.modalBody}>اختر الصلاحية الجديدة للحساب:</Text>
            <View style={styles.filterRow}>
              {ASSIGNABLE_ROLES.map((opt) => (
                <FilterChip
                  key={opt.value}
                  label={opt.label}
                  active={roleTarget?.role === opt.value}
                  onPress={() => {
                    const target = roleTarget;
                    setRoleTarget(null);
                    if (!target || target.role === opt.value) return;
                    void runAction(
                      `تم تحديث صلاحية الحساب إلى ${opt.label}.`,
                      () => api.admin.changeUserRole.mutate({ userId: target.id, role: opt.value }),
                      { reload: ["users"], invalidate: ["audit", "analytics"] },
                    );
                  }}
                />
              ))}
            </View>
            <View style={styles.modalButtons}>
              <TouchableOpacity onPress={() => setRoleTarget(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>إلغاء</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Bulk action modal */}
      <Modal transparent visible={bulkActionTarget !== null} animationType="fade" onRequestClose={() => setBulkActionTarget(null)}>
        <View style={styles.modalWrap}>
          <Pressable style={styles.modalBackdrop} onPress={() => setBulkActionTarget(null)} />
          <View style={[styles.modalSheet, WEB_MODAL_SHEET_FRAME]}>
            <Text style={styles.modalTitle}>
              تنفيذ إجراء جماعي ({selectedUserIds.length} حساب)
            </Text>
            <Text style={styles.modalBody}>
              الإجراء:{" "}
              {BULK_ACTIONS.find((b) => b.value === bulkActionTarget)?.label ?? bulkActionTarget}
            </Text>
            {bulkActionTarget === "suspend" || bulkActionTarget === "mute_chat" ? (
              <>
                <Text style={styles.subLabel}>المدة</Text>
                <View style={styles.filterRow}>
                  {SUSPEND_DURATIONS.map((opt) => (
                    <FilterChip
                      key={opt.label}
                      label={opt.label}
                      active={bulkDurationHours === opt.hours}
                      onPress={() => setBulkDurationHours(opt.hours)}
                    />
                  ))}
                </View>
              </>
            ) : null}
            {bulkActionTarget === "send_notice" ? (
              <>
                <TextInput
                  value={bulkTitle}
                  onChangeText={setBulkTitle}
                  maxLength={100}
                  placeholder="عنوان التنبيه"
                  placeholderTextColor="rgba(180,214,199,0.55)"
                  style={styles.searchInput}
                />
                <TextInput
                  value={bulkBody}
                  onChangeText={setBulkBody}
                  maxLength={2000}
                  multiline
                  placeholder="نص التنبيه…"
                  placeholderTextColor="rgba(180,214,199,0.55)"
                  style={styles.searchInput}
                />
              </>
            ) : (
              <TextInput
                value={bulkReason}
                onChangeText={setBulkReason}
                maxLength={300}
                placeholder="السبب (اختياري)"
                placeholderTextColor="rgba(180,214,199,0.55)"
                style={styles.searchInput}
              />
            )}
            <View style={styles.modalButtons}>
              <TouchableOpacity onPress={() => setBulkActionTarget(null)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>إلغاء</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={
                  busy ||
                  (bulkActionTarget === "send_notice" && bulkBody.trim().length === 0)
                }
                onPress={() => {
                  const action = bulkActionTarget;
                  const ids = [...selectedUserIds];
                  setBulkActionTarget(null);
                  if (!action || ids.length === 0) return;
                  void runAction(
                    "تم تنفيذ الإجراء الجماعي.",
                    async () => {
                      const res = await api.admin.bulkUserAction.mutate({
                        userIds: ids,
                        action,
                        reason: bulkReason.trim() || undefined,
                        durationHours:
                          action === "suspend" || action === "mute_chat"
                            ? bulkDurationHours
                            : undefined,
                        title: action === "send_notice" ? (bulkTitle.trim() || "تنبيه إداري") : undefined,
                        body: action === "send_notice" ? bulkBody.trim() : undefined,
                      });
                      setSelectedUserIds([]);
                      setNotice(`نجح: ${res.succeeded} · فشل: ${res.failed}`);
                    },
                    { reload: ["users"], invalidate: ["audit", "analytics"] },
                  );
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>تأكيد التنفيذ</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <PlayerDetailModal
        userId={detailUserId}
        isSuperAdmin={isSuperAdmin}
        currentAdminId={currentAdmin?.id ?? null}
        onClose={() => setDetailUserId(null)}
        onChanged={() => {
          loadedScopesRef.current.delete("audit");
          loadedScopesRef.current.delete("analytics");
          void loadScopes(["users"], { force: true });
        }}
        formatDate={formatDate}
      />
    </SafeAreaView>
  );
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.filterChip, active && styles.filterChipActive]}
    >
      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.miniStat}>
      <Text style={styles.miniStatValue}>{value}</Text>
      <Text style={styles.miniStatLabel}>{label}</Text>
    </View>
  );
}

function ConfigToggle({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleTextWrap}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleDesc}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: APP_COLORS.slate, true: APP_COLORS.gold }}
        thumbColor={APP_COLORS.cream}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.deepGreen, direction: "ltr" },
  scrollContent: { padding: 12, paddingBottom: 32, gap: 11 },
  scrollContentWithSaveBar: { paddingBottom: 20 },
  centerCardWrap: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20, gap: 12 },
  loadingText: { color: APP_COLORS.mintPale, fontSize: 14, fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  guardCard: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: APP_COLORS.ink,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: "rgba(227,179,65,0.4)",
    padding: 24,
    alignItems: "center",
    gap: 12,
  },
  guardIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "rgba(227,179,65,0.16)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  guardTitle: { color: APP_COLORS.goldPale, fontSize: 20, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "center", writingDirection: "rtl" },
  guardBody: { color: APP_COLORS.mintPale, fontSize: 13.5, lineHeight: 21, textAlign: "center", writingDirection: "rtl" },
  guardButtons: { flexDirection: arabicRow(), gap: 10, marginTop: 6 },
  errorBanner: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(211,47,47,0.18)",
    borderWidth: 1,
    borderColor: APP_COLORS.dangerSoft,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  errorBannerText: { color: APP_COLORS.dangerSoft, fontSize: 12.5, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  noticeBanner: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(227,179,65,0.16)",
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  noticeBannerText: { color: APP_COLORS.goldPale, fontSize: 12.5, fontWeight: "700", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  bannerTextFlex: { flex: 1 },
  bannerCloseBtn: { padding: 4, alignItems: "center", justifyContent: "center" },
  tabLoadingBanner: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: APP_COLORS.ink,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.34)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  tabLoadingText: {
    color: APP_COLORS.goldPale,
    fontSize: 12.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  sectionCard: { backgroundColor: APP_COLORS.ink, borderRadius: 18, borderWidth: 1, borderColor: "rgba(227,179,65,0.24)", padding: 13, gap: 10 },
  sectionHeaderRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  sectionTitleGroup: { flexDirection: arabicRow(), alignItems: "center", gap: 7, flexShrink: 1 },
  countPill: {
    minWidth: 24,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.45)",
    backgroundColor: "rgba(227,179,65,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  countPillText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  configTabWrap: { gap: 14 },
  saveBarRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  saveBarText: { color: APP_COLORS.mintPale, fontSize: 12, fontWeight: "700", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  bulkBar: {
    backgroundColor: "rgba(227,179,65,0.12)",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.45)",
    padding: 10,
    gap: 8,
  },
  selectBox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: "rgba(227,179,65,0.5)",
    backgroundColor: APP_COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  selectBoxActive: {
    backgroundColor: APP_COLORS.gold,
    borderColor: APP_COLORS.gold,
  },
  selectBoxText: {
    color: APP_COLORS.night,
    fontSize: 13,
    fontWeight: "900",
  },
  volumeRow: { flexDirection: arabicRow(), alignItems: "center", gap: 10 },
  volumeValue: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", minWidth: 48, textAlign: "center" },
  sectionTitle: { color: APP_COLORS.goldPale, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.bold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  searchRow: { flexDirection: arabicRow(), gap: 6, alignItems: "center", flexWrap: "wrap" },
  searchInput: {
    flex: 1,
    minWidth: 140,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.3)",
    backgroundColor: APP_COLORS.deepGreen,
    color: APP_COLORS.cream,
    paddingHorizontal: 11,
    fontSize: 12.5,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  filterToggleBtn: {
    minHeight: 40,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.42)",
    backgroundColor: "rgba(227,179,65,0.12)",
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  filterToggleBtnActive: {
    backgroundColor: APP_COLORS.gold,
    borderColor: APP_COLORS.gold,
  },
  filterToggleText: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  filterToggleTextActive: { color: APP_COLORS.night, fontWeight: "900" },
  filterPanel: {
    backgroundColor: APP_COLORS.deepGreen,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.2)",
    padding: 10,
    gap: 9,
  },
  resetFilterBtn: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(245,152,146,0.4)",
    backgroundColor: "rgba(211,47,47,0.12)",
  },
  resetFilterBtnText: { color: APP_COLORS.dangerSoft, fontSize: 11.5, fontWeight: "800", writingDirection: "rtl" },
  activeFilterSummary: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: "rgba(227,179,65,0.12)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.34)",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  activeFilterSummaryText: { flex: 1, color: APP_COLORS.goldPale, fontSize: 11.5, fontWeight: "700", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  clearFilterPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: "rgba(255,248,231,0.12)" },
  clearFilterPillText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  ltrInput: { textAlign: "right", writingDirection: "ltr" },
  filterGroup: { flexDirection: arabicRow(), alignItems: "center", gap: 8, flexWrap: "wrap" },
  filterLabel: { color: APP_COLORS.mint, fontSize: 12, fontWeight: "700", writingDirection: "rtl" },
  filterRow: { flexDirection: arabicRow(), gap: 7, flexWrap: "wrap", flex: 1 },
  filterChip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.2)",
    backgroundColor: APP_COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  filterChipActive: { backgroundColor: "rgba(227,179,65,0.2)", borderColor: APP_COLORS.gold },
  filterChipText: { color: APP_COLORS.mintPale, fontSize: 11.5, fontWeight: "700", writingDirection: "rtl" },
  filterChipTextActive: { color: APP_COLORS.goldPale, fontWeight: "900" },
  emptyText: { color: APP_COLORS.mint, fontSize: 13, textAlign: "center", paddingVertical: 18, writingDirection: "rtl" },
  userList: { gap: 10 },
  userCard: { backgroundColor: APP_COLORS.deepGreen, borderRadius: 16, borderWidth: 1, borderColor: "rgba(180,214,199,0.2)", padding: 12, gap: 8 },
  userCardSuspended: { borderColor: "rgba(245,152,146,0.5)" },
  userCardSelected: { borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.08)" },
  userHeaderRow: { flexDirection: arabicRow(), alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  userIdentity: { flex: 1, minWidth: 0, alignItems: "flex-end" },
  userName: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl", maxWidth: "100%" },
  userHandle: { color: APP_COLORS.goldPale, fontSize: 11.5, writingDirection: "ltr", maxWidth: "100%" },
  badgeRow: { flexDirection: arabicRow(), flexWrap: "wrap", justifyContent: "flex-start", gap: 5 },
  extraBadgeRow: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 5 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  badgeGold: { borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.18)" },
  badgeNeutral: { borderColor: "rgba(180,214,199,0.28)", backgroundColor: "rgba(180,214,199,0.08)" },
  badgeActive: { borderColor: "rgba(180,214,199,0.45)", backgroundColor: "rgba(22,98,74,0.42)" },
  badgeDanger: { borderColor: APP_COLORS.dangerSoft, backgroundColor: "rgba(211,47,47,0.2)" },
  badgeText: { color: APP_COLORS.mintPale, fontSize: 10.5, fontWeight: "800", writingDirection: "rtl" },
  badgeTextGold: { color: APP_COLORS.goldPale },
  badgeTextDanger: { color: APP_COLORS.dangerSoft },
  userMetaWrap: { gap: 2, alignItems: "flex-end" },
  userMeta: { color: APP_COLORS.mint, fontSize: 11.5, textAlign: rtlTextAlign(), maxWidth: "100%" },
  userStatsRow: { flexDirection: arabicRow(), gap: 5, flexWrap: "nowrap" },
  miniStat: { flex: 1, minWidth: 0, backgroundColor: APP_COLORS.ink, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 3, alignItems: "center" },
  miniStatValue: { color: APP_COLORS.cream, fontSize: 12.5, fontWeight: "900" },
  miniStatLabel: { color: APP_COLORS.mint, fontSize: 9.5, marginTop: 1, writingDirection: "rtl" },
  suspensionReasonText: { color: APP_COLORS.dangerSoft, fontSize: 11.5, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  userActionRow: { flexDirection: arabicRow(), gap: 6, flexWrap: "wrap", marginTop: 2 },
  actionBtn: { minHeight: 34, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: "rgba(227,179,65,0.42)", backgroundColor: "rgba(227,179,65,0.12)", alignItems: "center", justifyContent: "center" },
  actionBtnPrimary: { borderColor: APP_COLORS.gold, backgroundColor: APP_COLORS.gold, paddingHorizontal: 12 },
  actionBtnWarn: { borderColor: "rgba(245,152,146,0.5)", backgroundColor: "rgba(211,47,47,0.12)" },
  actionBtnSuccess: { borderColor: "rgba(180,214,199,0.5)", backgroundColor: "rgba(22,98,74,0.45)" },
  actionBtnDanger: { borderColor: APP_COLORS.danger, backgroundColor: "rgba(211,47,47,0.22)" },
  actionBtnDisabled: { opacity: 0.35 },
  actionBtnText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  actionBtnTextPrimary: { color: APP_COLORS.night, fontWeight: "900" },
  actionBtnTextSuccess: { color: APP_COLORS.mintPale },
  actionBtnTextDanger: { color: APP_COLORS.dangerSoft },
  loadMoreBtn: { minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: "rgba(227,179,65,0.45)", alignItems: "center", justifyContent: "center", marginTop: 4 },
  subLabel: { color: APP_COLORS.goldPale, fontSize: 12.5, fontWeight: "800", textAlign: rtlTextAlign(), marginTop: 8, writingDirection: "rtl" },
  toggleRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,248,231,0.1)" },
  toggleTextWrap: { flex: 1, alignItems: "flex-end" },
  toggleLabel: { color: APP_COLORS.cream, fontSize: 13.5, fontWeight: "800", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  toggleDesc: { color: APP_COLORS.mint, fontSize: 11.5, lineHeight: 17, textAlign: rtlTextAlign(), marginTop: 2, writingDirection: "rtl" },
  saveConfigBtn: { marginTop: 12 },
  auditList: { gap: 8 },
  auditCard: { backgroundColor: APP_COLORS.deepGreen, borderRadius: 14, borderWidth: 1, borderColor: "rgba(180,214,199,0.18)", padding: 11, gap: 4 },
  auditHeader: { flexDirection: arabicRow(), justifyContent: "space-between", alignItems: "center", gap: 8 },
  auditAction: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  auditTime: { color: APP_COLORS.mint, fontSize: 10.5 },
  auditMeta: { color: APP_COLORS.mintPale, fontSize: 11.5, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  auditDetails: { color: APP_COLORS.mint, fontSize: 10.5, textAlign: "right", writingDirection: "ltr" },
  primaryBtn: { minHeight: 42, paddingHorizontal: 18, borderRadius: 12, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center" },
  primaryBtnCompact: { minHeight: 42, paddingHorizontal: 14, borderRadius: 12, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center" },
  primaryBtnText: { color: APP_COLORS.night, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  secondaryBtn: { minHeight: 42, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,248,231,0.28)", backgroundColor: "rgba(255,248,231,0.08)", alignItems: "center", justifyContent: "center" },
  secondaryBtnCompact: { minHeight: 36, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: "rgba(227,179,65,0.4)", backgroundColor: "rgba(227,179,65,0.12)", alignItems: "center", justifyContent: "center" },
  secondaryBtnText: { color: APP_COLORS.cream, fontSize: 12.5, fontWeight: "800", writingDirection: "rtl" },
  dangerSolidBtn: { backgroundColor: APP_COLORS.danger },
  dangerSolidBtnText: { color: APP_COLORS.cream, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  modalWrap: { flex: 1, justifyContent: "center", alignItems: "center", padding: 18 },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.72)" },
  modalSheet: { width: "100%", maxWidth: 420, backgroundColor: APP_COLORS.ink, borderRadius: 20, borderWidth: 1.5, borderColor: "rgba(227,179,65,0.45)", padding: 18, gap: 12 },
  modalTitle: { color: APP_COLORS.goldPale, fontSize: 17, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  modalBody: { color: APP_COLORS.mintPale, fontSize: 13, lineHeight: 19, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  modalButtons: { flexDirection: arabicRow(), gap: 10, marginTop: 4 },
});
