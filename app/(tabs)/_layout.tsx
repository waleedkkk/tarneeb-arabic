import { Tabs } from "expo-router";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { TabIcon } from "@/components/ui/tab-icons";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: APP_COLORS.gold, tabBarInactiveTintColor: APP_COLORS.mint, tabBarStyle: { height: 58 + bottomPadding, paddingTop: 7, paddingBottom: bottomPadding, backgroundColor: APP_COLORS.ink, borderTopColor: APP_COLORS.pine, direction: "rtl" }, tabBarLabelStyle: { fontSize: 11, fontWeight: "700", fontFamily: APP_FONTS.bold } }}>
      <Tabs.Screen name="index" options={{ title: "اللعبة", tabBarIcon: ({ color }) => <TabIcon name="cards" color={color} /> }} />
      <Tabs.Screen name="stats" options={{ title: "الإحصاءات", tabBarIcon: ({ color }) => <TabIcon name="chart" color={color} /> }} />
      <Tabs.Screen name="rules" options={{ title: "القواعد", tabBarIcon: ({ color }) => <TabIcon name="book" color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: "الإعدادات", tabBarIcon: ({ color }) => <TabIcon name="gear" color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: "حسابي", tabBarIcon: ({ color }) => <TabIcon name="profile" color={color} /> }} />
    </Tabs>
  );
}
