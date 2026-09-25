import { z } from "zod";
import { ROOM_PROTOCOL_VERSION, RoomIdSchema } from "./protocol-v2";

const SECRET_QUERY_NAMES = new Set(["secret", "key", "token", "password", "join", "joinkey", "roomkey"]);
const DESCRIPTOR_HOST = "tarneeb";
const DESCRIPTOR_URL_HOST = "room";
const DESCRIPTOR_PATH = "/v2";

function isLocalhost(hostname: string): boolean {
  return hostname.toLowerCase() === "localhost";
}

export function isAllowedRtcSignalingUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.protocol === "wss:") return true;
    return url.protocol === "ws:" && isLocalhost(url.hostname);
  } catch {
    return false;
  }
}

export const RoomDescriptorSchema = z.object({
  protocol: z.literal("tarneeb-room"),
  version: z.literal(ROOM_PROTOCOL_VERSION),
  roomId: RoomIdSchema,
  signalingUrl: z.string().url().refine(isAllowedRtcSignalingUrl),
  secret: z.string().min(16).max(256),
  hostPeerId: z.string().min(1).max(128).regex(/^[A-Za-z0-9._~-]+$/).optional(),
}).strict();
export type RoomDescriptor = z.infer<typeof RoomDescriptorSchema>;

export type RoomDescriptorParseResult =
  | { descriptor: RoomDescriptor; message: null }
  | { descriptor: null; message: string };

function hasSecretQuery(url: URL): boolean {
  for (const key of url.searchParams.keys()) {
    if (SECRET_QUERY_NAMES.has(key.toLowerCase())) return true;
  }
  return false;
}

function readFragmentSecret(url: URL): string | null {
  const fragment = url.hash.startsWith("#") ? url.hash.slice(1) : "";
  if (!fragment) return null;
  const params = new URLSearchParams(fragment);
  const secret = params.get("secret") ?? params.get("key");
  if (!secret || params.size !== 1) return null;
  return secret;
}

export function parseRoomDescriptor(value: string): RoomDescriptorParseResult {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return { descriptor: null, message: "Room descriptor is invalid." };
  }
  if (url.protocol !== `${DESCRIPTOR_HOST}:` || url.hostname !== DESCRIPTOR_URL_HOST || url.pathname !== DESCRIPTOR_PATH) {
    return { descriptor: null, message: "Room descriptor is invalid." };
  }
  if (url.username || url.password || hasSecretQuery(url)) {
    return { descriptor: null, message: "Room secrets must be supplied in the URL fragment." };
  }
  const roomId = url.searchParams.get("room");
  const signalingUrl = url.searchParams.get("signal");
  const secret = readFragmentSecret(url);
  if (!roomId || !signalingUrl || !secret) {
    return { descriptor: null, message: "Room descriptor is missing required fields." };
  }
  const parsed = RoomDescriptorSchema.safeParse({
    protocol: "tarneeb-room",
    version: ROOM_PROTOCOL_VERSION,
    roomId,
    signalingUrl,
    secret,
  });
  if (!parsed.success) {
    return { descriptor: null, message: "Room descriptor contains invalid fields." };
  }
  return { descriptor: parsed.data, message: null };
}

export function serializeRoomDescriptor(descriptor: RoomDescriptor): string {
  const parsed = RoomDescriptorSchema.parse(descriptor);
  const query = new URLSearchParams({
    room: parsed.roomId,
    signal: parsed.signalingUrl,
  });
  return `${DESCRIPTOR_HOST}://${DESCRIPTOR_URL_HOST}${DESCRIPTOR_PATH}?${query.toString()}#secret=${encodeURIComponent(parsed.secret)}`;
}
