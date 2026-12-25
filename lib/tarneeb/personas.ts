import type { AiPersonaId, AiPersonaTendency, OpponentPersonaAssignments, OpponentSelectionMode, PersonaRef, Player } from "./types";
import type { CustomPartnerData } from "./storage";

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

export function getPersonaAvatarSource(avatarUri: string): any {
  if (typeof process !== "undefined" && process.env?.NODE_ENV === "test") {
    return null;
  }
  try {
    switch (avatarUri) {
    case "layaan.jpg":
      return require("../../assets/images/avatars/layaan.jpg");
    case "hassan.jpg":
      return require("../../assets/images/avatars/hassan.jpg");
    case "jihad.jpg":
      return require("../../assets/images/avatars/jihad.jpg");
    case "rania.jpg":
      return require("../../assets/images/avatars/rania.jpg");
    case "abdulsalam.jpg":
      return require("../../assets/images/avatars/abdulsalam.jpg");
    case "walid.jpg":
      return require("../../assets/images/avatars/walid.jpg");
    case "humam.jpg":
      return require("../../assets/images/avatars/humam.jpg");
    case "default-man.jpg":
      return require("../../assets/images/avatars/default-man.jpg");
    case "default-woman.jpg":
      return require("../../assets/images/avatars/default-woman.jpg");
    default:
      return null;
    }
  } catch {
    // بيئة Node (السيرفر/الاختبارات خارج الاختبار) لا تحمّل الصور —
    // تُرجع null ويستخدم المستدعون URI البديل. لا يؤثر على التطبيق.
    return null;
  }
}

/**
 * ملفات مستقلة تضيف طابعًا مفهومًا للخصم من دون تجاوز مستوى الصعوبة المختار.
 * تظل القواعد القانونية للّمة والمزايدة محكومة بمحرك الذكاء الاصطناعي نفسه.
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

export function isValidAvatarKey(value: unknown): value is ProfileAvatarKey {
  return typeof value === "string" && (PROFILE_AVATAR_KEYS as readonly string[]).includes(value);
}

export function isDefaultAvatarKey(value: unknown): value is DefaultProfileAvatar {
  return value === "male" || value === "female";
}

export function avatarUriForKey(key: string): string {
  if (key === "male") return "default-man.jpg";
  if (key === "female") return "default-woman.jpg";
  return isValidAvatarKey(key) ? `${key}.jpg` : "default-man.jpg";
}

/** صورة مخصصة مرفوعة من الجهاز (مسار محلي دائم) أم مفتاح جاهز؟ */
export function isValidCustomAvatarUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2000) return false;
  return /^(file:\/\/|content:\/\/|https?:\/\/|blob:|data:image\/)/.test(value);
}

/** مصدر العرض الموحد: المخصصة أولًا ثم الجاهزة. */
export function resolveAvatarSource(input: { avatarKey?: string; avatarUri?: string }): any {
  if (input.avatarUri && isValidCustomAvatarUri(input.avatarUri)) return { uri: input.avatarUri };
  return getPersonaAvatarSource(avatarUriForKey(input.avatarKey ?? "male"));
}

/**
 * الجينوم القابل للتطور: الحقول الرقمية/المنطقية الستة فقط من AiPersona.
 * الحقول الوصفية (id/name/title/description/avatar/tendency) ثابتة ولا تتطور أبدًا.
 * AI_PERSONAS أعلاه هو المرجع الثابت (anchor) — لا يُعدَّل إطلاقًا.
 */
export interface PersonaGenome {
  bidBias: number;
  trumpLengthBias: number;
  trumpHonorBias: number;
  leadRankBias: number;
  preserveTrump: boolean;
  preferWinningPressure: boolean;
  /** أوزان المرحلة الثانية اختيارية للتوافق مع سجلات الأجيال القديمة. */
  trumpControlBias?: number;
  partnerSupportBias?: number;
  cutRiskBias?: number;
  contractSuccessBias?: number;
  trickDiffBias?: number;
  trumpWasteBias?: number;
}

/** الشخصيات القابلة للتطور: المتاحة فقط. الأسماء المستعارة للتوافق الرجعي
 * (faris/samar/nader) مستبعدة عمدًا — ليست قابلة للاختيار ولا تتطور
 * (انظر notes/persona-evolution.md لقرار التصميم). */
export const EVOLVABLE_PERSONA_IDS: AiPersonaId[] = [...AVAILABLE_AI_PERSONA_IDS];

