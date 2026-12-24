import { TRPCError } from "@trpc/server";
import { COOKIE_NAME } from "../shared/const.js";
import { PersonaGenomeSchema } from "../lib/tarneeb/network-protocol";
import { MAX_PROGRESS_BYTES, ProgressionStateSchema } from "../lib/tarneeb/progression/schema";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import * as db from "./db";
import { z } from "zod";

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
    getProfile: protectedProcedure.query(({ ctx }) => db.getPlayerProfile(ctx.user.id)),
    saveProfile: protectedProcedure
      .input(z.object({ name: z.string().min(1).max(30), avatarKey: z.string().min(1).max(64) }))
      .mutation(({ ctx, input }) => db.upsertPlayerProfile({ userId: ctx.user.id, ...input })),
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
        const totalXp = validated.data.totalXp;
        const data = JSON.stringify(validated.data);
        await db.upsertPlayerProgress({ userId: ctx.user.id, data, totalXp });
        return { ok: true, totalXp } as const;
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
        const data = JSON.stringify(validated.data);
        await db.upsertEvolvedPersonas({ userId: ctx.user.id, data });
        return { ok: true } as const;
      }),
    getLeaderboard: publicProcedure
      .input(z.object({ limit: z.number().int().min(1).max(50).optional() }).optional())
      .query(({ ctx, input }) => db.getGlobalLeaderboard(input?.limit ?? 25, ctx.user?.id ?? null)),
    listCustomPartners: protectedProcedure.query(({ ctx }) => db.getCustomPartners(ctx.user.id)),
    deleteCustomPartner: protectedProcedure
      .input(z.object({ id: z.string().min(1).max(36) }))
      .mutation(({ ctx, input }) => db.deleteCustomPartner(ctx.user.id, input.id)),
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
  }),
});

export type AppRouter = typeof appRouter;
