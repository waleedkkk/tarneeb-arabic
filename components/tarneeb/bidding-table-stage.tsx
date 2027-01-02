import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType, type TextStyle } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { CurvedCardHand } from "@/components/tarneeb/card-fan";
import { TableFeltSurface } from "@/components/tarneeb/table-felt-surface";
import {
  getCompactSuitDockMetrics,
  getSeatBidBadge,
  type SeatBidBadge,
} from "@/lib/tarneeb/bidding-stage";
import { suitName, suitStrength, suitSymbol } from "@/lib/tarneeb/engine";
import { resolveMajlisRules } from "@/lib/tarneeb/rulesets";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";
import {
  getAiPersona,
  inferGenderFromAvatarKey,
  isFemalePlayer,
  resolveAvatarSource,
} from "@/lib/tarneeb/personas";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { getBidGridLayout, getStrengthColumns } from "@/lib/tarneeb/responsive-layout";
import { formatCompactSeatName } from "@/lib/tarneeb/table-display";
import { useEffectiveViewportWidth } from "@/lib/tarneeb/viewport-width";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { useReduceMotion } from "@/components/ui/section-card";
import {
  effectiveCardBack,
  FOUR_COLOR_ON_DARK_TOKENS,
  FOUR_COLOR_SUIT_TOKENS,
  getThemePack,
  resolveCardFace,
  type CardSymbolSize,
  type ThemePackId,
} from "@/lib/tarneeb/themes";
import type {
  AnimationSpeed,
  CardBackPattern,
  CardFaceColor,
  CardFaceStyle,
  CardFanCurve,
  MatchState,
  Seat,
  Suit,
} from "@/lib/tarneeb/types";

/** الترتيب المعتمد للأنواع: بستوني ← كبة ← سباتي ← ديناري. */
const SUITS: Suit[] = ["spades", "hearts", "clubs", "diamonds"];

export interface BiddingTableStageProps {
  phase: "bidding" | "trump";
  state: MatchState;
  themePack: ThemePackId;
  cardFaceColor: CardFaceColor;
  cardFaceStyle?: CardFaceStyle;
  fourColorDeck?: boolean;
  cardBackOverride?: CardBackPattern | null;
  cardBackPattern?: CardBackPattern;
  cardFanCurve: CardFanCurve;
  cardPipSize: CardSymbolSize;
  cardEmblemSize: CardSymbolSize;
  animationSpeed: AnimationSpeed;
  showStrengthIndicator: boolean;
  strengths: ReturnType<typeof suitStrength>[];
  headerAction?: ReactNode;
  strengthInfoButton?: ReactNode;
  handTitle?: string;
  showHand?: boolean;
  onBid?: (bid: number | null) => void;
  onSelectTrump?: (suit: Suit | null) => void;
  revealedSuit?: Suit | null;
  revealedIsSun?: boolean;
  revealerName?: string | null;
  revealerIsFemale?: boolean;
  trumpTitle?: string;
  trumpSubtitle?: string;
  bidKickerStyle?: TextStyle;
}

/**
 * يستنتج شارة المقعد حسب الطور الحالي.
 * في طور اختيار الطرنيب (بما يشمل حالة الإجبار على 7 حين يبقى currentPlayer === highestBidder)
 * نعرض شارة المتعهد صراحةً كأعلى مزايد نشط بدل «دورك!» أو «يفكّر…».
 */
function resolveStageSeatBadge(
  phase: "bidding" | "trump",
  bidding: MatchState["bidding"],
  seat: Seat,
  isFemale = false,
): SeatBidBadge {
  if (phase === "trump") {
    if (bidding.highestBidder === seat && bidding.highestBid !== null) {
      return {
        seat,
        kind: "highest",
        text: `${isFemale ? "طلبت" : "طلب"} ${bidding.highestBid} ★`,
        isActive: true,
      };
    }
    if (!bidding.activeSeats[seat]) {
      return {
        seat,
        kind: "passed",
        text: isFemale ? "مرّرت" : "مرّر",
        isActive: false,
      };
    }
    return {
      seat,
      kind: "waiting",
      text: "انتظار",
      isActive: false,
    };
  }
  return getSeatBidBadge(bidding, seat, isFemale);
}

function motionScaleOf(animationSpeed: AnimationSpeed): number {
  return animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;
}

function resolveSeatAvatarSource(
  player: MatchState["players"][number] | null | undefined,
): ImageSourcePropType | undefined {
  if (!player) return undefined;
  if (player.personaId) {
    const persona = getAiPersona(player.personaId);
    return persona.avatarSource ?? { uri: persona.avatarUri };
  }
  if (player.avatarKey) {
    return resolveAvatarSource({ avatarKey: player.avatarKey }) ?? undefined;
  }
  return undefined;
}

function resolveSeatIsFemale(player: MatchState["players"][number] | null | undefined): boolean {
  if (!player) return false;
  if (player.gender === "female") return true;
  if (player.gender === "male") return false;
  if (!player.personaId && player.avatarKey) {
    return inferGenderFromAvatarKey(player.avatarKey) === "female";
  }
  return isFemalePlayer(player);
}

