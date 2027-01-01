import type { AiPersonaId, OpponentPersonaAssignments, OpponentSelectionMode, PersonaRef, Player } from "./types";
import type { CustomPartnerData } from "./storage";
import {
  AI_PERSONAS,
  AVAILABLE_AI_PERSONA_IDS,
  AVAILABLE_AI_PERSONAS,
  BUILTIN_SELECTABLE_AVATARS,
  DEFAULT_OPPONENT_PERSONAS,
  DEFAULT_PROFILE_AVATARS,
  GUEST_DEFAULT_AVATAR_KEY,
  PROFILE_AVATAR_KEYS,
  SELECTABLE_AVATAR_KEYS,
  getSelectableAvatarMeta,
  inferGenderFromAvatarKey,
  type AiPersona,
  type AvatarCategory,
  type DefaultProfileAvatar,
  type ProfileAvatarKey,
  type SelectableAvatarMeta,
} from "./personas-catalog";

export {
  AI_PERSONAS,
  AVAILABLE_AI_PERSONA_IDS,
  AVAILABLE_AI_PERSONAS,
  BUILTIN_SELECTABLE_AVATARS,
  DEFAULT_OPPONENT_PERSONAS,
  DEFAULT_PROFILE_AVATARS,
  GUEST_DEFAULT_AVATAR_KEY,
  PROFILE_AVATAR_KEYS,
  SELECTABLE_AVATAR_KEYS,
  getSelectableAvatarMeta,
  inferGenderFromAvatarKey,
  type AiPersona,
  type AvatarCategory,
  type DefaultProfileAvatar,
  type ProfileAvatarKey,
  type SelectableAvatarMeta,
};

export interface RemoteCustomAvatar {
  id: string;
  label: string;
  imageUri: string;
  category: AvatarCategory;
  audience: "both" | "member" | "partner";
  enabled: boolean;
}

const REMOTE_CUSTOM_AVATAR_ID_RE = /^adm-av-[a-z0-9_-]{3,32}$/;
let remoteCustomAvatars: RemoteCustomAvatar[] = [];
let remoteCustomAvatarMap = new Map<string, RemoteCustomAvatar>();

export function setRemoteCustomAvatars(entries: RemoteCustomAvatar[]): void {
  remoteCustomAvatars = entries.map((item) => ({ ...item }));
  remoteCustomAvatarMap = new Map(remoteCustomAvatars.map((item) => [item.id, item]));
}

export function getRemoteCustomAvatars(audience?: "member" | "partner"): RemoteCustomAvatar[] {
  return remoteCustomAvatars.filter((entry) => {
    if (!entry.enabled) return false;
    if (!audience) return true;
    return entry.audience === "both" || entry.audience === audience;
  });
}

