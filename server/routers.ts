import { TRPCError } from "@trpc/server";
import { COOKIE_NAME } from "../shared/const.js";
import { PersonaGenomeSchema } from "../lib/tarneeb/network-protocol";
import { getCampaignSummary, mergeCampaignState, type CampaignState } from "../lib/tarneeb/campaign/state";
import { MAX_PROGRESS_BYTES, ProgressionStateSchema } from "../lib/tarneeb/progression/schema";
import { mergeProgression, type ProgressionState } from "../lib/tarneeb/progression/state";
import { mergePuzzleState } from "../lib/tarneeb/puzzles/state";
import {
  CampaignStateSchema,
  MAX_CAMPAIGN_BYTES,
  MAX_PUZZLES_BYTES,
  MAX_ROUND_STATS_BYTES,
  PuzzleStateSchema,
  RoundStatsPayloadSchema,
  mergeRoundRecords,
} from "../lib/tarneeb/sync-schemas";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, protectedProcedure, publicProcedure, router, staffProcedure } from "./_core/trpc";
import {
  ADMIN_SERVER_CACHE_SCOPES,
  AdminActionError,
  adjustUserProgression,
  changeAdminUserRole,
  claimPlayerInboxGift,
  clearAdminServerCaches,
  closeActiveRoom,
  createAdminMusicTrack,
  deleteAdminMediaAsset,
  deleteAdminMusicTrack,
  deleteAdminUser,
  exportAdminUsersCsv,
  getActivePlayerRewardIds,
  getAdminAnalytics,
  getAdminAnalyticsFresh,
  getAdminDiagnosticsSummary,
  getAdminOverview,
  getAdminOverviewFresh,
  getAdminPlayerDetail,
  getAdminServerCachesSummary,
  getGameAdminConfig,
  getGameAdminConfigWithVersion,
  getManagedGameAdminConfigWithVersion,
  grantPlayerReward,
  listActiveRooms,
  listAdminAuditLogs,
  listAdminMediaAssets,
  listAdminMusicTracks,
  listAdminUsers,
  listConfigHistory,
  listLeaderboardSeasons,
  listPlayerInboxAdmin,
  listPlayerOwnInbox,
  listPublicMusicCatalog,
  listUserGrants,
  markPlayerInboxRead,
  resetAdminUserPassword,
  revokeAdminUserSessions,
  revokePlayerGrant,
  rollbackGameAdminConfig,
  runBulkUserAction,
  sendPlayerInboxMessage,
  setAdminUserChatMuted,
  setAdminUserSuspended,
  setUserLeaderboardHidden,
  startNewLeaderboardSeason,
  updateAdminMusicTrack,
  updateAdminUserNotes,
  updateAdminUserProfile,
  updateGameAdminConfig,
} from "./admin-db";
import * as db from "./db";
import { getSeasonLeaderboard, recordSeasonXpDelta } from "./seasons-db";
import { GRANTABLE_REWARD_IDS } from "../shared/admin-rbac";
import {
  gameAdminConfigSchema,
  isSafeHttpsUrl,
  stripPrivateConfigForPublic,
} from "../shared/game-admin-config";
import {
  UNMATCHED_CHAT_ADDRESSEES,
  UNMATCHED_CHAT_STATUSES,
  UNMATCHED_CHAT_TEXT_MAX,
  UnmatchedChatReportSchema,
} from "../shared/chat-insights";
import { CHAT_LEXICON_INTENTS } from "../shared/chat-lexicon";
import {
  addChatLexiconPhrase,
  deleteUnmatchedChatMessages,
  getChatLexiconConfig,
  listUnmatchedChatMessages,
  recordUnmatchedChatMessages,
  recordUnmatchedChatSuggestion,
  saveChatLexiconConfig,
  setUnmatchedChatStatus,
} from "./chat-insights-db";
import { analyzeFreeTextMessage } from "../lib/tarneeb/chat/free-text";
import { compileChatLexicon } from "../lib/tarneeb/chat/lexicon";
import type { MatchState } from "../lib/tarneeb/types";
import {
  SEMANTIC_ACCEPT_CONFIDENCE,
  SEMANTIC_DECISION_LOG_MAX,
  serverChatSemanticClassifier,
} from "./chat-semantic-classifier";
import { TelemetryEventBatchSchema } from "../shared/telemetry";
import { getTelemetrySummary, recordTelemetryEvents } from "./telemetry-db";
import { CrashReportBatchSchema } from "../shared/crash-telemetry";
import { getCrashTelemetrySummary, recordCrashReports } from "./crash-telemetry-db";
import {
  FriendRespondInputSchema,
  FriendSearchInputSchema,
  FriendTargetInputSchema,
} from "../shared/friends";
import {
  listFriendsSnapshot,
  removeFriendship,
  respondFriendRequest,
  searchPlayersForFriends,
  sendFriendRequest,
} from "./friends-db";
import { liveRoomInfrastructure } from "./game/room-registry";
import { createHttpRateLimiter } from "./game/http-rate-limit";
import { z } from "zod";

const GrantableRewardIdSchema = z.enum(GRANTABLE_REWARD_IDS);

/** 6 دفعات/دقيقة لكل IP (كل دفعة ≤ 10 رسائل) — يكفي لعب طبيعي ويمنع الإغراق. */
const unmatchedChatReportAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 6 });
/** 6 طلبات تصنيف دلالي/دقيقة لكل IP (للرسائل منخفضة الثقة فقط). */
const chatSemanticClassifyAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 6 });
/** 20 دفعة/دقيقة لكل IP لأحداث قمع التجربة الأولى المجهولة. */
const telemetryReportAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 20 });
/** 20 دفعة/دقيقة لكل IP لتقارير الأعطال المجهولة. */
const crashReportAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 20 });
/** حدود البحث وطلبات الصداقة لكل مستخدم. */
const friendSearchAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 20 });
const friendRequestAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 15 });

export const MAX_PARTNER_GENOME_BYTES = 4096;
export const MAX_EVOLVED_PERSONAS_BYTES = 16_384;

