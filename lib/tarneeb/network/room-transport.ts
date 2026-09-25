import type { RoomEnvelope, RoomRole } from "./protocol-v2";

export type RoomTransportStatus = "idle" | "connecting" | "connected" | "ready" | "closed" | "error";

export interface RoomPeer {
  id: string;
  role: RoomRole;
  seat?: number;
}

export interface RoomTransportError {
  code: string;
  message: string;
}

export interface RoomTransportHandlers {
  onOpen?: () => void;
  onClose?: () => void;
  onReady?: () => void;
  onMessage?: (message: RoomEnvelope) => void;
  onPeerJoin?: (peer: RoomPeer) => void;
  onPeerReady?: (peer: RoomPeer) => void;
  onPeerLeave?: (peer: RoomPeer) => void;
  onStatus?: (status: RoomTransportStatus) => void;
  onError?: (error: RoomTransportError) => void;
  onIceRestartRequired?: (peerId: string) => void;
}

export interface RoomTransport {
  readonly roomId: string;
  readonly peerId: string;
  readonly role: RoomRole;
  readonly status: RoomTransportStatus;
  readonly managesHandshake?: boolean;
  setHandlers(handlers: RoomTransportHandlers): void;
  connect(): Promise<void>;
  close(): void;
  send(message: RoomEnvelope): boolean;
  sendTo?(peerId: string, message: RoomEnvelope): boolean;
  getPeers(): readonly RoomPeer[];
  restartIce?(peerId?: string): Promise<boolean>;
}
