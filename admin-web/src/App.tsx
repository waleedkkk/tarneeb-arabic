import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  formatAdminHandle,
  getAdminTabMeta,
  getAdminTabScopes,
  getVisibleAdminGroups,
  getVisibleAdminTabs,
  type AdminDataScope,
  type AdminTabId,
} from "../../components/admin/admin-format";
import { ROLE_LABELS, isStaffRole, isSuperAdminRole, type UserRole } from "../../shared/admin-rbac";
import type { GameAdminConfig, PublicMusicTrack } from "../../shared/game-admin-config";
import { AdminIcon } from "./components/Icons";
import { LoginGate } from "./components/LoginGate";
import { QuickSearchModal } from "./components/QuickSearchModal";
import { SectionsDrawer } from "./components/SectionsDrawer";
import { StickySaveBar } from "./components/StickySaveBar";
import { DesktopSidebar, MobileTabStrip } from "./components/TabStrip";
import { TopBar } from "./components/TopBar";
import type { AdminJumpRequest, AdminQuickSearchItem } from "./lib/quick-search";
import {
  applyAdminThemeToDocument,
  readStoredResolvedAdminTheme,
  resolveAdminTheme,
  type ResolvedAdminTheme,
} from "./lib/admin-theme";
import { logoutAdmin } from "./lib/auth-api";
import { errorMessage } from "./lib/format";
import { parseTabFromPathname, syncBrowserPath } from "./lib/routing";
import {
  formatUpdatedAgoArabic,
  getTabLastUpdatedAt,
  planScopeLoad,
} from "./lib/scope-cache";
import {
  adminApi,
  type ActiveRoomsData,
  type AdminAnalyticsData,
  type AdminCrashSummaryData,
  type AdminDiagnosticsData,
  type AdminMediaAssetItem,
  type AdminTelemetrySummaryData,
  type AdminUser,
  type AuditLogs,
  type ConfigHistoryEntry,
  type GameConfigWithMeta,
  type OverviewData,
  type SeasonList,
} from "./lib/trpc";
import { UsersTab, type RoleFilter, type StatusFilter } from "./tabs/UsersTab";

const AnalyticsTab = lazy(() => import("./tabs/AnalyticsTab"));
const RoomsTab = lazy(() => import("./tabs/RoomsTab"));
const AuditTab = lazy(() => import("./tabs/AuditTab"));
const GameConfigTab = lazy(() => import("./tabs/GameConfigTab"));
const UiBrandingTab = lazy(() => import("./tabs/UiBrandingTab"));
const AudioMediaTab = lazy(() => import("./tabs/AudioMediaTab"));
const ProgressionTab = lazy(() => import("./tabs/ProgressionTab"));
const ContentPersonasTab = lazy(() => import("./tabs/ContentPersonasTab"));
const SystemHistoryTab = lazy(() => import("./tabs/SystemHistoryTab"));
const ChatInsightsTab = lazy(() => import("./tabs/ChatInsightsTab"));
const PlayerDetailDrawer = lazy(() => import("./components/PlayerDetailDrawer"));

type ScreenState = "loading" | "login" | "denied" | "ready" | "error";

interface CurrentAdmin {
  id: number;
  username: string | null;
  name: string | null;
  role: UserRole;
}

function TabSuspenseFallback() {
  return (
    <div className="adm-banner adm-banner-loading" role="status">
      <div className="adm-spinner" />
      <span>جارٍ تحميل القسم…</span>
    </div>
  );
}

