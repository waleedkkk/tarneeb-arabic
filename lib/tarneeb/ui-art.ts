import type { ImageSourcePropType } from "react-native";
import { VICTORY_CREST_ASSET } from "./card-art";
import type { EmotePackId } from "./chat/emote-packs";
import type { AppThemeId } from "./types";

/**
 * يستدعي `require()` الثابت بأمان: في Metro/Expo/esbuild يعود معرّف الأصل،
 * وفي بيئة Node الخام (الاختبارات بلا محمّل صور) يعود null دون تعطل.
 */
function loadStaticAsset(loader: () => ImageSourcePropType): ImageSourcePropType | null {
  try {
    return loader();
  } catch {
    return null;
  }
}

export type AchievementBadgeId =
  | "first-round"
  | "bid-king"
  | "contract-breaker"
  | "kabwa"
  | "iron-defense"
  | "persistent"
  | "streak"
  | "partner-maker";

export function getAchievementBadgeAsset(badgeId: string, unlocked: boolean): ImageSourcePropType | null {
  if (!unlocked) {
    return loadStaticAsset(() => require("../../assets/images/badges/badge-locked.png"));
  }
  switch (badgeId as AchievementBadgeId) {
    case "first-round":
      return loadStaticAsset(() => require("../../assets/images/badges/achievement-first-round.png"));
    case "bid-king":
      return loadStaticAsset(() => require("../../assets/images/badges/achievement-bid-king.png"));
    case "contract-breaker":
      return loadStaticAsset(() => require("../../assets/images/badges/achievement-contract-breaker.png"));
    case "kabwa":
      return loadStaticAsset(() => require("../../assets/images/badges/achievement-kabwa.png"));
    case "iron-defense":
      return loadStaticAsset(() => require("../../assets/images/badges/achievement-iron-defense.png"));
    case "persistent":
      return loadStaticAsset(() => require("../../assets/images/badges/achievement-persistent.png"));
    case "streak":
      return loadStaticAsset(() => require("../../assets/images/badges/achievement-streak.png"));
    case "partner-maker":
      return loadStaticAsset(() => require("../../assets/images/badges/achievement-partner-maker.png"));
    default:
      return null;
  }
}

export type RoundOutcomeArtKey =
  | "match-victory"
  | "match-defeat"
  | "contract-made"
  | "contract-broken"
  | "opponent-made"
  | "opponent-broken";

export function resolveRoundOutcomeArtKey(params: {
  bidderTeam: 0 | 1;
  madeContract: boolean;
  matchWinner: string | null;
}): RoundOutcomeArtKey {
  const { bidderTeam, madeContract, matchWinner } = params;
  if (matchWinner !== null) {
    return matchWinner === "فريقك" ? "match-victory" : "match-defeat";
  }
  if (bidderTeam === 0) {
    return madeContract ? "contract-made" : "contract-broken";
  }
  return madeContract ? "opponent-made" : "opponent-broken";
}

export function getRoundOutcomeArtAsset(key: RoundOutcomeArtKey): ImageSourcePropType | null {
  switch (key) {
    case "match-victory":
      return VICTORY_CREST_ASSET;
    case "match-defeat":
      return loadStaticAsset(() => require("../../assets/images/badges/outcome-match-defeat.png"));
    case "contract-made":
      return loadStaticAsset(() => require("../../assets/images/badges/outcome-contract-made.png"));
    case "contract-broken":
      return loadStaticAsset(() => require("../../assets/images/badges/outcome-contract-broken.png"));
    case "opponent-made":
      return loadStaticAsset(() => require("../../assets/images/badges/outcome-opponent-made.png"));
    case "opponent-broken":
      return loadStaticAsset(() => require("../../assets/images/badges/outcome-opponent-broken.png"));
    default:
      return null;
  }
}

export function getRankMedalAsset(rank: number): ImageSourcePropType | null {
  switch (rank) {
    case 1:
      return loadStaticAsset(() => require("../../assets/images/badges/rank-1.png"));
    case 2:
      return loadStaticAsset(() => require("../../assets/images/badges/rank-2.png"));
    case 3:
      return loadStaticAsset(() => require("../../assets/images/badges/rank-3.png"));
    default:
      return null;
  }
}

