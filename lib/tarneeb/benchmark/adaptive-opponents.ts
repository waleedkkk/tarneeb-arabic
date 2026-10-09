import {
  createAdaptiveProfile,
  observePlayerAction,
  type AdaptivePlayerStyle,
  type AdaptiveProfile,
} from "../adaptive-profile";
import { runBenchmark } from "./runner";
import type { BenchmarkReport } from "./types";

export type DummyOpponentArchetype = "aggressive" | "conservative" | "trump-heavy" | "cooperative" | "repetitive-leader";

export interface AdaptiveOpponentCase {
  archetype: DummyOpponentArchetype;
  expectedStyle: AdaptivePlayerStyle;
  profile: AdaptiveProfile;
  baseline: BenchmarkReport;
  adaptive: BenchmarkReport;
  legalDecisionRate: number;
  scenarioPassDelta: number;
  boundedAdjustments: boolean;
  accepted: boolean;
  reasons: string[];
}

export interface AdaptiveOpponentReport {
  seed: number;
  cases: AdaptiveOpponentCase[];
  passed: boolean;
  failures: string[];
}

const archetypes: Array<{ name: DummyOpponentArchetype; expectedStyle: AdaptivePlayerStyle }> = [
  { name: "aggressive", expectedStyle: "aggressive" },
  { name: "conservative", expectedStyle: "conservative" },
  { name: "trump-heavy", expectedStyle: "trump-heavy" },
  { name: "cooperative", expectedStyle: "cooperative" },
  { name: "repetitive-leader", expectedStyle: "repetitive-leader" },
];

function buildDummyProfile(name: DummyOpponentArchetype): AdaptiveProfile {
  let profile = createAdaptiveProfile(5);
  for (let index = 0; index < 12; index += 1) {
    const observation = name === "aggressive"
      ? { bid: 10, previousBid: 8, leadSuit: "hearts" as const, usedTrump: false }
      : name === "conservative"
        ? { bid: null, previousBid: 9, leadSuit: "clubs" as const, usedTrump: false }
        : name === "trump-heavy"
          ? { bid: 9, previousBid: 7, leadSuit: "spades" as const, usedTrump: true }
          : name === "cooperative"
            ? { bid: 8, previousBid: 7, leadSuit: "hearts" as const, usedTrump: false, protectedPartner: true, deliveredLead: true }
            : { bid: 8, previousBid: null, leadSuit: "hearts" as const, usedTrump: false };
    profile = observePlayerAction(profile, observation);
  }
  return profile;
}

function bounded(profile: AdaptiveProfile): boolean {
  return [
    profile.bidAggressionAdjustment,
    profile.defensiveAdjustment,
    profile.partnerRelianceAdjustment,
    profile.trumpPreservationAdjustment,
    profile.opponentPressureAdjustment,
  ].every((value) => value >= -0.15 && value <= 0.15);
}

export function runAdaptiveOpponentBenchmark(seed = 1): AdaptiveOpponentReport {
  const cases = archetypes.map(({ name, expectedStyle }) => {
    const profile = buildDummyProfile(name);
    const baseline = runBenchmark({ seed, personaId: `baseline-${name}` });
    const adaptive = runBenchmark({ seed, personaId: `adaptive-${name}`, adaptiveProfile: profile });
    const reasons: string[] = [];
    if (profile.style !== expectedStyle) reasons.push(`style-mismatch:${name}:${profile.style}`);
    if (adaptive.legalDecisionRate < 1) reasons.push(`illegal-decision:${name}`);
    if (adaptive.scenarioPassRate < baseline.scenarioPassRate - 0.2) reasons.push(`scenario-regression:${name}`);
    if (!bounded(profile)) reasons.push(`adjustment-out-of-bounds:${name}`);
    return {
      archetype: name,
      expectedStyle,
      profile,
      baseline,
      adaptive,
      legalDecisionRate: adaptive.legalDecisionRate,
      scenarioPassDelta: adaptive.scenarioPassRate - baseline.scenarioPassRate,
      boundedAdjustments: bounded(profile),
      accepted: reasons.length === 0,
      reasons,
    };
  });
  return { seed, cases, passed: cases.every((item) => item.accepted), failures: cases.flatMap((item) => item.reasons) };
}
