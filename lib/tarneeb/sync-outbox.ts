import AsyncStorage from "@react-native-async-storage/async-storage";
import type { CampaignState } from "./campaign/state";
import type { ProgressionState } from "./progression/state";
import type { PuzzleState } from "./puzzles/types";
import type { CustomPartnerData, EvolvedPersonaMap, PlayerProfileData } from "./storage";
import type { RoundRecord } from "./types";

/**
 * صف المزامنة المحلي المقاوم لانقطاع الشبكة (Wave 2.5) + شواهد حذف الشركاء المخصصين.
 *
 * كل الدوال الخالصة (`computeOutboxBackoffMs`, `upsertOutboxQueue`, `drainOutboxQueue`,
 * `mergePartnerTombstones`) قابلة للاختبار مباشرة دون AsyncStorage.
 */

export const SYNC_OUTBOX_KEY = "tarneeb.syncOutbox.v1";
export const PARTNER_TOMBSTONES_KEY = "tarneeb.partnerTombstones.v1";
export const SYNC_VERSION_KEY = "tarneeb.syncVersion.v1";
export const MAX_OUTBOX_ATTEMPTS = 12;
export const MAX_TOMBSTONES = 100;

export type SyncOutboxPayload =
  | { kind: "profile"; profile: PlayerProfileData }
  | { kind: "partner-save"; partner: CustomPartnerData }
  | { kind: "partner-delete"; partnerId: string; deletedAt: number }
  | { kind: "progress"; state: ProgressionState }
  | { kind: "evolved"; map: EvolvedPersonaMap }
  | { kind: "campaign"; state: CampaignState }
  | { kind: "puzzles"; state: PuzzleState }
  | { kind: "roundStats"; records: RoundRecord[] };

export interface SyncOutboxItem {
  key: string;
  payload: SyncOutboxPayload;
  enqueuedAt: number;
  attempts: number;
  nextRetryAt: number;
}

export function outboxKeyForPayload(payload: SyncOutboxPayload): string {
  switch (payload.kind) {
    case "profile":
      return "profile";
    case "partner-save":
      return `partner:${payload.partner.id}`;
    case "partner-delete":
      return `partner:${payload.partnerId}`;
    case "progress":
      return "progress";
    case "evolved":
      return "evolved";
    case "campaign":
      return "campaign";
    case "puzzles":
      return "puzzles";
    case "roundStats":
      return "roundStats";
  }
}

export function computeOutboxBackoffMs(attempts: number): number {
  const safe = Math.max(0, Math.min(10, Math.floor(attempts)));
  return Math.min(15 * 60_000, 2_000 * 2 ** safe);
}

/** يضيف عملية للصف مع إزالة التكرار بالمفتاح (الحذف يلغي الرفع السابق والعكس). */
export function upsertOutboxQueue(
  queue: readonly SyncOutboxItem[],
  payload: SyncOutboxPayload,
  nowMs: number = Date.now(),
): SyncOutboxItem[] {
  const key = outboxKeyForPayload(payload);
  const filtered = queue.filter((item) => item.key !== key);
  filtered.push({
    key,
    payload,
    enqueuedAt: nowMs,
    attempts: 0,
    nextRetryAt: nowMs,
  });
  return filtered;
}

export async function drainOutboxQueue(
  queue: readonly SyncOutboxItem[],
  execute: (payload: SyncOutboxPayload) => Promise<boolean>,
  nowMs: number = Date.now(),
  opts?: { ignoreBackoff?: boolean },
): Promise<{ remaining: SyncOutboxItem[]; flushed: number; failed: number }> {
  const remaining: SyncOutboxItem[] = [];
  let flushed = 0;
  let failed = 0;

  for (const item of queue) {
    if (!opts?.ignoreBackoff && item.nextRetryAt > nowMs) {
      remaining.push(item);
      continue;
    }
    let ok = false;
    try {
      ok = await execute(item.payload);
    } catch {
      ok = false;
    }
    if (ok) {
      flushed += 1;
      continue;
    }
    failed += 1;
    const nextAttempts = item.attempts + 1;
    if (nextAttempts < MAX_OUTBOX_ATTEMPTS) {
      remaining.push({
        ...item,
        attempts: nextAttempts,
        nextRetryAt: nowMs + computeOutboxBackoffMs(nextAttempts),
      });
    }
  }

  return { remaining, flushed, failed };
}

/** دمج شواهد حذف الشركاء بأخذ الطابع الزمني الأحدث وتقليم القائمة لأحدث 100 شاهد. */
export function mergePartnerTombstones(
  local: Readonly<Record<string, number>>,
  remote: Readonly<Record<string, number>>,
): Record<string, number> {
  const merged = new Map<string, number>();
  for (const source of [local, remote]) {
    for (const [id, ts] of Object.entries(source)) {
      if (!id || typeof ts !== "number" || !Number.isFinite(ts) || ts <= 0) continue;
      const prev = merged.get(id) ?? 0;
      if (ts > prev) merged.set(id, ts);
    }
  }
  const sorted = [...merged.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_TOMBSTONES);
  const out: Record<string, number> = {};
  for (const [id, ts] of sorted) out[id] = ts;
  return out;
}

