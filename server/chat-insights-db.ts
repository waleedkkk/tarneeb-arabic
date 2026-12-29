import crypto from "crypto";
import { and, count, desc, eq, inArray, like, sql } from "drizzle-orm";

import { adminAuditLogs, chatUnmatchedMessages } from "../drizzle/schema";
import { sanitizeUnmatchedChatText } from "../lib/tarneeb/chat/unmatched-report";
import {
  UNMATCHED_CHAT_STATUSES,
  type UnmatchedChatItem,
  type UnmatchedChatStatus,
} from "../shared/chat-insights";
import {
  CHAT_LEXICON_INTENT_LABELS,
  CHAT_LEXICON_INTENTS,
  CHAT_LEXICON_PHRASE_MAX,
  CHAT_LEXICON_PHRASES_PER_INTENT_MAX,
  chatLexiconConfigSchema,
  normalizeChatLexiconConfig,
  type ChatLexiconConfig,
  type ChatLexiconIntent,
} from "../shared/chat-lexicon";
import type { GameAdminConfig } from "../shared/game-admin-config";
import { normalizeLexiconPhrase } from "../lib/tarneeb/chat/lexicon";
import {
  AdminActionError,
  getManagedGameAdminConfigWithVersion,
  updateGameAdminConfig,
} from "./admin-db";
import { getDb } from "./db";

/** سقف صفوف الجدول: بعده تُحدَّث العدادات للرسائل الموجودة فقط (لا صفوف جديدة). */
export const MAX_UNMATCHED_CHAT_ROWS = 5_000;

