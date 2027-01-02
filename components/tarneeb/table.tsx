import { Image, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Path, Text as SvgText } from "react-native-svg";
import { PlayingCard, OpponentSideFan, OpponentTopFan } from "./card";
import { CurvedCardHand } from "./card-fan";
import { AvatarFrameRing } from "./avatar-frame-ring";
import { SpeechBubble } from "./speech-bubble";
import { pickSeatSpotIndex, type BubbleSeatPosition, type BubbleTableRect } from "@/lib/tarneeb/bubble-layout";
import { canClaimRemainingTricks, cardLabel, isWinningTrumpCutPlay, legalCards, suitName, suitSymbol, teamOf } from "@/lib/tarneeb/engine";
import { resolveTitleLabelByKey } from "@/lib/tarneeb/player-titles";
import type { AvatarFrameId } from "@/lib/tarneeb/progression/cosmetics";
import { formatCompactSeatName, getIllegalCardReason, isHumanTurn } from "@/lib/tarneeb/table-display";
import { getContractMilestone, isContractDecisiveTrick } from "@/lib/tarneeb/contract-milestone";
import { computeTrickAreaVerticalFit, getActiveTrickStreak, getContractMeterState, getTrumpRevealMode, TRICK_AREA_WIDTH, TRICK_SIDE_OFFSET, type ContractMeterState, type TrumpRevealMode } from "@/lib/tarneeb/table-ux";
import { getAiPersona, getCustomPersona, GUEST_DEFAULT_AVATAR_KEY, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { type PersonaReaction } from "@/lib/tarneeb/persona-dialogue";
import { commitSpokenLine, EMOTE_PACKS, evaluateBidMoment, evaluateTrickMoment, commitBanterReply, getCampaignOpeningReaction, getEffectiveEmotePacks, getEmotePack, isEmotePackUnlocked, registerSpokenTurn, revalidateBanterTicket, revalidateEmojiTicket, scheduleBanterReply, scheduleEmojiReaction, trickKeyOf, upgradeFallbackReplyWithSemanticIntent, type EmotePackId } from "@/lib/tarneeb/chat";
import { detectPartnerSignalFollowUp, getPartnerSignalComment } from "@/lib/tarneeb/partner-signal-comments";
import { CHAT_BLOCKED_MESSAGE, DEFAULT_CHAT_MODERATION, FRIEND_CHAT_MAX_LENGTH, ONLINE_ROOM_CHAT_MAX_LENGTH, FriendChatRateLimiter, filterBlockedChatWords, type ChatModerationSettings } from "@/lib/tarneeb/room-chat";
import { analyzeFreeTextMessage } from "@/lib/tarneeb/chat/free-text";
import { compileChatLexicon } from "@/lib/tarneeb/chat/lexicon";
import { requestSemanticChatIntent, startZeroDelaySemanticRace } from "@/lib/tarneeb/chat/semantic-client";
import { reportUnmatchedChatMessage } from "@/lib/tarneeb/chat/unmatched-client";
import type { CampaignStageId } from "@/lib/tarneeb/campaign/stages";
import { recordTranscriptBubble } from "@/lib/tarneeb/match-transcript";
import { loadCustomPartners, loadCustomPartnerTrainingProgress, loadEvolvedPersonas, loadPlayerProfile, type EvolvedPersonaRecord, type PlayerProfileData } from "@/lib/tarneeb/storage";
import { getNativeTableLayout } from "@/lib/tarneeb/native-ui-layout";
import { useEffectiveViewportWidth, WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useOptionalGame, useTurnTimer } from "@/lib/tarneeb/game-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { formatCustomPartnerEvolutionView, formatEvolutionSummary, formatStandardPersonaEvolutionView, type PersonaEvolutionView } from "@/lib/tarneeb/evolution-display";
import { loadPartnershipLedger, type PartnershipLedger, type PartnershipRecord } from "@/lib/tarneeb/partnership-ledger";
import { TrickHistoryModal } from "./trick-history-modal";
import { ChatDrawer, type ChatDrawerEntry } from "./chat-drawer";
import { TableFeltSurface } from "./table-felt-surface";
import { RoyalBadgeArt, RoyalSvgIcon } from "./royal-icons";
import { getEmotePackArtAsset, getHubIconAsset } from "@/lib/tarneeb/ui-art";
import type { AnimationSpeed, Card, CardBackPattern, CardFaceColor, CardFaceStyle, CardFanCurve, MatchState, OpponentCardDensity, Player, Suit, TableTextSize } from "@/lib/tarneeb/types";
import { effectiveCardBack, FOUR_COLOR_ON_DARK_TOKENS, FOUR_COLOR_SUIT_TOKENS, getThemePack, resolveCardFace, type CardFacePalette, type CardSymbolSize, type ThemePackId } from "@/lib/tarneeb/themes";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useWebModalEscape } from "@/hooks/useWebModalEscape";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { cancelAnimation, Easing, FadeIn, FadeOut, type AnimatedStyle, type SharedValue, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from "react-native-reanimated";

const MAX_CHAT_HISTORY_ENTRIES = 80;
const EMOTE_COOLDOWN_MS = 2500;
const COMPACT_ROW_HIT_SLOP = { top: 8, bottom: 8, left: 4, right: 4 };
const EMPTY_CARD_IDS: string[] = [];

function seatPositionOf(playerId: number): BubbleSeatPosition {
  if (playerId === 2) return "top";
  if (playerId === 3) return "left";
  if (playerId === 1) return "right";
  return "bottom";
}

export const GameTable = memo(function GameTable({ state, onCardPress, action, handAction, fanCurve, themePack, cardFaceColor, cardFaceStyle = "auto", fourColorDeck, cardPipSize, cardEmblemSize, animationSpeed, tableTextSize, opponentCardDensity, showOpponentProfileCards, cardBackOverride = null, avatarFrame, bottomNoticeText, onHumanEmote, remoteReaction, chatMuted, dynamicBubblePlacement = false, onToggleChatMuted, onBubblePop, campaignStageId = null, isNetworkMatch = false, roomChatEnabled = true, chatModeration = DEFAULT_CHAT_MODERATION, progressionLevel = 1, quickTrainingState = null, evolutionRevision = 0, onQuickTrainPartner, quickForcedPlay = true, onClaimRemaining, chatHistory: externalChatHistory, unreadChatCount: externalUnreadChatCount, onAppendChatEntry, onMarkChatRead }: { state: MatchState; onCardPress: (cardId: string) => void; action?: ReactNode; handAction?: ReactNode; fanCurve: CardFanCurve; themePack: ThemePackId; cardFaceColor: CardFaceColor; cardFaceStyle?: CardFaceStyle; fourColorDeck?: boolean; cardPipSize: CardSymbolSize; cardEmblemSize: CardSymbolSize; animationSpeed: AnimationSpeed; tableTextSize: TableTextSize; opponentCardDensity: OpponentCardDensity; showOpponentProfileCards: boolean; cardBackOverride?: CardBackPattern | null; avatarFrame?: AvatarFrameId | null; /** نص إشعار يُرسم أسفل منطقة اللعب داخل الجبال (مثل تقدّم اللطش التالي). */ bottomNoticeText?: string | null; onHumanEmote?: (text: string, emoji: string) => void; remoteReaction?: { id: string; speakerSeat: number; text: string; emoji: string } | null; chatMuted?: boolean; dynamicBubblePlacement?: boolean; onToggleChatMuted?: () => void; onBubblePop?: () => void; campaignStageId?: CampaignStageId | null; isNetworkMatch?: boolean; /** إيقاف دردشة الأصدقاء في الغرف الجماعية من لوحة الإدارة (تفاعلات البوتات المحلية تبقى كما هي). */ roomChatEnabled?: boolean; /** إشراف دردشة الأصدقاء من لوحة الإدارة (كلمات محظورة + محدد معدل). */ chatModeration?: ChatModerationSettings; progressionLevel?: number; quickTrainingState?: { partnerId: string; completedSteps: number; totalSteps: number; percent: number } | null; evolutionRevision?: number; onQuickTrainPartner?: (partnerId: string) => Promise<{ started: boolean; reason?: "busy" | "in_match" | "not_found" | "disabled"; usedShadow?: boolean }>; quickForcedPlay?: boolean; onClaimRemaining?: () => void; chatHistory?: ChatDrawerEntry[]; unreadChatCount?: number; onAppendChatEntry?: (entry: ChatDrawerEntry, countsAsUnread: boolean) => void; onMarkChatRead?: () => void }) {
  const appTheme = useAppTheme();
  const { width, height: windowHeight } = useEffectiveViewportWidth();
  const insets = useSafeAreaInsets();
  const [contentHeight, setContentHeight] = useState(0);
  const [feltHeight, setFeltHeight] = useState(0);
  const [tableRect, setTableRect] = useState<BubbleTableRect | null>(null);
  const trickVerticalFit = useMemo(() => computeTrickAreaVerticalFit(feltHeight), [feltHeight]);
  const trickAreaFitStyle = useMemo(
    () => ({
      transform: [
        { translateY: trickVerticalFit.translateY },
        { scale: trickVerticalFit.scale },
      ],
    }),
    [trickVerticalFit.scale, trickVerticalFit.translateY],
  );
  const nativeLayout = getNativeTableLayout({ width, height: contentHeight || windowHeight, insets, safeFrame: contentHeight > 0 });
  const humanTurn = isHumanTurn(state);
  // تقليل الحركة: يُمرَّر لورقة اللمّة لتخطّي سحب الحسم وتلاشيه.
  const reduceMotion = useOptionalGame()?.settings.reduceMotion ?? false;
  // مشاركة الرسائل غير المفهومة (مجهولة) — مفعّلة افتراضيًا ما لم يوقفها اللاعب.
  const chatInsightsEnabled = useOptionalGame()?.settings.chatInsightsEnabled !== false;
  const fallbackAvatarFrame = useOptionalGame()?.settings.avatarFrame ?? null;
  const humanAvatarFrame = avatarFrame !== undefined ? avatarFrame : fallbackAvatarFrame;
  const fallbackFourColorDeck = useOptionalGame()?.settings.fourColorDeck ?? false;
  const effectiveFourColorDeck = fourColorDeck ?? fallbackFourColorDeck;
  const hand = state.players[0].hand;
  const playable = useMemo(
    () => (humanTurn ? legalCards(hand, state.trick).map((card) => card.id) : EMPTY_CARD_IDS),
    [humanTurn, hand, state.trick],
  );
  const disabledCardIds = useMemo(() => {
    if (!humanTurn) return hand.map((card) => card.id);
    const playableSet = new Set(playable);
    return hand.filter((card) => !playableSet.has(card.id)).map((card) => card.id);
  }, [humanTurn, hand, playable]);
  const canClaimRemaining = humanTurn && Boolean(onClaimRemaining) && canClaimRemainingTricks(state, 0);
  const singleTapForcedCard = humanTurn && quickForcedPlay && playable.length === 1;
  const cardBySeat = Object.fromEntries(state.trick.plays.map((play) => [play.playerId, play.card]));
  const trump = state.bidding.trumpSuit;
  const isSun = Boolean(state.bidding.isSun);
  // ضربة الطرنيب القاطعة: ورقة طرنيب رابحة تُرمى على سوت افتتاحي غير طرنيب (أول قطع أو قطع فوقي أعلى فقط)
  const isTrumpCutBySeat = (seat: 0 | 1 | 2 | 3) => {
    const playIndex = state.trick.plays.findIndex((play) => play.playerId === seat);
    return playIndex > 0 && isWinningTrumpCutPlay(state.trick.plays, playIndex, trump);
  };
  // لحظة حسم العقد أثناء اللعب: بانر خاطف يظهر مرة واحدة لكل جولة
  const milestoneBidderTeam = state.bidding.highestBidder === null ? null : teamOf(state.bidding.highestBidder);
  const team0Tricks = state.tricksWon[0];
  const team1Tricks = state.tricksWon[1];
  const contractMeter = useMemo(
    () =>
      getContractMeterState({
        bidderTeam: milestoneBidderTeam,
        bid: state.bidding.highestBid,
        tricksWon: { 0: team0Tricks, 1: team1Tricks },
      }),
    [milestoneBidderTeam, state.bidding.highestBid, team0Tricks, team1Tricks],
  );
  const milestone = getContractMilestone({ bidderTeam: milestoneBidderTeam, bid: state.bidding.highestBid, tricksWon: state.tricksWon });
  const contractDecisiveTrick = state.phase === "trickResult" && isContractDecisiveTrick({ bidderTeam: milestoneBidderTeam, bid: state.bidding.highestBid, tricksWon: state.tricksWon, trick: state.lastTrick });
  const contractDecisiveTone: "good" | "broken" = milestone?.isGood === false ? "broken" : "good";
  const milestoneKey = milestone ? `${state.matchId}-${state.round}-${milestone.kind}` : null;
  const [dismissedMilestoneKey, setDismissedMilestoneKey] = useState<string | null>(null);
  useEffect(() => {
    if (!milestoneKey || milestoneKey === dismissedMilestoneKey) return;
    const timer = setTimeout(() => setDismissedMilestoneKey(milestoneKey), 2400);
    return () => clearTimeout(timer);
  }, [milestoneKey, dismissedMilestoneKey]);
  const visibleMilestone = milestoneKey && milestoneKey !== dismissedMilestoneKey ? milestone : null;
  const isMilestoneVisible = Boolean(visibleMilestone);
  const isMilestoneBad = Boolean(visibleMilestone && !visibleMilestone.isGood);
  const milestoneScale = useSharedValue(0.78);
  const milestoneShake = useSharedValue(0);
  const milestoneMotion = animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;
  useEffect(() => {
    if (!isMilestoneVisible) return;
    if (reduceMotionRef.current) {
      milestoneScale.value = 1;
      return;
    }
    milestoneScale.value = 0.78;
    milestoneScale.value = withSequence(
      withTiming(1.04, { duration: 190 * milestoneMotion, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 160 * milestoneMotion, easing: Easing.inOut(Easing.cubic) }),
    );
  }, [isMilestoneVisible, milestoneKey, milestoneMotion, milestoneScale]);
  useEffect(() => {
    milestoneShake.value = 0;
    if (!isMilestoneBad || reduceMotionRef.current) return;
    milestoneShake.value = withDelay(
      110 * milestoneMotion,
      withSequence(
        withTiming(-5, { duration: 55 * milestoneMotion, easing: Easing.out(Easing.cubic) }),
        withTiming(5, { duration: 55 * milestoneMotion, easing: Easing.out(Easing.cubic) }),
        withTiming(-3, { duration: 50 * milestoneMotion, easing: Easing.out(Easing.cubic) }),
        withTiming(1.5, { duration: 45 * milestoneMotion, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 50 * milestoneMotion, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [isMilestoneBad, milestoneKey, milestoneMotion, milestoneShake]);
  const milestonePopStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: milestoneShake.value }, { scale: milestoneScale.value }],
  }));
  const [selectedHandCard, setSelectedHandCard] = useState<Card | null>(null);
  useEffect(() => {
    if (!humanTurn) setSelectedHandCard(null);
  }, [humanTurn]);
  const isHumanTrickWinner = state.phase === "trickResult" && state.lastTrick?.winnerId === 0;
  const bidder = state.bidding.highestBidder === null ? null : state.players[state.bidding.highestBidder];
  const dragProgress = useSharedValue(0);
  const isOnlineRoom = state.matchMode === "onlineRoom";
  const [selectedSeatProfile, setSelectedSeatProfile] = useState<{
    persona: ReturnType<typeof getAiPersona>;
    role: "partner" | "opponent";
    isCustomPartner: boolean;
  } | null>(null);
  const [selectedOnlineProfile, setSelectedOnlineProfile] = useState<{
    player: Player;
    role: "partner" | "opponent";
  } | null>(null);
  const remoteConfig = useRemoteGameConfig();
  const emotePackOverrides = remoteConfig.config.content.emotePacks.overrides;
  // معجم الدردشة من لوحة الإدارة (عبارات ونوايا + ردود شخصيات إضافية) — محوَّل ومخزّن بحسب المرجع.
  const chatLexiconConfig = remoteConfig.config.content.chatLexicon;
  const chatLexicon = useMemo(() => compileChatLexicon(chatLexiconConfig), [chatLexiconConfig]);
  const effectiveEmotePacks = useMemo(
    () => getEffectiveEmotePacks(emotePackOverrides),
    [emotePackOverrides],
  );
  const effectivePackById = useMemo(
    () => new Map(effectiveEmotePacks.map((item) => [item.id, item])),
    [effectiveEmotePacks],
  );
  const largeText = tableTextSize === "large";
  const themePackOverrides = remoteConfig.config.progression.cosmeticCustomization.themePackOverrides;
  const pack = useMemo(
    () => getThemePack(themePack, themePackOverrides),
    [themePack, themePackOverrides],
  );
  const cardBackPattern = effectiveCardBack(pack, cardBackOverride);
  const cardFace = useMemo(
    () => resolveCardFace(pack, cardFaceColor, effectiveFourColorDeck),
    [pack, cardFaceColor, effectiveFourColorDeck],
  );
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isLightTableScreen = pack.screenScheme === "light";
  const isDarkAppWithLightTable = isLightTableScreen && appTheme.style.scheme === "dark";
  const resolvedScreenBg = isDarkAppWithLightTable ? appTheme.colors.ink : pack.screen;
  const isReverseCrossPairing = false;
  const tactileBorderStyle = isTactile
    ? {
        borderColor: appTheme.style.cardBorderColor,
        borderWidth: appTheme.style.cardBorderWidth,
        borderBottomWidth: 3,
      }
    : null;
  const reverseBackdropStyle = null;

  useEffect(() => {
    if (!showOpponentProfileCards) {
      setSelectedSeatProfile(null);
      setSelectedOnlineProfile(null);
    }
  }, [showOpponentProfileCards]);

  useEffect(() => {
    if (isOnlineRoom) setSelectedSeatProfile(null);
    else setSelectedOnlineProfile(null);
  }, [isOnlineRoom]);

  const handlePartnerPress = useCallback((persona: ReturnType<typeof getAiPersona>) => {
    if (isOnlineRoom) return;
    setSelectedSeatProfile({ persona, role: "partner", isCustomPartner: Boolean(getCustomPersona(persona.id)) });
  }, [isOnlineRoom]);

  const handleOpponentPress = useCallback((persona: ReturnType<typeof getAiPersona>) => {
    if (isOnlineRoom) return;
    setSelectedSeatProfile({ persona, role: "opponent", isCustomPartner: false });
  }, [isOnlineRoom]);

  const handleOnlineSeatPress = useCallback((player: Player, role: "partner" | "opponent") => {
    setSelectedOnlineProfile({ player, role });
  }, []);

  const tricksBySeat = {
    0: (state.matchLog?.tricks ?? []).filter((t) => t.winnerId === (state.players[0]?.id ?? 0)).length,
    1: (state.matchLog?.tricks ?? []).filter((t) => t.winnerId === (state.players[1]?.id ?? 1)).length,
    2: (state.matchLog?.tricks ?? []).filter((t) => t.winnerId === (state.players[2]?.id ?? 2)).length,
    3: (state.matchLog?.tricks ?? []).filter((t) => t.winnerId === (state.players[3]?.id ?? 3)).length,
  };

  const [activeReaction, setActiveReaction] = useState<(PersonaReaction & { spotIndex: number }) | null>(null);
  const [showChatDrawer, setShowChatDrawer] = useState(false);
  const showChatDrawerRef = useRef(showChatDrawer);
  showChatDrawerRef.current = showChatDrawer;
  const [localChatHistory, setLocalChatHistory] = useState<ChatDrawerEntry[]>([]);
  const [localUnreadChatCount, setLocalUnreadChatCount] = useState(0);
  const effectiveChatHistory = externalChatHistory ?? localChatHistory;
  const unreadChatCount = externalUnreadChatCount ?? localUnreadChatCount;
  const onAppendChatEntryRef = useRef(onAppendChatEntry);
  onAppendChatEntryRef.current = onAppendChatEntry;
  const onMarkChatReadRef = useRef(onMarkChatRead);
  onMarkChatReadRef.current = onMarkChatRead;
  const [showEmotePicker, setShowEmotePicker] = useState(false);
  useWebModalEscape(showEmotePicker, () => setShowEmotePicker(false));
  const [emoteCoolingDown, setEmoteCoolingDown] = useState(false);
  const emoteCooldownUntilRef = useRef(0);
  const emoteCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [activeEmotePack, setActiveEmotePack] = useState<EmotePackId>("council");
  const [lockedPackHint, setLockedPackHint] = useState<string | null>(null);
  const [friendDraft, setFriendDraft] = useState("");
  const [friendChatNotice, setFriendChatNotice] = useState<string | null>(null);
  const friendRateLimiterRef = useRef(new FriendChatRateLimiter());
  // محدد سرعة الدردشة يتبع إعداد الإشراف الحي من لوحة الإدارة (الدفعة 3):
  // عند تغيّر الفاصل/الحد يُعاد بناؤه (سجل السرعة يُصفَّر حينها — مقبول،
  // فالإعداد يتغيّر نادرًا وبإرادة المشرف).
  useEffect(() => {
    friendRateLimiterRef.current = new FriendChatRateLimiter({
      minIntervalMs: chatModeration.friendChatMinIntervalMs,
      maxPerWindow: chatModeration.friendChatMaxPerWindow,
    });
  }, [chatModeration]);
  const activePackDef = getEmotePack(
    isEmotePackUnlocked(activeEmotePack, progressionLevel, emotePackOverrides) ? activeEmotePack : "council",
    emotePackOverrides,
  );
  const [localChatMuted, setLocalChatMuted] = useState(false);
  const isChatMuted = chatMuted ?? localChatMuted;
  const isChatMutedRef = useRef(isChatMuted);
  isChatMutedRef.current = isChatMuted;
  /**
   * كتم لاعب محلي (في الغرف الشبكية): يخفي فقاعاته ورسائله عن الكاتم
   * فقط — بلا أثر على بقية اللاعبين. يُصفَّر مع كل مباراة جديدة.
   */
  const [mutedSeats, setMutedSeats] = useState<ReadonlySet<number>>(new Set());
  const mutedSeatsRef = useRef(mutedSeats);
  mutedSeatsRef.current = mutedSeats;
  const toggleMuteSeat = useCallback((seat: number) => {
    setMutedSeats((prev) => {
      const next = new Set(prev);
      if (next.has(seat)) next.delete(seat);
      else next.add(seat);
      return next;
    });
  }, []);
  const dynamicBubblePlacementRef = useRef(dynamicBubblePlacement);
  dynamicBubblePlacementRef.current = dynamicBubblePlacement;
  const lastBubbleSpotBySeatRef = useRef<Record<number, number | null>>({ 0: null, 1: null, 2: null, 3: null });
  const onBubblePopRef = useRef(onBubblePop);
  onBubblePopRef.current = onBubblePop;
  const stateRef = useRef(state);
  stateRef.current = state;
  const handleTopOnlineSeatPress = useCallback(() => {
    handleOnlineSeatPress(stateRef.current.players[2], "partner");
  }, [handleOnlineSeatPress]);
  const handleLeftOnlineSeatPress = useCallback(() => {
    handleOnlineSeatPress(stateRef.current.players[3], "opponent");
  }, [handleOnlineSeatPress]);
  const handleRightOnlineSeatPress = useCallback(() => {
    handleOnlineSeatPress(stateRef.current.players[1], "opponent");
  }, [handleOnlineSeatPress]);
  // تغذية راجعة فورية عند النقر على ورقة غير قانونية: كانت النقرة
  // تُبتلع بصمت (الإيماءة معطلة) فيظن اللاعب أن اللعبة تجمدت.
  // التلميح يشرح السبب ويختفي تلقائياً بعد لحظات.
  const [illegalHint, setIllegalHint] = useState<{ text: string; key: number } | null>(null);
  const illegalHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleIllegalCardPress = useCallback((cardId: string) => {
    const reason = getIllegalCardReason(stateRef.current, cardId);
    if (!reason) return;
    if (illegalHintTimerRef.current) clearTimeout(illegalHintTimerRef.current);
    setIllegalHint({ text: reason, key: Date.now() });
    illegalHintTimerRef.current = setTimeout(() => {
      illegalHintTimerRef.current = null;
      setIllegalHint(null);
    }, 2400);
  }, []);
  useEffect(() => () => {
    if (illegalHintTimerRef.current) clearTimeout(illegalHintTimerRef.current);
  }, []);
  const reactionNonceRef = useRef(0);
  const showReaction = useCallback((reaction: Omit<PersonaReaction, "nonce">) => {
    reactionNonceRef.current += 1;
    const nonce = reactionNonceRef.current;
    const seatPos = seatPositionOf(reaction.playerId);
    const prevSpot = lastBubbleSpotBySeatRef.current[reaction.playerId] ?? null;
    const spotIndex = pickSeatSpotIndex(seatPos, dynamicBubblePlacementRef.current, prevSpot);
    lastBubbleSpotBySeatRef.current[reaction.playerId] = spotIndex;
    setActiveReaction({ ...reaction, nonce, spotIndex });
    if (!isChatMutedRef.current) {
      onBubblePopRef.current?.();
    }
    const current = stateRef.current;
    const speakerSeat = reaction.playerId;
    const speakerName = current.players[speakerSeat]?.name ?? (speakerSeat === 0 ? "أنت" : `اللاعب ${speakerSeat + 1}`);
    const speakerRole = speakerSeat === 0 ? "self" : speakerSeat === 2 ? "partner" : "opponent";
    const entry: ChatDrawerEntry = {
      id: `${current.matchId ?? "m"}-${current.round}-${nonce}`,
      speakerSeat,
      speakerName,
      speakerRole,
      text: reaction.text,
      emoji: reaction.emoji,
      round: current.round,
      timestamp: Date.now(),
    };
    const countsAsUnread = speakerRole !== "self" && !showChatDrawerRef.current;
    if (onAppendChatEntryRef.current) {
      onAppendChatEntryRef.current(entry, countsAsUnread);
    } else {
      setLocalChatHistory((prev) => {
        const next = [...prev, entry];
        return next.length > MAX_CHAT_HISTORY_ENTRIES ? next.slice(next.length - MAX_CHAT_HISTORY_ENTRIES) : next;
      });
      if (countsAsUnread) {
        setLocalUnreadChatCount((count) => Math.min(99, count + 1));
      }
    }
  }, []);
  useEffect(() => {
    setLocalChatHistory([]);
    setLocalUnreadChatCount(0);
    setShowChatDrawer(false);
    setMutedSeats(new Set());
  }, [state.matchId]);
  const [showTrickHistory, setShowTrickHistory] = useState(false);
  // دالة إغلاق ثابتة: توليد دالة جديدة كل رسم كان يُعيد تشغيل مؤقت الفقاعة
  // ويُعيد رسم المقاعد بلا داعٍ مع كل تحديث للمؤقت أو اللعب
  const dismissReaction = useCallback(() => setActiveReaction(null), []);
  const partnerResponseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const semanticRaceCancelRef = useRef<(() => void) | null>(null);
  const banterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearPendingChatTimers = useCallback(() => {
    if (partnerResponseTimer.current) {
      clearTimeout(partnerResponseTimer.current);
      partnerResponseTimer.current = null;
    }
    if (semanticRaceCancelRef.current) {
      semanticRaceCancelRef.current();
      semanticRaceCancelRef.current = null;
    }
    if (banterTimer.current) {
      clearTimeout(banterTimer.current);
      banterTimer.current = null;
    }
    if (emoteCooldownTimerRef.current) {
      clearTimeout(emoteCooldownTimerRef.current);
      emoteCooldownTimerRef.current = null;
    }
  }, []);
  useEffect(() => {
    if (isChatMuted) {
      clearPendingChatTimers();
      setActiveReaction(null);
    }
  }, [isChatMuted, clearPendingChatTimers]);
  // ملف حساب البشري للمخاطبة ومقعد اللاعب السفلي (يُحمّل مرة واحدة، وديناميكي دائمًا — لا ثابت).
  const [playerProfile, setPlayerProfile] = useState<PlayerProfileData | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadPlayerProfile()
      .then((profile) => {
        if (!cancelled) setPlayerProfile(profile ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const profileName = playerProfile?.name?.trim() ? playerProfile.name.trim() : null;
  const humanDisplayName = profileName ?? state.players[0]?.name ?? "أنت";
  const humanAvatarSource = useMemo(
    () => resolveAvatarSource(playerProfile ?? { avatarKey: GUEST_DEFAULT_AVATAR_KEY }),
    [playerProfile],
  );
  const topAvatarKey = state.players[2]?.avatarKey ?? GUEST_DEFAULT_AVATAR_KEY;
  const leftAvatarKey = state.players[3]?.avatarKey ?? GUEST_DEFAULT_AVATAR_KEY;
  const rightAvatarKey = state.players[1]?.avatarKey ?? GUEST_DEFAULT_AVATAR_KEY;
  const topAvatarSource = useMemo(
    () => (isOnlineRoom ? (resolveAvatarSource({ avatarKey: topAvatarKey }) ?? undefined) : undefined),
    [isOnlineRoom, topAvatarKey],
  );
  const leftAvatarSource = useMemo(
    () => (isOnlineRoom ? (resolveAvatarSource({ avatarKey: leftAvatarKey }) ?? undefined) : undefined),
    [isOnlineRoom, leftAvatarKey],
  );
  const rightAvatarSource = useMemo(
    () => (isOnlineRoom ? (resolveAvatarSource({ avatarKey: rightAvatarKey }) ?? undefined) : undefined),
    [isOnlineRoom, rightAvatarKey],
  );
  const humanTitleLabel = resolveTitleLabelByKey(playerProfile?.titleKey) ?? state.players[0]?.title?.trim() ?? null;
  const topTitleLabel = isOnlineRoom
    ? (state.players[2]?.title?.trim() || null)
    : (state.players[2]?.personaId ? (getAiPersona(state.players[2].personaId).title || null) : null);
  // البوابة المركزية الوحيدة لفقاعات البوت: توثيق + خيط + عرض + رد متابعة.
  // فقاعة اللاعب نفسه (إيموجي المستخدم) خارجها — فعل مستخدم لا قرار بوت.
  const emitBotBubble = useCallback((decision: { speaker: number; category: import("@/lib/tarneeb/chat-types").DialogueCategory; text: string; emoji?: string; target: number | null; intent: import("@/lib/tarneeb/chat-types").DialogueIntent | null; importance: number; isSocialReply?: boolean }) => {
    if (isChatMutedRef.current) return;
    const current = stateRef.current;
    if (current.matchMode === "onlineRoom") return;
    commitSpokenLine(decision.speaker, decision.category, decision.text, current.round, {
      importance: decision.importance,
      isSocialReply: decision.isSocialReply,
    });
    registerSpokenTurn(decision.speaker, decision.category, decision.target, decision.intent, decision.importance, current);
    recordTranscriptBubble({
      matchId: current.matchId,
      round: current.round,
      speakerSeat: decision.speaker,
      speakerName: current.players[decision.speaker]?.name ?? `اللاعب ${decision.speaker + 1}`,
      speakerHuman: current.players[decision.speaker]?.isHuman === true,
      targetName: decision.target === null ? null : (current.players[decision.target]?.name ?? null),
      text: decision.text,
      category: decision.category,
      intent: decision.intent,
      importance: decision.importance,
    });
    showReaction({ playerId: decision.speaker, text: decision.text, emoji: decision.emoji });
    // سلسلة رد واحدة معلقة فقط — الأحدث يُبطل الأقدم (تذكرة واحدة حية).
    if (banterTimer.current) clearTimeout(banterTimer.current);
    const ticket = scheduleBanterReply({ state: current });
    if (!ticket) return;
    banterTimer.current = setTimeout(() => {
      if (isChatMutedRef.current) return;
      const latest = stateRef.current;
      if (!revalidateBanterTicket(ticket, latest)) return;
      commitBanterReply(ticket);
      recordTranscriptBubble({
        matchId: latest.matchId,
        round: latest.round,
        speakerSeat: ticket.speaker,
        speakerName: latest.players[ticket.speaker]?.name ?? `اللاعب ${ticket.speaker + 1}`,
        speakerHuman: latest.players[ticket.speaker]?.isHuman === true,
        targetName: latest.players[ticket.target]?.name ?? null,
        text: ticket.text,
        category: ticket.category,
        intent: ticket.intent,
        importance: null,
      });
      showReaction({ playerId: ticket.speaker, text: ticket.text, emoji: ticket.emoji });
      // استمرار السلسلة (العمق الأقصى يوقفها حتميًا داخل المخرج).
      if (banterTimer.current) clearTimeout(banterTimer.current);
      const followUp = scheduleBanterReply({ state: stateRef.current });
      if (!followUp) return;
      banterTimer.current = setTimeout(() => {
        if (isChatMutedRef.current) return;
        const newest = stateRef.current;
        if (!revalidateBanterTicket(followUp, newest)) return;
        commitBanterReply(followUp);
        recordTranscriptBubble({
          matchId: newest.matchId,
          round: newest.round,
          speakerSeat: followUp.speaker,
          speakerName: newest.players[followUp.speaker]?.name ?? `اللاعب ${followUp.speaker + 1}`,
          speakerHuman: newest.players[followUp.speaker]?.isHuman === true,
          targetName: newest.players[followUp.target]?.name ?? null,
          text: followUp.text,
          category: followUp.category,
          intent: followUp.intent,
          importance: null,
        });
        showReaction({ playerId: followUp.speaker, text: followUp.text, emoji: followUp.emoji });
      }, 2200);
    }, 2200);
  }, [showReaction]);

  useEffect(() => {
    return () => {
      clearPendingChatTimers();
    };
  }, [clearPendingChatTimers]);

  useEffect(() => {
    if (!remoteReaction || isChatMutedRef.current) return;
    // كتم لاعب محلي: رسائله لا تُعرض ولا تُسجَّل في السجل إطلاقًا.
    if (mutedSeatsRef.current.has(remoteReaction.speakerSeat)) return;
    // فلتر الإشراف قبل عرض أي رسالة واردة (الدفعة 3) مع السماح بالتفاعلات الرمزية فقط.
    const hasText = remoteReaction.text.trim().length > 0;
    const filtered = hasText
      ? filterBlockedChatWords(remoteReaction.text, chatModeration.blockedWords)
      : remoteReaction.emoji.trim().length > 0
        ? { allowed: true, sanitized: "" }
        : { allowed: false, sanitized: "" };
    if (!filtered.allowed) return;
    const current = stateRef.current;
    showReaction({ playerId: remoteReaction.speakerSeat, text: filtered.sanitized, emoji: remoteReaction.emoji });
    recordTranscriptBubble({
      matchId: current.matchId,
      round: current.round,
      speakerSeat: remoteReaction.speakerSeat,
      speakerName: current.players[remoteReaction.speakerSeat]?.name ?? `اللاعب ${remoteReaction.speakerSeat + 1}`,
      speakerHuman: current.players[remoteReaction.speakerSeat]?.isHuman === true,
      targetName: null,
      text: filtered.sanitized ? `${remoteReaction.emoji} ${filtered.sanitized}` : remoteReaction.emoji,
      category: null,
      intent: null,
      importance: null,
    });
  }, [remoteReaction, showReaction, chatModeration]);

  // مسجل سجل المباراة للتطوير: المزامنة تعيش في GameScreen (تبقى حية في
  // كل الأطوار بما فيها نتيجة الجولة) — انظر app/(tabs)/index.tsx.

  // مفتاح آخر لمّة قيّمها المخرج — يمنع إعادة التقييم على نفس الحدث عند rerender.
  const lastEvaluatedTrickKey = useRef<string | null>(null);
  const lastSignalCommentRoundRef = useRef<string | null>(null);

  useEffect(() => {
    const current = stateRef.current;
    if (isOnlineRoom || current.matchMode === "onlineRoom") return;
    if (isChatMuted || !current.lastTrick || !current.players || current.players.length < 4) return;
    const trickKey = trickKeyOf(current);
    if (trickKey !== null && trickKey === lastEvaluatedTrickKey.current) return;
    lastEvaluatedTrickKey.current = trickKey;
    try {
      const decision = evaluateTrickMoment({ state: current, lastTrick: current.lastTrick, humanName: profileName ?? undefined, campaignStageId });
      if (decision.shouldSpeak && decision.speaker !== null && decision.category !== null && decision.text) {
        emitBotBubble({ speaker: decision.speaker, category: decision.category, text: decision.text, emoji: decision.emoji, target: decision.target, intent: decision.intent, importance: decision.importance });
      } else if (current.matchMode === "solo") {
        const roundKey = `${current.matchId}-${current.round}`;
        if (lastSignalCommentRoundRef.current !== roundKey) {
          const signalKind = detectPartnerSignalFollowUp(current, current.lastTrick);
          if (signalKind) {
            lastSignalCommentRoundRef.current = roundKey;
            emitBotBubble({ speaker: 2, category: "partner", text: getPartnerSignalComment(signalKind), target: 0, intent: "PRAISE", importance: 55 });
          }
        }
      }
    } catch {
      // safe fallback
    }
  }, [state.lastTrick, isOnlineRoom, isChatMuted, profileName, campaignStageId, emitBotBubble]);

  // حوار نهاية الجولة/المباراة لا يعيش هنا: GameTable يُفكّ من الشجرة عند
  // الانتقال إلى طور roundResult، فتأثيره لا يعمل أبداً — انظر
  // lib/tarneeb/chat/round-bubble.ts الذي يصدر الفقاعة من شاشة النتيجة.

  // مفتاح آخر عقد عالٍ قيّمناه (تُركَّب GameTable بعد المزايدة والحكم، لذا نقرأ
  // الطلب الفائز عند افتتاح اللعب بدل الاعتماد على آخر إدخال يكون غالبًا تمريرًا).
  const lastEvaluatedBidKey = useRef<string | null>(null);
  const lastCampaignIntroKey = useRef<string | null>(null);
  const highestBidder = state.bidding?.highestBidder ?? null;
  const highestBid = state.bidding?.highestBid ?? null;
  const completedTricksCount = state.matchLog?.tricks?.length ?? 0;
  useEffect(() => {
    const current = stateRef.current;
    if (isOnlineRoom || current.matchMode === "onlineRoom") return;
    if (isChatMuted || !current.players || current.players.length < 4) return;
    if (completedTricksCount > 0) return;
    let spokeForBid = false;
    if (highestBidder !== null && highestBid !== null && highestBid >= 8) {
      const bidKey = `${current.matchId}-${current.round}-${highestBidder}-${highestBid}`;
      if (bidKey !== lastEvaluatedBidKey.current) {
        lastEvaluatedBidKey.current = bidKey;
        try {
          const decision = evaluateBidMoment({ state: current, bidderId: highestBidder, bid: highestBid, humanName: profileName ?? undefined });
          if (decision.shouldSpeak && decision.speaker !== null && decision.category !== null && decision.text) {
            spokeForBid = true;
            emitBotBubble({ speaker: decision.speaker, category: decision.category, text: decision.text, emoji: decision.emoji, target: decision.target, intent: decision.intent, importance: decision.importance });
          }
        } catch {
          // safe fallback
        }
      }
    }
    if (!spokeForBid && campaignStageId && current.round === 1) {
      const introKey = `${current.matchId}-${campaignStageId}`;
      if (introKey !== lastCampaignIntroKey.current) {
        lastCampaignIntroKey.current = introKey;
        const intro = getCampaignOpeningReaction(campaignStageId, current);
        if (intro) {
          emitBotBubble({ speaker: intro.speaker, category: "greeting", text: intro.text, emoji: intro.emoji, target: 0, intent: null, importance: 42 });
        }
      }
    }
  }, [state.matchId, state.round, highestBidder, highestBid, completedTricksCount, isOnlineRoom, isChatMuted, profileName, campaignStageId, emitBotBubble]);

  // مؤثرات الموجة الثانية: ومضة الشعار/كشف الطرنيب، رجّة القطع، سلسلة اللمّات، و+1 الطافية
  const trumpRevealMode = getTrumpRevealMode(state.bidding.highestBidder, state.matchMode);
  const hasContractChoice = Boolean(trump || isSun);
  const trumpRevealKey = trump
    ? `${state.matchId}-${state.round}-${trump}`
    : isSun
      ? `${state.matchId}-${state.round}-sun`
      : null;
  const lastTrumpRevealKeyRef = useRef<string | null>(null);
  const crestFlash = useSharedValue(0);

  useEffect(() => {
    if (!hasContractChoice || !trumpRevealKey) return;
    if (lastTrumpRevealKeyRef.current === trumpRevealKey) return;
    lastTrumpRevealKeyRef.current = trumpRevealKey;
    if (completedTricksCount > 0) return;

    cancelAnimation(crestFlash);
    crestFlash.value = 0;
    if (reduceMotionRef.current) return;
    crestFlash.value = withSequence(
      withTiming(1, { duration: 180 * milestoneMotion, easing: Easing.out(Easing.cubic) }),
      withTiming(0.35, { duration: 150 * milestoneMotion, easing: Easing.inOut(Easing.cubic) }),
      withTiming(0.85, { duration: 140 * milestoneMotion, easing: Easing.out(Easing.cubic) }),
      withTiming(0, { duration: 360 * milestoneMotion, easing: Easing.inOut(Easing.cubic) }),
    );
  }, [completedTricksCount, crestFlash, hasContractChoice, milestoneMotion, trumpRevealKey]);

  useEffect(() => () => cancelAnimation(crestFlash), [crestFlash]);

  const crestFlashStyle = useAnimatedStyle(() => ({
    opacity: crestFlash.value * 0.9,
    transform: [{ scale: 1 + crestFlash.value * 0.22 }],
  }));

  const crestScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + crestFlash.value * 0.1 }],
  }));

  const trickStreak = useMemo(() => getActiveTrickStreak(state.matchLog?.tricks ?? []), [state.matchLog?.tricks]);

  const latestTrickPlayIndex = state.trick.plays.length - 1;
  const latestTrickPlay = latestTrickPlayIndex >= 0 ? state.trick.plays[latestTrickPlayIndex] : null;
  const trumpCutPulseKey =
    latestTrickPlay && isWinningTrumpCutPlay(state.trick.plays, latestTrickPlayIndex, trump)
      ? `${state.matchId}-${state.round}-${latestTrickPlay.card.id}`
      : null;
  const didInitTrumpCutRef = useRef(false);
  const lastTrumpCutPulseKeyRef = useRef<string | null>(null);
  const trickAreaThump = useSharedValue(0);

  useEffect(() => {
    if (!didInitTrumpCutRef.current) {
      didInitTrumpCutRef.current = true;
      lastTrumpCutPulseKeyRef.current = trumpCutPulseKey;
      return;
    }
    if (!trumpCutPulseKey || trumpCutPulseKey === lastTrumpCutPulseKeyRef.current) return;
    lastTrumpCutPulseKeyRef.current = trumpCutPulseKey;

    const step = (180 * milestoneMotion) / 4;
    cancelAnimation(trickAreaThump);
    trickAreaThump.value = 0;
    if (reduceMotionRef.current) return;
    trickAreaThump.value = withDelay(
      275 * milestoneMotion,
      withSequence(
        withTiming(-2.5, { duration: step, easing: Easing.out(Easing.cubic) }),
        withTiming(2.5, { duration: step, easing: Easing.inOut(Easing.cubic) }),
        withTiming(-1.5, { duration: step, easing: Easing.inOut(Easing.cubic) }),
        withTiming(0, { duration: step, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [milestoneMotion, trickAreaThump, trumpCutPulseKey]);

  useEffect(() => () => cancelAnimation(trickAreaThump), [trickAreaThump]);

  const trickAreaThumpStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: trickAreaThump.value }],
  }));

  const trickGainKey =
    state.phase === "trickResult" && state.lastTrick
      ? `${state.matchId}-${state.round}-${completedTricksCount}-${state.lastTrick.winnerId}-${state.lastTrick.plays.map((play) => play.card.id).join("-")}`
      : null;

  const triggerHumanEmote = (text: string, emoji: string, options?: { bypassCooldown?: boolean; isCustomText?: boolean }) => {
    // الكتم يمنع الإرسال لا العرض فقط: لا فقاعة ولا شبكة ولا رد شريك —
    // المستخدم المكتوم لا يرسل رسائل للآخرين دون أن يراها هو.
    if (isChatMutedRef.current) return;
    // في الغرف الشبكية، إيقاف الدردشة إداريًا يمنع الإرسال كاملًا حتى
    // من الـchips الجاهزة (كانت تتجاوز البوابة سابقًا). في اللعب المحلي
    // تبقى تفاعلات البوتات كما هي.
    if (isNetworkMatch && !roomChatEnabled) return;
    if (!options?.bypassCooldown) {
      const now = Date.now();
      if (now < emoteCooldownUntilRef.current) return;
      emoteCooldownUntilRef.current = now + EMOTE_COOLDOWN_MS;
      setEmoteCoolingDown(true);
      if (emoteCooldownTimerRef.current) clearTimeout(emoteCooldownTimerRef.current);
      emoteCooldownTimerRef.current = setTimeout(() => {
        emoteCooldownTimerRef.current = null;
        setEmoteCoolingDown(false);
      }, EMOTE_COOLDOWN_MS);
    }
    // فقاعة اللاعب نفسه: فعل مستخدم مباشر، تُعرض فورًا (ليست قرار بوت).
    showReaction({ playerId: 0, text, emoji });
    setShowEmotePicker(false);
    recordTranscriptBubble({
      matchId: state.matchId,
      round: state.round,
      speakerSeat: 0,
      speakerName: state.players[0]?.name ?? "أنت",
      speakerHuman: true,
      targetName: null,
      text: `${emoji} ${text}`,
      category: null,
      intent: null,
      importance: null,
    });
    onHumanEmote?.(text, emoji);
    if (isChatMuted || isOnlineRoom || state.matchMode === "onlineRoom") return;
    // رد الشريك: عبر المخرج المركزي فقط — قرار جاف الآن، وإظهار بعد
    // تأخير قصير (~1200ms، أقل من تقدّم اللمّة التلقائي 1250ms) فقط
    // إن بقي صالحًا (لا فقاعة أحدث/جولة جديدة/خروج من طور اللعب —
    // تقدّم لمّة أثناء الانتظار لم يعد يُلغي الرد الاجتماعي).
    const ticket = scheduleEmojiReaction({ state, emoji, text, senderId: 0, humanName: profileName ?? undefined, isCustomText: options?.isCustomText, lexicon: chatLexicon });
    if (!ticket) return;
    if (partnerResponseTimer.current) clearTimeout(partnerResponseTimer.current);
    if (semanticRaceCancelRef.current) {
      semanticRaceCancelRef.current();
      semanticRaceCancelRef.current = null;
    }

    const emitFromTicket = (resolved: typeof ticket) => {
      if (isChatMutedRef.current) return;
      const current = stateRef.current;
      if (!revalidateEmojiTicket(resolved, current)) return;
      emitBotBubble({
        speaker: resolved.speaker,
        category: resolved.category,
        text: resolved.text,
        emoji: resolved.emoji,
        target: 0,
        intent: resolved.intent,
        importance: resolved.importance,
        isSocialReply: true,
      });
    };

    const shouldTrySemantic =
      options?.isCustomText === true &&
      chatInsightsEnabled &&
      chatLexiconConfig.semanticFallbackEnabled === true;

    if (shouldTrySemantic) {
      const localAnalysis = analyzeFreeTextMessage(text, state, 0, chatLexicon);
      if (localAnalysis.intent === "fallback") {
        const race = startZeroDelaySemanticRace({
          localDelayMs: 1200,
          classify: () => requestSemanticChatIntent(text, localAnalysis.addressee.kind),
          onEmit: (upgraded) => {
            semanticRaceCancelRef.current = null;
            if (!upgraded) {
              emitFromTicket(ticket);
              return;
            }
            const nextReply = upgradeFallbackReplyWithSemanticIntent(
              {
                state: stateRef.current,
                senderId: 0,
                humanName: profileName ?? undefined,
                lexicon: chatLexicon,
              },
              upgraded.intent,
            );
            emitFromTicket(
              nextReply
                ? {
                    ...ticket,
                    speaker: nextReply.speaker,
                    category: nextReply.category,
                    intent: nextReply.intent,
                    text: nextReply.text,
                    emoji: nextReply.emoji,
                  }
                : ticket,
            );
          },
        });
        semanticRaceCancelRef.current = race.cancel;
        return;
      }
    }

    partnerResponseTimer.current = setTimeout(() => {
      emitFromTicket(ticket);
    }, 1200);
  };

  // إرسال رسالة حرة: في الغرف الشبكية تذهب للأصدقاء عبر onHumanEmote،
  // وفي اللعب المحلي تذهب للبوتات عبر triggerHumanEmote نفسه (فقاعة
  // + رد شريك عبر المخرج المركزي). كان الحقل غائباً تماماً في اللعب
  // المحلي (التذييل مشروط بـ isNetworkMatch) فلا رسائل حرة إطلاقاً.
  const handleSendChatText = () => {
    if (isNetworkMatch && !roomChatEnabled) return;
    if (isChatMuted) {
      setFriendChatNotice("المحادثة مكتومة حاليًا.");
      return;
    }
    // فلتر الإشراف قبل أي إرسال (الدفعة 3): رسالة مرفوضة تُبلَّغ لصاحبها
    // برسالة مهذبة ولا تغادر الجهاز.
    const maxChatLen = isOnlineRoom ? ONLINE_ROOM_CHAT_MAX_LENGTH : FRIEND_CHAT_MAX_LENGTH;
    const filtered = filterBlockedChatWords(friendDraft, chatModeration.blockedWords, maxChatLen);
    if (!filtered.allowed) {
      setFriendChatNotice(CHAT_BLOCKED_MESSAGE);
      return;
    }
    const clean = filtered.sanitized;
    if (!clean) return;
    const limit = friendRateLimiterRef.current.allow("local");
    if (!limit.ok) {
      setFriendChatNotice("تمهّل لحظة قبل إرسال الرسالة التالية.");
      return;
    }
    setFriendChatNotice(null);
    setFriendDraft("");
    triggerHumanEmote(clean, "💬", { bypassCooldown: true, isCustomText: true });
    // تعلّم الدردشة: رسالة اللاعب نفسه فقط، مجهولة ومقنّعة، وفقط إن لم تُفهم.
    if (!isOnlineRoom && chatInsightsEnabled) reportUnmatchedChatMessage(clean, state, 0, chatLexicon);
  };

  return (
    <View onLayout={(event) => {
      const measuredHeight = Math.round(event.nativeEvent.layout.height);
      if (measuredHeight > 0 && measuredHeight !== contentHeight) setContentHeight(measuredHeight);
    }} style={[styles.screen, { backgroundColor: resolvedScreenBg, paddingHorizontal: nativeLayout.horizontalPadding, paddingTop: nativeLayout.topSafeFallback }]}> 
      <View style={styles.topHudContainer}>
        <View style={styles.topHudActionSlot}>
          {action}
        </View>
        <View style={styles.topHudScoreGroup}>
          <TeamScorePod label="نقاط فريقك" score={state.scores[0]} largeText={largeText} isReverseCrossPairing={isReverseCrossPairing} />
          <TrumpCrestShield trump={trump} isSun={isSun} bid={state.bidding.highestBid} bidderName={bidder ? bidder.name : null} largeText={largeText} fourColorDeck={effectiveFourColorDeck} crestFlashStyle={crestFlashStyle} crestScaleStyle={crestScaleStyle} isReverseCrossPairing={isReverseCrossPairing} />
          <TeamScorePod label="نقاط الخصم" score={state.scores[1]} largeText={largeText} isReverseCrossPairing={isReverseCrossPairing} />
        </View>
        <View style={styles.topHudActionSlotPlaceholder}>
          {state.phase !== "home" && (
            <TactileIconButton
              isTactile={isTactile}
              reduceMotion={reduceMotion}
              onPress={() => setShowTrickHistory(true)}
              hitSlop={TOUCH_SLOP}
              style={[
                styles.trickHistoryBtn,
                { backgroundColor: appTheme.chrome.hudPodBg },
                tactileBorderStyle,
                reverseBackdropStyle,
              ]}
              accessibilityLabel={`فتح سجل اللطوش المكتملة، الجولة ${state.round}، عدد اللطوش ${state.matchLog?.tricks?.length ?? 0}`}
            >
              <Text style={styles.trickHistoryBtnIcon}>🃏</Text>
              {(state.matchLog?.tricks?.length ?? 0) > 0 && (
                <View style={[styles.trickHistoryCountBadge, { backgroundColor: appTheme.colors.gold, borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.ink }]}>
                  <Text style={[styles.trickHistoryCountText, { color: isTactile ? appTheme.colors.night : appTheme.colors.ink }]}>{state.matchLog.tricks.length}</Text>
                </View>
              )}
            </TactileIconButton>
          )}
        </View>
      </View>

      {contractMeter && <ContractProgressMeter meter={contractMeter} animationSpeed={animationSpeed} largeText={largeText} reduceMotion={reduceMotion} isReverseCrossPairing={isReverseCrossPairing} />}

      <View
        style={[styles.tableWoodFrame, isLightTableScreen && styles.tableWoodFrameLight]}
        onLayout={(event) => {
          const { x, y, width: w, height: h } = event.nativeEvent.layout;
          if (w > 0 && h > 0) {
            setTableRect((prev) =>
              prev &&
              Math.abs(prev.x - x) < 1 &&
              Math.abs(prev.y - y) < 1 &&
              Math.abs(prev.width - w) < 1 &&
              Math.abs(prev.height - h) < 1
                ? prev
                : { x, y, width: w, height: h },
            );
          }
        }}
      >
        {visibleMilestone && (
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(180)}
            exiting={reduceMotion ? undefined : FadeOut.duration(200)}
            pointerEvents="none"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.milestoneBannerHost}
          >
            <Animated.View
              style={[
                styles.milestoneBanner,
                visibleMilestone.isGood
                  ? [
                      styles.milestoneGood,
                      { backgroundColor: appTheme.chrome.hudStrongBg },
                      isTactile && { borderColor: appTheme.tokens.secondary, borderBottomWidth: 3 },
                    ]
                  : [
                      styles.milestoneBad,
                      isTactile && {
                        backgroundColor: appTheme.tokens.dangerSoft,
                        borderColor: appTheme.tokens.danger,
                        borderBottomWidth: 3,
                      },
                    ],
                milestonePopStyle,
              ]}
            >
              <Text
                style={[
                  styles.milestoneTitle,
                  visibleMilestone.isGood
                    ? [styles.milestoneTitleGood, { color: appTheme.colors.goldPale }]
                    : [styles.milestoneTitleBad, isTactile && { color: appTheme.colors.danger }],
                ]}
              >
                {visibleMilestone.isGood ? "✦ " : "⚡ "}{visibleMilestone.title}
              </Text>
              <Text style={[styles.milestoneSubtitle, { color: appTheme.colors.mint }]}>{visibleMilestone.subtitle}</Text>
            </Animated.View>
          </Animated.View>
        )}
        <View pointerEvents="none" style={[styles.tableWoodSheen, isLightTableScreen && styles.tableWoodSheenLight]} />
        <View style={[styles.tableGoldTrim, { borderColor: pack.border }, isLightTableScreen && styles.tableGoldTrimLight]}>
          <View
            style={[styles.tableFelt, { backgroundColor: pack.table }, isLightTableScreen && styles.tableFeltLight]}
            onLayout={(event) => {
              const h = Math.round(event.nativeEvent.layout.height);
              if (h > 0 && Math.abs(h - feltHeight) >= 1) setFeltHeight(h);
            }}
          >
            <TableFeltSurface pack={pack} borderRadius={166} showWatermark />
            <View style={[styles.feltOvalInlay, isLightTableScreen && styles.feltOvalInlayLight]} pointerEvents="none" />

            <PlayerSeat
              name={state.players[2].name}
              persona={!isOnlineRoom && state.players[2].personaId ? getAiPersona(state.players[2].personaId) : undefined}
              avatarSource={topAvatarSource}
              titleLabel={topTitleLabel}
              tricksWon={tricksBySeat[2]}
              cards={state.players[2].handCount}
              position="top"
              active={currentSeat(state) === 2}
              isTrickWinner={state.phase === "trickResult" && state.lastTrick?.winnerId === 2}
              isLeader={state.phase === "playing" && state.trick.leaderId === 2}
              isHotStreak={Boolean(trickStreak?.isHot && teamOf(2) === trickStreak.team)}
              animationSpeed={animationSpeed}
              reduceMotion={reduceMotion}
              cardBackPattern={cardBackPattern}
              accent={pack.accent}
              density={opponentCardDensity}
              largeText={largeText}
              showProfileCard={showOpponentProfileCards}
              onPersonaPress={handlePartnerPress}
              onSeatPress={isOnlineRoom ? handleTopOnlineSeatPress : undefined}
            />
            <PlayerSeat
              name={state.players[3].name}
              persona={!isOnlineRoom && state.players[3].personaId ? getAiPersona(state.players[3].personaId) : undefined}
              avatarSource={leftAvatarSource}
              tricksWon={tricksBySeat[3]}
              cards={state.players[3].handCount}
              position="left"
              active={currentSeat(state) === 3}
              isTrickWinner={state.phase === "trickResult" && state.lastTrick?.winnerId === 3}
              isLeader={state.phase === "playing" && state.trick.leaderId === 3}
              isHotStreak={Boolean(trickStreak?.isHot && teamOf(3) === trickStreak.team)}
              animationSpeed={animationSpeed}
              reduceMotion={reduceMotion}
              cardBackPattern={cardBackPattern}
              accent={pack.accent}
              density={opponentCardDensity}
              largeText={largeText}
              showProfileCard={showOpponentProfileCards}
              onPersonaPress={handleOpponentPress}
              onSeatPress={isOnlineRoom ? handleLeftOnlineSeatPress : undefined}
            />
            <PlayerSeat
              name={state.players[1].name}
              persona={!isOnlineRoom && state.players[1].personaId ? getAiPersona(state.players[1].personaId) : undefined}
              avatarSource={rightAvatarSource}
              tricksWon={tricksBySeat[1]}
              cards={state.players[1].handCount}
              position="right"
              active={currentSeat(state) === 1}
              isTrickWinner={state.phase === "trickResult" && state.lastTrick?.winnerId === 1}
              isLeader={state.phase === "playing" && state.trick.leaderId === 1}
              isHotStreak={Boolean(trickStreak?.isHot && teamOf(1) === trickStreak.team)}
              animationSpeed={animationSpeed}
              reduceMotion={reduceMotion}
              cardBackPattern={cardBackPattern}
              accent={pack.accent}
              density={opponentCardDensity}
              largeText={largeText}
              showProfileCard={showOpponentProfileCards}
              onPersonaPress={handleOpponentPress}
              onSeatPress={isOnlineRoom ? handleRightOnlineSeatPress : undefined}
            />
            <PlayerSeat name={humanDisplayName} avatarSource={humanAvatarSource} avatarFrame={humanAvatarFrame} titleLabel={humanTitleLabel} tricksWon={tricksBySeat[0]} cards={hand.length} position="bottom" active={humanTurn} isTrickWinner={isHumanTrickWinner} isLeader={state.phase === "playing" && state.trick.leaderId === 0} isHotStreak={Boolean(trickStreak?.isHot && teamOf(0) === trickStreak.team)} animationSpeed={animationSpeed} reduceMotion={reduceMotion} cardBackPattern={cardBackPattern} accent={pack.accent} density={opponentCardDensity} largeText={largeText} showProfileCard={false} onPersonaPress={handlePartnerPress} />

            <View style={styles.trickArea}>
              <Animated.View style={[styles.trickAreaMotion, trickAreaThumpStyle]}>
                <View style={[styles.trickAreaMotion, trickAreaFitStyle]}>
                  <DropTarget visible={humanTurn} progress={dragProgress} />
                  {cardBySeat[2] && <TrickCard card={cardBySeat[2]} seat={2} cardFace={cardFace} cardFaceStyle={cardFaceStyle} pipSize={cardPipSize} emblemSize={cardEmblemSize} accent={pack.accent} animationSpeed={animationSpeed} reduceMotion={reduceMotion} isTrumpCut={isTrumpCutBySeat(2)} collectingWinner={state.phase === "trickResult" ? state.lastTrick?.winnerId ?? null : null} contractDecisive={contractDecisiveTrick && state.lastTrick?.winnerId === 2} contractDecisiveTone={contractDecisiveTone} />}
                  {cardBySeat[3] && <TrickCard card={cardBySeat[3]} seat={3} cardFace={cardFace} cardFaceStyle={cardFaceStyle} pipSize={cardPipSize} emblemSize={cardEmblemSize} accent={pack.accent} animationSpeed={animationSpeed} reduceMotion={reduceMotion} isTrumpCut={isTrumpCutBySeat(3)} collectingWinner={state.phase === "trickResult" ? state.lastTrick?.winnerId ?? null : null} contractDecisive={contractDecisiveTrick && state.lastTrick?.winnerId === 3} contractDecisiveTone={contractDecisiveTone} />}
                  {cardBySeat[1] && <TrickCard card={cardBySeat[1]} seat={1} cardFace={cardFace} cardFaceStyle={cardFaceStyle} pipSize={cardPipSize} emblemSize={cardEmblemSize} accent={pack.accent} animationSpeed={animationSpeed} reduceMotion={reduceMotion} isTrumpCut={isTrumpCutBySeat(1)} collectingWinner={state.phase === "trickResult" ? state.lastTrick?.winnerId ?? null : null} contractDecisive={contractDecisiveTrick && state.lastTrick?.winnerId === 1} contractDecisiveTone={contractDecisiveTone} />}
                  {cardBySeat[0] && <TrickCard card={cardBySeat[0]} seat={0} cardFace={cardFace} cardFaceStyle={cardFaceStyle} pipSize={cardPipSize} emblemSize={cardEmblemSize} accent={pack.accent} animationSpeed={animationSpeed} reduceMotion={reduceMotion} isTrumpCut={isTrumpCutBySeat(0)} collectingWinner={state.phase === "trickResult" ? state.lastTrick?.winnerId ?? null : null} contractDecisive={contractDecisiveTrick && state.lastTrick?.winnerId === 0} contractDecisiveTone={contractDecisiveTone} />}
                  <FloatingTrickGain winnerId={state.phase === "trickResult" ? state.lastTrick?.winnerId ?? null : null} triggerKey={trickGainKey} animationSpeed={animationSpeed} />
                  {state.trick.plays.length === 0 && humanTurn && (
                    <ActiveTurnPill
                      isTactile={isTactile}
                      largeText={largeText}
                    />
                  )}
                  {bottomNoticeText ? (
                    <Text
                      accessibilityLiveRegion="polite"
                      style={[
                        styles.trickAdvanceNotice,
                        { backgroundColor: appTheme.chrome.hudPillBg, color: appTheme.colors.cream },
                        tactileBorderStyle,
                        largeText && styles.tableHintLarge,
                      ]}
                    >
                      {bottomNoticeText}
                    </Text>
                  ) : null}
                </View>
              </Animated.View>
            </View>
            <TrumpRevealBurst suit={trump} isSun={isSun} mode={trumpRevealMode} revealKey={trumpRevealKey} enabled={completedTricksCount === 0} animationSpeed={animationSpeed} fourColorDeck={effectiveFourColorDeck} />
          </View>
        </View>
      </View>

      {showEmotePicker && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق قائمة الردود السريعة"
          onPress={() => setShowEmotePicker(false)}
          style={styles.emoteDismissBackdrop}
        />
      )}

      <View style={[styles.handArea, { height: nativeLayout.handAreaHeight, marginTop: nativeLayout.handTopMargin }]} collapsable={false}>
        {humanTurn && selectedHandCard && !showEmotePicker && (
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(140)}
            exiting={reduceMotion ? undefined : FadeOut.duration(120)}
            pointerEvents="none"
            accessibilityLiveRegion="polite"
            style={[styles.playHintPill, { backgroundColor: appTheme.chrome.hudStrongBg }, isTactile && { borderColor: appTheme.tokens.secondary, borderWidth: 1.2, borderBottomWidth: 2.5 }]}
          >
            <Text style={[styles.playHintText, { color: appTheme.colors.goldPale }]}>{`اضغط مجددًا لرمي ${cardLabel(selectedHandCard)}`}</Text>
          </Animated.View>
        )}
        {illegalHint && !showEmotePicker && (
          <Animated.View
            key={illegalHint.key}
            entering={reduceMotion ? undefined : FadeIn.duration(140)}
            exiting={reduceMotion ? undefined : FadeOut.duration(120)}
            pointerEvents="none"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.playHintPill, { backgroundColor: appTheme.chrome.hudStrongBg }, tactileBorderStyle]}
          >
            <Text style={[styles.playHintText, { color: appTheme.colors.goldPale }]}>{illegalHint.text}</Text>
          </Animated.View>
        )}
        {showEmotePicker && (
          <View style={[styles.emotePickerWrap, { backgroundColor: appTheme.chrome.hudStrongBg }, isTactile && { borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 4 }]}>
            <View style={styles.emotePickerHeader}>
              <Text style={[styles.emotePickerTitle, { color: appTheme.colors.goldPale }]}>ردود سريعة</Text>
              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="إغلاق الردود السريعة"
                hitSlop={TOUCH_SLOP}
                onPress={() => setShowEmotePicker(false)}
                style={[styles.emotePickerCloseBtn, isTactile && { backgroundColor: appTheme.surfaces.cardSurfaceSubtle, borderColor: appTheme.style.cardBorderColor }]}
              >
                <Text style={[styles.emotePickerCloseText, { color: appTheme.colors.cream }]}>×</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.emotePackTabsRow}>
              {EMOTE_PACKS.map((basePack) => {
                const packDef = effectivePackById.get(basePack.id);
                if (!packDef) return null;
                const unlocked = isEmotePackUnlocked(packDef.id, progressionLevel, emotePackOverrides);
                const selected = activePackDef.id === packDef.id;
                return (
                  <TouchableOpacity
                    key={packDef.id}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={unlocked ? `حزمة ${packDef.title}` : `حزمة ${packDef.title} مقفلة حتى المستوى ${packDef.unlockLevel}`}
                    onPress={() => {
                      if (unlocked) {
                        setActiveEmotePack(packDef.id);
                        setLockedPackHint(null);
                      } else {
                        setLockedPackHint(`حزمة «${packDef.title}» تُفتح عند المستوى ${packDef.unlockLevel}`);
                      }
                    }}
                    style={[
                      styles.emotePackTab,
                      { backgroundColor: appTheme.chrome.hudPillBg },
                      isTactile && { borderColor: appTheme.style.cardBorderColor },
                      selected && [styles.emotePackTabActive, { backgroundColor: appTheme.colors.gold, borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.goldBright }],
                      !unlocked && styles.emotePackTabLocked,
                    ]}
                  >
                    <RoyalBadgeArt
                      source={getEmotePackArtAsset(packDef.id)}
                      fallback={packDef.icon}
                      size={15}
                    />
                    <Text
                      style={[
                        styles.emotePackTabText,
                        { color: selected ? (isTactile ? appTheme.colors.night : appTheme.colors.ink) : appTheme.colors.cream },
                      ]}
                    >
                      {packDef.title}
                    </Text>
                    {!unlocked && (
                      <>
                        <RoyalSvgIcon
                          name="lock"
                          size={11}
                          color={selected ? (isTactile ? appTheme.colors.night : appTheme.colors.ink) : appTheme.colors.goldPale}
                        />
                        <Text
                          style={[
                            styles.emotePackTabText,
                            { color: selected ? (isTactile ? appTheme.colors.night : appTheme.colors.ink) : appTheme.colors.cream },
                          ]}
                        >
                          م{packDef.unlockLevel}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
            {lockedPackHint ? (
              <Text style={[styles.emoteLockedHint, { color: appTheme.colors.goldPale }]}>{lockedPackHint}</Text>
            ) : isChatMuted ? (
              <Text style={[styles.emoteLockedHint, { color: appTheme.colors.goldPale }]}>المحادثة مكتومة حاليًا.</Text>
            ) : isNetworkMatch && !roomChatEnabled ? (
              <Text style={[styles.emoteLockedHint, { color: appTheme.colors.goldPale }]}>دردشة الأصدقاء موقوفة مؤقتًا من الإدارة.</Text>
            ) : emoteCoolingDown ? (
              <Text style={[styles.emoteLockedHint, { color: appTheme.colors.goldPale }]}>انتظر لحظة…</Text>
            ) : null}
            <View style={styles.emotePickerRow}>
              {activePackDef.chips.map((chip) => (
                <TouchableOpacity
                  key={`${activePackDef.id}-${chip.label}`}
                  activeOpacity={0.8}
                  disabled={emoteCoolingDown || isChatMuted || (isNetworkMatch && !roomChatEnabled)}
                  accessibilityRole="button"
                  accessibilityLabel={`إرسال رد: ${chip.label}`}
                  accessibilityState={{ disabled: emoteCoolingDown || isChatMuted || (isNetworkMatch && !roomChatEnabled) }}
                  onPress={() => triggerHumanEmote(chip.text, chip.emoji)}
                  style={[
                    styles.emoteChip,
                    { backgroundColor: appTheme.chrome.hudPillBg },
                    isTactile && { borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 3 },
                    (emoteCoolingDown || isChatMuted || (isNetworkMatch && !roomChatEnabled)) && styles.emoteChipDisabled,
                  ]}
                >
                  <Text style={[styles.emoteChipText, { color: appTheme.colors.cream }]}>{chip.emoji} {chip.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
        <View style={styles.handHeader}>
          <View style={styles.handMeta}>
            <TactileIconButton
              isTactile={isTactile}
              reduceMotion={reduceMotion}
              accessibilityLabel="ردود سريعة"
              accessibilityState={{ expanded: showEmotePicker }}
              hitSlop={COMPACT_ROW_HIT_SLOP}
              onPress={() => { setShowEmotePicker((p) => !p); setLockedPackHint(null); }}
              style={[
                styles.emoteButton,
                isTactile && { backgroundColor: appTheme.chrome.hudPillBg },
                tactileBorderStyle,
                reverseBackdropStyle,
              ]}
            >
              <RoyalSvgIcon name="chat" size={15} color={isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale} />
            </TactileIconButton>
            <TactileIconButton
              isTactile={isTactile}
              reduceMotion={reduceMotion}
              accessibilityLabel={`فتح سجل الحوار${unreadChatCount > 0 ? `، ${unreadChatCount} رسائل غير مقروءة` : ""}`}
              hitSlop={COMPACT_ROW_HIT_SLOP}
              onPress={() => {
                setShowEmotePicker(false);
                setShowChatDrawer(true);
                if (onMarkChatReadRef.current) onMarkChatReadRef.current();
                else setLocalUnreadChatCount(0);
              }}
              style={[
                styles.emoteButton,
                isTactile && { backgroundColor: appTheme.chrome.hudPillBg },
                tactileBorderStyle,
                reverseBackdropStyle,
              ]}
            >
              <RoyalSvgIcon name="scroll" size={15} color={isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale} />
              {unreadChatCount > 0 && (
                <View style={[styles.chatUnreadBadge, { backgroundColor: appTheme.colors.gold, borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.ink }]}>
                  <Text maxFontSizeMultiplier={1.25} style={[styles.chatUnreadBadgeText, { color: isTactile ? appTheme.colors.night : appTheme.colors.ink }]}>{unreadChatCount > 9 ? "9+" : unreadChatCount}</Text>
                </View>
              )}
            </TactileIconButton>
            <TactileIconButton
              isTactile={isTactile}
              reduceMotion={reduceMotion}
              accessibilityLabel={isChatMuted ? "تشغيل المحادثات" : "كتم المحادثات"}
              accessibilityState={{ selected: isChatMuted }}
              hitSlop={COMPACT_ROW_HIT_SLOP}
              onPress={() => {
                if (!isChatMuted) {
                  clearPendingChatTimers();
                  setActiveReaction(null);
                }
                if (onToggleChatMuted) onToggleChatMuted();
                else setLocalChatMuted((prev) => !prev);
              }}
              style={[
                styles.emoteButton,
                isTactile && { backgroundColor: appTheme.chrome.hudPillBg },
                tactileBorderStyle,
                reverseBackdropStyle,
                isChatMuted && [
                  styles.muteButtonActive,
                  isTactile && { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.danger },
                ],
              ]}
            >
              <RoyalSvgIcon
                name={isChatMuted ? "sound-off" : "sound-on"}
                size={15}
                color={isChatMuted ? (isTactile ? appTheme.colors.danger : appTheme.colors.dangerSoft) : isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale}
              />
            </TactileIconButton>
            {canClaimRemaining && (
              <TouchableOpacity
                activeOpacity={0.86}
                accessibilityRole="button"
                accessibilityLabel="لمّ جميع اللطوش المتبقية"
                hitSlop={COMPACT_ROW_HIT_SLOP}
                onPress={onClaimRemaining}
                style={[
                  styles.claimPill,
                  {
                    backgroundColor: appTheme.colors.gold,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.goldPale,
                    borderBottomWidth: isTactile ? 2.5 : 1,
                  },
                ]}
              >
                <Text maxFontSizeMultiplier={1.25} style={[styles.claimPillText, { color: appTheme.colors.night }]}>
                  ✦ لمّ الباقي
                </Text>
              </TouchableOpacity>
            )}
            {handAction}
            <TurnTimerBadge isReverseCrossPairing={isReverseCrossPairing} />
          </View>
        </View>
        <CurvedCardHand cards={hand} accessibilityLabel="أوراقك في يدك" compactLayout={nativeLayout.compact} dragEnabled={humanTurn} entranceStep={26} curveStrength={isTactile && fanCurve === "balanced" ? "deep" : fanCurve} cardBackPattern={cardBackPattern} cardFace={cardFace} cardFaceStyle={cardFaceStyle} pipSize={cardPipSize} emblemSize={cardEmblemSize} animationSpeed={animationSpeed} dealFlip={false} trumpSuit={trump} onSelectedCardChange={setSelectedHandCard} disabledCardIds={disabledCardIds} dragProgress={dragProgress} onCardPress={onCardPress} onIllegalCardPress={handleIllegalCardPress} singleTapForcedCard={singleTapForcedCard} />
      </View>
      <View pointerEvents="none" style={styles.bubbleOverlayLayer}>
        {!isChatMuted && activeReaction && (
          <SpeechBubble
            key={activeReaction.nonce}
            text={activeReaction.text}
            emoji={activeReaction.emoji}
            position={seatPositionOf(activeReaction.playerId)}
            tableRect={
              tableRect ?? {
                x: nativeLayout.horizontalPadding,
                y: nativeLayout.topSafeFallback + 88,
                width: Math.max(240, width - nativeLayout.horizontalPadding * 2),
                height: Math.max(300, (contentHeight || windowHeight) - (nativeLayout.topSafeFallback + 88) - nativeLayout.handAreaHeight - nativeLayout.handTopMargin - 6),
              }
            }
            screenHeight={contentHeight || windowHeight}
            dynamicPlacement={dynamicBubblePlacement}
            spotIndex={activeReaction.spotIndex}
            onDismiss={dismissReaction}
          />
        )}
      </View>
      {isOnlineRoom ? (
        <OnlinePlayerInfoCard
          player={showOpponentProfileCards ? (selectedOnlineProfile?.player ?? null) : null}
          role={selectedOnlineProfile?.role ?? "opponent"}
          onClose={() => setSelectedOnlineProfile(null)}
        />
      ) : (
        <PersonaInfoCard
          persona={showOpponentProfileCards ? (selectedSeatProfile?.persona ?? null) : null}
          role={selectedSeatProfile?.role ?? "opponent"}
          isCustomPartner={selectedSeatProfile?.isCustomPartner ?? false}
          quickTrainingState={quickTrainingState}
          evolutionRevision={evolutionRevision}
          canQuickTrain={state.phase === "home" || state.phase === "roundResult"}
          onQuickTrainPartner={onQuickTrainPartner}
          onClose={() => setSelectedSeatProfile(null)}
        />
      )}
      <TrickHistoryModal
        visible={showTrickHistory}
        onClose={() => setShowTrickHistory(false)}
        tricks={state.matchLog?.tricks ?? []}
        trumpSuit={state.bidding?.trumpSuit ?? null}
        isSun={isSun}
        currentRound={state.round}
      />
      <ChatDrawer
        visible={showChatDrawer}
        onClose={() => setShowChatDrawer(false)}
        entries={effectiveChatHistory}
        currentRound={state.round}
        chatMuted={isChatMuted}
        mutedSeats={mutedSeats}
        onTogglePlayerMute={toggleMuteSeat}
        onToggleMute={() => {
          if (!isChatMuted) {
            clearPendingChatTimers();
            setActiveReaction(null);
          }
          if (onToggleChatMuted) onToggleChatMuted();
          else setLocalChatMuted((prev) => !prev);
        }}
        footer={(
          <View style={styles.friendInputWrap}>
            {friendChatNotice ? <Text accessibilityLiveRegion="polite" style={[styles.friendChatNotice, { color: appTheme.colors.goldPale }]}>{friendChatNotice}</Text> : null}
            {isNetworkMatch && !roomChatEnabled ? (
              <Text style={[styles.friendChatNotice, { color: appTheme.colors.goldPale }]}>دردشة الأصدقاء موقوفة مؤقتًا من الإدارة.</Text>
            ) : (
              <View style={styles.friendInputRow}>
                <TextInput
                  value={friendDraft}
                  onChangeText={(next) => {
                    setFriendDraft(next);
                    if (friendChatNotice) setFriendChatNotice(null);
                  }}
                  onSubmitEditing={handleSendChatText}
                  maxLength={isOnlineRoom ? ONLINE_ROOM_CHAT_MAX_LENGTH : FRIEND_CHAT_MAX_LENGTH}
                  placeholder={isNetworkMatch ? "اكتب رسالة قصيرة للأصدقاء…" : "اكتب رسالة قصيرة…"}
                  placeholderTextColor={isTactile ? "rgba(75, 70, 63, 0.62)" : "rgba(217, 238, 228, 0.52)"}
                  returnKeyType="send"
                  accessibilityLabel={isNetworkMatch ? "رسالة قصيرة للأصدقاء" : "رسالة قصيرة"}
                  style={[
                    styles.friendInput,
                    { backgroundColor: appTheme.chrome.hudPodBg, color: appTheme.colors.cream },
                    isTactile && { borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth },
                  ]}
                />
                <TouchableOpacity
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel={isNetworkMatch ? "إرسال الرسالة للأصدقاء" : "إرسال الرسالة"}
                  onPress={handleSendChatText}
                  disabled={!friendDraft.trim()}
                  style={[
                    styles.friendSendBtn,
                    { backgroundColor: appTheme.colors.gold },
                    isTactile && { borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 3 },
                    !friendDraft.trim() && styles.friendSendBtnDisabled,
                  ]}
                >
                  <Text style={[styles.friendSendBtnText, { color: isTactile ? appTheme.colors.night : appTheme.colors.ink }]}>إرسال</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
});

function TactileIconButton({
  isTactile,
  reduceMotion,
  onPress,
  hitSlop,
  style,
  accessibilityLabel,
  accessibilityState,
  children,
}: {
  isTactile: boolean;
  reduceMotion: boolean;
  onPress: () => void;
  hitSlop?: { top: number; bottom: number; left: number; right: number };
  style?: StyleProp<ViewStyle>;
  accessibilityLabel: string;
  accessibilityState?: { expanded?: boolean; selected?: boolean };
  children: ReactNode;
}) {
  if (!isTactile || reduceMotion) {
    return (
      <TouchableOpacity
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        hitSlop={hitSlop}
        onPress={onPress}
        style={style}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      hitSlop={hitSlop}
      onPress={onPress}
      style={({ pressed }) => [style, pressed && styles.tactileIconPressed]}
    >
      {children}
    </Pressable>
  );
}

const ActiveTurnPill = memo(function ActiveTurnPill({
  isTactile,
  largeText,
}: {
  isTactile: boolean;
  largeText: boolean;
}) {
  const appTheme = useAppTheme();

  if (!isTactile) {
    return (
      <Text accessibilityLiveRegion="polite" style={[styles.turnHintFar, { backgroundColor: appTheme.chrome.hudPillBg, color: appTheme.colors.goldPale }, largeText && styles.tableHintLarge]}>
        دورك في اللعب
      </Text>
    );
  }

  return (
    <View
      style={[
        styles.turnHintFarPill,
        {
          backgroundColor: appTheme.tokens.primary,
          borderColor: appTheme.tokens.primaryHover,
          borderWidth: appTheme.style.cardBorderWidth,
          borderBottomWidth: 2.5,
          borderBottomColor: appTheme.tokens.primaryHover,
        },
      ]}
    >
      <Text
        accessibilityLiveRegion="polite"
        style={[
          {
            color: appTheme.tokens.primaryText,
            fontSize: 14,
            fontWeight: "900",
            fontFamily: APP_FONTS.extraBold,
            writingDirection: "rtl",
            textAlign: "center",
          },
          largeText && styles.tableHintLarge,
        ]}
      >
        دورك في اللعب
      </Text>
    </View>
  );
});

function TrumpSuitCrestEmblem({ suit, isSun = false, bid, fourColorDeck = false }: { suit: Suit | null; isSun?: boolean; bid: number | null; fourColorDeck?: boolean }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  if (isSun && !suit) {
    return (
      <Svg width={36} height={36} viewBox="0 0 40 40" accessibilityElementsHidden importantForAccessibility="no">
        <Circle cx={20} cy={20} r={17} fill={appTheme.colors.gold} stroke={appTheme.colors.goldDeep} strokeWidth={1.4} />
        <SvgText
          x={20}
          y={bid !== null ? 13 : 20}
          dy="0.35em"
          fill={appTheme.colors.night}
          fontSize={bid !== null ? 12 : 18}
          fontWeight="900"
          textAnchor="middle"
        >
          ☀
        </SvgText>
        {bid !== null && (
          <SvgText
            x={20}
            y={26.5}
            dy="0.35em"
            fill={appTheme.colors.night}
            fontSize={bid >= 10 ? 11.5 : 13}
            fontWeight="900"
            textAnchor="middle"
          >
            {String(bid)}
          </SvgText>
        )}
      </Svg>
    );
  }
  const activeSuit: Suit = suit ?? "spades";
  const isRed = activeSuit === "hearts" || activeSuit === "diamonds";
  const fourColorFill =
    fourColorDeck && suit !== null
      ? (activeSuit === "clubs"
          ? FOUR_COLOR_SUIT_TOKENS.clubs
          : activeSuit === "diamonds"
            ? FOUR_COLOR_SUIT_TOKENS.diamonds
            : null)
      : null;
  const suitFill =
    fourColorFill ??
    (isTactile && suit !== null
      ? appTheme.tokens.surface
      : isRed
        ? "#DC2626"
        : isTactile
          ? appTheme.colors.goldDeep
          : APP_COLORS.goldPale);
  const suitStroke =
    fourColorFill
      ? "rgba(255,248,231,0.48)"
      : isTactile && suit !== null
        ? "rgba(59,48,40,0.20)"
        : isRed
          ? "rgba(255,248,231,0.48)"
          : "rgba(16,45,35,0.45)";
  const bidFill = fourColorFill
    ? APP_COLORS.cream
    : isTactile && suit !== null
      ? appTheme.colors.gold
      : isRed
        ? APP_COLORS.cream
        : "#1C1008";
  const bidY =
    activeSuit === "hearts"
      ? 18.4
      : activeSuit === "diamonds"
        ? 20.1
        : activeSuit === "clubs"
          ? 20.8
          : 22.8;
  const bidFontSize =
    activeSuit === "diamonds"
      ? bid !== null && bid >= 10
        ? 11.4
        : 13.5
      : bid !== null && bid >= 10
        ? 12.4
        : 14.4;

  return (
    <Svg width={36} height={36} viewBox="0 0 40 40" accessibilityElementsHidden importantForAccessibility="no">
      {activeSuit === "diamonds" && (
        <Path
          d="M20 1.2 Q25.4 11.8 33.8 20 Q25.4 28.2 20 38.8 Q14.6 28.2 6.2 20 Q14.6 11.8 20 1.2 Z"
          fill={suitFill}
          stroke={suitStroke}
          strokeWidth={1.1}
          strokeLinejoin="round"
        />
      )}
      {activeSuit === "hearts" && (
        <Path
          d="M20 36.5 C18.2 35.1 3 24.6 3 14 C3 8.1 7.6 4 13 4 C16.3 4 18.8 5.8 20 8 C21.2 5.8 23.7 4 27 4 C32.4 4 37 8.1 37 14 C37 24.6 21.8 35.1 20 36.5 Z"
          fill={suitFill}
          stroke={suitStroke}
          strokeWidth={1}
        />
      )}
      {activeSuit === "spades" && (
        <Path
          d="M20 2.5 C20 2.5 4 15 4 23.3 C4 28.4 8.1 31.7 13 31.7 C15.8 31.7 17.9 30.4 19 29 L16 37.5 L24 37.5 L21 29 C22.1 30.4 24.2 31.7 27 31.7 C31.9 31.7 36 28.4 36 23.3 C36 15 20 2.5 20 2.5 Z"
          fill={suitFill}
          stroke={suitStroke}
          strokeWidth={0.9}
        />
      )}
      {activeSuit === "clubs" && (
        <>
          <Circle cx={20} cy={12.5} r={8.4} fill={suitFill} />
          <Circle cx={11.8} cy={22.7} r={8.1} fill={suitFill} />
          <Circle cx={28.2} cy={22.7} r={8.1} fill={suitFill} />
          <Circle cx={20} cy={20.7} r={7.2} fill={suitFill} />
          <Path d="M18.3 25.5 L15.6 37.5 L24.4 37.5 L21.7 25.5 Z" fill={suitFill} />
        </>
      )}
      {bid !== null && (
        <SvgText
          x={20}
          y={bidY}
          dy="0.35em"
          fill={bidFill}
          fontSize={bidFontSize}
          fontWeight="900"
          textAnchor="middle"
        >
          {String(bid)}
        </SvgText>
      )}
    </Svg>
  );
}

function TrumpCrestShield({ trump, isSun = false, bid, bidderName, largeText, fourColorDeck = false, crestFlashStyle, crestScaleStyle, isReverseCrossPairing = false }: { trump: Suit | null; isSun?: boolean; bid: number | null; bidderName: string | null; largeText: boolean; fourColorDeck?: boolean; crestFlashStyle?: AnimatedStyle<ViewStyle>; crestScaleStyle?: AnimatedStyle<ViewStyle>; isReverseCrossPairing?: boolean }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const hasChoice = Boolean(trump || isSun);
  const bidderLabel = bidderName ?? (isSun ? "صن ☀" : trump ? "طرنيب" : "المزايدة");
  const a11yLabel = isSun
    ? `صن بلا طرنيب${bid ? `، الطلب ${bid}` : ""}${bidderName ? `، صاحب الطلب ${bidderName}` : ""}`
    : trump
      ? `الطرنيب ${suitName(trump)}${bid ? `، الطلب ${bid}` : ""}${bidderName ? `، صاحب الطلب ${bidderName}` : ""}`
      : "المزايدة";
  return (
    <View style={styles.crestShield} accessible accessibilityLabel={a11yLabel}>
      {crestFlashStyle && (
        <Animated.View pointerEvents="none" style={[styles.crestFlashOverlay, crestFlashStyle]} />
      )}
      <View style={styles.crestCrown}>
        <RoyalBadgeArt
          source={getHubIconAsset("crown")}
          fallback="👑"
          size={18}
          fallbackStyle={styles.crestCrownText}
        />
      </View>
      <Animated.View
        style={[
          styles.crestBody,
          { backgroundColor: appTheme.chrome.hudPillBg },
          isReverseCrossPairing && !hasChoice && { backgroundColor: "rgba(12, 24, 20, 0.86)", borderColor: APP_COLORS.gold },
          hasChoice && [
            styles.crestBodyActive,
            isTactile && {
              backgroundColor: appTheme.tokens.primary,
              borderColor: appTheme.tokens.secondary,
              borderBottomColor: appTheme.tokens.primaryHover,
            },
          ],
          isTactile && {
            borderColor: hasChoice ? appTheme.tokens.secondary : appTheme.style.cardBorderColor,
            borderWidth: appTheme.style.cardBorderWidth,
            borderBottomWidth: 2.5,
            borderBottomColor: hasChoice ? appTheme.tokens.primaryHover : appTheme.style.cardLedgeColor,
          },
          crestScaleStyle,
        ]}
      >
        <TrumpSuitCrestEmblem suit={trump} isSun={isSun} bid={bid} fourColorDeck={fourColorDeck} />
        <Text
          maxFontSizeMultiplier={1.35}
          style={[
            styles.crestBidText,
            { color: hasChoice && isTactile ? appTheme.tokens.primaryText : isTactile ? appTheme.tokens.textPrimary : appTheme.colors.goldPale },
            largeText && styles.crestBidTextLarge,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
        >
          {bidderLabel}
        </Text>
      </Animated.View>
    </View>
  );
}

function TeamScorePod({ label, score, largeText, isReverseCrossPairing = false }: { label: string; score: number; largeText: boolean; isReverseCrossPairing?: boolean }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  return (
    <View
      style={[
        styles.scorePod,
        { backgroundColor: appTheme.chrome.hudPodBg },
        isTactile && {
          borderColor: appTheme.style.cardBorderColor,
          borderWidth: appTheme.style.cardBorderWidth,
          borderBottomWidth: 2,
          borderBottomColor: appTheme.style.cardLedgeColor,
        },
        isReverseCrossPairing && {
          backgroundColor: "rgba(12, 24, 20, 0.86)",
          borderColor: "rgba(227, 179, 65, 0.55)",
        },
      ]}
      accessible
      accessibilityLabel={`${label}: ${score}`}
    >
      <Text maxFontSizeMultiplier={1.35} style={[styles.scorePodLabel, { color: isTactile ? appTheme.tokens.accentInk : appTheme.colors.goldDeep }, largeText && styles.scorePodLabelLarge]}>{label}</Text>
      <View style={[styles.scorePodBox, { backgroundColor: appTheme.chrome.barTrackBg }, isTactile && { borderColor: appTheme.surfaces.divider }]}>
        <Text maxFontSizeMultiplier={1.35} style={[styles.scorePodScore, { color: appTheme.colors.cream }, largeText && styles.scorePodScoreLarge]}>{score}</Text>
      </View>
    </View>
  );
}

const ContractProgressMeter = memo(function ContractProgressMeter({
  meter,
  animationSpeed,
  largeText = false,
  reduceMotion = false,
  isReverseCrossPairing = false,
}: {
  meter: ContractMeterState;
  animationSpeed: AnimationSpeed;
  largeText?: boolean;
  reduceMotion?: boolean;
  isReverseCrossPairing?: boolean;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const pulse = useSharedValue(1);
  const meterShake = useSharedValue(0);
  const currentTricks = meter.current;
  const prevCurrent = useRef(currentTricks);
  const prevStatus = useRef(meter.status);
  const motion = animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;

  useEffect(() => {
    if (currentTricks > prevCurrent.current && !reduceMotion) {
      pulse.value = withSequence(
        withTiming(1.07, { duration: 140 * motion, easing: Easing.out(Easing.cubic) }),
        withTiming(1, { duration: 220 * motion, easing: Easing.inOut(Easing.cubic) }),
      );
    }
    prevCurrent.current = currentTricks;
  }, [currentTricks, motion, pulse, reduceMotion]);

  useEffect(() => {
    if (meter.status === "broken" && prevStatus.current !== "broken" && !reduceMotion) {
      meterShake.value = withSequence(
        withTiming(-4.5, { duration: 50 * motion, easing: Easing.out(Easing.cubic) }),
        withTiming(4.5, { duration: 50 * motion, easing: Easing.out(Easing.cubic) }),
        withTiming(-2.5, { duration: 45 * motion, easing: Easing.out(Easing.cubic) }),
        withTiming(1.2, { duration: 45 * motion, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 45 * motion, easing: Easing.out(Easing.cubic) }),
      );
    }
    prevStatus.current = meter.status;
  }, [meter.status, meterShake, motion, reduceMotion]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: meterShake.value }, { scale: pulse.value }],
  }));

  const fillColor = isTactile
    ? meter.status === "secured"
      ? appTheme.tokens.success
      : meter.status === "broken"
        ? appTheme.tokens.danger
        : meter.status === "one-away"
          ? appTheme.tokens.warning
          : appTheme.tokens.primary
    : meter.status === "secured"
      ? "#4ADE80"
      : meter.status === "broken"
        ? "#FCA5A5"
        : meter.status === "one-away"
          ? APP_COLORS.goldBright
          : APP_COLORS.gold;

  return (
    <Animated.View
      style={[
        styles.contractMeterPill,
        { backgroundColor: appTheme.chrome.hudPillBg },
        isTactile && {
          borderColor: appTheme.style.cardBorderColor,
          borderWidth: appTheme.style.cardBorderWidth,
          borderBottomWidth: 2,
          borderBottomColor: appTheme.style.cardLedgeColor,
        },
        isReverseCrossPairing && meter.status === "active" && {
          backgroundColor: "rgba(12, 24, 20, 0.86)",
          borderColor: "rgba(227, 179, 65, 0.55)",
        },
        largeText && styles.contractMeterPillLarge,
        meter.status === "one-away" && [styles.contractMeterOneAway, isTactile && { backgroundColor: appTheme.tokens.warningSoft, borderColor: appTheme.tokens.warning }],
        meter.status === "secured" && [styles.contractMeterSecured, isTactile && { backgroundColor: appTheme.tokens.successSoft, borderColor: appTheme.tokens.success }],
        meter.status === "broken" && [styles.contractMeterBroken, isTactile && { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.danger }],
        pulseStyle,
      ]}
      accessibilityLabel={`${meter.label} ${meter.current} من ${meter.target}`}
    >
      <Text maxFontSizeMultiplier={1.35} style={[styles.contractMeterLabel, largeText && styles.contractMeterLabelLarge, { color: fillColor }]} numberOfLines={1}>
        {meter.label}
      </Text>
      <View style={[styles.contractMeterTrack, isTactile && { backgroundColor: appTheme.chrome.barTrackBg }]}>
        <View style={[styles.contractMeterFill, { width: `${meter.progressPct}%`, backgroundColor: fillColor }]} />
      </View>
      <Text maxFontSizeMultiplier={1.35} style={[styles.contractMeterCount, largeText && styles.contractMeterCountLarge, { color: fillColor }]}>
        {meter.current} / {meter.target}{meter.badge ? ` ${meter.badge}` : ""}
      </Text>
    </Animated.View>
  );
});

function TurnTimerBadge({ isReverseCrossPairing = false }: { isReverseCrossPairing?: boolean }) {
  const timer = useTurnTimer();
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  if (timer.durationSeconds === 0 || (!timer.isActive && !timer.isExpired)) return null;
  const isUrgent = timer.isExpired || timer.remainingSeconds <= 5;
  const isWarning = !isUrgent && timer.remainingSeconds <= 10;
  const progress = (timer.remainingSeconds / timer.durationSeconds) * 100;
  return (
    <View
      accessible
      accessibilityLiveRegion={isUrgent ? "assertive" : "none"}
      accessibilityLabel={timer.isExpired ? "انتهى وقت الدور" : `الوقت المتبقي للدور ${timer.remainingSeconds} ثانية`}
      style={[
        styles.timerBadge,
        isTactile && {
          backgroundColor: appTheme.chrome.hudPillBg,
          borderColor: appTheme.style.cardBorderColor,
          borderWidth: appTheme.style.cardBorderWidth,
          borderBottomWidth: 2,
          borderBottomColor: appTheme.style.cardLedgeColor,
        },
        isReverseCrossPairing && {
          backgroundColor: "rgba(12, 24, 20, 0.86)",
          borderColor: "rgba(217, 238, 228, 0.45)",
        },
        isWarning && [
          styles.timerBadgeWarning,
          isTactile && { backgroundColor: appTheme.tokens.warningSoft, borderColor: appTheme.tokens.warning },
          isReverseCrossPairing && { backgroundColor: "rgba(48, 34, 8, 0.90)" },
        ],
        isUrgent && [
          styles.timerBadgeUrgent,
          isTactile && { backgroundColor: appTheme.tokens.dangerSoft, borderColor: appTheme.tokens.danger },
          isReverseCrossPairing && { backgroundColor: "rgba(66, 18, 18, 0.90)" },
        ],
      ]}
    >
      <Text maxFontSizeMultiplier={1.35} style={[styles.timerLabel, { color: appTheme.colors.cream }]}>
        {timer.isExpired ? "انتهى الوقت" : `وقت الدور ${timer.remainingSeconds} ث`}
      </Text>
      <View style={[styles.timerTrack, isTactile && { backgroundColor: appTheme.chrome.barTrackBg }]}>
        <View
          style={[
            styles.timerFill,
            isTactile && { backgroundColor: appTheme.colors.slate },
            isWarning && [styles.timerFillWarning, isTactile && { backgroundColor: appTheme.colors.goldBright }],
            isUrgent && [styles.timerFillUrgent, isTactile && { backgroundColor: appTheme.colors.danger }],
            { width: `${progress}%` },
          ]}
        />
      </View>
    </View>
  );
}

function DropTarget({ visible, progress }: { visible: boolean; progress: SharedValue<number> }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const animatedStyle = useAnimatedStyle(() => {
    const clamped = Math.max(0, Math.min(1, progress.value));
    return {
      opacity: visible ? clamped : 0,
      transform: [{ scale: 0.92 + clamped * 0.08 }],
    };
  }, [visible]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.dropTarget,
        {
          borderColor: appTheme.colors.gold,
          backgroundColor: appTheme.surfaces.accentSoft,
        },
        animatedStyle,
      ]}
    >
      <Text
        maxFontSizeMultiplier={1.25}
        style={[
          styles.dropTargetText,
          { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale },
        ]}
      >
        أفلت الورقة هنا
      </Text>
    </Animated.View>
  );
}

const TRUMP_REVEAL_SPARKS = [
  { id: 0, dx: -56, dy: -22 },
  { id: 1, dx: 56, dy: -22 },
  { id: 2, dx: -44, dy: 30 },
  { id: 3, dx: 44, dy: 30 },
] as const;

const TrumpRevealBurst = memo(function TrumpRevealBurst({
  suit,
  isSun = false,
  mode,
  revealKey,
  enabled,
  animationSpeed,
  fourColorDeck = false,
}: {
  suit: Suit | null;
  isSun?: boolean;
  mode: TrumpRevealMode;
  revealKey: string | null;
  enabled: boolean;
  animationSpeed: AnimationSpeed;
  fourColorDeck?: boolean;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const [visible, setVisible] = useState(false);
  const progress = useSharedValue(0);
  const lastRevealKeyRef = useRef<string | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const motion = animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;
  const active = Boolean(suit || isSun);

  useEffect(() => {
    if (!enabled || !active || !revealKey || mode === "crest-flash") return;
    if (lastRevealKeyRef.current === revealKey) return;
    lastRevealKeyRef.current = revealKey;

    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    const duration = Math.round(1150 * motion);
    setVisible(true);
    cancelAnimation(progress);
    progress.value = 0;
    progress.value = withTiming(1, { duration, easing: Easing.out(Easing.cubic) });

    hideTimerRef.current = setTimeout(() => {
      setVisible(false);
      hideTimerRef.current = null;
    }, duration + 60);
  }, [active, enabled, isSun, mode, motion, progress, revealKey, suit]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      cancelAnimation(progress);
    };
  }, [progress]);

  const bloomStyle = useAnimatedStyle(() => ({
    opacity: progress.value > 0.01 ? (1 - progress.value) * 0.88 : 0,
    transform: [{ scale: 0.55 + progress.value * 0.9 }],
  }));

  const medallionStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const opacity = t < 0.14 ? t / 0.14 : t > 0.72 ? (1 - t) / 0.28 : 1;
    const scale = t < 0.24 ? 0.68 + (t / 0.24) * 0.4 : t < 0.42 ? 1.08 - ((t - 0.24) / 0.18) * 0.08 : 1 - (t - 0.42) * 0.06;
    return { opacity, transform: [{ scale }] };
  });

  if (mode === "crest-flash" || !active || !visible) return null;

  const isSunBurst = isSun && !suit;
  const isRed = suit === "hearts" || suit === "diamonds";

  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={styles.trumpRevealHost}
    >
      <Animated.View pointerEvents="none" style={[styles.trumpRevealBloom, isTactile && { borderColor: appTheme.tokens.secondary, backgroundColor: "rgba(214, 163, 58, 0.22)" }, bloomStyle]} />
      {TRUMP_REVEAL_SPARKS.map((spark) => (
        <TrumpRevealSpark key={spark.id} dx={spark.dx} dy={spark.dy} progress={progress} />
      ))}
      <Animated.View pointerEvents="none" style={[styles.trumpRevealMedallion, { backgroundColor: appTheme.chrome.hudStrongBg }, isTactile && { borderColor: appTheme.colors.gold, borderWidth: 2, borderBottomWidth: 4 }, medallionStyle]}>
        {isSunBurst ? (
          <>
            <Text
              style={[
                styles.trumpRevealSymbol,
                { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldBright },
              ]}
            >
              ☀
            </Text>
            <Text style={[styles.trumpRevealLabel, { color: appTheme.colors.cream }]}>صن · بلا طرنيب</Text>
          </>
        ) : suit ? (
          <>
            <Text
              style={[
                styles.trumpRevealSymbol,
                { color: isTactile ? appTheme.colors.cream : appTheme.colors.goldPale },
                isRed && styles.crestSuitRed,
                fourColorDeck && suit === "clubs" && { color: isTactile ? FOUR_COLOR_SUIT_TOKENS.clubs : FOUR_COLOR_ON_DARK_TOKENS.clubs },
                fourColorDeck && suit === "diamonds" && { color: isTactile ? FOUR_COLOR_SUIT_TOKENS.diamonds : FOUR_COLOR_ON_DARK_TOKENS.diamonds },
              ]}
            >
              {suitSymbol(suit)}
            </Text>
            <Text style={[styles.trumpRevealLabel, { color: appTheme.colors.cream }]}>{suitName(suit)}</Text>
          </>
        ) : null}
      </Animated.View>
    </View>
  );
});

const TrumpRevealSpark = memo(function TrumpRevealSpark({
  dx,
  dy,
  progress,
}: {
  dx: number;
  dy: number;
  progress: SharedValue<number>;
}) {
  const sparkStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const opacity = t <= 0 || t >= 1 ? 0 : t < 0.22 ? t / 0.22 : 1 - (t - 0.22) / 0.78;
    return {
      opacity,
      transform: [
        { translateX: dx * t },
        { translateY: dy * t },
        { scale: 0.65 + (1 - t) * 0.45 },
      ],
    };
  });
  return (
    <Animated.Text pointerEvents="none" style={[styles.trumpRevealSpark, sparkStyle]}>
      ✦
    </Animated.Text>
  );
});

const CUT_SPARK_ANGLES = [0, 60, 120, 180, 240, 300] as const;

const TrumpCutSpark = memo(function TrumpCutSpark({
  angleDeg,
  progress,
}: {
  angleDeg: number;
  progress: SharedValue<number>;
}) {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad) * 44;
  const dy = Math.sin(rad) * 52;
  const sparkStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const fade = t <= 0 || t >= 1 ? 0 : t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
    return {
      opacity: fade,
      transform: [
        { translateX: dx * t },
        { translateY: dy * t },
        { rotate: "45deg" },
        { scale: 1 - t * 0.45 },
      ],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.trumpCutSpark, sparkStyle]} />;
});

const TrumpCutImpact = memo(function TrumpCutImpact({
  cardId,
  animationSpeed,
}: {
  cardId: string;
  animationSpeed: AnimationSpeed;
}) {
  const shockOuter = useSharedValue(0);
  const shockInner = useSharedValue(0);
  const sparks = useSharedValue(0);
  const motion = animationSpeed === "هادئة" ? 1.28 : animationSpeed === "سريعة" ? 0.72 : 1;

  useEffect(() => {
    shockOuter.value = 0;
    shockInner.value = 0;
    sparks.value = 0;
    shockOuter.value = withDelay(
      275 * motion,
      withTiming(1, { duration: 480 * motion, easing: Easing.out(Easing.cubic) }),
    );
    shockInner.value = withDelay(
      320 * motion,
      withTiming(1, { duration: 420 * motion, easing: Easing.out(Easing.cubic) }),
    );
    sparks.value = withDelay(
      275 * motion,
      withTiming(1, { duration: 480 * motion, easing: Easing.out(Easing.cubic) }),
    );
    return () => {
      cancelAnimation(shockOuter);
      cancelAnimation(shockInner);
      cancelAnimation(sparks);
    };
  }, [cardId, motion, shockInner, shockOuter, sparks]);

  const outerRingStyle = useAnimatedStyle(() => ({
    opacity: shockOuter.value > 0.01 ? (1 - shockOuter.value) * 0.9 : 0,
    transform: [{ scale: 0.75 + shockOuter.value * 0.73 }],
  }));

  const innerRingStyle = useAnimatedStyle(() => ({
    opacity: shockInner.value > 0.01 ? (1 - shockInner.value) * 0.9 : 0,
    transform: [{ scale: 0.75 + shockInner.value * 0.73 }],
  }));

  return (
    <View pointerEvents="none" style={styles.trumpCutImpactHost}>
      <Animated.View pointerEvents="none" style={[styles.trumpCutShockRingOuter, outerRingStyle]} />
      <Animated.View pointerEvents="none" style={[styles.trumpCutShockRingInner, innerRingStyle]} />
      {CUT_SPARK_ANGLES.map((angle) => (
        <TrumpCutSpark key={angle} angleDeg={angle} progress={sparks} />
      ))}
    </View>
  );
});

const FLOATING_GAIN_TARGETS = {
  0: { x: 0, y: 128 },
  1: { x: 112, y: 0 },
  2: { x: 0, y: -124 },
  3: { x: -112, y: 0 },
} as const;

const FloatingTrickGain = memo(function FloatingTrickGain({
  winnerId,
  triggerKey,
  animationSpeed,
}: {
  winnerId: 0 | 1 | 2 | 3 | null;
  triggerKey: string | null;
  animationSpeed: AnimationSpeed;
}) {
  const [visible, setVisible] = useState(false);
  const progress = useSharedValue(0);
  const lastTriggerKeyRef = useRef<string | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const motion = animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;

  useEffect(() => {
    if (winnerId === null || !triggerKey) return;
    if (lastTriggerKeyRef.current === triggerKey) return;
    lastTriggerKeyRef.current = triggerKey;

    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    const delayMs = Math.round(180 * motion);
    const flightMs = Math.round(720 * motion);
    setVisible(true);
    cancelAnimation(progress);
    progress.value = 0;
    progress.value = withDelay(
      delayMs,
      withTiming(1, { duration: flightMs, easing: Easing.out(Easing.cubic) }),
    );

    hideTimerRef.current = setTimeout(() => {
      setVisible(false);
      hideTimerRef.current = null;
    }, delayMs + flightMs + 60);
  }, [motion, progress, triggerKey, winnerId]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      cancelAnimation(progress);
    };
  }, [progress]);

  const target = winnerId === null ? FLOATING_GAIN_TARGETS[0] : FLOATING_GAIN_TARGETS[winnerId];
  const pillStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const opacity = t <= 0 ? 0 : t < 0.14 ? t / 0.14 : t > 0.72 ? (1 - t) / 0.28 : 1;
    const scale = t < 0.22 ? 0.6 + (t / 0.22) * 0.55 : 1.15 - ((t - 0.22) / 0.78) * 0.2;
    return {
      opacity,
      transform: [
        { translateX: target.x * t },
        { translateY: target.y * t },
        { scale },
      ],
    };
  });

  if (!visible || winnerId === null) return null;

  const isOwnTeam = teamOf(winnerId) === 0;

  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        styles.floatingGainPill,
        isOwnTeam ? styles.floatingGainPillOwn : styles.floatingGainPillOpp,
        pillStyle,
      ]}
    >
      <Text style={[styles.floatingGainText, !isOwnTeam && [styles.floatingGainTextOpp, { color: "#FFFCF5" }]]}>+1</Text>
    </Animated.View>
  );
});

