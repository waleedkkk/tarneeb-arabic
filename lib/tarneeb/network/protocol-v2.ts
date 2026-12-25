import { z } from "zod";
import {
  IntentPayloadSchema,
  MatchStateSchema,
  RoomMemberSchema,
  SeatSchema,
} from "../network-protocol";
import { RoomChatPayloadSchema } from "../room-chat";

export const ROOM_PROTOCOL_VERSION = 2;
export const ROOM_PROTOCOL_NAME = "tarneeb-room";
export const LAN_ROOM_GATEWAY_PATH = "/ws/lan/v2";
export const ROOM_MAX_MESSAGE_BYTES = 256 * 1024;
export const ROOM_GATEWAY_PEER_ID = "lan-gateway";
export const ROOM_AUTH_SECRET_MIN_LENGTH = 16;
export const ROOM_AUTH_SECRET_MAX_LENGTH = 256;
export const RoomAuthSecretSchema = z.string().min(ROOM_AUTH_SECRET_MIN_LENGTH).max(ROOM_AUTH_SECRET_MAX_LENGTH);

export const RoomRoleSchema = z.enum(["host", "guest"]);
export type RoomRole = z.infer<typeof RoomRoleSchema>;

export const RoomPeerIdSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9._~-]+$/);
export type RoomPeerId = z.infer<typeof RoomPeerIdSchema>;

export const RoomIdSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9._~-]+$/);
export type RoomId = z.infer<typeof RoomIdSchema>;

const RoomHelloMessageSchema = z.object({
  type: z.literal("hello"),
  role: RoomRoleSchema,
  name: z.string().trim().min(1).max(30),
  peerId: RoomPeerIdSchema,
  secret: RoomAuthSecretSchema.optional(),
}).strict();

const RoomWelcomeMessageSchema = z.object({
  type: z.literal("welcome"),
  peerId: RoomPeerIdSchema,
  role: RoomRoleSchema,
  seat: SeatSchema,
  reconnectToken: z.string().min(1).max(256).optional(),
}).strict();

const RoomStateMessageSchema = z.object({
  type: z.literal("room_state"),
  sequence: z.number().int().nonnegative(),
  members: z.array(RoomMemberSchema).length(4),
  canStart: z.boolean(),
}).strict();

const RoomIntentMessageSchema = z.object({
  type: z.literal("intent"),
  requestId: z.string().min(1).max(128),
  intent: IntentPayloadSchema,
}).strict();

const RoomChatMessageSchema = RoomChatPayloadSchema;

const RoomKickedMessageSchema = z.object({
  type: z.literal("kicked"),
  reason: z.string().trim().min(1).max(120),
}).strict();

const RoomGameStateMessageSchema = z.object({
  type: z.literal("game_state"),
  sequence: z.number().int().nonnegative(),
  state: MatchStateSchema,
}).strict();

const RoomReadyMessageSchema = z.object({
  type: z.literal("ready"),
  peerId: RoomPeerIdSchema,
}).strict();

const RoomPeerJoinedMessageSchema = z.object({
  type: z.literal("peer_joined"),
  peerId: RoomPeerIdSchema,
  role: RoomRoleSchema,
}).strict();

const RoomPeerLeftMessageSchema = z.object({
  type: z.literal("peer_left"),
  peerId: RoomPeerIdSchema,
}).strict();

const RoomPingMessageSchema = z.object({
  type: z.literal("ping"),
  timestamp: z.number().finite(),
}).strict();

const RoomPongMessageSchema = z.object({
  type: z.literal("pong"),
  timestamp: z.number().finite(),
}).strict();

const RoomErrorMessageSchema = z.object({
  type: z.literal("error"),
  code: z.string().min(1).max(64),
  message: z.string().min(1).max(256),
  requestId: z.string().min(1).max(128).optional(),
}).strict();

export const RoomMessageSchema = z.discriminatedUnion("type", [
  RoomHelloMessageSchema,
  RoomWelcomeMessageSchema,
  RoomStateMessageSchema,
  RoomIntentMessageSchema,
  RoomChatMessageSchema,
  RoomKickedMessageSchema,
  RoomGameStateMessageSchema,
  RoomReadyMessageSchema,
  RoomPeerJoinedMessageSchema,
  RoomPeerLeftMessageSchema,
  RoomPingMessageSchema,
  RoomPongMessageSchema,
  RoomErrorMessageSchema,
]);
export type RoomMessage = z.infer<typeof RoomMessageSchema>;

export const RoomEnvelopeSchema = z.object({
  protocol: z.literal(ROOM_PROTOCOL_NAME),
  version: z.literal(ROOM_PROTOCOL_VERSION),
  roomId: RoomIdSchema,
  senderId: RoomPeerIdSchema,
  sequence: z.number().int().nonnegative(),
  message: RoomMessageSchema,
}).strict();
export type RoomEnvelope = z.infer<typeof RoomEnvelopeSchema>;

export function makeRoomEnvelope(
  roomId: string,
  senderId: string,
  sequence: number,
  message: RoomMessage,
): RoomEnvelope {
  const envelope = RoomEnvelopeSchema.safeParse({
    protocol: ROOM_PROTOCOL_NAME,
    version: ROOM_PROTOCOL_VERSION,
    roomId,
    senderId,
    sequence,
    message,
  });
  if (!envelope.success) throw new Error("Invalid room envelope");
  return envelope.data;
}

