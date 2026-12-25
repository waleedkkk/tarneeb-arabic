import crypto from "crypto";
import { and, asc, count, desc, eq, gte, isNull, like, lt, ne, or, sql } from "drizzle-orm";

import {
  adminAuditLogs,
  adminConfigHistory,
  adminGameConfig,
  adminLeaderboardSeasons,
  adminMediaAssets,
  adminMusicTracks,
  customPartners,
  evolvedPersonas,
  playerCampaign,
  playerProfiles,
  playerProgress,
  playerPuzzles,
  playerRoundStats,
  users,
} from "../drizzle/schema";
import {
  CARD_BACK_IDS,
  CORE_PERSONA_IDS,
  DEFAULT_GAME_ADMIN_CONFIG,
  DEFAULT_PUBLIC_MUSIC_CATALOG,
  SFX_CUE_IDS,
  gameAdminConfigSchema,
  isSafeHttpsUrl,
  normalizeGameAdminConfig,
  summarizeConfigDiff,
  type GameAdminConfig,
  type PublicMusicTrack,
} from "../shared/game-admin-config";
import { ENV, isConfiguredOwnerOrAdmin } from "./_core/env";
import { hashPassword } from "./_core/local-auth";
import { getDb, getGlobalLeaderboard, type DbClient } from "./db";
import {
  deleteMediaFile,
  invalidateMediaAssetCache,
  resolveMediaStorageRoot,
  type MediaAssetCategory,
} from "./media-storage";
import {
  ROOM_CLOSED_MESSAGE,
  isRoomLimitReached,
  type ActiveRoomKind,
  type ActiveRoomSummary,
  type ActiveRoomsResult,
} from "./game/active-rooms";
import { lanRoomStore } from "./game/lan-room-gateway";
import {
  liveRoomInfrastructure,
  type LiveRoomInfrastructure,
} from "./game/room-registry";
import {
  MAX_TOTAL_XP,
  ProgressionStateSchema,
} from "../lib/tarneeb/progression/schema";
import {
  createInitialProgression,
  type ProgressionState,
} from "../lib/tarneeb/progression/state";

export type AdminUserRole = "user" | "admin";
export type AdminUserStatus = "active" | "suspended";

export type AdminActionErrorCode =
  | "DATABASE_UNAVAILABLE"
  | "NOT_FOUND"
  | "SELF_CHANGE"
  | "LAST_ADMIN"
  | "PROTECTED_OWNER"
  | "INVALID_PASSWORD"
  | "INVALID_INPUT"
  | "CONFLICT";

export class AdminActionError extends Error {
  constructor(
    public readonly code: AdminActionErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "AdminActionError";
  }
}

export function assertCanChangeAdminRole(input: {
  actorUserId: number;
  targetUserId: number;
  currentRole: AdminUserRole;
  currentStatus: AdminUserStatus;
  nextRole: AdminUserRole;
  activeAdminCount: number;
  isOwner?: boolean;
}): void {
  if (input.actorUserId === input.targetUserId) {
    throw new AdminActionError("SELF_CHANGE", "لا يمكنك تعديل صلاحية حسابك الحالي.");
  }
  if (input.isOwner && input.nextRole !== "admin") {
    throw new AdminActionError("PROTECTED_OWNER", "لا يمكن خفض صلاحية مالك التطبيق.");
  }
  if (
    input.currentRole === "admin" &&
    input.currentStatus === "active" &&
    input.nextRole !== "admin" &&
    input.activeAdminCount <= 1
  ) {
    throw new AdminActionError("LAST_ADMIN", "يجب إبقاء مشرف نشط واحد على الأقل.");
  }
}

export function assertCanChangeAdminSuspension(input: {
  actorUserId: number;
  targetUserId: number;
  currentRole: AdminUserRole;
  currentStatus: AdminUserStatus;
  suspend: boolean;
  activeAdminCount: number;
  isOwner?: boolean;
}): void {
  if (input.actorUserId === input.targetUserId && input.suspend) {
    throw new AdminActionError("SELF_CHANGE", "لا يمكنك إيقاف حسابك الحالي.");
  }
  if (input.isOwner && input.suspend) {
    throw new AdminActionError("PROTECTED_OWNER", "لا يمكن إيقاف حساب مالك التطبيق.");
  }
  if (
    input.suspend &&
    input.currentRole === "admin" &&
    input.currentStatus === "active" &&
    input.activeAdminCount <= 1
  ) {
    throw new AdminActionError("LAST_ADMIN", "يجب إبقاء مشرف نشط واحد على الأقل.");
  }
}

export function assertCanDeleteAdminUser(input: {
  actorUserId: number;
  targetUserId: number;
  currentRole: AdminUserRole;
  currentStatus: AdminUserStatus;
  activeAdminCount: number;
  isOwner?: boolean;
}): void {
  if (input.actorUserId === input.targetUserId) {
    throw new AdminActionError("SELF_CHANGE", "لا يمكنك حذف حسابك الحالي.");
  }
  if (input.isOwner) {
    throw new AdminActionError("PROTECTED_OWNER", "لا يمكن حذف حساب مالك التطبيق.");
  }
  if (
    input.currentRole === "admin" &&
    input.currentStatus === "active" &&
    input.activeAdminCount <= 1
  ) {
    throw new AdminActionError("LAST_ADMIN", "يجب إبقاء مشرف نشط واحد على الأقل.");
  }
}

export function assertCanResetAdminPassword(input: {
  actorUserId: number;
  targetUserId: number;
  newPassword: string;
  isOwner?: boolean;
}): void {
  if (input.isOwner && input.actorUserId !== input.targetUserId) {
    throw new AdminActionError("PROTECTED_OWNER", "لا يمكن إعادة تعيين كلمة مرور مالك التطبيق من حساب آخر.");
  }
  if (input.newPassword.length < 6 || input.newPassword.length > 128) {
    throw new AdminActionError("INVALID_PASSWORD", "كلمة المرور يجب أن تكون بين 6 و128 حرفًا.");
  }
}

export interface GameAdminConfigWithVersion {
  config: GameAdminConfig;
  version: number;
  updatedAt: Date | null;
}

function configWithVersionFromRow(
  row: typeof adminGameConfig.$inferSelect | undefined,
): GameAdminConfigWithVersion {
  if (!row) return { config: DEFAULT_GAME_ADMIN_CONFIG, version: 1, updatedAt: null };
  const version = typeof row.configVersion === "number" && row.configVersion >= 1 ? row.configVersion : 1;
  const updatedAt = row.updatedAt ?? null;
  if (typeof row.configJson === "string" && row.configJson.trim().length > 0) {
    try {
      return { config: normalizeGameAdminConfig(JSON.parse(row.configJson)), version, updatedAt };
    } catch {
      // JSON تالف: نعود لنسخة المرآة من الأعمدة القديمة.
    }
  }
  return { config: configFromMirrorColumns(row), version, updatedAt };
}

function configFromMirrorColumns(row: typeof adminGameConfig.$inferSelect | undefined): GameAdminConfig {
  if (!row) return DEFAULT_GAME_ADMIN_CONFIG;
  const candidate = {
    features: {
      networkRoomsEnabled: row.networkRoomsEnabled === 1,
      customPartnerSyncEnabled: row.customPartnerSyncEnabled === 1,
      customPartnerTrainingEnabled: row.customPartnerTrainingEnabled === 1,
    },
    defaults: {
      targetScore: row.defaultTargetScore,
      turnTimerSeconds: row.defaultTurnTimerSeconds,
    },
  };
  return normalizeGameAdminConfig(candidate);
}

function configFromRow(row: typeof adminGameConfig.$inferSelect | undefined): GameAdminConfig {
  return configWithVersionFromRow(row).config;
}