export function hashUnmatchedChatText(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * يعيد تنظيف العناصر على الخادم (لا نثق بالعميل): تقنيع + تطبيع + قصّ،
 * ويُزيل التكرار داخل الدفعة نفسها.
 */
export function prepareUnmatchedChatItems(items: readonly UnmatchedChatItem[]) {
  const seen = new Set<string>();
  const prepared: { textHash: string; text: string; addressee: string }[] = [];
  for (const item of items) {
    const text = sanitizeUnmatchedChatText(item.text);
    if (!text) continue;
    const textHash = hashUnmatchedChatText(text);
    if (seen.has(textHash)) continue;
    seen.add(textHash);
    prepared.push({ textHash, text, addressee: item.addressee });
  }
  return prepared;
}

export async function recordUnmatchedChatMessages(items: readonly UnmatchedChatItem[]): Promise<{ accepted: number }> {
  const prepared = prepareUnmatchedChatItems(items);
  if (prepared.length === 0) return { accepted: 0 };
  const db = await getDb();
  if (!db) return { accepted: 0 };
  try {
    const [{ total }] = await db.select({ total: count() }).from(chatUnmatchedMessages);
    const canInsert = Number(total) < MAX_UNMATCHED_CHAT_ROWS;
    let accepted = 0;
    for (const row of prepared) {
      if (canInsert) {
        await db
          .insert(chatUnmatchedMessages)
          .values(row)
          .onDuplicateKeyUpdate({
            set: {
              hits: sql`${chatUnmatchedMessages.hits} + 1`,
              lastSeenAt: sql`CURRENT_TIMESTAMP`,
            },
          });
      } else {
        await db
          .update(chatUnmatchedMessages)
          .set({ hits: sql`${chatUnmatchedMessages.hits} + 1`, lastSeenAt: sql`CURRENT_TIMESTAMP` })
          .where(eq(chatUnmatchedMessages.textHash, row.textHash));
      }
      accepted += 1;
    }
    return { accepted };
  } catch (error) {
    console.warn("[ChatInsights] Failed to record unmatched messages:", error);
    return { accepted: 0 };
  }
}

/**
 * حفظ «اقتراح نية» عالي الثقة من المصنّف الدلالي المحلي على صف الرسالة غير المفهومة
 * ليعتمده المشرف بنقرة واحدة في تبويب «تعلّم الدردشة» دون إعادة تعليق اللعب.
 */
export async function recordUnmatchedChatSuggestion(
  rawText: string,
  addressee: UnmatchedChatItem["addressee"],
  suggestedIntent: ChatLexiconIntent,
  confidence: number,
): Promise<boolean> {
  const text = sanitizeUnmatchedChatText(rawText);
  if (!text) return false;
  const db = await getDb();
  if (!db) return false;
  const textHash = hashUnmatchedChatText(text);
  const confidencePct = Math.max(0, Math.min(100, Math.round(confidence * 100)));
  try {
    const [{ total }] = await db.select({ total: count() }).from(chatUnmatchedMessages);
    if (Number(total) < MAX_UNMATCHED_CHAT_ROWS) {
      await db
        .insert(chatUnmatchedMessages)
        .values({
          textHash,
          text,
          addressee,
          suggestedIntent,
          suggestedConfidence: confidencePct,
        })
        .onDuplicateKeyUpdate({
          set: {
            suggestedIntent,
            suggestedConfidence: confidencePct,
            lastSeenAt: sql`CURRENT_TIMESTAMP`,
          },
        });
    } else {
      await db
        .update(chatUnmatchedMessages)
        .set({
          suggestedIntent,
          suggestedConfidence: confidencePct,
          lastSeenAt: sql`CURRENT_TIMESTAMP`,
        })
        .where(eq(chatUnmatchedMessages.textHash, textHash));
    }
    return true;
  } catch (error) {
    console.warn("[ChatInsights] Failed to record semantic suggestion:", error);
    return false;
  }
}

export interface ListUnmatchedChatInput {
  status: UnmatchedChatStatus | "all";
  sort: "hits" | "recent";
  search?: string;
  limit: number;
}

export async function listUnmatchedChatMessages(input: ListUnmatchedChatInput) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const filters = [];
  if (input.status !== "all") filters.push(eq(chatUnmatchedMessages.status, input.status));
  const search = input.search ? sanitizeUnmatchedChatText(input.search) ?? input.search.trim() : "";
  if (search) filters.push(like(chatUnmatchedMessages.text, `%${search.replace(/[%_\\]/g, "\\$&")}%`));
  const where = filters.length > 0 ? and(...filters) : undefined;
  const orderBy =
    input.sort === "recent"
      ? [desc(chatUnmatchedMessages.lastSeenAt), desc(chatUnmatchedMessages.id)]
      : [desc(chatUnmatchedMessages.hits), desc(chatUnmatchedMessages.lastSeenAt)];
  const [items, statusRows] = await Promise.all([
    db.select().from(chatUnmatchedMessages).where(where).orderBy(...orderBy).limit(input.limit),
    db
      .select({
        status: chatUnmatchedMessages.status,
        total: count(),
        hits: sql<number>`COALESCE(SUM(${chatUnmatchedMessages.hits}), 0)`,
      })
      .from(chatUnmatchedMessages)
      .groupBy(chatUnmatchedMessages.status),
  ]);
  const totals = Object.fromEntries(
    UNMATCHED_CHAT_STATUSES.map((status) => [status, { messages: 0, hits: 0 }]),
  ) as Record<UnmatchedChatStatus, { messages: number; hits: number }>;
  for (const row of statusRows) {
    totals[row.status] = { messages: Number(row.total), hits: Number(row.hits) };
  }
  return { items, totals, capacity: MAX_UNMATCHED_CHAT_ROWS };
}

export async function setUnmatchedChatStatus(actorUserId: number, ids: number[], status: UnmatchedChatStatus) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  if (ids.length === 0) return { updated: 0 };
  await db.update(chatUnmatchedMessages).set({ status }).where(inArray(chatUnmatchedMessages.id, ids));
  await db.insert(adminAuditLogs).values({
    actorUserId,
    targetUserId: null,
    action: "chat_insights_status",
    details: JSON.stringify({ count: ids.length, status }),
  });
  return { updated: ids.length };
}

export async function deleteUnmatchedChatMessages(actorUserId: number, ids: number[]) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  if (ids.length === 0) return { deleted: 0 };
  await db.delete(chatUnmatchedMessages).where(inArray(chatUnmatchedMessages.id, ids));
  await db.insert(adminAuditLogs).values({
    actorUserId,
    targetUserId: null,
    action: "chat_insights_delete",
    details: JSON.stringify({ count: ids.length }),
  });
  return { deleted: ids.length };
}

// ───────────────────────── معجم الدردشة (الخطوة 2) ─────────────────────────