/** النطاق الآمن لكل حقل رقمي، مشتق من القيم الحالية بهامش (انظر notes/persona-evolution.md). */
export const GENOME_BOUNDS: Record<"bidBias" | "trumpLengthBias" | "trumpHonorBias" | "leadRankBias", { min: number; max: number }> = {
  bidBias: { min: -1, max: 1.2 },
  trumpLengthBias: { min: 0, max: 1.2 },
  trumpHonorBias: { min: 0, max: 1.2 },
  leadRankBias: { min: -0.5, max: 0.5 },
};

const EVOLVED_WEIGHT_BOUNDS = {
  trumpControlBias: { min: 0, max: 1.2 },
  partnerSupportBias: { min: 0, max: 1.2 },
  cutRiskBias: { min: 0, max: 1.2 },
  contractSuccessBias: { min: 0, max: 1.2 },
  trickDiffBias: { min: 0, max: 1.2 },
  trumpWasteBias: { min: 0, max: 1.2 },
} as const;

export const DEFAULT_EVOLVED_WEIGHTS = {
  trumpControlBias: 0.5,
  partnerSupportBias: 0.5,
  cutRiskBias: 0.5,
  contractSuccessBias: 0.5,
  trickDiffBias: 0.5,
  trumpWasteBias: 0.5,
} as const;

export function clampGenome(genome: PersonaGenome): PersonaGenome {
  const clamp = (value: number, bounds: { min: number; max: number }) =>
    Math.min(bounds.max, Math.max(bounds.min, value));
  return {
    bidBias: clamp(genome.bidBias, GENOME_BOUNDS.bidBias),
    trumpLengthBias: clamp(genome.trumpLengthBias, GENOME_BOUNDS.trumpLengthBias),
    trumpHonorBias: clamp(genome.trumpHonorBias, GENOME_BOUNDS.trumpHonorBias),
    leadRankBias: clamp(genome.leadRankBias, GENOME_BOUNDS.leadRankBias),
    preserveTrump: genome.preserveTrump === true,
    preferWinningPressure: genome.preferWinningPressure === true,
    trumpControlBias: clamp(genome.trumpControlBias ?? DEFAULT_EVOLVED_WEIGHTS.trumpControlBias, EVOLVED_WEIGHT_BOUNDS.trumpControlBias),
    partnerSupportBias: clamp(genome.partnerSupportBias ?? DEFAULT_EVOLVED_WEIGHTS.partnerSupportBias, EVOLVED_WEIGHT_BOUNDS.partnerSupportBias),
    cutRiskBias: clamp(genome.cutRiskBias ?? DEFAULT_EVOLVED_WEIGHTS.cutRiskBias, EVOLVED_WEIGHT_BOUNDS.cutRiskBias),
    contractSuccessBias: clamp(genome.contractSuccessBias ?? DEFAULT_EVOLVED_WEIGHTS.contractSuccessBias, EVOLVED_WEIGHT_BOUNDS.contractSuccessBias),
    trickDiffBias: clamp(genome.trickDiffBias ?? DEFAULT_EVOLVED_WEIGHTS.trickDiffBias, EVOLVED_WEIGHT_BOUNDS.trickDiffBias),
    trumpWasteBias: clamp(genome.trumpWasteBias ?? DEFAULT_EVOLVED_WEIGHTS.trumpWasteBias, EVOLVED_WEIGHT_BOUNDS.trumpWasteBias),
  };
}

export function genomeFromPersona(persona: AiPersona): PersonaGenome {
  return {
    bidBias: persona.bidBias,
    trumpLengthBias: persona.trumpLengthBias,
    trumpHonorBias: persona.trumpHonorBias,
    leadRankBias: persona.leadRankBias,
    preserveTrump: persona.preserveTrump,
    preferWinningPressure: persona.preferWinningPressure,
    trumpControlBias: persona.trumpControlBias ?? DEFAULT_EVOLVED_WEIGHTS.trumpControlBias,
    partnerSupportBias: persona.partnerSupportBias ?? DEFAULT_EVOLVED_WEIGHTS.partnerSupportBias,
    cutRiskBias: persona.cutRiskBias ?? DEFAULT_EVOLVED_WEIGHTS.cutRiskBias,
    contractSuccessBias: persona.contractSuccessBias ?? DEFAULT_EVOLVED_WEIGHTS.contractSuccessBias,
    trickDiffBias: persona.trickDiffBias ?? DEFAULT_EVOLVED_WEIGHTS.trickDiffBias,
    trumpWasteBias: persona.trumpWasteBias ?? DEFAULT_EVOLVED_WEIGHTS.trumpWasteBias,
  };
}

