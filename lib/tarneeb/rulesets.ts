import type { Suit, Team } from "./types";

/**
 * قواعد المجلس الأصيلة — المرحلة الأولى (Wave 2.4):
 * - الكبوت (13/13)
 * - إعادة التوزيع عند تمرير الجميع
 * - اللعب بلا طرنيب (صن ☀)
 * وحدة نقية بلا zod أو react-native لتُشارك بين المحرك والذكاء والسيرفر والواجهة.
 */

export type RulesetPresetId = "classic" | "majlis";

export interface MajlisRulesConfig {
  kabootBonus: boolean;
  misdealOnAllPass: boolean;
  allowSun: boolean;
}

export const CLASSIC_MAJLIS_RULES: MajlisRulesConfig = {
  kabootBonus: false,
  misdealOnAllPass: false,
  allowSun: false,
};

export const FULL_MAJLIS_RULES: MajlisRulesConfig = {
  kabootBonus: true,
  misdealOnAllPass: true,
  allowSun: true,
};

export const MAX_CONSECUTIVE_MISDEALS = 3;

export function normalizeMajlisRules(raw: unknown): MajlisRulesConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...CLASSIC_MAJLIS_RULES };
  }
  const rec = raw as Record<string, unknown>;
  return {
    kabootBonus: rec.kabootBonus === true,
    misdealOnAllPass: rec.misdealOnAllPass === true,
    allowSun: rec.allowSun === true,
  };
}

export function resolveMajlisRules(
  state?: { majlisRules?: MajlisRulesConfig } | null,
): MajlisRulesConfig {
  return state?.majlisRules ? normalizeMajlisRules(state.majlisRules) : CLASSIC_MAJLIS_RULES;
}

export function getRulesetPresetId(rules: MajlisRulesConfig): RulesetPresetId | "custom" {
  if (!rules.kabootBonus && !rules.misdealOnAllPass && !rules.allowSun) return "classic";
  if (rules.kabootBonus && rules.misdealOnAllPass && rules.allowSun) return "majlis";
  return "custom";
}

export function isSunRound(state: { bidding: { trumpSuit: Suit | null; isSun?: boolean } }): boolean {
  return state.bidding.isSun === true && state.bidding.trumpSuit === null;
}

export function computeRoundScore(params: {
  bid: number;
  bidderTeam: Team;
  nextTricks: Record<Team, number>;
  rules: MajlisRulesConfig;
}): {
  madeContract: boolean;
  scoreChange: Record<Team, number>;
  kaboot: boolean;
  kabootBonus: number;
} {
  const { bid, bidderTeam, nextTricks, rules } = params;
  const opponentTeam: Team = bidderTeam === 0 ? 1 : 0;

  if (rules.kabootBonus) {
    if (nextTricks[bidderTeam] === 13) {
      const kabootBonus = bid === 13 ? 13 : 3;
      const scoreChange: Record<Team, number> = { 0: 0, 1: 0 };
      scoreChange[bidderTeam] = 13 + kabootBonus;
      scoreChange[opponentTeam] = 0;
      return { madeContract: true, scoreChange, kaboot: true, kabootBonus };
    }
    if (nextTricks[opponentTeam] === 13) {
      const scoreChange: Record<Team, number> = { 0: 0, 1: 0 };
      scoreChange[bidderTeam] = -bid;
      scoreChange[opponentTeam] = 16;
      return { madeContract: false, scoreChange, kaboot: true, kabootBonus: 3 };
    }
  }

  const madeContract = nextTricks[bidderTeam] >= bid;
  const scoreChange: Record<Team, number> = { 0: 0, 1: 0 };
  scoreChange[bidderTeam] = madeContract ? nextTricks[bidderTeam] : -bid;
  scoreChange[opponentTeam] = madeContract ? 0 : nextTricks[opponentTeam];
  return { madeContract, scoreChange, kaboot: false, kabootBonus: 0 };
}
