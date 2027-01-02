import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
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
import { AvatarFramePicker } from "@/components/account/avatar-frame-picker";
import type { MembershipAuthMode } from "@/components/account/membership-auth-sheet";
import { ProfileEditorSheet } from "@/components/account/profile-editor-sheet";
import { openAdminRoute } from "@/lib/admin-navigation";
import { RoyalScreenBackdrop, RoyalScreenHeader } from "@/components/ui/royal-screen-shell";
import { SectionCard, useReduceMotion, useTactilePress } from "@/components/ui/section-card";
import { TabTransitionView } from "@/components/ui/tab-transition-view";
import { HomeCardCrestFinial } from "@/components/tarneeb/home-majlis-stage";
import {
  useAccountController,
  type AccountController,
  type AccountPendingAction,
  type AccountSyncState,
} from "@/hooks/useAccountController";
import { applyTitleRewardOverrides, computeTitleProgress, getUnlockedTitles, resolveDisplayTitle, withCampaignTitle, type PlayerTitleState } from "@/lib/tarneeb/player-titles";
import { useGame } from "@/lib/tarneeb/game-context";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { AVATAR_FRAMES } from "@/lib/tarneeb/progression/cosmetics";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { useCampaign } from "@/lib/tarneeb/campaign/campaign-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import type { RewardUnlockOverrides } from "@/shared/game-admin-config";
import { AvatarFrameRing } from "@/components/tarneeb/avatar-frame-ring";
import { PlayerInboxSheet } from "@/components/tarneeb/player-inbox-sheet";
import { RoyalBadgeArt, RoyalSvgIcon } from "@/components/tarneeb/royal-icons";
import { WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import { evaluateAchievements, type BadgeState } from "@/lib/tarneeb/achievements";
import { summarizeCareer, summarizeLifetimeCareer, type CareerSummary } from "@/lib/tarneeb/career-stats";
import { formatEvolutionSummary } from "@/lib/tarneeb/evolution-display";
import { suitSymbol } from "@/lib/tarneeb/engine";
import { GUEST_DEFAULT_AVATAR_KEY, resolveAvatarSource, getAiPersona, AVAILABLE_AI_PERSONAS } from "@/lib/tarneeb/personas";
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

const MembershipAuthSheet = lazy(() =>
  import("@/components/account/membership-auth-sheet").then((m) => ({ default: m.MembershipAuthSheet })),
);
const FriendsSection = lazy(() =>
  import("@/components/account/friends-section").then((m) => ({ default: m.FriendsSection })),
);

/** محاذاة عناوين البطاقات المشتركة — شاشة حسابي شجرة RTL غير مثبتة. */
const sectionTextAlign = { textAlign: rtlTextAlign() };

export default function AccountScreen() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const insets = useSafeAreaInsets();
  const controller = useAccountController();
  const playerLive = usePlayerAccountLive();
  const refreshAccount = controller.refresh;
  const refreshPlayerLive = playerLive.refresh;
  const [profileEditorVisible, setProfileEditorVisible] = useState(false);
  const [authSheetMode, setAuthSheetMode] = useState<MembershipAuthMode | null>(null);
  const [inboxVisible, setInboxVisible] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshAccount();
      void refreshPlayerLive();
    }, [refreshAccount, refreshPlayerLive]),
  );

  const { snapshot, loadState } = controller;
  const career = useMemo(
    () => (snapshot.lifetimeCareer ? summarizeLifetimeCareer(snapshot.lifetimeCareer) : summarizeCareer(snapshot.records)),
    [snapshot.lifetimeCareer, snapshot.records],
  );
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
      <TabTransitionView>
      <SafeAreaView style={[styles.safe, { backgroundColor: appTheme.colors.ink }]} edges={TAB_SCREEN_SAFE_EDGES}>
        <RoyalScreenBackdrop />
        <View style={styles.loading}>
          <ActivityIndicator color={appTheme.colors.gold} size="large" />
          <Text style={[styles.loadingText, { color: appTheme.colors.mint }]}>نجهّز لوحة اللاعب…</Text>
        </View>
      </SafeAreaView>
      </TabTransitionView>
    );
  }
  if (loadState === "error") {
    return (
      <TabTransitionView>
      <SafeAreaView style={[styles.safe, { backgroundColor: appTheme.colors.ink }]} edges={TAB_SCREEN_SAFE_EDGES}>
        <RoyalScreenBackdrop />
        <View style={styles.loading}>
          <Text style={[styles.errorTitle, { color: appTheme.colors.cream }]}>تعذر فتح لوحة اللاعب</Text>
          <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>بياناتك المحلية لم تتأثر. حاول قراءة الحساب مرة أخرى.</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="إعادة تحميل الحساب"
            onPress={() => void controller.refresh()}
            style={[
              styles.primaryButton,
              {
                backgroundColor: appTheme.colors.gold,
                borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
                borderWidth: isTactile ? 1.5 : 0,
                borderBottomWidth: isTactile ? 3 : 0,
                borderBottomColor: appTheme.colors.goldDeep,
              },
            ]}
          >
            <Text style={[styles.primaryButtonText, { color: appTheme.colors.night }]}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
      </TabTransitionView>
    );
  }

  return (
    <TabTransitionView>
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
            <View
              style={[
                styles.accountStatePill,
                {
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
                  borderWidth: isTactile ? 1.5 : 1,
                },
                snapshot.user && [
                  styles.accountStatePillMember,
                  { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
                ],
              ]}
            >
              <View
                style={[
                  styles.accountStateDot,
                  !snapshot.user && { backgroundColor: appTheme.colors.mint },
                  snapshot.user && [styles.accountStateDotMember, isTactile && { backgroundColor: appTheme.colors.slate }],
                ]}
              />
              <Text
                style={[
                  styles.accountStateText,
                  !snapshot.user && { color: appTheme.colors.mint },
                  snapshot.user && [
                    styles.accountStateTextMember,
                    { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale },
                  ],
                ]}
              >
                {snapshot.user ? "عضو مسجّل" : "وضع الضيف"}
              </Text>
            </View>
          }
        />

        {!snapshot.user ? (
          <GuestAccountShowcase
            risk={guestRisk}
            registrationEnabled={registrationEnabled}
            rewardOverrides={rewardOverrides}
            grantedRewardIds={playerLive.grantedRewardIds}
            onOpenRegister={() => setAuthSheetMode("register")}
            onOpenLogin={() => setAuthSheetMode("login")}
          />
        ) : (
          <>
            <SyncStatus
              state={controller.syncState}
              pendingAction={controller.pendingAction}
              pendingSyncCount={controller.pendingSyncCount}
            />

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

            <Suspense fallback={null}>
              <FriendsSection userId={snapshot.user.id} />
            </Suspense>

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
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
            ]}
          >
            <Text accessibilityLiveRegion="polite" style={[styles.notice, { color: appTheme.colors.goldPale }]}>{controller.notice}</Text>
          </View>
        )}

        {authSheetMode !== null ? (
          <Suspense fallback={null}>
            <MembershipAuthSheet
              visible
              initialMode={authSheetMode}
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
          </Suspense>
        ) : null}
      </ScrollView>
    </SafeAreaView>
    </TabTransitionView>
  );
}

