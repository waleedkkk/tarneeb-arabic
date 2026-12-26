import { type ReactNode } from "react";
import { StyleSheet, Text, View, type TextStyle } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useOptionalGame } from "@/lib/tarneeb/game-context";
import { APP_COLORS, APP_FONTS, APP_SURFACES, SPACING } from "@/lib/tarneeb/theme-tokens";

/** يقرأ تفضيل تقليل الحركة من إعدادات اللعبة (مستقل عن تسريع النظام في أندرويد). */
export function useReduceMotion() {
  return Boolean(useOptionalGame()?.settings.reduceMotion);
}

/** حركة ضغط ملموسة خفيفة على خيط الواجهة لثيمات اللمس مع احترام تقليل الحركة. */
export function useTactilePress(enabled: boolean) {
  const reduceMotion = useReduceMotion();
  const press = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => {
    if (!enabled || reduceMotion) return {};
    return {
      transform: [
        { translateY: press.value * 2 },
        { scale: 1 - press.value * 0.02 },
      ],
    };
  });
  const onPressIn = () => {
    if (!enabled || reduceMotion) return;
    press.value = withTiming(1, { duration: 95, easing: Easing.out(Easing.quad) });
  };
  const onPressOut = () => {
    if (!enabled || reduceMotion) return;
    press.value = withSpring(0, { damping: 14, stiffness: 320, mass: 0.7 });
  };
  return { animatedStyle, onPressIn, onPressOut };
}

interface SectionCardProps {
  title?: string;
  hint?: string;
  action?: ReactNode;
  /** ترتيب البطاقة للقائمة للدخول المتدرج (يتجاهل بعد 8). */
  index?: number;
  /** إبراز البطاقة بحد ذهبي أقوى وظل أعمق. */
  featured?: boolean;
  /**
   * تجاوز محاذاة العنوان والتلميح — للمضيفين داخل شجرة RTL غير مثبتة (حسابي)
   * حيث تُمرَّر قيمة rtlTextAlign()، وبقية الشاشات المثبتة ltr لا تمرر شيئًا.
   */
  titleStyle?: TextStyle;
  hintStyle?: TextStyle;
  children: ReactNode;
}

/**
 * بطاقة قسم موحدة لكل الشاشات الثانوية: تتكيّف مع عائلة التصميم (ملكية بلمعة
 * علوية وحد ذهبي خفيف، أو ملموسة مشمسة بعتبة سفلية ودخول صاعد متدرج).
 */
export function SectionCard({
  title,
  hint,
  action,
  index = 0,
  featured = false,
  titleStyle,
  hintStyle,
  children,
}: SectionCardProps) {
  const reduceMotion = useReduceMotion();
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const clampedIndex = Math.min(Math.max(index, 0), 8);
  const entering = reduceMotion
    ? undefined
    : isTactile
      ? FadeInDown.duration(260).delay(clampedIndex * 65)
      : FadeIn.duration(250).delay(clampedIndex * 70);

  return (
    <Animated.View
      entering={entering}
      style={[
        styles.card,
        {
          backgroundColor: featured ? appTheme.surfaces.cardSurfaceElevated : appTheme.surfaces.cardSurface,
          borderRadius: appTheme.style.cardRadius,
          borderWidth: appTheme.style.cardBorderWidth,
          borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
          borderColor: featured ? appTheme.surfaces.cardBorderStrong : appTheme.style.cardBorderColor,
          borderBottomColor: featured ? appTheme.surfaces.cardBorderStrong : appTheme.style.cardLedgeColor,
          shadowColor: appTheme.surfaces.cardShadow,
        },
        featured && styles.cardFeatured,
        isTactile && (featured ? styles.cardTactileFeatured : styles.cardTactile),
      ]}
    >
      {appTheme.style.showTopSheen ? (
        <View
          pointerEvents="none"
          style={[styles.topSheen, { backgroundColor: appTheme.surfaces.cardTopSheen }, featured && styles.topSheenFeatured]}
        />
      ) : null}
      {(title || action) && (
        <View style={styles.header}>
          {title ? <Text style={[styles.title, { color: appTheme.colors.cream }, titleStyle]}>{title}</Text> : <View />}
          {action}
        </View>
      )}
      {hint ? <Text style={[styles.hint, { color: appTheme.colors.mint }, hintStyle]}>{hint}</Text> : null}
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: APP_SURFACES.cardSurface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
    shadowColor: APP_SURFACES.cardShadow,
    shadowOpacity: 0.34,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
    overflow: "hidden",
  },
  cardFeatured: {
    backgroundColor: APP_SURFACES.cardSurfaceElevated,
    borderColor: APP_SURFACES.cardBorderStrong,
    shadowOpacity: 0.42,
    shadowRadius: 12,
    elevation: 4,
  },
  cardTactile: {
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  cardTactileFeatured: {
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  topSheen: {
    position: "absolute",
    top: 0,
    left: 20,
    right: 20,
    height: 1.2,
    borderRadius: 1,
    backgroundColor: APP_SURFACES.cardTopSheen,
    opacity: 0.72,
  },
  topSheenFeatured: {
    opacity: 1,
  },
  header: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.xs, marginBottom: SPACING.xs },
  title: { flex: 1, color: APP_COLORS.cream, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  hint: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 17, textAlign: "right", marginBottom: SPACING.sm, writingDirection: "rtl" },
});