/**
 * سجل تجاوز الجينوم (في الذاكرة فقط): يتيح لنظام التطور الذاتي تقييم طفرات
 * مرشحة عبر ai.ts دون تغيير توقيعاته — getAiPersona يدمج التجاوز تلقائيًا.
 * يُملأ عند الإقلاع من التخزين (الجينومات المتطورة) ويُستخدم مؤقتًا أثناء
 * المحاكاة الخلفية، ثم يُستعاد. طبقة AI 4.0 الحتمية لا تُمس إطلاقًا.
 */
const genomeOverrides = new Map<AiPersonaId, PersonaGenome>();

export function setPersonaGenomeOverride(personaId: AiPersonaId, genome: PersonaGenome | null): void {
  if (genome === null) genomeOverrides.delete(personaId);
  else genomeOverrides.set(personaId, { ...genome });
}

export function clearPersonaGenomeOverrides(): void {
  genomeOverrides.clear();
}

export interface RemotePersonaOverride {
  enabled?: boolean;
  name?: string;
  title?: string;
  description?: string;
  bidBias?: number;
  customAvatarUri?: string | null;
}

let remotePersonaOverrides: Partial<Record<string, RemotePersonaOverride>> = {};

export function setRemotePersonaOverrides(
  overrides: Partial<Record<string, RemotePersonaOverride>> | null | undefined,
): void {
  if (!overrides) {
    remotePersonaOverrides = {};
    return;
  }
  const next: Partial<Record<string, RemotePersonaOverride>> = {};
  for (const [id, entry] of Object.entries(overrides)) {
    if (entry && typeof entry === "object") {
      next[id] = { ...entry };
    }
  }
  remotePersonaOverrides = next;
}

export function getRemotePersonaOverrides(): Partial<Record<string, RemotePersonaOverride>> {
  return remotePersonaOverrides;
}

/** الشخصية الفعالة: الوصف الثابت من المرجع + الجينوم المتطور + تجاوز الإدارة إن وُجد. */
export function getEffectivePersona(personaId: AiPersonaId | string | undefined): AiPersona {
  if (typeof personaId === "string") {
    const custom = customPersonaRegistry.get(personaId);
    if (custom) return buildCustomPersona(personaId, custom);
    if (!(personaId in AI_PERSONAS)) return getAiPersona("walid");
  }
  const resolvedId = (personaId as AiPersonaId | undefined) ?? "walid";
  const persona = AI_PERSONAS[resolvedId];
  const override = typeof personaId === "string" ? genomeOverrides.get(personaId as AiPersonaId) : undefined;
  const adminOv = remotePersonaOverrides[resolvedId];
  const name = adminOv?.name && adminOv.name.trim().length > 0 ? adminOv.name.trim() : persona.name;
  const title = adminOv?.title && adminOv.title.trim().length > 0 ? adminOv.title.trim() : persona.title;
  const description = adminOv?.description && adminOv.description.trim().length > 0
    ? adminOv.description.trim()
    : persona.description;
  const baseBidBias = override ? override.bidBias : persona.bidBias;
  const bidBias = typeof adminOv?.bidBias === "number" && Number.isFinite(adminOv.bidBias)
    ? Math.min(1.5, Math.max(-1.5, adminOv.bidBias))
    : baseBidBias;
  const avatarSource = adminOv?.customAvatarUri
    ? { uri: adminOv.customAvatarUri }
    : getPersonaAvatarSource(persona.avatarUri);
  return {
    ...persona,
    ...(override ? { ...override } : null),
    name,
    title,
    description,
    bidBias,
    avatarSource,
  };
}

export function getAiPersona(personaId: AiPersonaId | string | undefined): AiPersona {
  return getEffectivePersona(personaId);
}

/**
 * سجل الشركاء المخصصين (في الذاكرة): يُملأ عند الإقلاع من التخزين وعند كل
 * حفظ جديد، فيقرأه بدء المباراة ومنطق القرار تزامنيًا بلا انتظار شبكة.
 * الجينوم المخصص ثابت لا يتطور (v1) — موثق بقرار التصميم.
 */
