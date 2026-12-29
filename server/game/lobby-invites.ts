import { randomBytes } from "node:crypto";
import type { Seat } from "../../lib/tarneeb/types";
import type { LobbySimulator } from "./lobby-simulator";
import type { GameRoom, RoomManager } from "./room-manager";
import type { SimulatedIdentity, SimulatedPlayerPool } from "./simulated-player-pool";

export const INVITE_TTL_MS = 25_000;
export const INVITE_RATE_LIMIT_MAX = 8;
export const INVITE_RATE_LIMIT_WINDOW_MS = 60_000;
export const INVITE_DECLINE_COOLDOWN_MS = 30_000;
export const SIM_INVITE_DELAY_MIN_MS = 1_800;
export const SIM_INVITE_DELAY_MAX_MS = 4_500;
export const DEFAULT_BOT_INVITE_ACCEPT_RATE_PCT = 85;

const SIM_ACCEPT_GREETINGS: readonly string[] = [
  "السلام عليكم، جاهز!",
  "هلا والله، داخل معاكم!",
  "أهلًا، يلا نبدأ الطرنيب",
  "حاضرين، بالتوفيق للجميع",
];

const SIM_DECLINE_MESSAGES: readonly string[] = [
  "اعتذر، مشغول حاليًا. جرب بعد شوي!",
  "الله يسعدك، بخلّص جولة ثانية وبرجع.",
  "ما بقدر أدخل الحين، يعطيك العافية!",
];

export interface InviteSender {
  playerId: string;
  name: string;
}

export interface HumanInviteReceivedPayload {
  inviteId: string;
  roomId: string;
  joinCode: string;
  roomTitle: string;
  targetScore: 31 | 41 | 61;
  fromPlayerId: string;
  fromName: string;
  expiresAt: number;
}

export interface InviteResponsePayload {
  inviteId?: string;
  targetPlayerId: string;
  roomId: string;
  accepted: boolean;
  name?: string;
  seat?: Seat;
  message?: string;
  reason?: "expired" | "declined" | "unavailable" | "full";
}

export interface BotJoinedGreetingEvent {
  roomId: string;
  seat: Seat;
  botId: string;
  botName: string;
  greeting: string;
}

export interface SendInviteInput {
  fromPlayer: InviteSender;
  room: GameRoom;
  targetPlayerId: string;
  acceptRatePct?: number;
}

export type InviteErrorCode =
  | "INVALID_INVITE"
  | "ROOM_NOT_FOUND"
  | "NOT_HOST"
  | "RATE_LIMITED"
  | "COOLDOWN"
  | "TARGET_UNAVAILABLE";

export interface SendInviteResult {
  ok: boolean;
  code?: InviteErrorCode;
  error?: string;
  inviteId?: string;
  expiresAt?: number;
  retryAfterMs?: number;
}

export interface RespondInviteInput {
  inviteId: string;
  targetPlayerId: string;
  accept: boolean;
  targetName?: string;
}

export interface RespondInviteResult {
  ok: boolean;
  code?: "INVITE_NOT_FOUND" | "INVITE_EXPIRED" | "FORBIDDEN" | "ROOM_NOT_FOUND" | "ROOM_FULL";
  error?: string;
  joinTicket?: { roomId: string; joinKey: string };
  invite?: {
    inviteId: string;
    roomId: string;
    fromPlayerId: string;
    targetPlayerId: string;
    accepted: boolean;
  };
}

export interface LobbyInviteManagerOptions {
  roomManager: RoomManager;
  lobbySimulator: LobbySimulator;
  playerPool: SimulatedPlayerPool;
  isHumanOnline: (playerId: string) => boolean;
  onHumanInviteReceived: (targetPlayerId: string, payload: HumanInviteReceivedPayload) => void;
  onInviteResponse: (fromPlayerId: string, payload: InviteResponsePayload) => void;
  onBotJoinedRoom?: (roomId: string, seat: Seat, identity: SimulatedIdentity) => void;
  onBotJoinedGreeting?: (event: BotJoinedGreetingEvent) => void;
  onSnapshotDirty?: () => void;
  now?: () => number;
  rng?: () => number;
  simInviteAcceptDelayMs?: readonly [number, number];
  ttlMs?: number;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
  declineCooldownMs?: number;
  defaultAcceptRatePct?: number;
}

