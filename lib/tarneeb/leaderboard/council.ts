import { isAvatarFrameId, type AvatarFrameId } from "../progression/cosmetics";
import { levelFromXp } from "../progression/xp";
import type { AiPersonaId } from "../types";

export interface LeaderboardEntry {
  id: string;
  rank: number;
  displayName: string;
  avatarKey: string;
  avatarFrame: AvatarFrameId | null;
  totalXp: number;
  level: number;
  streak: number;
  subtitle?: string;
  isSelf?: boolean;
  isAi?: boolean;
}

export interface GlobalLeaderboardResponse {
  available: boolean;
  entries: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
  /** يُعاد فقط عندما توقف الإدارة لوحة المتصدرين مؤقتًا. */
  disabledReason?: string;
}

export interface CouncilRivalDef {
  personaId: AiPersonaId;
  displayName: string;
  subtitle: string;
  avatarKey: string;
  avatarFrame: AvatarFrameId | null;
  totalXp: number;
  streak: number;
}

/**
 * شخصيات المجلس السبع بترتيب تصاعدي لنقاط الخبرة،
 * ليتسلق اللاعب سلم المجلس خطوة بخطوة حتى لو كان دون إنترنت.
 */
export const COUNCIL_RIVALS: readonly CouncilRivalDef[] = [
  { personaId: "layaan", displayName: "ليان", subtitle: "الحارسة", avatarKey: "layaan", avatarFrame: null, totalXp: 220, streak: 3 },
  { personaId: "walid", displayName: "وليد", subtitle: "الشريك الوفي", avatarKey: "walid", avatarFrame: "bronze", totalXp: 680, streak: 5 },
  { personaId: "rania", displayName: "رانيا", subtitle: "المستدرِجة", avatarKey: "rania", avatarFrame: "silver", totalXp: 1500, streak: 7 },
  { personaId: "hassan", displayName: "حسن", subtitle: "المناور", avatarKey: "hassan", avatarFrame: "silver", totalXp: 2900, streak: 9 },
  { personaId: "jihad", displayName: "جهاد", subtitle: "المبادر", avatarKey: "jihad", avatarFrame: "gold", totalXp: 5200, streak: 12 },
  { personaId: "humam", displayName: "همام", subtitle: "الجريء", avatarKey: "humam", avatarFrame: "gold", totalXp: 9800, streak: 16 },
  { personaId: "abdulsalam", displayName: "عبد السلام", subtitle: "قارئ الطاولة", avatarKey: "abdulsalam", avatarFrame: "diamond", totalXp: 18500, streak: 24 },
] as const;

export interface LocalPlayerLeaderboardInput {
  displayName: string;
  avatarKey: string;
  avatarFrame: AvatarFrameId | null;
  totalXp: number;
  streak: number;
  subtitle?: string;
}

export interface CouncilLeaderboardResult {
  entries: LeaderboardEntry[];
  selfEntry: LeaderboardEntry;
  nextRival: LeaderboardEntry | null;
  xpToNextRival: number;
}

/**
 * يبني ترتيب المجلس المحلي (اللاعب + شخصيات المجلس السبع) مرتبًا تنازليًا حسب XP.
 * عند التساوي في النقاط يتقدّم اللاعب البشري.
 */
export function buildCouncilLeaderboard(player: LocalPlayerLeaderboardInput): CouncilLeaderboardResult {
  const safeXp = Number.isFinite(player.totalXp) && player.totalXp > 0 ? Math.floor(player.totalXp) : 0;
  const safeStreak = Number.isFinite(player.streak) && player.streak > 0 ? Math.floor(player.streak) : 0;
  const trimmedName = player.displayName.trim();

  const raw: Array<Omit<LeaderboardEntry, "rank">> = [
    ...COUNCIL_RIVALS.map((rival) => ({
      id: `ai:${rival.personaId}`,
      displayName: rival.displayName,
      avatarKey: rival.avatarKey,
      avatarFrame: rival.avatarFrame,
      totalXp: rival.totalXp,
      level: levelFromXp(rival.totalXp).level,
      streak: rival.streak,
      subtitle: rival.subtitle,
      isSelf: false,
      isAi: true,
    })),
    {
      id: "self",
      displayName: trimmedName.length > 0 ? trimmedName : "أنت",
      avatarKey: player.avatarKey || "male",
      avatarFrame: player.avatarFrame,
      totalXp: safeXp,
      level: levelFromXp(safeXp).level,
      streak: safeStreak,
      subtitle: player.subtitle ?? "لاعب المجلس",
      isSelf: true,
      isAi: false,
    },
  ];

  raw.sort((left, right) => {
    if (right.totalXp !== left.totalXp) return right.totalXp - left.totalXp;
    if (left.isSelf && !right.isSelf) return -1;
    if (!left.isSelf && right.isSelf) return 1;
    return left.id.localeCompare(right.id);
  });

  const entries: LeaderboardEntry[] = raw.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));

  const selfIndex = entries.findIndex((entry) => entry.isSelf);
  const selfEntry = entries[selfIndex];
  const nextRival = selfIndex > 0 ? entries[selfIndex - 1] : null;
  const xpToNextRival = nextRival ? Math.max(0, nextRival.totalXp - selfEntry.totalXp) : 0;

  return { entries, selfEntry, nextRival, xpToNextRival };
}

/**
 * يستخرج الحقول العامة الآمنة فقط (إطار الصورة + سلسلة الأيام) من نص JSON التقدّم على السيرفر.
 * لا يُرجع أي حقول خام أو حساسة أبدًا.
 */
export function extractPublicProgressMeta(rawData: string): {
  avatarFrame: AvatarFrameId | null;
  streak: number;
} {
  try {
    const parsed: unknown = JSON.parse(rawData);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { avatarFrame: null, streak: 0 };
    }
    const record = parsed as Record<string, unknown>;
    const avatarFrame = isAvatarFrameId(record.avatarFrame) ? record.avatarFrame : null;
    const streak = typeof record.streak === "number" && Number.isFinite(record.streak) && record.streak > 0
      ? Math.floor(record.streak)
      : 0;
    return { avatarFrame, streak };
  } catch {
    return { avatarFrame: null, streak: 0 };
  }
}

export function sanitizePublicDisplayName(profileName?: string | null, userName?: string | null): string {
  const candidate = (profileName ?? userName ?? "").trim();
  if (candidate.length === 0) return "لاعب طرنيب";
  // حماية ضد ظهور بريد إلكتروني عن طريق الخطأ كاسم عرض عام
  if (candidate.includes("@")) {
    const localPart = candidate.split("@")[0]?.trim() ?? "";
    return localPart.length > 0 ? localPart.slice(0, 24) : "لاعب طرنيب";
  }
  return candidate.slice(0, 30);
}
