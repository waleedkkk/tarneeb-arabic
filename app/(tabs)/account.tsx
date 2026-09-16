import { useCallback, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { AccountSection } from "./settings";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { AVAILABLE_AI_PERSONAS, getAiPersona, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { formatEvolutionSummary } from "@/lib/tarneeb/evolution-display";
import {
  loadCustomPartners,
  loadEvolvedPersonas,
  loadPlayerProfile,
  loadStoredStats,
  type EvolvedPersonaMap,
  type PlayerProfileData,
} from "@/lib/tarneeb/storage";
import { getUserInfo, type User } from "@/lib/_core/auth";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}>
      <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1, paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}>
        <ProfileHero />
        <AccountSection />
        <EvolutionSection />
      </ScrollView>
    </SafeAreaView>
  );
}

function ProfileHero() {
  const [profile, setProfile] = useState<PlayerProfileData | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [rounds, setRounds] = useState(0);
  const [partnerCount, setPartnerCount] = useState(0);
  const [maxGeneration, setMaxGeneration] = useState(0);
  const load = useCallback(async () => {
    const [storedProfile, sessionUser, stats, partners, evolved] = await Promise.all([
      loadPlayerProfile(),
      getUserInfo().catch(() => null),
      loadStoredStats().catch(() => []),
      loadCustomPartners(),
      loadEvolvedPersonas().catch(() => ({} as EvolvedPersonaMap)),
    ]);
    setProfile(storedProfile);
    setUser(sessionUser);
    setRounds(stats.length);
    setPartnerCount(partners.length);
    setMaxGeneration(
      Object.values(evolved).reduce((max, record) => Math.max(max, record?.generation ?? 0), 0),
    );
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <View style={styles.hero}>
      <Image source={resolveAvatarSource(profile ?? { avatarKey: "male" })} style={styles.heroAvatar} />
      <View style={styles.heroInfo}>
        <Text style={styles.heroName}>{profile?.name ?? "لاعب طرنيب"}</Text>
        <Text style={styles.heroSub}>{user ? `مسجّل دخول${user.name ? ` · ${user.name}` : ""}` : "وضع ضيف"}</Text>
        <View style={styles.heroStats}>
          <View style={styles.heroStat}>
            <Text style={styles.heroStatNum}>{rounds}</Text>
            <Text style={styles.heroStatLabel}>جولة</Text>
          </View>
          <View style={styles.heroStat}>
            <Text style={styles.heroStatNum}>{partnerCount}</Text>
            <Text style={styles.heroStatLabel}>شريك</Text>
          </View>
          <View style={styles.heroStat}>
            <Text style={styles.heroStatNum}>{maxGeneration}</Text>
            <Text style={styles.heroStatLabel}>أعلى جيل</Text>
          </View>
        </View>
      </View>
    </View>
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
        const record = records[persona.id] ?? null;
        const summary = formatEvolutionSummary(record);
        const fitnessPct = record ? Math.min(100, Math.max(0, Math.round(record.lastFitness * 100))) : 0;
        return (
          <View key={persona.id} style={styles.row}>
            <Image source={full.avatarSource ?? { uri: full.avatarUri }} style={styles.avatar} />
            <View style={styles.info}>
              <Text style={styles.name}>{full.name}</Text>
              <Text style={styles.meta}>
                {summary.generationLine}
                {summary.fitnessLine ? ` · ${summary.fitnessLine}` : ""}
              </Text>
              {record && (
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${fitnessPct}%` }]} />
                </View>
              )}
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
  content: { paddingHorizontal: 22, paddingTop: 12 },
  hero: { flexDirection: "row-reverse", alignItems: "center", gap: 14, padding: 14, borderRadius: 18, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  heroAvatar: { width: 84, height: 84, borderRadius: 42, borderWidth: 2, borderColor: APP_COLORS.gold, backgroundColor: APP_COLORS.pine },
  heroInfo: { flex: 1, alignItems: "flex-end" },
  heroName: { color: APP_COLORS.cream, fontSize: 20, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  heroSub: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  heroStats: { flexDirection: "row-reverse", gap: 14, marginTop: 8 },
  heroStat: { alignItems: "center" },
  heroStatNum: { color: APP_COLORS.goldPale, fontSize: 17, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  heroStatLabel: { color: APP_COLORS.mint, fontSize: 10, marginTop: 1, writingDirection: "rtl" },
  section: { marginTop: 18 },
  sectionTitle: { color: APP_COLORS.cream, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  sectionHint: { color: APP_COLORS.mint, fontSize: 11, marginTop: 4, marginBottom: 10, textAlign: "right", writingDirection: "rtl" },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: "rgba(255,248,231,0.14)" },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: APP_COLORS.pine },
  info: { flex: 1, alignItems: "flex-end" },
  name: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  meta: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  status: { color: APP_COLORS.gold, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  barTrack: { alignSelf: "stretch", height: 5, borderRadius: 3, marginTop: 5, backgroundColor: "rgba(255,248,231,0.14)", overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 3, backgroundColor: APP_COLORS.gold },
});
