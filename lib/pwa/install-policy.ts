/**
 * سياسة عرض بانر تثبيت PWA — دوال نقية بلا window حتى تُختبر في Node.
 * أي وصول للمتصفح (localStorage/matchMedia) يتم عبر الدوال المغلفة هنا
 * مع حماية try/catch وفحص typeof window (أمان SSR).
 */

export const PWA_DISMISS_KEY = "tarneeb_pwa_install_dismissed";
/** يُكتب عند التثبيت المؤكد — بعده لا بانر أبدًا في تبويبات المتصفح. */
export const PWA_INSTALLED_KEY = "tarneeb_pwa_installed";
/** مهلة عدم الإزعاج بعد رفض المستخدم: 3 أيام. */
export const PWA_DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000;

export interface InstallBannerInput {
  isInstalled: boolean;
  /** ثُبّت سابقًا (appinstalled أو قبول native) — يُخفي البانر دائمًا. */
  hasInstalledFlag?: boolean;
  /** التُقط حدث beforeinstallprompt (Android/Chromium). */
  canPrompt: boolean;
  /** جهاز iOS/iPadOS (بلا حدث تثبيت — تعليمات يدوية بدل الزر). */
  isIos: boolean;
  /** أندرويد بلا حدث بعد (كروم يؤخره حتى تفاعل المستخدم). */
  isAndroid?: boolean;
  /** الـService Worker مسجل فعلًا — إشارة قابلية التثبيت الحقيقية. */
  swRegistered?: boolean;
  dismissedAt: number | null;
  now: number;
}

export type InstallBannerMode = "prompt" | "ios" | "menu";

/**
 * أي وضع نعرض؟ null = مخفي.
 * - prompt: حدث التثبيت متاح — زر تثبيت مباشر.
 * - ios: تعليمات «مشاركة ← إضافة للرئيسية».
 * - menu: أندرويد + SW مسجل لكن الحدث لم يصل بعد (كروم يؤجله لما بعد
 *   التفاعل) — نرشد المستخدم لقائمة المتصفح ⋮ ← «تثبيت التطبيق» بدل زر ميت.
 */
export function resolveBannerMode(input: InstallBannerInput): InstallBannerMode | null {
  if (input.isInstalled || input.hasInstalledFlag === true) return null;
  if (input.canPrompt) return "prompt";
  if (input.isIos) return "ios";
  if (input.isAndroid === true && input.swRegistered === true) return "menu";
  return null;
}

/** هل نعرض بانر التثبيت؟ لا إزعاج: مثبت أو مرفوض حديثًا = مخفي. */
export function shouldShowInstallBanner(input: InstallBannerInput): boolean {
  if (
    input.dismissedAt !== null &&
    input.now - input.dismissedAt < PWA_DISMISS_COOLDOWN_MS
  ) {
    return false;
  }
  return resolveBannerMode(input) !== null;
}

export function isBrowser(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const w = window as unknown as {
      navigator?: { product?: unknown };
      addEventListener?: unknown;
      localStorage?: unknown;
    };
    // React Native يُعرّف window عالميًا (global.window = global) — لكنه ليس
    // متصفحًا: navigator.product = "ReactNative" ولا واجهات ويب حقيقية.
    // الاعتماد على typeof window وحده أسقط التطبيق على الأصلي (كان يستدعي
    // window.addEventListener غير الموجودة لحظة التركيب).
    if (w.navigator?.product === "ReactNative") return false;
    if (typeof w.addEventListener !== "function") return false;
    if (typeof w.localStorage === "undefined") return false;
  } catch {
    return false;
  }
  return true;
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

/** كشف أندرويد من UA. */
export function detectAndroid(userAgent?: string): boolean {
  const ua = (userAgent ?? (isBrowser() ? window.navigator.userAgent : "")).toLowerCase();
  return /android/.test(ua);
}

/** هل الـService Worker مسجل؟ إشارة قابلية التثبيت عندما يتأخر حدث المتصفح. */
export async function detectSwRegistered(): Promise<boolean> {
  if (!isBrowser()) return false;
  try {
    if (!("serviceWorker" in window.navigator)) return false;
    const registration = await window.navigator.serviceWorker.getRegistration();
    return registration !== undefined;
  } catch {
    return false;
  }
}

export function readInstalledFlag(): boolean {
  if (!isBrowser()) return false;
  try {
    return window.localStorage.getItem(PWA_INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeInstalledFlag(): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(PWA_INSTALLED_KEY, "1");
  } catch {
    // بلا كسر — أسوأ الحالات عودة البانر فقط.
  }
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
