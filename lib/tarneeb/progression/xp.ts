import type { XpEconomyConfig } from "../../../shared/game-admin-config";
import type { AiLevel } from "../types";
import type { LevelInfo, MatchEvent, ProgressionMode, RoundEvent } from "./types";

export const DIFFICULTY_MULTIPLIER: Record<AiLevel, number> = {
  "مبتدئ": 1,
  "متوازن": 1.25,
  "خبير": 1.5,
};

export const ROOM_MULTIPLIER = 1.25;

/** يثبّت مضاعف فعالية خارجي في النطاق الآمن [1, 2] للحماية من التلاعب. */
export function clampEventMultiplier(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  return Math.min(2, Math.max(1, value));
}

const ROUND_COMPLETION_XP = 10;
const MATCH_WIN_XP = 50;

export function multiplierFor(
  mode: ProgressionMode,
  aiLevel: AiLevel | null,
  economy?: Partial<XpEconomyConfig>,
): number {
  if (mode === "room") {
    return typeof economy?.roomMultiplier === "number" && Number.isFinite(economy.roomMultiplier)
      ? Math.min(3, Math.max(0.5, economy.roomMultiplier))
      : ROOM_MULTIPLIER;
  }
  if (!aiLevel) return 1;
  const dm = economy?.difficultyMultiplier;
  if (dm) {
    const raw =
      aiLevel === "مبتدئ" ? dm.beginner : aiLevel === "خبير" ? dm.expert : dm.balanced;
    if (typeof raw === "number" && Number.isFinite(raw)) {
      return Math.min(3, Math.max(0.5, raw));
    }
  }
  return DIFFICULTY_MULTIPLIER[aiLevel];
}

function bidBonusXp(bid: number, economy?: Partial<XpEconomyConfig>): number {
  const base = economy?.bidBaseBonusXp ?? 10;
  const step = economy?.bidPerStepBonusXp ?? 5;
  return base + step * Math.max(0, bid - 7);
}

export function roundXp(
  e: RoundEvent,
  eventMultiplier = 1,
  economy?: Partial<XpEconomyConfig>,
): number {
  let base = economy?.roundCompletionXp ?? ROUND_COMPLETION_XP;
  const userMadeContract = e.bidderTeam === 0 && e.madeContract;
  const userBrokeContract = e.bidderTeam === 1 && !e.madeContract;
  if (userMadeContract || userBrokeContract) {
    base += bidBonusXp(e.bid, economy);
  }
  return Math.floor(
    base * multiplierFor(e.mode, e.aiLevel, economy) * clampEventMultiplier(eventMultiplier),
  );
}

export function matchXp(
  e: MatchEvent,
  eventMultiplier = 1,
  economy?: Partial<XpEconomyConfig>,
): number {
  if (!e.won) return 0;
  const base = economy?.matchWinXp ?? MATCH_WIN_XP;
  return Math.floor(
    base * multiplierFor(e.mode, e.aiLevel, economy) * clampEventMultiplier(eventMultiplier),
  );
}

export function xpForNextLevel(level: number, economy?: Partial<XpEconomyConfig>): number {
  const safeLevel = Number.isFinite(level) && level >= 1 ? Math.floor(level) : 1;
  const base = economy?.levelBaseXp ?? 100;
  const step = economy?.levelStepXp ?? 25;
  return Math.max(10, Math.round(base + step * (safeLevel - 1)));
}

export function levelFromXp(totalXp: number, economy?: Partial<XpEconomyConfig>): LevelInfo {
  let remaining = Number.isFinite(totalXp) && totalXp > 0 ? Math.floor(totalXp) : 0;
  let level = 1;
  let needed = xpForNextLevel(level, economy);
  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = xpForNextLevel(level, economy);
  }
  return { level, xpIntoLevel: remaining, xpForNext: needed };
}

export function getLevelBucketXpThresholds(economy?: Partial<XpEconomyConfig>): {
  level6: number;
  level11: number;
  level21: number;
  level36: number;
} {
  let cumulative = 0;
  let level6 = 0;
  let level11 = 0;
  let level21 = 0;
  let level36 = 0;
  for (let lvl = 1; lvl < 36; lvl += 1) {
    cumulative += xpForNextLevel(lvl, economy);
    if (lvl === 5) level6 = cumulative;
    if (lvl === 10) level11 = cumulative;
    if (lvl === 20) level21 = cumulative;
    if (lvl === 35) level36 = cumulative;
  }
  return { level6, level11, level21, level36 };
}
