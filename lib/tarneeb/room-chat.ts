import { z } from "zod";

export const ROOM_CHAT_EMOJIS = ["👏", "🎯", "🔥", "😅", "😂", "😳"] as const;

export const RoomChatPayloadSchema = z.object({
  type: z.literal("chat"),
  text: z.string().trim().min(1).max(80),
  emoji: z.enum(ROOM_CHAT_EMOJIS),
  speakerSeat: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(),
}).strict();

export type RoomChatPayload = z.infer<typeof RoomChatPayloadSchema>;

export function parseRoomChatPayload(value: unknown): RoomChatPayload | null {
  const parsed = RoomChatPayloadSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
