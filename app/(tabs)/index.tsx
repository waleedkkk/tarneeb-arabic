import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { APP_THEMES, useAppTheme, useEffectiveThemePackId } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, Platform, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { useEffectiveViewportWidth, WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useNavigation, useRouter } from "expo-router";
import { useFocusEffect, useIsFocused } from "@react-navigation/native";
import type { BottomTabNavigationOptions } from "@react-navigation/bottom-tabs";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTabFocus } from "@/components/ui/tab-focus-context";
import { TabTransitionView } from "@/components/ui/tab-transition-view";
import { getUserInfo } from "@/lib/_core/auth";
import { openAdminRoute } from "@/lib/admin-navigation";
import { useAccountController } from "@/hooks/useAccountController";
import { useGame } from "@/lib/tarneeb/game-context";
import { useLocalRoom } from "@/lib/tarneeb/local-room-context";
import {
  mapOnlineChatToRemoteReaction,
  parseJoinDeepLinkFromSearch,
  parseJoinDeepLinkFromUrl,
  useOnlineRoom,
} from "@/lib/tarneeb/online-lobby-context";
import { useRtcRoom } from "@/lib/tarneeb/rtc-room-context";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";
import { cardLabel, getHandStrengths, hasCompletePlayerSeats, legalCards, suitName, suitSymbol } from "@/lib/tarneeb/engine";
import { effectiveCardBack, getThemePack } from "@/lib/tarneeb/themes";
import { GUEST_DEFAULT_AVATAR_KEY, isFemalePlayer } from "@/lib/tarneeb/personas";
import { loadWelcomeGateChoice, saveWelcomeGateChoice } from "@/lib/tarneeb/storage";
import { shouldShowWelcomeGate } from "@/lib/tarneeb/welcome-gate";
import type { AnimationSpeed, MatchState, Suit } from "@/lib/tarneeb/types";
import type { ChatDrawerEntry } from "@/components/tarneeb/chat-drawer";
import type { MembershipAuthMode } from "@/components/account/membership-auth-sheet";
import { WelcomeAuthGate } from "@/components/account/welcome-auth-gate";
import { TabIcon } from "@/components/ui/tab-icons";
import { PwaInstallBanner } from "@/components/pwa-install-banner";
import { usePwaInstall } from "@/lib/pwa/use-pwa-install";
import { resolvePrimaryHomeBanner } from "@/lib/tarneeb/home-banner-priority";
import * as Clipboard from "expo-clipboard";
import { exportTranscript, isTranscriptEnabled, recordTranscriptBubble, syncTranscriptGame, transcriptLineCount } from "@/lib/tarneeb/match-transcript";
import { TAB_BAR_CAPSULE_PADDING_HORIZONTAL, getRoyalTabBarStyle, getTabBarMetrics, isGamePhase } from "@/lib/tarneeb/tab-bar";
import { getMusicTrackMeta } from "@/lib/tarneeb/music";
import { determineRoundOutcome } from "@/lib/tarneeb/round-outcome";
import { formatScoreChange } from "@/lib/tarneeb/score-display";
import { FINAL_TRICK_ADVANCE_MS, STANDARD_TRICK_ADVANCE_MS, isFinalTrickCompleted } from "@/lib/tarneeb/trick-advance";
import { ProgressionCard } from "@/components/tarneeb/progression-card";
import { LevelUpModal } from "@/components/tarneeb/level-up-modal";
import { RoyalBadgeArt, RoyalSvgIcon } from "@/components/tarneeb/royal-icons";
import { VICTORY_CREST_ASSET } from "@/lib/tarneeb/card-art";
import { getHubIconAsset, getRoundOutcomeArtAsset, resolveResultBackdropMood, resolveRoundOutcomeArtKey } from "@/lib/tarneeb/ui-art";
import { useCampaign } from "@/lib/tarneeb/campaign/campaign-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { resolveHomeCustomAssetsForTheme, shouldShowPlayerMusicControls } from "@/shared/game-admin-runtime";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { AnnouncementBanner, useAnnouncementBannerState } from "@/components/tarneeb/announcement-banner";
import { getCampaignStage, getNextCampaignStage } from "@/lib/tarneeb/campaign/stages";
import { buildCouncilLeaderboard } from "@/lib/tarneeb/leaderboard/council";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { usePuzzles } from "@/lib/tarneeb/puzzles/puzzle-context";
import { useReduceMotion } from "@/components/ui/section-card";
import { useWebModalEscape } from "@/hooks/useWebModalEscape";
import { getHomeIntroTimings, hasPlayedHomeIntro, markHomeIntroPlayed } from "@/lib/tarneeb/home-intro";
import {
  HomeEyebrowOrnament,
  HomeMajlisBackdrop,
  HomeRoyalCtaButton,
  HomeRoyalLogoStage,
} from "@/components/tarneeb/home-majlis-stage";
import { OnboardingHintPill } from "@/components/tarneeb/onboarding-hint-pill";
import {
  loadSeenOnboardingHints,
  resolveOnboardingHint,
  saveSeenOnboardingHints,
  type OnboardingHintId,
} from "@/lib/tarneeb/onboarding-hints";
import { isHumanTurn } from "@/lib/tarneeb/table-display";
import { trackTelemetryMilestone } from "@/lib/tarneeb/telemetry";

import {
  PHASE_FADE_START_OPACITY,
  resolvePhaseFadeKey,
} from "@/lib/tarneeb/phase-transition";

type MatchStageBundleModule = typeof import("@/components/tarneeb/match-stage-bundle");
let resolvedMatchStageBundle: MatchStageBundleModule | null = null;
let matchStageBundlePromise: Promise<MatchStageBundleModule> | null = null;
const loadMatchStageBundle = (): Promise<MatchStageBundleModule> => {
  if (!matchStageBundlePromise) {
    matchStageBundlePromise = import("@/components/tarneeb/match-stage-bundle")
      .then((mod) => {
        resolvedMatchStageBundle = mod;
        return mod;
      })
      .catch((err) => {
        matchStageBundlePromise = null;
        throw err;
      });
  }
  return matchStageBundlePromise;
};
const LazyGameTable = lazy(() => loadMatchStageBundle().then((m) => ({ default: m.GameTable })));
const LazyBiddingTableStage = lazy(() => loadMatchStageBundle().then((m) => ({ default: m.BiddingTableStage })));
const LazyCelebrationParticles = lazy(() => loadMatchStageBundle().then((m) => ({ default: m.CelebrationParticles })));
const LazyResultAtmosphere = lazy(() => loadMatchStageBundle().then((m) => ({ default: m.ResultAtmosphere })));

function GameTable(props: ComponentProps<MatchStageBundleModule["GameTable"]>) {
  const Sync = resolvedMatchStageBundle?.GameTable;
  return Sync ? <Sync {...props} /> : <LazyGameTable {...props} />;
}
function BiddingTableStage(props: ComponentProps<MatchStageBundleModule["BiddingTableStage"]>) {
  const Sync = resolvedMatchStageBundle?.BiddingTableStage;
  return Sync ? <Sync {...props} /> : <LazyBiddingTableStage {...props} />;
}
function CelebrationParticles(props: ComponentProps<MatchStageBundleModule["CelebrationParticles"]>) {
  const Sync = resolvedMatchStageBundle?.CelebrationParticles;
  return Sync ? <Sync {...props} /> : <LazyCelebrationParticles {...props} />;
}
function ResultAtmosphere(props: ComponentProps<MatchStageBundleModule["ResultAtmosphere"]>) {
  const Sync = resolvedMatchStageBundle?.ResultAtmosphere;
  return Sync ? <Sync {...props} /> : <LazyResultAtmosphere {...props} />;
}
const MembershipAuthSheet = lazy(() =>
  import("@/components/account/membership-auth-sheet").then((m) => ({ default: m.MembershipAuthSheet })),
);
const LocalRoomSheet = lazy(() =>
  import("@/components/tarneeb/local-room-sheet").then((m) => ({ default: m.LocalRoomSheet })),
);
const OnlineLobbySheet = lazy(() =>
  import("@/components/tarneeb/online-lobby-sheet").then((m) => ({ default: m.OnlineLobbySheet })),
);
const LobbyInviteToast = lazy(() =>
  import("@/components/tarneeb/lobby-invite-toast").then((m) => ({ default: m.LobbyInviteToast })),
);
const ChallengesSheet = lazy(() =>
  import("@/components/tarneeb/challenges-sheet").then((m) => ({ default: m.ChallengesSheet })),
);
const CampaignSheet = lazy(() =>
  import("@/components/tarneeb/campaign-sheet").then((m) => ({ default: m.CampaignSheet })),
);
const DailyPuzzleSheet = lazy(() =>
  import("@/components/tarneeb/daily-puzzle-sheet").then((m) => ({ default: m.DailyPuzzleSheet })),
);
const LeaderboardSheet = lazy(() =>
  import("@/components/tarneeb/leaderboard-sheet").then((m) => ({ default: m.LeaderboardSheet })),
);
const TacticalCoachSheet = lazy(() =>
  import("@/components/tarneeb/tactical-coach-sheet").then((m) => ({ default: m.TacticalCoachSheet })),
);

function motionScaleOf(animationSpeed: AnimationSpeed): number {
  return animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;
}

const MAX_MATCH_CHAT_HISTORY_ENTRIES = 80;
const NOOP = () => undefined;