interface PendingInviteRecord {
  inviteId: string;
  roomId: string;
  fromPlayerId: string;
  fromName: string;
  targetPlayerId: string;
  kind: "human" | "simulated";
  createdAt: number;
  expiresAt: number;
  consumedCandidate?: SimulatedIdentity;
  timer: ReturnType<typeof setTimeout> | null;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(0.9999999999, Math.max(0, value));
}

function pickRandom<T>(items: readonly T[], rng: () => number): T {
  const index = Math.floor(clampUnit(rng()) * items.length);
  return items[index];
}

function cooldownKey(fromPlayerId: string, targetPlayerId: string): string {
  return `${fromPlayerId}::${targetPlayerId}`;
}

/**
 * يدير دعوات الردهة الحية للاعبين الحقيقيين والمحاكين في وحدة واحدة قابلة للاختبار:
 * - حد معدل 8 دعوات لكل 60 ثانية لكل مُرسِل
 * - مهلة 30 ثانية بعد الرفض قبل إعادة دعوة اللاعب نفسه
 * - صلاحية 25 ثانية للدعوات الموجّهة للبشر مع إرجاع تذكرة دخول للغرفة (بما فيها الخاصة)
 * - ردّ محاكى خلال 1.8–4.5 ثانية بنسبة قبول قابلة للتخصيص (الافتراضي 85%)
 */
export class LobbyInviteManager {
  private readonly roomManager: RoomManager;
  private readonly lobbySimulator: LobbySimulator;
  private readonly playerPool: SimulatedPlayerPool;
  private readonly isHumanOnline: (playerId: string) => boolean;
  private readonly onHumanInviteReceived: (targetPlayerId: string, payload: HumanInviteReceivedPayload) => void;
  private readonly onInviteResponse: (fromPlayerId: string, payload: InviteResponsePayload) => void;
  private readonly onBotJoinedRoom?: (roomId: string, seat: Seat, identity: SimulatedIdentity) => void;
  private readonly onBotJoinedGreeting?: (event: BotJoinedGreetingEvent) => void;
  private readonly onSnapshotDirty?: () => void;
  private readonly now: () => number;
  private readonly rng: () => number;
  private readonly simInviteAcceptDelayMs: readonly [number, number];
  private readonly ttlMs: number;
  private readonly rateLimitMax: number;
  private readonly rateLimitWindowMs: number;
  private readonly declineCooldownMs: number;
  private readonly defaultAcceptRatePct: number;

  private readonly pendingInvites = new Map<string, PendingInviteRecord>();
  private readonly senderTimestamps = new Map<string, number[]>();
  private readonly declineCooldowns = new Map<string, number>();
  private destroyed = false;

  constructor(options: LobbyInviteManagerOptions) {
    this.roomManager = options.roomManager;
    this.lobbySimulator = options.lobbySimulator;
    this.playerPool = options.playerPool;
    this.isHumanOnline = options.isHumanOnline;
    this.onHumanInviteReceived = options.onHumanInviteReceived;
    this.onInviteResponse = options.onInviteResponse;
    this.onBotJoinedRoom = options.onBotJoinedRoom;
    this.onBotJoinedGreeting = options.onBotJoinedGreeting;
    this.onSnapshotDirty = options.onSnapshotDirty;
    this.now = options.now ?? Date.now;
    this.rng = options.rng ?? Math.random;
    this.simInviteAcceptDelayMs = options.simInviteAcceptDelayMs ?? [
      SIM_INVITE_DELAY_MIN_MS,
      SIM_INVITE_DELAY_MAX_MS,
    ];
    this.ttlMs = options.ttlMs ?? INVITE_TTL_MS;
    this.rateLimitMax = options.rateLimitMax ?? INVITE_RATE_LIMIT_MAX;
    this.rateLimitWindowMs = options.rateLimitWindowMs ?? INVITE_RATE_LIMIT_WINDOW_MS;
    this.declineCooldownMs = options.declineCooldownMs ?? INVITE_DECLINE_COOLDOWN_MS;
    this.defaultAcceptRatePct = options.defaultAcceptRatePct ?? DEFAULT_BOT_INVITE_ACCEPT_RATE_PCT;
  }