const TrickCard = memo(function TrickCard({ card, seat, cardFace, cardFaceStyle = "auto", pipSize, emblemSize, accent, animationSpeed, reduceMotion = false, isTrumpCut = false, collectingWinner, contractDecisive = false, contractDecisiveTone = "good" }: { card: MatchState["trick"]["plays"][number]["card"]; seat: 0 | 1 | 2 | 3; cardFace: CardFacePalette; cardFaceStyle?: CardFaceStyle; pipSize: CardSymbolSize; emblemSize: CardSymbolSize; accent: string; animationSpeed: AnimationSpeed; /** تقليل الحركة: بلا سحب وبلا تلاشٍ عند الحسم. */ reduceMotion?: boolean; isTrumpCut?: boolean; collectingWinner: 0 | 1 | 2 | 3 | null; contractDecisive?: boolean; contractDecisiveTone?: "good" | "broken" }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const progress = useSharedValue(0);
  const gather = useSharedValue(0);
  const sweep = useSharedValue(0);
  const highlight = useSharedValue(0);
  const impact = useSharedValue(0);
  const cutRing = useSharedValue(0);
  const cutTag = useSharedValue(0);
  const contractGlow = useSharedValue(0);
  const contractShake = useSharedValue(0);
  const travel = TRICK_TRAVEL[seat];
  const motion = animationSpeed === "هادئة" ? 1.28 : animationSpeed === "سريعة" ? 0.72 : 1;
  const isWinnerCard = collectingWinner !== null && collectingWinner === seat;

  // دخول الورقة وضربة القطع يعملان مرة واحدة عند رمي الورقة فقط (لا يُعادان عند حسم العقد).
  useEffect(() => {
    progress.value = 0;
    progress.value = withTiming(1, { duration: 320 * motion, easing: Easing.out(Easing.cubic) });
    // ضربة القطع: نبضة سريعة وحلقة متوسعة وشارة «قطع!» لحظة استقرار الورقة على الطاولة
    impact.value = 0;
    cutRing.value = 0;
    cutTag.value = 0;
    if (isTrumpCut) {
      impact.value = withDelay(
        280 * motion,
        withSequence(
          withTiming(1, { duration: 110 * motion, easing: Easing.out(Easing.cubic) }),
          withTiming(0, { duration: 260 * motion, easing: Easing.out(Easing.cubic) }),
        ),
      );
      cutRing.value = withDelay(
        280 * motion,
        withTiming(1, { duration: 520 * motion, easing: Easing.out(Easing.cubic) }),
      );
      cutTag.value = withDelay(
        260 * motion,
        withSequence(
          withTiming(1, { duration: 130 * motion, easing: Easing.out(Easing.cubic) }),
          withDelay(610 * motion, withTiming(0, { duration: 160 * motion, easing: Easing.in(Easing.cubic) })),
        ),
      );
    }
  }, [card.id, cutRing, cutTag, impact, isTrumpCut, motion, progress]);

  // مؤثر حسم/كسر العقد مستقل تمامًا عن دخول الورقة حتى لا يعيد رمي الورقة الفائزة،
  // ويبدأ فور لحظة إبراز الفائز لينتهي قبل سحب الأوراق إلى الفائز.
  useEffect(() => {
    contractGlow.value = 0;
    contractShake.value = 0;
    if (!contractDecisive) return;
    contractGlow.value = withDelay(
      60 * motion,
      withSequence(
        withTiming(0.9, { duration: 110 * motion, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 340 * motion, easing: Easing.inOut(Easing.cubic) }),
      ),
    );
    if (contractDecisiveTone === "broken") {
      contractShake.value = withDelay(
        60 * motion,
        withSequence(
          withTiming(-3.5, { duration: 50 * motion, easing: Easing.out(Easing.cubic) }),
          withTiming(3.5, { duration: 50 * motion, easing: Easing.out(Easing.cubic) }),
          withTiming(-2, { duration: 45 * motion, easing: Easing.out(Easing.cubic) }),
          withTiming(1, { duration: 45 * motion, easing: Easing.out(Easing.cubic) }),
          withTiming(0, { duration: 45 * motion, easing: Easing.out(Easing.cubic) }),
        ),
      );
    }
  }, [contractDecisive, contractDecisiveTone, contractGlow, contractShake, motion]);

  useEffect(() => {
    gather.value = 0;
    sweep.value = 0;
    highlight.value = 0;
    if (collectingWinner === null) return;
    // تقليل الحركة: بلا سحب نحو الفائز وبلا تلاشٍ — تبقى الأوراق في
    // مكانها معتمة حتى التقدّم التلقائي.
    if (reduceMotion) return;
    // وقفة إبراز: الورقة الفائزة تتوهج وترتفع قليلًا قبل أن تُسحب اللمّة نحو الفائز
    if (collectingWinner === seat) {
      highlight.value = withDelay(60 * motion, withTiming(1, { duration: 260 * motion, easing: Easing.out(Easing.cubic) }));
    }
    gather.value = withDelay(360 * motion, withTiming(1, { duration: 170 * motion, easing: Easing.inOut(Easing.cubic) }));
    sweep.value = withDelay(610 * motion, withTiming(1, { duration: 280 * motion, easing: Easing.in(Easing.cubic) }));
  }, [collectingWinner, gather, highlight, motion, reduceMotion, seat, sweep]);

  const travelStyle = useAnimatedStyle(() => ({
    // التلاشي عند السحب: معتمة تماماً أثناء ثلثي السحب الأولين، ثم
    // تتلاشى في الثلث الأخير فقط (مرآة `collectSweepOpacity` في
    // table-display.ts — الصيغة الخطية القديمة `(1 - sweep)` جعلت
    // الأوراق الأربع شبحية شبه شفافة طوال الحسم).
    opacity: (0.28 + progress.value * 0.72) * (1 - Math.max(0, (sweep.value - 0.65) / 0.35)),
    transform: [
      {
        translateX:
          (1 - progress.value) * travel.x +
          gather.value * GATHER_TO_CENTER[seat].x +
          (collectingWinner === null ? 0 : sweep.value * SWEEP_TO_WINNER[collectingWinner].x),
      },
      {
        translateY:
          (1 - progress.value) * travel.y +
          gather.value * GATHER_TO_CENTER[seat].y +
          (collectingWinner === null ? 0 : sweep.value * SWEEP_TO_WINNER[collectingWinner].y),
      },
      { scale: (0.78 + progress.value * 0.22) * (1 - sweep.value * 0.18) },
      { rotate: travel.rotation },
    ],
  }));

  const liftStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: contractShake.value },
      { translateY: -highlight.value * 7 },
      { scale: (1 + highlight.value * 0.07) * (1 + impact.value * 0.13) },
    ],
  }));

  const glowStyle = useAnimatedStyle(() => ({
    opacity: highlight.value,
  }));

  const flashStyle = useAnimatedStyle(() => ({
    opacity: impact.value * 0.85,
  }));

  const cutRingStyle = useAnimatedStyle(() => ({
    opacity: (1 - cutRing.value) * (cutRing.value > 0.01 ? 0.9 : 0),
    transform: [{ scale: 0.95 + cutRing.value * 0.65 }],
  }));

  const cutTagStyle = useAnimatedStyle(() => ({
    opacity: cutTag.value,
    transform: [
      { translateY: -8 - cutTag.value * 12 },
      { scale: 0.85 + cutTag.value * 0.15 },
    ],
  }));

  const contractGlowStyle = useAnimatedStyle(() => ({
    opacity: contractGlow.value,
    transform: [{ scale: 1 + contractGlow.value * 0.05 }],
  }));

  return (
    <Animated.View style={[styles.playSlot, styles[travel.slot], travelStyle]}>
      <Animated.View style={liftStyle}>
        <PlayingCard card={card} compact cardFace={cardFace} cardFaceStyle={cardFaceStyle} pipSize={pipSize} emblemSize={emblemSize} animationSpeed={animationSpeed} />
        {isWinnerCard && (
          <Animated.View pointerEvents="none" style={[styles.winnerGlow, { borderColor: accent, shadowColor: accent }, glowStyle]} />
        )}
        {isTrumpCut && (
          <>
            <Animated.View pointerEvents="none" style={[styles.trumpFlash, flashStyle]} />
            <Animated.View pointerEvents="none" style={[styles.trumpCutRing, cutRingStyle]} />
            <TrumpCutImpact cardId={card.id} animationSpeed={animationSpeed} />
            <Animated.View
              pointerEvents="none"
              style={[
                styles.trumpCutTag,
                isTactile && { backgroundColor: appTheme.tokens.danger, borderColor: appTheme.tokens.secondary },
                cutTagStyle,
              ]}
            >
              <Text style={[styles.trumpCutTagText, { color: isTactile ? appTheme.tokens.primaryText : "#FFFCF5" }]}>قطع!</Text>
            </Animated.View>
          </>
        )}
        {contractDecisive && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.contractDecisiveGlow,
              contractDecisiveTone === "broken" && styles.contractDecisiveGlowBroken,
              contractGlowStyle,
            ]}
          />
        )}
      </Animated.View>
    </Animated.View>
  );
});

