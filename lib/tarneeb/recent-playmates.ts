import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  MAX_RECENT_PLAYMATES,
  RECENT_PLAYMATES_KEY,
  type RecentPlaymate,
} from "../../shared/friends-runtime";
import type { OnlineRoomMember } from "./network-protocol";
import type { Seat } from "./types";

/**
 * دمج زملاء اللعب الأخيرين محليًا (بدون أي إشارة لهوية داخلية أو بوتات).
 */
export function mergeRecentPlaymates(
  existing: readonly RecentPlaymate[],
  incoming: readonly Omit<RecentPlaymate, "matchesTogether">[],
  nowMs: number = Date.now(),
): RecentPlaymate[] {
  const byKey = new Map<string, RecentPlaymate>();
  for (const item of existing) {
    if (!item || typeof item.playerKey !== "string" || !item.name) continue;
    byKey.set(item.playerKey, { ...item });
  }
  for (const item of incoming) {
    const cleanName = item.name.trim().slice(0, 30);
    if (!cleanName || !item.playerKey) continue;
    const prev = byKey.get(item.playerKey);
    const playedAt = Number.isFinite(item.lastPlayedAt) && item.lastPlayedAt > 0 ? item.lastPlayedAt : nowMs;
    if (prev) {
      byKey.set(item.playerKey, {
        ...prev,
        name: cleanName,
        avatarKey: item.avatarKey || prev.avatarKey,
        ...(item.userId !== null ? { userId: item.userId } : {}),
        ...(typeof item.level === "number" ? { level: item.level } : {}),
        ...(item.title ? { title: item.title } : {}),
        matchesTogether: prev.matchesTogether + 1,
        lastPlayedAt: Math.max(prev.lastPlayedAt, playedAt),
      });
    } else {
      byKey.set(item.playerKey, {
        playerKey: item.playerKey,
        userId: item.userId ?? null,
        name: cleanName,
        avatarKey: item.avatarKey || "guest_default",
        ...(typeof item.level === "number" ? { level: item.level } : {}),
        ...(item.title ? { title: item.title } : {}),
        matchesTogether: 1,
        lastPlayedAt: playedAt,
      });
    }
  }
  return [...byKey.values()]
    .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, MAX_RECENT_PLAYMATES);
}

export async function loadRecentPlaymates(): Promise<RecentPlaymate[]> {
  try {
    const raw = await AsyncStorage.getItem(RECENT_PLAYMATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is RecentPlaymate =>
          Boolean(entry) &&
          typeof entry.playerKey === "string" &&
          typeof entry.name === "string" &&
          typeof entry.avatarKey === "string" &&
          typeof entry.matchesTogether === "number" &&
          typeof entry.lastPlayedAt === "number",
      )
      .slice(0, MAX_RECENT_PLAYMATES);
  } catch {
    return [];
  }
}

export async function recordRecentPlaymatesFromRoom(
  members: readonly OnlineRoomMember[],
  mySeat: Seat | null,
  nowMs: number = Date.now(),
): Promise<RecentPlaymate[]> {
  const incoming: Omit<RecentPlaymate, "matchesTogether">[] = [];
  for (const member of members) {
    if (member.seatState !== "occupied") continue;
    if (mySeat !== null && member.seat === mySeat) continue;
    const cleanName = member.name.trim().slice(0, 30);
    if (!cleanName) continue;
    incoming.push({
      playerKey: `name:${cleanName}`,
      userId: null,
      name: cleanName,
      avatarKey: member.avatarKey || "guest_default",
      ...(typeof member.level === "number" ? { level: member.level } : {}),
      ...(member.title ? { title: member.title } : {}),
      lastPlayedAt: nowMs,
    });
  }
  if (incoming.length === 0) return loadRecentPlaymates();
  const existing = await loadRecentPlaymates();
  const merged = mergeRecentPlaymates(existing, incoming, nowMs);
  try {
    await AsyncStorage.setItem(RECENT_PLAYMATES_KEY, JSON.stringify(merged));
  } catch {
    // تجاهل فشل التخزين المحلي بصمت.
  }
  return merged;
}
