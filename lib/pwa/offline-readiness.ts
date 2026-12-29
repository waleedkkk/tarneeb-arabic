import { isBrowser } from "./install-policy";

export type PrecacheWorkerStatus = "idle" | "caching" | "partial" | "ready";
export type OfflineReadinessState = "checking" | "ready" | "caching" | "partial" | "unsupported";

export interface PrecacheSnapshot {
  status: PrecacheWorkerStatus;
  cached: number;
  total: number;
}

export interface OfflineReadinessViewModel {
  status: OfflineReadinessState;
  cached: number;
  total: number;
  persisted: boolean | null;
  installed: boolean;
}

export interface OfflineReadinessCopy {
  badgeLabel: string;
  summary: string;
  installLabel: string;
  storageLabel: string;
  actionLabel: string | null;
  isReady: boolean;
}

/**
 * تنسيق النصوص العربية لحالة الجاهزية أوفلاين (دالة نقية قابلة للاختبار في Node).
 */
export function formatOfflineReadinessCopy(model: OfflineReadinessViewModel): OfflineReadinessCopy {
  const pct =
    model.total > 0 ? Math.min(100, Math.round((model.cached / model.total) * 100)) : 0;

  let badgeLabel = "جارٍ التحقق…";
  let summary = "نفحص ملفات اللعبة المحفوظة على جهازك للعب بدون إنترنت.";
  let actionLabel: string | null = null;
  let isReady = false;

  if (model.status === "ready") {
    badgeLabel = "جاهز للعب بدون إنترنت ✓";
    summary =
      model.total > 0
        ? `تم حفظ ${model.cached} من ${model.total} ملفًا أساسيًا — يمكنك اللعب الفردي والألغاز بدون إنترنت.`
        : "ملفات اللعبة الأساسية محفوظة على جهازك وجاهزة للعب بدون إنترنت.";
    actionLabel = model.persisted === false ? "تفعيل حماية التخزين" : null;
    isReady = true;
  } else if (model.status === "caching") {
    badgeLabel = model.total > 0 ? `جارٍ الحفظ (${pct}%)…` : "جارٍ حفظ الملفات…";
    summary =
      model.total > 0
        ? `تم حفظ ${model.cached} من ${model.total} ملفًا في الخلفية لفتح فوري ولعب بدون إنترنت.`
        : "يُكمِل التطبيق حفظ الأوراق والأصوات في الخلفية.";
    actionLabel = null;
  } else if (model.status === "partial") {
    badgeLabel =
      model.total > 0 ? `محفوظ جزئيًا (${model.cached}/${model.total})` : "محفوظ جزئيًا";
    summary = "بعض ملفات اللعبة لم تُحفظ بعد (قد تكون على وضع توفير البيانات). يمكنك استكمالها الآن بضغطة واحدة.";
    actionLabel = "تجهيز كل الملفات أوفلاين الآن";
  } else if (model.status === "unsupported") {
    badgeLabel = "وضع المتصفح العادي";
    summary = "هذا المتصفح لا يفعّل التخزين الكامل بدون إنترنت حاليًا، لكن اللعبة تعمل بسلاسة مع الاتصال.";
    actionLabel = null;
  } else {
    actionLabel = null;
  }

  const installLabel = model.installed ? "مثبّت كتطبيق ✓" : "يعمل من المتصفح";
  const storageLabel =
    model.persisted === true
      ? "محمي من المسح التلقائي ✓"
      : model.persisted === false
        ? "تخزين المتصفح القياسي"
        : "يديره المتصفح تلقائيًا";

  return {
    badgeLabel,
    summary,
    installLabel,
    storageLabel,
    actionLabel,
    isReady,
  };
}

function getStorageManager(): StorageManager | null {
  if (!isBrowser()) return null;
  try {
    const storage = window.navigator.storage;
    return storage ?? null;
  } catch {
    return null;
  }
}

/** قراءة حالة حماية التخزين الحالية دون طلب صلاحية جديدة. */
export async function getPersistedStorageState(): Promise<boolean | null> {
  const storage = getStorageManager();
  if (!storage || typeof storage.persisted !== "function") return null;
  try {
    return await storage.persisted();
  } catch {
    return null;
  }
}

/**
 * طلب تخزين دائم (Persistent Storage) لحماية كاش اللعبة من المسح التلقائي عند امتلاء الجهاز.
 * آمن تمامًا على SSR وReact Native والمتصفحات غير الداعمة.
 */
export async function requestPersistentStorage(): Promise<boolean | null> {
  const storage = getStorageManager();
  if (!storage || typeof storage.persist !== "function") return null;
  try {
    if (typeof storage.persisted === "function") {
      const already = await storage.persisted();
      if (already) return true;
    }
    return await storage.persist();
  } catch {
    return null;
  }
}

async function getActiveServiceWorker(): Promise<ServiceWorker | null> {
  if (!isBrowser()) return null;
  try {
    if (!("serviceWorker" in window.navigator)) return null;
    if (window.navigator.serviceWorker.controller) {
      return window.navigator.serviceWorker.controller;
    }
    const registration = await window.navigator.serviceWorker.getRegistration();
    return registration?.active ?? null;
  } catch {
    return null;
  }
}

/**
 * يطلب من Service Worker استكمال تحميل ملفات اللعبة في الخلفية فورًا.
 * تمرير `force: true` يتجاوز توقف Save-Data عند طلب اللاعب صراحةً أو لحظة التثبيت.
 */
export async function triggerFullPrecache(force = false): Promise<boolean> {
  const worker = await getActiveServiceWorker();
  if (!worker) return false;
  try {
    worker.postMessage({ type: "PRECACHE_ASSETS", force });
    return true;
  } catch {
    return false;
  }
}

function isPrecacheSnapshot(value: unknown): value is PrecacheSnapshot {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const validStatus =
    v.status === "idle" || v.status === "caching" || v.status === "partial" || v.status === "ready";
  return validStatus && typeof v.cached === "number" && typeof v.total === "number";
}

/** الاستعلام عن حالة التحميل الخلفي من الـ Service Worker عبر MessageChannel. */
export async function queryPrecacheStatus(timeoutMs = 2500): Promise<PrecacheSnapshot | null> {
  const worker = await getActiveServiceWorker();
  if (!worker || typeof MessageChannel === "undefined") return null;
  return new Promise<PrecacheSnapshot | null>((resolve) => {
    let settled = false;
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, timeoutMs);
    channel.port1.onmessage = (event: MessageEvent) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(isPrecacheSnapshot(event.data) ? event.data : null);
    };
    try {
      worker.postMessage({ type: "GET_PRECACHE_STATUS" }, [channel.port2]);
    } catch {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

/** الاشتراك بتحديثات تقدم الحفظ الخلفي القادمة من الـ Service Worker. */
export function subscribePrecacheStatus(listener: (snapshot: PrecacheSnapshot) => void): () => void {
  if (!isBrowser()) return () => {};
  try {
    if (!("serviceWorker" in window.navigator)) return () => {};
    const handler = (event: MessageEvent) => {
      if (event.data?.type === "PRECACHE_STATUS" && isPrecacheSnapshot(event.data)) {
        listener({
          status: event.data.status,
          cached: event.data.cached,
          total: event.data.total,
        });
      }
    };
    window.navigator.serviceWorker.addEventListener("message", handler);
    return () => {
      window.navigator.serviceWorker.removeEventListener("message", handler);
    };
  } catch {
    return () => {};
  }
}
