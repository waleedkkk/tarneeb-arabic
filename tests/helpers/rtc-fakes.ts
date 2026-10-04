/**
 * Fakes مشتركة لاختبارات WebRTC اليدوية: قناة مرتبطة ثنائيًا واتصال يجمع
 * ICE فوريًا (قابل للتعطيل لاختبار المهلات).
 */
import type {
  RtcDataChannelLike,
  RtcPeerConnectionLike,
  RtcSessionDescriptionLike,
} from "../../lib/tarneeb/network/webrtc-transport";

export class LinkedChannel implements RtcDataChannelLike {
  readyState = "connecting";
  ordered = true;
  maxRetransmits: number | null = null;
  bufferedAmount = 0;
  onopen: ((event?: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  onclose: ((event?: unknown) => void) | null = null;
  peer: LinkedChannel | null = null;
  sent: string[] = [];

  send(data: string): void {
    this.sent.push(data);
    this.peer?.receive(data);
  }

  receive(data: string): void {
    this.onmessage?.({ data });
  }

  open(): void {
    this.readyState = "open";
    this.onopen?.();
  }

  close(): void {
    this.readyState = "closed";
    this.onclose?.();
  }
}

let sdpCounter = 0;

export class GatheringConnection implements RtcPeerConnectionLike {
  localDescription: RtcSessionDescriptionLike | null = null;
  remoteDescription: RtcSessionDescriptionLike | null = null;
  iceGatheringState = "new";
  onicegatheringstatechange: (() => void) | null = null;
  onicecandidate: ((event: { candidate: unknown | null }) => void) | null = null;
  ondatachannel: ((event: { channel: RtcDataChannelLike }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  connectionState = "new";
  createdChannels: LinkedChannel[] = [];
  neverCompletesGathering = false;

  createDataChannel(): RtcDataChannelLike {
    const channel = new LinkedChannel();
    this.createdChannels.push(channel);
    return channel;
  }

  async createOffer(): Promise<RtcSessionDescriptionLike> {
    sdpCounter += 1;
    return { type: "offer", sdp: `v=0\r\no=- ${sdpCounter} 1 IN IP4 192.168.1.20\r\n` };
  }

  async createAnswer(): Promise<RtcSessionDescriptionLike> {
    sdpCounter += 1;
    return { type: "answer", sdp: `v=0\r\no=- ${sdpCounter} 1 IN IP4 192.168.1.21\r\n` };
  }

  async setLocalDescription(description: RtcSessionDescriptionLike): Promise<void> {
    this.localDescription = description;
    if (!this.neverCompletesGathering) {
      this.iceGatheringState = "complete";
      this.onicegatheringstatechange?.();
    }
  }

  async setRemoteDescription(description: RtcSessionDescriptionLike): Promise<void> {
    this.remoteDescription = description;
    if (description.type === "offer") {
      const channel = new LinkedChannel();
      this.createdChannels.push(channel);
      this.ondatachannel?.({ channel });
    }
  }

  async addIceCandidate(): Promise<void> {}

  close(): void {
    this.connectionState = "closed";
  }
}

export function linkChannels(host: LinkedChannel, guest: LinkedChannel): void {
  host.peer = guest;
  guest.peer = host;
}

export function flushMicrotasks(times = 5): Promise<void> {
  let chain = Promise.resolve();
  for (let index = 0; index < times; index++) chain = chain.then(() => new Promise((resolve) => setTimeout(resolve, 0)));
  return chain;
}
