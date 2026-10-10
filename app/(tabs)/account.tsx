import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Link } from "expo-router";
import * as Network from "expo-network";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { AccountManagementSection } from "@/components/account/account-management-section";
import { ProfileEditorSheet } from "@/components/account/profile-editor-sheet";
import { SectionCard, useReduceMotion } from "@/components/ui/section-card";
import { useAccountController, type AccountController, type AccountPendingAction, type AccountSyncState } from "@/hooks/useAccountController";
import { getUnlockedTitles, resolveDisplayTitle, type PlayerTitleState } from "@/lib/tarneeb/player-titles";
import { evaluateAchievements, type BadgeState } from "@/lib/tarneeb/achievements";
import { summarizeCareer, type CareerSummary } from "@/lib/tarneeb/career-stats";
import { formatEvolutionSummary } from "@/lib/tarneeb/evolution-display";
import { suitSymbol } from "@/lib/tarneeb/engine";
import { resolveAvatarSource, getAiPersona, AVAILABLE_AI_PERSONAS } from "@/lib/tarneeb/personas";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";
import { getAppApi } from "@/lib/admin-client";

/** محاذاة عناوين البطاقات المشتركة — شاشة حسابي شجرة RTL غير مثبتة. */
const sectionTextAlign = { textAlign: rtlTextAlign() };

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const controller = useAccountController();
  const refreshAccount = controller.refresh;
  const scrollRef = useRef<ScrollView>(null);
  const [profileEditorVisible, setProfileEditorVisible] = useState(false);
  const [partnerSectionY, setPartnerSectionY] = useState(0);
  const [canManageGame, setCanManageGame] = useState(false);

  useEffect(() => {
    let mounted = true;
    void getAppApi().auth.me.query().then((user) => {
      if (mounted) setCanManageGame(user?.role === "admin");
    }).catch(() => {
      if (mounted) setCanManageGame(false);
    });
    return () => { mounted = false; };
  }, []);

  useFocusEffect(useCallback(() => {
    void refreshAccount();
  }, [refreshAccount]));

  useEffect(() => {
    let disposed = false;
    let wasOnline: boolean | null = null;
    const observeNetwork = (state: Network.NetworkState) => {
      const online = state.isConnected === true && state.isInternetReachable !== false;
      if (!disposed && wasOnline === false && online) void refreshAccount();
      wasOnline = online;
    };
    void Network.getNetworkStateAsync().then(observeNetwork).catch(() => {
      wasOnline = false;
    });
    const subscription = Network.addNetworkStateListener(observeNetwork);
    return () => {
      disposed = true;
      subscription.remove();
    };
  }, [refreshAccount]);

  const choosePartner = () => scrollRef.current?.scrollTo({ y: Math.max(0, partnerSectionY - 16), animated: true });
  const { snapshot, loadState } = controller;
  const career = useMemo(() => summarizeCareer(snapshot.records), [snapshot.records]);
  const titles = useMemo(() => getUnlockedTitles(career), [career]);
  const displayTitle = resolveDisplayTitle(titles, snapshot.profile?.titleKey ?? null);
  const badges = useMemo(() => evaluateAchievements(snapshot.records, snapshot.partners.length > 0), [snapshot.records, snapshot.partners.length]);
  const unlockedBadges = badges.filter((badge) => badge.unlocked).length;

  if (loadState === "loading") {
    return <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}><View style={styles.loading}><ActivityIndicator color={APP_COLORS.gold} size="large" /><Text style={styles.loadingText}>نجهّز لوحة اللاعب…</Text></View></SafeAreaView>;
  }
  if (loadState === "error") {
    return <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}><View style={styles.loading}><Text style={styles.errorTitle}>تعذر فتح لوحة اللاعب</Text><Text style={styles.emptyText}>بياناتك المحلية لم تتأثر. حاول قراءة الحساب مرة أخرى.</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="إعادة تحميل الحساب" onPress={() => void controller.refresh()} style={styles.primaryButton}><Text style={styles.primaryButtonText}>إعادة المحاولة</Text></TouchableOpacity></View></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}
      >
        <View style={styles.pageHeader}>
          <View style={styles.headerLine}>
            <View style={styles.eyebrow}><View style={styles.eyebrowDot} /><Text style={styles.eyebrowText}>لوحة اللاعب</Text></View>
            <Text style={styles.headerHint}>{snapshot.user ? "متصل بالحساب" : "وضع الضيف"}</Text>
          </View>
          <Text style={styles.pageTitle}>حسابي</Text>
          <Text style={styles.pageSubtitle}>مسارتك، شريكك، وكل ما بنيته في اللعب.</Text>
        </View>
        <SyncStatus state={controller.syncState} pendingAction={controller.pendingAction} />
        {Platform.OS === "web" && canManageGame && <Link href="/admin" style={{ color: APP_COLORS.gold, textAlign: "right", fontFamily: APP_FONTS.bold, paddingVertical: 8 }}>فتح لوحة إدارة اللعبة</Link>}
        <ProfileHero controller={controller} career={career} titles={titles} displayTitle={displayTitle} unlockedBadges={unlockedBadges} onEdit={() => setProfileEditorVisible(true)} />
        <View style={styles.sectionIntro}><Text style={styles.sectionKicker}>التشكيل الآن</Text><Text style={styles.sectionTitle}>من يجلس معك؟</Text><Text style={styles.sectionDescription}>اختر شريكك أو عدّل أسلوب المباراة القادمة.</Text></View>
        <ActivePartnerCard controller={controller} onChoose={choosePartner} />
        <View onLayout={(event) => setPartnerSectionY(event.nativeEvent.layout.y)}>
          <AccountManagementSection controller={controller} />
        </View>
        <View style={styles.sectionIntro}><Text style={styles.sectionKicker}>قراءة الأداء</Text><Text style={styles.sectionTitle}>نبض المسيرة</Text><Text style={styles.sectionDescription}>أرقام مختصرة تساعدك على معرفة أسلوبك.</Text></View>
        <CareerSection career={career} />
        <AchievementsSection badges={badges} unlockedCount={unlockedBadges} />
        <EvolutionSection controller={controller} />
        {controller.notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{controller.notice}</Text>}
        <ProfileEditorSheet visible={profileEditorVisible} controller={controller} onClose={() => setProfileEditorVisible(false)} />
      </ScrollView>
    </SafeAreaView>
  );
}

