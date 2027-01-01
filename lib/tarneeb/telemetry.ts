import AsyncStorage from "@react-native-async-storage/async-storage";
import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import { Platform } from "react-native";
import superjson from "superjson";

import { getApiBaseUrl } from "@/constants/oauth";
import type { AppRouter } from "@/server/routers";
import {
  aggregateTelemetryBatch,
  diffUtcDays,
  TELEMETRY_MAX_BATCH_ITEMS,
  TELEMETRY_STATE_KEY,
  utcDayKey,
  type TelemetryEventBatchItem,
  type TelemetryEventName,
  type TelemetryPlatform,
} from "../../shared/telemetry-runtime";

export { TELEMETRY_STATE_KEY };

export interface LocalTelemetryState {
  firstOpenDay: string | null;
  lastOpenDay: string | null;
  d1Sent: boolean;
  d7Sent: boolean;
  milestones: Partial<Record<TelemetryEventName, true>>;
}

export const DEFAULT_LOCAL_TELEMETRY_STATE: LocalTelemetryState = {
  firstOpenDay: null,
  lastOpenDay: null,
  d1Sent: false,
  d7Sent: false,
  milestones: {},
};

export interface TelemetryReporter {
  enqueue: (items: readonly TelemetryEventBatchItem[]) => void;
  flush: () => Promise<void>;
  pendingCount: () => number;
}

export function createTelemetryReporter(options: {
  send: (items: TelemetryEventBatchItem[]) => Promise<unknown>;
  flushDelayMs?: number;
}): TelemetryReporter {
  const flushDelayMs = options.flushDelayMs ?? 1500;
  let queue: TelemetryEventBatchItem[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let flushing: Promise<void> | null = null;

  const scheduleFlush = () => {
    if (timer || queue.length === 0) return;
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, flushDelayMs);
  };

  const flush = async (): Promise<void> => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (queue.length === 0) {
      if (flushing) await flushing;
      return;
    }
    const batch = aggregateTelemetryBatch(queue).slice(0, TELEMETRY_MAX_BATCH_ITEMS);
    queue = [];
    if (batch.length === 0) return;
    const task = Promise.resolve()
      .then(() => options.send(batch))
      .then(() => undefined)
      .catch(() => undefined);
    flushing = task;
    await task;
    if (flushing === task) flushing = null;
  };

  return {
    enqueue(items) {
      if (items.length === 0) return;
      queue.push(...items);
      if (queue.length >= TELEMETRY_MAX_BATCH_ITEMS) {
        void flush();
      } else {
        scheduleFlush();
      }
    },
    flush,
    pendingCount: () => queue.length,
  };
}

export function detectTelemetryPlatform(input?: {
  os?: string;
  isStandalone?: boolean;
}): TelemetryPlatform {
  const os = input?.os ?? Platform.OS;
  if (os === "android") return "android";
  if (os === "ios") return "ios";
  if (typeof input?.isStandalone === "boolean") {
    return input.isStandalone ? "pwa" : "web";
  }
  if (typeof window !== "undefined") {
    const standaloneMedia =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches;
    const iosStandalone =
      typeof navigator !== "undefined" &&
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (standaloneMedia || iosStandalone) return "pwa";
  }
  return "web";
}

