import crypto from "crypto";
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, like, lt, ne, or, sql } from "drizzle-orm";
import { serverChatSemanticClassifier } from "./chat-semantic-classifier";
import { clearTelemetrySummaryCache } from "./telemetry-db";
import { clearCrashSummaryCache } from "./crash-telemetry-db";
import { distributeSeasonClosureRewards } from "./seasons-db";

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
  playerGrants,
  playerInboxMessages,
  playerProfiles,
  playerProgress,
  playerPuzzles,
  playerRoundStats,
  seasonScores,
  users,
} from "../drizzle/schema";
import {
  GRANTABLE_REWARD_IDS,
  escapeCsvCell,
  type GrantableRewardId,
  type UserRole,
} from "../shared/admin-rbac";
import {
  APP_THEME_IDS,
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
  getMediaAssetCacheStats,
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
import { getLevelBucketXpThresholds, levelFromXp } from "../lib/tarneeb/progression/xp";

export type AdminUserRole = UserRole;
export type AdminUserStatus = "active" | "suspended";

export type AdminActionErrorCode =
  | "DATABASE_UNAVAILABLE"
  | "NOT_FOUND"
  | "FORBIDDEN"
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
  actorRole?: AdminUserRole;
  targetUserId: number;
  currentRole: AdminUserRole;
  currentStatus: AdminUserStatus;
  nextRole: AdminUserRole;
  activeAdminCount: number;
  isOwner?: boolean;
}): void {
  if (input.actorRole && input.actorRole !== "admin") {
    throw new AdminActionError("FORBIDDEN", "تغيير الصلاحيات متاح للمشرف العام فقط.");
  }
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
  actorRole?: AdminUserRole;
  targetUserId: number;
  currentRole: AdminUserRole;
  currentStatus: AdminUserStatus;
  suspend: boolean;
  activeAdminCount: number;
  isOwner?: boolean;
}): void {
  if (
    input.actorRole === "moderator" &&
    (input.currentRole === "admin" || input.currentRole === "moderator")
  ) {
    throw new AdminActionError("FORBIDDEN", "لا يملك المراقب صلاحية إيقاف أو تفعيل المشرفين أو المراقبين.");
  }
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
  actorRole?: AdminUserRole;
  targetUserId: number;
  currentRole: AdminUserRole;
  currentStatus: AdminUserStatus;
  activeAdminCount: number;
  isOwner?: boolean;
}): void {
  if (input.actorRole && input.actorRole !== "admin") {
    throw new AdminActionError("FORBIDDEN", "حذف الحسابات متاح للمشرف العام فقط.");
  }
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

/** كاش خفيف في الذاكرة لإعدادات اللعبة العامة (TTL = 15 ثانية مع إبطال فوري وتوحيد الطلبات المتزامنة). */
const GAME_CONFIG_CACHE_TTL_MS = 15_000;

interface CachedGameConfig extends GameAdminConfigWithVersion {
  fetchedAt: number;
}

let gameConfigCache: CachedGameConfig | null = null;
let gameConfigInFlight: Promise<GameAdminConfigWithVersion> | null = null;
let gameConfigCacheGeneration = 0;

/** يُصفَّر فوراً عند أي تحديث للإعدادات، وللاستخدام في الاختبارات. */
export function invalidateGameAdminConfigCache(): void {
  gameConfigCacheGeneration += 1;
  gameConfigCache = null;
  gameConfigInFlight = null;
}

/** للاختبارات فقط: يزرع إعدادات في الكاش دون قاعدة بيانات. */
export function setGameAdminConfigCacheForTests(config: GameAdminConfig, version = 1): void {
  gameConfigCacheGeneration += 1;
  gameConfigCache = { config, version, updatedAt: null, fetchedAt: Date.now() };
  gameConfigInFlight = null;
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
  if (!managed && gameConfigInFlight) {
    return gameConfigInFlight;
  }
  const gen = gameConfigCacheGeneration;
  const loader = (async () => {
    const db = await getDb();
    if (!db) {
      if (managed) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
      return { config: DEFAULT_GAME_ADMIN_CONFIG, version: 1, updatedAt: null };
    }
    const rows = await db.select().from(adminGameConfig).where(eq(adminGameConfig.id, 1)).limit(1);
    const result = configWithVersionFromRow(rows[0]);
    if (gen === gameConfigCacheGeneration) {
      gameConfigCache = { ...result, fetchedAt: Date.now() };
    }
    return result;
  })();
  if (!managed) {
    gameConfigInFlight = loader.finally(() => {
      if (gameConfigInFlight === loader) gameConfigInFlight = null;
    });
    return gameConfigInFlight;
  }
  return loader;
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

export interface AdminAnalytics {
  dau: number;
  wau: number;
  mau: number;
  mutedUsersCount: number;
  roleBreakdown: { user: number; moderator: number; admin: number };
  signupsLast14Days: Array<{ date: string; count: number }>;
  levelBuckets: Array<{ range: string; count: number }>;
  activeGrantsCount: number;
  totalMessagesSent: number;
  claimedGiftsCount: number;
  pendingGiftsCount: number;
}

const ADMIN_OVERVIEW_CACHE_TTL_MS = 20_000;
const ADMIN_ANALYTICS_CACHE_TTL_MS = 30_000;

let adminOverviewCache: { data: AdminOverview; fetchedAt: number } | null = null;
let adminOverviewInFlight: Promise<AdminOverview> | null = null;
let adminAnalyticsCache: { data: AdminAnalytics; fetchedAt: number } | null = null;
let adminAnalyticsInFlight: Promise<AdminAnalytics> | null = null;
let adminStatsCacheGeneration = 0;

/** يُصفّر كاش ملخص اللوحة والتحليلات فور أي تعديل إداري أو تفريغ يدوي. */
export function invalidateAdminStatsCache(): void {
  adminStatsCacheGeneration += 1;
  adminOverviewCache = null;
  adminOverviewInFlight = null;
  adminAnalyticsCache = null;
  adminAnalyticsInFlight = null;
}

export async function getAdminOverview(): Promise<AdminOverview> {
  const now = Date.now();
  if (adminOverviewCache && now - adminOverviewCache.fetchedAt < ADMIN_OVERVIEW_CACHE_TTL_MS) {
    return adminOverviewCache.data;
  }
  if (adminOverviewInFlight) {
    return adminOverviewInFlight;
  }
  const gen = adminStatsCacheGeneration;
  const loader = (async (): Promise<AdminOverview> => {
    const db = await getDb();
    if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [
      userSummaryRows,
      roundRows,
      puzzleRows,
      partnerRows,
      topXpRows,
    ] = await Promise.all([
      db
        .select({
          total: count(),
          active: sql<number>`coalesce(sum(case when ${users.status} = 'active' then 1 else 0 end), 0)`,
          suspended: sql<number>`coalesce(sum(case when ${users.status} = 'suspended' then 1 else 0 end), 0)`,
          admins: sql<number>`coalesce(sum(case when ${users.role} = 'admin' and ${users.status} = 'active' then 1 else 0 end), 0)`,
          recent: sql<number>`coalesce(sum(case when ${users.lastSignedIn} >= ${sevenDaysAgo} then 1 else 0 end), 0)`,
        })
        .from(users),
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

    const userSummary = userSummaryRows[0];
    const top = topXpRows[0];
    const data: AdminOverview = {
      totalUsers: Number(userSummary?.total ?? 0),
      activeUsers: Number(userSummary?.active ?? 0),
      suspendedUsers: Number(userSummary?.suspended ?? 0),
      adminCount: Number(userSummary?.admins ?? 0),
      activeLast7Days: Number(userSummary?.recent ?? 0),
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
    if (gen === adminStatsCacheGeneration) {
      adminOverviewCache = { data, fetchedAt: Date.now() };
    }
    return data;
  })();
  adminOverviewInFlight = loader.finally(() => {
    if (adminOverviewInFlight === loader) adminOverviewInFlight = null;
  });
  return adminOverviewInFlight;
}

export async function getAdminOverviewFresh(): Promise<AdminOverview> {
  adminOverviewCache = null;
  adminOverviewInFlight = null;
  return getAdminOverview();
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
      tokenVersion: users.tokenVersion,
      leaderboardHidden: users.leaderboardHidden,
      suspensionReason: users.suspensionReason,
      suspendedAt: users.suspendedAt,
      suspendedUntil: users.suspendedUntil,
      chatMutedUntil: users.chatMutedUntil,
      chatMuteReason: users.chatMuteReason,
      adminNotes: users.adminNotes,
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

  const grantCounts = new Map<number, number>();
  if (sliced.length > 0) {
    const pageIds = sliced.map((row) => row.id);
    const now = new Date();
    try {
      const activeGrantRows = await db
        .select({
          userId: playerGrants.userId,
          total: count(),
        })
        .from(playerGrants)
        .where(
          and(
            inArray(playerGrants.userId, pageIds),
            isNull(playerGrants.revokedAt),
            or(isNull(playerGrants.expiresAt), gt(playerGrants.expiresAt, now)),
          ),
        )
        .groupBy(playerGrants.userId);
      for (const row of activeGrantRows) {
        grantCounts.set(row.userId, Number(row.total ?? 0));
      }
    } catch {
      // تخطي عدّاد المنح إذا كان جدول الترحيل قيد التطبيق.
    }
  }

  const items = sliced.map((row) => ({
    id: row.id,
    username: row.username ?? null,
    name: row.profileName || row.name || row.username || "لاعب طرنيب",
    email: row.email ?? null,
    phone: row.phone ?? null,
    loginMethod: row.loginMethod ?? null,
    role: row.role,
    status: row.status,
    tokenVersion: Number(row.tokenVersion ?? 1),
    leaderboardHidden: Number(row.leaderboardHidden ?? 0),
    suspensionReason: row.suspensionReason ?? null,
    suspendedAt: row.suspendedAt ?? null,
    suspendedUntil: row.suspendedUntil ?? null,
    chatMutedUntil: row.chatMutedUntil ?? null,
    chatMuteReason: row.chatMuteReason ?? null,
    adminNotes: row.adminNotes ?? null,
    activeGrantsCount: grantCounts.get(row.id) ?? 0,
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
  invalidateAdminStatsCache();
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
  options?: { durationHours?: number | null; actorRole?: AdminUserRole },
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  const durationHours = options?.durationHours;
  if (
    suspended &&
    durationHours !== undefined &&
    durationHours !== null &&
    (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 8760)
  ) {
    throw new AdminActionError("INVALID_INPUT", "مدة الإيقاف يجب أن تكون بين ساعة واحدة و8760 ساعة.");
  }

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1).for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");
    assertCanChangeAdminSuspension({
      actorUserId,
      actorRole: options?.actorRole,
      targetUserId,
      currentRole: target.role,
      currentStatus: target.status,
      suspend: suspended,
      activeAdminCount: await countActiveAdmins(tx),
      isOwner: isConfiguredOwnerOrAdmin(target, ENV),
    });
    const nextStatus: AdminUserStatus = suspended ? "suspended" : "active";
    if (target.status === nextStatus && !suspended) {
      return {
        id: target.id,
        role: target.role,
        status: target.status,
        suspendedAt: target.suspendedAt,
        suspendedUntil: target.suspendedUntil,
      };
    }
    if (target.status === nextStatus && suspended && durationHours === undefined && !reason?.trim()) {
      return {
        id: target.id,
        role: target.role,
        status: target.status,
        suspendedAt: target.suspendedAt,
        suspendedUntil: target.suspendedUntil,
      };
    }
    const now = new Date();
    const suspendedAt = suspended ? now : null;
    const suspendedUntil =
      suspended && typeof durationHours === "number"
        ? new Date(now.getTime() + durationHours * 3600_000)
        : null;
    const suspensionReason = suspended ? (reason?.trim().slice(0, 300) || null) : null;
    await tx
      .update(users)
      .set({
        status: nextStatus,
        suspendedAt,
        suspendedUntil,
        suspensionReason,
        ...(suspended ? { tokenVersion: sql`${users.tokenVersion} + 1` } : {}),
      })
      .where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, suspended ? "user.suspended" : "user.reactivated", {
      username: target.username ?? null,
      reason: suspensionReason,
      durationHours: suspended ? (durationHours ?? null) : null,
      suspendedUntil: suspendedUntil ? suspendedUntil.toISOString() : null,
    });
    return { id: target.id, role: target.role, status: nextStatus, suspendedAt, suspendedUntil };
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
    await tx
      .update(users)
      .set({
        passwordHash: nextHash,
        tokenVersion: sql`${users.tokenVersion} + 1`,
      })
      .where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, "user.password_reset", {
      username: target.username ?? null,
      method: "admin_reset",
      sessionsRevoked: true,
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
    await tx.delete(playerGrants).where(eq(playerGrants.userId, targetUserId));
    await tx.delete(playerInboxMessages).where(eq(playerInboxMessages.userId, targetUserId));
    try {
      await tx.delete(seasonScores).where(eq(seasonScores.userId, targetUserId));
    } catch {
      // تجاهل آمن لقواعد الاختبار الوهمية التي لا تحتوي جدول المواسم.
    }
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

function applyLobbyConfigHotReload(next: GameAdminConfig): void {
  liveRoomInfrastructure.onLobbyConfigUpdated?.(next);
  const simulator = liveRoomInfrastructure.lobbySimulator;
  if (!simulator) return;
  if (next.features.livingLobbyEnabled) {
    simulator.applyConfig(next.lobbySimulation);
    simulator.start?.();
  } else {
    simulator.applyConfig({ ...next.lobbySimulation, simulationEnabled: false });
    simulator.stop?.();
  }
}

export async function updateGameAdminConfig(
  actorUserId: number,
  config: GameAdminConfig,
  options?: { expectedVersion?: number },
) {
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
    if (
      typeof options?.expectedVersion === "number" &&
      prevSnapshot.version !== options.expectedVersion
    ) {
      throw new AdminActionError(
        "CONFLICT",
        `تم تعديل الإعدادات من مشرف آخر (النسخة الحالية ${prevSnapshot.version}). يرجى التحديث ثم إعادة الحفظ.`,
      );
    }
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
  const next = await getManagedGameAdminConfig();
  applyLobbyConfigHotReload(next);
  return next;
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
  applyLobbyConfigHotReload(next.config);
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

  let previousOpen: { id: number; name: string } | null = null;
  const createdSeason = await db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    try {
      const openRows = await tx
        .select({ id: adminLeaderboardSeasons.id, name: adminLeaderboardSeasons.name })
        .from(adminLeaderboardSeasons)
        .where(isNull(adminLeaderboardSeasons.endedAt))
        .orderBy(desc(adminLeaderboardSeasons.id))
        .limit(1);
      if (openRows[0]?.id && openRows[0]?.name) {
        previousOpen = { id: Number(openRows[0].id), name: String(openRows[0].name) };
      }
    } catch {
      previousOpen = null;
    }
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

  if (previousOpen) {
    const closing = previousOpen as { id: number; name: string };
    try {
      const result = await distributeSeasonClosureRewards(
        {
          closedSeasonId: closing.id,
          closedSeasonName: closing.name,
          actorUserId,
        },
        db,
      );
      if (result.topSnapshot.length > 0) {
        await db
          .update(adminLeaderboardSeasons)
          .set({ topSnapshotJson: JSON.stringify(result.topSnapshot) })
          .where(eq(adminLeaderboardSeasons.id, closing.id));
      }
    } catch {
      // لا يُفشل بدء الموسم الجديد إذا لم يتوفر جدول season_scores في بيئة اختبار وهمية.
    }
  }

  return createdSeason;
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
    lobbySimulator: overrides.lobbySimulator ?? liveRoomInfrastructure.lobbySimulator,
    onLobbyConfigUpdated:
      overrides.onLobbyConfigUpdated ?? liveRoomInfrastructure.onLobbyConfigUpdated,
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
  if (infra.lobbySimulator) {
    rooms.push(...infra.lobbySimulator.listAdminSimulatedRooms());
  }
  rooms.sort((a, b) => b.createdAt - a.createdAt);
  const ws = rooms.filter((room) => room.kind === "ws" && !room.isSimulated).length;
  const lan = rooms.filter((room) => room.kind === "lan").length;
  const rtc = rooms.filter((room) => room.kind === "rtc").length;
  const simulated = rooms.filter((room) => room.isSimulated === true).length;
  const totals = {
    ws,
    lan,
    rtc,
    simulated,
    total: ws + lan + rtc,
  };
  return { rooms, totals };
}

/** إجمالي عدد الغرف النشطة الحقيقية عبر الأنواع الثلاثة (لبوابة حد الإنشاء — يستبعد المحاكاة). */
export function countActiveRooms(
  infraOverrides: Partial<LiveRoomInfrastructure> = {},
): number {
  const infra = resolveRoomInfrastructure(infraOverrides);
  const realWsCount = infra.roomManager
    ? infra.roomManager.listActiveRooms().filter((room) => !room.isSimulated).length
    : 0;
  return (
    realWsCount +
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
  const target = listActiveRooms(infraOverrides).rooms.find(
    (room) => room.kind === input.kind && room.id === roomId,
  );
  if (!target) throw new AdminActionError("NOT_FOUND", "الغرفة غير موجودة.");
  if (target.isSimulated) {
    throw new AdminActionError(
      "INVALID_INPUT",
      "الغرف المحاكاة تُدار عبر إعدادات الحد الأدنى والأقصى ولا تُغلق يدويًا.",
    );
  }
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

const MUSIC_CATALOG_CACHE_TTL_MS = 15_000;
let musicCatalogCache: { tracks: PublicMusicTrack[]; fetchedAt: number } | null = null;
let musicCatalogInFlight: Promise<PublicMusicTrack[]> | null = null;
let musicCatalogCacheGeneration = 0;

export function invalidateMusicCatalogCache(): void {
  musicCatalogCacheGeneration += 1;
  musicCatalogCache = null;
  musicCatalogInFlight = null;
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
  if (musicCatalogInFlight) {
    return musicCatalogInFlight;
  }
  const gen = musicCatalogCacheGeneration;
  const loader = (async () => {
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
      if (gen === musicCatalogCacheGeneration) {
        musicCatalogCache = { tracks, fetchedAt: Date.now() };
      }
      return tracks;
    } catch {
      return DEFAULT_PUBLIC_MUSIC_CATALOG.map((t) => ({ ...t }));
    }
  })();
  musicCatalogInFlight = loader.finally(() => {
    if (musicCatalogInFlight === loader) musicCatalogInFlight = null;
  });
  return musicCatalogInFlight;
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
    for (const themeId of APP_THEME_IDS) {
      const themed = cfg.ui.home.themeAssets[themeId];
      if (themed.customLogoUrl === mediaUrl) {
        themed.customLogoUrl = null;
        dirty = true;
      }
      if (themed.customBackdropUrl === mediaUrl) {
        themed.customBackdropUrl = null;
        dirty = true;
      }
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

// ---------------------------------------------------------------------------
// LiveOps V4 الدفعة 4 — ملف اللاعب الشامل (CRM)، المنح، الصندوق، التحليلات، RBAC
// ---------------------------------------------------------------------------

/** MySQL TIMESTAMP ceiling is 2038-01-19 UTC; keep a safe upper bound. */
const MYSQL_TIMESTAMP_MAX_MS = Date.UTC(2037, 11, 31, 23, 59, 59);
export const PERMANENT_MUTE_UNTIL = new Date(MYSQL_TIMESTAMP_MAX_MS);

function parseSafeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseOptionalExpiryDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new AdminActionError("INVALID_INPUT", "تاريخ الانتهاء غير صالح.");
  }
  if (parsed.getTime() <= Date.now()) {
    throw new AdminActionError("INVALID_INPUT", "يجب أن يكون تاريخ الانتهاء في المستقبل.");
  }
  if (parsed.getTime() > MYSQL_TIMESTAMP_MAX_MS) {
    return new Date(MYSQL_TIMESTAMP_MAX_MS);
  }
  return parsed;
}

function isMysqlDuplicateError(error: unknown): boolean {
  const msg = String((error as { cause?: { message?: string }; message?: string })?.cause?.message ?? (error as { message?: string })?.message ?? "");
  return msg.includes("Duplicate entry") || (error as { code?: string })?.code === "ER_DUP_ENTRY";
}

export async function getAdminPlayerDetail(targetUserId: number) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  const userRows = await db
    .select({
      id: users.id,
      openId: users.openId,
      username: users.username,
      name: users.name,
      email: users.email,
      phone: users.phone,
      phoneCountryCode: users.phoneCountryCode,
      loginMethod: users.loginMethod,
      role: users.role,
      status: users.status,
      tokenVersion: users.tokenVersion,
      leaderboardHidden: users.leaderboardHidden,
      suspendedAt: users.suspendedAt,
      suspendedUntil: users.suspendedUntil,
      suspensionReason: users.suspensionReason,
      chatMutedUntil: users.chatMutedUntil,
      chatMuteReason: users.chatMuteReason,
      adminNotes: users.adminNotes,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      lastSignedIn: users.lastSignedIn,
    })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  const user = userRows[0];
  if (!user) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");

  const [
    profileRows,
    progressRows,
    campaignRows,
    puzzleRows,
    roundRows,
    evolvedRows,
    partnerRows,
    grantRows,
    inboxRows,
    auditRows,
  ] = await Promise.all([
    db.select().from(playerProfiles).where(eq(playerProfiles.userId, targetUserId)).limit(1),
    db.select().from(playerProgress).where(eq(playerProgress.userId, targetUserId)).limit(1),
    db.select().from(playerCampaign).where(eq(playerCampaign.userId, targetUserId)).limit(1),
    db.select().from(playerPuzzles).where(eq(playerPuzzles.userId, targetUserId)).limit(1),
    db.select().from(playerRoundStats).where(eq(playerRoundStats.userId, targetUserId)).limit(1),
    db.select().from(evolvedPersonas).where(eq(evolvedPersonas.userId, targetUserId)).limit(1),
    db
      .select({
        id: customPartners.id,
        name: customPartners.name,
        avatarKey: customPartners.avatarKey,
        generation: customPartners.generation,
        stagnantGenerations: customPartners.stagnantGenerations,
        updatedAt: customPartners.updatedAt,
      })
      .from(customPartners)
      .where(eq(customPartners.userId, targetUserId))
      .orderBy(desc(customPartners.updatedAt)),
    db
      .select()
      .from(playerGrants)
      .where(eq(playerGrants.userId, targetUserId))
      .orderBy(desc(playerGrants.createdAt))
      .limit(50),
    db
      .select()
      .from(playerInboxMessages)
      .where(eq(playerInboxMessages.userId, targetUserId))
      .orderBy(desc(playerInboxMessages.createdAt))
      .limit(50),
    db
      .select({
        id: adminAuditLogs.id,
        actorUserId: adminAuditLogs.actorUserId,
        actorName: users.name,
        actorUsername: users.username,
        action: adminAuditLogs.action,
        details: adminAuditLogs.details,
        createdAt: adminAuditLogs.createdAt,
      })
      .from(adminAuditLogs)
      .leftJoin(users, eq(adminAuditLogs.actorUserId, users.id))
      .where(eq(adminAuditLogs.targetUserId, targetUserId))
      .orderBy(desc(adminAuditLogs.id))
      .limit(20),
  ]);

  const progressRow = progressRows[0];
  const progressState = parseSafeJson<Record<string, unknown> | null>(progressRow?.data, null);
  const totalXp = Number(progressRow?.totalXp ?? 0);
  const level = levelFromXp(totalXp).level;

  const campaignRow = campaignRows[0];
  const campaignData = parseSafeJson<{ stages?: Record<string, { stars?: number }> } | null>(
    campaignRow?.data,
    null,
  );
  const completedStages = campaignData?.stages
    ? Object.values(campaignData.stages).filter((st) => Number(st?.stars ?? 0) > 0).length
    : 0;
  const puzzleRow = puzzleRows[0];
  const puzzleData = parseSafeJson<{ solvedIds?: string[] } | null>(puzzleRow?.data, null);

  const roundRow = roundRows[0];
  const roundRecords = parseSafeJson<
    Array<{ bidderTeam?: number; madeContract?: boolean; scoreChange0?: number; scoreChange1?: number; timestamp?: number }>
  >(roundRow?.data, []);
  const safeRounds = Array.isArray(roundRecords) ? roundRecords : [];
  let team0Contracts = 0;
  let team0Made = 0;
  let team0PositiveRounds = 0;
  for (const r of safeRounds) {
    if (r?.bidderTeam === 0) {
      team0Contracts++;
      if (r.madeContract) team0Made++;
    }
    if ((r?.scoreChange0 ?? 0) > (r?.scoreChange1 ?? 0)) {
      team0PositiveRounds++;
    }
  }

  const evolvedRow = evolvedRows[0];
  const evolvedMap = parseSafeJson<Record<string, { generation?: number; lastFitness?: number; updatedAt?: number }>>(
    evolvedRow?.data,
    {},
  );
  const evolvedSummary = Object.entries(evolvedMap && typeof evolvedMap === "object" ? evolvedMap : {}).map(
    ([personaId, entry]) => ({
      personaId,
      generation: Number(entry?.generation ?? 0),
      lastFitness: Number(entry?.lastFitness ?? 0),
      updatedAt: Number(entry?.updatedAt ?? 0),
    }),
  );

  const profileRow = profileRows[0] ?? null;

  return {
    user: {
      ...user,
      isProtectedOwner: isConfiguredOwnerOrAdmin(user, ENV),
    },
    profile: profileRow
      ? {
          name: profileRow.name,
          avatarKey: profileRow.avatarKey,
          titleKey: profileRow.titleKey ?? null,
          updatedAt: profileRow.updatedAt,
        }
      : null,
    progression: {
      totalXp,
      level,
      streak:
        progressState && typeof progressState.streak === "number"
          ? progressState.streak
          : 0,
      bestStreak:
        progressState && typeof progressState.bestStreak === "number"
          ? progressState.bestStreak
          : 0,
      adminRevision:
        progressState && typeof progressState.adminRevision === "number"
          ? progressState.adminRevision
          : 0,
      updatedAt: progressRow?.updatedAt ?? null,
    },
    campaign: {
      totalStars: Number(campaignRow?.totalStars ?? 0),
      completedStages,
      updatedAt: campaignRow?.updatedAt ?? null,
    },
    puzzles: {
      solvedCount: Number(puzzleRow?.solvedCount ?? (Array.isArray(puzzleData?.solvedIds) ? puzzleData.solvedIds.length : 0)),
      updatedAt: puzzleRow?.updatedAt ?? null,
    },
    roundStats: {
      totalRounds: Number(roundRow?.totalRounds ?? safeRounds.length),
      team0Contracts,
      team0Made,
      team0PositiveRounds,
      recentRounds: safeRounds.slice(-5).reverse(),
      updatedAt: roundRow?.updatedAt ?? null,
    },
    evolvedPersonas: evolvedSummary,
    customPartners: partnerRows,
    grants: grantRows,
    inbox: inboxRows,
    auditLogs: auditRows,
  };
}

export async function updateAdminUserProfile(
  actorUserId: number,
  input: {
    userId: number;
    name?: string;
    email?: string | null;
    phone?: string | null;
    phoneCountryCode?: string | null;
  },
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  try {
    return await db.transaction(async (tx) => {
      await lockAdminConfigRow(tx);
      const rows = await tx.select().from(users).where(eq(users.id, input.userId)).limit(1).for("update");
      const target = rows[0];
      if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");

      const patch: Partial<typeof users.$inferInsert> = {};
      const changed: Record<string, { from: unknown; to: unknown }> = {};

      if (input.name !== undefined) {
        const cleanName = input.name.trim().slice(0, 30);
        if (!cleanName) throw new AdminActionError("INVALID_INPUT", "الاسم المعروض لا يمكن أن يكون فارغًا.");
        patch.name = cleanName;
        changed.name = { from: target.name ?? null, to: cleanName };
      }

      if (input.email !== undefined) {
        const cleanEmail = input.email ? input.email.trim().toLowerCase().slice(0, 254) : null;
        if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
          throw new AdminActionError("INVALID_INPUT", "صيغة البريد الإلكتروني غير صحيحة.");
        }
        if (isConfiguredOwnerOrAdmin(target, ENV) && actorUserId !== target.id && cleanEmail !== target.email) {
          throw new AdminActionError("PROTECTED_OWNER", "لا يمكن تعديل بريد مالك التطبيق من حساب آخر.");
        }
        patch.email = cleanEmail;
        changed.email = { from: target.email ?? null, to: cleanEmail };
      }

      if (input.phone !== undefined) {
        const cleanPhone = input.phone ? input.phone.trim().slice(0, 32) : null;
        if (cleanPhone && !/^\+?\d{7,18}$/.test(cleanPhone.replace(/[\s-]/g, ""))) {
          throw new AdminActionError("INVALID_INPUT", "صيغة رقم الهاتف غير صحيحة.");
        }
        patch.phone = cleanPhone ? cleanPhone.replace(/[\s-]/g, "") : null;
        changed.phone = { from: target.phone ?? null, to: patch.phone };
      }

      if (input.phoneCountryCode !== undefined) {
        patch.phoneCountryCode = input.phoneCountryCode ? input.phoneCountryCode.trim().toUpperCase().slice(0, 8) : null;
      }

      if (Object.keys(patch).length > 0) {
        await tx.update(users).set(patch).where(eq(users.id, input.userId));
        if (typeof patch.name === "string") {
          const existingProfile = await tx
            .select({ userId: playerProfiles.userId })
            .from(playerProfiles)
            .where(eq(playerProfiles.userId, input.userId))
            .limit(1);
          if (existingProfile[0]) {
            await tx
              .update(playerProfiles)
              .set({ name: patch.name })
              .where(eq(playerProfiles.userId, input.userId));
          }
        }
        await writeAudit(tx, actorUserId, input.userId, "user.profile_updated", {
          username: target.username ?? null,
          changed,
        });
      }

      return { ok: true, id: input.userId } as const;
    });
  } catch (error) {
    if (error instanceof AdminActionError) throw error;
    if (isMysqlDuplicateError(error)) {
      throw new AdminActionError("CONFLICT", "البريد الإلكتروني أو رقم الهاتف مستخدم بالفعل لحساب آخر.");
    }
    throw error;
  }
}

export async function updateAdminUserNotes(
  actorUserId: number,
  targetUserId: number,
  notes: string,
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const cleanNotes = notes.trim().slice(0, 4000) || null;

  return db.transaction(async (tx) => {
    const rows = await tx.select({ id: users.id, username: users.username }).from(users).where(eq(users.id, targetUserId)).limit(1);
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");
    await tx.update(users).set({ adminNotes: cleanNotes }).where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, "user.notes_updated", {
      username: target.username ?? null,
      length: cleanNotes?.length ?? 0,
    });
    return { ok: true, id: targetUserId, adminNotes: cleanNotes } as const;
  });
}

export async function setAdminUserChatMuted(
  actorUserId: number,
  targetUserId: number,
  muted: boolean,
  options?: { durationHours?: number | null; reason?: string; actorRole?: AdminUserRole },
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  const durationHours = options?.durationHours;
  if (
    muted &&
    durationHours !== undefined &&
    durationHours !== null &&
    (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 8760)
  ) {
    throw new AdminActionError("INVALID_INPUT", "مدة كتم الدردشة يجب أن تكون بين ساعة واحدة و8760 ساعة.");
  }

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1).for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");
    if (muted && actorUserId === targetUserId) {
      throw new AdminActionError("SELF_CHANGE", "لا يمكنك كتم الدردشة لحسابك الحالي.");
    }
    if (options?.actorRole === "moderator" && (target.role === "admin" || target.role === "moderator")) {
      throw new AdminActionError("FORBIDDEN", "لا يملك المراقب صلاحية كتم دردشة المشرفين أو المراقبين.");
    }
    if (muted && isConfiguredOwnerOrAdmin(target, ENV)) {
      throw new AdminActionError("PROTECTED_OWNER", "لا يمكن كتم دردشة مالك التطبيق.");
    }
    const chatMutedUntil = muted
      ? typeof durationHours === "number"
        ? new Date(Date.now() + durationHours * 3600_000)
        : new Date(MYSQL_TIMESTAMP_MAX_MS)
      : null;
    const chatMuteReason = muted ? (options?.reason?.trim().slice(0, 300) || null) : null;
    await tx
      .update(users)
      .set({ chatMutedUntil, chatMuteReason })
      .where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, muted ? "user.chat_muted" : "user.chat_unmuted", {
      username: target.username ?? null,
      durationHours: muted ? (durationHours ?? null) : null,
      chatMutedUntil: chatMutedUntil ? chatMutedUntil.toISOString() : null,
      reason: chatMuteReason,
    });
    return { id: target.id, chatMutedUntil, chatMuteReason };
  });
}

export async function revokeAdminUserSessions(
  actorUserId: number,
  targetUserId: number,
  reason: string,
  actorRole?: AdminUserRole,
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const cleanReason = reason.trim().slice(0, 300) || "إبطال إداري للجلسات";

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1).for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");
    if (actorRole === "moderator" && (target.role === "admin" || target.role === "moderator")) {
      throw new AdminActionError("FORBIDDEN", "لا يملك المراقب صلاحية إنهاء جلسات المشرفين أو المراقبين.");
    }
    const nextTokenVersion = Number(target.tokenVersion ?? 1) + 1;
    await tx
      .update(users)
      .set({ tokenVersion: nextTokenVersion })
      .where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, "user.sessions_revoked", {
      username: target.username ?? null,
      tokenVersion: nextTokenVersion,
      reason: cleanReason,
    });
    return { ok: true, id: targetUserId, tokenVersion: nextTokenVersion } as const;
  });
}

