import { useCallback, useEffect, useMemo, useState } from "react";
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
import { router } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { AccountManagementSection } from "@/components/account/account-management-section";
import { MembershipAuthSheet, type MembershipAuthMode } from "@/components/account/membership-auth-sheet";
import { ProfileEditorSheet } from "@/components/account/profile-editor-sheet";
import { openAdminRoute } from "@/lib/admin-navigation";
import { RoyalScreenBackdrop, RoyalScreenHeader } from "@/components/ui/royal-screen-shell";
import { SectionCard, useReduceMotion } from "@/components/ui/section-card";
import { HomeCardCrestFinial } from "@/components/tarneeb/home-majlis-stage";
import {
  useAccountController,
  type AccountController,
  type AccountPendingAction,
  type AccountSyncState,
} from "@/hooks/useAccountController";
import { applyTitleRewardOverrides, getUnlockedTitles, resolveDisplayTitle, withCampaignTitle, type PlayerTitleState } from "@/lib/tarneeb/player-titles";
import { useGame } from "@/lib/tarneeb/game-context";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { useCampaign } from "@/lib/tarneeb/campaign/campaign-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { AvatarFrameRing } from "@/components/tarneeb/avatar-frame-ring";
import { PlayerInboxSheet } from "@/components/tarneeb/player-inbox-sheet";
import { RoyalBadgeArt, RoyalSvgIcon } from "@/components/tarneeb/royal-icons";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import { evaluateAchievements, type BadgeState } from "@/lib/tarneeb/achievements";
import { summarizeCareer, type CareerSummary } from "@/lib/tarneeb/career-stats";
import { formatEvolutionSummary } from "@/lib/tarneeb/evolution-display";
import { suitSymbol } from "@/lib/tarneeb/engine";
import { resolveAvatarSource, getAiPersona, AVAILABLE_AI_PERSONAS } from "@/lib/tarneeb/personas";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, APP_SURFACES } from "@/lib/tarneeb/theme-tokens";
import { getAchievementBadgeAsset, getHubIconAsset } from "@/lib/tarneeb/ui-art";
import {
  buildGuestAccountRiskSummary,
  MEMBER_EXCLUSIVE_PERKS,
  type GuestAccountRiskSummary,
} from "@/lib/tarneeb/member-perks";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";

/** محاذاة عناوين البطاقات المشتركة — شاشة حسابي شجرة RTL غير مثبتة. */
const sectionTextAlign = { textAlign: rtlTextAlign() };

