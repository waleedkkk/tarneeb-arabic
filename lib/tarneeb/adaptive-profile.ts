import type { AiStyle, Card, MatchState, Seat, Suit } from "./types";

export type AdaptivePlayerStyle = "aggressive" | "conservative" | "trump-heavy" | "repetitive-leader" | "cooperative" | "mixed";

export interface AdaptiveObservation {
  bid: number | null;
  previousBid: number | null;
  leadSuit?: Suit;
  usedTrump?: boolean;
  protectedPartner?: boolean;
  deliveredLead?: boolean;
  contractMade?: boolean;
}

export interface AdaptiveProfile {
  version: 1;
  roundsObserved: number;
  observations: number;
  expiresAfterRounds: number;
  lastUpdatedAt: number;
  confidence: number;
  style: AdaptivePlayerStyle;
  bidAggressionAdjustment: number;
  defensiveAdjustment: number;
  partnerRelianceAdjustment: number;
  trumpPreservationAdjustment: number;
  opponentPressureAdjustment: number;
  leadSuitCounts: Partial<Record<Suit, number>>;
  featureRates: {
    aggressiveBids: number;
    conservativeBids: number;
    trumpUsage: number;
    partnerCooperation: number;
  };
}

export interface AdaptiveDecisionAdjustments {
  bidAggression: number;
  defensive: number;
  partnerReliance: number;
  trumpPreservation: number;
  opponentPressure: number;
}

const MAX_ADJUSTMENT = 0.15;
const MIN_OBSERVATIONS_FOR_STYLE = 4;

function clamp(value: number, min = -MAX_ADJUSTMENT, max = MAX_ADJUSTMENT): number {
  return Math.max(min, Math.min(max, value));
}

function rate(previous: number, next: number, sampleSize: number): number {
  const alpha = Math.min(0.35, 1 / Math.max(1, sampleSize));
  return previous * (1 - alpha) + next * alpha;
}

function cloneProfile(profile: AdaptiveProfile): AdaptiveProfile {
  return { ...profile, leadSuitCounts: { ...profile.leadSuitCounts }, featureRates: { ...profile.featureRates } };
}

export function createAdaptiveProfile(expiresAfterRounds = 5): AdaptiveProfile {
  return {
    version: 1,
    roundsObserved: 0,
    observations: 0,
    expiresAfterRounds: Math.max(1, Math.min(20, Math.floor(expiresAfterRounds))),
    lastUpdatedAt: Date.now(),
    confidence: 0,
    style: "mixed",
    bidAggressionAdjustment: 0,
    defensiveAdjustment: 0,
    partnerRelianceAdjustment: 0,
    trumpPreservationAdjustment: 0,
    opponentPressureAdjustment: 0,
    leadSuitCounts: {},
    featureRates: { aggressiveBids: 0, conservativeBids: 0, trumpUsage: 0, partnerCooperation: 0 },
  };
}

export function observePlayerAction(profile: AdaptiveProfile, observation: AdaptiveObservation): AdaptiveProfile {
  const next = cloneProfile(profile);
  next.observations += 1;
  next.lastUpdatedAt = Date.now();
  const aggressive = observation.bid !== null && observation.bid >= 10 ? 1 : 0;
  const conservative = observation.bid === null || (observation.previousBid !== null && observation.bid !== null && observation.bid <= observation.previousBid + 1) ? 1 : 0;
  const trump = observation.usedTrump ? 1 : 0;
  const cooperation = observation.protectedPartner || observation.deliveredLead ? 1 : 0;
  next.featureRates.aggressiveBids = rate(next.featureRates.aggressiveBids, aggressive, next.observations);
  next.featureRates.conservativeBids = rate(next.featureRates.conservativeBids, conservative, next.observations);
  next.featureRates.trumpUsage = rate(next.featureRates.trumpUsage, trump, next.observations);
  next.featureRates.partnerCooperation = rate(next.featureRates.partnerCooperation, cooperation, next.observations);
  if (observation.leadSuit) next.leadSuitCounts[observation.leadSuit] = (next.leadSuitCounts[observation.leadSuit] ?? 0) + 1;

  const aggressiveSignal = next.featureRates.aggressiveBids - next.featureRates.conservativeBids;
  next.bidAggressionAdjustment = clamp(aggressiveSignal * 0.15);
  next.defensiveAdjustment = clamp((next.featureRates.aggressiveBids - 0.5) * 0.12);
  next.partnerRelianceAdjustment = clamp((next.featureRates.partnerCooperation - 0.35) * 0.15);
  next.trumpPreservationAdjustment = clamp((next.featureRates.trumpUsage - 0.5) * -0.12);
  next.opponentPressureAdjustment = clamp((next.featureRates.aggressiveBids - 0.45) * 0.15);
  next.confidence = Math.min(1, next.observations / 12);
  next.style = detectAdaptiveStyle(next);
  return next;
}