export async function listUserGrants(targetUserId: number) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  return db
    .select()
    .from(playerGrants)
    .where(eq(playerGrants.userId, targetUserId))
    .orderBy(desc(playerGrants.createdAt))
    .limit(100);
}

export async function getActivePlayerRewardIds(userId: number, dbOverride?: DbClient): Promise<string[]> {
  const db = dbOverride ?? (await getDb());
  if (!db) return [];
  const now = new Date();
  try {
    const rows = await db
      .select({ rewardId: playerGrants.rewardId })
      .from(playerGrants)
      .where(
        and(
          eq(playerGrants.userId, userId),
          isNull(playerGrants.revokedAt),
          or(isNull(playerGrants.expiresAt), gt(playerGrants.expiresAt, now)),
        ),
      );
    return Array.from(new Set(rows.map((r) => r.rewardId)));
  } catch {
    return [];
  }
}

export async function grantPlayerReward(
  actorUserId: number,
  input: {
    userId: number;
    rewardId: GrantableRewardId;
    reason?: string;
    expiresAt?: string | null;
  },
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  if (!(GRANTABLE_REWARD_IDS as readonly string[]).includes(input.rewardId)) {
    throw new AdminActionError("INVALID_INPUT", "معرّف المكافأة غير صالح.");
  }
  const expiresAt = parseOptionalExpiryDate(input.expiresAt);
  const reason = input.reason?.trim().slice(0, 240) || null;
  const grantId = crypto.randomUUID();

  return db.transaction(async (tx) => {
    const userRows = await tx.select({ id: users.id, username: users.username }).from(users).where(eq(users.id, input.userId)).limit(1);
    const target = userRows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");

    await tx.insert(playerGrants).values({
      id: grantId,
      userId: input.userId,
      rewardId: input.rewardId,
      reason,
      grantedBy: actorUserId,
      expiresAt,
      revokedAt: null,
    });
    await writeAudit(tx, actorUserId, input.userId, "user.reward_granted", {
      username: target.username ?? null,
      grantId,
      rewardId: input.rewardId,
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      reason,
    });
    return {
      id: grantId,
      userId: input.userId,
      rewardId: input.rewardId,
      reason,
      expiresAt,
    };
  });
}

