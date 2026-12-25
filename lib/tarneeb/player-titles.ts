import type { RewardUnlockOverrides } from "../../shared/game-admin-config";
import type { CareerSummary } from "./career-stats";
import { getEffectiveReward, isRewardGranted, isRewardUnlocked } from "./progression/rewards";

export interface PlayerTitleDef {
  key: string;
  label: string;
  description: string;
}

export interface PlayerTitleState extends PlayerTitleDef {
  unlocked: boolean;
}

export const PLAYER_TITLE_DEFS: PlayerTitleDef[] = [
  { key: "rookie", label: "المبتدئ", description: "بداية المشوار" },
  { key: "risk-taker", label: "المجازف", description: "حقق طلب 11 أو أعلى" },
  { key: "accountant", label: "المحاسب", description: "نسبة نجاح عقود 60%+ (10 طلبات على الأقل)" },
  { key: "sniper", label: "قناص الطرنيب", description: "اكسر طلب الخصم 5 مرات" },
  { key: "legend", label: "الأسطورة", description: "العب 50 جولة كاملة" },
  { key: "rising", label: "اللاعب الصاعد", description: "بلغ المستوى 2" },
  { key: "table-owner", label: "صاحب الطاولة", description: "بلغ المستوى 7" },
  { key: "master", label: "المعلّم", description: "بلغ المستوى 15" },
  { key: "sheikh", label: "شيخ الطرنيب", description: "بلغ المستوى 30" },
  { key: "council-champion", label: "بطل المجلس", description: "أتمّ مراحل رحلة المجلس العشر" },
];

const TITLE_REWARD_MAP: Record<string, string> = {
  rising: "title-rising",
  "table-owner": "title-table-owner",
  master: "title-master",
  sheikh: "title-sheikh",
};

/** الألقاب المفتوحة حسب المسيرة ومستوى التقدّم. خالص وحتمي. */
export function getUnlockedTitles(
  career: CareerSummary,
  progressionLevel = 1,
  rewardOverrides?: RewardUnlockOverrides,
  grantedRewardIds?: readonly string[],
): PlayerTitleState[] {
  const unlockedOf: Record<string, boolean> = {
    rookie: true,
    "risk-taker": career.bestBidMade >= 11,
    accountant: career.ownContractAttempts >= 10 && career.ownContractRate >= 60,
    sniper: career.opponentBreaks >= 5,
    legend: career.totalRounds >= 50,
    rising: isRewardUnlocked("title-rising", progressionLevel, rewardOverrides, grantedRewardIds),
    "table-owner": isRewardUnlocked("title-table-owner", progressionLevel, rewardOverrides, grantedRewardIds),
    master: isRewardUnlocked("title-master", progressionLevel, rewardOverrides, grantedRewardIds),
    sheikh: isRewardUnlocked("title-sheikh", progressionLevel, rewardOverrides, grantedRewardIds),
    "council-champion": isRewardGranted("campaign-champion", grantedRewardIds),
  };
  return PLAYER_TITLE_DEFS.map((def) => {
    const rewardId = TITLE_REWARD_MAP[def.key];
    let description = def.description;
    if (rewardId && isRewardGranted(rewardId, grantedRewardIds)) {
      description = "ممنوح من الإدارة";
    } else if (def.key === "council-champion" && isRewardGranted("campaign-champion", grantedRewardIds)) {
      description = "ممنوح من الإدارة";
    } else if (rewardId && rewardOverrides) {
      const effective = getEffectiveReward(rewardId, rewardOverrides);
      if (effective) {
        description = effective.disabled
          ? "موقوف مؤقتًا من الإدارة"
          : effective.freeForAll
            ? "متاح للجميع"
            : `بلغ المستوى ${effective.level}`;
      }
    }
    return { ...def, description, unlocked: unlockedOf[def.key] ?? false };
  });
}

/** يطبّق تجاوزات مستوى/حالة الألقاب الإدارية والمنح المباشرة على قائمة ألقاب محسوبة مسبقًا. */
export function applyTitleRewardOverrides(
  titles: PlayerTitleState[],
  progressionLevel: number,
  rewardOverrides?: RewardUnlockOverrides,
  grantedRewardIds?: readonly string[],
): PlayerTitleState[] {
  const hasOverrides = !!rewardOverrides && Object.keys(rewardOverrides).length > 0;
  const hasGrants = !!grantedRewardIds && grantedRewardIds.length > 0;
  if (!hasOverrides && !hasGrants) return titles;
  return titles.map((title) => {
    if (title.key === "council-champion") {
      if (isRewardGranted("campaign-champion", grantedRewardIds)) {
        return { ...title, unlocked: true, description: title.unlocked ? title.description : "ممنوح من الإدارة" };
      }
      return title;
    }
    const rewardId = TITLE_REWARD_MAP[title.key];
    if (!rewardId) return title;
    if (isRewardGranted(rewardId, grantedRewardIds)) {
      return { ...title, unlocked: true, description: "ممنوح من الإدارة" };
    }
    if (!hasOverrides) return title;
    const effective = getEffectiveReward(rewardId, rewardOverrides);
    if (!effective) return title;
    const description = effective.disabled
      ? "موقوف مؤقتًا من الإدارة"
      : effective.freeForAll
        ? "متاح للجميع"
        : `بلغ المستوى ${effective.level}`;
    return {
      ...title,
      description,
      unlocked: isRewardUnlocked(rewardId, progressionLevel, rewardOverrides, grantedRewardIds),
    };
  });
}

/** يفعّل لقب «بطل المجلس» الحصري عند إتمام مراحل الحملة العشر. */
export function withCampaignTitle(titles: PlayerTitleState[], campaignCompleted: boolean): PlayerTitleState[] {
  if (!campaignCompleted) return titles;
  return titles.map((title) => (title.key === "council-champion" ? { ...title, unlocked: true } : title));
}

/** اللقب المعروض: المختار إن كان مفتوحًا، وإلا أول لقب مفتوح. */
export function resolveDisplayTitle(titles: PlayerTitleState[], selectedKey?: string | null): PlayerTitleState {
  const selected = selectedKey ? titles.find((t) => t.key === selectedKey && t.unlocked) : undefined;
  return selected ?? titles.find((t) => t.unlocked) ?? titles[0];
}
