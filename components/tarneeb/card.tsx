import { Image, Platform, Pressable, StyleSheet, Text, type Insets, type ViewStyle, View } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import { getCardBackArtAsset, getCourtEmblemAsset, getIshraqaCourtArtAsset } from "@/lib/tarneeb/card-art";
import { CLASSIC_PIP_LAYOUTS } from "@/lib/tarneeb/classic-card-pips";
import { cardLabel, rankLabel, suitSymbol } from "@/lib/tarneeb/engine";
import { resolveMediaAssetUri } from "@/lib/tarneeb/music";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import { getCardEmblemStyle, getCardPipStyle, isIllustratedCardFace, resolveSuitInkColor, THEME_PACKS, type CardFacePalette, type CardFaceStyle, type CardSymbolSize } from "@/lib/tarneeb/themes";
import { getOpponentDeckMetrics, getOpponentTopFanMetrics } from "@/lib/tarneeb/opponent-card-fan-layout";
import type { AnimationSpeed, Card as CardType, CardBackPattern, OpponentCardDensity, Suit } from "@/lib/tarneeb/types";
import { memo, useEffect, useRef } from "react";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";

const WEB_CARD_TACTILE_SHADOW: ViewStyle | undefined =
  Platform.OS === "web"
    ? ({
        boxShadow:
          "-2px 4px 10px rgba(36, 25, 17, 0.24), 0 2px 4px rgba(36, 25, 17, 0.16)",
      } as unknown as ViewStyle)
    : undefined;

interface CardProps {
  card: CardType;
  onPress?: () => void;
  /** إشارة خارجية لإطلاق وميض الحافة عندما يدير GestureDetector اللمس. */
  pressSignal?: number;
  disabled?: boolean;
  selected?: boolean;
  isTrump?: boolean;
  compact?: boolean;
  hitSlop?: Insets;
  edgeFeedback?: boolean;
  entranceDelay?: number;
  dealFlip?: boolean;
  cardBackPattern?: CardBackPattern;
  /** لوحة وجه البطاقة من حزمة الثيم → انظر lib/tarneeb/themes.ts. */
  cardFace?: CardFacePalette;
  /** نمط رسم وجه البطاقة: تلقائي حسب الهوية، مجلس، أو كلاسيكي مرسوم. */
  cardFaceStyle?: CardFaceStyle;
  /** حجم الرمز الصغير (الفهرس) والرمز الكبير (الأوسط) من الإعدادات. */
  pipSize?: CardSymbolSize;
  emblemSize?: CardSymbolSize;
  animationSpeed?: AnimationSpeed;
}

const ClassicPipField = memo(function ClassicPipField({
  rank,
  suit,
  color,
  compact,
}: {
  rank: number;
  suit: Suit;
  color: string;
  compact: boolean;
}) {
  const coords = CLASSIC_PIP_LAYOUTS[rank];
  if (!coords) return null;
  const symbol = suitSymbol(suit);
  const pipSize = compact
    ? (rank <= 3 ? 17.5 : rank <= 6 ? 15 : rank <= 8 ? 14 : 12.5)
    : (rank <= 3 ? 21 : rank <= 6 ? 19 : rank <= 8 ? 17.5 : 15.5);
  const half = pipSize * 0.52;
  return (
    <View
      pointerEvents="none"
      style={[styles.classicPipField, compact && styles.compactClassicPipField]}
    >
      {coords.map((coord, idx) => (
        <Text
          key={idx}
          maxFontSizeMultiplier={1.08}
          style={[
            styles.classicPip,
            {
              color,
              fontSize: pipSize,
              lineHeight: pipSize + 1,
              left: `${coord.x * 100}%`,
              top: `${coord.y * 100}%`,
              marginLeft: -half,
              marginTop: -half,
              width: half * 2,
              transform: coord.invert ? [{ rotate: "180deg" }] : undefined,
            },
          ]}
        >
          {symbol}
        </Text>
      ))}
    </View>
  );
});

