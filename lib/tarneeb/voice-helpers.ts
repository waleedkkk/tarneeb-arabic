import type { AiPersonaId } from "./types";

export type PersonaGender = "male" | "female";

export interface PersonaVoiceConfig {
  gender: PersonaGender;
  pitch: number;
  rate: number;
  preferredKeywords: string[];
}

export const PERSONA_VOICE_CONFIGS: Record<string, PersonaVoiceConfig> = {
  // شخصيات مؤنثة — نبرة صوت ناعمة ومرتفعة مع تفضيل الأصوات النسائية
  layaan: {
    gender: "female",
    pitch: 1.45,
    rate: 1.06,
    preferredKeywords: ["female", "woman", "salma", "laila", "zariyah", "f0", "ar-eg-female"],
  },
  rania: {
    gender: "female",
    pitch: 1.36,
    rate: 0.98,
    preferredKeywords: ["female", "woman", "mariam", "hoda", "zeina", "f0", "ar-xa-female"],
  },
  samar: {
    gender: "female",
    pitch: 1.42,
    rate: 1.02,
    preferredKeywords: ["female", "woman", "salma", "f0", "girl"],
  },

  // شخصيات مذكرة — نبرة صوت رجالية عميقة وفخمة مع تفضيل الأصوات الرجالية
  walid: {
    gender: "male",
    pitch: 0.82,
    rate: 0.95,
    preferredKeywords: ["male", "man", "tarik", "maged", "m0", "ar-xa-male"],
  },
  hassan: {
    gender: "male",
    pitch: 0.70,
    rate: 0.92,
    preferredKeywords: ["male", "man", "naayf", "hamed", "m0"],
  },
  jihad: {
    gender: "male",
    pitch: 0.88,
    rate: 1.05,
    preferredKeywords: ["male", "man", "tarik", "m0"],
  },
  abdulsalam: {
    gender: "male",
    pitch: 0.74,
    rate: 0.90,
    preferredKeywords: ["male", "man", "maged", "shakir", "m0"],
  },
  humam: {
    gender: "male",
    pitch: 0.78,
    rate: 0.98,
    preferredKeywords: ["male", "man", "tarik", "m0"],
  },
  faris: {
    gender: "male",
    pitch: 0.84,
    rate: 0.96,
    preferredKeywords: ["male", "man", "m0"],
  },
  nader: {
    gender: "male",
    pitch: 0.75,
    rate: 0.92,
    preferredKeywords: ["male", "man", "m0"],
  },

  // صوت اللاعب البشري الافتراضي
  human: {
    gender: "male",
    pitch: 1.0,
    rate: 1.0,
    preferredKeywords: ["male", "man"],
  },
};

/**
 * اختيار أفضل صوت متوفر على الجهاز/المتصفح بناءً على جنس الشخصية (مذكر أو مؤنث)
 */
export function findBestVoiceForGender(
  voices: { identifier: string; name: string; language?: string }[],
  gender: PersonaGender,
  preferredKeywords: string[] = []
): string | undefined {
  if (!voices || voices.length === 0) return undefined;

  // حصر الأصوات التي تدعم اللغة العربية
  const arVoices = voices.filter(
    (v) => v.language && v.language.toLowerCase().startsWith("ar")
  );
  const pool = arVoices.length > 0 ? arVoices : voices;

  // 1. البحث بالكلمات المفتاحية المخصصة للشخصية
  for (const kw of preferredKeywords) {
    const found = pool.find(
      (v) =>
        v.name.toLowerCase().includes(kw.toLowerCase()) ||
        v.identifier.toLowerCase().includes(kw.toLowerCase())
    );
    if (found) return found.identifier;
  }

  // 2. البحث بالكلمات الدلالية الشائعة لجنس الصوت
  const femaleKeywords = [
    "female",
    "woman",
    "laila",
    "salma",
    "mariam",
    "hoda",
    "zeina",
    "zariyah",
    "f0",
    "girl",
    "shatha",
    "sana",
  ];
  const maleKeywords = [
    "male",
    "man",
    "maged",
    "tarik",
    "naayf",
    "hamed",
    "shakir",
    "m0",
    "boy",
    "youssef",
    "bilal",
  ];
  const targetKeywords = gender === "female" ? femaleKeywords : maleKeywords;

  const genderMatched = pool.find((v) =>
    targetKeywords.some(
      (kw) =>
        v.name.toLowerCase().includes(kw) ||
        v.identifier.toLowerCase().includes(kw)
    )
  );
  if (genderMatched) return genderMatched.identifier;

  // 3. في حال وجود أكثر من صوت عربي دون تسمية واضحة للجنس، يتم التنويع بينها
  if (pool.length > 1) {
    return gender === "female"
      ? pool[pool.length - 1].identifier
      : pool[0].identifier;
  }

  return pool[0]?.identifier;
}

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
