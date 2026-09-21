/**
 * بوابة تركيب الويب (نقي — بلا React).
 *
 * التصدير الساكن (`expo export --platform web`) يولّد HTML فارغًا تقريبًا
 * (حدّ Suspense فارغ)، بينما أول رندر للعميل يبني الشجرة كاملة — هذا
 * الفرق هو سبب خطأ React #419 (hydration mismatch) في كل تحميل.
 *
 * القاعدة: على الويب لا تُرسم الشجرة إلا بعد التركيب (useEffect)، فيتطابق
 * أول رندر للعميل مع HTML الخادم الفارغ، ثم تُبنى الواجهة من جهة العميل
 * فقط. على الأصلي (native) لا يوجد hydration أصلًا فيُسمح فورًا.
 */

/** قرار نقي قابل للاختبار: هل يُسمح برسم شجرة التطبيق؟ */
export function resolveWebMountGate(platformOS: string, mounted: boolean): boolean {
  if (platformOS !== "web") return true;
  return mounted;
}
