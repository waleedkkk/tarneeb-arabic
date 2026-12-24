import { randomInt } from "node:crypto";
import type { AiPersonaId, Seat, TarneebRuleset } from "../../lib/tarneeb/types";
import { generateShortCode } from "./short-code";
import type { ActiveRoomSummary } from "./active-rooms";

export interface RoomSeatMember {
  playerId: string;
  name: string;
  isConnected: boolean;
  isVirtual: boolean;
  personaId?: AiPersonaId;
  /**
   * حالة المقعد الصريحة (المصدر الوحيد لدورة حياة المقعد):
   * - "bot": مقعد افتراضي يملؤه الذكاء الاصطناعي.
   * - "human": لاعب بشري متصل.
   * - "reconnectable": بشري انقطع وما زالت مهلة إعادة الاتصال مفتوحة —
   *   لا يجوز منحه لبشري آخر قبل انتهائها وعودته لبوت.
   * تُحفَظ الحقول القديمة (isVirtual/isConnected) متزامنة للتوافق.
   */
  presence: "bot" | "human" | "reconnectable";
}

export interface RoomSettings {
  targetScore: 31 | 41 | 61;
  ruleset: TarneebRuleset;
  turnTimerSeconds: number;
}

export type RoomStatus = "waiting" | "in_game" | "finished";

export interface GameRoom {
  roomId: string;
  joinCode: string;
  /**
   * سر الانضمام: مستقل تمامًا عن roomId (الهوية) وjoinCode (الاكتشاف).
   * يُسلَّم عبر QR فقط ولا يُقبل الانضمام بدونه. يُولَّد بمولد آمن تشفيريًا.
   */
  roomKey: string;
  hostPlayerId: string;
  status: RoomStatus;
  settings: RoomSettings;
  seats: Record<Seat, RoomSeatMember | null>;
  createdAt: number;
  updatedAt: number;
}

/** سر انضمام غير قابل للتخمين (CSPRNG). كود الاكتشاف القصير يبقى للعرض فقط. */
function generateRoomKey(length = 16): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let key = "";
  for (let i = 0; i < length; i++) {
    key += chars.charAt(randomInt(chars.length));
  }
  return key;
}

