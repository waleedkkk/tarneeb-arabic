import type { AiPersonaId, AiPersonaTendency, OpponentPersonaAssignments } from "./types";

export interface AiPersona {
  id: AiPersonaId;
  name: string;
  title: string;
  description: string;
  avatarUri: string;
  avatarSource?: any;
  gender?: "male" | "female";
  tendency: AiPersonaTendency;
  bidBias: number;
  trumpLengthBias: number;
  trumpHonorBias: number;
  leadRankBias: number;
  preserveTrump: boolean;
  preferWinningPressure: boolean;
  trumpControlBias?: number;
  partnerSupportBias?: number;
  cutRiskBias?: number;
  contractSuccessBias?: number;
  trickDiffBias?: number;
  trumpWasteBias?: number;
}

/**
 * كتالوج نصي نقي للشخصيات (بلا require للصور وبلا react-native)
 * ليُشارك مباشرةً بين تطبيق اللعبة ولوحة الإدارة المستقلة.
 */
export const AI_PERSONAS: Record<AiPersonaId, AiPersona> = {
  layaan: {
    id: "layaan", name: "ليان", title: "الحارسة", description: "تحافظ على أوراقها الرابحة ولا ترفع الطلب إلا مع يد موثوقة.",
    avatarUri: "layaan.jpg",
    gender: "female",
    tendency: "تحفّظ",
    bidBias: -0.45, trumpLengthBias: 0.1, trumpHonorBias: 0.85, leadRankBias: -0.12, preserveTrump: true, preferWinningPressure: false,
  },
  hassan: {
    id: "hassan", name: "حسن", title: "المناور", description: "لاعب تكتيكي يقرأ توزيع الأوراق ويفاجئ الخصوم بفتح أنواع غير متوقعة لكسر تحكمهم بالطرنيب.",
    avatarUri: "hassan.jpg",
    gender: "male",
    tendency: "مباغتة",
    bidBias: 0.1, trumpLengthBias: 0.3, trumpHonorBias: 0.5, leadRankBias: -0.08, preserveTrump: true, preferWinningPressure: false,
  },
  jihad: {
    id: "jihad", name: "جهاد", title: "المبادر", description: "يضغط بالأنواع القوية ويسعى إلى حسم اللمّة عند توفر فرصة آمنة.",
    avatarUri: "jihad.jpg",
    gender: "male",
    tendency: "ضغط",
    bidBias: 0.6, trumpLengthBias: 0.8, trumpHonorBias: 0.25, leadRankBias: 0.18, preserveTrump: false, preferWinningPressure: true,
  },
  rania: {
    id: "rania", name: "رانيا", title: "المستدرِجة", description: "تفتح بأنواع متوازنة لاستكشاف الخصوم وتترك الأوراق العالية للحظة الأنسب.",
    avatarUri: "rania.jpg",
    gender: "female",
    tendency: "استدراج",
    bidBias: 0.2, trumpLengthBias: 0.25, trumpHonorBias: 0.65, leadRankBias: -0.05, preserveTrump: true, preferWinningPressure: false,
  },
  abdulsalam: {
    id: "abdulsalam", name: "عبد السلام", title: "قارئ الطاولة", description: "يركّز على الأنواع التي كشفها الخصوم ويختار أقل ورقة رابحة ممكنة بدقة.",
    avatarUri: "abdulsalam.jpg",
    gender: "male",
    tendency: "تحكّم",
    bidBias: 0.1, trumpLengthBias: 0.35, trumpHonorBias: 0.7, leadRankBias: 0.06, preserveTrump: true, preferWinningPressure: false,
  },
  walid: {
    id: "walid", name: "وليد", title: "الشريك الوفي", description: "يلعب بهدوء ويدعم اللمّات التي بدأها فريقه قبل المخاطرة.",
    avatarUri: "walid.jpg",
    gender: "male",
    tendency: "دعم",
    bidBias: 0, trumpLengthBias: 0.5, trumpHonorBias: 0.4, leadRankBias: -0.03, preserveTrump: true, preferWinningPressure: false,
  },
  humam: {
    id: "humam", name: "همام", title: "الجريء", description: "مقاتل هجومي لا يتردد في رفع المزايدة ويسحب طرنيب الخصوم لفرض سيطرته على الطاولة.",
    avatarUri: "humam.jpg",
    gender: "male",
    tendency: "مغامرة",
    bidBias: 0.75, trumpLengthBias: 0.9, trumpHonorBias: 0.3, leadRankBias: 0.22, preserveTrump: false, preferWinningPressure: true,
  },
  // الشخصيات القديمة (أسماء مستعارة) — تبقى للتوافق مع البيانات المحفوظة
  faris: {
    id: "faris", name: "وليد", title: "الشريك الوفي", description: "يلعب بهدوء ويدعم اللمّات التي بدأها فريقه قبل المخاطرة.",
    avatarUri: "walid.jpg",
    gender: "male",
    tendency: "دعم",
    bidBias: 0, trumpLengthBias: 0.5, trumpHonorBias: 0.4, leadRankBias: -0.03, preserveTrump: true, preferWinningPressure: false,
  },
  samar: {
    id: "samar", name: "جهاد", title: "المبادر", description: "يضغط بالأنواع القوية ويسعى إلى حسم اللمّة عند توفر فرصة آمنة.",
    avatarUri: "jihad.jpg",
    gender: "male",
    tendency: "ضغط",
    bidBias: 0.6, trumpLengthBias: 0.8, trumpHonorBias: 0.25, leadRankBias: 0.18, preserveTrump: false, preferWinningPressure: true,
  },
  nader: {
    id: "nader", name: "عبد السلام", title: "قارئ الطاولة", description: "يركّز على الأنواع التي كشفها الخصوم ويختار أقل ورقة رابحة ممكنة بدقة.",
    avatarUri: "abdulsalam.jpg",
    gender: "male",
    tendency: "تحكّم",
    bidBias: 0.1, trumpLengthBias: 0.35, trumpHonorBias: 0.7, leadRankBias: 0.06, preserveTrump: true, preferWinningPressure: false,
  },
};

export const DEFAULT_OPPONENT_PERSONAS: OpponentPersonaAssignments = { 1: "layaan", 2: "walid", 3: "jihad" };

export const AVAILABLE_AI_PERSONA_IDS: AiPersonaId[] = ["layaan", "walid", "jihad", "rania", "abdulsalam", "hassan", "humam"];
export const AVAILABLE_AI_PERSONAS: AiPersona[] = AVAILABLE_AI_PERSONA_IDS.map((id) => AI_PERSONAS[id]);

/** مفاتيح الصور الرمزية الجاهزة للبروفايل والشريك المخصص (تطابق ملفات avatars). */
export const PROFILE_AVATAR_KEYS = ["layaan", "rania", "hassan", "jihad", "abdulsalam", "walid", "humam"] as const;
export type ProfileAvatarKey = (typeof PROFILE_AVATAR_KEYS)[number];

/** الصورتان الافتراضيتان الجديدتان (رجل/امرأة) — بديل وجوه الخصوم. */
export const DEFAULT_PROFILE_AVATARS = ["male", "female"] as const;
export type DefaultProfileAvatar = (typeof DEFAULT_PROFILE_AVATARS)[number];
