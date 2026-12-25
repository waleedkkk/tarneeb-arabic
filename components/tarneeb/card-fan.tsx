import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, runOnJS, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { PlayingCard } from "./card";
import { resolveTapAction } from "@/lib/tarneeb/tap-select";
import { getBalancedFanCardPosition, getCardDragDropThreshold, getFanEdgeHitSlop, getResponsiveFanMetrics } from "@/lib/tarneeb/card-fan-layout";
import { useEffectiveViewportWidth } from "@/lib/tarneeb/viewport-width";
import type { AnimationSpeed, Card, CardBackPattern, CardFanCurve, Suit } from "@/lib/tarneeb/types";
import type { CardFacePalette, CardSymbolSize } from "@/lib/tarneeb/themes";

interface CurvedCardHandProps {
  cards: Card[];
  accessibilityLabel: string;
  disabledCardIds?: string[];
  entranceStep?: number;
  curveStrength?: CardFanCurve;
  cardBackPattern?: CardBackPattern;
  cardFace?: CardFacePalette;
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
  /** أوراق قانونية في دور اللاعب: تُظلَّل بإطار ذهبي حتى تُقرأ كقابلة للعب. */
  highlightedCardIds?: string[];
  onSelectedCardChange?: (card: Card | null) => void;
  onCardDragStateChange?: (dragging: boolean) => void;
  onCardPress?: (cardId: string) => void;
  /**
   * نقرة على ورقة معطلة (غير قانونية أو خارج الدور): كانت الإيماءة
   * معطلة تماماً فيُبتلع النقر بصمت فيظن اللاعب أن اللعبة تجمدت.
   * يُستدعى بدل لعب الورقة — الأب يعرض سبب الرفض.
   */
  onIllegalCardPress?: (cardId: string) => void;
}

/** مرجع ثابت مشترك كي لا يكسر المصفوفة الافتراضية مقارنة memo. */
const NO_DISABLED_CARDS: string[] = [];
const NO_HIGHLIGHTED_CARDS: string[] = [];

