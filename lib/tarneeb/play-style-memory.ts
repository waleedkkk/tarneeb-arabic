import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Card, MatchState, Seat, Suit } from "./types";

export interface HumanCardDecision {
  /** هل كان بإمكان اللاعب الفوز باللطش لكنه رمى ورقة أصغر؟ */
  duckedTrick: boolean;
  /** هل افتتح اللاعب بكرت طرنيب؟ */
  ledTrump: boolean;
  /** رتبة الكرت الملعوب */
  rank: number;
  /** نوع الكرت */
  suit: Suit;
  timestamp: number;
}

export interface PlayStyleProfile {
  totalDecisions: number;
  duckCount: number;
  duckRate: number; // 0 to 1
  trumpLeadCount: number;
  trumpLeadRate: number; // 0 to 1
  /** ثقة الشريك في إشارات اللاعب (تعتمد على عدد العينات) */
  confidenceLevel: "low" | "medium" | "high";
}

const MEMORY_STORAGE_KEY = "tarneeb.playStyleMemory.v1";
const MAX_STORED_DECISIONS = 300;

export function analyzeHumanDecision(
  playedCard: Card,
  state: MatchState,
  handBeforePlay: Card[]
): HumanCardDecision {
  const leadSuit = state.trick.leadSuit;
  const trump = state.bidding.trumpSuit;
  const isLeader = state.trick.plays.length === 0;

  let duckedTrick = false;
  if (!isLeader && leadSuit) {
    const highestInTrick = Math.max(...state.trick.plays.filter(p => p.card.suit === leadSuit).map(p => p.card.rank), 0);
    const couldBeat = handBeforePlay.some(c => c.suit === leadSuit && c.rank > highestInTrick);
    if (couldBeat && playedCard.rank < highestInTrick) {
      duckedTrick = true;
    }
  }

  const ledTrump = isLeader && Boolean(trump && playedCard.suit === trump);

  return {
    duckedTrick,
    ledTrump,
    rank: playedCard.rank,
    suit: playedCard.suit,
    timestamp: Date.now(),
  };
}

export function summarizePlayStyle(decisions: HumanCardDecision[]): PlayStyleProfile {
  if (decisions.length === 0) {
    return {
      totalDecisions: 0,
      duckCount: 0,
      duckRate: 0,
      trumpLeadCount: 0,
      trumpLeadRate: 0,
      confidenceLevel: "low",
    };
  }

  const total = decisions.length;
  const duckCount = decisions.filter(d => d.duckedTrick).length;
  const trumpLeadCount = decisions.filter(d => d.ledTrump).length;

  let confidenceLevel: "low" | "medium" | "high" = "low";
  if (total >= 40) confidenceLevel = "high";
  else if (total >= 15) confidenceLevel = "medium";

  return {
    totalDecisions: total,
    duckCount,
    duckRate: duckCount / total,
    trumpLeadCount,
    trumpLeadRate: trumpLeadCount / total,
    confidenceLevel,
  };
}

export async function loadPlayStyleMemory(): Promise<HumanCardDecision[]> {
  try {
    const raw = await AsyncStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(-MAX_STORED_DECISIONS);
  } catch {
    return [];
  }
}

export async function appendPlayStyleDecision(decision: HumanCardDecision): Promise<void> {
  try {
    const current = await loadPlayStyleMemory();
    const updated = [...current, decision].slice(-MAX_STORED_DECISIONS);
    await AsyncStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // فشل صامت
  }
}
