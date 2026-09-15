import { Tabs } from "expo-router";
import { Platform, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// أيقونات إيموجي بدل خطوط الأيقونات: خط MaterialIcons كان يفشل تحميله على
// الويب (fontfaceobserver timeout) في الشبكات البطيئة ويعطل فتح اللعبة.
function TabEmoji({ symbol, color }: { symbol: string; color: string }) {
  return <Text style={{ fontSize: 22, lineHeight: 26, color }}>{symbol}</Text>;
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: "#E3B341", tabBarInactiveTintColor: "#B4D6C7", tabBarStyle: { height: 58 + bottomPadding, paddingTop: 7, paddingBottom: bottomPadding, backgroundColor: "#0E3B2E", borderTopColor: "#16624A" }, tabBarLabelStyle: { fontSize: 11, fontWeight: "700" } }}>
      <Tabs.Screen name="index" options={{ title: "اللعبة", tabBarIcon: ({ color }) => <TabEmoji symbol="🎴" color={color} /> }} />
      <Tabs.Screen name="stats" options={{ title: "الإحصاءات", tabBarIcon: ({ color }) => <TabEmoji symbol="📊" color={color} /> }} />
      <Tabs.Screen name="rules" options={{ title: "القواعد", tabBarIcon: ({ color }) => <TabEmoji symbol="📖" color={color} /> }} />
      <Tabs.Screen name="settings" options={{ title: "الإعدادات", tabBarIcon: ({ color }) => <TabEmoji symbol="⚙️" color={color} /> }} />
    </Tabs>
  );
}
