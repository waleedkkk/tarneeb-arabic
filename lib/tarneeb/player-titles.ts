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

const LEVEL_TITLE_TARGETS: Record<string, number> = {
  rising: 2,
  "table-owner": 7,
  master: 15,
  sheikh: 30,
};

/**
 * يحسب نسبة التقدّم (0–100) نحو فتح لقب معيّن، دون إعادة 100% للقب مقفل مثل «بطل المجلس».
 */
export function computeTitleProgress(
  key: string,
  career: CareerSummary,
  level: number,
  options?: {
    unlocked?: boolean;
    campaignCompletedStages?: number;
    totalCampaignStages?: number;
  },
): number {
  if (options?.unlocked) return 100;
  const levelTarget = LEVEL_TITLE_TARGETS[key];
  if (levelTarget) return Math.min(100, Math.max(0, Math.round((level / levelTarget) * 100)));
  if (key === "risk-taker") return Math.min(100, Math.max(0, Math.round((career.bestBidMade / 11) * 100)));
  if (key === "accountant") {
    return Math.min(
      100,
      Math.max(0, Math.round((career.ownContractRate / 60) * Math.min(1, career.ownContractAttempts / 10) * 100)),
    );
  }
  if (key === "sniper") return Math.min(100, Math.max(0, Math.round((career.opponentBreaks / 5) * 100)));
  if (key === "legend") return Math.min(100, Math.max(0, Math.round((career.totalRounds / 50) * 100)));
  if (key === "council-champion") {
    const total = options?.totalCampaignStages && options.totalCampaignStages > 0 ? options.totalCampaignStages : 10;
    const completed = Math.max(0, options?.campaignCompletedStages ?? 0);
    return Math.min(100, Math.round((completed / total) * 100));
  }
  return 0;
}

/** يعيد تسمية اللقب العربية المقابلة للمفتاح أو null عند عدم وجوده. */
export function resolveTitleLabelByKey(titleKey?: string | null): string | null {
  const key = titleKey?.trim();
  if (!key) return null;
  return PLAYER_TITLE_DEFS.find((t) => t.key === key)?.label ?? null;
}

/** يعيد مفتاح اللقب المقابل لمعرّف مكافأة التقدّم أو null. */
export function titleKeyFromRewardId(rewardId: string): string | null {
  for (const [key, mappedRewardId] of Object.entries(TITLE_REWARD_MAP)) {
    if (mappedRewardId === rewardId) return key;
  }
  return null;
}

