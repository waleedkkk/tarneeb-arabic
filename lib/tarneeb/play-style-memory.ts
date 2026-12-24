import AsyncStorage from "@react-native-async-storage/async-storage";
import { cardBeats, legalCards, teamOf } from "./engine";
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

export interface HumanBidDecision {
  kind: "bid";
  bid: number | null;
  timestamp: number;
}

export interface HumanTrumpDecision {
  kind: "trump";
  suit: Suit;
  timestamp: number;
}

export type HumanStyleDecision = HumanCardDecision | HumanBidDecision | HumanTrumpDecision;

export interface PlayStyleProfile {
  totalDecisions: number;
  duckCount: number;
  duckRate: number; // 0 to 1
  trumpLeadCount: number;
  trumpLeadRate: number; // 0 to 1
  /** متوسط رتبة الأوراق التي لعبها اللاعب (2–14). */
  averageRank: number;
  cardDecisionCount?: number;
  averageBid?: number;
  bidDecisionCount?: number;
  passRate?: number;
  favoriteTrump?: Suit | null;
  favoriteTrumpShare?: number;
  trumpChoiceCount?: number;
  /** ثقة الشريك في إشارات اللاعب (تعتمد على عدد العينات) */
  confidenceLevel: "low" | "medium" | "high";
}

const MEMORY_STORAGE_KEY = "tarneeb.playStyleMemory.v1";
const MAX_STORED_DECISIONS = 300;

export function analyzeHumanDecision(
  playedCard: Card,
  state: MatchState,
  handBeforePlay: Card[],
  actorSeat?: Seat,
): HumanCardDecision {
  const leadSuit = state.trick.leadSuit;
  const trump = state.bidding.trumpSuit;
  const isLeader = state.trick.plays.length === 0;
  const matchingHumanSeat = state.players.find((p) => p.isHuman && p.hand.some((c) => c.id === playedCard.id))?.id;
  const humanPlayers = state.players.filter((p) => p.isHuman);
  const resolvedSeat: Seat = actorSeat
    ?? matchingHumanSeat
    ?? (humanPlayers.length === 1 ? humanPlayers[0].id : undefined)
    ?? (isLeader ? state.trick.leaderId : (((state.trick.plays.at(-1)!.playerId + 1) % 4) as Seat));

  let duckedTrick = false;
  if (!isLeader && leadSuit && state.trick.plays.length > 0) {
    const effectiveTrump = trump ?? leadSuit;
    const currentWinner = state.trick.plays.reduce((winner, play) => (
      cardBeats(play.card, winner.card, leadSuit, effectiveTrump) ? play : winner
    ));
    const partnerIsWinning = currentWinner.playerId !== resolvedSeat
      && teamOf(currentWinner.playerId) === teamOf(resolvedSeat);
    const legal = legalCards(handBeforePlay, state.trick);
    const couldBeat = legal.some((c) => cardBeats(c, currentWinner.card, leadSuit, effectiveTrump));
    const playedWins = cardBeats(playedCard, currentWinner.card, leadSuit, effectiveTrump);
    duckedTrick = !partnerIsWinning && couldBeat && !playedWins;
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

function isCardDecision(decision: HumanStyleDecision): decision is HumanCardDecision {
  return typeof (decision as HumanCardDecision).rank === "number";
}

export function summarizePlayStyle(decisions: HumanStyleDecision[]): PlayStyleProfile {
  const cards = decisions.filter(isCardDecision);
  const bids = decisions.filter((decision): decision is HumanBidDecision => "kind" in decision && decision.kind === "bid");
  const trumpChoices = decisions.filter((decision): decision is HumanTrumpDecision => "kind" in decision && decision.kind === "trump");
  const numericBids = bids.filter((decision) => typeof decision.bid === "number");
  const suitCounts: Record<Suit, number> = { spades: 0, hearts: 0, clubs: 0, diamonds: 0 };
  trumpChoices.forEach((decision) => { suitCounts[decision.suit] += 1; });
  const favoriteTrump = trumpChoices.length > 0
    ? (Object.keys(suitCounts) as Suit[]).reduce((best, suit) => suitCounts[suit] > suitCounts[best] ? suit : best, "spades")
    : null;
  const favoriteTrumpShare = favoriteTrump ? suitCounts[favoriteTrump] / trumpChoices.length : 0;
  if (decisions.length === 0) {
    return {
      totalDecisions: 0,
      duckCount: 0,
      duckRate: 0,
      trumpLeadCount: 0,
      trumpLeadRate: 0,
      averageRank: 0,
      cardDecisionCount: 0,
      averageBid: 0,
      bidDecisionCount: 0,
      passRate: 0,
      favoriteTrump: null,
      favoriteTrumpShare: 0,
      trumpChoiceCount: 0,
      confidenceLevel: "low",
    };
  }

  const total = decisions.length;
  const duckCount = cards.filter((decision) => decision.duckedTrick).length;
  const trumpLeadCount = cards.filter((decision) => decision.ledTrump).length;

  let confidenceLevel: "low" | "medium" | "high" = "low";
  if (total >= 40) confidenceLevel = "high";
  else if (total >= 15) confidenceLevel = "medium";

  return {
    totalDecisions: total,
    duckCount,
    duckRate: cards.length > 0 ? duckCount / cards.length : 0,
    trumpLeadCount,
    trumpLeadRate: cards.length > 0 ? trumpLeadCount / cards.length : 0,
    averageRank: cards.length > 0 ? cards.reduce((sum, decision) => sum + decision.rank, 0) / cards.length : 0,
    cardDecisionCount: cards.length,
    averageBid: numericBids.length > 0 ? numericBids.reduce((sum, decision) => sum + decision.bid!, 0) / numericBids.length : 0,
    bidDecisionCount: bids.length,
    passRate: bids.length > 0 ? bids.filter((decision) => decision.bid === null).length / bids.length : 0,
    favoriteTrump,
    favoriteTrumpShare,
    trumpChoiceCount: trumpChoices.length,
    confidenceLevel,
  };
}

export async function loadPlayStyleMemory(): Promise<HumanStyleDecision[]> {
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

/**
 * مخزن مؤقت للقرارات: تُجمَّع أثناء الجولة دون أي كتابة تخزين (كانت كل
 * ورقة تسبب قراءة+كتابة على الجسر)، وتُكتب دفعة واحدة عند التفريغ.
 */
let pendingDecisions: HumanStyleDecision[] = [];

export function appendPlayStyleDecision(decision: HumanStyleDecision): void {
  pendingDecisions.push(decision);
}

/** يكتب القرارات المجمّعة دفعة واحدة — يُستدعى نهاية الجولة. لا يفعل شيئًا عند فراغ المخزن. */
export async function flushPlayStyleMemory(): Promise<void> {
  if (pendingDecisions.length === 0) return;
  const batch = pendingDecisions;
  pendingDecisions = [];
  try {
    const current = await loadPlayStyleMemory();
    const updated = [...current, ...batch].slice(-MAX_STORED_DECISIONS);
    await AsyncStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // فشل صامت — تُفقد الدفعة الحالية فقط، واللعب لا يتأثر.
  }
}

/** يهمل القرارات المعلقة — يُستخدم عند مسح البيانات حتى لا تُبعث بعد الحذف. */
export function clearPendingPlayStyleDecisions(): void {
  pendingDecisions = [];
}
