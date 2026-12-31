import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "expo-router";
import { AppState, Platform } from "react-native";

import { getAppApi } from "@/lib/admin-client";
import * as Api from "@/lib/_core/api";
import { getSessionToken, getUserInfo, setUserInfo } from "@/lib/_core/auth";
import { isSuperAdminRole, type UserRole } from "@/shared/admin-rbac";
import { useProgression } from "./progression/progression-context";
import { ProgressionStateSchema } from "./progression/schema";

export interface PlayerInboxItem {
  id: string;
  kind: "notice" | "warning" | "gift";
  title: string;
  body: string;
  giftXp: number;
  giftRewardId: string | null;
  readAt: string | Date | null;
  claimedAt: string | Date | null;
  expiresAt: string | Date | null;
  createdAt: string | Date;
}

export interface PlayerAccountLiveValue {
  userRole: UserRole | null;
  isSuperAdmin: boolean;
  roleResolved: boolean;
  grantedRewardIds: readonly string[];
  inbox: PlayerInboxItem[];
  unreadCount: number;
  unclaimedGiftsCount: number;
  isChatMutedByAdmin: boolean;
  chatMutedUntil: string | null;
  chatMuteReason: string | null;
  loading: boolean;
  refresh: () => Promise<void>;
  markRead: (messageId: string) => Promise<void>;
  claimGift: (messageId: string) => Promise<{
    ok: boolean;
    error?: string;
    claimedXp?: number;
    claimedRewardId?: string | null;
  }>;
}

const FALLBACK_VALUE: PlayerAccountLiveValue = {
  userRole: null,
  isSuperAdmin: false,
  roleResolved: true,
  grantedRewardIds: [],
  inbox: [],
  unreadCount: 0,
  unclaimedGiftsCount: 0,
  isChatMutedByAdmin: false,
  chatMutedUntil: null,
  chatMuteReason: null,
  loading: false,
  refresh: async () => undefined,
  markRead: async () => undefined,
  claimGift: async () => ({ ok: false, error: "غير متصل بالخادم." }),
};

const PlayerAccountLiveContext = createContext<PlayerAccountLiveValue | null>(null);

export function usePlayerAccountLive(): PlayerAccountLiveValue {
  return useContext(PlayerAccountLiveContext) ?? FALLBACK_VALUE;
}

function isFutureIso(value: string | Date | null | undefined): boolean {
  if (!value) return false;
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return !Number.isNaN(time) && time > Date.now();
}

/**
 * مزوّد الحالة الحية لحساب اللاعب (LiveOps V4 الدفعة 4):
 * - يجلب الامتيازات والمنح المباشرة (`tarneeb.getMyGrants`) لتفعيل فتح المظاهر/الألقاب فورًا.
 * - يجلب رسائل وهدايا الإدارة (`tarneeb.listMyInbox`) ويدير القراءة والاستلام الذري.
 * - يتحقق من حالة كتم الدردشة الإداري (`chatMutedUntil`).
 */