/** مقارنة ثابتة الزمن للمفاتيح لمنع تسرب الطول/المحتوى بالتوقيت. */
function keysEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export class RoomManager {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly roomsByCode = new Map<string, string>(); // code -> roomId
  /**
   * خطّاف إغلاق المقابس (يسجّله WsTransport في بانيه): يُستدعى قبل حذف
   * الغرفة عند الإغلاق الإداري، فيغلق مقابس الغرفة برسالة عربية.
   * بلا خطّاف (اختبارات/استخدام مستقل) يقتصر الإغلاق على حذف السجل.
   */
  private socketCloser: ((roomId: string, message: string) => void) | null = null;

  setSocketCloser(closer: ((roomId: string, message: string) => void) | null): void {
    this.socketCloser = closer;
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  /**
   * سرد الغرف النشطة للوحة الإدارة (الدفعة 3): بلا أسرار — لا roomKey
   * ولا reconnectToken ولا IP؛ shortCodeHint هو رمز الاكتشاف العام فقط.
   */
  listActiveRooms(): ActiveRoomSummary[] {
    return Array.from(this.rooms.values()).map((room) => ({
      id: room.roomId,
      kind: "ws" as const,
      // البشر المتصلون فقط — البوتات تملأ المقاعد لكنها ليست لاعبين مراقَبين.
      playerCount: ([0, 1, 2, 3] as Seat[]).filter(
        (seat) => room.seats[seat] && !room.seats[seat]?.isVirtual && room.seats[seat]?.isConnected,
      ).length,
      phase: room.status,
      createdAt: room.createdAt,
      lastActivityAt: room.updatedAt,
      shortCodeHint: room.joinCode,
    }));
  }

  /**
   * إغلاق إداري آمن: يغلق مقابس الغرفة أولاً (عبر الخطّاف المسجّل) ثم
   * يحذفها. يعيد false إن لم تكن الغرفة موجودة.
   */
  forceCloseRoom(roomId: string, message: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    this.socketCloser?.(roomId, message);
    this.closeRoom(roomId);
    return true;
  }

  createRoom(
    hostPlayerId: string,
    hostName: string,
    settings?: Partial<RoomSettings>,
  ): GameRoom {
    const roomId = `room-${Date.now()}-${generateShortCode(4)}`;
    let joinCode = generateShortCode(6);
    while (this.roomsByCode.has(joinCode)) {
      joinCode = generateShortCode(6);
    }

    const room: GameRoom = {
      roomId,
      joinCode,
      roomKey: generateRoomKey(),
      // Seat 0 is reserved for the creator, who has not arrived yet: pending,
      // disconnected, and never counted as present. The first hello to claim
      // an unconnected host seat adopts host identity (see joinRoom).
      hostPlayerId,
      status: "waiting",
      settings: {
        targetScore: settings?.targetScore ?? 31,
        ruleset: settings?.ruleset ?? (`tarneeb${settings?.targetScore ?? 31}` as TarneebRuleset),
        turnTimerSeconds: settings?.turnTimerSeconds ?? 0,
      },
      seats: {
        0: { playerId: hostPlayerId, name: hostName, isConnected: false, isVirtual: false, presence: "human" },
        1: { playerId: "bot-1", name: "فارس", isConnected: true, isVirtual: true, presence: "bot", personaId: "faris" },
        2: { playerId: "bot-2", name: "ليان", isConnected: true, isVirtual: true, presence: "bot", personaId: "layaan" },
        3: { playerId: "bot-3", name: "سمر", isConnected: true, isVirtual: true, presence: "bot", personaId: "samar" },
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.rooms.set(roomId, room);
    this.roomsByCode.set(joinCode, roomId);
    return room;
  }

  getRoom(roomId: string): GameRoom | undefined {
    return this.rooms.get(roomId);
  }

  getRoomByCode(code: string): GameRoom | undefined {
    const roomId = this.roomsByCode.get(code.trim().toUpperCase());
    return roomId ? this.rooms.get(roomId) : undefined;
  }

  /**
   * يتحقق من سر الانضمام قبل أي انضمام. الهوية (roomId/joinCode) والسر
   * (roomKey) منفصلان: معرفة الغرفة وحدها لا تكفي أبدًا.
   */
  verifyRoomKey(room: GameRoom, key: string): boolean {
    if (typeof key !== "string" || key.length === 0) return false;
    return keysEqual(key, room.roomKey);
  }

  joinRoom(
    joinCode: string,
    playerId: string,
    name: string,
    key: string,
  ): { success: boolean; room?: GameRoom; seat?: Seat; error?: string } {
    const room = this.getRoomByCode(joinCode);
    if (!room) {
      return { success: false, error: "رمز الغرفة غير صحيح." };
    }

    if (!this.verifyRoomKey(room, key)) {
      return { success: false, error: "مفتاح الغرفة غير صالح." };
    }

    if (room.status !== "waiting") {
      return { success: false, error: "المباراة بدأت بالفعل في هذه الغرفة." };
    }

    // Check if player is already seated (rejoin with same identity)
    for (let s = 0; s < 4; s++) {
      const seat = s as Seat;
      if (room.seats[seat]?.playerId === playerId) {
        room.seats[seat]!.isConnected = true;
        room.seats[seat]!.name = name;
        if (room.seats[seat]!.presence === "reconnectable") {
          room.seats[seat]!.presence = "human";
        }
        room.updatedAt = Date.now();
        return { success: true, room, seat };
      }
    }

    // Seat 0 belongs to the room creator, who arrives via hello with a fresh
    // minted identity: the first joiner claims it (and host identity with it)
    // when it is still pending. Without this, no socket could ever satisfy
    // the host check and no match could start.
    const hostSeat = room.seats[0];
    if (hostSeat && !hostSeat.isVirtual && !hostSeat.isConnected && hostSeat.presence === "human") {
      hostSeat.playerId = playerId;
      hostSeat.name = name;
      hostSeat.isConnected = true;
      room.hostPlayerId = playerId;
      room.updatedAt = Date.now();
      return { success: true, room, seat: 0 };
    }

    // Find first virtual seat to replace with human (reconnectable seats are
    // reserved for their owners until they fall back to bots — never given away).
    const openSeat = ([1, 2, 3] as Seat[]).find((s) => room.seats[s]?.presence === "bot");
    if (openSeat === undefined) {
      return { success: false, error: "الغرفة مكتملة." };
    }

    room.seats[openSeat] = {
      playerId,
      name,
      isConnected: true,
      isVirtual: false,
      presence: "human",
    };
    room.updatedAt = Date.now();
    return { success: true, room, seat: openSeat };
  }

  /**
   * يعلّم مقعد لاعب بشري بأنه منقطع مع إبقاء هويته للمطالبة بها عبر
   * reconnectToken. لا يحوّله لبوت ولا يمنحه لأحد.
   */
  markSeatDisconnected(roomId: string, playerId: string): Seat | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    for (let s = 0; s < 4; s++) {
      const seat = s as Seat;
      const member = room.seats[seat];
      if (member && !member.isVirtual && member.playerId === playerId) {
        member.isConnected = false;
        member.presence = "reconnectable";
        room.updatedAt = Date.now();
        return seat;
      }
    }
    return null;
  }

  /**
   * يعيد مقعدًا منقطعًا لصاحبه عند إعادة اتصال صالحة (نفس الهوية فقط).
   */
  reconnectSeat(roomId: string, playerId: string): Seat | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    for (let s = 0; s < 4; s++) {
      const seat = s as Seat;
      const member = room.seats[seat];
      if (member && member.playerId === playerId && member.presence === "reconnectable") {
        member.isConnected = true;
        member.presence = "human";
        room.updatedAt = Date.now();
        return seat;
      }
    }
    return null;
  }

  leaveRoom(roomId: string, playerId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;

    for (let s = 0; s < 4; s++) {
      const seat = s as Seat;
      if (room.seats[seat]?.playerId === playerId) {
        if (seat === 0) {
          // Host left: close room
          this.closeRoom(roomId);
          return true;
        } else {
          // Client left: revert seat to virtual bot
          room.seats[seat] = {
            playerId: `bot-${seat}`,
            name: seat === 1 ? "فارس" : seat === 2 ? "ليان" : "سمر",
            isConnected: true,
            isVirtual: true,
            presence: "bot",
            personaId: seat === 1 ? "faris" : seat === 2 ? "layaan" : "samar",
          };
          room.updatedAt = Date.now();
          return true;
        }
      }
    }
    return false;
  }

  canStart(roomId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    const humanCount = ([0, 1, 2, 3] as Seat[]).filter(
      (s) => room.seats[s] && !room.seats[s]?.isVirtual && room.seats[s]?.isConnected,
    ).length;
    return humanCount >= 2;
  }

  closeRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.roomsByCode.delete(room.joinCode);
    this.rooms.delete(roomId);
  }
}
