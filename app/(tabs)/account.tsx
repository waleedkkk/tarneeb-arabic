import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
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

import { AccountManagementSection } from "@/components/account/account-management-section";
import { ProfileEditorSheet } from "@/components/account/profile-editor-sheet";
import { SectionCard, useReduceMotion } from "@/components/ui/section-card";
import { useAccountController, type AccountController, type AccountPendingAction, type AccountSyncState } from "@/hooks/useAccountController";
import { getUnlockedTitles, resolveDisplayTitle, type PlayerTitleState } from "@/lib/tarneeb/player-titles";
import { evaluateAchievements, type BadgeState } from "@/lib/tarneeb/achievements";
import { summarizeCareer, type CareerSummary } from "@/lib/tarneeb/career-stats";
import { formatEvolutionSummary } from "@/lib/tarneeb/evolution-display";
import { suitSymbol } from "@/lib/tarneeb/engine";
import { resolveAvatarSource, AVAILABLE_AI_PERSONAS } from "@/lib/tarneeb/personas";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { arabicRow } from "@/lib/rtl-style";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const controller = useAccountController();
  const scrollRef = useRef<ScrollView>(null);
  const [profileEditorVisible, setProfileEditorVisible] = useState(false);
  const [partnerSectionY, setPartnerSectionY] = useState(0);

  useFocusEffect(useCallback(() => {
    void controller.refresh();
  }, [controller.refresh]));

  const choosePartner = () => scrollRef.current?.scrollTo({ y: Math.max(0, partnerSectionY - 12), animated: true });
  const { snapshot, loadState } = controller;
  const career = useMemo(() => summarizeCareer(snapshot.records), [snapshot.records]);
  const titles = useMemo(() => getUnlockedTitles(career), [career]);
  const displayTitle = resolveDisplayTitle(titles, snapshot.profile?.titleKey ?? null);
  const badges = useMemo(() => evaluateAchievements(snapshot.records, snapshot.partners.length > 0), [snapshot.records, snapshot.partners.length]);
  const unlockedBadges = badges.filter((badge) => badge.unlocked).length;

  if (loadState === "loading") {
    return <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}><View style={styles.loading}><ActivityIndicator color={APP_COLORS.gold} size="large" /><Text style={styles.loadingText}>جارٍ تحميل حسابك…</Text></View></SafeAreaView>;
  }
  if (loadState === "error") {
    return <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}><View style={styles.loading}><Text style={styles.errorTitle}>تعذر تحميل الحساب</Text><Text style={styles.emptyText}>لم نتمكن من قراءة البيانات المحلية.</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="إعادة تحميل الحساب" onPress={() => void controller.refresh()} style={styles.primaryButton}><Text style={styles.primaryButtonText}>إعادة المحاولة</Text></TouchableOpacity></View></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe} edges={TAB_SCREEN_SAFE_EDGES}>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}
      >
         <View style={styles.pageHeader}>
           <Text style={styles.pageTitle}>حسابي</Text>
           <Text style={styles.pageSubtitle}>{snapshot.user ? "حساب متزامن" : "وضع الضيف · بياناتك على هذا الجهاز"}</Text>
         </View>
         <SyncStatus state={controller.syncState} pendingAction={controller.pendingAction} />
         <ProfileHero controller={controller} career={career} titles={titles} displayTitle={displayTitle} unlockedBadges={unlockedBadges} onEdit={() => setProfileEditorVisible(true)} />
        <ActivePartnerCard controller={controller} onChoose={choosePartner} />
        <View onLayout={(event) => setPartnerSectionY(event.nativeEvent.layout.y)}>
          <AccountManagementSection controller={controller} />
        </View>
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
          : state === "syncing" ? "جارٍ المزامنة" : null;
  const text = state === "synced"
    ? "متزامن مع الحساب"
    : state === "pending"
      ? "الحفظ محلي · المزامنة معلقة"
      : state === "offline"
        ? "غير متصل · سيُعاد المحاولة لاحقًا"
        : state === "error"
          ? "تعذر الاتصال بالخادم · البيانات المحلية سليمة"
          : action ?? "جارٍ المزامنة";
  return <View accessibilityRole="text" accessibilityLiveRegion="polite" style={[styles.syncStatus, (state === "error" || state === "offline") && styles.syncStatusError]}>{state === "syncing" && <ActivityIndicator color={APP_COLORS.gold} size="small" />}<Text style={styles.syncStatusText}>{text}</Text></View>;
}