export function PlayerAccountLiveProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAdminRoute = pathname === "/admin";
  const { mergeRemote: mergeRemoteProgression } = useProgression();
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [roleResolved, setRoleResolved] = useState(false);
  const [grantedRewardIds, setGrantedRewardIds] = useState<string[]>([]);
  const [inbox, setInbox] = useState<PlayerInboxItem[]>([]);
  const [chatMutedUntil, setChatMutedUntil] = useState<string | null>(null);
  const [chatMuteReason, setChatMuteReason] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      let user = await getUserInfo().catch(() => null);
      const shouldCheckLiveMe = Platform.OS === "web" || user !== null || (await getSessionToken().catch(() => null)) !== null;
      if (shouldCheckLiveMe) {
        const liveUser = await Api.getMe().catch(() => undefined);
        if (liveUser) {
          user = {
            id: liveUser.id,
            openId: liveUser.openId,
            username: liveUser.username ?? null,
            name: liveUser.name,
            email: liveUser.email,
            phone: liveUser.phone ?? null,
            phoneCountryCode: liveUser.phoneCountryCode ?? null,
            loginMethod: liveUser.loginMethod,
            role:
              liveUser.role === "admin"
                ? "admin"
                : liveUser.role === "moderator"
                  ? "moderator"
                  : "user",
            status: liveUser.status === "suspended" ? "suspended" : "active",
            chatMutedUntil: liveUser.chatMutedUntil ?? null,
            chatMuteReason: liveUser.chatMuteReason ?? null,
            lastSignedIn: new Date(liveUser.lastSignedIn),
          };
          void setUserInfo(user).catch(() => undefined);
        } else if (liveUser === null) {
          user = null;
        }
      }

      if (!mountedRef.current) return;
      if (!user) {
        setUserRole(null);
        setGrantedRewardIds([]);
        setInbox([]);
        setChatMutedUntil(null);
        setChatMuteReason(null);
        return;
      }

      setUserRole(
        user.role === "admin"
          ? "admin"
          : user.role === "moderator"
            ? "moderator"
            : "user",
      );
      setChatMutedUntil(user.chatMutedUntil ?? null);
      setChatMuteReason(user.chatMuteReason ?? null);

      const api = getAppApi();
      const [grantsRes, inboxRes] = await Promise.all([
        api.tarneeb.getMyGrants.query().catch(() => null),
        api.tarneeb.listMyInbox.query().catch(() => null),
      ]);
      if (!mountedRef.current) return;
      if (grantsRes && Array.isArray(grantsRes.rewardIds)) {
        setGrantedRewardIds(grantsRes.rewardIds);
      }
      if (inboxRes && Array.isArray(inboxRes.items)) {
        setInbox(inboxRes.items as PlayerInboxItem[]);
      }
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setRoleResolved(true);
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (isAdminRoute) {
      return () => {
        mountedRef.current = false;
      };
    }
    void refresh();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void refresh();
    });
    return () => {
      mountedRef.current = false;
      sub.remove();
    };
  }, [isAdminRoute, refresh]);

  const markRead = useCallback(async (messageId: string) => {
    setInbox((prev) =>
      prev.map((item) =>
        item.id === messageId && !item.readAt ? { ...item, readAt: new Date().toISOString() } : item,
      ),
    );
    try {
      await getAppApi().tarneeb.markInboxRead.mutate({ messageId });
    } catch {
      // ستُصحَّح الحالة عند التحديث التالي
    }
  }, []);

  const claimGift = useCallback(
    async (messageId: string) => {
      try {
        const res = await getAppApi().tarneeb.claimInboxGift.mutate({ messageId });
        const nowIso = new Date().toISOString();
        setInbox((prev) =>
          prev.map((item) =>
            item.id === messageId
              ? { ...item, claimedAt: nowIso, readAt: item.readAt ?? nowIso }
              : item,
          ),
        );
        if (res.claimedXp > 0) {
          try {
            const remoteProg = await getAppApi().tarneeb.getProgress.query();
            if (remoteProg && typeof remoteProg.data === "string") {
              const parsed = ProgressionStateSchema.safeParse(JSON.parse(remoteProg.data));
              if (parsed.success) mergeRemoteProgression(parsed.data);
            }
          } catch {
            // ستتم المزامنة في الجلسة التالية
          }
        }
        if (res.claimedRewardId) {
          setGrantedRewardIds((prev) =>
            prev.includes(res.claimedRewardId!) ? prev : [...prev, res.claimedRewardId!],
          );
        }
        return {
          ok: true,
          claimedXp: res.claimedXp,
          claimedRewardId: res.claimedRewardId,
        };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : "تعذر استلام الهدية حاليًا.",
        };
      }
    },
    [mergeRemoteProgression],
  );

  const unreadCount = useMemo(
    () => inbox.filter((item) => !item.readAt).length,
    [inbox],
  );
  const unclaimedGiftsCount = useMemo(
    () =>
      inbox.filter((item) => {
        if (item.kind !== "gift" || item.claimedAt) return false;
        if (item.expiresAt && !isFutureIso(item.expiresAt)) return false;
        return true;
      }).length,
    [inbox],
  );
  const isChatMutedByAdmin = useMemo(() => isFutureIso(chatMutedUntil), [chatMutedUntil]);
  const isSuperAdmin = useMemo(() => isSuperAdminRole(userRole), [userRole]);

  const value = useMemo<PlayerAccountLiveValue>(
    () => ({
      userRole,
      isSuperAdmin,
      roleResolved,
      grantedRewardIds,
      inbox,
      unreadCount,
      unclaimedGiftsCount,
      isChatMutedByAdmin,
      chatMutedUntil,
      chatMuteReason,
      loading,
      refresh,
      markRead,
      claimGift,
    }),
    [
      userRole,
      isSuperAdmin,
      roleResolved,
      grantedRewardIds,
      inbox,
      unreadCount,
      unclaimedGiftsCount,
      isChatMutedByAdmin,
      chatMutedUntil,
      chatMuteReason,
      loading,
      refresh,
      markRead,
      claimGift,
    ],
  );

  return (
    <PlayerAccountLiveContext.Provider value={value}>
      {children}
    </PlayerAccountLiveContext.Provider>
  );
}
