import { usePathname } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import { getSessionToken, getUserInfo } from "@/lib/_core/auth";
import {
  createSyncTransport,
  executeSyncOutboxOp,
  pullBootstrapFromCloud,
  pullCampaignFromCloud,
  pullProgressFromCloud,
  pullPuzzlesFromCloud,
  pullRoundStatsFromCloud,
  pushCampaignToCloud,
  pushProgressToCloud,
  pushPuzzlesToCloud,
} from "@/lib/tarneeb/account-sync";
import { useCampaign } from "@/lib/tarneeb/campaign/campaign-context";
import type { CampaignState } from "@/lib/tarneeb/campaign/state";
import { loadCampaignState } from "@/lib/tarneeb/campaign/storage";
import { useGame } from "@/lib/tarneeb/game-context";
import { isAvatarFrameUnlocked } from "@/lib/tarneeb/progression/cosmetics";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { loadProgression } from "@/lib/tarneeb/progression/storage";
import { createDebouncedProgressPusher, createDebouncedPusher } from "@/lib/tarneeb/progression/sync";
import { levelFromXp } from "@/lib/tarneeb/progression/xp";
import { usePuzzles } from "@/lib/tarneeb/puzzles/puzzle-context";
import { loadPuzzleState } from "@/lib/tarneeb/puzzles/storage";
import type { PuzzleState } from "@/lib/tarneeb/puzzles/types";
import {
  clearSyncOutbox,
  drainStoredSyncOutbox,
  enqueueSyncOutboxOp,
  loadLastSyncVersion,
  loadPartnerTombstones,
  saveLastSyncVersion,
  savePartnerTombstones,
} from "@/lib/tarneeb/sync-outbox";
import {
  loadCustomPartners,
  loadEvolvedPersonas,
  loadPlayerProfile,
  loadStoredStats,
  saveCustomPartners,
  saveEvolvedPersonas,
  savePlayerProfile,
  saveStoredStats,
} from "@/lib/tarneeb/storage";

/**
 * جسر مزامنة التقدّم والحملة والألغاز وسجل الجولات مع السيرفر:
 * - يفرّغ صف المزامنة المحلي (SyncOutbox) عند الإقلاع وعودة الاتصال/الواجهة.
 * - يسحب عند الإقلاع بطلب واحد موحّد (`syncBootstrap` + `sinceVersion` + tombstones).
 * - يرفع بمهلة تجميع (debounce) ويحفظ في SyncOutbox عند فشل الشبكة حتى لا تضيع أي تغييرات.
 * - يلغي أي رفع معلّق ويصفّر الصف عند مسح البيانات المحلية حتى لا تُمسح السحابة.
 */
