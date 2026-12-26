import { Tabs } from "expo-router";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import {
  TAB_BAR_ACTIVE_TINT,
  TAB_BAR_INACTIVE_TINT,
  getRoyalTabBarStyle,
  getTabBarMetrics,
} from "@/lib/tarneeb/tab-bar";
import { RoyalTabBarBackground, RoyalTabBarButton } from "@/components/ui/royal-tab-bar";
import { TabIcon } from "@/components/ui/tab-icons";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const appTheme = useAppTheme();
  const { config } = useRemoteGameConfig();
  const tabs = config.ui.tabs;
  const bottomPadding = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
  const metrics = getTabBarMetrics(bottomPadding);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: TAB_BAR_ACTIVE_TINT,
        tabBarInactiveTintColor: TAB_BAR_INACTIVE_TINT,
        tabBarBackground: () => <RoyalTabBarBackground />,
        tabBarButton: (props) => <RoyalTabBarButton {...props} />,
        tabBarStyle: {
          ...getRoyalTabBarStyle(metrics),
          backgroundColor: appTheme.colors.deepGreen,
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
      <Tabs.Screen name="account" options={{ title: "حسابي", tabBarIcon: ({ color, focused }) => <TabIcon name="profile" color={color} focused={focused} /> }} />
    </Tabs>
  );
}