export function parseRoomEnvelope(raw: unknown): RoomEnvelope | null {
  const result = RoomEnvelopeSchema.safeParse(raw);
  return result.success ? result.data : null;
}

const SignalDescriptionSchema = z.object({
  type: z.enum(["offer", "answer", "pranswer", "rollback"]),
  sdp: z.string().max(1_000_000),
}).strict();

const SignalCandidateSchema = z.object({
  candidate: z.string().max(4_096).optional(),
  sdpMid: z.string().max(256).nullable().optional(),
  sdpMLineIndex: z.number().int().nonnegative().nullable().optional(),
  usernameFragment: z.string().max(256).nullable().optional(),
}).strict();

const SignalBaseFields = {
  version: z.literal(ROOM_PROTOCOL_VERSION),
  roomId: RoomIdSchema,
  peerId: RoomPeerIdSchema,
  toPeerId: RoomPeerIdSchema,
};

const RtcJoinSignalSchema = z.object({
  type: z.literal("join"),
  version: z.literal(ROOM_PROTOCOL_VERSION),
  roomId: RoomIdSchema,
  peerId: RoomPeerIdSchema,
  role: RoomRoleSchema,
  secret: z.string().min(16).max(256),
}).strict();

const RtcLeaveSignalSchema = z.object({
  type: z.literal("leave"),
  ...SignalBaseFields,
}).strict();

const RtcOfferSignalSchema = z.object({
  type: z.literal("offer"),
  ...SignalBaseFields,
  description: SignalDescriptionSchema,
}).strict();

const RtcAnswerSignalSchema = z.object({
  type: z.literal("answer"),
  ...SignalBaseFields,
  description: SignalDescriptionSchema,
}).strict();

const RtcIceSignalSchema = z.object({
  type: z.literal("ice"),
  ...SignalBaseFields,
  candidate: SignalCandidateSchema,
}).strict();

export const RtcSignalSchema = z.discriminatedUnion("type", [
  RtcJoinSignalSchema,
  RtcLeaveSignalSchema,
  RtcOfferSignalSchema,
  RtcAnswerSignalSchema,
  RtcIceSignalSchema,
]);
export type RtcSignal = z.infer<typeof RtcSignalSchema>;

const SignalingJoinedSchema = z.object({
  type: z.literal("joined"),
  version: z.literal(ROOM_PROTOCOL_VERSION),
  roomId: RoomIdSchema,
  peerId: RoomPeerIdSchema,
  role: RoomRoleSchema,
  hostPeerId: RoomPeerIdSchema,
}).strict();

const SignalingPeerJoinedSchema = z.object({
  type: z.literal("peer_joined"),
  version: z.literal(ROOM_PROTOCOL_VERSION),
  roomId: RoomIdSchema,
  peerId: RoomPeerIdSchema,
  role: RoomRoleSchema,
}).strict();

const SignalingPeerLeftSchema = z.object({
  type: z.literal("peer_left"),
  version: z.literal(ROOM_PROTOCOL_VERSION),
  roomId: RoomIdSchema,
  peerId: RoomPeerIdSchema,
}).strict();

const SignalingSignalSchema = z.object({
  type: z.literal("signal"),
  version: z.literal(ROOM_PROTOCOL_VERSION),
  roomId: RoomIdSchema,
  fromPeerId: RoomPeerIdSchema,
  toPeerId: RoomPeerIdSchema,
  signal: RtcSignalSchema,
}).strict();

const SignalingErrorSchema = z.object({
  type: z.literal("error"),
  version: z.literal(ROOM_PROTOCOL_VERSION),
  code: z.string().min(1).max(64),
  message: z.string().min(1).max(256),
}).strict();

const SignalingPongSchema = z.object({
  type: z.literal("pong"),
  version: z.literal(ROOM_PROTOCOL_VERSION),
  timestamp: z.number().finite(),
}).strict();

export const RtcServerMessageSchema = z.discriminatedUnion("type", [
  SignalingJoinedSchema,
  SignalingPeerJoinedSchema,
  SignalingPeerLeftSchema,
  SignalingSignalSchema,
  SignalingErrorSchema,
  SignalingPongSchema,
]);
export type RtcServerMessage = z.infer<typeof RtcServerMessageSchema>;

export const RtcClientSignalSchema = RtcSignalSchema;

export function parseRtcSignal(raw: unknown): RtcSignal | null {
  const result = RtcSignalSchema.safeParse(raw);
  return result.success ? result.data : null;
}

export function parseRtcServerMessage(raw: unknown): RtcServerMessage | null {
  const result = RtcServerMessageSchema.safeParse(raw);
  return result.success ? result.data : null;
}

export function serializeRoomEnvelope(envelope: RoomEnvelope): string {
  return JSON.stringify(RoomEnvelopeSchema.parse(envelope));
}

export function serializedRoomEnvelopeBytes(envelope: RoomEnvelope): number {
  return new TextEncoder().encode(serializeRoomEnvelope(envelope)).byteLength;
}

export function makeRtcSignal(fields: Record<string, unknown>): RtcSignal {
  return RtcSignalSchema.parse({ version: ROOM_PROTOCOL_VERSION, ...fields });
}
