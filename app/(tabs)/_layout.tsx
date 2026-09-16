import { Tabs } from "expo-router";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TabIcon } from "@/components/ui/tab-icons";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: "#E3B341", tabBarInactiveTintColor: "#B4D6C7", tabBarStyle: { height: 58 + bottomPadding, paddingTop: 7, paddingBottom: bottomPadding, backgroundColor: "#0E3B2E", borderTopColor: "#16624A", direction: "rtl" }, tabBarLabelStyle: { fontSize: 11, fontWeight: "700" } }}>
      <Tabs.Screen name="index" options={{ title: "اللعبة", tabBarIcon: ({ color }) => <TabIcon name="cards" color={color} /> }} />
      <Tabs.Screen name="stats" options={{ title: "الإحصاءات", tabBarIcon: ({ color }) => <TabIcon name="chart" color={color} /> }} />
      <Tabs.Screen name="rules" options={{ title: "القواعد", tabBarIcon: ({ color }) => <TabIcon name="book" color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: "الإعدادات", tabBarIcon: ({ color }) => <TabIcon name="gear" color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: "حسابي", tabBarIcon: ({ color }) => <TabIcon name="profile" color={color} /> }} />
    </Tabs>
  );
}
