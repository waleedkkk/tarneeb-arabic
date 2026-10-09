import type { AiAnalysisSnapshot } from "../ai-analysis";
import type { Card, MatchState, Seat, Suit } from "../types";

export type BenchmarkProperty = "legal" | "protect-partner" | "deliver-lead" | "defensive-pressure" | "preserve-trump";

export interface BenchmarkScenario {
  id: string;
  description: string;
  state: MatchState;
  playerId: 1 | 2 | 3;
  expected: BenchmarkProperty[];
}

export interface ScenarioResult {
  id: string;
  legal: boolean;
  selectedSuit: Suit;
  selectedRank: number;
  passed: boolean;
  properties: Partial<Record<BenchmarkProperty, boolean>>;
  reasons: string[];
}

export interface BenchmarkReport {
  version: number;
  seed: number;
  personaId: string;
  generation: number;
  scenarios: number;
  scenarioPassRate: number;
  legalDecisionRate: number;
  contractSuccessRate: number;
  defensiveSetRate: number;
  partnerProtectionRate: number;
  partnerLeadDeliveryRate: number;
  defensivePressureRate: number;
  trumpPreservationRate: number;
  averageDecisionMs: number;
  maxDecisionMs: number;
  decisions: number;
  regressions: string[];
  scenarioResults: ScenarioResult[];
}

export interface BenchmarkBaseline {
  scenarioPassRate: number;
  legalDecisionRate: number;
  partnerProtectionRate: number;
  partnerLeadDeliveryRate: number;
  averageDecisionMs: number;
  maxDecisionMs: number;
}

export interface AcceptanceResult {
  accepted: boolean;
  reasons: string[];
  regressions: string[];
}

export interface SelfPlayResult {
  handsPlayed: number;
  contracts: number;
  madeContracts: number;
  setContracts: number;
  analysis: AiAnalysisSnapshot;
  averageDecisionMs: number;
  maxDecisionMs: number;
}

export function emptyBenchmarkReport(seed: number, personaId: string, generation: number): BenchmarkReport {
  return {
    version: 1, seed, personaId, generation, scenarios: 0, scenarioPassRate: 0,
    legalDecisionRate: 0, contractSuccessRate: 0, defensiveSetRate: 0,
    partnerProtectionRate: 0, partnerLeadDeliveryRate: 0, defensivePressureRate: 0,
    trumpPreservationRate: 0, averageDecisionMs: 0, maxDecisionMs: 0, decisions: 0,
    regressions: [], scenarioResults: [],
  };
}

export function scenarioCard(suit: Card["suit"], rank: Card["rank"]): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

export type BenchmarkFactory = (seed: number) => BenchmarkScenario[];
export type BenchmarkState = Pick<MatchState, "matchId" | "sequence" | "round" | "phase" | "players">;
export type BenchmarkSeat = Seat;
