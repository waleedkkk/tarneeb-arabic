/**
 * مخططات zod لمعجم الدردشة (للخادم ولوحة الإدارة والتحقق الصارم).
 * الثوابت والدوال الخالصة بلا zod موجودة في `shared/chat-lexicon-runtime.ts`.
 */
import { z } from "zod";
import {
  CHAT_LEXICON_AUDIENCES,
  CHAT_LEXICON_INTENTS,
  CHAT_LEXICON_PHRASE_MAX,
  CHAT_LEXICON_PHRASES_PER_INTENT_MAX,
  CHAT_LEXICON_REPLIES_MAX,
  CHAT_LEXICON_REPLY_INTENTS,
  CHAT_LEXICON_VOICES,
  CHAT_REPLY_RAW_MAX,
  DEFAULT_SEMANTIC_DAILY_LIMIT,
  SEMANTIC_DAILY_LIMIT_MAX,
  SEMANTIC_DAILY_LIMIT_MIN,
  validateCustomReplyLine,
  type ChatLexiconConfig,
  type ChatLexiconReply,
} from "./chat-lexicon-runtime";

export * from "./chat-lexicon-runtime";

export const chatLexiconReplySchema = z
  .object({
    voice: z.enum(CHAT_LEXICON_VOICES),
    intent: z.enum(CHAT_LEXICON_REPLY_INTENTS),
    audience: z.enum(CHAT_LEXICON_AUDIENCES),
    text: z.string().trim().min(2).max(CHAT_REPLY_RAW_MAX),
  })
  .strict()
  .superRefine((line, ctx) => {
    const reasons = validateCustomReplyLine(line);
    for (const reason of reasons) {
      ctx.addIssue({ code: "custom", message: reason, path: ["text"] });
    }
  });

export const chatLexiconPhraseSchema = z.string().trim().min(2).max(CHAT_LEXICON_PHRASE_MAX);

export const chatLexiconConfigSchema = z
  .object({
    enabled: z.boolean(),
    extraPhrases: z.partialRecord(
      z.enum(CHAT_LEXICON_INTENTS),
      z.array(chatLexiconPhraseSchema).max(CHAT_LEXICON_PHRASES_PER_INTENT_MAX),
    ),
    extraReplies: z.array(chatLexiconReplySchema).max(CHAT_LEXICON_REPLIES_MAX),
    /** تفعيل المصنّف الدلالي المحلي (ONNX INT8) للرسائل منخفضة الثقة — معطّل افتراضيًا. */
    semanticFallbackEnabled: z.boolean().default(false),
    /** السقف اليومي لطلبات المصنّف الدلالي المحلي (يوقف الطبقة تلقائيًا عند بلوغه). */
    semanticDailyLimit: z
      .number()
      .int()
      .min(SEMANTIC_DAILY_LIMIT_MIN)
      .max(SEMANTIC_DAILY_LIMIT_MAX)
      .default(DEFAULT_SEMANTIC_DAILY_LIMIT),
  })
  .strict();

// تحقق وقت الترجمة من تطابق الأنواع بين طبقة التشغيل الخالصة ومخططات zod.
type _AssertReplyA = z.infer<typeof chatLexiconReplySchema> extends ChatLexiconReply ? true : never;
type _AssertReplyB = ChatLexiconReply extends z.infer<typeof chatLexiconReplySchema> ? true : never;
type _AssertConfigA = z.infer<typeof chatLexiconConfigSchema> extends ChatLexiconConfig ? true : never;
type _AssertConfigB = ChatLexiconConfig extends z.infer<typeof chatLexiconConfigSchema> ? true : never;
const _assertLexiconTypes: [_AssertReplyA, _AssertReplyB, _AssertConfigA, _AssertConfigB] = [true, true, true, true];
void _assertLexiconTypes;
