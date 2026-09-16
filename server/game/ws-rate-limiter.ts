/**
 * WS Rate Limiter
 * ----------------
 * Simple in-process rate limiter for WebSocket messages.
 * Tracks message count per socket within a sliding time window.
 *
 * Usage:
 *   const limiter = new WsRateLimiter({ windowMs: 1000, maxMessages: 20 });
 *   if (!limiter.check(socketId)) { ws.terminate(); }
 */

export interface RateLimiterOptions {
  /** Time window in milliseconds (default: 1000ms) */
  windowMs?: number;
  /** Maximum messages per window (default: 20) */
  maxMessages?: number;
  /** Auto-purge stale entries every N ms (default: 60_000) */
  purgeIntervalMs?: number;
}

interface SocketBucket {
  count: number;
  windowStart: number;
  violations: number;
}

export class WsRateLimiter {
  private readonly windowMs: number;
  private readonly maxMessages: number;
  private readonly buckets = new Map<string, SocketBucket>();
  private readonly purgeInterval: ReturnType<typeof setInterval>;

  constructor(opts: RateLimiterOptions = {}) {
    this.windowMs = opts.windowMs ?? 1_000;
    this.maxMessages = opts.maxMessages ?? 20;

    // Auto-purge stale entries
    this.purgeInterval = setInterval(
      () => this.purge(),
      opts.purgeIntervalMs ?? 60_000,
    );
  }

  /**
   * Returns `true` if the message is allowed, `false` if rate-limited.
   */
  check(socketId: string): boolean {
    const now = Date.now();
    let bucket = this.buckets.get(socketId);

    if (!bucket || now - bucket.windowStart > this.windowMs) {
      bucket = { count: 1, windowStart: now, violations: bucket?.violations ?? 0 };
      this.buckets.set(socketId, bucket);
      return true;
    }

    bucket.count += 1;

    if (bucket.count > this.maxMessages) {
      bucket.violations += 1;
      return false;
    }

    return true;
  }

  /**
   * Returns the cumulative violation count for a socket.
   */
  violations(socketId: string): number {
    return this.buckets.get(socketId)?.violations ?? 0;
  }

  /**
   * فحص مركب لمفاتيح متعددة (مقبس + IP + لاعب + غرفة) بحدود مختلفة لكل
   * مفتاح. ينجح فقط إذا نجحت كلها؛ الفشل يسجل مخالفة على المفتاح المتجاوز
   * دون غيره. الحدود المتساهلة تمنع الإساءة دون خنق اللعب الطبيعي.
   */
  checkScoped(entries: Array<{ key: string; maxMessages: number }>): boolean {
    const now = Date.now();
    let allowed = true;
    for (const { key, maxMessages } of entries) {
      let bucket = this.buckets.get(key);
      if (!bucket || now - bucket.windowStart > this.windowMs) {
        bucket = { count: 1, windowStart: now, violations: bucket?.violations ?? 0 };
        this.buckets.set(key, bucket);
        continue;
      }
      bucket.count += 1;
      if (bucket.count > maxMessages) {
        bucket.violations += 1;
        allowed = false;
      }
    }
    return allowed;
  }

  /**
   * Removes a socket's bucket (call on socket close).
   */
  remove(socketId: string): void {
    this.buckets.delete(socketId);
  }

  /**
   * Removes buckets that have been idle for more than 2x the window.
   */
  private purge(): void {
    const cutoff = Date.now() - this.windowMs * 2;
    for (const [id, bucket] of this.buckets) {
      if (bucket.windowStart < cutoff) {
        this.buckets.delete(id);
      }
    }
  }

  destroy(): void {
    clearInterval(this.purgeInterval);
  }
}
