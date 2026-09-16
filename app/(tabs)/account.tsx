import { useCallback, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { AccountSection } from "./settings";
import { useGame } from "@/lib/tarneeb/game-context";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { AI_PERSONAS, AVAILABLE_AI_PERSONAS, getAiPersona, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { formatEvolutionSummary } from "@/lib/tarneeb/evolution-display";
import {
  loadCustomPartners,
  loadEvolvedPersonas,
  loadPlayerProfile,
  loadStoredStats,
  type CustomPartnerData,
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
        <HeroesRow />
        <AccountSection />
        <EvolutionSection />
      </ScrollView>
    </SafeAreaView>
  );
}

function HeroesRow() {
  return (
    <View style={styles.heroesRow}>
      <View style={styles.heroCard}>
        <ProfileHero />
      </View>
      <View style={styles.heroCard}>
        <PartnerHero />
      </View>
    </View>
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
  const reduceMotion = useReduceMotion();

  return (
    <View>
      <View style={styles.miniHeroTop}>
        <View style={styles.avatarFrame}>
          <Image source={resolveAvatarSource(profile ?? { avatarKey: "male" })} style={styles.heroAvatar} />
        </View>
        <View style={styles.heroInfo}>
          <Text style={styles.heroName}>{profile?.name ?? "لاعب طرنيب"}</Text>
          <Text style={styles.heroSub}>{user ? `مسجّل دخول${user.name ? ` · ${user.name}` : ""}` : "وضع ضيف"}</Text>
          <Text style={styles.levelBadge}>{levelBadge(rounds)}</Text>
        </View>
      </View>
      <View style={styles.heroStats}>
        <View style={styles.heroStat}>
          <AnimatedNumber value={rounds} reduceMotion={reduceMotion} />
          <Text style={styles.heroStatLabel}>جولة</Text>
        </View>
        <View style={styles.heroStat}>
          <AnimatedNumber value={partnerCount} reduceMotion={reduceMotion} />
          <Text style={styles.heroStatLabel}>شريك</Text>
        </View>
        <View style={styles.heroStat}>
          <AnimatedNumber value={maxGeneration} reduceMotion={reduceMotion} />
          <Text style={styles.heroStatLabel}>أعلى جيل</Text>
        </View>
      </View>
    </View>
  );
}

function PartnerHero() {
  const { settings, updateSettings } = useGame();
  const [partner, setPartner] = useState<CustomPartnerData | null>(null);
  const load = useCallback(async () => {
    const partners = await loadCustomPartners().catch(() => []);
    const activeId = settings.activePartnerId;
    setPartner(activeId ? partners.find((entry) => entry.id === activeId) ?? null : null);
  }, [settings.activePartnerId]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!partner) {
    return (
      <View>
        <Text style={styles.heroName}>بدون شريك</Text>
        <Text style={styles.heroSub}>اختر شريكًا من القائمة بالأسفل ليلعب معك</Text>
      </View>
    );
  }
  const template = partner.templateId && partner.templateId in AI_PERSONAS ? AI_PERSONAS[partner.templateId] : null;
  return (
    <View>
      <View style={styles.miniHeroTop}>
        <View style={styles.avatarFrame}>
          <Image source={resolveAvatarSource(partner)} style={styles.heroAvatar} />
        </View>
        <View style={styles.heroInfo}>
          <Text style={styles.heroName}>{partner.name}</Text>
          <Text style={styles.heroSub}>شريكك{template ? ` · ${template.tendency}` : ""}</Text>
        </View>
      </View>
      <View style={styles.heroStats}>
        <View style={styles.heroStat}>
          <Text style={styles.heroStatNum}>{partner.generation}</Text>
          <Text style={styles.heroStatLabel}>الجيل</Text>
        </View>
        <TouchableOpacity
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="إيقاف اللعب بهذا الشريك"
          onPress={() => updateSettings({ activePartnerId: null })}
          style={styles.heroStop}
        >
          <Text style={styles.heroStopText}>إيقاف</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** يلتقط تفضيل تقليل الحركة بالنظام لتعطيل الحركات الزائدة. */
function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then(setReduceMotion)
      .catch(() => undefined);
  }, []);
  return reduceMotion;
}

/** رقم يعدّ تصاعديًا عند الظهور (يقفر للقيمة مع تقليل الحركة). */
function AnimatedNumber({ value, reduceMotion }: { value: number; reduceMotion: boolean }) {
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (reduceMotion) {
      setDisplay(value);
      return;
    }
    setDisplay(0);
    const steps = 12;
    let step = 0;
    const timer = setInterval(() => {
      step++;
      if (step >= steps) {
        setDisplay(value);
        clearInterval(timer);
      } else {
        setDisplay(Math.round((value * step) / steps));
      }
    }, 50);
    return () => clearInterval(timer);
  }, [value, reduceMotion]);
  return <Text style={styles.heroStatNum}>{display}</Text>;
}

