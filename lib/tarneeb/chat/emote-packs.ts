/**
 * حزم الردود السريعة المفتوحة بالمستوى (XP-Unlocked Emote Packs).
 * 4 حزم × 6 ردود فلسطينية أصيلة = 24 ردًا سريعًا متوافقًا مع بروتوكول الغرف.
 */
import type { EmotePacksAdminConfig } from "../../../shared/game-admin-config";
import type { RoomChatEmoji } from "../room-chat";

export type EmotePackId = "council" | "cafe" | "challenge" | "royal";

export interface EmoteChipDef {
  /** النص المختصر على الزر. */
  label: string;
  /** الجملة الكاملة المعروضة في الفقاعة ودرج الحوار. */
  text: string;
  emoji: RoomChatEmoji;
}

export interface EmotePackDef {
  id: EmotePackId;
  title: string;
  icon: string;
  unlockLevel: number;
  chips: readonly EmoteChipDef[];
}

export const EMOTE_PACKS: readonly EmotePackDef[] = [
  {
    id: "council",
    title: "المجلس",
    icon: "🏛️",
    unlockLevel: 1,
    chips: [
      { label: "كفو", text: "كفو والله!", emoji: "👏" },
      { label: "ملعوبة", text: "ملعوبة بذكاء!", emoji: "🎯" },
      { label: "شد حيلك", text: "شد حيلك يا شريك!", emoji: "🔥" },
      { label: "قوية", text: "ههههه قوية!", emoji: "😂" },
      { label: "يا ساتر", text: "يا ساتر!", emoji: "😳" },
      { label: "معوضة", text: "معوضة بالجايات!", emoji: "😅" },
    ],
  },
  {
    id: "cafe",
    title: "المقهى",
    icon: "☕",
    unlockLevel: 3,
    chips: [
      { label: "القهوة علينا", text: "القهوة علينا اليوم!", emoji: "☕" },
      { label: "على راسي", text: "على راسي يا غالي!", emoji: "🤝" },
      { label: "روّق", text: "روّق وخذ نفس!", emoji: "😌" },
      { label: "يسعد قلبك", text: "يسعد قلبك عهاللعب!", emoji: "👏" },
      { label: "يسعد جوك", text: "يسعد جوك يا زلمة!", emoji: "😂" },
      { label: "قعدة حلوة", text: "قعدة ولا أحلى!", emoji: "🌟" },
    ],
  },
  {
    id: "challenge",
    title: "التحدي",
    icon: "⚔️",
    unlockLevel: 6,
    chips: [
      { label: "قدّها", text: "قدّها وقدود!", emoji: "💪" },
      { label: "استنى", text: "استنى الدور الجاي!", emoji: "😏" },
      { label: "ولّعت", text: "الطاولة ولّعت!", emoji: "🔥" },
      { label: "انصادت", text: "انصادت بالضبط!", emoji: "🎯" },
      { label: "ما بتعدّي", text: "هاي ما بتعدّي!", emoji: "😤" },
      { label: "عالسريع", text: "يلا عالسريع!", emoji: "⚡" },
    ],
  },
  {
    id: "royal",
    title: "الملكي",
    icon: "👑",
    unlockLevel: 10,
    chips: [
      { label: "هيبة", text: "هيبة المجلس إلنا!", emoji: "👑" },
      { label: "للبطولة", text: "لعب أبطال والله!", emoji: "🏆" },
      { label: "فخامة", text: "لطشة من ذهب!", emoji: "✨" },
      { label: "حسمناها", text: "حسمناها بشطارة!", emoji: "🔥" },
      { label: "تحية", text: "تحية لأهل المجلس!", emoji: "👏" },
      { label: "نادرة", text: "ورقة نادرة والله!", emoji: "💎" },
    ],
  },
] as const;

export function getEffectiveEmotePacks(
  overrides?: EmotePacksAdminConfig["overrides"],
): EmotePackDef[] {
  const result: EmotePackDef[] = [];
  for (const pack of EMOTE_PACKS) {
    const ov = overrides?.[pack.id];
    if (pack.id !== "council" && ov?.disabled) continue;
    if (!ov) {
      result.push(pack);
      continue;
    }
    const title = typeof ov.title === "string" && ov.title.trim().length > 0 ? ov.title.trim() : pack.title;
    const unlockLevel =
      typeof ov.unlockLevel === "number" && Number.isInteger(ov.unlockLevel) && ov.unlockLevel >= 1
        ? ov.unlockLevel
        : pack.unlockLevel;
    const chips =
      Array.isArray(ov.customChips) && ov.customChips.length > 0
        ? ov.customChips.map((chip) => ({
            label: chip.label,
            text: chip.text,
            emoji: chip.emoji as RoomChatEmoji,
          }))
        : pack.chips;
    result.push({ ...pack, title, unlockLevel, chips });
  }
  return result.length > 0 ? result : [...EMOTE_PACKS];
}

export function getEmotePack(
  packId: EmotePackId,
  overrides?: EmotePacksAdminConfig["overrides"],
): EmotePackDef {
  const packs = overrides ? getEffectiveEmotePacks(overrides) : EMOTE_PACKS;
  return packs.find((pack) => pack.id === packId) ?? packs[0];
}

export function isEmotePackUnlocked(
  packId: EmotePackId,
  level: number,
  overrides?: EmotePacksAdminConfig["overrides"],
): boolean {
  const safeLevel = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
  const packs = overrides ? getEffectiveEmotePacks(overrides) : EMOTE_PACKS;
  const pack = packs.find((item) => item.id === packId);
  if (!pack) return false;
  return safeLevel >= pack.unlockLevel;
}

export function unlockedEmotePacks(
  level: number,
  overrides?: EmotePacksAdminConfig["overrides"],
): EmotePackDef[] {
  const packs = overrides ? getEffectiveEmotePacks(overrides) : EMOTE_PACKS;
  return packs.filter((pack) => isEmotePackUnlocked(pack.id, level, overrides));
}