function SyncStatus({ state, pendingAction }: { state: AccountSyncState; pendingAction: AccountPendingAction }) {
  if (state === "idle") return null;
  const action = pendingAction === "profile"
    ? "جارٍ حفظ البروفايل"
    : pendingAction === "partner-create"
      ? "جارٍ إنشاء الشريك"
      : pendingAction === "partner-rename"
        ? "جارٍ إعادة التسمية"
        : pendingAction === "partner-delete"
          ? "جارٍ حذف الشريك"
          : pendingAction === "partner-conflict"
            ? "جارٍ حل تعارض الشريك"
          : state === "syncing" ? "جارٍ المزامنة" : null;
  const text = state === "synced"
    ? "متزامن مع الحساب"
    : state === "pending"
      ? "محفوظ على الجهاز · المزامنة معلقة"
      : state === "conflict"
        ? "تعارض مزامنة · احتفظنا بالبيانات المحلية"
      : state === "offline"
        ? "غير متصل · سيُعاد المحاولة لاحقًا"
        : state === "error"
          ? "تعذر الاتصال · البيانات المحلية سليمة"
          : action ?? "جارٍ المزامنة";
  return <View accessibilityRole="text" accessibilityLiveRegion="polite" style={[styles.syncStatus, (state === "error" || state === "offline" || state === "conflict") && styles.syncStatusError]}>{state === "syncing" && <ActivityIndicator color={APP_COLORS.gold} size="small" />}<Text style={styles.syncStatusText}>{text}</Text></View>;
}