/** كاش خفيف في الذاكرة لإعدادات اللعبة العامة (TTL ~5 ثوانٍ). */
const GAME_CONFIG_CACHE_TTL_MS = 5_000;

interface CachedGameConfig extends GameAdminConfigWithVersion {
  fetchedAt: number;
}

let gameConfigCache: CachedGameConfig | null = null;

/** يُصفَّر فوراً عند أي تحديث للإعدادات، وللاستخدام في الاختبارات. */
export function invalidateGameAdminConfigCache(): void {
  gameConfigCache = null;
}

/** للاختبارات فقط: يزرع إعدادات في الكاش دون قاعدة بيانات. */
export function setGameAdminConfigCacheForTests(config: GameAdminConfig, version = 1): void {
  gameConfigCache = { config, version, updatedAt: null, fetchedAt: Date.now() };
}

async function readGameAdminConfig(managed: boolean): Promise<GameAdminConfigWithVersion> {
  const now = Date.now();
  if (gameConfigCache && now - gameConfigCache.fetchedAt < GAME_CONFIG_CACHE_TTL_MS) {
    return {
      config: gameConfigCache.config,
      version: gameConfigCache.version,
      updatedAt: gameConfigCache.updatedAt,
    };
  }
  const db = await getDb();
  if (!db) {
    if (managed) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
    return { config: DEFAULT_GAME_ADMIN_CONFIG, version: 1, updatedAt: null };
  }
  const rows = await db.select().from(adminGameConfig).where(eq(adminGameConfig.id, 1)).limit(1);
  const result = configWithVersionFromRow(rows[0]);
  gameConfigCache = { ...result, fetchedAt: now };
  return result;
}

export async function getGameAdminConfig(): Promise<GameAdminConfig> {
  return (await readGameAdminConfig(false)).config;
}

export async function getGameAdminConfigWithVersion(): Promise<GameAdminConfigWithVersion> {
  return readGameAdminConfig(false);
}

export async function getManagedGameAdminConfig(): Promise<GameAdminConfig> {
  return (await readGameAdminConfig(true)).config;
}

export async function getManagedGameAdminConfigWithVersion(): Promise<GameAdminConfigWithVersion> {
  return readGameAdminConfig(true);
}

export interface AdminOverview {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  adminCount: number;
  activeLast7Days: number;
  totalRoundsRecorded: number;
  totalPuzzlesSolved: number;
  totalPartners: number;
  topXpPlayer: {
    userId: number;
    name: string;
    username: string | null;
    totalXp: number;
  } | null;
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [
    totalRows,
    activeRows,
    suspendedRows,
    adminRows,
    recentRows,
    roundRows,
    puzzleRows,
    partnerRows,
    topXpRows,
  ] = await Promise.all([
    db.select({ total: count() }).from(users),
    db.select({ total: count() }).from(users).where(eq(users.status, "active")),
    db.select({ total: count() }).from(users).where(eq(users.status, "suspended")),
    db.select({ total: count() }).from(users).where(and(eq(users.role, "admin"), eq(users.status, "active"))),
    db.select({ total: count() }).from(users).where(gte(users.lastSignedIn, sevenDaysAgo)),
    db.select({ total: sql<number>`coalesce(sum(${playerRoundStats.totalRounds}), 0)` }).from(playerRoundStats),
    db.select({ total: sql<number>`coalesce(sum(${playerPuzzles.solvedCount}), 0)` }).from(playerPuzzles),
    db.select({ total: count() }).from(customPartners),
    db
      .select({
        userId: users.id,
        name: sql<string>`coalesce(nullif(${playerProfiles.name}, ''), nullif(${users.name}, ''), nullif(${users.username}, ''), 'لاعب طرنيب')`,
        username: users.username,
        totalXp: playerProgress.totalXp,
      })
      .from(playerProgress)
      .innerJoin(users, eq(playerProgress.userId, users.id))
      .leftJoin(playerProfiles, eq(playerProfiles.userId, users.id))
      .orderBy(desc(playerProgress.totalXp))
      .limit(1),
  ]);

  const top = topXpRows[0];
  return {
    totalUsers: Number(totalRows[0]?.total ?? 0),
    activeUsers: Number(activeRows[0]?.total ?? 0),
    suspendedUsers: Number(suspendedRows[0]?.total ?? 0),
    adminCount: Number(adminRows[0]?.total ?? 0),
    activeLast7Days: Number(recentRows[0]?.total ?? 0),
    totalRoundsRecorded: Number(roundRows[0]?.total ?? 0),
    totalPuzzlesSolved: Number(puzzleRows[0]?.total ?? 0),
    totalPartners: Number(partnerRows[0]?.total ?? 0),
    topXpPlayer: top && Number(top.totalXp) > 0
      ? {
          userId: top.userId,
          name: String(top.name),
          username: top.username ?? null,
          totalXp: Number(top.totalXp),
        }
      : null,
  };
}

export interface AdminUserListInput {
  search?: string;
  status?: "all" | AdminUserStatus;
  role?: "all" | AdminUserRole;
  cursor?: number;
  limit: number;
}

export async function listAdminUsers(input: AdminUserListInput) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  const search = input.search?.trim().slice(0, 120);
  const clauses = [];
  if (search) {
    const escaped = search.replace(/[\\%_]/g, "\\$&");
    const pattern = `%${escaped}%`;
    const searchClause = or(
      like(users.username, pattern),
      like(users.name, pattern),
      like(users.email, pattern),
      like(users.phone, pattern),
    );
    if (searchClause) clauses.push(searchClause);
  }
  if (input.status && input.status !== "all") clauses.push(eq(users.status, input.status));
  if (input.role && input.role !== "all") clauses.push(eq(users.role, input.role));
  if (input.cursor) clauses.push(lt(users.id, input.cursor));
  const where = clauses.length ? and(...clauses) : undefined;

  const result = await db
    .select({
      id: users.id,
      openId: users.openId,
      username: users.username,
      name: users.name,
      profileName: playerProfiles.name,
      email: users.email,
      phone: users.phone,
      loginMethod: users.loginMethod,
      role: users.role,
      status: users.status,
      leaderboardHidden: users.leaderboardHidden,
      suspensionReason: users.suspensionReason,
      suspendedAt: users.suspendedAt,
      createdAt: users.createdAt,
      lastSignedIn: users.lastSignedIn,
      totalXp: sql<number>`coalesce(${playerProgress.totalXp}, 0)`,
      totalStars: sql<number>`coalesce(${playerCampaign.totalStars}, 0)`,
      solvedPuzzles: sql<number>`coalesce(${playerPuzzles.solvedCount}, 0)`,
      totalRounds: sql<number>`coalesce(${playerRoundStats.totalRounds}, 0)`,
    })
    .from(users)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, users.id))
    .leftJoin(playerProgress, eq(playerProgress.userId, users.id))
    .leftJoin(playerCampaign, eq(playerCampaign.userId, users.id))
    .leftJoin(playerPuzzles, eq(playerPuzzles.userId, users.id))
    .leftJoin(playerRoundStats, eq(playerRoundStats.userId, users.id))
    .where(where)
    .orderBy(desc(users.id))
    .limit(input.limit + 1);

  const hasMore = result.length > input.limit;
  const sliced = hasMore ? result.slice(0, input.limit) : result;
  const items = sliced.map((row) => ({
    id: row.id,
    username: row.username ?? null,
    name: row.profileName || row.name || row.username || "لاعب طرنيب",
    email: row.email ?? null,
    phone: row.phone ?? null,
    loginMethod: row.loginMethod ?? null,
    role: row.role,
    status: row.status,
    leaderboardHidden: Number(row.leaderboardHidden ?? 0),
    suspensionReason: row.suspensionReason ?? null,
    suspendedAt: row.suspendedAt ?? null,
    createdAt: row.createdAt,
    lastSignedIn: row.lastSignedIn,
    totalXp: Number(row.totalXp ?? 0),
    totalStars: Number(row.totalStars ?? 0),
    solvedPuzzles: Number(row.solvedPuzzles ?? 0),
    totalRounds: Number(row.totalRounds ?? 0),
    isProtectedOwner: isConfiguredOwnerOrAdmin(row, ENV),
  }));

  return {
    items,
    nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
  };
}

