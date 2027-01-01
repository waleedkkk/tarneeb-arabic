import { Platform, useWindowDimensions } from "react-native";

/** أقصى عرض لإطار اللعب العمودي على شاشات سطح المكتب في الويب. */
export const DESKTOP_FRAME_MAX_WIDTH = 460;

/** عتبة تفعيل إطار سطح المكتب على الويب؛ ما يساويها أو يقل عنها يبقى ممتدًا بالكامل. */
export const DESKTOP_FRAME_BREAKPOINT = 520;

/** عنوان تبويب المتصفح الموحّد لجميع شاشات طرنيب على الويب. */
export const WEB_DOCUMENT_TITLE = "طرنيب — لعبة الورق العربية";

const SAFE_FALLBACK_WIDTH = 360;

/**
 * يحسب العرض الفعّال للتخطيط وهل يجب تأطير التطبيق داخل عمود سطح المكتب.
 * - Android / iOS: يعيد العرض الخام دائمًا دون تأطير.
 * - الويب (<= 520px): يبقي الهواتف ممتدة من الحافة إلى الحافة دون تأطير.
 * - الويب (> 520px): يقيّد العرض عند 460px مع isDesktopFramed = true.
 * - القيم غير الصالحة (<= 0 أو NaN / غير منتهية): يعيد 360px آمنًا دون تأطير.
 */
export function resolveEffectiveViewportWidth(
  rawWidth: number,
  platformOS: string,
): { width: number; isDesktopFramed: boolean } {
  if (!Number.isFinite(rawWidth) || rawWidth <= 0) {
    return { width: SAFE_FALLBACK_WIDTH, isDesktopFramed: false };
  }
  if (platformOS === "web" && rawWidth > DESKTOP_FRAME_BREAKPOINT) {
    return { width: DESKTOP_FRAME_MAX_WIDTH, isDesktopFramed: true };
  }
  return { width: rawWidth, isDesktopFramed: false };
}

/**
 * خطاف الأبعاد الفعّالة: يعيد العرض الفعّال (مقيّدًا بـ 460px على ويب سطح المكتب)
 * مع ارتفاع النافذة وعلم التأطير لتتناغم حسابات المروحة والطاولة والمزايدة مع الإطار.
 */
export function useEffectiveViewportWidth(): {
  width: number;
  height: number;
  isDesktopFramed: boolean;
} {
  const { width: rawWidth, height } = useWindowDimensions();
  const { width, isDesktopFramed } = resolveEffectiveViewportWidth(rawWidth, Platform.OS);
  return { width, height, isDesktopFramed };
}

/**
 * نمط تأطير مشترك لحاويات نوافذ Modal المبوّبة على الويب حتى لا تتمدد
 * الأوراق والبطاقات المنبثقة خارج عمود 460px على شاشات سطح المكتب.
 * على Android وiOS يعيد undefined فلا يغيّر سلوك المنصات الأصلية.
 */
export const WEB_MODAL_SHEET_FRAME =
  Platform.OS === "web"
    ? {
        width: "100%" as const,
        maxWidth: DESKTOP_FRAME_MAX_WIDTH,
        alignSelf: "center" as const,
      }
    : undefined;

/**
 * نوع حركة Modal الآمن على الويب: يتجنّب `slide` في react-native-web لأنه يثبّت
 * `transform: translateY(0%)` بشكل دائم على الحاوية الثابتة ويسبّب بطء التمرير
 * وتشوه البلاطات الرسومية (GPU tile glitches) على Chrome Android.
 * على Android وiOS الأصليين يبقى `"slide"` كما هو.
 */
export const WEB_SAFE_MODAL_ANIMATION: "fade" | "slide" =
  Platform.OS === "web" ? "fade" : "slide";