function ProfileHero({ controller, career, titles, displayTitle, unlockedBadges, onEdit }: { controller: AccountController; career: CareerSummary; titles: PlayerTitleState[]; displayTitle: PlayerTitleState; unlockedBadges: number; onEdit: () => void }) {
  const [titlePickerVisible, setTitlePickerVisible] = useState(false);
  const { snapshot } = controller;
  const profile = snapshot.profile;
  const reduceMotion = useReduceMotion();
  const maxGeneration = Math.max(...Object.values(snapshot.evolvedPersonas).map((record) => record?.generation ?? 0), ...snapshot.partners.map((partner) => partner.generation), 0);
  const nextTitle = titles.find((title) => !title.unlocked);
  const titleProgress = nextTitle ? getTitleProgress(nextTitle.key, career) : 100;
  const level = Math.min(9, 1 + Math.floor(career.totalRounds / 10));
  return (
    <View style={styles.heroCard}>
      <View style={styles.heroGlow} />
      <View style={styles.profileLine}>
        <View style={styles.avatarFrame}><Image source={resolveAvatarSource(profile ?? { avatarKey: "male" })} style={styles.profileAvatar} /><View style={styles.avatarBadge}><Text style={styles.avatarBadgeText}>{level}</Text></View></View>
        <View style={styles.profileCopy}>
          <Text style={styles.profileName} numberOfLines={2}>{profile?.name ?? "لاعب طرنيب"}</Text>
          <View style={styles.titleRow}><TouchableOpacity accessibilityRole="button" accessibilityLabel="اختيار لقب اللاعب" onPress={() => setTitlePickerVisible(true)} style={styles.titlePill}><Text style={styles.titlePillText}>✦ {displayTitle.label}</Text></TouchableOpacity><View style={styles.localBadge}><Text style={styles.localBadgeText}>محلي</Text></View></View>
          <Text style={styles.profileStatus}>{snapshot.user ? "حساب متزامن عبر أجهزتك" : "بياناتك محفوظة على هذا الجهاز"}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="تعديل البروفايل" onPress={onEdit} style={styles.editButton}><Text style={styles.editButtonText}>تعديل</Text></TouchableOpacity>
      </View>
      <View style={styles.heroDivider} />
      <View style={styles.progressHeading}><View><Text style={styles.progressLabel}>اللقب القادم</Text><Text style={styles.progressTitle}>{nextTitle?.label ?? "أسطورة المسيرة"}</Text></View><Text style={styles.progressValue}>{titleProgress}%</Text></View>
      <View style={styles.heroProgressTrack}><View style={[styles.heroProgressFill, { width: `${titleProgress}%` }]} /></View>
      <Text style={styles.progressHint}>{nextTitle ? nextTitle.description : "فتحت كل الألقاب المتاحة"}</Text>
      <View style={styles.metricsRow}>
        <HeroMetric value={career.totalRounds} label="جولة" reduceMotion={reduceMotion} />
        <View style={styles.metricDivider} />
        <HeroMetric value={snapshot.partners.length} label="شركاء" reduceMotion={reduceMotion} />
        <View style={styles.metricDivider} />
        <HeroMetric value={unlockedBadges} label="أوسمة" reduceMotion={reduceMotion} />
        <View style={styles.metricDivider} />
        <HeroMetric value={maxGeneration} label="أعلى جيل" reduceMotion={reduceMotion} />
      </View>
      <TitlePickerSheet visible={titlePickerVisible} titles={titles} selected={displayTitle.key} onClose={() => setTitlePickerVisible(false)} onSelect={(key) => { void controller.selectTitle(key).then((saved) => { if (saved) setTitlePickerVisible(false); }); }} />
    </View>
  );
}

function getTitleProgress(key: string, career: CareerSummary) {
  if (key === "risk-taker") return Math.min(100, Math.round((career.bestBidMade / 11) * 100));
  if (key === "accountant") return Math.min(100, Math.round((career.ownContractRate / 60) * Math.min(1, career.ownContractAttempts / 10) * 100));
  if (key === "sniper") return Math.min(100, Math.round((career.opponentBreaks / 5) * 100));
  if (key === "legend") return Math.min(100, Math.round((career.totalRounds / 50) * 100));
  return 100;
}

function TitlePickerSheet({ visible, titles, selected, onClose, onSelect }: { visible: boolean; titles: PlayerTitleState[]; selected: string; onClose: () => void; onSelect: (key: string) => void }) {
  return <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}><View style={styles.sheetModal}><Pressable accessibilityLabel="إغلاق اختيار اللقب" style={styles.backdrop} onPress={onClose} /><View accessibilityViewIsModal style={styles.sheet}><Text style={styles.sheetTitle}>اختر لقبك</Text><ScrollView contentContainerStyle={styles.sheetScroll}>{titles.map((title) => <TouchableOpacity key={title.key} accessibilityRole="radio" accessibilityState={{ selected: selected === title.key, disabled: !title.unlocked }} disabled={!title.unlocked} onPress={() => onSelect(title.key)} style={[styles.titleOption, selected === title.key && styles.titleOptionSelected, !title.unlocked && styles.titleOptionLocked]}><Text style={styles.titleOptionLabel}>{title.unlocked ? "✦" : "🔒"} {title.label}</Text><Text style={styles.titleOptionDescription}>{title.description}</Text></TouchableOpacity>)}</ScrollView><TouchableOpacity accessibilityRole="button" accessibilityLabel="إغلاق اختيار اللقب" onPress={onClose} style={styles.sheetClose}><Text style={styles.sheetCloseText}>إغلاق</Text></TouchableOpacity></View></View></Modal>;
}

