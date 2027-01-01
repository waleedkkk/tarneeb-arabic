import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import {
  playerProfiles,
  playerProgress,
  userFriendships,
  users,
} from "../drizzle/schema";
import { PLAYER_TITLE_DEFS } from "../lib/tarneeb/player-titles";
import { levelFromXp } from "../lib/tarneeb/progression/xp";
import {
  canonicalFriendPair,
  MAX_FRIENDS,
  type FriendEntry,
  type FriendRelation,
  type FriendRequestEntry,
  type FriendSearchResult,
  type FriendsSnapshot,
} from "../shared/friends-runtime";
import { getDb } from "./db";

interface PublicUserSummary {
  userId: number;
  displayName: string;
  username: string | null;
  avatarKey: string;
  titleLabel: string | null;
  level: number;
}

const EMPTY_SNAPSHOT: FriendsSnapshot = { friends: [], incoming: [], outgoing: [] };

export function escapeSqlLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function resolveTitleLabel(titleKey: string | null | undefined): string | null {
  if (!titleKey) return null;
  return PLAYER_TITLE_DEFS.find((def) => def.key === titleKey)?.label ?? null;
}

function safeDisplayName(
  profileName: string | null | undefined,
  userName: string | null | undefined,
  username: string | null | undefined,
): string {
  const clean = (profileName || userName || username || "لاعب").trim().slice(0, 30);
  return clean.length > 0 ? clean : "لاعب";
}

function toMs(value: Date | number | string | null | undefined): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

async function fetchPublicUsersByIds(
  ids: readonly number[],
): Promise<Map<number, PublicUserSummary>> {
  const map = new Map<number, PublicUserSummary>();
  if (ids.length === 0) return map;
  const db = await getDb();
  if (!db) return map;

  const uniqueIds = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
  if (uniqueIds.length === 0) return map;

  const rows = await db
    .select({
      userId: users.id,
      username: users.username,
      userName: users.name,
      profileName: playerProfiles.name,
      avatarKey: playerProfiles.avatarKey,
      titleKey: playerProfiles.titleKey,
      totalXp: playerProgress.totalXp,
    })
    .from(users)
    .leftJoin(playerProfiles, eq(users.id, playerProfiles.userId))
    .leftJoin(playerProgress, eq(users.id, playerProgress.userId))
    .where(and(inArray(users.id, uniqueIds), eq(users.status, "active")));

  for (const row of rows) {
    map.set(row.userId, {
      userId: row.userId,
      displayName: safeDisplayName(row.profileName, row.userName, row.username),
      username: row.username ?? null,
      avatarKey: row.avatarKey && row.avatarKey.length <= 60 ? row.avatarKey : "guest_default",
      titleLabel: resolveTitleLabel(row.titleKey),
      level: levelFromXp(Math.max(0, Number(row.totalXp) || 0)).level,
    });
  }
  return map;
}

async function countAcceptedFriends(userId: number): Promise<number> {
  const db = await getDb();
  if (!db) return 0;
  const rows = await db
    .select({ total: sql<number>`count(*)` })
    .from(userFriendships)
    .where(
      and(
        eq(userFriendships.status, "accepted"),
        or(eq(userFriendships.userLowId, userId), eq(userFriendships.userHighId, userId)),
      ),
    );
  return Number(rows[0]?.total ?? 0);
}

/**
 * يعيد قائمة الأصدقاء والطلبات الواردة والصادرة مع حالة الاتصال المباشر.
 * لا يُرجع أي بريد إلكتروني أو هاتف أو بيانات خاصة.
 */
