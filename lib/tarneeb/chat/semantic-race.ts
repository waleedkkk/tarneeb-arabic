/**
 * سباق زمني نقي (بلا تبعيات React Native) للطبقة الدلالية (الخطوة 4):
 * يضمن صدور الفقاعة عند 1200ms تمامًا بلا أي تأخير إضافي أبدًا،
 * واستبدال الرد الاحتياطي فقط إن وصل تصنيف عالي الثقة (>= 0.7) قبل انتهاء مهلة 900ms.
 */
import type { ChatLexiconIntent } from "../../../shared/chat-lexicon";

export const SEMANTIC_CLIENT_TIMEOUT_MS = 900;
export const SEMANTIC_UPGRADE_MIN_CONFIDENCE = 0.7;

export interface SemanticIntentOutcome {
  intent: ChatLexiconIntent;
  confidence: number;
}

export interface ZeroDelayRaceOptions {
  localDelayMs?: number;
  requestTimeoutMs?: number;
  minConfidence?: number;
  classify: () => Promise<SemanticIntentOutcome | null>;
  onEmit: (upgraded: SemanticIntentOutcome | null) => void;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}

export function startZeroDelaySemanticRace(options: ZeroDelayRaceOptions): { cancel: () => void } {
  const localDelayMs = options.localDelayMs ?? 1200;
  const requestTimeoutMs = options.requestTimeoutMs ?? SEMANTIC_CLIENT_TIMEOUT_MS;
  const minConfidence = options.minConfidence ?? SEMANTIC_UPGRADE_MIN_CONFIDENCE;
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((id) => clearTimeout(id));

  let settled = false;
  let timedOut = false;
  let upgraded: SemanticIntentOutcome | null = null;

  const reqTimer = setTimer(() => {
    timedOut = true;
  }, requestTimeoutMs);

  const emitTimer = setTimer(() => {
    if (settled) return;
    settled = true;
    clearTimer(reqTimer);
    options.onEmit(upgraded);
  }, localDelayMs);

  Promise.resolve()
    .then(() => options.classify())
    .then((result) => {
      if (settled || timedOut || !result) return;
      if (result.confidence >= minConfidence) {
        upgraded = result;
      }
    })
    .catch(() => {
      // أي فشل شبكي يُتجاهل بصمت ويظهر الرد المحلي دون تأخير.
    });

  return {
    cancel: () => {
      if (settled) return;
      settled = true;
      clearTimer(reqTimer);
      clearTimer(emitTimer);
    },
  };
}
