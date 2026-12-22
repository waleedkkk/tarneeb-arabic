import { useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import { getSessionToken, getUserInfo } from "@/lib/_core/auth";
import { createSyncTransport, pullProgressFromCloud, pushProgressToCloud } from "@/lib/tarneeb/account-sync";
import { useGame } from "@/lib/tarneeb/game-context";
import { isAvatarFrameUnlocked } from "@/lib/tarneeb/progression/cosmetics";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { loadProgression } from "@/lib/tarneeb/progression/storage";
import { createDebouncedProgressPusher } from "@/lib/tarneeb/progression/sync";
import { levelFromXp } from "@/lib/tarneeb/progression/xp";

/**
 * جسر مزامنة التقدّم مع السيرفر:
 * - يسحب عند الإقلاع مرة واحدة فقط للمسجّلين (صفر شبكة للزوار حتى على الويب).
 * - يرفع بمهلة تجميع (debounce) بعد نهاية المباراة أو ارتقاء المستوى أو تغيير الإطار.
 * - يلغي أي رفع معلّق عند مسح البيانات المحلية حتى لا تُمسح السحابة.
 */
export function ProgressionSyncBridge() {
  const { settings, updateSettings } = useGame();
  const progression = useProgression();
  const { hydrated, mergeRemote, setAvatarFrame, subscribePush, state } = progression;

  const didBootPullRef = useRef(false);
  const lastSyncedFrameRef = useRef(settings.avatarFrame);
  const settingsFrameRef = useRef(settings.avatarFrame);
  settingsFrameRef.current = settings.avatarFrame;
  const [pullSettled, setPullSettled] = useState(false);

  const transport = useMemo(() => createSyncTransport({
    apiBaseUrl: getApiBaseUrl(),
    getToken: () => getSessionToken().catch(() => null),
    webCookieAuth: Platform.OS === "web",
  }), []);

  useEffect(() => {
    const pusher = createDebouncedProgressPusher({
      delayMs: 2000,
      push: async (nextState) => {
        const user = await getUserInfo().catch(() => null);
        if (!user) return;
        const sessionToken = await getSessionToken().catch(() => null);
        if (!sessionToken && Platform.OS !== "web") return;
        await pushProgressToCloud({
          sessionToken,
          allowCookieAuth: Platform.OS === "web",
          transport,
        }, nextState);
      },
    });

    const unsubscribe = subscribePush((event) => {
      if (event.reason === "reset") {
        pusher.cancel();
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
    if (!hydrated || didBootPullRef.current) return;
    didBootPullRef.current = true;
    let active = true;
    void (async () => {
      try {
        const user = await getUserInfo().catch(() => null);
        if (!user) return;
        const sessionToken = await getSessionToken().catch(() => null);
        if (!sessionToken && Platform.OS !== "web") return;
        const result = await pullProgressFromCloud({
          sessionToken,
          allowCookieAuth: Platform.OS === "web",
          transport,
          loadProgression,
          applyMerged: mergeRemote,
        });
        if (!active || !result.pulled || !result.state) return;
        const mergedFrame = result.state.avatarFrame;
        const mergedLevel = levelFromXp(result.state.totalXp).level;
        const allowed = mergedFrame === null || isAvatarFrameUnlocked(mergedFrame, mergedLevel);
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
  }, [hydrated, mergeRemote, transport, updateSettings]);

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
