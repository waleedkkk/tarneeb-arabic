export type HomeBannerSlot = "announcement" | "promo" | "pwa" | null;

/**
 * يحدد اللافتة العلوية الوحيدة الظاهرة في الرئيسية لضمان بقاء زر «ابدأ اللعب»
 * ظاهرًا دون تمرير على الشاشات الصغيرة:
 * الإعلان الإداري > البطاقة الترويجية > تثبيت التطبيق.
 */
export function resolvePrimaryHomeBanner({
  hasAnnouncement,
  hasPromo,
  hasPwaInstall,
}: {
  hasAnnouncement: boolean;
  hasPromo: boolean;
  hasPwaInstall: boolean;
}): HomeBannerSlot {
  if (hasAnnouncement) return "announcement";
  if (hasPromo) return "promo";
  if (hasPwaInstall) return "pwa";
  return null;
}
