import type { AiPersonaId, Seat, TarneebRuleset } from "../../lib/tarneeb/types";

export interface RoomSeatMember {
  playerId: string;
  name: string;
  isConnected: boolean;
  isVirtual: boolean;
  personaId?: AiPersonaId;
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
  hostPlayerId: string;
  status: RoomStatus;
  settings: RoomSettings;
  seats: Record<Seat, RoomSeatMember | null>;
  createdAt: number;
  updatedAt: number;
}

function generateShortCode(length = 6): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export class RoomManager {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly roomsByCode = new Map<string, string>(); // code -> roomId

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
      hostPlayerId,
      status: "waiting",
      settings: {
        targetScore: settings?.targetScore ?? 31,
        ruleset: settings?.ruleset ?? (`tarneeb${settings?.targetScore ?? 31}` as TarneebRuleset),
        turnTimerSeconds: settings?.turnTimerSeconds ?? 0,
      },
      seats: {
        0: { playerId: hostPlayerId, name: hostName, isConnected: true, isVirtual: false },
        1: { playerId: "bot-1", name: "فارس", isConnected: true, isVirtual: true, personaId: "faris" },
        2: { playerId: "bot-2", name: "ليان", isConnected: true, isVirtual: true, personaId: "layaan" },
        3: { playerId: "bot-3", name: "سمر", isConnected: true, isVirtual: true, personaId: "samar" },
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

  joinRoom(
    joinCode: string,
    playerId: string,
    name: string,
  ): { success: boolean; room?: GameRoom; seat?: Seat; error?: string } {
    const room = this.getRoomByCode(joinCode);
    if (!room) {
      return { success: false, error: "رمز الغرفة غير صحيح." };
    }

    if (room.status !== "waiting") {
      return { success: false, error: "المباراة بدأت بالفعل في هذه الغرفة." };
    }

    // Check if player is already seated
    for (let s = 0; s < 4; s++) {
      const seat = s as Seat;
      if (room.seats[seat]?.playerId === playerId) {
        room.seats[seat]!.isConnected = true;
        room.seats[seat]!.name = name;
        room.updatedAt = Date.now();
        return { success: true, room, seat };
      }
    }

    // Find first virtual seat to replace with human
    const openSeat = ([1, 2, 3] as Seat[]).find((s) => room.seats[s]?.isVirtual);
    if (openSeat === undefined) {
      return { success: false, error: "الغرفة مكتملة." };
    }

    room.seats[openSeat] = {
      playerId,
      name,
      isConnected: true,
      isVirtual: false,
    };
    room.updatedAt = Date.now();
    return { success: true, room, seat: openSeat };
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
