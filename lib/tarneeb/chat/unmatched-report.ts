import {
  UNMATCHED_CHAT_BATCH_MAX,
  UNMATCHED_CHAT_TEXT_MAX,
  type UnmatchedChatAddressee,
  type UnmatchedChatItem,
} from "../../../shared/chat-insights";
import { normalizeArabicChatInput, type FreeTextAnalysis } from "./free-text";

/**
 * تسجيل مجهول للرسائل الحرة التي لم يفهمها المحلّل المحلي (intent === "fallback")
 * لتغذية معجم الدردشة لاحقًا من لوحة الإدارة. وحدة نقية بلا React Native.
 */
export const UNMATCHED_TEXT_MAX = UNMATCHED_CHAT_TEXT_MAX;

const URL_RE = /(?:https?:\/\/|www\.)\S+/gi;
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const HANDLE_RE = /(^|\s)@[\w.]{2,}/g;
/** أرقام هواتف مفصولة بمسافات/شرطات: 7 خانات فأكثر إجمالًا. */
const SPACED_NUMBER_RE = /[0-9٠-٩](?:[\s\-]*[0-9٠-٩]){6,}/g;
/** أي سلسلة أرقام متصلة من 4 خانات فأكثر (النتائج والطلبات ≤ 3 خانات تبقى). */
const LONG_DIGITS_RE = /[0-9٠-٩]{4,}/g;
const LETTER_RE = /[\p{L}]/gu;
const MASK_WORDS = new Set(["رابط", "بريد", "حساب", "رقم"]);

/** تقنيع البيانات الحساسة قبل أي تطبيع أو إرسال. */
export function maskSensitiveChatText(raw: string): string {
  return raw
    .replace(URL_RE, " رابط ")
    .replace(EMAIL_RE, " بريد ")
    .replace(HANDLE_RE, "$1 حساب ")
    .replace(SPACED_NUMBER_RE, " رقم ")
    .replace(LONG_DIGITS_RE, " رقم ")
    .replace(/\s+/g, " ")
    .trim();
}

/** تقنيع + تطبيع + قصّ؛ يعيد null إن لم يبقَ نص ذو معنى. */
export function sanitizeUnmatchedChatText(raw: string): string | null {
  const normalized = normalizeArabicChatInput(maskSensitiveChatText(raw))
    .replace(LONG_DIGITS_RE, "رقم")
    .slice(0, UNMATCHED_TEXT_MAX)
    .trim();
  if (normalized.length < 2) return null;
  const meaningful = normalized
    .split(" ")
    .filter((token) => !MASK_WORDS.has(token))
    .join("");
  const letters = meaningful.match(LETTER_RE)?.length ?? 0;
  if (letters < 2) return null;
  return normalized;
}

/** يبني عنصر التقرير فقط للرسائل غير المفهومة. */
export function buildUnmatchedChatItem(raw: string, analysis: FreeTextAnalysis): UnmatchedChatItem | null {
  if (analysis.intent !== "fallback") return null;
  const text = sanitizeUnmatchedChatText(raw);
  if (!text) return null;
  const addressee: UnmatchedChatAddressee = analysis.addressee.kind;
  return { text, addressee };
}

export interface UnmatchedChatReporterOptions {
  send: (items: UnmatchedChatItem[]) => Promise<unknown>;
  isEnabled?: () => boolean;
  flushDelayMs?: number;
  maxBatch?: number;
  maxPerSession?: number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (handle: ReturnType<typeof setTimeout>) => void;
}

export interface UnmatchedChatReporter {
  /** يعيد true إن قُبلت الرسالة في الطابور. */
  report: (item: UnmatchedChatItem) => boolean;
  flush: () => Promise<void>;
  /** ينتظر انتهاء أي إرسال جارٍ (للاختبارات). */
  idle: () => Promise<void>;
}

/**
 * طابور مجمّع: إزالة التكرار داخل الجلسة، سقف لكل جلسة، إرسال مجمّع بعد مهلة
 * أو عند امتلاء الدفعة. أخطاء الشبكة تُبتلع ولا يُعاد المحاولة (لا حلقات).
 */
export function createUnmatchedChatReporter(options: UnmatchedChatReporterOptions): UnmatchedChatReporter {
  const flushDelayMs = options.flushDelayMs ?? 8_000;
  const maxBatch = Math.min(options.maxBatch ?? UNMATCHED_CHAT_BATCH_MAX, UNMATCHED_CHAT_BATCH_MAX);
  const maxPerSession = options.maxPerSession ?? 30;
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle));
  const seen = new Set<string>();
  let queue: UnmatchedChatItem[] = [];
  let accepted = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inflight: Promise<void> = Promise.resolve();

  const flush = (): Promise<void> => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    if (queue.length === 0) return inflight;
    const batch = queue.slice(0, maxBatch);
    queue = queue.slice(maxBatch);
    inflight = inflight.then(async () => {
      try {
        await options.send(batch);
      } catch {
        // دون اتصال أو خطأ خادم: نتجاهل بصمت.
      }
    });
    if (queue.length > 0) return flush();
    return inflight;
  };

  return {
    report(item) {
      if (options.isEnabled && !options.isEnabled()) return false;
      if (accepted >= maxPerSession) return false;
      if (seen.has(item.text)) return false;
      seen.add(item.text);
      accepted += 1;
      queue.push(item);
      if (queue.length >= maxBatch) {
        void flush();
      } else if (timer === null) {
        timer = setTimer(() => {
          timer = null;
          void flush();
        }, flushDelayMs);
      }
      return true;
    },
    flush,
    idle: () => inflight,
  };
}