const EvolvedPersonaIdSchema = z.enum([
  "layaan",
  "walid",
  "jihad",
  "rania",
  "abdulsalam",
  "hassan",
  "humam",
]);

const EvolvedPersonaRecordSchema = z.object({
  genome: PersonaGenomeSchema,
  generation: z.number().int().min(0).max(1_000_000),
  lastFitness: z.number().finite().min(0).max(1),
  stagnantGenerations: z.number().int().min(0).max(1_000_000),
  stabilizedAtGeneration: z.number().int().min(0).max(1_000_000).nullable(),
  updatedAt: z.number().finite().min(0),
  lastNote: z.string().max(120).nullable().optional(),
  lastShadowGenome: PersonaGenomeSchema.nullable().optional(),
});

export const EvolvedPersonasMapSchema = z.partialRecord(
  EvolvedPersonaIdSchema,
  EvolvedPersonaRecordSchema,
);

export const MAX_INITIAL_SYNC_XP = 25_000;
const MIN_XP_SYNC_GAIN = 2_500;
const MAX_XP_GAIN_PER_HOUR = 1_500;

export function capClientProgressXp(
  incoming: ProgressionState,
  existing: { state: ProgressionState; updatedAt?: Date | string | null } | null,
  nowMs = Date.now(),
): ProgressionState {
  if (!existing) {
    if (incoming.totalXp <= MAX_INITIAL_SYNC_XP) return incoming;
    return { ...incoming, totalXp: MAX_INITIAL_SYNC_XP };
  }
  const updatedMs = existing.updatedAt ? new Date(existing.updatedAt).getTime() : NaN;
  const elapsedHours = Number.isFinite(updatedMs) ? Math.max(0, (nowMs - updatedMs) / 3_600_000) : 1;
  const maxGain = Math.min(
    MAX_INITIAL_SYNC_XP,
    Math.max(MIN_XP_SYNC_GAIN, Math.ceil(elapsedHours * MAX_XP_GAIN_PER_HOUR)),
  );
  const maxAllowed = existing.state.totalXp + maxGain;
  if (incoming.totalXp <= maxAllowed) return incoming;
  return { ...incoming, totalXp: maxAllowed };
}

function mapAdminError(error: unknown): never {
  if (error instanceof AdminActionError) {
    const code =
      error.code === "NOT_FOUND"
        ? "NOT_FOUND"
        : error.code === "FORBIDDEN"
          ? "FORBIDDEN"
          : error.code === "DATABASE_UNAVAILABLE"
            ? "INTERNAL_SERVER_ERROR"
            : error.code === "INVALID_PASSWORD"
              ? "BAD_REQUEST"
              : error.code === "INVALID_INPUT"
                ? "BAD_REQUEST"
                : "CONFLICT";
    throw new TRPCError({ code, message: error.message });
  }
  throw error;
}