export async function revokePlayerGrant(
  actorUserId: number,
  grantId: string,
  reason?: string,
) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const cleanReason = reason?.trim().slice(0, 240) || null;

  return db.transaction(async (tx) => {
    const rows = await tx.select().from(playerGrants).where(eq(playerGrants.id, grantId)).limit(1).for("update");
    const grant = rows[0];
    if (!grant) throw new AdminActionError("NOT_FOUND", "المنحة غير موجودة.");
    if (grant.revokedAt) return { ok: true, id: grantId, alreadyRevoked: true } as const;
    const now = new Date();
    await tx.update(playerGrants).set({ revokedAt: now }).where(eq(playerGrants.id, grantId));
    await writeAudit(tx, actorUserId, grant.userId, "user.reward_revoked", {
      grantId,
      rewardId: grant.rewardId,
      reason: cleanReason,
    });
    return { ok: true, id: grantId, alreadyRevoked: false } as const;
  });
}

export async function listPlayerInboxAdmin(targetUserId: number) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  return db
    .select()
    .from(playerInboxMessages)
    .where(eq(playerInboxMessages.userId, targetUserId))
    .orderBy(desc(playerInboxMessages.createdAt))
    .limit(100);
}

export async function sendPlayerInboxMessage(
  actorUserId: number,
  actorRole: AdminUserRole,
  input: {
    userId: number;
    kind: "notice" | "warning" | "gift";
    title: string;
    body: string;
    giftXp?: number;
    giftRewardId?: GrantableRewardId | null;
    expiresAt?: string | null;
  },
) {
  const title = input.title.trim().slice(0, 100);
  const body = input.body.trim().slice(0, 2000);
  if (!title || !body) {
    throw new AdminActionError("INVALID_INPUT", "العنوان ونص الرسالة مطلوبان.");
  }
  const giftXp = Math.min(100_000, Math.max(0, Math.floor(input.giftXp ?? 0)));
  const giftRewardId = input.giftRewardId ?? null;
  if (giftRewardId && !(GRANTABLE_REWARD_IDS as readonly string[]).includes(giftRewardId)) {
    throw new AdminActionError("INVALID_INPUT", "معرّف هدية المكافأة غير صالح.");
  }
  if (actorRole !== "admin" && (input.kind === "gift" || giftXp > 0 || !!giftRewardId)) {
    throw new AdminActionError(
      "FORBIDDEN",
      "المراقب لا يملك صلاحية إرسال هدايا أو منح XP؛ يمكنه إرسال التنبيهات والتحذيرات فقط.",
    );
  }
  if (input.kind === "gift" && giftXp === 0 && !giftRewardId) {
    throw new AdminActionError("INVALID_INPUT", "الهدية يجب أن تحتوي على XP أو مكافأة واحدة على الأقل.");
  }
  const expiresAt = parseOptionalExpiryDate(input.expiresAt);
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const messageId = crypto.randomUUID();

  return db.transaction(async (tx) => {
    const userRows = await tx.select({ id: users.id, username: users.username }).from(users).where(eq(users.id, input.userId)).limit(1);
    const target = userRows[0];
    if (!target) throw new AdminActionError("NOT_FOUND", "الحساب غير موجود.");

    await tx.insert(playerInboxMessages).values({
      id: messageId,
      userId: input.userId,
      kind: input.kind,
      title,
      body,
      giftXp: input.kind === "gift" ? giftXp : 0,
      giftRewardId: input.kind === "gift" ? giftRewardId : null,
      sentBy: actorUserId,
      readAt: null,
      claimedAt: null,
      expiresAt,
    });
    await writeAudit(tx, actorUserId, input.userId, "user.inbox_sent", {
      username: target.username ?? null,
      messageId,
      kind: input.kind,
      title,
      giftXp: input.kind === "gift" ? giftXp : 0,
      giftRewardId: input.kind === "gift" ? giftRewardId : null,
    });
    return { id: messageId, userId: input.userId, kind: input.kind, title };
  });
}

