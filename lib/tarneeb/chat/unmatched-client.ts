import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import { Platform } from "react-native";

import { getApiBaseUrl } from "@/constants/oauth";
import type { AppRouter } from "@/server/routers";
import type { MatchState, Seat } from "../types";
import { analyzeFreeTextMessage } from "./free-text";
import type { CompiledChatLexicon } from "./lexicon";
import { buildUnmatchedChatItem, createUnmatchedChatReporter, type UnmatchedChatReporter } from "./unmatched-report";

/**
 * ربط تقارير الرسائل غير المفهومة بالخادم. بلا ترويسة مصادقة عمدًا:
 * التقرير مجهول الهوية ولا يُربط بحساب اللاعب.
 */
let reporter: UnmatchedChatReporter | null = null;

function getReporter(): UnmatchedChatReporter | null {
  if (reporter) return reporter;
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
  reporter = createUnmatchedChatReporter({
    send: (items) => client.tarneeb.reportUnmatchedChat.mutate({ items }),
  });
  return reporter;
}

/** يحلّل رسالة اللاعب المحلي ويضعها في الطابور فقط إن لم تُفهم. لا يرمي أبدًا. */
export function reportUnmatchedChatMessage(
  raw: string,
  state: MatchState,
  senderId: Seat = 0,
  lexicon?: CompiledChatLexicon,
): void {
  try {
    // تمرير المعجم المتعلَّم يمنع إعادة الإبلاغ عن عبارات أضافها المشرف مسبقًا.
    const item = buildUnmatchedChatItem(raw, analyzeFreeTextMessage(raw, state, senderId, lexicon));
    if (!item) return;
    getReporter()?.report(item);
  } catch {
    // التقارير تحسينية فقط ولا يجوز أن تؤثر على اللعب.
  }
}