export function getRemoteCustomAvatarById(id: string): RemoteCustomAvatar | undefined {
  return remoteCustomAvatarMap.get(id);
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
      case "default-guest.jpg":
        return require("../../assets/images/avatars/default-guest.jpg");
      case "default-man.jpg":
        return require("../../assets/images/avatars/default-man.jpg");
      case "default-woman.jpg":
        return require("../../assets/images/avatars/default-woman.jpg");
      // Emerald Majlis set (16)
      case "avatar-male-classic.jpg":
        return require("../../assets/images/avatars/avatar-male-classic.jpg");
      case "avatar-male-modern.jpg":
        return require("../../assets/images/avatars/avatar-male-modern.jpg");
      case "avatar-male-royal.jpg":
        return require("../../assets/images/avatars/avatar-male-royal.jpg");
      case "avatar-male-art.jpg":
        return require("../../assets/images/avatars/avatar-male-art.jpg");
      case "avatar-female-classic.jpg":
        return require("../../assets/images/avatars/avatar-female-classic.jpg");
      case "avatar-female-modern.jpg":
        return require("../../assets/images/avatars/avatar-female-modern.jpg");
      case "avatar-female-royal.jpg":
        return require("../../assets/images/avatars/avatar-female-royal.jpg");
      case "avatar-female-art.jpg":
        return require("../../assets/images/avatars/avatar-female-art.jpg");
      case "avatar-sym-falcon.jpg":
        return require("../../assets/images/avatars/avatar-sym-falcon.jpg");
      case "avatar-sym-lion.jpg":
        return require("../../assets/images/avatars/avatar-sym-lion.jpg");
      case "avatar-sym-dallah.jpg":
        return require("../../assets/images/avatars/avatar-sym-dallah.jpg");
      case "avatar-sym-crown-spade.jpg":
        return require("../../assets/images/avatars/avatar-sym-crown-spade.jpg");
      case "avatar-sym-wolf.jpg":
        return require("../../assets/images/avatars/avatar-sym-wolf.jpg");
      case "avatar-sym-owl.jpg":
        return require("../../assets/images/avatars/avatar-sym-owl.jpg");
      case "avatar-sym-knight.jpg":
        return require("../../assets/images/avatars/avatar-sym-knight.jpg");
      case "avatar-sym-lantern.jpg":
        return require("../../assets/images/avatars/avatar-sym-lantern.jpg");
      // Vivid multi-color set (16)
      case "avatar-vivid-male-cafe.jpg":
        return require("../../assets/images/avatars/avatar-vivid-male-cafe.jpg");
      case "avatar-vivid-male-sapphire.jpg":
        return require("../../assets/images/avatars/avatar-vivid-male-sapphire.jpg");
      case "avatar-vivid-male-burgundy.jpg":
        return require("../../assets/images/avatars/avatar-vivid-male-burgundy.jpg");
      case "avatar-vivid-male-elder.jpg":
        return require("../../assets/images/avatars/avatar-vivid-male-elder.jpg");
      case "avatar-vivid-female-ruby.jpg":
        return require("../../assets/images/avatars/avatar-vivid-female-ruby.jpg");
      case "avatar-vivid-female-teal.jpg":
        return require("../../assets/images/avatars/avatar-vivid-female-teal.jpg");
      case "avatar-vivid-female-amethyst.jpg":
        return require("../../assets/images/avatars/avatar-vivid-female-amethyst.jpg");
      case "avatar-vivid-female-rose.jpg":
        return require("../../assets/images/avatars/avatar-vivid-female-rose.jpg");
      case "avatar-vivid-sym-falcon.jpg":
        return require("../../assets/images/avatars/avatar-vivid-sym-falcon.jpg");
      case "avatar-vivid-sym-lion.jpg":
        return require("../../assets/images/avatars/avatar-vivid-sym-lion.jpg");
      case "avatar-vivid-sym-dallah.jpg":
        return require("../../assets/images/avatars/avatar-vivid-sym-dallah.jpg");
      case "avatar-vivid-sym-spade.jpg":
        return require("../../assets/images/avatars/avatar-vivid-sym-spade.jpg");
      case "avatar-vivid-sym-wolf.jpg":
        return require("../../assets/images/avatars/avatar-vivid-sym-wolf.jpg");
      case "avatar-vivid-sym-owl.jpg":
        return require("../../assets/images/avatars/avatar-vivid-sym-owl.jpg");
      case "avatar-vivid-sym-knight.jpg":
        return require("../../assets/images/avatars/avatar-vivid-sym-knight.jpg");
      case "avatar-vivid-sym-lantern.jpg":
        return require("../../assets/images/avatars/avatar-vivid-sym-lantern.jpg");
      // Comedic set (8)
      case "avatar-funny-cat-cards.jpg":
        return require("../../assets/images/avatars/avatar-funny-cat-cards.jpg");
      case "avatar-funny-camel-cool.jpg":
        return require("../../assets/images/avatars/avatar-funny-camel-cool.jpg");
      case "avatar-funny-uncle-shock.jpg":
        return require("../../assets/images/avatars/avatar-funny-uncle-shock.jpg");
      case "avatar-funny-grandma-boss.jpg":
        return require("../../assets/images/avatars/avatar-funny-grandma-boss.jpg");
      case "avatar-funny-panda-bluff.jpg":
        return require("../../assets/images/avatars/avatar-funny-panda-bluff.jpg");
      case "avatar-funny-rooster-king.jpg":
        return require("../../assets/images/avatars/avatar-funny-rooster-king.jpg");
      case "avatar-funny-monkey-joker.jpg":
        return require("../../assets/images/avatars/avatar-funny-monkey-joker.jpg");
      case "avatar-funny-penguin-tea.jpg":
        return require("../../assets/images/avatars/avatar-funny-penguin-tea.jpg");
      // Majlis portrait set (16)
      case "avatar-majlis-male-courtyard.jpg":
        return require("../../assets/images/avatars/avatar-majlis-male-courtyard.jpg");
      case "avatar-majlis-male-ghutra.jpg":
        return require("../../assets/images/avatars/avatar-majlis-male-ghutra.jpg");
      case "avatar-majlis-male-glasses.jpg":
        return require("../../assets/images/avatars/avatar-majlis-male-glasses.jpg");
      case "avatar-majlis-male-bisht.jpg":
        return require("../../assets/images/avatars/avatar-majlis-male-bisht.jpg");
      case "avatar-majlis-male-emerald-cafe.jpg":
        return require("../../assets/images/avatars/avatar-majlis-male-emerald-cafe.jpg");
      case "avatar-majlis-male-scarf.jpg":
        return require("../../assets/images/avatars/avatar-majlis-male-scarf.jpg");
      case "avatar-majlis-male-strategist.jpg":
        return require("../../assets/images/avatars/avatar-majlis-male-strategist.jpg");
      case "avatar-majlis-male-keffiyeh.jpg":
        return require("../../assets/images/avatars/avatar-majlis-male-keffiyeh.jpg");
      case "avatar-majlis-female-emerald-silk.jpg":
        return require("../../assets/images/avatars/avatar-majlis-female-emerald-silk.jpg");
      case "avatar-majlis-female-coral.jpg":
        return require("../../assets/images/avatars/avatar-majlis-female-coral.jpg");
      case "avatar-majlis-female-navy-gold.jpg":
        return require("../../assets/images/avatars/avatar-majlis-female-navy-gold.jpg");
      case "avatar-majlis-female-pearl.jpg":
        return require("../../assets/images/avatars/avatar-majlis-female-pearl.jpg");
      case "avatar-majlis-female-mustard-cafe.jpg":
        return require("../../assets/images/avatars/avatar-majlis-female-mustard-cafe.jpg");
      case "avatar-majlis-female-plum-lantern.jpg":
        return require("../../assets/images/avatars/avatar-majlis-female-plum-lantern.jpg");
      case "avatar-majlis-female-sage.jpg":
        return require("../../assets/images/avatars/avatar-majlis-female-sage.jpg");
      case "avatar-majlis-female-indigo-shawl.jpg":
        return require("../../assets/images/avatars/avatar-majlis-female-indigo-shawl.jpg");
      default:
        return null;
    }
  } catch {
    // بيئة Node (السيرفر/الاختبارات خارج الاختبار) لا تحمّل الصور —
    // تُرجع null ويستخدم المستدعون URI البديل. لا يؤثر على التطبيق.
    return null;
  }
}