export function ProgressionSyncBridge() {
  const pathname = usePathname();
  const isAdminRoute = pathname === "/admin";
  const { settings, updateSettings } = useGame();
  const progression = useProgression();
  const campaign = useCampaign();
  const puzzles = usePuzzles();
  const remoteConfig = useRemoteGameConfig();
  const { grantedRewardIds } = usePlayerAccountLive();
  const { hydrated, mergeRemote, setAvatarFrame, subscribePush, state } = progression;
  const { hydrated: campaignHydrated, mergeRemote: mergeRemoteCampaign, subscribePush: subscribeCampaignPush } = campaign;
  const { hydrated: puzzlesHydrated, mergeRemote: mergeRemotePuzzles, subscribePush: subscribePuzzlesPush } = puzzles;

  const didBootPullRef = useRef(false);
  const lastSyncedFrameRef = useRef(settings.avatarFrame);
  const settingsFrameRef = useRef(settings.avatarFrame);
  settingsFrameRef.current = settings.avatarFrame;
  const rewardOverridesRef = useRef(remoteConfig.config.progression.unlockMatrix.rewardOverrides);
  rewardOverridesRef.current = remoteConfig.config.progression.unlockMatrix.rewardOverrides;
  const grantedRewardIdsRef = useRef(grantedRewardIds);
  grantedRewardIdsRef.current = grantedRewardIds;
  const [pullSettled, setPullSettled] = useState(false);

  const transport = useMemo(() => createSyncTransport({
    apiBaseUrl: getApiBaseUrl(),
    getToken: () => getSessionToken().catch(() => null),
    webCookieAuth: Platform.OS === "web",
  }), []);

  useEffect(() => {
    if (isAdminRoute) return;
    const drain = async () => {
      const user = await getUserInfo().catch(() => null);
      if (!user) return;
      const sessionToken = await getSessionToken().catch(() => null);
      if (!sessionToken && Platform.OS !== "web") return;
      await drainStoredSyncOutbox((payload) =>
        executeSyncOutboxOp(
          { sessionToken, allowCookieAuth: Platform.OS === "web", transport },
          payload,
        ),
      );
    };

    if (Platform.OS === "web" && typeof window !== "undefined" && typeof window.addEventListener === "function") {
      const onOnline = () => {
        void drain();
      };
      window.addEventListener("online", onOnline);
      return () => window.removeEventListener("online", onOnline);
    }

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void drain();
      }
    });
    return () => sub.remove();
  }, [isAdminRoute, transport]);

  useEffect(() => {
    const pusher = createDebouncedProgressPusher({
      delayMs: 2000,
      push: async (nextState) => {
        const user = await getUserInfo().catch(() => null);
        if (!user) return;
        const sessionToken = await getSessionToken().catch(() => null);
        if (!sessionToken && Platform.OS !== "web") return;
        const res = await pushProgressToCloud({
          sessionToken,
          allowCookieAuth: Platform.OS === "web",
          transport,
        }, nextState);
        if (!res.uploaded) {
          void enqueueSyncOutboxOp({ kind: "progress", state: nextState });
        }
      },
    });

    const unsubscribe = subscribePush((event) => {
      if (event.reason === "reset") {
        pusher.cancel();
        void clearSyncOutbox();
        return;
      }
      pusher.schedule(event.state);
    });

    return () => {
      unsubscribe();
      pusher.cancel();
    };
  }, [subscribePush, transport]);

  useEffect(() => {
    const pusher = createDebouncedPusher<CampaignState>({
      delayMs: 1500,
      push: async (nextState) => {
        const user = await getUserInfo().catch(() => null);
        if (!user) return;
        const sessionToken = await getSessionToken().catch(() => null);
        if (!sessionToken && Platform.OS !== "web") return;
        const res = await pushCampaignToCloud({
          sessionToken,
          allowCookieAuth: Platform.OS === "web",
          transport,
        }, nextState);
        if (!res.uploaded) {
          void enqueueSyncOutboxOp({ kind: "campaign", state: nextState });
        }
      },
    });

    const unsubscribe = subscribeCampaignPush((event) => {
      if (event.reason === "reset") {
        pusher.cancel();
        void clearSyncOutbox();
        return;
      }
      pusher.schedule(event.state);
    });

    return () => {
      unsubscribe();
      pusher.cancel();
    };
  }, [subscribeCampaignPush, transport]);

  useEffect(() => {
    const pusher = createDebouncedPusher<PuzzleState>({
      delayMs: 1500,
      push: async (nextState) => {
        const user = await getUserInfo().catch(() => null);
        if (!user) return;
        const sessionToken = await getSessionToken().catch(() => null);
        if (!sessionToken && Platform.OS !== "web") return;
        const res = await pushPuzzlesToCloud({
          sessionToken,
          allowCookieAuth: Platform.OS === "web",
          transport,
        }, nextState);
        if (!res.uploaded) {
          void enqueueSyncOutboxOp({ kind: "puzzles", state: nextState });
        }
      },
    });

    const unsubscribe = subscribePuzzlesPush((event) => {
      if (event.reason === "reset") {
        pusher.cancel();
        void clearSyncOutbox();
        return;
      }
      pusher.schedule(event.state);
    });

    return () => {
      unsubscribe();
      pusher.cancel();
    };
  }, [subscribePuzzlesPush, transport]);

  useEffect(() => {
    if (isAdminRoute || !hydrated || !campaignHydrated || !puzzlesHydrated || didBootPullRef.current) return;
    didBootPullRef.current = true;
    let active = true;
    void (async () => {
      try {
        const user = await getUserInfo().catch(() => null);
        if (!user) return;
        const sessionToken = await getSessionToken().catch(() => null);
        if (!sessionToken && Platform.OS !== "web") return;

        const sinceVersion = await loadLastSyncVersion();
        const boot = await pullBootstrapFromCloud({
          sessionToken,
          allowCookieAuth: Platform.OS === "web",
          transport,
          sinceVersion,
          drainOutbox: async () => {
            await drainStoredSyncOutbox((payload) =>
              executeSyncOutboxOp(
                { sessionToken, allowCookieAuth: Platform.OS === "web", transport },
                payload,
              ),
            );
          },
          loadProfile: loadPlayerProfile,
          saveProfile: savePlayerProfile,
          loadPartners: loadCustomPartners,
          savePartners: saveCustomPartners,
          loadTombstones: loadPartnerTombstones,
          saveTombstones: savePartnerTombstones,
          saveLastSyncVersion,
          loadProgression,
          applyMergedProgression: mergeRemote,
          loadEvolvedPersonas,
          saveEvolvedPersonas,
          loadCampaign: loadCampaignState,
          applyMergedCampaign: mergeRemoteCampaign,
          loadPuzzles: loadPuzzleState,
          applyMergedPuzzles: mergeRemotePuzzles,
          loadStats: loadStoredStats,
          saveStats: saveStoredStats,
        });

        let pulledProgressState = boot.progressionState ?? null;
        if (!boot.supported) {
          const [result] = await Promise.all([
            pullProgressFromCloud({
              sessionToken,
              allowCookieAuth: Platform.OS === "web",
              transport,
              loadProgression,
              applyMerged: mergeRemote,
            }),
            pullCampaignFromCloud({
              sessionToken,
              allowCookieAuth: Platform.OS === "web",
              transport,
              loadCampaign: loadCampaignState,
              applyMerged: mergeRemoteCampaign,
            }),
            pullPuzzlesFromCloud({
              sessionToken,
              allowCookieAuth: Platform.OS === "web",
              transport,
              loadPuzzles: loadPuzzleState,
              applyMerged: mergeRemotePuzzles,
            }),
            pullRoundStatsFromCloud({
              sessionToken,
              allowCookieAuth: Platform.OS === "web",
              transport,
              loadStats: loadStoredStats,
              saveStats: saveStoredStats,
            }),
          ]);
          pulledProgressState = result.pulled ? result.state : null;
        }

        if (!active || !pulledProgressState) return;
        const mergedFrame = pulledProgressState.avatarFrame;
        const mergedLevel = levelFromXp(pulledProgressState.totalXp).level;
        const allowed =
          mergedFrame === null ||
          isAvatarFrameUnlocked(
            mergedFrame,
            mergedLevel,
            rewardOverridesRef.current,
            grantedRewardIdsRef.current,
          );
        if (allowed && mergedFrame !== settingsFrameRef.current) {
          lastSyncedFrameRef.current = mergedFrame;
          updateSettings({ avatarFrame: mergedFrame });
        } else {
          lastSyncedFrameRef.current = settingsFrameRef.current;
        }
      } finally {
        if (active) setPullSettled(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [
    campaignHydrated,
    hydrated,
    isAdminRoute,
    mergeRemote,
    mergeRemoteCampaign,
    mergeRemotePuzzles,
    puzzlesHydrated,
    transport,
    updateSettings,
  ]);

  useEffect(() => {
    if (!hydrated || !pullSettled) return;
    if (settings.avatarFrame === lastSyncedFrameRef.current) return;
    lastSyncedFrameRef.current = settings.avatarFrame;
    if (settings.avatarFrame !== state.avatarFrame) {
      setAvatarFrame(settings.avatarFrame);
    }
  }, [hydrated, pullSettled, settings.avatarFrame, state.avatarFrame, setAvatarFrame]);

  return null;
}
