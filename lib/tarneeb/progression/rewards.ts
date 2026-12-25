import type { RewardUnlockOverrides } from "../../../shared/game-admin-config";

export type RewardKind = "title" | "avatarFrame" | "cardBack" | "themePack";

export interface RewardDef {
  level: number;
  kind: RewardKind;
  id: string;
  label: string;
}

export interface EffectiveRewardDef extends RewardDef {
  disabled?: boolean;
  freeForAll?: boolean;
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

export function getEffectiveRewards(overrides?: RewardUnlockOverrides): EffectiveRewardDef[] {
  return REWARDS.map((def) => {
    const ov = overrides?.[def.id as keyof RewardUnlockOverrides];
    if (!ov) return { ...def };
    return {
      ...def,
      level: ov.freeForAll ? 1 : ov.level,
      label: ov.label && ov.label.trim().length > 0 ? ov.label.trim() : def.label,
      disabled: ov.disabled === true,
      freeForAll: ov.freeForAll === true,
    };
  });
}

export function getEffectiveReward(id: string, overrides?: RewardUnlockOverrides): EffectiveRewardDef | undefined {
  const def = REWARD_MAP.get(id);
  if (!def) return undefined;
  const ov = overrides?.[id as keyof RewardUnlockOverrides];
  if (!ov) return { ...def };
  return {
    ...def,
    level: ov.freeForAll ? 1 : ov.level,
    label: ov.label && ov.label.trim().length > 0 ? ov.label.trim() : def.label,
    disabled: ov.disabled === true,
    freeForAll: ov.freeForAll === true,
  };
}

export function rewardsUnlockedBetween(
  fromLevel: number,
  toLevel: number,
  overrides?: RewardUnlockOverrides,
): RewardDef[] {
  if (toLevel <= fromLevel) return [];
  return getEffectiveRewards(overrides).filter(
    (r) => !r.disabled && r.level > fromLevel && r.level <= toLevel,
  );
}

export function isRewardGranted(
  id: string,
  grantedRewardIds?: readonly string[],
): boolean {
  if (!grantedRewardIds || grantedRewardIds.length === 0) return false;
  return grantedRewardIds.includes("vip-all") || grantedRewardIds.includes(id);
}

export function isRewardUnlocked(
  id: string,
  level: number,
  overrides?: RewardUnlockOverrides,
  grantedRewardIds?: readonly string[],
): boolean {
  if (isRewardGranted(id, grantedRewardIds)) return true;
  const def = getEffectiveReward(id, overrides);
  if (!def || def.disabled) return false;
  return level >= def.level;
}