export const PlayingCard = memo(function PlayingCard({ card, onPress, pressSignal, disabled = false, selected = false, isTrump = false, compact = false, hitSlop, edgeFeedback = false, entranceDelay = 0, dealFlip = false, cardBackPattern = "royal", cardFace, cardFaceStyle = "auto", pipSize = "medium", emblemSize = "medium", animationSpeed = "متوازنة" }: CardProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isIllustrated = isIllustratedCardFace(cardFaceStyle, isTactile);
  const facePalette = cardFace ?? THEME_PACKS.classic.cardFace;
  const resolvedFaceBg =
    isIllustrated && facePalette.bg === THEME_PACKS.ishraqa.cardFace.bg
      ? "#FFFCF5"
      : facePalette.bg;
  const resolvedFaceBorder = isIllustrated ? (facePalette.rim ?? "#8C765C") : (facePalette.rim ?? styles.card.borderColor);
  const resolvedInkColor = resolveSuitInkColor(card.suit, facePalette, isIllustrated);
  const faceInk = { color: resolvedInkColor };
  const pipTextStyle = getCardPipStyle(pipSize, compact);
  const emblemTextStyle = getCardEmblemStyle(emblemSize, compact);
  // العملاق فقط يُدفع نحو الأسفل-اليمين؛ غيره يبقى على الإزاحة المعتمدة.
  const emblemShift = emblemSize === "large" ? { x: 6, y: 16 } : { x: 3, y: 4 };
  const courtArt = getCourtEmblemAsset(card.rank);
  const ishraqaCourtArt = isIllustrated ? getIshraqaCourtArtAsset(card.rank) : null;
  const isClassicPipCard = isIllustrated && card.rank >= 2 && card.rank <= 10;
  const isTen = card.rank === 10;
  const isAceCourt = card.rank === 14;
  const courtArtSize = courtArt
    ? Math.min(
        compact ? (isAceCourt ? 46 : 42) : (isAceCourt ? 58 : 54),
        Math.round(emblemTextStyle.fontSize * (isAceCourt ? 1.68 : 1.48)),
      )
    : 0;
  const courtArtOpacity = isAceCourt ? 0.62 : 0.38;
  const motion = animationSpeed === "هادئة" ? 1.28 : animationSpeed === "سريعة" ? 0.72 : 1;
  const reveal = useSharedValue(0);
  const flip = useSharedValue(dealFlip ? 0 : 1);
  const liftTarget = selected ? -8 : disabled ? 4 : 0;
  const lift = useSharedValue(liftTarget);
  const edgeGlow = useSharedValue(0);

  useEffect(() => {
    reveal.value = 0;
    flip.value = dealFlip ? 0 : 1;
    reveal.value = withDelay(entranceDelay, withTiming(1, { duration: (compact ? 190 : 260) * motion, easing: Easing.out(Easing.cubic) }));
    if (dealFlip) flip.value = withDelay(entranceDelay + 45 * motion, withTiming(1, { duration: (compact ? 210 : 270) * motion, easing: Easing.inOut(Easing.cubic) }));
    // يعمل عند التركيب فقط: بعد لعب ورقة تتغير فهارس البطاقات المتبقية
    // (ومنها entranceDelay) ويجب ألا يعيد ذلك تشغيل الظهور لها.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    lift.value = withTiming(liftTarget, { duration: 150 * motion, easing: Easing.out(Easing.cubic) });
  }, [lift, liftTarget, motion]);

  const revealStyle = useAnimatedStyle(() => ({
    opacity: reveal.value,
    transform: [
      { translateY: (1 - reveal.value) * (compact ? 12 : 18) + lift.value },
      { scale: 0.84 + reveal.value * 0.16 },
    ],
  }));
  const edgeGlowStyle = useAnimatedStyle(() => ({
    opacity: edgeGlow.value,
    transform: [{ scale: 1 + edgeGlow.value * 0.025 }],
  }));
  const faceFlipStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 680 }, { rotateY: `${(1 - flip.value) * 180}deg` }],
  }));
  const backFlipStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 680 }, { rotateY: `${flip.value * -180}deg` }],
  }));
  const showEdgeFeedback = () => {
    if (!edgeFeedback || disabled) return;
    edgeGlow.value = withSequence(
      withTiming(1, { duration: 80, easing: Easing.out(Easing.cubic) }),
      withTiming(0, { duration: 250, easing: Easing.out(Easing.cubic) }),
    );
  };
  const isFirstPressSignal = useRef(true);
  useEffect(() => {
    if (pressSignal === undefined) return;
    if (isFirstPressSignal.current) {
      isFirstPressSignal.current = false;
      return;
    }
    showEdgeFeedback();
    // showEdgeFeedback يعتمد على قيم العرض الحالية؛ تتغير الإشارة فقط عند النقر.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pressSignal]);

  const content = (
    <Animated.View style={[styles.cardStage, compact && styles.compactCardStage, revealStyle]}>
      {isTactile && selected && !disabled && (
        <View pointerEvents="none" style={[styles.tactileSelectedAura, compact && styles.compactTactileSelectedAura]} />
      )}
      <Animated.View style={[styles.card, styles.cardFace, { backgroundColor: resolvedFaceBg, borderColor: resolvedFaceBorder }, facePalette.rim && !isIllustrated ? styles.cardFaceRim : null, (isIllustrated || isTactile) && styles.cardFaceTactile, (isIllustrated || isTactile) && WEB_CARD_TACTILE_SHADOW, compact && styles.compactCard, selected && (isTactile ? styles.selectedCardTactile : styles.selectedCard), faceFlipStyle]}>
        {!isIllustrated && courtArt && (
          <View pointerEvents="none" style={[styles.courtArtClip, compact && styles.compactCourtArtClip]}>
            <View style={[styles.courtArtLayer, { transform: [{ translateX: emblemShift.x }, { translateY: emblemShift.y }] }]}>
              <Image
                source={courtArt}
                resizeMode="contain"
                style={{ width: courtArtSize, height: courtArtSize, opacity: courtArtOpacity }}
              />
            </View>
          </View>
        )}
        {isIllustrated && ishraqaCourtArt && (
          <View pointerEvents="none" style={[styles.ishraqaCourtFrame, compact && styles.compactIshraqaCourtFrame]}>
            <Image
              source={ishraqaCourtArt}
              resizeMode="cover"
              style={styles.fullSizeImage}
            />
          </View>
        )}
        {edgeFeedback && !disabled && <Animated.View pointerEvents="none" style={[styles.edgeGlow, isTactile && styles.edgeGlowTactile, edgeGlowStyle]} />}
        {isTrump && (isTactile ? (
          <View pointerEvents="none" style={[styles.trumpBadge, styles.tactileTrumpBadge, { backgroundColor: appTheme.tokens.secondary, borderColor: appTheme.tokens.secondaryHover, borderWidth: 1 }]}>
            <Text style={[styles.trumpBadgeText, styles.tactileTrumpBadgeText, { color: appTheme.tokens.secondaryText }]}>★</Text>
          </View>
        ) : isIllustrated ? (
          <View pointerEvents="none" style={[styles.trumpBadge, styles.tactileTrumpBadge]}>
            <Text style={[styles.trumpBadgeText, styles.tactileTrumpBadgeText]}>★</Text>
          </View>
        ) : (
          <View pointerEvents="none" style={styles.trumpBadge}>
            <Text style={styles.trumpBadgeText}>★</Text>
          </View>
        ))}
        {disabled && (
          <View pointerEvents="none" style={[styles.disabledOverlay, { backgroundColor: appTheme.chrome.disabledCardOverlay }]} />
        )}
        
        {/* Top-left corner index */}
        <View style={styles.cornerIndex}>
          <Text maxFontSizeMultiplier={1.08} numberOfLines={1} style={[styles.rank, compact && styles.compactRank, isIllustrated && (compact ? styles.compactTactileRank : styles.tactileRank), isIllustrated && isTen && styles.tactileRankTen, isIllustrated && (compact ? styles.compactTactileCornerText : styles.tactileCornerText), faceInk]}>{rankLabel(card.rank)}</Text>
          <Text maxFontSizeMultiplier={1.08} numberOfLines={1} style={[styles.suit, compact && styles.compactSuit, isIllustrated ? (compact ? styles.compactTactileSuit : styles.tactileSuit) : pipTextStyle, isIllustrated && (compact ? styles.compactTactileCornerText : styles.tactileCornerText), faceInk]}>{suitSymbol(card.suit)}</Text>
        </View>

        {/* Center field: classic illustrated court frame, symmetrical pip array, or large Ace/default emblem */}
        {isIllustrated && ishraqaCourtArt ? null : isClassicPipCard ? (
          <ClassicPipField rank={card.rank} suit={card.suit} color={resolvedInkColor} compact={compact} />
        ) : (
          <View style={[styles.centerEmblem, isIllustrated && styles.tactileAceCenter, !isIllustrated && { transform: [{ translateX: emblemShift.x }, { translateY: emblemShift.y }] }]} pointerEvents="none">
            <Text maxFontSizeMultiplier={1.08} style={[styles.centerSuit, compact && styles.compactCenterSuit, !isIllustrated && emblemTextStyle, isIllustrated && (compact ? styles.compactTactileAceSuit : styles.tactileAceSuit), faceInk]}>{suitSymbol(card.suit)}</Text>
          </View>
        )}

        {/* Inverted bottom-right corner index on classic illustrated cards (clear of bottom-left trump star) */}
        {isIllustrated && (
          <View pointerEvents="none" style={[styles.cornerIndexBottomRight, compact && styles.compactCornerIndexBottomRight]}>
            <Text maxFontSizeMultiplier={1.08} numberOfLines={1} style={[styles.rank, compact && styles.compactRank, compact ? styles.compactTactileRank : styles.tactileRank, isTen && styles.tactileRankTen, styles.tactileCornerBottomText, faceInk]}>{rankLabel(card.rank)}</Text>
            <Text maxFontSizeMultiplier={1.08} numberOfLines={1} style={[styles.suit, compact && styles.compactSuit, compact ? styles.compactTactileSuit : styles.tactileSuit, styles.tactileCornerBottomText, faceInk]}>{suitSymbol(card.suit)}</Text>
          </View>
        )}
      </Animated.View>
      {dealFlip && <Animated.View pointerEvents="none" style={[styles.cardBackFace, backFlipStyle]}><CardBack compact={compact} pattern={cardBackPattern} size="card" /></Animated.View>}
    </Animated.View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityLabel={`ورقة ${cardLabel(card)}`}
      accessibilityRole="button"
      disabled={disabled}
      hitSlop={hitSlop}
      onPressIn={showEdgeFeedback}
      onPress={onPress}
      style={({ pressed }) => [styles.pressable, pressed && !disabled && styles.pressed]}
    >
      {content}
    </Pressable>
  );
});

