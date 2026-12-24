import type { CustomPartnerData, CustomPartnerTrainingProgress, EvolvedPersonaRecord } from "./storage";
import type { PersonaGenome } from "./personas";

export interface EvolutionSummary {
  generationLine: string;
  fitnessLine: string | null;
  statusLine: string | null;
  noteLine: string | null;
}

export type EvolutionStatusTone = "idle" | "training" | "evolving" | "stabilized";

export interface PersonaEvolutionView {
  generationLine: string;
  fitnessPercent: number | null;
  fitnessLine: string | null;
  statusLabel: string;
  statusTone: EvolutionStatusTone;
  noteLine: string | null;
  hintLine: string | null;
  trainingProgress: { completedSteps: number; totalSteps: number; percent: number } | null;
}

/** نصوص عربية جاهزة لقسم التطور في بطاقة تعريف الخصم (دالة خالصة). */
export function formatEvolutionSummary(record: EvolvedPersonaRecord | null | undefined): EvolutionSummary {
  if (!record) {
    return { generationLine: "لم يبدأ التطور بعد", fitnessLine: null, statusLine: null, noteLine: null };
  }
  const fitness = Number.isFinite(record.lastFitness) ? record.lastFitness : 0;
  const percent = Math.min(100, Math.max(0, Math.round(fitness * 100)));
  const stabilized = record.stabilizedAtGeneration !== null && record.stabilizedAtGeneration !== undefined;
  return {
    generationLine: `الجيل ${record.generation}`,
    fitnessLine: `اللياقة ${percent}%`,
    statusLine: stabilized ? `مستقر ❄️ منذ الجيل ${record.stabilizedAtGeneration}` : "يتطور 🌱",
    noteLine: typeof record.lastNote === "string" && record.lastNote.length > 0 ? record.lastNote : null,
  };
}

/** عرض غني لتطور الشخصيات المدمجة (خصم أو شريك غير مخصص). */
export function formatStandardPersonaEvolutionView(record: EvolvedPersonaRecord | null | undefined): PersonaEvolutionView {
  const base = formatEvolutionSummary(record);
  if (!record) {
    return {
      generationLine: base.generationLine,
      fitnessPercent: null,
      fitnessLine: null,
      statusLabel: "بانتظار الجولة 2",
      statusTone: "idle",
      noteLine: null,
      hintLine: "يبدأ التطور تلقائيًا بدءًا من الجولة الثانية في اللعب الفردي، ويتجدد كل 45 دقيقة.",
      trainingProgress: null,
    };
  }
  const fitness = Number.isFinite(record.lastFitness) ? record.lastFitness : 0;
  const fitnessPercent = Math.min(100, Math.max(0, Math.round(fitness * 100)));
  const stabilized = record.stabilizedAtGeneration !== null && record.stabilizedAtGeneration !== undefined;
  return {
    generationLine: base.generationLine,
    fitnessPercent,
    fitnessLine: base.fitnessLine,
    statusLabel: stabilized ? `مستقر منذ الجيل ${record.stabilizedAtGeneration}` : "يتطور نشطًا",
    statusTone: stabilized ? "stabilized" : "evolving",
    noteLine: base.noteLine,
    hintLine: stabilized
      ? "وصل لأداء متوازن عبر الجولات السابقة."
      : "يتجدد تطوره تلقائيًا بعد الجولات كل 45 دقيقة.",
    trainingProgress: null,
  };
}

/** عرض غني لتطور الشريك المخصص مع قراءة checkpoint التدريب النشط. */
export function formatCustomPartnerEvolutionView(
  partner: CustomPartnerData | null | undefined,
  progress?: CustomPartnerTrainingProgress | null,
): PersonaEvolutionView {
  const fitnessPercent = partner && typeof partner.lastFitness === "number" && Number.isFinite(partner.lastFitness)
    ? Math.min(100, Math.max(0, Math.round(partner.lastFitness * 100)))
    : null;
  const noteLine = partner && typeof partner.lastNote === "string" && partner.lastNote.trim().length > 0
    ? partner.lastNote.trim()
    : null;

  if (partner && progress && progress.partnerId === partner.id) {
    const scenarioCount = progress.shadow ? 2 : 1;
    const totalSteps = progress.candidates.length * scenarioCount * progress.handsPerScenario;
    const completedSteps = Math.min(progress.step, totalSteps);
    if (totalSteps > 0 && completedSteps < totalSteps) {
      const percent = Math.round((completedSteps / totalSteps) * 100);
      return {
        generationLine: partner.generation > 0 ? `الجيل ${partner.generation}` : "أول دورة تدريب",
        fitnessPercent,
        fitnessLine: fitnessPercent !== null ? `اللياقة ${fitnessPercent}%` : null,
        statusLabel: "قيد التدريب",
        statusTone: "training",
        noteLine,
        hintLine: "يستكمل التدريب تلقائيًا بين الجولات وفي الشاشة الرئيسية.",
        trainingProgress: { completedSteps, totalSteps, percent },
      };
    }
  }

  if (partner && (partner.generation > 0 || partner.lastTrainedAt !== undefined)) {
    const stabilized = partner.stagnantGenerations >= 3;
    return {
      generationLine: partner.generation > 0 ? `الجيل ${partner.generation}` : "الجيل 0 · تدرّب",
      fitnessPercent,
      fitnessLine: fitnessPercent !== null ? `اللياقة ${fitnessPercent}%` : null,
      statusLabel: stabilized
        ? "متوازن على أسلوبك"
        : partner.generation > 0
          ? "يتطور على أسلوبك"
          : "تدرّب وثبت أسلوبه",
      statusTone: stabilized ? "stabilized" : "evolving",
      noteLine,
      hintLine: "يتدرّب تلقائيًا على أسلوبك بعد الجولات كل 10 دقائق.",
      trainingProgress: null,
    };
  }

  return {
    generationLine: "لم يبدأ التطور بعد",
    fitnessPercent: null,
    fitnessLine: null,
    statusLabel: "بانتظار أول جولة",
    statusTone: "idle",
    noteLine: null,
    hintLine: "يبدأ التدريب تلقائيًا بعد إتمام أول جولة معك ثم يتجدد كل 10 دقائق.",
    trainingProgress: null,
  };
}

