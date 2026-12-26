import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";

import { getApiBaseUrl } from "@/constants/oauth";
import { getAppApi } from "@/lib/admin-client";
import { resolveMediaAssetUri } from "./music";
import { setRemoteCustomAvatars, setRemotePersonaOverrides, type RemotePersonaOverride } from "./personas";
import {
  DEFAULT_GAME_ADMIN_CONFIG,
  DEFAULT_PUBLIC_MUSIC_CATALOG,
  normalizeGameAdminConfig,
  publicMusicTrackSchema,
  type GameAdminConfig,
  type PublicMusicTrack,
} from "@/shared/game-admin-config";
import {
  REMOTE_CONFIG_REFRESH_MS,
  REMOTE_CONFIG_STORAGE_KEY,
  shouldRefreshRemoteConfig,
} from "./remote-config-store";

export interface RemoteGameConfigValue {
  config: GameAdminConfig;
  musicCatalog: PublicMusicTrack[];
  version: number;
  /** اكتملت أول محاولة جلب (ناجحة أو فاشلة) أو قُرئ الكاش. */
  loaded: boolean;
  /** جاءت الإعدادات الحالية من الخادم (لا من الكاش المحلي). */
  loadedFromRemote: boolean;
  lastFetchedAt: number | null;
  refreshRemoteConfig: (force?: boolean) => Promise<void>;
}

const FALLBACK_VALUE: RemoteGameConfigValue = {
  config: DEFAULT_GAME_ADMIN_CONFIG,
  musicCatalog: DEFAULT_PUBLIC_MUSIC_CATALOG,
  version: 1,
  loaded: false,
  loadedFromRemote: false,
  lastFetchedAt: null,
  refreshRemoteConfig: async () => undefined,
};

const RemoteGameConfigContext = createContext<RemoteGameConfigValue | null>(null);

/**
 * يقرأ الإعدادات البعيدة دون كسر الشاشات التي تُرسم خارج الـ Provider
 * (مثل اختبارات تعرض GameProvider وحده): يعيد الافتراضيات الآمنة.
 */
export function useRemoteGameConfig(): RemoteGameConfigValue {
  return useContext(RemoteGameConfigContext) ?? FALLBACK_VALUE;
}

interface StoredRemoteConfig {
  version: number;
  config: GameAdminConfig;
  musicCatalog: PublicMusicTrack[];
  fetchedAt: number;
}

function normalizeMusicCatalog(raw: unknown): PublicMusicTrack[] {
  if (!Array.isArray(raw)) return DEFAULT_PUBLIC_MUSIC_CATALOG;
  const out: PublicMusicTrack[] = [];
  for (const item of raw) {
    const parsed = publicMusicTrackSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out.length > 0 ? out : DEFAULT_PUBLIC_MUSIC_CATALOG;
}

function parseStoredRemoteConfig(raw: string | null): StoredRemoteConfig | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredRemoteConfig>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      version: typeof parsed.version === "number" && parsed.version >= 1 ? parsed.version : 1,
      config: normalizeGameAdminConfig(parsed.config),
      musicCatalog: normalizeMusicCatalog(parsed.musicCatalog),
      fetchedAt: typeof parsed.fetchedAt === "number" ? parsed.fetchedAt : 0,
    };
  } catch {
    return null;
  }
}

export const BOOT_SPLASH_WEB_CACHE_KEY = "tarneeb.boot_splash.v1";

interface ServerBootThemePayload {
  defaultAppTheme?: unknown;
  allowPlayerSwitch?: unknown;
  enabledThemes?: unknown;
}

function readServerBootTheme(): ServerBootThemePayload | null {
  if (typeof window === "undefined") return null;
  const raw = (window as unknown as { __TAR_NEEB_SERVER_THEME__?: unknown }).__TAR_NEEB_SERVER_THEME__;
  return raw && typeof raw === "object" ? (raw as ServerBootThemePayload) : null;
}

