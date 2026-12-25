import type { AiLevel, AiPersonaId, AiStyle, OpponentPersonaAssignments } from "../types";

export type CampaignStageId =
  | "stage-1"
  | "stage-2"
  | "stage-3"
  | "stage-4"
  | "stage-5"
  | "stage-6"
  | "stage-7"
  | "stage-8"
  | "stage-9"
  | "stage-10";

export interface CampaignStageDef {
  id: CampaignStageId;
  /** رقم المرحلة من 1 إلى 10. */
  index: number;
  title: string;
  subtitle: string;
  /** نصيحة تكتيكية قصيرة تساعد اللاعب ضد أسلوب هذه الطاولة. */
  tip: string;
  /** الشخصية البارزة المعروضة على بطاقة المرحلة. */
  featuredPersonaId: AiPersonaId;
  /** أسماء الخصوم المعروضة بوضوح في بطاقة المرحلة. */
  opponentLabel: string;
  /** هل هي إحدى طاولات الزعماء النهائية (8–10)؟ */
  boss: boolean;
  personas: OpponentPersonaAssignments;
  aiLevel: AiLevel;
  aiStyle: AiStyle;
  targetScore: 31 | 41;
  /** مكافأة نقاط الخبرة عند أول فوز في المرحلة. */
  firstClearXp: number;
  /** مكافأة إضافية لكل نجمة جديدة فوق أفضل رصيد سابق. */
  starBonusXp: number;
}

export const CAMPAIGN_STAGES: readonly CampaignStageDef[] = [
  {
    id: "stage-1",
    index: 1,
    title: "مجلس البداية",
    subtitle: "افتتاح هادئ أمام الحارسة ليان",
    tip: "ليان محافظة في المزايدة؛ اغتنم الفرص المتوسطة بجرأة محسوبة.",
    featuredPersonaId: "layaan",
    opponentLabel: "ليان · رانيا",
    boss: false,
    personas: { 1: "layaan", 2: "walid", 3: "rania" },
    aiLevel: "مبتدئ",
    aiStyle: "حذر",
    targetScore: 31,
    firstClearXp: 60,
    starBonusXp: 20,
  },
  {
    id: "stage-2",
    index: 2,
    title: "درس الدعم",
    subtitle: "مواجهة الشريك الوفي وليد في المقابل",
    tip: "وليد يدعم شريكه ويحفظ الطرنيب؛ اسحب الطرنيب مبكرًا عند حمل العقد.",
    featuredPersonaId: "walid",
    opponentLabel: "وليد · رانيا",
    boss: false,
    personas: { 1: "walid", 2: "layaan", 3: "rania" },
    aiLevel: "مبتدئ",
    aiStyle: "متوازن",
    targetScore: 31,
    firstClearXp: 70,
    starBonusXp: 20,
  },
  {
    id: "stage-3",
    index: 3,
    title: "فخ الاستدراج",
    subtitle: "رانيا تتربّص بالأوراق العالية",
    tip: "لا تتسرّع بحرق الآصات في الأدوار الأولى أمام استدراج رانيا.",
    featuredPersonaId: "rania",
    opponentLabel: "رانيا · ليان",
    boss: false,
    personas: { 1: "rania", 2: "walid", 3: "layaan" },
    aiLevel: "مبتدئ",
    aiStyle: "متوازن",
    targetScore: 31,
    firstClearXp: 80,
    starBonusXp: 20,
  },
  {
    id: "stage-4",
    index: 4,
    title: "طاولة المناورة",
    subtitle: "حسن يبدّل الألوان لكسر السيطرة",
    tip: "انتبه للفراغات المبكرة؛ حسن يقود الأنواع غير المتوقعة لفتح القطع.",
    featuredPersonaId: "hassan",
    opponentLabel: "حسن · رانيا",
    boss: false,
    personas: { 1: "hassan", 2: "walid", 3: "rania" },
    aiLevel: "متوازن",
    aiStyle: "متوازن",
    targetScore: 31,
    firstClearXp: 100,
    starBonusXp: 25,
  },
  {
    id: "stage-5",
    index: 5,
    title: "ضغط المبادر",
    subtitle: "جهاد يضغط بالمزايدة واللعب الهجومي",
    tip: "اقبل التمرير عند اليد المتواضعة وركّز على إسقاط طلب جهاد.",
    featuredPersonaId: "jihad",
    opponentLabel: "جهاد · حسن",
    boss: false,
    personas: { 1: "jihad", 2: "layaan", 3: "hassan" },
    aiLevel: "متوازن",
    aiStyle: "مبادر",
    targetScore: 31,
    firstClearXp: 115,
    starBonusXp: 25,
  },
  {
    id: "stage-6",
    index: 6,
    title: "قراءة الطاولة",
    subtitle: "عبد السلام يحسب كل ورقة تخرج",
    tip: "احمِ أوراق الشرف (الشايب والبنت) ولا تكشف فراغاتك مجانًا.",
    featuredPersonaId: "abdulsalam",
    opponentLabel: "عبد السلام · رانيا",
    boss: false,
    personas: { 1: "abdulsalam", 2: "walid", 3: "rania" },
    aiLevel: "متوازن",
    aiStyle: "متوازن",
    targetScore: 31,
    firstClearXp: 130,
    starBonusXp: 25,
  },
  {
    id: "stage-7",
    index: 7,
    title: "تحدّي الجريء",
    subtitle: "همام يفرض إيقاعًا شرسًا بمستوى خبير",
    tip: "همام يسحب الطرنيب بقوة؛ حافظ على طرنيب الدفاع لكسر عقده.",
    featuredPersonaId: "humam",
    opponentLabel: "همام · جهاد",
    boss: false,
    personas: { 1: "humam", 2: "layaan", 3: "jihad" },
    aiLevel: "خبير",
    aiStyle: "مبادر",
    targetScore: 31,
    firstClearXp: 150,
    starBonusXp: 30,
  },
  {
    id: "stage-8",
    index: 8,
    title: "ثنائي التحكّم",
    subtitle: "زعيم: عبد السلام وليان إلى هدف 41",
    tip: "انضباط دفاعي عالٍ؛ لا تغامر بطلب 9+ دون سيطرة حقيقية في الطرنيب.",
    featuredPersonaId: "abdulsalam",
    opponentLabel: "عبد السلام · ليان",
    boss: true,
    personas: { 1: "abdulsalam", 2: "walid", 3: "layaan" },
    aiLevel: "خبير",
    aiStyle: "حذر",
    targetScore: 41,
    firstClearXp: 180,
    starBonusXp: 35,
  },
  {
    id: "stage-9",
    index: 9,
    title: "ثنائي الجرأة",
    subtitle: "زعيم: همام وجهاد بهجوم متواصل إلى 41",
    tip: "ثنائي لا يتراجع في المزايدة؛ اقتنص أخطاءهم واهتم بإشارات شريكك.",
    featuredPersonaId: "humam",
    opponentLabel: "همام · جهاد",
    boss: true,
    personas: { 1: "humam", 2: "rania", 3: "jihad" },
    aiLevel: "خبير",
    aiStyle: "مبادر",
    targetScore: 41,
    firstClearXp: 220,
    starBonusXp: 35,
  },
  {
    id: "stage-10",
    index: 10,
    title: "قمة المجلس",
    subtitle: "الزعيم النهائي: عبد السلام وهمام إلى 41",
    tip: "الاختبار الأعلى في المجلس؛ اجمع بين الصبر والهجوم المحسوب للقب بطل المجلس.",
    featuredPersonaId: "abdulsalam",
    opponentLabel: "عبد السلام · همام",
    boss: true,
    personas: { 1: "abdulsalam", 2: "walid", 3: "humam" },
    aiLevel: "خبير",
    aiStyle: "متوازن",
    targetScore: 41,
    firstClearXp: 300,
    starBonusXp: 40,
  },
] as const;

