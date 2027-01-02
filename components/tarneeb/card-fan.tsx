import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, runOnJS, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

import { PlayingCard } from "./card";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { cardLabel } from "@/lib/tarneeb/engine";
import { resolveTapAction } from "@/lib/tarneeb/tap-select";
import { getBalancedFanCardPosition, getCardDragDropThreshold, getFanEdgeHitSlop, getResponsiveFanMetrics } from "@/lib/tarneeb/card-fan-layout";
import { useEffectiveViewportWidth } from "@/lib/tarneeb/viewport-width";
import type { AnimationSpeed, Card, CardBackPattern, CardFanCurve, Suit } from "@/lib/tarneeb/types";
import type { CardFacePalette, CardFaceStyle, CardSymbolSize } from "@/lib/tarneeb/themes";

/**
 * يمنع متصفح الجوال (Chrome Android) من خطف سحب الورقة للتمرير/التحديث:
 * لأن GestureHandlerWebDelegate يحفظ `view.style.touchAction` الابتدائي
 * كـ `defaultViewStyles.touchAction` ويعيده عند تعطيل `disabledTap` لحظة
 * تحوّل الدور للاعب، تثبيت `touchAction: "none"` على العنصر نفسه يضمن بقاءها
 * `"none"` في كل الأدوار دون استثناء.
 */
const WEB_CARD_GESTURE_STYLE: ViewStyle | undefined =
  Platform.OS === "web"
    ? ({ touchAction: "none", userSelect: "none" } as unknown as ViewStyle)
    : undefined;

interface CurvedCardHandProps {
  cards: Card[];
  accessibilityLabel: string;
  disabledCardIds?: string[];
  entranceStep?: number;
  curveStrength?: CardFanCurve;
  cardBackPattern?: CardBackPattern;
  cardFace?: CardFacePalette;
  cardFaceStyle?: CardFaceStyle;
  pipSize?: CardSymbolSize;
  emblemSize?: CardSymbolSize;
  animationSpeed?: AnimationSpeed;
  dealFlip?: boolean;
  compactLayout?: boolean;
  /**
   * وضع العرض فقط (المزايدة/الطرنيب): نفس الورق ونفس حركة الدخول،
   * لكن بلا كاشفات إيماءات ولا قيم Reanimated لكل ورقة.
   * شاشة اللعب تبقيه true.
   */
  interactive?: boolean;
  dragEnabled?: boolean;
  dragProgress?: SharedValue<number>;
  trumpSuit?: Suit | null;
  onSelectedCardChange?: (card: Card | null) => void;
  onCardDragStateChange?: (dragging: boolean) => void;
  onCardPress?: (cardId: string) => void;
  /**
   * نقرة على ورقة معطلة (غير قانونية أو خارج الدور): كانت الإيماءة
   * معطلة تماماً فيُبتلع النقر بصمت فيظن اللاعب أن اللعبة تجمدت.
   * يُستدعى بدل لعب الورقة — الأب يعرض سبب الرفض.
   */
  onIllegalCardPress?: (cardId: string) => void;
  /** عند وجود ورقة قانونية وحيدة مع تفعيل الإعداد، تُرمى بلمسة واحدة مباشرة. */
  singleTapForcedCard?: boolean;
}

/** مرجع ثابت مشترك كي لا يكسر المصفوفة الافتراضية مقارنة memo. */
const NO_DISABLED_CARDS: string[] = [];