export default function AccountScreen() {
  const appTheme = useAppTheme();
  const insets = useSafeAreaInsets();
  const controller = useAccountController();
  const playerLive = usePlayerAccountLive();
  const [profileEditorVisible, setProfileEditorVisible] = useState(false);
  const [authSheetMode, setAuthSheetMode] = useState<MembershipAuthMode | null>(null);
  const [inboxVisible, setInboxVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void controller.refresh();
      void playerLive.refresh();
    }, [controller.refresh, playerLive.refresh]),
  );

  const { snapshot, loadState } = controller;
  const career = useMemo(() => summarizeCareer(snapshot.records), [snapshot.records]);
  const progressionLevel = useProgression().level.level;
  const campaignCompleted = useCampaign().isCompleted;
  const remoteConfig = useRemoteGameConfig();
  const registrationEnabled = remoteConfig.config.features.registrationEnabled;
  const rewardOverrides = remoteConfig.config.progression.unlockMatrix.rewardOverrides;
  const titles = useMemo(
    () =>
      withCampaignTitle(
        applyTitleRewardOverrides(
          getUnlockedTitles(career, progressionLevel),
          progressionLevel,
          rewardOverrides,
          playerLive.grantedRewardIds,
        ),
        campaignCompleted,
      ),
    [career, progressionLevel, rewardOverrides, playerLive.grantedRewardIds, campaignCompleted],
  );
  const displayTitle = resolveDisplayTitle(titles, snapshot.profile?.titleKey ?? null);
  const badges = useMemo(
    () => evaluateAchievements(snapshot.records, snapshot.partners.length > 0),
    [snapshot.records, snapshot.partners.length],
  );
  const unlockedBadges = badges.filter((badge) => badge.unlocked).length;
  const guestRisk = useMemo(
    () =>
      buildGuestAccountRiskSummary({
        level: progressionLevel,
        totalRounds: career.totalRounds,
        unlockedBadges,
        savedPartnersCount: snapshot.partners.length,
      }),
    [progressionLevel, career.totalRounds, unlockedBadges, snapshot.partners.length],
  );

  if (loadState === "loading") {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: appTheme.colors.ink }]} edges={TAB_SCREEN_SAFE_EDGES}>
        <RoyalScreenBackdrop />
        <View style={styles.loading}>
          <ActivityIndicator color={APP_COLORS.gold} size="large" />
          <Text style={[styles.loadingText, { color: appTheme.colors.mint }]}>نجهّز لوحة اللاعب…</Text>
        </View>
      </SafeAreaView>
    );
  }
  if (loadState === "error") {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: appTheme.colors.ink }]} edges={TAB_SCREEN_SAFE_EDGES}>
        <RoyalScreenBackdrop />
        <View style={styles.loading}>
          <Text style={styles.errorTitle}>تعذر فتح لوحة اللاعب</Text>
          <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>بياناتك المحلية لم تتأثر. حاول قراءة الحساب مرة أخرى.</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="إعادة تحميل الحساب"
            onPress={() => void controller.refresh()}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: appTheme.colors.ink }]} edges={TAB_SCREEN_SAFE_EDGES}>
      <RoyalScreenBackdrop />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}
      >
        <RoyalScreenHeader
          eyebrow="ديوان العضوية"
          title="حسابي"
          trailing={
            <View style={[styles.accountStatePill, snapshot.user && styles.accountStatePillMember]}>
              <View style={[styles.accountStateDot, !snapshot.user && { backgroundColor: appTheme.colors.mint }, snapshot.user && styles.accountStateDotMember]} />
              <Text style={[styles.accountStateText, !snapshot.user && { color: appTheme.colors.mint }, snapshot.user && styles.accountStateTextMember]}>
                {snapshot.user ? "عضو مسجّل" : "وضع الضيف"}
              </Text>
            </View>
          }
        />

        {!snapshot.user ? (
          <GuestAccountShowcase
            risk={guestRisk}
            registrationEnabled={registrationEnabled}
            onOpenRegister={() => setAuthSheetMode("register")}
            onOpenLogin={() => setAuthSheetMode("login")}
          />
        ) : (
          <>
            <SyncStatus state={controller.syncState} pendingAction={controller.pendingAction} />

            <ProfileHero
              controller={controller}
              career={career}
              titles={titles}
              displayTitle={displayTitle}
              unlockedBadges={unlockedBadges}
              unreadCount={playerLive.unreadCount}
              unclaimedGiftsCount={playerLive.unclaimedGiftsCount}
              onOpenInbox={() => setInboxVisible(true)}
              onEdit={() => setProfileEditorVisible(true)}
            />

            <AccountManagementSection controller={controller} />

            <CareerSection career={career} />
            <AchievementsSection badges={badges} unlockedCount={unlockedBadges} />
            <EvolutionSection controller={controller} />

            <MembershipCard
              controller={controller}
              registrationEnabled={registrationEnabled}
              unreadCount={playerLive.unreadCount}
              unclaimedGiftsCount={playerLive.unclaimedGiftsCount}
              onOpenInbox={() => setInboxVisible(true)}
              onOpenRegister={() => setAuthSheetMode("register")}
              onOpenLogin={() => setAuthSheetMode("login")}
              onOpenChangePassword={() => setAuthSheetMode("change-password")}
              onLogout={() => void controller.logout().finally(() => void playerLive.refresh())}
            />

            <ProfileEditorSheet
              visible={profileEditorVisible}
              controller={controller}
              onClose={() => setProfileEditorVisible(false)}
            />
            <PlayerInboxSheet
              visible={inboxVisible}
              onClose={() => setInboxVisible(false)}
            />
          </>
        )}

        {controller.notice && (
          <View style={styles.noticeBox}>
            <Text accessibilityLiveRegion="polite" style={styles.notice}>{controller.notice}</Text>
          </View>
        )}

        <MembershipAuthSheet
          visible={authSheetMode !== null}
          initialMode={authSheetMode ?? (registrationEnabled ? "register" : "login")}
          registrationEnabled={registrationEnabled}
          controller={controller}
          onSuccess={() => {
            setAuthSheetMode(null);
            void playerLive.refresh();
          }}
          onClose={() => {
            setAuthSheetMode(null);
            void playerLive.refresh();
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function GuestAccountShowcase({
  risk,
  registrationEnabled,
  onOpenRegister,
  onOpenLogin,
}: {
  risk: GuestAccountRiskSummary;
  registrationEnabled: boolean;
  onOpenRegister: () => void;
  onOpenLogin: () => void;
}) {
  const appTheme = useAppTheme();
  const handlePerkPress = registrationEnabled ? onOpenRegister : onOpenLogin;
  return (
    <>
      <View style={styles.heroWrap}>
        <HomeCardCrestFinial />
        <View style={[styles.guestHeroCard, { backgroundColor: appTheme.surfaces.cardSurfaceElevated, shadowColor: appTheme.surfaces.cardShadow }]}>
          <View pointerEvents="none" style={styles.heroGlowClip}>
            <View style={styles.heroGlow} />
          </View>
          <View style={styles.guestHeroHeader}>
            <RoyalBadgeArt source={getHubIconAsset("crown")} fallback="👑" size={52} />
            <Text style={styles.guestHeroTitle}>عضوية مجلس طرنيب المجانية</Text>
            <Text style={[styles.guestHeroSubtitle, { color: appTheme.colors.mintPale }]}>
              احفظ مسيرتك سحابيًا وافتح مزايا الأعضاء الحصرية فور التسجيل.
            </Text>
          </View>

        <View style={[styles.guestRiskCard, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]}>
          <Text style={styles.guestRiskLabel}>تقدّمك المحفوظ على هذا الجهاز فقط</Text>
          <View style={styles.guestRiskPills}>
            <View style={styles.guestRiskPill}>
              <Text style={styles.guestRiskPillText}>المستوى {risk.level}</Text>
            </View>
            <View style={styles.guestRiskPill}>
              <Text style={styles.guestRiskPillText}>{risk.totalRounds} جولة</Text>
            </View>
            <View style={styles.guestRiskPill}>
              <Text style={styles.guestRiskPillText}>{risk.unlockedBadges} أوسمة</Text>
            </View>
            {risk.savedPartnersCount > 0 ? (
              <View style={styles.guestRiskPill}>
                <Text style={styles.guestRiskPillText}>{risk.savedPartnersCount} شريك محفوظ</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.guestRiskWarning}>
            {risk.hasLocalProgress
              ? "تنبيه: هذا التقدّم معرّض للضياع عند مسح بيانات المتصفح أو تغيير الهاتف — يُحفظ في حسابك تلقائيًا فور التسجيل."
              : "تنبيه: أي تقدّم تحققه كضيف يبقى على هذا الجهاز فقط وقد يضيع عند مسح المتصفح أو تغيير الهاتف."}
          </Text>
        </View>

        <View style={styles.guestCtaCol}>
          {registrationEnabled ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="إنشاء حساب مجاني وحفظ تقدّمي"
              activeOpacity={0.85}
              onPress={onOpenRegister}
              style={styles.guestPrimaryBtn}
            >
              <Text style={styles.guestPrimaryBtnText}>إنشاء حساب مجاني وحفظ تقدّمي</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.guestPauseNotice}>
              <Text style={styles.guestPauseNoticeText}>
                التسجيل موقوف مؤقتًا من الإدارة — يمكنك تسجيل الدخول بحسابك الحالي.
              </Text>
            </View>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="تسجيل الدخول"
            activeOpacity={0.85}
            onPress={onOpenLogin}
            style={styles.guestSecondaryBtn}
          >
            <Text style={styles.guestSecondaryBtnText}>لدي حساب — تسجيل الدخول</Text>
          </TouchableOpacity>
        </View>
        </View>
      </View>

      <SectionCard
        title="مزايا تُفتح فور التسجيل"
        hint="اضغط على أي ميزة لفتحها بحساب مجاني."
        titleStyle={sectionTextAlign}
        hintStyle={sectionTextAlign}
      >
        <View style={styles.guestPerksList}>
          {MEMBER_EXCLUSIVE_PERKS.map((perk) => (
            <TouchableOpacity
              key={perk.id}
              accessibilityRole="button"
              accessibilityLabel={`فتح ميزة ${perk.title} بالتسجيل`}
              activeOpacity={0.82}
              onPress={handlePerkPress}
              style={[styles.guestPerkRow, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]}
            >
              <View style={styles.guestPerkLockBadge}>
                <RoyalSvgIcon name="lock" size={16} color={APP_COLORS.goldPale} />
              </View>
              <View style={styles.guestPerkCopy}>
                <Text style={styles.guestPerkTitle}>{perk.title}</Text>
                <Text style={[styles.guestPerkDescription, { color: appTheme.colors.mint }]}>{perk.description}</Text>
              </View>
              <View style={styles.guestPerkTag}>
                <Text style={styles.guestPerkTagText}>للأعضاء</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </SectionCard>
    </>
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
          : state === "syncing"
            ? "جارٍ المزامنة"
            : null;
  const text = state === "synced"
    ? "متزامن مع الحساب السحابي"
    : state === "pending"
      ? "محفوظ على الجهاز · المزامنة معلقة"
      : state === "offline"
        ? "غير متصل · ستُعاد المزامنة لاحقًا"
        : state === "error"
          ? "تعذر الاتصال · البيانات المحلية سليمة"
          : action ?? "جارٍ المزامنة";
  return (
    <View
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      style={[styles.syncStatus, (state === "error" || state === "offline") && styles.syncStatusError]}
    >
      {state === "syncing" && <ActivityIndicator color={APP_COLORS.gold} size="small" />}
      <Text style={styles.syncStatusText}>{text}</Text>
    </View>
  );
}

function MembershipCard({
  controller,
  registrationEnabled = true,
  unreadCount = 0,
  unclaimedGiftsCount = 0,
  onOpenInbox,
  onOpenRegister,
  onOpenLogin,
  onOpenChangePassword,
  onLogout,
}: {
  controller: AccountController;
  registrationEnabled?: boolean;
  unreadCount?: number;
  unclaimedGiftsCount?: number;
  onOpenInbox: () => void;
  onOpenRegister: () => void;
  onOpenLogin: () => void;
  onOpenChangePassword: () => void;
  onLogout: () => void;
}) {
  const appTheme = useAppTheme();
  const { snapshot, pendingAction } = controller;
  const user = snapshot.user;

  if (!user) {
    return (
      <View style={[styles.membershipCard, { backgroundColor: appTheme.surfaces.cardSurface }]}>
        <View style={styles.membershipHeader}>
          <Text style={styles.membershipTitle}>عضوية طرنيب</Text>
          <Text style={[styles.membershipSubtitle, { color: appTheme.colors.mint }]}>
            {registrationEnabled
              ? "أنشئ حسابًا مجانيًا لحفظ تقدّمك وشركائك المخصصين، والمزامنة بين أجهزتك، والمنافسة في قائمة المتصدرين."
              : "التسجيل موقوف مؤقتًا من الإدارة — يمكنك تسجيل الدخول بحسابك الحالي."}
          </Text>
        </View>
        <View style={styles.membershipButtons}>
          {registrationEnabled ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="إنشاء حساب جديد"
              activeOpacity={0.85}
              onPress={onOpenRegister}
              style={styles.memberPrimaryBtn}
            >
              <Text style={styles.memberPrimaryBtnText}>إنشاء حساب</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="تسجيل الدخول"
            activeOpacity={0.85}
            onPress={onOpenLogin}
            style={styles.memberSecondaryBtn}
          >
            <Text style={styles.memberSecondaryBtnText}>تسجيل الدخول</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.membershipCard,
        styles.membershipCardActive,
        {
          backgroundColor: appTheme.surfaces.cardSurfaceElevated,
          borderColor: appTheme.chrome.memberActiveBorder,
        },
      ]}
    >
      <View style={styles.membershipHeader}>
        <View style={styles.memberIdentityRow}>
          <Text style={styles.membershipTitle}>حسابك المسجّل</Text>
          {user.username ? <Text style={styles.memberUsername}>@{user.username}</Text> : null}
        </View>
        <View style={styles.memberMetaList}>
          {user.email ? <Text style={[styles.memberMetaItem, { color: appTheme.colors.mintPale }]}>{user.email}</Text> : null}
          {user.phone ? <Text style={[styles.memberMetaItem, { color: appTheme.colors.mintPale }]}>{user.phone}</Text> : null}
        </View>
      </View>
      <View style={styles.membershipButtons}>
        {user.loginMethod === "local" && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="تغيير كلمة المرور"
            activeOpacity={0.85}
            onPress={onOpenChangePassword}
            style={styles.memberSecondaryBtn}
          >
            <Text style={styles.memberSecondaryBtnText}>كلمة المرور</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="تسجيل الخروج"
          accessibilityState={{ busy: pendingAction === "logout" }}
          disabled={pendingAction === "logout"}
          activeOpacity={0.85}
          onPress={onLogout}
          style={styles.memberLogoutBtn}
        >
          <Text style={styles.memberLogoutBtnText}>
            {pendingAction === "logout" ? "جارٍ الخروج…" : "تسجيل الخروج"}
          </Text>
        </TouchableOpacity>
      </View>
      {(user.role === "admin" || user.role === "moderator") && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="فتح لوحة التحكم الإدارية"
          activeOpacity={0.85}
          onPress={() => openAdminRoute(router)}
          style={styles.memberPrimaryBtn}
        >
          <Text style={styles.memberPrimaryBtnText}>لوحة التحكم الإدارية</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function ProfileHero({
  controller,
  career,
  titles,
  displayTitle,
  unlockedBadges,
  unreadCount = 0,
  unclaimedGiftsCount = 0,
  onOpenInbox,
  onEdit,
}: {
  controller: AccountController;
  career: CareerSummary;
  titles: PlayerTitleState[];
  displayTitle: PlayerTitleState;
  unlockedBadges: number;
  unreadCount?: number;
  unclaimedGiftsCount?: number;
  onOpenInbox: () => void;
  onEdit: () => void;
}) {
  const appTheme = useAppTheme();
  const [titlePickerVisible, setTitlePickerVisible] = useState(false);
  const { snapshot } = controller;
  const profile = snapshot.profile;
  const reduceMotion = useReduceMotion();
  const maxGeneration = Math.max(
    ...Object.values(snapshot.evolvedPersonas).map((record) => record?.generation ?? 0),
    ...snapshot.partners.map((partner) => partner.generation),
    0,
  );
  const level = useProgression().level.level;
  const avatarFrame = useGame().settings.avatarFrame;
  const nextTitle = titles.find((title) => !title.unlocked);
  const titleProgress = nextTitle ? getTitleProgress(nextTitle.key, career, level) : 100;
  const inboxBadgeLabel =
    unclaimedGiftsCount > 0
      ? `الرسائل (${unclaimedGiftsCount} هدية)`
      : unreadCount > 0
        ? `الرسائل (${unreadCount})`
        : "الرسائل والهدايا";

  return (
    <View style={styles.heroWrap}>
      <HomeCardCrestFinial />
      <View style={[styles.heroCard, { backgroundColor: appTheme.surfaces.cardSurfaceElevated, shadowColor: appTheme.surfaces.cardShadow }]}>
        <View pointerEvents="none" style={styles.heroGlowClip}>
          <View style={styles.heroGlow} />
        </View>

      <View style={styles.profileLine}>
        <AvatarFrameRing frame={avatarFrame} style={styles.avatarFrame}>
          <Image source={resolveAvatarSource(profile ?? { avatarKey: "male" })} style={[styles.profileAvatar, { backgroundColor: appTheme.colors.deepGreen }]} />
          <View style={[styles.avatarBadge, { borderColor: appTheme.colors.pine }]}>
            <Text style={styles.avatarBadgeText}>{level}</Text>
          </View>
        </AvatarFrameRing>
        <View style={styles.profileCopy}>
          <Text style={styles.profileName} numberOfLines={1}>
            {profile?.name ?? "لاعب طرنيب"}
          </Text>
          <Text style={[styles.profileStatus, { color: appTheme.colors.mint }]} numberOfLines={1}>
            {snapshot.user?.username
              ? `@${snapshot.user.username} · متزامن سحابيًا`
              : snapshot.user
                ? "حساب متزامن عبر أجهزتك"
                : "بياناتك محفوظة على هذا الجهاز"}
          </Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="تعديل البروفايل"
          activeOpacity={0.82}
          onPress={onEdit}
          style={styles.editButton}
        >
          <Text style={styles.editButtonText}>تعديل</Text>
        </TouchableOpacity>
      </View>

      {/* شارة اللقب واختصار الرسائل/الهدايا في صف مريح بلا أي تداخل */}
      <View style={styles.titleRow}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="اختيار لقب اللاعب"
          activeOpacity={0.82}
          onPress={() => setTitlePickerVisible(true)}
          style={styles.titlePill}
        >
          <Text style={styles.titlePillText}>✦ {displayTitle.label} ▾</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="صندوق الرسائل والهدايا"
          activeOpacity={0.82}
          onPress={onOpenInbox}
          style={[
            styles.titlePill,
            unclaimedGiftsCount === 0 && unreadCount === 0 && styles.editButton,
          ]}
        >
          <Text style={styles.titlePillText}>{inboxBadgeLabel}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.heroDivider} />

      <View style={styles.progressHeading}>
        <View style={styles.progressHeadingCopy}>
          <Text style={[styles.progressLabel, { color: appTheme.colors.mint }]}>اللقب القادم</Text>
          <Text style={styles.progressTitle}>{nextTitle?.label ?? "أسطورة المسيرة"}</Text>
        </View>
        <Text style={styles.progressValue}>{titleProgress}%</Text>
      </View>
      <View style={[styles.heroProgressTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]}>
        <View style={[styles.heroProgressFill, { width: `${titleProgress}%` }]} />
      </View>
      <Text style={[styles.progressHint, { color: appTheme.colors.mint }]}>
        {nextTitle ? nextTitle.description : "فتحت كل الألقاب المتاحة"}
      </Text>

      <View style={styles.metricsRow}>
        <HeroMetric value={career.totalRounds} label="جولة" reduceMotion={reduceMotion} />
        <View style={styles.metricDivider} />
        <HeroMetric value={snapshot.partners.length} label="شركاء" reduceMotion={reduceMotion} />
        <View style={styles.metricDivider} />
        <HeroMetric value={unlockedBadges} label="أوسمة" reduceMotion={reduceMotion} />
        <View style={styles.metricDivider} />
        <HeroMetric value={maxGeneration} label="أعلى جيل" reduceMotion={reduceMotion} />
      </View>

      <TitlePickerSheet
        visible={titlePickerVisible}
        titles={titles}
        selected={displayTitle.key}
        onClose={() => setTitlePickerVisible(false)}
        onSelect={(key) => {
          void controller.selectTitle(key).then((saved) => {
            if (saved) setTitlePickerVisible(false);
          });
        }}
      />
      </View>
    </View>
  );
}

const LEVEL_TITLE_TARGETS: Record<string, number> = { rising: 2, "table-owner": 7, master: 15, sheikh: 30 };

function getTitleProgress(key: string, career: CareerSummary, level: number) {
  const levelTarget = LEVEL_TITLE_TARGETS[key];
  if (levelTarget) return Math.min(100, Math.round((level / levelTarget) * 100));
  if (key === "risk-taker") return Math.min(100, Math.round((career.bestBidMade / 11) * 100));
  if (key === "accountant") return Math.min(100, Math.round((career.ownContractRate / 60) * Math.min(1, career.ownContractAttempts / 10) * 100));
  if (key === "sniper") return Math.min(100, Math.round((career.opponentBreaks / 5) * 100));
  if (key === "legend") return Math.min(100, Math.round((career.totalRounds / 50) * 100));
  return 100;
}

function TitlePickerSheet({
  visible,
  titles,
  selected,
  onClose,
  onSelect,
}: {
  visible: boolean;
  titles: PlayerTitleState[];
  selected: string;
  onClose: () => void;
  onSelect: (key: string) => void;
}) {
  const appTheme = useAppTheme();
  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetModal}>
        <Pressable accessibilityLabel="إغلاق اختيار اللقب" style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]} onPress={onClose} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: appTheme.colors.ink }, WEB_MODAL_SHEET_FRAME]}>
          <Text style={styles.sheetTitle}>اختر لقبك</Text>
          <ScrollView contentContainerStyle={styles.sheetScroll}>
            {titles.map((title) => (
              <TouchableOpacity
                key={title.key}
                accessibilityRole="radio"
                accessibilityState={{ selected: selected === title.key, disabled: !title.unlocked }}
                disabled={!title.unlocked}
                onPress={() => onSelect(title.key)}
                style={[
                  styles.titleOption,
                  selected === title.key && styles.titleOptionSelected,
                  !title.unlocked && styles.titleOptionLocked,
                ]}
              >
                <View style={styles.titleOptionHeader}>
                  {title.unlocked ? (
                    <Text style={styles.titleOptionStar}>✦</Text>
                  ) : (
                    <RoyalSvgIcon name="lock" size={14} color={appTheme.colors.mint} />
                  )}
                  <Text style={styles.titleOptionLabel}>{title.label}</Text>
                </View>
                <Text style={[styles.titleOptionDescription, { color: appTheme.colors.mint }]}>{title.description}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="إغلاق اختيار اللقب" onPress={onClose} style={styles.sheetClose}>
            <Text style={styles.sheetCloseText}>إغلاق</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function HeroMetric({ value, label, reduceMotion }: { value: number; label: string; reduceMotion: boolean }) {
  const appTheme = useAppTheme();
  return (
    <View style={styles.metric}>
      <AnimatedNumber value={value} reduceMotion={reduceMotion} />
      <Text style={[styles.metricLabel, { color: appTheme.colors.mint }]}>{label}</Text>
    </View>
  );
}

function AnimatedNumber({ value, reduceMotion }: { value: number; reduceMotion: boolean }) {
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (reduceMotion) {
      setDisplay(value);
      return;
    }
    setDisplay(0);
    let step = 0;
    const timer = setInterval(() => {
      step++;
      setDisplay(step >= 10 ? value : Math.round((value * step) / 10));
      if (step >= 10) clearInterval(timer);
    }, 45);
    return () => clearInterval(timer);
  }, [value, reduceMotion]);
  return <Text style={styles.metricValue}>{display}</Text>;
}

function CareerSection({ career }: { career: CareerSummary }) {
  return (
    <SectionCard title="نبض المسيرة" hint="أهم أرقامك في مكان واحد." titleStyle={sectionTextAlign} hintStyle={sectionTextAlign}>
      <View style={styles.careerGrid}>
        <CareerTile value={`${career.roundWinRate}%`} label="نسبة الفوز" accent="gold" />
        <CareerTile value={`${career.currentWinStreak}`} label="سلسلة حالية" accent="mint" />
        <CareerTile value={`${career.ownContractRate}%`} label="نجاح العقود" accent="gold" />
        <CareerTile value={career.favoriteTrump ? suitSymbol(career.favoriteTrump) : "—"} label="الطرنيب المفضل" accent="mint" />
        <CareerTile value={`${career.kabwaCount}`} label="كبوة" accent="gold" />
        <CareerTile value={`+${career.bestSingleRoundScore}`} label="أفضل جولة" accent="mint" />
      </View>
    </SectionCard>
  );
}

function CareerTile({ value, label, accent }: { value: string; label: string; accent: "gold" | "mint" }) {
  const appTheme = useAppTheme();
  return (
    <View style={[styles.careerTile, accent === "mint" && [styles.careerTileMint, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]]}>
      <Text style={styles.careerValue}>{value}</Text>
      <Text style={[styles.careerLabel, { color: appTheme.colors.mint }]}>{label}</Text>
    </View>
  );
}

function AchievementsSection({ badges, unlockedCount }: { badges: BadgeState[]; unlockedCount: number }) {
  const appTheme = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const eligible = badges.filter((badge) => badge.unlocked || (badge.target && badge.progress > 0));
  const visible = expanded ? badges : eligible.slice(0, 4);

  return (
    <SectionCard
      titleStyle={sectionTextAlign}
      hintStyle={sectionTextAlign}
      title="الأوسمة"
      hint={`${unlockedCount} من ${badges.length} مفتوحة`}
      action={
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={expanded ? "طي الأوسمة" : "عرض جميع الأوسمة"}
          onPress={() => setExpanded((value) => !value)}
          style={styles.sectionAction}
        >
          <Text style={styles.sectionActionText}>{expanded ? "طي" : "عرض الكل"}</Text>
        </TouchableOpacity>
      }
    >
      {visible.length === 0 ? (
        <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>أكمل أول جولة لتبدأ هذه المجموعة.</Text>
      ) : (
        <View style={styles.twoColGrid}>
          {visible.map((badge) => (
            <View
              key={badge.id}
              accessibilityLabel={`${badge.title}، ${badge.description}`}
              style={[styles.badgeTile, !badge.unlocked && [styles.badgeTileLocked, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]]}
            >
              <RoyalBadgeArt
                source={getAchievementBadgeAsset(badge.id, badge.unlocked)}
                fallback={badge.unlocked ? badge.icon : "🔒"}
                size={42}
                fallbackStyle={styles.badgeIcon}
              />
              <Text style={styles.badgeTitle} numberOfLines={1}>{badge.title}</Text>
              <Text style={[styles.badgeDescription, { color: appTheme.colors.mint }]} numberOfLines={2}>{badge.description}</Text>
              {!badge.unlocked && badge.target !== undefined && (
                <Text style={styles.badgeProgress}>{badge.progress} / {badge.target}</Text>
              )}
            </View>
          ))}
        </View>
      )}
    </SectionCard>
  );
}

function EvolutionSection({ controller }: { controller: AccountController }) {
  const appTheme = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const records = controller.snapshot.evolvedPersonas;
  const reduceMotion = useReduceMotion();
  const activePersonas = AVAILABLE_AI_PERSONAS.filter((persona) => Boolean(records[persona.id]));
  const visible = expanded ? AVAILABLE_AI_PERSONAS : activePersonas.slice(0, 4);

  return (
    <SectionCard
      titleStyle={sectionTextAlign}
      hintStyle={sectionTextAlign}
      title="سجل التطور"
      hint="شخصيات تعلمت من مبارياتك."
      action={
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={expanded ? "طي إحصاءات التطور" : "عرض إحصاءات التطور"}
          onPress={() => setExpanded((value) => !value)}
          style={styles.sectionAction}
        >
          <Text style={styles.sectionActionText}>{expanded ? "طي" : "الكل"}</Text>
        </TouchableOpacity>
      }
    >
      {visible.length === 0 ? (
        <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>العب مباراة ليبدأ سجل التطور.</Text>
      ) : (
        <View style={styles.twoColGrid}>
          {visible.map((persona) => {
            const record = records[persona.id];
            const summary = formatEvolutionSummary(record ?? null);
            const fitness = record ? Math.round(record.lastFitness * 100) : 0;
            return (
              <View key={persona.id} style={[styles.evolutionCard, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]}>
                <View style={styles.evolutionTopRow}>
                  <Image
                    source={getAiPersona(persona.id).avatarSource ?? { uri: persona.avatarUri }}
                    style={[styles.evolutionAvatar, { backgroundColor: appTheme.colors.deepGreen }]}
                  />
                  <View style={styles.evolutionCopy}>
                    <Text style={styles.evolutionName} numberOfLines={1}>{persona.name}</Text>
                    <Text style={[styles.evolutionMeta, { color: appTheme.colors.mint }]} numberOfLines={1}>{summary.generationLine}</Text>
                  </View>
                </View>
                {record && <FitnessBar percent={fitness} reduceMotion={reduceMotion} />}
              </View>
            );
          })}
        </View>
      )}
    </SectionCard>
  );
}

function FitnessBar({ percent, reduceMotion }: { percent: number; reduceMotion: boolean }) {
  const appTheme = useAppTheme();
  const width = useSharedValue(0);
  useEffect(() => {
    width.value = reduceMotion ? percent : withTiming(percent, { duration: 500 });
  }, [percent, reduceMotion, width]);
  const animated = useAnimatedStyle(() => ({ width: `${width.value}%` }));
  return (
    <View style={[styles.barTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
      <Animated.View style={[styles.barFill, animated]} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  content: { paddingHorizontal: 16, paddingTop: 14 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  loadingText: { color: APP_COLORS.mint, writingDirection: "rtl" },
  errorTitle: { color: APP_COLORS.cream, fontSize: 19, fontWeight: "900", writingDirection: "rtl" },

  heroWrap: { position: "relative", paddingTop: 6 },
  heroGlowClip: { ...StyleSheet.absoluteFillObject, borderRadius: 22, overflow: "hidden" },
  accountStatePill: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: APP_SURFACES.pillSurface,
    borderWidth: 1,
    borderColor: APP_SURFACES.pillBorder,
  },
  accountStatePillMember: {
    backgroundColor: APP_SURFACES.accentSoft,
    borderColor: APP_SURFACES.accentBorder,
  },
  accountStateDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: APP_COLORS.mint },
  accountStateDotMember: { backgroundColor: "#4ADE80" },
  accountStateText: { color: APP_COLORS.mint, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  accountStateTextMember: { color: APP_COLORS.goldPale },

  syncStatus: {
    minHeight: 34,
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    marginBottom: 10,
    borderRadius: 12,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
  },
  syncStatusError: { backgroundColor: "rgba(245,152,146,0.12)", borderColor: "rgba(245,152,146,0.38)" },
  syncStatusText: { flex: 1, color: APP_COLORS.goldPale, fontSize: 11, textAlign: rtlTextAlign(), writingDirection: "rtl" },

  heroCard: {
    padding: 16,
    borderRadius: 22,
    backgroundColor: APP_SURFACES.cardSurfaceElevated,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorderStrong,
    shadowColor: APP_SURFACES.cardShadow,
    shadowOpacity: 0.38,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
    gap: 11,
    marginBottom: 12,
  },
  heroGlow: {
    position: "absolute",
    width: 170,
    height: 170,
    borderRadius: 85,
    top: -95,
    left: -45,
    backgroundColor: "rgba(227,179,65,0.12)",
  },
  profileLine: { flexDirection: arabicRow(), alignItems: "center", gap: 12 },
  avatarFrame: {
    padding: 2,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: APP_SURFACES.cardBorderStrong,
    backgroundColor: APP_SURFACES.pillSurface,
  },
  profileAvatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: APP_COLORS.deepGreen },
  avatarBadge: {
    position: "absolute",
    bottom: -2,
    left: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: APP_COLORS.gold,
    borderWidth: 2,
    borderColor: APP_COLORS.pine,
  },
  avatarBadgeText: { color: APP_COLORS.night, fontSize: 10.5, fontWeight: "900" },
  profileCopy: { flex: 1, alignItems: "flex-end" },
  profileName: {
    color: APP_COLORS.cream,
    fontSize: 19,
    lineHeight: 25,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  profileStatus: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  editButton: {
    minHeight: 38,
    paddingHorizontal: 13,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: APP_SURFACES.pillSurface,
    borderWidth: 1,
    borderColor: APP_SURFACES.pillBorder,
    flexShrink: 0,
  },
  editButtonText: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "800", writingDirection: "rtl" },

  titleRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 10 },
  titlePill: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
  },
  titlePillText: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "900", writingDirection: "rtl" },
  levelText: { color: APP_COLORS.mint, fontSize: 11.5, fontWeight: "800", writingDirection: "rtl" },

  heroDivider: { height: 1, backgroundColor: APP_SURFACES.divider },
  progressHeading: { flexDirection: arabicRow(), alignItems: "flex-end", justifyContent: "space-between" },
  progressHeadingCopy: { alignItems: "flex-end" },
  progressLabel: { color: APP_COLORS.mint, fontSize: 10.5, writingDirection: "rtl" },
  progressTitle: { color: APP_COLORS.cream, fontSize: 14.5, fontWeight: "900", writingDirection: "rtl", marginTop: 1 },
  progressValue: { color: APP_COLORS.goldPale, fontSize: 17, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  heroProgressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: APP_SURFACES.segmentedTrack,
    overflow: "hidden",
    flexDirection: arabicRow(),
  },
  heroProgressFill: { height: "100%", borderRadius: 4, backgroundColor: APP_COLORS.gold },
  progressHint: { color: APP_COLORS.mint, fontSize: 11, textAlign: rtlTextAlign(), writingDirection: "rtl" },

  metricsRow: { flexDirection: arabicRow(), alignItems: "stretch", marginTop: 2 },
  metric: { flex: 1, alignItems: "center", justifyContent: "center" },
  metricDivider: { width: 1, backgroundColor: APP_SURFACES.divider, marginVertical: 3 },
  metricValue: { color: APP_COLORS.goldPale, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  metricLabel: { color: APP_COLORS.mint, fontSize: 10.5, marginTop: 1, writingDirection: "rtl" },

  membershipCard: {
    padding: 15,
    borderRadius: 20,
    backgroundColor: APP_SURFACES.cardSurface,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
    gap: 12,
    marginBottom: 4,
  },
  membershipCardActive: {
    backgroundColor: APP_SURFACES.cardSurfaceElevated,
    borderColor: "rgba(74,222,128,0.42)",
  },
  membershipHeader: { alignItems: "flex-end", gap: 4 },
  memberIdentityRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", width: "100%" },
  membershipTitle: { color: APP_COLORS.cream, fontSize: 15.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  memberUsername: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "800", writingDirection: "ltr" },
  membershipSubtitle: { color: APP_COLORS.mint, fontSize: 11.5, lineHeight: 18, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  memberMetaList: { alignItems: "flex-end", gap: 2, marginTop: 2 },
  memberMetaItem: { color: APP_COLORS.mintPale, fontSize: 11.5, writingDirection: "ltr" },
  membershipButtons: { flexDirection: arabicRow(), gap: 10 },
  memberPrimaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  memberPrimaryBtnText: { color: APP_COLORS.night, fontSize: 13.5, fontWeight: "900", writingDirection: "rtl" },
  memberSecondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: APP_SURFACES.pillSurface,
    borderWidth: 1,
    borderColor: APP_SURFACES.pillBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  memberSecondaryBtnText: { color: APP_COLORS.cream, fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  memberLogoutBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: "rgba(245,152,146,0.14)",
    borderWidth: 1,
    borderColor: "rgba(245,152,146,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  memberLogoutBtnText: { color: APP_COLORS.dangerSoft, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },

  primaryButton: { minHeight: 44, minWidth: 112, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  primaryButtonText: { color: APP_COLORS.night, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },

  careerGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  careerTile: {
    width: "31%",
    minHeight: 72,
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
  },
  careerTileMint: { backgroundColor: APP_SURFACES.cardSurfaceSubtle, borderColor: APP_SURFACES.pillBorder },
  careerValue: { color: APP_COLORS.goldPale, fontSize: 19, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  careerLabel: { color: APP_COLORS.mint, fontSize: 10.5, marginTop: 2, textAlign: "center", writingDirection: "rtl" },

  sectionAction: {
    minHeight: 36,
    paddingHorizontal: 11,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: APP_SURFACES.pillSurface,
    borderWidth: 1,
    borderColor: APP_SURFACES.pillBorder,
  },
  sectionActionText: { color: APP_COLORS.goldPale, fontSize: 11.5, fontWeight: "900", writingDirection: "rtl" },

  twoColGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8, justifyContent: "space-between" },
  badgeTile: {
    width: "48%",
    minHeight: 114,
    alignItems: "center",
    justifyContent: "center",
    padding: 11,
    borderRadius: 15,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorderStrong,
  },
  badgeTileLocked: { backgroundColor: APP_SURFACES.cardSurfaceSubtle, borderColor: APP_SURFACES.pillBorder },
  badgeIcon: { fontSize: 24 },
  badgeTitle: { color: APP_COLORS.goldPale, fontSize: 12.5, fontWeight: "900", textAlign: "center", writingDirection: "rtl", marginTop: 5 },
  badgeDescription: { color: APP_COLORS.mint, fontSize: 10.5, lineHeight: 15, textAlign: "center", writingDirection: "rtl", marginTop: 3 },
  badgeProgress: { color: APP_COLORS.goldPale, fontSize: 10, marginTop: 4, writingDirection: "rtl" },

  evolutionCard: {
    width: "48%",
    padding: 11,
    borderRadius: 15,
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderWidth: 1,
    borderColor: APP_SURFACES.pillBorder,
    gap: 8,
  },
  evolutionTopRow: { flexDirection: arabicRow(), alignItems: "center", gap: 9 },
  evolutionAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: APP_COLORS.deepGreen },
  evolutionCopy: { flex: 1, alignItems: "flex-end" },
  evolutionName: { color: APP_COLORS.cream, fontSize: 13.5, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  evolutionMeta: { color: APP_COLORS.mint, fontSize: 10.5, lineHeight: 15, textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 1 },
  barTrack: { height: 5, borderRadius: 3, backgroundColor: APP_SURFACES.segmentedTrack, overflow: "hidden", alignSelf: "stretch", flexDirection: arabicRow() },
  barFill: { height: "100%", borderRadius: 3, backgroundColor: APP_COLORS.gold },

  emptyText: { color: APP_COLORS.mint, fontSize: 12, lineHeight: 19, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  noticeBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
  },
  notice: { color: APP_COLORS.goldPale, fontSize: 12, lineHeight: 18, textAlign: rtlTextAlign(), writingDirection: "rtl" },

  sheetModal: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(5,25,18,0.78)" },
  sheet: {
    maxHeight: "82%",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 18,
    paddingBottom: 24,
    backgroundColor: APP_COLORS.ink,
    borderTopWidth: 1,
    borderColor: APP_COLORS.gold,
  },
  sheetTitle: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  sheetScroll: { paddingTop: 12, paddingBottom: 14 },
  titleOption: { minHeight: 56, justifyContent: "center", paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,248,231,0.2)", marginBottom: 8 },
  titleOptionSelected: { borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.16)" },
  titleOptionLocked: { opacity: 0.5 },
  titleOptionHeader: { flexDirection: arabicRow(), alignItems: "center", gap: 6 },
  titleOptionStar: { color: APP_COLORS.gold, fontSize: 14, fontWeight: "900" },
  titleOptionLabel: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  titleOptionDescription: { color: APP_COLORS.mint, fontSize: 11, textAlign: rtlTextAlign(), writingDirection: "rtl", marginTop: 2 },
  sheetClose: { minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: APP_COLORS.gold },
  sheetCloseText: { color: APP_COLORS.night, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },

  guestHeroCard: {
    padding: 18,
    borderRadius: 22,
    backgroundColor: APP_SURFACES.cardSurfaceElevated,
    borderWidth: 1.2,
    borderColor: APP_SURFACES.cardBorderStrong,
    shadowColor: APP_SURFACES.cardShadow,
    shadowOpacity: 0.38,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
    gap: 14,
    marginBottom: 14,
  },
  guestHeroHeader: {
    alignItems: "center",
    gap: 8,
  },
  guestHeroTitle: {
    color: APP_COLORS.goldPale,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  guestHeroSubtitle: {
    color: APP_COLORS.mintPale,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    writingDirection: "rtl",
  },
  guestRiskCard: {
    alignItems: "flex-end",
    gap: 10,
    padding: 13,
    borderRadius: 16,
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
  },
  guestRiskLabel: {
    color: APP_COLORS.goldPale,
    fontSize: 12.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  guestRiskPills: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 8,
    width: "100%",
  },
  guestRiskPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
  },
  guestRiskPillText: {
    color: APP_COLORS.cream,
    fontSize: 11.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  guestRiskWarning: {
    color: APP_COLORS.dangerSoft,
    fontSize: 11.5,
    lineHeight: 18,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  guestCtaCol: {
    gap: 10,
  },
  guestPrimaryBtn: {
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 16,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  guestPrimaryBtnText: {
    color: APP_COLORS.night,
    fontSize: 14,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  guestSecondaryBtn: {
    minHeight: 44,
    borderRadius: 14,
    paddingHorizontal: 16,
    backgroundColor: APP_SURFACES.pillSurface,
    borderWidth: 1,
    borderColor: APP_SURFACES.pillBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  guestSecondaryBtnText: {
    color: APP_COLORS.cream,
    fontSize: 13.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  guestPauseNotice: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(245,152,146,0.12)",
    borderWidth: 1,
    borderColor: "rgba(245,152,146,0.4)",
  },
  guestPauseNoticeText: {
    color: APP_COLORS.dangerSoft,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    writingDirection: "rtl",
  },
  guestPerksList: {
    gap: 9,
  },
  guestPerkRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
  },
  guestPerkLockBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
    flexShrink: 0,
  },
  guestPerkCopy: {
    flex: 1,
    alignItems: "flex-end",
    gap: 2,
  },
  guestPerkTitle: {
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  guestPerkDescription: {
    color: APP_COLORS.mint,
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  guestPerkTag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
    flexShrink: 0,
  },
  guestPerkTagText: {
    color: APP_COLORS.goldPale,
    fontSize: 10.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
});