async function lockAdminConfigRow(tx: any) {
  await tx.insert(adminGameConfig).values({ id: 1 }).onDuplicateKeyUpdate({ set: { id: 1 } });
  await tx
    .select({ id: adminGameConfig.id })
    .from(adminGameConfig)
    .where(eq(adminGameConfig.id, 1))
    .for("update");
}

async function writeAudit(
  tx: any,
  actorUserId: number,
  targetUserId: number | null,
  action: string,
  details: Record<string, unknown>,
) {
  await tx.insert(adminAuditLogs).values({
    actorUserId,
    targetUserId,
    action,
    details: JSON.stringify(details),
  });
}

async function countActiveAdmins(tx: any): Promise<number> {
  const rows = await tx
    .select({ total: count() })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active")));
  return Number(rows[0]?.total ?? 0);
}

export async function changeAdminUserRole(
  actorUserId: number,
  targetUserId: number,
  role: AdminUserRole,
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1).for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");
    if (target.role === role) return { id: target.id, role: target.role, status: target.status };
    assertCanChangeAdminRole({
      actorUserId,
      targetUserId,
      currentRole: target.role,
      currentStatus: target.status,
      nextRole: role,
      activeAdminCount: await countActiveAdmins(tx),
      isOwner: isConfiguredOwnerOrAdmin(target, ENV),
    });
    await tx.update(users).set({ role }).where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, "user.role_changed", {
      username: target.username ?? null,
      from: target.role,
      to: role,
    });
    return { id: target.id, role, status: target.status };
  });
}

export async function setAdminUserSuspended(
  actorUserId: number,
  targetUserId: number,
  suspended: boolean,
  reason?: string,
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1).for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");
    const nextStatus: AdminUserStatus = suspended ? "suspended" : "active";
    if (target.status === nextStatus) {
      return { id: target.id, role: target.role, status: target.status, suspendedAt: target.suspendedAt };
    }
    assertCanChangeAdminSuspension({
      actorUserId,
      targetUserId,
      currentRole: target.role,
      currentStatus: target.status,
      suspend: suspended,
      activeAdminCount: await countActiveAdmins(tx),
      isOwner: isConfiguredOwnerOrAdmin(target, ENV),
    });
    const suspendedAt = suspended ? new Date() : null;
    const suspensionReason = suspended ? (reason?.trim().slice(0, 300) || null) : null;
    await tx
      .update(users)
      .set({ status: nextStatus, suspendedAt, suspensionReason })
      .where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, suspended ? "user.suspended" : "user.reactivated", {
      username: target.username ?? null,
      reason: suspensionReason,
    });
    return { id: target.id, role: target.role, status: nextStatus, suspendedAt };
  });
}

export async function resetAdminUserPassword(
  actorUserId: number,
  targetUserId: number,
  newPassword: string,
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  const nextHash = await hashPassword(newPassword);
  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1).for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");
    assertCanResetAdminPassword({
      actorUserId,
      targetUserId,
      newPassword,
      isOwner: isConfiguredOwnerOrAdmin(target, ENV),
    });
    await tx.update(users).set({ passwordHash: nextHash }).where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, "user.password_reset", {
      username: target.username ?? null,
      method: "admin_reset",
    });
    return { ok: true, id: target.id } as const;
  });
}

export async function deleteAdminUser(actorUserId: number, targetUserId: number) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1).for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");
    assertCanDeleteAdminUser({
      actorUserId,
      targetUserId,
      currentRole: target.role,
      currentStatus: target.status,
      activeAdminCount: await countActiveAdmins(tx),
      isOwner: isConfiguredOwnerOrAdmin(target, ENV),
    });

    await tx.delete(playerProfiles).where(eq(playerProfiles.userId, targetUserId));
    await tx.delete(customPartners).where(eq(customPartners.userId, targetUserId));
    await tx.delete(playerProgress).where(eq(playerProgress.userId, targetUserId));
    await tx.delete(evolvedPersonas).where(eq(evolvedPersonas.userId, targetUserId));
    await tx.delete(playerCampaign).where(eq(playerCampaign.userId, targetUserId));
    await tx.delete(playerPuzzles).where(eq(playerPuzzles.userId, targetUserId));
    await tx.delete(playerRoundStats).where(eq(playerRoundStats.userId, targetUserId));
    await tx.delete(users).where(eq(users.id, targetUserId));

    await writeAudit(tx, actorUserId, targetUserId, "user.deleted", {
      username: target.username ?? null,
      email: target.email ?? null,
      name: target.name ?? null,
    });
    return { ok: true, id: targetUserId } as const;
  });
}

const MAX_CONFIG_HISTORY_ROWS = 50;

async function pruneConfigHistory(tx: any) {
  const keepRows = await tx
    .select({ id: adminConfigHistory.id })
    .from(adminConfigHistory)
    .orderBy(desc(adminConfigHistory.id))
    .limit(MAX_CONFIG_HISTORY_ROWS);
  if (keepRows.length < MAX_CONFIG_HISTORY_ROWS) return;
  const oldestKeptId = keepRows[keepRows.length - 1]?.id;
  if (typeof oldestKeptId === "number") {
    await tx.delete(adminConfigHistory).where(lt(adminConfigHistory.id, oldestKeptId));
  }
}

export async function updateGameAdminConfig(actorUserId: number, config: GameAdminConfig) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const validated = gameAdminConfigSchema.parse(config);
  await db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const currentRows = await tx
      .select()
      .from(adminGameConfig)
      .where(eq(adminGameConfig.id, 1))
      .limit(1);
    const currentRow = currentRows[0];
    const prevSnapshot = configWithVersionFromRow(currentRow);
    const summary = summarizeConfigDiff(prevSnapshot.config, validated);

    await tx.insert(adminConfigHistory).values({
      configVersion: prevSnapshot.version,
      configJson: JSON.stringify(prevSnapshot.config),
      summary,
      actorUserId,
    });
    await pruneConfigHistory(tx);

    await tx
      .update(adminGameConfig)
      .set({
        configJson: JSON.stringify(validated),
        configVersion: sql`${adminGameConfig.configVersion} + 1`,
        networkRoomsEnabled: Number(validated.features.networkRoomsEnabled),
        customPartnerSyncEnabled: Number(validated.features.customPartnerSyncEnabled),
        customPartnerTrainingEnabled: Number(validated.features.customPartnerTrainingEnabled),
        defaultTargetScore: validated.defaults.targetScore,
        defaultTurnTimerSeconds: validated.defaults.turnTimerSeconds,
        updatedBy: actorUserId,
      })
      .where(eq(adminGameConfig.id, 1));
    await writeAudit(
      tx,
      actorUserId,
      null,
      "game.config_updated",
      { summary, previousVersion: prevSnapshot.version, nextVersion: prevSnapshot.version + 1 },
    );
  });
  invalidateGameAdminConfigCache();
  return getManagedGameAdminConfig();
}

