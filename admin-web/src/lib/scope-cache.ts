import type { AdminDataScope } from "../../../components/admin/admin-format";

/**
 * أعمار الكاش داخل متصفح المشرف لكل نطاق بيانات (بالملي ثانية):
 * - الغرف النشطة قصيرة جدًا (15ث) لأنها بيانات لحظية.
 * - اللاعبون وسجل التدقيق 45ث، والتحليلات 60ث.
 * - الإعدادات والوسائط والموسيقى والمواسم وسجل النسخ 3 دقائق (مع إبطال فوري عند أي تعديل).
 */
export const ADMIN_SCOPE_TTL_MS: Record<AdminDataScope, number> = {
  rooms: 15_000,
  users: 45_000,
  audit: 45_000,
  analytics: 60_000,
  config: 180_000,
  seasons: 180_000,
  history: 180_000,
  music: 180_000,
  media: 180_000,
};

export type ScopeFreshness = "miss" | "stale" | "fresh";

export function getScopeFreshness(
  loadedAt: number | undefined,
  scope: AdminDataScope,
  nowMs = Date.now(),
): ScopeFreshness {
  if (typeof loadedAt !== "number" || !Number.isFinite(loadedAt) || loadedAt <= 0) {
    return "miss";
  }
  const ttl = ADMIN_SCOPE_TTL_MS[scope] ?? 60_000;
  return nowMs - loadedAt < ttl ? "fresh" : "stale";
}

export function planScopeLoad(
  requestedScopes: readonly AdminDataScope[],
  loadedAtMap: ReadonlyMap<AdminDataScope, number>,
  inFlight: ReadonlySet<AdminDataScope>,
  options?: { force?: boolean; nowMs?: number },
): {
  toFetch: AdminDataScope[];
  /** true عندما تكون كل النطاقات المطلوبة محمّلة سابقًا (تحديث صامت بالخلفية SWR بلا وميض تحميل). */
  isBackgroundRevalidate: boolean;
} {
  const nowMs = options?.nowMs ?? Date.now();
  const force = Boolean(options?.force);
  const unique = Array.from(new Set(requestedScopes));
  const toFetch: AdminDataScope[] = [];
  let hasMiss = false;

  for (const scope of unique) {
    if (inFlight.has(scope)) continue;
    const freshness = getScopeFreshness(loadedAtMap.get(scope), scope, nowMs);
    if (force || freshness !== "fresh") {
      toFetch.push(scope);
      if (freshness === "miss") hasMiss = true;
    }
  }

  return {
    toFetch,
    isBackgroundRevalidate: !force && toFetch.length > 0 && !hasMiss,
  };
}

/** حساب أقدم وقت تحديث عبر النطاقات التابعة للتبويب النشط. */
export function getTabLastUpdatedAt(
  scopes: readonly AdminDataScope[],
  timestamps: Readonly<Partial<Record<AdminDataScope, number>>>,
): number | null {
  let oldest: number | null = null;
  for (const scope of scopes) {
    const ts = timestamps[scope];
    if (typeof ts !== "number" || ts <= 0) continue;
    if (oldest === null || ts < oldest) oldest = ts;
  }
  return oldest;
}

/** نص عربي مختصر لعمر آخر تحديث («الآن»، «قبل 12ث»، «قبل 3د»). */
export function formatUpdatedAgoArabic(updatedAt: number | null, nowMs = Date.now()): string | null {
  if (!updatedAt || !Number.isFinite(updatedAt)) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - updatedAt) / 1000));
  if (diffSec < 5) return "محدَّث الآن";
  if (diffSec < 60) return `قبل ${diffSec}ث`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `قبل ${diffMin}د`;
  const diffHr = Math.floor(diffMin / 60);
  return `قبل ${diffHr}س`;
}
