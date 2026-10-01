import { I18nManager, Platform, type ViewStyle, type TextStyle } from "react-native";

/**
 * مصدر حقيقة واحد لاتجاه RTL عبر المنصات:
 * - على Android/iOS (APK): يبقى I18nManager مفعّلًا عبر enableRTL() في app/_layout.tsx
 *   ليضبط محاذاة النصوص وwritingDirection، لكن اتجاه الصفوف يبقى يدويًا عبر
 *   arabicRow() لأن جذور الشاشات تثبّت `direction: "ltr"` (Yoga لا يقلب row تلقائيًا).
 * - على الويب: مستند HTML يحمل dir="rtl" فيقلب CSS المنطقي، وتبقى الصفوف
 *   row-reverse صراحةً ليطابق سلوك الهاتف.
 */
export const isNativeRTL: boolean = I18nManager.isRTL;
export const isWebRTL: boolean =
  Platform.OS === "web" &&
  typeof document !== "undefined" &&
  document.documentElement.dir === "rtl";
export const isRTL: boolean = isNativeRTL || isWebRTL;

/**
 * اتجاه صف عربي يبدأ فيه العنصر الأول من اليمين.
 *
 * يُعيد دائمًا "row-reverse" على كل المنصات، لأن جذور الشاشات في التطبيق
 * (app/(tabs)/* وcomponents/tarneeb/*) تثبّت `direction: "ltr"`.
 *
 * لا نعتمد على I18nManager.isRTL هنا: Yoga يقلب row↔row-reverse فقط حين تكون
 * خاصية `direction` في العقدة هي rtl (ReactCommon/yoga/algorithm/FlexDirection.h
 * → resolveDirection). تفعيل I18nManager.forceRTL على Android لا يغيّر اتجاه
 * عقدة الجذر، لذا كان reliance عليه يقلب الصفوف إلى LTR داخل APK — بينما يبقى
 * الويب (dir="rtl" + row-reverse) سليمًا، فيظهر الخلل في الهاتف فقط.
 * الطاولة (components/tarneeb/table.tsx) جزيرة LTR مقصودة ولا تستخدم هذه الدالة.
 */
export function arabicRow(): ViewStyle["flexDirection"] {
  return "row-reverse";
}

/** محاذاة نص بداية السطر العربي: يمين. */
export function startAlign(): TextStyle["textAlign"] {
  return "right";
}

/** اتجاه كتابة السطر العربي — يبقى rtl صراحةً لضمان سلوك المخطوط. */
export function rtlText(): TextStyle["writingDirection"] {
  return "rtl";
}

/**
 * محاذاة يمين تتفق عليها المنصتان داخل شجرة RTL غير مثبتة (حسابي والنوافذ).
 *
 * السبب: React Native على Android يقلب textAlign يمين↔يسار تلقائيًا متى كانت
 * YogaDirection للعقدة RTL (ReactBaseTextShadowNode.getTextAlign)، بينما الويب
 * لا يقلب أبدًا — فـ textAlign: "right" الحرفية تظهر يسارًا في APK فقط.
 * بإعادة "left" على الأصلي ينقلب ثانيةً إلى يمين، وعلى الويب تبقى "right".
 *
 * يُستخدم فقط داخل الشجرات التي ترث RTL (لا تثبّت direction ltr). داخل الشجرات
 * المثبتة ltr تبقى القيمة الحرفية "right" صحيحة على المنصتين ولا تُمس.
 */
export function rtlTextAlign(): "left" | "right" {
  return Platform.OS === "web" ? "right" : "left";
}