export async function listConfigHistory(limit = 25) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
  return db
    .select({
      id: adminConfigHistory.id,
      configVersion: adminConfigHistory.configVersion,
      summary: adminConfigHistory.summary,
      actorUserId: adminConfigHistory.actorUserId,
      actorName: users.name,
      actorUsername: users.username,
      createdAt: adminConfigHistory.createdAt,
    })
    .from(adminConfigHistory)
    .leftJoin(users, eq(adminConfigHistory.actorUserId, users.id))
    .orderBy(desc(adminConfigHistory.id))
    .limit(safeLimit);
}

export async function rollbackGameAdminConfig(
  actorUserId: number,
  historyId: number,
  reason: string,
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const cleanReason = reason.trim().slice(0, 300);
  if (!cleanReason) {
    throw new AdminActionError("INVALID_INPUT", "يرجى إدخال سبب الاسترجاع.");
  }

  let restoredVersion = 1;
  let restoredConfig: GameAdminConfig = DEFAULT_GAME_ADMIN_CONFIG;

  await db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const targetRows = await tx
      .select()
      .from(adminConfigHistory)
      .where(eq(adminConfigHistory.id, historyId))
      .limit(1);
    const targetRow = targetRows[0];
    if (!targetRow) {
      throw new AdminActionError("NOT_FOUND", "النسخة المطلوبة غير موجودة في سجل الإعدادات.");
    }

    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(targetRow.configJson);
    } catch {
      throw new AdminActionError("INVALID_INPUT", "بيانات النسخة المحفوظة تالفة ولا يمكن استرجاعها.");
    }
    restoredConfig = gameAdminConfigSchema.parse(normalizeGameAdminConfig(parsedRaw));
    restoredVersion = targetRow.configVersion;

    const currentRows = await tx
      .select()
      .from(adminGameConfig)
      .where(eq(adminGameConfig.id, 1))
      .limit(1);
    const prevSnapshot = configWithVersionFromRow(currentRows[0]);

    await tx.insert(adminConfigHistory).values({
      configVersion: prevSnapshot.version,
      configJson: JSON.stringify(prevSnapshot.config),
      summary: `نسخة قبل الاسترجاع إلى v${targetRow.configVersion}`,
      actorUserId,
    });
    await pruneConfigHistory(tx);

    await tx
      .update(adminGameConfig)
      .set({
        configJson: JSON.stringify(restoredConfig),
        configVersion: sql`${adminGameConfig.configVersion} + 1`,
        networkRoomsEnabled: Number(restoredConfig.features.networkRoomsEnabled),
        customPartnerSyncEnabled: Number(restoredConfig.features.customPartnerSyncEnabled),
        customPartnerTrainingEnabled: Number(restoredConfig.features.customPartnerTrainingEnabled),
        defaultTargetScore: restoredConfig.defaults.targetScore,
        defaultTurnTimerSeconds: restoredConfig.defaults.turnTimerSeconds,
        updatedBy: actorUserId,
      })
      .where(eq(adminGameConfig.id, 1));

    await writeAudit(tx, actorUserId, null, "game.config_rolled_back", {
      historyId,
      restoredFromVersion: targetRow.configVersion,
      previousVersion: prevSnapshot.version,
      reason: cleanReason,
    });
  });

  invalidateGameAdminConfigCache();
  const next = await getManagedGameAdminConfigWithVersion();
  return {
    config: next.config,
    version: next.version,
    restoredFromVersion: restoredVersion,
  };
}

export async function listAdminAuditLogs(limit: number) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  return db
    .select({
      id: adminAuditLogs.id,
      actorUserId: adminAuditLogs.actorUserId,
      actorName: users.name,
      actorUsername: users.username,
      targetUserId: adminAuditLogs.targetUserId,
      action: adminAuditLogs.action,
      details: adminAuditLogs.details,
      createdAt: adminAuditLogs.createdAt,
    })
    .from(adminAuditLogs)
    .leftJoin(users, eq(adminAuditLogs.actorUserId, users.id))
    .orderBy(desc(adminAuditLogs.id))
    .limit(limit);
}

// ---------------------------------------------------------------------------
// LiveOps الدفعة 2 — مواسم المتصدرين وتعديل تقدم المشترك
// ---------------------------------------------------------------------------

export interface SeasonTopEntry {
  rank: number;
  displayName: string;
  totalXp: number;
}

export interface LeaderboardSeasonSummary {
  id: number;
  name: string;
  startedAt: Date;
  endedAt: Date | null;
  createdBy: number | null;
  /** لقطة أعلى 25 متصدراً وقت بدء الموسم — أسماء عامة فقط، بلا بريد أو هاتف. */
  topSnapshot: SeasonTopEntry[];
}

/**
 * يبني لقطة الموسم من مدخلات المتصدرين العامة (أسماء + XP فقط).
 * دالة نقية قابلة للاختبار بلا قاعدة بيانات.
 */
export function buildSeasonTopSnapshot(
  entries: ReadonlyArray<{ rank: number; displayName: string; totalXp: number }>,
): SeasonTopEntry[] {
  return entries.slice(0, 25).map((entry) => ({
    rank: Math.max(1, Math.floor(entry.rank) || 1),
    displayName: String(entry.displayName ?? "").trim().slice(0, 60) || "لاعب طرنيب",
    totalXp: Math.max(0, Math.floor(entry.totalXp) || 0),
  }));
}

function parseSeasonSnapshot(json: string | null): SeasonTopEntry[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return buildSeasonTopSnapshot(
      parsed.filter(
        (item): item is { rank: number; displayName: string; totalXp: number } =>
          !!item &&
          typeof item === "object" &&
          typeof (item as { displayName?: unknown }).displayName === "string" &&
          typeof (item as { totalXp?: unknown }).totalXp === "number",
      ),
    );
  } catch {
    return [];
  }
}

export async function listLeaderboardSeasons(limit: number, dbOverride?: DbClient) {
  const db = dbOverride ?? (await getDb());
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
  const rows = await db
    .select()
    .from(adminLeaderboardSeasons)
    .orderBy(desc(adminLeaderboardSeasons.id))
    .limit(safeLimit);
  return rows.map((row): LeaderboardSeasonSummary => ({
    id: row.id,
    name: row.name,
    startedAt: row.startedAt,
    endedAt: row.endedAt ?? null,
    createdBy: row.createdBy ?? null,
    topSnapshot: parseSeasonSnapshot(row.topSnapshotJson),
  }));
}

/**
 * يبدأ موسم متصدرين جديداً: يؤرشف لقطة أعلى 25 متصدراً ظاهراً حالياً،
 * ويغلق الموسم المفتوح السابق، ويفتح موسماً جديداً.
 * **لا يمسح أبداً** `player_progress.totalXp` ولا الإطارات ولا الأوسمة —
 * الموسم أرشفة وعرض فقط، والتقدّم التراكمي يبقى كما هو.
 */
export async function startNewLeaderboardSeason(
  actorUserId: number,
  name: string,
  dbOverride?: DbClient,
): Promise<LeaderboardSeasonSummary> {
  const db = dbOverride ?? (await getDb());
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) throw new AdminActionError("INVALID_INPUT", "اسم الموسم مطلوب.");

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const board = await getGlobalLeaderboard(25, null, tx as unknown as DbClient);
    const snapshot = buildSeasonTopSnapshot(board.entries);
    const now = new Date();
    await tx
      .update(adminLeaderboardSeasons)
      .set({ endedAt: now })
      .where(isNull(adminLeaderboardSeasons.endedAt));
    const created = await tx
      .insert(adminLeaderboardSeasons)
      .values({
        name: cleanName,
        startedAt: now,
        endedAt: null,
        topSnapshotJson: JSON.stringify(snapshot),
        createdBy: actorUserId,
      })
      .$returningId();
    const seasonId = Number(created[0]?.id ?? 0);
    await writeAudit(tx, actorUserId, null, "leaderboard.season_started", {
      seasonId,
      name: cleanName,
      topCount: snapshot.length,
    });
    return {
      id: seasonId,
      name: cleanName,
      startedAt: now,
      endedAt: null,
      createdBy: actorUserId,
      topSnapshot: snapshot,
    };
  });
}

