/**
 * ربط مكافآت التقدّم (rewards.ts — المصدر الوحيد للمستويات) بالعناصر الشكلية
 * الفعلية: ظهور الورق، حزم الثيم، إطارات الصورة. دوال خالصة وحتمية.
 */
import type { RewardUnlockOverrides } from "../../../shared/game-admin-config";
import { APP_COLORS } from "../theme-tokens";
import { THEME_PACKS, type CardBackKey, type ThemePackId } from "../themes";
import { titleKeyFromRewardId } from "../player-titles";
import { getEffectiveReward, isRewardUnlocked, type RewardKind } from "./rewards";

export const AVATAR_FRAME_IDS = ["bronze", "silver", "gold", "diamond"] as const;
export type AvatarFrameId = (typeof AVATAR_FRAME_IDS)[number];

export interface AvatarFrameDef {
  id: AvatarFrameId;
  label: string;
  rewardId: string;
  color: string;
  glow: string;
}

export const AVATAR_FRAMES: Record<AvatarFrameId, AvatarFrameDef> = {
  bronze: { id: "bronze", label: "برونزي", rewardId: "frame-bronze", color: "#B87333", glow: "rgba(184,115,51,0.22)" },
  silver: { id: "silver", label: "فضي", rewardId: "frame-silver", color: "#C9D1D9", glow: "rgba(201,209,217,0.22)" },
  gold: { id: "gold", label: "ذهبي", rewardId: "frame-gold", color: APP_COLORS.gold, glow: "rgba(227,179,65,0.24)" },
  diamond: { id: "diamond", label: "ماسي", rewardId: "frame-diamond", color: "#9FE3F5", glow: "rgba(159,227,245,0.28)" },
};

/** ظهور الورق المقفلة خلف مكافأة؛ بقية المفاتيح مجانية. */
export const COSMETIC_CARD_BACK_REWARDS: Partial<Record<CardBackKey, string>> = {
  arabesque: "back-arabesque",
  sadu: "back-second",
  palace: "back-third",
};

export const CARD_BACK_LABELS: Record<CardBackKey, string> = {
  royal: "ملكي",
  navy: "كحلي",
  emerald: "زمرّدي",
  walnut: "جوزي",
  majesty: "فخامة",
  arabesque: "نقشة عربية",
  sadu: "سدو",
  palace: "القصر",
  ishraqa: "بلاط إشراقة",
};

function rewardLevel(rewardId: string | undefined, overrides?: RewardUnlockOverrides): number {
  if (!rewardId) return 1;
  const def = getEffectiveReward(rewardId, overrides);
  if (!def || def.disabled) return Number.POSITIVE_INFINITY;
  return def.level;
}

export function isAvatarFrameId(value: unknown): value is AvatarFrameId {
  return typeof value === "string" && (AVATAR_FRAME_IDS as readonly string[]).includes(value);
}

/** مستوى فتح العنصر (1 = مجاني). مفاتيح مجهولة أو معطّلة → ما لا نهاية. */
export function cosmeticUnlockLevel(
  kind: "cardBack" | "themePack" | "avatarFrame",
  key: string,
  overrides?: RewardUnlockOverrides,
): number {
  if (kind === "cardBack") return rewardLevel(COSMETIC_CARD_BACK_REWARDS[key as CardBackKey], overrides);
  if (kind === "themePack") {
    if (!Object.hasOwn(THEME_PACKS, key)) return Number.POSITIVE_INFINITY;
    return rewardLevel(THEME_PACKS[key as ThemePackId].rewardId, overrides);
  }
  return isAvatarFrameId(key) ? rewardLevel(AVATAR_FRAMES[key].rewardId, overrides) : Number.POSITIVE_INFINITY;
}

export function isCardBackUnlocked(
  key: CardBackKey,
  level: number,
  overrides?: RewardUnlockOverrides,
  grantedRewardIds?: readonly string[],
): boolean {
  const rewardId = COSMETIC_CARD_BACK_REWARDS[key];
  return rewardId ? isRewardUnlocked(rewardId, level, overrides, grantedRewardIds) : true;
}

export function isThemePackUnlocked(
  id: string,
  level: number,
  overrides?: RewardUnlockOverrides,
  grantedRewardIds?: readonly string[],
): boolean {
  if (!Object.hasOwn(THEME_PACKS, id)) return false;
  const rewardId = THEME_PACKS[id as ThemePackId].rewardId;
  return rewardId ? isRewardUnlocked(rewardId, level, overrides, grantedRewardIds) : true;
}

export function isAvatarFrameUnlocked(
  id: AvatarFrameId,
  level: number,
  overrides?: RewardUnlockOverrides,
  grantedRewardIds?: readonly string[],
): boolean {
  return isRewardUnlocked(AVATAR_FRAMES[id].rewardId, level, overrides, grantedRewardIds);
}

export interface CosmeticSelection {
  themePack: ThemePackId;
  cardBackOverride: CardBackKey | null;
  avatarFrame: AvatarFrameId | null;
}

/** الحقول الواجب إرجاعها للافتراضي لأنها غير مفتوحة بعد عند هذا المستوى. */
export function lockedCosmeticsPatch(
  selection: CosmeticSelection,
  level: number,
  overrides?: RewardUnlockOverrides,
  grantedRewardIds?: readonly string[],
): Partial<CosmeticSelection> {
  const patch: Partial<CosmeticSelection> = {};
  if (!isThemePackUnlocked(selection.themePack, level, overrides, grantedRewardIds)) patch.themePack = "classic";
  if (selection.cardBackOverride && !isCardBackUnlocked(selection.cardBackOverride, level, overrides, grantedRewardIds)) patch.cardBackOverride = null;
  if (selection.avatarFrame && !isAvatarFrameUnlocked(selection.avatarFrame, level, overrides, grantedRewardIds)) patch.avatarFrame = null;
  return patch;
}

export type RewardEquipAction =
  | { kind: "avatarFrame"; frameId: AvatarFrameId }
  | { kind: "cardBack"; cardBack: CardBackKey }
  | { kind: "themePack"; themePack: ThemePackId }
  | { kind: "title"; titleKey: string };

/** يحوّل مكافأة تقدّم إلى إجراء تجهيز مباشر قابل للتطبيق من إشعار الترقية. */
export function resolveRewardEquipAction(reward: { id: string; kind: RewardKind }): RewardEquipAction | null {
  if (reward.kind === "avatarFrame") {
    const frameId = AVATAR_FRAME_IDS.find((id) => AVATAR_FRAMES[id].rewardId === reward.id);
    return frameId ? { kind: "avatarFrame", frameId } : null;
  }
  if (reward.kind === "cardBack") {
    const entry = Object.entries(COSMETIC_CARD_BACK_REWARDS).find(([, rid]) => rid === reward.id);
    return entry ? { kind: "cardBack", cardBack: entry[0] as CardBackKey } : null;
  }
  if (reward.kind === "themePack") {
    const pack = Object.values(THEME_PACKS).find((item) => item.rewardId === reward.id);
    return pack ? { kind: "themePack", themePack: pack.id } : null;
  }
  if (reward.kind === "title") {
    const titleKey = titleKeyFromRewardId(reward.id);
    return titleKey ? { kind: "title", titleKey } : null;
  }
  return null;
}
