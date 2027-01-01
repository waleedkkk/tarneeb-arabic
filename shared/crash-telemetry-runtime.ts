/**
 * أدوات وأنواع تتبع الأعطال المجهول (Wave 2.5) — بدون zod وبدون node:crypto.
 * كل النصوص تمر عبر تقنيع صارم قبل الحساب أو الإرسال لضمان صفر بيانات شخصية.
 */

export const CRASH_KINDS = ["react", "javascript", "unhandledrejection", "network", "state"] as const;
export type CrashKind = (typeof CRASH_KINDS)[number];

export const CRASH_PLATFORMS = ["web", "pwa", "android", "ios", "unknown"] as const;
export type CrashPlatform = (typeof CRASH_PLATFORMS)[number];

export const CRASH_MAX_BATCH = 10;
export const CRASH_SAMPLE_MAX_LEN = 180;

export interface CrashReportItem {
  platform: CrashPlatform;
  appVersion: string;
  kind: CrashKind;
  fatal: boolean;
  message: string;
  topFrame?: string;
  fingerprint?: string;
  count?: number;
}

export interface CrashSummaryBucket {
  dayKey: string;
  platform: string;
  appVersion: string;
  kind: string;
  fatal: boolean;
  fingerprint: string;
  sampleMessage: string;
  hits: number;
  lastSeenAt: number;
}

export interface CrashTelemetrySummaryResponse {
  days: number;
  totalCrashes: number;
  fatalCrashes: number;
  uniqueFingerprints: number;
  byPlatform: Array<{ platform: string; hits: number; fatal: number }>;
  topFingerprints: CrashSummaryBucket[];
}

export function redactCrashText(raw: string): string {
  if (!raw || typeof raw !== "string") return "unknown_error";
  let text = raw
    // إزالة رسائل البريد الإلكتروني
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    // إزالة توكنات Bearer و JWT
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\b/g, "[jwt]")
    // إزالة معلمات المفاتيح والرموز في الروابط
    .replace(/([?&](?:token|key|k|code|session|auth|password|pass)=)[^&\s#]+/gi, "$1[redacted]")
    // إزالة مسارات المستخدم الخاصة
    .replace(/\/(?:home|Users)\/[^/\s]+/g, "/[user]")
    // إزالة سلسلة استعلام كاملة بعد URL
    .replace(/(https?:\/\/[^\s?]+)\?[^\s]+/gi, "$1?[redacted]")
    // إزالة أرقام الهواتف أو السلاسل الرقمية الطويلة
    .replace(/\+?\d[\d\s\-()]{6,}\d/g, "[num]")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "unknown_error";
  if (text.length > CRASH_SAMPLE_MAX_LEN) {
    text = `${text.slice(0, CRASH_SAMPLE_MAX_LEN - 1)}…`;
  }
  return text;
}

export function extractTopStackFrame(stack?: string): string {
  if (!stack || typeof stack !== "string") return "";
  const lines = stack
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at ") || line.includes("@"))
    .slice(0, 2)
    .map((line) =>
      line
        .replace(/\/(?:home|Users)\/[^/\s]+/g, "/[user]")
        .replace(/https?:\/\/[^\s):]+/g, "[url]")
        .replace(/:\d+:\d+/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80),
    );
  return lines.join(" | ").slice(0, 160);
}

/**
 * بصمة FNV-1a (64-bit) خالصة تعمل بنفس النتيجة في المتصفح وReact Native وNode.js.
 */
export function computeCrashFingerprint(
  kind: CrashKind,
  redactedMessage: string,
  topFrame?: string,
): string {
  const input = `${kind}|${redactedMessage.toLowerCase().replace(/\b\d+\b/g, "N")}|${(topFrame ?? "").toLowerCase()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0xcbf29ce4;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch ^ ((i & 0xff) + 1);
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}
