import type { AiLevel, Suit, Team } from "../types";

export type ProgressionMode = "solo" | "room";

export interface RoundEvent {
  key: string;
  bid: number;
  bidderTeam: Team;
  madeContract: boolean;
  tricksTeam0: number;
  trump: Suit;
  mode: ProgressionMode;
  aiLevel: AiLevel | null;
  at: number;
}

export interface MatchEvent {
  matchId: string;
  won: boolean;
  mode: ProgressionMode;
  aiLevel: AiLevel | null;
  at: number;
}

export interface LevelInfo {
  level: number;
  xpIntoLevel: number;
  xpForNext: number;
}
