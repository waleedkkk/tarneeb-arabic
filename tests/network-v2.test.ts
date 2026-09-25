import { describe, expect, it } from "vitest";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import { MatchStateSchema } from "../lib/tarneeb/network-protocol";
import {
  RtcSignalSchema,
  RoomEnvelopeSchema,
  makeRoomEnvelope,
} from "../lib/tarneeb/network/protocol-v2";
import {
  isAllowedRtcSignalingUrl,
  parseRoomDescriptor,
  serializeRoomDescriptor,
} from "../lib/tarneeb/network/room-descriptor";

const signalingSecret = "room-secret-123456";

describe("room protocol v2", () => {
  it("accepts a strict room envelope and rejects unknown envelope fields", () => {
    const envelope = makeRoomEnvelope("room-1", "peer-1", 0, { type: "ping", timestamp: 1 });
    expect(RoomEnvelopeSchema.parse(envelope).version).toBe(2);
    expect(RoomEnvelopeSchema.safeParse({ ...envelope, extra: true }).success).toBe(false);
    expect(RoomEnvelopeSchema.safeParse({ ...envelope, message: { type: "unknown" } }).success).toBe(false);
  });

  it("reuses the existing match state schema for game data envelopes", () => {
    const state = createRound(createHomeState(), true, undefined, { roomId: "room-1" });
    expect(MatchStateSchema.safeParse(state).success).toBe(true);
    const envelope = makeRoomEnvelope("room-1", "peer-1", 1, { type: "game_state", sequence: state.sequence, state });
    expect(RoomEnvelopeSchema.safeParse(envelope).success).toBe(true);
  });

  it("does not allow game state in signaling", () => {
    expect(RtcSignalSchema.safeParse({
      type: "offer",
      version: 2,
      roomId: "room-1",
      peerId: "host-1",
      toPeerId: "guest-1",
      description: { type: "offer", sdp: "v=0" },
      state: createRound(createHomeState(), true),
    }).success).toBe(false);
  });
});

describe("secure room descriptors", () => {
  it("round-trips a descriptor with the secret in the fragment only", () => {
    const url = serializeRoomDescriptor({
      protocol: "tarneeb-room",
      version: 2,
      roomId: "room-1",
      signalingUrl: "wss://signal.example.test/ws/rtc/v2",
      secret: signalingSecret,
    });
    expect(url).not.toContain(`secret=${signalingSecret}&`);
    expect(parseRoomDescriptor(url).descriptor?.secret).toBe(signalingSecret);
  });

  it("rejects a secret in the query string", () => {
    const result = parseRoomDescriptor(`tarneeb://room/v2?room=room-1&signal=wss%3A%2F%2Fsignal.example.test&secret=${signalingSecret}#secret=${signalingSecret}`);
    expect(result.descriptor).toBeNull();
    expect(result.message).toContain("fragment");
  });

  it("rejects non-WSS signaling endpoints", () => {
    const result = parseRoomDescriptor(`tarneeb://room/v2?room=room-1&signal=ws%3A%2F%2Fsignal.example.test#secret=${signalingSecret}`);
    expect(result.descriptor).toBeNull();
  });

  it("allows ws only for localhost and keeps wss for remote hosts", () => {
    expect(isAllowedRtcSignalingUrl("ws://localhost:8081/ws/rtc/v2")).toBe(true);
    expect(isAllowedRtcSignalingUrl("ws://127.0.0.1:8081/ws/rtc/v2")).toBe(false);
    expect(isAllowedRtcSignalingUrl("wss://signal.example.test/ws/rtc/v2")).toBe(true);
  });
});
