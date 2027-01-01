import { z } from "zod";
import {
  CRASH_KINDS,
  CRASH_MAX_BATCH,
  CRASH_PLATFORMS,
  CRASH_SAMPLE_MAX_LEN,
} from "./crash-telemetry-runtime";

export const CrashReportItemSchema = z
  .object({
    platform: z.enum(CRASH_PLATFORMS),
    appVersion: z.string().trim().min(1).max(24),
    kind: z.enum(CRASH_KINDS),
    fatal: z.boolean(),
    message: z.string().trim().min(1).max(CRASH_SAMPLE_MAX_LEN + 60),
    topFrame: z.string().trim().max(200).optional(),
    fingerprint: z.string().trim().max(64).optional(),
    count: z.number().int().min(1).max(50).optional(),
  })
  .strict();

export const CrashReportBatchSchema = z
  .object({
    items: z.array(CrashReportItemSchema).min(1).max(CRASH_MAX_BATCH),
  })
  .strict();
