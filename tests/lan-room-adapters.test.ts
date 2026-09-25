import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ROOM_GATEWAY_PEER_ID,
  makeRoomEnvelope,
} from "../lib/tarneeb/network/protocol-v2";
import { serializeRoomDescriptor } from "../lib/tarneeb/network/room-descriptor";
import { createRoomSession } from "../lib/tarneeb/network/room-session";
import { createBrowserLanGuestTransport } from "../lib/tarneeb/network/lan-room-transport";
import { createNativeLanHostTransport } from "../lib/tarneeb/network/native-lan-host-transport";
import type { RoomDescriptor } from "../lib/tarneeb/network/room-descriptor";
import type { BrowserWebSocketLike } from "../lib/tarneeb/network/websocket-transport";
import type { NativeWebSocketLike } from "../lib/tarneeb/network/native-lan-host-transport";

const secret = "room-secret-12345678901234567890";
const descriptor: RoomDescriptor = {
  protocol: "tarneeb-room",
  version: 2,
  roomId: "room-adapter",
  signalingUrl: "wss://play.example.test/ws/lan/v2",
  secret,
};

class FakeSocket implements BrowserWebSocketLike, NativeWebSocketLike {
  readyState = 0;
  binaryType = "blob";
  sent: string[] = [];
  onopen: ((event?: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  onclose: ((event?: unknown) => void) | null = null;

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({});
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  message(value: unknown): void {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}

function welcome(peerId: string, role: "host" | "guest", seat: 0 | 1 | 2 | 3) {
  return makeRoomEnvelope("room-adapter", ROOM_GATEWAY_PEER_ID, 0, {
    type: "welcome",
    peerId,
    role,
    seat,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("browser LAN guest transport", () => {
  it("authenticates the RoomSession handshake exactly once", async () => {
    const socket = new FakeSocket();
    const transport = createBrowserLanGuestTransport({
      descriptor: serializeRoomDescriptor(descriptor),
      peerId: "guest-1",
      playerName: "ضيف",
      socketFactory: () => socket,
      connectTimeoutMs: 500,
    });
    const session = createRoomSession({
      roomId: descriptor.roomId,
      peerId: "guest-1",
      role: "guest",
      playerName: "ضيف",
      transport,
    });
    const connected = session.connect();
    socket.open();
    expect(socket.sent).toHaveLength(1);
    expect(JSON.parse(socket.sent[0])).toMatchObject({
      protocol: "tarneeb-room",
      version: 2,
      roomId: "room-adapter",
      senderId: "guest-1",
      message: { type: "hello", role: "guest", peerId: "guest-1", secret },
    });
    socket.message(welcome("guest-1", "guest", 1));
    await connected;
    expect(socket.sent).toHaveLength(1);
    expect(session.localPlayerSeat).toBe(1);
    transport.close();
  });

  it("requires the LAN WSS endpoint", () => {
    expect(() => createBrowserLanGuestTransport({
      descriptor: { ...descriptor, signalingUrl: "ws://localhost/ws/lan/v2" },
      peerId: "guest-1",
      playerName: "ضيف",
    })).toThrow("WSS");
  });
});

describe("native LAN host transport", () => {
  it("frames and authenticates the host hello before reporting ready", async () => {
    const socket = new FakeSocket();
    const ready = vi.fn();
    const transport = createNativeLanHostTransport({
      descriptor,
      peerId: "host-1",
      playerName: "مضيف",
      socketFactory: () => socket,
      connectTimeoutMs: 500,
      handlers: { onReady: ready },
    });
    const connected = transport.connect();
    socket.open();
    expect(JSON.parse(socket.sent[0])).toMatchObject({
      protocol: "tarneeb-room",
      version: 2,
      roomId: "room-adapter",
      senderId: "host-1",
      message: { type: "hello", role: "host", peerId: "host-1", secret },
    });
    expect(transport.status).toBe("connected");
    socket.message(welcome("host-1", "host", 0));
    await connected;
    expect(transport.status).toBe("ready");
    expect(ready).toHaveBeenCalledTimes(1);
    expect(transport.send(makeRoomEnvelope("room-adapter", "host-1", 0, { type: "ping", timestamp: 1 }))).toBe(true);
    expect(JSON.parse(socket.sent[1])).toMatchObject({ senderId: "host-1", message: { type: "ping" } });
    transport.close();
  });

  it("reauthenticates bounded reconnects with a fresh hello", async () => {
    vi.useFakeTimers();
    const sockets = [new FakeSocket(), new FakeSocket()];
    let index = 0;
    const transport = createNativeLanHostTransport({
      descriptor,
      peerId: "host-1",
      playerName: "مضيف",
      maxReconnectAttempts: 1,
      reconnectBaseDelayMs: 10,
      maxReconnectDelayMs: 10,
      socketFactory: () => sockets[index++],
    });
    const connected = transport.connect();
    sockets[0].open();
    sockets[0].message(welcome("host-1", "host", 0));
    await connected;
    sockets[0].close();
    await vi.advanceTimersByTimeAsync(10);
    sockets[1].open();
    expect(JSON.parse(sockets[1].sent[0])).toMatchObject({ message: { type: "hello", secret } });
    sockets[1].message(welcome("host-1", "host", 0));
    expect(transport.status).toBe("ready");
    transport.close();
  });
});
