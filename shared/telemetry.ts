/**
 * مخططات zod التحققية لأحداث Telemetry المجهولة (للخادم والاختبارات).
 * الثوابت والدوال الخالصة بلا zod موجودة في `shared/telemetry-runtime.ts`.
 */
import { z } from "zod";

import {
  TELEMETRY_EVENTS,
  TELEMETRY_MAX_BATCH_ITEMS,
  TELEMETRY_MAX_COUNT_PER_ITEM,
  TELEMETRY_PLATFORMS,
  type TelemetryEventBatchItem,
} from "./telemetry-runtime";

export * from "./telemetry-runtime";

export const TelemetryEventItemSchema = z
  .object({
    platform: z.enum(TELEMETRY_PLATFORMS),
    event: z.enum(TELEMETRY_EVENTS),
    count: z.number().int().min(1).max(TELEMETRY_MAX_COUNT_PER_ITEM).optional(),
  })
  .strict();

export const TelemetryEventBatchSchema = z
  .object({
    items: z.array(TelemetryEventItemSchema).min(1).max(TELEMETRY_MAX_BATCH_ITEMS),
  })
  .strict();

type _Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const _assertTelemetryTypes: _Mutual<z.infer<typeof TelemetryEventItemSchema>, TelemetryEventBatchItem> = true;
void _assertTelemetryTypes;
