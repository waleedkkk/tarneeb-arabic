import { describe, expect, it } from "vitest";

import { RoomManager } from "../server/game/room-manager";

/**
 * BUG-01: مفتاح الغرفة يُتحقق فعليًا (هوية + سر).
 * BUG-18: دورة حياة المقاعد الصريحة (bot/human/reconnectable).
 */
describe("أمن مفتاح الغرفة (RoomManager)", () => {
  it("المفتاح الصحيح يقبل الانضمام", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    const result = rooms.joinRoom(room.joinCode, "player-a", "أحمد", room.roomKey);
    expect(result.success).toBe(true);
    expect(result.seat).toBeDefined();
  });

  it("المفتاح الخاطئ يُرفض", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    const result = rooms.joinRoom(room.joinCode, "player-a", "أحمد", "WRONGKEY123");
    expect(result.success).toBe(false);
  });

  it("المفتاح الفارغ يُرفض", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    expect(rooms.joinRoom(room.joinCode, "player-a", "أحمد", "").success).toBe(false);
  });

  it("معرف صحيح + مفتاح خاطئ يُرفض", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    const byId = rooms.getRoom(room.roomId);
    expect(byId).toBeDefined();
    expect(rooms.joinRoom(room.joinCode, "player-a", "أحمد", "NOPE").success).toBe(false);
  });

  it("معرف خاطئ + مفتاح صحيح يُرفض (غرفة غير موجودة)", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    expect(rooms.joinRoom("000000", "player-a", "أحمد", room.roomKey).success).toBe(false);
  });

  it("المحاولات المرفوضة لا تغيّر حالة الغرفة", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    const before = JSON.stringify(room.seats);
    for (let i = 0; i < 5; i++) {
      rooms.joinRoom(room.joinCode, `attacker-${i}`, "X", "BAD");
      rooms.joinRoom("000000", `attacker-${i}`, "X", room.roomKey);
    }
    expect(JSON.stringify(rooms.getRoom(room.roomId)?.seats)).toBe(before);
  });

  it("المفتاح مستقل عن المعرف والكود وغير قابل للتخمين", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    expect(room.roomKey.length).toBeGreaterThanOrEqual(12);
    expect(room.roomKey).not.toBe(room.roomId);
    expect(room.roomKey).not.toBe(room.joinCode);
  });
});

describe("دورة حياة المقاعد الصريحة", () => {
  it("الغرفة الجديدة: مضيف بشري + 3 بوتات", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    expect(room.seats[0]?.presence).toBe("human");
    expect([1, 2, 3].map((s) => room.seats[s as 0 | 1 | 2 | 3]?.presence)).toEqual(["bot", "bot", "bot"]);
  });

  it("انقطاع البشري يجعل مقعده قابلًا لإعادة الاتصال لا بوتًا ولا متاحًا", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    const joined = rooms.joinRoom(room.joinCode, "player-a", "أحمد", room.roomKey);
    expect(joined.success).toBe(true);
    const seat = joined.seat!;
    expect(rooms.markSeatDisconnected(room.roomId, "player-a")).toBe(seat);
    expect(rooms.getRoom(room.roomId)?.seats[seat]?.presence).toBe("reconnectable");
    expect(rooms.getRoom(room.roomId)?.seats[seat]?.playerId).toBe("player-a");
    // لاعب جديد لا يستولي على المقعد المحجوز
    const intruder = rooms.joinRoom(room.joinCode, "player-b", "دخيل", room.roomKey);
    expect(intruder.success).toBe(true);
    expect(intruder.seat).not.toBe(seat);
  });

  it("إعادة الاتصال الصالحة تستعيد نفس المقعد والهوية", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    const joined = rooms.joinRoom(room.joinCode, "player-a", "أحمد", room.roomKey);
    const seat = joined.seat!;
    rooms.markSeatDisconnected(room.roomId, "player-a");
    expect(rooms.reconnectSeat(room.roomId, "player-a")).toBe(seat);
    expect(rooms.getRoom(room.roomId)?.seats[seat]?.presence).toBe("human");
    expect(rooms.getRoom(room.roomId)?.seats[seat]?.playerId).toBe("player-a");
  });

  it("انتهاء المهلة يعيد المقعد لبوت (عبر leaveRoom) فيصبح متاحًا", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");
    rooms.joinRoom(room.joinCode, "host-sock", "المضيف", room.roomKey);
    const joined = rooms.joinRoom(room.joinCode, "player-a", "أحمد", room.roomKey);
    const seat = joined.seat!;
    expect(seat).not.toBe(0);
    rooms.markSeatDisconnected(room.roomId, "player-a");
    expect(rooms.leaveRoom(room.roomId, "player-a")).toBe(true);
    expect(rooms.getRoom(room.roomId)?.seats[seat]?.presence).toBe("bot");
    const newcomer = rooms.joinRoom(room.joinCode, "player-c", "جديد", room.roomKey);
    expect(newcomer.success).toBe(true);
    expect(newcomer.seat).toBe(seat);
  });
});
