import { z } from "zod";

export const FriendSearchInputSchema = z
  .object({
    query: z.string().trim().min(2).max(32),
  })
  .strict();

export const FriendTargetInputSchema = z
  .object({
    targetUserId: z.number().int().positive(),
  })
  .strict();

export const FriendRespondInputSchema = z
  .object({
    requesterId: z.number().int().positive(),
    action: z.enum(["accept", "decline"]),
  })
  .strict();
