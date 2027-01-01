import { gte, sql } from "drizzle-orm";

import { dailyTelemetryRollups } from "../drizzle/schema";
import {
  aggregateTelemetryBatch,
  buildTelemetrySummary,
  utcDayKey,
  type TelemetryEventBatchItem,
  type TelemetrySummaryResponse,
} from "../shared/telemetry";
import { AdminActionError } from "./admin-db";
import { getDb } from "./db";

const TELEMETRY_SUMMARY_CACHE_TTL_MS = 60_000;

const summaryCache = new Map<number, { data: TelemetrySummaryResponse; fetchedAt: number }>();
const summaryInFlight = new Map<number, Promise<TelemetrySummaryResponse>>();
let summaryCacheGeneration = 0;

export function clearTelemetrySummaryCache(): void {
  summaryCacheGeneration += 1;
  summaryCache.clear();
  summaryInFlight.clear();
}

export async function recordTelemetryEvents(
  items: readonly TelemetryEventBatchItem[],
  nowMs: number = Date.now(),
): Promise<{ accepted: number }> {
  const aggregated = aggregateTelemetryBatch(items);
  if (aggregated.length === 0) return { accepted: 0 };

  const db = await getDb();
  if (!db) return { accepted: 0 };

  const dayKey = utcDayKey(nowMs);
  let accepted = 0;
  try {
    for (const entry of aggregated) {
      await db
        .insert(dailyTelemetryRollups)
        .values({
          dayKey,
          platform: entry.platform,
          event: entry.event,
          hits: entry.count,
        })
        .onDuplicateKeyUpdate({
          set: {
            hits: sql`${dailyTelemetryRollups.hits} + ${entry.count}`,
          },
        });
      accepted += entry.count;
    }
    return { accepted };
  } catch {
    return { accepted: 0 };
  }
}

export async function getTelemetrySummary(
  days: 7 | 14 | 30 = 14,
  opts?: { bypassCache?: boolean },
): Promise<TelemetrySummaryResponse> {
  const safeDays: 7 | 14 | 30 = days === 7 || days === 30 ? days : 14;
  const now = Date.now();
  if (!opts?.bypassCache) {
    const cached = summaryCache.get(safeDays);
    if (cached && now - cached.fetchedAt < TELEMETRY_SUMMARY_CACHE_TTL_MS) {
      return cached.data;
    }
    const existing = summaryInFlight.get(safeDays);
    if (existing) return existing;
  }

  const gen = summaryCacheGeneration;
  const loader = (async (): Promise<TelemetrySummaryResponse> => {
    const db = await getDb();
    if (!db) {
      throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
    }
    const nowMs = Date.now();
    const cutoffDayKey = utcDayKey(nowMs - (safeDays - 1) * 86_400_000);
    const rows = await db
      .select({
        dayKey: dailyTelemetryRollups.dayKey,
        platform: dailyTelemetryRollups.platform,
        event: dailyTelemetryRollups.event,
        hits: dailyTelemetryRollups.hits,
      })
      .from(dailyTelemetryRollups)
      .where(gte(dailyTelemetryRollups.dayKey, cutoffDayKey));

    const normalizedRows = rows.map((row) => ({
      dayKey: row.dayKey,
      platform: row.platform,
      event: row.event,
      hits: Number(row.hits ?? 0),
    }));
    const data = buildTelemetrySummary(normalizedRows, safeDays, nowMs);
    if (gen === summaryCacheGeneration) {
      summaryCache.set(safeDays, { data, fetchedAt: Date.now() });
    }
    return data;
  })();

  summaryInFlight.set(safeDays, loader);
  try {
    return await loader;
  } finally {
    if (summaryInFlight.get(safeDays) === loader) {
      summaryInFlight.delete(safeDays);
    }
  }
}