/** A shared, balanced card fan used anywhere the player reviews their hand. */
export const CurvedCardHand = memo(function CurvedCardHand({
  cards,
  accessibilityLabel,
  disabledCardIds = NO_DISABLED_CARDS,
  entranceStep = 22,
  curveStrength = "balanced",
  cardBackPattern = "royal",
  cardFace,
  cardFaceStyle = "auto",
  pipSize = "medium",
  emblemSize = "medium",
  animationSpeed = "متوازنة",
  dealFlip = true,
  compactLayout = false,
  interactive = true,
  dragEnabled = false,
  dragProgress,
  trumpSuit = null,
  onSelectedCardChange,
  onCardDragStateChange,
  onCardPress,
  onIllegalCardPress,
  singleTapForcedCard = false,
}: CurvedCardHandProps) {
  const { width } = useEffectiveViewportWidth();
  const appTheme = useAppTheme();
  const showLightBackdrop = appTheme.style.scheme === "light" && cards.length > 0;
  const rawBackdropId = useId();
  const backdropGradId = `handShadow${rawBackdropId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const metrics = getResponsiveFanMetrics(width, compactLayout);
  const motionFactor = animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;
  // المواضع محسوبة مرة واحدة لكل عدد أوراق/عرض: مراجع مستقرة تحافظ على memo.
  const layout = useMemo(
    () => Array.from({ length: cards.length }, (_, index) => ({
      position: getBalancedFanCardPosition(
        index,
        cards.length,
        metrics.fanWidth,
        metrics.cardFootprint,
        metrics.compact,
        curveStrength,
      ),
      hitSlop: getFanEdgeHitSlop(index, cards.length, metrics.compact),
    })),
    [cards.length, metrics.fanWidth, metrics.cardFootprint, metrics.compact, curveStrength],
  );

  // الإبراز قبل الرمي: الضغطة الأولى ترفع الورقة، والثانية على نفسها ترميها.
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const selectedCardIdRef = useRef<string | null>(selectedCardId);
  selectedCardIdRef.current = selectedCardId;
  const disabledCardSet = useMemo(() => new Set(disabledCardIds), [disabledCardIds]);
  // مسح الإبراز عند تغيّر اليد أو انتهاء الدور (الطول يكفي: اللعب ينقصه دائمًا).
  useEffect(() => {
    setSelectedCardId(null);
  }, [cards.length, dragEnabled]);
  useEffect(() => {
    onSelectedCardChange?.(cards.find((c) => c.id === selectedCardId) ?? null);
  }, [cards, onSelectedCardChange, selectedCardId]);
  const handleConfirmedPlay = useCallback((cardId: string) => {
    setSelectedCardId(null);
    onSelectedCardChange?.(null);
    onCardPress?.(cardId);
  }, [onCardPress, onSelectedCardChange]);
  const handleTapCard = useCallback((cardId: string) => {
    if (resolveTapAction(selectedCardIdRef.current, cardId, { singleLegalPlay: singleTapForcedCard }) === "play") handleConfirmedPlay(cardId);
    else setSelectedCardId(cardId);
  }, [singleTapForcedCard, handleConfirmedPlay]);

  const backdropShadowNode = showLightBackdrop ? (
    <View
      pointerEvents="none"
      style={[
        styles.handBackdropShadow,
        {
          width: metrics.fanWidth + 24,
          height: Math.round(metrics.fanHeight * 0.96),
        },
      ]}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        <Defs>
          <RadialGradient id={backdropGradId} cx="50%" cy="56%" rx="50%" ry="46%">
            <Stop offset="0%" stopColor="#241911" stopOpacity={0.38} />
            <Stop offset="48%" stopColor="#241911" stopOpacity={0.22} />
            <Stop offset="78%" stopColor="#241911" stopOpacity={0.07} />
            <Stop offset="100%" stopColor="#241911" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50" cy="22" rx="49" ry="18" fill={`url(#${backdropGradId})`} />
      </Svg>
    </View>
  ) : null;

  if (!interactive) {
    return (
      <View
        accessibilityLabel={accessibilityLabel}
        style={[styles.fan, { width: metrics.fanWidth, height: metrics.fanHeight }]}
      >
        {backdropShadowNode}
        {cards.map((card, index) => (
          <View
            key={card.id}
            accessible
            accessibilityLabel={`${cardLabel(card)}${trumpSuit && card.suit === trumpSuit ? "، طرنيب" : ""}`}
            style={[
              styles.cardSlot,
              {
                left: layout[index].position.left,
                bottom: layout[index].position.bottom,
                zIndex: layout[index].position.zIndex,
                transform: [{ rotate: `${layout[index].position.rotation}deg` }],
              },
            ]}
          >
            <PlayingCard
              card={card}
              compact={metrics.compact}
              entranceDelay={index * entranceStep * motionFactor}
              cardBackPattern={cardBackPattern}
              cardFace={cardFace}
              cardFaceStyle={cardFaceStyle}
              pipSize={pipSize}
              emblemSize={emblemSize}
              animationSpeed={animationSpeed}
              dealFlip={dealFlip}
              disabled={disabledCardSet.has(card.id)}
              isTrump={Boolean(trumpSuit && card.suit === trumpSuit)}
              edgeFeedback={metrics.compact && (index === 0 || index === cards.length - 1)}
            />
          </View>
        ))}
      </View>
    );
  }

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[styles.fan, { width: metrics.fanWidth, height: metrics.fanHeight }]}
    >
      {backdropShadowNode}
      {cards.map((card, index) => {
        const disabled = disabledCardSet.has(card.id);
        return <FanCardSlot key={card.id} card={card} compact={metrics.compact} disabled={disabled} isTrump={Boolean(trumpSuit && card.suit === trumpSuit)} dragEnabled={dragEnabled} dragProgress={dragProgress} entranceDelay={index * entranceStep * motionFactor} cardBackPattern={cardBackPattern} cardFace={cardFace} cardFaceStyle={cardFaceStyle} pipSize={pipSize} emblemSize={emblemSize} animationSpeed={animationSpeed} dealFlip={dealFlip} edgeFeedback={metrics.compact && (index === 0 || index === cards.length - 1)} hitSlop={layout[index].hitSlop} position={layout[index].position} onDragStateChange={onCardDragStateChange} selected={card.id === selectedCardId} onTapCard={onCardPress ? handleTapCard : undefined} onPlay={onCardPress ? handleConfirmedPlay : undefined} onDisabledTap={onIllegalCardPress} />;
      })}
    </View>
  );
});