export async function listPlayerOwnInbox(userId: number, dbOverride?: DbClient) {
  const db = dbOverride ?? (await getDb());
  if (!db) return [];
  try {
    return await db
      .select({
        id: playerInboxMessages.id,
        kind: playerInboxMessages.kind,
        title: playerInboxMessages.title,
        body: playerInboxMessages.body,
        giftXp: playerInboxMessages.giftXp,
        giftRewardId: playerInboxMessages.giftRewardId,
        readAt: playerInboxMessages.readAt,
        claimedAt: playerInboxMessages.claimedAt,
        expiresAt: playerInboxMessages.expiresAt,
        createdAt: playerInboxMessages.createdAt,
      })
      .from(playerInboxMessages)
      .where(eq(playerInboxMessages.userId, userId))
      .orderBy(desc(playerInboxMessages.createdAt))
      .limit(50);
  } catch {
    return [];
  }
}

export async function markPlayerInboxRead(userId: number, messageId: string, dbOverride?: DbClient) {
  const db = dbOverride ?? (await getDb());
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");
  const rows = await db
    .select({ id: playerInboxMessages.id, readAt: playerInboxMessages.readAt })
    .from(playerInboxMessages)
    .where(and(eq(playerInboxMessages.id, messageId), eq(playerInboxMessages.userId, userId)))
    .limit(1);
  const msg = rows[0];
  if (!msg) throw new AdminActionError("NOT_FOUND", "الرسالة غير موجودة.");
  if (!msg.readAt) {
    await db
      .update(playerInboxMessages)
      .set({ readAt: new Date() })
      .where(and(eq(playerInboxMessages.id, messageId), eq(playerInboxMessages.userId, userId)));
  }
  return { ok: true, id: messageId } as const;
}

