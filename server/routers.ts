import { COOKIE_NAME } from "../shared/const.js";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { deleteCustomPartner, getCustomPartners, getPlayerProfile, saveCustomPartnerVersioned, upsertPlayerProfile } from "./db";
import { AdminActionError, changeAdminUserRole, getGameAdminConfig, getManagedGameAdminConfig, listAdminAuditLogs, listAdminUsers, setAdminUserSuspended, updateGameAdminConfig } from "./admin-db";
import { DEFAULT_GAME_ADMIN_CONFIG, gameAdminConfigSchema } from "../shared/game-admin-config";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

function rethrowAdminError(error: unknown): never {
  if (error instanceof AdminActionError) {
    const code = error.code === "NOT_FOUND" ? "NOT_FOUND"
      : error.code === "DATABASE_UNAVAILABLE" ? "SERVICE_UNAVAILABLE"
        : error.code === "SELF_CHANGE" || error.code === "LAST_ADMIN" || error.code === "PROTECTED_OWNER" ? "BAD_REQUEST"
          : "INTERNAL_SERVER_ERROR";
    const message = error.code === "NOT_FOUND" ? "لم يُعثر على المستخدم."
      : error.code === "DATABASE_UNAVAILABLE" ? "قاعدة البيانات غير متاحة؛ تعذر تنفيذ الإجراء الإداري."
        : error.code === "SELF_CHANGE" ? "لا يمكن تغيير صلاحية حسابك أو إيقافه من هذه اللوحة."
            : error.code === "LAST_ADMIN" ? "يجب إبقاء مسؤول نشط واحد على الأقل."
              : error.code === "PROTECTED_OWNER" ? "لا يمكن خفض أو إيقاف حساب المالك المعيّن في إعدادات الخادم."
            : "تعذر تنفيذ الإجراء الإداري.";
    throw new TRPCError({ code, message, cause: error });
  }
  throw error;
}

async function requireFeature(feature: "customPartnerSyncEnabled" | "customPartnerTrainingEnabled") {
  const config = await getGameAdminConfig();
  if (!config.features[feature]) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "هذه الميزة متوقفة مؤقتًا من إدارة اللعبة." });
  }
}

export const appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  admin: router({
    listUsers: adminProcedure
      .input(z.object({
        search: z.string().max(120).optional(),
        status: z.enum(["all", "active", "suspended"]).default("all"),
        cursor: z.number().int().positive().optional(),
        limit: z.number().int().min(1).max(100).default(30),
      }))
      .query(async ({ input }) => {
        try { return await listAdminUsers(input); } catch (error) { return rethrowAdminError(error); }
      }),
    changeUserRole: adminProcedure
      .input(z.object({ userId: z.number().int().positive(), role: z.enum(["user", "admin"]) }))
      .mutation(async ({ ctx, input }) => {
        try { return await changeAdminUserRole(ctx.user.id, input.userId, input.role); } catch (error) { return rethrowAdminError(error); }
      }),
    setUserSuspended: adminProcedure
      .input(z.object({ userId: z.number().int().positive(), suspended: z.boolean(), reason: z.string().max(300).optional() }))
      .mutation(async ({ ctx, input }) => {
        try { return await setAdminUserSuspended(ctx.user.id, input.userId, input.suspended, input.reason); } catch (error) { return rethrowAdminError(error); }
      }),
    getGameConfig: adminProcedure.query(async () => {
      try { return await getManagedGameAdminConfig(); } catch (error) { return rethrowAdminError(error); }
    }),
    updateGameConfig: adminProcedure
      .input(gameAdminConfigSchema)
      .mutation(async ({ ctx, input }) => {
        try { return await updateGameAdminConfig(ctx.user.id, input); } catch (error) { return rethrowAdminError(error); }
      }),
    listAuditLogs: adminProcedure
      .input(z.object({ limit: z.number().int().min(1).max(100).default(50) }))
      .query(async ({ input }) => {
        try { return await listAdminAuditLogs(input.limit); } catch (error) { return rethrowAdminError(error); }
      }),
  }),
  gameConfig: router({
    public: publicProcedure.query(async () => {
      try { return await getGameAdminConfig(); } catch { return DEFAULT_GAME_ADMIN_CONFIG; }
    }),
  }),
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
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
    getProfile: protectedProcedure.query(({ ctx }) => getPlayerProfile(ctx.user.id)),
    saveProfile: protectedProcedure
      .input(z.object({ name: z.string().min(1).max(30), avatarKey: z.string().min(1).max(64) }))
      .mutation(({ ctx, input }) => upsertPlayerProfile({ userId: ctx.user.id, ...input })),
    listCustomPartners: protectedProcedure.query(async ({ ctx }) => {
      await requireFeature("customPartnerSyncEnabled");
      return getCustomPartners(ctx.user.id);
    }),
    deleteCustomPartner: protectedProcedure
      .input(z.object({ id: z.string().min(1).max(36) }))
      .mutation(async ({ ctx, input }) => {
        await requireFeature("customPartnerSyncEnabled");
        return deleteCustomPartner(ctx.user.id, input.id);
      }),
    saveCustomPartner: protectedProcedure
      .input(z.object({
        id: z.string().min(1).max(36),
        name: z.string().min(1).max(30),
        avatarKey: z.string().min(1).max(64),
        genome: z.string().min(2),
        generation: z.number().int().min(0),
        stagnantGenerations: z.number().int().min(0),
        baseVersion: z.number().int().min(0).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await requireFeature("customPartnerSyncEnabled");
        try {
          JSON.parse(input.genome);
        } catch {
          throw new Error("Invalid partner genome JSON");
        }
        const result = await saveCustomPartnerVersioned(ctx.user.id, input);
        if (input.baseVersion === undefined && result.kind === "conflict") {
          throw new TRPCError({ code: "CONFLICT", message: "توجد نسخة أحدث؛ حدّث التطبيق ثم أعد المزامنة." });
        }
        return result;
      }),
  }),
});

export type AppRouter = typeof appRouter;
