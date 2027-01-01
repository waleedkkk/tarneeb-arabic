import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  customPartners,
  evolvedPersonas,
  InsertCustomPartner,
  InsertEvolvedPersonasRow,
  InsertPlayerCampaign,
  InsertPlayerProfile,
  InsertPlayerProgress,
  InsertPlayerPuzzles,
  InsertPlayerRoundStats,
  InsertUser,
  playerCampaign,
  playerProfiles,
  playerProgress,
  playerPuzzles,
  playerRoundStats,
  userSyncMeta,
  users,
} from "../drizzle/schema";
import {
  extractPublicProgressMeta,
  sanitizePublicDisplayName,
  type GlobalLeaderboardResponse,
  type LeaderboardEntry,
} from "../lib/tarneeb/leaderboard/council";
import { resolveTitleLabelByKey } from "../lib/tarneeb/player-titles";
import { levelFromXp } from "../lib/tarneeb/progression/xp";
import { isConfiguredOwnerOrAdmin } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (isConfiguredOwnerOrAdmin(user)) {
      values.role = "admin";
      updateSet.role = "admin";
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function getUserByUsername(username: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.username, username)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getUserByPhone(phone: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.phone, phone)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function clearExpiredUserSuspension(userId: number): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db
    .update(users)
    .set({
      status: "active",
      suspendedAt: null,
      suspendedUntil: null,
      suspensionReason: null,
    })
    .where(eq(users.id, userId));
}

export async function createLocalUser(input: {
  openId: string;
  username: string;
  name: string;
  email: string | null;
  phone: string | null;
  phoneCountryCode: string | null;
  passwordHash: string;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }
  const now = new Date();
  await db.insert(users).values({
    openId: input.openId,
    username: input.username,
    name: input.name,
    email: input.email,
    phone: input.phone,
    phoneCountryCode: input.phoneCountryCode,
    passwordHash: input.passwordHash,
    loginMethod: "local",
    role: isConfiguredOwnerOrAdmin(input) ? "admin" : "user",
    lastSignedIn: now,
  });
  return getUserByOpenId(input.openId);
}

export async function updateUserPasswordHash(userId: number, passwordHash: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }
  await db
    .update(users)
    .set({
      passwordHash,
      tokenVersion: sql`${users.tokenVersion} + 1`,
    })
    .where(eq(users.id, userId));
}

export async function pingDatabase(): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    await db.execute(sql`SELECT 1`);
    return true;
  } catch {
    return false;
  }
}

// TODO: add feature queries here as your schema grows.

const MAX_SERVER_TOMBSTONES = 100;

export function parseTombstonesJson(raw: string | null | undefined): Record<string, number> {
  if (!raw || typeof raw !== "string") return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const valid: Array<[string, number]> = [];
    for (const [id, ts] of Object.entries(parsed)) {
      if (id && typeof ts === "number" && Number.isFinite(ts) && ts > 0) {
        valid.push([id, ts]);
      }
    }
    valid.sort((a, b) => b[1] - a[1]);
    const out: Record<string, number> = {};
    for (const [id, ts] of valid.slice(0, MAX_SERVER_TOMBSTONES)) out[id] = ts;
    return out;
  } catch {
    return {};
  }
}

export async function getUserSyncMeta(
  userId: number,
  dbOverride?: DbClient,
): Promise<{ syncVersion: number; deletedPartners: Record<string, number> }> {
  const db = dbOverride ?? (await getDb());
  if (!db) return { syncVersion: 1, deletedPartners: {} };
  try {
    const rows = await db
      .select({
        syncVersion: userSyncMeta.syncVersion,
        deletedPartnersJson: userSyncMeta.deletedPartnersJson,
      })
      .from(userSyncMeta)
      .where(eq(userSyncMeta.userId, userId))
      .limit(1);
    if (rows.length === 0) return { syncVersion: 1, deletedPartners: {} };
    return {
      syncVersion: Math.max(1, Number(rows[0].syncVersion) || 1),
      deletedPartners: parseTombstonesJson(rows[0].deletedPartnersJson),
    };
  } catch {
    return { syncVersion: 1, deletedPartners: {} };
  }
}

