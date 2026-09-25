import { describe, expect, it, vi } from "vitest";

import { createRtcRoomConnection, RtcSignalingClient } from "../lib/tarneeb/network/rtc-signaling-client";
import { makeRtcSignal } from "../lib/tarneeb/network/protocol-v2";

class SocketMock {
  readyState = 0;
  onopen: ((event?: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  onclose: ((event?: unknown) => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => { this.readyState = 3; });
  open() { this.readyState = 1; this.onopen?.(); }
  message(value: unknown) { this.onmessage?.({ data: JSON.stringify(value) }); }
}

describe("عميل signaling الخاص بـWebRTC", () => {
  it("يتطلب WSS ويرسل Join بعد فتح القناة", async () => {
    const socket = new SocketMock();
    const client = new RtcSignalingClient({
      signalingUrl: "wss://play.example/ws/rtc/v2",
      roomId: "room-1",
      peerId: "host-1",
      role: "host",
      socketFactory: () => socket,
    });
    const connection = client.connect();
    socket.open();
    await connection;
    expect(client.send(makeRtcSignal({ type: "join", roomId: "room-1", peerId: "host-1", role: "host", secret: "1234567890123456" }))).toBe(true);
    expect(socket.send).toHaveBeenCalledWith(expect.stringContaining('"type":"join"'));
    client.close();
  });

  it("يرفض ws غير الآمن", () => {
    expect(() => new RtcSignalingClient({ signalingUrl: "ws://play.example/ws/rtc/v2", roomId: "room-1", peerId: "host-1", role: "host" })).toThrow("WSS");
  });

  it("يمرر signaling server إلى transport الموصول", async () => {
    const socket = new SocketMock();
    const connectionPromise = createRtcRoomConnection({
      signalingUrl: "wss://play.example/ws/rtc/v2",
      roomId: "room-1",
      peerId: "host-1",
      role: "host",
      secret: "1234567890123456",
      socketFactory: () => socket,
      onMessage: vi.fn(),
      transportOptions: {
        createPeerConnection: () => {
          throw new Error("not used");
        },
      },
    });
    const connect = connectionPromise.connect();
    socket.open();
    await connect;
    socket.message({ type: "pong", version: 2, roomId: "room-1", timestamp: Date.now() });
    expect(connectionPromise.signaling).toBeDefined();
    connectionPromise.close();
  });
});