function readInitialWebRemoteConfig(): StoredRemoteConfig | null {
  if (typeof window === "undefined") return null;
  let base: StoredRemoteConfig | null = null;
  if (typeof window.localStorage !== "undefined") {
    try {
      base = parseStoredRemoteConfig(window.localStorage.getItem(REMOTE_CONFIG_STORAGE_KEY));
      if (!base) {
        const rawBoot = window.localStorage.getItem(BOOT_SPLASH_WEB_CACHE_KEY);
        if (rawBoot) {
          const parsedBoot = JSON.parse(rawBoot) as {
            defaultAppTheme?: unknown;
            allowPlayerSwitch?: unknown;
            enabledThemes?: unknown;
            [key: string]: unknown;
          };
          if (parsedBoot && typeof parsedBoot === "object") {
            base = {
              version: 1,
              config: normalizeGameAdminConfig({
                defaults: { appTheme: parsedBoot.defaultAppTheme },
                ui: {
                  bootSplash: parsedBoot,
                  appThemePolicy: {
                    allowPlayerSwitch: parsedBoot.allowPlayerSwitch,
                    enabledThemes: parsedBoot.enabledThemes,
                  },
                },
              }),
              musicCatalog: DEFAULT_PUBLIC_MUSIC_CATALOG,
              fetchedAt: 0,
            };
          }
        }
      }
    } catch {
      // Ignore storage access or JSON parse failures safely.
    }
  }
  const srv = readServerBootTheme();
  if (!srv) return base;
  const seedConfig = base?.config ?? DEFAULT_GAME_ADMIN_CONFIG;
  return {
    version: base?.version ?? 1,
    config: normalizeGameAdminConfig({
      ...seedConfig,
      defaults: {
        ...seedConfig.defaults,
        appTheme: srv.defaultAppTheme ?? seedConfig.defaults.appTheme,
      },
      ui: {
        ...seedConfig.ui,
        appThemePolicy: {
          allowPlayerSwitch:
            typeof srv.allowPlayerSwitch === "boolean"
              ? srv.allowPlayerSwitch
              : seedConfig.ui.appThemePolicy.allowPlayerSwitch,
          enabledThemes: Array.isArray(srv.enabledThemes)
            ? srv.enabledThemes
            : seedConfig.ui.appThemePolicy.enabledThemes,
        },
      },
    }),
    musicCatalog: base?.musicCatalog ?? DEFAULT_PUBLIC_MUSIC_CATALOG,
    fetchedAt: base?.fetchedAt ?? 0,
  };
}

function persistBootSplashWebCache(config: GameAdminConfig): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") return;
  try {
    window.localStorage.setItem(
      BOOT_SPLASH_WEB_CACHE_KEY,
      JSON.stringify({
        ...config.ui.bootSplash,
        defaultAppTheme: config.defaults.appTheme,
        allowPlayerSwitch: config.ui.appThemePolicy.allowPlayerSwitch,
        enabledThemes: config.ui.appThemePolicy.enabledThemes,
      }),
    );
  } catch {
    // وضع التصفح الخفي أو امتلاء المساحة — نتجاهل بأمان.
  }
}

/**
 * مزوّد الإعدادات البعيدة (LiveOps): يقرأ الكاش المحلي أولاً للعمل السريع
 * دون إنترنت، ثم يجلب `tarneeb.getPublicConfig` في الخلفية عند الإقلاع
 * وعند عودة التطبيق للواجهة، مع تهدئة 60 ثانية بين المحاولات.
 */
