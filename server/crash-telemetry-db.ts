import { gte, sql } from "drizzle-orm";
import { dailyCrashRollups } from "../drizzle/schema";
import {
  computeCrashFingerprint,
  CRASH_MAX_BATCH,
  redactCrashText,
  type CrashReportItem,
  type CrashSummaryBucket,
  type CrashTelemetrySummaryResponse,
} from "../shared/crash-telemetry-runtime";
import { getDb } from "./db";

const CACHE_TTL_MS = 60_000;

let cachedSummaries = new Map<number, { expiresAt: number; data: CrashTelemetrySummaryResponse }>();

export function clearCrashSummaryCache(): void {
  cachedSummaries.clear();
}

function utcDayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * يسجّل دفعة تقارير أعطال مجهولة (يعيد التقنيع والبصمة على الخادم دفاعيًا).
 * لا يُخزّن أي معرّف مستخدم أو IP أو نص خام.
 */
export async function recordCrashReports(
  items: readonly CrashReportItem[],
  nowMs: number = Date.now(),
): Promise<{ accepted: number }> {
  if (!items || items.length === 0) return { accepted: 0 };
  const db = await getDb();
  if (!db) return { accepted: 0 };

  const dayKey = utcDayKey(nowMs);
  const safeBatch = items.slice(0, CRASH_MAX_BATCH);
  let accepted = 0;

  for (const item of safeBatch) {
    const sampleMessage = redactCrashText(item.message);
    const cleanFrame = item.topFrame ? redactCrashText(item.topFrame).slice(0, 160) : "";
    const fingerprint = computeCrashFingerprint(item.kind, sampleMessage, cleanFrame);
    const appVersion = item.appVersion.trim().slice(0, 24) || "unknown";
    const hits = Math.min(50, Math.max(1, Math.floor(item.count ?? 1)));
    const fatalFlag = item.fatal ? 1 : 0;

    try {
      await db
        .insert(dailyCrashRollups)
        .values({
          dayKey,
          platform: item.platform,
          appVersion,
          kind: item.kind,
          fatal: fatalFlag,
          fingerprint,
          sampleMessage,
          hits,
        })
        .onDuplicateKeyUpdate({
          set: {
            hits: sql`${dailyCrashRollups.hits} + ${hits}`,
            fatal: sql`GREATEST(${dailyCrashRollups.fatal}, ${fatalFlag})`,
            lastSeenAt: sql`NOW()`,
          },
        });
      accepted += hits;
    } catch {
      // التقاط صامت حتى لا تعيد نقاط القياس أخطاء 500 للعملاء.
    }
  }

  if (accepted > 0) clearCrashSummaryCache();
  return { accepted };
}

export async function getCrashTelemetrySummary(
  days: 7 | 14 | 30 = 14,
  opts?: { bypassCache?: boolean },
): Promise<CrashTelemetrySummaryResponse> {
  const nowMs = Date.now();
  if (!opts?.bypassCache) {
    const hit = cachedSummaries.get(days);
    if (hit && hit.expiresAt > nowMs) return hit.data;
  }

  const empty: CrashTelemetrySummaryResponse = {
    days,
    totalCrashes: 0,
    fatalCrashes: 0,
    uniqueFingerprints: 0,
    byPlatform: [],
    topFingerprints: [],
  };
  const db = await getDb();
  if (!db) return empty;

  const sinceKey = utcDayKey(nowMs - (days - 1) * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({
      dayKey: dailyCrashRollups.dayKey,
      platform: dailyCrashRollups.platform,
      appVersion: dailyCrashRollups.appVersion,
      kind: dailyCrashRollups.kind,
      fatal: dailyCrashRollups.fatal,
      fingerprint: dailyCrashRollups.fingerprint,
      sampleMessage: dailyCrashRollups.sampleMessage,
      hits: dailyCrashRollups.hits,
      lastSeenAt: dailyCrashRollups.lastSeenAt,
    })
    .from(dailyCrashRollups)
    .where(gte(dailyCrashRollups.dayKey, sinceKey));

  let totalCrashes = 0;
  let fatalCrashes = 0;
  const platformMap = new Map<string, { hits: number; fatal: number }>();
  const fpMap = new Map<string, CrashSummaryBucket>();

  for (const row of rows) {
    const hits = Math.max(0, Number(row.hits) || 0);
    const isFatal = Number(row.fatal) > 0;
    totalCrashes += hits;
    if (isFatal) fatalCrashes += hits;

    const pEntry = platformMap.get(row.platform) ?? { hits: 0, fatal: 0 };
    pEntry.hits += hits;
    if (isFatal) pEntry.fatal += hits;
    platformMap.set(row.platform, pEntry);

    const lastSeen = row.lastSeenAt instanceof Date ? row.lastSeenAt.getTime() : nowMs;
    const fpKey = `${row.platform}|${row.appVersion}|${row.fingerprint}`;
    const existing = fpMap.get(fpKey);
    if (existing) {
      existing.hits += hits;
      existing.fatal = existing.fatal || isFatal;
      if (lastSeen > existing.lastSeenAt) {
        existing.lastSeenAt = lastSeen;
        existing.dayKey = row.dayKey;
      }
    } else {
      fpMap.set(fpKey, {
        dayKey: row.dayKey,
        platform: row.platform,
        appVersion: row.appVersion,
        kind: row.kind,
        fatal: isFatal,
        fingerprint: row.fingerprint,
        sampleMessage: row.sampleMessage,
        hits,
        lastSeenAt: lastSeen,
      });
    }
  }

  const byPlatform = [...platformMap.entries()]
    .map(([platform, stats]) => ({ platform, ...stats }))
    .sort((a, b) => b.hits - a.hits);

  const topFingerprints = [...fpMap.values()]
    .sort((a, b) => {
      if (a.fatal !== b.fatal) return a.fatal ? -1 : 1;
      return b.hits - a.hits;
    })
    .slice(0, 15);

  const data: CrashTelemetrySummaryResponse = {
    days,
    totalCrashes,
    fatalCrashes,
    uniqueFingerprints: fpMap.size,
    byPlatform,
    topFingerprints,
  };
  cachedSummaries.set(days, { expiresAt: nowMs + CACHE_TTL_MS, data });
  return data;
}