const TRICK_TRAVEL = {
  0: { x: 0, y: 50, rotation: "0deg", slot: "playBottom" },
  1: { x: 50, y: 0, rotation: "0deg", slot: "playRight" },
  2: { x: 0, y: -50, rotation: "0deg", slot: "playTop" },
  3: { x: -50, y: 0, rotation: "0deg", slot: "playLeft" },
} as const;

const GATHER_TO_CENTER = {
  0: { x: 0, y: -20 },
  1: { x: -20, y: 0 },
  2: { x: 0, y: 20 },
  3: { x: 20, y: 0 },
} as const;

const SWEEP_TO_WINNER = {
  0: { x: 0, y: 120 },
  1: { x: 120, y: 0 },
  2: { x: 0, y: -120 },
  3: { x: -120, y: 0 },
} as const;

function currentSeat(state: MatchState) {
  if (state.phase !== "playing") return null;
  return state.trick.plays.length === 0 ? state.trick.leaderId : ((state.trick.plays.at(-1)!.playerId + 1) % 4);
}

const PlayerSeat = memo(function PlayerSeat({ name, persona, avatarSource, avatarFrame = null, titleLabel = null, tricksWon, cards, position, active, isTrickWinner = false, isLeader = false, isHotStreak = false, animationSpeed = "متوازنة", cardBackPattern, accent = APP_COLORS.gold, density, largeText, showProfileCard, onPersonaPress, onSeatPress }: { name: string; persona?: ReturnType<typeof getAiPersona>; avatarSource?: ImageSourcePropType; avatarFrame?: AvatarFrameId | null; titleLabel?: string | null; tricksWon: number; cards: number; position: "top" | "left" | "right" | "bottom"; active: boolean; isTrickWinner?: boolean; isLeader?: boolean; isHotStreak?: boolean; animationSpeed?: AnimationSpeed; reduceMotion?: boolean; cardBackPattern: CardBackPattern; accent?: string; density: OpponentCardDensity; largeText: boolean; showProfileCard: boolean; onPersonaPress: (persona: ReturnType<typeof getAiPersona>) => void; onSeatPress?: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isSideSeat = position === "left" || position === "right";
  const isTopSeat = position === "top";
  const isBottomSeat = position === "bottom";
  const previousCards = useRef(cards);
  const handPulse = useSharedValue(0);
  const trickWinnerPulse = useSharedValue(0);
  const hotStreakPulse = useSharedValue(0);
  const motion = animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;

  useEffect(() => {
    if (isTopSeat && cards < previousCards.current) {
      handPulse.value = 0;
      handPulse.value = withSequence(
        withTiming(1, { duration: 130, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 210, easing: Easing.inOut(Easing.cubic) }),
      );
    }
    previousCards.current = cards;
  }, [cards, handPulse, isTopSeat]);

  useEffect(() => {
    if (isTrickWinner) {
      trickWinnerPulse.value = 0;
      trickWinnerPulse.value = withSequence(
        withTiming(1, { duration: 200 * motion, easing: Easing.out(Easing.cubic) }),
        withTiming(0.45, { duration: 240 * motion, easing: Easing.inOut(Easing.cubic) }),
        withTiming(1, { duration: 220 * motion, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 320 * motion, easing: Easing.inOut(Easing.cubic) }),
      );
    } else {
      trickWinnerPulse.value = withTiming(0, { duration: 140 * motion, easing: Easing.out(Easing.cubic) });
    }
  }, [isTrickWinner, motion, trickWinnerPulse]);

  useEffect(() => {
    if (isHotStreak) {
      cancelAnimation(hotStreakPulse);
      hotStreakPulse.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 900 * motion, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.28, { duration: 900 * motion, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      );
    } else {
      cancelAnimation(hotStreakPulse);
      hotStreakPulse.value = withTiming(0, { duration: 200 * motion, easing: Easing.out(Easing.cubic) });
    }
    return () => {
      cancelAnimation(hotStreakPulse);
    };
  }, [hotStreakPulse, isHotStreak, motion]);

  const partnerHandLossStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -4 * handPulse.value }, { scale: 1 + 0.025 * handPulse.value }],
  }));

  const trickWinnerRingStyle = useAnimatedStyle(() => ({
    opacity: trickWinnerPulse.value,
    transform: [{ scale: 1 + trickWinnerPulse.value * 0.16 }],
  }));

  const hotStreakRingStyle = useAnimatedStyle(() => ({
    opacity: hotStreakPulse.value,
    transform: [{ scale: 0.96 + hotStreakPulse.value * 0.14 }],
  }));

  return (
    <View style={[styles.playerSeat, styles[position]]}>
      {isSideSeat && (
        <OpponentSideFan
          count={cards}
          side={position}
          pattern={cardBackPattern}
          density={density}
          accessibilityLabel={`أوراق ${name} المتبقية: ${cards}`}
        />
      )}
      {isTopSeat && (
        <Animated.View pointerEvents="none" style={[styles.topRadialFanWrap, partnerHandLossStyle]}>
          <OpponentTopFan count={cards} pattern={cardBackPattern} density={density} showCountBadge={false} accessibilityLabel={`أوراق ${name} المتبقية: ${cards}`} />
        </Animated.View>
      )}
      <View style={styles.avatarWrapper}>
        <Animated.View pointerEvents="none" style={[styles.hotStreakRing, hotStreakRingStyle]} />
        <View
          style={[
            styles.haloRing,
            active && styles.turnAuraRing,
            isTactile && styles.tactileOuterAvatarRing,
            {
              borderColor: isTactile
                ? (active ? appTheme.tokens.secondary : appTheme.tokens.border)
                : accent,
              shadowColor: isTactile ? (active ? appTheme.tokens.secondary : "transparent") : accent,
            },
            isTactile && active && { backgroundColor: appTheme.tokens.secondary, shadowOpacity: 0.45, shadowRadius: 8 },
          ]}
        />
        <Animated.View pointerEvents="none" style={[styles.trickWinnerRing, trickWinnerRingStyle]} />
        <AvatarFrameRing frame={avatarFrame ?? null} style={styles.seatAvatarFrameWrap}>
          <TouchableOpacity
            activeOpacity={0.82}
            accessibilityRole={(persona || onSeatPress) && showProfileCard ? "button" : undefined}
            accessibilityLabel={(persona || onSeatPress) && showProfileCard ? `عرض بطاقة ${persona?.name ?? name}` : `الصورة الرمزية للاعب ${name}`}
            disabled={(!persona && !onSeatPress) || !showProfileCard}
            onPress={() => {
              if (!showProfileCard) return;
              if (onSeatPress) onSeatPress();
              else if (persona) onPersonaPress(persona);
            }}
            style={[
              styles.avatar,
              { backgroundColor: appTheme.colors.pine },
              isTactile && styles.tactileAvatarRim,
              active && [styles.avatarActive, isTactile && { borderColor: appTheme.tokens.surface }],
            ]}
          >
            {persona ? (
              <Image source={persona.avatarSource ?? { uri: persona.avatarUri }} style={styles.avatarImage} accessibilityLabel={`الصورة الرمزية للاعب ${persona.name}`} />
            ) : avatarSource ? (
              <Image source={avatarSource} style={styles.avatarImage} accessibilityLabel={`الصورة الرمزية للاعب ${name}`} />
            ) : (
              <Text maxFontSizeMultiplier={1.25} style={[styles.avatarText, { color: appTheme.colors.cream }]}>{name.slice(0, 1)}</Text>
            )}
          </TouchableOpacity>
        </AvatarFrameRing>
        {isLeader && (
          <View
            pointerEvents="none"
            style={[
              styles.leaderChip,
              { backgroundColor: isTactile ? appTheme.tokens.secondary : appTheme.colors.deepGreen },
              isTactile && { borderColor: appTheme.tokens.secondaryHover },
              position === "left" || isTopSeat || isBottomSeat ? styles.leaderChipLeft : styles.leaderChipRight,
            ]}
          >
            <Text maxFontSizeMultiplier={1.25} style={[styles.leaderChipText, isTactile && { color: appTheme.tokens.secondaryText }]}>◈</Text>
          </View>
        )}
        <View
          pointerEvents="none"
          style={[
            styles.cardCountPill,
            isTopSeat ? styles.topAvatarBadge : styles.sideAvatarBadge,
            { borderColor: isTactile ? appTheme.tokens.surface : appTheme.colors.ink },
            isTactile && { backgroundColor: appTheme.tokens.primary, borderWidth: 1.5 },
            !isTopSeat && (position === "left" ? styles.sideAvatarBadgeLeft : styles.sideAvatarBadgeRight),
            isBottomSeat && isTrickWinner && [
              styles.humanTricksPillWin,
              isTactile && { backgroundColor: appTheme.tokens.secondary, borderColor: appTheme.tokens.secondaryHover },
            ],
          ]}
        >
          <Text
            maxFontSizeMultiplier={1.35}
            style={[
              styles.cardCountText,
              { color: isTactile ? (isBottomSeat && isTrickWinner ? appTheme.tokens.secondaryText : appTheme.tokens.primaryText) : appTheme.colors.moss },
              largeText && styles.cardCountTextLarge,
            ]}
          >
            {tricksWon}
          </Text>
        </View>
      </View>

      <View style={[styles.seatInfoRow, isTopSeat && styles.seatInfoRowTop]}>
        <View
          style={[
            styles.nameRow,
            { backgroundColor: appTheme.chrome.hudPillBg },
            isTactile && {
              borderColor: appTheme.style.cardBorderColor,
              borderWidth: appTheme.style.cardBorderWidth,
              borderBottomWidth: 2,
              borderBottomColor: appTheme.style.cardLedgeColor,
            },
            isSideSeat && styles.nameRowSide,
            isSideSeat && largeText && styles.nameRowSideLarge,
            isTopSeat && styles.nameRowTop,
            isTopSeat && largeText && styles.nameRowTopLarge,
            isBottomSeat && styles.nameRowBottom,
            isBottomSeat && largeText && styles.nameRowBottomLarge,
          ]}
        >
          <Text maxFontSizeMultiplier={1.25} style={[styles.playerName, { color: appTheme.colors.cream }, largeText && styles.playerNameLarge]} numberOfLines={1}>
            {isSideSeat ? formatCompactSeatName(name) : name}
          </Text>
          {Boolean(titleLabel) && (isBottomSeat || isTopSeat) ? (
            <Text
              maxFontSizeMultiplier={1.2}
              style={[
                styles.seatTitleText,
                { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale },
              ]}
              numberOfLines={1}
            >
              {`✦ ${titleLabel}`}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
});

function OnlinePlayerInfoCard({
  player,
  role,
  onClose,
}: {
  player: Player | null;
  role: "partner" | "opponent";
  onClose: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const roleLabel = role === "partner" ? "شريكك في الطاولة" : "لاعب في الطاولة";
  const closeA11yLabel = role === "partner" ? "إغلاق بطاقة الشريك" : "إغلاق بطاقة اللاعب";
  const avatarSource = player
    ? resolveAvatarSource({ avatarKey: player.avatarKey ?? GUEST_DEFAULT_AVATAR_KEY })
    : null;
  const levelLabel =
    player && typeof player.level === "number" && player.level > 0
      ? `المستوى ${player.level}`
      : null;

  return (
    <Modal visible={player !== null} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.personaModal}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeA11yLabel}
          onPress={onClose}
          style={[styles.personaBackdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}
        />
        {player && (
          <View
            accessibilityViewIsModal
            style={[
              [styles.personaCard, WEB_MODAL_SHEET_FRAME],
              { backgroundColor: appTheme.chrome.modalSheetBg },
              isTactile && {
                borderColor: appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
              },
            ]}
          >
            <View style={styles.personaCardHeader}>
              {avatarSource ? (
                <Image
                  source={avatarSource}
                  style={[
                    styles.personaCardAvatar,
                    { backgroundColor: appTheme.colors.pine },
                    isTactile && { borderColor: appTheme.style.cardBorderColor },
                  ]}
                  accessibilityLabel={`الصورة الرمزية للاعب ${player.name}`}
                />
              ) : (
                <View
                  style={[
                    styles.personaCardAvatar,
                    {
                      backgroundColor: appTheme.colors.pine,
                      alignItems: "center",
                      justifyContent: "center",
                    },
                    isTactile && { borderColor: appTheme.style.cardBorderColor },
                  ]}
                >
                  <Text style={[styles.avatarText, { color: appTheme.colors.cream }]}>
                    {player.name.slice(0, 1)}
                  </Text>
                </View>
              )}
              <View style={styles.personaCardTitleGroup}>
                <View
                  style={[
                    styles.personaRolePill,
                    role === "partner"
                      ? [
                          styles.personaRolePillPartner,
                          isTactile && {
                            backgroundColor: appTheme.chrome.homeCardSolvedBg,
                            borderColor: appTheme.colors.slate,
                          },
                        ]
                      : [
                          styles.personaRolePillOpponent,
                          isTactile && {
                            backgroundColor: appTheme.surfaces.cardSurface,
                            borderColor: appTheme.style.cardBorderColor,
                          },
                        ],
                  ]}
                >
                  <Text
                    style={[
                      styles.personaCardEyebrow,
                      { color: appTheme.colors.goldPale },
                      role === "partner" && [
                        styles.personaCardEyebrowPartner,
                        isTactile && { color: appTheme.colors.slate },
                      ],
                    ]}
                  >
                    {roleLabel}
                  </Text>
                </View>
                <Text style={[styles.personaCardTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>
                  {player.name}
                </Text>
                {player.title ? (
                  <Text style={[styles.personaCardSubtitle, { color: appTheme.colors.goldPale }]} numberOfLines={1}>
                    {player.title}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={closeA11yLabel}
                hitSlop={TOUCH_SLOP}
                onPress={onClose}
                style={[
                  styles.personaHeaderClose,
                  isTactile && {
                    backgroundColor: appTheme.surfaces.cardSurface,
                    borderColor: appTheme.style.cardBorderColor,
                    borderWidth: appTheme.style.cardBorderWidth,
                    borderBottomWidth: 3,
                  },
                ]}
              >
                <Text style={[styles.personaHeaderCloseText, { color: appTheme.colors.cream }]}>×</Text>
              </TouchableOpacity>
            </View>

            {levelLabel ? (
              <View style={styles.personaPillsRow}>
                <View
                  style={[
                    styles.personaTendencyPill,
                    isTactile && {
                      backgroundColor: appTheme.surfaces.cardSurface,
                      borderColor: appTheme.style.cardBorderColor,
                    },
                  ]}
                >
                  <Text style={[styles.personaTendencyText, { color: appTheme.colors.cream }]}>
                    {levelLabel}
                  </Text>
                </View>
              </View>
            ) : null}

            <TouchableOpacity
              activeOpacity={0.84}
              accessibilityRole="button"
              accessibilityLabel={closeA11yLabel}
              onPress={onClose}
              style={[
                styles.personaCloseButton,
                { backgroundColor: appTheme.colors.gold },
                isTactile && {
                  borderColor: appTheme.style.cardBorderColor,
                  borderWidth: appTheme.style.cardBorderWidth,
                  borderBottomWidth: 3,
                  borderBottomColor: appTheme.colors.goldDeep,
                },
              ]}
            >
              <Text style={[styles.personaCloseText, { color: appTheme.colors.night }]}>إغلاق</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
}

function PersonaInfoCard({
  persona,
  role,
  isCustomPartner,
  quickTrainingState = null,
  evolutionRevision = 0,
  canQuickTrain = false,
  onQuickTrainPartner,
  onClose,
}: {
  persona: ReturnType<typeof getAiPersona> | null;
  role: "partner" | "opponent";
  isCustomPartner: boolean;
  quickTrainingState?: { partnerId: string; completedSteps: number; totalSteps: number; percent: number } | null;
  evolutionRevision?: number;
  canQuickTrain?: boolean;
  onQuickTrainPartner?: (partnerId: string) => Promise<{ started: boolean; reason?: "busy" | "in_match" | "not_found" | "disabled"; usedShadow?: boolean }>;
  onClose: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const [evolutionView, setEvolutionView] = useState<PersonaEvolutionView | null>(null);
  const [partnership, setPartnership] = useState<PartnershipRecord | null>(null);
  const [quickTrainNotice, setQuickTrainNotice] = useState<string | null>(null);
  const [startingQuickTrain, setStartingQuickTrain] = useState(false);

  useEffect(() => {
    let mounted = true;
    setEvolutionView(null);
    setPartnership(null);
    setQuickTrainNotice(null);
    if (!persona) return;

    const customLookup = isCustomPartner || Boolean(getCustomPersona(persona.id));
    if (customLookup) {
      Promise.all([
        loadCustomPartners().catch(() => []),
        loadCustomPartnerTrainingProgress().catch(() => null),
        loadPartnershipLedger().catch((): PartnershipLedger => ({})),
      ]).then(([partners, progress, ledger]) => {
        if (!mounted) return;
        const storedPartner = partners.find((entry) => entry.id === persona.id) ?? getCustomPersona(persona.id) ?? null;
        setEvolutionView(formatCustomPartnerEvolutionView(storedPartner, progress));
        setPartnership(ledger[persona.id] ?? null);
      });
    } else {
      Promise.all([
        loadEvolvedPersonas().catch(() => ({} as Record<string, EvolvedPersonaRecord | undefined>)),
        role === "partner" ? loadPartnershipLedger().catch((): PartnershipLedger => ({})) : Promise.resolve({} as PartnershipLedger),
      ]).then(([stored, ledger]) => {
        if (!mounted) return;
        const record = stored[persona.id] ?? null;
        // يحافظ على دالة الملخص الأساسية لمرجعية السجل القياسي.
        const baseSummary = formatEvolutionSummary(record);
        const view = formatStandardPersonaEvolutionView(record);
        setEvolutionView({ ...view, generationLine: baseSummary.generationLine });
        setPartnership(role === "partner" ? (ledger[persona.id] ?? null) : null);
      });
    }

    return () => {
      mounted = false;
    };
  }, [persona, role, isCustomPartner, evolutionRevision]);

  const activeLiveTraining = Boolean(
    persona && isCustomPartner && quickTrainingState && quickTrainingState.partnerId === persona.id,
  );
  const effectiveEvolutionView = evolutionView && activeLiveTraining && quickTrainingState
    ? {
      ...evolutionView,
      statusLabel: "قيد التدريب السريع",
      statusTone: "training" as const,
      trainingProgress: {
        completedSteps: quickTrainingState.completedSteps,
        totalSteps: quickTrainingState.totalSteps,
        percent: quickTrainingState.percent,
      },
    }
    : evolutionView;

  const handleCardQuickTrain = useCallback(() => {
    if (!persona || !onQuickTrainPartner || startingQuickTrain || activeLiveTraining) return;
    setStartingQuickTrain(true);
    setQuickTrainNotice(null);
    void onQuickTrainPartner(persona.id)
      .then((res) => {
        if (res.started) setQuickTrainNotice("بدأت جلسة التدريب السريع في الخلفية…");
        else if (res.reason === "in_match") setQuickTrainNotice("التدريب السريع متاح بين الجولات أو من شاشة حسابي.");
        else if (res.reason === "busy") setQuickTrainNotice("توجد جلسة تدريب جارية حاليًا.");
        else if (res.reason === "disabled") setQuickTrainNotice("التدريب السريع للشريك المخصص موقوف مؤقتًا من الإدارة.");
        else setQuickTrainNotice("تعذر بدء التدريب السريع.");
      })
      .finally(() => setStartingQuickTrain(false));
  }, [activeLiveTraining, onQuickTrainPartner, persona, startingQuickTrain]);

  const roleLabel = isCustomPartner ? "شريكك المخصص" : role === "partner" ? "شريكك في الطاولة" : "ملف الخصم";
  const closeA11yLabel = role === "partner" ? "إغلاق بطاقة الشريك" : "إغلاق بطاقة تعريف الخصم";
  const statusBadgeStyle =
    effectiveEvolutionView?.statusTone === "training"
      ? [styles.evolutionStatusTraining, isTactile && { backgroundColor: appTheme.tokens.warningSoft, borderColor: appTheme.tokens.secondary }]
      : effectiveEvolutionView?.statusTone === "evolving"
        ? [styles.evolutionStatusEvolving, isTactile && { backgroundColor: appTheme.tokens.successSoft, borderColor: appTheme.tokens.success }]
        : effectiveEvolutionView?.statusTone === "stabilized"
          ? [styles.evolutionStatusStabilized, isTactile && { backgroundColor: appTheme.tokens.accentSoft, borderColor: appTheme.tokens.accentBorder }]
          : [styles.evolutionStatusIdle, isTactile && { backgroundColor: appTheme.surfaces.cardSurfaceSubtle, borderColor: appTheme.surfaces.divider }];
  const statusTextStyle =
    effectiveEvolutionView?.statusTone === "training"
      ? [styles.evolutionStatusTextTraining, { color: appTheme.colors.goldPale }]
      : effectiveEvolutionView?.statusTone === "evolving"
        ? [styles.evolutionStatusTextEvolving, isTactile && { color: appTheme.tokens.success }]
        : effectiveEvolutionView?.statusTone === "stabilized"
          ? [styles.evolutionStatusTextStabilized, isTactile && { color: appTheme.tokens.accentInk }]
          : [styles.evolutionStatusTextIdle, { color: appTheme.colors.mintPale }];
  const barPercent = effectiveEvolutionView?.trainingProgress
    ? effectiveEvolutionView.trainingProgress.percent
    : (effectiveEvolutionView?.fitnessPercent ?? null);
  const barColor = effectiveEvolutionView?.trainingProgress
    ? appTheme.colors.gold
    : (effectiveEvolutionView?.fitnessPercent ?? 0) >= 55
      ? isTactile ? appTheme.colors.slate : "#34D399"
      : appTheme.colors.gold;

  return (
    <Modal visible={persona !== null} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.personaModal}>
        <Pressable accessibilityRole="button" accessibilityLabel={closeA11yLabel} onPress={onClose} style={[styles.personaBackdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]} />
        {persona && (
          <View
            accessibilityViewIsModal
            style={[
              [styles.personaCard, WEB_MODAL_SHEET_FRAME],
              { backgroundColor: appTheme.chrome.modalSheetBg },
              isTactile && {
                borderColor: appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
              },
            ]}
          >
            <View style={styles.personaCardHeader}>
              <Image
                source={persona.avatarSource ?? { uri: persona.avatarUri }}
                style={[styles.personaCardAvatar, { backgroundColor: appTheme.colors.pine }, isTactile && { borderColor: appTheme.style.cardBorderColor }, isCustomPartner && [styles.personaCardAvatarGold, { borderColor: appTheme.colors.gold }]]}
                accessibilityLabel={`الصورة الرمزية للاعب ${persona.name}`}
              />
              <View style={styles.personaCardTitleGroup}>
                <View
                  style={[
                    styles.personaRolePill,
                    isCustomPartner
                      ? [styles.personaRolePillCustom, isTactile && { backgroundColor: appTheme.style.dailyPuzzleBg, borderColor: appTheme.colors.gold }]
                      : role === "partner"
                        ? [styles.personaRolePillPartner, isTactile && { backgroundColor: appTheme.chrome.homeCardSolvedBg, borderColor: appTheme.colors.slate }]
                        : [styles.personaRolePillOpponent, isTactile && { backgroundColor: appTheme.surfaces.cardSurface, borderColor: appTheme.style.cardBorderColor }],
                  ]}
                >
                  <Text
                    style={[
                      styles.personaCardEyebrow,
                      { color: appTheme.colors.goldPale },
                      role === "partner" && !isCustomPartner && [styles.personaCardEyebrowPartner, isTactile && { color: appTheme.colors.slate }],
                    ]}
                  >
                    {roleLabel}
                  </Text>
                </View>
                <Text style={[styles.personaCardTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>{persona.name}</Text>
                <Text style={[styles.personaCardSubtitle, { color: appTheme.colors.goldPale }]} numberOfLines={1}>{persona.title}</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={closeA11yLabel}
                hitSlop={TOUCH_SLOP}
                onPress={onClose}
                style={[styles.personaHeaderClose, isTactile && { backgroundColor: appTheme.surfaces.cardSurface, borderColor: appTheme.style.cardBorderColor, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 3 }]}
              >
                <Text style={[styles.personaHeaderCloseText, { color: appTheme.colors.cream }]}>×</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.personaPillsRow}>
              <View style={[styles.personaTendencyPill, isTactile && { backgroundColor: appTheme.surfaces.cardSurface, borderColor: appTheme.style.cardBorderColor }]}>
                <Text style={[styles.personaTendencyText, { color: appTheme.colors.cream }]}>أسلوب اللعب: {persona.tendency}</Text>
              </View>
              {role === "partner" && partnership && partnership.rounds > 0 && (
                <View style={[styles.personaChemistryPill, isTactile && { backgroundColor: appTheme.chrome.homeCardSolvedBg, borderColor: appTheme.colors.slate }]}>
                  <Text style={[styles.personaChemistryText, isTactile && { color: appTheme.colors.slate }]}>
                    التناغم: {partnership.winRate}% · {partnership.rounds} جولات
                  </Text>
                </View>
              )}
            </View>

            {effectiveEvolutionView && (
              <View style={[styles.evolutionSection, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle, borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder }]}>
                <View style={styles.evolutionHeaderRow}>
                  <Text style={[styles.evolutionTitle, { color: appTheme.colors.goldPale }]}>التطور الذاتي</Text>
                  <View style={[styles.evolutionStatusPill, statusBadgeStyle]}>
                    <Text style={[styles.evolutionStatusText, statusTextStyle]}>{effectiveEvolutionView.statusLabel}</Text>
                  </View>
                </View>

                <Text style={[styles.evolutionLine, { color: appTheme.colors.cream }]}>
                  {effectiveEvolutionView.generationLine}
                  {effectiveEvolutionView.fitnessLine ? ` · ${effectiveEvolutionView.fitnessLine}` : ""}
                </Text>

                {barPercent !== null && (
                  <View style={styles.evolutionBarWrap} accessibilityLiveRegion="polite">
                    <View style={[styles.evolutionBarTrack, isTactile && { backgroundColor: appTheme.chrome.barTrackBg }]}>
                      <View
                        style={[
                          styles.evolutionBarFill,
                          { width: `${Math.min(100, Math.max(0, barPercent))}%`, backgroundColor: barColor },
                        ]}
                      />
                    </View>
                    {effectiveEvolutionView.trainingProgress && (
                      <Text style={[styles.evolutionProgressMeta, { color: appTheme.colors.goldPale }]}>
                        اكتمل {effectiveEvolutionView.trainingProgress.completedSteps} من {effectiveEvolutionView.trainingProgress.totalSteps} يد محاكاة ({effectiveEvolutionView.trainingProgress.percent}%)
                      </Text>
                    )}
                  </View>
                )}

                {effectiveEvolutionView.noteLine && (
                  <Text style={[styles.evolutionNote, { color: appTheme.colors.mintPale }]}>{effectiveEvolutionView.noteLine}</Text>
                )}
                {effectiveEvolutionView.hintLine && (
                  <Text style={[styles.evolutionHint, { color: appTheme.colors.mint }]}>{effectiveEvolutionView.hintLine}</Text>
                )}
                {isCustomPartner && onQuickTrainPartner && (
                  canQuickTrain ? (
                    <TouchableOpacity
                      activeOpacity={0.84}
                      accessibilityRole="button"
                      accessibilityLabel="جلسة تدريب سريعة"
                      accessibilityState={{ busy: activeLiveTraining || startingQuickTrain, disabled: Boolean(quickTrainingState) || startingQuickTrain }}
                      disabled={Boolean(quickTrainingState) || startingQuickTrain}
                      onPress={handleCardQuickTrain}
                      style={[
                        styles.evolutionQuickTrainBtn,
                        isTactile && { backgroundColor: appTheme.style.dailyPuzzleBg, borderColor: appTheme.colors.gold, borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 3 },
                        (Boolean(quickTrainingState) || startingQuickTrain) && styles.evolutionQuickTrainBtnDisabled,
                      ]}
                    >
                      <Text style={[styles.evolutionQuickTrainText, { color: appTheme.colors.goldPale }]}>
                        {activeLiveTraining ? "جارٍ التدريب السريع…" : "جلسة تدريب سريعة"}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={[styles.evolutionHint, { color: appTheme.colors.mint }]}>التدريب السريع متاح بين الجولات أو من شاشة حسابي.</Text>
                  )
                )}
                {quickTrainNotice && (
                  <Text style={[styles.evolutionProgressMeta, { color: appTheme.colors.goldPale }]}>{quickTrainNotice}</Text>
                )}
              </View>
            )}

            <Text style={[styles.personaCardDescription, { color: appTheme.colors.mintPale }]}>{persona.description}</Text>

            <TouchableOpacity
              activeOpacity={0.84}
              accessibilityRole="button"
              accessibilityLabel={closeA11yLabel}
              onPress={onClose}
              style={[
                styles.personaCloseButton,
                { backgroundColor: appTheme.colors.gold },
                isTactile && {
                  borderColor: appTheme.style.cardBorderColor,
                  borderWidth: appTheme.style.cardBorderWidth,
                  borderBottomWidth: 3,
                  borderBottomColor: appTheme.colors.goldDeep,
                },
              ]}
            >
              <Text style={[styles.personaCloseText, { color: appTheme.colors.night }]}>إغلاق</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
}

export function LastTrickBanner({ state }: { state: MatchState }) {
  const progress = useSharedValue(0);
  const trickKey = state.lastTrick
    ? `${state.lastTrick.winnerId}-${state.lastTrick.plays.map((play) => play.card.id).join("-")}`
    : null;

  useEffect(() => {
    if (!trickKey) {
      progress.value = 0;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) });
  }, [progress, trickKey]);

  const revealStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 12 }, { scale: 0.94 + progress.value * 0.06 }],
  }));
  if (!state.lastTrick) return null;
  const winner = state.players[state.lastTrick.winnerId];
  return (
    <Animated.View style={[styles.lastTrick, revealStyle]}>
      <Text style={styles.lastTrickTitle}>فاز {winner.team === 0 ? "فريقك" : "الفريق المنافس"} باللطش</Text>
      <Text style={styles.lastTrickDetail}>{winner.name} حسمها بـ {cardLabel(state.lastTrick.plays.find((play) => play.playerId === winner.id)!.card)}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: APP_COLORS.ink, paddingHorizontal: 10, direction: "ltr" },
  topHudContainer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4, paddingTop: 4, minHeight: 46, zIndex: 10 },
  topHudActionSlot: { minWidth: 44, flexShrink: 0, alignItems: "flex-start", justifyContent: "center" },
  topHudActionSlotPlaceholder: { width: 44, alignItems: "flex-end", justifyContent: "center" },
  trickHistoryBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(14, 59, 46, 0.75)",
    borderWidth: 1.2,
    borderColor: "rgba(227, 179, 65, 0.6)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
  trickHistoryBtnIcon: { fontSize: 18 },
  trickHistoryCountBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    backgroundColor: APP_COLORS.gold,
    borderRadius: 9,
    minWidth: 17,
    height: 17,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderWidth: 1,
    borderColor: APP_COLORS.ink,
  },
  trickHistoryCountText: { color: APP_COLORS.ink, fontSize: 10, fontWeight: "900" },
  topHudScoreGroup: { flex: 1, flexShrink: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  statusRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 8, gap: 8, position: "relative" },
  hudActionFloating: { position: "absolute", left: 0, top: 4, zIndex: 10 },
  crestShield: { alignItems: "center", justifyContent: "center", minWidth: 66, flexShrink: 1, zIndex: 5, position: "relative" },
  crestFlashOverlay: { position: "absolute", top: 4, bottom: -2, left: -4, right: -4, borderRadius: 16, borderWidth: 2, borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(251, 191, 36, 0.34)" },
  crestCrown: { marginBottom: -4, zIndex: 6 },
  crestCrownText: { fontSize: 13, lineHeight: 14 },
  crestBody: { alignItems: "center", justifyContent: "center", paddingHorizontal: 10, paddingTop: 3, paddingBottom: 3, borderRadius: 13, backgroundColor: "rgba(12, 45, 35, 0.9)", borderWidth: 1.8, borderColor: APP_COLORS.goldDeep, shadowColor: APP_COLORS.goldDeep, shadowOpacity: 0.35, shadowRadius: 8, elevation: 6 },
  crestBodyActive: { borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(100, 36, 14, 0.88)" },
  crestSuitSymbol: { fontSize: 21, lineHeight: 23, color: APP_COLORS.cream, fontWeight: "900" },
  crestSuitRed: { color: "#EF4444" },
  crestBidText: { color: APP_COLORS.goldPale, fontSize: 10.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, marginTop: 1, writingDirection: "rtl", maxWidth: 104, textAlign: "center" },
  crestBidTextLarge: { fontSize: 12.5 },
  crestBidderText: { color: APP_COLORS.mint, fontSize: 10, fontWeight: "700", marginTop: 1, writingDirection: "rtl" },
  scorePod: { flex: 1, flexShrink: 1, minWidth: 62, maxWidth: 90, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(14, 59, 46, 0.65)", borderRadius: 13, borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.32)", paddingVertical: 4, paddingHorizontal: 6 },
  scorePodLabel: { color: APP_COLORS.goldDeep, fontSize: 11, fontWeight: "800", writingDirection: "rtl", marginBottom: 2 },
  scorePodLabelLarge: { fontSize: 13 },
  scorePodBox: { backgroundColor: "rgba(4, 18, 14, 0.72)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 2, minWidth: 50, alignItems: "center", justifyContent: "center", borderWidth: 0.5, borderColor: "rgba(227, 179, 65, 0.25)" },
  scorePodScore: { color: APP_COLORS.cream, fontSize: 19, fontWeight: "900", fontFamily: APP_FONTS.extraBold, lineHeight: 22 },
  scorePodScoreLarge: { fontSize: 22, lineHeight: 25 },
  scorePodTricks: { flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: APP_COLORS.gold, borderRadius: 6, paddingHorizontal: 4, paddingVertical: 1, marginTop: 1 },
  scorePodTricksNum: { color: APP_COLORS.moss, fontSize: 9, fontWeight: "900" },
  scorePodTricksLabel: { color: APP_COLORS.moss, fontSize: 8, fontWeight: "800" },
  contractMeterPill: { height: 22, alignSelf: "center", flexDirection: arabicRow(), alignItems: "center", gap: 8, paddingHorizontal: 10, marginTop: 2, borderRadius: 11, backgroundColor: "rgba(9, 34, 27, 0.86)", borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.36)", maxWidth: 270, width: "82%" },
  contractMeterPillLarge: { height: 26 },
  contractMeterOneAway: { borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(38, 30, 8, 0.88)" },
  contractMeterSecured: { borderColor: "rgba(74, 222, 128, 0.72)", backgroundColor: "rgba(12, 46, 30, 0.9)" },
  contractMeterBroken: { borderColor: "rgba(252, 165, 165, 0.72)", backgroundColor: "rgba(56, 18, 18, 0.9)" },
  contractMeterLabel: { fontSize: 10, fontWeight: "800", writingDirection: "rtl" },
  contractMeterLabelLarge: { fontSize: 12 },
  contractMeterTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "rgba(255, 248, 231, 0.16)", overflow: "hidden" },
  contractMeterFill: { height: "100%", borderRadius: 2 },
  contractMeterCount: { fontSize: 10.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "ltr" },
  contractMeterCountLarge: { fontSize: 12.5 },
  tableWoodFrame: { flex: 1, borderRadius: 180, backgroundColor: "#1D130C", borderWidth: 8, borderColor: "#2E1D13", padding: 3, shadowColor: "#000", shadowOpacity: 0.55, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 12, marginTop: 4, marginBottom: 2 },
  tableWoodFrameLight: { borderRadius: 56, backgroundColor: "#5C422E", borderWidth: 2, borderColor: "#3B3028", padding: 7, shadowColor: "#3B3028", shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  tableWoodSheen: { ...StyleSheet.absoluteFillObject, borderRadius: 172, borderWidth: 1.5, borderTopColor: "rgba(255,232,190,0.20)", borderLeftColor: "rgba(255,222,168,0.10)", borderRightColor: "rgba(255,222,168,0.10)", borderBottomColor: "rgba(0,0,0,0.32)" },
  tableWoodSheenLight: { borderRadius: 50, borderTopColor: "rgba(255,252,245,0.34)", borderLeftColor: "rgba(214,163,58,0.24)", borderRightColor: "rgba(59,48,40,0.24)", borderBottomColor: "rgba(59,48,40,0.38)" },
  tableGoldTrim: { flex: 1, borderRadius: 172, borderWidth: 3, borderColor: APP_COLORS.gold, padding: 2.5, backgroundColor: "#A6802E" },
  tableGoldTrimLight: { borderRadius: 48, borderWidth: 2, borderColor: "#D6A33A", backgroundColor: "#B88A2E", padding: 1.5 },
  tableFelt: { flex: 1, borderRadius: 166, overflow: "visible", position: "relative" },
  tableFeltLight: { borderRadius: 46 },
  feltOvalInlay: { position: "absolute", top: 8, bottom: 8, left: 8, right: 8, borderRadius: 158, borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.22)" },
  feltOvalInlayLight: { borderRadius: 40, borderColor: "rgba(214, 163, 58, 0.34)" },
  playerSeat: { position: "absolute", alignItems: "center", zIndex: 20 },
  bubbleOverlayLayer: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 900, elevation: 60 },
  top: { top: 0, alignSelf: "center", flexDirection: "column" },
  bottom: { bottom: 2, alignSelf: "center", flexDirection: "column", alignItems: "center" },
  left: { left: -8, top: "42%", transform: [{ translateY: -40 }], flexDirection: "column", alignItems: "center" },
  right: { right: -8, top: "42%", transform: [{ translateY: -40 }], flexDirection: "column", alignItems: "center" },
  avatarWrapper: { alignItems: "center", justifyContent: "center", width: 66, height: 66, zIndex: 30 },
  topRadialFanWrap: { position: "absolute", top: 0, alignSelf: "center", width: 66, height: 66, alignItems: "center", justifyContent: "center", zIndex: 5 },
  hotStreakRing: { position: "absolute", width: 74, height: 74, borderRadius: 37, borderWidth: 2, borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(249, 115, 22, 0.22)", shadowColor: "#F97316", shadowOpacity: 0.78, shadowRadius: 12 },
  haloRing: { position: "absolute", width: 66, height: 66, borderRadius: 33, borderWidth: 2, borderColor: APP_COLORS.gold, shadowColor: APP_COLORS.gold, shadowOpacity: 0.7, shadowRadius: 8 },
  tactileOuterAvatarRing: { width: 68, height: 68, borderRadius: 34, borderWidth: 2, borderColor: "rgba(59, 48, 40, 0.34)", backgroundColor: "#E8DCC5", shadowOpacity: 0, shadowRadius: 0 },
  turnAuraRing: { position: "absolute", width: 69, height: 69, borderRadius: 34.5, borderWidth: 2.5, borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(251, 191, 36, 0.25)", shadowColor: APP_COLORS.goldBright, shadowOpacity: 0.9, shadowRadius: 12 },
  trickWinnerRing: { position: "absolute", width: 72, height: 72, borderRadius: 36, borderWidth: 3, borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(251, 191, 36, 0.22)", shadowColor: APP_COLORS.goldBright, shadowOpacity: 0.95, shadowRadius: 14 },
  seatAvatarFrameWrap: { width: 57, height: 57, borderRadius: 28.5, alignItems: "center", justifyContent: "center", zIndex: 10 },
  avatar: { width: 57, height: 57, borderRadius: 28.5, overflow: "hidden", backgroundColor: APP_COLORS.pine, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: APP_COLORS.cream, zIndex: 10 },
  tactileAvatarRim: { borderWidth: 2, borderColor: "#FFFCF5" },
  avatarActive: { borderColor: APP_COLORS.cream, borderWidth: 2.5 },
  avatarPressed: { opacity: 0.76, transform: [{ scale: 0.92 }] },
  avatarImage: { width: "100%", height: "100%" },
  avatarText: { color: APP_COLORS.cream, fontWeight: "900", fontSize: 20 },
  leaderChip: { position: "absolute", top: -3, width: 18, height: 18, borderRadius: 9, backgroundColor: APP_COLORS.deepGreen, borderWidth: 1.2, borderColor: APP_COLORS.goldBright, alignItems: "center", justifyContent: "center", zIndex: 34, elevation: 6 },
  leaderChipLeft: { left: -3 },
  leaderChipRight: { right: -3 },
  leaderChipText: { color: APP_COLORS.goldBright, fontSize: 10, lineHeight: 12, fontWeight: "900" },
  sideAvatarBadge: { position: "absolute", bottom: -2, minWidth: 20, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 8, borderWidth: 1.5, borderColor: APP_COLORS.ink, zIndex: 35, elevation: 8 },
  sideAvatarBadgeLeft: { left: -2 },
  sideAvatarBadgeRight: { right: -2 },
  topAvatarBadge: { position: "absolute", top: -2, right: -2, minWidth: 20, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 8, borderWidth: 1.5, borderColor: APP_COLORS.ink, zIndex: 35, elevation: 8 },
  seatInfoRow: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 2, marginBottom: 2, zIndex: 25 },
  seatInfoRowTop: { position: "absolute", right: 66, bottom: 6, marginTop: 0, marginBottom: 0, zIndex: 32, alignItems: "center", justifyContent: "flex-end" },
  nameRow: { alignItems: "center", justifyContent: "center", paddingHorizontal: 7, paddingVertical: 1.5, backgroundColor: "rgba(10, 38, 29, 0.9)", borderRadius: 8, borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.35)" },
  nameRowSide: { maxWidth: 66 },
  nameRowSideLarge: { maxWidth: 78 },
  nameRowTop: { maxWidth: 80 },
  nameRowTopLarge: { maxWidth: 92 },
  nameRowBottom: { maxWidth: 96 },
  nameRowBottomLarge: { maxWidth: 112 },
  playerName: { color: APP_COLORS.cream, fontWeight: "800", fontSize: 10, writingDirection: "rtl", textAlign: "center" },
  playerNameLarge: { fontSize: 12.5 },
  seatTitleText: { fontWeight: "800", fontSize: 8.5, lineHeight: 11, writingDirection: "rtl", textAlign: "center" },
  cardCountPill: { minWidth: 24, paddingHorizontal: 6, paddingVertical: 1.5, backgroundColor: APP_COLORS.gold, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  cardCountText: { color: APP_COLORS.moss, fontSize: 12, fontWeight: "900" },
  cardCountTextLarge: { fontSize: 13.5 },
  humanTricksPill: { paddingHorizontal: 8, borderWidth: 1, borderColor: "rgba(23, 60, 47, 0.25)" },
  humanTricksPillWin: { backgroundColor: APP_COLORS.goldBright, borderColor: APP_COLORS.cream, shadowColor: APP_COLORS.goldBright, shadowOpacity: 0.9, shadowRadius: 10, elevation: 8 },
  trickArea: { position: "absolute", width: TRICK_AREA_WIDTH, height: 230, alignSelf: "center", top: "27%", left: "50%", transform: [{ translateX: -TRICK_AREA_WIDTH / 2 }], alignItems: "center", justifyContent: "center", zIndex: 25 },
  trickAreaMotion: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  dropTarget: { position: "absolute", top: 60, left: TRICK_SIDE_OFFSET, right: TRICK_SIDE_OFFSET, height: 72, borderRadius: 16, borderWidth: 1.5, borderStyle: "dashed", borderColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(227,179,65,0.15)" },
  dropTargetText: { color: APP_COLORS.cream, fontSize: 13, fontWeight: "800", writingDirection: "rtl" },
  playSlot: { position: "absolute", shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 6 },
  winnerGlow: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderRadius: 12, borderWidth: 2.5, borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(251, 191, 36, 0.18)", shadowColor: APP_COLORS.goldBright, shadowOpacity: 0.9, shadowRadius: 12, elevation: 10 },
  trumpFlash: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderRadius: 12, borderWidth: 2.5, borderColor: "#EF4444", backgroundColor: "rgba(239, 68, 68, 0.22)", shadowColor: "#EF4444", shadowOpacity: 0.9, shadowRadius: 12, elevation: 10 },
  trumpCutRing: { position: "absolute", top: -5, left: -5, right: -5, bottom: -5, borderRadius: 14, borderWidth: 2, borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(239, 68, 68, 0.12)" },
  trumpCutImpactHost: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", overflow: "visible" },
  trumpCutShockRingOuter: { position: "absolute", top: -7, left: -7, right: -7, bottom: -7, borderRadius: 16, borderWidth: 2.2, borderColor: APP_COLORS.goldBright },
  trumpCutShockRingInner: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderRadius: 12, borderWidth: 1.6, borderColor: APP_COLORS.goldPale },
  trumpCutSpark: { position: "absolute", width: 7, height: 7, backgroundColor: APP_COLORS.goldBright, borderRadius: 1.5 },
  trumpCutTag: { position: "absolute", top: -10, alignSelf: "center", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: "rgba(185, 28, 28, 0.94)", borderWidth: 1, borderColor: APP_COLORS.goldBright, shadowColor: "#000", shadowOpacity: 0.4, shadowRadius: 4, elevation: 12 },
  trumpCutTagText: { color: "#FFFCF5", fontSize: 10, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  trumpRevealHost: { position: "absolute", top: "20%", left: "50%", width: 120, height: 120, marginLeft: -60, alignItems: "center", justifyContent: "center", zIndex: 60 },
  trumpRevealBloom: { position: "absolute", width: 112, height: 112, borderRadius: 56, borderWidth: 2.5, borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(251, 191, 36, 0.22)" },
  trumpRevealSpark: { position: "absolute", color: APP_COLORS.goldBright, fontSize: 16, fontWeight: "900" },
  trumpRevealMedallion: { minWidth: 82, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: "rgba(9, 34, 27, 0.94)", borderWidth: 2, borderColor: APP_COLORS.goldBright, alignItems: "center", justifyContent: "center" },
  trumpRevealSymbol: { fontSize: 32, lineHeight: 36, color: APP_COLORS.goldPale, fontWeight: "900" },
  trumpRevealLabel: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl", marginTop: 1 },
  floatingGainPill: { position: "absolute", minWidth: 34, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center", zIndex: 55, elevation: 14 },
  floatingGainPillOwn: { backgroundColor: APP_COLORS.goldBright, borderColor: APP_COLORS.cream },
  floatingGainPillOpp: { backgroundColor: APP_COLORS.danger, borderColor: APP_COLORS.goldPale },
  floatingGainText: { color: APP_COLORS.ink, fontSize: 13, lineHeight: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "ltr" },
  floatingGainTextOpp: { color: APP_COLORS.cream },
  contractDecisiveGlow: { position: "absolute", top: -4, left: -4, right: -4, bottom: -4, borderRadius: 13, borderWidth: 2, borderColor: APP_COLORS.goldBright, backgroundColor: "rgba(227, 179, 65, 0.14)", shadowColor: APP_COLORS.goldBright, shadowOpacity: 0.75, shadowRadius: 8, elevation: 8 },
  contractDecisiveGlowBroken: { borderColor: "#EF4444", backgroundColor: "rgba(239, 68, 68, 0.2)", shadowColor: "#EF4444", shadowOpacity: 0.85 },
  milestoneBannerHost: { position: "absolute", top: 0, bottom: 0, left: 16, right: 16, alignItems: "center", justifyContent: "center", zIndex: 500, elevation: 20 },
  milestoneBanner: { alignItems: "center", maxWidth: 280, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, borderWidth: 2, shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  milestoneGood: { backgroundColor: "rgba(20, 60, 44, 0.96)", borderColor: APP_COLORS.goldBright, shadowColor: APP_COLORS.goldBright, shadowOpacity: 0.6 },
  milestoneBad: { backgroundColor: "rgba(60, 18, 18, 0.96)", borderColor: "rgba(239, 68, 68, 0.8)", shadowColor: "#EF4444", shadowOpacity: 0.5 },
  milestoneTitle: { fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl", textAlign: "center" },
  milestoneTitleGood: { color: APP_COLORS.goldPale },
  milestoneTitleBad: { color: "#FCA5A5" },
  milestoneSubtitle: { color: APP_COLORS.mint, fontSize: 12, fontWeight: "700", marginTop: 2, writingDirection: "rtl", textAlign: "center" },
  playTop: { top: 34, left: 75 },
  playBottom: { bottom: 18, left: 75 },
  // 28 يطابق TRICK_SIDE_OFFSET ويحفظ الصيغة الرقمية لعقد tests/trump-and-table-ui.test.ts
  playLeft: { left: 28, top: 76 },
  playRight: { right: 28, top: 76 },

  crestSuitGold: { color: APP_COLORS.goldPale },
  tableHint: { alignSelf: "center", marginTop: 92, color: APP_COLORS.mintPale, fontSize: 13, writingDirection: "rtl" },
  tableHintLarge: { fontSize: 16 },
  turnHintFar: { position: "absolute", alignSelf: "center", zIndex: 40, color: APP_COLORS.goldPale, fontSize: 14, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl", textAlign: "center", backgroundColor: "rgba(10, 38, 29, 0.85)", paddingHorizontal: 14, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.5)" },
  turnHintFarPill: { position: "absolute", alignSelf: "center", zIndex: 40, paddingHorizontal: 14, paddingVertical: 4, borderRadius: 10, borderWidth: 1 },
  tactileIconPressed: { transform: [{ scale: 0.92 }] },
  trickAdvanceNotice: { position: "absolute", bottom: 8, alignSelf: "center", color: APP_COLORS.cream, fontSize: 12, fontWeight: "800", writingDirection: "rtl", textAlign: "center", backgroundColor: "rgba(10, 38, 29, 0.85)", paddingHorizontal: 14, paddingVertical: 5, borderRadius: 10, borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.35)" },
  handArea: { height: 134, marginTop: 4, paddingBottom: 4, alignItems: "center", zIndex: 100, elevation: 30, overflow: "visible" },
  playHintPill: { position: "absolute", bottom: "100%", marginBottom: 4, alignSelf: "center", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: "rgba(9, 34, 27, 0.94)", borderWidth: 1, borderColor: APP_COLORS.goldBright, shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 16, zIndex: 220 },
  playHintText: { color: APP_COLORS.goldPale, fontSize: 11.5, fontWeight: "800", writingDirection: "rtl", textAlign: "center" },
  handHeader: { alignSelf: "stretch", flexDirection: "row-reverse", justifyContent: "center", alignItems: "center", paddingHorizontal: 4, marginBottom: 4 },
  handMeta: { flexDirection: "row", alignItems: "center", gap: 10 },
  claimPill: { minHeight: 32, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  claimPillText: { fontSize: 12, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  emoteButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(227, 179, 65, 0.2)", borderWidth: 1, borderColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center", position: "relative" },
  muteButtonActive: { backgroundColor: "rgba(196, 68, 58, 0.35)", borderColor: APP_COLORS.dangerSoft },
  emoteButtonText: { fontSize: 13 },
  chatUnreadBadge: { position: "absolute", top: -5, right: -5, minWidth: 15, height: 15, borderRadius: 8, paddingHorizontal: 3, backgroundColor: APP_COLORS.gold, borderWidth: 1, borderColor: APP_COLORS.ink, alignItems: "center", justifyContent: "center" },
  chatUnreadBadgeText: { color: APP_COLORS.ink, fontSize: 9.5, fontWeight: "900", lineHeight: 11 },
  emoteDismissBackdrop: { ...StyleSheet.absoluteFillObject, zIndex: 90, elevation: 25 },
  emotePickerWrap: { position: "absolute", bottom: "100%", left: 4, right: 4, marginBottom: 6, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 16, backgroundColor: "rgba(7, 29, 22, 0.96)", borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.48)", shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, alignItems: "center", gap: 6, zIndex: 250, elevation: 40 },
  emotePickerHeader: { alignSelf: "stretch", flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", paddingHorizontal: 4 },
  emotePickerTitle: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "800", writingDirection: "rtl" },
  emotePickerCloseBtn: { minWidth: 32, minHeight: 32, borderRadius: 16, backgroundColor: "rgba(255, 248, 231, 0.12)", borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.35)", alignItems: "center", justifyContent: "center" },
  emotePickerCloseText: { color: APP_COLORS.cream, fontSize: 18, lineHeight: 20, fontWeight: "700" },
  emotePackTabsRow: { flexDirection: arabicRow(), flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 4 },
  emotePackTab: { flexDirection: arabicRow(), alignItems: "center", gap: 4, minHeight: 34, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, backgroundColor: "rgba(10, 36, 28, 0.88)", borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.35)" },
  emotePackTabActive: { backgroundColor: APP_COLORS.gold, borderColor: APP_COLORS.goldBright },
  emotePackTabLocked: { opacity: 0.65 },
  emotePackTabText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  emotePackTabTextActive: { color: APP_COLORS.ink },
  emoteLockedHint: { color: APP_COLORS.goldPale, fontSize: 10.5, fontWeight: "700", textAlign: "center", writingDirection: "rtl" },
  emotePickerRow: { flexDirection: "row-reverse", flexWrap: "wrap", maxWidth: "100%", alignItems: "center", justifyContent: "center", gap: 6, zIndex: 120 },
  emoteChip: { backgroundColor: "rgba(10, 36, 28, 0.95)", borderWidth: 1, borderColor: APP_COLORS.gold, borderRadius: 12, minHeight: 36, paddingHorizontal: 10, paddingVertical: 7, justifyContent: "center" },
  emoteChipDisabled: { opacity: 0.45 },
  emoteChipText: { color: APP_COLORS.cream, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  friendInputWrap: { gap: 6 },
  friendChatNotice: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "700", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  friendInputRow: { flexDirection: arabicRow(), alignItems: "center", gap: 8 },
  friendInput: { flex: 1, minHeight: 38, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, backgroundColor: "rgba(14, 59, 46, 0.72)", borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.38)", color: APP_COLORS.cream, fontSize: 13, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  friendSendBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center" },
  friendSendBtnDisabled: { opacity: 0.45 },
  friendSendBtnText: { color: APP_COLORS.ink, fontSize: 12.5, fontWeight: "900", writingDirection: "rtl" },
  timerBadge: { minWidth: 74, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 9, backgroundColor: "rgba(217,238,228,0.14)", borderWidth: 1, borderColor: "rgba(217,238,228,0.32)" },
  timerBadgeWarning: { backgroundColor: "rgba(227,179,65,0.22)", borderColor: APP_COLORS.gold },
  timerBadgeUrgent: { backgroundColor: "rgba(196,68,58,0.28)", borderColor: APP_COLORS.dangerSoft },
  timerLabel: { color: APP_COLORS.cream, fontSize: 10.5, lineHeight: 13, fontWeight: "900", textAlign: "center", writingDirection: "rtl" },
  timerTrack: { height: 3, borderRadius: 3, marginTop: 3, overflow: "hidden", backgroundColor: "rgba(255,248,231,0.2)" },
  timerFill: { height: "100%", borderRadius: 3, backgroundColor: "#9EE0C6" },
  timerFillWarning: { backgroundColor: APP_COLORS.gold },
  timerFillUrgent: { backgroundColor: APP_COLORS.dangerSoft },
  lastTrick: { margin: 12, backgroundColor: APP_COLORS.cream, borderRadius: 18, padding: 14, alignItems: "center" },
  lastTrickTitle: { color: APP_COLORS.ink, fontSize: 16, fontWeight: "900", writingDirection: "rtl" },
  lastTrickDetail: { color: APP_COLORS.slate, fontSize: 13, marginTop: 3, writingDirection: "rtl" },
  personaModal: { flex: 1, justifyContent: "center", paddingHorizontal: 20, direction: "ltr" },
  personaBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(3, 18, 13, 0.80)" },
  personaCard: { borderRadius: 24, padding: 18, backgroundColor: "#0D2F24", borderWidth: 1.25, borderColor: "rgba(227, 179, 65, 0.52)", shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 22, shadowOffset: { width: 0, height: 12 }, elevation: 16, direction: "ltr" },
  personaCardHeader: { flexDirection: arabicRow(), alignItems: "center", gap: 12 },
  personaCardAvatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: APP_COLORS.pine, borderWidth: 2, borderColor: "rgba(227, 179, 65, 0.65)" },
  personaCardAvatarGold: { borderColor: APP_COLORS.goldBright, borderWidth: 2.5 },
  personaCardTitleGroup: { flex: 1, alignItems: "flex-end", gap: 2 },
  personaRolePill: { alignSelf: "flex-end", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  personaRolePillCustom: { backgroundColor: "rgba(227, 179, 65, 0.2)", borderColor: "rgba(227, 179, 65, 0.6)" },
  personaRolePillPartner: { backgroundColor: "rgba(52, 211, 153, 0.16)", borderColor: "rgba(52, 211, 153, 0.48)" },
  personaRolePillOpponent: { backgroundColor: "rgba(255, 248, 231, 0.08)", borderColor: "rgba(227, 179, 65, 0.32)" },
  personaCardEyebrow: { color: APP_COLORS.goldPale, fontSize: 10.5, lineHeight: 14, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  personaCardEyebrowPartner: { color: "#6EE7B7" },
  personaCardTitle: { color: APP_COLORS.cream, fontSize: 19, lineHeight: 25, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  personaCardSubtitle: { color: APP_COLORS.goldPale, fontSize: 12.5, lineHeight: 17, fontWeight: "700", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  personaHeaderClose: { width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(255, 248, 231, 0.1)", borderWidth: 1, borderColor: "rgba(255, 248, 231, 0.2)", alignItems: "center", justifyContent: "center", alignSelf: "flex-start" },
  personaHeaderCloseText: { color: APP_COLORS.cream, fontSize: 20, lineHeight: 22, fontWeight: "700" },
  personaPillsRow: { flexDirection: arabicRow(), flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 12 },
  personaTendencyPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: "rgba(255, 248, 231, 0.08)", borderWidth: 1, borderColor: "rgba(255, 248, 231, 0.16)" },
  personaTendencyText: { color: APP_COLORS.cream, fontSize: 11.5, lineHeight: 16, fontWeight: "800", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  personaChemistryPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: "rgba(52, 211, 153, 0.14)", borderWidth: 1, borderColor: "rgba(52, 211, 153, 0.42)" },
  personaChemistryText: { color: "#A7F3D0", fontSize: 11.5, lineHeight: 16, fontWeight: "800", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  evolutionSection: { alignSelf: "stretch", marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: "rgba(255, 248, 231, 0.06)", borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.3)", gap: 6 },
  evolutionHeaderRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 8 },
  evolutionTitle: { color: APP_COLORS.goldPale, fontSize: 12, lineHeight: 16, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  evolutionStatusPill: { paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 999, borderWidth: 1 },
  evolutionStatusIdle: { backgroundColor: "rgba(255, 248, 231, 0.08)", borderColor: "rgba(255, 248, 231, 0.2)" },
  evolutionStatusTraining: { backgroundColor: "rgba(227, 179, 65, 0.2)", borderColor: APP_COLORS.gold },
  evolutionStatusEvolving: { backgroundColor: "rgba(52, 211, 153, 0.18)", borderColor: "rgba(52, 211, 153, 0.55)" },
  evolutionStatusStabilized: { backgroundColor: "rgba(147, 197, 253, 0.16)", borderColor: "rgba(147, 197, 253, 0.45)" },
  evolutionStatusText: { fontSize: 10.5, lineHeight: 14, fontWeight: "800", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  evolutionStatusTextIdle: { color: APP_COLORS.mintPale },
  evolutionStatusTextTraining: { color: APP_COLORS.goldPale },
  evolutionStatusTextEvolving: { color: "#6EE7B7" },
  evolutionStatusTextStabilized: { color: "#BFDBFE" },
  evolutionLine: { color: APP_COLORS.cream, fontSize: 14, lineHeight: 19, fontWeight: "900", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  evolutionBarWrap: { gap: 4 },
  evolutionBarTrack: { flexDirection: arabicRow(), height: 6, borderRadius: 999, backgroundColor: "rgba(255, 248, 231, 0.12)", overflow: "hidden" },
  evolutionBarFill: { height: "100%", borderRadius: 999 },
  evolutionProgressMeta: { color: APP_COLORS.goldPale, fontSize: 10.5, lineHeight: 14, fontWeight: "700", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  evolutionNote: { color: APP_COLORS.mintPale, fontSize: 11.5, lineHeight: 17, fontWeight: "700", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  evolutionHint: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 16, fontWeight: "600", textAlign: rtlTextAlign(), writingDirection: "rtl" },
  evolutionQuickTrainBtn: { alignSelf: "stretch", marginTop: 4, minHeight: 38, borderRadius: 11, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(227, 179, 65, 0.16)", borderWidth: 1, borderColor: "rgba(227, 179, 65, 0.62)" },
  evolutionQuickTrainBtnDisabled: { opacity: 0.55 },
  evolutionQuickTrainText: { color: APP_COLORS.goldPale, fontSize: 12, lineHeight: 16, fontWeight: "900", writingDirection: "rtl" },
  personaCardDescription: { marginTop: 12, color: APP_COLORS.mintPale, fontSize: 13.5, lineHeight: 21, textAlign: rtlTextAlign(), writingDirection: "rtl" },
  personaCloseButton: { alignSelf: "stretch", alignItems: "center", justifyContent: "center", marginTop: 16, minHeight: 44, paddingVertical: 11, borderRadius: 14, backgroundColor: APP_COLORS.gold },
  personaCloseButtonPressed: { opacity: 0.84, transform: [{ scale: 0.98 }] },
  personaCloseText: { color: APP_COLORS.night, fontSize: 14.5, lineHeight: 19, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
});