export function RemoteGameConfigProvider({ children }: { children: ReactNode }) {
  const initialWebRef = useRef<StoredRemoteConfig | null | undefined>(undefined);
  if (initialWebRef.current === undefined) {
    initialWebRef.current = readInitialWebRemoteConfig();
  }
  const initialWeb = initialWebRef.current;
  const [config, setConfig] = useState<GameAdminConfig>(
    () => initialWeb?.config ?? DEFAULT_GAME_ADMIN_CONFIG,
  );
  const [musicCatalog, setMusicCatalog] = useState<PublicMusicTrack[]>(
    () => initialWeb?.musicCatalog ?? DEFAULT_PUBLIC_MUSIC_CATALOG,
  );
  const [version, setVersion] = useState(() => initialWeb?.version ?? 1);
  const [loaded, setLoaded] = useState(() => Boolean(initialWeb && initialWeb.fetchedAt > 0));
  const [loadedFromRemote, setLoadedFromRemote] = useState(false);
  const [lastFetchedAt, setLastFetchedAt] = useState<number | null>(() =>
    initialWeb && initialWeb.fetchedAt > 0 ? initialWeb.fetchedAt : null,
  );
  const lastAttemptRef = useRef(0);
  const mountedRef = useRef(true);

  const refreshRemoteConfig = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && !shouldRefreshRemoteConfig(lastAttemptRef.current, now) && lastAttemptRef.current > 0) {
      return;
    }
    lastAttemptRef.current = now;
    try {
      const res = await getAppApi().tarneeb.getPublicConfig.query();
      if (!mountedRef.current) return;
      const nextConfig = normalizeGameAdminConfig(res);
      const nextCatalog = normalizeMusicCatalog((res as { musicCatalog?: unknown }).musicCatalog);
      const nextVersion = typeof res.version === "number" && res.version >= 1 ? res.version : 1;
      setConfig(nextConfig);
      setMusicCatalog(nextCatalog);
      setVersion(nextVersion);
      setLoadedFromRemote(true);
      setLastFetchedAt(now);
      setLoaded(true);
      persistBootSplashWebCache(nextConfig);
      await AsyncStorage.setItem(
        REMOTE_CONFIG_STORAGE_KEY,
        JSON.stringify({ version: nextVersion, config: nextConfig, musicCatalog: nextCatalog, fetchedAt: now }),
      ).catch(() => undefined);
    } catch {
      if (mountedRef.current) setLoaded(true);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void (async () => {
      const stored = parseStoredRemoteConfig(
        await AsyncStorage.getItem(REMOTE_CONFIG_STORAGE_KEY).catch(() => null),
      );
      if (!mountedRef.current) return;
      if (stored) {
        setConfig(stored.config);
        setMusicCatalog(stored.musicCatalog);
        setVersion(stored.version);
        persistBootSplashWebCache(stored.config);
        if (stored.fetchedAt > 0) setLastFetchedAt(stored.fetchedAt);
        // الكاش وحده إعدادات بعيدة حقيقية؛ أما بلا كاش فينتظر الجسر
        // اكتمال أول جلب من الخادم حتى لا تُطبَّق افتراضيات محلية.
        setLoaded(true);
      }
      await refreshRemoteConfig();
    })();
    return () => {
      mountedRef.current = false;
    };
  }, [refreshRemoteConfig]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void refreshRemoteConfig();
    });
    return () => subscription.remove();
  }, [refreshRemoteConfig]);

  useEffect(() => {
    const rawOverrides = config.content.personas.overrides;
    const baseUrl = getApiBaseUrl();
    const resolved: Partial<Record<string, RemotePersonaOverride>> = {};
    for (const [id, ov] of Object.entries(rawOverrides)) {
      if (!ov) continue;
      resolved[id] = {
        enabled: ov.enabled,
        name: ov.name,
        title: ov.title,
        description: ov.description,
        bidBias: ov.bidBias,
        customAvatarUri: ov.customAvatarUrl ? resolveMediaAssetUri(ov.customAvatarUrl, baseUrl) : null,
      };
    }
    setRemotePersonaOverrides(resolved);
  }, [config.content.personas.overrides]);

  useEffect(() => {
    const baseUrl = getApiBaseUrl();
    const list = Array.isArray(config.content.customAvatars) ? config.content.customAvatars : [];
    const resolved = list
      .map((entry) => {
        const imageUri = resolveMediaAssetUri(entry.imageUrl, baseUrl);
        if (!imageUri) return null;
        return {
          id: entry.id,
          label: entry.label,
          imageUri,
          category: entry.category,
          audience: entry.audience,
          enabled: entry.enabled,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
    setRemoteCustomAvatars(resolved);
  }, [config.content.customAvatars]);

  return (
    <RemoteGameConfigContext.Provider
      value={{ config, musicCatalog, version, loaded, loadedFromRemote, lastFetchedAt, refreshRemoteConfig }}
    >
      {children}
    </RemoteGameConfigContext.Provider>
  );
}

/** ثابت التهدئة (مُعاد تصديره للاختبارات والمكونات). */
export { REMOTE_CONFIG_REFRESH_MS };
