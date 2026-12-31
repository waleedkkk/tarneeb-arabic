import { randomInt } from "node:crypto";
import type { AiPersonaId, Seat, TarneebRuleset } from "../../lib/tarneeb/types";
import { generateShortCode } from "./short-code";
import type { ActiveRoomSummary } from "./active-rooms";
import type { SimulatedIdentity } from "./simulated-player-pool";

export interface RoomSeatMember {
  playerId: string;
  name: string;
  isConnected: boolean;
  isVirtual: boolean;
  personaId?: AiPersonaId;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
  invitedBot?: boolean;
  /**
   * حالة المقعد الصريحة (المصدر الوحيد لدورة حياة المقعد):
   * - "bot": مقعد افتراضي يملؤه الذكاء الاصطناعي.
   * - "human": لاعب بشري متصل.
   * - "reconnectable": بشري انقطع وما زالت مهلة إعادة الاتصال مفتوحة —
   *   لا يجوز منحه لبشري آخر قبل انتهائها وعودته لبوت.
   * - "reserved": مقعد فارغ مقفل لصديق (في وضع الردهة فقط).
   * تُحفَظ الحقول القديمة (isVirtual/isConnected) متزامنة للتوافق.
   */
  presence: "bot" | "human" | "reconnectable" | "reserved";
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
  mode?: "legacy" | "lobby";
  visibility?: "public" | "private";
  title?: string;
  isSimulated?: boolean;
  autoFillNextAt?: number | null;
  autoStartAt?: number | null;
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
    return Array.from(this.rooms.values()).map((room) => {
      const seatList = ([0, 1, 2, 3] as Seat[]).map((seat) => room.seats[seat]);
      const humanCount = seatList.filter(
        (member) => member !== null && !member.isVirtual && member.isConnected,
      ).length;
      const botCount = seatList.filter(
        (member) => member !== null && (member.isVirtual || member.presence === "bot"),
      ).length;
      return {
        id: room.roomId,
        kind: "ws" as const,
        // البشر المتصلون فقط — البوتات تملأ المقاعد لكنها ليست لاعبين مراقَبين.
        playerCount: humanCount,
        phase: room.status,
        createdAt: room.createdAt,
        lastActivityAt: room.updatedAt,
        shortCodeHint: room.joinCode,
        isSimulated: Boolean(room.isSimulated),
        humanCount,
        botCount,
        ...(room.visibility ? { visibility: room.visibility } : {}),
        ...(room.title ? { title: room.title } : {}),
      };
    });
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

  createLobbyRoom(input: {
    hostPlayerId: string;
    hostName: string;
    hostProfile?: {
      avatarKey?: string;
      gender?: "male" | "female";
      level?: number;
      title?: string;
    };
    title?: string;
    visibility: "public" | "private";
    targetScore: 31 | 41 | 61;
    roomId?: string;
    prefillBots?: SimulatedIdentity[];
    turnTimerSeconds?: number;
  }): GameRoom {
    const now = Date.now();
    const roomId =
      input.roomId && !this.rooms.has(input.roomId)
        ? input.roomId
        : `room-${now}-${generateShortCode(4)}`;
    let joinCode = generateShortCode(6);
    while (this.roomsByCode.has(joinCode)) {
      joinCode = generateShortCode(6);
    }

    const hostSeat: RoomSeatMember = {
      playerId: input.hostPlayerId,
      name: input.hostName,
      isConnected: true,
      isVirtual: false,
      presence: "human",
      ...(input.hostProfile?.avatarKey ? { avatarKey: input.hostProfile.avatarKey } : {}),
      ...(input.hostProfile?.gender ? { gender: input.hostProfile.gender } : {}),
      ...(typeof input.hostProfile?.level === "number" ? { level: input.hostProfile.level } : {}),
      ...(input.hostProfile?.title ? { title: input.hostProfile.title } : {}),
    };

    const seats: Record<Seat, RoomSeatMember | null> = {
      0: hostSeat,
      1: null,
      2: null,
      3: null,
    };

    const bots = input.prefillBots ?? [];
    for (let i = 0; i < bots.length && i < 3; i += 1) {
      const bot = bots[i];
      const seat = (i + 1) as Seat;
      seats[seat] = {
        playerId: bot.publicId,
        name: bot.name,
        isConnected: true,
        isVirtual: true,
        presence: "bot",
        personaId: bot.personaId,
        avatarKey: bot.avatarKey,
        gender: bot.gender,
        level: bot.level,
        title: bot.title,
        invitedBot: false,
      };
    }

    const room: GameRoom = {
      roomId,
      joinCode,
      roomKey: generateRoomKey(),
      hostPlayerId: input.hostPlayerId,
      status: "waiting",
      mode: "lobby",
      visibility: input.visibility,
      title: input.title?.trim() || "مجلس طرنيب",
      isSimulated: false,
      autoFillNextAt: null,
      autoStartAt: null,
      settings: {
        targetScore: input.targetScore,
        ruleset: `tarneeb${input.targetScore}` as TarneebRuleset,
        turnTimerSeconds: input.turnTimerSeconds ?? 30,
      },
      seats,
      createdAt: now,
      updatedAt: now,
    };

    this.rooms.set(roomId, room);
    this.roomsByCode.set(joinCode, roomId);
    return room;
  }

