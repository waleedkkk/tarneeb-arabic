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
      ? TOP_SPOTS[spotIndex] ?? TOP_SPOTS[0]
      : position === "left"
      ? styles.bubbleLeft
      : position === "right"
      ? styles.bubbleRight
      : BOTTOM_SPOTS[spotIndex] ?? { bottom: 6, right: 10 };

  // الذيل يشير للمتكلم دائمًا: الجانبيان لأسفل فوق الصورة، والشريك بذيل جانبي.
  const tailBase =
    position === "left"
      ? 24
      : position === "right"
      ? bubbleWidth - 24
      : position === "top"
      ? bubbleWidth - 10
      : (bubbleWidth - 12) / 2;
  const tailLeft = getBubbleTailLeft(tailBase, shift, bubbleWidth);
  // ذيل الشريك الجانبي يبرز خارج حافة الصندوق (مثل ذيول الأسفل) وإلا اندمج
  // مع الحافة ولم يُرَ؛ قاعدته عند الحافة تمامًا والأبيض يتداخل داخلها
  // ليبدو مندمجًا بلا فاصل ذهبي داخل الفقاعة
  const sideTailLeft = Math.min(bubbleWidth - 2, Math.max(10, bubbleWidth - 2 - shift));
  const isSideTail = position === "top";
  // الصندوق يمين الصورة: الذيل على الحافة اليسرى يشير يسارًا نحو الصورة،
  // ويعوَّض عكس الإزاحة كما الأصلي ليبقى مشيرًا للمتكلم.
  const isPartnerRight = position === "top" && spotIndex === 1;
  const mirrorTailLeft = Math.max(-12, Math.min(2, -10 - shift));
  const sideTailOuterStyle = isPartnerRight ? styles.tailSideLeftOuter : styles.tailSideRightOuter;
  const sideTailInnerStyle = isPartnerRight ? styles.tailSideLeftInner : styles.tailSideRightInner;
  const sideTailOuterLeft = isPartnerRight ? mirrorTailLeft : sideTailLeft;
  const sideTailInnerLeft = isPartnerRight ? mirrorTailLeft + 2 : sideTailLeft - 2;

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
        {isSideTail ? (
          <>
            <View style={[sideTailOuterStyle, { left: sideTailOuterLeft }]} />
            <View style={[sideTailInnerStyle, { left: sideTailInnerLeft }]} />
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
  tailSideLeftOuter: {
    position: "absolute",
    top: "50%",
    marginTop: -9,
    width: 0,
    height: 0,
    borderTopWidth: 9,
    borderBottomWidth: 9,
    borderRightWidth: 12,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderRightColor: APP_COLORS.goldDeep,
  },
  tailSideLeftInner: {
    position: "absolute",
    top: "50%",
    marginTop: -6.5,
    width: 0,
    height: 0,
    borderTopWidth: 6.5,
    borderBottomWidth: 6.5,
    borderRightWidth: 8.5,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderRightColor: APP_COLORS.parchment,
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
 * بقعتا فقاعة الشريك بجانب الصورة (تُختار واحدة عشوائيًا مع كل نص جديد):
 * يسار الصورة (الموضع الأصلي) ويمينها. فوق الصورة شريط النقاط وتحتها
 * أوراقه فلا فضاء سليم غير الجانبين.
 */
const TOP_SPOTS: ViewStyle[] = [
  { top: 8, right: 64 },
  { top: 8, left: 64 },
];
