import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, Platform } from "react-native";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigation, useRouter } from "expo-router";
import type { BottomTabNavigationOptions } from "@react-navigation/bottom-tabs";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useGame } from "@/lib/tarneeb/game-context";
import { useLocalRoom } from "@/lib/tarneeb/local-room-context";
import { useRtcRoom } from "@/lib/tarneeb/rtc-room-context";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";
import { cardLabel, getHandStrengths, hasCompletePlayerSeats, legalCards, suitName, suitStrength, suitSymbol } from "@/lib/tarneeb/engine";
import { effectiveCardBack, getThemePack } from "@/lib/tarneeb/themes";
import type { MatchState, Suit } from "@/lib/tarneeb/types";
import { GameTable } from "@/components/tarneeb/table";
import { CurvedCardHand } from "@/components/tarneeb/card-fan";
import { PwaInstallBanner } from "@/components/pwa-install-banner";
import * as Clipboard from "expo-clipboard";
import { exportTranscript, isTranscriptEnabled, syncTranscriptGame, transcriptLineCount } from "@/lib/tarneeb/match-transcript";import { LocalRoomSheet } from "@/components/tarneeb/local-room-sheet";
import { getBidGridLayout, getStrengthColumns, getSuitButtonSize } from "@/lib/tarneeb/responsive-layout";
import { getTabBarMetrics, isGamePhase } from "@/lib/tarneeb/tab-bar";
import { determineRoundOutcome } from "@/lib/tarneeb/round-outcome";
import { formatScoreChange } from "@/lib/tarneeb/score-display";
import { FINAL_TRICK_ADVANCE_MS, STANDARD_TRICK_ADVANCE_MS, isFinalTrickCompleted } from "@/lib/tarneeb/trick-advance";
import { ProgressionCard } from "@/components/tarneeb/progression-card";
import { ChallengesSheet } from "@/components/tarneeb/challenges-sheet";
import { CampaignSheet } from "@/components/tarneeb/campaign-sheet";
import { DailyPuzzleSheet } from "@/components/tarneeb/daily-puzzle-sheet";
import { LeaderboardSheet } from "@/components/tarneeb/leaderboard-sheet";
import { LevelUpModal } from "@/components/tarneeb/level-up-modal";
import { useCampaign } from "@/lib/tarneeb/campaign/campaign-context";
import { getCampaignStage, getNextCampaignStage } from "@/lib/tarneeb/campaign/stages";
import { buildCouncilLeaderboard } from "@/lib/tarneeb/leaderboard/council";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { usePuzzles } from "@/lib/tarneeb/puzzles/puzzle-context";

const SUITS: Suit[] = ["spades", "hearts", "clubs", "diamonds"];

export default function GameScreen() {
  const game = useGame();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const { level: progressionLevelInfo } = useProgression();
  const { state } = game;
  const [roomSheetVisible, setRoomSheetVisible] = useState(false);
  const [campaignVisible, setCampaignVisible] = useState(false);
  const navigation = useNavigation();
  const screenInsets = useSafeAreaInsets();
  // شاشات اللعب (مزايدة/حكم/طاولة/نتائج) تخفي شريط التبويب بالكامل عبر
  // خيارات التنقل المركزية — بلا مساحة محجوزة ولا طبقة شفافة.
  const tabBarHidden = isGamePhase(state.phase);
  const tabBarVisibleStyle = useMemo<BottomTabNavigationOptions["tabBarStyle"]>(() => {
    const metrics = getTabBarMetrics(Platform.OS === "web" ? 10 : Math.max(screenInsets.bottom, 8));
    return { height: metrics.height, paddingTop: metrics.paddingTop, paddingBottom: metrics.paddingBottom, backgroundColor: APP_COLORS.ink, borderTopColor: APP_COLORS.pine, direction: "rtl" };
  }, [screenInsets.bottom]);
  useEffect(() => {
    navigation.setOptions({ tabBarStyle: tabBarHidden ? { display: "none" } : tabBarVisibleStyle });
  }, [navigation, tabBarHidden, tabBarVisibleStyle]);
  const isNetworkMatch = state.matchMode === "localRoom";
  const rtcIsActive = isNetworkMatch && rtc.isActive;
  const hasPlayableSeats = state.phase === "home" || hasCompletePlayerSeats(state);
  const tableAction = useMemo(() => <View style={styles.tableActionRow}><MatchActions /></View>, []);
  const handleCardPress = useCallback((cardId: string) => {
    const localPlayer = state.players[0];
    if (!localPlayer || !Array.isArray(localPlayer.hand)) return;
    const card = localPlayer.hand.find((item) => item.id === cardId);
    if (card && legalCards(localPlayer.hand, state.trick).some((item) => item.id === card.id)) {
      if (rtcIsActive) rtc.requestCard(card.id);
      else if (isNetworkMatch) room.requestCard(card.id);
      else game.playHumanCard(card);
    }
  }, [game, isNetworkMatch, rtc, rtcIsActive, room, state]);

  const handleHumanEmote = useCallback((text: string, emoji: string) => {
    if (rtcIsActive) rtc.sendChat(text, emoji);
    else if (isNetworkMatch) room.sendChat(text, emoji);
  }, [isNetworkMatch, room, rtc, rtcIsActive]);

  const handleToggleChatMuted = useCallback(() => {
    game.updateSettings({ chatMuted: !game.settings.chatMuted });
  }, [game]);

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
    onNext: rtcIsActive ? rtc.requestNextTrick : isNetworkMatch ? room.requestNextTrick : game.nextTrick,
    canAdvance: !isNetworkMatch || (rtcIsActive ? rtc.role === "host" : room.role === "host"),
    enabled: game.settings.showTrickAdvanceNotice,
  });

  if (isNetworkMatch && room.status === "error" && !rtc.isActive) return <ConnectionLostScreen message={room.error ?? "تعذر متابعة الغرفة المحلية."} onReturn={() => { void room.leaveRoom(); game.exitMatch(); }} />;
  if (isNetworkMatch && rtc.role !== null && rtc.status === "error") return <ConnectionLostScreen message={rtc.error ?? "تعذر متابعة غرفة WebRTC."} onReturn={() => { void rtc.leaveRtcRoom().finally(() => game.exitMatch()); }} />;
  if (!hasPlayableSeats) return <StateRecoveryScreen />;
  if (state.phase === "home") {
    return (
      <>
        <Home
          onStart={game.startMatch}
          onLocal={() => setRoomSheetVisible(true)}
          onCampaign={() => setCampaignVisible(true)}
        />
        <LocalRoomSheet visible={roomSheetVisible} onClose={() => setRoomSheetVisible(false)} />
        <CampaignSheet
          visible={campaignVisible}
          onClose={() => setCampaignVisible(false)}
          onStartStage={(stageId) => {
            setCampaignVisible(false);
            game.startCampaignMatch(stageId);
          }}
        />
      </>
    );
  }
  if (state.phase === "bidding") return <Bidding />;
  if (state.phase === "trump") return <TrumpSelection />;
  if (state.phase === "roundResult") {
    return (
      <>
        <RoundResult onOpenCampaign={() => setCampaignVisible(true)} />
        <CampaignSheet
          visible={campaignVisible}
          onClose={() => setCampaignVisible(false)}
          onStartStage={(stageId) => {
            setCampaignVisible(false);
            game.startCampaignMatch(stageId);
          }}
        />
      </>
    );
  }

  return (
    <SafeAreaView edges={["top", "left", "right", "bottom"]} style={styles.safe}>
      <GameTable action={tableAction} fanCurve={game.settings.cardFanCurve} themePack={game.settings.themePack} cardFaceColor={game.settings.cardFaceColor} cardPipSize={game.settings.cardPipSize} cardEmblemSize={game.settings.cardEmblemSize} animationSpeed={game.settings.animationSpeed} tableTextSize={game.settings.tableTextSize} opponentCardDensity={game.settings.opponentCardDensity} showOpponentProfileCards={game.settings.showOpponentProfileCards} cardBackOverride={game.settings.cardBackOverride} state={state} onCardPress={handleCardPress} onHumanEmote={handleHumanEmote} remoteReaction={rtcIsActive ? rtc.latestChatMessage : isNetworkMatch ? room.latestChatMessage : null} chatMuted={game.settings.chatMuted} onToggleChatMuted={handleToggleChatMuted} onBubblePop={game.playBubblePop} campaignStageId={game.activeCampaignStageId} isNetworkMatch={isNetworkMatch} progressionLevel={progressionLevelInfo.level} bottomNoticeText={trickNoticeText} />
    </SafeAreaView>
  );
}