function ProfileHero({ controller, career, titles, displayTitle, unlockedBadges, onEdit }: { controller: AccountController; career: CareerSummary; titles: PlayerTitleState[]; displayTitle: PlayerTitleState; unlockedBadges: number; onEdit: () => void }) {
  const [titlePickerVisible, setTitlePickerVisible] = useState(false);
  const { snapshot } = controller;
  const profile = snapshot.profile;
  const reduceMotion = useReduceMotion();
  const maxGeneration = Math.max(
    ...Object.values(snapshot.evolvedPersonas).map((record) => record?.generation ?? 0),
    ...snapshot.partners.map((partner) => partner.generation),
    0,
  );
  const titleOptions = titles;
  return (
    <View style={styles.profileCard}>
      <View style={styles.profileTop}>
        <View style={styles.avatarFrame}><Image source={resolveAvatarSource(profile ?? { avatarKey: "male" })} style={styles.profileAvatar} /></View>
        <View style={styles.profileCopy}>
          <Text style={styles.profileName} numberOfLines={2}>{profile?.name ?? "لاعب طرنيب"}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="اختيار لقب اللاعب" onPress={() => setTitlePickerVisible(true)} style={styles.titlePill}><Text style={styles.titlePillText}>✦ {displayTitle.label}</Text></TouchableOpacity>
          <Text style={styles.profileStatus}>{snapshot.user ? "مسجّل الدخول" : "وضع الضيف"}</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="تعديل البروفايل" onPress={onEdit} style={styles.editButton}><Text style={styles.editButtonText}>تعديل</Text></TouchableOpacity>
      </View>
      <View style={styles.metricsRow}>
        <HeroMetric value={career.totalRounds} label="جولة" reduceMotion={reduceMotion} />
        <View style={styles.metricDivider} />
        <HeroMetric value={snapshot.partners.length} label="شركاء" reduceMotion={reduceMotion} />
        <View style={styles.metricDivider} />
        <HeroMetric value={unlockedBadges} label="أوسمة" reduceMotion={reduceMotion} />
      </View>
      <Text style={styles.metricFootnote}>أعلى جيل: {maxGeneration} · اللقب والصورة المخصصان على هذا الجهاز</Text>
           <TitlePickerSheet visible={titlePickerVisible} titles={titleOptions} selected={displayTitle.key} onClose={() => setTitlePickerVisible(false)} onSelect={(key) => { void controller.selectTitle(key).then((saved) => { if (saved) setTitlePickerVisible(false); }); }} />
    </View>
  );
}

function TitlePickerSheet({ visible, titles, selected, onClose, onSelect }: { visible: boolean; titles: PlayerTitleState[]; selected: string; onClose: () => void; onSelect: (key: string) => void }) {
  return <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}><View style={styles.sheetModal}><Pressable accessibilityLabel="إغلاق اختيار اللقب" style={styles.backdrop} onPress={onClose} /><View accessibilityViewIsModal style={styles.sheet}><Text style={styles.sheetTitle}>اختر لقبك</Text><ScrollView contentContainerStyle={styles.sheetScroll}>{titles.map((title) => <TouchableOpacity key={title.key} accessibilityRole="radio" accessibilityState={{ selected: selected === title.key, disabled: !title.unlocked }} disabled={!title.unlocked} onPress={() => onSelect(title.key)} style={[styles.titleOption, selected === title.key && styles.titleOptionSelected, !title.unlocked && styles.titleOptionLocked]}><Text style={styles.titleOptionLabel}>{title.unlocked ? "✦" : "🔒"} {title.label}</Text><Text style={styles.titleOptionDescription}>{title.description}</Text></TouchableOpacity>)}</ScrollView><TouchableOpacity accessibilityRole="button" accessibilityLabel="إغلاق اختيار اللقب" onPress={onClose} style={styles.sheetClose}><Text style={styles.sheetCloseText}>إغلاق</Text></TouchableOpacity></View></View></Modal>;
}

