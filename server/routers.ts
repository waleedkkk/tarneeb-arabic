import { TRPCError } from "@trpc/server";
import { COOKIE_NAME } from "../shared/const.js";
import { PersonaGenomeSchema } from "../lib/tarneeb/network-protocol";
import { getCampaignSummary, mergeCampaignState, type CampaignState } from "../lib/tarneeb/campaign/state";
import { MAX_PROGRESS_BYTES, ProgressionStateSchema } from "../lib/tarneeb/progression/schema";
import { mergeProgression } from "../lib/tarneeb/progression/state";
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
        let safeState = validated.data;
        const existing = await db.getPlayerProgress(ctx.user.id);
        if (existing && typeof existing.data === "string") {
          try {
            const existingParsed = ProgressionStateSchema.safeParse(JSON.parse(existing.data));
            if (existingParsed.success) {
              safeState = mergeProgression(validated.data, existingParsed.data);
            }
          } catch {
            // تجاهل صف تالف سابق واستبدله بالحالة الصالحة الواردة.
          }
        }
        const totalXp = safeState.totalXp;
        const data = JSON.stringify(safeState);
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
