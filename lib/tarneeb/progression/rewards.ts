export type RewardKind = "title" | "avatarFrame" | "cardBack" | "themePack";

export interface RewardDef {
  level: number;
  kind: RewardKind;
  id: string;
  label: string;
}

export const REWARDS: RewardDef[] = [
  { level: 2, kind: "title", id: "title-rising", label: "لقب «اللاعب الصاعد»" },
  { level: 3, kind: "avatarFrame", id: "frame-bronze", label: "إطار صورة برونزي" },
  { level: 5, kind: "cardBack", id: "back-arabesque", label: "ظهر ورق (نقشة عربية)" },
  { level: 7, kind: "title", id: "title-table-owner", label: "لقب «صاحب الطاولة»" },
  { level: 8, kind: "avatarFrame", id: "frame-silver", label: "إطار صورة فضي" },
  { level: 10, kind: "themePack", id: "theme-desert", label: "ثيم «صحراء»" },
  { level: 12, kind: "cardBack", id: "back-second", label: "ظهر ورق (سدو)" },
  { level: 15, kind: "avatarFrame", id: "frame-gold", label: "إطار صورة ذهبي" },
  { level: 15, kind: "title", id: "title-master", label: "لقب «المعلّم»" },
  { level: 20, kind: "themePack", id: "theme-second", label: "ثيم «الأندلس»" },
  { level: 25, kind: "cardBack", id: "back-third", label: "ظهر ورق (القصر)" },
  { level: 30, kind: "avatarFrame", id: "frame-diamond", label: "إطار صورة ماسي" },
  { level: 30, kind: "title", id: "title-sheikh", label: "لقب «شيخ الطرنيب»" },
];

const REWARD_MAP = new Map<string, RewardDef>(REWARDS.map((r) => [r.id, r]));

export function rewardsUnlockedBetween(fromLevel: number, toLevel: number): RewardDef[] {
  if (toLevel <= fromLevel) return [];
  return REWARDS.filter((r) => r.level > fromLevel && r.level <= toLevel);
}

export function isRewardUnlocked(id: string, level: number): boolean {
  const def = REWARD_MAP.get(id);
  if (!def) return false;
  return level >= def.level;
}