  getLobbyRooms(): GameRoom[] {
    return Array.from(this.rooms.values()).filter((room) => room.mode === "lobby");
  }

  setSeatReserved(
    roomId: string,
    requesterPlayerId: string,
    seat: Seat,
    reserved: boolean,
  ): { success: boolean; error?: string } {
    const room = this.rooms.get(roomId);
    if (!room || room.mode !== "lobby") {
      return { success: false, error: "الغرفة غير موجودة." };
    }
    if (room.status !== "waiting") {
      return { success: false, error: "لا يمكن تعديل حجز المقاعد بعد بدء المباراة." };
    }
    if (room.hostPlayerId !== requesterPlayerId) {
      return { success: false, error: "فقط مضيف الغرفة يمكنه حجز المقاعد أو فتحها." };
    }

    const current = room.seats[seat];
    if (reserved) {
      if (current?.presence === "reserved") {
        return { success: true };
      }
      if (current !== null) {
        return { success: false, error: "المقعد مشغول حاليًا." };
      }
      room.seats[seat] = {
        playerId: `reserved-${seat}`,
        name: "",
        isConnected: false,
        isVirtual: false,
        presence: "reserved",
      };
      room.autoStartAt = null;
      room.updatedAt = Date.now();
      return { success: true };
    }

    if (current === null) {
      return { success: true };
    }
    if (current.presence !== "reserved") {
      return { success: false, error: "المقعد غير محجوز." };
    }
    room.seats[seat] = null;
    room.updatedAt = Date.now();
    return { success: true };
  }

  swapLobbySeats(
    roomId: string,
    requesterPlayerId: string,
    fromSeat: Seat,
    toSeat: Seat,
  ): { success: boolean; error?: string } {
    const room = this.rooms.get(roomId);
    if (!room || room.mode !== "lobby") {
      return { success: false, error: "الغرفة غير موجودة." };
    }
    if (room.status !== "waiting") {
      return { success: false, error: "لا يمكن تبديل المقاعد بعد بدء المباراة." };
    }
    if (fromSeat === toSeat) {
      return { success: true };
    }

    const requesterSeat = ([0, 1, 2, 3] as Seat[]).find((s) => {
      const member = room.seats[s];
      return member !== null && !member.isVirtual && member.playerId === requesterPlayerId;
    });
    if (requesterSeat === undefined) {
      return { success: false, error: "أنت لست ضمن الغرفة." };
    }

    const isHost = room.hostPlayerId === requesterPlayerId;
    if (!isHost) {
      if (fromSeat !== requesterSeat || room.seats[toSeat] !== null) {
        return { success: false, error: "يمكنك الانتقال فقط إلى مقعد مفتوح." };
      }
    }

    const fromMember = room.seats[fromSeat];
    const toMember = room.seats[toSeat];
    room.seats[fromSeat] = toMember;
    room.seats[toSeat] = fromMember;
    if (room.seats[fromSeat]?.presence === "reserved") {
      room.seats[fromSeat] = { ...room.seats[fromSeat]!, playerId: `reserved-${fromSeat}` };
    }
    if (room.seats[toSeat]?.presence === "reserved") {
      room.seats[toSeat] = { ...room.seats[toSeat]!, playerId: `reserved-${toSeat}` };
    }
    room.autoStartAt = null;
    room.updatedAt = Date.now();
    return { success: true };
  }

