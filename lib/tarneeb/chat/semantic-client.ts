/**
 * عميل المصنّف الدلالي المحلي على الخادم (الخطوة 4):
 * - مجهول الهوية بالكامل (بلا ملفات تعريف ارتباط وبلا رمز مصادقة، والنص مقنّع مسبقًا).
 * - طلب متزامن واحد كحد أقصى لكل جلسة + مهلة صارمة 900ms.
 */
import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import { Platform } from "react-native";

import { getApiBaseUrl } from "@/constants/oauth";
import type { AppRouter } from "@/server/routers";
import type { UnmatchedChatAddressee } from "@/shared/chat-insights";
import {
  SEMANTIC_CLIENT_TIMEOUT_MS,
  SEMANTIC_UPGRADE_MIN_CONFIDENCE,
  startZeroDelaySemanticRace,
  type SemanticIntentOutcome,
  type ZeroDelayRaceOptions,
} from "./semantic-race";
import { sanitizeUnmatchedChatText } from "./unmatched-report";

export {
  SEMANTIC_CLIENT_TIMEOUT_MS,
  SEMANTIC_UPGRADE_MIN_CONFIDENCE,
  startZeroDelaySemanticRace,
  type SemanticIntentOutcome,
  type ZeroDelayRaceOptions,
};

let inFlight = false;

function resolveClassifyUrl(): string | null {
  const base = getApiBaseUrl();
  if (base) return `${base}/api/trpc`;
  if (Platform.OS === "web" && typeof window !== "undefined") return "/api/trpc";
  return null;
}

/**
 * طلب تصنيف دلالي مجهول الهوية ومقنّع من الخادم بمهلة صارمة 900ms (طلب متزامن واحد كحد أقصى).
 */
export async function requestSemanticChatIntent(
  rawText: string,
  addressee: UnmatchedChatAddressee = "table",
): Promise<SemanticIntentOutcome | null> {
  if (inFlight) return null;
  const text = sanitizeUnmatchedChatText(rawText);
  if (!text || text.length < 2) return null;
  const url = resolveClassifyUrl();
  if (!url) return null;

  inFlight = true;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), SEMANTIC_CLIENT_TIMEOUT_MS);

  try {
    const client = createTRPCProxyClient<AppRouter>({
      links: [
        httpBatchLink({
          url,
          transformer: superjson,
          fetch(input, init) {
            return globalThis.fetch(input, {
              ...init,
              credentials: "omit",
              signal: controller?.signal ?? init?.signal,
            });
          },
        }),
      ],
    });
    const res = await client.tarneeb.classifyChatIntent.mutate({ text, addressee });
    if (res?.intent && res.confidence >= SEMANTIC_UPGRADE_MIN_CONFIDENCE) {
      return { intent: res.intent, confidence: res.confidence };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    inFlight = false;
  }
}
