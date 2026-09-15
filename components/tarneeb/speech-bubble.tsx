import { memo, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { clampBubbleShift, getBubbleMaxWidth, getBubbleTailLeft } from "@/lib/tarneeb/bubble-layout";
import type { BubbleSeatPosition } from "@/lib/tarneeb/bubble-layout";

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
  const { width: screenWidth } = useWindowDimensions();
  const [shift, setShift] = useState(0);
  const boxRef = useRef<View>(null);

  useEffect(() => {
    // إخفاء الفقاعة بعد 3.2 ثانية لمنح وقت كافٍ ومريح للقراءة
    const timer = setTimeout(() => {
      onDismiss?.();
    }, 3200);
    return () => clearTimeout(timer);
  }, [text, onDismiss]);

  useEffect(() => {
    setShift(0);
  }, [text, position]);

  // عرض محدد يكفي لكلمتين تقريبًا في السطر دون التمدد العريض
  const bubbleWidth = getBubbleMaxWidth(screenWidth, position);

  const handleLayout = () => {
    try {
      boxRef.current?.measure((_x, _y, _w, _h, pageX) => {
        if (pageX == null) return;
        const next = clampBubbleShift(pageX, bubbleWidth, screenWidth);
        setShift((prev) => (Math.abs(prev - next) > 1 ? next : prev));
      });
    } catch {
      // القياس غير متاح — تبقى الفقاعة في موضعها الأساسي
    }
  };

  // نقاط ارتكاز تفتح باتجاه المساحة الفارغة (فوق الصورة غالبًا) بعيدًا عن الأوراق
  const positionStyle =
    position === "top"
      ? styles.bubbleTop
      : position === "left"
      ? styles.bubbleLeft
      : position === "right"
      ? styles.bubbleRight
      : styles.bubbleBottom;

  // قاعدة الذيل قرب طرف المتكلم، ثم يتحرك عكس الإزاحة ليبقى مشيرًا له
  const tailBase =
    position === "left"
      ? bubbleWidth - 30
      : position === "right"
      ? 18
      : position === "top"
      ? bubbleWidth - 10
      : (bubbleWidth - 12) / 2;
  const tailLeft = getBubbleTailLeft(tailBase, shift, bubbleWidth);

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(180)}
      pointerEvents="none"
      style={[styles.bubbleContainer, positionStyle, { marginLeft: shift }]}
    >
      <View
        ref={boxRef}
        onLayout={handleLayout}
        style={[styles.bubbleBox, { width: bubbleWidth }]}
      >
        <Text style={styles.bubbleText}>
          {emoji ? <Text style={styles.bubbleEmoji}>{emoji} </Text> : null}
          {text}
        </Text>
        {position === "top" ? (
          <View style={[styles.tailSideRight, { left: tailLeft }]} />
        ) : (
          <View style={[styles.tailDown, { left: tailLeft }]} />
        )}
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  bubbleContainer: {
    position: "absolute",
    zIndex: 999,
  },
  bubbleTop: {
    // يسار صورة الشريك (زاوية فارغة فوق الطاولة) بدل التمدد فوق الأوراق
    top: 8,
    right: 72,
    alignItems: "flex-start",
  },
  bubbleLeft: {
    // فوق صورة الخصم الأيسر، تنمو يسارًا بعيدًا عن أوراق الوسط
    bottom: 74,
    right: 33,
    alignItems: "flex-start",
  },
  bubbleRight: {
    // فوق صورة الخصم الأيمن، تنمو يمينًا بعيدًا عن أوراق الوسط
    bottom: 74,
    left: 33,
    alignItems: "flex-end",
  },
  bubbleBottom: {
    bottom: 44,
    alignSelf: "center",
    alignItems: "center",
  },
  bubbleBox: {
    backgroundColor: "#FFFDF6",
    borderWidth: 1.4,
    borderColor: "#D4AF37",
    borderRadius: 10,
    paddingHorizontal: 3,
    paddingVertical: 3,
    minWidth: 32,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 8,
    position: "relative",
  },
  bubbleEmoji: {
    fontSize: 13,
  },
  bubbleText: {
    // لون داكن ناصع عالي التباين على الخلفية العاجية
    color: "#163426",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
  },
  tailDown: {
    position: "absolute",
    bottom: -6,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#FFFDF6",
  },
  tailSideRight: {
    position: "absolute",
    top: "50%",
    marginTop: -5,
    width: 0,
    height: 0,
    borderTopWidth: 5,
    borderBottomWidth: 5,
    borderLeftWidth: 6,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: "#FFFDF6",
  },
});
