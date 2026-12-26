import { memo, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import {
  clampBubbleShift,
  estimateBubbleWidth,
  getBubbleMaxWidth,
  getBubbleTailLeft,
  pickSeatSpotIndex,
  resolveOverlayBubblePlacement,
  type BubbleSeatPosition,
  type BubbleTableRect,
} from "@/lib/tarneeb/bubble-layout";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import { useEffectiveViewportWidth } from "@/lib/tarneeb/viewport-width";
import { useReduceMotion } from "@/components/ui/section-card";

interface SpeechBubbleProps {
  text: string;
  emoji?: string;
  position: BubbleSeatPosition;
  tableRect: BubbleTableRect;
  screenHeight: number;
  dynamicPlacement?: boolean;
  spotIndex?: number;
  onDismiss?: () => void;
}

export const SpeechBubble = memo(function SpeechBubble({
  text,
  emoji,
  position,
  tableRect,
  screenHeight,
  dynamicPlacement = false,
  spotIndex,
  onDismiss,
}: SpeechBubbleProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const reduceMotion = useReduceMotion();
  const { width: screenWidth, isDesktopFramed } = useEffectiveViewportWidth();
  const [shift, setShift] = useState(0);
  const [fallbackSpotIndex, setFallbackSpotIndex] = useState(() =>
    pickSeatSpotIndex(position, dynamicPlacement),
  );
  const popScale = useSharedValue(isTactile && !reduceMotion ? 0.84 : 1);
  const boxRef = useRef<View>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    const timer = setTimeout(() => {
      dismissRef.current?.();
    }, 3200);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    setShift(0);
    if (spotIndex === undefined) {
      setFallbackSpotIndex(pickSeatSpotIndex(position, dynamicPlacement));
    }
  }, [text, position, dynamicPlacement, spotIndex]);

  useEffect(() => {
    if (!isTactile || reduceMotion) {
      popScale.value = 1;
      return;
    }
    popScale.value = 0.84;
    popScale.value = withSpring(1, { damping: 14, stiffness: 260, mass: 0.72 });
  }, [isTactile, popScale, reduceMotion, text]);

  const popAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shift }, { scale: popScale.value }],
  }));

  const activeSpotIndex = spotIndex ?? fallbackSpotIndex;
  const bubbleMaxWidth = getBubbleMaxWidth(screenWidth, position);

  // عرض متصل يتناسب مع طول النص لكل الأطوال: يلتصق بالنص بهامش ~6px،
  // والطويل يُقيَّد بالأقصى ويلتف طبيعيًا بلا عتبة طول تُضخّم المتوسط.
  const textLen = text.trim().length;
  const bubbleWidth = estimateBubbleWidth(textLen, Boolean(emoji), bubbleMaxWidth);

  const placement = resolveOverlayBubblePlacement({
    position,
    screenWidth,
    screenHeight,
    tableRect,
    bubbleWidth,
    spotIndex: activeSpotIndex,
  });

  const handleLayout = () => {
    // القياس داخل onLayout مباشرة يعيد قيمًا قديمة/صفرية على أندرويد —
    // requestAnimationFrame يضمن اكتمال الالتزام بالتخطيط قبل القياس.
    requestAnimationFrame(() => {
      try {
        boxRef.current?.measure((_x, _y, _w, _h, pageX) => {
          if (pageX == null) return;
          const frameLeft =
            isDesktopFramed && typeof window !== "undefined"
              ? Math.max(0, (window.innerWidth - screenWidth) / 2)
              : 0;
          const next = clampBubbleShift(pageX - frameLeft, bubbleWidth, screenWidth);
          setShift((prev) => (Math.abs(prev - next) > 1 ? next : prev));
        });
      } catch {
        // القياس غير متاح — تبقى الفقاعة في موضعها المحسوب داخل طبقة الـ Overlay
      }
    });
  };

  // ذيل ماسي موحّد لجميع الاتجاهات الأربعة (أعلى / أسفل / يسار / يمين) يشير نحو المتكلم
  const isSideTail = placement.tailDirection === "left" || placement.tailDirection === "right";
  const tailDirectionStyle =
    placement.tailDirection === "up"
      ? styles.tailDiamondUp
      : placement.tailDirection === "down"
        ? styles.tailDiamondDown
        : placement.tailDirection === "left"
          ? styles.tailDiamondLeft
          : styles.tailDiamondRight;
  const tailPositionStyle = isSideTail
    ? { top: placement.tailOffset }
    : { left: getBubbleTailLeft(placement.tailOffset, shift, bubbleWidth) };

  const tactileBoxStyle = isTactile
    ? {
        backgroundColor: appTheme.chrome.hudPillBg,
        borderColor: appTheme.style.cardBorderColor,
        borderWidth: appTheme.style.cardBorderWidth,
        borderBottomWidth: 3,
      }
    : null;
  const tactileTailStyle = isTactile
    ? {
        backgroundColor: appTheme.chrome.hudPillBg,
        borderColor: appTheme.style.cardBorderColor,
      }
    : null;

  const containerPlacement = {
    left: placement.left,
    ...(placement.top !== undefined ? { top: placement.top } : {}),
    ...(placement.bottom !== undefined ? { bottom: placement.bottom } : {}),
  };

  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(180)}
      exiting={reduceMotion ? undefined : FadeOut.duration(180)}
      pointerEvents="none"
      style={[styles.bubbleContainer, containerPlacement, popAnimatedStyle]}
    >
      <View
        ref={boxRef}
        onLayout={handleLayout}
        style={[styles.bubbleBox, tactileBoxStyle, { width: bubbleWidth }]}
      >
        <View style={[styles.tailDiamond, tailDirectionStyle, tactileTailStyle, tailPositionStyle]} />
        <Text style={[styles.bubbleText, isTactile && { color: appTheme.colors.cream }]}>
          {emoji ? text.replace(new RegExp(`\\s*${emoji}\\s*$`), "").trimEnd() : text}
          {emoji ? <Text style={styles.bubbleEmoji}> {emoji}</Text> : null}
        </Text>
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  bubbleContainer: {
    position: "absolute",
    zIndex: 999,
  },
  bubbleBox: {
    backgroundColor: APP_COLORS.parchment,
    borderWidth: 1.4,
    borderColor: APP_COLORS.goldDeep,
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 5,
    shadowColor: "#000",
    shadowOpacity: 0.28,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 8,
    position: "relative",
  },
  bubbleEmoji: {
    fontSize: 13,
  },
  bubbleText: {
    // لون داكن ناصع عالي التباين على الخلفية العاجية — zIndex أعلى من قاعدة الذيل الماسي
    color: "#163426",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
    zIndex: 1,
  },
  tailDiamond: {
    position: "absolute",
    width: 10,
    height: 10,
    backgroundColor: APP_COLORS.parchment,
    borderColor: APP_COLORS.goldDeep,
    transform: [{ rotate: "45deg" }],
  },
  tailDiamondDown: {
    bottom: -5.5,
    borderBottomWidth: 1.4,
    borderRightWidth: 1.4,
  },
  tailDiamondUp: {
    top: -5.5,
    borderTopWidth: 1.4,
    borderLeftWidth: 1.4,
  },
  tailDiamondLeft: {
    left: -5.5,
    borderBottomWidth: 1.4,
    borderLeftWidth: 1.4,
  },
  tailDiamondRight: {
    right: -5.5,
    borderTopWidth: 1.4,
    borderRightWidth: 1.4,
  },
});
