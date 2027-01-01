import "../global.css";
import {
  DarkTheme as NavDarkTheme,
  DefaultTheme as NavDefaultTheme,
  ThemeProvider as NavigationThemeProvider,
  type Theme as NavigationTheme,
} from "@react-navigation/native";
import { Stack, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Platform, StyleSheet, View } from "react-native";
import { ThemeProvider } from "@/lib/theme-provider";
import { ProgressionProvider } from "@/lib/tarneeb/progression/progression-context";
import { PlayerAccountLiveProvider, usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { PuzzleProvider } from "@/lib/tarneeb/puzzles/puzzle-context";
import { CampaignProvider } from "@/lib/tarneeb/campaign/campaign-context";
import { GameProvider, useGame } from "@/lib/tarneeb/game-context";
import { RemoteGameConfigProvider } from "@/lib/tarneeb/remote-config";
import { RemoteDefaultsBridge } from "@/lib/tarneeb/remote-defaults-bridge";
import { MaintenanceGate } from "@/components/tarneeb/maintenance-gate";
import { AppVersionGate } from "@/components/tarneeb/app-version-gate";
import { DynamicSplashOverlay } from "@/components/tarneeb/dynamic-splash-overlay";
import { PwaStatusBanner } from "@/components/tarneeb/pwa-status-banner";
import { CosmeticsGuard } from "@/components/tarneeb/cosmetics-guard";
import { ProgressionSyncBridge } from "@/components/tarneeb/progression-sync-bridge";
import { OnlineProgressionBridge } from "@/components/tarneeb/online-progression-bridge";
import { OnlineRoomAudioBridge } from "@/components/tarneeb/online-room-audio-bridge";
import { LocalRoomProvider } from "@/lib/tarneeb/local-room-context";
import { OnlineLobbyProvider } from "@/lib/tarneeb/online-lobby-context";
import { RtcRoomProvider } from "@/lib/tarneeb/rtc-room-context";
import { enableRTL } from "@/lib/rtl";
import { resolveWebMountGate } from "@/lib/web-mount";
import { DiagnosticErrorBoundary } from "@/components/diagnostic-error-boundary";
import { installGlobalDiagnosticHandler } from "@/lib/tarneeb/diagnostics";
import "@/lib/_core/nativewind-pressable";
import * as SplashScreen from "expo-splash-screen";
import { loadAsync as loadThemeFontsAsync } from "expo-font";
import { loadStoredSettings } from "@/lib/tarneeb/storage";
import { resolveAppFontTheme, setAppFontTheme, type AppFontTheme } from "@/lib/tarneeb/font-theme";
import { APP_THEME_CUSTOMIZED_WEB_CACHE_KEY, APP_THEME_WEB_CACHE_KEY, getAppTheme, resolveAppThemeId, useAppTheme, type AppThemeId } from "@/lib/tarneeb/app-themes";
import { THEME_FONT_FILES } from "@/lib/tarneeb/theme-font-files";
import { waitForThemeFontsWithBudget, withSwapFontDisplay } from "@/lib/tarneeb/boot-fonts";
import { trackAppOpen } from "@/lib/tarneeb/telemetry";
import { DESKTOP_FRAME_MAX_WIDTH, useEffectiveViewportWidth, WEB_DOCUMENT_TITLE } from "@/lib/tarneeb/viewport-width";

// تفعيل RTL على مستوى native فور تحميل الملف، قبل أي رندر.
// في APK يأخذ React Native الاتجاه من I18nManager لا من dir="rtl" في الويب.
const rtlWasJustEnabled = enableRTL();
installGlobalDiagnosticHandler();
// إبقاء شاشة البداية حتى يجهز الخط العربي المدمج (يعمل دون إنترنت).
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function MotionSettingsBridge({ onReduceMotionChange }: { onReduceMotionChange: (value: boolean) => void }) {
  const { settings } = useGame();
  useEffect(() => {
    onReduceMotionChange(settings.reduceMotion);
  }, [onReduceMotionChange, settings.reduceMotion]);
  return null;
}

function AppThemeBridge({
  onAppThemeChange,
}: {
  onAppThemeChange: (value: AppThemeId, customized: boolean, hydrated: boolean) => void;
}) {
  const appTheme = useAppTheme();
  const { settings, hydrated } = useGame();
  useEffect(() => {
    onAppThemeChange(appTheme.id, Boolean(settings.appThemeCustomized), hydrated);
  }, [onAppThemeChange, appTheme.id, settings.appThemeCustomized, hydrated]);
  return null;
}

function OnlineLobbyAuthProvider({ children }: { children: ReactNode }) {
  const { userRole } = usePlayerAccountLive();
  return (
    <OnlineLobbyProvider isAuthenticated={userRole !== null}>
      <OnlineProgressionBridge />
      {children}
    </OnlineLobbyProvider>
  );
}

export default function RootLayout() {
  // تُحمَّل خطوط الثيمة النشطة فقط (لا الكل): التبديل من الإعدادات يعيد
  // التشغيل فيحمّل الجديد. على الويب نبدأ فورًا مع font-display: swap دون انتظار حاجز.
  const [storedFontTheme, setStoredFontTheme] = useState<AppFontTheme | null>(() => {
    if (Platform.OS !== "web") return null;
    try {
      const raw = typeof window !== "undefined" ? window.localStorage?.getItem("tarneeb.settings.v1") : null;
      const parsed = raw ? (JSON.parse(raw) as { fontTheme?: unknown }) : null;
      const resolved = resolveAppFontTheme(parsed?.fontTheme);
      setAppFontTheme(resolved);
      return resolved;
    } catch {
      setAppFontTheme("plex-cairo");
      return "plex-cairo";
    }
  });
  const [themeFontsReady, setThemeFontsReady] = useState(Platform.OS === "web");
  const [reduceMotionSetting, setReduceMotionSetting] = useState(false);
  const [appThemeSetting, setAppThemeSetting] = useState<AppThemeId>(() => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      return resolveAppThemeId(document.documentElement.getAttribute("data-app-theme"));
    }
    return "emerald";
  });
  const [appThemeCustomized, setAppThemeCustomized] = useState(false);
  const [appThemeHydrated, setAppThemeHydrated] = useState(false);
  const handleAppThemeChange = useCallback(
    (value: AppThemeId, customized: boolean, hydrated: boolean) => {
      setAppThemeSetting(value);
      setAppThemeCustomized(customized);
      setAppThemeHydrated(hydrated);
    },
    [],
  );
  useEffect(() => {
    let mounted = true;
    void loadStoredSettings()
      .then((stored) => {
        if (mounted) {
          setReduceMotionSetting(Boolean(stored?.reduceMotion));
          if (stored?.appThemeCustomized) {
            setAppThemeSetting(resolveAppThemeId(stored.appTheme));
            setAppThemeCustomized(true);
          }
        }
        return resolveAppFontTheme(stored?.fontTheme);
      })
      .catch(() => "plex-cairo" as const)
      .then(async (theme) => {
        setAppFontTheme(theme);
        if (mounted) setStoredFontTheme(theme);
        try {
          const isWeb = Platform.OS === "web";
          const fontSources = withSwapFontDisplay(THEME_FONT_FILES[theme], isWeb);
          await waitForThemeFontsWithBudget(loadThemeFontsAsync(fontSources), isWeb);
        } catch {
          // مثل fontError سابقًا: نكمل بخط النظام
        }
        if (mounted) setThemeFontsReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    void trackAppOpen();
  }, []);
  const activeAppTheme = getAppTheme(appThemeSetting);
  const navigationTheme = useMemo<NavigationTheme>(() => {
    const base = activeAppTheme.style.scheme === "light" ? NavDefaultTheme : NavDarkTheme;
    return {
      ...base,
      dark: activeAppTheme.style.scheme !== "light",
      colors: {
        ...base.colors,
        primary: activeAppTheme.colors.gold,
        background: activeAppTheme.colors.ink,
        card: activeAppTheme.colors.ink,
        text: activeAppTheme.colors.cream,
        border: activeAppTheme.surfaces.divider,
        notification: activeAppTheme.colors.gold,
      },
    };
  }, [activeAppTheme]);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    document.documentElement.style.backgroundColor = activeAppTheme.chrome.desktopBackdrop;
    document.documentElement.setAttribute("data-app-theme", activeAppTheme.id);
    document.body.style.backgroundColor = activeAppTheme.colors.ink;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", activeAppTheme.colors.ink);
    }
    if (!appThemeHydrated) return;
    try {
      if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
        window.localStorage.setItem(APP_THEME_WEB_CACHE_KEY, activeAppTheme.id);
        window.localStorage.setItem(
          APP_THEME_CUSTOMIZED_WEB_CACHE_KEY,
          appThemeCustomized ? "1" : "0",
        );
      }
    } catch {
      // وضع التصفح الخفي أو امتلاء التخزين — نتجاهل بأمان.
    }
  }, [activeAppTheme, appThemeCustomized, appThemeHydrated]);
  // بوابة hydration للويب: أول رندر للعميل يطابق HTML التصدير الفارغ،
  // ثم تُبنى الشجرة بعد التركيب — يمنع خطأ React #419. الأصلي غير معني.
  const [webMounted, setWebMounted] = useState(Platform.OS !== "web");
  const pathname = usePathname();
  const { isDesktopFramed } = useEffectiveViewportWidth();
  useEffect(() => {
    setWebMounted(true);
  }, []);
  // مزامنة عنوان تبويب المتصفح على الويب عند التركيب والجاهزية وتبدّل المسار،
  // وإزالة أي وسم <title data-rh="true"> فارغ يدرجه Expo Router.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const syncTitle = () => {
      document.querySelectorAll('title[data-rh="true"]').forEach((node) => {
        if (!node.textContent?.trim()) node.remove();
      });
      document.title = WEB_DOCUMENT_TITLE;
    };
    syncTitle();
    const frameId = typeof requestAnimationFrame === "function" ? requestAnimationFrame(syncTitle) : null;
    return () => {
      if (frameId !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(frameId);
      }
    };
  }, [pathname, webMounted, themeFontsReady]);
  useEffect(() => {
    // عند فشل الخطوط نكمل بخط النظام حتى لا تعلق الشاشة أبدًا.
    if (themeFontsReady && resolveWebMountGate(Platform.OS, webMounted)) {
      void SplashScreen.hideAsync().catch(() => undefined);
      // إزالة لودر التحميل البارد من index.html بسلاسة عند البوابة نفسها (ويب فقط).
      if (typeof document !== "undefined") {
        const loader = document.getElementById("boot-loader");
        if (loader) {
          const removeLoader = () => {
            if (loader.isConnected) loader.remove();
          };
          loader.classList.add("is-leaving");
          const running = typeof loader.getAnimations === "function" ? loader.getAnimations() : [];
          if (running.length === 0) {
            removeLoader();
          } else {
            loader.addEventListener("transitionend", removeLoader, { once: true });
            setTimeout(removeLoader, 340);
          }
        }
      }
    }
  }, [themeFontsReady, webMounted]);
  // عند أول تشغيل بعد التثبيت أو بعد تفعيل RTL: إعادة تشغيل كاملة
  // لأن علم forceRTL يُقرأ مرة واحدة عند إنشاء Activity في Android.
  useEffect(() => {
    if (Platform.OS !== "web" && rtlWasJustEnabled) {
      const handle = setTimeout(() => {
        // react-native-restart يعيد إنشاء الـ Activity فعليًا (kill + relaunch)،
        // وهو المطلوب حتى يعيد Android قراءة فلاغ I18nManager المخزّن عند أول تشغيل.
        // نُبقي الاستيراد محليًا حتى لا تدخل الوحدة الأصلية في معاينة الويب.
        try {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const restartModule = require("react-native-restart");
          const restart = restartModule.default?.restart ?? restartModule.restart;
          restart?.();
        } catch {
          // في Expo Go لا تتوفر الوحدة الأصلية؛ ستُطبَّق RTL عند إعادة الفتح اليدوية.
        }
      }, 600);
      return () => clearTimeout(handle);
    }
    return undefined;
  }, []);
  const isAdminRoute = pathname === "/admin";
  const isBootBlocked = !storedFontTheme || !themeFontsReady || !resolveWebMountGate(Platform.OS, webMounted);
  return (
    <>
      <ReducedMotionConfig mode={reduceMotionSetting ? ReduceMotion.Always : ReduceMotion.Never} />
      {isBootBlocked ? null : (
        <GestureHandlerRootView
          style={[
            styles.gestureRoot,
            { backgroundColor: isDesktopFramed ? activeAppTheme.chrome.desktopBackdrop : activeAppTheme.colors.ink },
            isDesktopFramed && styles.desktopBackdrop,
            isDesktopFramed && { backgroundColor: activeAppTheme.chrome.desktopBackdrop },
          ]}
        >
          <View
            style={[
              isDesktopFramed ? [styles.desktopFrame, isAdminRoute && styles.desktopFrameWide] : styles.appShell,
              { backgroundColor: activeAppTheme.colors.ink },
            ]}
          >
            <DiagnosticErrorBoundary><SafeAreaProvider>
              <RemoteGameConfigProvider>
              <ThemeProvider>
                 <ProgressionProvider>
                 <PlayerAccountLiveProvider>
                 <PuzzleProvider>
                 <CampaignProvider>
                 <GameProvider>
                   <MotionSettingsBridge onReduceMotionChange={setReduceMotionSetting} />
                   <AppThemeBridge onAppThemeChange={handleAppThemeChange} />
                   <RemoteDefaultsBridge />
                   <CosmeticsGuard />
                   <ProgressionSyncBridge />
                   <OnlineLobbyAuthProvider>
                   <RtcRoomProvider>
                   <LocalRoomProvider>
                    <AppVersionGate>
                    <MaintenanceGate>
                    <NavigationThemeProvider value={navigationTheme}>
                      <Stack
                        screenOptions={{
                          headerShown: false,
                          animation: reduceMotionSetting ? "none" : "fade",
                          animationDuration: 180,
                          contentStyle: { backgroundColor: activeAppTheme.colors.ink },
                        }}
                      >
                        <Stack.Screen name="(tabs)" />
                        <Stack.Screen name="admin" />
                      </Stack>
                    </NavigationThemeProvider>
                    <StatusBar style={activeAppTheme.style.scheme === "light" ? "dark" : "light"} />
                    <PwaStatusBanner />
                    </MaintenanceGate>
                    </AppVersionGate>
                    <DynamicSplashOverlay />
                    <OnlineRoomAudioBridge />
                   </LocalRoomProvider>
                   </RtcRoomProvider>
                   </OnlineLobbyAuthProvider>
                 </GameProvider>
                 </CampaignProvider>
                 </PuzzleProvider>
                 </PlayerAccountLiveProvider>
                 </ProgressionProvider>

              </ThemeProvider>
              </RemoteGameConfigProvider>
            </SafeAreaProvider></DiagnosticErrorBoundary>
          </View>
        </GestureHandlerRootView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  gestureRoot: { flex: 1 },
  appShell: { flex: 1 },
  desktopBackdrop: { backgroundColor: "#04140E" },
  desktopFrame: {
    flex: 1,
    width: "100%",
    maxWidth: DESKTOP_FRAME_MAX_WIDTH,
    alignSelf: "center",
    overflow: "hidden",
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.22)",
  },
  desktopFrameWide: {
    maxWidth: 960,
  },
});
