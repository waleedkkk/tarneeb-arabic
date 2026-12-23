import { memo, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { clampBubbleShift, estimateBubbleWidth, getBubbleMaxWidth, getBubbleTailLeft, pickBottomSpotIndex, pickPartnerSpotIndex } from "@/lib/tarneeb/bubble-layout";
import type { BubbleSeatPosition } from "@/lib/tarneeb/bubble-layout";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import { useEffectiveViewportWidth } from "@/lib/tarneeb/viewport-width";

interface SpeechBubbleProps {
  text: string;
  emoji?: string;
  position: BubbleSeatPosition;
  onDismiss?: () => void;
}

export const SpeechBubble = memo(function SpeechBubble({
  text,
  emoji,
  position,
  onDismiss,
}: SpeechBubbleProps) {
  const { width: screenWidth, isDesktopFramed } = useEffectiveViewportWidth();
  const [shift, setShift] = useState(0);
  // بقعة فقاعة الذات العشوائية — تُختار مرة واحدة مع كل نص جديد وتبقى ثابتة
  // أثناء إعادة الرسم، وقياس clampBubbleShift يضمن بقاءها داخل الشاشة.
  const [spotIndex, setSpotIndex] = useState(0);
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
    if (position === "bottom") setSpotIndex(pickBottomSpotIndex());
    else if (position === "top") setSpotIndex(pickPartnerSpotIndex());
  }, [text, position]);

  const bubbleMaxWidth = getBubbleMaxWidth(screenWidth, position);

  // عرض متصل يتناسب مع طول النص لكل الأطوال: يلتصق بالنص بهامش ~6px،
  // والطويل يُقيَّد بالأقصى ويلتف كما قبل — بلا عتبة طول تُضخّم المتوسط.
  const textLen = text.trim().length;
  const bubbleWidth = estimateBubbleWidth(textLen, Boolean(emoji), bubbleMaxWidth);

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
        // القياس غير متاح — تبقى الفقاعة في موضعها الأساسي
      }
    });
  };

  const positionStyle =
    position === "top"
      ? TOP_SPOTS[0]
      : position === "left"
      ? styles.bubbleLeft
      : position === "right"
      ? styles.bubbleRight
      : BOTTOM_SPOTS[spotIndex] ?? { bottom: 6, right: 10 };

  // ذيل ماسي موحّد لجميع المقاعد الأربعة: لأعلى للشريك (تحت اسمه مباشرة) ولأسفل للبقية.
  const isUpTail = position === "top";
  const tailBase =
    position === "left"
      ? 23
      : position === "right"
      ? bubbleWidth - 33
      : (bubbleWidth - 10) / 2;
  const tailLeft = getBubbleTailLeft(tailBase, shift, bubbleWidth);

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(180)}
      pointerEvents="none"
      style={[styles.bubbleContainer, positionStyle, { transform: [{ translateX: shift }] }]}
    >
      <View
        ref={boxRef}
        onLayout={handleLayout}
        style={[styles.bubbleBox, { width: bubbleWidth }]}
      >
        <View
          style={[
            styles.tailDiamond,
            isUpTail ? styles.tailDiamondUp : styles.tailDiamondDown,
            { left: tailLeft },
          ]}
        />
        <Text style={styles.bubbleText}>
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
  bubbleLeft: {
    // فوق صورة الخصم الأيسر، تفتح يمينًا نحو وسط الطاولة فلا تخرج من الشاشة
    bottom: 74,
    left: 10,
  },
  bubbleRight: {
    // فوق صورة الخصم الأيمن، تفتح يسارًا نحو وسط الطاولة فلا تخرج من الشاشة
    bottom: 74,
    right: 10,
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
});

/**
 * بقع فقاعة الذات الأربع فوق اليد (تُختار واحدة عشوائيًا مع كل نص جديد):
 * الزاوية اليمنى، الوسط-يمين، الوسط-يسار، الزاوية اليسرى. الإزاحات الجانبية
 * فيزيائية (اللباد جزيرة ltr)، وقياس clampBubbleShift يبقيها داخل الشاشة.
 */
const BOTTOM_SPOTS: ViewStyle[] = [
  { bottom: 6, right: 10 },
  { bottom: 6, alignSelf: "center", marginLeft: 70 },
  { bottom: 6, alignSelf: "center", marginRight: 70 },
  { bottom: 6, left: 10 },
];

/**
 * بقعة فقاعة الشريك في المنتصف أسفل اسمه مباشرة مع ذيل علوي يشير إليه:
 * تمنع التداخل مع وجهه وتتفادى ضيق الهوامش الجانبية على الشاشات الصغيرة (360px).
 */
const TOP_SPOTS: ViewStyle[] = [
  { top: 92, alignSelf: "center" },
];
