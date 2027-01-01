import { index, int, mediumtext, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable(
  "users",
  {
    /**
     * Surrogate primary key. Auto-incremented numeric value managed by the database.
     * Use this for relations between tables.
     */
    id: int("id").autoincrement().primaryKey(),
    /** OAuth or local account identifier (openId). Unique per user. */
    openId: varchar("openId", { length: 64 }).notNull().unique(),
    username: varchar("username", { length: 32 }).unique(),
    name: text("name"),
    email: varchar("email", { length: 320 }).unique(),
    phone: varchar("phone", { length: 32 }).unique(),
    phoneCountryCode: varchar("phoneCountryCode", { length: 8 }),
    passwordHash: varchar("passwordHash", { length: 255 }),
    loginMethod: varchar("loginMethod", { length: 64 }),
    role: mysqlEnum("role", ["user", "moderator", "admin"]).default("user").notNull(),
    status: mysqlEnum("status", ["active", "suspended"]).default("active").notNull(),
    /** رقم نسخة الجلسة لإبطال جميع التوكنات السابقة فور رفعه (LiveOps V4 الدفعة 4). */
    tokenVersion: int("tokenVersion").default(1).notNull(),
    /** إخفاء من لوحة المتصدرين العامة (الدفعة 2 LiveOps): 0 = ظاهر، 1 = مخفي. */
    leaderboardHidden: int("leaderboardHidden").default(0).notNull(),
    suspendedAt: timestamp("suspendedAt"),
    suspendedUntil: timestamp("suspendedUntil"),
    suspensionReason: text("suspensionReason"),
    chatMutedUntil: timestamp("chatMutedUntil"),
    chatMuteReason: varchar("chatMuteReason", { length: 300 }),
    adminNotes: text("adminNotes"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
    lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
  },
  (table) => [
    index("idx_users_last_signed_in").on(table.lastSignedIn),
    index("idx_users_created_at").on(table.createdAt),
  ],
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// TODO: Add your tables here

/**
 * بروفايل لاعب طرنيب الدائم (صف واحد لكل مستخدم).
 */
export const playerProfiles = mysqlTable("player_profiles", {
  userId: int("userId").notNull().primaryKey(),
  name: varchar("name", { length: 30 }).notNull(),
  avatarKey: varchar("avatarKey", { length: 64 }).notNull(),
  titleKey: varchar("titleKey", { length: 24 }),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PlayerProfile = typeof playerProfiles.$inferSelect;
export type InsertPlayerProfile = typeof playerProfiles.$inferInsert;

/**
 * شركاء مخصصون يحفظهم اللاعب بحسابه (genome كنص JSON لكائن PersonaGenome).
 */
export const customPartners = mysqlTable(
  "custom_partners",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("userId").notNull(),
    name: varchar("name", { length: 30 }).notNull(),
    avatarKey: varchar("avatarKey", { length: 64 }).notNull(),
    genome: text("genome").notNull(),
    generation: int("generation").default(0).notNull(),
    stagnantGenerations: int("stagnantGenerations").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index("idx_custom_partners_user_id").on(table.userId)],
);

export type CustomPartner = typeof customPartners.$inferSelect;
export type InsertCustomPartner = typeof customPartners.$inferInsert;

/**
 * حالة تقدّم لاعب طرنيب (XP، سلسلة أيام، تحديات، إطار الصورة) — صف واحد لكل مستخدم.
 */
export const playerProgress = mysqlTable(
  "player_progress",
  {
    userId: int("userId").notNull().primaryKey(),
    data: text("data").notNull(),
    totalXp: int("totalXp").default(0).notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index("idx_player_progress_xp_updated").on(table.totalXp, table.updatedAt)],
);

export type PlayerProgress = typeof playerProgress.$inferSelect;
export type InsertPlayerProgress = typeof playerProgress.$inferInsert;

/**
 * خريطة الشخصيات السبع المتطورة (EvolvedPersonaMap كـ JSON) — صف واحد لكل مستخدم.
 */
export const evolvedPersonas = mysqlTable("evolved_personas", {
  userId: int("userId").notNull().primaryKey(),
  data: text("data").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type EvolvedPersonasRow = typeof evolvedPersonas.$inferSelect;
export type InsertEvolvedPersonasRow = typeof evolvedPersonas.$inferInsert;

/**
 * تقدّم رحلة المجلس (CampaignState كـ JSON) — صف واحد لكل مستخدم.
 */
export const playerCampaign = mysqlTable("player_campaign", {
  userId: int("userId").notNull().primaryKey(),
  data: text("data").notNull(),
  totalStars: int("totalStars").default(0).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PlayerCampaign = typeof playerCampaign.$inferSelect;
export type InsertPlayerCampaign = typeof playerCampaign.$inferInsert;

/**
 * تقدّم ألغاز اليوم والأرشيف (PuzzleState كـ JSON) — صف واحد لكل مستخدم.
 */
export const playerPuzzles = mysqlTable("player_puzzles", {
  userId: int("userId").notNull().primaryKey(),
  data: text("data").notNull(),
  solvedCount: int("solvedCount").default(0).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PlayerPuzzles = typeof playerPuzzles.$inferSelect;
export type InsertPlayerPuzzles = typeof playerPuzzles.$inferInsert;

/**
 * سجل نتائج الجولات لإعادة حساب الأوسمة ونبض المسيرة والألقاب (RoundRecord[] كـ JSON).
 */
export const playerRoundStats = mysqlTable("player_round_stats", {
  userId: int("userId").notNull().primaryKey(),
  data: mediumtext("data").notNull(),
  totalRounds: int("totalRounds").default(0).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PlayerRoundStats = typeof playerRoundStats.$inferSelect;
export type InsertPlayerRoundStats = typeof playerRoundStats.$inferInsert;

/**
 * إعدادات اللعبة العامة التي تديرها لوحة التحكم الإدارية (صف واحد id = 1).
 */
export const adminGameConfig = mysqlTable("admin_game_config", {
  id: int("id").primaryKey(),
  networkRoomsEnabled: int("networkRoomsEnabled").default(1).notNull(),
  customPartnerSyncEnabled: int("customPartnerSyncEnabled").default(1).notNull(),
  customPartnerTrainingEnabled: int("customPartnerTrainingEnabled").default(1).notNull(),
  defaultTargetScore: int("defaultTargetScore").default(31).notNull(),
  defaultTurnTimerSeconds: int("defaultTurnTimerSeconds").default(0).notNull(),
  // جديد في الدفعة 1 (LiveOps): الإعدادات الكاملة كـ JSON + رقم نسخة،
  // والأعمدة الخمسة أعلاه تبقى مرآة للتوافق الخلفي.
  configVersion: int("configVersion").default(1).notNull(),
  configJson: mediumtext("configJson"),
  updatedBy: int("updatedBy"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AdminGameConfigRow = typeof adminGameConfig.$inferSelect;
export type InsertAdminGameConfigRow = typeof adminGameConfig.$inferInsert;

/**
 * سجل نسخ إعدادات اللعبة (LiveOps V4 الدفعة 1): يحفظ لقطة قبل كل تعديل
 * لدعم الاسترجاع بنقرة واحدة مع الاحتفاظ بآخر 50 نسخة فقط.
 */
export const adminConfigHistory = mysqlTable("admin_config_history", {
  id: int("id").autoincrement().primaryKey(),
  configVersion: int("configVersion").notNull(),
  configJson: mediumtext("configJson").notNull(),
  summary: varchar("summary", { length: 240 }).notNull(),
  actorUserId: int("actorUserId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AdminConfigHistoryRow = typeof adminConfigHistory.$inferSelect;
export type InsertAdminConfigHistoryRow = typeof adminConfigHistory.$inferInsert;

/**
 * مخزن الوسائط المرفوعة من لوحة الإدارة (LiveOps V4 الدفعة 2):
 * الملفات الفعليّة تُحفظ خارج مجلد التطبيق في Docker Volume دائم (`MEDIA_STORAGE_DIR`).
 */
export const adminMediaAssets = mysqlTable("admin_media_assets", {
  id: varchar("id", { length: 36 }).primaryKey(),
  category: mysqlEnum("category", ["music", "sfx", "image"]).notNull(),
  originalName: varchar("originalName", { length: 160 }).notNull(),
  storagePath: varchar("storagePath", { length: 200 }).notNull(),
  mimeType: varchar("mimeType", { length: 64 }).notNull(),
  sizeBytes: int("sizeBytes").notNull(),
  sha256: varchar("sha256", { length: 64 }).notNull(),
  uploadedBy: int("uploadedBy").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type AdminMediaAssetRow = typeof adminMediaAssets.$inferSelect;
export type InsertAdminMediaAssetRow = typeof adminMediaAssets.$inferInsert;

/**
 * مكتبة المقطوعات الموسيقية الهجينة (LiveOps V4 الدفعة 2):
 * تشمل المقطوعات الثلاث المدمجة (قابلة للتعطيل وإعادة التسمية دون حذف) والمقطوعات المضافة/المرفوعة.
 */
export const adminMusicTracks = mysqlTable("admin_music_tracks", {
  id: varchar("id", { length: 64 }).primaryKey(),
  title: varchar("title", { length: 80 }).notNull(),
  maqam: varchar("maqam", { length: 80 }).notNull(),
  subtitle: varchar("subtitle", { length: 160 }).notNull(),
  sourceType: mysqlEnum("sourceType", ["builtin", "uploaded", "url"]).notNull(),
  mediaAssetId: varchar("mediaAssetId", { length: 36 }),
  externalUrl: varchar("externalUrl", { length: 500 }),
  enabled: int("enabled").default(1).notNull(),
  isDefault: int("isDefault").default(0).notNull(),
  unlockLevel: int("unlockLevel").default(1).notNull(),
  sortOrder: int("sortOrder").default(0).notNull(),
  stageTag: mysqlEnum("stageTag", ["any", "home", "match", "tension"]).default("any").notNull(),
  updatedBy: int("updatedBy"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AdminMusicTrackRow = typeof adminMusicTracks.$inferSelect;
export type InsertAdminMusicTrackRow = typeof adminMusicTracks.$inferInsert;

/**
 * مواسم لوحة المتصدرين (الدفعة 2 LiveOps): كل موسم يؤرشف لقطة أعلى 25
 * متصدراً (أسماء عامة فقط) عند بدئه. لا يُحذف تقدّم أي لاعب أبداً عند
 * بدء موسم جديد — `player_progress` يبقى كما هو.
 */
export const adminLeaderboardSeasons = mysqlTable("admin_leaderboard_seasons", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 80 }).notNull(),
  startedAt: timestamp("startedAt").defaultNow().notNull(),
  endedAt: timestamp("endedAt"),
  topSnapshotJson: text("topSnapshotJson"),
  createdBy: int("createdBy"),
});

export type AdminLeaderboardSeason = typeof adminLeaderboardSeasons.$inferSelect;
export type InsertAdminLeaderboardSeason = typeof adminLeaderboardSeasons.$inferInsert;

/**
 * سجل التدقيق الإداري لتوثيق تغييرات الأدوار والإيقاف وإعادة تعيين كلمات المرور والحذف والإعدادات.
 */
export const adminAuditLogs = mysqlTable(
  "admin_audit_logs",
  {
    id: int("id").autoincrement().primaryKey(),
    actorUserId: int("actorUserId").notNull(),
    targetUserId: int("targetUserId"),
    action: varchar("action", { length: 64 }).notNull(),
    details: text("details"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [index("idx_admin_audit_created_action").on(table.createdAt, table.action)],
);

export type AdminAuditLog = typeof adminAuditLogs.$inferSelect;
export type InsertAdminAuditLog = typeof adminAuditLogs.$inferInsert;

/**
 * الامتيازات والمنح المباشرة للاعبين (LiveOps V4 الدفعة 4): فتح مظاهر/ألقاب أو vip-all مع دعم الانتهاء والإلغاء.
 */
export const playerGrants = mysqlTable(
  "player_grants",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("userId").notNull(),
    rewardId: varchar("rewardId", { length: 48 }).notNull(),
    reason: varchar("reason", { length: 240 }),
    grantedBy: int("grantedBy").notNull(),
    expiresAt: timestamp("expiresAt"),
    revokedAt: timestamp("revokedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [index("idx_player_grants_user_id").on(table.userId)],
);

export type PlayerGrantRow = typeof playerGrants.$inferSelect;
export type InsertPlayerGrantRow = typeof playerGrants.$inferInsert;

/**
 * صندوق رسائل وهدايا اللاعب المباشر من لوحة الإدارة (LiveOps V4 الدفعة 4).
 */
export const playerInboxMessages = mysqlTable(
  "player_inbox_messages",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: int("userId").notNull(),
    kind: mysqlEnum("kind", ["notice", "warning", "gift"]).default("notice").notNull(),
    title: varchar("title", { length: 100 }).notNull(),
    body: text("body").notNull(),
    giftXp: int("giftXp").default(0).notNull(),
    giftRewardId: varchar("giftRewardId", { length: 48 }),
    sentBy: int("sentBy").notNull(),
    readAt: timestamp("readAt"),
    claimedAt: timestamp("claimedAt"),
    expiresAt: timestamp("expiresAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (table) => [index("idx_player_inbox_user_id").on(table.userId)],
);

export type PlayerInboxMessageRow = typeof playerInboxMessages.$inferSelect;
export type InsertPlayerInboxMessageRow = typeof playerInboxMessages.$inferInsert;


/**
 * رسائل الدردشة الحرة التي لم يفهمها المحلّل المحلي — مجهولة الهوية تمامًا
 * (لا userId ولا IP)، مطبَّعة ومقنَّعة، ومجمّعة حسب hash النص مع عدّاد تكرار.
 * تغذّي تبويب «تعلّم الدردشة» في لوحة الإدارة لتوسيع المعجم.
 */
export const chatUnmatchedMessages = mysqlTable(
  "chat_unmatched_messages",
  {
    id: int("id").autoincrement().primaryKey(),
    textHash: varchar("textHash", { length: 64 }).notNull().unique(),
    text: varchar("text", { length: 120 }).notNull(),
    addressee: varchar("addressee", { length: 16 }).default("table").notNull(),
    hits: int("hits").default(1).notNull(),
    status: mysqlEnum("status", ["new", "reviewed", "dismissed"]).default("new").notNull(),
    /** النية المقترحة من المصنّف الدلالي المحلي عند تجاوز عتبة الثقة (للاعتماد بنقرة في لوحة الإدارة). */
    suggestedIntent: varchar("suggestedIntent", { length: 24 }),
    /** نسبة ثقة الاقتراح (0..100) عند وجود suggestedIntent. */
    suggestedConfidence: int("suggestedConfidence"),
    firstSeenAt: timestamp("firstSeenAt").defaultNow().notNull(),
    lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
  },
  (table) => [index("idx_chat_unmatched_status_hits").on(table.status, table.hits)],
);

export type ChatUnmatchedMessageRow = typeof chatUnmatchedMessages.$inferSelect;
export type InsertChatUnmatchedMessageRow = typeof chatUnmatchedMessages.$inferInsert;

/**
 * نقاط وتصنيف المهارة (Elo-lite) لكل موسم مجلس ولكل لاعب مسجّل (Wave 2.3).
 * يحفظ أداء الموسم الحالي دون مساس بتقدّم اللاعب التراكمي في `player_progress`.
 */
export const seasonScores = mysqlTable(
  "season_scores",
  {
    id: int("id").autoincrement().primaryKey(),
    seasonId: int("seasonId").notNull(),
    userId: int("userId").notNull(),
    seasonXp: int("seasonXp").default(0).notNull(),
    rating: int("rating").default(1200).notNull(),
    peakRating: int("peakRating").default(1200).notNull(),
    onlineMatches: int("onlineMatches").default(0).notNull(),
    onlineWins: int("onlineWins").default(0).notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_season_scores_season_user").on(table.seasonId, table.userId),
    index("idx_season_scores_rank").on(table.seasonId, table.rating, table.seasonXp),
  ],
);

export type SeasonScoreRow = typeof seasonScores.$inferSelect;
export type InsertSeasonScoreRow = typeof seasonScores.$inferInsert;

/**
 * علاقات الصداقة وطلبات الصداقة بين اللاعبين المسجّلين (Wave 2.5).
 * الزوج مرتّب دائمًا (userLowId < userHighId) لمنع التكرار الثنائي.
 */
export const userFriendships = mysqlTable(
  "user_friendships",
  {
    id: int("id").autoincrement().primaryKey(),
    userLowId: int("userLowId").notNull(),
    userHighId: int("userHighId").notNull(),
    requesterId: int("requesterId").notNull(),
    status: mysqlEnum("status", ["pending", "accepted", "blocked"]).default("pending").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_user_friendships_pair").on(table.userLowId, table.userHighId),
    index("idx_user_friendships_low").on(table.userLowId, table.status),
    index("idx_user_friendships_high").on(table.userHighId, table.status),
  ],
);

export type UserFriendshipRow = typeof userFriendships.$inferSelect;
export type InsertUserFriendshipRow = typeof userFriendships.$inferInsert;

/**
 * بيانات المزامنة التفاضلية وشواهد حذف الشركاء المخصصين لكل حساب (Wave 2.5).
 * تدعم syncBootstrap بـ sinceVersion وتمنع إحياء الشركاء المحذوفين.
 */
export const userSyncMeta = mysqlTable("user_sync_meta", {
  userId: int("userId").notNull().primaryKey(),
  syncVersion: int("syncVersion").default(1).notNull(),
  deletedPartnersJson: text("deletedPartnersJson"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type UserSyncMetaRow = typeof userSyncMeta.$inferSelect;
export type InsertUserSyncMetaRow = typeof userSyncMeta.$inferInsert;

/**
 * تجميعات يومية مجهولة لقمع التجربة الأولى والاحتفاظ (Wave 2.1).
 * لا تخزّن أي معرّف مستخدم أو IP أو نص حر — أعداد مجمّعة فقط لكل (dayKey, platform, event).
 */
export const dailyTelemetryRollups = mysqlTable(
  "daily_telemetry_rollups",
  {
    id: int("id").autoincrement().primaryKey(),
    dayKey: varchar("dayKey", { length: 10 }).notNull(),
    platform: varchar("platform", { length: 16 }).notNull(),
    event: varchar("event", { length: 40 }).notNull(),
    hits: int("hits").default(1).notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_telemetry_day_platform_event").on(table.dayKey, table.platform, table.event),
    index("idx_telemetry_day_key").on(table.dayKey),
  ],
);

export type DailyTelemetryRollupRow = typeof dailyTelemetryRollups.$inferSelect;
export type InsertDailyTelemetryRollupRow = typeof dailyTelemetryRollups.$inferInsert;

/**
 * تجميعات يومية مجهولة لبصمات الأعطال (Wave 2.5).
 * خالية تمامًا من البيانات الشخصية — بدون معرّفات حساب أو عناوين شبكة أو نصوص خام.
 */
export const dailyCrashRollups = mysqlTable(
  "daily_crash_rollups",
  {
    id: int("id").autoincrement().primaryKey(),
    dayKey: varchar("dayKey", { length: 10 }).notNull(),
    platform: varchar("platform", { length: 16 }).notNull(),
    appVersion: varchar("appVersion", { length: 24 }).notNull(),
    kind: varchar("kind", { length: 20 }).notNull(),
    fatal: int("fatal").default(0).notNull(),
    fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
    sampleMessage: varchar("sampleMessage", { length: 180 }).notNull(),
    hits: int("hits").default(1).notNull(),
    firstSeenAt: timestamp("firstSeenAt").defaultNow().notNull(),
    lastSeenAt: timestamp("lastSeenAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_crash_day_plat_ver_fp").on(
      table.dayKey,
      table.platform,
      table.appVersion,
      table.fingerprint,
    ),
    index("idx_crash_day_key").on(table.dayKey),
  ],
);

export type DailyCrashRollupRow = typeof dailyCrashRollups.$inferSelect;
export type InsertDailyCrashRollupRow = typeof dailyCrashRollups.$inferInsert;