export async function bumpUserSyncMeta(
  userId: number,
  opts?: {
    addTombstone?: { partnerId: string; deletedAt: number };
    removeTombstone?: string;
    dbOverride?: DbClient;
  },
): Promise<number> {
  const db = opts?.dbOverride ?? (await getDb());
  if (!db) return 1;
  try {
    const existing = await db
      .select({
        syncVersion: userSyncMeta.syncVersion,
        deletedPartnersJson: userSyncMeta.deletedPartnersJson,
      })
      .from(userSyncMeta)
      .where(eq(userSyncMeta.userId, userId))
      .limit(1);

    const nextVersion = existing.length > 0 ? Math.max(1, Number(existing[0].syncVersion) || 1) + 1 : 2;
    const tombstones = parseTombstonesJson(existing[0]?.deletedPartnersJson);
    let tombstonesChanged = false;
    if (opts?.addTombstone?.partnerId) {
      const prev = tombstones[opts.addTombstone.partnerId] ?? 0;
      tombstones[opts.addTombstone.partnerId] = Math.max(prev, opts.addTombstone.deletedAt);
      tombstonesChanged = true;
    }
    if (opts?.removeTombstone && opts.removeTombstone in tombstones) {
      delete tombstones[opts.removeTombstone];
      tombstonesChanged = true;
    }
    const pruned = parseTombstonesJson(JSON.stringify(tombstones));
    const deletedPartnersJson = Object.keys(pruned).length > 0 ? JSON.stringify(pruned) : null;

    if (existing.length === 0) {
      await db
        .insert(userSyncMeta)
        .values({ userId, syncVersion: nextVersion, deletedPartnersJson })
        .onDuplicateKeyUpdate({
          set: {
            syncVersion: sql`${userSyncMeta.syncVersion} + 1`,
            ...(tombstonesChanged ? { deletedPartnersJson } : {}),
          },
        });
    } else {
      await db
        .update(userSyncMeta)
        .set({
          syncVersion: nextVersion,
          ...(tombstonesChanged ? { deletedPartnersJson } : {}),
        })
        .where(eq(userSyncMeta.userId, userId));
    }
    return nextVersion;
  } catch {
    return 1;
  }
}

export async function getPlayerProfile(userId: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get player profile: database not available");
    return undefined;
  }
  const result = await db.select().from(playerProfiles).where(eq(playerProfiles.userId, userId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function upsertPlayerProfile(profile: InsertPlayerProfile): Promise<void> {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert player profile: database not available");
    return;
  }
  try {
    const updateSet: { name: string; avatarKey: string; titleKey?: string | null } = {
      name: profile.name,
      avatarKey: profile.avatarKey,
    };
    if (profile.titleKey !== undefined) {
      updateSet.titleKey = profile.titleKey;
    }
    await db
      .insert(playerProfiles)
      .values(profile)
      .onDuplicateKeyUpdate({
        set: updateSet,
      });
    await bumpUserSyncMeta(profile.userId);
  } catch (error) {
    console.error("[Database] Failed to upsert player profile:", error);
    throw error;
  }
}

export async function getPlayerProgress(
  userId: number,
  dbOverride?: DbClient,
  options?: { forUpdate?: boolean },
) {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot get player progress: database not available");
    return undefined;
  }
  const baseQuery = db.select().from(playerProgress).where(eq(playerProgress.userId, userId)).limit(1);
  const result = options?.forUpdate ? await baseQuery.for("update") : await baseQuery;
  return result.length > 0 ? result[0] : undefined;
}

export async function upsertPlayerProgress(progress: InsertPlayerProgress, dbOverride?: DbClient): Promise<void> {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot upsert player progress: database not available");
    return;
  }
  try {
    await db
      .insert(playerProgress)
      .values(progress)
      .onDuplicateKeyUpdate({
        set: { data: progress.data, totalXp: progress.totalXp },
      });
    if (!dbOverride) await bumpUserSyncMeta(progress.userId);
  } catch (error) {
    console.error("[Database] Failed to upsert player progress:", error);
    throw error;
  }
}

export async function getEvolvedPersonas(userId: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get evolved personas: database not available");
    return undefined;
  }
  const rows = await db
    .select()
    .from(evolvedPersonas)
    .where(eq(evolvedPersonas.userId, userId))
    .limit(1);
  return rows[0];
}

export async function upsertEvolvedPersonas(row: InsertEvolvedPersonasRow): Promise<void> {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert evolved personas: database not available");
    return;
  }
  try {
    await db
      .insert(evolvedPersonas)
      .values(row)
      .onDuplicateKeyUpdate({
        set: { data: row.data },
      });
    await bumpUserSyncMeta(row.userId);
  } catch (error) {
    console.error("[Database] Failed to upsert evolved personas:", error);
    throw error;
  }
}

export async function getPlayerCampaign(userId: number, dbOverride?: DbClient) {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot get player campaign: database not available");
    return undefined;
  }
  const rows = await db
    .select()
    .from(playerCampaign)
    .where(eq(playerCampaign.userId, userId))
    .limit(1);
  return rows[0];
}

export async function upsertPlayerCampaign(row: InsertPlayerCampaign, dbOverride?: DbClient): Promise<void> {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot upsert player campaign: database not available");
    return;
  }
  try {
    await db
      .insert(playerCampaign)
      .values(row)
      .onDuplicateKeyUpdate({
        set: { data: row.data, totalStars: row.totalStars },
      });
    if (!dbOverride) await bumpUserSyncMeta(row.userId);
  } catch (error) {
    console.error("[Database] Failed to upsert player campaign:", error);
    throw error;
  }
}

