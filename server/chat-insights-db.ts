import crypto from "crypto";
import { and, count, desc, eq, inArray, like, sql } from "drizzle-orm";

import { adminAuditLogs, chatUnmatchedMessages } from "../drizzle/schema";
import { sanitizeUnmatchedChatText } from "../lib/tarneeb/chat/unmatched-report";
import {
  UNMATCHED_CHAT_STATUSES,
  type UnmatchedChatItem,
  type UnmatchedChatStatus,
} from "../shared/chat-insights";
import { AdminActionError } from "./admin-db";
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
