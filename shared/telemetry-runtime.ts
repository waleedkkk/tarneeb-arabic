/**
 * ثوابت وأنواع ودوال تجميع Telemetry المجهول بلا PII وبلا zod.
 * تُستورد مباشرةً من مسار إقلاع العميل لتجنّب تحميل zod في الحزمة الأولية.
 * المخططات التحققية الكاملة تبقى في `shared/telemetry.ts`.
 */

export const TELEMETRY_STATE_KEY = "tarneeb.telemetryState.v1";

export const TELEMETRY_PLATFORMS = ["web", "pwa", "android", "ios"] as const;
export type TelemetryPlatform = (typeof TELEMETRY_PLATFORMS)[number];

export const TELEMETRY_EVENTS = [
  "app_open",
  "first_round_started",
  "first_round_completed",
  "first_match_completed",
  "welcome_gate_shown",
  "welcome_gate_guest",
  "signup_completed",
  "online_room_joined",
  "training_puzzle_opened",
  "training_puzzle_solved",
  "return_d1",
  "return_d7",
] as const;
export type TelemetryEventName = (typeof TELEMETRY_EVENTS)[number];

export const TELEMETRY_PLATFORM_LABELS: Record<TelemetryPlatform, string> = {
  web: "ويب",
  pwa: "PWA",
  android: "أندرويد",
  ios: "iOS",
};

export const TELEMETRY_EVENT_LABELS: Record<TelemetryEventName, string> = {
  app_open: "فتح التطبيق",
  first_round_started: "بدء أول جولة",
  first_round_completed: "إكمال أول جولة",
  first_match_completed: "إكمال أول مباراة",
  welcome_gate_shown: "عرض بوابة الترحيب",
  welcome_gate_guest: "المتابعة كضيف",
  signup_completed: "التسجيل المكتمل",
  online_room_joined: "دخول غرفة أونلاين",
  training_puzzle_opened: "فتح لغز التدريب",
  training_puzzle_solved: "حل لغز التدريب",
  return_d1: "عودة اليوم 1 (D1)",
  return_d7: "عودة اليوم 7 (D7)",
};

export const TELEMETRY_FUNNEL_ORDER = [
  "app_open",
  "first_round_started",
  "first_round_completed",
  "first_match_completed",
  "signup_completed",
  "online_room_joined",
] as const;

export const TELEMETRY_MAX_BATCH_ITEMS = 12;
export const TELEMETRY_MAX_COUNT_PER_ITEM = 5;

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface TelemetryEventBatchItem {
  platform: TelemetryPlatform;
  event: TelemetryEventName;
  count?: number;
}

export interface TelemetryRollupRowSummary {
  dayKey: string;
  platform: string;
  event: string;
  hits: number;
}

export interface TelemetryFunnelStep {
  event: TelemetryEventName;
  label: string;
  count: number;
  conversionPct: number;
}

export interface TelemetryPlatformSummary {
  platform: TelemetryPlatform;
  label: string;
  appOpen: number;
  firstRoundStarted: number;
  firstRoundCompleted: number;
  signupCompleted: number;
  onlineRoomJoined: number;
  returnD1: number;
  returnD7: number;
}

export interface TelemetryDailyPoint {
  dayKey: string;
  appOpen: number;
  firstRoundCompleted: number;
  signupCompleted: number;
  onlineRoomJoined: number;
}

export interface TelemetrySummaryResponse {
  days: number;
  totals: Record<TelemetryEventName, number>;
  funnel: TelemetryFunnelStep[];
  retention: {
    appOpen: number;
    returnD1: number;
    returnD7: number;
    d1Pct: number;
    d7Pct: number;
  };
  byPlatform: TelemetryPlatformSummary[];
  dailySeries: TelemetryDailyPoint[];
}

export function utcDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function parseDayKeyUtcMs(dayKey: string): number {
  const match = DAY_KEY_RE.exec(dayKey);
  if (!match) return Number.NaN;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  if (!Number.isFinite(ms)) return Number.NaN;
  const roundTrip = new Date(ms).toISOString().slice(0, 10);
  return roundTrip === dayKey ? ms : Number.NaN;
}

export function diffUtcDays(firstDayKey: string, currentDayKey: string): number {
  const startMs = parseDayKeyUtcMs(firstDayKey);
  const endMs = parseDayKeyUtcMs(currentDayKey);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return Number.NaN;
  return Math.round((endMs - startMs) / 86_400_000);
}

function clampPct(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round((numerator / denominator) * 1000) / 10));
}

function isTelemetryPlatform(value: string): value is TelemetryPlatform {
  return (TELEMETRY_PLATFORMS as readonly string[]).includes(value);
}

function isTelemetryEvent(value: string): value is TelemetryEventName {
  return (TELEMETRY_EVENTS as readonly string[]).includes(value);
}

