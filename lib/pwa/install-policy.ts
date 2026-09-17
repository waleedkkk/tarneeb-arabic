/**
 * سياسة عرض بانر تثبيت PWA — دوال نقية بلا window حتى تُختبر في Node.
 * أي وصول للمتصفح (localStorage/matchMedia) يتم عبر الدوال المغلفة هنا
 * مع حماية try/catch وفحص typeof window (أمان SSR).
 */

export const PWA_DISMISS_KEY = "tarneeb_pwa_install_dismissed";
/** مهلة عدم الإزعاج بعد رفض المستخدم: 14 يومًا. */
export const PWA_DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;

export interface InstallBannerInput {
  isInstalled: boolean;
  /** التُقط حدث beforeinstallprompt (Android/Chromium). */
  canPrompt: boolean;
  /** جهاز iOS/iPadOS (بلا حدث تثبيت — تعليمات يدوية بدل الزر). */
  isIos: boolean;
  dismissedAt: number | null;
  now: number;
}

/** هل نعرض بانر التثبيت؟ لا إزعاج: مثبت أو مرفوض حديثًا = مخفي. */
export function shouldShowInstallBanner(input: InstallBannerInput): boolean {
  if (input.isInstalled) return false;
  if (
    input.dismissedAt !== null &&
    input.now - input.dismissedAt < PWA_DISMISS_COOLDOWN_MS
  ) {
    return false;
  }
  if (input.canPrompt) return true;
  if (input.isIos) return true;
  return false;
}

export function isBrowser(): boolean {
  return typeof window !== "undefined";
}

/** كشف وضع standalone (فتح من الأيقونة المثبتة) + navigator.standalone الخاص بـ iOS. */
export function detectInstalled(): boolean {
  if (!isBrowser()) return false;
  try {
    if (typeof window.matchMedia === "function") {
      if (window.matchMedia("(display-mode: standalone)").matches) return true;
      if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
    }
    const nav = window.navigator as Navigator & { standalone?: boolean };
    if (nav.standalone === true) return true;
  } catch {
    return false;
  }
  return false;
}

/** كشف iOS/iPadOS من UA (مع iPad بنمط Mac باللمس). */
export function detectIos(userAgent?: string, hasTouch?: boolean): boolean {
  const ua = (userAgent ?? (isBrowser() ? window.navigator.userAgent : "")).toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return true;
  if (/mac/.test(ua) && (hasTouch ?? (isBrowser() && window.navigator.maxTouchPoints > 1))) {
    return true;
  }
  return false;
}

export function readDismissedAt(): number | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(PWA_DISMISS_KEY);
    if (raw === null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeDismissedAt(now: number): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(PWA_DISMISS_KEY, String(now));
  } catch {
    // التخزين المحلي قد يكون محظورًا — البانر سيظهر مجددًا لكن بلا كسر.
  }
}