export const CardBack = memo(function CardBack({ compact = false, horizontal = false, pattern = "emerald", size = "seat" }: { compact?: boolean; horizontal?: boolean; pattern?: CardBackPattern; size?: "seat" | "card" }) {
  const remoteConfig = useRemoteGameConfig();
  const customUrl = remoteConfig.config.progression.cosmeticCustomization.cardBackArtOverrides[pattern]?.customImageUrl ?? null;
  const customUri = customUrl ? resolveMediaAssetUri(customUrl, getApiBaseUrl()) : null;
  const theme = CARD_BACK_THEMES[pattern] ?? CARD_BACK_THEMES.emerald;
  const backArt = customUri ? { uri: customUri } : getCardBackArtAsset(pattern);
  const showMedallion = pattern !== "ishraqa";
  return (
    <View style={[
      styles.back,
      pattern === "ishraqa" && styles.ishraqaBackOuter,
      compact && styles.compactBack,
      horizontal && styles.horizontalBack,
      size === "card" && styles.fullCardBack,
      size === "card" && compact && styles.compactFullCardBack
    ]}>
      <View style={[styles.backFrame, theme.frame]}>
        <View style={[styles.backInner, theme.inner]}>
          {backArt ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
              <Image
                source={backArt}
                resizeMode="cover"
                style={[StyleSheet.absoluteFillObject, styles.fullSizeImage]}
              />
            </View>
          ) : (
            <BackPattern pattern={pattern} colorStyle={theme.pattern} />
          )}
          {showMedallion && backArt && (
            <View
              pointerEvents="none"
              style={[styles.backMedallionScrim, horizontal && styles.horizontalMedallionScrim]}
            />
          )}
          {showMedallion && (
            <View style={[
              styles.backMedallion,
              theme.medallion,
              backArt ? styles.backMedallionArtContrast : null,
              horizontal && styles.horizontalMedallion,
            ]}>
              <View style={[styles.backMedallionInner, theme.medallionInner]}>
                <Text maxFontSizeMultiplier={1.08} style={[styles.backMark, theme.mark, compact && styles.compactBackMark]}>ط</Text>
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
});

export const OpponentDeckStack = memo(function OpponentDeckStack({ count = 13, pattern = "emerald", density = "balanced", showCountBadge = false, accessibilityLabel }: { count?: number; pattern?: CardBackPattern; density?: OpponentCardDensity; showCountBadge?: boolean; /** تسمية توضح أن الرزمة أوراق اليد المتبقية (حرف «ط» على ظهر كل ورقة). */ accessibilityLabel?: string }) {
  const appTheme = useAppTheme();
  if (count <= 0) return null;
  const { layers, layerStep, stackHeight } = getOpponentDeckMetrics(count, density);
  return (
    <View style={[styles.deckStackRoot, { height: stackHeight }]} accessibilityRole={accessibilityLabel ? "text" : undefined} accessibilityLabel={accessibilityLabel}>
      <CardBack compact pattern={pattern} horizontal />
      {Array.from({ length: layers }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.deckEdgeLayer,
            {
              top: 24 + (i + 1) * layerStep,
              width: 38 - i * 1.5,
              zIndex: -(i + 1),
            },
          ]}
        />
      ))}
      {showCountBadge && (
        <View style={[styles.deckCountBadge, { backgroundColor: appTheme.chrome.hudStrongBg, borderColor: appTheme.colors.gold }]}>
          <Text maxFontSizeMultiplier={1.08} style={[styles.deckCountText, { color: appTheme.colors.cream }]}>{count}</Text>
        </View>
      )}
    </View>
  );
});

