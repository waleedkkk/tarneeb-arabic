import { int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  status: mysqlEnum("status", ["active", "suspended"]).default("active").notNull(),
  suspendedAt: timestamp("suspendedAt"),
  suspensionReason: text("suspensionReason"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** صف إعدادات عام وحيد؛ يُقفل داخل معاملة قبل تغييرات الأدوار لمنع إزالة آخر مسؤول بالتزامن. */
export const adminGameConfig = mysqlTable("admin_game_config", {
  id: int("id").primaryKey(),
  networkRoomsEnabled: int("networkRoomsEnabled").default(1).notNull(),
  customPartnerSyncEnabled: int("customPartnerSyncEnabled").default(1).notNull(),
  customPartnerTrainingEnabled: int("customPartnerTrainingEnabled").default(1).notNull(),
  defaultTargetScore: int("defaultTargetScore").default(31).notNull(),
  defaultTurnTimerSeconds: int("defaultTurnTimerSeconds").default(0).notNull(),
  updatedBy: int("updatedBy"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const adminAuditLogs = mysqlTable("admin_audit_logs", {
  id: int("id").autoincrement().primaryKey(),
  actorUserId: int("actorUserId").notNull(),
  targetUserId: int("targetUserId"),
  action: varchar("action", { length: 64 }).notNull(),
  details: text("details"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

// TODO: Add your tables here

/**
 * بروفايل لاعب طرنيب الدائم (صف واحد لكل مستخدم).
 */
export const playerProfiles = mysqlTable("player_profiles", {
  userId: int("userId").notNull().primaryKey(),
  name: varchar("name", { length: 30 }).notNull(),
  avatarKey: varchar("avatarKey", { length: 64 }).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PlayerProfile = typeof playerProfiles.$inferSelect;
export type InsertPlayerProfile = typeof playerProfiles.$inferInsert;

/**
 * شركاء مخصصون يحفظهم اللاعب بحسابه (genome كنص JSON لكائن PersonaGenome).
 */
export const customPartners = mysqlTable("custom_partners", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: int("userId").notNull(),
  name: varchar("name", { length: 30 }).notNull(),
  avatarKey: varchar("avatarKey", { length: 64 }).notNull(),
  genome: text("genome").notNull(),
  generation: int("generation").default(0).notNull(),
  stagnantGenerations: int("stagnantGenerations").default(0).notNull(),
  version: int("version").default(1).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type CustomPartner = typeof customPartners.$inferSelect;
export type InsertCustomPartner = typeof customPartners.$inferInsert;
