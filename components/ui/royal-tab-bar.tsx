import { memo, useEffect, useId } from "react";
import { Platform, StyleSheet, View } from "react-native";
import type { BottomTabBarButtonProps } from "@react-navigation/bottom-tabs";
import { PlatformPressable } from "@react-navigation/elements";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
  TAB_BAR_CAPSULE_SIDE_INSET,
  TAB_BAR_TOP_PADDING,
  getFloatingCapsuleBottomInset,
} from "@/lib/tarneeb/tab-bar";

function useSafeSvgId(prefix: string): string {
  const raw = useId();
  return `${prefix}_${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/**
 * خلفية شريط التبويب السفلي:
 * - في الوضع المدمج الملكي: مخمل عميق متدرج مع خط علوي ذهبي مصقول.
 * - في وضع الكبسولة العائمة: شريط مشمس يحتضن كبسولة خزفية بإطار ملموس وحافة سفلية ثلاثية الأبعاد.
 */
export const RoyalTabBarBackground = memo(function RoyalTabBarBackground() {
  const appTheme = useAppTheme();
  const insets = useSafeAreaInsets();
  const bgGradId = useSafeSvgId("tabBgGrad");
  const veilGradId = useSafeSvgId("tabVeilGrad");
  const rimGradId = useSafeSvgId("tabRimGrad");

  if (appTheme.style.tabBarVariant === "floating-capsule") {
    const safeBottom = Platform.OS === "web" ? 10 : Math.max(insets.bottom, 8);
    const capsuleBottom = getFloatingCapsuleBottomInset(safeBottom);
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: appTheme.colors.ink }]}
      >
        <View
          style={[
            styles.floatingCapsule,
            {
              left: TAB_BAR_CAPSULE_SIDE_INSET,
              right: TAB_BAR_CAPSULE_SIDE_INSET,
              bottom: capsuleBottom,
              backgroundColor: appTheme.chrome.tabBarTop,
              borderColor: appTheme.style.cardBorderColor,
              borderBottomColor: appTheme.style.cardLedgeColor,
              shadowColor: appTheme.style.cardBorderColor,
            },
          ]}
        />
      </View>
    );
  }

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
            <Stop offset="0%" stopColor={appTheme.colors.gold} stopOpacity={0.07} />
            <Stop offset="35%" stopColor={appTheme.colors.gold} stopOpacity={0} />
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
              <Stop offset="0%" stopColor={appTheme.colors.gold} stopOpacity={0.28} />
              <Stop offset="25%" stopColor={appTheme.colors.gold} stopOpacity={0.82} />
              <Stop offset="50%" stopColor={appTheme.colors.goldPale} stopOpacity={0.95} />
              <Stop offset="75%" stopColor={appTheme.colors.gold} stopOpacity={0.82} />
              <Stop offset="100%" stopColor={appTheme.colors.gold} stopOpacity={0.28} />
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
 * زر التبويب:
 * يحتفظ بسلوك PlatformPressable الأصلي (الروابط على الويب، وإتاحة الوصول،
 * والضغط) مع هالة ذهبية ومؤشر علوي للثيمات الملكية، أو كبسولة صلبة مرتدة لوضع الكبسولة العائمة.
 */
export type RoyalTabBarButtonProps = BottomTabBarButtonProps & {
  onPreload?: () => void;
};

export const RoyalTabBarButton = memo(function RoyalTabBarButton({
  style,
  children,
  onPressIn,
  onPressOut,
  onPreload,
  ...rest
}: RoyalTabBarButtonProps) {
  const appTheme = useAppTheme();
  const isFloatingCapsule = appTheme.style.tabBarVariant === "floating-capsule";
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
    focusProgress.value = withSpring(
      focused ? 1 : 0,
      isFloatingCapsule
        ? { damping: 14, stiffness: 250, mass: 0.8 }
        : { damping: 18, stiffness: 230, mass: 0.9 },
    );
  }, [focusProgress, focused, isFloatingCapsule, reduceMotion]);

  const spotlightStyle = useAnimatedStyle(() => ({
    opacity: focusProgress.value,
  }));

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: focusProgress.value,
    transform: [{ scaleX: 0.35 + focusProgress.value * 0.65 }],
  }));

  const activePillStyle = useAnimatedStyle(() => ({
    opacity: focusProgress.value,
    transform: [
      { scale: 0.85 + focusProgress.value * 0.15 },
    ],
  }));

  const contentStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: (isFloatingCapsule ? -2 : -1.5) * focusProgress.value },
      { scale: pressScale.value * (1 + (isFloatingCapsule ? 0.025 : 0.03) * focusProgress.value) },
    ],
  }));

  return (
    <PlatformPressable
      {...rest}
      style={[style, styles.button]}
      onPressIn={(event) => {
        if (!focused) {
          onPreload?.();
        }
        onPressIn?.(event);
        if (!reduceMotion) {
          pressScale.value = withTiming(isFloatingCapsule ? 0.93 : 0.94, { duration: 90 });
        }
      }}
      onPressOut={(event) => {
        onPressOut?.(event);
        if (!reduceMotion) {
          pressScale.value = withSpring(1, isFloatingCapsule ? { damping: 13, stiffness: 280 } : { damping: 16, stiffness: 260 });
        } else {
          pressScale.value = 1;
        }
      }}
    >
      {isFloatingCapsule ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activePill,
            { backgroundColor: appTheme.style.tabActivePillBg },
            activePillStyle,
          ]}
        />
      ) : (
        <>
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
                  <Stop offset="0%" stopColor={appTheme.colors.gold} stopOpacity={0.26} />
                  <Stop offset="48%" stopColor={appTheme.colors.gold} stopOpacity={0.09} />
                  <Stop offset="100%" stopColor={appTheme.colors.gold} stopOpacity={0} />
                </LinearGradient>
                <RadialGradient id={lanternGradId} cx="50%" cy="0%" r="65%">
                  <Stop offset="0%" stopColor={appTheme.colors.goldPale} stopOpacity={0.24} />
                  <Stop offset="100%" stopColor={appTheme.colors.goldPale} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="100" height="100" fill={`url(#${spotlightGradId})`} />
              <Rect x="0" y="0" width="100" height="100" fill={`url(#${lanternGradId})`} />
            </Svg>
          </Animated.View>

          <Animated.View pointerEvents="none" style={[styles.indicatorAnchor, indicatorStyle]}>
            <View
              style={[
                styles.indicatorBar,
                {
                  backgroundColor: appTheme.colors.goldPale,
                  shadowColor: appTheme.colors.gold,
                },
              ]}
            />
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
                fill={appTheme.colors.cream}
                stroke={appTheme.colors.gold}
                strokeWidth={0.7}
              />
            </Svg>
          </Animated.View>
        </>
      )}

      <Animated.View style={[styles.contentWrap, isFloatingCapsule && styles.floatingContentWrap, contentStyle]}>
        {children}
      </Animated.View>
    </PlatformPressable>
  );
});

const styles = StyleSheet.create({
  floatingCapsule: {
    position: "absolute",
    top: 4,
    borderRadius: 28,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  activePill: {
    position: "absolute",
    top: 1,
    bottom: 4,
    left: 2,
    right: 2,
    borderRadius: 22,
  },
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
  floatingContentWrap: {
    marginBottom: 2,
  },
});