function ActivePartnerCard({ controller, onChoose }: { controller: AccountController; onChoose: () => void }) {
  const partner = controller.snapshot.partners.find((entry) => entry.id === controller.snapshot.activePartnerId) ?? null;
  if (!partner) return <View style={styles.partnerCard}><View style={styles.partnerCopy}><Text style={styles.partnerTitle}>لا يوجد شريك نشط</Text><Text style={styles.partnerMeta}>يمكنك اختيار شريك مخصص أو ترك الشركاء عشوائيين.</Text></View><TouchableOpacity accessibilityRole="button" accessibilityLabel="اختيار شريك" onPress={onChoose} style={styles.primaryButton}><Text style={styles.primaryButtonText}>اختر شريكًا</Text></TouchableOpacity></View>;
  return <View style={styles.partnerCard}><Image source={resolveAvatarSource(partner)} style={styles.partnerAvatar} /><View style={styles.partnerCopy}><Text style={styles.partnerTitle}>{partner.name}</Text><Text style={styles.partnerMeta}>شريكك النشط · الجيل {partner.generation}</Text></View><TouchableOpacity accessibilityRole="button" accessibilityLabel={`إيقاف ${partner.name}`} onPress={() => controller.setActivePartner(null)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>إيقاف</Text></TouchableOpacity></View>;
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
  if (career.totalRounds === 0) return <SectionCard title="ملخص المسيرة" hint="سيظهر بعد أول جولة."><Text style={styles.emptyText}>العب جولة كاملة لتظهر أرقام مسيرتك هنا.</Text></SectionCard>;
  return <SectionCard title="ملخص المسيرة" hint="أهم أرقامك في مكان واحد."><View style={styles.careerGrid}><CareerTile value={`${career.roundWinRate}%`} label="نسبة الفوز" /><CareerTile value={`${career.ownContractRate}%`} label="نجاح العقود" /><CareerTile value={String(career.kabwaCount)} label="كبوة" /><CareerTile value={String(career.longestWinStreak)} label="أطول سلسلة" /><CareerTile value={career.favoriteTrump ? suitSymbol(career.favoriteTrump) : "—"} label="الطرنيب المفضل" /><CareerTile value={`+${career.bestSingleRoundScore}`} label="أفضل جولة" /></View></SectionCard>;
}

function CareerTile({ value, label }: { value: string; label: string }) { return <View style={styles.careerTile}><Text style={styles.careerValue}>{value}</Text><Text style={styles.careerLabel}>{label}</Text></View>; }

function AchievementsSection({ badges, unlockedCount }: { badges: BadgeState[]; unlockedCount: number }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? badges : badges.filter((badge) => badge.unlocked || (badge.target && badge.progress > 0));
  return <SectionCard title="الأوسمة" hint={`${unlockedCount} من ${badges.length} مفتوحة`} action={<TouchableOpacity accessibilityRole="button" accessibilityLabel={expanded ? "طي الأوسمة" : "عرض جميع الأوسمة"} onPress={() => setExpanded((value) => !value)} style={styles.sectionAction}><Text style={styles.sectionActionText}>{expanded ? "طي" : "عرض الكل"}</Text></TouchableOpacity>}>{visible.length === 0 ? <Text style={styles.emptyText}>العب جولة كاملة لتبدأ رحلة الأوسمة.</Text> : <View style={styles.badgeGrid}>{visible.map((badge) => <View key={badge.id} accessibilityLabel={`${badge.title}، ${badge.description}`} style={[styles.badgeTile, !badge.unlocked && styles.badgeTileLocked]}><Text style={styles.badgeIcon}>{badge.unlocked ? badge.icon : "🔒"}</Text><Text style={styles.badgeTitle}>{badge.title}</Text><Text style={styles.badgeDescription}>{badge.description}</Text>{!badge.unlocked && badge.target !== undefined && <Text style={styles.badgeProgress}>{badge.progress} / {badge.target}</Text>}</View>)}</View>}</SectionCard>;
}

function EvolutionSection({ controller }: { controller: AccountController }) {
  const [expanded, setExpanded] = useState(false);
  const records = controller.snapshot.evolvedPersonas;
  const reduceMotion = useReduceMotion();
  const visible = expanded ? AVAILABLE_AI_PERSONAS : AVAILABLE_AI_PERSONAS.filter((persona) => Boolean(records[persona.id]));
  return <SectionCard title="التطور" hint="شخصيات تطورت عبر مبارياتك." action={<TouchableOpacity accessibilityRole="button" accessibilityLabel={expanded ? "طي إحصاءات التطور" : "عرض إحصاءات التطور"} onPress={() => setExpanded((value) => !value)} style={styles.sectionAction}><Text style={styles.sectionActionText}>{expanded ? "طي" : "عرض"}</Text></TouchableOpacity>}>{visible.length === 0 ? <Text style={styles.emptyText}>العب مباراة ليبدأ التطور وتظهر أرقام الشخصيات.</Text> : <View style={styles.evolutionList}>{visible.map((persona) => { const record = records[persona.id]; const summary = formatEvolutionSummary(record ?? null); const fitness = record ? Math.round(record.lastFitness * 100) : 0; return <View key={persona.id} style={styles.evolutionRow}><Image source={persona.avatarSource ?? { uri: persona.avatarUri }} style={styles.evolutionAvatar} /><View style={styles.evolutionCopy}><Text style={styles.evolutionName}>{persona.name}</Text><Text style={styles.evolutionMeta}>{summary.generationLine}{summary.fitnessLine ? ` · ${summary.fitnessLine}` : ""}</Text>{record && <FitnessBar percent={fitness} reduceMotion={reduceMotion} />}</View>{summary.statusLine && <Text style={styles.evolutionStatus}>{summary.statusLine}</Text>}</View>; })}</View>}</SectionCard>;
}

function FitnessBar({ percent, reduceMotion }: { percent: number; reduceMotion: boolean }) {
  const width = useSharedValue(0);
  useEffect(() => { width.value = reduceMotion ? percent : withTiming(percent, { duration: 500 }); }, [percent, reduceMotion, width]);
  const animated = useAnimatedStyle(() => ({ width: `${width.value}%` }));
  return <View style={styles.barTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}><Animated.View style={[styles.barFill, animated]} /></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink },
  content: { paddingHorizontal: 22, paddingTop: 12 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  loadingText: { color: APP_COLORS.mint, writingDirection: "rtl" },
  errorTitle: { color: APP_COLORS.cream, fontSize: 19, fontWeight: "900", writingDirection: "rtl" },
  pageHeader: { marginBottom: 12 },
  pageTitle: { color: APP_COLORS.cream, fontSize: 26, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
   pageSubtitle: { color: APP_COLORS.mint, fontSize: 12, textAlign: "right", writingDirection: "rtl", marginTop: 3 },
   syncStatus: { minHeight: 36, flexDirection: arabicRow(), alignItems: "center", gap: 8, paddingHorizontal: 12, marginBottom: 10, borderRadius: 12, backgroundColor: "rgba(227,179,65,0.12)", borderWidth: 1, borderColor: "rgba(227,179,65,0.3)" },
   syncStatusError: { backgroundColor: "rgba(220,80,80,0.1)", borderColor: "rgba(220,80,80,0.35)" },
   syncStatusText: { flex: 1, color: APP_COLORS.goldPale, fontSize: 11, writingDirection: "rtl" },
  profileCard: { padding: 16, borderRadius: 20, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: APP_COLORS.gold, gap: 12 },
  profileTop: { flexDirection: arabicRow(), alignItems: "center", gap: 12 },
  avatarFrame: { padding: 2, borderRadius: 34, borderWidth: 2, borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.15)" },
  profileAvatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: APP_COLORS.pine },
  profileCopy: { flex: 1, alignItems: "flex-start" },
  profileName: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  profileStatus: { color: APP_COLORS.mint, fontSize: 11, marginTop: 3, writingDirection: "rtl" },
  editButton: { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)" },
  editButtonText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
   titlePill: { minHeight: 44, paddingHorizontal: 10, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(227,179,65,0.22)", borderWidth: 1, borderColor: APP_COLORS.gold, marginTop: 5 },
  titlePillText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "900", writingDirection: "rtl" },
  metricsRow: { flexDirection: arabicRow(), alignItems: "stretch" },
  metric: { flex: 1, alignItems: "center", justifyContent: "center" },
  metricDivider: { width: 1, backgroundColor: "rgba(255,248,231,0.15)", marginVertical: 3 },
  metricValue: { color: APP_COLORS.goldPale, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  metricLabel: { color: APP_COLORS.mint, fontSize: 10, marginTop: 1, writingDirection: "rtl" },
  metricFootnote: { color: APP_COLORS.mint, fontSize: 10, textAlign: "right", writingDirection: "rtl" },
  partnerCard: { flexDirection: arabicRow(), alignItems: "center", gap: 10, marginTop: 12, padding: 14, borderRadius: 18, backgroundColor: "rgba(227,179,65,0.09)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  partnerAvatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: APP_COLORS.pine },
  partnerCopy: { flex: 1, alignItems: "flex-start" },
  partnerTitle: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", writingDirection: "rtl" },
  partnerMeta: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  primaryButton: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  primaryButtonText: { color: APP_COLORS.night, fontSize: 12, fontWeight: "900", writingDirection: "rtl" },
  secondaryButton: { minHeight: 44, minWidth: 80, paddingHorizontal: 12, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.24)" },
  secondaryButtonText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  careerGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  careerTile: { width: "31%", minHeight: 72, flexGrow: 1, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  careerValue: { color: APP_COLORS.goldPale, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  careerLabel: { color: APP_COLORS.mint, fontSize: 10, marginTop: 2, textAlign: "center", writingDirection: "rtl" },
  sectionAction: { minHeight: 44, paddingHorizontal: 10, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,248,231,0.08)" },
  sectionActionText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "900", writingDirection: "rtl" },
  badgeGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  badgeTile: { width: "48%", flexGrow: 1, alignItems: "center", padding: 12, borderRadius: 14, backgroundColor: "rgba(227,179,65,0.14)", borderWidth: 1, borderColor: APP_COLORS.gold },
  badgeTileLocked: { backgroundColor: "rgba(255,248,231,0.04)", borderColor: "rgba(255,248,231,0.18)" },
  badgeIcon: { fontSize: 26 },
  badgeTitle: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "900", textAlign: "center", writingDirection: "rtl", marginTop: 5 },
  badgeDescription: { color: APP_COLORS.mint, fontSize: 10, textAlign: "center", writingDirection: "rtl", marginTop: 3 },
  badgeProgress: { color: APP_COLORS.goldPale, fontSize: 10, marginTop: 5, writingDirection: "rtl" },
  evolutionList: { gap: 2 },
  evolutionRow: { flexDirection: arabicRow(), alignItems: "center", gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: "rgba(255,248,231,0.12)" },
  evolutionAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: APP_COLORS.pine },
  evolutionCopy: { flex: 1, alignItems: "flex-start" },
  evolutionName: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  evolutionMeta: { color: APP_COLORS.mint, fontSize: 11, writingDirection: "rtl", marginTop: 2 },
  evolutionStatus: { color: APP_COLORS.goldPale, fontSize: 10, fontWeight: "800", writingDirection: "rtl" },
  barTrack: { height: 5, borderRadius: 3, marginTop: 5, backgroundColor: "rgba(255,248,231,0.14)", overflow: "hidden", alignSelf: "stretch" },
  barFill: { height: "100%", borderRadius: 3, backgroundColor: APP_COLORS.gold },
  emptyText: { color: APP_COLORS.mint, fontSize: 12, lineHeight: 19, textAlign: "right", writingDirection: "rtl" },
  notice: { color: APP_COLORS.goldPale, fontSize: 12, lineHeight: 18, textAlign: "right", writingDirection: "rtl", marginTop: 14 },
  sheetModal: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(5,25,18,0.72)" },
  sheet: { maxHeight: "82%", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 24, backgroundColor: APP_COLORS.ink, borderTopWidth: 1, borderColor: APP_COLORS.gold },
  sheetTitle: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  sheetScroll: { paddingTop: 12, paddingBottom: 14 },
  titleOption: { minHeight: 56, justifyContent: "center", paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,248,231,0.2)", marginBottom: 8 },
  titleOptionSelected: { borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.16)" },
  titleOptionLocked: { opacity: 0.5 },
  titleOptionLabel: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  titleOptionDescription: { color: APP_COLORS.mint, fontSize: 11, textAlign: "right", writingDirection: "rtl", marginTop: 2 },
  sheetClose: { minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  sheetCloseText: { color: APP_COLORS.night, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
});
