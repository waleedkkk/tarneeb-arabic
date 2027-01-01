/**
 * تحويل معجم الدردشة القادم من لوحة الإدارة إلى بنية جاهزة للمطابقة السريعة.
 * - العبارات تُطبَّع بنفس تطبيع المحلل، وتُستبعد القصيرة جدًا أو الشائعة (stop-list)، وتُرتّب الأطول أولًا.
 * - الردود تمر مجددًا بحراسة اللهجة/الطول/الجنس (حماية من إعدادات قديمة أو معدّلة يدويًا).
 * التحويل مخزّن بحسب مرجع كائن الإعدادات، فلا يتكرر مع كل رسالة.
 */
import {
  CALM_CHAT_VOICES,
  CHAT_LEXICON_INTENTS,
  CHAT_LEXICON_PHRASE_MIN_NORMALIZED,
  CHAT_LEXICON_STOP_PHRASES,
  validateCustomReplyLine,
  type ChatLexiconConfig,
  type ChatLexiconIntent,
  type ChatLexiconReply,
} from "../../../shared/chat-lexicon-runtime";
import type { DialogueMood } from "../chat-types";
import { extractEmbeddedEmoji, normalizeArabicChatInput, type FreeTextIntent } from "./free-text";
import type { FreeTextReplyLine } from "./free-text-replies";

// فحص وقت الترجمة: كل نية في المعجم القابل للتحرير يجب أن تكون نية معروفة للمحلل.
const LEXICON_INTENTS_ARE_FREE_TEXT_INTENTS: readonly FreeTextIntent[] = CHAT_LEXICON_INTENTS;
void LEXICON_INTENTS_ARE_FREE_TEXT_INTENTS;

export interface CompiledChatLexiconPhrase {
  intent: ChatLexiconIntent;
  /** العبارة بعد التطبيع. */
  phrase: string;
}

export interface CompiledChatLexicon {
  phrases: readonly CompiledChatLexiconPhrase[];
  repliesByVoice: Readonly<Record<string, readonly FreeTextReplyLine[]>>;
}

/** نتيجة تطبيع عبارة المشرف: النص المطبّع أو سبب الرفض. */
export function normalizeLexiconPhrase(raw: string): { ok: true; phrase: string } | { ok: false; reason: string } {
  const phrase = normalizeArabicChatInput(raw);
  if (phrase.length < CHAT_LEXICON_PHRASE_MIN_NORMALIZED) {
    return { ok: false, reason: "العبارة قصيرة جدًا بعد التطبيع." };
  }
  if (CHAT_LEXICON_STOP_PHRASES.has(phrase)) {
    return { ok: false, reason: "العبارة شائعة جدًا وستلتقط رسائل غير مقصودة." };
  }
  return { ok: true, phrase };
}

function moodFor(reply: ChatLexiconReply): DialogueMood {
  if (CALM_CHAT_VOICES.has(reply.voice)) return "calm";
  switch (reply.intent) {
    case "taunt":
      return "confident";
    case "laugh":
    case "fallback":
      return "playful";
    case "apology":
    case "focus":
    case "tactical":
      return "calm";
    case "shock":
    case "cheer":
      return "excited";
    default:
      return "happy";
  }
}

const cache = new WeakMap<object, CompiledChatLexicon | null>();

/**
 * يعيد `undefined` عندما يكون المعجم معطّلًا أو فارغًا — فيبقى سلوك المحلل والردود مطابقًا تمامًا للمدمج.
 */
export function compileChatLexicon(
  config: ChatLexiconConfig | null | undefined,
): CompiledChatLexicon | undefined {
  if (!config || typeof config !== "object") return undefined;
  const cached = cache.get(config);
  if (cached !== undefined) return cached ?? undefined;

  let compiled: CompiledChatLexicon | null = null;
  if (config.enabled) {
    const phrases: CompiledChatLexiconPhrase[] = [];
    const seen = new Set<string>();
    for (const intent of CHAT_LEXICON_INTENTS) {
      for (const raw of config.extraPhrases?.[intent] ?? []) {
        const result = normalizeLexiconPhrase(raw);
        if (!result.ok || seen.has(result.phrase)) continue;
        seen.add(result.phrase);
        phrases.push({ intent, phrase: result.phrase });
      }
    }
    phrases.sort((a, b) => b.phrase.length - a.phrase.length);

    const repliesByVoice: Record<string, FreeTextReplyLine[]> = {};
    for (const reply of config.extraReplies ?? []) {
      if (validateCustomReplyLine(reply).length > 0) continue;
      const text = reply.text.trim();
      const emoji = extractEmbeddedEmoji(text);
      const line: FreeTextReplyLine = {
        text,
        intent: reply.intent,
        audience: reply.audience,
        mood: moodFor(reply),
        ...(emoji ? { emoji } : {}),
      };
      (repliesByVoice[reply.voice] ??= []).push(line);
    }

    if (phrases.length > 0 || Object.keys(repliesByVoice).length > 0) {
      compiled = { phrases, repliesByVoice };
    }
  }
  cache.set(config, compiled);
  return compiled ?? undefined;
}