/** قراءة معجم الدردشة الحالي من إعدادات اللعبة مع رقم النسخة. */
export async function getChatLexiconConfig(): Promise<{ lexicon: ChatLexiconConfig; version: number }> {
  const { config, version } = await getManagedGameAdminConfigWithVersion();
  return { lexicon: normalizeChatLexiconConfig(config.content.chatLexicon), version };
}

async function saveLexiconIntoConfig(actorUserId: number, lexicon: ChatLexiconConfig) {
  const { config } = await getManagedGameAdminConfigWithVersion();
  const next: GameAdminConfig = { ...config, content: { ...config.content, chatLexicon: lexicon } };
  await updateGameAdminConfig(actorUserId, next);
  return getChatLexiconConfig();
}

/**
 * حفظ المعجم كاملًا (العبارات + الردود + مفتاح التفعيل) عبر مسار حفظ الإعدادات نفسه،
 * فيُسجَّل في سجل النسخ والتدقيق ويقبل الاسترجاع. الردود المخالفة للحراسة تُرفض برسالة واضحة.
 */
export async function saveChatLexiconConfig(actorUserId: number, raw: unknown) {
  const parsed = chatLexiconConfigSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new AdminActionError("INVALID_INPUT", first?.message ?? "صيغة المعجم غير صالحة.");
  }
  const lexicon = parsed.data;
  for (const intent of CHAT_LEXICON_INTENTS) {
    for (const phrase of lexicon.extraPhrases[intent] ?? []) {
      const result = normalizeLexiconPhrase(phrase);
      if (!result.ok) {
        throw new AdminActionError("INVALID_INPUT", `«${phrase}»: ${result.reason}`);
      }
    }
  }
  return saveLexiconIntoConfig(actorUserId, lexicon);
}

/**
 * «ربط بنية»: يضيف نص رسالة غير مفهومة (بعد التطبيع) إلى عبارات النية المختارة،
 * ثم يعلّم الرسائل المرتبطة بأنها «تمت المراجعة».
 */
export async function addChatLexiconPhrase(
  actorUserId: number,
  input: { text: string; intent: ChatLexiconIntent; messageIds?: number[] },
) {
  const result = normalizeLexiconPhrase(input.text);
  if (!result.ok) throw new AdminActionError("INVALID_INPUT", result.reason);
  if (result.phrase.length > CHAT_LEXICON_PHRASE_MAX) {
    throw new AdminActionError("INVALID_INPUT", `العبارة أطول من ${CHAT_LEXICON_PHRASE_MAX} حرفًا.`);
  }
  const { lexicon } = await getChatLexiconConfig();
  const normalizedOf = (phrase: string): string | null => {
    const normalized = normalizeLexiconPhrase(phrase);
    return normalized.ok ? normalized.phrase : null;
  };
  const existingIntent = CHAT_LEXICON_INTENTS.find((intent) =>
    (lexicon.extraPhrases[intent] ?? []).some((phrase) => normalizedOf(phrase) === result.phrase),
  );
  let alreadyPresent = false;
  let saved = { lexicon, version: 0 };
  if (existingIntent === input.intent) {
    alreadyPresent = true;
  } else {
    if (existingIntent) {
      throw new AdminActionError(
        "CONFLICT",
        `العبارة مربوطة مسبقًا بنية «${CHAT_LEXICON_INTENT_LABELS[existingIntent]}». احذفها من هناك أولًا.`,
      );
    }
    const list = lexicon.extraPhrases[input.intent] ?? [];
    if (list.length >= CHAT_LEXICON_PHRASES_PER_INTENT_MAX) {
      throw new AdminActionError(
        "CONFLICT",
        `بلغت نية «${CHAT_LEXICON_INTENT_LABELS[input.intent]}» الحد الأقصى (${CHAT_LEXICON_PHRASES_PER_INTENT_MAX} عبارة).`,
      );
    }
    saved = await saveLexiconIntoConfig(actorUserId, {
      ...lexicon,
      extraPhrases: { ...lexicon.extraPhrases, [input.intent]: [...list, result.phrase] },
    });
  }
  const ids = input.messageIds ?? [];
  if (ids.length > 0) await setUnmatchedChatStatus(actorUserId, ids, "reviewed");
  if (alreadyPresent) saved = await getChatLexiconConfig();
  return { phrase: result.phrase, alreadyPresent, ...saved };
}