export async function getPlayerPuzzles(userId: number, dbOverride?: DbClient) {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot get player puzzles: database not available");
    return undefined;
  }
  const rows = await db
    .select()
    .from(playerPuzzles)
    .where(eq(playerPuzzles.userId, userId))
    .limit(1);
  return rows[0];
}

export async function upsertPlayerPuzzles(row: InsertPlayerPuzzles, dbOverride?: DbClient): Promise<void> {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot upsert player puzzles: database not available");
    return;
  }
  try {
    await db
      .insert(playerPuzzles)
      .values(row)
      .onDuplicateKeyUpdate({
        set: { data: row.data, solvedCount: row.solvedCount },
      });
    if (!dbOverride) await bumpUserSyncMeta(row.userId);
  } catch (error) {
    console.error("[Database] Failed to upsert player puzzles:", error);
    throw error;
  }
}

export async function getPlayerRoundStats(userId: number, dbOverride?: DbClient) {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot get player round stats: database not available");
    return undefined;
  }
  const rows = await db
    .select()
    .from(playerRoundStats)
    .where(eq(playerRoundStats.userId, userId))
    .limit(1);
  return rows[0];
}

export async function upsertPlayerRoundStats(row: InsertPlayerRoundStats, dbOverride?: DbClient): Promise<void> {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot upsert player round stats: database not available");
    return;
  }
  try {
    await db
      .insert(playerRoundStats)
      .values(row)
      .onDuplicateKeyUpdate({
        set: { data: row.data, totalRounds: row.totalRounds },
      });
    if (!dbOverride) await bumpUserSyncMeta(row.userId);
  } catch (error) {
    console.error("[Database] Failed to upsert player round stats:", error);
    throw error;
  }
}

/**
 * شرط ظهور لوحة المتصدرين (الدفعة 2 LiveOps): يُحجب الموقوفون
 * (`status <> 'active'`) والمخفيون إدارياً (`leaderboardHidden = 1`)،
 * مع إبقاء الصفوف بلا حساب مستخدم مطابق (LEFT JOIN) ظاهرة كما قبل —
 * فشرط `users.id IS NULL` يمنع تحويل الربط الأيسر إلى ربط داخلي.
 */
export function leaderboardVisibilityCondition() {
  return sql`(${users.id} IS NULL OR (${users.status} = ${"active"} AND ${users.leaderboardHidden} = 0))`;
}

export async function getGlobalLeaderboard(
  limit = 25,
  currentUserId?: number | null,
  dbOverride?: DbClient,
): Promise<GlobalLeaderboardResponse> {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot get leaderboard: database not available");
    return { available: false, entries: [], myEntry: null };
  }

  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
  try {
    const rows = await db
      .select({
        userId: playerProgress.userId,
        totalXp: playerProgress.totalXp,
        data: playerProgress.data,
        profileName: playerProfiles.name,
        avatarKey: playerProfiles.avatarKey,
        titleKey: playerProfiles.titleKey,
        userName: users.name,
      })
      .from(playerProgress)
      .leftJoin(playerProfiles, eq(playerProgress.userId, playerProfiles.userId))
      .leftJoin(users, eq(playerProgress.userId, users.id))
      .where(leaderboardVisibilityCondition())
      .orderBy(desc(playerProgress.totalXp), asc(playerProgress.updatedAt))
      .limit(safeLimit);

    const entries: LeaderboardEntry[] = rows.map((row, idx) => {
      const meta = extractPublicProgressMeta(row.data);
      const totalXp = Math.max(0, Number(row.totalXp) || 0);
      const subtitle = resolveTitleLabelByKey(row.titleKey);
      return {
        id: `u:${idx + 1}`,
        rank: idx + 1,
        displayName: sanitizePublicDisplayName(row.profileName, row.userName),
        avatarKey: row.avatarKey && row.avatarKey.length <= 60 ? row.avatarKey : "male",
        avatarFrame: meta.avatarFrame,
        totalXp,
        level: levelFromXp(totalXp).level,
        streak: meta.streak,
        ...(subtitle ? { subtitle } : {}),
        isSelf: currentUserId !== undefined && currentUserId !== null && row.userId === currentUserId,
        isAi: false,
      };
    });

    let myEntry: LeaderboardEntry | null = entries.find((e) => e.isSelf) ?? null;

    if (!myEntry && currentUserId !== undefined && currentUserId !== null) {
      const mine = await db
        .select({
          userId: playerProgress.userId,
          totalXp: playerProgress.totalXp,
          data: playerProgress.data,
          profileName: playerProfiles.name,
          avatarKey: playerProfiles.avatarKey,
          titleKey: playerProfiles.titleKey,
          userName: users.name,
        })
        .from(playerProgress)
        .leftJoin(playerProfiles, eq(playerProgress.userId, playerProfiles.userId))
        .leftJoin(users, eq(playerProgress.userId, users.id))
        .where(and(eq(playerProgress.userId, currentUserId), leaderboardVisibilityCondition()))
        .limit(1);

      if (mine.length > 0) {
        const row = mine[0];
        const totalXp = Math.max(0, Number(row.totalXp) || 0);
        const higher = await db
          .select({ count: sql<number>`count(*)` })
          .from(playerProgress)
          .leftJoin(users, eq(playerProgress.userId, users.id))
          .where(
            and(gt(playerProgress.totalXp, totalXp), leaderboardVisibilityCondition()),
          );
        const rank = Number(higher[0]?.count ?? 0) + 1;
        const meta = extractPublicProgressMeta(row.data);
        const subtitle = resolveTitleLabelByKey(row.titleKey);
        myEntry = {
          id: `u:self`,
          rank,
          displayName: sanitizePublicDisplayName(row.profileName, row.userName),
          avatarKey: row.avatarKey && row.avatarKey.length <= 60 ? row.avatarKey : "male",
          avatarFrame: meta.avatarFrame,
          totalXp,
          level: levelFromXp(totalXp).level,
          streak: meta.streak,
          ...(subtitle ? { subtitle } : {}),
          isSelf: true,
          isAi: false,
        };
      }
    }

    return { available: true, entries, myEntry };
  } catch (error) {
    console.warn("[Database] Failed to query global leaderboard:", error);
    return { available: false, entries: [], myEntry: null };
  }
}

