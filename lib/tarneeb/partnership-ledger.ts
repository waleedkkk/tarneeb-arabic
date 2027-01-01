import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AiPersonaId } from "./types";
import { AVAILABLE_AI_PERSONA_IDS } from "./personas";

export interface PartnershipRecord {
  rounds: number;
  wins: number;
  winRate: number; // 0 to 100
}

export type PartnershipLedger = Partial<Record<string, PartnershipRecord>>;

const PARTNERSHIP_STORAGE_KEY = "tarneeb.partnershipLedger.v1";

export async function loadPartnershipLedger(): Promise<PartnershipLedger> {
  try {
    const raw = await AsyncStorage.getItem(PARTNERSHIP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed;
  } catch {
    return {};
  }
}

export async function recordPartnershipRound(
  partnerPersonaId: string,
  isWin: boolean
): Promise<PartnershipLedger> {
  const current = await loadPartnershipLedger();
  const existing = current[partnerPersonaId] ?? { rounds: 0, wins: 0, winRate: 0 };

  const nextRounds = existing.rounds + 1;
  const nextWins = existing.wins + (isWin ? 1 : 0);
  const nextWinRate = Math.round((nextWins / nextRounds) * 100);

  const updated: PartnershipLedger = {
    ...current,
    [partnerPersonaId]: {
      rounds: nextRounds,
      wins: nextWins,
      winRate: nextWinRate,
    },
  };

  try {
    await AsyncStorage.setItem(PARTNERSHIP_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // فشل صامت
  }

  return updated;
}

/**
 * ترجيح لطيف لاختيار الشريك العشوائي بناءً على الكيمياء السابقة:
 * من لديه نسبة فوز تفوق 55% مع عدد جولات كافٍ (>= 5) يحصل على ضعف فرصة الظهور كشريك
 */
export function getWeightedPartnerCandidate(
  ledger: PartnershipLedger,
  availableIds: AiPersonaId[] = AVAILABLE_AI_PERSONA_IDS,
  rng: () => number = Math.random,
): AiPersonaId {
  const weights = availableIds.map((id) => {
    const stats = ledger[id];
    if (stats && stats.rounds >= 5 && stats.winRate >= 55) {
      return 2; // وزن مضاعف
    }
    return 1;
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let random = rng() * totalWeight;

  for (let i = 0; i < availableIds.length; i++) {
    random -= weights[i];
    if (random <= 0) return availableIds[i];
  }

  return availableIds[0];
}