/**
 * يدمج الأحداث المكرّرة لنفس `(platform, event)` داخل دفعة واحدة
 * ويسقف العدّاد عند `TELEMETRY_MAX_COUNT_PER_ITEM` لمنع التضخيم.
 */
export function aggregateTelemetryBatch(
  items: readonly TelemetryEventBatchItem[],
): Array<{ platform: TelemetryPlatform; event: TelemetryEventName; count: number }> {
  const merged = new Map<string, { platform: TelemetryPlatform; event: TelemetryEventName; count: number }>();
  for (const item of items) {
    if (!isTelemetryPlatform(item.platform) || !isTelemetryEvent(item.event)) continue;
    const rawCount = typeof item.count === "number" && Number.isFinite(item.count) ? Math.floor(item.count) : 1;
    const safeCount = Math.min(TELEMETRY_MAX_COUNT_PER_ITEM, Math.max(1, rawCount));
    const key = `${item.platform}:${item.event}`;
    const existing = merged.get(key);
    if (existing) {
      existing.count = Math.min(TELEMETRY_MAX_COUNT_PER_ITEM, existing.count + safeCount);
    } else {
      merged.set(key, { platform: item.platform, event: item.event, count: safeCount });
    }
  }
  return Array.from(merged.values());
}

export function buildTelemetrySummary(
  rows: readonly TelemetryRollupRowSummary[],
  days: number,
  nowMs: number = Date.now(),
): TelemetrySummaryResponse {
  const safeDays = Number.isInteger(days) && days > 0 ? days : 14;
  const totals = {} as Record<TelemetryEventName, number>;
  for (const ev of TELEMETRY_EVENTS) {
    totals[ev] = 0;
  }

  const platformMap = new Map<TelemetryPlatform, TelemetryPlatformSummary>();
  for (const platform of TELEMETRY_PLATFORMS) {
    platformMap.set(platform, {
      platform,
      label: TELEMETRY_PLATFORM_LABELS[platform],
      appOpen: 0,
      firstRoundStarted: 0,
      firstRoundCompleted: 0,
      signupCompleted: 0,
      onlineRoomJoined: 0,
      returnD1: 0,
      returnD7: 0,
    });
  }

  const dailyMap = new Map<string, TelemetryDailyPoint>();
  for (let i = safeDays - 1; i >= 0; i--) {
    const key = utcDayKey(nowMs - i * 86_400_000);
    dailyMap.set(key, {
      dayKey: key,
      appOpen: 0,
      firstRoundCompleted: 0,
      signupCompleted: 0,
      onlineRoomJoined: 0,
    });
  }

  for (const row of rows) {
    if (!isTelemetryPlatform(row.platform) || !isTelemetryEvent(row.event)) continue;
    const hits = Number.isFinite(row.hits) && row.hits > 0 ? Math.floor(row.hits) : 0;
    if (hits === 0) continue;
    totals[row.event] += hits;

    const pEntry = platformMap.get(row.platform)!;
    if (row.event === "app_open") pEntry.appOpen += hits;
    else if (row.event === "first_round_started") pEntry.firstRoundStarted += hits;
    else if (row.event === "first_round_completed") pEntry.firstRoundCompleted += hits;
    else if (row.event === "signup_completed") pEntry.signupCompleted += hits;
    else if (row.event === "online_room_joined") pEntry.onlineRoomJoined += hits;
    else if (row.event === "return_d1") pEntry.returnD1 += hits;
    else if (row.event === "return_d7") pEntry.returnD7 += hits;

    const dEntry = dailyMap.get(row.dayKey);
    if (dEntry) {
      if (row.event === "app_open") dEntry.appOpen += hits;
      else if (row.event === "first_round_completed") dEntry.firstRoundCompleted += hits;
      else if (row.event === "signup_completed") dEntry.signupCompleted += hits;
      else if (row.event === "online_room_joined") dEntry.onlineRoomJoined += hits;
    }
  }

  const appOpen = totals.app_open;
  const funnel: TelemetryFunnelStep[] = TELEMETRY_FUNNEL_ORDER.map((event) => ({
    event,
    label: TELEMETRY_EVENT_LABELS[event],
    count: totals[event],
    conversionPct: event === "app_open" ? (appOpen > 0 ? 100 : 0) : clampPct(totals[event], appOpen),
  }));

  return {
    days: safeDays,
    totals,
    funnel,
    retention: {
      appOpen,
      returnD1: totals.return_d1,
      returnD7: totals.return_d7,
      d1Pct: clampPct(totals.return_d1, appOpen),
      d7Pct: clampPct(totals.return_d7, appOpen),
    },
    byPlatform: TELEMETRY_PLATFORMS.map((p) => platformMap.get(p)!),
    dailySeries: Array.from(dailyMap.values()),
  };
}
