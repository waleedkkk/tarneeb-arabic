/**
 * ضبط كثافة الدردشة وثوابت التبريد الخفيفة فقط — معزولة عن محرك الحوارات
 * (`persona-dialogue.ts` ~87KB) حتى لا يسحب `game-context.tsx` نصوص الشخصيات
 * إلى حزمة الإقلاع الأولى (`__common`).
 */
import type { ChatDensity } from "../types";

export const CHAT_TUNING = {
  /** حدث ملحمي يتجاوز تبريد الطاولة والفئة (لا تبريد المتكلم — متحدث واحد فقط). */
  epicImportance: 90,
  /** أحداث يجب مرورها بعد أي فقاعة عادية قبل التالية. */
  globalCooldownEvents: 2,
  /** أحداث قبل أن يعود نفس المتكلم. */
  speakerCooldownEvents: 4,
  /** أحداث قبل تكرار نفس الفئة. */
  categoryCooldownEvents: 3,
  /** طول سجل النصوص لمنع التكرار المباشر. */
  historySize: 12,
  /** أقصى فقاعات في خيط محادثة واحد (افتتاحية + ردود). */
  maxThreadDepth: 3,
  /** عمر الخيط بالأحداث من الافتتاحية. */
  threadTtlClocks: 8,
  /** أحداث قبل مخاطبة نفس اللاعب باسمه مجددًا. */
  nameCooldownClocks: 8,
  /** عمر ذاكرة الموضوع (للـcallback) بالأحداث. */
  callbackTtlClocks: 6,
} as const;

export interface EffectiveChatTuning {
  globalCooldownEvents: number;
  speakerCooldownEvents: number;
  categoryCooldownEvents: number;
  /** إزاحة عتبة الكلام (موجب = أهدأ/أقل كلامًا، سالب = أكثر حيوية). */
  thresholdDelta: number;
  /** معامل فرصة الرد المتبادل داخل الخيط (1 = متوازن). */
  banterChanceScale: number;
}

export const CHAT_DENSITY_PRESETS: Record<ChatDensity, EffectiveChatTuning> = {
  "هادئ": {
    globalCooldownEvents: 4,
    speakerCooldownEvents: 6,
    categoryCooldownEvents: 5,
    thresholdDelta: 10,
    banterChanceScale: 0.55,
  },
  "متوازن": {
    globalCooldownEvents: CHAT_TUNING.globalCooldownEvents,
    speakerCooldownEvents: CHAT_TUNING.speakerCooldownEvents,
    categoryCooldownEvents: CHAT_TUNING.categoryCooldownEvents,
    thresholdDelta: 0,
    banterChanceScale: 1,
  },
  "حيوي": {
    globalCooldownEvents: 1,
    speakerCooldownEvents: 2,
    categoryCooldownEvents: 2,
    thresholdDelta: -8,
    banterChanceScale: 1.25,
  },
};

let activeChatDensity: ChatDensity = "متوازن";

export function setChatDensity(density: ChatDensity): void {
  activeChatDensity = density in CHAT_DENSITY_PRESETS ? density : "متوازن";
}

export function getChatDensity(): ChatDensity {
  return activeChatDensity;
}

export function effectiveChatTuning(density: ChatDensity = activeChatDensity): EffectiveChatTuning {
  return CHAT_DENSITY_PRESETS[density] ?? CHAT_DENSITY_PRESETS["متوازن"];
}
