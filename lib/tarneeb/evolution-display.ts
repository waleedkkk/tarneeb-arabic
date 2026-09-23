import type { EvolvedPersonaRecord } from "./storage";
import type { PersonaGenome } from "./personas";

export interface EvolutionSummary {
  generationLine: string;
  fitnessLine: string | null;
  statusLine: string | null;
  noteLine: string | null;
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

type NumericGenomeKey = "bidBias" | "trumpLengthBias" | "trumpHonorBias" | "leadRankBias";

const NUMERIC_FRAGMENTS: { key: NumericGenomeKey; up: string; down: string; minDelta: number }[] = [
  { key: "bidBias", up: "تزايد بجرأة أكبر", down: "أصبحت أحذر في المزايدة", minDelta: 0.05 },
  { key: "trumpLengthBias", up: "تعتمد على طول الطرنيب أكثر", down: "قل اعتمادها على طول الطرنيب", minDelta: 0.05 },
  { key: "trumpHonorBias", up: "تقيّم شرف الطرنيب أعلى", down: "تقيّم شرف الطرنيب أقل", minDelta: 0.03 },
  { key: "leadRankBias", up: "تفتتح بأوراق أعلى", down: "تفتتح بأوراق أدنى", minDelta: 0.05 },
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
    const delta = adopted[key] - parent[key];
    if (Math.abs(delta) >= minDelta && (!best || Math.abs(delta) > best.delta)) {
      best = { fragment: delta > 0 ? up : down, delta: Math.abs(delta) };
    }
  }
  return best ? prefix + best.fragment : null;
}
