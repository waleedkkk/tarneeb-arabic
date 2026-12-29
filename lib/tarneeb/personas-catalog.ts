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

/** الصورتان الافتراضيتان للرجل والمرأة مع المفتاح المحايد الافتراضي للضيف. */
export const GUEST_DEFAULT_AVATAR_KEY = "guest" as const;
export const DEFAULT_PROFILE_AVATARS = [GUEST_DEFAULT_AVATAR_KEY, "male", "female"] as const;
export type DefaultProfileAvatar = (typeof DEFAULT_PROFILE_AVATARS)[number];

export type AvatarCategory = "male" | "female" | "symbolic" | "funny";

export interface SelectableAvatarMeta {
  key: string;
  label: string;
  category: AvatarCategory;
  defaultGender: "male" | "female" | null;
  filename: string;
}

/** كتالوج الصور الرمزية الكامل (58 صورة): الافتراضيتان + طقم الزمرد (16) + الطقم الملوّن (16) + طقم المجالس (16) + الكوميدي (8). */
export const BUILTIN_SELECTABLE_AVATARS: readonly SelectableAvatarMeta[] = [
  // الافتراضيات
  { key: "male", label: "كلاسيكي (رجل)", category: "male", defaultGender: "male", filename: "default-man.jpg" },
  { key: "female", label: "كلاسيكي (امرأة)", category: "female", defaultGender: "female", filename: "default-woman.jpg" },
  // ذكور — الطقم الزمردي (4)
  { key: "avatar-male-classic", label: "رسم زيتي زمردي", category: "male", defaultGender: "male", filename: "avatar-male-classic.jpg" },
  { key: "avatar-male-modern", label: "ثلاثي الأبعاد زمردي", category: "male", defaultGender: "male", filename: "avatar-male-modern.jpg" },
  { key: "avatar-male-royal", label: "فيكتور ملكي", category: "male", defaultGender: "male", filename: "avatar-male-royal.jpg" },
  { key: "avatar-male-art", label: "ألوان مائية حكيم", category: "male", defaultGender: "male", filename: "avatar-male-art.jpg" },
  // ذكور — الطقم الملوّن (4)
  { key: "avatar-vivid-male-cafe", label: "مقهى دافئ", category: "male", defaultGender: "male", filename: "avatar-vivid-male-cafe.jpg" },
  { key: "avatar-vivid-male-sapphire", label: "ياقوت أزرق", category: "male", defaultGender: "male", filename: "avatar-vivid-male-sapphire.jpg" },
  { key: "avatar-vivid-male-burgundy", label: "عنابي أصيل", category: "male", defaultGender: "male", filename: "avatar-vivid-male-burgundy.jpg" },
  { key: "avatar-vivid-male-elder", label: "شيخ سماوي", category: "male", defaultGender: "male", filename: "avatar-vivid-male-elder.jpg" },
  // ذكور — طقم المجالس (8)
  { key: "avatar-majlis-male-courtyard", label: "فناء الشام", category: "male", defaultGender: "male", filename: "avatar-majlis-male-courtyard.jpg" },
  { key: "avatar-majlis-male-ghutra", label: "غترة السهرة", category: "male", defaultGender: "male", filename: "avatar-majlis-male-ghutra.jpg" },
  { key: "avatar-majlis-male-glasses", label: "أنيق المجلس", category: "male", defaultGender: "male", filename: "avatar-majlis-male-glasses.jpg" },
  { key: "avatar-majlis-male-bisht", label: "وقار البشت", category: "male", defaultGender: "male", filename: "avatar-majlis-male-bisht.jpg" },
  { key: "avatar-majlis-male-emerald-cafe", label: "قهوة المساء", category: "male", defaultGender: "male", filename: "avatar-majlis-male-emerald-cafe.jpg" },
  { key: "avatar-majlis-male-scarf", label: "وشاح العنّابي", category: "male", defaultGender: "male", filename: "avatar-majlis-male-scarf.jpg" },
  { key: "avatar-majlis-male-strategist", label: "حكيم الطاولة", category: "male", defaultGender: "male", filename: "avatar-majlis-male-strategist.jpg" },
  { key: "avatar-majlis-male-keffiyeh", label: "كوفية الأصالة", category: "male", defaultGender: "male", filename: "avatar-majlis-male-keffiyeh.jpg" },
  // إناث — الطقم الزمردي (4)
  { key: "avatar-female-classic", label: "رسم زيتي زمردي", category: "female", defaultGender: "female", filename: "avatar-female-classic.jpg" },
  { key: "avatar-female-modern", label: "ثلاثي الأبعاد زمردي", category: "female", defaultGender: "female", filename: "avatar-female-modern.jpg" },
  { key: "avatar-female-royal", label: "فيكتور ملكي", category: "female", defaultGender: "female", filename: "avatar-female-royal.jpg" },
  { key: "avatar-female-art", label: "ألوان مائية دافئة", category: "female", defaultGender: "female", filename: "avatar-female-art.jpg" },
  // إناث — الطقم الملوّن (4)
  { key: "avatar-vivid-female-ruby", label: "ياقوت قرمزي", category: "female", defaultGender: "female", filename: "avatar-vivid-female-ruby.jpg" },
  { key: "avatar-vivid-female-teal", label: "فيروزي عصري", category: "female", defaultGender: "female", filename: "avatar-vivid-female-teal.jpg" },
  { key: "avatar-vivid-female-amethyst", label: "بنفسجي ملكي", category: "female", defaultGender: "female", filename: "avatar-vivid-female-amethyst.jpg" },
  { key: "avatar-vivid-female-rose", label: "وردي وزعفراني", category: "female", defaultGender: "female", filename: "avatar-vivid-female-rose.jpg" },
  // إناث — طقم المجالس (8)
  { key: "avatar-majlis-female-emerald-silk", label: "حرير زمردي", category: "female", defaultGender: "female", filename: "avatar-majlis-female-emerald-silk.jpg" },
  { key: "avatar-majlis-female-coral", label: "إشراقة المرجان", category: "female", defaultGender: "female", filename: "avatar-majlis-female-coral.jpg" },
  { key: "avatar-majlis-female-navy-gold", label: "كحلي مذهّب", category: "female", defaultGender: "female", filename: "avatar-majlis-female-navy-gold.jpg" },
  { key: "avatar-majlis-female-pearl", label: "لؤلؤ دافئ", category: "female", defaultGender: "female", filename: "avatar-majlis-female-pearl.jpg" },
  { key: "avatar-majlis-female-mustard-cafe", label: "مقهى الدفء", category: "female", defaultGender: "female", filename: "avatar-majlis-female-mustard-cafe.jpg" },
  { key: "avatar-majlis-female-plum-lantern", label: "فانوس المساء", category: "female", defaultGender: "female", filename: "avatar-majlis-female-plum-lantern.jpg" },
  { key: "avatar-majlis-female-sage", label: "هدوء المريمية", category: "female", defaultGender: "female", filename: "avatar-majlis-female-sage.jpg" },
  { key: "avatar-majlis-female-indigo-shawl", label: "أصالة المجلس", category: "female", defaultGender: "female", filename: "avatar-majlis-female-indigo-shawl.jpg" },
  // رموز وفنّي — الطقم الزمردي (8)
  { key: "avatar-sym-falcon", label: "صقر زمردي", category: "symbolic", defaultGender: null, filename: "avatar-sym-falcon.jpg" },
  { key: "avatar-sym-lion", label: "أسد زمردي", category: "symbolic", defaultGender: null, filename: "avatar-sym-lion.jpg" },
  { key: "avatar-sym-dallah", label: "دلة زمردية", category: "symbolic", defaultGender: null, filename: "avatar-sym-dallah.jpg" },
  { key: "avatar-sym-crown-spade", label: "تاج البستوني", category: "symbolic", defaultGender: null, filename: "avatar-sym-crown-spade.jpg" },
  { key: "avatar-sym-wolf", label: "ذئب استراتيجي", category: "symbolic", defaultGender: null, filename: "avatar-sym-wolf.jpg" },
  { key: "avatar-sym-owl", label: "بومة الهلال", category: "symbolic", defaultGender: null, filename: "avatar-sym-owl.jpg" },
  { key: "avatar-sym-knight", label: "فارس الشطرنج", category: "symbolic", defaultGender: null, filename: "avatar-sym-knight.jpg" },
  { key: "avatar-sym-lantern", label: "فانوس المجلس", category: "symbolic", defaultGender: null, filename: "avatar-sym-lantern.jpg" },
  // رموز وفنّي — الطقم الملوّن (8)
  { key: "avatar-vivid-sym-falcon", label: "صقر السماء", category: "symbolic", defaultGender: null, filename: "avatar-vivid-sym-falcon.jpg" },
  { key: "avatar-vivid-sym-lion", label: "أسد الياقوت", category: "symbolic", defaultGender: null, filename: "avatar-vivid-sym-lion.jpg" },
  { key: "avatar-vivid-sym-dallah", label: "دلة النحاس", category: "symbolic", defaultGender: null, filename: "avatar-vivid-sym-dallah.jpg" },
  { key: "avatar-vivid-sym-spade", label: "بستوني أرجواني", category: "symbolic", defaultGender: null, filename: "avatar-vivid-sym-spade.jpg" },
  { key: "avatar-vivid-sym-wolf", label: "ذئب الجليد", category: "symbolic", defaultGender: null, filename: "avatar-vivid-sym-wolf.jpg" },
  { key: "avatar-vivid-sym-owl", label: "بومة الليل", category: "symbolic", defaultGender: null, filename: "avatar-vivid-sym-owl.jpg" },
  { key: "avatar-vivid-sym-knight", label: "حصان العاج", category: "symbolic", defaultGender: null, filename: "avatar-vivid-sym-knight.jpg" },
  { key: "avatar-vivid-sym-lantern", label: "فانوس الفجر", category: "symbolic", defaultGender: null, filename: "avatar-vivid-sym-lantern.jpg" },
  // كوميدي (8)
  { key: "avatar-funny-cat-cards", label: "قط الطربوش", category: "funny", defaultGender: null, filename: "avatar-funny-cat-cards.jpg" },
  { key: "avatar-funny-camel-cool", label: "جمل القهوة", category: "funny", defaultGender: null, filename: "avatar-funny-camel-cool.jpg" },
  { key: "avatar-funny-uncle-shock", label: "العم المصدوم", category: "funny", defaultGender: "male", filename: "avatar-funny-uncle-shock.jpg" },
  { key: "avatar-funny-grandma-boss", label: "الجدّة الملكة", category: "funny", defaultGender: "female", filename: "avatar-funny-grandma-boss.jpg" },
  { key: "avatar-funny-panda-bluff", label: "باندا الخدعة", category: "funny", defaultGender: null, filename: "avatar-funny-panda-bluff.jpg" },
  { key: "avatar-funny-rooster-king", label: "الديك المغرور", category: "funny", defaultGender: null, filename: "avatar-funny-rooster-king.jpg" },
  { key: "avatar-funny-monkey-joker", label: "قرد الجوكر", category: "funny", defaultGender: null, filename: "avatar-funny-monkey-joker.jpg" },
  { key: "avatar-funny-penguin-tea", label: "بطريق الشاي", category: "funny", defaultGender: null, filename: "avatar-funny-penguin-tea.jpg" },
] as const;

