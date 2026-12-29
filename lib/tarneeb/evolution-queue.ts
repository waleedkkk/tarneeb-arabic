import type { AiPersonaId } from "./types";
import { EVOLUTION_CONFIG } from "./persona-evolution-config";
import { GENOME_BOUNDS, type PersonaGenome } from "./personas";
import type { EvolvedPersonaMap } from "./storage";

export interface QueuedPersona {
  id: AiPersonaId;
  hands: number;
}

const NUMERIC_DISTANCE_FIELDS: readonly { key: keyof PersonaGenome; span: number }[] = [
  { key: "bidBias", span: GENOME_BOUNDS.bidBias.max - GENOME_BOUNDS.bidBias.min },
  { key: "trumpLengthBias", span: GENOME_BOUNDS.trumpLengthBias.max - GENOME_BOUNDS.trumpLengthBias.min },
  { key: "trumpHonorBias", span: GENOME_BOUNDS.trumpHonorBias.max - GENOME_BOUNDS.trumpHonorBias.min },
  { key: "leadRankBias", span: GENOME_BOUNDS.leadRankBias.max - GENOME_BOUNDS.leadRankBias.min },
  { key: "trumpControlBias", span: 1.2 },
  { key: "partnerSupportBias", span: 1.2 },
  { key: "cutRiskBias", span: 1.2 },
  { key: "contractSuccessBias", span: 1.2 },
  { key: "trickDiffBias", span: 1.2 },
  { key: "trumpWasteBias", span: 1.2 },
];

/** يقيس المسافة المعيارية بين جينومين (متوسط L1 للحقول الرقمية + 0.15 لكل تبديل منطقي). */
export function genomeDistance(a: PersonaGenome, b: PersonaGenome): number {
  let numericSum = 0;
  for (const { key, span } of NUMERIC_DISTANCE_FIELDS) {
    const aVal = typeof a[key] === "number" ? (a[key] as number) : 0.5;
    const bVal = typeof b[key] === "number" ? (b[key] as number) : 0.5;
    numericSum += span > 0 ? Math.abs(aVal - bVal) / span : 0;
  }
  const booleanPenalty = (a.preserveTrump !== b.preserveTrump ? 0.15 : 0)
    + (a.preferWinningPressure !== b.preferWinningPressure ? 0.15 : 0);
  return numericSum / NUMERIC_DISTANCE_FIELDS.length + booleanPenalty;
}

/**
 * الجولة الأولى إحماء: يُحظر أي عمل تطوري أثناءها (بناء الطابور، البصمة،
 * المحاكاة، الحفظ) لتخفيف الحمل عن أول جولة — يبدأ التطور من الجولة الثانية.
 */
export function isEvolutionWarmupRound(round: number): boolean {
  return round < 2;
}

export function buildEvolutionQueue(
  tableIds: readonly AiPersonaId[],
  stored: EvolvedPersonaMap,
  hands: number = EVOLUTION_CONFIG.fullRateHands,
  now: number = Date.now(),
  currentShadow?: PersonaGenome | null,
): QueuedPersona[] {
  const queue: QueuedPersona[] = [];
  for (const id of tableIds) {
    const current = stored[id] ?? null;
    if (current && now - current.updatedAt < EVOLUTION_CONFIG.minGenerationIntervalMs) continue;
    if (current?.stabilizedAtGeneration !== null && current?.stabilizedAtGeneration !== undefined) {
      const reawakenByCooldown = now - current.updatedAt >= EVOLUTION_CONFIG.reawakenCooldownMs;
      const reawakenByDrift = Boolean(
        currentShadow
          && (current.lastShadowGenome
            ? genomeDistance(currentShadow, current.lastShadowGenome) >= EVOLUTION_CONFIG.shadowDriftThreshold
            : true),
      );
      if (!reawakenByCooldown && !reawakenByDrift) continue;
    }
    queue.push({ id, hands });
  }
  return queue;
}
