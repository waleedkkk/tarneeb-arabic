import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { WebSocket, type RawData } from "ws";
import { afterEach, describe, expect, it } from "vitest";
import {
  LanRoomGateway,
  LanRoomStore,
  createLanRoomRegistration,
  safeLanRoomError,
} from "../server/game/lan-room-gateway";
import { makeRoomEnvelope } from "../lib/tarneeb/network/protocol-v2";
import { serializeRoomDescriptor } from "../lib/tarneeb/network/room-descriptor";

const secret = "room-secret-12345678901234567890";
const harnesses: Array<{ server: Server; gateway: LanRoomGateway }> = [];
const clients: WebSocket[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) client.terminate();
  for (const harness of harnesses.splice(0)) {
    harness.gateway.destroy();
    await new Promise<void>((resolve) => harness.server.close(() => resolve()));
  }
});

async function createHarness(options: { roomTtlMs?: number; maxMessageBytes?: number; rateLimit?: number } = {}) {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const store = new LanRoomStore({ roomTtlMs: options.roomTtlMs });
  store.register({ roomId: "room-1", hostPeerId: "host-1", secret });
  const gateway = new LanRoomGateway(server, { store, cleanupIntervalMs: 60_000, ...options });
  harnesses.push({ server, gateway });
  const port = (server.address() as AddressInfo).port;
  return { port, store, gateway };
}

function connect(port: number): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const client = new WebSocket(`ws://127.0.0.1:${port}/ws/lan/v2`);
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
    const onMessage = (data: RawData) => {
      const message = JSON.parse(data.toString()) as Record<string, unknown>;
      if (!predicate(message)) return;
      clearTimeout(timeout);
      client.off("message", onMessage);
      resolve(message);
    };
    client.on("message", onMessage);
  });
}

function errorCode(message: Record<string, unknown>): string | undefined {
  const roomMessage = message.message as Record<string, unknown> | undefined;
  return roomMessage?.code as string | undefined;
}

async function authenticate(port: number, peerId: string, role: "host" | "guest" = "guest"): Promise<WebSocket> {
  const client = await connect(port);
  const welcome = waitMessage(client, (message) => (message.message as Record<string, unknown> | undefined)?.type === "welcome");
  client.send(JSON.stringify(makeRoomEnvelope("room-1", peerId, 0, {
    type: "hello",
    role,
    name: role,
    peerId,
    secret,
  })));
  expect(await welcome).toMatchObject({ senderId: "lan-gateway" });
  return client;
}

describe("LAN room gateway store and registration", () => {
  it("creates bounded WSS descriptors without retaining plaintext secrets", () => {
    const store = new LanRoomStore({ roomTtlMs: 1_000 });
    const random = (size: number) => Buffer.alloc(size, 7);
    const registration = createLanRoomRegistration(store, {
      gatewayUrl: "wss://play.example.test/ws/lan/v2",
      roomId: "room-registered",
      hostPeerId: "host-registered",
      randomBytes: random,
    });
    expect(registration.descriptor).toMatchObject({
      roomId: "room-registered",
      signalingUrl: "wss://play.example.test/ws/lan/v2",
    });
    expect(registration.descriptor.secret).toHaveLength(43);
    expect(serializeRoomDescriptor(registration.descriptor)).toContain("#secret=");
    expect(JSON.stringify(store)).not.toContain(registration.secret);
  });

  it("expires temporary registrations", () => {
    let now = 0;
    const store = new LanRoomStore({ roomTtlMs: 100, now: () => now });
    expect(store.register({ roomId: "ttl-room", hostPeerId: "ttl-host", secret }).ok).toBe(true);
    expect(store.roomCount).toBe(1);
    now = 101;
    expect(store.roomCount).toBe(0);
    expect(store.authenticate("ttl-room", "ttl-host", "host", secret, "socket-1")).toMatchObject({ ok: false, code: "ROOM_NOT_FOUND" });
  });

  it("uses fixed, redacted error codes", () => {
    expect(safeLanRoomError("INVALID_SECRET")).toEqual({ code: "INVALID_SECRET", message: "Room credential is invalid" });
    expect(safeLanRoomError("secret text")).toMatchObject({ code: "INVALID_MESSAGE" });
  });
});