const FanCardSlot = memo(function FanCardSlot({ card, compact, disabled, selected, isTrump, dragEnabled, dragProgress, entranceDelay, cardBackPattern, cardFace, cardFaceStyle = "auto", pipSize, emblemSize, animationSpeed, dealFlip, edgeFeedback, hitSlop, position, onDragStateChange, onTapCard, onPlay, onDisabledTap }: {
  card: Card;
  compact: boolean;
  disabled: boolean;
  selected: boolean;
  isTrump: boolean;
  dragEnabled: boolean;
  dragProgress?: SharedValue<number>;
  entranceDelay: number;
  cardBackPattern: CardBackPattern;
  cardFace?: CardFacePalette;
  cardFaceStyle?: CardFaceStyle;
  pipSize: CardSymbolSize;
  emblemSize: CardSymbolSize;
  animationSpeed: AnimationSpeed;
  dealFlip: boolean;
  edgeFeedback: boolean;
  hitSlop: ReturnType<typeof getFanEdgeHitSlop>;
  position: ReturnType<typeof getBalancedFanCardPosition>;
  onDragStateChange?: (dragging: boolean) => void;
  onTapCard?: (cardId: string) => void;
  onPlay?: (cardId: string) => void;
  /** نقرة على ورقة معطلة — للتغذية الراجعة فقط، لا للعب. */
  onDisabledTap?: (cardId: string) => void;
}) {
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const dragLift = useSharedValue(0);
  const playedInGesture = useSharedValue(false);
  const [pressTick, setPressTick] = useState(0);
  const dropThreshold = getCardDragDropThreshold(compact);
  const motion = animationSpeed === "هادئة" ? 1.28 : animationSpeed === "سريعة" ? 0.72 : 1;

  const cardIdRef = useRef(card.id);
  cardIdRef.current = card.id;
  const onPlayRef = useRef(onPlay);
  onPlayRef.current = onPlay;
  const onTapCardRef = useRef(onTapCard);
  onTapCardRef.current = onTapCard;
  const onDisabledTapRef = useRef(onDisabledTap);
  onDisabledTapRef.current = onDisabledTap;
  const onDragStateChangeRef = useRef(onDragStateChange);
  onDragStateChangeRef.current = onDragStateChange;

  const hasPlay = Boolean(onPlay);
  const hasTap = Boolean(onTapCard ?? onPlay);
  const hasDragStateChange = Boolean(onDragStateChange);

  // اللعب فوري بلا مؤثر مغادرة: الورقة تختفي من اليد وتظهر على الطاولة مباشرة.
  const playCard = useCallback(() => {
    onPlayRef.current?.(cardIdRef.current);
  }, []);
  // النقر لا يرمي مباشرة: يُبرز أو يرمي حسب الإبراز الحالي (يقررها الأب).
  const handleTap = useCallback(() => {
    if (onTapCardRef.current) onTapCardRef.current(cardIdRef.current);
    else playCard();
  }, [playCard]);
  const notifyDragState = useCallback((dragging: boolean) => {
    onDragStateChangeRef.current?.(dragging);
  }, []);
  const bumpPressSignal = useCallback(() => {
    setPressTick((tick) => tick + 1);
  }, []);
  const handleDisabledTap = useCallback(() => {
    if (edgeFeedback) bumpPressSignal();
    onDisabledTapRef.current?.(cardIdRef.current);
  }, [bumpPressSignal, edgeFeedback]);

  const dragStyle = useAnimatedStyle(() => ({
    opacity: 1,
    transform: [
      { translateX: dragX.value },
      { translateY: dragY.value },
      { scale: 1 + dragLift.value * 0.06 },
      { rotate: `${position.rotation}deg` },
    ],
    zIndex: dragLift.value > 0.01 ? 9999 : (disabled ? position.zIndex : position.zIndex + 100),
    elevation: dragLift.value > 0.01 ? 60 : (disabled ? 2 : 8),
  }));

  const composedGesture = useMemo(() => {
    const drag = Gesture.Pan()
      .enabled(hasPlay && dragEnabled && !disabled)
      .minDistance(6)
      .hitSlop(hitSlop)
      .onStart(() => {
        playedInGesture.value = false;
        dragLift.value = withTiming(1, { duration: 90 * motion, easing: Easing.out(Easing.cubic) });
        if (dragProgress) dragProgress.value = withTiming(1, { duration: 75, easing: Easing.out(Easing.cubic) });
        if (hasDragStateChange) runOnJS(notifyDragState)(true);
      })
      .onUpdate((event) => {
        dragX.value = event.translationX;
        dragY.value = Math.min(event.translationY, 16);
      })
      .onEnd((event, success) => {
        // onEnd runs as a native Reanimated Worklet. Keep the drop comparison
        // self-contained here: importing and invoking a plain JS helper causes
        // "Object is not a function" on Android when the gesture completes.
        // (مرآة نقية: isDeliberateShortUpwardDrag في card-fan-layout.ts)
        const isUpwardFlick = event.translationY <= -4 && event.velocityY <= -350;
        const isShortUpwardDrag = event.translationY <= -6 && event.velocityY <= -150;
        const reachesTable = success && (event.translationY <= -dropThreshold || isUpwardFlick || isShortUpwardDrag);
        if (reachesTable) {
          playedInGesture.value = true;
          // عند إفلات البطاقة في الطاولة، تستمر بحركتها الطبيعية للأمام من مكان إفلاتها دون أي ارتداد للوراء
          const forwardGlide = Math.min(24, Math.abs(event.translationY) * 0.1);
          dragX.value = withTiming(event.translationX * 0.85, { duration: 90 * motion, easing: Easing.out(Easing.cubic) });
          dragY.value = withTiming(event.translationY - forwardGlide, { duration: 90 * motion, easing: Easing.out(Easing.cubic) });
          dragLift.value = withTiming(0, { duration: 90 * motion, easing: Easing.out(Easing.cubic) });
          runOnJS(playCard)();
        } else {
          // سحب علوي قصير لا يبلغ الإفلات ليس صمتاً: يُعامل كنقرة (تحديد،
          // أو رمي إن كانت الورقة مبرزة أصلاً) — المنطقة الميتة بين
          // minDistance(6) وعتبة الإفلات كانت تبتلع الإيماءة كلها.
          // السحب للأسفل/الجانبي بلا إفلات يرتد بصمت كالسابق.
          if (success && event.translationY < 0) runOnJS(handleTap)();
          dragX.value = withTiming(0, { duration: 90, easing: Easing.out(Easing.cubic) });
          dragY.value = withTiming(0, { duration: 90, easing: Easing.out(Easing.cubic) });
          dragLift.value = withTiming(0, { duration: 70, easing: Easing.out(Easing.cubic) });
        }
        if (dragProgress) dragProgress.value = withTiming(0, { duration: 110, easing: Easing.out(Easing.cubic) });
        if (hasDragStateChange) runOnJS(notifyDragState)(false);
      })
      .onFinalize(() => {
        if (!playedInGesture.value) {
          dragX.value = withTiming(0, { duration: 90, easing: Easing.out(Easing.cubic) });
          dragY.value = withTiming(0, { duration: 90, easing: Easing.out(Easing.cubic) });
          dragLift.value = withTiming(0, { duration: 70, easing: Easing.out(Easing.cubic) });
        }
        if (dragProgress) dragProgress.value = withTiming(0, { duration: 110, easing: Easing.out(Easing.cubic) });
        if (hasDragStateChange) runOnJS(notifyDragState)(false);
      });
    // يُدار النقر والسحب عبر GestureDetector واحد. لا نمرر onPress إلى
    // PlayingCard كي لا تختلط Pressable الداخلية مع RNGH على Android الحقيقي.
    const tap = Gesture.Tap()
      .enabled(hasTap && !disabled)
      .maxDuration(400)
      .maxDistance(12)
      .hitSlop(hitSlop)
      .onEnd((_event, success) => {
        if (success) {
          if (edgeFeedback) runOnJS(bumpPressSignal)();
          runOnJS(handleTap)();
        }
      });
    // نقرة الورقة المعطلة: الإيماءة العادية معطلة عند disabled فيُبتلع
    // النقر بصمت — هذه الإيماءة البديلة تُبقي إشارة الضغط البصرية
    // (pressSignal) وتُبلّغ الأب ليعرض سبب الرفض. الحصريتان متعاكستان
    // (إحداهما مفعّلة فقط) فيتعايشان في نفس السباق بأمان.
    const disabledTap = Gesture.Tap()
      .enabled(disabled && Boolean(onDisabledTap))
      .maxDuration(400)
      .maxDistance(12)
      .hitSlop(hitSlop)
      .onEnd((_event, success) => {
        if (success) runOnJS(handleDisabledTap)();
      });
    // سحب الورقة المعطلة: إيماءة السحب العادية معطلة عند disabled،
    // والنقرة البديلة تشترط maxDistance(12) — فسحب ورقة غير قانونية
    // كان يُبتلع بصمت بلا أي تلميح. هذه الإيماءة البديلة تُبلّغ الأب
    // ليعرض سبب الرفض نفسه عند نهاية أي سحب على ورقة معطلة.
    const disabledDrag = Gesture.Pan()
      .enabled(disabled && Boolean(onDisabledTap))
      .minDistance(6)
      .hitSlop(hitSlop)
      .onEnd((_event, success) => {
        if (success) runOnJS(handleDisabledTap)();
      });
    return Gesture.Race(drag, tap, disabledTap, disabledDrag);
  }, [
    bumpPressSignal,
    disabled,
    dragEnabled,
    dragLift,
    dragProgress,
    dragX,
    dragY,
    dropThreshold,
    edgeFeedback,
    handleDisabledTap,
    handleTap,
    hasDragStateChange,
    hasPlay,
    hasTap,
    hitSlop,
    motion,
    notifyDragState,
    onDisabledTap,
    playCard,
    playedInGesture,
  ]);

  const activateCard = useCallback(() => {
    if (disabled) {
      handleDisabledTap();
      return;
    }
    handleTap();
  }, [disabled, handleDisabledTap, handleTap]);

  const cardA11yLabel = `${cardLabel(card)}${isTrump ? "، طرنيب" : ""}${selected ? "، محددة" : ""}${disabled ? "، غير متاحة للعب" : ""}`;
  const cardA11yHint = disabled
    ? "اضغط لمعرفة سبب عدم إمكانية لعب هذه الورقة"
    : selected
      ? "اضغط مجددًا لرمي الورقة على الطاولة"
      : "اضغط لتحديد الورقة أو اسحبها للأعلى لرميها";

  const webKeyboardProps = Platform.OS === "web"
    ? ({
        tabIndex: 0,
        onKeyDown: (event: { key?: string; preventDefault?: () => void }) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault?.();
            activateCard();
          }
        },
      } as unknown as Record<string, unknown>)
    : undefined;

  return (
    <Animated.View
      accessible
      accessibilityRole="button"
      accessibilityLabel={cardA11yLabel}
      accessibilityHint={cardA11yHint}
      accessibilityState={{ disabled, selected }}
      accessibilityActions={[{ name: "activate", label: selected ? "رمي الورقة" : disabled ? "معرفة سبب التعطيل" : "تحديد الورقة" }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "activate") activateCard();
      }}
      {...webKeyboardProps}
      style={[styles.cardSlot, { left: position.left, bottom: position.bottom, zIndex: disabled ? position.zIndex : position.zIndex + 100 }, dragStyle]}
    >
      <GestureDetector gesture={composedGesture}>
        <View collapsable={false} style={WEB_CARD_GESTURE_STYLE}>
          <PlayingCard card={card} compact={compact} entranceDelay={entranceDelay} cardBackPattern={cardBackPattern} cardFace={cardFace} cardFaceStyle={cardFaceStyle} pipSize={pipSize} emblemSize={emblemSize} animationSpeed={animationSpeed} dealFlip={dealFlip} disabled={disabled} edgeFeedback={edgeFeedback} pressSignal={pressTick} selected={selected} isTrump={isTrump} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  fan: { position: "relative", alignSelf: "center", overflow: "visible" },
  handBackdropShadow: { position: "absolute", left: -12, bottom: -6, zIndex: 0 },
  cardSlot: { position: "absolute", overflow: "visible" },
});