export const SELECTABLE_AVATAR_KEYS: readonly string[] = BUILTIN_SELECTABLE_AVATARS.map((item) => item.key);

export const FEMALE_AVATAR_KEYS: ReadonlySet<string> = new Set([
  "female",
  "layaan",
  "rania",
  ...BUILTIN_SELECTABLE_AVATARS.filter((item) => item.defaultGender === "female").map((item) => item.key),
]);

const SELECTABLE_AVATAR_MAP = new Map<string, SelectableAvatarMeta>(
  BUILTIN_SELECTABLE_AVATARS.map((item) => [item.key, item]),
);

export function getSelectableAvatarMeta(key: string): SelectableAvatarMeta | undefined {
  return SELECTABLE_AVATAR_MAP.get(key);
}

export function inferGenderFromAvatarKey(
  avatarKey: string | null | undefined,
  remoteAvatars?: ReadonlyMap<string, { category: AvatarCategory }>,
): "male" | "female" | null {
  if (!avatarKey) return null;
  if (FEMALE_AVATAR_KEYS.has(avatarKey)) return "female";
  const builtin = SELECTABLE_AVATAR_MAP.get(avatarKey);
  if (builtin) return builtin.defaultGender;
  if (avatarKey === "male" || avatarKey === "hassan" || avatarKey === "jihad" || avatarKey === "abdulsalam" || avatarKey === "walid" || avatarKey === "humam") {
    return "male";
  }
  const remote = remoteAvatars?.get(avatarKey);
  if (remote) {
    if (remote.category === "female") return "female";
    if (remote.category === "male") return "male";
  }
  return null;
}

