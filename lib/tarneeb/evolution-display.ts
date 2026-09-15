import type { EvolvedPersonaRecord } from "./storage";

export interface EvolutionSummary {
  generationLine: string;
  fitnessLine: string | null;
  statusLine: string | null;
}

/** نصوص عربية جاهزة لقسم التطور في بطاقة تعريف الخصم (دالة خالصة). */
export function formatEvolutionSummary(record: EvolvedPersonaRecord | null | undefined): EvolutionSummary {
  if (!record) {
    return { generationLine: "لم يبدأ التطور بعد", fitnessLine: null, statusLine: null };
  }
  const fitness = Number.isFinite(record.lastFitness) ? record.lastFitness : 0;
  const percent = Math.min(100, Math.max(0, Math.round(fitness * 100)));
  const stabilized = record.stabilizedAtGeneration !== null && record.stabilizedAtGeneration !== undefined;
  return {
    generationLine: `الجيل ${record.generation}`,
    fitnessLine: `اللياقة ${percent}%`,
    statusLine: stabilized ? `مستقر ❄️ منذ الجيل ${record.stabilizedAtGeneration}` : "يتطور 🌱",
  };
}
