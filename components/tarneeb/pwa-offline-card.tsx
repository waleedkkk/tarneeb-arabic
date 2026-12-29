import { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { SectionCard } from "@/components/ui/section-card";
import { detectInstalled, detectSwRegistered, isBrowser, readInstalledFlag } from "@/lib/pwa/install-policy";
import {
  formatOfflineReadinessCopy,
  getPersistedStorageState,
  queryPrecacheStatus,
  requestPersistentStorage,
  subscribePrecacheStatus,
  triggerFullPrecache,
  type OfflineReadinessState,
  type PrecacheSnapshot,
} from "@/lib/pwa/offline-readiness";
import { arabicRow } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_FONTS } from "@/lib/tarneeb/theme-tokens";

function mapWorkerStatus(snapshot: PrecacheSnapshot): OfflineReadinessState {
  if (snapshot.status === "ready") return "ready";
  if (snapshot.status === "caching") return "caching";
  return "partial";
}

/**
 * بطاقة جاهزية الـPWA واللعب بدون إنترنت داخل الإعدادات (للويب فقط).
 * تعرض حالة التثبيت، حماية التخزين الدائم، وتقدّم حفظ الملفات أوفلاين مع زر تجهيز فوري.
 */
export function PwaOfflineCard({ index = 5 }: { index?: number }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";

  const [status, setStatus] = useState<OfflineReadinessState>("checking");
  const [cached, setCached] = useState(0);
  const [total, setTotal] = useState(0);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    if (!isBrowser()) return;
    setInstalled(detectInstalled() || readInstalledFlag());
    const [persistedState, swRegistered] = await Promise.all([
      getPersistedStorageState(),
      detectSwRegistered(),
    ]);
    setPersisted(persistedState);
    if (!("serviceWorker" in window.navigator)) {
      setStatus("unsupported");
      return;
    }
    const snapshot = await queryPrecacheStatus();
    if (snapshot) {
      setCached(snapshot.cached);
      setTotal(snapshot.total);
      setStatus(mapWorkerStatus(snapshot));
      return;
    }
    setStatus(swRegistered ? "partial" : "unsupported");
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || !isBrowser()) return;
    let active = true;
    void refresh();
    const unsubscribe = subscribePrecacheStatus((snapshot) => {
      if (!active) return;
      setCached(snapshot.cached);
      setTotal(snapshot.total);
      setStatus(mapWorkerStatus(snapshot));
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [refresh]);

  if (Platform.OS !== "web") return null;

  const copy = formatOfflineReadinessCopy({
    status,
    cached,
    total,
    persisted,
    installed,
  });

  const handleAction = () => {
    if (busy) return;
    setBusy(true);
    void (async () => {
      try {
        const nextPersisted = await requestPersistentStorage();
        if (nextPersisted !== null) {
          setPersisted(nextPersisted);
        }
        if (status !== "ready") {
          setStatus("caching");
          const triggered = await triggerFullPrecache(true);
          if (!triggered) {
            await refresh();
          }
        }
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <SectionCard
      index={index}
      title="التطبيق واللعب بدون إنترنت"
      action={
        <View
          style={[
            styles.statusBadge,
            {
              backgroundColor: copy.isReady
                ? appTheme.surfaces.accentSoft
                : appTheme.surfaces.cardSurfaceSubtle,
              borderColor: copy.isReady
                ? appTheme.colors.gold
                : isTactile
                  ? appTheme.surfaces.divider
                  : appTheme.surfaces.pillBorder,
            },
          ]}
        >
          <Text
            style={[
              styles.statusBadgeText,
              {
                color: copy.isReady
                  ? isTactile
                    ? appTheme.colors.goldDeep
                    : appTheme.colors.goldPale
                  : appTheme.colors.mint,
              },
            ]}
          >
            {copy.badgeLabel}
          </Text>
        </View>
      }
    >
      <Text style={[styles.summary, { color: appTheme.colors.mint }]}>{copy.summary}</Text>

      <View style={styles.metaRow}>
        <View
          style={[
            styles.metaChip,
            {
              backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
              borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
            },
          ]}
        >
          <Text style={[styles.metaLabel, { color: appTheme.colors.mint }]}>وضع التشغيل</Text>
          <Text style={[styles.metaValue, { color: appTheme.colors.cream }]}>{copy.installLabel}</Text>
        </View>
        <View
          style={[
            styles.metaChip,
            {
              backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
              borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
            },
          ]}
        >
          <Text style={[styles.metaLabel, { color: appTheme.colors.mint }]}>حفظ البيانات</Text>
          <Text style={[styles.metaValue, { color: appTheme.colors.cream }]}>{copy.storageLabel}</Text>
        </View>
      </View>

      {copy.actionLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.actionLabel}
          disabled={busy}
          onPress={handleAction}
          style={({ pressed }) => [
            styles.actionButton,
            {
              backgroundColor: appTheme.colors.gold,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
              borderBottomColor: isTactile ? appTheme.colors.goldDeep : appTheme.colors.gold,
              borderBottomWidth: isTactile ? 3 : 1,
              opacity: busy ? 0.65 : pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text style={[styles.actionButtonText, { color: appTheme.colors.night }]}>
            {busy ? "جارٍ التجهيز…" : copy.actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  statusBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
  },
  summary: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: "right",
    fontFamily: APP_FONTS.regular,
  },
  metaRow: {
    flexDirection: arabicRow(),
    gap: 10,
  },
  metaChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  metaLabel: {
    fontSize: 11,
    textAlign: "right",
    fontFamily: APP_FONTS.regular,
  },
  metaValue: {
    fontSize: 12.5,
    fontWeight: "700",
    textAlign: "right",
    fontFamily: APP_FONTS.bold,
  },
  actionButton: {
    marginTop: 2,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  actionButtonText: {
    fontSize: 13.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.extraBold,
  },
});
