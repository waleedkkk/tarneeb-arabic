import type { Suit } from "./types";

export type LearningObservation = {
  bid: number | null;
  previousBid?: number | null;
  leadSuit?: Suit;
  usedTrump?: boolean;
  partnerCooperation?: boolean;
  preservedTrumpForPartner?: boolean;
  partnerLeadDelivered?: boolean;
  contractMade?: boolean;
};

export interface PlayerLearningSummary {
  version: 1;
  playerId: string;
  observations: number;
  roundsObserved: number;
  contractsObserved: number;
  aggressiveBidRate: number;
  conservativeBidRate: number;
  trumpUsageRate: number;
  repeatedLeadRate: number;
  partnerCooperationRate: number;
  partnerTrumpPreservationRate: number;
  partnerLeadDeliveryRate: number;
  contractSuccessRate: number;
  preferredLeadSuits: Partial<Record<Suit, number>>;
  confidence: number;
  volatility: number;
  lastUpdatedAt: number;
  lastObservationAt: number | null;
  /** نافذة حديثة قصيرة لا تكشف أي ورقة أو توزيع. */
  recent: {
    aggressiveBidRate: number;
    conservativeBidRate: number;
    trumpUsageRate: number;
    partnerCooperationRate: number;
    partnerTrumpPreservationRate: number;
    partnerLeadDeliveryRate: number;
    observations: number;
  };
  /** النوع الأخير الذي قاده اللاعب، لا يحمل حالة سرية. */
  lastLeadSuit?: Suit;
}

export interface LearningOptions {
  now?: number;
  recentWindow?: number;
  confidenceObservations?: number;
}

const DEFAULT_RECENT_WINDOW = 12;
const DEFAULT_CONFIDENCE_OBSERVATIONS = 50;
const MAX_RECENT_WINDOW = 50;
const MEMORY_TTL_MS = 1000 * 60 * 60 * 24 * 30;

function clamp(value: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, value));
}

function safeRate(value: number): number {
  return Number.isFinite(value) ? Math.round(clamp(value) * 1_000_000) / 1_000_000 : 0;
}

function cloneSummary(summary: PlayerLearningSummary): PlayerLearningSummary {
  return {
    ...summary,
    preferredLeadSuits: { ...summary.preferredLeadSuits },
    recent: { ...summary.recent },
  };
}

function alphaFor(observations: number): number {
  return 1 / Math.max(1, observations);
}

function updateRate(previous: number, event: number, observations: number): number {
  const alpha = alphaFor(observations);
  return safeRate(previous * (1 - alpha) + event * alpha);
}

function isAggressiveBid(observation: LearningObservation): boolean {
  return observation.bid !== null && observation.bid >= 10;
}

function isConservativeBid(observation: LearningObservation): boolean {
  return observation.bid === null
    || (observation.previousBid !== undefined && observation.previousBid !== null && observation.bid !== null && observation.bid <= observation.previousBid + 1);
}

function recentUpdate(previous: number, event: number, observations: number): number {
  const alpha = Math.min(0.35, 1 / Math.max(1, observations));
  return safeRate(previous * (1 - alpha) + event * alpha);
}

function calculateVolatility(summary: PlayerLearningSummary): number {
  const differences = [
    Math.abs(summary.recent.aggressiveBidRate - summary.aggressiveBidRate),
    Math.abs(summary.recent.conservativeBidRate - summary.conservativeBidRate),
    Math.abs(summary.recent.trumpUsageRate - summary.trumpUsageRate),
    Math.abs(summary.recent.partnerCooperationRate - summary.partnerCooperationRate),
    Math.abs(summary.recent.partnerTrumpPreservationRate - summary.partnerTrumpPreservationRate),
    Math.abs(summary.recent.partnerLeadDeliveryRate - summary.partnerLeadDeliveryRate),
  ];
  const conflictingBidSignals = Math.min(summary.aggressiveBidRate, summary.conservativeBidRate) * 2;
  return clamp((differences.reduce((total, value) => total + value, 0) / differences.length * 2) + conflictingBidSignals * 0.5);
}

