import { afterEach, describe, expect, it, vi } from "vitest";
import { makeRoomEnvelope } from "../lib/tarneeb/network/protocol-v2";
import { WebSocketRoomTransport, type BrowserWebSocketLike } from "../lib/tarneeb/network/websocket-transport";

class FakeSocket implements BrowserWebSocketLike {
  readyState = 0;
  bufferedAmount = 0;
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
}

const url = "wss://signal.example.test/ws/rtc/v2";
const roomId = "room-1";
const peerId = "peer-1";
const envelope = makeRoomEnvelope(roomId, peerId, 0, { type: "ping", timestamp: 1 });
const remoteEnvelope = makeRoomEnvelope(roomId, "peer-2", 0, { type: "ping", timestamp: 1 });

afterEach(() => {
  vi.useRealTimers();
});

describe("browser WebSocket room transport", () => {
  it("enforces WSS and uses the v2 envelope on the data channel", async () => {
    expect(() => new WebSocketRoomTransport({ url: "ws://signal.example.test", roomId, peerId, role: "guest" })).toThrow("WSS");
    const socket = new FakeSocket();
    const messages = vi.fn();
    const transport = new WebSocketRoomTransport({
      url,
      roomId,
      peerId,
      role: "guest",
      socketFactory: () => socket,
      handlers: { onMessage: messages },
    });
    const connected = transport.connect();
    socket.open();
    await connected;
    expect(transport.send(envelope)).toBe(true);
    expect(socket.sent[0]).toContain('"version":2');
    socket.onmessage?.({ data: JSON.stringify(remoteEnvelope) });
    await Promise.resolve();
    expect(messages).toHaveBeenCalledWith(remoteEnvelope);
    transport.close();
  });

  it("rejects oversized and malformed messages", async () => {
    const socket = new FakeSocket();
    const errors = vi.fn();
    const transport = new WebSocketRoomTransport({
      url,
      roomId,
      peerId,
      role: "guest",
      maxMessageBytes: 128,
      socketFactory: () => socket,
      handlers: { onError: errors },
    });
    const connected = transport.connect();
    socket.open();
    await connected;
    socket.onmessage?.({ data: "x".repeat(129) });
    socket.onmessage?.({ data: "not-json" });
    await Promise.resolve();
    expect(errors.mock.calls.map(([error]) => error.code)).toEqual(["MESSAGE_TOO_LARGE", "MALFORMED_MESSAGE"]);
    transport.close();
  });

  it("reconnects after an unexpected close", async () => {
    vi.useFakeTimers();
    const sockets = [new FakeSocket(), new FakeSocket()];
    let index = 0;
    const transport = new WebSocketRoomTransport({
      url,
      roomId,
      peerId,
      role: "guest",
      maxReconnectAttempts: 1,
      reconnectBaseDelayMs: 10,
      maxReconnectDelayMs: 10,
      socketFactory: () => sockets[index++],
    });
    const connected = transport.connect();
    sockets[0].open();
    await connected;
    sockets[0].close();
    await vi.advanceTimersByTimeAsync(10);
    sockets[1].open();
    expect(transport.status).toBe("connected");
    transport.close();
  });
});