export const appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => {
      const user = opts.ctx.user;
      if (!user) return null;
      return {
        id: user.id,
        openId: user.openId,
        username: user.username ?? null,
        name: user.name ?? null,
        email: user.email ?? null,
        phone: user.phone ?? null,
        phoneCountryCode: user.phoneCountryCode ?? null,
        loginMethod: user.loginMethod ?? null,
        role: user.role,
        status: user.status,
        suspendedAt: user.suspendedAt ?? null,
        suspendedUntil: user.suspendedUntil ?? null,
        suspensionReason: user.suspensionReason ?? null,
        chatMutedUntil: user.chatMutedUntil ?? null,
        chatMuteReason: user.chatMuteReason ?? null,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        lastSignedIn: user.lastSignedIn,
      };
    }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),

  tarneeb: router({
    getProfile: protectedProcedure.query(({ ctx }) => db.getPlayerProfile(ctx.user.id)),
    saveProfile: protectedProcedure
      .input(z.object({
        name: z.string().min(1).max(30),
        avatarKey: z.string().min(1).max(64),
        titleKey: z.string().min(1).max(24).nullable().optional(),
      }))
      .mutation(({ ctx, input }) => db.upsertPlayerProfile({
        userId: ctx.user.id,
        name: input.name,
        avatarKey: input.avatarKey,
        ...(input.titleKey !== undefined ? { titleKey: input.titleKey } : {}),
      })),
    getProgress: protectedProcedure.query(({ ctx }) => db.getPlayerProgress(ctx.user.id)),
    saveProgress: protectedProcedure
      .input(z.object({ data: z.string().min(2).max(MAX_PROGRESS_BYTES) }))
      .mutation(async ({ ctx, input }) => {
        if (Buffer.byteLength(input.data, "utf8") > MAX_PROGRESS_BYTES) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Progress payload exceeds maximum size" });
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(input.data);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid progress JSON" });
        }
        const validated = ProgressionStateSchema.safeParse(parsed);
        if (!validated.success) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid progress payload" });
        }

        const mergeAndPersist = async (tx?: db.DbClient) => {
          let safeState = validated.data;
          const existing = tx
            ? await db.getPlayerProgress(ctx.user.id, tx, { forUpdate: true })
            : await db.getPlayerProgress(ctx.user.id);
          let hasValidExisting = false;
          let prevTotalXp = 0;
          if (existing && typeof existing.data === "string") {
            try {
              const existingParsed = ProgressionStateSchema.safeParse(JSON.parse(existing.data));
              if (existingParsed.success) {
                hasValidExisting = true;
                prevTotalXp = existingParsed.data.totalXp;
                const serverRev = existingParsed.data.adminRevision ?? 0;
                const rawClientRev = validated.data.adminRevision ?? 0;
                // مراجعة أعلى من الخادم مستحيلة شرعًا (تُرفع إداريًا فقط) — تُعامَل كـ 0 لتغلب نسخة الخادم.
                const clientRev = rawClientRev <= serverRev ? rawClientRev : 0;
                const { adminRevision: _ignoredRev, ...clientBase } = validated.data;
                const xpCappedClient = capClientProgressXp(clientBase, {
                  state: existingParsed.data,
                  updatedAt: existing.updatedAt,
                });
                const cappedClient = clientRev > 0 ? { ...xpCappedClient, adminRevision: clientRev } : xpCappedClient;
                safeState = mergeProgression(cappedClient, existingParsed.data);
              }
            } catch {
              // تجاهل صف تالف سابق واستبدله بالحالة الصالحة الواردة.
            }
          }
          if (!hasValidExisting) {
            const { adminRevision: _ignoredRev, ...clientBase } = safeState;
            safeState = capClientProgressXp(clientBase, null);
          }
          const totalXp = safeState.totalXp;
          const data = JSON.stringify(safeState);
          if (tx) {
            await db.upsertPlayerProgress({ userId: ctx.user.id, data, totalXp }, tx);
          } else {
            await db.upsertPlayerProgress({ userId: ctx.user.id, data, totalXp });
          }
          return { ok: true, totalXp, xpDelta: Math.max(0, totalXp - prevTotalXp) } as const;
        };

        const dbConn = await db.getDb();
        const result = dbConn
          ? await dbConn.transaction(async (tx) => mergeAndPersist(tx as unknown as db.DbClient))
          : await mergeAndPersist();
        if (dbConn && result.xpDelta > 0) {
          void recordSeasonXpDelta(ctx.user.id, Math.min(2500, result.xpDelta)).catch(() => undefined);
        }
        return { ok: result.ok, totalXp: result.totalXp } as const;
      }),
    getEvolvedPersonas: protectedProcedure.query(({ ctx }) => db.getEvolvedPersonas(ctx.user.id)),
    saveEvolvedPersonas: protectedProcedure
      .input(z.object({ data: z.string().min(2).max(MAX_EVOLVED_PERSONAS_BYTES) }))
      .mutation(async ({ ctx, input }) => {
        if (Buffer.byteLength(input.data, "utf8") > MAX_EVOLVED_PERSONAS_BYTES) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Evolved personas payload exceeds maximum size" });
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(input.data);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid evolved personas JSON" });
        }
        const validated = EvolvedPersonasMapSchema.safeParse(parsed);
        if (!validated.success) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid evolved personas payload" });
        }
        let safeMap = validated.data;
        const existing = await db.getEvolvedPersonas(ctx.user.id);
        if (existing && typeof existing.data === "string") {
          try {
            const existingParsed = EvolvedPersonasMapSchema.safeParse(JSON.parse(existing.data));
            if (existingParsed.success) {
              const merged: z.infer<typeof EvolvedPersonasMapSchema> = {};
              for (const id of EvolvedPersonaIdSchema.options) {
                const inc = validated.data[id];
                const cur = existingParsed.data[id];
                if (!inc && !cur) continue;
                if (inc && !cur) merged[id] = inc;
                else if (!inc && cur) merged[id] = cur;
                else if (cur!.generation > inc!.generation) merged[id] = cur!;
                else if (inc!.generation > cur!.generation) merged[id] = inc!;
                else if (cur!.updatedAt > inc!.updatedAt) merged[id] = cur!;
                else merged[id] = inc!;
              }
              safeMap = merged;
            }
          } catch {
            // تجاهل صف تالف سابق.
          }
        }
        const data = JSON.stringify(safeMap);
        await db.upsertEvolvedPersonas({ userId: ctx.user.id, data });
        return { ok: true } as const;
      }),
    getCampaign: protectedProcedure.query(({ ctx }) => db.getPlayerCampaign(ctx.user.id)),
    saveCampaign: protectedProcedure
      .input(z.object({ data: z.string().min(2).max(MAX_CAMPAIGN_BYTES) }))
      .mutation(async ({ ctx, input }) => {
        if (Buffer.byteLength(input.data, "utf8") > MAX_CAMPAIGN_BYTES) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Campaign payload exceeds maximum size" });
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(input.data);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid campaign JSON" });
        }
        const validated = CampaignStateSchema.safeParse(parsed);
        if (!validated.success) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid campaign payload" });
        }
        let safeState = validated.data as CampaignState;
        const existing = await db.getPlayerCampaign(ctx.user.id);
        if (existing && typeof existing.data === "string") {
          try {
            const existingParsed = CampaignStateSchema.safeParse(JSON.parse(existing.data));
            if (existingParsed.success) {
              safeState = mergeCampaignState(safeState, existingParsed.data as CampaignState);
            }
          } catch {
            // تجاهل صف تالف سابق.
          }
        }
        const totalStars = getCampaignSummary(safeState).totalStars;
        const data = JSON.stringify(safeState);
        await db.upsertPlayerCampaign({ userId: ctx.user.id, data, totalStars });
        return { ok: true, totalStars } as const;
      }),
    getPuzzles: protectedProcedure.query(({ ctx }) => db.getPlayerPuzzles(ctx.user.id)),
    savePuzzles: protectedProcedure
      .input(z.object({ data: z.string().min(2).max(MAX_PUZZLES_BYTES) }))
      .mutation(async ({ ctx, input }) => {
        if (Buffer.byteLength(input.data, "utf8") > MAX_PUZZLES_BYTES) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Puzzles payload exceeds maximum size" });
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(input.data);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid puzzles JSON" });
        }
        const validated = PuzzleStateSchema.safeParse(parsed);
        if (!validated.success) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid puzzles payload" });
        }
        let safeState = validated.data;
        const existing = await db.getPlayerPuzzles(ctx.user.id);
        if (existing && typeof existing.data === "string") {
          try {
            const existingParsed = PuzzleStateSchema.safeParse(JSON.parse(existing.data));
            if (existingParsed.success) {
              safeState = mergePuzzleState(safeState, existingParsed.data);
            }
          } catch {
            // تجاهل صف تالف سابق.
          }
        }
        const solvedCount = safeState.solvedIds.length;
        const data = JSON.stringify(safeState);
        await db.upsertPlayerPuzzles({ userId: ctx.user.id, data, solvedCount });
        return { ok: true, solvedCount } as const;
      }),
    getRoundStats: protectedProcedure.query(({ ctx }) => db.getPlayerRoundStats(ctx.user.id)),
    saveRoundStats: protectedProcedure
      .input(z.object({ data: z.string().min(2).max(MAX_ROUND_STATS_BYTES) }))
      .mutation(async ({ ctx, input }) => {
        if (Buffer.byteLength(input.data, "utf8") > MAX_ROUND_STATS_BYTES) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Round stats payload exceeds maximum size" });
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(input.data);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid round stats JSON" });
        }
        const validated = RoundStatsPayloadSchema.safeParse(parsed);
        if (!validated.success) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid round stats payload" });
        }
        let safeRecords = validated.data;
        const existing = await db.getPlayerRoundStats(ctx.user.id);
        if (existing && typeof existing.data === "string") {
          try {
            const existingParsed = RoundStatsPayloadSchema.safeParse(JSON.parse(existing.data));
            if (existingParsed.success) {
              safeRecords = mergeRoundRecords(safeRecords, existingParsed.data);
            }
          } catch {
            // تجاهل صف تالف سابق.
          }
        }
        const totalRounds = safeRecords.length;
        const data = JSON.stringify(safeRecords);
        await db.upsertPlayerRoundStats({ userId: ctx.user.id, data, totalRounds });
        return { ok: true, totalRounds } as const;
      }),
    getLeaderboard: publicProcedure
      .input(z.object({ limit: z.number().int().min(1).max(50).optional() }).optional())
      .query(async ({ ctx, input }) => {
        const config = await getGameAdminConfig();
        if (!config.features.leaderboardEnabled) {
          return {
            available: false,
            entries: [],
            myEntry: null,
            disabledReason: "تم إيقاف لوحة المتصدرين مؤقتًا من الإدارة.",
          };
        }
        return db.getGlobalLeaderboard(input?.limit ?? 25, ctx.user?.id ?? null);
      }),
    getSeasonLeaderboard: publicProcedure
      .input(z.object({ limit: z.number().int().min(1).max(50).optional() }).optional())
      .query(async ({ ctx, input }) => {
        const config = await getGameAdminConfig();
        if (!config.features.leaderboardEnabled) {
          return {
            available: false,
            season: null,
            entries: [],
            myEntry: null,
            hallOfFame: [],
            disabledReason: "تم إيقاف لوحة المتصدرين مؤقتًا من الإدارة.",
          };
        }
        return getSeasonLeaderboard(input?.limit ?? 25, ctx.user?.id ?? null);
      }),
    getPublicConfig: publicProcedure.query(async () => {
      const [{ config, version }, musicCatalog] = await Promise.all([
        getGameAdminConfigWithVersion(),
        listPublicMusicCatalog(),
      ]);
      return { ...stripPrivateConfigForPublic(config), version, musicCatalog };
    }),
    /**
     * تقرير مجهول للرسائل الحرة غير المفهومة (لا يُخزَّن userId ولا IP مع النص).
     * حد معدل لكل IP في الذاكرة؛ التجاوز يُتجاهل بصمت دون خطأ للعميل.
     */
    reportUnmatchedChat: publicProcedure
      .input(UnmatchedChatReportSchema)
      .mutation(async ({ ctx, input }) => {
        const key = ctx.req.ip || ctx.req.socket?.remoteAddress || "unknown";
        if (!unmatchedChatReportAllowed(key)) return { accepted: 0 };
        return recordUnmatchedChatMessages(input.items);
      }),
    /**
     * تقرير مجهول مجمّع لأحداث قمع التجربة الأولى والاحتفاظ (بلا userId ولا IP ولا نصوص حرة).
     */
    reportTelemetry: publicProcedure
      .input(TelemetryEventBatchSchema)
      .mutation(async ({ ctx, input }) => {
        const key = ctx.req.ip || ctx.req.socket?.remoteAddress || "unknown";
        if (!telemetryReportAllowed(key)) return { accepted: 0 };
        return recordTelemetryEvents(input.items);
      }),
    /**
     * تقرير أعطال مجهول مجمّع (بلا userId ولا IP ولا نصوص خام).
     */
    reportCrash: publicProcedure
      .input(CrashReportBatchSchema)
      .mutation(async ({ ctx, input }) => {
        const key = ctx.req.ip || ctx.req.socket?.remoteAddress || "unknown";
        if (!crashReportAllowed(key)) return { accepted: 0 };
        return recordCrashReports(input.items);
      }),
    /**
     * سحب موحّد لحالة الحساب كاملةً في طلب واحد مع دعم sinceVersion وشواهد حذف الشركاء.
     */
    syncBootstrap: protectedProcedure
      .input(z.object({ sinceVersion: z.number().int().min(0).optional() }).optional())
      .query(async ({ ctx, input }) => {
        const meta = await db.getUserSyncMeta(ctx.user.id);
        if (
          input?.sinceVersion !== undefined &&
          input.sinceVersion > 0 &&
          input.sinceVersion === meta.syncVersion
        ) {
          return {
            unchanged: true as const,
            syncVersion: meta.syncVersion,
            deletedPartners: meta.deletedPartners,
          };
        }
        const [profile, partners, progress, evolvedPersonas, campaign, puzzles, roundStats] =
          await Promise.all([
            db.getPlayerProfile(ctx.user.id),
            db.getCustomPartners(ctx.user.id),
            db.getPlayerProgress(ctx.user.id),
            db.getEvolvedPersonas(ctx.user.id),
            db.getPlayerCampaign(ctx.user.id),
            db.getPlayerPuzzles(ctx.user.id),
            db.getPlayerRoundStats(ctx.user.id),
          ]);
        return {
          unchanged: false as const,
          syncVersion: meta.syncVersion,
          deletedPartners: meta.deletedPartners,
          profile: profile ?? null,
          partners,
          progress: progress ?? null,
          evolvedPersonas: evolvedPersonas ?? null,
          campaign: campaign ?? null,
          puzzles: puzzles ?? null,
          roundStats: roundStats ?? null,
        };
      }),
    /**
     * الأصدقاء والزملاء (Wave 2.5) — بيانات عامة فقط بدون أي PII أو إشارات داخلية.
     */
    listFriends: protectedProcedure.query(({ ctx }) =>
      listFriendsSnapshot(ctx.user.id, liveRoomInfrastructure.getOnlineUserIds?.()),
    ),
    searchPlayers: protectedProcedure
      .input(FriendSearchInputSchema)
      .query(({ ctx, input }) => {
        if (!friendSearchAllowed(`u_${ctx.user.id}`)) {
          throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "عمليات بحث كثيرة جدًا، حاول بعد لحظات." });
        }
        return searchPlayersForFriends(
          ctx.user.id,
          input.query,
          liveRoomInfrastructure.getOnlineUserIds?.(),
        );
      }),
    sendFriendRequest: protectedProcedure
      .input(FriendTargetInputSchema)
      .mutation(({ ctx, input }) => {
        if (!friendRequestAllowed(`u_${ctx.user.id}`)) {
          throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "طلبات صداقة كثيرة جدًا، حاول بعد دقيقة." });
        }
        return sendFriendRequest(ctx.user.id, input.targetUserId);
      }),
    respondFriendRequest: protectedProcedure
      .input(FriendRespondInputSchema)
      .mutation(({ ctx, input }) =>
        respondFriendRequest(ctx.user.id, input.requesterId, input.action),
      ),
    removeFriend: protectedProcedure
      .input(FriendTargetInputSchema)
      .mutation(({ ctx, input }) => removeFriendship(ctx.user.id, input.targetUserId)),
    /**
     * تصنيف دلالي محلي (ONNX INT8 على الخادم) للرسائل التي لم يفهمها المحلّل المحلي.
     * مجهول الهوية، مقنّع، محدد بـ 6/دقيقة لكل IP ومهلة 900ms؛ أي خطأ يعيد intent: null بهدوء.
     */
    classifyChatIntent: publicProcedure
      .input(
        z
          .object({
            text: z.string().trim().min(2).max(UNMATCHED_CHAT_TEXT_MAX),
            addressee: z.enum(UNMATCHED_CHAT_ADDRESSEES).default("table"),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        const key = ctx.req.ip || ctx.req.socket?.remoteAddress || "unknown";
        if (!chatSemanticClassifyAllowed(key)) {
          return { intent: null, confidence: 0, source: "daily_limit" as const };
        }
        const config = await getGameAdminConfig();
        const lexicon = config.content.chatLexicon;
        const result = await serverChatSemanticClassifier.classify(input.text, lexicon);
        if (result.intent && result.confidence >= SEMANTIC_ACCEPT_CONFIDENCE) {
          void recordUnmatchedChatSuggestion(
            input.text,
            input.addressee,
            result.intent,
            result.confidence,
          );
        }
        return {
          intent: result.intent,
          confidence: result.confidence,
          source: result.source,
        };
      }),
    listCustomPartners: protectedProcedure.query(({ ctx }) => db.getCustomPartners(ctx.user.id)),
    deleteCustomPartner: protectedProcedure
      .input(z.object({ id: z.string().min(1).max(36) }))
      .mutation(async ({ ctx, input }) => {
        const config = await getGameAdminConfig();
        if (!config.features.customPartnerSyncEnabled) {
          throw new TRPCError({ code: "FORBIDDEN", message: "تم إيقاف مزامنة الشريك المخصص مؤقتًا من الإدارة." });
        }
        return db.deleteCustomPartner(ctx.user.id, input.id);
      }),
    saveCustomPartner: protectedProcedure
      .input(z.object({
        id: z.string().min(1).max(36),
        name: z.string().min(1).max(30),
        avatarKey: z.string().min(1).max(64),
        genome: z.string().min(2).max(MAX_PARTNER_GENOME_BYTES),
        generation: z.number().int().min(0),
        stagnantGenerations: z.number().int().min(0),
      }))
      .mutation(async ({ ctx, input }) => {
        const config = await getGameAdminConfig();
        if (!config.features.customPartnerSyncEnabled) {
          throw new TRPCError({ code: "FORBIDDEN", message: "تم إيقاف مزامنة الشريك المخصص مؤقتًا من الإدارة." });
        }
        if (Buffer.byteLength(input.genome, "utf8") > MAX_PARTNER_GENOME_BYTES) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Partner genome exceeds maximum size" });
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(input.genome);
        } catch {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid partner genome JSON" });
        }
        const validated = PersonaGenomeSchema.safeParse(parsed);
        if (!validated.success) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid partner genome JSON" });
        }
        try {
          await db.upsertCustomPartner({ userId: ctx.user.id, ...input });
        } catch (error) {
          if (error instanceof db.CustomPartnerOwnershipError) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Custom partner does not belong to current user" });
          }
          throw error;
        }
      }),
    getMyGrants: protectedProcedure.query(async ({ ctx }) => {
      const rewardIds = await getActivePlayerRewardIds(ctx.user.id);
      return { rewardIds };
    }),
    listMyInbox: protectedProcedure.query(async ({ ctx }) => {
      const items = await listPlayerOwnInbox(ctx.user.id);
      return { items };
    }),
    markInboxRead: protectedProcedure
      .input(z.object({ messageId: z.string().trim().min(1).max(36) }).strict())
      .mutation(async ({ ctx, input }) => {
        try {
          return await markPlayerInboxRead(ctx.user.id, input.messageId);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    claimInboxGift: protectedProcedure
      .input(z.object({ messageId: z.string().trim().min(1).max(36) }).strict())
      .mutation(async ({ ctx, input }) => {
        try {
          return await claimPlayerInboxGift(ctx.user.id, input.messageId);
        } catch (error) {
          mapAdminError(error);
        }
      }),
  }),

  admin: router({
    overview: staffProcedure
      .input(z.object({ bypassCache: z.boolean().optional() }).strict().optional())
      .query(async ({ input }) => {
        try {
          return input?.bypassCache ? await getAdminOverviewFresh() : await getAdminOverview();
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listUsers: staffProcedure
      .input(
        z.object({
          search: z.string().max(120).optional(),
          status: z.enum(["all", "active", "suspended"]).optional(),
          role: z.enum(["all", "admin", "moderator", "user"]).optional(),
          cursor: z.number().int().positive().optional(),
          limit: z.number().int().min(1).max(50).default(25),
        }),
      )
      .query(async ({ input }) => {
        try {
          return await listAdminUsers(input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    getPlayerDetail: staffProcedure
      .input(z.object({ userId: z.number().int().positive() }).strict())
      .query(async ({ input }) => {
        try {
          return await getAdminPlayerDetail(input.userId);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    changeUserRole: adminProcedure
      .input(
        z.object({
          userId: z.number().int().positive(),
          role: z.enum(["user", "moderator", "admin"]),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await changeAdminUserRole(ctx.user.id, input.userId, input.role);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    updateUserProfile: adminProcedure
      .input(
        z
          .object({
            userId: z.number().int().positive(),
            name: z.string().trim().min(1).max(30).optional(),
            email: z.string().trim().max(254).nullable().optional(),
            phone: z.string().trim().max(32).nullable().optional(),
            phoneCountryCode: z.string().trim().max(8).nullable().optional(),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await updateAdminUserProfile(ctx.user.id, input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    updateUserAdminNotes: staffProcedure
      .input(
        z
          .object({
            userId: z.number().int().positive(),
            notes: z.string().max(4000),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await updateAdminUserNotes(ctx.user.id, input.userId, input.notes);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    setUserSuspended: staffProcedure
      .input(
        z.object({
          userId: z.number().int().positive(),
          suspended: z.boolean(),
          reason: z.string().max(300).optional(),
          durationHours: z.number().int().min(1).max(8760).nullable().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await setAdminUserSuspended(ctx.user.id, input.userId, input.suspended, input.reason, {
            durationHours: input.durationHours,
            actorRole: ctx.user.role,
          });
        } catch (error) {
          mapAdminError(error);
        }
      }),
    setUserChatMuted: staffProcedure
      .input(
        z
          .object({
            userId: z.number().int().positive(),
            muted: z.boolean(),
            reason: z.string().max(300).optional(),
            durationHours: z.number().int().min(1).max(8760).nullable().optional(),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await setAdminUserChatMuted(ctx.user.id, input.userId, input.muted, {
            durationHours: input.durationHours,
            reason: input.reason,
            actorRole: ctx.user.role,
          });
        } catch (error) {
          mapAdminError(error);
        }
      }),
    revokeUserSessions: staffProcedure
      .input(
        z
          .object({
            userId: z.number().int().positive(),
            reason: z.string().trim().min(1).max(300),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await revokeAdminUserSessions(ctx.user.id, input.userId, input.reason, ctx.user.role);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    resetUserPassword: adminProcedure
      .input(
        z.object({
          userId: z.number().int().positive(),
          newPassword: z.string().min(6).max(128),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await resetAdminUserPassword(ctx.user.id, input.userId, input.newPassword);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    deleteUser: adminProcedure
      .input(
        z.object({
          userId: z.number().int().positive(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await deleteAdminUser(ctx.user.id, input.userId);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listUserGrants: staffProcedure
      .input(z.object({ userId: z.number().int().positive() }).strict())
      .query(async ({ input }) => {
        try {
          return await listUserGrants(input.userId);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    grantPlayerReward: adminProcedure
      .input(
        z
          .object({
            userId: z.number().int().positive(),
            rewardId: GrantableRewardIdSchema,
            reason: z.string().max(240).optional(),
            expiresAt: z.string().max(64).nullable().optional(),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await grantPlayerReward(ctx.user.id, input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    revokePlayerGrant: adminProcedure
      .input(
        z
          .object({
            grantId: z.string().trim().min(1).max(36),
            reason: z.string().max(240).optional(),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await revokePlayerGrant(ctx.user.id, input.grantId, input.reason);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listPlayerInboxAdmin: staffProcedure
      .input(z.object({ userId: z.number().int().positive() }).strict())
      .query(async ({ input }) => {
        try {
          return await listPlayerInboxAdmin(input.userId);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    sendPlayerInboxMessage: staffProcedure
      .input(
        z
          .object({
            userId: z.number().int().positive(),
            kind: z.enum(["notice", "warning", "gift"]),
            title: z.string().trim().min(1).max(100),
            body: z.string().trim().min(1).max(2000),
            giftXp: z.number().int().min(0).max(100_000).optional(),
            giftRewardId: GrantableRewardIdSchema.nullable().optional(),
            expiresAt: z.string().max(64).nullable().optional(),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await sendPlayerInboxMessage(ctx.user.id, ctx.user.role, input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    bulkUserAction: adminProcedure
      .input(
        z
          .object({
            userIds: z.array(z.number().int().positive()).min(1).max(50),
            action: z.enum([
              "suspend",
              "unsuspend",
              "mute_chat",
              "unmute_chat",
              "hide_leaderboard",
              "show_leaderboard",
              "revoke_sessions",
              "send_notice",
            ]),
            reason: z.string().max(300).optional(),
            durationHours: z.number().int().min(1).max(8760).nullable().optional(),
            title: z.string().trim().max(100).optional(),
            body: z.string().trim().max(2000).optional(),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await runBulkUserAction(ctx.user.id, ctx.user.role, input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    exportUsersCsv: adminProcedure
      .input(
        z
          .object({
            search: z.string().max(120).optional(),
            status: z.enum(["all", "active", "suspended"]).optional(),
            role: z.enum(["all", "admin", "moderator", "user"]).optional(),
          })
          .strict()
          .optional(),
      )
      .query(async ({ input }) => {
        try {
          return await exportAdminUsersCsv(input ?? {});
        } catch (error) {
          mapAdminError(error);
        }
      }),
    getAnalytics: staffProcedure
      .input(z.object({ bypassCache: z.boolean().optional() }).strict().optional())
      .query(async ({ input }) => {
        try {
          return input?.bypassCache ? await getAdminAnalyticsFresh() : await getAdminAnalytics();
        } catch (error) {
          mapAdminError(error);
        }
      }),
    getTelemetrySummary: staffProcedure
      .input(
        z
          .object({
            days: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(14),
            bypassCache: z.boolean().optional(),
          })
          .strict()
          .optional(),
      )
      .query(async ({ input }) => {
        try {
          return await getTelemetrySummary(input?.days ?? 14, { bypassCache: input?.bypassCache });
        } catch (error) {
          mapAdminError(error);
        }
      }),
    getCrashSummary: staffProcedure
      .input(
        z
          .object({
            days: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(14),
            bypassCache: z.boolean().optional(),
          })
          .strict()
          .optional(),
      )
      .query(async ({ input }) => {
        try {
          return await getCrashTelemetrySummary(input?.days ?? 14, { bypassCache: input?.bypassCache });
        } catch (error) {
          mapAdminError(error);
        }
      }),
    getDiagnosticsSummary: staffProcedure.query(async () => {
      try {
        return await getAdminDiagnosticsSummary();
      } catch (error) {
        mapAdminError(error);
      }
    }),
    getServerCaches: staffProcedure.query(() => {
      return getAdminServerCachesSummary();
    }),
    clearServerCaches: adminProcedure
      .input(
        z
          .object({
            scope: z.enum(ADMIN_SERVER_CACHE_SCOPES).default("all"),
          })
          .strict()
          .optional(),
      )
      .mutation(({ input }) => {
        return clearAdminServerCaches(input?.scope ?? "all");
      }),
    getGameConfig: staffProcedure.query(async () => {
      try {
        const { config, version, updatedAt } = await getManagedGameAdminConfigWithVersion();
        return { ...config, version, updatedAt };
      } catch (error) {
        mapAdminError(error);
      }
    }),
    updateGameConfig: adminProcedure
      .input(
        gameAdminConfigSchema.extend({
          expectedVersion: z.number().int().positive().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          const { expectedVersion, ...configPayload } = input;
          return await updateGameAdminConfig(ctx.user.id, configPayload, { expectedVersion });
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listConfigHistory: staffProcedure
      .input(
        z
          .object({
            limit: z.number().int().min(1).max(50).default(25),
          })
          .strict(),
      )
      .query(async ({ input }) => {
        try {
          return await listConfigHistory(input.limit);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    rollbackConfig: adminProcedure
      .input(
        z
          .object({
            historyId: z.number().int().positive(),
            reason: z.string().trim().min(1).max(300),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await rollbackGameAdminConfig(ctx.user.id, input.historyId, input.reason);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listAuditLogs: staffProcedure
      .input(
        z.object({
          limit: z.number().int().min(1).max(100).default(40),
        }),
      )
      .query(async ({ input }) => {
        try {
          return await listAdminAuditLogs(input.limit);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listUnmatchedChat: staffProcedure
      .input(
        z
          .object({
            status: z.enum([...UNMATCHED_CHAT_STATUSES, "all"]).default("new"),
            sort: z.enum(["hits", "recent"]).default("hits"),
            search: z.string().trim().max(UNMATCHED_CHAT_TEXT_MAX).optional(),
            limit: z.number().int().min(1).max(200).default(100),
          })
          .strict(),
      )
      .query(async ({ input }) => {
        try {
          return await listUnmatchedChatMessages(input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    updateUnmatchedChatStatus: staffProcedure
      .input(
        z
          .object({
            ids: z.array(z.number().int().positive()).min(1).max(100),
            status: z.enum(UNMATCHED_CHAT_STATUSES),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await setUnmatchedChatStatus(ctx.user.id, input.ids, input.status);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    deleteUnmatchedChat: staffProcedure
      .input(z.object({ ids: z.array(z.number().int().positive()).min(1).max(100) }).strict())
      .mutation(async ({ ctx, input }) => {
        try {
          return await deleteUnmatchedChatMessages(ctx.user.id, input.ids);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    getChatLexicon: staffProcedure.query(async () => {
      try {
        return await getChatLexiconConfig();
      } catch (error) {
        mapAdminError(error);
      }
    }),
    saveChatLexicon: adminProcedure
      .input(z.object({ lexicon: z.unknown() }).strict())
      .mutation(async ({ ctx, input }) => {
        try {
          return await saveChatLexiconConfig(ctx.user.id, input.lexicon);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    addChatLexiconPhrase: adminProcedure
      .input(
        z
          .object({
            text: z.string().trim().min(2).max(UNMATCHED_CHAT_TEXT_MAX),
            intent: z.enum(CHAT_LEXICON_INTENTS),
            messageIds: z.array(z.number().int().positive()).max(100).optional(),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await addChatLexiconPhrase(ctx.user.id, input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    getChatClassifierStatus: staffProcedure.query(() => {
      return serverChatSemanticClassifier.getStatus();
    }),
    warmupChatClassifier: adminProcedure.mutation(async () => {
      try {
        const { lexicon } = await getChatLexiconConfig();
        return await serverChatSemanticClassifier.warmup(lexicon.extraPhrases);
      } catch (error) {
        mapAdminError(error);
      }
    }),
    getChatClassifierDecisions: staffProcedure
      .input(
        z
          .object({
            limit: z.number().int().min(1).max(SEMANTIC_DECISION_LOG_MAX).default(40),
          })
          .strict()
          .optional(),
      )
      .query(({ input }) => {
        return {
          status: serverChatSemanticClassifier.getStatus(),
          decisions: serverChatSemanticClassifier.getRecentDecisions(input?.limit ?? 40),
        };
      }),
    clearChatClassifierDecisions: adminProcedure.mutation(() => {
      serverChatSemanticClassifier.clearRecentDecisions();
      return {
        cleared: true,
        status: serverChatSemanticClassifier.getStatus(),
      };
    }),
    testChatClassifier: staffProcedure
      .input(
        z
          .object({
            text: z.string().trim().min(2).max(UNMATCHED_CHAT_TEXT_MAX),
          })
          .strict(),
      )
      .mutation(async ({ input }) => {
        try {
          const { lexicon } = await getChatLexiconConfig();
          const compiled = compileChatLexicon(lexicon);
          const syntheticState = { players: [] } as unknown as MatchState;
          const fast = analyzeFreeTextMessage(input.text, syntheticState, 0, compiled);
          const semantic = await serverChatSemanticClassifier.inspect(input.text, lexicon.extraPhrases);
          return {
            text: input.text,
            fast: {
              intent: fast.intent,
              confidence: fast.confidence,
              fromLexicon: Boolean(fast.fromLexicon),
              queryTopic: fast.queryTopic ?? null,
              normalized: fast.normalized,
            },
            semantic,
            status: serverChatSemanticClassifier.getStatus(),
          };
        } catch (error) {
          mapAdminError(error);
        }
      }),
    setUserLeaderboardHidden: staffProcedure
      .input(
        z
          .object({
            userId: z.number().int().positive(),
            hidden: z.boolean(),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await setUserLeaderboardHidden(ctx.user.id, input.userId, input.hidden);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    adjustUserProgression: adminProcedure
      .input(
        z
          .object({
            userId: z.number().int().positive(),
            mode: z.enum(["grant_xp", "set_xp", "reset"]),
            amount: z.number().int().min(0).max(100_000).optional(),
            reason: z.string().trim().min(1).max(300),
          })
          .strict()
          .superRefine((input, ctx) => {
            if (input.mode !== "reset" && input.amount === undefined) {
              ctx.addIssue({
                code: "custom",
                path: ["amount"],
                message: "قيمة XP مطلوبة لمنح XP أو تعيينه.",
              });
            }
          }),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await adjustUserProgression(ctx.user.id, input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listLeaderboardSeasons: staffProcedure
      .input(
        z
          .object({
            limit: z.number().int().min(1).max(50).default(20),
          })
          .strict(),
      )
      .query(async ({ input }) => {
        try {
          return await listLeaderboardSeasons(input.limit);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    startNewLeaderboardSeason: adminProcedure
      .input(
        z
          .object({
            name: z.string().trim().min(1).max(80),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await startNewLeaderboardSeason(ctx.user.id, input.name);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listActiveRooms: staffProcedure.query(() => {
      return listActiveRooms();
    }),
    closeActiveRoom: staffProcedure
      .input(
        z
          .object({
            kind: z.enum(["ws", "lan", "rtc"]),
            roomId: z.string().trim().min(1).max(128),
            reason: z.string().trim().min(1).max(300),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await closeActiveRoom(ctx.user.id, input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listMusicTracks: staffProcedure.query(async () => {
      try {
        return await listAdminMusicTracks();
      } catch (error) {
        mapAdminError(error);
      }
    }),
    createMusicTrack: adminProcedure
      .input(
        z
          .object({
            title: z.string().trim().min(1).max(80),
            maqam: z.string().trim().max(80).default("موسيقى مضافة"),
            subtitle: z.string().trim().max(160).default(""),
            sourceType: z.enum(["uploaded", "url"]),
            mediaAssetId: z.string().trim().min(1).max(36).nullable().optional(),
            externalUrl: z.string().trim().max(500).nullable().optional(),
            enabled: z.boolean().default(true),
            isDefault: z.boolean().default(false),
            unlockLevel: z.number().int().min(1).max(100).default(1),
            sortOrder: z.number().int().min(0).max(9999).default(10),
            stageTag: z.enum(["any", "home", "match", "tension"]).default("any"),
          })
          .strict()
          .superRefine((input, ctx) => {
            if (input.sourceType === "uploaded" && !input.mediaAssetId) {
              ctx.addIssue({
                code: "custom",
                path: ["mediaAssetId"],
                message: "معرّف الملف المرفوع مطلوب.",
              });
            }
            if (input.sourceType === "url" && (!input.externalUrl || !isSafeHttpsUrl(input.externalUrl))) {
              ctx.addIssue({
                code: "custom",
                path: ["externalUrl"],
                message: "رابط HTTPS آمن مطلوب للمقطوعة الخارجية.",
              });
            }
          }),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await createAdminMusicTrack(ctx.user.id, input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    updateMusicTrack: adminProcedure
      .input(
        z
          .object({
            id: z.string().trim().min(1).max(64),
            title: z.string().trim().min(1).max(80).optional(),
            maqam: z.string().trim().max(80).optional(),
            subtitle: z.string().trim().max(160).optional(),
            enabled: z.boolean().optional(),
            isDefault: z.boolean().optional(),
            unlockLevel: z.number().int().min(1).max(100).optional(),
            sortOrder: z.number().int().min(0).max(9999).optional(),
            stageTag: z.enum(["any", "home", "match", "tension"]).optional(),
            mediaAssetId: z.string().trim().min(1).max(36).nullable().optional(),
            externalUrl: z.string().trim().max(500).nullable().optional(),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await updateAdminMusicTrack(ctx.user.id, input);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    deleteMusicTrack: adminProcedure
      .input(
        z
          .object({
            id: z.string().trim().min(1).max(64),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await deleteAdminMusicTrack(ctx.user.id, input.id);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    listMediaAssets: staffProcedure
      .input(
        z
          .object({
            category: z.enum(["music", "sfx", "image"]).optional(),
          })
          .strict()
          .optional(),
      )
      .query(async ({ input }) => {
        try {
          return await listAdminMediaAssets(input?.category);
        } catch (error) {
          mapAdminError(error);
        }
      }),
    deleteMediaAsset: adminProcedure
      .input(
        z
          .object({
            id: z.string().trim().min(1).max(36),
          })
          .strict(),
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await deleteAdminMediaAsset(ctx.user.id, input.id);
        } catch (error) {
          mapAdminError(error);
        }
      }),
  }),
});

export type AppRouter = typeof appRouter;
