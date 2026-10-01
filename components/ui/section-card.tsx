import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, Text, View, type TextStyle } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { APP_COLORS, APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";

/** يلتقط تفضيل تقليل الحركة بالنظام لتعطيل الحركات الزائدة. */
export function useReduceMotion() {
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then(setReduceMotion)
      .catch(() => undefined);
  }, []);
  return reduceMotion;
}

interface SectionCardProps {
  title?: string;
  hint?: string;
  action?: ReactNode;
  /** ترتيب البطاقة للقائمة للدخول المتدرج (يتجاهل بعد 8). */
  index?: number;
  /**
   * تجاوز محاذاة العنوان والتلميح — للمضيفين داخل شجرة RTL غير مثبتة (حسابي)
   * حيث تُمرَّر قيمة rtlTextAlign()، وبقية الشاشات المثبتة ltr لا تمرر شيئًا.
   */
  titleStyle?: TextStyle;
  hintStyle?: TextStyle;
  children: ReactNode;
}

/**
 * بطاقة قسم موحدة لكل الشاشات الثانوية: حاوية بلون الصنوبر وحد ذهبي خفيف،
 * عنوان اختياري، ودخول متدرج خفيف يحترم تقليل الحركة.
 */
export function SectionCard({ title, hint, action, index = 0, titleStyle, hintStyle, children }: SectionCardProps) {
  const reduceMotion = useReduceMotion();
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(250).delay(Math.min(Math.max(index, 0), 8) * 70)}
      style={styles.card}
    >
      {(title || action) && (
        <View style={styles.header}>
          {title ? <Text style={[styles.title, titleStyle]}>{title}</Text> : <View />}
          {action}
        </View>
      )}
      {hint ? <Text style={[styles.hint, hintStyle]}>{hint}</Text> : null}
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: APP_COLORS.pine,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.28)",
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  header: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.xs, marginBottom: SPACING.xs },
  title: { flex: 1, color: APP_COLORS.cream, fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  hint: { color: APP_COLORS.mint, fontSize: 11, lineHeight: 17, textAlign: "right", marginBottom: SPACING.sm, writingDirection: "rtl" },
});