function StateRecoveryScreen() {
  return <SafeAreaView edges={TAB_SCREEN_SAFE_EDGES} style={[styles.safe, styles.recoveryScreen]}><Text style={styles.recoveryText}>نعيد تجهيز المباراة…</Text></SafeAreaView>;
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

function Home({ onStart, onLocal, onCampaign }: { onStart: () => void; onLocal: () => void; onCampaign: () => void }) {
  const router = useRouter();
  const { summary: campaignSummary } = useCampaign();
  const { dailyPuzzle, summary: puzzleSummary } = usePuzzles();
  const { state: progressionState } = useProgression();
  const { height } = useWindowDimensions();
  const [challengesVisible, setChallengesVisible] = useState(false);
  const [puzzleVisible, setPuzzleVisible] = useState(false);
  const [leaderboardVisible, setLeaderboardVisible] = useState(false);
  const councilRank = useMemo(
    () =>
      buildCouncilLeaderboard({
        displayName: "أنت",
        avatarKey: "male",
        avatarFrame: progressionState.avatarFrame,
        totalXp: progressionState.totalXp,
        streak: progressionState.streak,
      }).selfEntry.rank,
    [progressionState.avatarFrame, progressionState.totalXp, progressionState.streak],
  );
  const logoSize = Math.min(220, Math.max(164, Math.round(height * 0.275)));
  return (
    <>
    <SafeAreaView edges={["top", "left", "right", "bottom"]} style={styles.homeSafe}>
      <View style={styles.homeAccentOne} /><View style={styles.homeAccentTwo} />
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} style={styles.formScroll} contentContainerStyle={styles.homeContent}>
        {/* القسم العلوي: الشعار والسطر التعريفي */}
        <View style={styles.homeTop}>
          <View style={styles.homeUtilityRow}>
            <Text style={styles.homeEyebrow}>مجلس طرنيب</Text>
            <View style={styles.homeUtilityActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`فتح لوحة المتصدرين، مركزك رقم ${councilRank}`}
                activeOpacity={0.82}
                onPress={() => setLeaderboardVisible(true)}
                style={[styles.homeUtilityButton, styles.homeRankButton]}
              >
                <Text style={styles.homeUtilityIcon}>🏅</Text>
                <Text style={styles.homeUtilityText}>#{councilRank}</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="فتح حسابي" activeOpacity={0.82} onPress={() => router.push("/(tabs)/account")} style={styles.homeUtilityButton}>
                <Text style={styles.homeUtilityIcon}>◉</Text>
                <Text style={styles.homeUtilityText}>حسابي</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="فتح الإعدادات" activeOpacity={0.82} onPress={() => router.push("/(tabs)/settings")} style={styles.homeUtilityButton}>
                <Text style={styles.homeUtilityIcon}>⚙</Text>
                <Text style={styles.homeUtilityText}>إعدادات</Text>
              </TouchableOpacity>
            </View>
          </View>
          <Image source={require("@/assets/images/tarneeb-home-logo.png")} style={[styles.homeLogo, { width: logoSize, height: logoSize }]} resizeMode="contain" accessibilityLabel="شعار طرنيب" />
          <Text style={styles.homeWelcome}>جاهز للجولة القادمة؟</Text>
          <Text style={styles.subtitle}>اجمع اللطوش، ارفع الطلب، وكن أول من يصل إلى الهدف.</Text>
          <View style={styles.homeRoundPill} accessible accessibilityRole="text" accessibilityLabel="13 لطشة في كل جولة">
            <Text style={styles.homeRoundNumber}>١٣</Text>
            <Text style={styles.homeRoundLabel}>لطشة في كل جولة</Text>
          </View>
        </View>

        {/* القسم الأوسط: التقدّم ولغز اليوم وبطاقات الميزات */}
        <View style={styles.homeMiddle}>
          <PwaInstallBanner />
          <ProgressionCard onOpenChallenges={() => setChallengesVisible(true)} />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`فتح لغز اليوم: ${dailyPuzzle.title}`}
            activeOpacity={0.84}
            onPress={() => setPuzzleVisible(true)}
            style={[styles.dailyPuzzleBanner, puzzleSummary.dailySolved && styles.dailyPuzzleBannerSolved]}
          >
            <View style={styles.dailyPuzzleInfo}>
              <Text style={styles.dailyPuzzleTitle} numberOfLines={1}>
                🧩 لغز اليوم · {dailyPuzzle.title}
              </Text>
              <Text style={styles.dailyPuzzleHint} numberOfLines={1}>
                {puzzleSummary.solvedCount}/{puzzleSummary.totalPuzzles} محلول · 🔥 {puzzleSummary.streak} يوم
              </Text>
            </View>
            <Text style={[styles.dailyPuzzleBadge, puzzleSummary.dailySolved && styles.dailyPuzzleBadgeSolved]}>
              {puzzleSummary.dailySolved ? "تم الحل ✓" : "+40 XP"}
            </Text>
          </TouchableOpacity>
          <View style={styles.featureGrid}>
            <Feature label="4 لاعبين" text="فريقان متقابلان" value="4×2" />
            <Feature label="محلي" text="دون اتصال" value="📶" />
            <Feature label="هدف 31" text="قابل للتغيير" value="31" />
          </View>
        </View>

        {/* القسم السفلي: الإجراءات مثبتة أسفل الشاشة */}
        <View style={styles.homeFooter}>
          <PrimaryButton label="ابدأ مباراة جديدة" onPress={onStart} large />
          <View style={styles.secondaryActionRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="فتح رحلة المجلس طور الحملة"
              activeOpacity={0.82}
              onPress={onCampaign}
              style={[styles.localMatchButton, styles.secondaryActionCard, styles.campaignButton]}
            >
              <Text style={styles.localMatchButtonText}>🏆 رحلة المجلس</Text>
              <Text style={styles.localMatchButtonHint}>
                {campaignSummary.clearedStages}/{campaignSummary.totalStages} · ★ {campaignSummary.totalStars}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="لعب محلي عبر الشبكة"
              activeOpacity={0.82}
              onPress={onLocal}
              style={[styles.localMatchButton, styles.secondaryActionCard]}
            >
              <Text style={styles.localMatchButtonText}>لعب محلي</Text>
              <Text style={styles.localMatchButtonHint}>4 أجهزة · دون إنترنت</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.homeFootnote}>خصوم آليون بثلاثة أنماط لعب وإعدادات محفوظة على جهازك.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
    <ChallengesSheet visible={challengesVisible} onClose={() => setChallengesVisible(false)} />
    <DailyPuzzleSheet visible={puzzleVisible} onClose={() => setPuzzleVisible(false)} />
    <LeaderboardSheet visible={leaderboardVisible} onClose={() => setLeaderboardVisible(false)} />
    </>
  );
}

function ConnectionLostScreen({ message, onReturn }: { message: string; onReturn: () => void }) {
  return <SafeAreaView edges={["top", "left", "right"]} style={styles.safe}><View style={styles.centerPage}><Text style={styles.connectionKicker}>الغرفة المحلية</Text><Text style={styles.pageTitle}>انقطع الاتصال</Text><Text style={styles.connectionMessage}>{message}</Text><PrimaryButton label="العودة للرئيسية" onPress={onReturn} /></View></SafeAreaView>;
}

