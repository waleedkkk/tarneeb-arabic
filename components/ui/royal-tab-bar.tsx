import { memo, useEffect, useId } from "react";
import { StyleSheet, View } from "react-native";
import type { BottomTabBarButtonProps } from "@react-navigation/bottom-tabs";
import { PlatformPressable } from "@react-navigation/elements";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  Defs,
  LinearGradient,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { useReduceMotion } from "@/components/ui/section-card";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import {
  TAB_BAR_TOP_PADDING,
} from "@/lib/tarneeb/tab-bar";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";

function useSafeSvgId(prefix: string): string {
  const raw = useId();
  return `${prefix}_${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/**
 * خلفية شريط المجلس الملكي المدمج:
 * مخمل عميق متدرج نحو الأسفل مع خط علوي ذهبي مصقول
 * وظل داخلي رقيق يفصله عن محتوى الشاشة دون قطع لوني حاد.
 */
export const RoyalTabBarBackground = memo(function RoyalTabBarBackground() {
  const appTheme = useAppTheme();
  const bgGradId = useSafeSvgId("tabBgGrad");
  const veilGradId = useSafeSvgId("tabVeilGrad");
  const rimGradId = useSafeSvgId("tabRimGrad");

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        <Defs>
          <LinearGradient id={bgGradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={appTheme.chrome.tabBarTop} stopOpacity={1} />
            <Stop offset="45%" stopColor={appTheme.colors.deepGreen} stopOpacity={1} />
            <Stop offset="100%" stopColor={appTheme.chrome.tabBarBottom} stopOpacity={1} />
          </LinearGradient>
          <LinearGradient id={veilGradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={APP_COLORS.gold} stopOpacity={0.07} />
            <Stop offset="35%" stopColor={APP_COLORS.gold} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${bgGradId})`} />
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${veilGradId})`} />
      </Svg>

      <View style={styles.topRimWrap}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 100 2"
          preserveAspectRatio="none"
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          <Defs>
            <LinearGradient id={rimGradId} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor={APP_COLORS.gold} stopOpacity={0.28} />
              <Stop offset="25%" stopColor={APP_COLORS.gold} stopOpacity={0.82} />
              <Stop offset="50%" stopColor={APP_COLORS.goldPale} stopOpacity={0.95} />
              <Stop offset="75%" stopColor={APP_COLORS.gold} stopOpacity={0.82} />
              <Stop offset="100%" stopColor={APP_COLORS.gold} stopOpacity={0.28} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="2" fill={`url(#${rimGradId})`} />
        </Svg>
      </View>
      <View style={styles.topInnerShadow} />
    </View>
  );
});

/**
 * زر التبويب الملكي:
 * يحتفظ بسلوك PlatformPressable الأصلي (الروابط على الويب، وإتاحة الوصول،
 * والضغط) مع إضافة هالة ذهبية دافئة ومؤشر علوي بمعيّن ذهبي صغير وحركة نابضية ناعمة.
 */
export const RoyalTabBarButton = memo(function RoyalTabBarButton({
  style,
  children,
  onPressIn,
  onPressOut,
  ...rest
}: BottomTabBarButtonProps) {
  const focused = Boolean(rest["aria-selected"]);
  const reduceMotion = useReduceMotion();
  const spotlightGradId = useSafeSvgId("tabSpotLin");
  const lanternGradId = useSafeSvgId("tabSpotRad");

  const focusProgress = useSharedValue(focused ? 1 : 0);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      focusProgress.value = focused ? 1 : 0;
      return;
    }
    focusProgress.value = withSpring(focused ? 1 : 0, {
      damping: 18,
      stiffness: 230,
      mass: 0.9,
    });
  }, [focusProgress, focused, reduceMotion]);

  const spotlightStyle = useAnimatedStyle(() => ({
    opacity: focusProgress.value,
  }));

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: focusProgress.value,
    transform: [{ scaleX: 0.35 + focusProgress.value * 0.65 }],
  }));

  const contentStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: -1.5 * focusProgress.value },
      { scale: pressScale.value * (1 + 0.03 * focusProgress.value) },
    ],
  }));

  return (
    <PlatformPressable
      {...rest}
      style={[style, styles.button]}
      onPressIn={(event) => {
        onPressIn?.(event);
        if (!reduceMotion) {
          pressScale.value = withTiming(0.94, { duration: 90 });
        }
      }}
      onPressOut={(event) => {
        onPressOut?.(event);
        if (!reduceMotion) {
          pressScale.value = withSpring(1, { damping: 16, stiffness: 260 });
        } else {
          pressScale.value = 1;
        }
      }}
    >
      <Animated.View pointerEvents="none" style={[styles.spotlightWrap, spotlightStyle]}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          <Defs>
            <LinearGradient id={spotlightGradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={APP_COLORS.gold} stopOpacity={0.26} />
              <Stop offset="48%" stopColor={APP_COLORS.gold} stopOpacity={0.09} />
              <Stop offset="100%" stopColor={APP_COLORS.gold} stopOpacity={0} />
            </LinearGradient>
            <RadialGradient id={lanternGradId} cx="50%" cy="0%" r="65%">
              <Stop offset="0%" stopColor={APP_COLORS.goldPale} stopOpacity={0.24} />
              <Stop offset="100%" stopColor={APP_COLORS.goldPale} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100" height="100" fill={`url(#${spotlightGradId})`} />
          <Rect x="0" y="0" width="100" height="100" fill={`url(#${lanternGradId})`} />
        </Svg>
      </Animated.View>

      <Animated.View pointerEvents="none" style={[styles.indicatorAnchor, indicatorStyle]}>
        <View style={styles.indicatorBar} />
        <Svg
          width={6}
          height={6}
          viewBox="0 0 6 6"
          style={styles.indicatorDiamond}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          <Polygon
            points="3,0.4 5.6,3 3,5.6 0.4,3"
            fill={APP_COLORS.cream}
            stroke={APP_COLORS.gold}
            strokeWidth={0.7}
          />
        </Svg>
      </Animated.View>

      <Animated.View style={[styles.contentWrap, contentStyle]}>
        {children}
      </Animated.View>
    </PlatformPressable>
  );
});

const styles = StyleSheet.create({
  topRimWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
  },
  topInnerShadow: {
    position: "absolute",
    top: 1.5,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: "rgba(0,0,0,0.34)",
  },
  button: {
    position: "relative",
    overflow: "visible",
    borderRadius: 0,
  },
  spotlightWrap: {
    position: "absolute",
    top: -TAB_BAR_TOP_PADDING,
    bottom: -6,
    left: 2,
    right: 2,
  },
  indicatorAnchor: {
    position: "absolute",
    top: -TAB_BAR_TOP_PADDING,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  indicatorBar: {
    width: 36,
    height: 2.5,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: APP_COLORS.goldPale,
    shadowColor: APP_COLORS.gold,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.75,
    shadowRadius: 4,
    elevation: 2,
  },
  indicatorDiamond: {
    marginTop: -2,
  },
  contentWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
});