/** زر (i) يفتح شرحًا منبثقًا — نفس نمط أزرار الشرح بالمزايدة. */
function InfoTip({ label, text }: { label: string; text: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <TouchableOpacity
        activeOpacity={0.82}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={10}
        onPress={() => setVisible(true)}
        style={styles.infoButton}
      >
        <Text style={styles.infoButtonText}>i</Text>
      </TouchableOpacity>
      <Modal transparent visible={visible} animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={styles.tipModal}>
          <Pressable accessibilityLabel="إغلاق الشرح" style={styles.tipBackdrop} onPress={() => setVisible(false)} />
          <View style={styles.tipSheet}>
            <Text style={styles.tipText}>{text}</Text>
            <TouchableOpacity activeOpacity={0.82} onPress={() => setVisible(false)} style={styles.tipClose}>
              <Text style={styles.tipCloseText}>فهمت</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

/** شريط لياقة يمتلئ تدريجيًا (فوري مع تقليل الحركة). */
function FitnessBar({ percent, reduceMotion }: { percent: number; reduceMotion: boolean }) {
  const width = useSharedValue(0);
  useEffect(() => {
    width.value = reduceMotion ? percent : withTiming(percent, { duration: 600 });
  }, [percent, reduceMotion, width]);
  const barStyle = useAnimatedStyle(() => ({ width: `${width.value}%` }));
  return (
    <View style={styles.barTrack}>
      <Animated.View style={[styles.barFill, barStyle]} />
    </View>
  );
}

function levelBadge(rounds: number): string {
  if (rounds >= 50) return "أسطورة";
  if (rounds >= 10) return "مخضرم";
  return "مبتدئ";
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
  const reduceMotion = useReduceMotion();
  const hasAnyEvolution = Object.keys(records).length > 0;

  return (
    <View style={styles.section}>
      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle}>إحصاءات التطور</Text>
        <InfoTip
          label="شرح اللياقة والجيل"
          text="الجيل رقم النسخة المتطورة. اللياقة أداؤها بمحاكاة بوت-ضد-بوت (لمم + عقود). 50% هي نقطة التوازن الطبيعية."
        />
      </View>
      <Text style={styles.sectionHint}>أجيال الشخصيات السبع من المحاكاة الذاتية بعد مبارياتك.</Text>
      {!hasAnyEvolution && (
        <Text style={styles.emptyHint}>العب جولة كاملة أولًا ليبدأ التطور وتظهر الأرقام هنا.</Text>
      )}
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
              {record ? (
                <FitnessBar percent={fitnessPct} reduceMotion={reduceMotion} />
              ) : null}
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
  heroesRow: { flexDirection: "row-reverse", gap: 10 },
  heroCard: { flex: 1, padding: 12, borderRadius: 18, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  miniHeroTop: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  heroStop: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,248,231,0.25)", alignItems: "center", justifyContent: "center" },
  heroStopText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  heroAvatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: APP_COLORS.pine },
  heroInfo: { flex: 1, alignItems: "flex-end" },
  heroName: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  heroSub: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  heroStats: { flexDirection: "row-reverse", gap: 14, marginTop: 8 },
  heroStat: { alignItems: "center" },
  heroStatNum: { color: APP_COLORS.goldPale, fontSize: 17, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  heroStatLabel: { color: APP_COLORS.mint, fontSize: 10, marginTop: 1, writingDirection: "rtl" },
  section: { marginTop: 18 },
  sectionTitle: { color: APP_COLORS.cream, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  sectionHint: { color: APP_COLORS.mint, fontSize: 11, marginTop: 4, marginBottom: 10, textAlign: "right", writingDirection: "rtl" },
  row: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: "rgba(255,248,231,0.14)" },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: APP_COLORS.pine },  info: { flex: 1, alignItems: "flex-end" },
  name: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  meta: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  status: { color: APP_COLORS.gold, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  barTrack: { alignSelf: "stretch", height: 5, borderRadius: 3, marginTop: 5, backgroundColor: "rgba(255,248,231,0.14)", overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 3, backgroundColor: APP_COLORS.gold },
  avatarFrame: { padding: 2, borderRadius: 32, borderWidth: 2, borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.15)" },
  levelBadge: { alignSelf: "flex-end", marginTop: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: APP_COLORS.gold, color: APP_COLORS.night, fontSize: 10, fontWeight: "900", writingDirection: "rtl", overflow: "hidden" },
  sectionTitleRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  infoButton: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: APP_COLORS.info, backgroundColor: "rgba(56,189,248,0.13)", alignItems: "center", justifyContent: "center" },
  infoButtonText: { color: APP_COLORS.info, fontSize: 13, fontWeight: "900", lineHeight: 16 },
  emptyHint: { color: APP_COLORS.goldPale, fontSize: 12, marginBottom: 8, textAlign: "right", writingDirection: "rtl" },
  tipModal: { flex: 1, justifyContent: "center", paddingHorizontal: 32 },
  tipBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(5, 25, 18, 0.72)" },
  tipSheet: { borderRadius: 18, padding: 16, backgroundColor: APP_COLORS.cream },
  tipText: { color: APP_COLORS.ink, fontSize: 14, lineHeight: 22, textAlign: "right", writingDirection: "rtl" },
  tipClose: { alignSelf: "stretch", alignItems: "center", marginTop: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: APP_COLORS.ink },
  tipCloseText: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
});