function ActivePartnerCard({ controller, onChoose }: { controller: AccountController; onChoose: () => void }) {
  const partner = controller.snapshot.partners.find((entry) => entry.id === controller.snapshot.activePartnerId) ?? null;
  if (!partner) return <View style={styles.partnerCard}><View style={styles.partnerIcon}><Text style={styles.partnerIconText}>＋</Text></View><View style={styles.partnerCopy}><Text style={styles.partnerTitle}>المقعد الثاني فارغ</Text><Text style={styles.partnerMeta}>اختر شريكًا ثابتًا أو اترك الاختيار عشوائيًا.</Text></View><TouchableOpacity accessibilityRole="button" accessibilityLabel="اختيار شريك" onPress={onChoose} style={styles.primaryButton}><Text style={styles.primaryButtonText}>اختر شريكًا</Text></TouchableOpacity></View>;
  return <View style={styles.partnerCard}><Image source={resolveAvatarSource(partner)} style={styles.partnerAvatar} /><View style={styles.partnerCopy}><View style={styles.partnerNameRow}><Text style={styles.partnerTitle}>{partner.name}</Text><View style={styles.activePill}><Text style={styles.activePillText}>نشط</Text></View></View><Text style={styles.partnerMeta}>جيل {partner.generation} · جاهز للمباراة القادمة</Text></View><TouchableOpacity accessibilityRole="button" accessibilityLabel={`إيقاف ${partner.name}`} onPress={() => controller.setActivePartner(null)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>إيقاف</Text></TouchableOpacity></View>;
}

function HeroMetric({ value, label, reduceMotion }: { value: number; label: string; reduceMotion: boolean }) {
  return <View style={styles.metric}><AnimatedNumber value={value} reduceMotion={reduceMotion} /><Text style={styles.metricLabel}>{label}</Text></View>;
}

function AnimatedNumber({ value, reduceMotion }: { value: number; reduceMotion: boolean }) {
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (reduceMotion) { setDisplay(value); return; }
    setDisplay(0);
    let step = 0;
    const timer = setInterval(() => { step++; setDisplay(step >= 10 ? value : Math.round((value * step) / 10)); if (step >= 10) clearInterval(timer); }, 45);
    return () => clearInterval(timer);
  }, [value, reduceMotion]);
  return <Text style={styles.metricValue}>{display}</Text>;
}

function CareerSection({ career }: { career: CareerSummary }) {
  return <SectionCard title="نبض المسيرة" hint="أهم أرقامك في مكان واحد." titleStyle={sectionTextAlign} hintStyle={sectionTextAlign}><View style={styles.careerGrid}><CareerTile value={`${career.roundWinRate}%`} label="نسبة الفوز" accent="gold" /><CareerTile value={`${career.currentWinStreak}`} label="سلسلة حالية" accent="mint" /><CareerTile value={`${career.ownContractRate}%`} label="نجاح العقود" accent="gold" /><CareerTile value={career.favoriteTrump ? suitSymbol(career.favoriteTrump) : "—"} label="الطرنيب المفضل" accent="mint" /><CareerTile value={`${career.kabwaCount}`} label="كبوة" accent="gold" /><CareerTile value={`+${career.bestSingleRoundScore}`} label="أفضل جولة" accent="mint" /></View></SectionCard>;
}

function CareerTile({ value, label, accent }: { value: string; label: string; accent: "gold" | "mint" }) {
  return <View style={[styles.careerTile, accent === "mint" && styles.careerTileMint]}><Text style={styles.careerValue}>{value}</Text><Text style={styles.careerLabel}>{label}</Text></View>;
}