  kickLobbySeat(
    roomId: string,
    requesterPlayerId: string,
    targetSeat: Seat,
  ): { success: boolean; error?: string; kickedPlayerId?: string; releasedBotIds: string[] } {
    const room = this.rooms.get(roomId);
    if (!room || room.mode !== "lobby") {
      return { success: false, error: "الغرفة غير موجودة.", releasedBotIds: [] };
    }
    if (room.status !== "waiting") {
      return { success: false, error: "لا يمكن إخراج اللاعبين بعد بدء المباراة.", releasedBotIds: [] };
    }
    if (room.hostPlayerId !== requesterPlayerId) {
      return { success: false, error: "فقط مضيف الغرفة يمكنه إخراج اللاعبين.", releasedBotIds: [] };
    }

    const target = room.seats[targetSeat];
    if (!target || target.presence === "reserved") {
      return { success: false, error: "المقعد فارغ أو محجوز.", releasedBotIds: [] };
    }
    if (target.playerId === room.hostPlayerId) {
      return { success: false, error: "لا يمكنك إخراج نفسك.", releasedBotIds: [] };
    }

    room.seats[targetSeat] = null;
    room.autoStartAt = null;
    room.updatedAt = Date.now();

    if (target.isVirtual || target.presence === "bot") {
      return { success: true, releasedBotIds: [target.playerId] };
    }
    return { success: true, kickedPlayerId: target.playerId, releasedBotIds: [] };
  }

  addBotToSeat(
    roomId: string,
    bot: SimulatedIdentity,
    opts?: { seat?: Seat; invited?: boolean },
  ): Seat | null {
    const room = this.rooms.get(roomId);
    if (!room || room.mode !== "lobby" || room.status !== "waiting") {
      return null;
    }

    // Prevent duplicate bot identity inside the same room
    for (const s of [0, 1, 2, 3] as Seat[]) {
      if (room.seats[s]?.playerId === bot.publicId) {
        return null;
      }
    }

    let targetSeat: Seat | null = null;
    if (opts?.seat !== undefined) {
      // Strictly null (open) — never claim reserved, human, reconnectable, or bot seat
      targetSeat = room.seats[opts.seat] === null ? opts.seat : null;
    } else {
      targetSeat = ([1, 2, 3, 0] as Seat[]).find((s) => room.seats[s] === null) ?? null;
    }

    if (targetSeat === null) {
      return null;
    }

    room.seats[targetSeat] = {
      playerId: bot.publicId,
      name: bot.name,
      isConnected: true,
      isVirtual: true,
      presence: "bot",
      personaId: bot.personaId,
      avatarKey: bot.avatarKey,
      gender: bot.gender,
      level: bot.level,
      title: bot.title,
      invitedBot: opts?.invited ?? false,
    };
    room.updatedAt = Date.now();
    return targetSeat;
  }

  joinLobbyRoom(
    room: GameRoom,
    player: {
      playerId: string;
      name: string;
      avatarKey?: string;
      gender?: "male" | "female";
      level?: number;
      title?: string;
    },
    opts?: { key?: string; bypassKeyForPublic?: boolean },
  ): { success: boolean; seat?: Seat; displacedBotId?: string; error?: string } {
    if (room.mode !== "lobby") {
      return { success: false, error: "الغرفة ليست في وضع الردهة." };
    }

    // Private rooms ALWAYS require a valid roomKey even if bypassKeyForPublic is passed.
    if (room.visibility === "private" || opts?.bypassKeyForPublic === false) {
      if (!this.verifyRoomKey(room, opts?.key ?? "")) {
        return { success: false, error: "مفتاح الغرفة غير صالح." };
      }
    } else if (typeof opts?.key === "string" && !opts.bypassKeyForPublic) {
      if (!this.verifyRoomKey(room, opts.key)) {
        return { success: false, error: "مفتاح الغرفة غير صالح." };
      }
    }

    if (room.status !== "waiting") {
      return { success: false, error: "المباراة بدأت بالفعل في هذه الغرفة." };
    }

    // Rejoin if already seated
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      const member = room.seats[seat];
      if (member && !member.isVirtual && member.playerId === player.playerId && member.presence !== "reserved") {
        member.isConnected = true;
        member.name = player.name;
        if (player.avatarKey !== undefined) member.avatarKey = player.avatarKey;
        if (player.gender !== undefined) member.gender = player.gender;
        if (player.level !== undefined) member.level = player.level;
        if (player.title !== undefined) member.title = player.title;
        if (member.presence === "reconnectable") {
          member.presence = "human";
        }
        room.updatedAt = Date.now();
        return { success: true, seat };
      }
    }