export async function claimPlayerInboxGift(
  userId: number,
  messageId: string,
  dbOverride?: DbClient,
) {
  const db = dbOverride ?? (await getDb());
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(playerInboxMessages)
      .where(and(eq(playerInboxMessages.id, messageId), eq(playerInboxMessages.userId, userId)))
      .limit(1)
      .for("update");
    const msg = rows[0];
    if (!msg) throw new AdminActionError("NOT_FOUND", "الرسالة غير موجودة.");
    if (msg.kind !== "gift") {
      throw new AdminActionError("INVALID_INPUT", "هذه الرسالة ليست هدية قابلة للاستلام.");
    }
    if (msg.claimedAt) {
      throw new AdminActionError("CONFLICT", "تم استلام هذه الهدية مسبقًا.");
    }
    const now = new Date();
    if (msg.expiresAt && new Date(msg.expiresAt).getTime() <= now.getTime()) {
      throw new AdminActionError("CONFLICT", "انتهت صلاحية هذه الهدية.");
    }

    await tx
      .update(playerInboxMessages)
      .set({
        claimedAt: now,
        readAt: msg.readAt ?? now,
      })
      .where(eq(playerInboxMessages.id, messageId));

    let nextTotalXp: number | null = null;
    if ((msg.giftXp ?? 0) > 0) {
      const progressRows = await tx
        .select()
        .from(playerProgress)
        .where(eq(playerProgress.userId, userId))
        .limit(1)
        .for("update");
      let current: ProgressionState = createInitialProgression();
      const existing = progressRows[0];
      if (existing && typeof existing.data === "string") {
        try {
          const parsed = ProgressionStateSchema.safeParse(JSON.parse(existing.data));
          if (parsed.success) current = parsed.data;
        } catch {
          // تجاهل صف تالف
        }
      }
      const adjusted = adjustProgressionState(current, "grant_xp", msg.giftXp);
      nextTotalXp = adjusted.afterXp;
      await tx
        .insert(playerProgress)
        .values({ userId, data: JSON.stringify(adjusted.state), totalXp: adjusted.afterXp })
        .onDuplicateKeyUpdate({ set: { data: JSON.stringify(adjusted.state), totalXp: adjusted.afterXp } });
    }

    let grantId: string | null = null;
    if (msg.giftRewardId) {
      grantId = crypto.randomUUID();
      await tx.insert(playerGrants).values({
        id: grantId,
        userId,
        rewardId: msg.giftRewardId,
        reason: `هدية من الإدارة: ${msg.title}`.slice(0, 240),
        grantedBy: msg.sentBy,
        expiresAt: null,
        revokedAt: null,
      });
    }

    await writeAudit(tx, userId, userId, "user.gift_claimed", {
      messageId,
      giftXp: msg.giftXp ?? 0,
      giftRewardId: msg.giftRewardId ?? null,
      grantId,
    });

    return {
      ok: true,
      messageId,
      claimedXp: msg.giftXp ?? 0,
      claimedRewardId: msg.giftRewardId ?? null,
      grantId,
      totalXp: nextTotalXp,
    } as const;
  });
}