export function isValidAvatarKey(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0) return false;
  if ((PROFILE_AVATAR_KEYS as readonly string[]).includes(value)) return true;
  if ((DEFAULT_PROFILE_AVATARS as readonly string[]).includes(value)) return true;
  if (SELECTABLE_AVATAR_KEYS.includes(value)) return true;
  return REMOTE_CUSTOM_AVATAR_ID_RE.test(value);
}

export function isDefaultAvatarKey(value: unknown): value is DefaultProfileAvatar {
  return value === GUEST_DEFAULT_AVATAR_KEY || value === "male" || value === "female";
}

export function avatarUriForKey(key: string): string {
  if (key === GUEST_DEFAULT_AVATAR_KEY) return "default-guest.jpg";
  if (key === "male") return "default-man.jpg";
  if (key === "female") return "default-woman.jpg";
  const meta = getSelectableAvatarMeta(key);
  if (meta) return meta.filename;
  if ((PROFILE_AVATAR_KEYS as readonly string[]).includes(key)) return `${key}.jpg`;
  return "default-man.jpg";
}

export function resolveCustomPartnerGender(
  partner: Pick<CustomPartnerData, "gender" | "avatarKey">,
): "male" | "female" {
  if (partner.gender === "male" || partner.gender === "female") {
    return partner.gender;
  }
  const inferred = inferGenderFromAvatarKey(partner.avatarKey, remoteCustomAvatarMap);
  return inferred === "female" ? "female" : "male";
}

/** صورة مخصصة مرفوعة من الجهاز (مسار محلي دائم) أم مفتاح جاهز؟ */
export function isValidCustomAvatarUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2000) return false;
  return /^(file:\/\/|content:\/\/|https?:\/\/|blob:|data:image\/)/.test(value);
}

/** مصدر العرض الموحد: المخصصة المحلية أولًا، ثم أفتار الإدارة المعتمد، ثم الجاهزة. */
export function resolveAvatarSource(input: { avatarKey?: string; avatarUri?: string }): any {
  if (input.avatarUri && isValidCustomAvatarUri(input.avatarUri)) return { uri: input.avatarUri };
  if (input.avatarKey) {
    const remote = remoteCustomAvatarMap.get(input.avatarKey);
    if (remote && remote.imageUri) return { uri: remote.imageUri };
  }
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
  const remoteAvatar = !customUri && partner.avatarKey ? remoteCustomAvatarMap.get(partner.avatarKey) : undefined;
  const avatarUri = customUri ?? remoteAvatar?.imageUri ?? avatarUriForKey(partner.avatarKey);
  const gender = resolveCustomPartnerGender(partner);
  return {
    id: personaId as AiPersonaId,
    name: partner.name,
    title: anchor?.title ?? "شريك مخصص",
    description: anchor?.description ?? "شريك من اختيارك يلعب بأسلوبه المحفوظ.",
    avatarUri,
    avatarSource: customUri
      ? { uri: customUri }
      : remoteAvatar?.imageUri
        ? { uri: remoteAvatar.imageUri }
        : getPersonaAvatarSource(avatarUri),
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

export function randomizeOpponentPersonas(
  preferredPartnerPicker?: (pool: AiPersonaId[]) => AiPersonaId,
): OpponentPersonaAssignments {
  const enabled = AVAILABLE_AI_PERSONA_IDS.filter((id) => remotePersonaOverrides[id]?.enabled !== false);
  const pool = enabled.length >= 3 ? [...enabled] : [...AVAILABLE_AI_PERSONA_IDS];
  const pickRandom = () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
  let partner: AiPersonaId;
  if (preferredPartnerPicker && pool.length >= 3) {
    const candidate = preferredPartnerPicker([...pool]);
    const idx = pool.indexOf(candidate);
    partner = idx >= 0 ? pool.splice(idx, 1)[0] : pickRandom();
  } else {
    partner = pickRandom();
  }
  return { 1: pickRandom(), 2: partner, 3: pickRandom() };
}
