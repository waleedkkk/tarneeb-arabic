import { z } from "zod";

export const gameAdminConfigSchema = z
  .object({
    features: z
      .object({
        networkRoomsEnabled: z.boolean(),
        customPartnerSyncEnabled: z.boolean(),
        customPartnerTrainingEnabled: z.boolean(),
      })
      .strict(),
    defaults: z
      .object({
        targetScore: z.union([z.literal(31), z.literal(41), z.literal(61)]),
        turnTimerSeconds: z.union([z.literal(0), z.literal(30), z.literal(45), z.literal(60)]),
      })
      .strict(),
  })
  .strict();

export type GameAdminConfig = z.infer<typeof gameAdminConfigSchema>;

export const DEFAULT_GAME_ADMIN_CONFIG: GameAdminConfig = {
  features: {
    networkRoomsEnabled: true,
    customPartnerSyncEnabled: true,
    customPartnerTrainingEnabled: true,
  },
  defaults: {
    targetScore: 31,
    turnTimerSeconds: 0,
  },
};
