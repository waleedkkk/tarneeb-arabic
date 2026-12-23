import type { Card, Suit } from "../types";

export type PuzzleKind = "play" | "bid" | "trump";

export type PuzzleDifficulty = "سهل" | "متوسط" | "متقدم";

export interface PuzzleTablePlay {
  seatLabel: string;
  isPartner?: boolean;
  card: Card;
}

export interface PuzzleOption {
  /** معرف الخيار: معرّف الورقة للّعب، أو "pass" / "7".."13" للمزايدة، أو اسم النوع للطرنيب. */
  id: string;
  label: string;
  card?: Card;
  suit?: Suit;
}

export interface TarneebPuzzle {
  id: string;
  index: number;
  kind: PuzzleKind;
  difficulty: PuzzleDifficulty;
  title: string;
  situation: string;
  prompt: string;
  trumpSuit?: Suit;
  leadSuit?: Suit | null;
  bidSummary?: string;
  tricksScore?: string;
  tablePlays?: PuzzleTablePlay[];
  /** أوراق اللاعب المعروضة في اللغز (يد كاملة 13 ورقة للمزايدة والطرنيب، أو أوراق الدور للّعب). */
  hand: Card[];
  options: PuzzleOption[];
  correctOptionId: string;
  hint: string;
  explanation: string;
}

export interface PuzzleState {
  schemaVersion: 1;
  streak: number;
  bestStreak: number;
  lastSolvedDay: string | null;
  solvedIds: string[];
  dailyRewardedDays: string[];
  /** عدد المحاولات الخاطئة في لغز اليوم الحالي (تُصفّر عند تغيّر اليوم). */
  dailyAttemptDay: string | null;
  dailyWrongAttempts: number;
  totalSolvedCount: number;
}

export interface PuzzleSubmissionInput {
  puzzleId: string;
  optionId: string;
  isDailyMode: boolean;
  dayKey: string;
}

export interface PuzzleSubmissionResult {
  state: PuzzleState;
  correct: boolean;
  xpAwarded: number;
  firstTryDaily: boolean;
  alreadySolvedBefore: boolean;
  streakIncreased: boolean;
}