function GuestPerkRow({
  perk,
  onPress,
}: {
  perk: (typeof MEMBER_EXCLUSIVE_PERKS)[number];
  onPress: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const press = useTactilePress(isTactile);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`فتح ميزة ${perk.title} بالتسجيل`}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
    >
      <View
        style={[
          styles.guestPerkRow,
          {
            backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
            borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.cardBorder,
          },
          press.animatedStyle,
        ]}
      >
        <View
          style={[
            styles.guestPerkLockBadge,
            { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
          ]}
        >
          <RoyalSvgIcon name="lock" size={16} color={isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale} />
        </View>
        <View style={styles.guestPerkCopy}>
          <Text style={[styles.guestPerkTitle, { color: appTheme.colors.cream }]}>{perk.title}</Text>
          <Text style={[styles.guestPerkDescription, { color: appTheme.colors.mint }]}>{perk.description}</Text>
        </View>
        <View
          style={[
            styles.guestPerkTag,
            { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
          ]}
        >
          <Text style={[styles.guestPerkTagText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}>
            للأعضاء
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function GuestAccountShowcase({
  risk,
  registrationEnabled,
  rewardOverrides,
  grantedRewardIds,
  onOpenRegister,
  onOpenLogin,
}: {
  risk: GuestAccountRiskSummary;
  registrationEnabled: boolean;
  rewardOverrides?: RewardUnlockOverrides;
  grantedRewardIds?: readonly string[];
  onOpenRegister: () => void;
  onOpenLogin: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const accentLabelColor = isTactile ? appTheme.colors.gold : appTheme.colors.goldPale;
  const accentOnCard = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { settings, updateSettings } = useGame();
  const { setAvatarFrame } = useProgression();
  const activeFrame = settings.avatarFrame ?? null;
  const guestAvatarSource = useMemo(
    () => resolveAvatarSource({ avatarKey: GUEST_DEFAULT_AVATAR_KEY }),
    [],
  );
  const primaryPress = useTactilePress(isTactile);
  const secondaryPress = useTactilePress(isTactile);
  const handlePerkPress = registrationEnabled ? onOpenRegister : onOpenLogin;
  return (
    <>
      <View style={styles.heroWrap}>
        <HomeCardCrestFinial />
        <View
          style={[
            styles.guestHeroCard,
            {
              backgroundColor: appTheme.surfaces.cardSurfaceElevated,
              borderRadius: appTheme.style.cardRadius,
              borderWidth: appTheme.style.cardBorderWidth,
              borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorderStrong,
              borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.cardBorderStrong,
              shadowColor: appTheme.surfaces.cardShadow,
              shadowOpacity: isTactile ? 0.14 : 0.38,
            },
          ]}
        >
          {appTheme.style.showTopSheen ? (
            <View pointerEvents="none" style={styles.heroGlowClip}>
              <View style={styles.heroGlow} />
            </View>
          ) : null}
          <View style={styles.guestHeroHeader}>
            <RoyalBadgeArt source={getHubIconAsset("crown")} fallback="👑" size={52} />
            <Text style={[styles.guestHeroTitle, { color: isTactile ? appTheme.colors.cream : appTheme.colors.goldPale }]}>
              عضوية مجلس طرنيب المجانية
            </Text>
            <Text style={[styles.guestHeroSubtitle, { color: appTheme.colors.mintPale }]}>
              احفظ مسيرتك سحابيًا وافتح مزايا الأعضاء الحصرية فور التسجيل.
            </Text>
          </View>

        <View
          style={[
            styles.guestRiskCard,
            {
              backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
              borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.cardBorder,
            },
          ]}
        >
          <Text style={[styles.guestRiskLabel, { color: accentLabelColor }]}>تقدّمك المحفوظ على هذا الجهاز فقط</Text>
          <View style={styles.guestRiskPills}>
            <View
              style={[
                styles.guestRiskPill,
                { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
              ]}
            >
              <Text style={[styles.guestRiskPillText, { color: appTheme.colors.cream }]}>المستوى {risk.level}</Text>
            </View>
            <View
              style={[
                styles.guestRiskPill,
                { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
              ]}
            >
              <Text style={[styles.guestRiskPillText, { color: appTheme.colors.cream }]}>
                {risk.totalRounds === 1
                  ? "جولة واحدة"
                  : risk.totalRounds === 2
                    ? "جولتان"
                    : risk.totalRounds >= 3 && risk.totalRounds <= 10
                      ? `${risk.totalRounds} جولات`
                      : `${risk.totalRounds} جولة`}
              </Text>
            </View>
            <View
              style={[
                styles.guestRiskPill,
                { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
              ]}
            >
              <Text style={[styles.guestRiskPillText, { color: appTheme.colors.cream }]}>
                {risk.unlockedBadges === 1
                  ? "وسام واحد"
                  : risk.unlockedBadges === 2
                    ? "وسامان"
                    : risk.unlockedBadges >= 3 && risk.unlockedBadges <= 10
                      ? `${risk.unlockedBadges} أوسمة`
                      : `${risk.unlockedBadges} وسام`}
              </Text>
            </View>
            {risk.savedPartnersCount > 0 ? (
              <View
                style={[
                  styles.guestRiskPill,
                  { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
                ]}
              >
                <Text style={[styles.guestRiskPillText, { color: appTheme.colors.cream }]}>
                  {risk.savedPartnersCount === 1
                    ? "شريك واحد محفوظ"
                    : risk.savedPartnersCount === 2
                      ? "شريكان محفوظان"
                      : risk.savedPartnersCount >= 3 && risk.savedPartnersCount <= 10
                        ? `${risk.savedPartnersCount} شركاء محفوظين`
                        : `${risk.savedPartnersCount} شريكًا محفوظًا`}
                </Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.guestRiskWarning, { color: appTheme.colors.dangerSoft }]}>
            {risk.hasLocalProgress
              ? "تنبيه: هذا التقدّم معرّض للضياع عند مسح بيانات المتصفح أو تغيير الهاتف — يُحفظ في حسابك تلقائيًا فور التسجيل."
              : "تنبيه: أي تقدّم تحققه كضيف يبقى على هذا الجهاز فقط وقد يضيع عند مسح المتصفح أو تغيير الهاتف."}
          </Text>
        </View>

        <View style={styles.guestCtaCol}>
          {registrationEnabled ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إنشاء حساب مجاني وحفظ تقدّمي"
              onPress={onOpenRegister}
              onPressIn={primaryPress.onPressIn}
              onPressOut={primaryPress.onPressOut}
            >
              <View
                style={[
                  styles.guestPrimaryBtn,
                  {
                    backgroundColor: appTheme.colors.gold,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
                    borderWidth: isTactile ? 1.5 : 0,
                    borderBottomWidth: isTactile ? 4 : 0,
                    borderBottomColor: appTheme.colors.goldDeep,
                  },
                  primaryPress.animatedStyle,
                ]}
              >
                <Text style={[styles.guestPrimaryBtnText, { color: appTheme.colors.night }]}>إنشاء حساب مجاني وحفظ تقدّمي</Text>
              </View>
            </Pressable>
          ) : (
            <View
              style={[
                styles.guestPauseNotice,
                isLight && { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.dangerBorder },
              ]}
            >
              <Text style={[styles.guestPauseNoticeText, { color: appTheme.colors.dangerSoft }]}>
                التسجيل موقوف مؤقتًا من الإدارة — يمكنك تسجيل الدخول بحسابك الحالي.
              </Text>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="تسجيل الدخول"
            onPress={onOpenLogin}
            onPressIn={secondaryPress.onPressIn}
            onPressOut={secondaryPress.onPressOut}
          >
            <View
              style={[
                styles.guestSecondaryBtn,
                {
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
                  borderWidth: isTactile ? 1.5 : 1,
                  borderBottomWidth: isTactile ? 3 : 1,
                  borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.pillBorder,
                },
                secondaryPress.animatedStyle,
              ]}
            >
              <Text style={[styles.guestSecondaryBtnText, { color: appTheme.colors.cream }]}>لدي حساب — تسجيل الدخول</Text>
            </View>
          </Pressable>
        </View>
        </View>
      </View>

      <SectionCard
        title="إطار صورتك المحلي"
        hint="جهّز الإطارات المفتوحة بمستواك مباشرة — يتزامن اختيارك تلقائيًا بعد التسجيل."
        titleStyle={sectionTextAlign}
        hintStyle={sectionTextAlign}
      >
        <View
          style={[
            styles.guestFramePreviewRow,
            {
              backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
              borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.cardBorder,
            },
          ]}
        >
          <AvatarFrameRing frame={activeFrame} style={styles.guestFrameRing}>
            {guestAvatarSource ? (
              <Image source={guestAvatarSource} style={styles.guestFrameAvatar} resizeMode="cover" />
            ) : null}
          </AvatarFrameRing>
          <View style={styles.guestFramePreviewCopy}>
            <Text style={[styles.guestFramePreviewTitle, { color: accentOnCard }]}>
              {activeFrame ? `إطار ${AVATAR_FRAMES[activeFrame].label}` : "بلا إطار حالياً"}
            </Text>
            <Text style={[styles.guestFramePreviewSub, { color: appTheme.colors.mint }]}>
              المستوى {risk.level} • يظهر الإطار على الطاولة وفي لوحة المتصدرين
            </Text>
          </View>
        </View>
        <AvatarFramePicker
          selected={activeFrame}
          level={risk.level}
          rewardOverrides={rewardOverrides}
          grantedRewardIds={grantedRewardIds}
          onSelect={(avatarFrame) => {
            updateSettings({ avatarFrame });
            setAvatarFrame(avatarFrame);
          }}
        />
      </SectionCard>

      <SectionCard
        title="مزايا تُفتح فور التسجيل"
        hint="اضغط على أي ميزة لفتحها بحساب مجاني."
        titleStyle={sectionTextAlign}
        hintStyle={sectionTextAlign}
      >
        <View style={styles.guestPerksList}>
          {MEMBER_EXCLUSIVE_PERKS.map((perk) => (
            <GuestPerkRow key={perk.id} perk={perk} onPress={handlePerkPress} />
          ))}
        </View>
      </SectionCard>
    </>
  );
}

function SyncStatus({
  state,
  pendingAction,
  pendingSyncCount = 0,
}: {
  state: AccountSyncState;
  pendingAction: AccountPendingAction;
  pendingSyncCount?: number;
}) {
  const appTheme = useAppTheme();
  const isLight = appTheme.style.scheme === "light";
  if (state === "idle" && pendingSyncCount === 0) return null;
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
  const text = state === "syncing"
    ? action ?? "جارٍ المزامنة"
    : pendingSyncCount > 0
      ? `تغييرات بانتظار المزامنة (${pendingSyncCount}) — ستُرفع تلقائيًا عند الاتصال`
      : state === "synced"
        ? "متزامن مع الحساب السحابي"
        : state === "pending"
          ? "محفوظ على الجهاز · المزامنة معلقة"
          : state === "offline"
            ? "غير متصل · ستُعاد المزامنة لاحقًا"
            : state === "error"
              ? "تعذر الاتصال · البيانات المحلية سليمة"
              : action ?? "جارٍ المزامنة";
  const isIssue = state === "error" || state === "offline";
  return (
    <View
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      style={[
        styles.syncStatus,
        {
          backgroundColor: appTheme.surfaces.accentSoft,
          borderColor: isLight ? appTheme.surfaces.accentBorder : appTheme.surfaces.cardBorder,
        },
        isIssue && (isLight
          ? { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.dangerBorder }
          : styles.syncStatusError),
      ]}
    >
      {state === "syncing" && <ActivityIndicator color={appTheme.colors.gold} size="small" />}
      <Text style={[styles.syncStatusText, { color: isIssue ? appTheme.colors.dangerSoft : appTheme.colors.goldPale }]}>{text}</Text>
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
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const { snapshot, pendingAction } = controller;
  const user = snapshot.user;

  if (!user) {
    return (
      <View
        style={[
          styles.membershipCard,
          {
            backgroundColor: appTheme.surfaces.cardSurface,
            borderRadius: appTheme.style.cardRadius,
            borderWidth: appTheme.style.cardBorderWidth,
            borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
            borderColor: appTheme.style.cardBorderColor,
            borderBottomColor: appTheme.style.cardLedgeColor,
          },
        ]}
      >
        <View style={styles.membershipHeader}>
          <Text style={[styles.membershipTitle, { color: appTheme.colors.cream }]}>عضوية طرنيب</Text>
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
              style={[styles.memberPrimaryBtn, { backgroundColor: appTheme.colors.gold }]}
            >
              <Text style={[styles.memberPrimaryBtnText, { color: appTheme.colors.night }]}>إنشاء حساب</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="تسجيل الدخول"
            activeOpacity={0.85}
            onPress={onOpenLogin}
            style={[
              styles.memberSecondaryBtn,
              {
                backgroundColor: appTheme.surfaces.pillSurface,
                borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
              },
            ]}
          >
            <Text style={[styles.memberSecondaryBtnText, { color: appTheme.colors.cream }]}>تسجيل الدخول</Text>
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
          borderRadius: appTheme.style.cardRadius,
          borderWidth: appTheme.style.cardBorderWidth,
          borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
          borderColor: appTheme.chrome.memberActiveBorder,
          borderBottomColor: appTheme.chrome.memberActiveBorder,
        },
      ]}
    >
      <View style={styles.membershipHeader}>
        <View style={styles.memberIdentityRow}>
          <Text style={[styles.membershipTitle, { color: appTheme.colors.cream }]}>حسابك المسجّل</Text>
          {user.username ? <Text style={[styles.memberUsername, { color: appTheme.colors.goldPale }]}>@{user.username}</Text> : null}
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
            style={[
              styles.memberSecondaryBtn,
              {
                backgroundColor: appTheme.surfaces.pillSurface,
                borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
              },
            ]}
          >
            <Text style={[styles.memberSecondaryBtnText, { color: appTheme.colors.cream }]}>كلمة المرور</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="تسجيل الخروج"
          accessibilityState={{ busy: pendingAction === "logout" }}
          disabled={pendingAction === "logout"}
          activeOpacity={0.85}
          onPress={onLogout}
          style={[
            styles.memberLogoutBtn,
            isLight && { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.dangerBorder },
          ]}
        >
          <Text style={[styles.memberLogoutBtnText, { color: appTheme.colors.dangerSoft }]}>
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
          style={[styles.memberPrimaryBtn, { backgroundColor: appTheme.colors.gold }]}
        >
          <Text style={[styles.memberPrimaryBtnText, { color: appTheme.colors.night }]}>لوحة التحكم الإدارية</Text>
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
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentLabelColor = isTactile ? appTheme.colors.gold : appTheme.colors.goldPale;
  const editPress = useTactilePress(isTactile);
  const titlePress = useTactilePress(isTactile);
  const inboxPress = useTactilePress(isTactile);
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
  const campaignSummary = useCampaign().summary;
  const avatarFrame = useGame().settings.avatarFrame;
  const nextTitle = titles.find((title) => !title.unlocked);
  const titleProgress = nextTitle
    ? computeTitleProgress(nextTitle.key, career, level, {
        unlocked: nextTitle.unlocked,
        campaignCompletedStages: campaignSummary.clearedStages,
        totalCampaignStages: campaignSummary.totalStages,
      })
    : 100;
  const hasInboxHighlight = unclaimedGiftsCount > 0 || unreadCount > 0;
  const inboxBadgeLabel =
    unclaimedGiftsCount > 0
      ? `الرسائل (${unclaimedGiftsCount} هدية)`
      : unreadCount > 0
        ? `الرسائل (${unreadCount})`
        : "الرسائل والهدايا";

  return (
    <View style={styles.heroWrap}>
      <HomeCardCrestFinial />
      <View
        style={[
          styles.heroCard,
          {
            backgroundColor: appTheme.surfaces.cardSurfaceElevated,
            borderRadius: appTheme.style.cardRadius,
            borderWidth: appTheme.style.cardBorderWidth,
            borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
            borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorderStrong,
            borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.cardBorderStrong,
            shadowColor: appTheme.surfaces.cardShadow,
            shadowOpacity: isTactile ? 0.14 : 0.38,
          },
        ]}
      >
        {appTheme.style.showTopSheen ? (
          <View pointerEvents="none" style={styles.heroGlowClip}>
            <View style={styles.heroGlow} />
          </View>
        ) : null}

      <View style={styles.profileLine}>
        <AvatarFrameRing
          frame={avatarFrame}
          style={[styles.avatarFrame, { borderColor: appTheme.surfaces.cardBorderStrong, backgroundColor: appTheme.surfaces.pillSurface }]}
        >
          <Image source={resolveAvatarSource(profile ?? { avatarKey: GUEST_DEFAULT_AVATAR_KEY })} style={[styles.profileAvatar, { backgroundColor: appTheme.colors.deepGreen }]} />
          <View style={[styles.avatarBadge, { backgroundColor: appTheme.colors.gold, borderColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine }]}>
            <Text style={[styles.avatarBadgeText, { color: appTheme.colors.night }]}>{level}</Text>
          </View>
        </AvatarFrameRing>
        <View style={styles.profileCopy}>
          <Text style={[styles.profileName, { color: appTheme.colors.cream }]} numberOfLines={1}>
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="تعديل البروفايل"
          onPress={onEdit}
          onPressIn={editPress.onPressIn}
          onPressOut={editPress.onPressOut}
        >
          <View
            style={[
              styles.editButton,
              {
                backgroundColor: appTheme.surfaces.pillSurface,
                borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
                borderWidth: isTactile ? 1.5 : 1,
                borderBottomWidth: isTactile ? 3 : 1,
                borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.pillBorder,
              },
              editPress.animatedStyle,
            ]}
          >
            <Text style={[styles.editButtonText, { color: appTheme.colors.cream }]}>تعديل</Text>
          </View>
        </Pressable>
      </View>

      {/* شارة اللقب واختصار الرسائل/الهدايا في صف مريح بلا أي تداخل */}
      <View style={styles.titleRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="اختيار لقب اللاعب"
          onPress={() => setTitlePickerVisible(true)}
          onPressIn={titlePress.onPressIn}
          onPressOut={titlePress.onPressOut}
        >
          <View
            style={[
              styles.titlePill,
              { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.colors.gold },
              titlePress.animatedStyle,
            ]}
          >
            <Text style={[styles.titlePillText, { color: accentLabelColor }]}>✦ {displayTitle.label} ▾</Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="صندوق الرسائل والهدايا"
          onPress={onOpenInbox}
          onPressIn={inboxPress.onPressIn}
          onPressOut={inboxPress.onPressOut}
        >
          <View
            style={[
              styles.titlePill,
              hasInboxHighlight
                ? { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.colors.gold }
                : [
                    styles.editButton,
                    {
                      backgroundColor: appTheme.surfaces.pillSurface,
                      borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
                    },
                  ],
              inboxPress.animatedStyle,
            ]}
          >
            <Text style={[styles.titlePillText, { color: hasInboxHighlight ? accentLabelColor : appTheme.colors.cream }]}>
              {inboxBadgeLabel}
            </Text>
          </View>
        </Pressable>
      </View>

      <View style={[styles.heroDivider, { backgroundColor: appTheme.surfaces.divider }]} />

      <View style={styles.progressHeading}>
        <View style={styles.progressHeadingCopy}>
          <Text style={[styles.progressLabel, { color: appTheme.colors.mint }]}>اللقب القادم</Text>
          <Text style={[styles.progressTitle, { color: appTheme.colors.cream }]}>{nextTitle?.label ?? "أسطورة المسيرة"}</Text>
        </View>
        <Text style={[styles.progressValue, { color: accentLabelColor }]}>{titleProgress}%</Text>
      </View>
      <View style={[styles.heroProgressTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]}>
        <View style={[styles.heroProgressFill, { backgroundColor: appTheme.colors.gold, width: `${titleProgress}%` }]} />
      </View>
      <Text style={[styles.progressHint, { color: appTheme.colors.mint }]}>
        {nextTitle ? nextTitle.description : "فتحت كل الألقاب المتاحة"}
      </Text>

      <View style={styles.metricsRow}>
        <HeroMetric value={career.totalRounds} label="جولة" reduceMotion={reduceMotion} />
        <View style={[styles.metricDivider, { backgroundColor: appTheme.surfaces.divider }]} />
        <HeroMetric value={snapshot.partners.length} label="شركاء" reduceMotion={reduceMotion} />
        <View style={[styles.metricDivider, { backgroundColor: appTheme.surfaces.divider }]} />
        <HeroMetric value={unlockedBadges} label="أوسمة" reduceMotion={reduceMotion} />
        <View style={[styles.metricDivider, { backgroundColor: appTheme.surfaces.divider }]} />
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
  const isLight = appTheme.style.scheme === "light";
  return (
    <Modal transparent visible={visible} animationType={WEB_SAFE_MODAL_ANIMATION} onRequestClose={onClose}>
      <View style={styles.sheetModal}>
        <Pressable accessibilityLabel="إغلاق اختيار اللقب" style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]} onPress={onClose} />
        <View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: appTheme.chrome.modalSheetBg, borderColor: appTheme.colors.gold }, WEB_MODAL_SHEET_FRAME]}
        >
          <Text style={[styles.sheetTitle, { color: appTheme.colors.cream }]}>اختر لقبك</Text>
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
                  {
                    borderColor: isLight ? appTheme.surfaces.divider : "rgba(255,248,231,0.2)",
                    backgroundColor: isLight ? appTheme.surfaces.cardSurface : "transparent",
                  },
                  selected === title.key && [
                    styles.titleOptionSelected,
                    { borderColor: appTheme.colors.gold, backgroundColor: appTheme.surfaces.accentSoft },
                  ],
                  !title.unlocked && styles.titleOptionLocked,
                ]}
              >
                <View style={styles.titleOptionHeader}>
                  {title.unlocked ? (
                    <Text style={[styles.titleOptionStar, { color: appTheme.colors.gold }]}>✦</Text>
                  ) : (
                    <RoyalSvgIcon name="lock" size={14} color={appTheme.colors.mint} />
                  )}
                  <Text style={[styles.titleOptionLabel, { color: appTheme.colors.cream }]}>{title.label}</Text>
                </View>
                <Text style={[styles.titleOptionDescription, { color: appTheme.colors.mint }]}>{title.description}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="إغلاق اختيار اللقب"
            onPress={onClose}
            style={[styles.sheetClose, { backgroundColor: appTheme.colors.gold }]}
          >
            <Text style={[styles.sheetCloseText, { color: appTheme.colors.night }]}>إغلاق</Text>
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
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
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
  return <Text style={[styles.metricValue, { color: isTactile ? appTheme.colors.cream : appTheme.colors.goldPale }]}>{display}</Text>;
}

function CareerSection({ career }: { career: CareerSummary }) {
  return (
    <SectionCard index={0} title="نبض المسيرة" hint="أهم أرقامك في مكان واحد." titleStyle={sectionTextAlign} hintStyle={sectionTextAlign}>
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
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLight = appTheme.style.scheme === "light";
  const isMint = accent === "mint";
  const tileBg = isMint
    ? isLight
      ? appTheme.tokens.successSoft
      : appTheme.surfaces.cardSurfaceSubtle
    : appTheme.surfaces.accentSoft;
  const tileBorder = isMint
    ? isLight
      ? appTheme.tokens.successBorder
      : appTheme.surfaces.pillBorder
    : isTactile
      ? appTheme.surfaces.accentBorder
      : appTheme.surfaces.cardBorder;
  const valueColor = isMint && isLight ? appTheme.tokens.success : isTactile ? appTheme.colors.gold : appTheme.colors.goldPale;

  return (
    <View style={[styles.careerTile, isMint && styles.careerTileMint, { backgroundColor: tileBg, borderColor: tileBorder }]}>
      <Text style={[styles.careerValue, { color: valueColor }]}>{value}</Text>
      <Text style={[styles.careerLabel, { color: appTheme.colors.mint }]}>{label}</Text>
    </View>
  );
}

function AchievementsSection({ badges, unlockedCount }: { badges: BadgeState[]; unlockedCount: number }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const [expanded, setExpanded] = useState(false);
  const eligible = badges.filter((badge) => badge.unlocked || (badge.target && badge.progress > 0));
  const visible = expanded ? badges : eligible.slice(0, 4);

  return (
    <SectionCard
      index={1}
      titleStyle={sectionTextAlign}
      hintStyle={sectionTextAlign}
      title="الأوسمة"
      hint={`${unlockedCount} من ${badges.length} مفتوحة`}
      action={
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={expanded ? "طي الأوسمة" : "عرض جميع الأوسمة"}
          onPress={() => setExpanded((value) => !value)}
          style={[
            styles.sectionAction,
            {
              backgroundColor: appTheme.surfaces.pillSurface,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
            },
          ]}
        >
          <Text style={[styles.sectionActionText, { color: isTactile ? appTheme.colors.gold : appTheme.colors.goldPale }]}>
            {expanded ? "طي" : "عرض الكل"}
          </Text>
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
              style={[
                styles.badgeTile,
                {
                  backgroundColor: appTheme.surfaces.accentSoft,
                  borderColor: appTheme.surfaces.cardBorderStrong,
                },
                !badge.unlocked && [
                  styles.badgeTileLocked,
                  {
                    backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                    borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
                  },
                ],
              ]}
            >
              <RoyalBadgeArt
                source={getAchievementBadgeAsset(badge.id, badge.unlocked)}
                fallback={badge.unlocked ? badge.icon : "🔒"}
                size={42}
                fallbackStyle={styles.badgeIcon}
              />
              <Text style={[styles.badgeTitle, { color: isTactile ? appTheme.colors.cream : appTheme.colors.goldPale }]} numberOfLines={1}>
                {badge.title}
              </Text>
              <Text style={[styles.badgeDescription, { color: appTheme.colors.mint }]} numberOfLines={2}>{badge.description}</Text>
              {!badge.unlocked && badge.target !== undefined && (
                <Text style={[styles.badgeProgress, { color: appTheme.colors.goldPale }]}>{badge.progress} / {badge.target}</Text>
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
  const isTactile = appTheme.style.styleFamily === "tactile";
  const [expanded, setExpanded] = useState(false);
  const records = controller.snapshot.evolvedPersonas;
  const reduceMotion = useReduceMotion();
  const activePersonas = AVAILABLE_AI_PERSONAS.filter((persona) => Boolean(records[persona.id]));
  const visible = expanded ? AVAILABLE_AI_PERSONAS : activePersonas.slice(0, 4);

  return (
    <SectionCard
      index={2}
      titleStyle={sectionTextAlign}
      hintStyle={sectionTextAlign}
      title="سجل التطور"
      hint="شخصيات تعلمت من مبارياتك."
      action={
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={expanded ? "طي إحصاءات التطور" : "عرض إحصاءات التطور"}
          onPress={() => setExpanded((value) => !value)}
          style={[
            styles.sectionAction,
            {
              backgroundColor: appTheme.surfaces.pillSurface,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
            },
          ]}
        >
          <Text style={[styles.sectionActionText, { color: isTactile ? appTheme.colors.gold : appTheme.colors.goldPale }]}>
            {expanded ? "طي" : "الكل"}
          </Text>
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
              <View
                key={persona.id}
                style={[
                  styles.evolutionCard,
                  {
                    backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                    borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
                  },
                ]}
              >
                <View style={styles.evolutionTopRow}>
                  <Image
                    source={getAiPersona(persona.id).avatarSource ?? { uri: persona.avatarUri }}
                    style={[styles.evolutionAvatar, { backgroundColor: appTheme.colors.deepGreen }]}
                  />
                  <View style={styles.evolutionCopy}>
                    <Text style={[styles.evolutionName, { color: appTheme.colors.cream }]} numberOfLines={1}>{persona.name}</Text>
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
  const isTactile = appTheme.style.styleFamily === "tactile";
  const width = useSharedValue(0);
  useEffect(() => {
    width.value = reduceMotion ? percent : withTiming(percent, { duration: 500 });
  }, [percent, reduceMotion, width]);
  const animated = useAnimatedStyle(() => ({ width: `${width.value}%` }));
  return (
    <View style={[styles.barTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
      <Animated.View style={[styles.barFill, { backgroundColor: isTactile ? appTheme.colors.slate : appTheme.colors.gold }, animated]} />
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
  guestFramePreviewRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  guestFrameRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  guestFrameAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  guestFramePreviewCopy: {
    flex: 1,
    alignItems: "flex-end",
    gap: 2,
  },
  guestFramePreviewTitle: {
    fontSize: 13.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  guestFramePreviewSub: {
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  guestPerkTagText: {
    color: APP_COLORS.goldPale,
    fontSize: 10.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
});