export type BulkUserActionType =
  | "suspend"
  | "unsuspend"
  | "mute_chat"
  | "unmute_chat"
  | "hide_leaderboard"
  | "show_leaderboard"
  | "revoke_sessions"
  | "send_notice";

export async function runBulkUserAction(
  actorUserId: number,
  actorRole: AdminUserRole,
  input: {
    userIds: number[];
    action: BulkUserActionType;
    reason?: string;
    durationHours?: number | null;
    title?: string;
    body?: string;
  },
) {
  const uniqueIds = Array.from(new Set(input.userIds)).slice(0, 50);
  const results: Array<{ userId: number; ok: boolean; error?: string }> = [];

  for (const userId of uniqueIds) {
    try {
      switch (input.action) {
        case "suspend":
          await setAdminUserSuspended(actorUserId, userId, true, input.reason, {
            durationHours: input.durationHours ?? null,
            actorRole,
          });
          break;
        case "unsuspend":
          await setAdminUserSuspended(actorUserId, userId, false, undefined, { actorRole });
          break;
        case "mute_chat":
          await setAdminUserChatMuted(actorUserId, userId, true, {
            durationHours: input.durationHours ?? null,
            reason: input.reason,
            actorRole,
          });
          break;
        case "unmute_chat":
          await setAdminUserChatMuted(actorUserId, userId, false, { actorRole });
          break;
        case "hide_leaderboard":
          await setUserLeaderboardHidden(actorUserId, userId, true);
          break;
        case "show_leaderboard":
          await setUserLeaderboardHidden(actorUserId, userId, false);
          break;
        case "revoke_sessions":
          await revokeAdminUserSessions(actorUserId, userId, input.reason ?? "إبطال جماعي للجلسات", actorRole);
          break;
        case "send_notice":
          await sendPlayerInboxMessage(actorUserId, actorRole, {
            userId,
            kind: "notice",
            title: input.title ?? "تنبيه إداري",
            body: input.body ?? input.reason ?? "",
          });
          break;
      }
      results.push({ userId, ok: true });
    } catch (error) {
      results.push({
        userId,
        ok: false,
        error: error instanceof Error ? error.message : "فشل تنفيذ الإجراء.",
      });
    }
  }

  return {
    results,
    succeeded: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
  };
}

