import { COOKIE_NAME } from "../shared/const.js";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { deleteCustomPartner, getCustomPartners, getPlayerProfile, upsertCustomPartner, upsertPlayerProfile } from "./db";
import { z } from "zod";

export const appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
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
    listCustomPartners: protectedProcedure.query(({ ctx }) => getCustomPartners(ctx.user.id)),
    deleteCustomPartner: protectedProcedure
      .input(z.object({ id: z.string().min(1).max(36) }))
      .mutation(({ ctx, input }) => deleteCustomPartner(ctx.user.id, input.id)),
    saveCustomPartner: protectedProcedure
      .input(z.object({
        id: z.string().min(1).max(36),
        name: z.string().min(1).max(30),
        avatarKey: z.string().min(1).max(64),
        genome: z.string().min(2),
        generation: z.number().int().min(0),
        stagnantGenerations: z.number().int().min(0),
      }))
      .mutation(({ ctx, input }) => {
        try {
          JSON.parse(input.genome);
        } catch {
          throw new Error("Invalid partner genome JSON");
        }
        return upsertCustomPartner({ userId: ctx.user.id, ...input });
      }),
  }),
});

export type AppRouter = typeof appRouter;
