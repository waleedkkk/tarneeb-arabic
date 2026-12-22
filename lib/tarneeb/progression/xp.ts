import type { AiLevel } from "../types";
import type { LevelInfo, MatchEvent, ProgressionMode, RoundEvent } from "./types";

export const DIFFICULTY_MULTIPLIER: Record<AiLevel, number> = {
  "مبتدئ": 1,
  "متوازن": 1.25,
  "خبير": 1.5,
};

export const ROOM_MULTIPLIER = 1.25;

const ROUND_COMPLETION_XP = 10;
const MATCH_WIN_XP = 50;

export function multiplierFor(mode: ProgressionMode, aiLevel: AiLevel | null): number {
  if (mode === "room") return ROOM_MULTIPLIER;
  return aiLevel ? DIFFICULTY_MULTIPLIER[aiLevel] : 1;
}

function bidBonusXp(bid: number): number {
  return 10 + 5 * Math.max(0, bid - 7);
}

export function roundXp(e: RoundEvent): number {
  let base = ROUND_COMPLETION_XP;
  const userMadeContract = e.bidderTeam === 0 && e.madeContract;
  const userBrokeContract = e.bidderTeam === 1 && !e.madeContract;
  if (userMadeContract || userBrokeContract) {
    base += bidBonusXp(e.bid);
  }
  return Math.floor(base * multiplierFor(e.mode, e.aiLevel));
}

export function matchXp(e: MatchEvent): number {
  if (!e.won) return 0;
  return Math.floor(MATCH_WIN_XP * multiplierFor(e.mode, e.aiLevel));
}

export function xpForNextLevel(level: number): number {
  const safeLevel = Number.isFinite(level) && level >= 1 ? Math.floor(level) : 1;
  return 100 + 25 * (safeLevel - 1);
}

export function levelFromXp(totalXp: number): LevelInfo {
  let remaining = Number.isFinite(totalXp) && totalXp > 0 ? Math.floor(totalXp) : 0;
  let level = 1;
  let needed = xpForNextLevel(level);
  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = xpForNextLevel(level);
  }
  return { level, xpIntoLevel: remaining, xpForNext: needed };
}