export function App() {
  const [screenState, setScreenState] = useState<ScreenState>("loading");
  const [activeTab, setActiveTab] = useState<AdminTabId>(() =>
    typeof window !== "undefined" ? parseTabFromPathname(window.location.pathname) : "users",
  );
  const activeTabRef = useRef<AdminTabId>(activeTab);
  const [chatRefreshNonce, setChatRefreshNonce] = useState(0);
  activeTabRef.current = activeTab;

  const bootstrappedRef = useRef(false);
  const scopeLoadedAtRef = useRef<Map<AdminDataScope, number>>(new Map());
  const inFlightScopesRef = useRef<Set<AdminDataScope>>(new Set());
  const customNoticeRef = useRef(false);

  const [tabLoading, setTabLoading] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const [scopeTimestamps, setScopeTimestamps] = useState<Partial<Record<AdminDataScope, number>>>({});
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [jumpTarget, setJumpTarget] = useState<({ tab: AdminTabId } & AdminJumpRequest) | null>(null);
  const jumpSeqRef = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noticeItem, setNoticeItem] = useState<{ id: number; text: string } | null>(null);
  const noticeSeqRef = useRef(0);

  const [currentAdmin, setCurrentAdmin] = useState<CurrentAdmin | null>(null);
  const [deniedUser, setDeniedUser] = useState<{ name: string | null; username: string | null } | null>(null);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [telemetrySummary, setTelemetrySummary] = useState<AdminTelemetrySummaryData | null>(null);
  const [crashSummary, setCrashSummary] = useState<AdminCrashSummaryData | null>(null);
  const [telemetryDays, setTelemetryDays] = useState<7 | 14 | 30>(14);
  const telemetryDaysRef = useRef<7 | 14 | 30>(14);
  const [diagnostics, setDiagnostics] = useState<AdminDiagnosticsData | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const searchRef = useRef("");
  const statusRef = useRef<StatusFilter>("all");
  const roleRef = useRef<RoleFilter>("all");

  const [detailUserId, setDetailUserId] = useState<number | null>(null);
  const [activeRooms, setActiveRooms] = useState<ActiveRoomsData | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogs>([]);

  // Shared LiveOps config state (schema loaded lazily to keep zod out of initial bundle).
  const [config, setConfig] = useState<GameAdminConfig | null>(null);
  const configLoadedRef = useRef(false);
  const [adminTheme, setAdminTheme] = useState<ResolvedAdminTheme>(() =>
    readStoredResolvedAdminTheme(),
  );
  useEffect(() => {
    let cancelled = false;
    void adminApi.tarneeb.getPublicConfig
      .query()
      .then((res) => {
        if (cancelled || configLoadedRef.current) return;
        const remoteTheme = res?.defaults?.appTheme;
        if (typeof remoteTheme === "string") {
          setAdminTheme(resolveAdminTheme(remoteTheme));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(() => {
    if (!config) return;
    configLoadedRef.current = true;
    setAdminTheme(resolveAdminTheme(config.defaults.appTheme));
  }, [config]);
  useEffect(() => {
    applyAdminThemeToDocument(adminTheme);
  }, [adminTheme]);
  const [savedConfigSnapshot, setSavedConfigSnapshot] = useState<GameAdminConfig | null>(null);
  const [configVersion, setConfigVersion] = useState(1);
  const [configUpdatedAt, setConfigUpdatedAt] = useState<Date | string | null>(null);
  const [configHistory, setConfigHistory] = useState<ConfigHistoryEntry[]>([]);
  const [seasons, setSeasons] = useState<SeasonList>([]);
  const [musicTracks, setMusicTracks] = useState<PublicMusicTrack[]>([]);
  const [mediaAssets, setMediaAssets] = useState<AdminMediaAssetItem[]>([]);
  const [mediaTotalBytes, setMediaTotalBytes] = useState(0);

  const [blockedWordsDraft, setBlockedWordsDraft] = useState("");
  const [maxRoomsDraft, setMaxRoomsDraft] = useState("");
  const [shortCodeTtlDraft, setShortCodeTtlDraft] = useState("");
  const [chatMinIntervalDraft, setChatMinIntervalDraft] = useState("");
  const [chatMaxWindowDraft, setChatMaxWindowDraft] = useState("");
  const [bootTipsDraft, setBootTipsDraft] = useState("");
  const [bootOverlayMsDraft, setBootOverlayMsDraft] = useState("");

  const isSuperAdmin = isSuperAdminRole(currentAdmin?.role);

  const setNotice = useCallback((message: string | null) => {
    if (!message) {
      setNoticeItem(null);
      return;
    }
    noticeSeqRef.current += 1;
    setNoticeItem({ id: noticeSeqRef.current, text: message });
  }, []);

  useEffect(() => {
    if (!noticeItem) return;
    const timer = window.setTimeout(() => {
      setNoticeItem((current) => (current?.id === noticeItem.id ? null : current));
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [noticeItem]);

  useEffect(() => {
    if (screenState !== "ready") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuickSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [screenState]);

  const pushNotice = useCallback((message: string) => {
    customNoticeRef.current = true;
    setError(null);
    setNotice(message);
  }, [setNotice]);

  const pushError = useCallback((message: string) => {
    setNotice(null);
    setError(message);
  }, [setNotice]);

  const applySavedConfig = useCallback((savedConfig: GameConfigWithMeta) => {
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

  const markScopeLoaded = useCallback((scope: AdminDataScope) => {
    const ts = Date.now();
    scopeLoadedAtRef.current.set(scope, ts);
    setScopeTimestamps((current) => ({ ...current, [scope]: ts }));
  }, []);

  const invalidateScopes = useCallback((scopes: readonly AdminDataScope[]) => {
    if (scopes.length === 0) return;
    for (const scope of scopes) {
      scopeLoadedAtRef.current.delete(scope);
    }
    setScopeTimestamps((current) => {
      const next = { ...current };
      for (const scope of scopes) delete next[scope];
      return next;
    });
  }, []);

  const clearClientScopeCache = useCallback(() => {
    scopeLoadedAtRef.current.clear();
    setScopeTimestamps({});
  }, []);

  useEffect(() => {
    if (screenState !== "ready") return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [screenState]);

  /**
   * حفظ معجم الدردشة يتم عبر مسار مستقل؛ ندمجه في المسودة واللقطة المحفوظة معًا
   * حتى لا يكتب حفظ إعدادات لاحق فوقه بنسخة قديمة، ودون المساس بتعديلات أخرى غير محفوظة.
   */
  const applyLexiconSaved = useCallback(
    (lexicon: GameAdminConfig["content"]["chatLexicon"], version: number) => {
      const patch = (current: GameAdminConfig | null) =>
        current ? { ...current, content: { ...current.content, chatLexicon: lexicon } } : current;
      setConfig(patch);
      setSavedConfigSnapshot(patch);
      if (version > 0) setConfigVersion(version);
      invalidateScopes(["history", "audit", "analytics"]);
    },
    [invalidateScopes],
  );

  /**
   * حفظ إعدادات الردهة الحيّة والمحاكاة من تبويب الغرف يتم عبر مسار مستقل؛
   * ندمجه في المسودة واللقطة المحفوظة معًا حتى لا يعيده حفظ لاحق من تبويب آخر.
   */
  const applyLobbyConfigSaved = useCallback(
    (saved: GameConfigWithMeta) => {
      const { version: savedVersion, updatedAt: savedUpdatedAt, ...savedFields } = saved;
      const patch = (current: GameAdminConfig | null) =>
        current
          ? {
              ...current,
              features: {
                ...current.features,
                livingLobbyEnabled: savedFields.features.livingLobbyEnabled,
              },
              lobbySimulation: savedFields.lobbySimulation,
            }
          : savedFields;
      setConfig(patch);
      setSavedConfigSnapshot(patch);
      if (savedVersion > 0) setConfigVersion(savedVersion);
      if (savedUpdatedAt !== undefined) setConfigUpdatedAt(savedUpdatedAt ?? null);
      invalidateScopes(["history", "audit"]);
    },
    [invalidateScopes],
  );

  const roomsConfigProp = useMemo<GameConfigWithMeta | undefined>(() => {
    if (!savedConfigSnapshot) return undefined;
    return {
      ...savedConfigSnapshot,
      version: configVersion,
      updatedAt:
        configUpdatedAt instanceof Date
          ? configUpdatedAt
          : configUpdatedAt
            ? new Date(configUpdatedAt)
            : null,
    };
  }, [savedConfigSnapshot, configVersion, configUpdatedAt]);

  const loadUsers = useCallback(async (append = false, cursor?: number | null) => {
    const page = await adminApi.admin.listUsers.query({
      search: searchRef.current.trim() || undefined,
      status: statusRef.current,
      role: roleRef.current,
      cursor: append ? cursor ?? undefined : undefined,
      limit: 25,
    });
    setUsers((current) => (append ? [...current, ...page.items] : page.items));
    setNextCursor(page.nextCursor);
  }, []);

  const loadScopes = useCallback(
    async (
      requestedScopes: readonly AdminDataScope[],
      options?: { force?: boolean; showInlineLoader?: boolean },
    ) => {
      const force = Boolean(options?.force);
      const { toFetch, isBackgroundRevalidate } = planScopeLoad(
        requestedScopes,
        scopeLoadedAtRef.current,
        inFlightScopesRef.current,
        { force },
      );
      if (toFetch.length === 0) return;

      for (const scope of toFetch) inFlightScopesRef.current.add(scope);
      const useInlineLoader = Boolean(options?.showInlineLoader);
      if (isBackgroundRevalidate) {
        setRevalidating(true);
      } else if (useInlineLoader) {
        setTabLoading(true);
      } else {
        setBusy(true);
      }
      if (!isBackgroundRevalidate) setError(null);

      try {
        const tasks: Promise<void>[] = [];
        for (const scope of toFetch) {
          if (scope === "users") {
            tasks.push(
              Promise.all([
                adminApi.admin.overview.query(force ? { bypassCache: true } : undefined),
                adminApi.admin.listUsers.query({
                  search: searchRef.current.trim() || undefined,
                  status: statusRef.current,
                  role: roleRef.current,
                  limit: 25,
                }),
              ]).then(([ov, page]) => {
                setOverview(ov);
                setUsers(page.items);
                setNextCursor(page.nextCursor);
                markScopeLoaded("users");
              }),
            );
          } else if (scope === "analytics") {
            tasks.push(
              Promise.all([
                adminApi.admin.getAnalytics.query(force ? { bypassCache: true } : undefined).catch(() => null),
                adminApi.admin.getDiagnosticsSummary.query().catch(() => null),
                adminApi.admin.getTelemetrySummary
                  .query({ days: telemetryDaysRef.current, bypassCache: force || undefined })
                  .catch(() => null),
                adminApi.admin.getCrashSummary
                  .query({ days: telemetryDaysRef.current, bypassCache: force || undefined })
                  .catch(() => null),
              ]).then(([analyticsData, diagnosticsData, telemetryData, crashData]) => {
                setAnalytics(analyticsData);
                setDiagnostics(diagnosticsData);
                setTelemetrySummary(telemetryData);
                setCrashSummary(crashData);
                markScopeLoaded("analytics");
              }),
            );
          } else if (scope === "config") {
            tasks.push(
              adminApi.admin.getGameConfig.query().then((savedConfig) => {
                applySavedConfig(savedConfig);
                markScopeLoaded("config");
              }),
            );
          } else if (scope === "seasons") {
            tasks.push(
              adminApi.admin.listLeaderboardSeasons.query({ limit: 20 }).then((seasonList) => {
                setSeasons(seasonList);
                markScopeLoaded("seasons");
              }),
            );
          } else if (scope === "rooms") {
            tasks.push(
              adminApi.admin.listActiveRooms.query().then((roomsData) => {
                setActiveRooms(roomsData);
                markScopeLoaded("rooms");
              }),
            );
          } else if (scope === "history") {
            tasks.push(
              adminApi.admin.listConfigHistory.query({ limit: 25 }).then((historyData) => {
                setConfigHistory(historyData);
                markScopeLoaded("history");
              }),
            );
          } else if (scope === "music") {
            tasks.push(
              adminApi.admin.listMusicTracks.query().then((tracksData) => {
                setMusicTracks(tracksData);
                markScopeLoaded("music");
              }),
            );
          } else if (scope === "media") {
            tasks.push(
              adminApi.admin.listMediaAssets.query().then((mediaData) => {
                setMediaAssets(mediaData.items);
                setMediaTotalBytes(mediaData.totalBytes);
                markScopeLoaded("media");
              }),
            );
          } else if (scope === "audit") {
            tasks.push(
              adminApi.admin.listAuditLogs.query({ limit: 50 }).then((logs) => {
                setAuditLogs(logs);
                markScopeLoaded("audit");
              }),
            );
          }
        }
        await Promise.all(tasks);
      } catch (cause) {
        if (!isBackgroundRevalidate) setError(errorMessage(cause));
      } finally {
        for (const scope of toFetch) inFlightScopesRef.current.delete(scope);
        if (isBackgroundRevalidate) {
          if (inFlightScopesRef.current.size === 0) setRevalidating(false);
        } else if (useInlineLoader) {
          if (inFlightScopesRef.current.size === 0) setTabLoading(false);
        } else {
          setBusy(false);
        }
      }
    },
    [applySavedConfig, markScopeLoaded],
  );

  const bootstrapAdmin = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      const [currentUser, ov, page] = await Promise.all([
        adminApi.auth.me.query(),
        adminApi.admin.overview.query().catch(() => null),
        adminApi.admin.listUsers
          .query({
            search: searchRef.current.trim() || undefined,
            status: statusRef.current,
            role: roleRef.current,
            limit: 25,
          })
          .catch(() => null),
      ]);

      if (!currentUser) {
        setCurrentAdmin(null);
        setDeniedUser(null);
        setScreenState("login");
        return;
      }

      if (!isStaffRole(currentUser.role)) {
        setCurrentAdmin(null);
        setDeniedUser({ name: currentUser.name ?? null, username: currentUser.username ?? null });
        setScreenState("denied");
        return;
      }

      const role = currentUser.role as UserRole;
      setCurrentAdmin({
        id: currentUser.id,
        username: currentUser.username ?? null,
        name: currentUser.name ?? null,
        role,
      });
      setDeniedUser(null);

      const [finalOv, finalPage] =
        ov && page
          ? [ov, page]
          : await Promise.all([
              adminApi.admin.overview.query(),
              adminApi.admin.listUsers.query({
                search: searchRef.current.trim() || undefined,
                status: statusRef.current,
                role: roleRef.current,
                limit: 25,
              }),
            ]);

      setOverview(finalOv);
      setUsers(finalPage.items);
      setNextCursor(finalPage.nextCursor);
      markScopeLoaded("users");
      bootstrappedRef.current = true;

      let initialTab = activeTabRef.current;
      if (!isSuperAdminRole(role) && getAdminTabMeta(initialTab).superAdminOnly) {
        initialTab = "users";
        activeTabRef.current = "users";
        setActiveTab("users");
        syncBrowserPath("users", true);
      }

      setScreenState("ready");

      if (initialTab !== "users") {
        void loadScopes(getAdminTabScopes(initialTab), { showInlineLoader: true });
      }
    } catch (cause) {
      setError(errorMessage(cause));
      setScreenState("error");
    } finally {
      setBusy(false);
    }
  }, [loadScopes, markScopeLoaded]);

  useEffect(() => {
    void bootstrapAdmin();
  }, [bootstrapAdmin]);

  useEffect(() => {
    const onPopState = () => {
      const nextTab = parseTabFromPathname(window.location.pathname);
      if (!isSuperAdminRole(currentAdmin?.role) && getAdminTabMeta(nextTab).superAdminOnly) {
        syncBrowserPath("users", true);
        activeTabRef.current = "users";
        setJumpTarget(null);
        setActiveTab("users");
        return;
      }
      activeTabRef.current = nextTab;
      setJumpTarget(null);
      setActiveTab(nextTab);
      if (bootstrappedRef.current) {
        void loadScopes(getAdminTabScopes(nextTab), { force: false, showInlineLoader: true });
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [currentAdmin?.role, loadScopes]);

  const handleSelectTab = (nextTab: AdminTabId) => {
    activeTabRef.current = nextTab;
    setJumpTarget(null);
    setActiveTab(nextTab);
    setSectionsOpen(false);
    syncBrowserPath(nextTab);
    window.scrollTo({ top: 0, behavior: "smooth" });
    void loadScopes(getAdminTabScopes(nextTab), { force: false, showInlineLoader: true });
  };

  const handleJumpTo = (target: { tab: AdminTabId; subTab?: string; sectionId?: string }) => {
    jumpSeqRef.current += 1;
    handleSelectTab(target.tab);
    setJumpTarget({
      tab: target.tab,
      subTab: target.subTab,
      sectionId: target.sectionId,
      nonce: jumpSeqRef.current,
    });
  };

  const handleQuickSearchSelect = (item: AdminQuickSearchItem) => {
    handleJumpTo({ tab: item.tab, subTab: item.subTab, sectionId: item.sectionId });
  };

  const refreshActiveTab = async () => {
    if (!bootstrappedRef.current) {
      await bootstrapAdmin();
      return;
    }
    if (activeTabRef.current === "chat") {
      setChatRefreshNonce((value) => value + 1);
      return;
    }
    await loadScopes(getAdminTabScopes(activeTabRef.current), { force: true });
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logoutAdmin();
    } catch {
      // ignore cookie-clear failure and return to login gate
    } finally {
      bootstrappedRef.current = false;
      clearClientScopeCache();
      inFlightScopesRef.current.clear();
      setRevalidating(false);
      setCurrentAdmin(null);
      setDeniedUser(null);
      setDetailUserId(null);
      setOverview(null);
      setUsers([]);
      setNotice(null);
      setError(null);
      setScreenState("login");
      setBusy(false);
    }
  };

  const runAction = async (
    successText: string,
    action: () => Promise<unknown>,
    opts?: { reload?: readonly AdminDataScope[]; invalidate?: readonly AdminDataScope[] },
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    customNoticeRef.current = false;
    try {
      await action();
      if (!customNoticeRef.current) {
        setNotice(successText);
      }
      const reloadScopes = opts?.reload ?? getAdminTabScopes(activeTabRef.current);
      const baseInvalidate = opts?.invalidate ?? ["audit"];
      const extraInvalidate: AdminDataScope[] = reloadScopes.includes("users") ? ["analytics"] : [];
      const toInvalidate = [...baseInvalidate, ...extraInvalidate].filter(
        (scope) => !reloadScopes.includes(scope),
      );
      invalidateScopes(toInvalidate);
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

  const handleLoadMoreUsers = async (cursor: number) => {
    setBusy(true);
    setError(null);
    try {
      await loadUsers(true, cursor);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const saveConfig = async () => {
    if (!config) return;
    const cfgMod = await import("../../shared/game-admin-config");
    const maxConcurrentRooms = cfgMod.parseDraftIntInRange(maxRoomsDraft, 1, 1000);
    if (maxConcurrentRooms === null) {
      setError("الحد الأقصى للغرف النشطة يجب أن يكون رقمًا صحيحًا بين 1 و1000.");
      return;
    }
    const shortCodeTtlMinutes = cfgMod.parseDraftIntInRange(shortCodeTtlDraft, 5, 180);
    if (shortCodeTtlMinutes === null) {
      setError("عمر رمز الدعوة القصير يجب أن يكون رقمًا صحيحًا بين 5 و180 دقيقة.");
      return;
    }
    const friendChatMinIntervalMs = cfgMod.parseDraftIntInRange(chatMinIntervalDraft, 500, 15_000);
    if (friendChatMinIntervalMs === null) {
      setError("أدنى فاصل بين رسالتين يجب أن يكون رقمًا صحيحًا بين 500 و15000 مللي ثانية.");
      return;
    }
    const friendChatMaxPerWindow = cfgMod.parseDraftIntInRange(chatMaxWindowDraft, 1, 20);
    if (friendChatMaxPerWindow === null) {
      setError("أقصى رسائل في النافذة يجب أن يكون رقمًا صحيحًا بين 1 و20.");
      return;
    }
    const inAppOverlayMinMs = cfgMod.parseDraftIntInRange(bootOverlayMsDraft, 0, 2500);
    if (inAppOverlayMinMs === null) {
      setError("مدة طبقة التحميل داخل التطبيق يجب أن تكون رقمًا صحيحًا بين 0 و2500 مللي ثانية.");
      return;
    }
    const nextConfig: GameAdminConfig = {
      ...config,
      limits: { maxConcurrentRooms, shortCodeTtlMinutes },
      moderation: {
        blockedWords: cfgMod.parseBlockedWordsDraft(blockedWordsDraft),
        friendChatMinIntervalMs,
        friendChatMaxPerWindow,
      },
      ui: {
        ...config.ui,
        bootSplash: {
          ...config.ui.bootSplash,
          loadingTips: cfgMod.parseLinesDraft(bootTipsDraft, 20, 140),
          inAppOverlayMinMs,
        },
      },
    };
    const parsed = cfgMod.gameAdminConfigSchema.safeParse(nextConfig);
    if (!parsed.success) {
      setError("صيغة بعض حقول الإعدادات غير صالحة — تحقق من التواريخ (ISO)، الروابط (https://)، أرقام الإصدار (X.Y.Z)، أو لون Hex (#RRGGBB).");
      return;
    }
    setConfig(parsed.data);
    const mutatePayload =
      typeof configVersion === "number" && configVersion > 0
        ? { ...parsed.data, expectedVersion: configVersion }
        : parsed.data;
    await runAction(
      "تم حفظ إعدادات اللعبة العامة بنجاح.",
      () => adminApi.admin.updateGameConfig.mutate(mutatePayload),
      { reload: ["config", "history"], invalidate: ["audit"] },
    );
  };

  const discardUnsavedChanges = () => {
    if (!savedConfigSnapshot) return;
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
    config !== null &&
    savedConfigSnapshot !== null &&
    (JSON.stringify(config) !== JSON.stringify(savedConfigSnapshot) ||
      blockedWordsDraft !== savedConfigSnapshot.moderation.blockedWords.join("\n") ||
      maxRoomsDraft !== String(savedConfigSnapshot.limits.maxConcurrentRooms) ||
      shortCodeTtlDraft !== String(savedConfigSnapshot.limits.shortCodeTtlMinutes) ||
      chatMinIntervalDraft !== String(savedConfigSnapshot.moderation.friendChatMinIntervalMs) ||
      chatMaxWindowDraft !== String(savedConfigSnapshot.moderation.friendChatMaxPerWindow) ||
      bootTipsDraft !== savedConfigSnapshot.ui.bootSplash.loadingTips.join("\n") ||
      bootOverlayMsDraft !== String(savedConfigSnapshot.ui.bootSplash.inAppOverlayMinMs));

  const handleRollbackConfig = async (historyId: number, reason: string) => {
    await runAction(
      "تمت استعادة النسخة السابقة وحفظ نسخة احتياطية قبل الاسترجاع.",
      () => adminApi.admin.rollbackConfig.mutate({ historyId, reason }),
      { reload: ["config", "history"], invalidate: ["audit"] },
    );
  };

  if (screenState === "loading") {
    return (
      <div className="adm-auth-wrap" role="status" aria-live="polite">
        <div className="adm-spinner adm-spinner-lg" />
        <p className="adm-auth-sub" style={{ marginTop: 12 }}>
          جارٍ التحقق من صلاحيات الإدارة…
        </p>
      </div>
    );
  }

  if (screenState === "login" || screenState === "denied") {
    return (
      <LoginGate
        mode={screenState}
        currentUserLabel={deniedUser?.name}
        currentUsername={deniedUser?.username}
        onAuthenticated={() => {
          setScreenState("loading");
          void bootstrapAdmin();
        }}
        onSwitchToLogin={() => {
          setDeniedUser(null);
          setScreenState("login");
        }}
      />
    );
  }

  if (screenState === "error") {
    return (
      <div className="adm-auth-wrap">
        <div className="adm-auth-card">
          <div className="adm-auth-badge">
            <AdminIcon name="lock" size={24} />
          </div>
          <h1 className="adm-auth-title">تعذر تحميل لوحة الإدارة</h1>
          <p className="adm-auth-sub">{error ?? "تحقق من الاتصال بالخادم ثم أعد المحاولة."}</p>
          <button
            type="button"
            className="adm-btn adm-btn-primary"
            onClick={() => {
              setScreenState("loading");
              void bootstrapAdmin();
            }}
          >
            إعادة المحاولة
          </button>
          <a href="/" className="adm-btn adm-btn-secondary">
            العودة إلى اللعبة
          </a>
        </div>
      </div>
    );
  }

  const visibleTabs = getVisibleAdminTabs(isSuperAdmin);
  const visibleGroups = getVisibleAdminGroups(isSuperAdmin);
  const activeTabMeta = getAdminTabMeta(activeTab);
  const activeTabScopes = getAdminTabScopes(activeTab);
  const activeTabUpdatedAt = getTabLastUpdatedAt(activeTabScopes, scopeTimestamps);
  const activeFreshnessLabel = formatUpdatedAgoArabic(activeTabUpdatedAt, clockNow);
  const adminHandleText = currentAdmin?.username
    ? formatAdminHandle(currentAdmin.username)
    : currentAdmin?.name ?? "المدير";

  return (
    <div className="adm-app">
      <TopBar
        roleLabel={currentAdmin ? ROLE_LABELS[currentAdmin.role] : "مشرف"}
        adminHandle={adminHandleText}
        activeTabLabel={activeTabMeta.label}
        freshnessLabel={activeFreshnessLabel}
        revalidating={revalidating}
        busy={busy || tabLoading}
        isConfigDirty={isSuperAdmin && isConfigDirty}
        onOpenSections={() => setSectionsOpen(true)}
        onOpenQuickSearch={() => setQuickSearchOpen(true)}
        onRefresh={() => void refreshActiveTab()}
        onLogout={() => void handleLogout()}
      />

      <MobileTabStrip tabs={visibleTabs} activeTab={activeTab} onSelectTab={handleSelectTab} />

      <div className="adm-toast-viewport" aria-live="polite">
        {error ? (
          <div className="adm-toast adm-toast-error" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="adm-icon-btn"
              aria-label="إخفاء رسالة الخطأ"
              onClick={() => setError(null)}
            >
              <AdminIcon name="close" size={14} />
            </button>
          </div>
        ) : null}

        {noticeItem ? (
          <div key={noticeItem.id} className="adm-toast adm-toast-notice" role="status">
            <span>{noticeItem.text}</span>
            <button
              type="button"
              className="adm-icon-btn"
              aria-label="إخفاء التنبيه"
              onClick={() => setNotice(null)}
            >
              <AdminIcon name="close" size={14} />
            </button>
          </div>
        ) : null}
      </div>

      <div className="adm-body">
        <DesktopSidebar groups={visibleGroups} activeTab={activeTab} onSelectTab={handleSelectTab} />

        <main className={`adm-main${isSuperAdmin && isConfigDirty ? " adm-has-savebar" : ""}`}>
          {tabLoading ? (
            <div className="adm-banner adm-banner-loading" role="status">
              <div className="adm-spinner" />
              <span>جارٍ تحميل بيانات القسم…</span>
            </div>
          ) : null}

          {activeTab === "users" ? (
            <UsersTab
              overview={overview}
              users={users}
              nextCursor={nextCursor}
              search={search}
              statusFilter={statusFilter}
              roleFilter={roleFilter}
              currentAdminId={currentAdmin?.id ?? null}
              isSuperAdmin={isSuperAdmin}
              busy={busy}
              onChangeSearch={setSearch}
              onChangeStatusFilter={setStatusFilter}
              onChangeRoleFilter={setRoleFilter}
              onApplyFilters={applySearchAndFilters}
              onLoadMore={handleLoadMoreUsers}
              onOpenDetail={(id) => setDetailUserId(id)}
              onRunAction={runAction}
              onNotify={pushNotice}
              onError={pushError}
              onSetBusy={setBusy}
            />
          ) : null}

          {activeTab === "analytics" ? (
            <Suspense fallback={<TabSuspenseFallback />}>
              <AnalyticsTab
                analytics={analytics}
                diagnostics={diagnostics}
                telemetrySummary={telemetrySummary}
                crashSummary={crashSummary}
                telemetryDays={telemetryDays}
                onChangeTelemetryDays={(nextDays) => {
                  telemetryDaysRef.current = nextDays;
                  setTelemetryDays(nextDays);
                  void adminApi.admin.getTelemetrySummary
                    .query({ days: nextDays })
                    .then((data) => setTelemetrySummary(data))
                    .catch(() => undefined);
                  void adminApi.admin.getCrashSummary
                    .query({ days: nextDays })
                    .then((data) => setCrashSummary(data))
                    .catch(() => undefined);
                }}
                busy={busy || tabLoading}
                canManageCaches={isSuperAdmin}
                onRefresh={() => void loadScopes(["analytics"], { force: true })}
                onServerCachesCleared={(scope) => {
                  if (scope === "all") {
                    clearClientScopeCache();
                  } else if (scope === "config") {
                    invalidateScopes(["config", "history"]);
                  } else if (scope === "music") {
                    invalidateScopes(["music"]);
                  } else if (scope === "media") {
                    invalidateScopes(["media"]);
                  } else if (scope === "stats") {
                    invalidateScopes(["users", "analytics"]);
                  }
                  void loadScopes(["analytics"], { force: true });
                }}
                onNotify={pushNotice}
                onError={pushError}
              />
            </Suspense>
          ) : null}

          {activeTab === "rooms" ? (
            <Suspense fallback={<TabSuspenseFallback />}>
              <RoomsTab
                activeRooms={activeRooms}
                config={roomsConfigProp}
                canEditLobby={isSuperAdmin}
                onConfigUpdated={applyLobbyConfigSaved}
                busy={busy || tabLoading}
                onRefresh={() => void loadScopes(["rooms"], { force: true })}
                onRunAction={runAction}
              />
            </Suspense>
          ) : null}

          {activeTab === "audit" ? (
            <Suspense fallback={<TabSuspenseFallback />}>
              <AuditTab
                auditLogs={auditLogs}
                busy={busy || tabLoading}
                onRefresh={() => void loadScopes(["audit"], { force: true })}
              />
            </Suspense>
          ) : null}

          {activeTab === "chat" ? (
            <Suspense fallback={<TabSuspenseFallback />}>
              <ChatInsightsTab
                refreshNonce={chatRefreshNonce}
                onNotify={pushNotice}
                onError={pushError}
                canEditLexicon={isSuperAdmin}
                onLexiconSaved={applyLexiconSaved}
              />
            </Suspense>
          ) : null}

          {isSuperAdmin && activeTab === "config" ? (
            !config ? (
              <TabSuspenseFallback />
            ) : (
              <Suspense fallback={<TabSuspenseFallback />}>
                <GameConfigTab
                  config={config}
                  configVersion={configVersion}
                  configUpdatedAt={configUpdatedAt}
                  seasons={seasons}
                  blockedWordsDraft={blockedWordsDraft}
                  maxRoomsDraft={maxRoomsDraft}
                  shortCodeTtlDraft={shortCodeTtlDraft}
                  chatMinIntervalDraft={chatMinIntervalDraft}
                  chatMaxWindowDraft={chatMaxWindowDraft}
                  busy={busy || tabLoading}
                  jumpRequest={jumpTarget?.tab === "config" ? jumpTarget : null}
                  onChangeConfig={(updater) =>
                    setConfig((current) => (current ? updater(current) : current))
                  }
                  onChangeBlockedWordsDraft={setBlockedWordsDraft}
                  onChangeMaxRoomsDraft={setMaxRoomsDraft}
                  onChangeShortCodeTtlDraft={setShortCodeTtlDraft}
                  onChangeChatMinIntervalDraft={setChatMinIntervalDraft}
                  onChangeChatMaxWindowDraft={setChatMaxWindowDraft}
                  onSave={() => void saveConfig()}
                  onOpenUiBranding={(subTab) =>
                    handleJumpTo({ tab: "ui", subTab: subTab ?? "identity" })
                  }
                  onOpenAudioDefaults={() =>
                    handleJumpTo({
                      tab: "audio",
                      subTab: "controls",
                      sectionId: "sec-audio-defaults",
                    })
                  }
                  onStartSeason={async (name) => {
                    await runAction(
                      "تم بدء الموسم الجديد وأرشفة المتصدرين.",
                      () => adminApi.admin.startNewLeaderboardSeason.mutate({ name }),
                      { reload: ["seasons"], invalidate: ["audit"] },
                    );
                  }}
                />
              </Suspense>
            )
          ) : null}

          {isSuperAdmin && activeTab === "ui" ? (
            !config ? (
              <TabSuspenseFallback />
            ) : (
              <Suspense fallback={<TabSuspenseFallback />}>
                <UiBrandingTab
                  ui={config.ui}
                  defaultAppTheme={config.defaults.appTheme}
                  defaults={config.defaults}
                  features={config.features}
                  cosmetics={config.progression.cosmeticCustomization}
                  mediaAssets={mediaAssets}
                  bootTipsDraft={bootTipsDraft}
                  bootOverlayMsDraft={bootOverlayMsDraft}
                  busy={busy || tabLoading}
                  jumpRequest={jumpTarget?.tab === "ui" ? jumpTarget : null}
                  onChangeUi={(updater) =>
                    setConfig((current) => (current ? { ...current, ui: updater(current.ui) } : current))
                  }
                  onChangeDefaults={(updater) =>
                    setConfig((current) =>
                      current ? { ...current, defaults: updater(current.defaults) } : current,
                    )
                  }
                  onChangeFeature={(key, value) =>
                    setConfig((current) =>
                      current
                        ? { ...current, features: { ...current.features, [key]: value } }
                        : current,
                    )
                  }
                  onChangeCosmetics={(updater) =>
                    setConfig((current) =>
                      current
                        ? {
                            ...current,
                            progression: {
                              ...current.progression,
                              cosmeticCustomization: updater(
                                current.progression.cosmeticCustomization,
                              ),
                            },
                          }
                        : current,
                    )
                  }
                  onChangeDefaultAppTheme={(nextTheme) =>
                    setConfig((current) => {
                      if (!current) return current;
                      const prevTheme = current.defaults.appTheme;
                      const prevRecommended =
                        prevTheme === "ishraqa" ? "ishraqa" : prevTheme === "sapphire" ? "midnight" : "classic";
                      const nextPack =
                        nextTheme === "ishraqa" ? "ishraqa" : nextTheme === "sapphire" ? "midnight" : "classic";
                      const shouldSyncPack =
                        !current.defaults.unifyTablePackAcrossThemes &&
                        current.defaults.themePack === prevRecommended;
                      return {
                        ...current,
                        defaults: {
                          ...current.defaults,
                          appTheme: nextTheme,
                          ...(shouldSyncPack ? { themePack: nextPack } : null),
                        },
                      };
                    })
                  }
                  onChangeBootTipsDraft={setBootTipsDraft}
                  onChangeBootOverlayMsDraft={setBootOverlayMsDraft}
                  onResetUiDefaults={(defaultUi) =>
                    setConfig((current) => (current ? { ...current, ui: defaultUi } : current))
                  }
                  onRefreshMedia={async () => {
                    invalidateScopes(["audit"]);
                    await loadScopes(["media"], { force: true });
                  }}
                  onNotify={pushNotice}
                  onError={pushError}
                  onSave={() => void saveConfig()}
                />
              </Suspense>
            )
          ) : null}

          {isSuperAdmin && activeTab === "audio" ? (
            !config ? (
              <TabSuspenseFallback />
            ) : (
              <Suspense fallback={<TabSuspenseFallback />}>
                <AudioMediaTab
                  audio={config.audio}
                  defaults={config.defaults}
                  musicTracks={musicTracks}
                  mediaAssets={mediaAssets}
                  mediaTotalBytes={mediaTotalBytes}
                  busy={busy || tabLoading}
                  jumpRequest={jumpTarget?.tab === "audio" ? jumpTarget : null}
                  onChangeAudio={(updater) =>
                    setConfig((current) => (current ? { ...current, audio: updater(current.audio) } : current))
                  }
                  onChangeDefaults={(updater) =>
                    setConfig((current) =>
                      current ? { ...current, defaults: updater(current.defaults) } : current,
                    )
                  }
                  onAssignImageTarget={(target, url) => {
                    setConfig((current) => {
                      if (!current) return current;
                      if (target === "homeLogo") {
                        return { ...current, ui: { ...current.ui, home: { ...current.ui.home, customLogoUrl: url } } };
                      }
                      if (target === "homeBackdrop") {
                        return { ...current, ui: { ...current.ui, home: { ...current.ui.home, customBackdropUrl: url } } };
                      }
                      return { ...current, ui: { ...current.ui, bootSplash: { ...current.ui.bootSplash, customLogoUrl: url } } };
                    });
                    pushNotice("تم ربط الصورة بالواجهة — اضغط «حفظ التغييرات» من شريط الحفظ بالأسفل لتطبيق التغيير.");
                  }}
                  onSaveConfig={() => void saveConfig()}
                  onRefreshData={async () => {
                    invalidateScopes(["audit"]);
                    await loadScopes(["media"], { force: true });
                  }}
                  onCreateMusicTrack={async (input) => {
                    await runAction(
                      "تمت إضافة المقطوعة الموسيقية للمكتبة.",
                      () => adminApi.admin.createMusicTrack.mutate(input),
                      { reload: ["music"], invalidate: ["audit"] },
                    );
                  }}
                  onUpdateMusicTrack={async (input) => {
                    await runAction(
                      "تم تحديث المقطوعة الموسيقية.",
                      () => adminApi.admin.updateMusicTrack.mutate(input),
                      { reload: ["music"], invalidate: ["audit"] },
                    );
                  }}
                  onDeleteMusicTrack={async (id) => {
                    await runAction(
                      "تم حذف المقطوعة الموسيقية.",
                      () => adminApi.admin.deleteMusicTrack.mutate({ id }),
                      { reload: ["music"], invalidate: ["audit"] },
                    );
                  }}
                  onDeleteMediaAsset={async (id) => {
                    await runAction(
                      "تم حذف ملف الوسائط.",
                      () => adminApi.admin.deleteMediaAsset.mutate({ id }),
                      { reload: ["media"], invalidate: ["audit"] },
                    );
                  }}
                  onNotify={pushNotice}
                  onError={pushError}
                />
              </Suspense>
            )
          ) : null}

          {isSuperAdmin && activeTab === "progression" ? (
            !config ? (
              <TabSuspenseFallback />
            ) : (
              <Suspense fallback={<TabSuspenseFallback />}>
                <ProgressionTab
                  progression={config.progression}
                  busy={busy || tabLoading}
                  jumpRequest={jumpTarget?.tab === "progression" ? jumpTarget : null}
                  onChangeProgression={(updater) =>
                    setConfig((current) =>
                      current ? { ...current, progression: updater(current.progression) } : current,
                    )
                  }
                  onOpenTableCards={() =>
                    handleJumpTo({
                      tab: "ui",
                      subTab: "tableCards",
                      sectionId: "sec-cosmetics-custom",
                    })
                  }
                  onSave={() => void saveConfig()}
                />
              </Suspense>
            )
          ) : null}

          {isSuperAdmin && activeTab === "content" ? (
            !config ? (
              <TabSuspenseFallback />
            ) : (
              <Suspense fallback={<TabSuspenseFallback />}>
                <ContentPersonasTab
                  content={config.content}
                  mediaAssets={mediaAssets}
                  busy={busy || tabLoading}
                  onChangeContent={(updater) =>
                    setConfig((current) =>
                      current ? { ...current, content: updater(current.content) } : current,
                    )
                  }
                  onRefreshMedia={async () => {
                    invalidateScopes(["audit"]);
                    await loadScopes(["media"], { force: true });
                  }}
                  onNotify={pushNotice}
                  onError={pushError}
                  onSave={() => void saveConfig()}
                />
              </Suspense>
            )
          ) : null}

          {isSuperAdmin && activeTab === "system" ? (
            !config ? (
              <TabSuspenseFallback />
            ) : (
              <Suspense fallback={<TabSuspenseFallback />}>
                <SystemHistoryTab
                  appVersion={config.appVersion}
                  currentConfigVersion={configVersion}
                  history={configHistory}
                  busy={busy || tabLoading}
                  onChangeAppVersion={(nextAppVersion) =>
                    setConfig((current) => (current ? { ...current, appVersion: nextAppVersion } : current))
                  }
                  onSave={() => void saveConfig()}
                  onRefreshHistory={() => void loadScopes(["history"], { force: true })}
                  onRollback={handleRollbackConfig}
                />
              </Suspense>
            )
          ) : null}
        </main>
      </div>

      {isSuperAdmin && isConfigDirty ? (
        <StickySaveBar
          busy={busy}
          onDiscard={discardUnsavedChanges}
          onSave={() => void saveConfig()}
        />
      ) : null}

      <SectionsDrawer
        open={sectionsOpen}
        groups={visibleGroups}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onClose={() => setSectionsOpen(false)}
      />

      <QuickSearchModal
        open={quickSearchOpen}
        isSuperAdmin={isSuperAdmin}
        onSelect={handleQuickSearchSelect}
        onClose={() => setQuickSearchOpen(false)}
      />

      {detailUserId !== null ? (
        <Suspense fallback={<div className="adm-modal-backdrop"><div className="adm-spinner adm-spinner-lg" /></div>}>
          <PlayerDetailDrawer
            userId={detailUserId}
            isSuperAdmin={isSuperAdmin}
            currentAdminId={currentAdmin?.id ?? null}
            onClose={() => setDetailUserId(null)}
            onChanged={() => {
              invalidateScopes(["audit", "analytics"]);
              void loadScopes(["users"], { force: true });
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
