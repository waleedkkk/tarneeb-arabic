import { memo, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { clampBubbleShift, getBubbleMaxWidth, getBubbleTailLeft } from "@/lib/tarneeb/bubble-layout";
import type { BubbleSeatPosition } from "@/lib/tarneeb/bubble-layout";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";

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
  }, [text, position]);

  const bubbleMaxWidth = getBubbleMaxWidth(screenWidth, position);

  // عرض مضغوط يتناسب مع طول النص: يلتصق بالنص بهامش ~6px ويبقى سطرًا واحدًا حتمًا.
  // تقدير 7.2px للحرف (ملاصق لمتوسط العربي الفعلي ~7px) + 12px حشوة + 17px للإيموجي،
  // وأرضية 68px تتسع لأطول كلمة مفردة (~7 أحرف) فلا يعود تكديس كلمة-بسطر أبدًا.
  const textLen = text.trim().length;
  const isShortPhrase = textLen <= 12;
  const bubbleWidth = isShortPhrase
    ? Math.min(bubbleMaxWidth, Math.max(68, Math.round(textLen * 7.2) + 12 + (emoji ? 17 : 0)))
    : bubbleMaxWidth;

  const handleLayout = () => {
    // القياس داخل onLayout مباشرة يعيد قيمًا قديمة/صفرية على أندرويد —
    // requestAnimationFrame يضمن اكتمال الالتزام بالتخطيط قبل القياس.
    requestAnimationFrame(() => {
      try {
        boxRef.current?.measure((_x, _y, _w, _h, pageX) => {
          if (pageX == null) return;
          const next = clampBubbleShift(pageX, bubbleWidth, screenWidth);
          setShift((prev) => (Math.abs(prev - next) > 1 ? next : prev));
        });
      } catch {
        // القياس غير متاح — تبقى الفقاعة في موضعها الأساسي
      }
    });
  };

  const positionStyle =
    position === "top"
      ? styles.bubbleTop
      : position === "left"
      ? styles.bubbleLeft
      : position === "right"
      ? styles.bubbleRight
      : styles.bubbleBottom;

  // الذيل يشير للمتكلم دائمًا: الجانبيان لأسفل فوق الصورة، والعلوي لأعلى تحت البطاقات.
  const tailBase =
    position === "left"
      ? 24
      : position === "right"
      ? bubbleWidth - 24
      : (bubbleWidth - 12) / 2;
  const tailLeft = getBubbleTailLeft(tailBase, shift, bubbleWidth);
  const isTopTailUp = position === "top";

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
        <Text style={styles.bubbleText}>
          {emoji ? text.replace(new RegExp(`\\s*${emoji}\\s*$`), "").trimEnd() : text}
          {emoji ? <Text style={styles.bubbleEmoji}> {emoji}</Text> : null}
        </Text>
        {isTopTailUp ? (
          <>
            <View style={[styles.tailUpOuter, { left: tailLeft - 1.5 }]} />
            <View style={[styles.tailUpInner, { left: tailLeft }]} />
          </>
        ) : (
          <>
            <View style={[styles.tailDownOuter, { left: tailLeft - 1.5 }]} />
            <View style={[styles.tailDownInner, { left: tailLeft }]} />
          </>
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
    // تحت بطاقات الشريك (الوجه+الاسم+البطاقات ≈ 135px) بذيل علوي — لا تغطي الوجه أبدًا
    top: 148,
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
  bubbleBottom: {
    bottom: 44,
    alignSelf: "center",
    alignItems: "center",
  },
  bubbleBox: {
    backgroundColor: APP_COLORS.parchment,
    borderWidth: 1.4,
    borderColor: APP_COLORS.goldDeep,
    borderRadius: 11,
    paddingHorizontal: 6,
    paddingVertical: 4.5,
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
    // لون داكن ناصع عالي التباين على الخلفية العاجية
    color: "#163426",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
  },
  tailDownOuter: {
    position: "absolute",
    bottom: -9,
    width: 0,
    height: 0,
    borderLeftWidth: 9,
    borderRightWidth: 9,
    borderTopWidth: 9,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: APP_COLORS.goldDeep,
  },
  tailDownInner: {
    position: "absolute",
    bottom: -6,
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 7,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: APP_COLORS.parchment,
  },
  tailUpOuter: {
    position: "absolute",
    top: -9,
    width: 0,
    height: 0,
    borderLeftWidth: 9,
    borderRightWidth: 9,
    borderBottomWidth: 9,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderBottomColor: APP_COLORS.goldDeep,
  },
  tailUpInner: {
    position: "absolute",
    top: -6,
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 7,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderBottomColor: APP_COLORS.parchment,
  },
});