export async function setUserLeaderboardHidden(
  actorUserId: number,
  targetUserId: number,
  hidden: boolean,
  dbOverride?: DbClient,
) {
  const db = dbOverride ?? (await getDb());
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1)
      .for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");
    const nextHidden = hidden ? 1 : 0;
    if (target.leaderboardHidden === nextHidden) {
      return { id: target.id, leaderboardHidden: nextHidden };
    }
    await tx
      .update(users)
      .set({ leaderboardHidden: nextHidden })
      .where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, "user.leaderboard_visibility_changed", {
      username: target.username ?? null,
      hidden,
    });
    return { id: target.id, leaderboardHidden: nextHidden };
  });
}

export type ProgressionAdjustMode = "grant_xp" | "set_xp" | "reset";

export interface ProgressionAdjustment {
  state: ProgressionState;
  beforeXp: number;
  afterXp: number;
}

/**
 * منطق تعديل التقدم النقي (قابل للاختبار بلا قاعدة بيانات):
 * - `grant_xp`: يضيف `amount` إلى totalXp مع سقف `MAX_TOTAL_XP`.
 * - `set_xp`: يعيّن totalXp إلى `amount`.
 * - `reset`: يصفّر totalXp وعدّادات XP اليومية المرتبطة به.
 * لا يمسّ أبداً الأوسمة أو الإطارات أو التحديات المفتوحة.
 */
export function adjustProgressionState(
  current: ProgressionState,
  mode: ProgressionAdjustMode,
  amount?: number,
): ProgressionAdjustment {
  const beforeXp = Math.max(0, Math.floor(current.totalXp) || 0);
  let next: ProgressionState;
  const currentRev = current.adminRevision ?? 0;
  if (mode === "reset") {
    next = {
      ...current,
      totalXp: 0,
      day: current.day ? { ...current.day, xp: 0 } : current.day,
      bests: { ...current.bests, mostXpInDay: 0 },
      adminRevision: currentRev + 1,
    };
  } else {
    if (amount === undefined) {
      throw new AdminActionError("INVALID_INPUT", "قيمة XP مطلوبة لهذا التعديل.");
    }
    const safeAmount = Math.min(100_000, Math.max(0, Math.floor(amount)));
    const afterXp = mode === "grant_xp" ? Math.min(MAX_TOTAL_XP, beforeXp + safeAmount) : safeAmount;
    const shouldBumpRevision = mode === "set_xp" && afterXp < beforeXp;
    next = {
      ...current,
      totalXp: afterXp,
      ...(shouldBumpRevision ? { adminRevision: currentRev + 1 } : {}),
    };
  }
  const validated = ProgressionStateSchema.parse(next);
  return { state: validated, beforeXp, afterXp: validated.totalXp };
}

export interface AdjustUserProgressionInput {
  userId: number;
  mode: ProgressionAdjustMode;
  amount?: number;
  reason: string;
}

export async function adjustUserProgression(
  actorUserId: number,
  input: AdjustUserProgressionInput,
  dbOverride?: DbClient,
) {
  const db = dbOverride ?? (await getDb());
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const reason = input.reason?.trim();
  if (!reason) throw new AdminActionError("INVALID_INPUT", "سبب التعديل مطلوب.");

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const userRows = await tx
      .select()
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1)
      .for("update");
    const target = userRows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");

    const progressRows = await tx
      .select()
      .from(playerProgress)
      .where(eq(playerProgress.userId, input.userId))
      .limit(1)
      .for("update");
    const existing = progressRows[0];
    let current: ProgressionState = createInitialProgression();
    if (existing && typeof existing.data === "string") {
      try {
        const parsed = ProgressionStateSchema.safeParse(JSON.parse(existing.data));
        if (parsed.success) current = parsed.data;
      } catch {
        // صف تقدّم تالف: نبدأ من حالة أولية نظيفة بدلاً من رفض التعديل.
      }
    }

    const { state, beforeXp, afterXp } = adjustProgressionState(current, input.mode, input.amount);
    const data = JSON.stringify(state);
    await tx
      .insert(playerProgress)
      .values({ userId: input.userId, data, totalXp: afterXp })
      .onDuplicateKeyUpdate({ set: { data, totalXp: afterXp } });
    await writeAudit(tx, actorUserId, input.userId, "user.progression_adjusted", {
      username: target.username ?? null,
      mode: input.mode,
      amount: input.amount ?? null,
      beforeXp,
      afterXp,
      reason,
    });
    return { id: input.userId, beforeXp, afterXp, totalXp: afterXp };
  });
}

// ---------------------------------------------------------------------------
// الغرف النشطة — مراقبة وإغلاق إداري (الدفعة 3 — LiveOps)
// ---------------------------------------------------------------------------

export type { ActiveRoomKind, ActiveRoomSummary, ActiveRoomsResult };

export interface CloseActiveRoomInput {
  kind: ActiveRoomKind;
  roomId: string;
  reason: string;
}

export interface CloseActiveRoomResult {
  kind: ActiveRoomKind;
  roomId: string;
  closed: boolean;
}

/**
 * يحلّ البنية الحية للغرف: القيم الممرَّرة (للاختبارات) تتغلب على المسجَّلة
 * عند الإقلاع في `liveRoomInfrastructure`؛ مخزن LAN افتراضيًا هو المفردة
 * المصدَّرة من lan-room-gateway (نفس المثيل الذي يستخدمه السيرفر).
 */
function resolveRoomInfrastructure(
  overrides: Partial<LiveRoomInfrastructure> = {},
): LiveRoomInfrastructure {
  return {
    roomManager: overrides.roomManager ?? liveRoomInfrastructure.roomManager,
    lanRoomStore: overrides.lanRoomStore ?? liveRoomInfrastructure.lanRoomStore ?? lanRoomStore,
    rtcServer: overrides.rtcServer ?? liveRoomInfrastructure.rtcServer,
    lanShortCodes: overrides.lanShortCodes ?? liveRoomInfrastructure.lanShortCodes,
    rtcShortCodes: overrides.rtcShortCodes ?? liveRoomInfrastructure.rtcShortCodes,
  };
}

/**
 * يسرد كل الغرف النشطة عبر الأنواع الثلاثة مع إجماليات حسب النوع.
 * بلا أسرار أبدًا: الملخصات نفسها لا تحمل reconnectToken ولا IP ولا
 * أسرارًا (انظر server/game/active-rooms.ts)؛ وتلميح الرمز القصير هو
 * رمز الاكتشاف العام فقط.
 */
export function listActiveRooms(
  infraOverrides: Partial<LiveRoomInfrastructure> = {},
): ActiveRoomsResult {
  const infra = resolveRoomInfrastructure(infraOverrides);
  const rooms: ActiveRoomSummary[] = [];
  if (infra.roomManager) rooms.push(...infra.roomManager.listActiveRooms());
  if (infra.lanRoomStore) {
    for (const room of infra.lanRoomStore.listActiveRooms()) {
      const hint = infra.lanShortCodes?.codeForRoomId(room.id) ?? undefined;
      rooms.push(hint ? { ...room, shortCodeHint: hint } : room);
    }
  }
  if (infra.rtcServer) {
    for (const room of infra.rtcServer.listActiveRooms()) {
      const hint = infra.rtcShortCodes?.codeForRoomId(room.id) ?? undefined;
      rooms.push(hint ? { ...room, shortCodeHint: hint } : room);
    }
  }
  rooms.sort((a, b) => b.createdAt - a.createdAt);
  const totals = {
    ws: rooms.filter((room) => room.kind === "ws").length,
    lan: rooms.filter((room) => room.kind === "lan").length,
    rtc: rooms.filter((room) => room.kind === "rtc").length,
    total: rooms.length,
  };
  return { rooms, totals };
}

