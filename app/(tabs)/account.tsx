import { useCallback, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { AccountSection } from "./settings";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { AVAILABLE_AI_PERSONAS, getAiPersona } from "@/lib/tarneeb/personas";
import { formatEvolutionSummary } from "@/lib/tarneeb/evolution-display";
import { loadEvolvedPersonas, type EvolvedPersonaMap } from "@/lib/tarneeb/storage";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}>
      <View style={styles.header}>
        <Text style={styles.title}>حسابي</Text>
        <Text style={styles.subtitle}>بروفايلك وشركاؤك وتطور شخصياتك في مكان واحد.</Text>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1, paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}>
        <AccountSection />
        <EvolutionSection />
      </ScrollView>
    </SafeAreaView>
  );
}

function EvolutionSection() {
  const [records, setRecords] = useState<EvolvedPersonaMap>({});
  const load = useCallback(async () => {
    setRecords(await loadEvolvedPersonas().catch(() => ({})));
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>إحصاءات التطور</Text>
      <Text style={styles.sectionHint}>أجيال الشخصيات السبع من المحاكاة الذاتية بعد مبارياتك.</Text>
      {AVAILABLE_AI_PERSONAS.map((persona) => {
        const full = getAiPersona(persona.id);
        const summary = formatEvolutionSummary(records[persona.id] ?? null);
        return (
          <View key={persona.id} style={styles.row}>
            <Image source={full.avatarSource ?? { uri: full.avatarUri }} style={styles.avatar} />
            <View style={styles.info}>
              <Text style={styles.name}>{full.name}</Text>
              <Text style={styles.meta}>
                {summary.generationLine}
                {summary.fitnessLine ? ` · ${summary.fitnessLine}` : ""}
              </Text>
            </View>
            {summary.statusLine && <Text style={styles.status}>{summary.statusLine}</Text>}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink },
  header: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 4 },
  title: { color: APP_COLORS.cream, fontSize: 22, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  subtitle: { color: APP_COLORS.mint, fontSize: 12, marginTop: 4, textAlign: "right", writingDirection: "rtl" },
  content: { paddingHorizontal: 22, paddingTop: 6 },
  section: { marginTop: 18 },
  sectionTitle: { color: APP_COLORS.cream, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  sectionHint: { color: APP_COLORS.mint, fontSize: 11, marginTop: 4, marginBottom: 10, textAlign: "right", writingDirection: "rtl" },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: "rgba(255,248,231,0.14)" },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: APP_COLORS.pine },
  info: { flex: 1, alignItems: "flex-end" },
  name: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  meta: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  status: { color: APP_COLORS.gold, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
});
