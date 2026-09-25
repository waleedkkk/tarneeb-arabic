import { describe, expect, it } from "vitest";
import { createRtcRoomConnection, type RtcSignalingSocketLike } from "../lib/tarneeb/network/rtc-signaling-client";
import { createRoomSession } from "../lib/tarneeb/network/room-session";
import { makeRtcSignal, type RtcSignal } from "../lib/tarneeb/network/protocol-v2";
import { parseRoomDescriptor, serializeRoomDescriptor } from "../lib/tarneeb/network/room-descriptor";
import type { RtcDataChannelLike, RtcIceCandidateLike, RtcPeerConnectionLike, RtcSessionDescriptionLike } from "../lib/tarneeb/network/webrtc-transport";

class SocketMock implements RtcSignalingSocketLike {
  readyState = 0;
  binaryType = "";
  onopen: ((event?: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  onclose: ((event?: unknown) => void) | null = null;
  sent: string[] = [];

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  message(value: unknown): void {
    this.onmessage?.({ data: JSON.stringify(value) });
  }
}

class ChannelMock implements RtcDataChannelLike {
  readyState = "connecting";
  ordered = true;
  maxRetransmits: number | null = null;
  bufferedAmount = 0;
  binaryType = "";
  onopen: ((event?: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event?: unknown) => void) | null = null;
  sent: string[] = [];

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = "closed";
  }

  open(): void {
    this.readyState = "open";
    this.onopen?.();
  }
}

class PeerMock implements RtcPeerConnectionLike {
  channel = new ChannelMock();
  onicecandidate: ((event: { candidate: RtcIceCandidateLike | null }) => void) | null = null;
  ondatachannel: ((event: { channel: RtcDataChannelLike }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  connectionState = "new";

  createDataChannel(): RtcDataChannelLike {
    return this.channel;
  }

  async createOffer(): Promise<RtcSessionDescriptionLike> {
    return { type: "offer", sdp: "offer-sdp" };
  }

  async createAnswer(): Promise<RtcSessionDescriptionLike> {
    return { type: "answer", sdp: "answer-sdp" };
  }

  async setLocalDescription(): Promise<void> {}

  async setRemoteDescription(): Promise<void> {}

  async addIceCandidate(): Promise<void> {}

  close(): void {
    this.connectionState = "closed";
  }
}

describe("تكامل WebRTC مع RoomSession", () => {
  it("يستخدم الجلسة authority لبناء الغرفة وإرسال Lobby عبر DataChannel", async () => {
    const roomId = "room-1";
    const descriptor = parseRoomDescriptor(serializeRoomDescriptor({
      protocol: "tarneeb-room",
      version: 2,
      roomId,
      signalingUrl: "wss://signal.example.test/ws/rtc/v2",
      secret: "1234567890123456",
    })).descriptor!;
    expect(descriptor).toBeDefined();
    const hostSocket = new SocketMock();
    const guestSocket = new SocketMock();
    const hostPeer = new PeerMock();
    const guestPeer = new PeerMock();
    const hostConnection = createRtcRoomConnection({
      signalingUrl: descriptor.signalingUrl,
      roomId: descriptor.roomId,
      peerId: "host-1",
      role: "host",
      secret: descriptor.secret,
      socketFactory: () => hostSocket,
      transportOptions: { createPeerConnection: () => hostPeer },
    });
    const guestConnection = createRtcRoomConnection({
      signalingUrl: descriptor.signalingUrl,
      roomId: descriptor.roomId,
      peerId: "guest-1",
      role: "guest",
      secret: descriptor.secret,
      socketFactory: () => guestSocket,
      transportOptions: { createPeerConnection: () => guestPeer },
    });
    const hostStatuses: string[] = [];
    const hostSession = createRoomSession({ roomId: roomId, peerId: "host-1", role: "host", playerName: "أحمد", transport: hostConnection.transport, onStatusChange: (status) => hostStatuses.push(status) });
    const guestSession = createRoomSession({ roomId: roomId, peerId: "guest-1", role: "guest", playerName: "سارة", transport: guestConnection.transport });

    const hostConnect = hostSession.connect(() => hostConnection.connect());
    hostSocket.open();
    await hostConnect;
    const guestConnect = guestSession.connect(() => guestConnection.connect());
    guestSocket.open();
    await Promise.resolve();
    guestSocket.message({ type: "joined", version: 2, roomId: roomId, peerId: "guest-1", role: "guest", hostPeerId: "host-1" });
    hostSocket.message({ type: "peer_joined", version: 2, roomId: roomId, peerId: "guest-1", role: "guest" });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const offer = hostSocket.sent.map((value) => JSON.parse(value) as RtcSignal).find((message) => message.type === "offer");
    expect(offer).toBeDefined();
    guestSocket.message({ type: "signal", version: 2, roomId: roomId, fromPeerId: "host-1", toPeerId: "guest-1", signal: offer! });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const answer = guestSocket.sent.map((value) => JSON.parse(value) as RtcSignal).find((message) => message.type === "answer");
    expect(answer).toBeDefined();
    hostSocket.message({ type: "signal", version: 2, roomId: roomId, fromPeerId: "guest-1", toPeerId: "host-1", signal: answer! });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    guestPeer.ondatachannel?.({ channel: guestPeer.channel });
    hostPeer.channel.open();
    guestPeer.channel.open();
    await guestConnect;
    const hello = guestPeer.channel.sent.at(-1);
    expect(hello).toBeDefined();
    hostPeer.channel.onmessage?.({ data: hello });
    await Promise.resolve();
    expect(hostSession.currentMembers[1]).toMatchObject({ name: "سارة", connected: true, isVirtual: false });
    expect(hostSession.startMatch()).toBe(true);
    expect(hostStatuses).toContain("active");
    expect(hostSession.currentState.matchMode).toBe("localRoom");
    hostConnection.close();
    guestConnection.close();
  });
});

describe("تكامل موصّل الوصف مع الاتصال", () => {
  it("يستخدم المسار المحلي للws وWSS خارج localhost", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const contextSource = readFileSync(join(process.cwd(), "lib/tarneeb/rtc-room-context.tsx"), "utf8");
    const signalingSource = readFileSync(join(process.cwd(), "lib/tarneeb/network/rtc-signaling-client.ts"), "utf8");
    const descriptorSource = readFileSync(join(process.cwd(), "lib/tarneeb/network/room-descriptor.ts"), "utf8");
    const sheetSource = readFileSync(join(process.cwd(), "components/tarneeb/local-room-sheet.tsx"), "utf8");
    const gameScreenSource = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    const gameContextSource = readFileSync(join(process.cwd(), "lib/tarneeb/game-context.tsx"), "utf8");
    expect(contextSource).toContain('const RTC_PATH = "/ws/rtc/v2"');
    expect(contextSource).toContain("url.pathname = RTC_PATH");
    expect(contextSource).toContain("currentWindow.location.hostname.toLowerCase() !== \"localhost\"");
    expect(signalingSource).toContain("isAllowedRtcSignalingUrl");
    expect(descriptorSource).toContain("url.protocol === \"ws:\" && isLocalhost(url.hostname)");
    expect(sheetSource).toContain("<QRCode value={rtc.roomQrData}");
    expect(gameScreenSource).toContain("rtc.requestBid");
    expect(gameScreenSource).toContain("rtc.requestNextRound");
    expect(gameContextSource).toContain("applyNetworkState: (nextState, persist = true)");
  });
});
