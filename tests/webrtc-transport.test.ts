import { describe, expect, it, vi } from "vitest";
import { makeRoomEnvelope, makeRtcSignal, type RtcSignal } from "../lib/tarneeb/network/protocol-v2";
import {
  WebRtcRoomTransport,
  type RtcDataChannelLike,
  type RtcIceCandidateLike,
  type RtcPeerConnectionLike,
  type RtcSessionDescriptionLike,
} from "../lib/tarneeb/network/webrtc-transport";

class FakeChannel implements RtcDataChannelLike {
  readyState = "connecting";
  ordered = true;
  maxRetransmits: number | null = null;
  bufferedAmount = 0;
  binaryType = "blob";
  onopen: ((event?: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  onclose: ((event?: unknown) => void) | null = null;
  sent: string[] = [];

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = "closed";
    this.onclose?.();
  }

  open(): void {
    this.readyState = "open";
    this.onopen?.();
  }
}

class FakePeerConnection implements RtcPeerConnectionLike {
  channel = new FakeChannel();
  offers: Array<{ iceRestart?: boolean }> = [];
  onicecandidate: ((event: { candidate: RtcIceCandidateLike | null }) => void) | null = null;
  ondatachannel: ((event: { channel: RtcDataChannelLike }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  connectionState = "new";

  createDataChannel(): RtcDataChannelLike {
    return this.channel;
  }

  async createOffer(options?: { iceRestart?: boolean }): Promise<RtcSessionDescriptionLike> {
    this.offers.push(options ?? {});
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

  restartIce(): void {
    this.connectionState = "restarting";
  }
}

const roomId = "room-1";
const hostId = "host-1";
const guestId = "guest-1";
const secret = "room-secret-123456";

function transportFor(role: "host" | "guest", peerId: string, signals: unknown[], factory: () => FakePeerConnection, onMessage = vi.fn()) {
  return new WebRtcRoomTransport({
    roomId,
    peerId,
    role,
    secret,
    sendSignal: (signal) => signals.push(signal),
    onSignal: vi.fn(),
    createPeerConnection: factory,
    handlers: { onMessage },
  });
}

describe("browser WebRTC host-star transport", () => {
  it("negotiates host and guest data channels and only emits signaling payloads", async () => {
    const hostSignals: unknown[] = [];
    const guestSignals: unknown[] = [];
    const hostConnection = new FakePeerConnection();
    const guestConnection = new FakePeerConnection();
    const hostMessage = vi.fn();
    const guestMessage = vi.fn();
    const host = transportFor("host", hostId, hostSignals, () => hostConnection, hostMessage);
    const guest = transportFor("guest", guestId, guestSignals, () => guestConnection, guestMessage);
    await host.connect();
    const guestConnected = guest.connect();
    await host.handleSignal(makeRtcSignal({ type: "join", roomId, peerId: guestId, role: "guest", secret }));
    const offer = hostSignals.find((signal) => (signal as { type?: string }).type === "offer") as RtcSignal;
    expect(offer).toMatchObject({ type: "offer", peerId: hostId, toPeerId: guestId });
    expect((offer as Record<string, unknown>).state).toBeUndefined();
    await guest.handleSignal(offer);
    const answer = guestSignals.find((signal) => (signal as { type?: string }).type === "answer") as RtcSignal;
    await host.handleSignal(answer);
    guestConnection.ondatachannel?.({ channel: guestConnection.channel });
    hostConnection.channel.open();
    guestConnection.channel.open();
    await guestConnected;
    const envelope = makeRoomEnvelope(roomId, hostId, 1, { type: "ping", timestamp: 2 });
    expect(host.send(envelope)).toBe(true);
    expect(guestMessage).not.toHaveBeenCalled();
    guestConnection.channel.onmessage?.({ data: JSON.stringify(envelope) });
    await Promise.resolve();
    expect(guestMessage).toHaveBeenCalledWith(envelope);
    host.close();
    guest.close();
  });

  it("rejects malformed data and exposes an ICE restart hook", async () => {
    const signals: unknown[] = [];
    const connection = new FakePeerConnection();
    const errors = vi.fn();
    const restart = vi.fn();
    const host = transportFor("host", hostId, signals, () => connection);
    host.setHandlers({ onError: errors, onIceRestartRequired: restart });
    await host.connect();
    await host.handleSignal(makeRtcSignal({ type: "join", roomId, peerId: guestId, role: "guest", secret }));
    connection.channel.open();
    expect(await host.restartIce(guestId)).toBe(true);
    expect(connection.offers.at(-1)).toEqual({ iceRestart: true });
    connection.channel.onmessage?.({ data: "not-json" });
    await Promise.resolve();
    expect(errors.mock.calls.map(([error]) => error.code)).toContain("MALFORMED_MESSAGE");
    host.close();
  });
});