export const OpponentSideFan = memo(function OpponentSideFan({
  count = 13,
  side,
  pattern = "ishraqa",
  density = "balanced",
  accessibilityLabel,
}: {
  count?: number;
  side: "left" | "right";
  pattern?: CardBackPattern;
  density?: OpponentCardDensity;
  accessibilityLabel?: string;
}) {
  if (count <= 0) return null;
  const maxVisible = density === "compact" ? 3 : density === "spacious" ? 6 : 5;
  const visibleCount = Math.min(count, maxVisible);
  const mid = (visibleCount - 1) / 2;
  const dir = side === "left" ? 1 : -1;
  const stepDeg = visibleCount >= 6 ? 14 : 17;
  const radius = 36;
  return (
    <View
      pointerEvents="none"
      accessibilityRole={accessibilityLabel ? "text" : undefined}
      accessibilityLabel={accessibilityLabel}
      style={styles.sideFanHost}
    >
      {Array.from({ length: visibleCount }).map((_, i) => {
        const offset = i - mid;
        const fanAngle = visibleCount === 1 ? 0 : offset * stepDeg;
        const rad = (fanAngle * Math.PI) / 180;
        const cardRotate = dir * (90 + fanAngle);
        const shiftX = dir * Math.cos(rad) * radius;
        const shiftY = Math.sin(rad) * radius;
        return (
          <View
            key={i}
            style={[
              styles.sideFanCard,
              {
                zIndex: i,
                transform: [
                  { translateX: shiftX },
                  { translateY: shiftY },
                  { rotate: `${cardRotate}deg` },
                ],
              },
            ]}
          >
            <CardBack compact pattern={pattern} />
          </View>
        );
      })}
    </View>
  );
});

