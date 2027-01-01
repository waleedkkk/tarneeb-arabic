import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { redactDiagnosticText } from "./diagnostic-redaction";
import { reportCrashTelemetry } from "./crash-telemetry";

const DIAGNOSTIC_KEY = "tarneeb.diagnostics.v1";
const MAX_ENTRIES = 30;

export type DiagnosticKind = "react" | "javascript" | "network" | "state" | "manual";

export interface DiagnosticEntry {
  id: string;
  at: string;
  kind: DiagnosticKind;
  message: string;
  stack?: string;
  appVersion: string;
  nativeBuild: string;
  platform: string;
  fatal?: boolean;
}

type GlobalErrorUtils = {
  getGlobalHandler?: () => ((error: Error, isFatal?: boolean) => void) | undefined;
  setGlobalHandler?: (handler: (error: Error, isFatal?: boolean) => void) => void;
};

let writeQueue = Promise.resolve();
let globalHandlerInstalled = false;
let rejectionHandlerInstalled = false;

function createEntry(input: Omit<DiagnosticEntry, "id" | "at" | "appVersion" | "nativeBuild" | "platform">): DiagnosticEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
    kind: input.kind,
    message: redactDiagnosticText(input.message) || "خطأ غير موصوف",
    stack: input.stack ? redactDiagnosticText(input.stack) : undefined,
    fatal: input.fatal,
    appVersion: Constants.expoConfig?.version ?? Constants.nativeAppVersion ?? "غير معروف",
    nativeBuild: Constants.nativeBuildVersion ?? "غير معروف",
    platform: Platform.OS,
  };
}

export async function readDiagnostics(): Promise<DiagnosticEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(DIAGNOSTIC_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is DiagnosticEntry => entry && typeof entry.message === "string" && typeof entry.at === "string").slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

function appendDiagnostic(entry: DiagnosticEntry): Promise<void> {
  writeQueue = writeQueue.then(async () => {
    const existing = await readDiagnostics();
    await AsyncStorage.setItem(DIAGNOSTIC_KEY, JSON.stringify([entry, ...existing].slice(0, MAX_ENTRIES)));
  }).catch(() => undefined);
  return writeQueue;
}

export function recordDiagnostic(input: Omit<DiagnosticEntry, "id" | "at" | "appVersion" | "nativeBuild" | "platform">): Promise<void> {
  const entry = createEntry(input);
  if (input.fatal === true || input.kind === "react" || input.kind === "javascript") {
    reportCrashTelemetry({
      kind: input.kind === "manual" ? "state" : input.kind,
      message: entry.message,
      stack: entry.stack,
      fatal: Boolean(input.fatal),
      appVersion: entry.appVersion,
    });
  }
  return appendDiagnostic(entry);
}

export async function clearDiagnostics(): Promise<void> {
  try {
    await AsyncStorage.removeItem(DIAGNOSTIC_KEY);
  } catch {
    // لا يعرقل فشل التخزين مسار الاستخدام العادي.
  }
}

export function formatDiagnosticReport(entries: DiagnosticEntry[]): string {
  return JSON.stringify({
    reportVersion: 1,
    createdAt: new Date().toISOString(),
    privacy: "لا يتضمن التقرير أوراق اللاعبين أو رموز الغرفة أو مفاتيح الاتصال.",
    entries,
  }, null, 2);
}

/**
 * سطر أداء نهاية الجولة (أرقام فقط — آمن للخصوصية): يُسجل كمدخل تشخيص
 * واحد لتظهر قياسات المهام في لوحة التشخيص القائمة مع النسخ/المشاركة.
 */
export { formatRoundTimings } from "./perf-format";

export function installGlobalDiagnosticHandler() {
  if (!rejectionHandlerInstalled && Platform.OS === "web" && typeof window !== "undefined" && typeof window.addEventListener === "function") {
    rejectionHandlerInstalled = true;
    window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
      const reason = event?.reason;
      const message = reason instanceof Error ? reason.message : String(reason ?? "Unhandled rejection");
      const stack = reason instanceof Error ? reason.stack : undefined;
      const entry = createEntry({ kind: "javascript", message, stack, fatal: false });
      reportCrashTelemetry({
        kind: "unhandledrejection",
        message: entry.message,
        stack: entry.stack,
        fatal: false,
        appVersion: entry.appVersion,
      });
      void appendDiagnostic(entry);
    });
  }
  if (globalHandlerInstalled) return;
  const errorUtils = (globalThis as typeof globalThis & { ErrorUtils?: GlobalErrorUtils }).ErrorUtils;
  if (!errorUtils?.setGlobalHandler) return;
  globalHandlerInstalled = true;
  const previousHandler = errorUtils.getGlobalHandler?.();
  errorUtils.setGlobalHandler((error, isFatal) => {
    void recordDiagnostic({ kind: "javascript", message: error?.message ?? String(error), stack: error?.stack, fatal: Boolean(isFatal) });
    previousHandler?.(error, isFatal);
  });
}
