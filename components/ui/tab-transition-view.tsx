import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "@/components/ui/section-card";
import { useAppTheme } from "@/lib/tarneeb/app-themes";

export const TAB_FADE_DURATION_MS = 260;

interface TabTransitionViewProps {
  /**
   * تخطّي التلاشي في أول تركيب فقط (مفيد للشاشة الرئيسية حتى يكون الإقلاع 0ms)،
   * بينما يعمل التلاشي في كل عودة لاحقة للتبويب.
   */
  skipInitialFade?: boolean;
  children: ReactNode;
}

/**
 * غلاف تلاشي ملكي متكرّر لشاشات التبويبات:
 * يُعيد تشغيل تلاشي ناعم (opacity: 0 → 1 خلال 260ms) في كل مرة ينتقل فيها التركيز
 * إلى التبويب (وليس في أول زيارة فقط)، فوق خلفية الثيم النشط لمنع أي وميض أبيض،
 * مع احترام إعداد تقليل الحركة (`reduceMotion`).
 */
export function TabTransitionView({
  skipInitialFade = false,
  children,
}: TabTransitionViewProps) {
  const isFocused = useIsFocused();
  const appTheme = useAppTheme();
  const reduceMotion = useReduceMotion();
  const opacity = useSharedValue(reduceMotion || skipInitialFade ? 1 : 0);
  const initialMountRef = useRef(true);

  useEffect(() => {
    cancelAnimation(opacity);

    if (reduceMotion) {
      opacity.value = 1;
      initialMountRef.current = false;
      return;
    }

    if (!isFocused) {
      // تصفير الشفافية أثناء إخفاء التبويب حتى يبدأ التلاشي القادم من 0 بسلاسة تامة.
      opacity.value = 0;
      initialMountRef.current = false;
      return;
    }

    if (initialMountRef.current && skipInitialFade) {
      initialMountRef.current = false;
      opacity.value = 1;
      return;
    }

    initialMountRef.current = false;
    opacity.value = 0;
    opacity.value = withTiming(1, {
      duration: TAB_FADE_DURATION_MS,
      easing: Easing.out(Easing.cubic),
    });
  }, [isFocused, reduceMotion, skipInitialFade, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <View style={[styles.root, { backgroundColor: appTheme.colors.ink }]}>
      <Animated.View style={[styles.inner, animatedStyle]}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    direction: "ltr",
  },
  inner: {
    flex: 1,
  },
});