export async function listFriendsSnapshot(
  userId: number,
  onlineUserIds?: ReadonlySet<number>,
): Promise<FriendsSnapshot> {
  const db = await getDb();
  if (!db) return EMPTY_SNAPSHOT;

  const rows = await db
    .select({
      userLowId: userFriendships.userLowId,
      userHighId: userFriendships.userHighId,
      requesterId: userFriendships.requesterId,
      status: userFriendships.status,
      createdAt: userFriendships.createdAt,
      updatedAt: userFriendships.updatedAt,
    })
    .from(userFriendships)
    .where(or(eq(userFriendships.userLowId, userId), eq(userFriendships.userHighId, userId)));

  if (rows.length === 0) return EMPTY_SNAPSHOT;

  const otherIds = rows.map((row) => (row.userLowId === userId ? row.userHighId : row.userLowId));
  const profiles = await fetchPublicUsersByIds(otherIds);

  const friends: FriendEntry[] = [];
  const incoming: FriendRequestEntry[] = [];
  const outgoing: FriendRequestEntry[] = [];

  for (const row of rows) {
    if (row.status === "blocked") continue;
    const otherId = row.userLowId === userId ? row.userHighId : row.userLowId;
    const profile = profiles.get(otherId);
    if (!profile) continue;
    const isOnline = Boolean(onlineUserIds?.has(otherId));

    if (row.status === "accepted") {
      friends.push({
        ...profile,
        isOnline,
        sinceAt: toMs(row.updatedAt),
      });
    } else if (row.status === "pending") {
      const reqEntry: FriendRequestEntry = {
        ...profile,
        isOnline,
        createdAt: toMs(row.createdAt),
      };
      if (row.requesterId === userId) {
        outgoing.push(reqEntry);
      } else {
        incoming.push(reqEntry);
      }
    }
  }

  friends.sort((a, b) => {
    if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, "ar");
  });
  incoming.sort((a, b) => b.createdAt - a.createdAt);
  outgoing.sort((a, b) => b.createdAt - a.createdAt);

  return { friends, incoming, outgoing };
}

/**
 * يبحث عن لاعبين نشطين بالاسم أو اسم المستخدم (مع تهرّب محارف LIKE).
 * خالٍ تمامًا من البريد الإلكتروني أو الهاتف أو أي PII.
 */
export async function searchPlayersForFriends(
  viewerId: number,
  rawQuery: string,
  onlineUserIds?: ReadonlySet<number>,
): Promise<FriendSearchResult[]> {
  const cleanQuery = rawQuery.trim().slice(0, 32);
  if (cleanQuery.length < 2) return [];
  const db = await getDb();
  if (!db) return [];

  const pattern = `%${escapeSqlLikePattern(cleanQuery)}%`;
  const rows = await db
    .select({
      userId: users.id,
      username: users.username,
      userName: users.name,
      profileName: playerProfiles.name,
      avatarKey: playerProfiles.avatarKey,
      titleKey: playerProfiles.titleKey,
      totalXp: playerProgress.totalXp,
    })
    .from(users)
    .leftJoin(playerProfiles, eq(users.id, playerProfiles.userId))
    .leftJoin(playerProgress, eq(users.id, playerProgress.userId))
    .where(
      and(
        eq(users.status, "active"),
        ne(users.id, viewerId),
        or(
          sql`${users.username} LIKE ${pattern} ESCAPE '\\\\'`,
          sql`${playerProfiles.name} LIKE ${pattern} ESCAPE '\\\\'`,
          sql`${users.name} LIKE ${pattern} ESCAPE '\\\\'`,
        ),
      ),
    )
    .limit(15);

  if (rows.length === 0) return [];

  const relRows = await db
    .select({
      userLowId: userFriendships.userLowId,
      userHighId: userFriendships.userHighId,
      requesterId: userFriendships.requesterId,
      status: userFriendships.status,
    })
    .from(userFriendships)
    .where(or(eq(userFriendships.userLowId, viewerId), eq(userFriendships.userHighId, viewerId)));

  const relByOther = new Map<number, FriendRelation>();
  for (const rel of relRows) {
    const otherId = rel.userLowId === viewerId ? rel.userHighId : rel.userLowId;
    if (rel.status === "accepted") {
      relByOther.set(otherId, "friend");
    } else if (rel.status === "blocked") {
      relByOther.set(otherId, "blocked");
    } else {
      relByOther.set(otherId, rel.requesterId === viewerId ? "outgoing" : "incoming");
    }
  }

  return rows
    .map((row) => ({
      userId: row.userId,
      displayName: safeDisplayName(row.profileName, row.userName, row.username),
      username: row.username ?? null,
      avatarKey: row.avatarKey && row.avatarKey.length <= 60 ? row.avatarKey : "guest_default",
      titleLabel: resolveTitleLabel(row.titleKey),
      level: levelFromXp(Math.max(0, Number(row.totalXp) || 0)).level,
      isOnline: Boolean(onlineUserIds?.has(row.userId)),
      relation: relByOther.get(row.userId) ?? "none",
    }))
    .filter((entry) => entry.relation !== "blocked");
}

