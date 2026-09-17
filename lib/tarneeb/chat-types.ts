/**
 * الأنواع المشتركة لنظام الحوار (Chat Director).
 * طبقة خالصة بلا اعتماديات تشغيل — تعمل محليًا بالكامل.
 */

import type { Seat } from "./types";

export type DialogueCategory =
  | "greeting"
  | "bid"
  | "trick"
  | "trump"
  | "success"
  | "failure"
  | "surprise"
  | "teasing"
  | "humor"
  | "partner"
  | "opponent"
  | "mistake"
  | "contract"
  | "round"
  | "match";

export type DialogueMood =
  | "calm"
  | "happy"
  | "excited"
  | "surprised"
  | "teasing"
  | "sarcastic"
  | "frustrated"
  | "confident"
  | "playful"
  | "serious";

export type DialogueTarget = "self" | "partner" | "opponent" | "table" | "none";

export interface DialogueLine {
  text: string;
  category: DialogueCategory;
  mood: DialogueMood;
  /** نطاق الأهمية الذي تصلح له الجملة (0-100). */
  minImportance: number;
  maxImportance: number;
  emoji?: string;
  target: DialogueTarget;
}

export type ChatLevel = "LOW" | "NORMAL" | "HIGH" | "EPIC";

export interface PersonalityProfile {
  humor: number;
  teasing: number;
  seriousness: number;
  excitement: number;
  sarcasm: number;
  emotionality: number;
  /** 0-10: كلما ارتفع انخفضت عتبة الكلام. */
  chatFrequency: number;
  preferredCategories: DialogueCategory[];
}

export interface ChatContext {
  trickNumber: number;
  totalTricksWon: number;
  tricksRemaining: number;
  scores: { team0: number; team1: number };
  contract: {
    bidderTeam: 0 | 1;
    target: number;
    bidderTricks: number;
    defenderTricks: number;
    broken: boolean;
    fulfilled: boolean;
  } | null;
  trick: {
    winnerSeat: Seat;
    wasTrumpCut: boolean;
    wasUnexpectedCut: boolean;
    highCardCaptured: boolean;
    winnerIsHuman: boolean;
  };
  gamePhase: "early" | "mid" | "late" | "decisive";
  relationship: {
    speaker: number;
    isPartnerOfWinner: boolean;
    isOpponentOfWinner: boolean;
  };
  /** حدث الجولة الأخيرة (فوز/خسارة عقد) إن وُجد — يُبنى من getRoundTeamStatus. */
  roundEvent: "none" | "contract-broken" | "contract-fulfilled" | "losing" | "crisis";
}

export interface ChatDecision {
  shouldSpeak: boolean;
  importance: number;
  level: ChatLevel;
  category: DialogueCategory | null;
  mood: DialogueMood | null;
  speaker: number | null;
}
