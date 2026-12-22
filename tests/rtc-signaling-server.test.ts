import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { WebSocket } from "ws";
import { afterEach, describe, expect, it } from "vitest";
import {
  parseRtcClientSignal,
  RtcSignalingServer,
  type RtcSignalingServerOptions,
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

async function createHarness(options: RtcSignalingServerOptions = {}) {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const signaling = new RtcSignalingServer(server, { cleanupIntervalMs: 60_000, ...options });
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

function waitMessage(client: WebSocket, predicate: (message: Record<string, unknown>) => boolean, timeoutMs = 2_000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      client.off("message", onMessage);
      reject(new Error("message timeout"));
    }, timeoutMs);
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

function waitClose(client: WebSocket, timeoutMs = 2_000): Promise<{ code: number; reason: string }> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("close timeout")), timeoutMs);
    client.once("close", (code, reason) => {
      clearTimeout(timeout);
      resolve({ code, reason: reason.toString() });
    });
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

  it("returns clean redacted error messages for hardening error codes", () => {
    const expected: Record<string, string> = {
      SERVER_BUSY: "Signaling server is at capacity",
      RATE_LIMITED: "Signaling message rate limit exceeded",
      AUTH_TIMEOUT: "Signaling join timed out",
      MESSAGE_TOO_LARGE: "Signaling message is too large",
    };
    for (const [code, message] of Object.entries(expected)) {
      expect(safeRtcServerError(code)).toEqual({
        type: "error",
        version: 2,
        code,
        message,
      });
    }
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

  it("enforces maxRooms and allows new rooms once expired rooms clear", () => {
    let now = 0;
    const store = new RtcSignalingStore({ roomTtlMs: 100, maxRooms: 2, now: () => now });
    expect(store.join("room-1", "host-1", "host", secret, "sock-1")).toMatchObject({ ok: true });
    expect(store.join("room-2", "host-2", "host", secret, "sock-2")).toMatchObject({ ok: true });
    expect(store.join("room-3", "host-3", "host", secret, "sock-3")).toMatchObject({ ok: false, code: "SERVER_BUSY" });
    expect(store.roomCount).toBe(2);

    now = 101;
    expect(store.join("room-3", "host-3", "host", secret, "sock-3")).toMatchObject({ ok: true });
    expect(store.roomCount).toBe(1);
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

  it("rejects connections beyond maxConnections with SERVER_BUSY and close code 1013", async () => {
    const { port } = await createHarness({ maxConnections: 2 });
    await connect(port);
    await connect(port);

    const third = new WebSocket(`ws://127.0.0.1:${port}/ws/rtc/v2`);
    clients.push(third);
    third.on("error", () => undefined);
    const busyMessage = waitMessage(third, (message) => message.type === "error", 1_000);
    const closed = waitClose(third, 1_000);

    expect(await busyMessage).toMatchObject({ type: "error", version: 2, code: "SERVER_BUSY" });
    expect((await closed).code).toBe(1013);
  });

  it("rate limits sockets that exceed rateLimit within rateWindowMs", async () => {
    const { port } = await createHarness({ rateLimit: 3, rateWindowMs: 60_000 });
    const socket = await connect(port);
    const rateLimited = waitMessage(socket, (message) => message.code === "RATE_LIMITED", 1_000);
    const closed = waitClose(socket, 1_000);

    for (let i = 0; i < 4; i += 1) {
      socket.send(JSON.stringify({ type: "invalid" }));
    }

    expect(await rateLimited).toMatchObject({ type: "error", version: 2, code: "RATE_LIMITED" });
    expect((await closed).code).toBe(1008);
  });

  it("closes idle unjoined sockets after authTimeoutMs and keeps joined sockets open", async () => {
    const { port } = await createHarness({ authTimeoutMs: 60 });
    const idle = await connect(port);
    const timeoutError = waitMessage(idle, (message) => message.type === "error", 1_000);
    const closed = waitClose(idle, 1_000);

    expect(await timeoutError).toMatchObject({ type: "error", version: 2, code: "AUTH_TIMEOUT" });
    expect((await closed).code).toBe(1008);

    const host = await connect(port);
    let hostClosed = false;
    host.on("close", () => {
      hostClosed = true;
    });
    const hostJoined = waitMessage(host, (message) => message.type === "joined");
    host.send(JSON.stringify({ type: "join", version: 2, roomId: "room-auth-ok", peerId: "host", role: "host", secret }));
    expect(await hostJoined).toMatchObject({ type: "joined", role: "host" });
    await new Promise((resolve) => setTimeout(resolve, 140));
    expect(hostClosed).toBe(false);
    expect(host.readyState).toBe(WebSocket.OPEN);
  });

  it("rejects duplicate join on an already-joined socket without creating an orphan room", async () => {
    const { port, signaling } = await createHarness();
    const host = await connect(port);
    const hostJoined = waitMessage(host, (message) => message.type === "joined");
    host.send(JSON.stringify({ type: "join", version: 2, roomId: "room-1", peerId: "host", role: "host", secret }));
    expect(await hostJoined).toMatchObject({ type: "joined", role: "host" });

    const duplicateError = waitMessage(host, (message) => message.type === "error", 1_000);
    host.send(JSON.stringify({ type: "join", version: 2, roomId: "room-orphan", peerId: "host", role: "host", secret }));

    expect(await duplicateError).toMatchObject({ type: "error", version: 2, code: "DUPLICATE_PEER" });
    expect(signaling.getStore().roomCount).toBe(1);
    expect(signaling.getStore().get("room-orphan")).toBeNull();
  });
});
