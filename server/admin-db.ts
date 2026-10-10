import { and, count, desc, eq, like, lt, or } from "drizzle-orm";
import { adminAuditLogs, adminGameConfig, users } from "../drizzle/schema";
import { DEFAULT_GAME_ADMIN_CONFIG, gameAdminConfigSchema, type GameAdminConfig } from "../shared/game-admin-config";
import { getDb } from "./db";
import { ENV } from "./_core/env";

export type AdminUserStatus = "active" | "suspended";
export type AdminUserRole = "user" | "admin";

export class AdminActionError extends Error {
  constructor(readonly code: "NOT_FOUND" | "SELF_CHANGE" | "LAST_ADMIN" | "PROTECTED_OWNER" | "DATABASE_UNAVAILABLE") {
    super(code);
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
}) {
  if (input.actorUserId === input.targetUserId && input.nextRole !== "admin") throw new AdminActionError("SELF_CHANGE");
  if (input.isOwner && input.nextRole !== "admin") throw new AdminActionError("PROTECTED_OWNER");
  if (input.currentRole === "admin" && input.currentStatus === "active" && input.nextRole !== "admin" && input.activeAdminCount <= 1) {
    throw new AdminActionError("LAST_ADMIN");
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
}) {
  if (input.actorUserId === input.targetUserId && input.suspend) throw new AdminActionError("SELF_CHANGE");
  if (input.isOwner && input.suspend) throw new AdminActionError("PROTECTED_OWNER");
  if (input.suspend && input.currentRole === "admin" && input.currentStatus === "active" && input.activeAdminCount <= 1) {
    throw new AdminActionError("LAST_ADMIN");
  }
}

function configFromRow(row: typeof adminGameConfig.$inferSelect | undefined): GameAdminConfig {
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
  const result = gameAdminConfigSchema.safeParse(candidate);
  return result.success ? result.data : DEFAULT_GAME_ADMIN_CONFIG;
}

export async function getGameAdminConfig(): Promise<GameAdminConfig> {
  const db = await getDb();
  if (!db) return DEFAULT_GAME_ADMIN_CONFIG;
  const rows = await db.select().from(adminGameConfig).where(eq(adminGameConfig.id, 1)).limit(1);
  return configFromRow(rows[0]);
}

export async function getManagedGameAdminConfig(): Promise<GameAdminConfig> {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE");
  const rows = await db.select().from(adminGameConfig).where(eq(adminGameConfig.id, 1)).limit(1);
  return configFromRow(rows[0]);
}

export interface AdminUserListInput {
  search?: string;
  status?: "all" | AdminUserStatus;
  cursor?: number;
  limit: number;
}

export async function listAdminUsers(input: AdminUserListInput) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE");

  const search = input.search?.trim().slice(0, 120);
  const clauses = [];
  if (search) {
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    const searchClause = or(like(users.name, pattern), like(users.email, pattern));
    if (searchClause) clauses.push(searchClause);
  }
  if (input.status && input.status !== "all") clauses.push(eq(users.status, input.status));
  if (input.cursor) clauses.push(lt(users.id, input.cursor));
  const where = clauses.length ? and(...clauses) : undefined;
  const result = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      loginMethod: users.loginMethod,
      role: users.role,
      status: users.status,
      suspensionReason: users.suspensionReason,
      suspendedAt: users.suspendedAt,
      createdAt: users.createdAt,
      lastSignedIn: users.lastSignedIn,
    })
    .from(users)
    .where(where)
    .orderBy(desc(users.id))
    .limit(input.limit + 1);

  const hasMore = result.length > input.limit;
  const items = hasMore ? result.slice(0, input.limit) : result;
  return {
    items,
    nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
  };
}

async function lockAdminConfigRow(tx: NonNullable<Awaited<ReturnType<typeof getDb>>> extends infer _ ? any : never) {
  await tx.insert(adminGameConfig).values({ id: 1 }).onDuplicateKeyUpdate({ set: { id: 1 } });
  await tx.select({ id: adminGameConfig.id }).from(adminGameConfig).where(eq(adminGameConfig.id, 1)).for("update");
}

async function writeAudit(
  tx: any,
  actorUserId: number,
  targetUserId: number | null,
  action: string,
  details: Record<string, unknown>,
) {
  await tx.insert(adminAuditLogs).values({ actorUserId, targetUserId, action, details: JSON.stringify(details) });
}

async function countActiveAdmins(tx: any): Promise<number> {
  const rows = await tx
    .select({ total: count() })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active")));
  return Number(rows[0]?.total ?? 0);
}

export async function changeAdminUserRole(actorUserId: number, targetUserId: number, role: AdminUserRole) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE");

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1).for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND");
    if (target.role === role) return { id: target.id, role: target.role, status: target.status };
    assertCanChangeAdminRole({ actorUserId, targetUserId, currentRole: target.role, currentStatus: target.status, nextRole: role, activeAdminCount: await countActiveAdmins(tx), isOwner: target.openId === ENV.ownerOpenId && Boolean(ENV.ownerOpenId) });
    await tx.update(users).set({ role }).where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, "user.role_changed", { from: target.role, to: role });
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
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE");

  return db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    const rows = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1).for("update");
    const target = rows[0];
    if (!target) throw new AdminActionError("NOT_FOUND");
    const nextStatus: AdminUserStatus = suspended ? "suspended" : "active";
    if (target.status === nextStatus) {
      return { id: target.id, role: target.role, status: target.status, suspendedAt: target.suspendedAt };
    }
    assertCanChangeAdminSuspension({ actorUserId, targetUserId, currentRole: target.role, currentStatus: target.status, suspend: suspended, activeAdminCount: await countActiveAdmins(tx), isOwner: target.openId === ENV.ownerOpenId && Boolean(ENV.ownerOpenId) });
    const suspendedAt = suspended ? new Date() : null;
    const suspensionReason = suspended ? (reason?.trim().slice(0, 300) || null) : null;
    await tx.update(users).set({ status: nextStatus, suspendedAt, suspensionReason }).where(eq(users.id, targetUserId));
    await writeAudit(tx, actorUserId, targetUserId, suspended ? "user.suspended" : "user.reactivated", {
      reason: suspensionReason,
    });
    return { id: target.id, role: target.role, status: nextStatus, suspendedAt };
  });
}

export async function updateGameAdminConfig(actorUserId: number, config: GameAdminConfig) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE");
  const validated = gameAdminConfigSchema.parse(config);
  await db.transaction(async (tx) => {
    await lockAdminConfigRow(tx);
    await tx.update(adminGameConfig).set({
      networkRoomsEnabled: Number(validated.features.networkRoomsEnabled),
      customPartnerSyncEnabled: Number(validated.features.customPartnerSyncEnabled),
      customPartnerTrainingEnabled: Number(validated.features.customPartnerTrainingEnabled),
      defaultTargetScore: validated.defaults.targetScore,
      defaultTurnTimerSeconds: validated.defaults.turnTimerSeconds,
      updatedBy: actorUserId,
    }).where(eq(adminGameConfig.id, 1));
    await writeAudit(tx, actorUserId, null, "game.config_updated", validated as unknown as Record<string, unknown>);
  });
  return getManagedGameAdminConfig();
}

export async function listAdminAuditLogs(limit: number) {
  const db = await getDb();
  if (!db) throw new AdminActionError("DATABASE_UNAVAILABLE");
  return db
    .select({
      id: adminAuditLogs.id,
      actorUserId: adminAuditLogs.actorUserId,
      actorName: users.name,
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