export default function GameScreen() {
  const game = useGame();
  const appTheme = useAppTheme();
  const effectiveThemePack = useEffectiveThemePackId();
  const remoteConfig = useRemoteGameConfig();
  const { isChatMutedByAdmin, refresh: refreshAccountLive } = usePlayerAccountLive();
  const features = remoteConfig.config.features;
  const livingLobbyEnabled = features.livingLobbyEnabled !== false;
  const accountController = useAccountController();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const onlineLobby = useOnlineRoom();
  const { level: progressionLevelInfo, state: progressionState } = useProgression();
  const isOnlineMatch =
    onlineLobby.matchState !== null && onlineLobby.matchState.matchMode === "onlineRoom";
  const state = isOnlineMatch ? onlineLobby.matchState! : game.state;
  const statePhaseRef = useRef(state.phase);
  statePhaseRef.current = state.phase;
  const [roomSheetVisible, setRoomSheetVisible] = useState(false);
  const [onlineLobbyVisible, setOnlineLobbyVisible] = useState(false);
  const [pendingJoinLink, setPendingJoinLink] = useState<{ code: string; key: string | null } | null>(null);
  const [campaignVisible, setCampaignVisible] = useState(false);
  const [welcomeGateState, setWelcomeGateState] = useState<"checking" | "show" | "done">("checking");
  const [hasSignedInUser, setHasSignedInUser] = useState(false);
  const prevSignedInRef = useRef(false);
  const handledDeepLinkRef = useRef(false);
  const [authSheetMode, setAuthSheetMode] = useState<Exclude<MembershipAuthMode, "change-password"> | null>(null);
  const [matchChatHistory, setMatchChatHistory] = useState<ChatDrawerEntry[]>([]);
  const [matchUnreadChatCount, setMatchUnreadChatCount] = useState(0);
  const [seenHints, setSeenHints] = useState<OnboardingHintId[]>([]);
  const navigation = useNavigation();
  const router = useRouter();
  const screenInsets = useSafeAreaInsets();
  const hasWonFirstRound =
    progressionState.bests.bestRoundWinStreak > 0 || progressionState.countedMatchIds.length > 0;
  const deferWelcomeGate = remoteConfig.config.ui.welcomeGate.deferUntilEngaged;
  const syncWelcomeGate = useCallback(async () => {
    const [storedChoice, cachedUser] = await Promise.all([
      loadWelcomeGateChoice().catch(() => null),
      getUserInfo().catch(() => null),
    ]);
    if (cachedUser) {
      if (storedChoice !== "member") {
        void saveWelcomeGateChoice("member");
      }
      setHasSignedInUser(true);
      setWelcomeGateState("done");
      return;
    }
    setHasSignedInUser(false);
    const shouldShow = shouldShowWelcomeGate({
      storedChoice,
      hasSignedInUser: false,
      hasActiveMatch: statePhaseRef.current !== "home",
      welcomeGateEnabled: features.welcomeGateEnabled,
      guestPlayEnabled: features.guestPlayEnabled,
      deferUntilEngaged: deferWelcomeGate,
      hasWonFirstRound,
      playerLevel: progressionLevelInfo.level,
    });
    setWelcomeGateState(shouldShow ? "show" : "done");
  }, [
    deferWelcomeGate,
    features.guestPlayEnabled,
    features.welcomeGateEnabled,
    hasWonFirstRound,
    progressionLevelInfo.level,
  ]);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void syncWelcomeGate().catch(() => {
        if (active) setWelcomeGateState("done");
      });
      return () => {
        active = false;
      };
    }, [syncWelcomeGate]),
  );
  useEffect(() => {
    if (state.phase === "home") {
      void syncWelcomeGate().catch(() => undefined);
    }
  }, [state.phase, hasWonFirstRound, progressionLevelInfo.level, deferWelcomeGate, syncWelcomeGate]);
  useEffect(() => {
    if (welcomeGateState === "show") {
      void trackTelemetryMilestone("welcome_gate_shown");
    }
  }, [welcomeGateState]);
  const { clearGuestSession } = onlineLobby;
  const disconnectLobby = onlineLobby.disconnectLobby;
  useEffect(() => {
    if (isGamePhase(state.phase)) {
      disconnectLobby();
    }
  }, [disconnectLobby, state.phase]);
  useEffect(() => {
    if (!prevSignedInRef.current && hasSignedInUser) {
      void clearGuestSession();
    }
    prevSignedInRef.current = hasSignedInUser;
  }, [hasSignedInUser, clearGuestSession]);
  useEffect(() => {
    if (isOnlineMatch && onlineLobbyVisible) {
      setOnlineLobbyVisible(false);
      setPendingJoinLink(null);
    }
  }, [isOnlineMatch, onlineLobbyVisible]);
  useEffect(() => {
    if (handledDeepLinkRef.current) return;
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const parsed = parseJoinDeepLinkFromSearch(window.location.search);
    if (!parsed) {
      handledDeepLinkRef.current = true;
      return;
    }
    handledDeepLinkRef.current = true;
    if (livingLobbyEnabled) {
      setPendingJoinLink(parsed);
      setOnlineLobbyVisible(true);
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("join");
      url.searchParams.delete("k");
      const cleanSearch = url.searchParams.toString();
      const nextUrl = `${url.pathname}${cleanSearch ? `?${cleanSearch}` : ""}${url.hash}`;
      window.history.replaceState({}, document.title, nextUrl);
    } catch {
      // Safe fallback if history API is unavailable
    }
  }, [livingLobbyEnabled]);
  useEffect(() => {
    if (Platform.OS === "web") return;
    const handleNativeUrl = (url: string | null | undefined) => {
      if (!url || !livingLobbyEnabled) return;
      const parsed = parseJoinDeepLinkFromUrl(url);
      if (!parsed) return;
      setPendingJoinLink(parsed);
      setOnlineLobbyVisible(true);
    };
    if (!handledDeepLinkRef.current) {
      handledDeepLinkRef.current = true;
      void Linking.getInitialURL()
        .then(handleNativeUrl)
        .catch(() => undefined);
    }
    const subscription = Linking.addEventListener("url", (event) => {
      handleNativeUrl(event.url);
    });
    return () => {
      subscription.remove();
    };
  }, [livingLobbyEnabled]);
  const handleContinueAsGuest = useCallback(() => {
    void saveWelcomeGateChoice("guest");
    void trackTelemetryMilestone("welcome_gate_guest");
    setWelcomeGateState("done");
  }, []);
  const handleAuthSuccess = useCallback(() => {
    void saveWelcomeGateChoice("member");
    void clearGuestSession();
    void refreshAccountLive();
    setHasSignedInUser(true);
    setWelcomeGateState("done");
    setAuthSheetMode(null);
  }, [clearGuestSession, refreshAccountLive]);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const warm = () => {
      void loadMatchStageBundle().catch(() => undefined);
      void import("@/lib/tarneeb/match-ai-loader")
        .then((mod) => mod.loadMatchAiBundle())
        .catch(() => undefined);
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(warm, { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (onlineLobbyVisible || roomSheetVisible || campaignVisible) {
      void loadMatchStageBundle().catch(() => undefined);
    }
  }, [campaignVisible, onlineLobbyVisible, roomSheetVisible]);
  // شاشات اللعب (مزايدة/حكم/طاولة/نتائج) وبوابة الترحيب تخفي شريط التبويب بالكامل عبر
  // خيارات التنقل المركزية — بلا مساحة محجوزة ولا طبقة شفافة.
  const tabBarHidden = isGamePhase(state.phase) || (state.phase === "home" && welcomeGateState !== "done");
  const tabBarVisibleStyle = useMemo<BottomTabNavigationOptions["tabBarStyle"]>(() => {
    const metrics = getTabBarMetrics(Platform.OS === "web" ? 10 : Math.max(screenInsets.bottom, 8));
    const isFloatingCapsule = appTheme.style.tabBarVariant === "floating-capsule";
    return {
      ...getRoyalTabBarStyle(metrics),
      backgroundColor: isFloatingCapsule ? appTheme.colors.ink : appTheme.colors.deepGreen,
      ...(isFloatingCapsule ? { paddingHorizontal: TAB_BAR_CAPSULE_PADDING_HORIZONTAL } : null),
    };
  }, [appTheme.colors.deepGreen, appTheme.colors.ink, appTheme.style.tabBarVariant, screenInsets.bottom]);
  useEffect(() => {
    navigation.setOptions({ tabBarStyle: tabBarHidden ? { display: "none" } : tabBarVisibleStyle });
  }, [navigation, tabBarHidden, tabBarVisibleStyle]);
  useEffect(() => {
    setMatchChatHistory([]);
    setMatchUnreadChatCount(0);
  }, [state.matchId]);
  useEffect(() => {
    if (state.phase === "home") {
      setMatchChatHistory([]);
      setMatchUnreadChatCount(0);
    }
  }, [state.phase]);
  const handleAppendChatEntry = useCallback((entry: ChatDrawerEntry, countsAsUnread: boolean) => {
    setMatchChatHistory((prev) => {
      const next = [...prev, entry];
      return next.length > MAX_MATCH_CHAT_HISTORY_ENTRIES
        ? next.slice(next.length - MAX_MATCH_CHAT_HISTORY_ENTRIES)
        : next;
    });
    if (countsAsUnread) {
      setMatchUnreadChatCount((count) => Math.min(99, count + 1));
    }
  }, []);
  const handleMarkChatRead = useCallback(() => {
    setMatchUnreadChatCount(0);
  }, []);
  const isLocalNetworkMatch = state.matchMode === "localRoom";
  const isNetworkMatch = isLocalNetworkMatch || isOnlineMatch;
  const rtcIsActive = isLocalNetworkMatch && rtc.isActive;
  const latestOnlineReaction = useMemo(() => {
    if (!isOnlineMatch || onlineLobby.chatMessages.length === 0) return null;
    const latest = onlineLobby.chatMessages[onlineLobby.chatMessages.length - 1];
    return mapOnlineChatToRemoteReaction(latest, onlineLobby.mySeat);
  }, [isOnlineMatch, onlineLobby.chatMessages, onlineLobby.mySeat]);
  const hasPlayableSeats = state.phase === "home" || hasCompletePlayerSeats(state);
  const tableAction = useMemo(
    () => (
      <View style={styles.tableActionRow}>
        <MatchActions />
      </View>
    ),
    [],
  );
  const handMusicAction = useMemo(() => <QuickMusicButton />, []);
  useEffect(() => {
    let mounted = true;
    void loadSeenOnboardingHints().then((loaded) => {
      if (mounted) setSeenHints(loaded);
    });
    return () => {
      mounted = false;
    };
  }, []);
  const isBeginner = progressionState.countedRoundKeys.length < 3 && progressionState.totalXp < 150;
  const dismissOnboardingHint = useCallback((id: OnboardingHintId) => {
    setSeenHints((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      void saveSeenOnboardingHints(next);
      return next;
    });
  }, []);
  const activeOnboardingHint = useMemo(() => {
    const currentPhase = state.phase;
    const humanTurnForHint =
      currentPhase === "playing"
        ? isHumanTurn(state)
        : currentPhase === "trump"
          ? state.bidding.highestBidder === 0
          : state.bidding.currentPlayer === 0;
    return resolveOnboardingHint({
      phase: currentPhase,
      isHumanTurn: humanTurnForHint,
      state,
      seenHints,
      isBeginner,
    });
  }, [isBeginner, seenHints, state]);
  useEffect(() => {
    if (
      isBeginner &&
      !seenHints.includes("bidding") &&
      state.bidding.bids.some((entry) => entry.playerId === 0)
    ) {
      dismissOnboardingHint("bidding");
    }
  }, [dismissOnboardingHint, isBeginner, seenHints, state.bidding.bids]);
  useEffect(() => {
    if (
      isBeginner &&
      !seenHints.includes("trump-select") &&
      state.bidding.highestBidder === 0 &&
      state.bidding.trumpSuit !== null
    ) {
      dismissOnboardingHint("trump-select");
    }
  }, [dismissOnboardingHint, isBeginner, seenHints, state.bidding.highestBidder, state.bidding.trumpSuit]);
  const onlinePlayCard = onlineLobby.playCard;
  const onlineClaimRemaining = onlineLobby.claimRemaining;
  const onlineSendChat = onlineLobby.sendChat;

  const handleCardPress = useCallback((cardId: string) => {
    const localPlayer = state.players[0];
    if (!localPlayer || !Array.isArray(localPlayer.hand)) return;
    const card = localPlayer.hand.find((item) => item.id === cardId);
    if (card && legalCards(localPlayer.hand, state.trick).some((item) => item.id === card.id)) {
      if (
        activeOnboardingHint &&
        (activeOnboardingHint.id === "lead-trick" ||
          activeOnboardingHint.id === "follow-suit" ||
          activeOnboardingHint.id === "trump-cut")
      ) {
        dismissOnboardingHint(activeOnboardingHint.id);
      }
      if (isOnlineMatch) onlinePlayCard(card.id);
      else if (rtcIsActive) rtc.requestCard(card.id);
      else if (isLocalNetworkMatch) room.requestCard(card.id);
      else game.playHumanCard(card);
    }
  }, [activeOnboardingHint, dismissOnboardingHint, game, isLocalNetworkMatch, isOnlineMatch, onlinePlayCard, rtc, rtcIsActive, room, state]);

  const handleClaimRemaining = useCallback(() => {
    if (isOnlineMatch) onlineClaimRemaining();
    else if (!isLocalNetworkMatch && !rtcIsActive) game.claimHumanRemaining();
  }, [game, isLocalNetworkMatch, isOnlineMatch, onlineClaimRemaining, rtcIsActive]);

  const handleHumanEmote = useCallback((text: string, emoji: string) => {
    if (isOnlineMatch) onlineSendChat(text, emoji);
    else if (rtcIsActive) rtc.sendChat(text, emoji);
    else if (isLocalNetworkMatch) room.sendChat(text, emoji);
  }, [isLocalNetworkMatch, isOnlineMatch, onlineSendChat, room, rtc, rtcIsActive]);

  const handleToggleChatMuted = useCallback(() => {
    game.updateSettings({ chatMuted: !game.settings.chatMuted });
  }, [game]);

  const handleOpenLocalOrLobby = useCallback(() => {
    if (livingLobbyEnabled) setOnlineLobbyVisible(true);
    else setRoomSheetVisible(true);
  }, [livingLobbyEnabled]);

  const handleOpenCampaign = useCallback(() => {
    if (features.campaignEnabled) setCampaignVisible(true);
  }, [features.campaignEnabled]);

  const handleOpenAuth = useCallback((mode: "login" | "register") => {
    setAuthSheetMode(mode);
  }, []);

  const handleOpenAccount = useCallback(() => {
    router.push("/(tabs)/account");
  }, [router]);

  const handleOpenRules = useCallback(() => {
    router.push("/rules");
  }, [router]);

  const homeHasOpenModal =
    onlineLobbyVisible || roomSheetVisible || campaignVisible || authSheetMode !== null;

  useEffect(() => {
    if (!hasPlayableSeats) game.exitMatch();
  }, [game, hasPlayableSeats]);

  useEffect(() => {
    // تفعيل مبكر لزر سجل التطوير من رابط ?transcript=1 (يُحفظ للمستقبل).
    isTranscriptEnabled();
  }, []);

  useEffect(() => {
    // مزامنة سجل المباراة هنا (لا في الطاولة) لتبقى حية في كل الأطوار:
    // تلتقط اللمّة الأخيرة وملخص الجولة بعد انتقال الطور.
    syncTranscriptGame(state);
  }, [state]);

  const trickNoticeText = useTrickAdvanceNotice({
    state,
    onNext: isOnlineMatch
      ? NOOP
      : rtcIsActive
        ? rtc.requestNextTrick
        : isLocalNetworkMatch
          ? room.requestNextTrick
          : game.nextTrick,
    canAdvance: isOnlineMatch || !isLocalNetworkMatch || (rtcIsActive ? rtc.role === "host" : room.role === "host"),
    enabled: !isOnlineMatch && game.settings.showTrickAdvanceNotice,
  });

  if (isOnlineMatch && onlineLobby.roomStatus === "closed" && onlineLobby.error) {
    return (
      <ConnectionLostScreen
        message={onlineLobby.error}
        onReturn={() => {
          onlineLobby.leaveRoom();
          game.exitMatch();
        }}
      />
    );
  }
  if (isLocalNetworkMatch && room.status === "error" && !rtc.isActive) return <ConnectionLostScreen message={room.error ?? "تعذر متابعة الغرفة المحلية."} onReturn={() => { void room.leaveRoom(); game.exitMatch(); }} />;
  if (isLocalNetworkMatch && rtc.role !== null && rtc.status === "error") return <ConnectionLostScreen message={rtc.error ?? "تعذر متابعة غرفة WebRTC."} onReturn={() => { void rtc.leaveRtcRoom().finally(() => game.exitMatch()); }} />;
  if (!hasPlayableSeats) return <StateRecoveryScreen />;
  const activeTablePack = getThemePack(
    effectiveThemePack,
    remoteConfig.config.progression.cosmeticCustomization.themePackOverrides,
  );
  const isDarkAppWithLightTable =
    activeTablePack.screenScheme === "light" && appTheme.style.scheme === "dark";
  const resolvedLiveScreenBg = isDarkAppWithLightTable
    ? appTheme.colors.ink
    : activeTablePack.screen;
  const liveStatusBarStyle = appTheme.style.scheme === "light" ? "dark" : "light";

  const phaseKey = resolvePhaseFadeKey(state.phase, welcomeGateState);
  let phaseBackground = appTheme.colors.ink;
  let phaseContent: ReactNode;

  if (state.phase === "home") {
    if (welcomeGateState === "checking") {
      phaseContent = <View style={[styles.homeSafe, { backgroundColor: appTheme.colors.ink }]} />;
    } else if (welcomeGateState === "show") {
      phaseContent = (
        <>
          <WelcomeAuthGate
            onOpenAuth={handleOpenAuth}
            onContinueAsGuest={handleContinueAsGuest}
            guestEnabled={features.guestPlayEnabled}
            registrationEnabled={features.registrationEnabled}
          />
          {authSheetMode !== null ? (
            <Suspense fallback={null}>
              <MembershipAuthSheet
                visible
                initialMode={authSheetMode}
                controller={accountController}
                onSuccess={handleAuthSuccess}
                onClose={() => setAuthSheetMode(null)}
                registrationEnabled={features.registrationEnabled}
              />
            </Suspense>
          ) : null}
        </>
      );
    } else {
      phaseContent = (
        <>
          <Home
            onStart={game.startMatch}
            onLocal={handleOpenLocalOrLobby}
            onCampaign={handleOpenCampaign}
            isGuest={!hasSignedInUser}
            hasOpenModal={homeHasOpenModal}
            onOpenAuth={handleOpenAuth}
            onOpenAccount={handleOpenAccount}
            onOpenRules={handleOpenRules}
          />
          {onlineLobbyVisible ? (
            <Suspense fallback={null}>
              <OnlineLobbySheet
                visible
                onClose={() => {
                  setOnlineLobbyVisible(false);
                  setPendingJoinLink(null);
                }}
                onOpenLocalRoom={() => {
                  setOnlineLobbyVisible(false);
                  setPendingJoinLink(null);
                  setRoomSheetVisible(true);
                }}
                initialJoinCode={pendingJoinLink?.code ?? null}
                initialJoinKey={pendingJoinLink?.key ?? null}
              />
            </Suspense>
          ) : null}
          {roomSheetVisible ? (
            <Suspense fallback={null}>
              <LocalRoomSheet visible onClose={() => setRoomSheetVisible(false)} />
            </Suspense>
          ) : null}
          {campaignVisible ? (
            <Suspense fallback={null}>
              <CampaignSheet
                visible
                onClose={() => setCampaignVisible(false)}
                onStartStage={(stageId) => {
                  setCampaignVisible(false);
                  game.startCampaignMatch(stageId);
                }}
              />
            </Suspense>
          ) : null}
          {authSheetMode !== null ? (
            <Suspense fallback={null}>
              <MembershipAuthSheet
                visible
                initialMode={authSheetMode}
                controller={accountController}
                onSuccess={handleAuthSuccess}
                onClose={() => setAuthSheetMode(null)}
                registrationEnabled={features.registrationEnabled}
              />
            </Suspense>
          ) : null}
          {livingLobbyEnabled && onlineLobby.incomingInvite ? (
            <Suspense fallback={null}>
              <LobbyInviteToast
                phase={state.phase}
                onAccepted={() => setOnlineLobbyVisible(true)}
              />
            </Suspense>
          ) : null}
          <LevelUpModal />
        </>
      );
    }
  } else if (state.phase === "bidding") {
    // نافذة الترقية/الإنجاز تعيش هنا لا على شاشة النتيجة: كانت تغطي
    // نتيجة الجولة/المباراة فور ظهورها فلا تُرى النتيجة إلا بعد
    // «متابعة». بعد إغلاق النتيجة يأتي طور المزايدة — وقفة طبيعية قبل
    // اللعب — فيظهر الاحتفال المؤجل هناك، ولا يظهر أثناء اللعب أبداً.
    phaseBackground = resolvedLiveScreenBg;
    phaseContent = (
      <>
        <StatusBar style={liveStatusBarStyle} />
        <Bidding />
        <OnboardingHintPill hint={activeOnboardingHint} onDismiss={dismissOnboardingHint} placement="bidding" />
        <LevelUpModal />
      </>
    );
  } else if (state.phase === "trump") {
    phaseBackground = resolvedLiveScreenBg;
    phaseContent = (
      <>
        <StatusBar style={liveStatusBarStyle} />
        <TrumpSelection />
        <OnboardingHintPill hint={activeOnboardingHint} onDismiss={dismissOnboardingHint} placement="trump" />
      </>
    );
  } else if (state.phase === "roundResult") {
    phaseContent = (
      <>
        <RoundResult onOpenCampaign={() => setCampaignVisible(true)} onAppendChatEntry={handleAppendChatEntry} />
        {campaignVisible ? (
          <Suspense fallback={null}>
            <CampaignSheet
              visible
              onClose={() => setCampaignVisible(false)}
              onStartStage={(stageId) => {
                setCampaignVisible(false);
                game.startCampaignMatch(stageId);
              }}
            />
          </Suspense>
        ) : null}
      </>
    );
  } else {
    phaseBackground = resolvedLiveScreenBg;
    phaseContent = (
      <SafeAreaView edges={["top", "left", "right", "bottom"]} style={[styles.safe, { backgroundColor: resolvedLiveScreenBg }]}>
        <StatusBar style={liveStatusBarStyle} />
        <Suspense fallback={<View style={[styles.safe, { backgroundColor: resolvedLiveScreenBg }]} />}>
          <GameTable action={tableAction} handAction={handMusicAction} fanCurve={game.settings.cardFanCurve} themePack={effectiveThemePack} cardFaceColor={game.settings.cardFaceColor} cardFaceStyle={game.settings.cardFaceStyle} fourColorDeck={game.settings.fourColorDeck} cardPipSize={game.settings.cardPipSize} cardEmblemSize={game.settings.cardEmblemSize} animationSpeed={game.settings.animationSpeed} tableTextSize={game.settings.tableTextSize} opponentCardDensity={game.settings.opponentCardDensity} showOpponentProfileCards={game.settings.showOpponentProfileCards} cardBackOverride={game.settings.cardBackOverride} avatarFrame={game.settings.avatarFrame} state={state} onCardPress={handleCardPress} quickForcedPlay={game.settings.quickForcedPlay} onClaimRemaining={isOnlineMatch || (!isLocalNetworkMatch && !rtcIsActive) ? handleClaimRemaining : undefined} onHumanEmote={handleHumanEmote} remoteReaction={isOnlineMatch ? latestOnlineReaction : rtcIsActive ? rtc.latestChatMessage : isLocalNetworkMatch ? room.latestChatMessage : null} chatMuted={game.settings.chatMuted} dynamicBubblePlacement={game.settings.dynamicBubblePlacement} onToggleChatMuted={handleToggleChatMuted} onBubblePop={game.playBubblePop} campaignStageId={isOnlineMatch ? null : game.activeCampaignStageId} isNetworkMatch={isNetworkMatch} roomChatEnabled={features.roomChatEnabled && !isChatMutedByAdmin} chatModeration={remoteConfig.config.moderation} progressionLevel={progressionLevelInfo.level} bottomNoticeText={trickNoticeText} quickTrainingState={game.quickTrainingState} evolutionRevision={game.evolutionRevision} onQuickTrainPartner={game.startQuickTrainPartner} chatHistory={matchChatHistory} unreadChatCount={matchUnreadChatCount} onAppendChatEntry={handleAppendChatEntry} onMarkChatRead={handleMarkChatRead} />
        </Suspense>
        <OnboardingHintPill hint={activeOnboardingHint} onDismiss={dismissOnboardingHint} placement="playing" />
      </SafeAreaView>
    );
  }

  return (
    <TabTransitionView skipInitialFade>
      <PhaseFadeFrame
        phaseKey={phaseKey}
        backgroundColor={phaseBackground}
        reduceMotion={game.settings.reduceMotion}
      >
        {phaseContent}
      </PhaseFadeFrame>
    </TabTransitionView>
  );
}

/**
 * غلاف تلاشي ملكي ناعم (260ms) لتنقلات أطوار الشاشة الكبرى (الرئيسية ↔ الطاولة ↔ النتيجة) بدون وميض أسود.
 * يبدأ بشفافية 1 عند أول تركيب (0ms تأثير على الإقلاع) ويحترم إعداد تقليل الحركة.
 */
function PhaseFadeFrame({
  phaseKey,
  backgroundColor,
  reduceMotion,
  children,
}: {
  phaseKey: string;
  backgroundColor: string;
  reduceMotion: boolean;
  children: ReactNode;
}) {
  const opacity = useSharedValue(1);
  const prevKeyRef = useRef(phaseKey);

  useEffect(() => {
    if (prevKeyRef.current === phaseKey) return;
    prevKeyRef.current = phaseKey;
    cancelAnimation(opacity);
    if (reduceMotion) {
      opacity.value = 1;
      return;
    }
    opacity.value = PHASE_FADE_START_OPACITY;
    opacity.value = withTiming(1, {
      duration: 260,
      easing: Easing.out(Easing.cubic),
    });
  }, [phaseKey, reduceMotion, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <View style={[styles.safe, { backgroundColor }]}>
      <Animated.View style={[styles.safe, animatedStyle]}>{children}</Animated.View>
    </View>
  );
}

function StateRecoveryScreen() {
  const appTheme = useAppTheme();
  return <SafeAreaView edges={TAB_SCREEN_SAFE_EDGES} style={[styles.safe, styles.recoveryScreen, { backgroundColor: appTheme.colors.ink }]}><Text style={[styles.recoveryText, { color: appTheme.colors.cream }]}>نعيد تجهيز المباراة…</Text></SafeAreaView>;
}

function useTrickAdvanceNotice({ state, onNext, canAdvance, enabled }: { state: MatchState; onNext: () => void; canAdvance: boolean; enabled: boolean }): string | null {
  const [isAdvancing, setIsAdvancing] = useState(false);
  const advancedTrickKey = useRef<string | null>(null);
  const trickKey = state.lastTrick ? `${state.lastTrick.winnerId}-${state.lastTrick.plays.map((play) => play.card.id).join("-")}` : null;
  const isFinal = isFinalTrickCompleted(state);

  useEffect(() => {
    setIsAdvancing(false);
    // يعمل التقدّم التلقائي في طور حسم اللمّة فقط (كان مربوطًا بتركيب
    // طبقة الإشعار التي لا تُركَّب إلا في هذا الطور).
    if (state.phase !== "trickResult") return;
    if (!trickKey || !canAdvance || advancedTrickKey.current === trickKey) return;
    const timer = setTimeout(() => {
      if (advancedTrickKey.current === trickKey) return;
      advancedTrickKey.current = trickKey;
      setIsAdvancing(true);
      onNext();
    }, isFinal ? FINAL_TRICK_ADVANCE_MS : STANDARD_TRICK_ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [canAdvance, onNext, trickKey, isFinal, state.phase]);

  // لا إشعار خارج طور حسم اللمّة.
  if (state.phase !== "trickResult") return null;
  // إشعار الانتقال: يظهر داخل الجبال أسفل منطقة اللعب (لا أسفل أوراق اللاعب).
  // انتظار المضيف حالة شبكة لازمة تبقى ظاهرة دائمًا، أما إشعار التقدّم
  // التلقائي فيخضع لمفتاح الإعدادات showTrickAdvanceNotice.
  if (!canAdvance) return "بانتظار المضيف لبدء اللطش التالية…";
  if (!enabled) return null;
  if (isFinal) return isAdvancing ? "تُحسم الجولة…" : "اكتملت الجولة…";
  return isAdvancing ? "تبدأ اللطش التالية…" : "تبدأ اللطش التالية تلقائيًا…";
}

function useHomeEntranceStyle(enabled: boolean, delayMs: number, durationMs: number, offsetY = 14) {
  const { focused, visitId } = useTabFocus();
  const progress = useSharedValue(enabled ? 0 : 1);
  useEffect(() => {
    cancelAnimation(progress);
    if (!enabled) {
      progress.value = 1;
      return;
    }
    if (!focused) {
      progress.value = 0;
      return;
    }
    progress.value = 0;
    progress.value = withDelay(
      delayMs,
      withTiming(1, { duration: Math.max(180, durationMs), easing: Easing.out(Easing.cubic) }),
    );
  }, [delayMs, durationMs, enabled, focused, visitId, progress]);
  return useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * offsetY }],
  }));
}

function HomeInteractiveCard({
  accessibilityLabel,
  disabled = false,
  onPress,
  outerStyle,
  style,
  isTactile,
  reduceMotion,
  children,
}: {
  accessibilityLabel: string;
  disabled?: boolean;
  onPress: () => void;
  outerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  isTactile: boolean;
  reduceMotion: boolean;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      style={outerStyle}
    >
      {({ pressed }) => (
        <View
          style={[
            style,
            pressed && !disabled && !reduceMotion && (isTactile ? styles.homeCardPressedTactile : styles.homeCardPressedRoyal),
          ]}
        >
          {children}
        </View>
      )}
    </Pressable>
  );
}