export const OpponentTopFan = memo(function OpponentTopFan({ count = 13, pattern = "emerald", density = "balanced", accessibilityLabel }: { count?: number; pattern?: CardBackPattern; density?: OpponentCardDensity; showCountBadge?: boolean; /** تسمية توضح أن المروحة أوراق اليد المتبقية (حرف «ط» على ظهر كل ورقة). */ accessibilityLabel?: string }) {
  if (count <= 0) return null;
  const { displayCount } = getOpponentTopFanMetrics(count, density);
  const mid = (displayCount - 1) / 2;
  const stepDeg = displayCount >= 6 ? 14 : 17;
  const radius = 36;
  return (
    <View
      pointerEvents="none"
      style={styles.topRadialFanHost}
      accessibilityRole={accessibilityLabel ? "text" : undefined}
      accessibilityLabel={accessibilityLabel}
    >
      {Array.from({ length: displayCount }).map((_, i) => {
        const offset = i - mid;
        const fanAngle = displayCount === 1 ? 0 : offset * stepDeg;
        const rad = (fanAngle * Math.PI) / 180;
        const shiftX = Math.sin(rad) * radius;
        const shiftY = Math.cos(rad) * radius;
        const cardRotate = -fanAngle;
        return (
          <View
            key={i}
            style={[
              styles.topRadialFanCard,
              {
                zIndex: i,
                transform: [
                  { translateX: shiftX },
                  { translateY: shiftY },
                  { rotate: `${cardRotate}deg` },
                ],
              },
            ]}
          >
            <CardBack compact pattern={pattern} />
          </View>
        );
      })}
    </View>
  );
});

function BackPattern({ pattern, colorStyle }: { pattern: CardBackPattern; colorStyle: object }) {
  if (pattern === "navy" || pattern === "sadu") {
    return <View pointerEvents="none" style={styles.backPattern}>
      <View style={[styles.weaveLine, styles.weaveLineOne, colorStyle]} />
      <View style={[styles.weaveLine, styles.weaveLineTwo, colorStyle]} />
      <View style={[styles.weaveLine, styles.weaveLineThree, colorStyle]} />
      <View style={[styles.weaveLine, styles.weaveLineFour, colorStyle]} />
    </View>;
  }
  if (pattern === "emerald" || pattern === "arabesque") {
    return <View pointerEvents="none" style={styles.backPattern}>
      <View style={[styles.rosette, styles.rosetteTopLeft, colorStyle]} />
      <View style={[styles.rosette, styles.rosetteTopRight, colorStyle]} />
      <View style={[styles.rosette, styles.rosetteBottomLeft, colorStyle]} />
      <View style={[styles.rosette, styles.rosetteBottomRight, colorStyle]} />
      <View style={[styles.rosette, styles.rosetteCenter, colorStyle]} />
    </View>;
  }
  return <View pointerEvents="none" style={styles.backPattern}>
    <View style={[styles.patternDiamond, styles.patternDiamondTop, colorStyle]} />
    <View style={[styles.patternDiamond, styles.patternDiamondUpperLeft, colorStyle]} />
    <View style={[styles.patternDiamond, styles.patternDiamondUpperRight, colorStyle]} />
    <View style={[styles.patternDiamond, styles.patternDiamondLowerLeft, colorStyle]} />
    <View style={[styles.patternDiamond, styles.patternDiamondLowerRight, colorStyle]} />
    <View style={[styles.patternDiamond, styles.patternDiamondBottom, colorStyle]} />
  </View>;
}

