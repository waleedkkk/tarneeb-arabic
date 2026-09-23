import type { CareerSummary } from "./career-stats";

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
];

/** الألقاب المفتوحة حسب المسيرة. خالص وحتمي. */
export function getUnlockedTitles(career: CareerSummary): PlayerTitleState[] {
  const unlockedOf: Record<string, boolean> = {
    rookie: true,
    "risk-taker": career.bestBidMade >= 11,
    accountant: career.ownContractAttempts >= 10 && career.ownContractRate >= 60,
    sniper: career.opponentBreaks >= 5,
    legend: career.totalRounds >= 50,
  };
  return PLAYER_TITLE_DEFS.map((def) => ({ ...def, unlocked: unlockedOf[def.key] ?? false }));
}

/** اللقب المعروض: المختار إن كان مفتوحًا، وإلا أول لقب مفتوح. */
export function resolveDisplayTitle(titles: PlayerTitleState[], selectedKey?: string | null): PlayerTitleState {
  const selected = selectedKey ? titles.find((t) => t.key === selectedKey && t.unlocked) : undefined;
  return selected ?? titles.find((t) => t.unlocked) ?? titles[0];
}
