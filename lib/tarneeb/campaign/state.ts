import type { CampaignAdminConfig } from "../../../shared/game-admin-config";
import {
  CAMPAIGN_STAGES,
  getEffectiveCampaignStage,
  getNextCampaignStage,
  type CampaignStageId,
} from "./stages";

export type CampaignStars = 0 | 1 | 2 | 3;

export interface CampaignStageRecord {
  stars: CampaignStars;
  wins: number;
  attempts: number;
  bestMargin: number;
  firstClearedAt: number | null;
  xpAwarded: boolean;
}

export interface CampaignState {
  schemaVersion: 1;
  stages: Record<CampaignStageId, CampaignStageRecord>;
  countedMatchIds: string[];
  championUnlockedAt: number | null;
}

export interface CampaignMatchInput {
  stageId: CampaignStageId;
  matchId: string;
  scoreTeam0: number;
  scoreTeam1: number;
  targetScore: number;
  at: number;
}

export interface CampaignMatchOutcome {
  stageId: CampaignStageId;
  won: boolean;
  starsEarned: CampaignStars;
  previousBestStars: CampaignStars;
  isFirstClear: boolean;
  isNewBestStars: boolean;
  xpAwarded: number;
  unlockedNextStageId: CampaignStageId | null;
  completedCampaignNow: boolean;
}

export const MAX_CAMPAIGN_MATCH_IDS = 40;

export function emptyStageRecord(): CampaignStageRecord {
  return {
    stars: 0,
    wins: 0,
    attempts: 0,
    bestMargin: 0,
    firstClearedAt: null,
    xpAwarded: false,
  };
}

export function createInitialCampaignState(): CampaignState {
  const stages = {} as Record<CampaignStageId, CampaignStageRecord>;
  for (const stage of CAMPAIGN_STAGES) {
    stages[stage.id] = emptyStageRecord();
  }
  return {
    schemaVersion: 1,
    stages,
    countedMatchIds: [],
    championUnlockedAt: null,
  };
}

/**
 * يحسب عدد النجوم المكتسبة في مرحلة حملة:
 * - 0: خسارة
 * - 1: فوز بالوصول للهدف
 * - 2: فوز بفارق 10 نقاط فأكثر
 * - 3: فوز حاسم بفارق 18 نقطة فأكثر أو إبقاء الخصم عند نصف الهدف أو أقل
 */
export function computeCampaignStars(
  scoreTeam0: number,
  scoreTeam1: number,
  targetScore: number,
): CampaignStars {
  const won = scoreTeam0 >= targetScore && scoreTeam0 > scoreTeam1;
  if (!won) return 0;
  const margin = scoreTeam0 - scoreTeam1;
  if (margin >= 18 || scoreTeam1 <= Math.floor(targetScore / 2)) return 3;
  if (margin >= 10) return 2;
  return 1;
}

export function isStageUnlocked(
  state: CampaignState,
  stageId: CampaignStageId,
  config?: CampaignAdminConfig,
): boolean {
  if (config?.unlockAllStages) return true;
  const index = CAMPAIGN_STAGES.findIndex((s) => s.id === stageId);
  if (index <= 0) return true;
  const prev = CAMPAIGN_STAGES[index - 1];
  return (state.stages[prev.id]?.stars ?? 0) >= 1;
}

export function isCampaignCompleted(state: CampaignState): boolean {
  return (state.stages["stage-10"]?.stars ?? 0) >= 1;
}

export function getCampaignSummary(state: CampaignState): {
  clearedStages: number;
  totalStages: number;
  totalStars: number;
  maxStars: number;
  nextStageId: CampaignStageId;
  completed: boolean;
} {
  let clearedStages = 0;
  let totalStars = 0;
  let nextStageId: CampaignStageId = "stage-10";
  let foundNext = false;

  for (const stage of CAMPAIGN_STAGES) {
    const rec = state.stages[stage.id];
    const stars = rec?.stars ?? 0;
    totalStars += stars;
    if (stars >= 1) {
      clearedStages += 1;
    } else if (!foundNext) {
      nextStageId = stage.id;
      foundNext = true;
    }
  }

  return {
    clearedStages,
    totalStages: CAMPAIGN_STAGES.length,
    totalStars,
    maxStars: CAMPAIGN_STAGES.length * 3,
    nextStageId,
    completed: isCampaignCompleted(state),
  };
}

/**
 * يطبّق نتيجة مباراة حملة بشكل خالص وحتمي مع منع تكرار احتساب نفس `matchId`.
 */