export function BiddingTableStage({
  phase,
  state,
  themePack,
  cardFaceColor,
  cardFaceStyle = "auto",
  fourColorDeck = false,
  cardBackOverride = null,
  cardBackPattern,
  cardFanCurve,
  cardPipSize,
  cardEmblemSize,
  animationSpeed,
  showStrengthIndicator,
  strengths,
  headerAction,
  strengthInfoButton,
  handTitle,
  showHand,
  onBid,
  onSelectTrump,
  revealedSuit = null,
  revealedIsSun = false,
  revealerName = null,
  revealerIsFemale = false,
  trumpTitle,
  trumpSubtitle,
  bidKickerStyle,
}: BiddingTableStageProps) {
  const insets = useSafeAreaInsets();
  const appTheme = useAppTheme();
  const reduceMotion = useReduceMotion();
  const { width } = useEffectiveViewportWidth();
  const remoteConfig = useRemoteGameConfig();
  const [strengthOpen, setStrengthOpen] = useState(false);

  const pack = getThemePack(themePack, remoteConfig.config.progression.cosmeticCustomization.themePackOverrides);
  const resolvedCardBack = cardBackPattern ?? effectiveCardBack(pack, cardBackOverride);
  const resolvedCardFace = resolveCardFace(pack, cardFaceColor, fourColorDeck);
  const motion = motionScaleOf(animationSpeed);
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

  const majlisRules = resolveMajlisRules(state);
  const misdealCount = state.bidding.misdealCount ?? 0;
  const highest = state.bidding.highestBid;
  const bidderSeat = state.bidding.highestBidder;
  const minBid = (highest ?? 6) + 1;
  const isHumanTurn = state.bidding.currentPlayer === 0;
  const isLastActivePass =
    phase === "bidding" &&
    highest === null &&
    Object.values(state.bidding.activeSeats).filter((active) => !active).length >= 3 &&
    majlisRules.misdealOnAllPass &&
    misdealCount < 3;
  const humanIsBidder = bidderSeat === 0;
  const bidderIsPartner = bidderSeat !== null && bidderSeat !== 0 && bidderSeat % 2 === 0;
  const shouldShowHand = showHand ?? (phase === "bidding" || humanIsBidder);
  const canShowStrength = showStrengthIndicator && (phase === "bidding" || humanIsBidder);

  useEffect(() => {
    setStrengthOpen(false);
  }, [phase, state.round]);

  useEffect(() => {
    if (!canShowStrength) setStrengthOpen(false);
  }, [canShowStrength]);

  const bidLayout = getBidGridLayout(width);
  const suitDock = getCompactSuitDockMetrics(width);

  const strongest = useMemo(
    () => [...strengths].sort((a, b) => b.score - a.score)[0] ?? strengths[0],
    [strengths],
  );

  const bidRows = useMemo(() => {
    const bids = Array.from({ length: Math.max(0, 13 - minBid + 1) }, (_, i) => minBid + i);
    const half = Math.ceil(bids.length / 2);
    return [bids.slice(0, half), bids.slice(half)].filter((row) => row.length > 0);
  }, [minBid]);

  const seat2Badge = resolveStageSeatBadge(phase, state.bidding, 2, resolveSeatIsFemale(state.players[2]));
  const seat3Badge = resolveStageSeatBadge(phase, state.bidding, 3, resolveSeatIsFemale(state.players[3]));
  const seat1Badge = resolveStageSeatBadge(phase, state.bidding, 1, resolveSeatIsFemale(state.players[1]));
  const seat0Badge = resolveStageSeatBadge(phase, state.bidding, 0, false);

  const resolvedHandTitle = handTitle ?? (phase === "bidding" ? "أوراقك لهذه الجولة" : "أوراقك");
  const resolvedTrumpTitle =
    trumpTitle ??
    (humanIsBidder ? "اختر الطرنيب" : bidderIsPartner ? "يختار شريكك الطرنيب" : "يختار الخصم الطرنيب");
  const bidderPlayer = bidderSeat !== null ? state.players[bidderSeat] : null;
  const bidderName = bidderPlayer?.name ?? "";
  const resolvedTrumpSubtitle =
    trumpSubtitle ??
    (humanIsBidder
      ? "حدد النوع الذي يمنح فريقك أفضل فرصة للفوز باللطوش."
      : `${bidderName} ${resolveSeatIsFemale(bidderPlayer) ? "تراجع أوراقها…" : "يراجع أوراقه…"}`);

  const humanHand = state.players[0]?.hand ?? [];
  const currentBidderPlayer = state.players[state.bidding.currentPlayer];
  const currentBidderName = currentBidderPlayer?.name ?? "الخصم";
  const currentBidderIsFemale = resolveSeatIsFemale(currentBidderPlayer);

  return (
    <SafeAreaView
      edges={TAB_SCREEN_SAFE_EDGES}
      style={[
        styles.safe,
        {
          backgroundColor: resolvedScreenBg,
          paddingBottom: getTabScreenBottomPadding(insets.bottom, 10),
        },
      ]}
    >
      {/* الشريط العلوي المختصر (~44px) */}
      <View style={styles.topHud}>
        <View style={styles.topHudMeta}>
          <Text
            style={[
              styles.roundBadge,
              { color: appTheme.colors.goldPale },
              isTactile && {
                backgroundColor: appTheme.chrome.hudPillBg,
                borderColor: appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: 3,
                borderRadius: 12,
                paddingHorizontal: 10,
                paddingVertical: 3,
                overflow: "hidden",
              },
              isReverseCrossPairing && {
                backgroundColor: "rgba(12, 24, 20, 0.86)",
                borderRadius: 10,
                borderWidth: 1,
                borderColor: "rgba(227, 179, 65, 0.52)",
                paddingHorizontal: 9,
                paddingVertical: 3,
                overflow: "hidden",
              },
            ]}
          >
            الجولة {state.round}
          </Text>
          <View
            style={[
              styles.phasePill,
              isTactile && {
                backgroundColor: appTheme.chrome.hudPillBg,
                borderColor: appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: 3,
              },
              reverseBackdropStyle,
            ]}
          >
            <Text style={[styles.phasePillText, { color: appTheme.colors.cream }]}>
              {phase === "bidding" ? "المزايدة" : "اختيار الطرنيب"}
            </Text>
          </View>
        </View>
        <View style={styles.topHudActions}>{headerAction}</View>
      </View>

      {/* بساط الطاولة البيضاوي المتّصل مع المقاعد الثلاثة والميدالية الوسطى */}
      <View style={[styles.tableWoodFrame, isLightTableScreen && styles.tableWoodFrameLight]}>
        <View pointerEvents="none" style={[styles.tableWoodSheen, isLightTableScreen && styles.tableWoodSheenLight]} />
        <View style={[styles.tableGoldTrim, { borderColor: pack.border }, isLightTableScreen && styles.tableGoldTrimLight]}>
          <View style={[styles.tableFelt, { backgroundColor: pack.table }, isLightTableScreen && styles.tableFeltLight]}>
            <TableFeltSurface pack={pack} borderRadius={156} showWatermark={false} />
            <View style={[styles.feltOvalInlay, isLightTableScreen && styles.feltOvalInlayLight]} pointerEvents="none" />

            <BiddingSeatNode
              name={state.players[2].name}
              persona={state.players[2].personaId ? getAiPersona(state.players[2].personaId) : undefined}
              avatarSource={resolveSeatAvatarSource(state.players[2])}
              badge={seat2Badge}
              position="top"
              accent={pack.accent}
            />
            <BiddingSeatNode
              name={state.players[3].name}
              persona={state.players[3].personaId ? getAiPersona(state.players[3].personaId) : undefined}
              avatarSource={resolveSeatAvatarSource(state.players[3])}
              badge={seat3Badge}
              position="left"
              accent={pack.accent}
            />
            <BiddingSeatNode
              name={state.players[1].name}
              persona={state.players[1].personaId ? getAiPersona(state.players[1].personaId) : undefined}
              avatarSource={resolveSeatAvatarSource(state.players[1])}
              badge={seat1Badge}
              position="right"
              accent={pack.accent}
            />

            <View style={styles.centerStage}>
              {phase === "bidding" ? (
                <View
                  style={[
                    styles.centerMedallion,
                    { backgroundColor: appTheme.chrome.hudStrongBg, borderColor: isTactile ? appTheme.style.cardBorderColor : pack.accent },
                    isTactile && { borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 4 },
                  ]}
                >
                  <Text style={[styles.medallionEyebrow, { color: appTheme.colors.mint }]}>العرض الأعلى</Text>
                  <Text maxFontSizeMultiplier={1.35} style={[styles.medallionBidNumber, { color: appTheme.colors.cream }]}>{highest ?? "—"}</Text>
                  <Text maxFontSizeMultiplier={1.35} style={[styles.medallionOwner, { color: appTheme.colors.goldPale }]} numberOfLines={1}>
                    {highest === null || bidderSeat === null
                      ? "لا يوجد عرض"
                      : state.players[bidderSeat]?.name ?? ""}
                  </Text>
                  {misdealCount > 0 && (
                    <View style={[styles.misdealPill, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.colors.gold }]}>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.misdealPillText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]} numberOfLines={1}>
                        إعادة توزيع تلقائية ({misdealCount}/3)
                      </Text>
                    </View>
                  )}
                  <View
                    style={[
                      styles.medallionTurnPill,
                      isTactile && {
                        backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                        borderColor: appTheme.surfaces.divider,
                      },
                      isHumanTurn && [
                        styles.medallionTurnPillHuman,
                        isTactile && {
                          backgroundColor: appTheme.colors.gold,
                          borderColor: appTheme.style.cardBorderColor,
                        },
                      ],
                    ]}
                  >
                    <Text
                      maxFontSizeMultiplier={1.35}
                      accessibilityLiveRegion="polite"
                      style={[
                        styles.medallionTurnText,
                        { color: appTheme.colors.mintPale },
                        isHumanTurn && [
                          styles.medallionTurnTextHuman,
                          { color: isTactile ? appTheme.colors.night : appTheme.colors.goldPale },
                        ],
                      ]}
                      numberOfLines={1}
                    >
                      {isHumanTurn ? "دورك الآن" : `دور ${currentBidderName}`}
                    </Text>
                  </View>
                </View>
              ) : revealedSuit !== null || revealedIsSun ? (
                <TrumpRevealCard
                  highestBid={highest}
                  revealedSuit={revealedSuit}
                  revealedIsSun={revealedIsSun}
                  revealerName={revealerName}
                  revealerIsFemale={revealerIsFemale}
                  animationSpeed={animationSpeed}
                  bidKickerStyle={bidKickerStyle}
                  fourColorDeck={fourColorDeck}
                />
              ) : (
                <View
                  style={[
                    styles.centerMedallion,
                    styles.centerTrumpMedallion,
                    { backgroundColor: appTheme.chrome.hudStrongBg, borderColor: isTactile ? appTheme.style.cardBorderColor : pack.accent },
                    isTactile && { borderWidth: appTheme.style.cardBorderWidth, borderBottomWidth: 4 },
                  ]}
                >
                  <Text style={[styles.trumpBidKicker, { color: appTheme.colors.gold }, bidKickerStyle]}>الطلب {highest}</Text>
                  <Text style={[styles.trumpStageTitle, { color: appTheme.colors.cream }]} numberOfLines={2}>
                    {resolvedTrumpTitle}
                  </Text>
                  <Text style={[styles.trumpStageSubtitle, { color: appTheme.colors.mint }]} numberOfLines={2}>
                    {resolvedTrumpSubtitle}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </View>

      {/* الحوض السفلي الموحّد + بوب-أوفر قوة الأنواع الطافي */}
      <View style={styles.controlDock} collapsable={false}>
        {strengthOpen && canShowStrength && (
          <Animated.View
            entering={reduceMotion ? undefined : FadeIn.duration(Math.round(140 * motion))}
            exiting={reduceMotion ? undefined : FadeOut.duration(Math.round(110 * motion))}
            style={[
              styles.strengthPopover,
              { backgroundColor: isTactile ? appTheme.chrome.modalSheetBg : appTheme.colors.deepGreen },
              isTactile && {
                borderColor: appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: 4,
              },
            ]}
            accessibilityLabel="مؤشر قوة أنواع أوراقك"
          >
            <View style={styles.strengthHeader}>
              <View style={styles.strengthHeaderStart}>
                <View style={styles.strengthTitleRow}>
                  <Text style={[styles.strengthTitle, { color: appTheme.colors.cream }]}>قوة الأنواع</Text>
                  {strengthInfoButton}
                </View>
                <Text style={[styles.strengthDescription, { color: appTheme.colors.mint }]}>تُحسب من عدد الأوراق وA وK وQ وJ و10</Text>
              </View>
              <View style={styles.strengthHeaderEnd}>
                {strongest && (
                  <Text
                    style={[
                      styles.strengthSuggestion,
                      isTactile && {
                        color: appTheme.tokens.accentInk,
                        backgroundColor: appTheme.tokens.accentSoft,
                      },
                    ]}
                  >
                    الأقوى: {suitName(strongest.suit)}
                  </Text>
                )}
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="إغلاق قوة الأنواع"
                  activeOpacity={0.8}
                  hitSlop={TOUCH_SLOP}
                  onPress={() => setStrengthOpen(false)}
                  style={[
                    styles.popoverCloseBtn,
                    isTactile && {
                      backgroundColor: appTheme.surfaces.cardSurface,
                      borderColor: appTheme.style.cardBorderColor,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <Text style={[styles.popoverCloseText, { color: appTheme.colors.cream }]}>×</Text>
                </TouchableOpacity>
              </View>
            </View>
            <View style={styles.strengthGrid}>
              {strengths.map((strength) => (
                <SuitStrengthCard key={strength.suit} width={width} fourColorDeck={fourColorDeck} {...strength} />
              ))}
            </View>
          </Animated.View>
        )}

        {phase === "bidding" ? (
          <View
            style={[
              styles.dockPanel,
              { backgroundColor: appTheme.chrome.hudPodBg },
              isTactile && {
                borderColor: appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: 4,
              },
              reverseBackdropStyle,
            ]}
          >
            <View style={styles.dockHeaderRow}>
              <Text accessibilityLiveRegion="polite" style={[styles.dockPrompt, { color: appTheme.colors.cream }]} numberOfLines={1}>
                {isHumanTurn
                  ? minBid <= 13
                    ? `اختر طلبك (من ${minBid} إلى 13)`
                    : "وصل العرض إلى الحد الأقصى (13)"
                  : `${currentBidderIsFemale ? "تفكّر" : "يفكّر"} ${currentBidderName} في المزايدة…`}
              </Text>
              <View
                style={[
                  styles.selfBadgePill,
                  badgeStyleForKind(seat0Badge.kind),
                  tactileBadgeStyleForKind(seat0Badge.kind, isTactile, appTheme),
                ]}
              >
                <Text
                  style={[
                    styles.selfBadgeText,
                    badgeTextStyleForKind(seat0Badge.kind),
                    tactileBadgeTextStyleForKind(seat0Badge.kind, isTactile, appTheme),
                  ]}
                >
                  {seat0Badge.text}
                </Text>
              </View>
            </View>

            {bidRows.length > 0 && (
              <View style={styles.bidGrid}>
                {bidRows.map((row, rowIndex) => (
                  <View key={rowIndex} style={styles.bidGridRow}>
                    {row.map((bid) => (
                      <TouchableOpacity
                        key={bid}
                        activeOpacity={0.82}
                        disabled={!isHumanTurn}
                        accessibilityRole="button"
                        accessibilityLabel={`المزايدة برقم ${bid}`}
                        onPress={() => onBid?.(bid)}
                        style={[
                          styles.numberButton,
                          { width: bidLayout.buttonWidth, height: bidLayout.buttonHeight },
                          isTactile && {
                            backgroundColor: appTheme.tokens.surface,
                            borderColor: appTheme.style.cardBorderColor,
                            borderWidth: appTheme.style.cardBorderWidth,
                            borderBottomWidth: 2.5,
                            borderBottomColor: appTheme.style.cardLedgeColor,
                          },
                          !isHumanTurn && [
                            styles.numberButtonDisabled,
                            isTactile && {
                              backgroundColor: appTheme.tokens.disabled,
                              borderColor: appTheme.surfaces.divider,
                              borderBottomWidth: 1,
                            },
                          ],
                          !isHumanTurn && styles.buttonDisabled,
                        ]}
                      >
                        <Text
                          maxFontSizeMultiplier={1.35}
                          style={[
                            styles.numberText,
                            { color: isTactile ? appTheme.tokens.textPrimary : appTheme.colors.ink },
                            !isHumanTurn && [styles.numberTextDisabled, isTactile && { color: appTheme.tokens.disabledText }],
                          ]}
                        >
                          {bid}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ))}
              </View>
            )}

            <View style={styles.dockBottomActionRow}>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={!isHumanTurn}
                accessibilityRole="button"
                accessibilityLabel="تمرير الدور"
                onPress={() => onBid?.(null)}
                style={[
                  styles.passButton,
                  isTactile && {
                    backgroundColor: appTheme.tokens.surfaceSubtle,
                    borderColor: appTheme.tokens.dangerBorder,
                    borderWidth: appTheme.style.cardBorderWidth,
                    borderBottomWidth: 2.5,
                  },
                  !isHumanTurn && styles.buttonDisabled,
                ]}
              >
                <Text style={[styles.passButtonText, { color: isTactile ? appTheme.tokens.dangerHover : appTheme.colors.goldPale }]}>
                  {isLastActivePass ? "مرّر (إعادة توزيع)" : "مرّر (تمرير الدور)"}
                </Text>
              </TouchableOpacity>

              {showStrengthIndicator && (
                <TouchableOpacity
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel={strengthOpen ? "إخفاء قوة الأنواع" : "عرض قوة الأنواع"}
                  accessibilityState={{ expanded: strengthOpen }}
                  onPress={() => setStrengthOpen((prev) => !prev)}
                  style={[
                    styles.strengthChipBtn,
                    isTactile && {
                      backgroundColor: appTheme.tokens.accentSoft,
                      borderColor: appTheme.tokens.accentBorder,
                      borderWidth: appTheme.style.cardBorderWidth,
                      borderBottomWidth: 2,
                    },
                    strengthOpen && [
                      styles.strengthChipBtnOpen,
                      isTactile && { backgroundColor: "rgba(214, 163, 58, 0.24)" },
                    ],
                  ]}
                >
                  <Text style={[styles.strengthChipText, isTactile && { color: appTheme.tokens.accentInk }]}>
                    قوة الأنواع {strengthOpen ? "▴" : "▾"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.dockPanel,
              { backgroundColor: appTheme.chrome.hudPodBg },
              isTactile && {
                borderColor: appTheme.style.cardBorderColor,
                borderWidth: appTheme.style.cardBorderWidth,
                borderBottomWidth: 2.5,
                borderBottomColor: appTheme.style.cardLedgeColor,
              },
              reverseBackdropStyle,
            ]}
          >
            {humanIsBidder && showStrengthIndicator && (
              <View style={styles.trumpStrengthRow}>
                <Text style={[styles.trumpDockHint, { color: appTheme.colors.mintPale }]} numberOfLines={1}>
                  {strongest ? `الأقوى في يدك: ${suitName(strongest.suit)}` : "اختر نوع الطرنيب"}
                </Text>
                <TouchableOpacity
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel={strengthOpen ? "إخفاء قوة الأنواع" : "عرض قوة الأنواع"}
                  accessibilityState={{ expanded: strengthOpen }}
                  hitSlop={TOUCH_SLOP}
                  onPress={() => setStrengthOpen((prev) => !prev)}
                  style={[
                    styles.strengthChipBtn,
                    styles.strengthChipBtnCompact,
                    isTactile && {
                      backgroundColor: appTheme.tokens.accentSoft,
                      borderColor: appTheme.tokens.accentBorder,
                      borderWidth: appTheme.style.cardBorderWidth,
                      borderBottomWidth: 2,
                    },
                    strengthOpen && [
                      styles.strengthChipBtnOpen,
                      isTactile && { backgroundColor: "rgba(214, 163, 58, 0.24)" },
                    ],
                  ]}
                >
                  <Text style={[styles.strengthChipText, isTactile && { color: appTheme.tokens.accentInk }]}>
                    قوة الأنواع {strengthOpen ? "▴" : "▾"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={[styles.suitDockRow, { gap: suitDock.gap }]}>
              {SUITS.map((suit) => {
                const isRed = suit === "hearts" || suit === "diamonds";
                return (
                  <TouchableOpacity
                    key={suit}
                    activeOpacity={0.82}
                    disabled={!humanIsBidder}
                    accessibilityRole="button"
                    accessibilityLabel={`اختيار ${suitName(suit)} كطرنيب`}
                    onPress={() => onSelectTrump?.(suit)}
                    style={[
                      styles.suitButton,
                      {
                        flex: 1,
                        maxWidth: suitDock.buttonWidth,
                        height: suitDock.buttonHeight,
                      },
                      isTactile && {
                        backgroundColor: appTheme.tokens.surface,
                        borderColor: appTheme.style.cardBorderColor,
                        borderWidth: appTheme.style.cardBorderWidth,
                        borderBottomWidth: 2.5,
                        borderBottomColor: appTheme.style.cardLedgeColor,
                      },
                      !humanIsBidder && revealedSuit !== suit && styles.buttonDisabled,
                      revealedSuit === suit && styles.suitButtonSelected,
                      revealedSuit === suit && isTactile && {
                        backgroundColor: appTheme.tokens.warningSoft,
                        borderColor: appTheme.tokens.secondary,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.suitSymbol,
                        isTactile && { color: appTheme.tokens.textPrimary },
                        isRed && styles.suitRed,
                        fourColorDeck && suit === "clubs" && { color: FOUR_COLOR_SUIT_TOKENS.clubs },
                        fourColorDeck && suit === "diamonds" && { color: FOUR_COLOR_SUIT_TOKENS.diamonds },
                      ]}
                    >
                      {suitSymbol(suit)}
                    </Text>
                    <Text maxFontSizeMultiplier={1.35} style={[styles.suitName, { color: isTactile ? appTheme.tokens.textSecondary : appTheme.colors.slate }]} numberOfLines={1} adjustsFontSizeToFit>
                      {suitName(suit)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {majlisRules.allowSun && (
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={!humanIsBidder}
                accessibilityRole="button"
                accessibilityLabel="اختيار صن بلا طرنيب"
                onPress={() => onSelectTrump?.(null)}
                style={[
                  styles.sunButton,
                  {
                    backgroundColor: revealedIsSun ? appTheme.colors.gold : appTheme.surfaces.accentSoft,
                    borderColor: appTheme.colors.gold,
                  },
                  isTactile && {
                    backgroundColor: revealedIsSun ? appTheme.tokens.secondary : appTheme.tokens.accentSoft,
                    borderColor: appTheme.tokens.secondary,
                    borderWidth: appTheme.style.cardBorderWidth,
                    borderBottomWidth: 2.5,
                    borderBottomColor: appTheme.tokens.secondaryHover,
                  },
                  !humanIsBidder && !revealedIsSun && styles.buttonDisabled,
                ]}
              >
                <Text
                  maxFontSizeMultiplier={1.25}
                  style={[
                    styles.sunButtonText,
                    { color: isTactile ? (revealedIsSun ? appTheme.tokens.secondaryText : appTheme.tokens.accentInk) : (revealedIsSun ? appTheme.colors.night : appTheme.colors.goldPale) },
                  ]}
                  numberOfLines={1}
                >
                  صن ☀ — بلا طرنيب
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {/* منطقة أوراق اليد السفلية (مرئية في المزايدة وعند كون البشري صاحب الطلب) */}
      {shouldShowHand && (
        <View
          style={styles.biddingHand}
          accessibilityLabel={
            phase === "bidding" ? "أوراقك الحالية للمزايدة" : "أوراقك لاختيار الطرنيب"
          }
        >
          {(isTactile || isReverseCrossPairing) && (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFillObject,
                {
                  borderRadius: 17,
                  backgroundColor: isReverseCrossPairing ? "rgba(12, 24, 20, 0.86)" : appTheme.chrome.hudPodBg,
                },
                tactileBorderStyle,
                isReverseCrossPairing && {
                  borderWidth: 1,
                  borderColor: "rgba(227, 179, 65, 0.35)",
                },
              ]}
            />
          )}
          <View style={styles.biddingHandHeader}>
            <Text style={[styles.biddingHandTitle, { color: appTheme.colors.cream }]}>{resolvedHandTitle}</Text>
            <Text style={[styles.biddingHandCount, { color: appTheme.colors.goldPale }]}>{humanHand.length} ورقة</Text>
          </View>
          <CurvedCardHand
            cards={humanHand}
            compactLayout
            interactive={false}
            dealFlip={phase === "bidding"}
            entranceStep={phase === "bidding" ? 22 : 0}
            curveStrength={isTactile && cardFanCurve === "balanced" ? "deep" : cardFanCurve}
            cardBackPattern={resolvedCardBack}
            cardFace={resolvedCardFace}
            cardFaceStyle={cardFaceStyle}
            pipSize={cardPipSize}
            emblemSize={cardEmblemSize}
            animationSpeed={animationSpeed}
            accessibilityLabel={
              phase === "bidding"
                ? "أوراقك الحالية مرتبة ضمن قوس متساوٍ للمزايدة"
                : "أوراقك الحالية مرتبة ضمن قوس متساوٍ لاختيار الطرنيب"
            }
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const BiddingSeatNode = memo(function BiddingSeatNode({
  name,
  persona,
  avatarSource,
  badge,
  position,
  accent,
}: {
  name: string;
  persona?: ReturnType<typeof getAiPersona>;
  avatarSource?: ImageSourcePropType;
  badge: SeatBidBadge;
  position: "top" | "left" | "right";
  accent: string;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isPassed = badge.kind === "passed";
  const isTopSeat = position === "top";
  const badgeThemeStyle = isTactile
    ? tactileBadgeStyleForKind(badge.kind, true, appTheme)
    : badge.kind === "passed"
      ? { backgroundColor: appTheme.chrome.hudPodBg }
      : badge.kind === "waiting"
        ? { backgroundColor: appTheme.chrome.hudPillBg }
        : null;
  const tactilePillBorder = isTactile
    ? {
        borderColor: appTheme.style.cardBorderColor,
        borderWidth: appTheme.style.cardBorderWidth,
        borderBottomWidth: 2,
      }
    : null;
  return (
    <View style={[styles.playerSeat, styles[position], isPassed && styles.seatPassed]}>
      <View style={styles.avatarWrapper}>
        <View
          style={[
            styles.haloRing,
            badge.isActive && styles.turnAuraRing,
            isTactile && styles.tactileOuterAvatarRing,
            {
              borderColor: badge.isActive
                ? (isTactile ? appTheme.tokens.secondary : APP_COLORS.goldBright)
                : (isTactile ? appTheme.tokens.border : accent),
              shadowColor: isTactile ? (badge.isActive ? appTheme.tokens.secondary : "transparent") : (badge.isActive ? APP_COLORS.goldBright : accent),
            },
            badge.isActive && isTactile && { backgroundColor: appTheme.tokens.secondary, shadowOpacity: 0.45, shadowRadius: 8 },
          ]}
        />
        <View
          style={[
            styles.avatar,
            { backgroundColor: appTheme.colors.pine },
            isTactile && styles.tactileAvatarRim,
            badge.isActive && [styles.avatarActive, isTactile && { borderColor: appTheme.tokens.surface }],
          ]}
        >
          {persona ? (
            <Image
              source={persona.avatarSource ?? { uri: persona.avatarUri }}
              style={styles.avatarImage}
              accessibilityLabel={`الصورة الرمزية للاعب ${persona.name}`}
            />
          ) : avatarSource ? (
            <Image
              source={avatarSource}
              style={styles.avatarImage}
              accessibilityLabel={`الصورة الرمزية للاعب ${name}`}
            />
          ) : (
            <Text style={[styles.avatarText, { color: appTheme.colors.cream }]}>{name.slice(0, 1)}</Text>
          )}
        </View>
      </View>

      {isTopSeat ? (
        <View style={styles.topSeatInfoRow}>
          <View style={[styles.namePill, styles.topSeatNamePill, { backgroundColor: appTheme.chrome.hudPillBg }, tactilePillBorder]}>
            <Text style={[styles.playerName, { color: appTheme.colors.cream }]} numberOfLines={1}>
              {name}
            </Text>
          </View>
          <View style={[styles.seatBadgePill, styles.topSeatBadgePill, badgeStyleForKind(badge.kind), badgeThemeStyle]}>
            <Text
              style={[
                styles.seatBadgeText,
                badgeTextStyleForKind(badge.kind),
                tactileBadgeTextStyleForKind(badge.kind, isTactile, appTheme),
              ]}
              numberOfLines={1}
            >
              {badge.text}
            </Text>
          </View>
        </View>
      ) : (
        <>
          <View style={[styles.namePill, styles.namePillSide, { backgroundColor: appTheme.chrome.hudPillBg }, tactilePillBorder]}>
            <Text style={[styles.playerName, { color: appTheme.colors.cream }]} numberOfLines={1}>
              {formatCompactSeatName(name)}
            </Text>
          </View>
          <View style={[styles.seatBadgePill, badgeStyleForKind(badge.kind), badgeThemeStyle]}>
            <Text
              style={[
                styles.seatBadgeText,
                badgeTextStyleForKind(badge.kind),
                tactileBadgeTextStyleForKind(badge.kind, isTactile, appTheme),
              ]}
              numberOfLines={1}
            >
              {badge.text}
            </Text>
          </View>
        </>
      )}
    </View>
  );
});

function TrumpRevealCard({
  highestBid,
  revealedSuit,
  revealedIsSun = false,
  revealerName,
  revealerIsFemale = false,
  animationSpeed,
  bidKickerStyle,
  fourColorDeck = false,
}: {
  highestBid: number | null;
  revealedSuit: Suit | null;
  revealedIsSun?: boolean;
  revealerName: string | null;
  revealerIsFemale?: boolean;
  animationSpeed: AnimationSpeed;
  bidKickerStyle?: TextStyle;
  fourColorDeck?: boolean;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const scale = useSharedValue(0.72);
  const opacity = useSharedValue(0);
  const motion = motionScaleOf(animationSpeed);
  const isSunChoice = revealedIsSun || !revealedSuit;
  const isRed = revealedSuit === "hearts" || revealedSuit === "diamonds";

  useEffect(() => {
    scale.value = 0.72;
    opacity.value = 0;
    opacity.value = withTiming(1, { duration: 150 * motion, easing: Easing.out(Easing.cubic) });
    scale.value = withSequence(
      withTiming(1.06, { duration: 220 * motion, easing: Easing.out(Easing.cubic) }),
      withTiming(1, { duration: 160 * motion, easing: Easing.inOut(Easing.cubic) }),
    );
  }, [motion, opacity, revealedIsSun, revealedSuit, scale]);

  const popStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={[
        styles.trumpRevealCard,
        { backgroundColor: appTheme.chrome.hudStrongBg },
        isTactile && {
          borderColor: appTheme.colors.gold,
          borderWidth: 2,
          borderBottomWidth: 4,
        },
        popStyle,
      ]}
    >
      {highestBid !== null && (
        <Text style={[styles.trumpBidKicker, { color: appTheme.colors.gold }, bidKickerStyle]}>الطلب {highestBid}</Text>
      )}
      <View
        style={[
          styles.trumpRevealEmblemWrap,
          isTactile && {
            backgroundColor: appTheme.surfaces.cardSurface,
            borderColor: appTheme.colors.gold,
          },
        ]}
      >
        {isSunChoice ? (
          <Text
            style={[
              styles.trumpRevealSymbol,
              { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.gold },
            ]}
          >
            ☀
          </Text>
        ) : (
          <Text
            style={[
              styles.trumpRevealSymbol,
              isTactile && { color: appTheme.colors.cream },
              isRed && styles.suitRed,
              fourColorDeck && revealedSuit === "clubs" && { color: FOUR_COLOR_SUIT_TOKENS.clubs },
              fourColorDeck && revealedSuit === "diamonds" && { color: FOUR_COLOR_SUIT_TOKENS.diamonds },
            ]}
          >
            {suitSymbol(revealedSuit)}
          </Text>
        )}
      </View>
      <Text
        style={[styles.trumpRevealText, { color: appTheme.colors.goldPale }]}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        {isSunChoice
          ? revealerName
            ? `${revealerName} ${revealerIsFemale ? "اختارت" : "اختار"} صن (بلا طرنيب)`
            : "اللعب صن (بلا طرنيب)"
          : revealerName
            ? `${revealerName} ${revealerIsFemale ? "اختارت" : "اختار"} ${suitName(revealedSuit)}`
            : `الطرنيب ${suitName(revealedSuit)}`}
      </Text>
    </Animated.View>
  );
}

const SuitStrengthCard = memo(function SuitStrengthCard({
  suit,
  count,
  highCount,
  bars,
  label,
  width,
  fourColorDeck = false,
}: ReturnType<typeof suitStrength> & { width: number; fourColorDeck?: boolean }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const red = suit === "hearts" || suit === "diamonds";
  const columns = getStrengthColumns(width);
  return (
    <View
      style={[
        styles.strengthCard,
        { backgroundColor: appTheme.chrome.hudPodBg, flexBasis: columns === 2 ? "47%" : "100%", flexGrow: 1 },
        isTactile && {
          borderColor: appTheme.style.cardBorderColor,
          borderWidth: 1,
        },
      ]}
    >
      <View style={styles.strengthCardTop}>
        <Text
          style={[
            styles.strengthSuit,
            { color: appTheme.colors.cream },
            red && [styles.strengthSuitRed, isTactile && { color: appTheme.colors.danger }],
            fourColorDeck && suit === "clubs" && { color: isTactile ? FOUR_COLOR_SUIT_TOKENS.clubs : FOUR_COLOR_ON_DARK_TOKENS.clubs },
            fourColorDeck && suit === "diamonds" && { color: isTactile ? FOUR_COLOR_SUIT_TOKENS.diamonds : FOUR_COLOR_ON_DARK_TOKENS.diamonds },
          ]}
        >
          {suitSymbol(suit)}
        </Text>
        <Text style={[styles.strengthSuitName, { color: appTheme.colors.mintPale }]}>{suitName(suit)}</Text>
        <Text
          style={[
            styles.strengthLabel,
            { color: appTheme.colors.goldPale },
            label === "قوي" && [styles.strengthLabelStrong, isTactile && { color: appTheme.colors.slate }],
            label === "محدود" && [styles.strengthLabelLow, { color: appTheme.colors.mint }],
          ]}
        >
          {label}
        </Text>
      </View>
      <View style={styles.strengthBars}>
        {Array.from({ length: 5 }, (_, index) => (
          <View
            key={index}
            style={[
              styles.strengthBar,
              isTactile && { backgroundColor: appTheme.chrome.barTrackBg },
              index < bars && [styles.strengthBarActive, isTactile && { backgroundColor: appTheme.tokens.primary }],
            ]}
          />
        ))}
      </View>
      <Text style={[styles.strengthDetail, { color: appTheme.colors.mint }]}>
        {count} أوراق · {highCount} عالية
      </Text>
    </View>
  );
});

function tactileBadgeStyleForKind(
  kind: SeatBidBadge["kind"],
  isTactile: boolean,
  appTheme: ReturnType<typeof useAppTheme>,
) {
  if (!isTactile) return null;
  switch (kind) {
    case "highest":
      return { backgroundColor: appTheme.tokens.primary, borderColor: appTheme.tokens.secondary };
    case "thinking":
      return { backgroundColor: appTheme.tokens.accentSoft, borderColor: appTheme.tokens.secondary };
    case "bid":
      return { backgroundColor: appTheme.tokens.surface, borderColor: appTheme.tokens.primary };
    case "passed":
      return { backgroundColor: appTheme.tokens.surfaceSubtle, borderColor: appTheme.surfaces.divider };
    default:
      return { backgroundColor: appTheme.chrome.hudPillBg, borderColor: appTheme.style.cardBorderColor };
  }
}

function tactileBadgeTextStyleForKind(
  kind: SeatBidBadge["kind"],
  isTactile: boolean,
  appTheme: ReturnType<typeof useAppTheme>,
) {
  if (!isTactile) return null;
  switch (kind) {
    case "highest":
      return { color: appTheme.tokens.primaryText };
    case "thinking":
      return { color: appTheme.tokens.accentInk };
    case "bid":
      return { color: appTheme.tokens.primaryHover };
    case "passed":
      return { color: appTheme.tokens.textSecondary };
    default:
      return { color: appTheme.colors.mintPale };
  }
}

function badgeStyleForKind(kind: SeatBidBadge["kind"]) {
  switch (kind) {
    case "highest":
      return styles.badgeHighest;
    case "thinking":
      return styles.badgeThinking;
    case "bid":
      return styles.badgeBid;
    case "passed":
      return styles.badgePassed;
    default:
      return styles.badgeWaiting;
  }
}

function badgeTextStyleForKind(kind: SeatBidBadge["kind"]) {
  switch (kind) {
    case "highest":
      return styles.badgeTextHighest;
    case "thinking":
      return styles.badgeTextThinking;
    case "bid":
      return styles.badgeTextBid;
    case "passed":
      return styles.badgeTextPassed;
    default:
      return styles.badgeTextWaiting;
  }
}

const styles = StyleSheet.create({
  // حشوة 10 أفقيًا (لا 20): تضمن ملاءمة مروحة 13 ورقة (horizontalInset = 24 ≥ 2×10 + 2)
  // وعقد direction: "ltr" يثبّت صفوف arabicRow() على Android APK والويب معًا.
  safe: {
    flex: 1,
    backgroundColor: APP_COLORS.ink,
    paddingHorizontal: 10,
    direction: "ltr",
  },
  topHud: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 42,
    paddingTop: 4,
    paddingBottom: 4,
    zIndex: 10,
  },
  topHudMeta: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },
  roundBadge: {
    color: APP_COLORS.goldPale,
    fontSize: 15,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
  phasePill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(255,248,231,0.12)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.4)",
  },
  phasePillText: {
    color: APP_COLORS.cream,
    fontSize: 12,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  topHudActions: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },

  // بساط الطاولة البيضاوي المتصل بطاولة اللعب
  tableWoodFrame: {
    flex: 1,
    minHeight: 250,
    borderRadius: 168,
    backgroundColor: "#1D130C",
    borderWidth: 7,
    borderColor: "#2E1D13",
    padding: 3,
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 10,
    marginTop: 2,
    marginBottom: 8,
  },
  tableWoodFrameLight: {
    borderRadius: 56,
    backgroundColor: "#5C422E",
    borderWidth: 1.5,
    borderColor: "#3B3028",
    padding: 6,
    shadowColor: "#3B3028",
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  tableWoodSheen: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 161,
    borderWidth: 1.5,
    borderTopColor: "rgba(255,232,190,0.20)",
    borderLeftColor: "rgba(255,222,168,0.10)",
    borderRightColor: "rgba(255,222,168,0.10)",
    borderBottomColor: "rgba(0,0,0,0.32)",
  },
  tableWoodSheenLight: {
    borderRadius: 50,
    borderTopColor: "rgba(255,252,245,0.28)",
    borderLeftColor: "rgba(214,163,58,0.22)",
    borderRightColor: "rgba(59,48,40,0.24)",
    borderBottomColor: "rgba(59,48,40,0.38)",
  },
  tableGoldTrim: {
    flex: 1,
    borderRadius: 160,
    borderWidth: 2.5,
    borderColor: APP_COLORS.gold,
    padding: 2,
    backgroundColor: "#A6802E",
  },
  tableGoldTrimLight: {
    borderRadius: 48,
    borderWidth: 1.5,
    borderColor: "#D6A33A",
    backgroundColor: "#B88A2E",
    padding: 1.5,
  },
  tableFelt: {
    flex: 1,
    borderRadius: 156,
    overflow: "visible",
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  tableFeltLight: {
    borderRadius: 46,
  },
  feltOvalInlay: {
    position: "absolute",
    top: 8,
    bottom: 8,
    left: 8,
    right: 8,
    borderRadius: 148,
    borderWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.22)",
  },
  feltOvalInlayLight: {
    borderRadius: 40,
    borderColor: "rgba(214, 163, 58, 0.30)",
  },

  // المقاعد الثلاثة على حواف البساط (بلا elevation على الحلقات لضمان الترتيب على Android)
  playerSeat: {
    position: "absolute",
    alignItems: "center",
    zIndex: 20,
  },
  seatPassed: {
    opacity: 0.62,
  },
  top: {
    top: 2,
    alignSelf: "center",
  },
  left: {
    left: -8,
    top: "54%",
    transform: [{ translateY: -42 }],
  },
  right: {
    right: -8,
    top: "54%",
    transform: [{ translateY: -42 }],
  },
  avatarWrapper: {
    width: 50,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 25,
  },
  haloRing: {
    position: "absolute",
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: APP_COLORS.gold,
    shadowColor: APP_COLORS.gold,
    shadowOpacity: 0.65,
    shadowRadius: 7,
  },
  tactileOuterAvatarRing: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    borderColor: "rgba(59, 48, 40, 0.34)",
    backgroundColor: "#E8DCC5",
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  turnAuraRing: {
    position: "absolute",
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2.5,
    borderColor: APP_COLORS.goldBright,
    backgroundColor: "rgba(251, 191, 36, 0.25)",
    shadowColor: APP_COLORS.goldBright,
    shadowOpacity: 0.9,
    shadowRadius: 11,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: APP_COLORS.pine,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: APP_COLORS.cream,
    zIndex: 10,
  },
  tactileAvatarRim: {
    borderWidth: 2,
    borderColor: "#FFFCF5",
  },
  avatarActive: {
    borderColor: APP_COLORS.goldPale,
    borderWidth: 2.5,
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  avatarText: {
    color: APP_COLORS.cream,
    fontSize: 17,
    fontWeight: "900",
  },
  topSeatInfoRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  namePill: {
    marginTop: 2,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: "rgba(9, 34, 27, 0.86)",
    maxWidth: 74,
  },
  namePillSide: {
    maxWidth: 66,
  },
  topSeatNamePill: {
    marginTop: 0,
  },
  playerName: {
    color: APP_COLORS.cream,
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
  },
  seatBadgePill: {
    marginTop: 2,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    minWidth: 46,
    alignItems: "center",
  },
  topSeatBadgePill: {
    marginTop: 0,
  },
  seatBadgeText: {
    fontSize: 10,
    fontWeight: "900",
    textAlign: "center",
    writingDirection: "rtl",
  },

  // شارات حالات المزايدة الخمس
  badgeHighest: {
    backgroundColor: "rgba(227, 179, 65, 0.24)",
    borderColor: APP_COLORS.gold,
  },
  badgeThinking: {
    backgroundColor: "rgba(56, 189, 248, 0.22)",
    borderColor: APP_COLORS.info,
  },
  badgeBid: {
    backgroundColor: "rgba(255, 248, 231, 0.14)",
    borderColor: "rgba(255, 248, 231, 0.32)",
  },
  badgePassed: {
    backgroundColor: "rgba(9, 34, 27, 0.65)",
    borderColor: "rgba(180, 214, 199, 0.22)",
  },
  badgeWaiting: {
    backgroundColor: "rgba(9, 34, 27, 0.72)",
    borderColor: "rgba(180, 214, 199, 0.28)",
  },
  badgeTextHighest: {
    color: APP_COLORS.goldPale,
  },
  badgeTextThinking: {
    color: "#8DDBFF",
  },
  badgeTextBid: {
    color: APP_COLORS.cream,
  },
  badgeTextPassed: {
    color: APP_COLORS.mint,
  },
  badgeTextWaiting: {
    color: APP_COLORS.mintPale,
  },

  // وسط البساط: ميدالية المزايدة / اختيار الطرنيب / بطاقة الكشف المتحرّكة
  centerStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 66,
    paddingBottom: 6,
    paddingHorizontal: 56,
    zIndex: 15,
  },
  centerMedallion: {
    minWidth: 134,
    maxWidth: 172,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: "rgba(9, 34, 27, 0.88)",
    borderWidth: 1.5,
    borderColor: APP_COLORS.gold,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  centerTrumpMedallion: {
    minWidth: 150,
    maxWidth: 182,
    paddingVertical: 10,
  },
  medallionEyebrow: {
    color: APP_COLORS.mint,
    fontSize: 11,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  medallionBidNumber: {
    color: APP_COLORS.cream,
    fontSize: 34,
    lineHeight: 38,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    marginVertical: 1,
  },
  medallionOwner: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
  },
  medallionTurnPill: {
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(255, 248, 231, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 248, 231, 0.2)",
  },
  medallionTurnPillHuman: {
    backgroundColor: "rgba(227, 179, 65, 0.22)",
    borderColor: APP_COLORS.gold,
  },
  medallionTurnText: {
    color: APP_COLORS.mintPale,
    fontSize: 11,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  medallionTurnTextHuman: {
    color: APP_COLORS.goldPale,
  },
  trumpBidKicker: {
    color: APP_COLORS.gold,
    fontSize: 22,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  trumpStageTitle: {
    color: APP_COLORS.cream,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    marginTop: 4,
    writingDirection: "rtl",
  },
  trumpStageSubtitle: {
    color: APP_COLORS.mint,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    marginTop: 4,
    writingDirection: "rtl",
  },
  trumpRevealCard: {
    minWidth: 160,
    maxWidth: 192,
    borderRadius: 24,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: "rgba(24, 34, 22, 0.94)",
    borderWidth: 2.5,
    borderColor: APP_COLORS.goldBright,
    alignItems: "center",
    shadowColor: APP_COLORS.goldBright,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
  },
  trumpRevealEmblemWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: APP_COLORS.cream,
    borderWidth: 2,
    borderColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 6,
  },
  trumpRevealSymbol: {
    color: APP_COLORS.night,
    fontSize: 34,
    lineHeight: 38,
    fontWeight: "900",
  },
  trumpRevealText: {
    color: APP_COLORS.goldPale,
    fontSize: 15,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
  },

  // الحوض السفلي الموحّد + بوب-أوفر قوة الأنواع الطافي
  controlDock: {
    position: "relative",
    overflow: "visible",
    zIndex: 40,
    elevation: 20,
  },
  strengthPopover: {
    position: "absolute",
    bottom: "100%",
    left: 0,
    right: 0,
    marginBottom: 8,
    zIndex: 80,
    backgroundColor: APP_COLORS.deepGreen,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "rgba(56,189,248,0.45)",
    padding: 12,
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  strengthHeader: {
    flexDirection: arabicRow(),
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 10,
  },
  strengthHeaderStart: {
    flex: 1,
    alignItems: "flex-end",
  },
  strengthHeaderEnd: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  strengthTitleRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  strengthTitle: {
    color: APP_COLORS.cream,
    fontSize: 15,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  strengthDescription: {
    color: APP_COLORS.mint,
    fontSize: 10,
    marginTop: 2,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  strengthSuggestion: {
    color: "#8DDBFF",
    backgroundColor: "rgba(56,189,248,0.16)",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
  },
  popoverCloseBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255,248,231,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  popoverCloseText: {
    color: APP_COLORS.cream,
    fontSize: 18,
    lineHeight: 20,
    fontWeight: "800",
  },
  strengthGrid: {
    // مطابقة لترتيب الأنواع في المروحة السفلية (بستوني ← كبة ← سباتي ← ديناري من اليسار لليمين)
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  strengthCard: {
    backgroundColor: "rgba(14,59,46,0.68)",
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.12)",
  },
  strengthCardTop: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 5,
  },
  strengthSuit: {
    color: APP_COLORS.cream,
    fontSize: 17,
    fontWeight: "900",
  },
  strengthSuitRed: {
    color: APP_COLORS.dangerSoft,
  },
  strengthSuitName: {
    flex: 1,
    color: APP_COLORS.mintPale,
    fontSize: 12,
    fontWeight: "800",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  strengthLabel: {
    color: APP_COLORS.goldPale,
    fontSize: 10,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  strengthLabelStrong: {
    color: "#6EE7B7",
  },
  strengthLabelLow: {
    color: APP_COLORS.mint,
  },
  strengthBars: {
    flexDirection: arabicRow(),
    gap: 3,
    marginTop: 7,
  },
  strengthBar: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(255,248,231,0.15)",
  },
  strengthBarActive: {
    backgroundColor: APP_COLORS.info,
  },
  strengthDetail: {
    color: APP_COLORS.mint,
    fontSize: 10,
    marginTop: 5,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },

  dockPanel: {
    backgroundColor: "rgba(9, 34, 27, 0.78)",
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "rgba(227, 179, 65, 0.42)",
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  dockHeaderRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 4,
  },
  dockPrompt: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  selfBadgePill: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  selfBadgeText: {
    fontSize: 11,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  bidGrid: {
    width: "100%",
    alignSelf: "stretch",
    flexDirection: "column",
    marginTop: 7,
    gap: 8,
  },
  bidGridRow: {
    flexDirection: arabicRow(),
    justifyContent: "center",
    gap: 8,
  },
  numberButton: {
    borderRadius: 12,
    backgroundColor: APP_COLORS.cream,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: APP_COLORS.gold,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
  },
  numberButtonDisabled: {
    backgroundColor: "rgba(255,248,231,0.18)",
    borderColor: "rgba(255,248,231,0.22)",
    elevation: 0,
  },
  numberText: {
    color: APP_COLORS.ink,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
    writingDirection: "rtl",
  },
  numberTextDisabled: {
    color: "#8EAB9E",
  },
  dockBottomActionRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    marginTop: 8,
  },
  passButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: APP_COLORS.gold,
    backgroundColor: "rgba(227,179,65,0.16)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  passButtonText: {
    color: APP_COLORS.goldPale,
    fontSize: 14,
    fontWeight: "900",
    textAlign: "center",
    writingDirection: "rtl",
  },
  strengthChipBtn: {
    minHeight: 44,
    paddingHorizontal: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(56,189,248,0.45)",
    backgroundColor: "rgba(56,189,248,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  strengthChipBtnCompact: {
    minHeight: 34,
    paddingHorizontal: 10,
  },
  strengthChipBtnOpen: {
    backgroundColor: "rgba(56,189,248,0.28)",
    borderColor: APP_COLORS.info,
  },
  strengthChipText: {
    color: "#8DDBFF",
    fontSize: 12,
    fontWeight: "900",
    writingDirection: "rtl",
  },

  // حوض اختيار الطرنيب الأربعة بصف واحد
  trumpStrengthRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  trumpDockHint: {
    flex: 1,
    color: APP_COLORS.mintPale,
    fontSize: 12,
    fontWeight: "800",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  suitDockRow: {
    // مطابقة لترتيب الأنواع في المروحة السفلية (♠ بستوني | ♥ كبة | ♣ سباتي | ♦ ديناري)
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    width: "100%",
  },
  suitButton: {
    borderRadius: 14,
    backgroundColor: APP_COLORS.cream,
    borderWidth: 1.5,
    borderColor: "rgba(227,179,65,0.45)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
  },
  suitButtonSelected: {
    borderWidth: 3,
    borderColor: APP_COLORS.gold,
    backgroundColor: "#FFF3D6",
    elevation: 6,
    shadowColor: APP_COLORS.gold,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  suitSymbol: {
    color: APP_COLORS.night,
    fontSize: 24,
    lineHeight: 27,
    fontWeight: "900",
  },
  suitRed: {
    color: "#C9413A",
  },
  suitName: {
    color: APP_COLORS.slate,
    marginTop: 1,
    fontSize: 12,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  buttonDisabled: {
    opacity: 0.45,
  },

  // إطار اليد السفلي
  biddingHand: {
    backgroundColor: "rgba(255,248,231,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.16)",
    borderRadius: 18,
    marginTop: 8,
    paddingVertical: 6,
  },
  biddingHandHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    marginBottom: 4,
  },
  biddingHandTitle: {
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  biddingHandCount: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  misdealPill: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  misdealPillText: {
    fontSize: 10,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
  },
  sunButton: {
    marginTop: 8,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  sunButtonText: {
    fontSize: 13.5,
    fontWeight: "900",
    textAlign: "center",
    writingDirection: "rtl",
  },
});
