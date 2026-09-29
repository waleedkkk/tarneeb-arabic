export interface HttpRateLimitOptions {
  windowMs?: number;
  max?: number;
  now?: () => number;
}

/**
 * حد معدل ثابت النافذة في الذاكرة لمسارات HTTP الحساسة (حل الرموز).
 * يعيد true عند السماح وfalse عند التجاوز — الرد (429 + Retry-After)
 * مسؤولية المسار نفسه.
 */
export function createHttpRateLimiter(options: HttpRateLimitOptions = {}): (ip: string) => boolean {
  const windowMs = options.windowMs ?? 60_000;
  const max = options.max ?? 10;
  const now = options.now ?? Date.now;
  const hits = new Map<string, number[]>();

  return (ip: string): boolean => {
    const at = now();
    const recent = (hits.get(ip) ?? []).filter((t) => at - t < windowMs);
    if (recent.length >= max) {
      hits.set(ip, recent);
      return false;
    }
    recent.push(at);
    hits.set(ip, recent);
    if (hits.size > 10_000) {
      for (const [key, times] of hits) {
        if (times.length === 0 || at - times[times.length - 1] >= windowMs) hits.delete(key);
        if (hits.size <= 10_000) break;
      }
    }
    return true;
  };
}