export async function sendFriendRequest(
  fromUserId: number,
  targetUserId: number,
): Promise<{ ok: boolean; status?: "pending" | "accepted"; error?: string }> {
  if (fromUserId === targetUserId) {
    return { ok: false, error: "لا يمكنك إضافة نفسك كصديق." };
  }
  const db = await getDb();
  if (!db) return { ok: false, error: "الخدمة غير متاحة حاليًا." };

  const targetRows = await db
    .select({ id: users.id, status: users.status })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);
  if (targetRows.length === 0 || targetRows[0].status !== "active") {
    return { ok: false, error: "تعذر العثور على هذا اللاعب." };
  }

  const [userLowId, userHighId] = canonicalFriendPair(fromUserId, targetUserId);
  const existing = await db
    .select({
      id: userFriendships.id,
      requesterId: userFriendships.requesterId,
      status: userFriendships.status,
    })
    .from(userFriendships)
    .where(and(eq(userFriendships.userLowId, userLowId), eq(userFriendships.userHighId, userHighId)))
    .limit(1);

  if (existing.length > 0) {
    const row = existing[0];
    if (row.status === "blocked") {
      return { ok: false, error: "لا يمكن إرسال طلب صداقة لهذا اللاعب." };
    }
    if (row.status === "accepted") {
      return { ok: true, status: "accepted" };
    }
    if (row.requesterId === fromUserId) {
      return { ok: true, status: "pending" };
    }
    // طلب متبادل معلّق → قبول تلقائي
    const [myCount, theirCount] = await Promise.all([
      countAcceptedFriends(fromUserId),
      countAcceptedFriends(targetUserId),
    ]);
    if (myCount >= MAX_FRIENDS || theirCount >= MAX_FRIENDS) {
      return { ok: false, error: "تم بلوغ الحد الأقصى لعدد الأصدقاء." };
    }
    await db
      .update(userFriendships)
      .set({ status: "accepted" })
      .where(eq(userFriendships.id, row.id));
    return { ok: true, status: "accepted" };
  }

  const myCount = await countAcceptedFriends(fromUserId);
  if (myCount >= MAX_FRIENDS) {
    return { ok: false, error: `بلغت الحد الأقصى للأصدقاء (${MAX_FRIENDS}).` };
  }

  await db.insert(userFriendships).values({
    userLowId,
    userHighId,
    requesterId: fromUserId,
    status: "pending",
  });
  return { ok: true, status: "pending" };
}

export async function respondFriendRequest(
  userId: number,
  requesterId: number,
  action: "accept" | "decline",
): Promise<{ ok: boolean; status?: "accepted" | "declined"; error?: string }> {
  if (userId === requesterId) {
    return { ok: false, error: "طلب غير صالح." };
  }
  const db = await getDb();
  if (!db) return { ok: false, error: "الخدمة غير متاحة حاليًا." };

  const [userLowId, userHighId] = canonicalFriendPair(userId, requesterId);
  const existing = await db
    .select({
      id: userFriendships.id,
      requesterId: userFriendships.requesterId,
      status: userFriendships.status,
    })
    .from(userFriendships)
    .where(and(eq(userFriendships.userLowId, userLowId), eq(userFriendships.userHighId, userHighId)))
    .limit(1);

  if (existing.length === 0 || existing[0].status !== "pending") {
    return { ok: false, error: "لا يوجد طلب صداقة معلّق." };
  }
  if (existing[0].requesterId !== requesterId) {
    return { ok: false, error: "لا يمكنك الرد على طلب أرسلته أنت." };
  }

  if (action === "decline") {
    await db.delete(userFriendships).where(eq(userFriendships.id, existing[0].id));
    return { ok: true, status: "declined" };
  }

  const [myCount, theirCount] = await Promise.all([
    countAcceptedFriends(userId),
    countAcceptedFriends(requesterId),
  ]);
  if (myCount >= MAX_FRIENDS || theirCount >= MAX_FRIENDS) {
    return { ok: false, error: "تم بلوغ الحد الأقصى لعدد الأصدقاء." };
  }
  await db
    .update(userFriendships)
    .set({ status: "accepted" })
    .where(eq(userFriendships.id, existing[0].id));
  return { ok: true, status: "accepted" };
}

export async function removeFriendship(
  userId: number,
  otherUserId: number,
): Promise<{ ok: boolean }> {
  const db = await getDb();
  if (!db) return { ok: false };
  const [userLowId, userHighId] = canonicalFriendPair(userId, otherUserId);
  await db
    .delete(userFriendships)
    .where(and(eq(userFriendships.userLowId, userLowId), eq(userFriendships.userHighId, userHighId)));
  return { ok: true };
}
