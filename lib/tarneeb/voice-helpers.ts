import type { AiPersonaId } from "./types";

export interface PersonaVoiceConfig {
  pitch: number;
  rate: number;
}

export const PERSONA_VOICE_CONFIGS: Record<string, PersonaVoiceConfig> = {
  // وليد: متزن ورزين
  walid: { pitch: 0.9, rate: 0.96 },
  // ليان: مرحة وحيوية
  layaan: { pitch: 1.25, rate: 1.05 },
  // حسان: وقور وعميق
  hassan: { pitch: 0.82, rate: 0.94 },
  // جهاد: حماسي وسريع
  jihad: { pitch: 1.05, rate: 1.08 },
  // رانية: واثقة وذكية
  rania: { pitch: 1.18, rate: 1.0 },
  // عبد السلام: هادئ وكلاسيكي
  abdulsalam: { pitch: 0.85, rate: 0.92 },
  // همام: دقيق وحسابي
  humam: { pitch: 0.95, rate: 1.0 },
  // فارس: مقدام ومغامر
  faris: { pitch: 1.12, rate: 1.05 },
  // سمر: استراتيجية وسريعة البديهة
  samar: { pitch: 1.22, rate: 1.02 },
  // نادر: صبور وحكيم
  nader: { pitch: 0.88, rate: 0.95 },
  // صوت الاعب البشري الافتراضي
  human: { pitch: 1.0, rate: 1.0 },
};

/**
 * إزالة الرموز التعبيرية وعلامات الترقيم الزائدة لنطق النص العربي بسلاسة
 */
export function cleanTextForSpeech(text: string): string {
  if (!text) return "";
  return text
    // إزالة الرموز التعبيرية
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
    // إزالة علامات التعجب والاستفهام المتكررة
    .replace(/[!！؟?]+/g, "")
    .trim();
}
