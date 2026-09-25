import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { WebSocket } from "ws";
import { afterEach, describe, expect, it } from "vitest";
import {
  parseRtcClientSignal,
  RtcSignalingServer,
  RtcSignalingStore,
  safeRtcServerError,
} from "../server/game/rtc-signaling-server";

const servers: Array<{ server: Server; signaling: RtcSignalingServer }> = [];
const clients: WebSocket[] = [];
const secret = "room-secret-123456";

afterEach(async () => {
  for (const client of clients.splice(0)) {
    client.terminate();
  }
  for (const entry of servers.splice(0)) {
    entry.signaling.destroy();
    await new Promise<void>((resolve) => entry.server.close(() => resolve()));
  }
});

async function createHarness() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const signaling = new RtcSignalingServer(server, { cleanupIntervalMs: 60_000 });
  servers.push({ server, signaling });
  const port = (server.address() as AddressInfo).port;
  return { port, signaling };
}

function connect(port: number): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const client = new WebSocket(`ws://127.0.0.1:${port}/ws/rtc/v2`);
    clients.push(client);
    const timeout = setTimeout(() => reject(new Error("connection timeout")), 2_000);
    client.once("open", () => {
      clearTimeout(timeout);
      resolve(client);
    });
    client.once("error", reject);
  });
}

function waitMessage(client: WebSocket, predicate: (message: Record<string, unknown>) => boolean): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("message timeout")), 2_000);
    const onMessage = (data: WebSocket.RawData) => {
      const message = JSON.parse(data.toString()) as Record<string, unknown>;
      if (!predicate(message)) return;
      clearTimeout(timeout);
      client.off("message", onMessage);
      resolve(message);
    };
    client.on("message", onMessage);
  });
}

describe("RTC signaling validation and store", () => {
  it("strictly rejects non-signaling payloads and redacts errors", () => {
    expect(parseRtcClientSignal({ type: "offer", version: 2, roomId: "room-1", peerId: "host", toPeerId: "guest", description: { type: "offer", sdp: "v=0" } })).not.toBeNull();
    expect(parseRtcClientSignal({ type: "game_state", state: { secret: "do-not-log" } })).toBeNull();
    const error = safeRtcServerError("INVALID_SECRET");
    expect(error.message).not.toContain("do-not-log");
    expect(error.message).toBe("Room credential is invalid");
  });

  it("expires rooms and rejects an incorrect secret without retaining it", () => {
    let now = 0;
    const store = new RtcSignalingStore({ roomTtlMs: 100, now: () => now });
    const host = store.join("room-1", "host", "host", secret, "socket-host");
    expect(host.ok).toBe(true);
    expect(store.join("room-1", "guest", "guest", "wrong-secret-1234", "socket-guest")).toMatchObject({ ok: false, code: "INVALID_SECRET" });
    expect(JSON.stringify(store.get("room-1"))).not.toContain(secret);
    now = 101;
    expect(store.roomCount).toBe(0);
  });

  it("serves the isolated /ws/rtc/v2 relay and rejects malformed signaling", async () => {
    const { port } = await createHarness();
    const host = await connect(port);
    const hostJoined = waitMessage(host, (message) => message.type === "joined");
    host.send(JSON.stringify({ type: "join", version: 2, roomId: "room-1", peerId: "host", role: "host", secret }));
    expect(await hostJoined).toMatchObject({ type: "joined", role: "host" });

    const invalid = await connect(port);
    const invalidError = waitMessage(invalid, (message) => message.type === "error");
    invalid.send(JSON.stringify({ type: "game_state", state: { secret: "must-not-be-returned" } }));
    const invalidMessage = await invalidError;
    expect(invalidMessage).toMatchObject({ type: "error", code: "INVALID_MESSAGE" });
    expect(invalidMessage.message).not.toContain("must-not-be-returned");

    const guest = await connect(port);
    const guestJoined = waitMessage(guest, (message) => message.type === "joined");
    guest.send(JSON.stringify({ type: "join", version: 2, roomId: "room-1", peerId: "guest", role: "guest", secret }));
    expect(await guestJoined).toMatchObject({ type: "joined", role: "guest" });
    const peerJoined = await waitMessage(host, (message) => message.type === "peer_joined" && message.peerId === "guest");
    expect(peerJoined).toBeDefined();
  });
});