function isAdminWebPath(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  const pathname = window.location?.pathname ?? "";
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function computeAppOpenTelemetryEvents(
  state: LocalTelemetryState,
  nowMs: number,
  platform: TelemetryPlatform,
): { nextState: LocalTelemetryState; events: TelemetryEventBatchItem[] } {
  const today = utcDayKey(nowMs);
  if (state.lastOpenDay === today) {
    return { nextState: state, events: [] };
  }
  const firstOpenDay = state.firstOpenDay ?? today;
  const diff = diffUtcDays(firstOpenDay, today);
  const events: TelemetryEventBatchItem[] = [{ platform, event: "app_open", count: 1 }];
  let d1Sent = state.d1Sent;
  let d7Sent = state.d7Sent;

  if (!d1Sent && diff >= 1 && diff <= 2) {
    d1Sent = true;
    events.push({ platform, event: "return_d1", count: 1 });
  }
  if (!d7Sent && diff >= 7 && diff <= 10) {
    d7Sent = true;
    events.push({ platform, event: "return_d7", count: 1 });
  }

  return {
    nextState: {
      firstOpenDay,
      lastOpenDay: today,
      d1Sent,
      d7Sent,
      milestones: state.milestones,
    },
    events,
  };
}

export function computeMilestoneTelemetryEvent(
  state: LocalTelemetryState,
  event: TelemetryEventName,
  platform: TelemetryPlatform,
): { nextState: LocalTelemetryState; item: TelemetryEventBatchItem | null } {
  if (state.milestones[event]) {
    return { nextState: state, item: null };
  }
  return {
    nextState: {
      ...state,
      milestones: {
        ...state.milestones,
        [event]: true,
      },
    },
    item: { platform, event, count: 1 },
  };
}

function normalizeLocalTelemetryState(raw: unknown): LocalTelemetryState {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_LOCAL_TELEMETRY_STATE, milestones: {} };
  }
  const record = raw as Partial<LocalTelemetryState>;
  const milestones: Partial<Record<TelemetryEventName, true>> = {};
  if (record.milestones && typeof record.milestones === "object") {
    for (const [key, value] of Object.entries(record.milestones)) {
      if (value === true) milestones[key as TelemetryEventName] = true;
    }
  }
  return {
    firstOpenDay: typeof record.firstOpenDay === "string" ? record.firstOpenDay : null,
    lastOpenDay: typeof record.lastOpenDay === "string" ? record.lastOpenDay : null,
    d1Sent: record.d1Sent === true,
    d7Sent: record.d7Sent === true,
    milestones,
  };
}

export async function loadLocalTelemetryState(): Promise<LocalTelemetryState> {
  try {
    const raw = await AsyncStorage.getItem(TELEMETRY_STATE_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_TELEMETRY_STATE, milestones: {} };
    return normalizeLocalTelemetryState(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_LOCAL_TELEMETRY_STATE, milestones: {} };
  }
}

export async function saveLocalTelemetryState(state: LocalTelemetryState): Promise<void> {
  try {
    await AsyncStorage.setItem(TELEMETRY_STATE_KEY, JSON.stringify(state));
  } catch {
    // تجاهل فشل التخزين حتى لا يؤثر على تجربة اللعب.
  }
}

let singletonReporter: TelemetryReporter | null = null;
let stateQueue: Promise<unknown> = Promise.resolve();

function getReporter(): TelemetryReporter | null {
  if (singletonReporter) return singletonReporter;
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl && Platform.OS !== "web") return null;
  const client = createTRPCProxyClient<AppRouter>({
    links: [
      httpBatchLink({
        url: `${apiBaseUrl.replace(/\/$/, "")}/api/trpc`,
        transformer: superjson,
        fetch: (url, init) => fetch(url, { ...init, credentials: "omit" }),
      }),
    ],
  });
  singletonReporter = createTelemetryReporter({
    send: (items) => client.tarneeb.reportTelemetry.mutate({ items }),
    flushDelayMs: 1500,
  });
  return singletonReporter;
}

function enqueueStateUpdate(fn: () => Promise<void>): Promise<void> {
  const next = stateQueue.then(fn, fn).catch(() => undefined);
  stateQueue = next;
  return next;
}

export function trackAppOpen(nowMs: number = Date.now()): Promise<void> {
  if (isAdminWebPath()) return Promise.resolve();
  return enqueueStateUpdate(async () => {
    const current = await loadLocalTelemetryState();
    const platform = detectTelemetryPlatform();
    const { nextState, events } = computeAppOpenTelemetryEvents(current, nowMs, platform);
    if (events.length === 0) return;
    await saveLocalTelemetryState(nextState);
    getReporter()?.enqueue(events);
  });
}

export function trackTelemetryMilestone(event: TelemetryEventName): Promise<void> {
  if (isAdminWebPath()) return Promise.resolve();
  return enqueueStateUpdate(async () => {
    const current = await loadLocalTelemetryState();
    const platform = detectTelemetryPlatform();
    const { nextState, item } = computeMilestoneTelemetryEvent(current, event, platform);
    if (!item) return;
    await saveLocalTelemetryState(nextState);
    getReporter()?.enqueue([item]);
  });
}

export async function flushTelemetryForTest(): Promise<void> {
  await stateQueue;
  if (singletonReporter) await singletonReporter.flush();
}
