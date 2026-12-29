export type TabPreloadRoute = "/" | "/settings" | "/stats" | "/rules" | "/account";

/** مهلة أولية قصيرة بعد رسم الشاشة الرئيسية قبل بدء تسخين التبويبات الأخرى. */
export const TAB_PRELOAD_INITIAL_DELAY_MS = 280;
/** فاصل زمني بين كل تبويب وآخر لتجنّب أي تجمّد في الخيط الرئيسي أثناء التركيب المسبق. */
export const TAB_PRELOAD_STAGGER_MS = 150;

const CANONICAL_TAB_ORDER: readonly TabPreloadRoute[] = [
  "/settings",
  "/stats",
  "/rules",
  "/account",
  "/",
];

/** تحويل أي مسار تبويب إلى مسار قياسي قابل للتحميل المسبق، أو null لغير التبويبات. */
export function normalizeTabPreloadRoute(href?: string | null): TabPreloadRoute | null {
  if (!href || typeof href !== "string") return null;
  const clean = href.split(/[?#]/)[0]?.replace(/\/+$/, "") || "/";
  if (clean === "/" || clean === "/index" || clean === "/(tabs)" || clean === "/(tabs)/index") {
    return "/";
  }
  if (clean === "/settings" || clean === "/(tabs)/settings") return "/settings";
  if (clean === "/stats" || clean === "/(tabs)/stats") return "/stats";
  if (clean === "/rules" || clean === "/(tabs)/rules") return "/rules";
  if (clean === "/account" || clean === "/(tabs)/account") return "/account";
  return null;
}

/**
 * يعيد قائمة التبويبات المرئية المطلوب تجهيز هياكلها مسبقًا، باستثناء التبويب المفتوح حاليًا
 * والتبويبات المخفية عبر إعدادات الإدارة.
 */
export function resolveTabPreloadRoutes({
  currentPathname,
  showStatsTab,
  showRulesTab,
}: {
  currentPathname?: string | null;
  showStatsTab: boolean;
  showRulesTab: boolean;
}): TabPreloadRoute[] {
  const active = normalizeTabPreloadRoute(currentPathname) ?? "/";
  return CANONICAL_TAB_ORDER.filter((route) => {
    if (route === active) return false;
    if (route === "/stats" && !showStatsTab) return false;
    if (route === "/rules" && !showRulesTab) return false;
    return true;
  });
}

/** احترام وضع توفير البيانات والشبكات البطيئة جدًا قبل التحميل التلقائي في الخلفية. */
export function shouldSkipAutoTabPreload(): boolean {
  if (typeof navigator === "undefined") return false;
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (!connection) return false;
  if (connection.saveData) return true;
  return connection.effectiveType === "2g" || connection.effectiveType === "slow-2g";
}

interface IdleHost {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
}

/**
 * يجدول التحميل والتركيب المسبق للتبويبات واحدًا تلو الآخر بعد استقرار الإطار الأول،
 * ويعيد دالة تنظيف لإلغاء المواعيد المتبقية عند تفكيك المكوّن.
 */
export function scheduleStaggeredTabPreload(
  routes: readonly TabPreloadRoute[],
  preload: (route: TabPreloadRoute) => void,
  options: {
    initialDelayMs?: number;
    staggerMs?: number;
    useIdleCallback?: boolean;
  } = {},
): () => void {
  if (routes.length === 0) return () => {};
  const initialDelayMs = options.initialDelayMs ?? TAB_PRELOAD_INITIAL_DELAY_MS;
  const staggerMs = options.staggerMs ?? TAB_PRELOAD_STAGGER_MS;
  const useIdle = options.useIdleCallback ?? true;

  let cancelled = false;
  let index = 0;
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let idleId: number | null = null;
  const host = (typeof window !== "undefined" ? window : globalThis) as unknown as IdleHost;

  const clearScheduled = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (idleId !== null && typeof host.cancelIdleCallback === "function") {
      host.cancelIdleCallback(idleId);
      idleId = null;
    }
  };

  const runNext = () => {
    if (cancelled || index >= routes.length) return;
    const target = routes[index];
    index += 1;
    try {
      preload(target);
    } catch {
      // لا يُفشل تعثر تبويب واحد تسخين بقية التبويبات
    }
    if (!cancelled && index < routes.length) {
      timerId = setTimeout(scheduleStep, staggerMs);
    }
  };

  const scheduleStep = () => {
    if (cancelled || index >= routes.length) return;
    if (useIdle && typeof host.requestIdleCallback === "function") {
      idleId = host.requestIdleCallback(
        () => {
          idleId = null;
          runNext();
        },
        { timeout: 600 },
      );
      return;
    }
    runNext();
  };

  timerId = setTimeout(scheduleStep, initialDelayMs);

  return () => {
    cancelled = true;
    clearScheduled();
  };
}
