import { z } from "zod";
import type { AiPersonaId, MatchState, Seat, Suit } from "./types";

export const PROTOCOL_VERSION = 1;

export const SeatSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);

export const SuitSchema = z.enum(["spades", "hearts", "diamonds", "clubs"]);

export const AiPersonaIdSchema = z.enum([
  "layaan",
  "hassan",
  "jihad",
  "rania",
  "abdulsalam",
  "walid",
  "humam",
  "faris",
  "samar",
  "nader",
]);

export const RoomMemberSchema = z.object({
  seat: SeatSchema,
  name: z.string().min(1).max(30),
  connected: z.boolean(),
  isVirtual: z.boolean(),
  personaId: AiPersonaIdSchema.optional(),
});
export type ProtocolRoomMember = z.infer<typeof RoomMemberSchema>;

// Intents that clients can send
export const BidIntentSchema = z.object({
  type: z.literal("bid"),
  bid: z.number().int().min(7).max(13).nullable(),
});

export const TrumpIntentSchema = z.object({
  type: z.literal("trump"),
  suit: SuitSchema,
});

export const PlayCardIntentSchema = z.object({
  type: z.literal("playCard"),
  cardId: z.string().min(1),
});

export const VirtualPersonaIntentSchema = z.object({
  type: z.literal("virtualPersona"),
  personaId: AiPersonaIdSchema,
});

export const ReadyIntentSchema = z.object({
  type: z.literal("ready"),
});

export const NextTrickIntentSchema = z.object({
  type: z.literal("nextTrick"),
});

export const NextRoundIntentSchema = z.object({
  type: z.literal("nextRound"),
});

export const IntentPayloadSchema = z.discriminatedUnion("type", [
  BidIntentSchema,
  TrumpIntentSchema,
  PlayCardIntentSchema,
  VirtualPersonaIntentSchema,
  ReadyIntentSchema,
  NextTrickIntentSchema,
  NextRoundIntentSchema,
]);
export type IntentPayload = z.infer<typeof IntentPayloadSchema>;

// Client Messages
export const HelloMessageSchema = z.object({
  type: z.literal("hello"),
  version: z.number().int().default(PROTOCOL_VERSION),
  roomId: z.string().min(1),
  key: z.string().min(1),
  name: z.string().min(1).max(30),
  reconnectToken: z.string().optional(),
});

export const IntentMessageSchema = z.object({
  type: z.literal("intent"),
  requestId: z.string().min(1),
  intent: IntentPayloadSchema,
});

export const PingMessageSchema = z.object({
  type: z.literal("ping"),
  timestamp: z.number(),
});

export const ReconnectMessageSchema = z.object({
  type: z.literal("reconnect"),
  roomId: z.string().min(1),
  playerId: z.string().min(1),
  reconnectToken: z.string().min(1),
});