export function createPlayerLearningSummary(playerId: string, options: LearningOptions = {}): PlayerLearningSummary {
  const now = options.now ?? Date.now();
  return {
    version: 1,
    playerId,
    observations: 0,
    roundsObserved: 0,
    contractsObserved: 0,
    aggressiveBidRate: 0,
    conservativeBidRate: 0,
    trumpUsageRate: 0,
    repeatedLeadRate: 0,
    partnerCooperationRate: 0,
    partnerTrumpPreservationRate: 0,
    partnerLeadDeliveryRate: 0,
    contractSuccessRate: 0,
    preferredLeadSuits: {},
    confidence: 0,
    volatility: 0,
    lastUpdatedAt: now,
    lastObservationAt: null,
    recent: { aggressiveBidRate: 0, conservativeBidRate: 0, trumpUsageRate: 0, partnerCooperationRate: 0, partnerTrumpPreservationRate: 0, partnerLeadDeliveryRate: 0, observations: 0 },
  };
}

export function observeLearningEvent(summary: PlayerLearningSummary, observation: LearningObservation, options: LearningOptions = {}): PlayerLearningSummary {
  const now = options.now ?? Date.now();
  const next = cloneSummary(summary);
  const recentWindow = Math.max(1, Math.min(MAX_RECENT_WINDOW, Math.floor(options.recentWindow ?? DEFAULT_RECENT_WINDOW)));
  next.observations += 1;
  next.lastUpdatedAt = now;
  next.lastObservationAt = now;

  const aggressive = isAggressiveBid(observation) ? 1 : 0;
  const conservative = isConservativeBid(observation) ? 1 : 0;
  const trump = observation.usedTrump ? 1 : 0;
  const cooperation = observation.partnerCooperation ? 1 : 0;
  const preservedTrump = observation.preservedTrumpForPartner ? 1 : 0;
  const deliveredLead = observation.partnerLeadDelivered ? 1 : 0;
  next.aggressiveBidRate = updateRate(next.aggressiveBidRate, aggressive, next.observations);
  next.conservativeBidRate = updateRate(next.conservativeBidRate, conservative, next.observations);
  next.trumpUsageRate = updateRate(next.trumpUsageRate, trump, next.observations);
  next.partnerCooperationRate = updateRate(next.partnerCooperationRate, cooperation, next.observations);
  next.partnerTrumpPreservationRate = updateRate(next.partnerTrumpPreservationRate, preservedTrump, next.observations);
  next.partnerLeadDeliveryRate = updateRate(next.partnerLeadDeliveryRate, deliveredLead, next.observations);

  if (observation.leadSuit) {
    next.preferredLeadSuits[observation.leadSuit] = (next.preferredLeadSuits[observation.leadSuit] ?? 0) + 1;
    if (next.lastLeadSuit) {
      next.repeatedLeadRate = updateRate(next.repeatedLeadRate, next.lastLeadSuit === observation.leadSuit ? 1 : 0, next.observations);
    }
    next.lastLeadSuit = observation.leadSuit;
  }

  if (observation.contractMade !== undefined) {
    next.contractsObserved += 1;
    next.contractSuccessRate = updateRate(next.contractSuccessRate, observation.contractMade ? 1 : 0, next.contractsObserved);
    next.roundsObserved += 1;
  }

  next.recent.observations = Math.min(recentWindow, next.recent.observations + 1);
  next.recent.aggressiveBidRate = recentUpdate(next.recent.aggressiveBidRate, aggressive, next.recent.observations);
  next.recent.conservativeBidRate = recentUpdate(next.recent.conservativeBidRate, conservative, next.recent.observations);
  next.recent.trumpUsageRate = recentUpdate(next.recent.trumpUsageRate, trump, next.recent.observations);
  next.recent.partnerCooperationRate = recentUpdate(next.recent.partnerCooperationRate, cooperation, next.recent.observations);
  next.recent.partnerTrumpPreservationRate = recentUpdate(next.recent.partnerTrumpPreservationRate, preservedTrump, next.recent.observations);
  next.recent.partnerLeadDeliveryRate = recentUpdate(next.recent.partnerLeadDeliveryRate, deliveredLead, next.recent.observations);
  next.confidence = clamp(next.observations / Math.max(1, options.confidenceObservations ?? DEFAULT_CONFIDENCE_OBSERVATIONS));
  next.volatility = calculateVolatility(next);
  return next;
}