const Home = memo(function Home({
  onStart,
  onLocal,
  onCampaign,
  isGuest = false,
  hasOpenModal = false,
  onOpenAuth,
  onOpenAccount,
  onOpenRules,
}: {
  onStart: () => void;
  onLocal: () => void;
  onCampaign: () => void;
  isGuest?: boolean;
  hasOpenModal?: boolean;
  onOpenAuth?: (mode: "login" | "register") => void;
  onOpenAccount?: () => void;
  onOpenRules?: () => void;
}) {
  const { settings } = useGame();
  const appTheme = useAppTheme();
  const remoteConfig = useRemoteGameConfig();
  const features = remoteConfig.config.features;
  const homeUi = remoteConfig.config.ui.home;
  const promo = homeUi.promoCard;
  const reduceMotion = useReduceMotion();
  const isFocused = useIsFocused();
  const [isPageVisible, setIsPageVisible] = useState(
    () => Platform.OS !== "web" || typeof document === "undefined" || !document.hidden,
  );
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const onVis = () => setIsPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const playIntroRef = useRef(!hasPlayedHomeIntro());
  useEffect(() => {
    markHomeIntroPlayed();
  }, []);
  const timings = useMemo(
    () => getHomeIntroTimings({
      playIntro: playIntroRef.current && homeUi.enableIntroAnimation,
      reduceMotion: reduceMotion || !homeUi.enableIntroAnimation,
      animationSpeed: settings.animationSpeed,
    }),
    [reduceMotion, settings.animationSpeed, homeUi.enableIntroAnimation],
  );
  const topBarStyle = useHomeEntranceStyle(timings.shouldAnimate, Math.round(timings.copyDelayMs / 2), timings.staggerDurationMs, 10);
  const copyStyle = useHomeEntranceStyle(timings.shouldAnimate, timings.copyDelayMs, timings.staggerDurationMs, 12);
  const progressionStyle = useHomeEntranceStyle(timings.shouldAnimate, timings.progressionDelayMs, timings.staggerDurationMs, 16);
  const puzzleStyle = useHomeEntranceStyle(timings.shouldAnimate, timings.puzzleDelayMs, timings.staggerDurationMs, 16);
  const ctaStyle = useHomeEntranceStyle(timings.shouldAnimate, timings.ctaDelayMs, timings.staggerDurationMs, 18);
  const secondaryStyle = useHomeEntranceStyle(timings.shouldAnimate, timings.secondaryDelayMs, timings.staggerDurationMs, 16);
  const footnoteStyle = useHomeEntranceStyle(timings.shouldAnimate, timings.footnoteDelayMs, timings.staggerDurationMs, 10);

  const { summary: campaignSummary } = useCampaign();
  const { dailyPuzzle, summary: puzzleSummary } = usePuzzles();
  const { state: progressionState } = useProgression();
  const { height } = useEffectiveViewportWidth();
  const announcementBanner = useAnnouncementBannerState();
  const pwaInstall = usePwaInstall();
  const [challengesVisible, setChallengesVisible] = useState(false);
  const [puzzleVisible, setPuzzleVisible] = useState(false);
  const [leaderboardVisible, setLeaderboardVisible] = useState(false);
  const anyModalOpen = Boolean(hasOpenModal || challengesVisible || puzzleVisible || leaderboardVisible);
  const allowHomeAmbient =
    timings.allowAmbientMotion && homeUi.enableAmbientMotes && isFocused && !anyModalOpen && isPageVisible;
  const councilRank = useMemo(
    () =>
      buildCouncilLeaderboard({
        displayName: "أنت",
        avatarKey: GUEST_DEFAULT_AVATAR_KEY,
        avatarFrame: settings.avatarFrame ?? progressionState.avatarFrame,
        totalXp: progressionState.totalXp,
        streak: progressionState.streak,
      }).selfEntry.rank,
    [settings.avatarFrame, progressionState.avatarFrame, progressionState.totalXp, progressionState.streak],
  );
  const logoSize = Math.min(188, Math.max(136, Math.round(height * 0.22)));
  const showPromo = promo.enabled && (promo.title.trim().length > 0 || promo.body.trim().length > 0);
  const activeBanner = resolvePrimaryHomeBanner({
    hasAnnouncement: announcementBanner.visible,
    hasPromo: showPromo,
    hasPwaInstall: homeUi.showPwaInstallBanner && pwaInstall.visible,
  });
  const handlePromoPress = () => {
    if (promo.actionType === "url" && promo.actionUrl.startsWith("https://")) {
      void Linking.openURL(promo.actionUrl).catch(() => undefined);
    } else if (promo.actionType === "campaign" && features.campaignEnabled) {
      onCampaign();
    } else if (promo.actionType === "puzzle" && features.dailyPuzzlesEnabled) {
      setPuzzleVisible(true);
    } else if (promo.actionType === "account") {
      onOpenAccount?.();
    }
  };
  const homeCustomAssets = resolveHomeCustomAssetsForTheme(homeUi, appTheme.id);
  const isTactile = appTheme.style.styleFamily === "tactile";
  const tactileCardFrame = isTactile
    ? {
        borderRadius: appTheme.style.cardRadius,
        borderWidth: appTheme.style.cardBorderWidth,
        borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
        borderColor: appTheme.style.cardBorderColor,
        borderBottomColor: appTheme.style.cardLedgeColor,
        shadowOpacity: 0.08,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
      }
    : null;
  const tactilePillFrame = isTactile
    ? {
        borderRadius: 14,
        borderWidth: appTheme.style.cardBorderWidth,
        borderBottomWidth: 2,
        borderColor: appTheme.style.cardBorderColor,
        borderBottomColor: appTheme.style.cardLedgeColor,
        shadowOpacity: 0.06,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
      }
    : null;

  const promoTonePresets = {
    ishraqa: {
      container: styles.promoCardIshraqa,
      titleColor: "#3B3028",
      bodyColor: "#52453B",
      ctaBg: "#176B57",
      ctaTextColor: "#FFFCF5",
    },
    warning: {
      container: [
        styles.promoCardWarning,
        isTactile && { borderWidth: 1.5, borderBottomWidth: 3 },
      ],
      titleColor: isTactile ? appTheme.colors.dangerSoft : appTheme.colors.goldPale,
      bodyColor: appTheme.colors.cream,
      ctaBg: appTheme.colors.gold,
      ctaTextColor: appTheme.colors.night,
    },
    sapphire: {
      container: [
        styles.promoCardSapphire,
        appTheme.style.scheme === "light" && { backgroundColor: APP_THEMES.sapphire.colors.pine },
      ],
      titleColor: APP_COLORS.goldPale,
      bodyColor: APP_COLORS.cream,
      ctaBg: APP_COLORS.gold,
      ctaTextColor: APP_COLORS.night,
    },
    emerald: {
      container: [
        styles.promoCardEmerald,
        appTheme.style.scheme === "light" && { backgroundColor: APP_THEMES.emerald.colors.pine },
      ],
      titleColor: APP_COLORS.goldPale,
      bodyColor: APP_COLORS.cream,
      ctaBg: APP_COLORS.gold,
      ctaTextColor: APP_COLORS.night,
    },
    theme: {
      container: {
        backgroundColor: appTheme.chrome.homeCardBg,
        borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorderStrong,
        ...(isTactile ? { borderWidth: 1.5, borderBottomWidth: 3.5, borderBottomColor: appTheme.style.cardLedgeColor } : null),
      },
      titleColor: appTheme.colors.goldPale,
      bodyColor: appTheme.colors.cream,
      ctaBg: appTheme.colors.gold,
      ctaTextColor: appTheme.colors.night,
    },
    gold: {
      container: [
        styles.promoCardGold,
        isTactile && { borderWidth: 1.5, borderBottomWidth: 3 },
      ],
      titleColor: appTheme.colors.goldPale,
      bodyColor: appTheme.colors.cream,
      ctaBg: appTheme.colors.gold,
      ctaTextColor: appTheme.colors.night,
    },
  } as const;
  const promoPreset = promoTonePresets[promo.tone as keyof typeof promoTonePresets] ?? promoTonePresets.gold;
  const promoContainerStyle = promoPreset.container;
  const promoTitleColor = promoPreset.titleColor;
  const promoBodyColor = promoPreset.bodyColor;
  const promoCtaBg = promoPreset.ctaBg;
  const promoCtaTextColor = promoPreset.ctaTextColor;

  return (
    <>
    <View style={{ flex: 1, backgroundColor: appTheme.colors.ink }}>
    <SafeAreaView edges={["top", "left", "right", "bottom"]} style={styles.homeSafe}>
      <HomeMajlisBackdrop
        shouldAnimate={timings.shouldAnimate}
        allowAmbientMotion={allowHomeAmbient}
        backdropDurationMs={timings.backdropDurationMs}
        customBackdropUrl={homeCustomAssets.backdropUrl}
        appThemeId={appTheme.id}
      />
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} style={styles.formScroll} contentContainerStyle={styles.homeContent}>
        {/* القسم العلوي: الشعار والسطر التعريفي */}
        <View style={styles.homeTop}>
          <Animated.View style={[styles.homeUtilityRow, topBarStyle]}>
            <View
              style={[
                styles.homeEyebrowBlock,
                appTheme.style.headerOrnament === "tactile-pill" && [
                  styles.homeEyebrowPill,
                  {
                    backgroundColor: appTheme.surfaces.cardSurface,
                    borderColor: appTheme.style.cardBorderColor,
                    borderBottomColor: appTheme.style.cardLedgeColor,
                  },
                ],
              ]}
            >
              <Text style={[styles.homeEyebrow, { color: appTheme.colors.goldPale }]}>{homeUi.eyebrow || "مجلس طرنيب"}</Text>
              <HomeEyebrowOrnament />
            </View>
            <View style={styles.homeUtilityActions}>
              {isGuest && onOpenAuth && homeUi.showGuestAuthButton && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="تسجيل الدخول أو إنشاء حساب"
                  activeOpacity={0.82}
                  hitSlop={TOUCH_SLOP}
                  onPress={() => onOpenAuth("login")}
                  style={[
                    styles.homeUtilityButton,
                    styles.homeRankButton,
                    { backgroundColor: appTheme.chrome.homeRankBg, shadowColor: appTheme.surfaces.cardShadow },
                    tactilePillFrame,
                  ]}
                >
                  <TabIcon name="profile" size={14} color={appTheme.colors.goldPale} />
                  <Text style={[styles.homeUtilityText, { color: appTheme.colors.goldPale }]}>تسجيل / دخول</Text>
                </TouchableOpacity>
              )}
              {onOpenRules && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="قواعد اللعبة"
                  activeOpacity={0.82}
                  hitSlop={TOUCH_SLOP}
                  onPress={onOpenRules}
                  style={[
                    styles.homeUtilityButton,
                    styles.homeRankButton,
                    { backgroundColor: appTheme.chrome.homeUtilityBg, shadowColor: appTheme.surfaces.cardShadow },
                    tactilePillFrame,
                  ]}
                >
                  <RoyalSvgIcon name="help" size={16} color={appTheme.colors.goldPale} />
                </TouchableOpacity>
              )}
              {homeUi.showRankBadge && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`فتح لوحة المتصدرين، مركزك رقم ${councilRank}`}
                  activeOpacity={0.82}
                  hitSlop={TOUCH_SLOP}
                  disabled={!features.leaderboardEnabled}
                  onPress={() => setLeaderboardVisible(true)}
                  style={[
                    styles.homeUtilityButton,
                    styles.homeRankButton,
                    { backgroundColor: appTheme.chrome.homeRankBg, shadowColor: appTheme.surfaces.cardShadow },
                    tactilePillFrame,
                    !features.leaderboardEnabled && styles.disabledAction,
                  ]}
                >
                  <RoyalBadgeArt
                    source={getHubIconAsset("leaderboard")}
                    fallback="🏅"
                    size={19}
                    fallbackStyle={[styles.homeUtilityIcon, { color: appTheme.colors.gold }]}
                  />
                  <Text style={[styles.homeUtilityText, { color: appTheme.colors.goldPale }]}>#{councilRank}</Text>
                </TouchableOpacity>
              )}
            </View>
          </Animated.View>
          <HomeRoyalLogoStage
            logoSize={logoSize}
            shouldAnimate={timings.shouldAnimate}
            allowAmbientMotion={allowHomeAmbient}
            haloDelayMs={timings.haloDelayMs}
            haloDurationMs={timings.haloDurationMs}
            logoDelayMs={timings.logoDelayMs}
            haloRotationMs={timings.haloRotationMs}
            customLogoUrl={homeCustomAssets.logoUrl}
          />
          <Animated.View style={[styles.homeCopyBlock, copyStyle]}>
            <Text style={[styles.homeWelcome, { color: appTheme.colors.goldPale }]}>{homeUi.welcomeTitle}</Text>
            {homeUi.subtitle.trim().length > 0 ? (
              <Text style={[styles.subtitle, { color: appTheme.colors.cream }]}>{homeUi.subtitle}</Text>
            ) : null}
          </Animated.View>
        </View>

        {activeBanner === "announcement" ? <AnnouncementBanner /> : null}

        {activeBanner === "promo" ? (
          <View style={[styles.promoCard, promoContainerStyle]}>
            <View style={styles.promoCopy}>
              {promo.title.trim().length > 0 ? (
                <Text style={[styles.promoTitle, { color: promoTitleColor }]}>{promo.title}</Text>
              ) : null}
              {promo.body.trim().length > 0 ? (
                <Text style={[styles.promoBody, { color: promoBodyColor }]}>{promo.body}</Text>
              ) : null}
            </View>
            {promo.actionType !== "none" && promo.ctaLabel.trim().length > 0 ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={promo.ctaLabel}
                onPress={handlePromoPress}
                style={[styles.promoCta, { backgroundColor: promoCtaBg }]}
              >
                <Text style={[styles.promoCtaText, { color: promoCtaTextColor }]}>{promo.ctaLabel}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* القسم الأوسط: التقدّم ولغز اليوم */}
        <View style={styles.homeMiddle}>
          {activeBanner === "pwa" && homeUi.showPwaInstallBanner ? <PwaInstallBanner /> : null}
          {homeUi.showProgressionCard ? (
            <Animated.View style={[styles.homeCardReveal, progressionStyle]}>
              <ProgressionCard
                onOpenChallenges={() => setChallengesVisible(true)}
                animateFill={timings.shouldAnimate}
              />
            </Animated.View>
          ) : null}
          {homeUi.showDailyPuzzleBanner ? (
            <Animated.View style={[styles.homeCardReveal, puzzleStyle]}>
              <HomeInteractiveCard
                accessibilityLabel={`فتح لغز اليوم: ${dailyPuzzle.title}`}
                disabled={!features.dailyPuzzlesEnabled}
                onPress={() => setPuzzleVisible(true)}
                isTactile={isTactile}
                reduceMotion={reduceMotion}
                outerStyle={styles.dailyPuzzleOuter}
                style={[
                  styles.dailyPuzzleBanner,
                  {
                    backgroundColor: puzzleSummary.dailySolved
                      ? appTheme.chrome.homeCardSolvedBg
                      : appTheme.style.dailyPuzzleBg,
                    shadowColor: appTheme.surfaces.cardShadow,
                  },
                  puzzleSummary.dailySolved && !isTactile && styles.dailyPuzzleBannerSolved,
                  tactileCardFrame,
                  !features.dailyPuzzlesEnabled && styles.disabledAction,
                ]}
              >
                {appTheme.style.showInnerRim ? <View pointerEvents="none" style={styles.glassCardInnerRim} /> : null}
                <RoyalBadgeArt source={getHubIconAsset("puzzle")} fallback="🧩" size={28} />
                <View style={styles.dailyPuzzleInfo}>
                  <Text style={[styles.dailyPuzzleTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>
                    لغز اليوم · {dailyPuzzle.title}
                  </Text>
                  <View style={styles.dailyPuzzleHintRow}>
                    <Text style={[styles.dailyPuzzleHint, { color: appTheme.colors.mint }]} numberOfLines={1}>
                      {puzzleSummary.solvedCount}/{puzzleSummary.totalPuzzles} محلول ·
                    </Text>
                    <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={13} />
                    <Text style={[styles.dailyPuzzleHint, { color: appTheme.colors.mint }]}>{puzzleSummary.streak} يوم</Text>
                  </View>
                </View>
                <Text
                  style={[
                    styles.dailyPuzzleBadge,
                    puzzleSummary.dailySolved
                      ? [
                          styles.dailyPuzzleBadgeSolved,
                          isTactile && { borderColor: appTheme.colors.slate },
                        ]
                        : [
                            styles.dailyPuzzleBadgeXp,
                            isTactile && {
                              backgroundColor: appTheme.tokens.secondary,
                              borderColor: appTheme.tokens.secondaryHover,
                              color: appTheme.tokens.secondaryText,
                            },
                          ],
                  ]}
                >
                  {!features.dailyPuzzlesEnabled ? "موقوف مؤقتاً" : puzzleSummary.dailySolved ? "تم الحل ✓" : "+40 XP"}
                </Text>
              </HomeInteractiveCard>
            </Animated.View>
          ) : null}
        </View>

        {/* القسم السفلي: الإجراءات مثبتة أسفل الشاشة */}
        <View style={styles.homeFooter}>
          <Animated.View style={ctaStyle}>
            <HomeRoyalCtaButton
              label={homeUi.primaryCtaLabel}
              onPress={onStart}
              allowAmbientMotion={allowHomeAmbient}
              sheenIntervalMs={timings.ctaSheenIntervalMs}
            />
          </Animated.View>
          {homeUi.showCampaignButton || homeUi.showLocalRoomButton ? (
            <Animated.View style={[styles.secondaryActionRow, secondaryStyle]}>
              {homeUi.showCampaignButton ? (
                <HomeInteractiveCard
                  accessibilityLabel="فتح رحلة المجلس طور الحملة"
                  disabled={!features.campaignEnabled}
                  onPress={onCampaign}
                  isTactile={isTactile}
                  reduceMotion={reduceMotion}
                  outerStyle={styles.secondaryActionOuter}
                  style={[
                    styles.localMatchButton,
                    styles.secondaryActionCard,
                    styles.campaignButton,
                    { backgroundColor: appTheme.chrome.homeCampaignBg, shadowColor: appTheme.surfaces.cardShadow },
                    tactileCardFrame,
                    !features.campaignEnabled && styles.disabledAction,
                  ]}
                >
                  {appTheme.style.showInnerRim ? <View pointerEvents="none" style={styles.glassCardInnerRim} /> : null}
                  <View style={styles.campaignButtonTitleRow}>
                    <RoyalBadgeArt source={getHubIconAsset("campaign")} fallback="🏆" size={21} />
                    <Text style={[styles.localMatchButtonText, { color: appTheme.colors.goldPale }]}>رحلة المجلس</Text>
                  </View>
                  <Text style={[styles.localMatchButtonHint, { color: appTheme.colors.mint }]}>
                    {!features.campaignEnabled
                      ? "موقوفة مؤقتًا من الإدارة"
                      : `${campaignSummary.clearedStages}/${campaignSummary.totalStages} · ★ ${campaignSummary.totalStars}`}
                  </Text>
                </HomeInteractiveCard>
              ) : null}
              {homeUi.showLocalRoomButton ? (
                <HomeInteractiveCard
                  accessibilityLabel={
                    features.livingLobbyEnabled !== false
                      ? "مجالس طرنيب · غرف اللعب"
                      : "العب مع أصدقائك في غرفة خاصة"
                  }
                  disabled={!features.networkRoomsEnabled}
                  onPress={onLocal}
                  isTactile={isTactile}
                  reduceMotion={reduceMotion}
                  outerStyle={styles.secondaryActionOuter}
                  style={[
                    styles.localMatchButton,
                    styles.secondaryActionCard,
                    { backgroundColor: appTheme.chrome.homeCardBg, shadowColor: appTheme.surfaces.cardShadow },
                    tactileCardFrame,
                    !features.networkRoomsEnabled && styles.disabledAction,
                  ]}
                >
                  {appTheme.style.showInnerRim ? <View pointerEvents="none" style={styles.glassCardInnerRim} /> : null}
                  <View style={styles.campaignButtonTitleRow}>
                    <RoyalSvgIcon name="devices" size={19} color={appTheme.colors.goldPale} />
                    <Text style={[styles.localMatchButtonText, { color: appTheme.colors.goldPale }]}>
                      {features.livingLobbyEnabled !== false ? "مجالس طرنيب" : "العب مع أصدقائك"}
                    </Text>
                  </View>
                  <Text style={[styles.localMatchButtonHint, { color: appTheme.colors.mint }]}>
                    {!features.networkRoomsEnabled
                      ? "موقوف مؤقتًا من الإدارة"
                      : features.livingLobbyEnabled !== false
                        ? "غرف مفتوحة · العب مع أصدقائك"
                        : "غرفة خاصة · أونلاين أو محلي"}
                  </Text>
                </HomeInteractiveCard>
              ) : null}
            </Animated.View>
          ) : null}
          {homeUi.footnote.trim().length > 0 ? (
            <Animated.Text style={[styles.homeFootnote, { color: appTheme.colors.mint }, footnoteStyle]}>{homeUi.footnote}</Animated.Text>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
    </View>
    {challengesVisible ? (
      <Suspense fallback={null}>
        <ChallengesSheet visible onClose={() => setChallengesVisible(false)} />
      </Suspense>
    ) : null}
    {puzzleVisible ? (
      <Suspense fallback={null}>
        <DailyPuzzleSheet visible onClose={() => setPuzzleVisible(false)} />
      </Suspense>
    ) : null}
    {leaderboardVisible ? (
      <Suspense fallback={null}>
        <LeaderboardSheet visible onClose={() => setLeaderboardVisible(false)} />
      </Suspense>
    ) : null}
    </>
  );
});

function ConnectionLostScreen({ message, onReturn }: { message: string; onReturn: () => void }) {
  const appTheme = useAppTheme();
  return <SafeAreaView edges={["top", "left", "right"]} style={[styles.safe, { backgroundColor: appTheme.colors.ink }]}><View style={styles.centerPage}><Text style={[styles.connectionKicker, { color: appTheme.colors.gold }]}>الغرفة المحلية</Text><Text style={[styles.pageTitle, { color: appTheme.colors.cream }]}>انقطع الاتصال</Text><Text style={[styles.connectionMessage, { color: appTheme.colors.mint }]}>{message}</Text><PrimaryButton label="العودة للرئيسية" onPress={onReturn} /></View></SafeAreaView>;
}

function QuickMusicButton() {
  const game = useGame();
  const appTheme = useAppTheme();
  const remoteConfig = useRemoteGameConfig();
  const { isSuperAdmin } = usePlayerAccountLive();
  if (!shouldShowPlayerMusicControls(remoteConfig.config.audio, isSuperAdmin)) return null;
  const isTactile = appTheme.style.styleFamily === "tactile";
  const musicEnabled = game.settings.musicEnabled;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={musicEnabled ? "كتم موسيقى الخلفية" : "تشغيل موسيقى الخلفية"}
      accessibilityState={{ selected: !musicEnabled }}
      hitSlop={{ top: 7, bottom: 7, left: 4, right: 4 }}
      activeOpacity={0.82}
      onPress={() => game.updateSettings({ musicEnabled: !musicEnabled })}
      style={[
        styles.quickMusicButton,
        isTactile && {
          backgroundColor: appTheme.chrome.hudPillBg,
          borderColor: appTheme.style.cardBorderColor,
          borderWidth: appTheme.style.cardBorderWidth,
          borderBottomWidth: 2,
        },
        !musicEnabled && [
          styles.quickMusicButtonMuted,
          isTactile && { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.danger },
        ],
      ]}
    >
      <RoyalSvgIcon
        name={musicEnabled ? "music-on" : "music-off"}
        size={15}
        color={
          !musicEnabled
            ? isTactile
              ? appTheme.colors.danger
              : appTheme.colors.dangerSoft
            : isTactile
              ? appTheme.colors.goldDeep
              : appTheme.colors.goldPale
        }
      />
    </TouchableOpacity>
  );
}

function MatchActions() {
  const game = useGame();
  const appTheme = useAppTheme();
  const remoteConfig = useRemoteGameConfig();
  const { isSuperAdmin } = usePlayerAccountLive();
  const showMusicControls = shouldShowPlayerMusicControls(remoteConfig.config.audio, isSuperAdmin);
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isReverseCrossPairing = false;
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const onlineLobby = useOnlineRoom();
  const [visible, setVisible] = useState(false);
  const [confirmation, setConfirmation] = useState<"restart" | "exit" | null>(null);
  const router = useRouter();
  const isOnlineMatch =
    onlineLobby.matchState !== null && onlineLobby.matchState.matchMode === "onlineRoom";
  const isRoomMatch = !isOnlineMatch && game.state.matchMode === "localRoom";
  const rtcIsRoomMatch = isRoomMatch && rtc.isActive;
  const canRestart = !isOnlineMatch && (!isRoomMatch || (rtcIsRoomMatch ? rtc.role === "host" : room.role === "host"));
  const isRestartConfirmation = confirmation === "restart";
  const actionCardTactile = isTactile
    ? {
        backgroundColor: appTheme.surfaces.cardSurface,
        borderColor: appTheme.style.cardBorderColor,
        borderWidth: appTheme.style.cardBorderWidth,
        borderBottomWidth: 3,
      }
    : null;
  const actionIconTactile = isTactile ? { backgroundColor: appTheme.surfaces.accentSoft } : null;

  const close = () => {
    setConfirmation(null);
    setVisible(false);
  };
  useWebModalEscape(visible, () => {
    if (confirmation) setConfirmation(null);
    else close();
  });
  const restart = () => {
    close();
    if (isOnlineMatch) {
      // Defensive guard; canRestart is false mid-match for onlineRoom.
      onlineLobby.rematch();
      return;
    }
    if (rtcIsRoomMatch) rtc.startRtcMatch();
    else if (isRoomMatch) room.startRoomMatch();
    else if (game.activeCampaignStageId) game.startCampaignMatch(game.activeCampaignStageId);
    else game.startMatch();
  };
  const exit = () => {
    close();
    if (isOnlineMatch) {
      onlineLobby.leaveRoom();
      game.exitMatch();
      return;
    }
    if (rtcIsRoomMatch) {
      void rtc.leaveRtcRoom().finally(() => game.exitMatch());
      return;
    }
    if (isRoomMatch) {
      void room.leaveRoom().finally(() => game.exitMatch());
      return;
    }
    game.exitMatch();
  };

  const soundEnabled = game.settings.soundEnabled;
  const musicEnabled = game.settings.musicEnabled;
  const musicTrackMeta = getMusicTrackMeta(game.settings.musicTrack);

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="خيارات المباراة"
        hitSlop={8}
        activeOpacity={0.82}
        onPress={() => setVisible(true)}
        style={[
          styles.matchActionsButton,
          isTactile && {
            backgroundColor: appTheme.chrome.hudPillBg,
            borderColor: appTheme.style.cardBorderColor,
            borderWidth: appTheme.style.cardBorderWidth,
            borderBottomWidth: 3,
          },
          isReverseCrossPairing && {
            backgroundColor: "rgba(12, 24, 20, 0.86)",
            borderColor: "rgba(255, 248, 231, 0.42)",
          },
        ]}
      >
        <Text style={[styles.matchActionsButtonText, { color: appTheme.colors.cream }]}>⋮</Text>
      </TouchableOpacity>
      <Modal transparent visible={visible} animationType="fade" onRequestClose={close}>
        <View style={styles.gameMenuModal}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إغلاق خيارات المباراة"
            style={[styles.gameMenuBackdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}
            onPress={() => (confirmation ? setConfirmation(null) : close())}
          />
          {confirmation ? (
            <View
              style={[
                [styles.gameMenuSheet, WEB_MODAL_SHEET_FRAME],
                { backgroundColor: appTheme.chrome.modalSheetBg },
                isTactile && {
                  borderColor: appTheme.style.cardBorderColor,
                  borderWidth: appTheme.style.cardBorderWidth,
                  borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
                },
              ]}
            >
              <View style={[styles.gameMenuHandle, isTactile && { backgroundColor: appTheme.surfaces.divider }]} />
              <Text style={[styles.gameMenuTitle, { color: appTheme.colors.cream }]}>
                {isRestartConfirmation ? "بدء مباراة جديدة؟" : "إنهاء المباراة؟"}
              </Text>
              <Text style={[styles.gameMenuDescription, { color: appTheme.colors.mint }]}>
                {isRestartConfirmation
                  ? isRoomMatch
                    ? "ستبدأ مباراة جديدة لجميع لاعبي الغرفة وستعود النقاط إلى الصفر."
                    : "سيجري توزيع أوراق جديدة وستعود نقاط الفريقين إلى الصفر."
                  : isRoomMatch
                    ? "ستغادر الغرفة المحلية ولن تستطيع متابعة هذه المباراة من هذا الجهاز."
                    : "ستنهي المباراة الحالية وسيُحذف التقدم المحفوظ لهذه المباراة."}
              </Text>
              <View style={styles.confirmationButtons}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="تراجع"
                  activeOpacity={0.82}
                  onPress={() => setConfirmation(null)}
                  style={[styles.confirmationCancel, actionCardTactile]}
                >
                  <Text style={[styles.confirmationCancelText, { color: appTheme.colors.cream }]}>تراجع</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={isRestartConfirmation ? "تأكيد بدء مباراة جديدة" : "تأكيد إنهاء المباراة"}
                  activeOpacity={0.82}
                  onPress={isRestartConfirmation ? restart : exit}
                  style={[
                    styles.confirmationDestructive,
                    isRestartConfirmation && [styles.confirmationRestart, { backgroundColor: appTheme.colors.gold }],
                    isTactile && {
                      borderWidth: appTheme.style.cardBorderWidth,
                      borderBottomWidth: 3,
                      borderColor: appTheme.style.cardBorderColor,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.confirmationDestructiveText,
                      isRestartConfirmation
                        ? [styles.confirmationRestartText, { color: appTheme.colors.night }]
                        : isTactile && { color: appTheme.tokens.primaryText },
                    ]}
                  >
                    {isRestartConfirmation ? "مباراة جديدة" : "إنهاء المباراة"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View
              style={[
                [styles.gameMenuSheet, WEB_MODAL_SHEET_FRAME],
                { backgroundColor: appTheme.chrome.modalSheetBg },
                isTactile && {
                  borderColor: appTheme.style.cardBorderColor,
                  borderWidth: appTheme.style.cardBorderWidth,
                  borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
                },
              ]}
            >
              <View style={[styles.gameMenuHandle, isTactile && { backgroundColor: appTheme.surfaces.divider }]} />
              <Text style={[styles.gameMenuTitle, { color: appTheme.colors.cream }]}>خيارات المباراة</Text>
              <Text style={[styles.gameMenuDescription, { color: appTheme.colors.mint }]}>تحكم سريع في جلستك دون مغادرة الطاولة.</Text>

              <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={soundEnabled ? "كتم أصوات اللعبة" : "تشغيل أصوات اللعبة"}
                  activeOpacity={0.82}
                  onPress={() => game.updateSettings({ soundEnabled: !soundEnabled })}
                  style={[styles.matchAction, styles.matchActionDefault, actionCardTactile]}
                >
                  <View style={[styles.matchActionIcon, styles.matchActionIconGold, actionIconTactile]}>
                    <RoyalSvgIcon name={soundEnabled ? "sound-on" : "sound-off"} size={18} color={appTheme.colors.goldPale} />
                  </View>
                  <View style={styles.matchActionContent}>
                    <Text style={[styles.matchActionTitle, { color: appTheme.colors.cream }]}>أصوات اللعبة</Text>
                    <Text style={[styles.matchActionSubtitle, { color: appTheme.colors.mint }]}>{soundEnabled ? "مفعّلة الآن — اضغط للكتم" : "مكتومة الآن — اضغط للتشغيل"}</Text>
                  </View>
                  <View
                    style={[
                      styles.menuStatusPill,
                      isTactile && { backgroundColor: appTheme.surfaces.cardSurfaceSubtle, borderColor: appTheme.surfaces.divider },
                      soundEnabled && [styles.menuStatusPillOn, isTactile && { backgroundColor: appTheme.chrome.homeCardSolvedBg, borderColor: appTheme.colors.slate }],
                    ]}
                  >
                    <Text
                      style={[
                        styles.menuStatusPillText,
                        { color: appTheme.colors.mint },
                        soundEnabled && [styles.menuStatusPillTextOn, isTactile && { color: appTheme.colors.slate }],
                      ]}
                    >
                      {soundEnabled ? "مفعّل" : "مكتوم"}
                    </Text>
                  </View>
                </TouchableOpacity>

                {showMusicControls && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={musicEnabled ? "كتم موسيقى الخلفية" : "تشغيل موسيقى الخلفية"}
                  activeOpacity={0.82}
                  onPress={() => game.updateSettings({ musicEnabled: !musicEnabled })}
                  style={[styles.matchAction, styles.matchActionDefault, actionCardTactile]}
                >
                  <View style={[styles.matchActionIcon, styles.matchActionIconGold, actionIconTactile]}>
                    <RoyalSvgIcon name={musicEnabled ? "music-on" : "music-off"} size={18} color={appTheme.colors.goldPale} />
                  </View>
                  <View style={styles.matchActionContent}>
                    <Text style={[styles.matchActionTitle, { color: appTheme.colors.cream }]}>موسيقى الخلفية</Text>
                    <Text style={[styles.matchActionSubtitle, { color: appTheme.colors.mint }]}>
                      {musicEnabled
                        ? `${musicTrackMeta.title} · ${game.settings.musicVolume}%`
                        : "مكتومة الآن — اضغط للتشغيل"}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.menuStatusPill,
                      isTactile && { backgroundColor: appTheme.surfaces.cardSurfaceSubtle, borderColor: appTheme.surfaces.divider },
                      musicEnabled && [styles.menuStatusPillOn, isTactile && { backgroundColor: appTheme.chrome.homeCardSolvedBg, borderColor: appTheme.colors.slate }],
                    ]}
                  >
                    <Text
                      style={[
                        styles.menuStatusPillText,
                        { color: appTheme.colors.mint },
                        musicEnabled && [styles.menuStatusPillTextOn, isTactile && { color: appTheme.colors.slate }],
                      ]}
                    >
                      {musicEnabled ? "مفعّلة" : "مكتومة"}
                    </Text>
                  </View>
                </TouchableOpacity>
                )}

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="الإعدادات"
                  activeOpacity={0.82}
                  onPress={() => {
                    close();
                    router.push("/settings");
                  }}
                  style={[styles.matchAction, styles.matchActionDefault, actionCardTactile]}
                >
                  <View style={[styles.matchActionIcon, styles.matchActionIconGold, actionIconTactile]}>
                    <RoyalSvgIcon name="settings" size={18} color={appTheme.colors.goldPale} />
                  </View>
                  <View style={styles.matchActionContent}>
                    <Text style={[styles.matchActionTitle, { color: appTheme.colors.cream }]}>الإعدادات</Text>
                    <Text style={[styles.matchActionSubtitle, { color: appTheme.colors.mint }]}>أحجام الرموز والمظهر والطاولة</Text>
                  </View>
                  <Text style={[styles.matchActionChevron, isTactile && { color: appTheme.colors.mint }]}>‹</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="قواعد اللعبة"
                  activeOpacity={0.82}
                  onPress={() => {
                    close();
                    router.push("/rules");
                  }}
                  style={[styles.matchAction, styles.matchActionDefault, actionCardTactile]}
                >
                  <View style={[styles.matchActionIcon, styles.matchActionIconGold, actionIconTactile]}>
                    <RoyalSvgIcon name="scroll" size={18} color={appTheme.colors.goldPale} />
                  </View>
                  <View style={styles.matchActionContent}>
                    <Text style={[styles.matchActionTitle, { color: appTheme.colors.cream }]}>قواعد اللعبة</Text>
                    <Text style={[styles.matchActionSubtitle, { color: appTheme.colors.mint }]}>دليل سريع لقوة الأوراق والطرنيب والنقاط</Text>
                  </View>
                  <Text style={[styles.matchActionChevron, isTactile && { color: appTheme.colors.mint }]}>‹</Text>
                </TouchableOpacity>

                {isSuperAdmin && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="فتح لوحة التحكم"
                    activeOpacity={0.82}
                    onPress={() => {
                      close();
                      openAdminRoute(router);
                    }}
                    style={[styles.matchAction, styles.matchActionDefault, actionCardTactile]}
                  >
                    <View style={[styles.matchActionIcon, styles.matchActionIconGold, actionIconTactile]}>
                      <RoyalSvgIcon name="shield" size={18} color={appTheme.colors.goldPale} />
                    </View>
                    <View style={styles.matchActionContent}>
                      <Text style={[styles.matchActionTitle, { color: appTheme.colors.cream }]}>لوحة التحكم</Text>
                      <Text style={[styles.matchActionSubtitle, { color: appTheme.colors.mint }]}>إدارة اللعبة والإعدادات والمستخدمين</Text>
                    </View>
                    <Text style={[styles.matchActionChevron, isTactile && { color: appTheme.colors.mint }]}>‹</Text>
                  </TouchableOpacity>
                )}

                <View style={[styles.gameMenuDivider, isTactile && { backgroundColor: appTheme.surfaces.divider }]} />

                {canRestart ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="مباراة جديدة"
                    activeOpacity={0.82}
                    onPress={() => setConfirmation("restart")}
                    style={[
                      styles.matchAction,
                      styles.matchActionRestart,
                      isTactile && {
                        backgroundColor: appTheme.style.dailyPuzzleBg,
                        borderColor: appTheme.colors.gold,
                        borderWidth: appTheme.style.cardBorderWidth,
                        borderBottomWidth: 3,
                      },
                    ]}
                  >
                    <View style={[styles.matchActionIcon, styles.matchActionIconRestart, actionIconTactile]}>
                      <Text style={[styles.matchActionIconText, { color: appTheme.colors.goldPale }]}>↻</Text>
                    </View>
                    <View style={styles.matchActionContent}>
                      <Text style={[styles.matchActionTitle, { color: appTheme.colors.cream }]}>مباراة جديدة</Text>
                      <Text style={[styles.matchActionSubtitle, { color: appTheme.colors.mint }]}>توزيع جديد وتصفير النقاط</Text>
                    </View>
                    <Text style={[styles.matchActionChevron, isTactile && { color: appTheme.colors.mint }]}>‹</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={[styles.matchAction, styles.matchActionDisabled, actionCardTactile]}>
                    <View style={[styles.matchActionIcon, isTactile && { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]}>
                      <Text style={[styles.matchActionIconText, { color: appTheme.colors.goldPale }]}>↻</Text>
                    </View>
                    <View style={styles.matchActionContent}>
                      <Text style={[styles.matchActionTitle, { color: appTheme.colors.cream }]}>مباراة جديدة</Text>
                      <Text style={[styles.matchActionSubtitle, { color: appTheme.colors.mint }]}>متاح للمضيف فقط</Text>
                    </View>
                  </View>
                )}

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="إنهاء المباراة والعودة للرئيسية"
                  activeOpacity={0.82}
                  onPress={() => setConfirmation("exit")}
                  style={[
                    styles.matchAction,
                    styles.matchActionExit,
                    isTactile && {
                      backgroundColor: appTheme.tokens.dangerSoft,
                      borderColor: appTheme.tokens.danger,
                      borderWidth: appTheme.style.cardBorderWidth,
                      borderBottomWidth: 2.5,
                    },
                  ]}
                >
                  <View style={[styles.matchActionIcon, styles.matchActionIconExit, isTactile && { backgroundColor: appTheme.tokens.dangerSoft }]}>
                    <Text style={[styles.matchActionIconText, styles.matchActionIconTextExit, isTactile && { color: appTheme.colors.danger }]}>⌂</Text>
                  </View>
                  <View style={styles.matchActionContent}>
                    <Text style={[styles.matchActionTitle, styles.matchActionTitleExit, isTactile && { color: appTheme.colors.danger }]}>إنهاء المباراة</Text>
                    <Text style={[styles.matchActionSubtitle, { color: appTheme.colors.mint }]}>العودة إلى الشاشة الرئيسية</Text>
                  </View>
                  <Text style={[styles.matchActionChevron, styles.matchActionTitleExit, isTactile && { color: appTheme.colors.danger }]}>‹</Text>
                </TouchableOpacity>

                <TouchableOpacity activeOpacity={0.82} onPress={close} style={[styles.gameMenuCancel, actionCardTactile]}>
                  <Text style={[styles.gameMenuCancelText, { color: appTheme.colors.cream }]}>متابعة اللعب</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        </View>
      </Modal>
    </>
  );
}

function MatchLogButton({ compact = false, pillLabel }: { compact?: boolean; pillLabel?: string }) {
  const appTheme = useAppTheme();
  const { state: gameState } = useGame();
  const onlineLobby = useOnlineRoom();
  const state =
    onlineLobby.matchState !== null && onlineLobby.matchState.matchMode === "onlineRoom"
      ? onlineLobby.matchState
      : gameState;
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isReverseCrossPairing = false;
  const [visible, setVisible] = useState(false);
  useWebModalEscape(visible, () => setVisible(false));
  const legacyBids = state.bidding.bids.map((entry) => ({ ...entry, playerName: state.players.find((player) => player.id === entry.playerId)?.name ?? `اللاعب ${entry.playerId + 1}` }));
  const bids = state.matchLog?.bids ?? legacyBids;
  const tricks = state.matchLog?.tricks ?? [];
  const isSeatFemale = (seatId: number) => isFemalePlayer(state.players.find((player) => player.id === seatId));
  const isPill = !compact && Boolean(pillLabel);

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="عرض سجل الجولة الحالية"
        activeOpacity={0.82}
        hitSlop={TOUCH_SLOP}
        onPress={() => setVisible(true)}
        style={[
          styles.matchLogButton,
          compact && styles.matchLogButtonCompact,
          isPill && styles.matchLogButtonPill,
          isTactile && {
            backgroundColor: appTheme.chrome.hudPillBg,
            borderColor: appTheme.style.cardBorderColor,
            borderWidth: appTheme.style.cardBorderWidth,
            borderBottomWidth: 3,
          },
          isReverseCrossPairing && compact && {
            backgroundColor: "rgba(12, 24, 20, 0.86)",
            borderColor: "rgba(255, 248, 231, 0.42)",
          },
        ]}
      >
        {isPill ? (
          <>
            <RoyalSvgIcon name="scroll" size={14} color={isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale} />
            <Text style={[styles.matchLogButtonPillText, { color: appTheme.colors.cream }]}>{pillLabel}</Text>
          </>
        ) : (
          <Text style={[styles.matchLogButtonText, compact && styles.matchLogButtonTextCompact, { color: appTheme.colors.cream }]}>
            {compact ? "☷" : "سجل المزايدات واللطوش"}
          </Text>
        )}
      </TouchableOpacity>
      <Modal transparent visible={visible} animationType={WEB_SAFE_MODAL_ANIMATION} onRequestClose={() => setVisible(false)}>
        <View style={styles.gameMenuModal}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إغلاق سجل الجولة الحالية"
            style={[styles.gameMenuBackdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}
            onPress={() => setVisible(false)}
          />
          <View
            style={[
              styles.logSheet,
              WEB_MODAL_SHEET_FRAME,
              {
                backgroundColor: appTheme.chrome.modalSheetBg,
                borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
                borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1.5,
                borderBottomWidth: isTactile ? appTheme.style.cardBottomLedgeWidth : 1.5,
              },
            ]}
          >
            <View style={[styles.gameMenuHandle, { backgroundColor: appTheme.surfaces.divider }]} />
            <View style={styles.logSheetHeader}>
              <View>
                <Text style={[styles.logSheetTitle, { color: appTheme.colors.cream }]}>سجل الجولة الحالية</Text>
                <Text style={[styles.logSheetSubtitle, { color: appTheme.colors.mint }]}>الجولة {state.round} · المزايدات واللطوش المحسومة</Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="إغلاق"
                activeOpacity={0.82}
                hitSlop={TOUCH_SLOP}
                onPress={() => setVisible(false)}
                style={[
                  styles.logCloseButton,
                  {
                    backgroundColor: appTheme.surfaces.cardSurface,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
                    borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1,
                    borderBottomWidth: isTactile ? 3 : 1,
                  },
                ]}
              >
                <Text style={[styles.logCloseButtonText, { color: appTheme.colors.cream }]}>×</Text>
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.logContent}>
              <Text style={[styles.logSectionTitle, { color: appTheme.colors.goldPale }]}>المزايدات</Text>
              {bids.length === 0 ? (
                <Text style={[styles.logEmpty, { color: appTheme.colors.mint }]}>لم تُسجّل مزايدات بعد.</Text>
              ) : (
                bids.map((entry, index) => {
                  const female = isSeatFemale(entry.playerId);
                  return (
                    <View
                      key={`${entry.playerId}-${index}`}
                      style={[
                        styles.logBidRow,
                        {
                          backgroundColor: appTheme.surfaces.cardSurface,
                          borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
                          borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1,
                          borderBottomWidth: isTactile ? 2 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.logPlayer, { color: appTheme.colors.cream }]}>{entry.playerName}</Text>
                      <Text
                        style={[
                          styles.logBidValue,
                          { color: entry.bid === null ? appTheme.colors.mint : appTheme.colors.goldPale },
                        ]}
                      >
                        {entry.bid === null ? (female ? "مرّرت" : "مرّر") : `${female ? "طلبت" : "طلب"} ${entry.bid}`}
                      </Text>
                    </View>
                  );
                })
              )}
              <Text style={[styles.logSectionTitle, styles.logTricksTitle, { color: appTheme.colors.goldPale }]}>اللطوش</Text>
              {tricks.length === 0 ? (
                <Text style={[styles.logEmpty, { color: appTheme.colors.mint }]}>ستظهر اللطوش المكتملة بعد حسم كل لطش.</Text>
              ) : (
                [...tricks].reverse().map((entry) => {
                  const winnerFemale = isSeatFemale(entry.winnerId);
                  return (
                    <View
                      key={entry.trickNumber}
                      style={[
                        styles.logTrickCard,
                        {
                          backgroundColor: appTheme.surfaces.cardSurface,
                          borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
                          borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1,
                          borderBottomWidth: isTactile ? 3 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.logTrickWinner, { color: appTheme.colors.cream }]}>
                        اللطش {entry.trickNumber} · {winnerFemale ? "فازت" : "فاز"} {entry.winnerName}
                      </Text>
                      <Text style={[styles.logTrickPlays, { color: appTheme.colors.mintPale }]}>
                        {entry.plays.map((play) => `${play.playerName}: ${cardLabel(play.card)}`).join(" · ")}
                      </Text>
                    </View>
                  );
                })
              )}
            </ScrollView>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="العودة للمباراة"
              activeOpacity={0.82}
              onPress={() => setVisible(false)}
              style={[
                styles.logDoneButton,
                { backgroundColor: appTheme.colors.gold },
                isTactile && {
                  borderColor: appTheme.style.cardBorderColor,
                  borderWidth: appTheme.style.cardBorderWidth,
                  borderBottomWidth: 3,
                  borderBottomColor: appTheme.colors.goldDeep,
                },
              ]}
            >
              <Text style={[styles.logDoneButtonText, { color: appTheme.colors.night }]}>العودة للمباراة</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

function Bidding() {
  const game = useGame();
  const appTheme = useAppTheme();
  const effectiveThemePack = useEffectiveThemePackId();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const onlineLobby = useOnlineRoom();
  const remoteGameConfig = useRemoteGameConfig();
  const isOnlineMatch =
    onlineLobby.matchState !== null && onlineLobby.matchState.matchMode === "onlineRoom";
  const state = isOnlineMatch ? onlineLobby.matchState! : game.state;
  const activeThemePack = getThemePack(
    effectiveThemePack,
    remoteGameConfig.config.progression.cosmeticCustomization.themePackOverrides,
  );
  const activeCardBack = effectiveCardBack(activeThemePack, game.settings.cardBackOverride);
  // يد اللاعب ثابتة المرجع طوال المزايدة (submitBid لا يمس الأوراق)،
  // فالقوة المحسوبة والمخطط يُعاد استخدامهما عبر كل re-render بدل إعادة الحساب.
  const biddingHand = state.players[0].hand;
  const strengths = useMemo(() => getHandStrengths(biddingHand), [biddingHand]);
  const headerAction = useMemo(
    () => (
      <View style={styles.headerActionRow}>
        <MatchLogButton compact />
        <MatchActions />
      </View>
    ),
    [],
  );
  const strengthInfo = useMemo(() => <StrengthInfoButton />, []);
  const onlineSendBid = onlineLobby.sendBid;
  const handleBid = useCallback(
    (bid: number | null) => {
      if (isOnlineMatch) onlineSendBid(bid);
      else if (state.matchMode === "localRoom" && rtc.isActive) rtc.requestBid(bid);
      else if (state.matchMode === "localRoom") room.requestBid(bid);
      else game.submitHumanBid(bid);
    },
    [game, isOnlineMatch, onlineSendBid, room, rtc, state.matchMode],
  );
  return (
    <Suspense fallback={<View style={[styles.safe, { backgroundColor: appTheme.colors.ink }]} />}>
      <BiddingTableStage
        phase="bidding"
        state={state}
        themePack={effectiveThemePack}
        cardFaceColor={game.settings.cardFaceColor}
        cardFaceStyle={game.settings.cardFaceStyle}
        fourColorDeck={game.settings.fourColorDeck}
        cardBackOverride={game.settings.cardBackOverride}
        cardBackPattern={activeCardBack}
        cardFanCurve={game.settings.cardFanCurve}
        cardPipSize={game.settings.cardPipSize}
        cardEmblemSize={game.settings.cardEmblemSize}
        animationSpeed={game.settings.animationSpeed}
        showStrengthIndicator={game.settings.showStrengthIndicator}
        strengths={strengths}
        headerAction={headerAction}
        strengthInfoButton={strengthInfo}
        handTitle="أوراقك لهذه الجولة"
        showHand
        onBid={handleBid}
      />
    </Suspense>
  );
}

function TrumpSelection() {
  const game = useGame();
  const appTheme = useAppTheme();
  const effectiveThemePack = useEffectiveThemePackId();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const onlineLobby = useOnlineRoom();
  const remoteGameConfig = useRemoteGameConfig();
  const isOnlineMatch =
    onlineLobby.matchState !== null && onlineLobby.matchState.matchMode === "onlineRoom";
  const state = isOnlineMatch ? onlineLobby.matchState! : game.state;
  const activeThemePack = getThemePack(
    effectiveThemePack,
    remoteGameConfig.config.progression.cosmeticCustomization.themePackOverrides,
  );
  const activeCardBack = effectiveCardBack(activeThemePack, game.settings.cardBackOverride);
  const humanIsBidder = state.bidding.highestBidder === 0;
  const trumpHand = state.players[0].hand;
  const strengths = useMemo(() => getHandStrengths(trumpHand), [trumpHand]);
  // اختيار الخصم المعلن (يظهر مظللًا نحو ثانية قبل إرساله وانتقال الطور).
  const revealedSuit = isOnlineMatch ? null : (game.pendingTrump?.suit ?? null);
  const revealedIsSun = !isOnlineMatch && game.pendingTrump !== null && game.pendingTrump.suit === null;
  const revealerPlayer = !isOnlineMatch && game.pendingTrump ? state.players[game.pendingTrump.playerId] : null;
  const revealerName = revealerPlayer?.name ?? null;
  const revealerIsFemale = revealerPlayer?.gender === "female" || isFemalePlayer(revealerPlayer);
  // صاحب الطلب: الشريك هو مقعد 2 (نفس فريق المقعد 0)، وغيره خصم.
  const bidderSeat = state.bidding.highestBidder;
  const bidderIsPartner = bidderSeat !== null && bidderSeat !== 0 && bidderSeat % 2 === 0;
  const bidderPlayer = bidderSeat !== null ? state.players[bidderSeat] : null;
  const bidderName = bidderPlayer?.name ?? "";
  const bidderIsFemale = bidderPlayer?.gender === "female" || isFemalePlayer(bidderPlayer);
  const headerAction = useMemo(
    () => (
      <View style={styles.headerActionRow}>
        <MatchLogButton compact />
        <MatchActions />
      </View>
    ),
    [],
  );
  const strengthInfo = useMemo(() => <StrengthInfoButton />, []);
  const onlineChooseTrump = onlineLobby.chooseTrump;
  const handleSelectTrump = useCallback(
    (suit: Suit | null) => {
      if (isOnlineMatch) onlineChooseTrump(suit);
      else if (state.matchMode === "localRoom" && rtc.isActive) rtc.requestTrump(suit);
      else if (state.matchMode === "localRoom") room.requestTrump(suit);
      else game.selectHumanTrump(suit);
    },
    [game, isOnlineMatch, onlineChooseTrump, room, rtc, state.matchMode],
  );
  return (
    <Suspense fallback={<View style={[styles.safe, { backgroundColor: appTheme.colors.ink }]} />}>
      <BiddingTableStage
        phase="trump"
        state={state}
        themePack={effectiveThemePack}
        cardFaceColor={game.settings.cardFaceColor}
        cardFaceStyle={game.settings.cardFaceStyle}
        fourColorDeck={game.settings.fourColorDeck}
        cardBackOverride={game.settings.cardBackOverride}
        cardBackPattern={activeCardBack}
        cardFanCurve={game.settings.cardFanCurve}
        cardPipSize={game.settings.cardPipSize}
        cardEmblemSize={game.settings.cardEmblemSize}
        animationSpeed={game.settings.animationSpeed}
        showStrengthIndicator={game.settings.showStrengthIndicator}
        strengths={strengths}
        headerAction={headerAction}
        strengthInfoButton={strengthInfo}
        handTitle="أوراقك"
        showHand={humanIsBidder}
        onSelectTrump={handleSelectTrump}
        revealedSuit={revealedSuit}
        revealedIsSun={revealedIsSun}
        revealerName={revealerName}
        revealerIsFemale={revealerIsFemale}
        trumpTitle={humanIsBidder ? "اختر الطرنيب" : bidderIsPartner ? "يختار شريكك الطرنيب" : "يختار الخصم الطرنيب"}
        trumpSubtitle={humanIsBidder ? "حدد النوع الذي يمنح فريقك أفضل فرصة للفوز باللطوش." : `${bidderName} ${bidderIsFemale ? "تراجع أوراقها…" : "يراجع أوراقه…"}`}
        bidKickerStyle={styles.trumpBidKicker}
      />
    </Suspense>
  );
}

function RoundResult({ onOpenCampaign, onAppendChatEntry }: { onOpenCampaign: () => void; onAppendChatEntry?: (entry: ChatDrawerEntry, countsAsUnread: boolean) => void }) {
  const game = useGame();
  const appTheme = useAppTheme();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const onlineLobby = useOnlineRoom();
  const { celebration } = useProgression();
  const { lastGrant, daily, xpEvent } = useProgression();
  const isOnlineMatch =
    onlineLobby.matchState !== null && onlineLobby.matchState.matchMode === "onlineRoom";
  const state = isOnlineMatch ? onlineLobby.matchState! : game.state;
  const summary = state.roundSummary!;
  const activeStage = !isOnlineMatch && game.activeCampaignStageId ? getCampaignStage(game.activeCampaignStageId) : null;
  const nextStage = activeStage ? getNextCampaignStage(activeStage.id) : null;
  const campaignOutcome = activeStage && game.lastCampaignOutcome?.stageId === activeStage.id
    ? game.lastCampaignOutcome
    : null;
  const matchWinner = state.scores[0] >= state.targetScore ? "فريقك" : state.scores[1] >= state.targetScore ? "الفريق المنافس" : null;
  const isSunRoundResult = Boolean(summary.isSun ?? state.bidding.isSun);
  const outcome = determineRoundOutcome({
    bidderTeam: summary.bidderTeam,
    madeContract: summary.madeContract,
    bid: summary.bid,
    roundTricks: summary.roundTricks,
    scoreChange: summary.scoreChange,
    matchWinner,
    kaboot: summary.kaboot,
    kabootBonus: summary.kabootBonus,
    isSun: isSunRoundResult,
  });
  const [exitConfirmationVisible, setExitConfirmationVisible] = useState(false);
  const [restartConfirmationVisible, setRestartConfirmationVisible] = useState(false);
  const [coachSheetVisible, setCoachSheetVisible] = useState(false);
  const [coachInitialTab, setCoachInitialTab] = useState<"coach" | "turningPoint">("coach");
  const hasTacticalCoachData = state.matchLog.tricks.length > 0 && (state.bidding.trumpSuit !== null || isSunRoundResult);
  const isRoomMatch = !isOnlineMatch && state.matchMode === "localRoom";
  const rtcIsRoomMatch = isRoomMatch && rtc.isActive;
  const isOnlineHost =
    isOnlineMatch &&
    onlineLobby.mySeat !== null &&
    onlineLobby.activeRoom?.hostSeat === onlineLobby.mySeat;
  const canRestart = isOnlineMatch
    ? isOnlineHost
    : !isRoomMatch || (rtcIsRoomMatch ? rtc.role === "host" : room.role === "host");
  const insets = useSafeAreaInsets();
  const bidderSeat = state.bidding.highestBidder;
  const bidderPlayer = bidderSeat !== null ? state.players.find((player) => player.id === bidderSeat) : null;
  const bidderName = bidderPlayer?.name ?? (summary.bidderTeam === 0 ? "فريقك" : "الخصم");
  const contractLead = bidderName === "أنت" ? "طلبت" : `${bidderName} ${bidderPlayer?.gender === "female" || isFemalePlayer(bidderPlayer) ? "طلبت" : "طلب"}`;
  const trumpSuit = state.bidding.trumpSuit;
  const trumpDisplay = isSunRoundResult ? " ☀ صن" : trumpSuit ? ` ${suitSymbol(trumpSuit)}` : "";
  const trumpSpoken = isSunRoundResult ? " صن بلا طرنيب" : trumpSuit ? ` ${suitName(trumpSuit)}` : "";
  const motion = motionScaleOf(game.settings.animationSpeed);
  const isMatchVictory = matchWinner === "فريقك";
  const outcomeArtKey = resolveRoundOutcomeArtKey({
    bidderTeam: summary.bidderTeam,
    madeContract: summary.madeContract,
    matchWinner,
  });
  const outcomeArt = getRoundOutcomeArtAsset(outcomeArtKey);
  const ourTeamKaboot = Boolean(
    summary.kaboot && (
      (summary.bidderTeam === 0 && summary.madeContract)
      || (summary.bidderTeam === 1 && !summary.madeContract)
    ),
  );
  const showVictoryParticles =
    isMatchVictory ||
    (summary.bid === 13 && summary.madeContract && summary.bidderTeam === 0) ||
    ourTeamKaboot;
  const completedChallengeThisGrant = lastGrant
    ? daily.find((item) => lastGrant.completedChallengeIds.includes(item.id)) ?? null
    : null;
  const closestChallenge = useMemo(() => {
    if (completedChallengeThisGrant) return completedChallengeThisGrant;
    const active = daily.filter((item) => !item.completed && item.def.target > 0);
    if (active.length === 0) return null;
    return active.sort((a, b) => b.progress / b.def.target - a.progress / a.def.target)[0];
  }, [completedChallengeThisGrant, daily]);
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isRedTrump = trumpSuit === "hearts" || trumpSuit === "diamonds";
  const isMatchEnd = matchWinner !== null;
  const backdropMood = resolveResultBackdropMood({
    isWin: outcome.isWin,
    isMatchEnd,
  });
  const reduceMotion = game.settings.reduceMotion;
  const resultAnimKey = `${state.matchId}-${state.round}-${state.scores[0]}-${state.scores[1]}`;
  const badgeScale = useSharedValue(0.76);
  const badgeOpacity = useSharedValue(0);
  const heroScale = useSharedValue(0.82);
  const heroShakeX = useSharedValue(0);
  const cardOpacity = useSharedValue(0);
  const cardTranslateY = useSharedValue(12);
  const cardSheenProgress = useSharedValue(0);

  // فقاعة نهاية الجولة/المباراة: مرة واحدة لكل جولة (مفتاح matchId-round).
  // تعيش هنا لا في GameTable — GameTable يُفكّ عند الانتقال إلى طور
  // roundResult فلا يعمل تأثيره أبداً (انظر lib/tarneeb/chat/round-bubble.ts).
  const lastRoundBubbleKey = useRef<string | null>(null);
  useEffect(() => {
    if (state.matchMode === "onlineRoom") return;
    const roundKey = `${state.matchId}-${state.round}`;
    if (roundKey === lastRoundBubbleKey.current) return;
    lastRoundBubbleKey.current = roundKey;
    let cancelled = false;
    void loadMatchStageBundle()
      .then(({ emitRoundMomentBubble }) => {
        if (cancelled) return;
        const bubble = emitRoundMomentBubble({
          state,
          chatMuted: game.settings.chatMuted,
          campaignStageId: game.activeCampaignStageId,
        });
        if (!bubble) return;
        const speakerPlayer = state.players[bubble.speaker];
        const speakerName = speakerPlayer?.name ?? `اللاعب ${bubble.speaker + 1}`;
        recordTranscriptBubble({
          matchId: state.matchId,
          round: state.round,
          speakerSeat: bubble.speaker,
          speakerName,
          speakerHuman: speakerPlayer?.isHuman === true,
          targetName: bubble.target === null ? null : (state.players[bubble.target]?.name ?? null),
          text: bubble.text,
          category: bubble.category,
          intent: bubble.intent,
          importance: bubble.importance,
        });
        const speakerRole = bubble.speaker === 0 ? "self" : bubble.speaker === 2 ? "partner" : "opponent";
        onAppendChatEntry?.(
          {
            id: `round-${state.matchId}-${state.round}-${bubble.speaker}`,
            speakerSeat: bubble.speaker,
            speakerName,
            speakerRole,
            text: bubble.text,
            emoji: bubble.emoji,
            round: state.round,
            timestamp: Date.now(),
          },
          speakerRole !== "self",
        );
      })
      .catch(() => {
        // safe fallback
      });
    return () => {
      cancelled = true;
    };
  }, [state, game.settings.chatMuted, game.activeCampaignStageId, onAppendChatEntry]);

  useEffect(() => {
    if (reduceMotion) {
      badgeOpacity.value = 1;
      badgeScale.value = 1;
      heroScale.value = 1;
      heroShakeX.value = 0;
      cardOpacity.value = 1;
      cardTranslateY.value = 0;
      cardSheenProgress.value = 1;
      return;
    }
    badgeScale.value = 0.76;
    badgeOpacity.value = 0;
    heroScale.value = 0.82;
    heroShakeX.value = 0;
    cardOpacity.value = 0;
    cardTranslateY.value = 12;
    cardSheenProgress.value = 0;
    badgeOpacity.value = withTiming(1, { duration: 160 * motion, easing: Easing.out(Easing.cubic) });
    badgeScale.value = withSequence(
      withTiming(isMatchVictory ? 1.12 : 1.06, { duration: 220 * motion, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 170 * motion, easing: Easing.inOut(Easing.cubic) }),
    );
    heroScale.value = withSequence(
      withTiming(isMatchEnd && outcome.isWin ? 1.12 : 1.06, { duration: 240 * motion, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 180 * motion, easing: Easing.inOut(Easing.cubic) }),
    );
    if (!outcome.isWin) {
      heroShakeX.value = withDelay(
        180 * motion,
        withSequence(
          withTiming(-5, { duration: 55 * motion, easing: Easing.out(Easing.cubic) }),
          withTiming(4, { duration: 55 * motion, easing: Easing.out(Easing.cubic) }),
          withTiming(-2, { duration: 50 * motion, easing: Easing.out(Easing.cubic) }),
          withTiming(0, { duration: 55 * motion, easing: Easing.out(Easing.cubic) }),
        ),
      );
    }
    cardOpacity.value = withDelay(70 * motion, withTiming(1, { duration: 220 * motion, easing: Easing.out(Easing.cubic) }));
    cardTranslateY.value = withDelay(70 * motion, withTiming(0, { duration: 240 * motion, easing: Easing.out(Easing.cubic) }));
    if (outcome.isWin) {
      cardSheenProgress.value = withDelay(
        340 * motion,
        withTiming(1, { duration: 680 * motion, easing: Easing.inOut(Easing.cubic) }),
      );
    }
  }, [badgeOpacity, badgeScale, cardOpacity, cardSheenProgress, cardTranslateY, heroScale, heroShakeX, isMatchEnd, isMatchVictory, motion, outcome.isWin, reduceMotion, resultAnimKey]);

  const badgeAnimStyle = useAnimatedStyle(() => ({
    opacity: badgeOpacity.value,
    transform: [{ scale: badgeScale.value }],
  }));
  const heroAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: heroShakeX.value }, { scale: heroScale.value }],
  }));
  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ translateY: cardTranslateY.value }],
  }));
  const cardSheenStyle = useAnimatedStyle(() => ({
    opacity: cardSheenProgress.value <= 0 || cardSheenProgress.value >= 1 ? 0 : 0.75,
    transform: [
      { translateX: -140 + cardSheenProgress.value * 560 },
      { skewX: "-18deg" },
    ],
  }));

  const restart = () => {
    setRestartConfirmationVisible(false);
    if (isOnlineMatch) {
      onlineLobby.rematch();
      return;
    }
    if (rtcIsRoomMatch) rtc.startRtcMatch();
    else if (isRoomMatch) room.startRoomMatch();
    else if (activeStage) game.startCampaignMatch(activeStage.id);
    else game.startMatch();
  };
  useWebModalEscape(restartConfirmationVisible, () => setRestartConfirmationVisible(false));
  useWebModalEscape(exitConfirmationVisible, () => setExitConfirmationVisible(false));
  const handleNewMatchPress = () => {
    if (matchWinner) restart();
    else setRestartConfirmationVisible(true);
  };
  const exit = () => {
    setExitConfirmationVisible(false);
    if (isOnlineMatch) {
      onlineLobby.leaveRoom();
      game.exitMatch();
      return;
    }
    if (rtcIsRoomMatch) {
      void rtc.leaveRtcRoom().finally(() => game.exitMatch());
      return;
    }
    if (isRoomMatch) {
      void room.leaveRoom().finally(() => game.exitMatch());
      return;
    }
    game.exitMatch();
  };
  return (
    <View style={{ flex: 1, backgroundColor: appTheme.colors.ink }}>
      <Suspense fallback={null}>
        <ResultAtmosphere
          mood={backdropMood}
          isWin={outcome.isWin}
          isMatchEnd={isMatchEnd}
          animationSpeed={game.settings.animationSpeed}
          reduceMotion={reduceMotion}
          triggerKey={resultAnimKey}
        />
      </Suspense>
      <SafeAreaView edges={TAB_SCREEN_SAFE_EDGES} style={styles.safe}>
        <ScrollView
          style={styles.formScroll}
          contentContainerStyle={[styles.resultContent, { paddingBottom: getTabScreenBottomPadding(insets.bottom, 24) }]}
        >
        {activeStage && (
          <View style={styles.campaignStagePill}>
            <RoyalBadgeArt
              source={getHubIconAsset(activeStage.boss ? "crown" : "campaign")}
              size={17}
            />
            <Text style={[styles.campaignStagePillText, { color: appTheme.colors.goldPale }]}>
              رحلة المجلس · المرحلة {activeStage.index}: {activeStage.title}
            </Text>
          </View>
        )}

        <View style={styles.resultHeaderBar}>
          <View
            style={[
              styles.roundNumberPill,
              isTactile && {
                backgroundColor: appTheme.surfaces.cardSurface,
                borderColor: appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
              },
            ]}
          >
            <Text style={[styles.roundNumberPillText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.gold }]}>
              الجولة {state.round}
            </Text>
          </View>
          <MatchLogButton pillLabel="السجل" />
        </View>

        <Animated.View style={[styles.resultHeroStage, isMatchEnd && styles.resultHeroStageMatch, heroAnimStyle]}>
          {outcome.isWin && (
            <View
              pointerEvents="none"
              style={[styles.resultHeroSparkle, styles.resultHeroSparkleLeft]}
              importantForAccessibility="no"
              accessibilityElementsHidden
            >
              <RoyalSvgIcon name="sparkle" size={isMatchEnd ? 20 : 16} color={appTheme.colors.goldBright} />
            </View>
          )}
          <View
            style={[
              styles.resultHeroAura,
              isMatchEnd && styles.resultHeroAuraMatch,
              outcome.isWin
                ? [
                    styles.resultHeroAuraWin,
                    isTactile && {
                      backgroundColor: appTheme.style.dailyPuzzleBg,
                      borderColor: appTheme.tokens.secondary,
                    },
                  ]
                : [
                    styles.resultHeroAuraLose,
                    isTactile && {
                      backgroundColor: appTheme.tokens.dangerSoft,
                      borderColor: appTheme.tokens.danger,
                    },
                  ],
            ]}
          >
            {isMatchVictory && VICTORY_CREST_ASSET ? (
              <Image
                source={VICTORY_CREST_ASSET}
                resizeMode="contain"
                style={[styles.victoryCrest, isMatchEnd && styles.victoryCrestMatch]}
                accessible={false}
                importantForAccessibility="no"
                accessibilityElementsHidden
              />
            ) : outcomeArt ? (
              <RoyalBadgeArt
                source={outcomeArt}
                size={isMatchEnd ? 102 : 76}
                style={[styles.victoryCrest, isMatchEnd && styles.victoryCrestMatch]}
              />
            ) : null}
          </View>
          {outcome.isWin && (
            <View
              pointerEvents="none"
              style={[styles.resultHeroSparkle, styles.resultHeroSparkleRight]}
              importantForAccessibility="no"
              accessibilityElementsHidden
            >
              <RoyalSvgIcon name="sparkle" size={isMatchEnd ? 20 : 16} color={appTheme.colors.goldBright} />
            </View>
          )}
        </Animated.View>

        <View style={styles.resultTopRow}>
          <Animated.View
            style={[
              styles.resultBadge,
              outcome.isWin
                ? [
                    styles.resultBadgeWin,
                    { borderColor: isTactile ? appTheme.tokens.secondary : appTheme.colors.gold },
                    isTactile && { backgroundColor: appTheme.style.dailyPuzzleBg },
                  ]
                : [
                    styles.resultBadgeLose,
                    isTactile && { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.danger },
                  ],
              badgeAnimStyle,
            ]}
          >
            {isMatchVictory && (
              <View style={styles.resultBadgeFlare} importantForAccessibility="no" accessibilityElementsHidden>
                <RoyalSvgIcon name="sparkle" size={13} color={appTheme.colors.goldBright} />
              </View>
            )}
            {!isMatchVictory && (
              <RoyalSvgIcon
                name={outcome.iconName}
                size={14}
                color={
                  outcome.isWin
                    ? isTactile
                      ? appTheme.colors.goldDeep
                      : appTheme.colors.goldPale
                    : isTactile
                      ? appTheme.colors.danger
                      : appTheme.colors.dangerSoft
                }
              />
            )}
            <Text
              style={[
                styles.resultBadgeLabel,
                outcome.isWin
                  ? [styles.resultBadgeLabelWin, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]
                  : [styles.resultBadgeLabelLose, { color: isTactile ? appTheme.colors.danger : appTheme.colors.dangerSoft }],
              ]}
            >
              {outcome.badgeText}
            </Text>
            {isMatchVictory && (
              <View style={styles.resultBadgeFlare} importantForAccessibility="no" accessibilityElementsHidden>
                <RoyalSvgIcon name="sparkle" size={13} color={appTheme.colors.goldBright} />
              </View>
            )}
          </Animated.View>
        </View>

        <Text style={[styles.pageTitle, { color: appTheme.colors.cream }]}>{outcome.title}</Text>

        {matchWinner && campaignOutcome && (
          <View
            style={[
              styles.campaignOutcomeCard,
              campaignOutcome.won && styles.campaignOutcomeCardWin,
              appTheme.style.styleFamily === "tactile" && {
                backgroundColor: campaignOutcome.won ? appTheme.style.dailyPuzzleBg : appTheme.surfaces.cardSurface,
                borderColor: campaignOutcome.won ? appTheme.tokens.secondary : appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
                borderBottomColor: campaignOutcome.won ? appTheme.tokens.secondaryHover : appTheme.style.cardLedgeColor,
              },
            ]}
          >
            <View
              style={styles.campaignStarsRow}
              accessible
              accessibilityLabel={`${campaignOutcome.starsEarned} من 3 نجوم`}
            >
              {[0, 1, 2].map((starIndex) => (
                <RoyalSvgIcon
                  key={starIndex}
                  name={starIndex < campaignOutcome.starsEarned ? "star-filled" : "star-outline"}
                  size={24}
                  color={isTactile ? appTheme.tokens.secondary : appTheme.colors.gold}
                />
              ))}
            </View>
            {campaignOutcome.completedCampaignNow ? (
              <View style={styles.campaignOutcomeTitleRow}>
                <RoyalBadgeArt source={getHubIconAsset("campaign")} size={20} />
                <Text style={[styles.campaignOutcomeTitle, { color: appTheme.colors.cream }]}>
                  أتممت رحلة المجلس وفتحت لقب «بطل المجلس»!
                </Text>
              </View>
            ) : (
              <Text style={[styles.campaignOutcomeTitle, { color: appTheme.colors.cream }]}>
                {campaignOutcome.won
                  ? campaignOutcome.unlockedNextStageId
                    ? "تم فتح المرحلة التالية في رحلة المجلس!"
                    : "انتصار رائع في هذه المرحلة!"
                  : "حاول مجددًا لتجاوز هذه المرحلة"}
              </Text>
            )}
            {campaignOutcome.xpAwarded > 0 && (
              <Text style={[styles.campaignXpBadge, { backgroundColor: isTactile ? appTheme.tokens.secondary : appTheme.colors.gold, color: isTactile ? appTheme.tokens.secondaryText : appTheme.colors.night }]}>+{campaignOutcome.xpAwarded} XP مكافأة المرحلة</Text>
            )}
          </View>
        )}

        <Animated.View
          style={[
            styles.resultHeroCard,
            outcome.isWin ? styles.finalScoreWin : styles.finalScoreLose,
            isTactile && {
              backgroundColor: appTheme.surfaces.cardSurface,
              borderColor: outcome.isWin ? appTheme.tokens.secondary : appTheme.tokens.danger,
              borderWidth: appTheme.style.cardBorderWidth,
              borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
              borderBottomColor: outcome.isWin ? appTheme.tokens.secondaryHover : appTheme.style.cardLedgeColor,
            },
            cardAnimStyle,
          ]}
        >
          <View
            style={[
              styles.roundContractRecap,
              isTactile && {
                backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                borderBottomColor: appTheme.surfaces.divider,
              },
            ]}
            accessible
            accessibilityRole="text"
            accessibilityLabel={`${contractLead} ${summary.bid}${trumpSpoken}، اللطوش لفريقك ${summary.roundTricks[0]} مقابل ${summary.roundTricks[1]} للخصم`}
          >
            <Text style={[styles.roundContractRecapText, { color: isTactile ? appTheme.colors.cream : appTheme.colors.goldPale }]}>
              {contractLead} {summary.bid}
              <Text
                style={{
                  color: isSunRoundResult
                    ? isTactile
                      ? appTheme.colors.goldDeep
                      : appTheme.colors.goldBright
                    : isRedTrump
                      ? isTactile
                        ? appTheme.colors.danger
                        : appTheme.colors.dangerSoft
                      : isTactile
                        ? appTheme.colors.cream
                        : appTheme.colors.goldPale,
                }}
              >
                {trumpDisplay}
              </Text>
            </Text>
            {summary.kaboot && summary.kabootBonus ? (
              <View style={[styles.kabootPill, { backgroundColor: isTactile ? appTheme.tokens.secondary : appTheme.colors.gold }]}>
                <Text style={[styles.kabootPillText, { color: isTactile ? appTheme.tokens.secondaryText : appTheme.colors.night }]}>
                  كبوت 13/13 (+{summary.kabootBonus})
                </Text>
              </View>
            ) : null}
            <Text style={[styles.roundContractTricksText, { color: appTheme.colors.mintPale }]}>
              لطوشك {summary.roundTricks[0]} · الخصم {summary.roundTricks[1]}
            </Text>
          </View>

          <View style={styles.finalScore}>
            <ScoreBlock
              label="فريقك"
              score={state.scores[0]}
              change={summary.scoreChange[0]}
              targetScore={state.targetScore}
              animationSpeed={game.settings.animationSpeed}
              accent="self"
              isMatchWinner={matchWinner === "فريقك"}
            />
            <View style={[styles.scoreDivider, isTactile && { backgroundColor: appTheme.surfaces.divider }]} />
            <ScoreBlock
              label="الخصم"
              score={state.scores[1]}
              change={summary.scoreChange[1]}
              targetScore={state.targetScore}
              animationSpeed={game.settings.animationSpeed}
              accent="opponent"
              isMatchWinner={matchWinner === "الفريق المنافس"}
            />
          </View>

          {outcome.isWin && !reduceMotion && (
            <Animated.View
              pointerEvents="none"
              style={[styles.cardSheenBeam, cardSheenStyle]}
              importantForAccessibility="no"
              accessibilityElementsHidden
            />
          )}
        </Animated.View>

        {lastGrant && lastGrant.totalXp > 0 && (
          <View
            style={[
              styles.roundXpCard,
              !closestChallenge && styles.roundXpCardSolo,
              {
                backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.chrome.hudPodBg,
                borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(227,179,65,0.42)",
                borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1,
                borderBottomWidth: isTactile ? 2.5 : 1,
              },
            ]}
          >
            <View style={styles.roundXpBadgeRow}>
              <View style={[styles.roundXpPill, { backgroundColor: isTactile ? appTheme.tokens.secondary : appTheme.colors.gold }]}>
                <Text style={[styles.roundXpPillText, { color: isTactile ? appTheme.tokens.secondaryText : appTheme.colors.night }]}>+{lastGrant.totalXp} XP</Text>
              </View>
              {xpEvent.active && xpEvent.multiplier > 1 ? (
                <View style={styles.roundXpEventPill}>
                  <Text style={[styles.roundXpEventText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}>×{xpEvent.multiplier}</Text>
                </View>
              ) : null}
            </View>
            {closestChallenge ? (
              <View style={styles.roundChallengeWrap}>
                <View style={styles.roundChallengeTop}>
                  <View style={styles.roundChallengeTitleRow}>
                    {completedChallengeThisGrant ? (
                      <RoyalSvgIcon
                        name="check"
                        size={12}
                        color={isTactile ? appTheme.tokens.success : appTheme.colors.goldBright}
                      />
                    ) : null}
                    <Text style={[styles.roundChallengeTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>
                      {closestChallenge.def.title}
                    </Text>
                  </View>
                  <Text style={[styles.roundChallengeCount, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}>
                    {closestChallenge.progress}/{closestChallenge.def.target}
                  </Text>
                </View>
                <View style={[styles.roundChallengeTrack, { backgroundColor: appTheme.chrome.barTrackBg }]}>
                  <View
                    style={[
                      styles.roundChallengeFill,
                      {
                        backgroundColor: isTactile ? appTheme.tokens.success : appTheme.colors.gold,
                        width: `${Math.min(100, Math.max(0, Math.round((closestChallenge.progress / Math.max(1, closestChallenge.def.target)) * 100)))}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            ) : null}
          </View>
        )}

        {matchWinner && activeStage && campaignOutcome?.won && nextStage && (
          <View style={styles.campaignNextRow}>
            <PrimaryButton label={`المرحلة التالية: ${nextStage.title}`} onPress={() => game.startCampaignMatch(nextStage.id)} large />
          </View>
        )}
        {matchWinner && activeStage && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="فتح خريطة رحلة المجلس"
            activeOpacity={0.82}
            onPress={onOpenCampaign}
            style={styles.campaignMapButton}
          >
            <Text style={[styles.campaignMapButtonText, { color: appTheme.colors.goldPale }]}>خريطة رحلة المجلس</Text>
          </TouchableOpacity>
        )}

        {matchWinner ? (
          (() => {
            const rematchVotes = isOnlineMatch ? (onlineLobby.activeRoom?.rematchVotes ?? []) : [];
            const rematchVoteCount = rematchVotes.length;
            const hasVotedRematch = isOnlineMatch && onlineLobby.mySeat !== null && rematchVotes.includes(onlineLobby.mySeat);
            if (canRestart) {
              return (
                <>
                  <PrimaryButton label={activeStage ? "إعادة هذه المرحلة" : "مباراة جديدة"} onPress={restart} />
                  {isOnlineMatch && rematchVoteCount > 0 ? (
                    <Text style={[styles.collectionWait, { color: appTheme.colors.mintPale }]}>
                      جاهزون لإعادة المباراة ({rematchVoteCount}/4)
                    </Text>
                  ) : null}
                </>
              );
            }
            if (isOnlineMatch) {
              return hasVotedRematch ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="إلغاء الاستعداد للمباراة الجديدة"
                  activeOpacity={0.82}
                  onPress={() => onlineLobby.voteRematch(false)}
                  style={[
                    styles.campaignMapButton,
                    {
                      backgroundColor: appTheme.surfaces.accentSoft,
                      borderColor: appTheme.surfaces.accentBorder,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <Text style={[styles.campaignMapButtonText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}>
                    ✓ جاهز للمباراة الجديدة ({rematchVoteCount}/4) — بانتظار البقية
                  </Text>
                </TouchableOpacity>
              ) : (
                <PrimaryButton
                  label={rematchVoteCount > 0 ? `جاهز لمباراة جديدة (${rematchVoteCount}/4)` : "جاهز لمباراة جديدة"}
                  onPress={() => onlineLobby.voteRematch(true)}
                />
              );
            }
            return (
              <Text style={[styles.collectionWait, { color: appTheme.colors.mintPale }]}>بانتظار المضيف لبدء مباراة جديدة</Text>
            );
          })()
        ) : isRoomMatch && (rtcIsRoomMatch ? rtc.role !== "host" : room.role !== "host") ? (
          <Text style={[styles.collectionWait, { color: appTheme.colors.mintPale }]}>بانتظار المضيف للمتابعة</Text>
        ) : (
          <PrimaryButton
            label="الجولة التالية"
            onPress={
              isOnlineMatch
                ? onlineLobby.readyNextRound
                : rtcIsRoomMatch
                  ? rtc.requestNextRound
                  : isRoomMatch
                    ? room.requestNextRound
                    : game.nextRound
            }
          />
        )}

        {hasTacticalCoachData ? (
          <View style={styles.coachActionsRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="فتح المدرّب التكتيكي لتحليل الجولة"
              activeOpacity={0.82}
              onPress={() => {
                setCoachInitialTab("coach");
                setCoachSheetVisible(true);
              }}
              style={[
                styles.coachActionButton,
                {
                  backgroundColor: appTheme.surfaces.cardSurface,
                  borderColor: appTheme.surfaces.accentBorder,
                  borderBottomWidth: isTactile ? 3 : 1,
                  borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.accentBorder,
                },
              ]}
            >
              <RoyalSvgIcon name="sparkle" size={15} color={isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale} />
              <Text maxFontSizeMultiplier={1.25} style={[styles.coachActionText, { color: appTheme.colors.cream }]} numberOfLines={1}>
                المدرّب التكتيكي
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="فتح بطاقة نقطة التحوّل"
              activeOpacity={0.82}
              onPress={() => {
                setCoachInitialTab("turningPoint");
                setCoachSheetVisible(true);
              }}
              style={[
                styles.coachActionButton,
                {
                  backgroundColor: appTheme.surfaces.accentSoft,
                  borderColor: appTheme.colors.gold,
                  borderBottomWidth: isTactile ? 3 : 1,
                  borderBottomColor: isTactile ? appTheme.colors.goldDeep : appTheme.colors.gold,
                },
              ]}
            >
              <RoyalSvgIcon name="share" size={15} color={isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale} />
              <Text
                maxFontSizeMultiplier={1.25}
                style={[styles.coachActionText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}
                numberOfLines={1}
              >
                بطاقة التحوّل
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.roundShortcutRow}>
          {!matchWinner && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="بدء مباراة جديدة"
              activeOpacity={0.82}
              disabled={!canRestart}
              onPress={handleNewMatchPress}
              style={[
                styles.roundShortcut,
                styles.roundShortcutReplay,
                appTheme.style.styleFamily === "tactile" && {
                  backgroundColor: appTheme.style.dailyPuzzleBg,
                  borderColor: appTheme.style.cardBorderColor,
                  borderWidth: appTheme.style.cardBorderWidth,
                  borderBottomWidth: 3,
                },
                !canRestart && styles.roundShortcutDisabled,
              ]}
            >
              <RoyalSvgIcon name="replay" size={16} color={isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale} />
              <Text style={[styles.roundShortcutTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>
                {activeStage ? "إعادة المرحلة" : "مباراة جديدة"}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="خروج سريع من المباراة"
            activeOpacity={0.82}
            onPress={() => (matchWinner ? exit() : setExitConfirmationVisible(true))}
            style={[
              styles.roundShortcut,
              styles.roundShortcutExit,
              appTheme.style.styleFamily === "tactile" && {
                backgroundColor: appTheme.surfaces.cardSurface,
                borderColor: appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: 3,
                borderBottomColor: appTheme.style.cardLedgeColor,
              },
            ]}
          >
            <RoyalSvgIcon name="home" size={16} color={isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale} />
            <Text style={[styles.roundShortcutTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>خروج سريع</Text>
          </TouchableOpacity>
        </View>
        <DevTranscriptGate />
      </ScrollView>

      <Modal transparent visible={restartConfirmationVisible} animationType="fade" onRequestClose={() => setRestartConfirmationVisible(false)}>
        <View style={styles.gameMenuModal}>
          <Pressable accessibilityRole="button" accessibilityLabel="تراجع عن بدء مباراة جديدة" style={[styles.gameMenuBackdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]} onPress={() => setRestartConfirmationVisible(false)} />
          <View style={[[styles.gameMenuSheet, WEB_MODAL_SHEET_FRAME], { backgroundColor: appTheme.chrome.modalSheetBg }, appTheme.style.styleFamily === "tactile" && { borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: appTheme.style.cardBottomLedgeWidth }]}>
            <View style={[styles.gameMenuHandle, appTheme.style.styleFamily === "tactile" && { backgroundColor: appTheme.surfaces.divider }]} />
            <Text style={[styles.gameMenuTitle, { color: appTheme.colors.cream }]}>بدء مباراة جديدة؟</Text>
            <Text style={[styles.gameMenuDescription, { color: appTheme.colors.mint }]}>
              {isRoomMatch
                ? "ستبدأ مباراة جديدة لجميع لاعبي الغرفة وستعود النقاط إلى الصفر."
                : "ستُصفّر نقاط المباراة الحالية وتبدأ من الجولة الأولى."}
            </Text>
            <View style={styles.confirmationButtons}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="تراجع" activeOpacity={0.82} onPress={() => setRestartConfirmationVisible(false)} style={[styles.confirmationCancel, appTheme.style.styleFamily === "tactile" && { backgroundColor: appTheme.surfaces.cardSurface, borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 3 }]}>
                <Text style={[styles.confirmationCancelText, { color: appTheme.colors.cream }]}>تراجع</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="تأكيد بدء مباراة جديدة" activeOpacity={0.82} onPress={restart} style={[styles.confirmationDestructive, styles.confirmationRestart, { backgroundColor: appTheme.colors.gold }, appTheme.style.styleFamily === "tactile" && { borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 3 }]}>
                <Text style={[styles.confirmationDestructiveText, styles.confirmationRestartText, { color: appTheme.colors.night }]}>مباراة جديدة</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal transparent visible={exitConfirmationVisible} animationType="fade" onRequestClose={() => setExitConfirmationVisible(false)}>
        <View style={styles.gameMenuModal}>
          <Pressable accessibilityRole="button" accessibilityLabel="إلغاء الخروج" style={[styles.gameMenuBackdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]} onPress={() => setExitConfirmationVisible(false)} />
          <View style={[[styles.gameMenuSheet, WEB_MODAL_SHEET_FRAME], { backgroundColor: appTheme.chrome.modalSheetBg }, appTheme.style.styleFamily === "tactile" && { borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: appTheme.style.cardBottomLedgeWidth }]}>
            <View style={[styles.gameMenuHandle, appTheme.style.styleFamily === "tactile" && { backgroundColor: appTheme.surfaces.divider }]} />
            <Text style={[styles.gameMenuTitle, { color: appTheme.colors.cream }]}>إنهاء المباراة؟</Text>
            <Text style={[styles.gameMenuDescription, { color: appTheme.colors.mint }]}>
              {isRoomMatch
                ? "ستغادر الغرفة المحلية ولن تستطيع متابعة هذه المباراة من هذا الجهاز."
                : "ستنهي المباراة الحالية وسيُحذف التقدم المحفوظ لهذه المباراة."}
            </Text>
            <View style={styles.confirmationButtons}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="تراجع" activeOpacity={0.82} onPress={() => setExitConfirmationVisible(false)} style={[styles.confirmationCancel, appTheme.style.styleFamily === "tactile" && { backgroundColor: appTheme.surfaces.cardSurface, borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 3 }]}>
                <Text style={[styles.confirmationCancelText, { color: appTheme.colors.cream }]}>تراجع</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="تأكيد إنهاء المباراة" activeOpacity={0.82} onPress={exit} style={[styles.confirmationDestructive, appTheme.style.styleFamily === "tactile" && { borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 3 }]}>
                <Text style={[styles.confirmationDestructiveText, appTheme.style.styleFamily === "tactile" && { color: appTheme.tokens.primaryText }]}>إنهاء المباراة</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <Suspense fallback={null}>
        <CelebrationParticles
          active={showVictoryParticles && !celebration}
          variant={isMatchVictory ? "victory" : "contract13"}
          animationSpeed={game.settings.animationSpeed}
          triggerKey={resultAnimKey}
        />
      </Suspense>
      {coachSheetVisible && hasTacticalCoachData ? (
        <Suspense fallback={null}>
          <TacticalCoachSheet
            visible
            onClose={() => setCoachSheetVisible(false)}
            state={state}
            seat={0}
            initialTab={coachInitialTab}
          />
        </Suspense>
      ) : null}
    </SafeAreaView>
    </View>
  );
}

/** بوابة زر السجل: خيار الإعدادات (متوقف افتراضيًا)، أو الآلية القديمة (تطوير/?transcript=1). */
function DevTranscriptGate() {
  const { settings } = useGame();
  const [legacyEnabled, setLegacyEnabled] = useState(false);
  useEffect(() => {
    setLegacyEnabled(isTranscriptEnabled());
  }, []);
  if (!settings.showTranscriptButton && !legacyEnabled) return null;
  return <DevTranscriptButton />;
}

/** زر تطوير مؤقت: نسخ سجل المباراة (مزايدات + لمّات + حوار) للمشاركة والتحليل. */
function DevTranscriptButton() {
  const { state } = useGame();
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const [copied, setCopied] = useState(false);
  const count = transcriptLineCount();
  return (
    <View style={styles.roundShortcutRow}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="نسخ سجل المباراة للتطوير"
        activeOpacity={0.82}
        onPress={() => {
          void Clipboard.setStringAsync(exportTranscript(state)).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
          }).catch(() => undefined);
        }}
        style={[
          styles.roundShortcut,
          styles.roundShortcutReplay,
          {
            backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
            borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
            borderWidth: isTactile ? 1.5 : 1,
            borderBottomWidth: isTactile ? 3 : 1,
          },
        ]}
      >
        <Text style={[styles.roundShortcutIcon, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}>⧉</Text>
        <View>
          <Text style={[styles.roundShortcutTitle, { color: appTheme.colors.cream }]}>{copied ? "تم النسخ ✓" : "نسخ سجل المباراة (تطوير)"}</Text>
          <Text style={[styles.roundShortcutHint, { color: appTheme.colors.mint }]}>{count} سطرًا: طلبات ولمّات وحوار</Text>
        </View>
      </TouchableOpacity>
    </View>
  );
}

function ScoreBlock({
  label,
  score,
  change,
  targetScore,
  animationSpeed,
  accent,
  isMatchWinner = false,
}: {
  label: string;
  score: number;
  change: number;
  targetScore: number;
  animationSpeed: AnimationSpeed;
  accent: "self" | "opponent";
  isMatchWinner?: boolean;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const formattedChange = formatScoreChange(change);
  const progressPercent = Math.min(
    100,
    Math.max(0, targetScore > 0 ? Math.round((score / targetScore) * 100) : 0),
  );
  const motion = motionScaleOf(animationSpeed);
  const fillWidth = useSharedValue(0);
  useEffect(() => {
    fillWidth.value = withTiming(progressPercent, {
      duration: 420 * motion,
      easing: Easing.out(Easing.cubic),
    });
  }, [fillWidth, motion, progressPercent]);
  const fillAnimatedStyle = useAnimatedStyle(() => ({
    width: `${fillWidth.value}%`,
  }));
  return (
    <View style={styles.scoreBlock}>
      <View style={styles.scoreBlockLabelRow}>
        {isMatchWinner && (
          <RoyalSvgIcon name="crown" size={15} color={appTheme.colors.goldBright} />
        )}
        <Text style={[styles.scoreBlockLabel, { color: isMatchWinner ? (isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale) : appTheme.colors.mint }]}>{label}</Text>
      </View>
      <Text style={[styles.scoreBlockValue, { color: appTheme.colors.cream }]}>{score}</Text>
      {formattedChange !== null ? (
        <View
          style={[
            styles.scoreDeltaPill,
            change < 0
              ? [
                  styles.scoreDeltaPillNeg,
                  isTactile && { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.danger },
                ]
              : [
                  styles.scoreDeltaPillPos,
                  isTactile && { backgroundColor: appTheme.tokens.successSoft, borderColor: appTheme.tokens.success },
                ],
          ]}
        >
          <Text
            style={[
              styles.scoreChange,
              isTactile && { color: appTheme.tokens.success },
              change < 0 && { color: isTactile ? appTheme.tokens.danger : appTheme.colors.dangerSoft },
            ]}
          >
            {formattedChange}
          </Text>
        </View>
      ) : (
        <View style={styles.scoreDeltaPillPlaceholder} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text style={styles.scoreChange}>{"\u00A0"}</Text>
        </View>
      )}
      <View
        style={[styles.roundProgressTrack, isTactile && { backgroundColor: appTheme.chrome.barTrackBg }]}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${label}: ${score} من ${targetScore}`}
        accessibilityValue={{ min: 0, max: 100, now: progressPercent }}
      >
        <Animated.View
          style={[
            styles.roundProgressFill,
            accent === "self"
              ? { backgroundColor: isTactile ? appTheme.tokens.success : appTheme.colors.gold }
              : { backgroundColor: isTactile ? "rgba(185, 74, 53, 0.72)" : appTheme.colors.mint },
            fillAnimatedStyle,
          ]}
        />
      </View>
      <Text style={[styles.roundProgressMeta, { color: appTheme.colors.mintPale }]}>
        {score} / {targetScore}
      </Text>
    </View>
  );
}

function PrimaryButton({ label, onPress, large = false }: { label: string; onPress: () => void; large?: boolean }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      activeOpacity={0.82}
      onPress={onPress}
      style={[
        styles.primaryButton,
        { backgroundColor: appTheme.colors.gold },
        isTactile && {
          borderWidth: 1,
          borderBottomWidth: 3,
          borderColor: appTheme.tokens.primaryHover,
          borderBottomColor: appTheme.tokens.primaryHover,
        },
        large && styles.primaryButtonLarge,
      ]}
    >
      <Text style={[styles.primaryButtonText, { color: appTheme.colors.night }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function StrengthInfoButton() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const [visible, setVisible] = useState(false);
  useWebModalEscape(visible, () => setVisible(false));
  const rankPointStyle = [
    styles.rankPoint,
    {
      color: isTactile ? appTheme.tokens.accentInk : appTheme.colors.cream,
      backgroundColor: isTactile ? appTheme.tokens.accentSoft : "rgba(56, 189, 248, 0.16)",
      borderWidth: 1,
      borderColor: isTactile ? appTheme.tokens.accentBorder : "rgba(56, 189, 248, 0.36)",
    },
  ];
  const infoLevelStyle = [
    styles.infoLevel,
    {
      color: appTheme.colors.mintPale,
      backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
      borderWidth: 1,
      borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
    },
  ];
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="شرح احتساب قوة الأنواع"
        activeOpacity={0.82}
        hitSlop={TOUCH_SLOP}
        onPress={() => setVisible(true)}
        style={[
          styles.infoButton,
          isTactile && { borderColor: appTheme.tokens.accentBorder, backgroundColor: appTheme.tokens.accentSoft },
        ]}
      >
        <Text style={[styles.infoButtonText, isTactile && { color: appTheme.tokens.accentInk }]}>i</Text>
      </TouchableOpacity>
      <Modal transparent visible={visible} animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={styles.infoModal}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إغلاق الشرح"
            style={[styles.infoBackdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}
            onPress={() => setVisible(false)}
          />
          <View
            style={[
              WEB_MODAL_SHEET_FRAME,
              styles.infoSheet,
              {
                backgroundColor: appTheme.chrome.modalSheetBg,
                borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
                borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1.5,
                borderBottomWidth: isTactile ? appTheme.style.cardBottomLedgeWidth : 1.5,
              },
            ]}
          >
            <View style={styles.infoSheetHeader}>
              <View>
                <Text style={[styles.infoTitle, { color: appTheme.colors.cream }]}>كيف نحسب قوة النوع؟</Text>
                <Text style={[styles.infoIntro, { color: appTheme.colors.mint }]}>هذا مؤشر إرشادي يساعدك على مقارنة أنواع يدك قبل اختيار الطرنيب.</Text>
              </View>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="إغلاق"
                activeOpacity={0.82}
                hitSlop={TOUCH_SLOP}
                onPress={() => setVisible(false)}
                style={[
                  styles.infoClose,
                  {
                    backgroundColor: appTheme.surfaces.cardSurface,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
                    borderWidth: isTactile ? appTheme.style.cardBorderWidth : 1,
                    borderBottomWidth: isTactile ? 3 : 1,
                  },
                ]}
              >
                <Text style={[styles.infoCloseText, { color: appTheme.colors.cream }]}>×</Text>
              </TouchableOpacity>
            </View>
            <View style={[styles.infoSection, { borderTopColor: appTheme.surfaces.divider }]}>
              <Text style={[styles.infoSectionTitle, { color: appTheme.colors.goldPale }]}>أولًا: عدد الأوراق</Text>
              <Text style={[styles.infoBody, { color: appTheme.colors.mintPale }]}>كل ورقة من النوع تضيف نقطتين. ويُضاف +2 عند امتلاك 5 أو 6 أوراق، و+4 عند امتلاك 7 أوراق أو أكثر.</Text>
            </View>
            <View style={[styles.infoSection, { borderTopColor: appTheme.surfaces.divider }]}>
              <Text style={[styles.infoSectionTitle, { color: appTheme.colors.goldPale }]}>ثانيًا: الأوراق العالية</Text>
              <View style={styles.rankPoints}>
                <Text style={rankPointStyle}>A = 5</Text>
                <Text style={rankPointStyle}>K = 4</Text>
                <Text style={rankPointStyle}>Q = 3</Text>
                <Text style={rankPointStyle}>J = 2</Text>
                <Text style={rankPointStyle}>10 = 1</Text>
              </View>
            </View>
            <View style={[styles.infoLevels, { borderTopColor: appTheme.surfaces.divider }]}>
              <Text style={[styles.infoLevelsTitle, { color: appTheme.colors.goldPale }]}>المستويات</Text>
              <Text style={infoLevelStyle}>محدود: أقل من 10</Text>
              <Text style={infoLevelStyle}>متوسط: من 10 إلى 17</Text>
              <Text style={infoLevelStyle}>قوي: 18 فأكثر</Text>
            </View>
            <Text style={[styles.infoFootnote, { color: appTheme.colors.mint }]}>الأشرطة الخمسة تلخص إجمالي القوة بصريًا؛ وهي ليست ضمانًا للفوز، بل أداة للمقارنة بين الأنواع.</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="فهمت"
              activeOpacity={0.82}
              onPress={() => setVisible(false)}
              style={[
                styles.infoDone,
                { backgroundColor: appTheme.colors.gold },
                isTactile && {
                  borderColor: appTheme.style.cardBorderColor,
                  borderWidth: appTheme.style.cardBorderWidth,
                  borderBottomWidth: 3,
                  borderBottomColor: appTheme.colors.goldDeep,
                },
              ]}
            >
              <Text style={[styles.infoDoneText, { color: appTheme.colors.night }]}>فهمت</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  recoveryScreen: { alignItems: "center", justifyContent: "center" },
  recoveryText: { color: APP_COLORS.cream, fontSize: 17, fontWeight: "700", writingDirection: "rtl" },
  safe: { flex: 1, backgroundColor: "transparent", direction: "ltr" },
  homeSafe: { flex: 1, backgroundColor: "transparent", overflow: "hidden", direction: "ltr" },
  homeContent: { flexGrow: 1, paddingHorizontal: 22, paddingTop: 14, paddingBottom: 12, alignItems: "center", justifyContent: "space-between" },
  homeTop: { width: "100%", alignItems: "center" },
  homeUtilityRow: { width: "100%", flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  homeEyebrowBlock: { alignItems: "flex-end", gap: 2 },
  homeEyebrowPill: { alignItems: "center", justifyContent: "center", borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 3, paddingHorizontal: 12, paddingVertical: 5 },
  homeEyebrow: { color: APP_COLORS.goldPale, fontSize: 13.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl", textAlign: "right" },
  homeUtilityActions: { flexDirection: arabicRow(), gap: 7 },
  homeUtilityButton: { minHeight: 36, flexDirection: arabicRow(), alignItems: "center", gap: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "rgba(9, 44, 33, 0.8)", borderWidth: 1, borderColor: "rgba(246, 217, 134, 0.42)" },
  homeRankButton: { backgroundColor: "rgba(11, 46, 35, 0.84)", borderColor: "rgba(246, 217, 134, 0.62)", shadowColor: APP_COLORS.gold, shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  homeUtilityIcon: { color: APP_COLORS.gold, fontSize: 13, fontWeight: "900" },
  homeUtilityText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "900", writingDirection: "rtl" },
  homeCopyBlock: { width: "100%", alignItems: "center" },
  homeMiddle: { width: "100%", alignItems: "center", gap: 11 },
  homeCardReveal: { width: "100%", alignItems: "center" },
  homeFooter: { width: "100%", alignItems: "stretch" },
  glassCardInnerRim: { position: "absolute", top: 3, right: 3, bottom: 3, left: 3, borderRadius: 13, borderWidth: 1, borderColor: "rgba(246, 217, 134, 0.14)" },
  homeWelcome: { color: APP_COLORS.goldPale, fontSize: 20, lineHeight: 26, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "center", writingDirection: "rtl" },
  subtitle: { color: APP_COLORS.cream, fontSize: 14.5, lineHeight: 22, fontWeight: "700", textAlign: "center", marginTop: 4, maxWidth: 332, writingDirection: "rtl", opacity: 0.94 },
  homeFootnote: { color: APP_COLORS.mint, fontSize: 11.5, textAlign: "center", lineHeight: 17, marginTop: 11, marginBottom: 8, writingDirection: "rtl", opacity: 0.9 },
  primaryButton: { minWidth: 240, minHeight: 52, paddingHorizontal: 18, borderRadius: 16, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 5, elevation: 3 },
  primaryButtonLarge: { alignSelf: "stretch" },
  primaryButtonText: { color: APP_COLORS.night, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  buttonPressed: {
    transform: [{ scale: 0.965 }],
    opacity: 0.82,
    elevation: 1,
    shadowOpacity: 0.06,
    shadowRadius: 1,
    shadowOffset: { width: 0, height: 1 },
  },
  formScroll: { flex: 1 },
  infoButton: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: "#8DDBFF", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(56,189,248,0.13)" },
  infoButtonPressed: { opacity: 0.72, transform: [{ scale: 0.94 }] },
  infoButtonText: { color: "#8DDBFF", fontSize: 14, fontWeight: "900", lineHeight: 17 },
  infoModal: { flex: 1, justifyContent: "center", padding: 20 },
  infoBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(3,20,14,0.78)" },
  infoSheet: { backgroundColor: APP_COLORS.cream, borderRadius: 24, padding: 20, maxWidth: 420, alignSelf: "center", shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 16, elevation: 10 },
  infoSheetHeader: { flexDirection: arabicRow(), gap: 14, justifyContent: "space-between", alignItems: "flex-start" },
  infoTitle: { color: APP_COLORS.ink, fontSize: 20, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  infoIntro: { color: APP_COLORS.slate, fontSize: 12, lineHeight: 18, marginTop: 4, textAlign: "right", writingDirection: "rtl", maxWidth: 285 },
  infoClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#E5E7EB", alignItems: "center", justifyContent: "center" },
  infoCloseText: { color: APP_COLORS.slate, fontSize: 24, lineHeight: 26 },
  infoSection: { borderTopWidth: 1, borderTopColor: "#E7E0CE", paddingTop: 12, marginTop: 12 },
  infoSectionTitle: { color: APP_COLORS.ink, fontSize: 14, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  infoBody: { color: APP_COLORS.slate, fontSize: 12, lineHeight: 19, textAlign: "right", marginTop: 4, writingDirection: "rtl" },
  rankPoints: { flexDirection: arabicRow(), flexWrap: "wrap", marginTop: 8 },
  rankPoint: { color: APP_COLORS.ink, backgroundColor: "#E6F4FE", borderRadius: 9, paddingHorizontal: 8, paddingVertical: 4, fontSize: 12, fontWeight: "800", margin: 3 },
  infoLevels: { flexDirection: arabicRow(), flexWrap: "wrap", alignItems: "center", borderTopWidth: 1, borderTopColor: "#E7E0CE", paddingTop: 12, marginTop: 12 },
  infoLevelsTitle: { color: APP_COLORS.ink, fontSize: 13, fontWeight: "900", writingDirection: "rtl", marginLeft: 2 },
  infoLevel: { color: APP_COLORS.slate, backgroundColor: "#F2ECDD", borderRadius: 9, paddingHorizontal: 7, paddingVertical: 4, fontSize: 10, fontWeight: "800", writingDirection: "rtl", margin: 3 },
  infoFootnote: { color: APP_COLORS.slate, fontSize: 11, lineHeight: 17, textAlign: "right", marginTop: 14, writingDirection: "rtl" },
  infoDone: { minHeight: 44, borderRadius: 13, backgroundColor: APP_COLORS.ink, marginTop: 16, alignItems: "center", justifyContent: "center" },
  infoDoneText: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  centerPage: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  resultContent: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 18, paddingTop: 10 },
  resultHeaderBar: { width: "100%", maxWidth: 340, flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  roundNumberPill: { minHeight: 34, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: "rgba(227,179,65,0.42)", backgroundColor: "rgba(227,179,65,0.12)", alignItems: "center", justifyContent: "center" },
  roundNumberPillText: { fontSize: 12.5, fontWeight: "900", writingDirection: "rtl" },
  resultHeroStage: { width: 148, height: 100, alignItems: "center", justifyContent: "center", marginBottom: 6, position: "relative" },
  resultHeroStageMatch: { width: 176, height: 128, marginBottom: 8 },
  resultHeroAura: { width: 96, height: 96, borderRadius: 48, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  resultHeroAuraMatch: { width: 118, height: 118, borderRadius: 59, borderWidth: 2.5 },
  resultHeroAuraWin: { backgroundColor: "rgba(227,179,65,0.16)", borderColor: "rgba(246,217,134,0.55)", shadowColor: APP_COLORS.goldBright, shadowOpacity: 0.45, shadowRadius: 18, elevation: 6 },
  resultHeroAuraLose: { backgroundColor: "rgba(211,47,47,0.14)", borderColor: "rgba(248,113,113,0.48)", shadowColor: "#EF4444", shadowOpacity: 0.3, shadowRadius: 14, elevation: 4 },
  resultHeroSparkle: { position: "absolute", alignItems: "center", justifyContent: "center" },
  resultHeroSparkleLeft: { left: 8, top: 18 },
  resultHeroSparkleRight: { right: 8, bottom: 16 },
  victoryCrest: { width: 76, height: 76, alignSelf: "center" },
  victoryCrestMatch: { width: 102, height: 102 },
  resultTopRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "center", gap: 8 },
  kicker: { color: APP_COLORS.gold, fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  trumpBidKicker: { color: APP_COLORS.gold, fontSize: 22, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "center", writingDirection: "rtl" },
  pageTitle: { color: APP_COLORS.cream, fontSize: 24, lineHeight: 32, fontWeight: "900", fontFamily: APP_FONTS.extraBold, marginTop: 8, textAlign: "center", writingDirection: "rtl" },
  pageSubtitle: { color: APP_COLORS.mint, fontSize: 13, lineHeight: 19, textAlign: "center", marginTop: 5, maxWidth: 320, writingDirection: "rtl" },
  resultHeroCard: { width: "100%", maxWidth: 340, minWidth: 270, borderRadius: 24, overflow: "hidden", marginTop: 14, marginBottom: 12, borderWidth: 2, backgroundColor: "rgba(255,248,231,0.08)", position: "relative" },
  cardSheenBeam: { position: "absolute", top: -40, bottom: -40, width: 72, backgroundColor: "rgba(255, 240, 190, 0.22)" },
  finalScore: { flexDirection: arabicRow(), alignItems: "center", gap: 14, width: "100%", paddingHorizontal: 14, paddingVertical: 14 },
  finalScoreWin: { backgroundColor: "rgba(227,179,65,0.14)", borderColor: "rgba(227,179,65,0.75)" },
  finalScoreLose: { backgroundColor: "rgba(211,47,47,0.10)", borderColor: "rgba(211,47,47,0.45)" },
  resultBadge: { flexDirection: arabicRow(), alignItems: "center", gap: 6, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 14, borderWidth: 1.5 },
  resultBadgeWin: { backgroundColor: "rgba(227,179,65,0.20)", borderColor: APP_COLORS.gold },
  resultBadgeLose: { backgroundColor: "rgba(211,47,47,0.14)", borderColor: "rgba(211,47,47,0.6)" },
  resultBadgeFlare: { alignItems: "center", justifyContent: "center" },
  resultBadgeIcon: { fontSize: 14 },
  resultBadgeLabel: { fontSize: 12.5, fontWeight: "900", writingDirection: "rtl" },
  resultBadgeLabelWin: { color: APP_COLORS.goldPale },
  resultBadgeLabelLose: { color: APP_COLORS.dangerSoft },
  roundContractRecap: { width: "100%", flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: "rgba(0,0,0,0.18)", borderBottomWidth: 1, borderBottomColor: "rgba(255,248,231,0.12)" },
  roundContractRecapText: { color: APP_COLORS.goldPale, fontSize: 12.5, fontWeight: "900", writingDirection: "rtl" },
  roundContractTricksText: { fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  kabootPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  kabootPillText: { fontSize: 10.5, fontWeight: "900", writingDirection: "rtl" },
  scoreBlock: { flex: 1, alignItems: "center" },
  scoreBlockLabelRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "center", gap: 4 },
  scoreBlockLabel: { color: APP_COLORS.mint, fontSize: 12.5, fontWeight: "800", writingDirection: "rtl" },
  scoreBlockValue: { color: APP_COLORS.cream, fontSize: 38, lineHeight: 44, fontWeight: "900", fontFamily: APP_FONTS.extraBold, marginTop: 2 },
  scoreDeltaPill: { minWidth: 42, paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, borderWidth: 1, marginTop: 2, alignItems: "center", justifyContent: "center" },
  scoreDeltaPillPos: { backgroundColor: "rgba(52,211,153,0.16)", borderColor: "rgba(110,231,183,0.42)" },
  scoreDeltaPillNeg: { backgroundColor: "rgba(239,68,68,0.16)", borderColor: "rgba(248,113,113,0.42)" },
  scoreDeltaPillPlaceholder: { marginTop: 2, paddingVertical: 2, borderWidth: 1, borderColor: "transparent", opacity: 0 },
  scoreChange: { color: "#6EE7B7", fontSize: 12.5, lineHeight: 16, fontWeight: "900", writingDirection: "ltr" },
  hiddenChange: { opacity: 0 },
  negativeChange: { color: APP_COLORS.dangerSoft },
  roundProgressTrack: { width: "100%", height: 7, borderRadius: 999, marginTop: 8, backgroundColor: "rgba(255,248,231,0.14)", overflow: "hidden", flexDirection: arabicRow() },
  roundProgressFill: { height: "100%", borderRadius: 999 },
  roundProgressFillSelf: { backgroundColor: APP_COLORS.gold },
  roundProgressFillOpponent: { backgroundColor: APP_COLORS.mint },
  roundProgressMeta: { color: APP_COLORS.mintPale, fontSize: 11, fontWeight: "800", marginTop: 4, writingDirection: "ltr" },
  scoreDivider: { width: 1, height: 86, backgroundColor: "rgba(255,248,231,0.2)" },
  exitButton: { padding: 12, marginTop: 12 },
  exitText: { color: APP_COLORS.mint, fontSize: 14, writingDirection: "rtl" },
  collectionWait: { color: APP_COLORS.mintPale, fontSize: 13, fontWeight: "800", marginBottom: 14, writingDirection: "rtl" },
  localMatchButton: { width: "100%", marginTop: 12, minHeight: 60, borderRadius: 17, borderWidth: 1.2, borderColor: "rgba(227,179,65,0.58)", backgroundColor: "rgba(9, 44, 33, 0.84)", alignItems: "center", justifyContent: "center", overflow: "hidden", shadowColor: "#02120C", shadowOpacity: 0.36, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  disabledAction: { opacity: 0.55 },
  secondaryActionRow: { flexDirection: arabicRow(), gap: 10, width: "100%", marginTop: 11 },
  secondaryActionOuter: { flex: 1 },
  secondaryActionCard: { flexGrow: 1, width: "100%", marginTop: 0, paddingHorizontal: 8, paddingVertical: 8 },
  homeCardPressedTactile: { transform: [{ translateY: 1.5 }, { scale: 0.985 }] },
  homeCardPressedRoyal: { opacity: 0.88, transform: [{ scale: 0.985 }] },
  campaignButton: { backgroundColor: "rgba(18, 56, 40, 0.88)", borderColor: "rgba(246, 217, 134, 0.72)" },
  campaignButtonTitleRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "center", gap: 6 },
  campaignStagePill: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 5, backgroundColor: "rgba(227,179,65,0.16)", borderWidth: 1, borderColor: "rgba(227,179,65,0.55)", marginBottom: 8 },
  campaignStagePillText: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "900", writingDirection: "rtl", textAlign: "center" },
  campaignOutcomeCard: { width: "100%", maxWidth: 340, borderRadius: 18, padding: 12, marginTop: 10, backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.22)", alignItems: "center", gap: 5 },
  campaignOutcomeCardWin: { backgroundColor: "rgba(227,179,65,0.14)", borderColor: "rgba(227,179,65,0.65)" },
  campaignStarsRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "center", gap: 8 },
  campaignOutcomeTitleRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "center", gap: 6 },
  campaignOutcomeTitle: { color: APP_COLORS.cream, fontSize: 13.5, fontWeight: "900", textAlign: "center", writingDirection: "rtl" },
  campaignXpBadge: { color: APP_COLORS.night, backgroundColor: APP_COLORS.gold, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 3, fontSize: 12, fontWeight: "900", writingDirection: "rtl" },
  campaignNextRow: { width: "100%", maxWidth: 360, marginBottom: 8 },
  campaignMapButton: { minHeight: 40, paddingHorizontal: 18, borderRadius: 13, borderWidth: 1, borderColor: "rgba(227,179,65,0.6)", backgroundColor: "rgba(227,179,65,0.12)", alignItems: "center", justifyContent: "center", marginBottom: 6 },
  campaignMapButtonText: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  dailyPuzzleOuter: { width: "100%", maxWidth: 336 },
  dailyPuzzleBanner: { width: "100%", maxWidth: 336, minHeight: 54, borderRadius: 17, paddingHorizontal: 13, paddingVertical: 9, flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 9, backgroundColor: "rgba(9, 44, 33, 0.84)", borderWidth: 1.2, borderColor: "rgba(227, 179, 65, 0.54)", overflow: "hidden", shadowColor: "#02120C", shadowOpacity: 0.36, shadowRadius: 9, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  dailyPuzzleBannerSolved: { borderColor: "rgba(110, 231, 183, 0.56)" },
  dailyPuzzleInfo: { flex: 1, alignItems: "stretch" },
  dailyPuzzleTitle: { color: APP_COLORS.cream, fontSize: 12.5, fontWeight: "900", fontFamily: APP_FONTS.bold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  dailyPuzzleHintRow: { flexDirection: arabicRow(), alignItems: "center", gap: 4, marginTop: 2 },
  dailyPuzzleHint: { color: APP_COLORS.mint, fontSize: 10.5, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  dailyPuzzleBadge: { color: APP_COLORS.night, backgroundColor: "#E4B84A", borderWidth: 1, borderColor: "#F8E09B", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, fontSize: 11, fontWeight: "900", writingDirection: "rtl", overflow: "hidden" },
  dailyPuzzleBadgeXp: { writingDirection: "ltr" },
  dailyPuzzleBadgeSolved: { color: "#064E3B", backgroundColor: "#6EE7B7", borderColor: "#A7F3D0" },
  localMatchButtonText: { color: APP_COLORS.goldPale, fontSize: 16, fontWeight: "900", writingDirection: "rtl" },
  localMatchButtonHint: { color: APP_COLORS.mint, fontSize: 11, marginTop: 3, writingDirection: "rtl" },
  connectionKicker: { color: APP_COLORS.gold, fontSize: 14, fontWeight: "800", writingDirection: "rtl" },
  connectionMessage: { color: APP_COLORS.mint, fontSize: 15, lineHeight: 23, textAlign: "center", marginTop: 10, marginBottom: 30, writingDirection: "rtl", maxWidth: 280 },
  roundShortcutRow: { flexDirection: arabicRow(), gap: 10, width: "100%", maxWidth: 340, marginTop: 10 },
  roundShortcut: { flex: 1, minHeight: 46, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, flexDirection: arabicRow(), alignItems: "center", justifyContent: "center", gap: 7, borderWidth: 1 },
  roundShortcutReplay: { backgroundColor: "rgba(227,179,65,0.16)", borderColor: "rgba(227,179,65,0.58)" },
  roundShortcutExit: { backgroundColor: "rgba(255,248,231,0.08)", borderColor: "rgba(255,248,231,0.28)" },
  roundShortcutDisabled: { opacity: 0.5 },
  roundShortcutIcon: { color: APP_COLORS.goldPale, fontSize: 17, fontWeight: "900", lineHeight: 20 },
  roundShortcutTitle: { color: APP_COLORS.cream, fontSize: 13.5, fontWeight: "900", writingDirection: "rtl" },
  roundShortcutHint: { color: APP_COLORS.mint, fontSize: 10, marginTop: 2, writingDirection: "rtl" },
  matchActionsButton: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,248,231,0.3)", backgroundColor: "rgba(255,248,231,0.12)", alignItems: "center", justifyContent: "center" },
  matchActionsButtonPressed: { transform: [{ scale: 0.94 }], opacity: 0.74 },
  matchActionsButtonText: { color: APP_COLORS.cream, fontSize: 24, fontWeight: "900", lineHeight: 24, marginTop: -5 },
  quickMusicButton: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: APP_COLORS.gold, backgroundColor: "rgba(227, 179, 65, 0.2)", alignItems: "center", justifyContent: "center" },
  quickMusicButtonMuted: { backgroundColor: "rgba(196, 68, 58, 0.35)", borderColor: APP_COLORS.dangerSoft },
  tableActionRow: { flexDirection: arabicRow(), alignItems: "center", gap: 5 },
  headerActionRow: { flexDirection: arabicRow(), alignItems: "center", gap: 8 },
  matchLogButton: { minHeight: 40, paddingHorizontal: 15, borderRadius: 13, borderWidth: 1, borderColor: "rgba(227,179,65,0.65)", backgroundColor: "rgba(255,248,231,0.12)", alignItems: "center", justifyContent: "center" },
  matchLogButtonPill: { minHeight: 34, paddingHorizontal: 11, borderRadius: 999, flexDirection: arabicRow(), alignItems: "center", gap: 5 },
  matchLogButtonPillText: { fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  matchLogButtonCompact: { width: 36, minHeight: 36, paddingHorizontal: 0, borderRadius: 18, backgroundColor: "rgba(255,248,231,0.14)", borderColor: "rgba(255,248,231,0.32)" },
  matchLogButtonPressed: { transform: [{ scale: 0.94 }], opacity: 0.74 },
  matchLogButtonText: { color: APP_COLORS.cream, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  matchLogButtonTextCompact: { fontSize: 20, lineHeight: 21, marginTop: -2 },
  gameMenuModal: { flex: 1, justifyContent: "flex-end", padding: 14 },
  gameMenuBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(3,16,11,0.78)" },
  gameMenuSheet: { width: "100%", maxWidth: 500, maxHeight: "90%", alignSelf: "center", direction: "rtl", backgroundColor: "#0C3126", borderWidth: 1.5, borderColor: "rgba(227,179,65,0.42)", borderRadius: 24, padding: 18, shadowColor: "#000", shadowOpacity: 0.48, shadowRadius: 22, elevation: 14 },
  gameMenuHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(227,179,65,0.5)", alignSelf: "center", marginBottom: 14 },
  gameMenuTitle: { color: APP_COLORS.cream, fontSize: 19, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  gameMenuDescription: { color: APP_COLORS.mint, fontSize: 12.5, lineHeight: 18, textAlign: rtlTextAlign(), marginTop: 4, marginBottom: 14, writingDirection: "rtl" },
  gameMenuDivider: { height: 1, backgroundColor: "rgba(255,248,231,0.12)", marginVertical: 10 },
  matchAction: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, borderRadius: 15, paddingHorizontal: 13, paddingVertical: 9, borderWidth: 1, borderColor: "rgba(255,248,231,0.14)", marginTop: 8 },
  matchActionDefault: { backgroundColor: "rgba(255,248,231,0.06)", borderColor: "rgba(255,248,231,0.15)" },
  matchActionRestart: { backgroundColor: "rgba(227,179,65,0.12)", borderColor: "rgba(227,179,65,0.38)" },
  matchActionExit: { backgroundColor: "rgba(239,68,68,0.12)", borderColor: "rgba(248,113,113,0.35)" },
  matchActionDisabled: { backgroundColor: "rgba(255,248,231,0.04)", borderColor: "rgba(255,248,231,0.09)", opacity: 0.55 },
  matchActionIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,248,231,0.1)", alignItems: "center", justifyContent: "center" },
  matchActionIconGold: { backgroundColor: "rgba(227,179,65,0.18)" },
  matchActionIconRestart: { backgroundColor: "rgba(227,179,65,0.22)" },
  matchActionIconExit: { backgroundColor: "rgba(239,68,68,0.22)" },
  matchActionIconText: { color: APP_COLORS.goldPale, fontSize: 19, fontWeight: "900", lineHeight: 22 },
  matchActionIconTextExit: { color: "#FCA5A5" },
  matchActionContent: { flex: 1, alignItems: "flex-start" },
  matchActionTitle: { color: APP_COLORS.cream, fontSize: 14.5, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  matchActionTitleExit: { color: "#FCA5A5" },
  matchActionSubtitle: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  matchActionChevron: { color: "rgba(255,248,231,0.45)", fontSize: 22, fontWeight: "700", lineHeight: 24 },
  menuStatusPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: "rgba(255,248,231,0.1)", borderWidth: 1, borderColor: "rgba(255,248,231,0.2)" },
  menuStatusPillOn: { backgroundColor: "rgba(52,211,153,0.18)", borderColor: "rgba(52,211,153,0.5)" },
  menuStatusPillText: { color: APP_COLORS.mint, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  menuStatusPillTextOn: { color: "#6EE7B7" },
  gameMenuCancel: { minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,248,231,0.24)", backgroundColor: "rgba(255,248,231,0.06)", alignItems: "center", justifyContent: "center", marginTop: 14 },
  gameMenuCancelText: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  confirmationButtons: { flexDirection: "row", gap: 10, marginTop: 6 },
  confirmationCancel: { flex: 1, minHeight: 46, borderRadius: 14, backgroundColor: "rgba(255,248,231,0.1)", borderWidth: 1, borderColor: "rgba(255,248,231,0.22)", alignItems: "center", justifyContent: "center" },
  confirmationCancelText: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  confirmationDestructive: { flex: 1, minHeight: 46, borderRadius: 14, backgroundColor: "#B8463A", alignItems: "center", justifyContent: "center" },
  confirmationDestructiveText: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  confirmationRestart: { backgroundColor: APP_COLORS.gold },
  confirmationRestartText: { color: APP_COLORS.night },
  logSheet: { width: "100%", maxWidth: 540, maxHeight: "82%", alignSelf: "center", direction: "rtl", backgroundColor: APP_COLORS.cream, borderRadius: 26, padding: 20, shadowColor: "#000", shadowOpacity: 0.32, shadowRadius: 18, elevation: 12 },
  logSheetHeader: { flexDirection: arabicRow(), alignItems: "flex-start", justifyContent: "space-between", marginBottom: 14 },
  logSheetTitle: { color: APP_COLORS.ink, fontSize: 21, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  logSheetSubtitle: { color: "#63746C", fontSize: 12, marginTop: 3, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  logCloseButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#E8F0E9", alignItems: "center", justifyContent: "center" },
  logCloseButtonText: { color: APP_COLORS.ink, fontSize: 26, fontWeight: "700", lineHeight: 28 },
  logContent: { paddingBottom: 8 },
  logSectionTitle: { color: APP_COLORS.ink, fontSize: 15, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl", marginBottom: 8 },
  logTricksTitle: { marginTop: 20 },
  logEmpty: { color: "#718178", fontSize: 13, lineHeight: 20, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  logBidRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", minHeight: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: "#EDF5EF", marginBottom: 6 },
  logPlayer: { flex: 1, color: APP_COLORS.ink, fontSize: 13, fontWeight: "800", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  logBidValue: { color: APP_COLORS.ink, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  logPassValue: { color: "#8E594C" },
  logTrickCard: { borderRadius: 14, padding: 12, borderWidth: 1, borderColor: "#D6E6DB", backgroundColor: "#FAFCFA", marginBottom: 8 },
  logTrickWinner: { color: APP_COLORS.ink, fontSize: 13, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  logTrickPlays: { color: APP_COLORS.slate, fontSize: 12, lineHeight: 19, textAlign: rtlTextAlign(), marginTop: 5, writingDirection: "rtl" },
  logDoneButton: { minHeight: 48, borderRadius: 14, backgroundColor: APP_COLORS.ink, alignItems: "center", justifyContent: "center", marginTop: 12 },
  logDoneButtonText: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  promoCard: { flexDirection: arabicRow(), alignItems: "center", gap: 10, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11, borderWidth: 1, marginBottom: 4 },
  promoCardGold: { backgroundColor: "rgba(227,179,65,0.14)", borderColor: "rgba(227,179,65,0.55)" },
  promoCardEmerald: { backgroundColor: "rgba(22,98,74,0.34)", borderColor: "rgba(180,214,199,0.42)" },
  promoCardSapphire: { backgroundColor: "rgba(22,53,99,0.44)", borderColor: "rgba(182,204,228,0.46)" },
  promoCardIshraqa: { backgroundColor: "#F5ECD8", borderColor: "#D6A33A", borderWidth: 1, borderBottomWidth: 2.5 },
  promoCardWarning: { backgroundColor: "rgba(211,47,47,0.18)", borderColor: "rgba(245,152,146,0.5)" },
  promoCopy: { flex: 1, gap: 2, alignItems: "flex-end" },
  promoTitle: { color: APP_COLORS.goldPale, fontSize: 13.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  promoBody: { color: APP_COLORS.cream, fontSize: 12, lineHeight: 18, fontFamily: APP_FONTS.regular, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  promoCta: { minHeight: 36, borderRadius: 11, backgroundColor: APP_COLORS.gold, paddingHorizontal: 12, justifyContent: "center", alignItems: "center" },
  promoCtaText: { color: APP_COLORS.night, fontSize: 12, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  roundXpCard: { width: "100%", maxWidth: 340, flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12, backgroundColor: "rgba(9,34,27,0.68)", borderWidth: 1, borderColor: "rgba(227,179,65,0.42)", gap: 10 },
  roundXpCardSolo: { justifyContent: "center" },
  roundXpBadgeRow: { flexDirection: arabicRow(), alignItems: "center", gap: 6, flexShrink: 0 },
  roundXpPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: APP_COLORS.gold },
  roundXpPillText: { color: APP_COLORS.night, fontSize: 12, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "ltr" },
  roundXpEventPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: "rgba(227,179,65,0.18)", borderWidth: 1, borderColor: "rgba(227,179,65,0.55)" },
  roundXpEventText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "900", writingDirection: "ltr" },
  roundChallengeWrap: { flex: 1, gap: 4 },
  roundChallengeTop: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 6 },
  roundChallengeTitleRow: { flex: 1, flexDirection: arabicRow(), alignItems: "center", gap: 4 },
  roundChallengeTitle: { flex: 1, color: APP_COLORS.cream, fontSize: 11.5, fontWeight: "800", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  roundChallengeCount: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "800", writingDirection: "ltr" },
  roundChallengeTrack: { width: "100%", height: 4, borderRadius: 999, backgroundColor: "rgba(255,248,231,0.14)", overflow: "hidden", flexDirection: arabicRow() },
  roundChallengeFill: { height: "100%", borderRadius: 999, backgroundColor: APP_COLORS.gold },
  coachActionsRow: { width: "100%", maxWidth: 340, flexDirection: arabicRow(), gap: 8, marginTop: 10 },
  coachActionButton: { flex: 1, minHeight: 42, borderRadius: 13, borderWidth: 1, flexDirection: arabicRow(), alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 10 },
  coachActionText: { fontSize: 12.5, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
});
