import AsyncStorage from "@react-native-async-storage/async-storage";
import { CAMPAIGN_KEY } from "../storage";
import { CAMPAIGN_STAGES, type CampaignStageId } from "./stages";
import {
  createInitialCampaignState,
  emptyStageRecord,
  MAX_CAMPAIGN_MATCH_IDS,
  type CampaignStageRecord,
  type CampaignStars,
  type CampaignState,
} from "./state";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonNegativeInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function clampStars(value: unknown): CampaignStars {
  const n = nonNegativeInt(value);
  return Math.min(3, n) as CampaignStars;
}

function optionalTimestamp(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : null;
}

export function normalizeCampaignState(raw: unknown): CampaignState | null {
  if (!isRecord(raw) || raw.schemaVersion !== 1) return null;
  const rawStages = isRecord(raw.stages) ? raw.stages : {};
  const stages = {} as Record<CampaignStageId, CampaignStageRecord>;

  for (const stage of CAMPAIGN_STAGES) {
    const entry = rawStages[stage.id];
    if (!isRecord(entry)) {
      stages[stage.id] = emptyStageRecord();
      continue;
    }
    const stars = clampStars(entry.stars);
    const wins = Math.max(stars >= 1 ? 1 : 0, nonNegativeInt(entry.wins));
    const attempts = Math.max(wins, nonNegativeInt(entry.attempts));
    stages[stage.id] = {
      stars,
      wins,
      attempts,
      bestMargin: nonNegativeInt(entry.bestMargin),
      firstClearedAt: optionalTimestamp(entry.firstClearedAt),
      xpAwarded: entry.xpAwarded === true || stars >= 1,
    };
  }

  const countedMatchIds = Array.isArray(raw.countedMatchIds)
    ? raw.countedMatchIds
      .filter((id): id is string => typeof id === "string" && id.length > 0)
      .slice(-MAX_CAMPAIGN_MATCH_IDS)
    : [];

  return {
    schemaVersion: 1,
    stages,
    countedMatchIds,
    championUnlockedAt: optionalTimestamp(raw.championUnlockedAt),
  };
}

export async function loadCampaignState(): Promise<CampaignState | null> {
  try {
    const raw = await AsyncStorage.getItem(CAMPAIGN_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return normalizeCampaignState(parsed);
  } catch {
    return null;
  }
}

export async function saveCampaignState(state: CampaignState): Promise<void> {
  try {
    await AsyncStorage.setItem(CAMPAIGN_KEY, JSON.stringify(state));
  } catch {
    // لا نمنع اللعب إذا تعذر الحفظ المحلي.
  }
}

export function resetCampaignMemoryState(): CampaignState {
  return createInitialCampaignState();
}