export async function exportAdminUsersCsv(input: {
  search?: string;
  status?: "all" | AdminUserStatus;
  role?: "all" | AdminUserRole;
}) {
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
  const where = clauses.length ? and(...clauses) : undefined;

  const rows = await db
    .select({
      id: users.id,
      username: users.username,
      name: users.name,
      profileName: playerProfiles.name,
      email: users.email,
      phone: users.phone,
      role: users.role,
      status: users.status,
      suspendedUntil: users.suspendedUntil,
      chatMutedUntil: users.chatMutedUntil,
      leaderboardHidden: users.leaderboardHidden,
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
    .limit(2000);

  const header = [
    "id",
    "username",
    "name",
    "email",
    "phone",
    "role",
    "status",
    "suspendedUntil",
    "chatMutedUntil",
    "leaderboardHidden",
    "totalXp",
    "level",
    "totalStars",
    "solvedPuzzles",
    "totalRounds",
    "createdAt",
    "lastSignedIn",
  ].map(escapeCsvCell).join(",");

  const lines = rows.map((row) =>
    [
      row.id,
      row.username ?? "",
      row.profileName || row.name || "",
      row.email ?? "",
      row.phone ?? "",
      row.role,
      row.status,
      row.suspendedUntil ?? "",
      row.chatMutedUntil ?? "",
      Number(row.leaderboardHidden ?? 0),
      Number(row.totalXp ?? 0),
      levelFromXp(Number(row.totalXp ?? 0)).level,
      Number(row.totalStars ?? 0),
      Number(row.solvedPuzzles ?? 0),
      Number(row.totalRounds ?? 0),
      row.createdAt,
      row.lastSignedIn,
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  const dateStamp = new Date().toISOString().slice(0, 10);
  return {
    filename: `tarneeb-players-${dateStamp}.csv`,
    csv: `\uFEFF${[header, ...lines].join("\r\n")}`,
    rowCount: rows.length,
  };
}

export async function getAdminAnalytics(): Promise<AdminAnalytics> {
  const now = Date.now();
  if (adminAnalyticsCache && now - adminAnalyticsCache.fetchedAt < ADMIN_ANALYTICS_CACHE_TTL_MS) {
    return adminAnalyticsCache.data;
  }
  if (adminAnalyticsInFlight) {
    return adminAnalyticsInFlight;
  }
  const gen = adminStatsCacheGeneration;
  const loader = (async (): Promise<AdminAnalytics> => {
    const db = await getDb();
    if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE", "قاعدة البيانات غير متاحة حاليًا.");

    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const oneDayAgo = new Date(nowMs - 24 * 3600_000);
    const sevenDaysAgo = new Date(nowMs - 7 * 24 * 3600_000);
    const thirtyDaysAgo = new Date(nowMs - 30 * 24 * 3600_000);
    const fourteenDaysAgo = new Date(nowMs - 14 * 24 * 3600_000);

    const thresholds = getLevelBucketXpThresholds();
    const [
      activityRows,
      roleRows,
      recentUsers,
      levelBucketRows,
      activeGrantsRows,
      inboxStatsRows,
    ] = await Promise.all([
      db
        .select({
          dau: sql<number>`coalesce(sum(case when ${users.lastSignedIn} >= ${oneDayAgo} then 1 else 0 end), 0)`,
          wau: sql<number>`coalesce(sum(case when ${users.lastSignedIn} >= ${sevenDaysAgo} then 1 else 0 end), 0)`,
          mau: sql<number>`coalesce(sum(case when ${users.lastSignedIn} >= ${thirtyDaysAgo} then 1 else 0 end), 0)`,
          muted: sql<number>`coalesce(sum(case when ${users.chatMutedUntil} > ${nowDate} then 1 else 0 end), 0)`,
        })
        .from(users),
      db.select({ role: users.role, total: count() }).from(users).groupBy(users.role),
      db.select({ createdAt: users.createdAt }).from(users).where(gte(users.createdAt, fourteenDaysAgo)),
      db
        .select({
          b1_5: sql<number>`coalesce(sum(case when ${playerProgress.totalXp} < ${thresholds.level6} then 1 else 0 end), 0)`,
          b6_10: sql<number>`coalesce(sum(case when ${playerProgress.totalXp} >= ${thresholds.level6} and ${playerProgress.totalXp} < ${thresholds.level11} then 1 else 0 end), 0)`,
          b11_20: sql<number>`coalesce(sum(case when ${playerProgress.totalXp} >= ${thresholds.level11} and ${playerProgress.totalXp} < ${thresholds.level21} then 1 else 0 end), 0)`,
          b21_35: sql<number>`coalesce(sum(case when ${playerProgress.totalXp} >= ${thresholds.level21} and ${playerProgress.totalXp} < ${thresholds.level36} then 1 else 0 end), 0)`,
          b36_plus: sql<number>`coalesce(sum(case when ${playerProgress.totalXp} >= ${thresholds.level36} then 1 else 0 end), 0)`,
        })
        .from(playerProgress),
      db
        .select({ total: count() })
        .from(playerGrants)
        .where(and(isNull(playerGrants.revokedAt), or(isNull(playerGrants.expiresAt), gt(playerGrants.expiresAt, nowDate)))),
      db
        .select({
          kind: playerInboxMessages.kind,
          claimed: sql<number>`sum(case when ${playerInboxMessages.claimedAt} is not null then 1 else 0 end)`,
          pending: sql<number>`sum(case when ${playerInboxMessages.kind} = 'gift' and ${playerInboxMessages.claimedAt} is null then 1 else 0 end)`,
          total: count(),
        })
        .from(playerInboxMessages)
        .groupBy(playerInboxMessages.kind),
    ]);

    const signupMap = new Map<string, number>();
    for (let i = 13; i >= 0; i--) {
      const day = new Date(nowMs - i * 24 * 3600_000).toISOString().slice(0, 10);
      signupMap.set(day, 0);
    }
    for (const row of recentUsers) {
      if (!row.createdAt) continue;
      const key = new Date(row.createdAt).toISOString().slice(0, 10);
      if (signupMap.has(key)) signupMap.set(key, (signupMap.get(key) ?? 0) + 1);
    }
    const signupsLast14Days = Array.from(signupMap.entries()).map(([date, total]) => ({ date, count: total }));

    const bucketRow = levelBucketRows[0];
    const levelBuckets = [
      { range: "1-5", count: Number(bucketRow?.b1_5 ?? 0) },
      { range: "6-10", count: Number(bucketRow?.b6_10 ?? 0) },
      { range: "11-20", count: Number(bucketRow?.b11_20 ?? 0) },
      { range: "21-35", count: Number(bucketRow?.b21_35 ?? 0) },
      { range: "36+", count: Number(bucketRow?.b36_plus ?? 0) },
    ];

    const roleBreakdown = { user: 0, moderator: 0, admin: 0 };
    for (const row of roleRows) {
      if (row.role === "admin" || row.role === "moderator" || row.role === "user") {
        roleBreakdown[row.role] = Number(row.total ?? 0);
      }
    }

    let totalMessagesSent = 0;
    let claimedGiftsCount = 0;
    let pendingGiftsCount = 0;
    for (const row of inboxStatsRows) {
      totalMessagesSent += Number(row.total ?? 0);
      claimedGiftsCount += Number(row.claimed ?? 0);
      pendingGiftsCount += Number(row.pending ?? 0);
    }

    const activity = activityRows[0];
    const data: AdminAnalytics = {
      dau: Number(activity?.dau ?? 0),
      wau: Number(activity?.wau ?? 0),
      mau: Number(activity?.mau ?? 0),
      mutedUsersCount: Number(activity?.muted ?? 0),
      roleBreakdown,
      signupsLast14Days,
      levelBuckets,
      activeGrantsCount: Number(activeGrantsRows[0]?.total ?? 0),
      totalMessagesSent,
      claimedGiftsCount,
      pendingGiftsCount,
    };
    if (gen === adminStatsCacheGeneration) {
      adminAnalyticsCache = { data, fetchedAt: Date.now() };
    }
    return data;
  })();
  adminAnalyticsInFlight = loader.finally(() => {
    if (adminAnalyticsInFlight === loader) adminAnalyticsInFlight = null;
  });
  return adminAnalyticsInFlight;
}

export async function getAdminAnalyticsFresh(): Promise<AdminAnalytics> {
  adminAnalyticsCache = null;
  adminAnalyticsInFlight = null;
  return getAdminAnalytics();
}

export const ADMIN_SERVER_CACHE_SCOPES = [
  "all",
  "config",
  "music",
  "media",
  "stats",
  "semantic",
] as const;

export type AdminServerCacheScope = (typeof ADMIN_SERVER_CACHE_SCOPES)[number];

export interface AdminServerCacheEntrySummary {
  id: Exclude<AdminServerCacheScope, "all">;
  label: string;
  warm: boolean;
  entries: number;
  maxEntries: number | null;
  ttlMs: number;
  ageMs: number | null;
  detail: string;
}

export function getAdminServerCachesSummary(): {
  generatedAt: number;
  items: AdminServerCacheEntrySummary[];
} {
  const now = Date.now();
  const configAge = gameConfigCache ? Math.max(0, now - gameConfigCache.fetchedAt) : null;
  const configWarm = configAge !== null && configAge < GAME_CONFIG_CACHE_TTL_MS;

  const musicAge = musicCatalogCache ? Math.max(0, now - musicCatalogCache.fetchedAt) : null;
  const musicWarm = musicAge !== null && musicAge < MUSIC_CATALOG_CACHE_TTL_MS;

  const mediaStats = getMediaAssetCacheStats();

  const overviewAge = adminOverviewCache ? Math.max(0, now - adminOverviewCache.fetchedAt) : null;
  const overviewWarm = overviewAge !== null && overviewAge < ADMIN_OVERVIEW_CACHE_TTL_MS;
  const analyticsAge = adminAnalyticsCache ? Math.max(0, now - adminAnalyticsCache.fetchedAt) : null;
  const analyticsWarm = analyticsAge !== null && analyticsAge < ADMIN_ANALYTICS_CACHE_TTL_MS;
  const statsEntries = (overviewWarm ? 1 : 0) + (analyticsWarm ? 1 : 0);
  const statsAge =
    overviewWarm && analyticsWarm
      ? Math.min(overviewAge!, analyticsAge!)
      : overviewWarm
        ? overviewAge
        : analyticsWarm
          ? analyticsAge
          : null;

  const semanticStatus = serverChatSemanticClassifier.getStatus();

  return {
    generatedAt: now,
    items: [
      {
        id: "config",
        label: "إعدادات اللعبة (LiveOps)",
        warm: configWarm,
        entries: configWarm ? 1 : 0,
        maxEntries: 1,
        ttlMs: GAME_CONFIG_CACHE_TTL_MS,
        ageMs: configWarm ? configAge : null,
        detail: configWarm && gameConfigCache ? `النسخة v${gameConfigCache.version}` : "فارغ (سيُجلب عند الطلب)",
      },
      {
        id: "music",
        label: "كتالوج الموسيقى العام",
        warm: musicWarm,
        entries: musicWarm && musicCatalogCache ? musicCatalogCache.tracks.length : 0,
        maxEntries: null,
        ttlMs: MUSIC_CATALOG_CACHE_TTL_MS,
        ageMs: musicWarm ? musicAge : null,
        detail: musicWarm && musicCatalogCache ? `${musicCatalogCache.tracks.length} مقطوعة` : "فارغ",
      },
      {
        id: "media",
        label: "ميتاداتا الوسائط المرفوعة",
        warm: mediaStats.entries > 0,
        entries: mediaStats.entries,
        maxEntries: mediaStats.maxEntries,
        ttlMs: mediaStats.ttlMs,
        ageMs: null,
        detail: `${mediaStats.entries} / ${mediaStats.maxEntries} ملف (مع ETag / immutable)`,
      },
      {
        id: "stats",
        label: "ملخص اللوحة والتحليلات",
        warm: statsEntries > 0,
        entries: statsEntries,
        maxEntries: 2,
        ttlMs: ADMIN_ANALYTICS_CACHE_TTL_MS,
        ageMs: statsAge,
        detail: `الملخص: ${overviewWarm ? "دافئ" : "فارغ"} · التحليلات: ${analyticsWarm ? "دافئ" : "فارغ"}`,
      },
      {
        id: "semantic",
        label: "كاش المصنّف الدلالي (ONNX LRU)",
        warm: semanticStatus.cacheSize > 0,
        entries: semanticStatus.cacheSize,
        maxEntries: 2000,
        ttlMs: 24 * 60 * 60 * 1000,
        ageMs: null,
        detail: `${semanticStatus.cacheSize} عبارة · إصابات اليوم: ${semanticStatus.dailyCacheHits}`,
      },
    ],
  };
}

export function clearAdminServerCaches(scope: AdminServerCacheScope): {
  scope: AdminServerCacheScope;
  summary: ReturnType<typeof getAdminServerCachesSummary>;
} {
  if (scope === "all" || scope === "config") {
    invalidateGameAdminConfigCache();
  }
  if (scope === "all" || scope === "music") {
    invalidateMusicCatalogCache();
  }
  if (scope === "all" || scope === "media") {
    invalidateMediaAssetCache();
  }
  if (scope === "all" || scope === "stats") {
    invalidateAdminStatsCache();
    clearTelemetrySummaryCache();
    clearCrashSummaryCache();
  }
  if (scope === "all" || scope === "semantic") {
    serverChatSemanticClassifier.clearCache();
  }
  return {
    scope,
    summary: getAdminServerCachesSummary(),
  };
}

export async function getAdminDiagnosticsSummary() {
  const mem = process.memoryUsage();
  let dbOk = false;
  let dbLatencyMs: number | null = null;
  let mediaAssetCount = 0;
  let mediaTotalBytes = 0;
  let configVersion = 1;

  const db = await getDb();
  if (db) {
    const t0 = Date.now();
    try {
      await db.execute(sql`SELECT 1`);
      dbLatencyMs = Date.now() - t0;
      dbOk = true;
      const [mediaRows, cfgRows] = await Promise.all([
        db
          .select({
            total: count(),
            bytes: sql<number>`coalesce(sum(${adminMediaAssets.sizeBytes}), 0)`,
          })
          .from(adminMediaAssets),
        db
          .select({ version: adminGameConfig.configVersion })
          .from(adminGameConfig)
          .where(eq(adminGameConfig.id, 1))
          .limit(1),
      ]);
      mediaAssetCount = Number(mediaRows[0]?.total ?? 0);
      mediaTotalBytes = Number(mediaRows[0]?.bytes ?? 0);
      configVersion = Number(cfgRows[0]?.version ?? 1);
    } catch {
      dbOk = false;
    }
  }

  const rooms = listActiveRooms();

  return {
    uptimeSeconds: Math.floor(process.uptime()),
    nodeVersion: process.version,
    memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
    memoryHeapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
    memoryHeapTotalMb: Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10,
    dbOk,
    dbLatencyMs,
    activeRooms: rooms.totals,
    mediaAssetCount,
    mediaTotalBytes,
    configVersion,
    chatClassifier: serverChatSemanticClassifier.getStatus(),
    serverCaches: getAdminServerCachesSummary(),
  };
}