// ── AsyncStorage wrappers (متسلسلة لمنع سباق القراءة-التعديل-الكتابة) ──────────

let outboxSerialQueue: Promise<unknown> = Promise.resolve();
let tombstonesSerialQueue: Promise<unknown> = Promise.resolve();

function serializeOutbox<T>(task: () => Promise<T>): Promise<T> {
  const next = outboxSerialQueue.then(task, task);
  outboxSerialQueue = next.catch(() => undefined);
  return next;
}

function serializeTombstones<T>(task: () => Promise<T>): Promise<T> {
  const next = tombstonesSerialQueue.then(task, task);
  tombstonesSerialQueue = next.catch(() => undefined);
  return next;
}

function isValidOutboxItem(value: unknown): value is SyncOutboxItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<SyncOutboxItem>;
  return (
    typeof item.key === "string" &&
    Boolean(item.payload) &&
    typeof item.payload === "object" &&
    typeof (item.payload as { kind?: unknown }).kind === "string" &&
    typeof item.attempts === "number" &&
    typeof item.nextRetryAt === "number"
  );
}

export async function readSyncOutbox(): Promise<SyncOutboxItem[]> {
  try {
    const raw = await AsyncStorage.getItem(SYNC_OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidOutboxItem);
  } catch {
    return [];
  }
}

async function writeSyncOutbox(items: readonly SyncOutboxItem[]): Promise<void> {
  try {
    if (items.length === 0) {
      await AsyncStorage.removeItem(SYNC_OUTBOX_KEY);
      return;
    }
    await AsyncStorage.setItem(SYNC_OUTBOX_KEY, JSON.stringify(items));
  } catch {
    // فشل التخزين المحلي لا يعطل مسار اللعب.
  }
}

export function enqueueSyncOutboxOp(
  payload: SyncOutboxPayload,
  nowMs: number = Date.now(),
): Promise<number> {
  return serializeOutbox(async () => {
    const current = await readSyncOutbox();
    const next = upsertOutboxQueue(current, payload, nowMs);
    await writeSyncOutbox(next);
    return next.length;
  });
}

export function drainStoredSyncOutbox(
  execute: (payload: SyncOutboxPayload) => Promise<boolean>,
  opts?: { ignoreBackoff?: boolean; nowMs?: number },
): Promise<{ remaining: number; flushed: number; failed: number }> {
  return serializeOutbox(async () => {
    const current = await readSyncOutbox();
    if (current.length === 0) return { remaining: 0, flushed: 0, failed: 0 };
    const { remaining, flushed, failed } = await drainOutboxQueue(
      current,
      execute,
      opts?.nowMs ?? Date.now(),
      { ignoreBackoff: opts?.ignoreBackoff },
    );
    await writeSyncOutbox(remaining);
    return { remaining: remaining.length, flushed, failed };
  });
}

export function clearSyncOutbox(): Promise<void> {
  return serializeOutbox(() => writeSyncOutbox([]));
}

export async function loadPartnerTombstones(): Promise<Record<string, number>> {
  try {
    const raw = await AsyncStorage.getItem(PARTNER_TOMBSTONES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return mergePartnerTombstones({}, parsed as Record<string, number>);
  } catch {
    return {};
  }
}

export async function savePartnerTombstones(
  map: Readonly<Record<string, number>>,
): Promise<void> {
  try {
    const clean = mergePartnerTombstones({}, map);
    if (Object.keys(clean).length === 0) {
      await AsyncStorage.removeItem(PARTNER_TOMBSTONES_KEY);
      return;
    }
    await AsyncStorage.setItem(PARTNER_TOMBSTONES_KEY, JSON.stringify(clean));
  } catch {
    // تجاهل فشل التخزين بصمت.
  }
}

export function recordPartnerTombstone(
  partnerId: string,
  deletedAt: number = Date.now(),
): Promise<Record<string, number>> {
  return serializeTombstones(async () => {
    const current = await loadPartnerTombstones();
    const next = mergePartnerTombstones(current, { [partnerId]: deletedAt });
    await savePartnerTombstones(next);
    return next;
  });
}

export function clearPartnerTombstone(partnerId: string): Promise<Record<string, number>> {
  return serializeTombstones(async () => {
    const current = await loadPartnerTombstones();
    if (!(partnerId in current)) return current;
    const next = { ...current };
    delete next[partnerId];
    await savePartnerTombstones(next);
    return next;
  });
}

export async function loadLastSyncVersion(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(SYNC_VERSION_KEY);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export async function saveLastSyncVersion(version: number): Promise<void> {
  try {
    if (!Number.isFinite(version) || version <= 0) {
      await AsyncStorage.removeItem(SYNC_VERSION_KEY);
      return;
    }
    await AsyncStorage.setItem(SYNC_VERSION_KEY, String(Math.floor(version)));
  } catch {
    // تجاهل فشل التخزين بصمت.
  }
}