function MatchActions() {
  const game = useGame();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const [visible, setVisible] = useState(false);
  const [confirmation, setConfirmation] = useState<"restart" | "exit" | null>(null);
  const router = useRouter();
  const isRoomMatch = game.state.matchMode === "localRoom";
  const rtcIsRoomMatch = isRoomMatch && rtc.isActive;
  const canRestart = !isRoomMatch || (rtcIsRoomMatch ? rtc.role === "host" : room.role === "host");
  const isRestartConfirmation = confirmation === "restart";

  const close = () => {
    setConfirmation(null);
    setVisible(false);
  };
  const restart = () => {
    close();
    if (rtcIsRoomMatch) rtc.startRtcMatch();
    else if (isRoomMatch) room.startRoomMatch();
    else if (game.activeCampaignStageId) game.startCampaignMatch(game.activeCampaignStageId);
    else game.startMatch();
  };
  const exit = () => {
    close();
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

  return <><TouchableOpacity accessibilityRole="button" accessibilityLabel="خيارات المباراة" hitSlop={8} activeOpacity={0.82} onPress={() => setVisible(true)} style={styles.matchActionsButton}><Text style={styles.matchActionsButtonText}>⋮</Text></TouchableOpacity><Modal transparent visible={visible} animationType="fade" onRequestClose={close}><View style={styles.gameMenuModal}><Pressable accessibilityLabel="إغلاق خيارات المباراة" style={styles.gameMenuBackdrop} onPress={() => confirmation ? setConfirmation(null) : close()} />{confirmation ? <View style={styles.gameMenuSheet}><View style={styles.gameMenuHandle} /><Text style={styles.gameMenuTitle}>{isRestartConfirmation ? "إعادة بدء المباراة؟" : "العودة للرئيسية؟"}</Text><Text style={styles.gameMenuDescription}>{isRestartConfirmation ? (isRoomMatch ? "ستبدأ مباراة جديدة لجميع لاعبي الغرفة وستعود النقاط إلى الصفر." : "سيجري توزيع أوراق جديدة وستعود نقاط الفريقين إلى الصفر.") : (isRoomMatch ? "ستغادر الغرفة المحلية ولن تستطيع متابعة هذه المباراة من هذا الجهاز." : "ستنهي المباراة الحالية وسيُحذف التقدم المحفوظ لهذه المباراة.")}</Text><View style={styles.confirmationButtons}><TouchableOpacity activeOpacity={0.82} onPress={() => setConfirmation(null)} style={styles.confirmationCancel}><Text style={styles.confirmationCancelText}>إلغاء</Text></TouchableOpacity><TouchableOpacity activeOpacity={0.82} onPress={isRestartConfirmation ? restart : exit} style={styles.confirmationDestructive}><Text style={styles.confirmationDestructiveText}>{isRestartConfirmation ? "إعادة البدء" : "إنهاء المباراة"}</Text></TouchableOpacity></View></View> : <View style={styles.gameMenuSheet}><View style={styles.gameMenuHandle} /><Text style={styles.gameMenuTitle}>خيارات المباراة</Text><Text style={styles.gameMenuDescription}>تحكم في المباراة الحالية من دون مغادرة الطاولة.</Text>{canRestart ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="إعادة بدء المباراة" activeOpacity={0.82} onPress={() => setConfirmation("restart")} style={[styles.matchAction, styles.matchActionRestart]}><View style={styles.matchActionIcon}><Text style={styles.matchActionIconText}>↻</Text></View><View style={styles.matchActionContent}><Text style={styles.matchActionTitle}>إعادة بدء المباراة</Text><Text style={styles.matchActionSubtitle}>توزيع جديد وتصفير النقاط</Text></View></TouchableOpacity> : <View style={[styles.matchAction, styles.matchActionDisabled]}><View style={styles.matchActionIcon}><Text style={styles.matchActionIconText}>↻</Text></View><View style={styles.matchActionContent}><Text style={styles.matchActionTitle}>إعادة بدء المباراة</Text><Text style={styles.matchActionSubtitle}>متاح للمضيف فقط</Text></View></View>}<TouchableOpacity accessibilityRole="button" accessibilityLabel="إنهاء المباراة والعودة للرئيسية" activeOpacity={0.82} onPress={() => setConfirmation("exit")} style={[styles.matchAction, styles.matchActionExit]}><View style={styles.matchActionIcon}><Text style={styles.matchActionIconText}>⌂</Text></View><View style={styles.matchActionContent}><Text style={styles.matchActionTitle}>إنهاء المباراة</Text><Text style={styles.matchActionSubtitle}>العودة إلى الشاشة الرئيسية</Text></View></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel="الإعدادات" activeOpacity={0.82} onPress={() => { close(); router.push("/settings"); }} style={[styles.matchAction]}><View style={styles.matchActionIcon}><Text style={styles.matchActionIconText}>⚙</Text></View><View style={styles.matchActionContent}><Text style={styles.matchActionTitle}>الإعدادات</Text><Text style={styles.matchActionSubtitle}>أحجام الرموز والمظهر والطاولة</Text></View></TouchableOpacity><TouchableOpacity activeOpacity={0.82} onPress={close} style={styles.gameMenuCancel}><Text style={styles.gameMenuCancelText}>إلغاء</Text></TouchableOpacity></View>}</View></Modal></>;
}

function MatchLogButton({ compact = false }: { compact?: boolean }) {
  const { state } = useGame();
  const [visible, setVisible] = useState(false);
  const legacyBids = state.bidding.bids.map((entry) => ({ ...entry, playerName: state.players.find((player) => player.id === entry.playerId)?.name ?? `اللاعب ${entry.playerId + 1}` }));
  const bids = state.matchLog?.bids ?? legacyBids;
  const tricks = state.matchLog?.tricks ?? [];

  return <><TouchableOpacity accessibilityRole="button" accessibilityLabel="عرض سجل الجولة الحالية" activeOpacity={0.82} hitSlop={TOUCH_SLOP} onPress={() => setVisible(true)} style={[styles.matchLogButton, compact && styles.matchLogButtonCompact]}><Text style={[styles.matchLogButtonText, compact && styles.matchLogButtonTextCompact]}>{compact ? "☷" : "سجل المزايدات واللطوش"}</Text></TouchableOpacity><Modal transparent visible={visible} animationType="slide" onRequestClose={() => setVisible(false)}><View style={styles.gameMenuModal}><Pressable accessibilityLabel="إغلاق سجل الجولة الحالية" style={styles.gameMenuBackdrop} onPress={() => setVisible(false)} /><View style={styles.logSheet}><View style={styles.gameMenuHandle} /><View style={styles.logSheetHeader}><View><Text style={styles.logSheetTitle}>سجل الجولة الحالية</Text><Text style={styles.logSheetSubtitle}>الجولة {state.round} · المزايدات واللطوش المحسومة</Text></View><TouchableOpacity accessibilityLabel="إغلاق" activeOpacity={0.82} hitSlop={TOUCH_SLOP} onPress={() => setVisible(false)} style={styles.logCloseButton}><Text style={styles.logCloseButtonText}>×</Text></TouchableOpacity></View><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.logContent}><Text style={styles.logSectionTitle}>المزايدات</Text>{bids.length === 0 ? <Text style={styles.logEmpty}>لم تُسجّل مزايدات بعد.</Text> : bids.map((entry, index) => <View key={`${entry.playerId}-${index}`} style={styles.logBidRow}><Text style={styles.logPlayer}>{entry.playerName}</Text><Text style={[styles.logBidValue, entry.bid === null && styles.logPassValue]}>{entry.bid === null ? "مرّر" : `طلب ${entry.bid}`}</Text></View>)}<Text style={[styles.logSectionTitle, styles.logTricksTitle]}>اللطوش</Text>{tricks.length === 0 ? <Text style={styles.logEmpty}>ستظهر اللطوش المكتملة بعد حسم كل لطش.</Text> : [...tricks].reverse().map((entry) => <View key={entry.trickNumber} style={styles.logTrickCard}><Text style={styles.logTrickWinner}>اللطش {entry.trickNumber} · فاز {entry.winnerName}</Text><Text style={styles.logTrickPlays}>{entry.plays.map((play) => `${play.playerName}: ${cardLabel(play.card)}`).join(" · ")}</Text></View>)}</ScrollView><TouchableOpacity activeOpacity={0.82} onPress={() => setVisible(false)} style={styles.logDoneButton}><Text style={styles.logDoneButtonText}>العودة للمباراة</Text></TouchableOpacity></View></View></Modal></>;
}

function Feature({ label, text, value }: { label: string; text: string; value: string }) {
  return (
    <View style={styles.feature}>
      <Text style={styles.featureValue}>{value}</Text>
      <Text style={styles.featureValueLabel}>{label}</Text>
      <Text style={styles.featureText}>{text}</Text>
    </View>
  );
}