    const buildHumanMember = (): RoomSeatMember => ({
      playerId: player.playerId,
      name: player.name,
      isConnected: true,
      isVirtual: false,
      presence: "human",
      ...(player.avatarKey ? { avatarKey: player.avatarKey } : {}),
      ...(player.gender ? { gender: player.gender } : {}),
      ...(typeof player.level === "number" ? { level: player.level } : {}),
      ...(player.title ? { title: player.title } : {}),
    });

    // Prefer first open (null) seat — never take a reserved seat
    const openSeat = ([0, 1, 2, 3] as Seat[]).find((s) => room.seats[s] === null);
    if (openSeat !== undefined) {
      room.seats[openSeat] = buildHumanMember();
      room.updatedAt = Date.now();
      return { success: true, seat: openSeat };
    }

    // Waiting room is full: humans always win against non-invited bots
    const displaceSeat = ([3, 2, 1, 0] as Seat[]).find((s) => {
      const member = room.seats[s];
      return member !== null && member.presence === "bot" && !member.invitedBot;
    });
    if (displaceSeat !== undefined) {
      const displacedBotId = room.seats[displaceSeat]!.playerId;
      room.seats[displaceSeat] = buildHumanMember();
      room.autoStartAt = null;
      room.updatedAt = Date.now();
      return { success: true, seat: displaceSeat, displacedBotId };
    }

    return { success: false, error: "الغرفة مكتملة." };
  }

  migrateHostIfNeeded(roomId: string): string | null {
    const room = this.rooms.get(roomId);
    if (!room || room.mode !== "lobby") return null;

    const currentHostStillConnected = ([0, 1, 2, 3] as Seat[]).some((s) => {
      const member = room.seats[s];
      return (
        member !== null &&
        !member.isVirtual &&
        member.presence === "human" &&
        member.isConnected &&
        member.playerId === room.hostPlayerId
      );
    });
    if (currentHostStillConnected) {
      return room.hostPlayerId;
    }

    const nextHostSeat = ([0, 1, 2, 3] as Seat[]).find((s) => {
      const member = room.seats[s];
      return member !== null && !member.isVirtual && member.presence === "human" && member.isConnected;
    });
    if (nextHostSeat === undefined) {
      return null;
    }

    const nextHostId = room.seats[nextHostSeat]!.playerId;
    room.hostPlayerId = nextHostId;
    room.updatedAt = Date.now();
    return nextHostId;
  }

  leaveLobbyRoom(
    roomId: string,
    playerId: string,
  ): { removed: boolean; roomClosed: boolean; newHostId?: string; releasedBotIds: string[] } {
    const room = this.rooms.get(roomId);
    if (!room || room.mode !== "lobby") {
      return { removed: false, roomClosed: false, releasedBotIds: [] };
    }

    const releasedBotIds: string[] = [];
    let removed = false;

    for (const seat of [0, 1, 2, 3] as Seat[]) {
      const member = room.seats[seat];
      if (member && member.playerId === playerId && member.presence !== "reserved") {
        if (member.isVirtual || member.presence === "bot") {
          releasedBotIds.push(member.playerId);
        }
        room.seats[seat] = null;
        removed = true;
        break;
      }
    }

    if (!removed) {
      return { removed: false, roomClosed: false, releasedBotIds: [] };
    }

    const remainingConnectedHumans = ([0, 1, 2, 3] as Seat[]).filter((s) => {
      const member = room.seats[s];
      return member !== null && !member.isVirtual && member.presence === "human" && member.isConnected;
    }).length;

    if (remainingConnectedHumans === 0) {
      for (const seat of [0, 1, 2, 3] as Seat[]) {
        const member = room.seats[seat];
        if (member && (member.isVirtual || member.presence === "bot")) {
          releasedBotIds.push(member.playerId);
        }
      }
      this.closeRoom(roomId);
      return { removed: true, roomClosed: true, releasedBotIds };
    }

    const previousHost = room.hostPlayerId;
    const migratedHost = this.migrateHostIfNeeded(roomId);
    room.autoStartAt = null;
    room.updatedAt = Date.now();
    return {
      removed: true,
      roomClosed: false,
      ...(migratedHost && migratedHost !== previousHost ? { newHostId: migratedHost } : {}),
      releasedBotIds,
    };
  }

  canStart(roomId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    const humanCount = ([0, 1, 2, 3] as Seat[]).filter(
      (s) => room.seats[s] && !room.seats[s]?.isVirtual && room.seats[s]?.isConnected,
    ).length;
    return room.mode === "lobby" ? humanCount >= 1 : humanCount >= 2;
  }

  closeRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.roomsByCode.delete(room.joinCode);
    this.rooms.delete(roomId);
  }
}