const customPersonaRegistry = new Map<string, CustomPartnerData>();

export function registerCustomPersona(partner: CustomPartnerData): void {
  customPersonaRegistry.set(partner.id, { ...partner, genome: { ...partner.genome } });
}

export function unregisterCustomPersona(partnerId: string): void {
  customPersonaRegistry.delete(partnerId);
}

export function clearCustomPersonas(): void {
  customPersonaRegistry.clear();
}

export function getCustomPersona(partnerId: string | null | undefined): CustomPartnerData | undefined {
  if (!partnerId) return undefined;
  return customPersonaRegistry.get(partnerId);
}

export function loadCustomPersonasIntoRegistry(partners: CustomPartnerData[]): void {
  clearCustomPersonas();
  for (const partner of partners) registerCustomPersona(partner);
}

function buildCustomPersona(personaId: string, partner: CustomPartnerData): AiPersona {
  const anchor = partner.templateId && partner.templateId in AI_PERSONAS ? AI_PERSONAS[partner.templateId] : null;
  const customUri = partner.avatarUri && isValidCustomAvatarUri(partner.avatarUri) ? partner.avatarUri : null;
  const avatarUri = customUri ?? avatarUriForKey(partner.avatarKey);
  const gender: "male" | "female" =
    partner.avatarKey === "female" || partner.avatarKey === "layaan" || partner.avatarKey === "rania"
      ? "female"
      : "male";
  return {
    id: personaId as AiPersonaId,
    name: partner.name,
    title: anchor?.title ?? "شريك مخصص",
    description: anchor?.description ?? "شريك من اختيارك يلعب بأسلوبه المحفوظ.",
    avatarUri,
    avatarSource: customUri ? { uri: customUri } : getPersonaAvatarSource(avatarUri),
    gender,
    tendency: anchor?.tendency ?? "دعم",
    ...partner.genome,
  };
}

/** يتحقق من تأنيث اللاعب غير البشري (ليان، رانيا، أو شريك مخصص بصورة أنثوية). */
export function isFemalePlayer(
  player?: { personaId?: PersonaRef | null; isHuman?: boolean } | null,
): boolean {
  if (!player || player.isHuman || !player.personaId) return false;
  return getAiPersona(player.personaId).gender === "female";
}

/** يعيد المعرف لعشيرة الثابتة إن كان معروفًا، وإلا undefined (لمسارات الشبكة solo-only). */
export function toStrictPersonaId(personaId: AiPersonaId | string | null | undefined): AiPersonaId | undefined {
  return typeof personaId === "string" && personaId in AI_PERSONAS ? (personaId as AiPersonaId) : undefined;
}
/** تشكيل مقاعد مباراة solo: الشريك النشط (إن وُجد مسجلًا) يحتل المقعد 2. */
export function composeMatchPersonas(
  base: OpponentPersonaAssignments,
  activePartnerId: string | null | undefined,
): OpponentPersonaAssignments {
  if (!activePartnerId || !customPersonaRegistry.has(activePartnerId)) return base;
  return { ...base, 2: activePartnerId };
}

export function selectSoloPersonas(
  mode: OpponentSelectionMode,
  configured: OpponentPersonaAssignments,
  activePartnerId: string | null | undefined,
  randomize: () => OpponentPersonaAssignments = randomizeOpponentPersonas,
): OpponentPersonaAssignments {
  const opponents = mode === "custom" ? configured : randomize();
  return composeMatchPersonas(opponents, activePartnerId);
}

export function currentSoloPersonas(
  players: readonly Player[],
  fallback: OpponentPersonaAssignments,
): OpponentPersonaAssignments {
  const personFor = (seat: 1 | 2 | 3) => {
    const personaId = players.find((player) => player.id === seat)?.personaId;
    return typeof personaId === "string" && personaId.length > 0 ? personaId : fallback[seat];
  };
  return { 1: personFor(1), 2: personFor(2), 3: personFor(3) };
}

export function randomizeOpponentPersonas(): OpponentPersonaAssignments {
  const enabled = AVAILABLE_AI_PERSONA_IDS.filter((id) => remotePersonaOverrides[id]?.enabled !== false);
  const pool = enabled.length >= 3 ? [...enabled] : [...AVAILABLE_AI_PERSONA_IDS];
  const pick = () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
  return { 1: pick(), 2: pick(), 3: pick() };
}
