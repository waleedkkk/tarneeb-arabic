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
  // مرجع ثابت للدالة: إعادة رسم الطاولة (كل ورقة/ثانية مؤقت) كانت تولّد
  // onDismiss جديدة فتُصفّر مؤقت الإخفاء ولا تختفي الفقاعة أبدًا
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    // إخفاء الفقاعة بعد 3.2 ثانية لمنح وقت كافٍ ومريح للقراءة
    const timer = setTimeout(() => {
      dismissRef.current?.();
    }, 3200);
    return () => clearTimeout(timer);
  }, [text]);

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
  // ذيل الشريك الجانبي يبرز خارج حافة الصندوق (مثل ذيول الأسفل) وإلا اندمج
  // مع الحافة ولم يُرَ؛ قاعدته عند الحافة تمامًا والأبيض يتداخل داخلها
  // ليبدو مندمجًا بلا فاصل ذهبي داخل الفقاعة
  const sideTailLeft = Math.min(bubbleWidth - 2, Math.max(10, bubbleWidth - 2 - shift));
  const isSideTail = position === "top";

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(180)}
      pointerEvents="none"
      // الإزاحة عبر transform (لا marginLeft): الهوامش لا تحرك العنصر المثبت
      // بـ right/left في Yoga فكانت الفقاعة تبقى خارج الشاشة
      style={[styles.bubbleContainer, positionStyle, { transform: [{ translateX: shift }] }]}
    >
      <View
        ref={boxRef}
        onLayout={handleLayout}
        style={[styles.bubbleBox, { width: bubbleWidth }]}
      >
        <Text style={styles.bubbleText}>
          {emoji ? <Text style={styles.bubbleEmoji}>{emoji} </Text> : null}
          {emoji ? text.replace(new RegExp(`\\s*${emoji}\\s*$`), "").trimEnd() : text}
        </Text>
        {isSideTail ? (
          <>
            <View style={[styles.tailSideRightOuter, { left: sideTailLeft }]} />
            <View style={[styles.tailSideRightInner, { left: sideTailLeft - 2 }]} />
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
    // يسار صورة الشريك (زاوية فارغة فوق الطاولة) بدل التمدد فوق الأوراق
    top: 8,
    right: 64,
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
    backgroundColor: APP_COLORS.parchment,
    borderWidth: 1.4,
    borderColor: APP_COLORS.goldDeep,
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
  tailSideRightOuter: {
    position: "absolute",
    top: "50%",
    marginTop: -9,
    width: 0,
    height: 0,
    borderTopWidth: 9,
    borderBottomWidth: 9,
    borderLeftWidth: 12,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: APP_COLORS.goldDeep,
  },
  tailSideRightInner: {
    position: "absolute",
    top: "50%",
    marginTop: -6.5,
    width: 0,
    height: 0,
    borderTopWidth: 6.5,
    borderBottomWidth: 6.5,
    borderLeftWidth: 8.5,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: APP_COLORS.parchment,
  },
});