describe("LAN room gateway relay", () => {
  it("requires the first hello to authenticate against a registered room", async () => {
    const { port } = await createHarness();
    const unknown = await connect(port);
    const unknownError = waitMessage(unknown, (message) => errorCode(message) === "ROOM_NOT_FOUND");
    unknown.send(JSON.stringify(makeRoomEnvelope("unknown-room", "host-1", 0, {
      type: "hello",
      role: "host",
      name: "host",
      peerId: "host-1",
      secret,
    })));
    expect(await unknownError).toBeDefined();

    const wrongSecret = await connect(port);
    const invalid = waitMessage(wrongSecret, (message) => errorCode(message) === "INVALID_SECRET");
    wrongSecret.send(JSON.stringify(makeRoomEnvelope("room-1", "host-1", 0, {
      type: "hello",
      role: "host",
      name: "host",
      peerId: "host-1",
      secret: "wrong-secret-1234567890",
    })));
    expect(await invalid).toBeDefined();
    await authenticate(port, "host-1", "host");
  });

  it("rejects forged room and sender identities after authentication", async () => {
    const { port } = await createHarness();
    await authenticate(port, "host-1", "host");

    const roomForger = await authenticate(port, "guest-room");
    const forgedRoom = waitMessage(roomForger, (message) => errorCode(message) === "IDENTITY_MISMATCH");
    roomForger.send(JSON.stringify(makeRoomEnvelope("other-room", "guest-room", 1, { type: "ping", timestamp: 1 })));
    expect(await forgedRoom).toBeDefined();

    const senderForger = await authenticate(port, "guest-sender");
    const forgedSender = waitMessage(senderForger, (message) => errorCode(message) === "IDENTITY_MISMATCH");
    senderForger.send(JSON.stringify(makeRoomEnvelope("room-1", "host-1", 1, { type: "ping", timestamp: 2 })));
    expect(await forgedSender).toBeDefined();
  });

  it("maps one host and at most three guests", async () => {
    const { port } = await createHarness();
    const host = await authenticate(port, "host-1", "host");
    await authenticate(port, "guest-1");
    await authenticate(port, "guest-2");
    await authenticate(port, "guest-3");
    const extra = await connect(port);
    const full = waitMessage(extra, (message) => errorCode(message) === "ROOM_FULL");
    extra.send(JSON.stringify(makeRoomEnvelope("room-1", "guest-4", 0, {
      type: "hello",
      role: "guest",
      name: "guest",
      peerId: "guest-4",
      secret,
    })));
    expect(await full).toBeDefined();

    const secondHost = await connect(port);
    const mismatch = waitMessage(secondHost, (message) => errorCode(message) === "HOST_ID_MISMATCH");
    secondHost.send(JSON.stringify(makeRoomEnvelope("room-1", "host-2", 0, {
      type: "hello",
      role: "host",
      name: "host",
      peerId: "host-2",
      secret,
    })));
    expect(await mismatch).toBeDefined();
    host.close();
  });

  it("relays validated envelopes with sender identity intact", async () => {
    const { port } = await createHarness();
    const host = await authenticate(port, "host-1", "host");
    const guestOne = await authenticate(port, "guest-1");
    const guestTwo = await authenticate(port, "guest-2");

    const firstGuestMessage = waitMessage(guestTwo, (message) => (message.message as Record<string, unknown> | undefined)?.timestamp === 101);
    guestOne.send(JSON.stringify(makeRoomEnvelope("room-1", "guest-1", 1, { type: "ping", timestamp: 101 })));
    const firstRelayed = await firstGuestMessage;
    expect(firstRelayed).toMatchObject({ senderId: "guest-1", roomId: "room-1" });

    const hostMessage = waitMessage(guestTwo, (message) => (message.message as Record<string, unknown> | undefined)?.timestamp === 202);
    host.send(JSON.stringify(makeRoomEnvelope("room-1", "host-1", 1, { type: "ping", timestamp: 202 })));
    expect(await hostMessage).toMatchObject({ senderId: "host-1" });
  });

  it("relays chat messages between host and guests without closing the socket", async () => {
    const { port } = await createHarness();
    const host = await authenticate(port, "host-1", "host");
    const guestOne = await authenticate(port, "guest-1");
    const guestTwo = await authenticate(port, "guest-2");

    // دردشة الضيف تصل للمضيف (ولا تُغلق المقبس كما كان يحدث قبل الإصلاح).
    const hostChat = waitMessage(host, (message) => (message.message as Record<string, unknown> | undefined)?.type === "chat");
    guestOne.send(JSON.stringify(makeRoomEnvelope("room-1", "guest-1", 1, { type: "chat", text: "هلا بالجميع", emoji: "💬" })));
    const relayedToHost = await hostChat;
    expect(relayedToHost).toMatchObject({ senderId: "guest-1", roomId: "room-1" });
    expect((relayedToHost.message as Record<string, unknown>).text).toBe("هلا بالجميع");
    expect(guestOne.readyState).toBe(WebSocket.OPEN);

    // دردشة المضيف تصل للضيوف.
    const guestChat = waitMessage(guestTwo, (message) => (message.message as Record<string, unknown> | undefined)?.type === "chat");
    host.send(JSON.stringify(makeRoomEnvelope("room-1", "host-1", 1, { type: "chat", text: "أهلاً بكم", emoji: "👏" })));
    const relayedToGuest = await guestChat;
    expect(relayedToGuest).toMatchObject({ senderId: "host-1" });
    expect(host.readyState).toBe(WebSocket.OPEN);
    host.close();
  });

  it("applies payload and rate limits", async () => {
    const { port } = await createHarness({ maxMessageBytes: 512, rateLimit: 2 });
    const client = await connect(port);
    const welcome = waitMessage(client, (message) => (message.message as Record<string, unknown> | undefined)?.type === "welcome");
    client.send(JSON.stringify(makeRoomEnvelope("room-1", "host-1", 0, {
      type: "hello",
      role: "host",
      name: "host",
      peerId: "host-1",
      secret,
    })));
    await welcome;
    const rateLimited = waitMessage(client, (message) => errorCode(message) === "RATE_LIMITED");
    client.send(JSON.stringify(makeRoomEnvelope("room-1", "host-1", 1, { type: "ping", timestamp: 1 })));
    client.send(JSON.stringify(makeRoomEnvelope("room-1", "host-1", 2, { type: "ping", timestamp: 2 })));
    client.send(JSON.stringify(makeRoomEnvelope("room-1", "host-1", 3, { type: "ping", timestamp: 3 })));
    expect(await rateLimited).toBeDefined();

    const oversized = await connect(port);
    const tooLarge = waitMessage(oversized, (message) => errorCode(message) === "MESSAGE_TOO_LARGE");
    oversized.send("x".repeat(513));
    expect(await tooLarge).toBeDefined();
  });
});