/** إجمالي عدد الغرف النشطة عبر الأنواع الثلاثة (لبوابة حد الإنشاء). */
export function countActiveRooms(
  infraOverrides: Partial<LiveRoomInfrastructure> = {},
): number {
  const infra = resolveRoomInfrastructure(infraOverrides);
  return (
    (infra.roomManager?.roomCount ?? 0) +
    (infra.lanRoomStore?.roomCount ?? 0) +
    (infra.rtcServer?.roomCount ?? 0)
  );
}

/**
 * يغلق غرفة نشطة إداريًا: يتحقق أولاً من وجودها (بلا تدقيق عند الغياب)،
 * ثم يسجّل `room.closed` في سجل التدقيق داخل معاملة، ثم يغلق مقابس
 * الغرفة برسالة عربية ويحذفها. الترتيب مقصود: عند غياب قاعدة البيانات
 * يفشل الإجراء بـ DATABASE_UNAVAILABLE وتبقى الغرفة مفتوحة (آمن
 * للمراجعة) بدل إغلاق بلا أثر تدقيق.
 */
export async function closeActiveRoom(
  actorUserId: number,
  input: CloseActiveRoomInput,
  dbOverride?: DbClient,
  infraOverrides: Partial<LiveRoomInfrastructure> = {},
): Promise<CloseActiveRoomResult> {
  const roomId = input.roomId.trim();
  const reason = input.reason.trim();
  if (!roomId || !reason) {
    throw new AdminActionError("INVALID_INPUT", "معرّف الغرفة وسبب الإغلاق مطلوبان.");
  }
  const infra = resolveRoomInfrastructure(infraOverrides);
  const present = listActiveRooms(infraOverrides).rooms.some(
    (room) => room.kind === input.kind && room.id === roomId,
  );
  if (!present) throw new AdminActionError("NOT_FOUND", "الغرفة غير موجودة.");
  const db = dbOverride ?? (await getDb());
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  await db.transaction(async (tx) => {
    await writeAudit(tx, actorUserId, null, "room.closed", {
      kind: input.kind,
      roomId,
      reason,
    });
  });
  let closed = false;
  if (input.kind === "ws") {
    closed = infra.roomManager?.forceCloseRoom(roomId, ROOM_CLOSED_MESSAGE) ?? false;
  } else if (input.kind === "lan") {
    closed = infra.lanRoomStore?.forceCloseRoom(roomId, ROOM_CLOSED_MESSAGE) ?? false;
    infra.lanShortCodes?.revokeByRoomId(roomId);
  } else {
    closed = infra.rtcServer?.forceCloseRoom(roomId, ROOM_CLOSED_MESSAGE) ?? false;
    infra.rtcShortCodes?.revokeByRoomId(roomId);
  }
  return { kind: input.kind, roomId, closed };
}

// ---------------------------------------------------------------------------
// LiveOps V4 الدفعة 2 — مكتبة الموسيقى الهجينة ومخزن الوسائط
// ---------------------------------------------------------------------------

const MUSIC_CATALOG_CACHE_TTL_MS = 5_000;
let musicCatalogCache: { tracks: PublicMusicTrack[]; fetchedAt: number } | null = null;

export function invalidateMusicCatalogCache(): void {
  musicCatalogCache = null;
}

export function rowToPublicMusicTrack(
  row: typeof adminMusicTracks.$inferSelect,
): PublicMusicTrack {
  const audioUrl =
    row.sourceType === "uploaded" && row.mediaAssetId
      ? `/api/media/${row.mediaAssetId}`
      : row.sourceType === "url" && row.externalUrl && isSafeHttpsUrl(row.externalUrl)
        ? row.externalUrl
        : null;
  return {
    id: row.id,
    title: row.title,
    maqam: row.maqam,
    subtitle: row.subtitle,
    sourceType: row.sourceType,
    audioUrl,
    mediaAssetId: row.mediaAssetId ?? null,
    enabled: row.enabled === 1,
    isDefault: row.isDefault === 1,
    unlockLevel: Math.min(100, Math.max(1, Number(row.unlockLevel) || 1)),
    sortOrder: Math.max(0, Number(row.sortOrder) || 0),
    stageTag: row.stageTag,
  };
}

export async function ensureBuiltinMusicTracksSeeded(db: any): Promise<void> {
  for (const track of DEFAULT_PUBLIC_MUSIC_CATALOG) {
    await db
      .insert(adminMusicTracks)
      .values({
        id: track.id,
        title: track.title,
        maqam: track.maqam,
        subtitle: track.subtitle,
        sourceType: "builtin",
        mediaAssetId: null,
        externalUrl: null,
        enabled: track.enabled ? 1 : 0,
        isDefault: track.isDefault ? 1 : 0,
        unlockLevel: track.unlockLevel,
        sortOrder: track.sortOrder,
        stageTag: track.stageTag,
        updatedBy: null,
      })
      .onDuplicateKeyUpdate({ set: { id: sql`${adminMusicTracks.id}` } });
  }
}

export async function listPublicMusicCatalog(): Promise<PublicMusicTrack[]> {
  const now = Date.now();
  if (musicCatalogCache && now - musicCatalogCache.fetchedAt < MUSIC_CATALOG_CACHE_TTL_MS) {
    return musicCatalogCache.tracks;
  }
  const db = await getDb();
  if (!db) {
    return DEFAULT_PUBLIC_MUSIC_CATALOG.map((t) => ({ ...t }));
  }
  try {
    await ensureBuiltinMusicTracksSeeded(db);
    const rows = await db
      .select()
      .from(adminMusicTracks)
      .orderBy(asc(adminMusicTracks.sortOrder), asc(adminMusicTracks.id));
    const enabledTracks = rows
      .map(rowToPublicMusicTrack)
      .filter((t) => t.enabled);
    const tracks = enabledTracks.length > 0
      ? enabledTracks
      : [{ ...DEFAULT_PUBLIC_MUSIC_CATALOG[0] }];
    musicCatalogCache = { tracks, fetchedAt: now };
    return tracks;
  } catch {
    return DEFAULT_PUBLIC_MUSIC_CATALOG.map((t) => ({ ...t }));
  }
}

export async function listAdminMusicTracks(): Promise<PublicMusicTrack[]> {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  await ensureBuiltinMusicTracksSeeded(db);
  const rows = await db
    .select()
    .from(adminMusicTracks)
    .orderBy(asc(adminMusicTracks.sortOrder), asc(adminMusicTracks.id));
  return rows.map(rowToPublicMusicTrack);
}

export interface CreateAdminMusicTrackInput {
  title: string;
  maqam: string;
  subtitle: string;
  sourceType: "uploaded" | "url";
  mediaAssetId?: string | null;
  externalUrl?: string | null;
  enabled: boolean;
  isDefault: boolean;
  unlockLevel: number;
  sortOrder: number;
  stageTag: "any" | "home" | "match" | "tension";
}