export type HubIconKey = "campaign" | "puzzle" | "leaderboard" | "streak" | "crown" | "locked";

export function getHubIconAsset(key: HubIconKey): ImageSourcePropType | null {
  switch (key) {
    case "campaign":
      return loadStaticAsset(() => require("../../assets/images/badges/icon-campaign.png"));
    case "puzzle":
      return loadStaticAsset(() => require("../../assets/images/badges/icon-puzzle.png"));
    case "leaderboard":
      return loadStaticAsset(() => require("../../assets/images/badges/icon-leaderboard.png"));
    case "streak":
      return loadStaticAsset(() => require("../../assets/images/badges/icon-streak-flame.png"));
    case "crown":
      return loadStaticAsset(() => require("../../assets/images/badges/icon-royal-crown.png"));
    case "locked":
      return loadStaticAsset(() => require("../../assets/images/badges/badge-locked.png"));
    default:
      return null;
  }
}

export function getEmotePackArtAsset(packId: EmotePackId): ImageSourcePropType | null {
  switch (packId) {
    case "council":
      return loadStaticAsset(() => require("../../assets/images/badges/pack-council.png"));
    case "cafe":
      return loadStaticAsset(() => require("../../assets/images/badges/pack-cafe.png"));
    case "challenge":
      return loadStaticAsset(() => require("../../assets/images/badges/pack-challenge.png"));
    case "royal":
      return loadStaticAsset(() => require("../../assets/images/badges/pack-royal.png"));
    default:
      return null;
  }
}

const HOME_MAJLIS_BG_LOADERS: Record<AppThemeId, () => ImageSourcePropType | null> = {
  emerald: () => loadStaticAsset(() => require("../../assets/images/home-majlis-bg.jpg")),
  sapphire: () => loadStaticAsset(() => require("../../assets/images/home-majlis-bg-sapphire.jpg")),
  ishraqa: () => loadStaticAsset(() => require("../../assets/images/home-majlis-bg-ishraqa.jpg")),
};

const HOME_LOGO_LOADERS: Record<AppThemeId, () => ImageSourcePropType | null> = {
  emerald: () => loadStaticAsset(() => require("../../assets/images/tarneeb-home-logo.png")),
  sapphire: () => loadStaticAsset(() => require("../../assets/images/tarneeb-home-logo-sapphire.png")),
  ishraqa: () => loadStaticAsset(() => require("../../assets/images/tarneeb-home-logo-ishraqa.png")),
};

export function getHomeMajlisBgAsset(appTheme: AppThemeId = "emerald"): ImageSourcePropType | null {
  return (HOME_MAJLIS_BG_LOADERS[appTheme] ?? HOME_MAJLIS_BG_LOADERS.emerald)();
}

export function getHomeLogoAsset(appTheme: AppThemeId = "emerald"): ImageSourcePropType | null {
  return (HOME_LOGO_LOADERS[appTheme] ?? HOME_LOGO_LOADERS.emerald)();
}

export function getHomeLogoHaloAsset(): ImageSourcePropType | null {
  return loadStaticAsset(() => require("../../assets/images/home-logo-halo.png"));
}

export type ResultBackdropMood =
  | "match-victory"
  | "match-defeat"
  | "round-win"
  | "round-loss";

export function resolveResultBackdropMood(params: {
  isWin: boolean;
  isMatchEnd: boolean;
}): ResultBackdropMood {
  if (params.isMatchEnd) {
    return params.isWin ? "match-victory" : "match-defeat";
  }
  return params.isWin ? "round-win" : "round-loss";
}

export function getResultBackdropAsset(mood: ResultBackdropMood): ImageSourcePropType | null {
  switch (mood) {
    case "match-victory":
      return loadStaticAsset(() => require("../../assets/images/result/match-victory-bg.jpg"));
    case "match-defeat":
      return loadStaticAsset(() => require("../../assets/images/result/match-defeat-bg.jpg"));
    case "round-win":
      return loadStaticAsset(() => require("../../assets/images/result/round-win-bg.jpg"));
    case "round-loss":
      return loadStaticAsset(() => require("../../assets/images/result/round-loss-bg.jpg"));
    default:
      return null;
  }
}