function AchievementsSection({ badges, unlockedCount }: { badges: BadgeState[]; unlockedCount: number }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? badges : badges.filter((badge) => badge.unlocked || (badge.target && badge.progress > 0));
  return <SectionCard titleStyle={sectionTextAlign} hintStyle={sectionTextAlign} title="الأوسمة" hint={`${unlockedCount} من ${badges.length} مفتوحة`} action={<TouchableOpacity accessibilityRole="button" accessibilityLabel={expanded ? "طي الأوسمة" : "عرض جميع الأوسمة"} onPress={() => setExpanded((value) => !value)} style={styles.sectionAction}><Text style={styles.sectionActionText}>{expanded ? "طي" : "عرض الكل"}</Text></TouchableOpacity>}>{visible.length === 0 ? <Text style={styles.emptyText}>أكمل أول جولة لتبدأ هذه المجموعة.</Text> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalRail}>{visible.map((badge) => <View key={badge.id} accessibilityLabel={`${badge.title}، ${badge.description}`} style={[styles.badgeTile, !badge.unlocked && styles.badgeTileLocked]}><Text style={styles.badgeIcon}>{badge.unlocked ? badge.icon : "🔒"}</Text><Text style={styles.badgeTitle}>{badge.title}</Text><Text style={styles.badgeDescription}>{badge.description}</Text>{!badge.unlocked && badge.target !== undefined && <Text style={styles.badgeProgress}>{badge.progress} / {badge.target}</Text>}</View>)}</ScrollView>}</SectionCard>;
}

function EvolutionSection({ controller }: { controller: AccountController }) {
  const [expanded, setExpanded] = useState(false);
  const records = controller.snapshot.evolvedPersonas;
  const reduceMotion = useReduceMotion();
  const visible = expanded ? AVAILABLE_AI_PERSONAS : AVAILABLE_AI_PERSONAS.filter((persona) => Boolean(records[persona.id]));
  return <SectionCard titleStyle={sectionTextAlign} hintStyle={sectionTextAlign} title="سجل التطور" hint="شخصيات تعلمت من مبارياتك." action={<TouchableOpacity accessibilityRole="button" accessibilityLabel={expanded ? "طي إحصاءات التطور" : "عرض إحصاءات التطور"} onPress={() => setExpanded((value) => !value)} style={styles.sectionAction}><Text style={styles.sectionActionText}>{expanded ? "طي" : "الكل"}</Text></TouchableOpacity>}>{visible.length === 0 ? <Text style={styles.emptyText}>العب مباراة ليبدأ سجل التطور.</Text> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalRail}>{visible.map((persona) => { const record = records[persona.id]; const summary = formatEvolutionSummary(record ?? null); const fitness = record ? Math.round(record.lastFitness * 100) : 0; return <View key={persona.id} style={styles.evolutionCard}><Image source={getAiPersona(persona.id).avatarSource ?? { uri: persona.avatarUri }} style={styles.evolutionAvatar} /><Text style={styles.evolutionName}>{persona.name}</Text><Text style={styles.evolutionMeta}>{summary.generationLine}</Text>{record && <FitnessBar percent={fitness} reduceMotion={reduceMotion} />}</View>; })}</ScrollView>}</SectionCard>;
}

