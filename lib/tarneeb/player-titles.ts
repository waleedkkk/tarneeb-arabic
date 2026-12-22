import type { CareerSummary } from "./career-stats";
import { isRewardUnlocked } from "./progression/rewards";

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

/** الألقاب المفتوحة حسب المسيرة ومستوى التقدّم. خالص وحتمي. */
export function getUnlockedTitles(career: CareerSummary, progressionLevel = 1): PlayerTitleState[] {
  const unlockedOf: Record<string, boolean> = {
    rookie: true,
    "risk-taker": career.bestBidMade >= 11,
    accountant: career.ownContractAttempts >= 10 && career.ownContractRate >= 60,
    sniper: career.opponentBreaks >= 5,
    legend: career.totalRounds >= 50,
    rising: isRewardUnlocked("title-rising", progressionLevel),
    "table-owner": isRewardUnlocked("title-table-owner", progressionLevel),
    master: isRewardUnlocked("title-master", progressionLevel),
    sheikh: isRewardUnlocked("title-sheikh", progressionLevel),
    "council-champion": false,
  };
  return PLAYER_TITLE_DEFS.map((def) => ({ ...def, unlocked: unlockedOf[def.key] ?? false }));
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
