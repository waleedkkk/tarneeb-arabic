import { useIsFocused } from "@react-navigation/native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useReduceMotion } from "@/components/ui/section-card";
import { TabFocusContext } from "@/components/ui/tab-focus-context";
import { useAppTheme } from "@/lib/tarneeb/app-themes";

export const TAB_FADE_DURATION_MS = 220;

interface TabTransitionViewProps {
  /**
   * تخطّي التلاشي في أول تركيب فقط (مفيد للشاشة الرئيسية حتى يكون الإقلاع 0ms)،
   * بينما يعمل التلاشي وتدرّج البطاقات في كل عودة لاحقة للتبويب.
   */
  skipInitialFade?: boolean;
  children: ReactNode;
}

/**
 * غلاف تلاشي ملكي متكرّر لشاشات التبويبات:
 * يُعيد تشغيل تلاشي ناعم (opacity: 0 → 1) ويمرّر حالة التركيز عبر `TabFocusContext`
 * لتعيد بطاقات `SectionCard` وعناصر الرئيسية تدرّج دخولها في كل زيارة،
 * فوق خلفية الثيم النشط لمنع أي وميض أبيض ومع احترام `reduceMotion`.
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
  const wasBlurredRef = useRef(false);
  const [visitId, setVisitId] = useState(0);

  useEffect(() => {
    cancelAnimation(opacity);

    if (!isFocused) {
      wasBlurredRef.current = true;
      initialMountRef.current = false;
      opacity.value = reduceMotion ? 1 : 0;
      return;
    }

    if (wasBlurredRef.current) {
      wasBlurredRef.current = false;
      setVisitId((prev) => prev + 1);
    }

    if (reduceMotion) {
      opacity.value = 1;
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

  const focusContextValue = useMemo(
    () => ({ focused: isFocused, visitId }),
    [isFocused, visitId],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <TabFocusContext.Provider value={focusContextValue}>
      <View style={[styles.root, { backgroundColor: appTheme.colors.ink }]}>
        <Animated.View style={[styles.inner, animatedStyle]}>{children}</Animated.View>
      </View>
    </TabFocusContext.Provider>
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