function FitnessBar({ percent, reduceMotion }: { percent: number; reduceMotion: boolean }) {
  const width = useSharedValue(0);
  useEffect(() => { width.value = reduceMotion ? percent : withTiming(percent, { duration: 500 }); }, [percent, reduceMotion, width]);
  const animated = useAnimatedStyle(() => ({ width: `${width.value}%` }));
  return <View style={styles.barTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}><Animated.View style={[styles.barFill, animated]} /></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  content: { paddingHorizontal: 20, paddingTop: 10 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  loadingText: { color: APP_COLORS.mint, writingDirection: "rtl" },
  errorTitle: { color: APP_COLORS.cream, fontSize: 19, fontWeight: "900", writingDirection: "rtl" },
  pageHeader: { marginBottom: 10 },
  headerLine: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between" },
  eyebrow: { flexDirection: arabicRow(), alignItems: "center", gap: 7 },
  eyebrowDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: APP_COLORS.gold },
  eyebrowText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  headerHint: { color: APP_COLORS.mint, fontSize: 11, writingDirection: "rtl" },
  pageTitle: { color: APP_COLORS.cream, fontSize: 30, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 4 },
  pageSubtitle: { color: APP_COLORS.mint, fontSize: 13, lineHeight: 20, textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 2 },
  syncStatus: { minHeight: 36, flexDirection: arabicRow(), alignItems: "center", gap: 8, paddingHorizontal: 12, marginBottom: 10, borderRadius: 12, backgroundColor: "rgba(227,179,65,0.12)", borderWidth: 1, borderColor: "rgba(227,179,65,0.3)" },
  syncStatusError: { backgroundColor: "rgba(220,80,80,0.1)", borderColor: "rgba(220,80,80,0.35)" },
  syncStatusText: { flex: 1, color: APP_COLORS.goldPale, fontSize: 11, writingDirection: "rtl" },
  heroCard: { overflow: "hidden", padding: 18, borderRadius: 26, backgroundColor: APP_COLORS.pine, borderWidth: 1, borderColor: APP_COLORS.gold, gap: 12 },
  heroGlow: { position: "absolute", width: 180, height: 180, borderRadius: 90, top: -100, left: -50, backgroundColor: "rgba(227,179,65,0.12)" },
  profileLine: { flexDirection: arabicRow(), alignItems: "center", gap: 12 },
  avatarFrame: { padding: 2, borderRadius: 42, borderWidth: 2, borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.15)" },
  profileAvatar: { width: 76, height: 76, borderRadius: 38, backgroundColor: APP_COLORS.deepGreen },
  avatarBadge: { position: "absolute", bottom: -2, left: -2, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold, borderWidth: 2, borderColor: APP_COLORS.pine },
  avatarBadgeText: { color: APP_COLORS.night, fontSize: 11, fontWeight: "900" },
  profileCopy: { flex: 1, alignItems: "flex-end" },
  profileName: { color: APP_COLORS.cream, fontSize: 20, lineHeight: 27, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  titleRow: { flexDirection: arabicRow(), alignItems: "center", gap: 7, marginTop: 5 },
  titlePill: { minHeight: 44, paddingHorizontal: 11, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(227,179,65,0.22)", borderWidth: 1, borderColor: APP_COLORS.gold },
  titlePillText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "900", writingDirection: "rtl" },
  localBadge: { minHeight: 28, paddingHorizontal: 8, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)" },
  localBadgeText: { color: APP_COLORS.mint, fontSize: 10, fontWeight: "800", writingDirection: "rtl" },
  profileStatus: { color: APP_COLORS.mint, fontSize: 11, marginTop: 4, writingDirection: "rtl" },
  editButton: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)" },
  editButtonText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  heroDivider: { height: 1, backgroundColor: "rgba(255,248,231,0.14)" },
  progressHeading: { flexDirection: arabicRow(), alignItems: "flex-end", justifyContent: "space-between" },
  progressLabel: { color: APP_COLORS.mint, fontSize: 10, writingDirection: "rtl" },
  progressTitle: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", writingDirection: "rtl", marginTop: 2 },
  progressValue: { color: APP_COLORS.goldPale, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  heroProgressTrack: { height: 8, borderRadius: 4, backgroundColor: "rgba(255,248,231,0.14)", overflow: "hidden" },
  heroProgressFill: { height: "100%", borderRadius: 4, backgroundColor: APP_COLORS.gold },
  progressHint: { color: APP_COLORS.mint, fontSize: 10, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  metricsRow: { flexDirection: arabicRow(), alignItems: "stretch", marginTop: 2 },
  metric: { flex: 1, alignItems: "center", justifyContent: "center" },
  metricDivider: { width: 1, backgroundColor: "rgba(255,248,231,0.15)", marginVertical: 3 },
  metricValue: { color: APP_COLORS.goldPale, fontSize: 19, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  metricLabel: { color: APP_COLORS.mint, fontSize: 10, marginTop: 1, writingDirection: "rtl" },
  sectionIntro: { marginTop: 18, marginBottom: 8 },
  sectionKicker: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  sectionTitle: { color: APP_COLORS.cream, fontSize: 20, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 2 },
  sectionDescription: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 17, textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 2 },
  partnerCard: { flexDirection: arabicRow(), alignItems: "center", gap: 10, padding: 14, borderRadius: 18, backgroundColor: "rgba(227,179,65,0.1)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)", marginBottom: 12 },
  partnerAvatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: APP_COLORS.deepGreen },
  partnerIcon: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(227,179,65,0.16)", borderWidth: 1, borderColor: APP_COLORS.gold },
  partnerIconText: { color: APP_COLORS.goldPale, fontSize: 26, fontWeight: "900" },
  partnerCopy: { flex: 1, alignItems: "flex-end" },
  partnerNameRow: { flexDirection: arabicRow(), alignItems: "center", gap: 7 },
  partnerTitle: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", writingDirection: "rtl" },
  partnerMeta: { color: APP_COLORS.mint, fontSize: 11, marginTop: 3, writingDirection: "rtl" },
  activePill: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor: APP_COLORS.gold },
  activePillText: { color: APP_COLORS.night, fontSize: 9, fontWeight: "900", writingDirection: "rtl" },
  primaryButton: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  primaryButtonText: { color: APP_COLORS.night, fontSize: 12, fontWeight: "900", writingDirection: "rtl" },
  secondaryButton: { minHeight: 44, minWidth: 80, paddingHorizontal: 12, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)" },
  secondaryButtonText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  careerGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  careerTile: { width: "31%", minHeight: 76, flexGrow: 1, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: "rgba(227,179,65,0.13)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  careerTileMint: { backgroundColor: "rgba(180,214,199,0.08)", borderColor: "rgba(180,214,199,0.24)" },
  careerValue: { color: APP_COLORS.goldPale, fontSize: 19, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  careerLabel: { color: APP_COLORS.mint, fontSize: 10, marginTop: 2, textAlign: "center", writingDirection: "rtl" },
  sectionAction: { minHeight: 44, paddingHorizontal: 10, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)" },
  sectionActionText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "900", writingDirection: "rtl" },
  horizontalRail: { flexDirection: arabicRow(), gap: 10, paddingTop: 2, paddingBottom: 4 },
  badgeTile: { width: 150, minHeight: 152, alignItems: "center", padding: 13, borderRadius: 16, backgroundColor: "rgba(227,179,65,0.14)", borderWidth: 1, borderColor: APP_COLORS.gold },
  badgeTileLocked: { backgroundColor: "rgba(255,248,231,0.04)", borderColor: "rgba(255,248,231,0.18)" },
  badgeIcon: { fontSize: 28 },
  badgeTitle: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "900", textAlign: "center", writingDirection: "rtl", marginTop: 6 },
  badgeDescription: { color: APP_COLORS.mint, fontSize: 10, lineHeight: 15, textAlign: "center", writingDirection: "rtl", marginTop: 3 },
  badgeProgress: { color: APP_COLORS.goldPale, fontSize: 10, marginTop: 5, writingDirection: "rtl" },
  evolutionCard: { width: 156, minHeight: 142, padding: 12, borderRadius: 16, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: "rgba(180,214,199,0.22)" },
  evolutionAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: APP_COLORS.deepGreen, alignSelf: "flex-end" },
  evolutionName: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 8 },
  evolutionMeta: { color: APP_COLORS.mint, fontSize: 10, lineHeight: 15, textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 2 },
  barTrack: { height: 5, borderRadius: 3, marginTop: 8, backgroundColor: "rgba(255,248,231,0.14)", overflow: "hidden", alignSelf: "stretch" },
  barFill: { height: "100%", borderRadius: 3, backgroundColor: APP_COLORS.gold },
  emptyText: { color: APP_COLORS.mint, fontSize: 12, lineHeight: 19, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  notice: { color: APP_COLORS.goldPale, fontSize: 12, lineHeight: 18, textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 14 },
  sheetModal: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(5,25,18,0.78)" },
  sheet: { maxHeight: "82%", borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, paddingBottom: 24, backgroundColor: APP_COLORS.ink, borderTopWidth: 1, borderColor: APP_COLORS.gold },
  sheetTitle: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  sheetScroll: { paddingTop: 12, paddingBottom: 14 },
  titleOption: { minHeight: 58, justifyContent: "center", paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,248,231,0.2)", marginBottom: 8 },
  titleOptionSelected: { borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.16)" },
  titleOptionLocked: { opacity: 0.5 },
  titleOptionLabel: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  titleOptionDescription: { color: APP_COLORS.mint, fontSize: 11, textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 2 },
  sheetClose: { minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  sheetCloseText: { color: APP_COLORS.night, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
});
