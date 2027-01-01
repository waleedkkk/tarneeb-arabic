import { Platform } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import {
  computeCrashFingerprint,
  CRASH_MAX_BATCH,
  extractTopStackFrame,
  redactCrashText,
  type CrashKind,
  type CrashPlatform,
  type CrashReportItem,
} from "../../shared/crash-telemetry-runtime";

const MAX_REPORTS_PER_FINGERPRINT = 3;
const FLUSH_DELAY_MS = 2_000;

let sessionCounts = new Map<string, number>();
let queue: CrashReportItem[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function isAdminWebPath(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  const pathname = window.location?.pathname ?? "";
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

function detectCrashPlatform(): CrashPlatform {
  if (Platform.OS === "android") return "android";
  if (Platform.OS === "ios") return "ios";
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") {
      const standalone =
        (typeof window.matchMedia === "function" &&
          window.matchMedia("(display-mode: standalone)").matches) ||
        (typeof navigator !== "undefined" &&
          Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
      if (standalone) return "pwa";
    }
    return "web";
  }
  return "unknown";
}

function scheduleFlush(): void {
  if (flushTimer || queue.length === 0) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushCrashTelemetry();
  }, FLUSH_DELAY_MS);
}

/**
 * يرسل دفعة تقارير الأعطال المجهولة عبر fetch مباشرةً (بصيغة tRPC superjson)
 * حتى لا يسحب @trpc/client أو zod إلى حزمة الإقلاع الأساسية.
 */
export async function flushCrashTelemetry(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (queue.length === 0) return;
  const batch = queue.splice(0, CRASH_MAX_BATCH);
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl && Platform.OS !== "web") return;

  const url = `${apiBaseUrl.replace(/\/$/, "")}/api/trpc/tarneeb.reportCrash?batch=1`;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      body: JSON.stringify({
        "0": {
          json: {
            items: batch,
          },
        },
      }),
    });
  } catch {
    // لا يعطل فشل إرسال التقرير مسار التطبيق أو يسبب حلقة أخطاء.
  }
}

export function reportCrashTelemetry(input: {
  kind: CrashKind;
  message: string;
  stack?: string;
  fatal: boolean;
  appVersion: string;
}): void {
  if (isAdminWebPath()) return;
  const redactedMessage = redactCrashText(input.message);
  const topFrame = extractTopStackFrame(input.stack);
  const fingerprint = computeCrashFingerprint(input.kind, redactedMessage, topFrame);
  const seen = sessionCounts.get(fingerprint) ?? 0;
  if (seen >= MAX_REPORTS_PER_FINGERPRINT) return;
  sessionCounts.set(fingerprint, seen + 1);

  queue.push({
    platform: detectCrashPlatform(),
    appVersion: (input.appVersion || "unknown").slice(0, 24),
    kind: input.kind,
    fatal: Boolean(input.fatal),
    message: redactedMessage,
    ...(topFrame ? { topFrame } : {}),
    fingerprint,
    count: 1,
  });

  if (input.fatal || queue.length >= CRASH_MAX_BATCH) {
    void flushCrashTelemetry();
  } else {
    scheduleFlush();
  }
}

export function resetCrashTelemetryForTest(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  queue = [];
  sessionCounts = new Map();
}
