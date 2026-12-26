import { type ReactNode } from "react";
import { StyleSheet, Text, View, type TextStyle } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useOptionalGame } from "@/lib/tarneeb/game-context";
import { APP_COLORS, APP_FONTS, APP_SURFACES, SPACING } from "@/lib/tarneeb/theme-tokens";

/** يقرأ تفضيل تقليل الحركة من إعدادات اللعبة (مستقل عن تسريع النظام في أندرويد). */
export function useReduceMotion() {
  return Boolean(useOptionalGame()?.settings.reduceMotion);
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
 * بطاقة قسم موحدة لكل الشاشات الثانوية: سطح ملكي نصف شفاف بحد ذهبي خفيف
 * ولمعة علوية، عنوان اختياري، ودخول متدرج خفيف يحترم تقليل الحركة.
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
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(250).delay(Math.min(Math.max(index, 0), 8) * 70)}
      style={[
        styles.card,
        {
          backgroundColor: featured ? appTheme.surfaces.cardSurfaceElevated : appTheme.surfaces.cardSurface,
          borderColor: featured ? appTheme.surfaces.cardBorderStrong : appTheme.surfaces.cardBorder,
          shadowColor: appTheme.surfaces.cardShadow,
        },
        featured && styles.cardFeatured,
        featured && {
          backgroundColor: appTheme.surfaces.cardSurfaceElevated,
          borderColor: appTheme.surfaces.cardBorderStrong,
        },
      ]}
    >
      <View
        pointerEvents="none"
        style={[styles.topSheen, { backgroundColor: appTheme.surfaces.cardTopSheen }, featured && styles.topSheenFeatured]}
      />
      {(title || action) && (
        <View style={styles.header}>
          {title ? <Text style={[styles.title, titleStyle]}>{title}</Text> : <View />}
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