/** A shared, balanced card fan used anywhere the player reviews their hand. */
export const CurvedCardHand = memo(function CurvedCardHand({
  cards,
  accessibilityLabel,
  disabledCardIds = NO_DISABLED_CARDS,
  entranceStep = 22,
  curveStrength = "balanced",
  cardBackPattern = "royal",
  cardFace,
  pipSize = "medium",
  emblemSize = "medium",
  animationSpeed = "متوازنة",
  dealFlip = true,
  compactLayout = false,
  interactive = true,
  dragEnabled = false,
  dragProgress,
  trumpSuit = null,
  highlightedCardIds = NO_HIGHLIGHTED_CARDS,
  onSelectedCardChange,
  onCardDragStateChange,
  onCardPress,
  onIllegalCardPress,
}: CurvedCardHandProps) {
  const { width } = useEffectiveViewportWidth();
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
    if (resolveTapAction(selectedCardId, cardId) === "play") handleConfirmedPlay(cardId);
    else setSelectedCardId(cardId);
  }, [selectedCardId, handleConfirmedPlay]);

  if (!interactive) {
    return (
      <View
        accessibilityLabel={accessibilityLabel}
        style={[styles.fan, { width: metrics.fanWidth, height: metrics.fanHeight }]}
      >
        {cards.map((card, index) => (
          <View
            key={card.id}
            style={[styles.cardSlot, { left: layout[index].position.left, bottom: layout[index].position.bottom, zIndex: layout[index].position.zIndex }]}
          >
            <PlayingCard
              card={card}
              compact={metrics.compact}
              entranceDelay={index * entranceStep * motionFactor}
              cardBackPattern={cardBackPattern}
              cardFace={cardFace}
              pipSize={pipSize}
              emblemSize={emblemSize}
              animationSpeed={animationSpeed}
              dealFlip={dealFlip}
              disabled={disabledCardIds.includes(card.id)}
              highlighted={highlightedCardIds.includes(card.id)}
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
      {cards.map((card, index) => {
        const disabled = disabledCardIds.includes(card.id);
        return <FanCardSlot key={card.id} card={card} compact={metrics.compact} disabled={disabled} highlighted={highlightedCardIds.includes(card.id)} isTrump={Boolean(trumpSuit && card.suit === trumpSuit)} dragEnabled={dragEnabled} dragProgress={dragProgress} entranceDelay={index * entranceStep * motionFactor} cardBackPattern={cardBackPattern} cardFace={cardFace} pipSize={pipSize} emblemSize={emblemSize} animationSpeed={animationSpeed} dealFlip={dealFlip} edgeFeedback={metrics.compact && (index === 0 || index === cards.length - 1)} hitSlop={layout[index].hitSlop} position={layout[index].position} onDragStateChange={onCardDragStateChange} selected={card.id === selectedCardId} onTapCard={onCardPress ? handleTapCard : undefined} onPlay={onCardPress ? () => handleConfirmedPlay(card.id) : undefined} onDisabledTap={onIllegalCardPress ? () => onIllegalCardPress(card.id) : undefined} />;
      })}
    </View>
  );
});

const FanCardSlot = memo(function FanCardSlot({ card, compact, disabled, highlighted = false, selected, isTrump, dragEnabled, dragProgress, entranceDelay, cardBackPattern, cardFace, pipSize, emblemSize, animationSpeed, dealFlip, edgeFeedback, hitSlop, position, onDragStateChange, onTapCard, onPlay, onDisabledTap }: {
  card: Card;
  compact: boolean;
  disabled: boolean;
  highlighted?: boolean;
  selected: boolean;
  isTrump: boolean;
  dragEnabled: boolean;
  dragProgress?: SharedValue<number>;
  entranceDelay: number;
  cardBackPattern: CardBackPattern;
  cardFace?: CardFacePalette;
  pipSize: CardSymbolSize;
  emblemSize: CardSymbolSize;
  animationSpeed: AnimationSpeed;
  dealFlip: boolean;
  edgeFeedback: boolean;
  hitSlop: ReturnType<typeof getFanEdgeHitSlop>;
  position: ReturnType<typeof getBalancedFanCardPosition>;
  onDragStateChange?: (dragging: boolean) => void;
  onTapCard?: (cardId: string) => void;
  onPlay?: () => void;
  /** نقرة على ورقة معطلة — للتغذية الراجعة فقط، لا للعب. */
  onDisabledTap?: () => void;
}) {
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const dragLift = useSharedValue(0);
  const [pressTick, setPressTick] = useState(0);
  const dropThreshold = getCardDragDropThreshold(compact);
  const motion = animationSpeed === "هادئة" ? 1.28 : animationSpeed === "سريعة" ? 0.72 : 1;

  // اللعب فوري بلا مؤثر مغادرة: الورقة تختفي من اليد وتظهر على الطاولة مباشرة.
  const playCard = () => {
    onPlay?.();
  };
  // النقر لا يرمي مباشرة: يُبرز أو يرمي حسب الإبراز الحالي (يقررها الأب).
  const handleTap = () => {
    if (onTapCard) onTapCard(card.id);
    else playCard();
  };
  const notifyDragState = (dragging: boolean) => onDragStateChange?.(dragging);
  const bumpPressSignal = () => setPressTick((tick) => tick + 1);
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
  const drag = Gesture.Pan()
    .enabled(Boolean(onPlay) && dragEnabled && !disabled)
    .activeOffsetY([-8, 8])
    .onBegin(() => {
      dragLift.value = withTiming(1, { duration: 90 * motion, easing: Easing.out(Easing.cubic) });
      if (dragProgress) dragProgress.value = withTiming(1, { duration: 75, easing: Easing.out(Easing.cubic) });
      if (onDragStateChange) runOnJS(notifyDragState)(true);
    })
    .onUpdate((event) => {
      dragX.value = event.translationX;
      dragY.value = Math.min(event.translationY, 16);
    })
    .onEnd((event) => {
      // onEnd runs as a native Reanimated Worklet. Keep the drop comparison
      // self-contained here: importing and invoking a plain JS helper causes
      // "Object is not a function" on Android when the gesture completes.
      const reachesTable = event.translationY <= -dropThreshold;
      if (reachesTable) {
        // عند إفلات البطاقة في الطاولة، تستمر بحركتها الطبيعية للأمام من مكان إفلاتها دون أي ارتداد للوراء
        const forwardGlide = Math.min(24, Math.abs(event.translationY) * 0.1);
        dragX.value = withTiming(event.translationX * 0.85, { duration: 90 * motion, easing: Easing.out(Easing.cubic) });
        dragY.value = withTiming(event.translationY - forwardGlide, { duration: 90 * motion, easing: Easing.out(Easing.cubic) });
        dragLift.value = withTiming(0, { duration: 90 * motion, easing: Easing.out(Easing.cubic) });
        runOnJS(playCard)();
      } else {
        dragX.value = withTiming(0, { duration: 90, easing: Easing.out(Easing.cubic) });
        dragY.value = withTiming(0, { duration: 90, easing: Easing.out(Easing.cubic) });
        dragLift.value = withTiming(0, { duration: 70, easing: Easing.out(Easing.cubic) });
      }
      if (dragProgress) dragProgress.value = withTiming(0, { duration: 110, easing: Easing.out(Easing.cubic) });
      if (onDragStateChange) runOnJS(notifyDragState)(false);
    })
    .onFinalize(() => {
      if (dragProgress) dragProgress.value = withTiming(0, { duration: 110, easing: Easing.out(Easing.cubic) });
      if (onDragStateChange) runOnJS(notifyDragState)(false);
    });
  // يُدار النقر والسحب عبر GestureDetector واحد. لا نمرر onPress إلى
  // PlayingCard كي لا تختلط Pressable الداخلية مع RNGH على Android الحقيقي.
  const tap = Gesture.Tap()
    .enabled(Boolean(onTapCard ?? onPlay) && !disabled)
    .maxDuration(400)
    .hitSlop(hitSlop)
    .onBegin(() => {
      runOnJS(bumpPressSignal)();
    })
    .onEnd((_event, success) => {
      if (success) runOnJS(handleTap)();
    });
  // نقرة الورقة المعطلة: الإيماءة العادية معطلة عند disabled فيُبتلع
  // النقر بصمت — هذه الإيماءة البديلة تُبقي إشارة الضغط البصرية
  // (pressSignal) وتُبلّغ الأب ليعرض سبب الرفض. الحصريتان متعاكستان
  // (إحداهما مفعّلة فقط) فيتعايشان في نفس السباق بأمان.
  const handleDisabledTap = () => {
    bumpPressSignal();
    onDisabledTap?.();
  };
  const disabledTap = Gesture.Tap()
    .enabled(disabled && Boolean(onDisabledTap))
    .maxDuration(400)
    .hitSlop(hitSlop)
    .onEnd((_event, success) => {
      if (success) runOnJS(handleDisabledTap)();
    });
  const composedGesture = Gesture.Race(drag, tap, disabledTap);

  return (
    <Animated.View style={[styles.cardSlot, { left: position.left, bottom: position.bottom, zIndex: disabled ? position.zIndex : position.zIndex + 100 }, dragStyle]}>
      <GestureDetector gesture={composedGesture}>
        <View collapsable={false}>
          <PlayingCard card={card} compact={compact} entranceDelay={entranceDelay} cardBackPattern={cardBackPattern} cardFace={cardFace} pipSize={pipSize} emblemSize={emblemSize} animationSpeed={animationSpeed} dealFlip={dealFlip} disabled={disabled} highlighted={highlighted} edgeFeedback={edgeFeedback} pressSignal={pressTick} selected={selected} isTrump={isTrump} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  fan: { position: "relative", alignSelf: "center", overflow: "visible" },
  cardSlot: { position: "absolute", overflow: "visible" },
});
