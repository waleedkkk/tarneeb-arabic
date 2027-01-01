/**
 * أنواع وثوابت نظام الأصدقاء والزملاء (Wave 2.5) — بدون zod حتى لا تتسرب إلى حزمة الإقلاع.
 */

export const MAX_FRIENDS = 100;
export const MAX_RECENT_PLAYMATES = 20;
export const RECENT_PLAYMATES_KEY = "tarneeb.recentPlaymates.v1";

export type FriendRelation = "none" | "friend" | "incoming" | "outgoing" | "blocked";

export interface FriendEntry {
  userId: number;
  displayName: string;
  username: string | null;
  avatarKey: string;
  titleLabel: string | null;
  level: number;
  isOnline: boolean;
  sinceAt: number;
}

export interface FriendRequestEntry {
  userId: number;
  displayName: string;
  username: string | null;
  avatarKey: string;
  titleLabel: string | null;
  level: number;
  isOnline: boolean;
  createdAt: number;
}

export interface FriendSearchResult {
  userId: number;
  displayName: string;
  username: string | null;
  avatarKey: string;
  titleLabel: string | null;
  level: number;
  isOnline: boolean;
  relation: FriendRelation;
}

export interface FriendsSnapshot {
  friends: FriendEntry[];
  incoming: FriendRequestEntry[];
  outgoing: FriendRequestEntry[];
}

export interface RecentPlaymate {
  playerKey: string;
  userId: number | null;
  name: string;
  avatarKey: string;
  level?: number;
  title?: string;
  matchesTogether: number;
  lastPlayedAt: number;
}

/** يرتّب معرّفي اللاعبين تصاعديًا لضمان صف علاقة وحيد لكل زوج. */
export function canonicalFriendPair(a: number, b: number): [number, number] {
  return a < b ? [a, b] : [b, a];
}

/**
 * يستخرج معرّف الحساب الرقمي من معرّف لاعب الردهة (`u_<id>`) فقط.
 * الضيوف وغير المسجّلين يعيدون null دون كشف أي تفاصيل داخلية.
 */
export function parseRegisteredUserIdFromLobbyPlayerId(
  playerId: string | null | undefined,
): number | null {
  if (typeof playerId !== "string") return null;
  const match = /^u_(\d+)$/.exec(playerId);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}
