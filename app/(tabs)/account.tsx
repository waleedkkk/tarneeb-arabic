import { useCallback, useEffect, useMemo, useState } from "react";
import {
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
import { SectionCard, useReduceMotion } from "@/components/ui/section-card";
import { useGame } from "@/lib/tarneeb/game-context";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { AI_PERSONAS, AVAILABLE_AI_PERSONAS, getAiPersona, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { evaluateAchievements, type BadgeState } from "@/lib/tarneeb/achievements";
import { summarizeCareer, type CareerSummary } from "@/lib/tarneeb/career-stats";
import { getUnlockedTitles, resolveDisplayTitle } from "@/lib/tarneeb/player-titles";
import { suitSymbol } from "@/lib/tarneeb/engine";
import type { RoundRecord } from "@/lib/tarneeb/types";
import { formatEvolutionSummary } from "@/lib/tarneeb/evolution-display";
import {
  loadCustomPartners,
  loadEvolvedPersonas,
  loadPlayerProfile,
  loadStoredStats,
  savePlayerProfile,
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
        <CareerSection />
        <AchievementsSection />
        <AccountSection />
        <EvolutionSection />
      </ScrollView>
    </SafeAreaView>
  );
}

function HeroesRow() {
  return (
    <View style={styles.heroesColumn}>
      <View style={styles.heroCard}>
        <ProfileHero />
      </View>
      <PartnerStrip />
    </View>
  );
}

function ProfileHero() {
  const [profile, setProfile] = useState<PlayerProfileData | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [records, setRecords] = useState<RoundRecord[]>([]);
  const [partnerCount, setPartnerCount] = useState(0);
  const [maxGeneration, setMaxGeneration] = useState(0);
  const [titlePickerVisible, setTitlePickerVisible] = useState(false);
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
    setRecords(stats);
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
  const rounds = records.length;
  const career = useMemo(() => summarizeCareer(records), [records]);
  const titles = useMemo(() => getUnlockedTitles(career), [career]);
  const displayTitle = resolveDisplayTitle(titles, profile?.titleKey ?? null);
  const selectTitle = useCallback(async (key: string) => {
    const base = profile ?? { name: "لاعب طرنيب", avatarKey: "male", updatedAt: Date.now() };
    const next: PlayerProfileData = { ...base, titleKey: key, updatedAt: Date.now() };
    await savePlayerProfile(next).catch(() => undefined);
    setProfile(next);
    setTitlePickerVisible(false);
  }, [profile]);

  return (
    <View>
      <View style={styles.miniHeroTop}>
        <View style={styles.avatarFrame}>
          <Image source={resolveAvatarSource(profile ?? { avatarKey: "male" })} style={styles.heroAvatar} />
        </View>
        <View style={styles.heroInfo}>
          <Text style={styles.heroName} numberOfLines={1}>{profile?.name ?? "لاعب طرنيب"}</Text>
          <View style={styles.heroBadgesRow}>
            <TouchableOpacity
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel="اختيار لقب اللاعب"
              onPress={() => setTitlePickerVisible(true)}
              style={styles.titlePill}
            >
              <Text style={styles.titlePillText}>✦ {displayTitle.label}</Text>
            </TouchableOpacity>
            <Text style={styles.levelBadge}>{levelBadge(rounds)}</Text>
          </View>
          <Text style={styles.heroSub}>{user ? `مسجّل دخول${user.name ? ` · ${user.name}` : ""}` : "وضع ضيف"}</Text>
        </View>
      </View>
      <View style={styles.heroStats}>
        <View style={styles.heroStat}>
          <AnimatedNumber value={rounds} reduceMotion={reduceMotion} />
          <Text style={styles.heroStatLabel}>جولة</Text>
        </View>
        <View style={styles.heroStatDivider} />
        <View style={styles.heroStat}>
          <AnimatedNumber value={partnerCount} reduceMotion={reduceMotion} />
          <Text style={styles.heroStatLabel}>شريك</Text>
        </View>
        <View style={styles.heroStatDivider} />
        <View style={styles.heroStat}>
          <AnimatedNumber value={maxGeneration} reduceMotion={reduceMotion} />
          <Text style={styles.heroStatLabel}>أعلى جيل</Text>
        </View>
      </View>
      <Modal transparent visible={titlePickerVisible} animationType="fade" onRequestClose={() => setTitlePickerVisible(false)}>
        <View style={styles.tipModal}>
          <Pressable accessibilityLabel="إغلاق اختيار اللقب" style={styles.tipBackdrop} onPress={() => setTitlePickerVisible(false)} />
          <View style={styles.tipSheet}>
            <Text style={styles.tipTitle}>اختر لقبك</Text>
            {titles.map((title) => {
              const selected = displayTitle.key === title.key;
              return (
                <TouchableOpacity
                  key={title.key}
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel={title.unlocked ? `اختيار لقب ${title.label}` : `لقب مقفل ${title.label}`}
                  disabled={!title.unlocked}
                  onPress={() => void selectTitle(title.key)}
                  style={[styles.titleOption, selected && styles.titleOptionSelected, !title.unlocked && styles.titleOptionLocked]}
                >
                  <Text style={[styles.titleOptionLabel, !title.unlocked && styles.titleOptionLabelLocked]}>{title.unlocked ? "✦" : "🔒"} {title.label}</Text>
                  <Text style={styles.titleOptionDesc}>{title.description}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity activeOpacity={0.82} onPress={() => setTitlePickerVisible(false)} style={styles.tipClose}>
              <Text style={styles.tipCloseText}>إغلاق</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function PartnerStrip() {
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
      <View style={styles.partnerStrip}>
        <View style={styles.partnerStripInfo}>
          <Text style={styles.partnerStripTitle}>بدون شريك نشط</Text>
          <Text style={styles.partnerStripSub}>شريك عشوائي يلعب معك تلقائيًا</Text>
        </View>
        <View style={styles.partnerCta}>
          <Text style={styles.partnerCtaText}>اختر شريكًا ↓</Text>
        </View>
      </View>
    );
  }
  const template = partner.templateId && partner.templateId in AI_PERSONAS ? AI_PERSONAS[partner.templateId] : null;
  return (
    <View style={styles.partnerStrip}>
      <Image source={resolveAvatarSource(partner)} style={styles.partnerStripAvatar} />
      <View style={styles.partnerStripInfo}>
        <Text style={styles.partnerStripTitle} numberOfLines={1}>{partner.name}</Text>
        <Text style={styles.partnerStripSub}>شريكك{template ? ` · ${template.tendency}` : ""} · الجيل {partner.generation}</Text>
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
  );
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

function AchievementsSection() {
  const [badges, setBadges] = useState<BadgeState[]>([]);
  const load = useCallback(async () => {
    const [stats, partners] = await Promise.all([
      loadStoredStats().catch(() => [] as RoundRecord[]),
      loadCustomPartners().catch(() => []),
    ]);
    setBadges(evaluateAchievements(stats, partners.length > 0));
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const unlockedCount = badges.filter((badge) => badge.unlocked).length;
  return (
    <SectionCard
      title="الأوسمة"
      hint={badges.length === 0 ? undefined : `${unlockedCount} من ${badges.length} مفتوحة`}
    >
      {badges.length === 0 && (
        <Text style={styles.emptyHint}>العب جولة كاملة أولًا لتبدأ رحلة الأوسمة.</Text>
      )}
      <View style={styles.badgeGrid}>
        {badges.map((badge) => (
          <View key={badge.id} style={[styles.badgeTile, !badge.unlocked && styles.badgeTileLocked]}>
            <Text style={[styles.badgeIcon, !badge.unlocked && styles.badgeIconLocked]}>{badge.unlocked ? badge.icon : "🔒"}</Text>
            <Text style={[styles.badgeTitle, !badge.unlocked && styles.badgeTitleLocked]}>{badge.title}</Text>
            <Text style={styles.badgeDesc}>{badge.description}</Text>
            {!badge.unlocked && badge.target !== undefined && (
              <View style={styles.badgeProgressTrack}>
                <View style={[styles.badgeProgressFill, { width: `${Math.round((badge.progress / badge.target) * 100)}%` }]} />
              </View>
            )}
          </View>
        ))}
      </View>
    </SectionCard>
  );
}

function CareerTile({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.careerTile}>
      <Text style={styles.careerValue}>{value}</Text>
      <Text style={styles.careerLabel}>{label}</Text>
    </View>
  );
}

function CareerSection() {
  const [career, setCareer] = useState<CareerSummary | null>(null);
  const load = useCallback(async () => {
    const stats = await loadStoredStats().catch(() => [] as RoundRecord[]);
    setCareer(summarizeCareer(stats));
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  if (!career || career.totalRounds === 0) {
    return (
      <SectionCard title="السجل المهني" hint="أرقام مسيرتك في اللعبة">
        <Text style={styles.emptyHint}>العب جولة كاملة أولًا ليظهر سجلك المهني هنا.</Text>
      </SectionCard>
    );
  }
  return (
    <SectionCard title="السجل المهني" hint="أرقام مسيرتك في اللعبة">
      <View style={styles.careerGrid}>
        <CareerTile value={`${career.roundWinRate}%`} label="نسبة الفوز" />
        <CareerTile value={String(career.totalRounds)} label="جولة" />
        <CareerTile value={`${career.ownContractRate}%`} label="نجاح العقود" />
        <CareerTile value={String(career.opponentBreaks)} label="كسر طلب الخصم" />
        <CareerTile value={String(career.kabwaCount)} label="كبوة كاملة" />
        <CareerTile value={career.bestBidMade > 0 ? String(career.bestBidMade) : "—"} label="أعلى طلب محقق" />
        <CareerTile value={career.favoriteTrump ? suitSymbol(career.favoriteTrump) : "—"} label="الطرنيب المفضل" />
        <CareerTile value={`+${career.bestSingleRoundScore}`} label="أفضل جولة" />
        <CareerTile value={String(career.longestWinStreak)} label="أطول سلسلة" />
      </View>
    </SectionCard>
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
  const reduceMotion = useReduceMotion();
  const hasAnyEvolution = Object.keys(records).length > 0;

  return (
    <SectionCard
      title="إحصاءات التطور"
      hint="أجيال الشخصيات السبع من المحاكاة الذاتية بعد مبارياتك."
      action={
        <InfoTip
          label="شرح اللياقة والجيل"
          text="الجيل رقم النسخة المتطورة. اللياقة أداؤها بمحاكاة بوت-ضد-بوت (لمم + عقود). 50% هي نقطة التوازن الطبيعية."
        />
      }
    >
      {!hasAnyEvolution && (
        <Text style={styles.emptyHint}>العب جولة كاملة أولًا ليبدأ التطور وتظهر الأرقام هنا.</Text>
      )}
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
              {summary.noteLine && (
                <Text style={styles.evolutionNote} numberOfLines={2}>
                  {summary.noteLine}
                </Text>
              )}
              {record ? (
                <FitnessBar percent={fitnessPct} reduceMotion={reduceMotion} />
              ) : null}
            </View>
            {summary.statusLine && <Text style={styles.status}>{summary.statusLine}</Text>}
          </View>
        );
      })}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink },
  content: { paddingHorizontal: 22, paddingTop: 12 },
  hero: { flexDirection: "row-reverse", alignItems: "center", gap: 14, padding: 14, borderRadius: 18, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  heroesColumn: { gap: 10 },
  heroCard: { padding: 14, borderRadius: 18, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  miniHeroTop: { flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  heroBadgesRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6, marginTop: 5 },
  partnerStrip: { flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 16, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  partnerStripAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: APP_COLORS.pine },
  partnerStripInfo: { flex: 1, alignItems: "flex-end" },
  partnerStripTitle: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  partnerStripSub: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  partnerCta: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: APP_COLORS.gold },
  partnerCtaText: { color: APP_COLORS.night, fontSize: 12, fontWeight: "900", writingDirection: "rtl" },
  heroStop: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,248,231,0.25)", alignItems: "center", justifyContent: "center" },
  heroStopText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  heroAvatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: APP_COLORS.pine },
  heroInfo: { flex: 1, alignItems: "flex-end" },
  heroName: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  heroSub: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  heroStats: { flexDirection: "row-reverse", marginTop: 12, alignItems: "stretch" },
  heroStat: { flex: 1, alignItems: "center", justifyContent: "center" },
  heroStatDivider: { width: 1, backgroundColor: "rgba(255,248,231,0.15)", marginVertical: 2 },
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
  evolutionNote: { color: APP_COLORS.goldPale, fontSize: 10, marginTop: 2, writingDirection: "rtl", textAlign: "right" },
  barTrack: { alignSelf: "stretch", height: 5, borderRadius: 3, marginTop: 5, backgroundColor: "rgba(255,248,231,0.14)", overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 3, backgroundColor: APP_COLORS.gold },
  avatarFrame: { padding: 2, borderRadius: 32, borderWidth: 2, borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.15)" },
  levelBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: APP_COLORS.gold, color: APP_COLORS.night, fontSize: 10, fontWeight: "900", writingDirection: "rtl", overflow: "hidden" },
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
  tipTitle: { color: APP_COLORS.ink, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", marginBottom: 10, writingDirection: "rtl" },
  titlePill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10, backgroundColor: "rgba(227,179,65,0.22)", borderWidth: 1, borderColor: APP_COLORS.gold },
  titlePillText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "900", writingDirection: "rtl" },
  titleOption: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: "rgba(14,59,46,0.2)", marginBottom: 8, backgroundColor: APP_COLORS.parchment },
  titleOptionSelected: { borderColor: APP_COLORS.goldDeep, backgroundColor: "rgba(227,179,65,0.28)" },
  titleOptionLocked: { opacity: 0.55 },
  titleOptionLabel: { color: APP_COLORS.ink, fontSize: 14, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  titleOptionLabelLocked: { color: APP_COLORS.slate },
  titleOptionDesc: { color: APP_COLORS.slate, fontSize: 11, marginTop: 2, textAlign: "right", writingDirection: "rtl" },
  badgeGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  badgeTile: { width: "48%", flexGrow: 1, alignItems: "center", paddingVertical: 12, paddingHorizontal: 8, borderRadius: 14, backgroundColor: "rgba(227,179,65,0.14)", borderWidth: 1.5, borderColor: APP_COLORS.gold },
  badgeTileLocked: { backgroundColor: "rgba(255,248,231,0.04)", borderColor: "rgba(255,248,231,0.18)" },
  badgeIcon: { fontSize: 28 },
  badgeIconLocked: { opacity: 0.5 },
  badgeTitle: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "900", marginTop: 6, writingDirection: "rtl", textAlign: "center" },
  badgeTitleLocked: { color: APP_COLORS.slate },
  badgeDesc: { color: APP_COLORS.mint, fontSize: 10, marginTop: 3, writingDirection: "rtl", textAlign: "center" },
  badgeProgressTrack: { alignSelf: "stretch", height: 4, borderRadius: 2, marginTop: 7, marginHorizontal: 6, backgroundColor: "rgba(255,248,231,0.14)", overflow: "hidden" },
  badgeProgressFill: { height: "100%", borderRadius: 2, backgroundColor: APP_COLORS.gold },
  careerGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  careerTile: { width: "31%", flexGrow: 1, minHeight: 78, justifyContent: "center", alignItems: "center", paddingVertical: 10, paddingHorizontal: 4, borderRadius: 14, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  careerValue: { color: APP_COLORS.goldPale, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  careerLabel: { color: APP_COLORS.mint, fontSize: 10, marginTop: 2, writingDirection: "rtl", textAlign: "center" },
});