const styles = StyleSheet.create({
  pressable: { marginHorizontal: 2 },
  pressed: { transform: [{ translateY: -8 }], opacity: 0.9 },
  cardStage: { width: 68, height: 102 },
  compactCardStage: { width: 54, height: 78 },
  card: { width: 68, height: 102, borderRadius: 10, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D5CFBF", padding: 5, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 4, elevation: 3, position: "relative" },
  compactCard: { width: 54, height: 78, borderRadius: 8, padding: 4 },
  cornerIndex: { position: "absolute", top: 1, left: 3, alignItems: "flex-start", minWidth: 14 },
  tactileCornerText: { minWidth: 16, marginLeft: -1, textAlign: "center" },
  compactTactileCornerText: { minWidth: 12, marginLeft: -1, textAlign: "center" },
  tactileCornerBottomText: { textAlign: "center" },
  cornerIndexBottomRight: { position: "absolute", bottom: 1, right: 2, alignItems: "center", minWidth: 16, transform: [{ rotate: "180deg" }] },
  compactCornerIndexBottomRight: { minWidth: 12 },
  fullSizeImage: { width: "100%", height: "100%" },
  courtArtClip: { ...StyleSheet.absoluteFillObject, borderRadius: 9, overflow: "hidden" },
  compactCourtArtClip: { borderRadius: 7 },
  courtArtLayer: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  ishraqaCourtFrame: { position: "absolute", top: 9, bottom: 9, left: 18, right: 18, borderRadius: 4, borderWidth: 1, borderColor: "rgba(59, 48, 40, 0.4)", overflow: "hidden", backgroundColor: "#FFFCF5" },
  compactIshraqaCourtFrame: { top: 7, bottom: 7, left: 14, right: 14, borderRadius: 3 },
  classicPipField: { position: "absolute", top: 8, bottom: 8, left: 17, right: 17 },
  compactClassicPipField: { top: 6, bottom: 6, left: 14, right: 14 },
  classicPip: { position: "absolute", textAlign: "center", fontWeight: "400" },
  centerEmblem: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", transform: [{ translateX: 3 }, { translateY: 4 }] },
  tactileAceCenter: { transform: [{ translateX: 0 }, { translateY: 0 }] },
  cardFace: { position: "absolute", backfaceVisibility: "hidden" },
  cardFaceRim: { borderWidth: 1.5 },
  cardFaceTactile: { borderWidth: 1.35, shadowColor: "#241911", shadowOpacity: 0.3, shadowRadius: 7, shadowOffset: { width: -2, height: 4 }, elevation: 6 },
  cardBackFace: { position: "absolute", top: 0, left: 0, backfaceVisibility: "hidden" },
  edgeGlow: { ...StyleSheet.absoluteFillObject, borderRadius: 10, backgroundColor: "rgba(227, 179, 65, 0.22)", borderColor: APP_COLORS.gold, borderWidth: 2 },
  edgeGlowTactile: { backgroundColor: "rgba(214, 163, 58, 0.22)", borderColor: "#D6A33A" },
  tactileSelectedAura: { position: "absolute", top: -4, left: -4, right: -4, bottom: -4, borderRadius: 13, borderWidth: 2, borderColor: "#D6A33A", backgroundColor: "rgba(214, 163, 58, 0.18)", shadowColor: "#D6A33A", shadowOpacity: 0.45, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  compactTactileSelectedAura: { top: -3, left: -3, right: -3, bottom: -3, borderRadius: 10 },
  trumpBadge: { position: "absolute", left: 4, bottom: 5, width: 13, height: 13, borderRadius: 6.5, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center" },
  trumpBadgeText: { color: APP_COLORS.deepGreen, fontSize: 8, fontWeight: "900", lineHeight: 10 },
  tactileTrumpBadge: { left: 2.5, bottom: 3, width: 11.5, height: 11.5, borderRadius: 5.75 },
  tactileTrumpBadgeText: { fontSize: 7, lineHeight: 9 },
  selectedCard: { borderWidth: 2.5, borderColor: APP_COLORS.info },
  selectedCardTactile: { borderWidth: 2.5, borderColor: "#D6A33A", shadowColor: "#D6A33A", shadowOpacity: 0.36, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  disabledOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 10, backgroundColor: "rgba(11, 44, 34, 0.42)", zIndex: 10 },
  rank: { fontSize: 20, fontWeight: "900", lineHeight: 22 },
  compactRank: { fontSize: 16, fontWeight: "900", lineHeight: 18 },
  tactileRank: { fontSize: 15.5, lineHeight: 16.5 },
  compactTactileRank: { fontSize: 13, lineHeight: 14 },
  tactileRankTen: { letterSpacing: -1 },
  suit: { fontSize: 18, fontWeight: "400", lineHeight: 20 },
  compactSuit: { fontSize: 14, fontWeight: "400", lineHeight: 16 },
  tactileSuit: { fontSize: 16.5, fontWeight: "400", lineHeight: 17 },
  compactTactileSuit: { fontSize: 13.5, fontWeight: "400", lineHeight: 14 },
  centerSuit: { alignSelf: "center", fontSize: 33, fontWeight: "400", lineHeight: 37 },
  compactCenterSuit: { fontSize: 26, lineHeight: 30 },
  tactileAceSuit: { fontSize: 38, fontWeight: "400", lineHeight: 42 },
  compactTactileAceSuit: { fontSize: 31, fontWeight: "400", lineHeight: 35 },
  back: { width: 35, height: 50, padding: 2, borderRadius: 7, backgroundColor: APP_COLORS.cream, borderWidth: 1, borderColor: "#D8CDAF", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 2, elevation: 2 },
  ishraqaBackOuter: { backgroundColor: "#FFFCF5", borderColor: "rgba(59, 48, 40, 0.34)", borderWidth: 1.2, shadowColor: "#3B3028", shadowOpacity: 0.1, shadowRadius: 2, elevation: 1 },
  compactBack: { width: 27, height: 38, borderRadius: 6 },
  fullCardBack: { width: 68, height: 102, borderRadius: 11, padding: 4 },
  compactFullCardBack: { width: 54, height: 78, borderRadius: 9, padding: 3 },
  backFrame: { flex: 1, borderRadius: 5, borderWidth: 1, borderColor: "#9E1F2E", padding: 1.5, backgroundColor: "#F5DDA0" },
  backInner: { flex: 1, overflow: "hidden", borderRadius: 3, borderWidth: 1, borderColor: "#FDEEC5", alignItems: "center", justifyContent: "center", backgroundColor: "#A61E2D" },
  backPattern: { ...StyleSheet.absoluteFillObject },
  patternDiamond: { position: "absolute", width: 5, height: 5, backgroundColor: "#F8D987", opacity: 0.58, transform: [{ rotate: "45deg" }] },
  patternDiamondTop: { top: 3, left: "42%" },
  patternDiamondUpperLeft: { top: "31%", left: 3 },
  patternDiamondUpperRight: { top: "31%", right: 3 },
  patternDiamondLowerLeft: { bottom: "31%", left: 3 },
  patternDiamondLowerRight: { bottom: "31%", right: 3 },
  patternDiamondBottom: { bottom: 3, left: "42%" },
  weaveLine: { position: "absolute", width: "150%", height: 1, opacity: 0.6 },
  weaveLineOne: { top: "21%", left: "-26%", transform: [{ rotate: "35deg" }] },
  weaveLineTwo: { top: "43%", left: "-26%", transform: [{ rotate: "-35deg" }] },
  weaveLineThree: { bottom: "21%", left: "-26%", transform: [{ rotate: "35deg" }] },
  weaveLineFour: { bottom: "43%", left: "-26%", transform: [{ rotate: "-35deg" }] },
  rosette: { position: "absolute", width: 7, height: 7, borderRadius: 3.5, borderWidth: 1.25, opacity: 0.72 },
  rosetteTopLeft: { top: "20%", left: "18%" },
  rosetteTopRight: { top: "20%", right: "18%" },
  rosetteBottomLeft: { bottom: "20%", left: "18%" },
  rosetteBottomRight: { bottom: "20%", right: "18%" },
  rosetteCenter: { top: "43%", left: "39%" },
  backMedallionScrim: { position: "absolute", width: 21, height: 21, borderRadius: 10.5, backgroundColor: "rgba(9, 13, 11, 0.56)", borderWidth: 0.75, borderColor: "rgba(218, 178, 86, 0.58)" },
  horizontalMedallionScrim: { width: 17, height: 17, borderRadius: 8.5 },
  backMedallion: { width: 17, height: 17, borderRadius: 9, padding: 1.5, borderWidth: 1, borderColor: "#FBE7AF", backgroundColor: "#8C1727", alignItems: "center", justifyContent: "center" },
  backMedallionArtContrast: { borderColor: APP_COLORS.goldPale, shadowColor: "#000", shadowOpacity: 0.65, shadowRadius: 2.5, elevation: 3 },
  backMedallionInner: { width: "100%", height: "100%", borderRadius: 8, borderWidth: 1, borderColor: "#F2C765", alignItems: "center", justifyContent: "center", backgroundColor: "#B82738" },
  backMark: { color: "#FFF4CE", fontWeight: "900", fontSize: 11, lineHeight: 13 },
  compactBackMark: { fontSize: 9, lineHeight: 11 },
  royalFrame: { backgroundColor: "#F5DDA0", borderColor: "#9E1F2E" },
  royalInner: { backgroundColor: "#A61E2D", borderColor: "#FDEEC5" },
  royalPattern: { backgroundColor: "#F8D987" },
  royalMedallion: { backgroundColor: "#8C1727", borderColor: "#FBE7AF" },
  royalMedallionInner: { backgroundColor: "#B82738", borderColor: "#F2C765" },
  royalMark: { color: "#FFF4CE" },
  navyFrame: { backgroundColor: "#DDE7F0", borderColor: "#1B3857" },
  navyInner: { backgroundColor: "#173653", borderColor: "#F1F6FA" },
  navyPattern: { backgroundColor: "#9FC5DD", borderColor: "#9FC5DD" },
  navyMedallion: { backgroundColor: "#102B46", borderColor: "#D9EBF6" },
  navyMedallionInner: { backgroundColor: "#245177", borderColor: "#9FC5DD" },
  navyMark: { color: "#EFF8FF" },
  horizontalBack: { width: 40, height: 26, borderRadius: 5, padding: 1.5 },
  horizontalMedallion: { width: 14, height: 14, borderRadius: 7 },
  deckStackRoot: { width: 44, height: 34, alignItems: "center", justifyContent: "flex-start", marginTop: 4 },
  deckEdgeLayer: { position: "absolute", height: 1.8, backgroundColor: "#EDE8DB", borderRadius: 1, borderWidth: 0.5, borderColor: "#C2B79E" },
  deckCountBadge: { position: "absolute", bottom: -5, backgroundColor: "rgba(10, 38, 29, 0.92)", borderRadius: 7, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1, borderColor: APP_COLORS.gold, zIndex: 10 },
  deckCountText: { color: APP_COLORS.cream, fontSize: 9, fontWeight: "900", lineHeight: 11 },
  sideFanHost: { position: "absolute", top: 0, alignSelf: "center", width: 66, height: 66, alignItems: "center", justifyContent: "center", zIndex: 5 },
  sideFanCard: { position: "absolute", shadowColor: "#3B3028", shadowOpacity: 0.14, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  topRadialFanHost: { width: 66, height: 66, alignItems: "center", justifyContent: "center" },
  topRadialFanCard: { position: "absolute", shadowColor: "#3B3028", shadowOpacity: 0.14, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
  topFanContainer: { alignItems: "center", justifyContent: "center", marginTop: 4 },
  topFanRow: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  topFanCard: { shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 3, elevation: 2 },
  topFanBadge: { marginTop: 3, backgroundColor: "rgba(10, 38, 29, 0.92)", borderRadius: 7, paddingHorizontal: 6, paddingVertical: 1, borderWidth: 1, borderColor: APP_COLORS.gold },
  emeraldFrame: { backgroundColor: "#0A2D21", borderColor: APP_COLORS.goldDeep },
  emeraldInner: { backgroundColor: "#0D3C2D", borderColor: "#F3DB92" },
  emeraldPattern: { backgroundColor: APP_COLORS.goldDeep },
  emeraldMedallion: { backgroundColor: "#0A281E", borderColor: APP_COLORS.goldPale },
  emeraldMedallionInner: { backgroundColor: "#124B38", borderColor: APP_COLORS.goldDeep },
  emeraldMark: { color: APP_COLORS.cream },
  walnutFrame: { backgroundColor: "#8A5A33", borderColor: "#D9B28C" },
  walnutInner: { backgroundColor: "#6B4226", borderColor: "#F0D8B4" },
  walnutPattern: { backgroundColor: "#9A6A41" },
  walnutMedallion: { backgroundColor: "#59371E", borderColor: "#E7C896" },
  walnutMedallionInner: { backgroundColor: "#7C5330", borderColor: "#D9B28C" },
  walnutMark: { color: "#F7E8CD" },
  majestyFrame: { backgroundColor: "#C9A84C", borderColor: "#C9A84C" },
  majestyInner: { backgroundColor: "#17171A", borderColor: "#E4CD8F" },
  majestyPattern: { backgroundColor: "#3A3527" },
  majestyMedallion: { backgroundColor: "#0F0F12", borderColor: "#E4CD8F" },
  majestyMedallionInner: { backgroundColor: "#26252C", borderColor: "#C9A84C" },
  majestyMark: { color: "#E4CD8F" },
  arabesqueFrame: { backgroundColor: "#D9B65E", borderColor: "#0F4C4A" },
  arabesqueInner: { backgroundColor: "#0F5E5A", borderColor: "#F2DFA6" },
  arabesquePattern: { backgroundColor: "#D9B65E" },
  arabesqueMedallion: { backgroundColor: "#0A403D", borderColor: "#F2DFA6" },
  arabesqueMedallionInner: { backgroundColor: "#13706B", borderColor: "#D9B65E" },
  arabesqueMark: { color: "#F7E9C0" },
  saduFrame: { backgroundColor: "#F1E3C8", borderColor: "#1C1412" },
  saduInner: { backgroundColor: "#8E1B1B", borderColor: "#F1E3C8" },
  saduPattern: { backgroundColor: "#1C1412" },
  saduMedallion: { backgroundColor: "#1C1412", borderColor: "#F1E3C8" },
  saduMedallionInner: { backgroundColor: "#6F1414", borderColor: "#E9C46A" },
  saduMark: { color: "#F1E3C8" },
  palaceFrame: { backgroundColor: "#E9C46A", borderColor: "#3B1D4F" },
  palaceInner: { backgroundColor: "#4A2463", borderColor: "#F6E3A1" },
  palacePattern: { backgroundColor: "#E9C46A" },
  palaceMedallion: { backgroundColor: "#2E1440", borderColor: "#F6E3A1" },
  palaceMedallionInner: { backgroundColor: "#5E2F7D", borderColor: "#E9C46A" },
  palaceMark: { color: "#FFF1C7" },
  ishraqaFrame: { backgroundColor: "#F7F1E4", borderWidth: 0, padding: 0, borderRadius: 4 },
  ishraqaInner: { backgroundColor: "#B94A35", borderWidth: 0, borderRadius: 4 },
  ishraqaPattern: { backgroundColor: "#F7F1E4" },
  ishraqaMedallion: { backgroundColor: "#176B57", borderColor: "#F7F1E4" },
  ishraqaMedallionInner: { backgroundColor: "#124B3F", borderColor: "#D6A33A" },
  ishraqaMark: { color: "#FFFCF5" },
});

const CARD_BACK_THEMES = {
  royal: { frame: styles.royalFrame, inner: styles.royalInner, pattern: styles.royalPattern, medallion: styles.royalMedallion, medallionInner: styles.royalMedallionInner, mark: styles.royalMark },
  navy: { frame: styles.navyFrame, inner: styles.navyInner, pattern: styles.navyPattern, medallion: styles.navyMedallion, medallionInner: styles.navyMedallionInner, mark: styles.navyMark },
  emerald: { frame: styles.emeraldFrame, inner: styles.emeraldInner, pattern: styles.emeraldPattern, medallion: styles.emeraldMedallion, medallionInner: styles.emeraldMedallionInner, mark: styles.emeraldMark },
  walnut: { frame: styles.walnutFrame, inner: styles.walnutInner, pattern: styles.walnutPattern, medallion: styles.walnutMedallion, medallionInner: styles.walnutMedallionInner, mark: styles.walnutMark },
  majesty: { frame: styles.majestyFrame, inner: styles.majestyInner, pattern: styles.majestyPattern, medallion: styles.majestyMedallion, medallionInner: styles.majestyMedallionInner, mark: styles.majestyMark },
  arabesque: { frame: styles.arabesqueFrame, inner: styles.arabesqueInner, pattern: styles.arabesquePattern, medallion: styles.arabesqueMedallion, medallionInner: styles.arabesqueMedallionInner, mark: styles.arabesqueMark },
  sadu: { frame: styles.saduFrame, inner: styles.saduInner, pattern: styles.saduPattern, medallion: styles.saduMedallion, medallionInner: styles.saduMedallionInner, mark: styles.saduMark },
  palace: { frame: styles.palaceFrame, inner: styles.palaceInner, pattern: styles.palacePattern, medallion: styles.palaceMedallion, medallionInner: styles.palaceMedallionInner, mark: styles.palaceMark },
  ishraqa: { frame: styles.ishraqaFrame, inner: styles.ishraqaInner, pattern: styles.ishraqaPattern, medallion: styles.ishraqaMedallion, medallionInner: styles.ishraqaMedallionInner, mark: styles.ishraqaMark },
} as const;