export function observeRoundResult(profile: AdaptiveProfile, result: { contractMade: boolean }): AdaptiveProfile {
  const next = cloneProfile(profile);
  next.roundsObserved += 1;
  next.lastUpdatedAt = Date.now();
  // النتيجة لا تغيّر الشخصية مباشرة؛ تستخدم فقط لتقليل الثقة عند فشل نمط غير مستقر.
  if (!result.contractMade && next.confidence > 0.2) next.confidence = Math.max(0, next.confidence - 0.03);
  return next;
}

function detectAdaptiveStyle(profile: AdaptiveProfile): AdaptivePlayerStyle {
  if (profile.observations < MIN_OBSERVATIONS_FOR_STYLE) return "mixed";
  if (profile.featureRates.partnerCooperation >= 0.68) return "cooperative";
  if (profile.featureRates.trumpUsage >= 0.68) return "trump-heavy";
  if (profile.featureRates.aggressiveBids - profile.featureRates.conservativeBids >= 0.18) return "aggressive";
  if (profile.featureRates.conservativeBids - profile.featureRates.aggressiveBids >= 0.18) return "conservative";
  const leadCounts = Object.values(profile.leadSuitCounts);
  if (leadCounts.length > 0 && Math.max(...leadCounts) / profile.observations >= 0.62) return "repetitive-leader";
  return "mixed";
}

export function isAdaptiveProfileActive(profile: AdaptiveProfile): boolean {
  return profile.roundsObserved < profile.expiresAfterRounds && profile.observations > 0;
}

export function getAdaptiveAdjustments(profile?: AdaptiveProfile): AdaptiveDecisionAdjustments {
  if (!profile || !isAdaptiveProfileActive(profile) || profile.confidence < 0.1) {
    return { bidAggression: 0, defensive: 0, partnerReliance: 0, trumpPreservation: 0, opponentPressure: 0 };
  }
  const scale = Math.min(1, profile.confidence);
  return {
    bidAggression: profile.bidAggressionAdjustment * scale,
    defensive: profile.defensiveAdjustment * scale,
    partnerReliance: profile.partnerRelianceAdjustment * scale,
    trumpPreservation: profile.trumpPreservationAdjustment * scale,
    opponentPressure: profile.opponentPressureAdjustment * scale,
  };
}

export function expireAdaptiveProfile(profile: AdaptiveProfile): AdaptiveProfile {
  return { ...createAdaptiveProfile(profile.expiresAfterRounds), roundsObserved: profile.roundsObserved, lastUpdatedAt: Date.now() };
}

export function observeMatchAction(profile: AdaptiveProfile, state: MatchState, playerId: Seat, card?: Card, bid?: number | null): AdaptiveProfile {
  const previousBid = state.bidding.highestBid;
  return observePlayerAction(profile, {
    bid: bid ?? null,
    previousBid,
    leadSuit: state.trick.plays.length === 0 ? card?.suit : undefined,
    usedTrump: Boolean(card && state.bidding.trumpSuit && card.suit === state.bidding.trumpSuit),
    protectedPartner: false,
    deliveredLead: playerId !== state.bidding.highestBidder && Boolean(card && card.rank >= 12),
  });
}

export function adaptiveStyleLabel(style: AdaptivePlayerStyle): string {
  return ({ aggressive: "هجومي", conservative: "حذر", "trump-heavy": "يعتمد على الطرنيب", "repetitive-leader": "يكرر القيادة", cooperative: "تعاوني", mixed: "متنوع" } as const)[style];
}

export function adaptiveStyleToAiStyle(style: AdaptivePlayerStyle): AiStyle {
  if (style === "aggressive" || style === "trump-heavy") return "مبادر";
  if (style === "conservative") return "حذر";
  return "متوازن";
}
