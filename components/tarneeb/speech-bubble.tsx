import React, { memo, useEffect } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

interface SpeechBubbleProps {
  text: string;
  emoji?: string;
  position: "top" | "left" | "right" | "bottom";
  onDismiss?: () => void;
}

export const SpeechBubble = memo(function SpeechBubble({
  text,
  emoji,
  position,
  onDismiss,
}: SpeechBubbleProps) {
  const { width: screenWidth } = useWindowDimensions();

  useEffect(() => {
    // إخفاء الفقاعة بعد 3.2 ثانية لمنح وقت كافٍ ومريح للقراءة
    const timer = setTimeout(() => {
      onDismiss?.();
    }, 3200);
    return () => clearTimeout(timer);
  }, [text, onDismiss]);

  // حساب أبعاد ديناميكية مريحة تمنح النص مساحة كافية للتمدد أفقياً على سطر أو سطرين دون التقيد بـ 66px
  const textLen = (text || "").length;
  const minBubbleWidth =
    textLen <= 5
      ? 76
      : textLen <= 12
      ? 135
      : textLen <= 22
      ? 165
      : 190;

  const maxBubbleWidth =
    position === "top"
      ? Math.min(180, Math.round(screenWidth * 0.44))
      : Math.min(215, Math.max(minBubbleWidth, Math.round(screenWidth * 0.5)));

  const effectiveMinWidth = Math.min(minBubbleWidth, maxBubbleWidth);

  const positionStyle =
    position === "top"
      ? styles.bubbleTop
      : position === "left"
      ? styles.bubbleLeft
      : position === "right"
      ? styles.bubbleRight
      : styles.bubbleBottom;

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(180)}
      pointerEvents="none"
      style={[styles.bubbleContainer, positionStyle, { width: maxBubbleWidth }]}
    >
      <View style={[styles.bubbleBox, { minWidth: effectiveMinWidth, maxWidth: maxBubbleWidth }]}>
        <Text style={styles.bubbleText}>
          {emoji ? <Text style={styles.bubbleEmoji}>{emoji} </Text> : null}
          {text}
        </Text>
        {position === "left" && <View style={styles.tailBottomLeft} />}
        {position === "right" && <View style={styles.tailBottomRight} />}
        {position === "top" && <View style={styles.tailSideLeft} />}
        {position === "bottom" && <View style={styles.tailBottomCenter} />}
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
    // يظهر على جانب افتار الشريك (أعلى الطاولة)
    top: 8,
    left: 72,
    alignItems: "flex-start",
  },
  bubbleLeft: {
    // يرتكز دائماً فوق صورة الخصم الأيسر ولا يغطي الصورة أبداً مهما كبر النص
    bottom: 74,
    left: 0,
    alignItems: "flex-start",
  },
  bubbleRight: {
    // يرتكز دائماً فوق صورة الخصم الأيمن ولا يغطي الصورة أبداً مهما كبر النص
    bottom: 74,
    right: 0,
    alignItems: "flex-end",
  },
  bubbleBottom: {
    bottom: 44,
    alignSelf: "center",
    alignItems: "center",
  },
  bubbleBox: {
    // لا نستخدم flexDirection: "row-reverse" حتى لا تتقلص الفقاعة في فلكسبوكس إلى عرض الكلمة الواحدة
    backgroundColor: "#FFFDF6",
    borderWidth: 1.4,
    borderColor: "#D4AF37",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minWidth: 54,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 9,
    position: "relative",
  },
  bubbleEmoji: {
    fontSize: 13,
  },
  bubbleText: {
    // لون داكن ناصع عالي التباين على الخلفية العاجية
    color: "#163426",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
  },
  tailBottomLeft: {
    position: "absolute",
    bottom: -6,
    left: 20,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#FFFDF6",
  },
  tailBottomRight: {
    position: "absolute",
    bottom: -6,
    right: 20,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#FFFDF6",
  },
  tailSideLeft: {
    position: "absolute",
    left: -6,
    top: "50%",
    marginTop: -5,
    width: 0,
    height: 0,
    borderTopWidth: 5,
    borderBottomWidth: 5,
    borderRightWidth: 6,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderRightColor: "#FFFDF6",
  },
  tailBottomCenter: {
    position: "absolute",
    bottom: -6,
    alignSelf: "center",
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#FFFDF6",
  },
});