export async function createAdminMusicTrack(
  actorUserId: number,
  input: CreateAdminMusicTrackInput,
): Promise<PublicMusicTrack> {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const title = input.title.trim().slice(0, 80);
  if (!title) throw new AdminActionError("INVALID_INPUT", "عنوان المقطوعة مطلوب.");
  const maqam = input.maqam.trim().slice(0, 80) || "موسيقى مضافة";
  const subtitle = input.subtitle.trim().slice(0, 160);
  const unlockLevel = Math.min(100, Math.max(1, Math.floor(input.unlockLevel)));
  const sortOrder = Math.min(9999, Math.max(0, Math.floor(input.sortOrder)));

  let mediaAssetId: string | null = null;
  let externalUrl: string | null = null;
  if (input.sourceType === "uploaded") {
    const candidateId = input.mediaAssetId?.trim() ?? "";
    if (!candidateId) {
      throw new AdminActionError("INVALID_INPUT", "يجب اختيار ملف صوتي مرفوع للمقطوعة.");
    }
    const assetRows = await db
      .select()
      .from(adminMediaAssets)
      .where(and(eq(adminMediaAssets.id, candidateId), eq(adminMediaAssets.category, "music")))
      .limit(1);
    if (!assetRows[0]) {
      throw new AdminActionError("NOT_FOUND", "الملف الصوتي المرفوع غير موجود في مخزن الموسيقى.");
    }
    mediaAssetId = candidateId;
  } else {
    const candidateUrl = input.externalUrl?.trim() ?? "";
    if (!isSafeHttpsUrl(candidateUrl)) {
      throw new AdminActionError("INVALID_INPUT", "رابط المقطوعة الخارجية يجب أن يبدأ بـ https:// ويكون آمنًا.");
    }
    externalUrl = candidateUrl;
  }

  const trackId = `custom-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
  const effectiveDefault = input.isDefault && input.enabled;

  await db.transaction(async (tx: any) => {
    await lockAdminConfigRow(tx);
    await ensureBuiltinMusicTracksSeeded(tx);
    if (effectiveDefault) {
      await tx.update(adminMusicTracks).set({ isDefault: 0 });
    }
    await tx.insert(adminMusicTracks).values({
      id: trackId,
      title,
      maqam,
      subtitle,
      sourceType: input.sourceType,
      mediaAssetId,
      externalUrl,
      enabled: input.enabled ? 1 : 0,
      isDefault: effectiveDefault ? 1 : 0,
      unlockLevel,
      sortOrder,
      stageTag: input.stageTag,
      updatedBy: actorUserId,
    });
    await writeAudit(tx, actorUserId, null, "music.created", {
      trackId,
      title,
      sourceType: input.sourceType,
      mediaAssetId,
      stageTag: input.stageTag,
    });
  });

  invalidateMusicCatalogCache();
  const rows = await db.select().from(adminMusicTracks).where(eq(adminMusicTracks.id, trackId)).limit(1);
  return rowToPublicMusicTrack(rows[0]!);
}

export interface UpdateAdminMusicTrackInput {
  id: string;
  title?: string;
  maqam?: string;
  subtitle?: string;
  enabled?: boolean;
  isDefault?: boolean;
  unlockLevel?: number;
  sortOrder?: number;
  stageTag?: "any" | "home" | "match" | "tension";
  mediaAssetId?: string | null;
  externalUrl?: string | null;
}

export async function updateAdminMusicTrack(
  actorUserId: number,
  input: UpdateAdminMusicTrackInput,
): Promise<PublicMusicTrack> {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  await db.transaction(async (tx: any) => {
    await lockAdminConfigRow(tx);
    await ensureBuiltinMusicTracksSeeded(tx);
    const existingRows = await tx
      .select()
      .from(adminMusicTracks)
      .where(eq(adminMusicTracks.id, input.id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new AdminActionError("NOT_FOUND", "المقطوعة غير موجودة.");

    const nextEnabled = input.enabled !== undefined ? input.enabled : existing.enabled === 1;
    if (!nextEnabled) {
      const otherEnabledRows = await tx
        .select({ total: count() })
        .from(adminMusicTracks)
        .where(and(eq(adminMusicTracks.enabled, 1), ne(adminMusicTracks.id, input.id)));
      if (Number(otherEnabledRows[0]?.total ?? 0) === 0) {
        throw new AdminActionError("INVALID_INPUT", "يجب إبقاء مقطوعة موسيقية واحدة مفعّلة على الأقل.");
      }
    }

    const patch: Partial<typeof adminMusicTracks.$inferInsert> = {
      updatedBy: actorUserId,
    };
    if (input.title !== undefined) {
      const t = input.title.trim().slice(0, 80);
      if (!t) throw new AdminActionError("INVALID_INPUT", "عنوان المقطوعة لا يمكن أن يكون فارغًا.");
      patch.title = t;
    }
    if (input.maqam !== undefined) patch.maqam = input.maqam.trim().slice(0, 80);
    if (input.subtitle !== undefined) patch.subtitle = input.subtitle.trim().slice(0, 160);
    if (input.unlockLevel !== undefined) patch.unlockLevel = Math.min(100, Math.max(1, Math.floor(input.unlockLevel)));
    if (input.sortOrder !== undefined) patch.sortOrder = Math.min(9999, Math.max(0, Math.floor(input.sortOrder)));
    if (input.stageTag !== undefined) patch.stageTag = input.stageTag;
    patch.enabled = nextEnabled ? 1 : 0;

    if (existing.sourceType === "uploaded" && input.mediaAssetId) {
      const assetRows = await tx
        .select()
        .from(adminMediaAssets)
        .where(and(eq(adminMediaAssets.id, input.mediaAssetId), eq(adminMediaAssets.category, "music")))
        .limit(1);
      if (!assetRows[0]) {
        throw new AdminActionError("NOT_FOUND", "الملف الصوتي البديل غير موجود.");
      }
      patch.mediaAssetId = input.mediaAssetId;
    }
    if (existing.sourceType === "url" && input.externalUrl !== undefined) {
      const urlVal = input.externalUrl?.trim() ?? "";
      if (!isSafeHttpsUrl(urlVal)) {
        throw new AdminActionError("INVALID_INPUT", "رابط المقطوعة الخارجية يجب أن يبدأ بـ https://.");
      }
      patch.externalUrl = urlVal;
    }

    const wantsDefault = input.isDefault !== undefined ? input.isDefault : existing.isDefault === 1;
    if (wantsDefault && nextEnabled) {
      await tx.update(adminMusicTracks).set({ isDefault: 0 }).where(ne(adminMusicTracks.id, input.id));
      patch.isDefault = 1;
    } else if (!nextEnabled && existing.isDefault === 1) {
      patch.isDefault = 0;
      const replacements = await tx
        .select({ id: adminMusicTracks.id })
        .from(adminMusicTracks)
        .where(and(eq(adminMusicTracks.enabled, 1), ne(adminMusicTracks.id, input.id)))
        .orderBy(asc(adminMusicTracks.sortOrder), asc(adminMusicTracks.id))
        .limit(1);
      if (replacements[0]) {
        await tx
          .update(adminMusicTracks)
          .set({ isDefault: 1 })
          .where(eq(adminMusicTracks.id, replacements[0].id));
      }
    } else if (input.isDefault === false) {
      patch.isDefault = 0;
    }

    await tx.update(adminMusicTracks).set(patch).where(eq(adminMusicTracks.id, input.id));
    await writeAudit(tx, actorUserId, null, "music.updated", {
      trackId: input.id,
      title: patch.title ?? existing.title,
      enabled: nextEnabled,
      isDefault: patch.isDefault === 1,
      stageTag: patch.stageTag ?? existing.stageTag,
    });
  });

  invalidateMusicCatalogCache();
  const rows = await db.select().from(adminMusicTracks).where(eq(adminMusicTracks.id, input.id)).limit(1);
  return rowToPublicMusicTrack(rows[0]!);
}

export async function deleteAdminMusicTrack(actorUserId: number, trackId: string) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  let configPatched = false;

  await db.transaction(async (tx: any) => {
    await lockAdminConfigRow(tx);
    await ensureBuiltinMusicTracksSeeded(tx);
    const existingRows = await tx
      .select()
      .from(adminMusicTracks)
      .where(eq(adminMusicTracks.id, trackId))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) throw new AdminActionError("NOT_FOUND", "المقطوعة غير موجودة.");
    if (existing.sourceType === "builtin") {
      throw new AdminActionError("INVALID_INPUT", "لا يمكن حذف المقطوعات المدمجة؛ يمكنك تعطيلها بدلًا من ذلك.");
    }
    if (existing.enabled === 1) {
      const otherEnabledRows = await tx
        .select({ total: count() })
        .from(adminMusicTracks)
        .where(and(eq(adminMusicTracks.enabled, 1), ne(adminMusicTracks.id, trackId)));
      if (Number(otherEnabledRows[0]?.total ?? 0) === 0) {
        throw new AdminActionError("INVALID_INPUT", "لا يمكن حذف آخر مقطوعة مفعّلة.");
      }
    }

    await tx.delete(adminMusicTracks).where(eq(adminMusicTracks.id, trackId));

    if (existing.isDefault === 1) {
      const replacements = await tx
        .select({ id: adminMusicTracks.id })
        .from(adminMusicTracks)
        .where(eq(adminMusicTracks.enabled, 1))
        .orderBy(asc(adminMusicTracks.sortOrder), asc(adminMusicTracks.id))
        .limit(1);
      if (replacements[0]) {
        await tx
          .update(adminMusicTracks)
          .set({ isDefault: 1 })
          .where(eq(adminMusicTracks.id, replacements[0].id));
      }
    }

    // تنظيف أي إشارة للمقطوعة المحذوفة في إعدادات اللعبة (الافتراضية أو توجيه المراحل)
    const cfgRows = await tx.select().from(adminGameConfig).where(eq(adminGameConfig.id, 1)).limit(1);
    const cfg = configFromRow(cfgRows[0]);
    let dirty = false;
    if (cfg.defaults.musicTrack === trackId) {
      cfg.defaults.musicTrack = "cafe-nights";
      dirty = true;
    }
    if (cfg.audio.stageMusicRouting.homeTrackId === trackId) {
      cfg.audio.stageMusicRouting.homeTrackId = null;
      dirty = true;
    }
    if (cfg.audio.stageMusicRouting.matchTrackId === trackId) {
      cfg.audio.stageMusicRouting.matchTrackId = null;
      dirty = true;
    }
    if (cfg.audio.stageMusicRouting.tensionTrackId === trackId) {
      cfg.audio.stageMusicRouting.tensionTrackId = null;
      dirty = true;
    }
    if (dirty) {
      configPatched = true;
      await tx
        .update(adminGameConfig)
        .set({
          configJson: JSON.stringify(cfg),
          configVersion: sql`${adminGameConfig.configVersion} + 1`,
          updatedBy: actorUserId,
        })
        .where(eq(adminGameConfig.id, 1));
    }

    await writeAudit(tx, actorUserId, null, "music.deleted", {
      trackId,
      title: existing.title,
      sourceType: existing.sourceType,
    });
  });

  invalidateMusicCatalogCache();
  if (configPatched) invalidateGameAdminConfigCache();
  return { ok: true, id: trackId } as const;
}

export async function listAdminMediaAssets(category?: MediaAssetCategory) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const rows = category
    ? await db
        .select()
        .from(adminMediaAssets)
        .where(eq(adminMediaAssets.category, category))
        .orderBy(desc(adminMediaAssets.createdAt))
    : await db.select().from(adminMediaAssets).orderBy(desc(adminMediaAssets.createdAt));

  let totalBytes = 0;
  const items = rows.map((row) => {
    totalBytes += Number(row.sizeBytes) || 0;
    return {
      id: row.id,
      category: row.category,
      originalName: row.originalName,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      uploadedBy: row.uploadedBy,
      createdAt: row.createdAt,
      url: `/api/media/${row.id}`,
    };
  });
  return { items, totalBytes };
}

export async function deleteAdminMediaAsset(actorUserId: number, assetId: string) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  let storagePath = "";
  let configPatched = false;

  await db.transaction(async (tx: any) => {
    await lockAdminConfigRow(tx);
    const assetRows = await tx
      .select()
      .from(adminMediaAssets)
      .where(eq(adminMediaAssets.id, assetId))
      .limit(1);
    const asset = assetRows[0];
    if (!asset) throw new AdminActionError("NOT_FOUND", "الملف غير موجود في مكتبة الوسائط.");
    storagePath = asset.storagePath;

    const referencingTracks = await tx
      .select({ id: adminMusicTracks.id, title: adminMusicTracks.title })
      .from(adminMusicTracks)
      .where(eq(adminMusicTracks.mediaAssetId, assetId))
      .limit(1);
    if (referencingTracks[0]) {
      throw new AdminActionError(
        "CONFLICT",
        `هذا الملف مستخدم في المقطوعة «${referencingTracks[0].title}» — احذف المقطوعة أو غيّر ملفها أولًا.`,
      );
    }

    const mediaUrl = `/api/media/${assetId}`;
    const cfgRows = await tx.select().from(adminGameConfig).where(eq(adminGameConfig.id, 1)).limit(1);
    const cfg = configFromRow(cfgRows[0]);
    let dirty = false;

    for (const cueId of SFX_CUE_IDS) {
      const ov = cfg.audio.sfxOverrides[cueId];
      if (ov && (ov.mediaAssetId === assetId || ov.customUrl === mediaUrl)) {
        cfg.audio.sfxOverrides[cueId] = {
          ...ov,
          customUrl: null,
          mediaAssetId: null,
        };
        dirty = true;
      }
    }
    if (cfg.ui.home.customLogoUrl === mediaUrl) {
      cfg.ui.home.customLogoUrl = null;
      dirty = true;
    }
    if (cfg.ui.home.customBackdropUrl === mediaUrl) {
      cfg.ui.home.customBackdropUrl = null;
      dirty = true;
    }
    if (cfg.ui.bootSplash.customLogoUrl === mediaUrl) {
      cfg.ui.bootSplash.customLogoUrl = null;
      dirty = true;
    }
    for (const key of CARD_BACK_IDS) {
      const ov = cfg.progression.cosmeticCustomization.cardBackArtOverrides[key];
      if (ov && ov.customImageUrl === mediaUrl) {
        cfg.progression.cosmeticCustomization.cardBackArtOverrides[key] = {
          ...ov,
          customImageUrl: null,
        };
        dirty = true;
      }
    }
    for (const id of CORE_PERSONA_IDS) {
      const ov = cfg.content.personas.overrides[id];
      if (ov && ov.customAvatarUrl === mediaUrl) {
        cfg.content.personas.overrides[id] = {
          ...ov,
          customAvatarUrl: null,
        };
        dirty = true;
      }
    }
    if (dirty) {
      configPatched = true;
      await tx
        .update(adminGameConfig)
        .set({
          configJson: JSON.stringify(cfg),
          configVersion: sql`${adminGameConfig.configVersion} + 1`,
          updatedBy: actorUserId,
        })
        .where(eq(adminGameConfig.id, 1));
    }

    await tx.delete(adminMediaAssets).where(eq(adminMediaAssets.id, assetId));
    await writeAudit(tx, actorUserId, null, "media.deleted", {
      assetId,
      category: asset.category,
      originalName: asset.originalName,
    });
  });

  if (storagePath) {
    await deleteMediaFile(resolveMediaStorageRoot(), storagePath).catch(() => undefined);
  }
  invalidateMediaAssetCache(assetId);
  if (configPatched) invalidateGameAdminConfigCache();
  return { ok: true, id: assetId } as const;
}
