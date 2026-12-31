import { StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import {
  getOnboardingHintTopOffset,
  type OnboardingHintDef,
  type OnboardingHintPlacement,
} from "@/lib/tarneeb/onboarding-hints";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { RoyalSvgIcon } from "./royal-icons";

/**
 * تلميح تفاعلي صغير وغير معطِّل لأول جولة للمبتدئين فقط.
 * يظهر في المساحة المفتوحة أسفل صورة الشريك ولا يحجب الشريط العلوي أو أوراق اليد.
 */
export function OnboardingHintPill({
  hint,
  onDismiss,
  placement = "playing",
}: {
  hint: OnboardingHintDef | null;
  onDismiss: (id: OnboardingHintDef["id"]) => void;
  placement?: OnboardingHintPlacement;
}) {
  const appTheme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: viewportHeight } = useWindowDimensions();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  if (!hint) return null;

  const topOffset = getOnboardingHintTopOffset({
    placement,
    topInset: insets.top,
    viewportHeight,
  });

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: topOffset }]}>
      <View
        accessibilityRole="text"
        accessibilityLabel={`${hint.title}: ${hint.body}`}
        style={[
          styles.pill,
          {
            backgroundColor: appTheme.chrome.hudStrongBg,
            borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
            borderWidth: isTactile ? 1.5 : 1,
            borderBottomWidth: isTactile ? 3.5 : 1,
            shadowColor: appTheme.surfaces.cardShadow,
            shadowOpacity: isTactile ? 0.14 : 0.4,
          },
        ]}
      >
        <View style={[styles.iconWrap, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
          <RoyalSvgIcon name="help" size={15} color={accentText} />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: accentText }]}>{hint.title}</Text>
          <Text style={[styles.body, { color: appTheme.colors.cream }]}>{hint.body}</Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`إغلاق تلميح ${hint.title}`}
          hitSlop={TOUCH_SLOP}
          activeOpacity={0.82}
          onPress={() => onDismiss(hint.id)}
          style={[
            styles.dismissBtn,
            { backgroundColor: appTheme.colors.gold },
            isTactile && { borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: appTheme.style.cardBorderColor },
          ]}
        >
          <Text style={[styles.dismissText, { color: appTheme.colors.night }]}>فهمت</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 156,
    left: 14,
    right: 14,
    zIndex: 80,
    alignItems: "center",
    direction: "ltr",
  },
  pill: {
    width: "100%",
    maxWidth: 376,
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: "rgba(9,34,27,0.94)",
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    shadowColor: APP_COLORS.night,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  iconWrap: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(227,179,65,0.16)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.4)",
    alignItems: "center",
    justifyContent: "center",
  },
  copy: {
    flex: 1,
    gap: 1,
    alignItems: "stretch",
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 11.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  body: {
    color: APP_COLORS.cream,
    fontSize: 11,
    lineHeight: 15.5,
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  dismissBtn: {
    minHeight: 28,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  dismissText: {
    color: APP_COLORS.night,
    fontSize: 11,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
});