export const CAMPAIGN_STAGE_IDS: readonly CampaignStageId[] = CAMPAIGN_STAGES.map((s) => s.id);
export const CAMPAIGN_MAX_STARS = CAMPAIGN_STAGES.length * 3;

export function isCampaignStageId(value: unknown): value is CampaignStageId {
  return typeof value === "string" && (CAMPAIGN_STAGE_IDS as readonly string[]).includes(value);
}

export function getCampaignStage(id: CampaignStageId): CampaignStageDef {
  return CAMPAIGN_STAGES.find((stage) => stage.id === id) ?? CAMPAIGN_STAGES[0];
}

export function getEffectiveCampaignStage(
  id: CampaignStageId,
  config?: {
    xpScale?: number;
    stageOverrides?: Partial<Record<CampaignStageId, Partial<Pick<CampaignStageDef, "title" | "subtitle" | "tip" | "targetScore" | "aiLevel" | "aiStyle" | "firstClearXp" | "starBonusXp">>>>;
  },
): CampaignStageDef {
  const base = getCampaignStage(id);
  if (!config) return base;
  const ov = config.stageOverrides?.[id];
  const scale = typeof config.xpScale === "number" && Number.isFinite(config.xpScale)
    ? Math.min(3, Math.max(0.5, config.xpScale))
    : 1;
  return {
    ...base,
    ...(ov?.title ? { title: ov.title } : null),
    ...(ov?.subtitle !== undefined ? { subtitle: ov.subtitle } : null),
    ...(ov?.tip !== undefined ? { tip: ov.tip } : null),
    ...(ov?.targetScore ? { targetScore: ov.targetScore } : null),
    ...(ov?.aiLevel ? { aiLevel: ov.aiLevel } : null),
    ...(ov?.aiStyle ? { aiStyle: ov.aiStyle } : null),
    firstClearXp: Math.max(0, Math.round((ov?.firstClearXp ?? base.firstClearXp) * scale)),
    starBonusXp: Math.max(0, Math.round((ov?.starBonusXp ?? base.starBonusXp) * scale)),
  };
}

export function getEffectiveCampaignStages(
  config?: {
    xpScale?: number;
    stageOverrides?: Partial<Record<CampaignStageId, Partial<Pick<CampaignStageDef, "title" | "subtitle" | "tip" | "targetScore" | "aiLevel" | "aiStyle" | "firstClearXp" | "starBonusXp">>>>;
  },
): CampaignStageDef[] {
  return CAMPAIGN_STAGES.map((stage) => getEffectiveCampaignStage(stage.id, config));
}

export function getNextCampaignStage(id: CampaignStageId): CampaignStageDef | null {
  const index = CAMPAIGN_STAGES.findIndex((stage) => stage.id === id);
  if (index < 0 || index + 1 >= CAMPAIGN_STAGES.length) return null;
  return CAMPAIGN_STAGES[index + 1];
}