type NumericGenomeKey =
  | "bidBias"
  | "trumpLengthBias"
  | "trumpHonorBias"
  | "leadRankBias"
  | "trumpControlBias"
  | "partnerSupportBias"
  | "cutRiskBias"
  | "contractSuccessBias"
  | "trickDiffBias"
  | "trumpWasteBias";

const NUMERIC_FRAGMENTS: { key: NumericGenomeKey; up: string; down: string; minDelta: number }[] = [
  { key: "bidBias", up: "تزايد بجرأة أكبر", down: "أصبحت أحذر في المزايدة", minDelta: 0.05 },
  { key: "trumpLengthBias", up: "تعتمد على طول الطرنيب أكثر", down: "قل اعتمادها على طول الطرنيب", minDelta: 0.05 },
  { key: "trumpHonorBias", up: "تقيّم شرف الطرنيب أعلى", down: "تقيّم شرف الطرنيب أقل", minDelta: 0.03 },
  { key: "leadRankBias", up: "تفتتح بأوراق أعلى", down: "تفتتح بأوراق أدنى", minDelta: 0.05 },
  { key: "trumpControlBias", up: "تضبط إيقاع الطرنيب بقوة أكبر", down: "تخفف ضغطها بالطرنيب", minDelta: 0.05 },
  { key: "partnerSupportBias", up: "تدعم شريكها بشكل أوضح", down: "تعتمد على أوراقها أكثر من الشريك", minDelta: 0.05 },
  { key: "cutRiskBias", up: "تتحوّط أكثر من القطع بالطرنيب", down: "تجازف أكثر أمام احتمالات القطع", minDelta: 0.05 },
  { key: "contractSuccessBias", up: "تركّز أكثر على تأمين العقد", down: "تميل لمنافسة أوسع فوق العقد", minDelta: 0.05 },
  { key: "trickDiffBias", up: "تسعى لتعظيم فارق اللمم", down: "تركّز على العقد أكثر من فارق اللمم", minDelta: 0.05 },
  { key: "trumpWasteBias", up: "تتجنب هدر الطرنيب بدقة أكبر", down: "أصبحت أكثر مرونة في صرف الطرنيب", minDelta: 0.05 },
];

/**
 * سطر شرح عربي لأبرز تغيّر بين جينوم الأب والمتبنَّى (دالة خالصة).
 * التغيّرات المنطقية أولًا (الأبرز)، ثم أكبر تغيّر رقمي فوق العتبة،
 * وإلا null. `vsShadow` يضيف سياق التدرب على أسلوب الإنسان.
 */
export function describeGenomeShift(parent: PersonaGenome, adopted: PersonaGenome, vsShadow: boolean): string | null {
  const prefix = vsShadow ? "بعد التدرب على أسلوبك: " : "بعد جولة المحاكاة: ";
  if (parent.preserveTrump !== adopted.preserveTrump) {
    return prefix + (adopted.preserveTrump ? "أصبحت تحافظ على الطرنيب" : "تخلت عن الحفاظ على الطرنيب");
  }
  if (parent.preferWinningPressure !== adopted.preferWinningPressure) {
    return prefix + (adopted.preferWinningPressure ? "زاد ميلها للضغط من أجل الفوز" : "قل ميلها للضغط من أجل الفوز");
  }
  let best: { fragment: string; delta: number } | null = null;
  for (const { key, up, down, minDelta } of NUMERIC_FRAGMENTS) {
    const parentVal = parent[key] ?? 0.5;
    const adoptedVal = adopted[key] ?? 0.5;
    const delta = adoptedVal - parentVal;
    if (Math.abs(delta) >= minDelta && (!best || Math.abs(delta) > best.delta)) {
      best = { fragment: delta > 0 ? up : down, delta: Math.abs(delta) };
    }
  }
  return best ? prefix + best.fragment : null;
}