export function applyCampaignMatchResult(
  state: CampaignState,
  input: CampaignMatchInput,
  config?: CampaignAdminConfig,
): { state: CampaignState; outcome: CampaignMatchOutcome } {
  const stage = getEffectiveCampaignStage(input.stageId, config);
  const current = state.stages[input.stageId] ?? emptyStageRecord();
  const starsEarned = computeCampaignStars(input.scoreTeam0, input.scoreTeam1, input.targetScore);
  const won = starsEarned >= 1;

  if (state.countedMatchIds.includes(input.matchId)) {
    return {
      state,
      outcome: {
        stageId: input.stageId,
        won,
        starsEarned,
        previousBestStars: current.stars,
        isFirstClear: false,
        isNewBestStars: false,
        xpAwarded: 0,
        unlockedNextStageId: null,
        completedCampaignNow: false,
      },
    };
  }

  const margin = input.scoreTeam0 - input.scoreTeam1;
  const isFirstClear = won && !current.xpAwarded;
  const newStarsDelta = won ? Math.max(0, starsEarned - current.stars) : 0;
  const isNewBestStars = newStarsDelta > 0;

  let xpAwarded = 0;
  if (isFirstClear) {
    xpAwarded += stage.firstClearXp;
    // النجمتان 2 و3 تمنحان مكافأة إضافية حتى عند تحقيقهما من أول فوز
    const extraStars = Math.max(0, starsEarned - 1);
    xpAwarded += extraStars * stage.starBonusXp;
  } else if (newStarsDelta > 0) {
    xpAwarded += newStarsDelta * stage.starBonusXp;
  }

  const nextBestStars = Math.max(current.stars, starsEarned) as CampaignStars;
  const nextRecord: CampaignStageRecord = {
    stars: nextBestStars,
    wins: current.wins + (won ? 1 : 0),
    attempts: current.attempts + 1,
    bestMargin: won ? Math.max(current.bestMargin, margin) : current.bestMargin,
    firstClearedAt: current.firstClearedAt ?? (won ? input.at : null),
    xpAwarded: current.xpAwarded || won,
  };

  const nextStages: Record<CampaignStageId, CampaignStageRecord> = {
    ...state.stages,
    [input.stageId]: nextRecord,
  };

  const nextStage = getNextCampaignStage(input.stageId);
  const unlockedNextStageId = isFirstClear && nextStage ? nextStage.id : null;
  const wasCompletedBefore = isCampaignCompleted(state);
  const completedNow = !wasCompletedBefore && input.stageId === "stage-10" && won;
  const countedMatchIds = [...state.countedMatchIds, input.matchId].slice(-MAX_CAMPAIGN_MATCH_IDS);

  const nextState: CampaignState = {
    schemaVersion: 1,
    stages: nextStages,
    countedMatchIds,
    championUnlockedAt: state.championUnlockedAt ?? (completedNow ? input.at : null),
  };

  return {
    state: nextState,
    outcome: {
      stageId: input.stageId,
      won,
      starsEarned,
      previousBestStars: current.stars,
      isFirstClear,
      isNewBestStars,
      xpAwarded,
      unlockedNextStageId,
      completedCampaignNow: completedNow,
    },
  };
}

function earliestTimestamp(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

/**
 * دمج رتيب لحالة رحلة المجلس: أعلى نجوم وانتصارات ومحاولات وأفضل فارق لكل مرحلة،
 * وأقدم طابع زمني للفتح الأول، واتحاد معرّفات المباريات المحتسبة.
 */
export function mergeCampaignState(local: CampaignState, remote: CampaignState): CampaignState {
  const stages = {} as Record<CampaignStageId, CampaignStageRecord>;
  for (const stage of CAMPAIGN_STAGES) {
    const loc = local.stages[stage.id] ?? emptyStageRecord();
    const rem = remote.stages[stage.id] ?? emptyStageRecord();
    const stars = Math.max(loc.stars, rem.stars) as CampaignStars;
    const wins = Math.max(loc.wins, rem.wins, stars >= 1 ? 1 : 0);
    const attempts = Math.max(loc.attempts, rem.attempts, wins);
    stages[stage.id] = {
      stars,
      wins,
      attempts,
      bestMargin: Math.max(loc.bestMargin, rem.bestMargin),
      firstClearedAt: earliestTimestamp(loc.firstClearedAt, rem.firstClearedAt),
      xpAwarded: loc.xpAwarded || rem.xpAwarded || stars >= 1,
    };
  }
  const countedMatchIds = Array.from(
    new Set([...remote.countedMatchIds, ...local.countedMatchIds]),
  ).slice(-MAX_CAMPAIGN_MATCH_IDS);
  return {
    schemaVersion: 1,
    stages,
    countedMatchIds,
    championUnlockedAt: earliestTimestamp(local.championUnlockedAt, remote.championUnlockedAt),
  };
}

export function hasMeaningfulCampaignProgress(state: CampaignState): boolean {
  return (
    state.countedMatchIds.length > 0 ||
    state.championUnlockedAt !== null ||
    CAMPAIGN_STAGES.some(
      (stage) => (state.stages[stage.id]?.attempts ?? 0) > 0 || (state.stages[stage.id]?.stars ?? 0) > 0,
    )
  );
}

