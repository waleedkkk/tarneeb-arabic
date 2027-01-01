import { Tabs, usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import {
  TAB_BAR_CAPSULE_PADDING_HORIZONTAL,
  getRoyalTabBarStyle,
  getTabBarMetrics,
} from "@/lib/tarneeb/tab-bar";
import {
  normalizeTabPreloadRoute,
  resolveTabPreloadRoutes,
  scheduleStaggeredTabPreload,
  shouldSkipAutoTabPreload,
  type TabPreloadRoute,
} from "@/lib/tarneeb/tab-preload";
import { RoyalTabBarBackground, RoyalTabBarButton } from "@/components/ui/royal-tab-bar";
import { TabIcon } from "@/components/ui/tab-icons";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const appTheme = useAppTheme();
  const { unclaimedGiftsCount } = usePlayerAccountLive();
  const router = useRouter();
  const pathname = usePathname();
  const { config } = useRemoteGameConfig();
  const tabs = config.ui.tabs;
  const preloadedRoutesRef = useRef<Set<TabPreloadRoute>>(new Set());

  const preloadTabRoute = useCallback(
    (href?: string | null) => {
      const route = normalizeTabPreloadRoute(href);
      if (!route || preloadedRoutesRef.current.has(route)) return;
      preloadedRoutesRef.current.add(route);
      try {
        router.prefetch(route);
      } catch {
        preloadedRoutesRef.current.delete(route);
      }
    },
    [router],
  );

  useEffect(() => {
    const active = normalizeTabPreloadRoute(pathname);
    if (active) {
      preloadedRoutesRef.current.add(active);
    }
  }, [pathname]);

  useEffect(() => {
    if (shouldSkipAutoTabPreload()) return;
    const routes = resolveTabPreloadRoutes({
      currentPathname: pathname,
      showStatsTab: tabs.showStatsTab,
      showRulesTab: tabs.showRulesTab,
    }).filter((route) => !preloadedRoutesRef.current.has(route));
    if (routes.length === 0) return;
    return scheduleStaggeredTabPreload(routes, preloadTabRoute);
  }, [pathname, tabs.showStatsTab, tabs.showRulesTab, preloadTabRoute]);

  const bottomPadding = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
  const metrics = getTabBarMetrics(bottomPadding);
  const isFloatingCapsule = appTheme.style.tabBarVariant === "floating-capsule";
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: appTheme.colors.ink },
        animation: "none",
        tabBarActiveTintColor: appTheme.style.tabActiveTint,
        tabBarInactiveTintColor: appTheme.style.tabInactiveTint,
        tabBarBackground: () => <RoyalTabBarBackground />,
        tabBarButton: (props) => (
          <RoyalTabBarButton
            {...props}
            onPreload={() => preloadTabRoute(typeof props.href === "string" ? props.href : null)}
          />
        ),
        tabBarStyle: {
          ...getRoyalTabBarStyle(metrics),
          backgroundColor: isFloatingCapsule ? appTheme.colors.ink : appTheme.colors.deepGreen,
          ...(isFloatingCapsule ? { paddingHorizontal: TAB_BAR_CAPSULE_PADDING_HORIZONTAL } : null),
          direction: "rtl",
        },
        tabBarItemStyle: { paddingBottom: metrics.itemPaddingBottom },
        tabBarLabelStyle: {
          fontSize: metrics.labelFontSize,
          lineHeight: metrics.labelLineHeight,
          fontWeight: "700",
          fontFamily: APP_FONTS.bold,
          letterSpacing: 0.1,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "اللعبة", tabBarIcon: ({ color, focused }) => <TabIcon name="cards" color={color} focused={focused} /> }} />
      <Tabs.Screen name="stats" options={{ title: "الإحصاءات", href: tabs.showStatsTab ? undefined : null, tabBarIcon: ({ color, focused }) => <TabIcon name="chart" color={color} focused={focused} /> }} />
      <Tabs.Screen name="rules" options={{ title: "القواعد", href: tabs.showRulesTab ? undefined : null, tabBarIcon: ({ color, focused }) => <TabIcon name="book" color={color} focused={focused} /> }} />
      <Tabs.Screen name="settings" options={{ title: "الإعدادات", tabBarIcon: ({ color, focused }) => <TabIcon name="gear" color={color} focused={focused} /> }} />
      <Tabs.Screen
        name="account"
        options={{
          title: "حسابي",
          tabBarIcon: ({ color, focused }) => (
            <View style={styles.iconWrap}>
              <TabIcon name="profile" color={color} focused={focused} />
              {unclaimedGiftsCount > 0 && (
                <View
                  accessibilityLabel={`${unclaimedGiftsCount} هدايا بانتظار الاستلام`}
                  style={[
                    styles.giftBadge,
                    {
                      backgroundColor: appTheme.colors.gold,
                      borderColor: appTheme.colors.deepGreen,
                    },
                  ]}
                >
                  <Text maxFontSizeMultiplier={1.2} style={[styles.giftBadgeText, { color: appTheme.colors.night }]}>
                    {unclaimedGiftsCount > 9 ? "9+" : unclaimedGiftsCount}
                  </Text>
                </View>
              )}
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  giftBadge: {
    position: "absolute",
    top: -5,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  giftBadgeText: {
    fontSize: 9.5,
    lineHeight: 11,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
  },
});