export async function getCustomPartners(userId: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot list custom partners: database not available");
    return [];
  }
  return db.select().from(customPartners).where(eq(customPartners.userId, userId));
}

export async function deleteCustomPartner(userId: number, partnerId: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot delete custom partner: database not available");
    return;
  }
  try {
    await db.delete(customPartners).where(and(eq(customPartners.userId, userId), eq(customPartners.id, partnerId)));
    await bumpUserSyncMeta(userId, { addTombstone: { partnerId, deletedAt: Date.now() } });
  } catch (error) {
    console.error("[Database] Failed to delete custom partner:", error);
    throw error;
  }
}

export type DbClient = ReturnType<typeof drizzle>;

export class CustomPartnerOwnershipError extends Error {
  constructor(message = "Custom partner belongs to another user") {
    super(message);
    this.name = "CustomPartnerOwnershipError";
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  const candidates = [
    error,
    error && typeof error === "object" ? (error as { cause?: unknown }).cause : undefined,
  ];
  return candidates.some((candidate) => {
    if (!candidate || typeof candidate !== "object") return false;
    const record = candidate as { code?: unknown; errno?: unknown };
    return record.code === "ER_DUP_ENTRY" || record.errno === 1062;
  });
}

export async function upsertCustomPartner(partner: InsertCustomPartner, dbOverride?: DbClient): Promise<void> {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot upsert custom partner: database not available");
    return;
  }

  const updateOwnedPartner = () =>
    db
      .update(customPartners)
      .set({
        name: partner.name,
        avatarKey: partner.avatarKey,
        genome: partner.genome,
        generation: partner.generation,
        stagnantGenerations: partner.stagnantGenerations,
      })
      .where(and(eq(customPartners.id, partner.id), eq(customPartners.userId, partner.userId)));

  try {
    const existing = await db
      .select({ userId: customPartners.userId })
      .from(customPartners)
      .where(eq(customPartners.id, partner.id))
      .limit(1);

    if (existing.length > 0) {
      if (existing[0].userId !== partner.userId) {
        throw new CustomPartnerOwnershipError();
      }
      await updateOwnedPartner();
      if (!dbOverride) await bumpUserSyncMeta(partner.userId, { removeTombstone: partner.id });
      return;
    }

    await db.insert(customPartners).values(partner);
    if (!dbOverride) await bumpUserSyncMeta(partner.userId, { removeTombstone: partner.id });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const raced = await db
        .select({ userId: customPartners.userId })
        .from(customPartners)
        .where(eq(customPartners.id, partner.id))
        .limit(1);
      if (raced.length > 0 && raced[0].userId === partner.userId) {
        await updateOwnedPartner();
        if (!dbOverride) await bumpUserSyncMeta(partner.userId, { removeTombstone: partner.id });
        return;
      }
      throw new CustomPartnerOwnershipError();
    }
    if (error instanceof CustomPartnerOwnershipError) {
      throw error;
    }
    console.error("[Database] Failed to upsert custom partner:", error);
    throw error;
  }
}