  private createInviteId(): string {
    return `inv_${randomBytes(8).toString("hex")}`;
  }

  private pruneAndCheckRateLimit(senderId: string, nowMs: number): { allowed: boolean; retryAfterMs: number } {
    const cutoff = nowMs - this.rateLimitWindowMs;
    const existing = this.senderTimestamps.get(senderId) ?? [];
    const active = existing.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      this.senderTimestamps.delete(senderId);
    } else {
      this.senderTimestamps.set(senderId, active);
    }
    if (active.length >= this.rateLimitMax) {
      const oldest = active[0];
      return { allowed: false, retryAfterMs: Math.max(0, oldest + this.rateLimitWindowMs - nowMs) };
    }
    return { allowed: true, retryAfterMs: 0 };
  }

  private recordInviteSent(senderId: string, nowMs: number): void {
    const cutoff = nowMs - this.rateLimitWindowMs;
    const existing = this.senderTimestamps.get(senderId) ?? [];
    const active = existing.filter((ts) => ts > cutoff);
    active.push(nowMs);
    this.senderTimestamps.set(senderId, active);
  }

  private setDeclineCooldown(fromPlayerId: string, targetPlayerId: string, nowMs: number): void {
    this.declineCooldowns.set(cooldownKey(fromPlayerId, targetPlayerId), nowMs + this.declineCooldownMs);
  }

  getCooldownRemainingMs(fromPlayerId: string, targetPlayerId: string): number {
    const key = cooldownKey(fromPlayerId, targetPlayerId);
    const expiresAt = this.declineCooldowns.get(key);
    if (expiresAt === undefined) return 0;
    const remaining = expiresAt - this.now();
    if (remaining <= 0) {
      this.declineCooldowns.delete(key);
      return 0;
    }
    return remaining;
  }

  sendInvite(input: SendInviteInput): SendInviteResult {
    if (this.destroyed) {
      return { ok: false, code: "TARGET_UNAVAILABLE", error: "الدعوة غير متاحة حاليًا." };
    }
    const { fromPlayer, room, targetPlayerId, acceptRatePct } = input;
    if (!fromPlayer?.playerId || !targetPlayerId || fromPlayer.playerId === targetPlayerId) {
      return { ok: false, code: "INVALID_INVITE", error: "بيانات الدعوة غير مكتملة." };
    }
    if (!room || room.mode !== "lobby" || room.status !== "waiting") {
      return { ok: false, code: "ROOM_NOT_FOUND", error: "الغرفة غير متاحة للدعوة." };
    }
    if (room.hostPlayerId !== fromPlayer.playerId) {
      return { ok: false, code: "NOT_HOST", error: "فقط مضيف الغرفة يمكنه دعوة لاعبين." };
    }

    const nowMs = this.now();
    const rateCheck = this.pruneAndCheckRateLimit(fromPlayer.playerId, nowMs);
    if (!rateCheck.allowed) {
      return {
        ok: false,
        code: "RATE_LIMITED",
        error: "تجاوزت الحد المسموح للدعوات، حاول بعد دقيقة.",
        retryAfterMs: rateCheck.retryAfterMs,
      };
    }

    const cooldownMs = this.getCooldownRemainingMs(fromPlayer.playerId, targetPlayerId);
    if (cooldownMs > 0) {
      return {
        ok: false,
        code: "COOLDOWN",
        error: "تم رفض الدعوة مؤخرًا، يرجى الانتظار قبل إعادة المحاولة.",
        retryAfterMs: cooldownMs,
      };
    }

    // 1. Real online human player
    if (this.isHumanOnline(targetPlayerId)) {
      const inviteId = this.createInviteId();
      const expiresAt = nowMs + this.ttlMs;
      this.recordInviteSent(fromPlayer.playerId, nowMs);

      const timer = setTimeout(() => {
        const record = this.pendingInvites.get(inviteId);
        if (!record) return;
        this.pendingInvites.delete(inviteId);
        this.onInviteResponse(record.fromPlayerId, {
          inviteId,
          targetPlayerId: record.targetPlayerId,
          roomId: record.roomId,
          accepted: false,
          reason: "expired",
          message: "انتهت صلاحية الدعوة.",
        });
      }, this.ttlMs);
      timer.unref?.();

      this.pendingInvites.set(inviteId, {
        inviteId,
        roomId: room.roomId,
        fromPlayerId: fromPlayer.playerId,
        fromName: fromPlayer.name,
        targetPlayerId,
        kind: "human",
        createdAt: nowMs,
        expiresAt,
        timer,
      });

      this.onHumanInviteReceived(targetPlayerId, {
        inviteId,
        roomId: room.roomId,
        joinCode: room.joinCode,
        roomTitle: room.title ?? "مجلس طرنيب",
        targetScore: room.settings.targetScore,
        fromPlayerId: fromPlayer.playerId,
        fromName: fromPlayer.name,
        expiresAt,
      });

      return { ok: true, inviteId, expiresAt };
    }

    // 2. Simulated player from available pool (consumed immediately to prevent double-invite)
    const candidate = this.lobbySimulator.consumeAvailableSimulatedPlayer(targetPlayerId);
    if (!candidate) {
      return {
        ok: false,
        code: "TARGET_UNAVAILABLE",
        error: "اللاعب غير متاح حاليًا.",
      };
    }

    const inviteId = this.createInviteId();
    const expiresAt = nowMs + this.ttlMs;
    this.recordInviteSent(fromPlayer.playerId, nowMs);

    const effectiveRate =
      typeof acceptRatePct === "number" && Number.isFinite(acceptRatePct)
        ? Math.min(100, Math.max(0, acceptRatePct))
        : this.defaultAcceptRatePct;

    const [minMs, maxMs] = this.simInviteAcceptDelayMs;
    const safeMin = Math.max(0, minMs);
    const safeMax = Math.max(safeMin, maxMs);
    const delay = safeMin + Math.floor(clampUnit(this.rng()) * (safeMax - safeMin + 1));

    const timer = setTimeout(() => {
      const record = this.pendingInvites.get(inviteId);
      if (!record) return;
      this.pendingInvites.delete(inviteId);

      const willAccept = this.rng() < effectiveRate / 100;
      const resolvedAt = this.now();
      const currentRoom = this.roomManager.getRoom(room.roomId);

      if (!willAccept) {
        this.playerPool.release(candidate.publicId);
        this.setDeclineCooldown(fromPlayer.playerId, targetPlayerId, resolvedAt);
        this.onInviteResponse(fromPlayer.playerId, {
          inviteId,
          targetPlayerId,
          roomId: room.roomId,
          accepted: false,
          name: candidate.name,
          reason: "declined",
          message: pickRandom(SIM_DECLINE_MESSAGES, this.rng),
        });
        this.onSnapshotDirty?.();
        return;
      }

      if (!currentRoom || currentRoom.mode !== "lobby" || currentRoom.status !== "waiting") {
        this.playerPool.release(candidate.publicId);
        this.onInviteResponse(fromPlayer.playerId, {
          inviteId,
          targetPlayerId,
          roomId: room.roomId,
          accepted: false,
          name: candidate.name,
          reason: "unavailable",
        });
        this.onSnapshotDirty?.();
        return;
      }

      const seat = this.roomManager.addBotToSeat(room.roomId, candidate, { invited: true });
      if (seat === null) {
        this.playerPool.release(candidate.publicId);
        this.onInviteResponse(fromPlayer.playerId, {
          inviteId,
          targetPlayerId,
          roomId: room.roomId,
          accepted: false,
          name: candidate.name,
          reason: "full",
          message: "اكتملت مقاعد الغرفة.",
        });
        this.onSnapshotDirty?.();
        return;
      }

      this.onInviteResponse(fromPlayer.playerId, {
        inviteId,
        targetPlayerId,
        roomId: room.roomId,
        accepted: true,
        name: candidate.name,
        seat,
      });
      this.onBotJoinedRoom?.(room.roomId, seat, candidate);
      this.onBotJoinedGreeting?.({
        roomId: room.roomId,
        seat,
        botId: candidate.publicId,
        botName: candidate.name,
        greeting: pickRandom(SIM_ACCEPT_GREETINGS, this.rng),
      });
      this.onSnapshotDirty?.();
    }, delay);
    timer.unref?.();

    this.pendingInvites.set(inviteId, {
      inviteId,
      roomId: room.roomId,
      fromPlayerId: fromPlayer.playerId,
      fromName: fromPlayer.name,
      targetPlayerId,
      kind: "simulated",
      createdAt: nowMs,
      expiresAt,
      consumedCandidate: candidate,
      timer,
    });

    return { ok: true, inviteId, expiresAt };
  }

  respondInvite(input: RespondInviteInput): RespondInviteResult {
    const { inviteId, targetPlayerId, accept, targetName } = input;
    const record = this.pendingInvites.get(inviteId);
    if (!record || record.kind !== "human") {
      return { ok: false, code: "INVITE_NOT_FOUND", error: "الدعوة غير موجودة أو منتهية." };
    }
    if (record.targetPlayerId !== targetPlayerId) {
      return { ok: false, code: "FORBIDDEN", error: "هذه الدعوة غير مخصصة لك." };
    }

    if (record.timer) {
      clearTimeout(record.timer);
      record.timer = null;
    }
    this.pendingInvites.delete(inviteId);

    const nowMs = this.now();
    if (nowMs > record.expiresAt) {
      return { ok: false, code: "INVITE_EXPIRED", error: "انتهت صلاحية الدعوة." };
    }

    if (!accept) {
      this.setDeclineCooldown(record.fromPlayerId, targetPlayerId, nowMs);
      this.onInviteResponse(record.fromPlayerId, {
        inviteId,
        targetPlayerId,
        roomId: record.roomId,
        accepted: false,
        reason: "declined",
        ...(targetName ? { name: targetName } : {}),
        message: "اعتذر اللاعب عن الدعوة.",
      });
      return {
        ok: true,
        invite: {
          inviteId,
          roomId: record.roomId,
          fromPlayerId: record.fromPlayerId,
          targetPlayerId,
          accepted: false,
        },
      };
    }

    const room = this.roomManager.getRoom(record.roomId);
    if (!room || room.mode !== "lobby" || room.status !== "waiting") {
      return { ok: false, code: "ROOM_NOT_FOUND", error: "الغرفة لم تعد متاحة." };
    }

    const canJoin = ([0, 1, 2, 3] as Seat[]).some((seat) => {
      const member = room.seats[seat];
      if (member === null) return true;
      if (member.playerId === targetPlayerId && member.presence !== "reserved") return true;
      return member.presence === "bot" && !member.invitedBot;
    });
    if (!canJoin) {
      return { ok: false, code: "ROOM_FULL", error: "الغرفة مكتملة." };
    }

    this.onInviteResponse(record.fromPlayerId, {
      inviteId,
      targetPlayerId,
      roomId: room.roomId,
      accepted: true,
      ...(targetName ? { name: targetName } : {}),
    });

    return {
      ok: true,
      joinTicket: {
        roomId: room.roomId,
        joinKey: room.roomKey,
      },
      invite: {
        inviteId,
        roomId: room.roomId,
        fromPlayerId: record.fromPlayerId,
        targetPlayerId,
        accepted: true,
      },
    };
  }

  hasPendingInvitesForRoom(roomId: string): boolean {
    for (const record of this.pendingInvites.values()) {
      if (record.roomId === roomId) return true;
    }
    return false;
  }

  destroy(): void {
    this.destroyed = true;
    for (const record of this.pendingInvites.values()) {
      if (record.timer) {
        clearTimeout(record.timer);
        record.timer = null;
      }
      if (record.consumedCandidate) {
        this.playerPool.release(record.consumedCandidate.publicId);
      }
    }
    this.pendingInvites.clear();
    this.senderTimestamps.clear();
    this.declineCooldowns.clear();
  }
}
