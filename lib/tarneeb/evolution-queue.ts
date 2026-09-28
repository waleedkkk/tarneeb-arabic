import type { AiPersonaId } from "./types";
import { EVOLUTION_CONFIG } from "./persona-evolution";
import type { EvolvedPersonaMap } from "./storage";

export interface QueuedPersona {
  id: AiPersonaId;
  hands: number;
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
): QueuedPersona[] {
  const queue: QueuedPersona[] = [];
  for (const id of tableIds) {
    const current = stored[id] ?? null;
    if (current?.stabilizedAtGeneration !== null && current?.stabilizedAtGeneration !== undefined) continue;
    if (current && now - current.updatedAt < EVOLUTION_CONFIG.minGenerationIntervalMs) continue;
    queue.push({ id, hands });
  }
  return queue;
}