function Bidding() {
  const game = useGame();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const { state } = game;
  const activeThemePack = getThemePack(game.settings.themePack);
  const activeCardBack = effectiveCardBack(activeThemePack, game.settings.cardBackOverride);
  const activeCardFace = activeThemePack.cardFace;
  const highest = state.bidding.highestBid;
  const minBid = (highest ?? 6) + 1;
  const isHumanTurn = state.bidding.currentPlayer === 0;
  // يد اللاعب ثابتة المرجع طوال المزايدة (submitBid لا يمس الأوراق)،
  // فالقوة المحسوبة والمخطط يُعاد استخدامهما عبر كل re-render بدل إعادة الحساب.
  const biddingHand = state.players[0].hand;
  const strengths = useMemo(() => getHandStrengths(biddingHand), [biddingHand]);
  const strongest = useMemo(() => [...strengths].sort((a, b) => b.score - a.score)[0], [strengths]);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const bidLayout = getBidGridLayout(width);
  return (
    <SafeAreaView edges={TAB_SCREEN_SAFE_EDGES} style={styles.safe}>
      <ScrollView style={styles.formScroll} contentContainerStyle={[styles.scrollContent, { paddingBottom: getTabScreenBottomPadding(insets.bottom, 34) }]}>
        <RoundHeader round={state.round} label="المزايدة" action={<View style={styles.headerActionRow}><MatchLogButton compact /><MatchActions /></View>} />
        <View style={styles.biddingStatusCard}>
          <View style={styles.biddingStatusRow}>
            <View style={styles.highestBidBox}>
              <Text style={styles.highestBidLabel}>العرض الأعلى</Text>
              <Text style={styles.highestBidNumber}>{highest ?? "—"}</Text>
              <Text style={styles.highestBidOwner} numberOfLines={1}>
                {highest === null ? "لا يوجد عرض" : state.players[state.bidding.highestBidder!].name}
              </Text>
            </View>
            <View style={styles.biddingPlayersList}>
              {state.players.map((player) => (
                <View
                  key={player.id}
                  style={[
                    styles.playerChipCompact,
                    state.bidding.currentPlayer === player.id && styles.playerChipActive,
                    !state.bidding.activeSeats[player.id] && styles.playerChipPassed,
                  ]}
                >
                  <Text
                    style={[
                      styles.playerChipText,
                      state.bidding.currentPlayer === player.id && styles.playerChipTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {player.name}
                  </Text>
                  <Text style={styles.playerChipSub}>
                    {state.bidding.activeSeats[player.id]
                      ? state.bidding.currentPlayer === player.id
                        ? "دوره"
                        : "انتظار"
                      : "مرّ"}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>
        <View style={styles.biddingHand} accessibilityLabel="أوراقك الحالية للمزايدة">
          <View style={styles.biddingHandHeader}>
            <View>
              <Text style={styles.biddingHandTitle}>أوراقك للمزايدة</Text>
              <Text style={styles.biddingHandHint}>اسحب لمراجعة أوراقك</Text>
            </View>
            <Text style={styles.biddingHandCount}>{state.players[0].hand.length} ورقة</Text>
          </View>
          <CurvedCardHand
            cards={state.players[0].hand}
            compactLayout
            interactive={false}
            curveStrength={game.settings.cardFanCurve}
            cardBackPattern={activeCardBack}
            cardFace={activeCardFace}
            pipSize={game.settings.cardPipSize}
            emblemSize={game.settings.cardEmblemSize}
            animationSpeed={game.settings.animationSpeed}
            accessibilityLabel="أوراقك الحالية مرتبة ضمن قوس متساوٍ للمزايدة"
          />
        </View>
        <View style={styles.biddingActionPanel}>
          <Text style={styles.sectionTitle}>{isHumanTurn ? "اختر طلبك" : `دور ${state.players[state.bidding.currentPlayer]?.name ?? "الخصم"}`}</Text>
          <Text style={styles.sectionText}>
            {isHumanTurn
              ? minBid <= 13
                ? `يمكنك المزايدة من ${minBid} إلى 13 أو التمرير:`
                : "وصل العرض إلى الحد الأقصى (13)"
              : "يفكر الخصم في المزايدة…"}
          </Text>
          <View style={styles.bidGrid}>
            {(() => {
              const bids = Array.from({ length: Math.max(0, 13 - minBid + 1) }, (_, i) => minBid + i);
              const half = Math.ceil(bids.length / 2);
              const rows = [bids.slice(0, half), bids.slice(half)];
              return rows.map((row, ri) => (
                <View key={ri} style={styles.bidGridRow}>
                  {row.map((bid) => (
                    <NumberButton
                      key={bid}
                      label={String(bid)}
                      width={bidLayout.buttonWidth}
                      disabled={!isHumanTurn}
                       onPress={() => (state.matchMode === "localRoom" && rtc.isActive ? rtc.requestBid(bid) : state.matchMode === "localRoom" ? room.requestBid(bid) : game.submitHumanBid(bid))}

                    />
                  ))}
                </View>
              ));
            })()}
          </View>
          <TouchableOpacity
            activeOpacity={0.82}
            disabled={!isHumanTurn}
             onPress={() => (state.matchMode === "localRoom" && rtc.isActive ? rtc.requestBid(null) : state.matchMode === "localRoom" ? room.requestBid(null) : game.submitHumanBid(null))}

            style={[
              styles.secondaryButton,
              !isHumanTurn && styles.buttonDisabled,
            ]}
          >
            <Text style={styles.secondaryButtonText}>مرّر (تمرير الدور)</Text>
          </TouchableOpacity>
        </View>
        {game.settings.showStrengthIndicator && (
          <View style={styles.strengthPanel} accessibilityLabel="مؤشر قوة أنواع أوراقك">
            <View style={styles.strengthHeader}>
              <View>
                <View style={styles.strengthTitleRow}>
                  <Text style={styles.strengthTitle}>قوة الأنواع</Text>
                  <StrengthInfoButton />
                </View>
                <Text style={styles.strengthDescription}>تُحسب من عدد الأوراق وA وK وQ وJ و10</Text>
              </View>
              <Text style={styles.strengthSuggestion}>الأقوى: {suitName(strongest.suit)}</Text>
            </View>
            <View style={styles.strengthGrid}>
              {strengths.map((strength) => (
                <SuitStrengthCard key={strength.suit} width={width} {...strength} />
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function TrumpSelection() {
  const game = useGame();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const { state } = game;
  const activeThemePack = getThemePack(game.settings.themePack);
  const activeCardBack = effectiveCardBack(activeThemePack, game.settings.cardBackOverride);
  const activeCardFace = activeThemePack.cardFace;
  const humanIsBidder = state.bidding.highestBidder === 0;
  const trumpHand = state.players[0].hand;
  const strengths = useMemo(() => getHandStrengths(trumpHand), [trumpHand]);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const suitSize = getSuitButtonSize(width);
  // اختيار الخصم المعلن (يظهر مظللًا نحو ثانية قبل إرساله وانتقال الطور).
  const revealedSuit = game.pendingTrump?.suit ?? null;
  const revealerName = game.pendingTrump ? (state.players[game.pendingTrump.playerId]?.name ?? null) : null;
  // صاحب الطلب: الشريك هو مقعد 2 (نفس فريق المقعد 0)، وغيره خصم.
  const bidderSeat = state.bidding.highestBidder;
  const bidderIsPartner = bidderSeat !== null && bidderSeat !== 0 && bidderSeat % 2 === 0;
  return (
    <SafeAreaView edges={TAB_SCREEN_SAFE_EDGES} style={styles.safe}>
      <ScrollView style={styles.formScroll} contentContainerStyle={[styles.trumpContent, { paddingBottom: getTabScreenBottomPadding(insets.bottom, 24) }]}>
        <View style={styles.trumpTopBar}><View style={styles.headerActionRow}><MatchLogButton compact /><MatchActions /></View></View>
        <Text style={styles.trumpBidKicker}>الطلب {state.bidding.highestBid}</Text>
        <Text style={styles.pageTitle}>{humanIsBidder ? "اختر الطرنيب" : bidderIsPartner ? "يختار شريكك الطرنيب" : "يختار الخصم الطرنيب"}</Text>
        <Text style={styles.pageSubtitle}>{humanIsBidder ? "حدد النوع الذي يمنح فريقك أفضل فرصة للفوز باللطوش." : `${state.players[state.bidding.highestBidder!].name} يراجع أوراقه…`}</Text>
        {revealedSuit !== null && revealerName !== null && (
          <Text style={styles.trumpRevealText} accessibilityRole="alert" accessibilityLiveRegion="polite">
            {revealerName} اختار {suitName(revealedSuit)}
          </Text>
        )}
        {humanIsBidder && (
          <View style={styles.biddingHand} accessibilityLabel="أوراقك لاختيار الطرنيب">
          <View style={styles.biddingHandHeader}>
            <View>
              <Text style={styles.biddingHandTitle}>أوراقك</Text>
              <Text style={styles.biddingHandHint}>راجع أوراقك قبل اختيار النوع</Text>
            </View>
            <Text style={styles.biddingHandCount}>{state.players[0].hand.length} ورقة</Text>
          </View>
          <CurvedCardHand
            cards={state.players[0].hand}
            compactLayout
            interactive={false}
            curveStrength={game.settings.cardFanCurve}
            cardBackPattern={activeCardBack}
            cardFace={activeCardFace}
            pipSize={game.settings.cardPipSize}
            emblemSize={game.settings.cardEmblemSize}
            animationSpeed={game.settings.animationSpeed}
            accessibilityLabel="أوراقك الحالية مرتبة ضمن قوس متساوٍ لاختيار الطرنيب"
          />
        </View>
        )}
        {humanIsBidder && game.settings.showStrengthIndicator && <View style={styles.trumpStrengthPanel}><View style={styles.strengthTitleRow}><Text style={styles.trumpStrengthTitle}>مؤشر قوة أوراقك</Text><StrengthInfoButton /></View><View style={styles.strengthGrid}>{strengths.map((strength) => <SuitStrengthCard key={strength.suit} width={width} {...strength} />)}</View></View>}
        <View style={styles.suitGrid}>{SUITS.map((suit) => <TouchableOpacity key={suit} activeOpacity={0.82} disabled={!humanIsBidder} onPress={() => state.matchMode === "localRoom" && rtc.isActive ? rtc.requestTrump(suit) : state.matchMode === "localRoom" ? room.requestTrump(suit) : game.selectHumanTrump(suit)} style={[styles.suitButton, { width: suitSize.width, height: suitSize.height }, !humanIsBidder && revealedSuit !== suit && styles.buttonDisabled, revealedSuit === suit && styles.suitButtonSelected]}><Text style={[styles.suitSymbol, (suit === "hearts" || suit === "diamonds") && styles.suitRed]}>{suitSymbol(suit)}</Text><Text style={styles.suitName}>{suitName(suit)}</Text></TouchableOpacity>)}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

function RoundResult({ onOpenCampaign }: { onOpenCampaign: () => void }) {
  const game = useGame();
  const room = useLocalRoom();
  const rtc = useRtcRoom();
  const { state } = game;
  const summary = state.roundSummary!;
  const activeStage = game.activeCampaignStageId ? getCampaignStage(game.activeCampaignStageId) : null;
  const nextStage = activeStage ? getNextCampaignStage(activeStage.id) : null;
  const campaignOutcome = activeStage && game.lastCampaignOutcome?.stageId === activeStage.id
    ? game.lastCampaignOutcome
    : null;
  const matchWinner = state.scores[0] >= state.targetScore ? "فريقك" : state.scores[1] >= state.targetScore ? "الفريق المنافس" : null;
  const outcome = determineRoundOutcome({
    bidderTeam: summary.bidderTeam,
    madeContract: summary.madeContract,
    bid: summary.bid,
    roundTricks: summary.roundTricks,
    scoreChange: summary.scoreChange,
    matchWinner,
  });
  const [exitConfirmationVisible, setExitConfirmationVisible] = useState(false);
  const isRoomMatch = state.matchMode === "localRoom";
  const rtcIsRoomMatch = isRoomMatch && rtc.isActive;
  const canRestart = !isRoomMatch || (rtcIsRoomMatch ? rtc.role === "host" : room.role === "host");
  const insets = useSafeAreaInsets();
  const restart = () => {
    if (rtcIsRoomMatch) rtc.startRtcMatch();
    else if (isRoomMatch) room.startRoomMatch();
    else if (activeStage) game.startCampaignMatch(activeStage.id);
    else game.startMatch();
  };
  const exit = () => {
    setExitConfirmationVisible(false);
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
    <SafeAreaView edges={TAB_SCREEN_SAFE_EDGES} style={styles.safe}>
      <ScrollView style={styles.formScroll} contentContainerStyle={[styles.resultContent, { paddingBottom: getTabScreenBottomPadding(insets.bottom, 24) }]}>
        {activeStage && (
          <View style={styles.campaignStagePill}>
            <Text style={styles.campaignStagePillText}>
              {activeStage.boss ? "👑 " : "🏆 "}رحلة المجلس · المرحلة {activeStage.index}: {activeStage.title}
            </Text>
          </View>
        )}
        <Text style={styles.kicker}>نهاية الجولة {state.round}</Text>
        <View style={[styles.resultBadge, outcome.isWin ? styles.resultBadgeWin : styles.resultBadgeLose]}>
          <Text style={styles.resultBadgeIcon}>{outcome.badge}</Text>
          <Text style={[styles.resultBadgeLabel, outcome.isWin ? styles.resultBadgeLabelWin : styles.resultBadgeLabelLose]}>{outcome.badgeText}</Text>
        </View>
        <Text style={styles.pageTitle}>{outcome.title}</Text>
        <Text style={styles.pageSubtitle}>{outcome.subtitle}</Text>
        {matchWinner && campaignOutcome && (
          <View style={[styles.campaignOutcomeCard, campaignOutcome.won && styles.campaignOutcomeCardWin]}>
            <Text style={styles.campaignStarsDisplay}>
              {"★".repeat(campaignOutcome.starsEarned)}{"☆".repeat(3 - campaignOutcome.starsEarned)}
            </Text>
            <Text style={styles.campaignOutcomeTitle}>
              {campaignOutcome.completedCampaignNow
                ? "🏆 أتممت رحلة المجلس وفتحت لقب «بطل المجلس»!"
                : campaignOutcome.won
                  ? campaignOutcome.unlockedNextStageId
                    ? "تم فتح المرحلة التالية في رحلة المجلس!"
                    : "انتصار رائع في هذه المرحلة!"
                  : "حاول مجددًا لتجاوز هذه المرحلة"}
            </Text>
            {campaignOutcome.xpAwarded > 0 && (
              <Text style={styles.campaignXpBadge}>+{campaignOutcome.xpAwarded} XP مكافأة المرحلة</Text>
            )}
          </View>
        )}
        <View style={[styles.finalScore, outcome.isWin ? styles.finalScoreWin : styles.finalScoreLose]}><ScoreBlock label="فريقك" score={state.scores[0]} change={summary.scoreChange[0]} /><View style={styles.scoreDivider} /><ScoreBlock label="الخصم" score={state.scores[1]} change={summary.scoreChange[1]} /></View>
        <View style={styles.roundLogRow}><MatchLogButton /></View>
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
            <Text style={styles.campaignMapButtonText}>خريطة رحلة المجلس</Text>
          </TouchableOpacity>
        )}
        {!matchWinner && (isRoomMatch && (rtcIsRoomMatch ? rtc.role !== "host" : room.role !== "host") ? <Text style={styles.collectionWait}>بانتظار المضيف للمتابعة</Text> : <PrimaryButton label="الجولة التالية" onPress={rtcIsRoomMatch ? rtc.requestNextRound : isRoomMatch ? room.requestNextRound : game.nextRound} />)}
        <View style={styles.roundShortcutRow}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="إعادة اللعب مباشرة" activeOpacity={0.82} disabled={!canRestart} onPress={restart} style={[styles.roundShortcut, styles.roundShortcutReplay, !canRestart && styles.roundShortcutDisabled]}><Text style={styles.roundShortcutIcon}>↻</Text><View><Text style={styles.roundShortcutTitle}>إعادة اللعب</Text><Text style={styles.roundShortcutHint}>{canRestart ? (activeStage ? "إعادة هذه المرحلة" : "مباراة جديدة فورًا") : "للمضيف فقط"}</Text></View></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="خروج سريع من المباراة" activeOpacity={0.82} onPress={() => setExitConfirmationVisible(true)} style={[styles.roundShortcut, styles.roundShortcutExit]}><Text style={styles.roundShortcutIcon}>⌂</Text><View><Text style={styles.roundShortcutTitle}>خروج سريع</Text><Text style={styles.roundShortcutHint}>العودة للرئيسية</Text></View></TouchableOpacity>
        </View>
        <DevTranscriptGate />
      </ScrollView>
      <Modal transparent visible={exitConfirmationVisible} animationType="fade" onRequestClose={() => setExitConfirmationVisible(false)}><View style={styles.gameMenuModal}><Pressable accessibilityLabel="إلغاء الخروج" style={styles.gameMenuBackdrop} onPress={() => setExitConfirmationVisible(false)} /><View style={styles.gameMenuSheet}><View style={styles.gameMenuHandle} /><Text style={styles.gameMenuTitle}>إنهاء المباراة؟</Text><Text style={styles.gameMenuDescription}>{isRoomMatch ? "ستغادر الغرفة المحلية ولن تستطيع متابعة هذه المباراة من هذا الجهاز." : "ستنهي المباراة الحالية وسيُحذف التقدم المحفوظ لهذه المباراة."}</Text><View style={styles.confirmationButtons}><TouchableOpacity activeOpacity={0.82} onPress={() => setExitConfirmationVisible(false)} style={styles.confirmationCancel}><Text style={styles.confirmationCancelText}>إلغاء</Text></TouchableOpacity><TouchableOpacity activeOpacity={0.82} onPress={exit} style={styles.confirmationDestructive}><Text style={styles.confirmationDestructiveText}>إنهاء المباراة</Text></TouchableOpacity></View></View></View></Modal>
      <LevelUpModal />
    </SafeAreaView>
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
        style={[styles.roundShortcut, styles.roundShortcutReplay]}
      >
        <Text style={styles.roundShortcutIcon}>⧉</Text>
        <View>
          <Text style={styles.roundShortcutTitle}>{copied ? "تم النسخ ✓" : "نسخ سجل المباراة (تطوير)"}</Text>
          <Text style={styles.roundShortcutHint}>{count} سطرًا: طلبات ولمّات وحوار</Text>
        </View>
      </TouchableOpacity>
    </View>
  );
}

function RoundHeader({ round, label, action }: { round: number; label: string; action?: ReactNode }) {
  return <View style={styles.roundHeader}><Text style={styles.roundBrand}>طرنيب</Text><View><Text style={styles.roundNumber}>الجولة {round}</Text><Text style={styles.roundLabel}>{label}</Text></View>{action}</View>;
}

function ScoreBlock({ label, score, change }: { label: string; score: number; change: number }) {
  const formattedChange = formatScoreChange(change);
  return <View style={styles.scoreBlock}><Text style={styles.scoreBlockLabel}>{label}</Text><Text style={styles.scoreBlockValue}>{score}</Text>{formattedChange !== null ? <Text style={[styles.scoreChange, change < 0 && styles.negativeChange]}>{formattedChange}</Text> : <Text style={[styles.scoreChange, styles.hiddenChange]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{"\u00A0"}</Text>}</View>;
}

function PrimaryButton({ label, onPress, large = false }: { label: string; onPress: () => void; large?: boolean }) {
  return <TouchableOpacity activeOpacity={0.82} onPress={onPress} style={[styles.primaryButton, large && styles.primaryButtonLarge]}><Text style={styles.primaryButtonText}>{label}</Text></TouchableOpacity>;
}

function NumberButton({ label, disabled, onPress, width }: { label: string; disabled: boolean; onPress: () => void; width?: number }) {
  return (
    <TouchableOpacity
      activeOpacity={0.82}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.numberButton,
        width !== undefined && { width },
        disabled && styles.numberButtonDisabled,
        disabled && styles.buttonDisabled,
      ]}
    >
      <Text style={[styles.numberText, disabled && styles.numberTextDisabled]}>{label}</Text>
    </TouchableOpacity>
  );
}

function StrengthInfoButton() {
  const [visible, setVisible] = useState(false);
  return <><TouchableOpacity accessibilityRole="button" accessibilityLabel="شرح احتساب قوة الأنواع" activeOpacity={0.82} hitSlop={TOUCH_SLOP} onPress={() => setVisible(true)} style={styles.infoButton}><Text style={styles.infoButtonText}>i</Text></TouchableOpacity><Modal transparent visible={visible} animationType="fade" onRequestClose={() => setVisible(false)}><View style={styles.infoModal}><Pressable accessibilityLabel="إغلاق الشرح" style={styles.infoBackdrop} onPress={() => setVisible(false)} /><View style={styles.infoSheet}><View style={styles.infoSheetHeader}><View><Text style={styles.infoTitle}>كيف نحسب قوة النوع؟</Text><Text style={styles.infoIntro}>هذا مؤشر إرشادي يساعدك على مقارنة أنواع يدك قبل اختيار الطرنيب.</Text></View><TouchableOpacity accessibilityLabel="إغلاق" activeOpacity={0.82} hitSlop={TOUCH_SLOP} onPress={() => setVisible(false)} style={styles.infoClose}><Text style={styles.infoCloseText}>×</Text></TouchableOpacity></View><View style={styles.infoSection}><Text style={styles.infoSectionTitle}>أولًا: عدد الأوراق</Text><Text style={styles.infoBody}>كل ورقة من النوع تضيف نقطتين. ويُضاف +2 عند امتلاك 5 أو 6 أوراق، و+4 عند امتلاك 7 أوراق أو أكثر.</Text></View><View style={styles.infoSection}><Text style={styles.infoSectionTitle}>ثانيًا: الأوراق العالية</Text><View style={styles.rankPoints}><Text style={styles.rankPoint}>A = 5</Text><Text style={styles.rankPoint}>K = 4</Text><Text style={styles.rankPoint}>Q = 3</Text><Text style={styles.rankPoint}>J = 2</Text><Text style={styles.rankPoint}>10 = 1</Text></View></View><View style={styles.infoLevels}><Text style={styles.infoLevelsTitle}>المستويات</Text><Text style={styles.infoLevel}>محدود: أقل من 10</Text><Text style={styles.infoLevel}>متوسط: من 10 إلى 17</Text><Text style={styles.infoLevel}>قوي: 18 فأكثر</Text></View><Text style={styles.infoFootnote}>الأشرطة الخمسة تلخص إجمالي القوة بصريًا؛ وهي ليست ضمانًا للفوز، بل أداة للمقارنة بين الأنواع.</Text><TouchableOpacity activeOpacity={0.82} onPress={() => setVisible(false)} style={styles.infoDone}><Text style={styles.infoDoneText}>فهمت</Text></TouchableOpacity></View></View></Modal></>;
}

const SuitStrengthCard = memo(function SuitStrengthCard({ suit, count, highCount, bars, label, width }: ReturnType<typeof suitStrength> & { width: number }) {
  const red = suit === "hearts" || suit === "diamonds";
  const columns = getStrengthColumns(width);
  return <View style={[styles.strengthCard, { flexBasis: columns === 2 ? "47%" : "100%", flexGrow: 1 }]}><View style={styles.strengthCardTop}><Text style={[styles.strengthSuit, red && styles.strengthSuitRed]}>{suitSymbol(suit)}</Text><Text style={styles.strengthSuitName}>{suitName(suit)}</Text><Text style={[styles.strengthLabel, label === "قوي" && styles.strengthLabelStrong, label === "محدود" && styles.strengthLabelLow]}>{label}</Text></View><View style={styles.strengthBars}>{Array.from({ length: 5 }, (_, index) => <View key={index} style={[styles.strengthBar, index < bars && styles.strengthBarActive]} />)}</View><Text style={styles.strengthDetail}>{count} أوراق · {highCount} عالية</Text></View>;
});

const styles = StyleSheet.create({
  recoveryScreen: { alignItems: "center", justifyContent: "center" },
  recoveryText: { color: APP_COLORS.cream, fontSize: 17, fontWeight: "700", writingDirection: "rtl" },
  safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  homeSafe: { flex: 1, backgroundColor: APP_COLORS.ink, overflow: "hidden", direction: "ltr" },
  homeContent: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 14, paddingBottom: 12, alignItems: "center", justifyContent: "space-between" },
  homeTop: { width: "100%", alignItems: "center" },
  homeUtilityRow: { width: "100%", flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", marginBottom: 2 },
  homeEyebrow: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "900", writingDirection: "rtl" },
  homeUtilityActions: { flexDirection: arabicRow(), gap: 7 },
  homeUtilityButton: { minHeight: 36, flexDirection: arabicRow(), alignItems: "center", gap: 5, paddingHorizontal: 9, borderRadius: 11, backgroundColor: "rgba(255,248,231,0.07)", borderWidth: 1, borderColor: "rgba(255,248,231,0.16)" },
  homeRankButton: { backgroundColor: "rgba(227,179,65,0.14)", borderColor: "rgba(227,179,65,0.45)" },
  homeUtilityIcon: { color: APP_COLORS.gold, fontSize: 13, fontWeight: "900" },
  homeUtilityText: { color: APP_COLORS.mintPale, fontSize: 10, fontWeight: "800", writingDirection: "rtl" },
  homeMiddle: { width: "100%", alignItems: "center", gap: 10 },
  homeFooter: { width: "100%", alignItems: "stretch" },
  homeLogo: { width: 220, height: 220, marginBottom: 6 },
  homeAccentOne: { position: "absolute", width: 300, height: 300, borderRadius: 150, backgroundColor: APP_COLORS.pine, right: -120, top: -120 },
  homeAccentTwo: { position: "absolute", width: 180, height: 180, borderRadius: 90, backgroundColor: "rgba(227,179,65,0.05)", borderWidth: 1, borderColor: "rgba(227,179,65,0.18)", left: 40, bottom: 120 },
  homeWelcome: { color: APP_COLORS.goldPale, fontSize: 18, lineHeight: 24, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "center", writingDirection: "rtl" },
  subtitle: { color: APP_COLORS.cream, fontSize: 15, lineHeight: 23, fontWeight: "700", textAlign: "center", marginTop: 3, maxWidth: 330, writingDirection: "rtl" },
  homeRoundPill: { flexDirection: arabicRow(), alignItems: "center", gap: 8, marginTop: 9, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(227,179,65,0.10)", borderWidth: 1, borderColor: "rgba(227,179,65,0.35)" },
  homeRoundNumber: { color: APP_COLORS.gold, fontSize: 15, fontWeight: "900", writingDirection: "rtl" },
  homeRoundLabel: { color: APP_COLORS.mintPale, fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  featureGrid: { flexDirection: arabicRow(), gap: 10 },
  feature: { width: 95, minHeight: 88, borderRadius: 16, padding: 10, paddingVertical: 12, backgroundColor: "rgba(255,248,231,0.06)", borderWidth: 1, borderColor: "rgba(227,179,65,0.34)", alignItems: "center", justifyContent: "center" },
  featureValue: { color: APP_COLORS.gold, fontSize: 21, fontWeight: "900", lineHeight: 24 },
  featureValueLabel: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "800", marginTop: 5, writingDirection: "rtl" },
  featureText: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, textAlign: "center", writingDirection: "rtl" },
  homeFootnote: { color: APP_COLORS.mint, fontSize: 12, textAlign: "center", lineHeight: 18, marginTop: 12, writingDirection: "rtl" },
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
  buttonDisabled: { opacity: 0.45 },
  formScroll: { flex: 1 },
  // حشوة 10 (لا 20): عرض المحتوى يتسع لمروحة 13 ورقة داخل حد الإطار
  // (انظر tests/bidding-frame-fit — أي توسيع يكسر الملاءمة ويفشل الاختبار).
  scrollContent: { flexGrow: 1, padding: 10, paddingBottom: 34 },
  roundHeader: { flexDirection: arabicRow(), justifyContent: "space-between", alignItems: "center", marginBottom: 24 },
  roundBrand: { color: APP_COLORS.gold, fontSize: 25, fontWeight: "900", writingDirection: "rtl" },
  roundNumber: { color: APP_COLORS.cream, textAlign: "right", fontWeight: "800", writingDirection: "rtl" },
  roundLabel: { color: APP_COLORS.mint, textAlign: "right", fontSize: 12, writingDirection: "rtl" },
  biddingStatusCard: { backgroundColor: "rgba(255,248,231,0.09)", borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,248,231,0.16)", padding: 10, marginBottom: 10 },
  biddingStatusRow: { flexDirection: arabicRow(), alignItems: "center", gap: 8 },
  highestBidBox: { width: 96, borderRadius: 14, backgroundColor: APP_COLORS.cream, paddingVertical: 8, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", elevation: 3, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 3 },
  highestBidLabel: { color: APP_COLORS.slate, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  highestBidNumber: { color: APP_COLORS.ink, fontSize: 32, fontWeight: "900", lineHeight: 36, marginVertical: 1 },
  highestBidOwner: { color: APP_COLORS.pine, fontSize: 11, fontWeight: "800", textAlign: "center", writingDirection: "rtl" },
  biddingPlayersList: { flex: 1, flexDirection: arabicRow(), flexWrap: "wrap", gap: 5, justifyContent: "flex-end" },
  playerChipCompact: { width: "47%", minHeight: 38, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 10, backgroundColor: APP_COLORS.pine, borderWidth: 1, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  playerChipTextActive: { color: APP_COLORS.info },
  panel: { backgroundColor: APP_COLORS.cream, borderRadius: 24, padding: 22, alignItems: "center" },
  panelEyebrow: { color: APP_COLORS.slate, fontSize: 13, writingDirection: "rtl" },
  bidValue: { color: APP_COLORS.ink, fontSize: 58, fontWeight: "900", lineHeight: 64, marginVertical: 4 },
  panelText: { color: APP_COLORS.slate, fontSize: 14, writingDirection: "rtl" },
  playerStrip: { flexDirection: arabicRow(), flexWrap: "wrap", marginTop: 16, justifyContent: "center" },
  playerChip: { width: "46%", minHeight: 58, padding: 8, borderRadius: 14, backgroundColor: APP_COLORS.pine, borderWidth: 1, borderColor: "transparent", alignItems: "center", margin: 4 },
  playerChipActive: { borderColor: APP_COLORS.info, backgroundColor: "#1A7358" },
  playerChipPassed: { opacity: 0.45 },
  playerChipText: { color: APP_COLORS.cream, fontWeight: "800", writingDirection: "rtl" },
  playerChipSub: { color: APP_COLORS.mint, fontSize: 11, marginTop: 2, writingDirection: "rtl" },
  biddingHand: { backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.16)", borderRadius: 18, marginTop: 10, paddingVertical: 8 },
  biddingHandHeader: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, marginBottom: 6 },
  biddingHandTitle: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  biddingHandHint: { color: APP_COLORS.mint, fontSize: 11, textAlign: "right", writingDirection: "rtl" },
  biddingHandCount: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  strengthPanel: { backgroundColor: "rgba(56,189,248,0.09)", borderWidth: 1, borderColor: "rgba(56,189,248,0.28)", borderRadius: 20, marginTop: 14, padding: 14 },
  strengthHeader: { flexDirection: arabicRow(), alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 12 },
  strengthTitleRow: { flexDirection: arabicRow(), alignItems: "center", alignSelf: "flex-start", gap: 6 },
  strengthTitle: { color: APP_COLORS.cream, fontSize: 16, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  strengthDescription: { color: APP_COLORS.mint, fontSize: 10, marginTop: 3, textAlign: "right", writingDirection: "rtl" },
  strengthSuggestion: { color: "#8DDBFF", backgroundColor: "rgba(56,189,248,0.15)", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 5, fontSize: 11, fontWeight: "800", textAlign: "center", writingDirection: "rtl" },
  strengthGrid: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 8 },
  strengthCard: { backgroundColor: "rgba(14,59,46,0.48)", borderRadius: 13, padding: 9, borderWidth: 1, borderColor: "rgba(255,248,231,0.11)" },
  strengthCardTop: { flexDirection: arabicRow(), alignItems: "center", gap: 5 },
  strengthSuit: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900" },
  strengthSuitRed: { color: APP_COLORS.dangerSoft },
  strengthSuitName: { flex: 1, color: APP_COLORS.mintPale, fontSize: 12, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  strengthLabel: { color: APP_COLORS.goldPale, fontSize: 10, fontWeight: "800", writingDirection: "rtl" },
  strengthLabelStrong: { color: "#6EE7B7" },
  strengthLabelLow: { color: APP_COLORS.mint },
  strengthBars: { flexDirection: arabicRow(), gap: 3, marginTop: 9 },
  strengthBar: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "rgba(255,248,231,0.15)" },
  strengthBarActive: { backgroundColor: APP_COLORS.info },
  strengthDetail: { color: APP_COLORS.mint, fontSize: 10, marginTop: 6, textAlign: "right", writingDirection: "rtl" },
  infoButton: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: "#8DDBFF", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(56,189,248,0.13)" },
  infoButtonPressed: { opacity: 0.72, transform: [{ scale: 0.94 }] },
  infoButtonText: { color: "#8DDBFF", fontSize: 14, fontWeight: "900", lineHeight: 17 },
  infoModal: { flex: 1, justifyContent: "center", padding: 20 },
  infoBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(3,20,14,0.78)" },
  infoSheet: { backgroundColor: APP_COLORS.cream, borderRadius: 24, padding: 20, maxWidth: 420, alignSelf: "center", shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 16, elevation: 10 },
  infoSheetHeader: { flexDirection: arabicRow(), gap: 14, justifyContent: "space-between", alignItems: "flex-start" },
  infoTitle: { color: APP_COLORS.ink, fontSize: 20, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  infoIntro: { color: APP_COLORS.slate, fontSize: 12, lineHeight: 18, marginTop: 4, textAlign: "right", writingDirection: "rtl", maxWidth: 285 },
  infoClose: { width: 30, height: 30, borderRadius: 15, backgroundColor: "#E5E7EB", alignItems: "center", justifyContent: "center" },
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
  biddingActionPanel: { backgroundColor: "rgba(22,98,74,0.45)", borderRadius: 18, borderWidth: 1.5, borderColor: "rgba(227,179,65,0.45)", padding: 12, marginTop: 12, width: "100%", alignSelf: "stretch" },
  sectionTitle: { color: APP_COLORS.cream, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  sectionText: { color: APP_COLORS.mint, textAlign: "right", fontSize: 12, marginTop: 2, writingDirection: "rtl" },
  bidGrid: { width: "100%", alignSelf: "stretch", flexDirection: "column", marginTop: 10, gap: 8 },
  bidGridRow: { flexDirection: arabicRow(), justifyContent: "center", gap: 8 },
  numberButton: { width: 56, height: 48, borderRadius: 13, backgroundColor: APP_COLORS.cream, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: APP_COLORS.gold, elevation: 4, shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } },
  numberButtonDisabled: { backgroundColor: "rgba(255,248,231,0.2)", borderColor: "rgba(255,248,231,0.25)", elevation: 0 },
  numberText: { color: APP_COLORS.ink, fontSize: 21, fontWeight: "900", textAlign: "center", writingDirection: "rtl" },
  numberTextDisabled: { color: "#8EAB9E" },
  secondaryButton: { minHeight: 48, borderRadius: 13, borderWidth: 1.5, borderColor: APP_COLORS.gold, backgroundColor: "rgba(227,179,65,0.18)", alignItems: "center", justifyContent: "center", marginTop: 10, paddingHorizontal: 16, elevation: 2, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 2 },
  secondaryButtonText: { color: APP_COLORS.goldPale, fontSize: 15, fontWeight: "900", textAlign: "center", writingDirection: "rtl" },
  centerPage: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  resultContent: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  trumpContent: { flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingVertical: 24 },
  kicker: { color: APP_COLORS.gold, fontSize: 14, fontWeight: "800", writingDirection: "rtl" },
  trumpBidKicker: { color: APP_COLORS.gold, fontSize: 22, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "center", writingDirection: "rtl" },
  pageTitle: { color: APP_COLORS.cream, fontSize: 31, fontWeight: "900", fontFamily: APP_FONTS.extraBold, marginTop: 10, textAlign: "center", writingDirection: "rtl" },
  pageSubtitle: { color: APP_COLORS.mint, fontSize: 15, lineHeight: 23, textAlign: "center", marginTop: 8, writingDirection: "rtl" },
  suitGrid: { flexDirection: arabicRow(), flexWrap: "wrap", marginTop: 34, justifyContent: "center", gap: 12 },
  trumpStrengthPanel: { alignSelf: "stretch", backgroundColor: "rgba(56,189,248,0.09)", borderWidth: 1, borderColor: "rgba(56,189,248,0.28)", borderRadius: 20, padding: 14, marginTop: 18 },
  trumpStrengthTitle: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", textAlign: "right", marginBottom: 10, writingDirection: "rtl" },
  suitButton: { width: 134, height: 124, borderRadius: 22, backgroundColor: APP_COLORS.cream, alignItems: "center", justifyContent: "center" },
  suitButtonSelected: { borderWidth: 3, borderColor: APP_COLORS.gold, backgroundColor: "#FFF3D6", elevation: 6, shadowColor: APP_COLORS.gold, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  trumpRevealText: { color: APP_COLORS.goldPale, fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "center", marginTop: 10, writingDirection: "rtl" },
  suitSymbol: { color: APP_COLORS.night, fontSize: 44, fontWeight: "900", lineHeight: 48 },
  suitRed: { color: "#C9413A" },
  suitName: { color: APP_COLORS.slate, marginTop: 3, fontSize: 14, fontWeight: "800", writingDirection: "rtl" },
  finalScore: { flexDirection: arabicRow(), alignItems: "center", backgroundColor: "rgba(255,248,231,0.1)", borderRadius: 24, padding: 20, marginVertical: 30, minWidth: 270 },
  finalScoreWin: { backgroundColor: "rgba(227,179,65,0.16)", borderWidth: 2, borderColor: "rgba(227,179,65,0.75)" },
  finalScoreLose: { backgroundColor: "rgba(211,47,47,0.10)", borderWidth: 2, borderColor: "rgba(211,47,47,0.45)" },
  resultBadge: { flexDirection: arabicRow(), alignItems: "center", gap: 8, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 18, marginTop: 14, borderWidth: 1.5 },
  resultBadgeWin: { backgroundColor: "rgba(227,179,65,0.20)", borderColor: APP_COLORS.gold },
  resultBadgeLose: { backgroundColor: "rgba(211,47,47,0.14)", borderColor: "rgba(211,47,47,0.6)" },
  resultBadgeIcon: { fontSize: 22 },
  resultBadgeLabel: { fontSize: 15, fontWeight: "900", writingDirection: "rtl" },
  resultBadgeLabelWin: { color: APP_COLORS.goldPale },
  resultBadgeLabelLose: { color: APP_COLORS.dangerSoft },
  scoreBlock: { flex: 1, alignItems: "center" },
  scoreBlockLabel: { color: APP_COLORS.mint, fontSize: 13, writingDirection: "rtl" },
  scoreBlockValue: { color: APP_COLORS.cream, fontSize: 39, fontWeight: "900", marginTop: 2 },
  scoreChange: { color: "#6EE7B7", fontSize: 14, fontWeight: "800" },
  hiddenChange: { opacity: 0 },
  negativeChange: { color: APP_COLORS.dangerSoft },
  scoreDivider: { width: 1, height: 70, backgroundColor: "rgba(255,248,231,0.2)" },
  exitButton: { padding: 12, marginTop: 12 },
  exitText: { color: APP_COLORS.mint, fontSize: 14, writingDirection: "rtl" },
  collectionWait: { color: APP_COLORS.mintPale, fontSize: 13, fontWeight: "800", marginBottom: 18, writingDirection: "rtl" },
  localMatchButton: { width: "100%", marginTop: 12, minHeight: 58, borderRadius: 17, borderWidth: 1, borderColor: "rgba(227,179,65,0.8)", backgroundColor: "rgba(255,248,231,0.08)", alignItems: "center", justifyContent: "center" },
  secondaryActionRow: { flexDirection: arabicRow(), gap: 10, width: "100%", marginTop: 10 },
  secondaryActionCard: { flex: 1, width: undefined, marginTop: 0, paddingHorizontal: 8 },
  campaignButton: { backgroundColor: "rgba(227,179,65,0.16)", borderColor: APP_COLORS.gold },
  campaignStagePill: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: "rgba(227,179,65,0.16)", borderWidth: 1, borderColor: "rgba(227,179,65,0.55)", marginBottom: 10 },
  campaignStagePillText: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "900", writingDirection: "rtl", textAlign: "center" },
  campaignOutcomeCard: { width: "100%", maxWidth: 340, borderRadius: 18, padding: 14, marginTop: 14, backgroundColor: "rgba(255,248,231,0.08)", borderWidth: 1, borderColor: "rgba(255,248,231,0.22)", alignItems: "center", gap: 6 },
  campaignOutcomeCardWin: { backgroundColor: "rgba(227,179,65,0.14)", borderColor: "rgba(227,179,65,0.65)" },
  campaignStarsDisplay: { color: APP_COLORS.gold, fontSize: 28, letterSpacing: 4, fontWeight: "900" },
  campaignOutcomeTitle: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", textAlign: "center", writingDirection: "rtl" },
  campaignXpBadge: { color: APP_COLORS.night, backgroundColor: APP_COLORS.gold, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, fontSize: 12, fontWeight: "900", writingDirection: "rtl" },
  campaignNextRow: { width: "100%", maxWidth: 360, marginBottom: 10 },
  campaignMapButton: { minHeight: 42, paddingHorizontal: 18, borderRadius: 13, borderWidth: 1, borderColor: "rgba(227,179,65,0.6)", backgroundColor: "rgba(227,179,65,0.12)", alignItems: "center", justifyContent: "center", marginBottom: 6 },
  campaignMapButtonText: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  dailyPuzzleBanner: { width: "100%", maxWidth: 332, minHeight: 48, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 8, backgroundColor: "rgba(227,179,65,0.11)", borderWidth: 1, borderColor: "rgba(227,179,65,0.42)" },
  dailyPuzzleBannerSolved: { backgroundColor: "rgba(16,185,129,0.12)", borderColor: "rgba(52,211,153,0.48)" },
  dailyPuzzleInfo: { flex: 1, alignItems: "stretch" },
  dailyPuzzleTitle: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  dailyPuzzleHint: { color: APP_COLORS.mint, fontSize: 10, marginTop: 2, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  dailyPuzzleBadge: { color: APP_COLORS.night, backgroundColor: APP_COLORS.gold, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, fontSize: 11, fontWeight: "900", writingDirection: "rtl" },
  dailyPuzzleBadgeSolved: { color: "#064E3B", backgroundColor: "#6EE7B7" },
  localMatchButtonText: { color: APP_COLORS.goldPale, fontSize: 16, fontWeight: "900", writingDirection: "rtl" },
  localMatchButtonHint: { color: APP_COLORS.mint, fontSize: 11, marginTop: 3, writingDirection: "rtl" },
  connectionKicker: { color: APP_COLORS.gold, fontSize: 14, fontWeight: "800", writingDirection: "rtl" },
  connectionMessage: { color: APP_COLORS.mint, fontSize: 15, lineHeight: 23, textAlign: "center", marginTop: 10, marginBottom: 30, writingDirection: "rtl", maxWidth: 280 },
  roundShortcutRow: { flexDirection: arabicRow(), gap: 10, width: "100%", maxWidth: 360, marginTop: 14 },
  roundShortcut: { flex: 1, minHeight: 70, borderRadius: 17, padding: 11, flexDirection: arabicRow(), alignItems: "center", justifyContent: "flex-start", gap: 8, borderWidth: 1 },
  roundShortcutReplay: { backgroundColor: "rgba(227,179,65,0.18)", borderColor: "rgba(227,179,65,0.7)" },
  roundShortcutExit: { backgroundColor: "rgba(255,248,231,0.08)", borderColor: "rgba(255,248,231,0.32)" },
  roundShortcutDisabled: { opacity: 0.5 },
  roundShortcutIcon: { color: APP_COLORS.goldPale, fontSize: 25, fontWeight: "900", lineHeight: 28 },
  roundShortcutTitle: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  roundShortcutHint: { color: APP_COLORS.mint, fontSize: 10, marginTop: 3, writingDirection: "rtl" },
  matchActionsButton: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,248,231,0.3)", backgroundColor: "rgba(255,248,231,0.12)", alignItems: "center", justifyContent: "center" },
  matchActionsButtonPressed: { transform: [{ scale: 0.94 }], opacity: 0.74 },
  matchActionsButtonText: { color: APP_COLORS.cream, fontSize: 24, fontWeight: "900", lineHeight: 24, marginTop: -5 },
  tableActionRow: { flexDirection: arabicRow(), alignItems: "center", gap: 5 },
  headerActionRow: { flexDirection: arabicRow(), alignItems: "center", gap: 8 },
  roundLogRow: { alignSelf: "stretch", alignItems: "center", marginTop: 16, marginBottom: 14 },
  matchLogButton: { minHeight: 42, paddingHorizontal: 15, borderRadius: 13, borderWidth: 1, borderColor: "rgba(227,179,65,0.65)", backgroundColor: "rgba(255,248,231,0.12)", alignItems: "center", justifyContent: "center" },
  matchLogButtonCompact: { width: 36, minHeight: 36, paddingHorizontal: 0, borderRadius: 18, backgroundColor: "rgba(255,248,231,0.14)", borderColor: "rgba(255,248,231,0.32)" },
  matchLogButtonPressed: { transform: [{ scale: 0.94 }], opacity: 0.74 },
  matchLogButtonText: { color: APP_COLORS.cream, fontSize: 13, fontWeight: "900", writingDirection: "rtl" },
  matchLogButtonTextCompact: { fontSize: 20, lineHeight: 21, marginTop: -2 },
  trumpTopBar: { alignSelf: "stretch", alignItems: "flex-start", marginBottom: 12 },
  gameMenuModal: { flex: 1, justifyContent: "flex-end", padding: 16 },
  gameMenuBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(3,20,14,0.78)" },
  gameMenuSheet: { width: "100%", maxWidth: 500, alignSelf: "center", direction: "rtl", backgroundColor: APP_COLORS.cream, borderRadius: 26, padding: 20, shadowColor: "#000", shadowOpacity: 0.32, shadowRadius: 18, elevation: 12 },
  gameMenuHandle: { width: 38, height: 4, borderRadius: 2, backgroundColor: "#C9C1AF", alignSelf: "center", marginBottom: 16 },
  gameMenuTitle: { color: APP_COLORS.ink, fontSize: 21, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  gameMenuDescription: { color: APP_COLORS.slate, fontSize: 13, lineHeight: 20, textAlign: rtlTextAlign(), marginTop: 5, marginBottom: 18, writingDirection: "rtl" },
  matchAction: { flexDirection: arabicRow(), alignItems: "center", gap: 12, minHeight: 72, borderRadius: 17, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, marginTop: 10 },
  matchActionRestart: { backgroundColor: "#E8F6EF", borderColor: "#B9E2CC" },
  matchActionExit: { backgroundColor: "#FFF1EE", borderColor: "#F3C7C0" },
  matchActionDisabled: { backgroundColor: "#F2ECDD", borderColor: "#DED5C3", opacity: 0.64 },
  matchActionIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(14,59,46,0.1)", alignItems: "center", justifyContent: "center" },
  matchActionIconText: { color: APP_COLORS.ink, fontSize: 23, fontWeight: "900", lineHeight: 26 },
  matchActionContent: { flex: 1, alignItems: "flex-start" },
  matchActionTitle: { color: APP_COLORS.ink, fontSize: 15, fontWeight: "900", writingDirection: "rtl" },
  matchActionSubtitle: { color: APP_COLORS.slate, fontSize: 11, marginTop: 3, writingDirection: "rtl" },
  gameMenuCancel: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: "#CFC6B5", alignItems: "center", justifyContent: "center", marginTop: 16 },
  gameMenuCancelText: { color: APP_COLORS.slate, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  confirmationButtons: { flexDirection: arabicRow(), gap: 10, marginTop: 6 },
  confirmationCancel: { flex: 1, minHeight: 48, borderRadius: 14, backgroundColor: "#E9E3D4", alignItems: "center", justifyContent: "center" },
  confirmationCancelText: { color: APP_COLORS.slate, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
  confirmationDestructive: { flex: 1, minHeight: 48, borderRadius: 14, backgroundColor: "#B8463A", alignItems: "center", justifyContent: "center" },
  confirmationDestructiveText: { color: APP_COLORS.cream, fontSize: 14, fontWeight: "900", writingDirection: "rtl" },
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
});