export const ClientMessageSchema = z.discriminatedUnion("type", [
  HelloMessageSchema,
  IntentMessageSchema,
  PingMessageSchema,
  ReconnectMessageSchema,
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

// Server Messages
export const WelcomeMessageSchema = z.object({
  type: z.literal("welcome"),
  sequence: z.number().int().nonnegative().default(0),
  seat: SeatSchema,
  playerId: z.string().min(1),
  reconnectToken: z.string().min(1),
  roomId: z.string().min(1),
});

export const RoomStateMessageSchema = z.object({
  type: z.literal("room_state"),
  sequence: z.number().int().nonnegative(),
  roomId: z.string().min(1),
  members: z.array(RoomMemberSchema),
  canStart: z.boolean(),
});

export const GameStateMessageSchema = z.object({
  type: z.literal("game_state"),
  sequence: z.number().int().nonnegative(),
  state: z.custom<MatchState>((val) => Boolean(val && typeof val === "object")),
});

export const PongMessageSchema = z.object({
  type: z.literal("pong"),
  timestamp: z.number(),
});

export const ErrorMessageSchema = z.object({
  type: z.literal("error"),
  requestId: z.string().optional(),
  code: z.string().default("ERROR"),
  message: z.string(),
});

export const ServerMessageSchema = z.discriminatedUnion("type", [
  WelcomeMessageSchema,
  RoomStateMessageSchema,
  GameStateMessageSchema,
  PongMessageSchema,
  ErrorMessageSchema,
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

/**
 * Normalizes legacy client messages into the typed ClientMessage schema.
 */
export function normalizeClientMessage(raw: unknown): ClientMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  // Check if standard ClientMessage matches
  const direct = ClientMessageSchema.safeParse(raw);
  if (direct.success) return direct.data;

  // Legacy translation: "hello" with "protocol" field
  if (obj.type === "hello") {
    const version = typeof obj.version === "number" ? obj.version : typeof obj.protocol === "number" ? obj.protocol : PROTOCOL_VERSION;
    const candidate = {
      type: "hello" as const,
      version,
      roomId: String(obj.roomId ?? ""),
      key: String(obj.key ?? ""),
      name: String(obj.name ?? "").trim(),
      reconnectToken: typeof obj.reconnectToken === "string" ? obj.reconnectToken : undefined,
    };
    const parsed = HelloMessageSchema.safeParse(candidate);
    return parsed.success ? parsed.data : null;
  }

  // Legacy translation: { type: "intent", intent: "bid", bid: 7 }
  if (obj.type === "intent") {
    const requestId = typeof obj.requestId === "string" ? obj.requestId : `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let innerIntent: IntentPayload | null = null;

    if (typeof obj.intent === "string") {
      const kind = obj.intent;
      if (kind === "bid") {
        innerIntent = { type: "bid", bid: (obj.bid as number | null) ?? null };
      } else if (kind === "trump" && typeof obj.suit === "string") {
        innerIntent = { type: "trump", suit: obj.suit as Suit };
      } else if ((kind === "card" || kind === "playCard") && typeof obj.cardId === "string") {
        innerIntent = { type: "playCard", cardId: obj.cardId };
      } else if (kind === "virtualPersona" && typeof obj.personaId === "string") {
        innerIntent = { type: "virtualPersona", personaId: obj.personaId as AiPersonaId };
      } else if (kind === "ready") {
        innerIntent = { type: "ready" };
      } else if (kind === "nextTrick") {
        innerIntent = { type: "nextTrick" };
      } else if (kind === "nextRound") {
        innerIntent = { type: "nextRound" };
      }
    } else if (obj.intent && typeof obj.intent === "object") {
      const parsedIntent = IntentPayloadSchema.safeParse(obj.intent);
      if (parsedIntent.success) innerIntent = parsedIntent.data;
    }

    if (innerIntent) {
      return {
        type: "intent",
        requestId,
        intent: innerIntent,
      };
    }
  }

  return null;
}

/**
 * Normalizes legacy server messages into the typed ServerMessage schema.
 */
export function normalizeServerMessage(raw: unknown): ServerMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  // Check if standard ServerMessage matches
  const direct = ServerMessageSchema.safeParse(raw);
  if (direct.success) return direct.data;

  // Legacy translation: "welcome" without playerId or reconnectToken
  if (obj.type === "welcome") {
    return {
      type: "welcome",
      sequence: typeof obj.sequence === "number" ? obj.sequence : 0,
      seat: Number(obj.seat) as Seat,
      playerId: typeof obj.playerId === "string" ? obj.playerId : `player-${obj.seat}`,
      reconnectToken: typeof obj.reconnectToken === "string" ? obj.reconnectToken : `token-${obj.seat}`,
      roomId: String(obj.roomId ?? ""),
    };
  }

  // Legacy translation: "lobby" -> "room_state"
  if (obj.type === "lobby" && Array.isArray(obj.members)) {
    return {
      type: "room_state",
      sequence: typeof obj.sequence === "number" ? obj.sequence : 0,
      roomId: String(obj.roomId ?? ""),
      members: obj.members as ProtocolRoomMember[],
      canStart: typeof obj.canStart === "boolean" ? obj.canStart : obj.members.length === 4,
    };
  }

  // Legacy translation: "state" -> "game_state"
  if (obj.type === "state" && obj.state) {
    return {
      type: "game_state",
      sequence: typeof obj.sequence === "number" ? obj.sequence : (obj.state as any)?.sequence ?? 0,
      state: obj.state as MatchState,
    };
  }

  // Legacy translation: "error"
  if (obj.type === "error") {
    return {
      type: "error",
      requestId: typeof obj.requestId === "string" ? obj.requestId : undefined,
      code: typeof obj.code === "string" ? obj.code : "ERROR",
      message: String(obj.message ?? "Unknown error"),
    };
  }

  return null;
}