export function getLearningConfidence(summary: PlayerLearningSummary): number {
  return clamp(summary.confidence * (1 - summary.volatility * 0.6));
}

export function decayPlayerLearning(summary: PlayerLearningSummary, options: LearningOptions = {}): PlayerLearningSummary {
  const now = options.now ?? Date.now();
  if (summary.lastObservationAt === null) return cloneSummary(summary);
  const age = Math.max(0, now - summary.lastObservationAt);
  if (age < MEMORY_TTL_MS) return cloneSummary(summary);
  const periods = Math.max(1, Math.floor(age / MEMORY_TTL_MS));
  const factor = Math.pow(0.8, periods);
  const next = cloneSummary(summary);
  next.aggressiveBidRate *= factor;
  next.conservativeBidRate *= factor;
  next.trumpUsageRate *= factor;
  next.repeatedLeadRate *= factor;
  next.partnerCooperationRate *= factor;
  next.partnerTrumpPreservationRate *= factor;
  next.partnerLeadDeliveryRate *= factor;
  next.contractSuccessRate *= factor;
  next.confidence *= factor;
  next.volatility = calculateVolatility(next);
  next.lastUpdatedAt = now;
  return next;
}

export function resetPlayerLearning(playerId: string, now = Date.now()): PlayerLearningSummary {
  return createPlayerLearningSummary(playerId, { now });
}

export function isLearningStale(summary: PlayerLearningSummary, now = Date.now()): boolean {
  return summary.lastObservationAt !== null && now - summary.lastObservationAt >= MEMORY_TTL_MS;
}

/** يُخرج نسخة قابلة للحفظ بعد التحقق؛ لا يقبل حقولًا غير معروفة من التخزين الخارجي. */
export function sanitizePlayerLearning(input: unknown, fallbackPlayerId = "unknown"): PlayerLearningSummary {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<PlayerLearningSummary>;
  const base = createPlayerLearningSummary(typeof raw.playerId === "string" ? raw.playerId : fallbackPlayerId);
  return {
    ...base,
    observations: Math.max(0, Number(raw.observations) || 0),
    roundsObserved: Math.max(0, Number(raw.roundsObserved) || 0),
    contractsObserved: Math.max(0, Number(raw.contractsObserved) || 0),
    aggressiveBidRate: safeRate(Number(raw.aggressiveBidRate)),
    conservativeBidRate: safeRate(Number(raw.conservativeBidRate)),
    trumpUsageRate: safeRate(Number(raw.trumpUsageRate)),
    repeatedLeadRate: safeRate(Number(raw.repeatedLeadRate)),
    partnerCooperationRate: safeRate(Number(raw.partnerCooperationRate)),
    partnerTrumpPreservationRate: safeRate(Number(raw.partnerTrumpPreservationRate)),
    partnerLeadDeliveryRate: safeRate(Number(raw.partnerLeadDeliveryRate)),
    contractSuccessRate: safeRate(Number(raw.contractSuccessRate)),
    preferredLeadSuits: { ...(raw.preferredLeadSuits ?? {}) },
    confidence: safeRate(Number(raw.confidence)),
    volatility: safeRate(Number(raw.volatility)),
    lastUpdatedAt: Number(raw.lastUpdatedAt) || base.lastUpdatedAt,
    lastObservationAt: raw.lastObservationAt === null ? null : Number(raw.lastObservationAt) || null,
    recent: {
      aggressiveBidRate: safeRate(Number(raw.recent?.aggressiveBidRate)),
      conservativeBidRate: safeRate(Number(raw.recent?.conservativeBidRate)),
      trumpUsageRate: safeRate(Number(raw.recent?.trumpUsageRate)),
      partnerCooperationRate: safeRate(Number(raw.recent?.partnerCooperationRate)),
      partnerTrumpPreservationRate: safeRate(Number(raw.recent?.partnerTrumpPreservationRate)),
      partnerLeadDeliveryRate: safeRate(Number(raw.recent?.partnerLeadDeliveryRate)),
      observations: Math.max(0, Number(raw.recent?.observations) || 0),
    },
    lastLeadSuit: raw.lastLeadSuit,
  };
}
