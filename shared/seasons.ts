/**
 * منطق مواسم المجلس وتصنيف المهارة Elo-lite ومكافآت الصندوق التلقائية (Wave 2.3).
 * وحدة نقية بلا zod أو react-native حتى تُشارك بين السيرفر والعميل ولوحة الإدارة بأمان.
 */

export const DEFAULT_ELO_RATING = 1200;
export const MIN_ELO_RATING = 600;
export const MAX_ELO_RATING = 3000;
export const ELO_K_PROVISIONAL = 32;
export const ELO_K_STANDARD = 24;

export interface EloDeltaInput {
  playerRating: number;
  opponentAvgRating: number;
  won: boolean;
  matchesPlayed: number;
  marginBonus?: number;
}

export interface EloDeltaResult {
  nextRating: number;
  delta: number;
}

export interface EloTierInfo {
  id: "novice" | "regular" | "contender" | "master" | "elite";
  label: string;
  minRating: number;
  badge: string;
}

export interface SeasonRewardTier {
  maxRank: number;
  giftXp: number;
  title: string;
}

export interface SeasonLeaderboardEntry {
  id: string;
  rank: number;
  displayName: string;
  avatarKey: string;
  avatarFrame: string | null;
  totalXp: number;
  level: number;
  streak: number;
  subtitle?: string;
  isSelf?: boolean;
  isAi?: boolean;
  seasonXp: number;
  rating: number;
  onlineWins: number;
  onlineMatches: number;
  tierLabel: string;
  prestigeTier: number;
}

export interface HallOfFameChampion {
  rank: number;
  displayName: string;
  totalXp: number;
  rating?: number;
}

export interface HallOfFameSeason {
  id: number;
  name: string;
  startedAt: string;
  endedAt: string | null;
  champions: HallOfFameChampion[];
}

export interface CurrentSeasonLeaderboardResponse {
  available: boolean;
  season: { id: number; name: string; startedAt: string } | null;
  entries: SeasonLeaderboardEntry[];
  myEntry: SeasonLeaderboardEntry | null;
  hallOfFame: HallOfFameSeason[];
  disabledReason?: string;
}

export const SEASON_REWARD_TIERS: readonly SeasonRewardTier[] = [
  { maxRank: 1, giftXp: 500, title: "🏆 بطل الموسم!" },
  { maxRank: 3, giftXp: 300, title: "🥈 منصة التتويج الموسمية!" },
  { maxRank: 10, giftXp: 150, title: "⭐ من أفضل 10 في الموسم!" },
] as const;

export function clampEloRating(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_ELO_RATING;
  return Math.max(MIN_ELO_RATING, Math.min(MAX_ELO_RATING, Math.round(value)));
}

/**
 * يحسب تعديل تصنيف Elo-lite لمباراة أونلاين مكتملة:
 * - معامل K: 32 لأول 10 مباريات (تصنيف تمهيدي)، ثم 24.
 * - هامش النقاط (`marginBonus`) مقيّد بين ±2.
 * - الفائز يكسب +4 على الأقل (ما لم يصل السقف 3000) والخاسر لا يفقد أكثر من -36.
 */
export function computeEloDelta(input: EloDeltaInput): EloDeltaResult {
  const baseRating = clampEloRating(input.playerRating);
  const oppRating = clampEloRating(input.opponentAvgRating);
  const matchesPlayed = Number.isFinite(input.matchesPlayed) && input.matchesPlayed > 0
    ? Math.floor(input.matchesPlayed)
    : 0;
  const k = matchesPlayed < 10 ? ELO_K_PROVISIONAL : ELO_K_STANDARD;
  const expected = 1 / (1 + 10 ** ((oppRating - baseRating) / 400));
  const rawMargin = Number.isFinite(input.marginBonus ?? 0) ? Math.round(input.marginBonus ?? 0) : 0;
  const clampedMargin = Math.max(-2, Math.min(2, rawMargin));

  let rawDelta = Math.round(k * ((input.won ? 1 : 0) - expected)) + clampedMargin;
  if (input.won) {
    rawDelta = Math.max(4, rawDelta);
  } else {
    rawDelta = Math.max(-36, Math.min(-1, rawDelta));
  }

  const nextRating = clampEloRating(baseRating + rawDelta);
  return {
    nextRating,
    delta: nextRating - baseRating,
  };
}

export function eloTierFromRating(rating: number): EloTierInfo {
  const safe = clampEloRating(rating);
  if (safe >= 1750) {
    return { id: "elite", label: "نخبة الديوان", minRating: 1750, badge: "💎" };
  }
  if (safe >= 1500) {
    return { id: "master", label: "أستاذ الطرنيب", minRating: 1500, badge: "👑" };
  }
  if (safe >= 1300) {
    return { id: "contender", label: "منافس بارع", minRating: 1300, badge: "⚔️" };
  }
  if (safe >= 1150) {
    return { id: "regular", label: "لاعب المجلس", minRating: 1150, badge: "🃏" };
  }
  return { id: "novice", label: "مبتدئ المجلس", minRating: MIN_ELO_RATING, badge: "🌱" };
}

/**
 * يستخرج معرّف الحساب المسجّل من `playerId` القادم من WebSocket (`u_123`).
 * يعيد `null` للضيوف والمقاعد الافتراضية دون أي تمييز خارجي يكشف هوية البوت.
 */
export function parseAuthenticatedWsUserId(playerId: string): number | null {
  if (typeof playerId !== "string") return null;
  const match = /^u_(\d+)$/.exec(playerId);
  if (!match) return null;
  const parsed = Number(match[1]);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

export function resolveSeasonRewardForRank(rank: number): SeasonRewardTier | null {
  if (!Number.isFinite(rank) || rank < 1) return null;
  const safeRank = Math.floor(rank);
  for (const tier of SEASON_REWARD_TIERS) {
    if (safeRank <= tier.maxRank) return tier;
  }
  return null;
}

export function buildSeasonRewardInboxPayload(input: {
  seasonName: string;
  rank: number;
  rating: number;
  seasonXp: number;
}): { title: string; body: string; giftXp: number } | null {
  const tier = resolveSeasonRewardForRank(input.rank);
  if (!tier) return null;
  const cleanSeason = input.seasonName.trim().slice(0, 60) || "موسم المجلس";
  const safeRank = Math.floor(input.rank);
  const safeRating = clampEloRating(input.rating);
  const safeSeasonXp = Math.max(0, Math.floor(input.seasonXp));
  return {
    title: tier.title,
    body: `أنهيت «${cleanSeason}» في المركز #${safeRank} بتصنيف ${safeRating} ونقاط موسم ${safeSeasonXp} XP. استلم مكافأتك (+${tier.giftXp} XP)!`,
    giftXp: tier.giftXp,
  };
}
