import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_GAME_ADMIN_CONFIG } from "../shared/game-admin-config";
import { RoomManager } from "../server/game/room-manager";
import { SimulatedPlayerPool } from "../server/game/simulated-player-pool";
import { LobbySimulator } from "../server/game/lobby-simulator";

function makeDeterministicRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("RoomManager legacy compatibility & lobby mode", () => {
  it("preserves legacy createRoom(), canStart(), and leaveRoom() invariants when mode !== lobby", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("host-1", "المضيف");

    expect(room.mode).toBeUndefined();
    expect(room.seats[1]?.playerId).toBe("bot-1");
    expect(room.seats[2]?.playerId).toBe("bot-2");
    expect(room.seats[3]?.playerId).toBe("bot-3");
    expect(rooms.canStart(room.roomId)).toBe(false);

    // First join claims pending host seat 0 (still only 1 human)
    const hostJoin = rooms.joinRoom(room.joinCode, "host-sock", "المضيف", room.roomKey);
    expect(hostJoin.success).toBe(true);
    expect(hostJoin.seat).toBe(0);
    expect(rooms.canStart(room.roomId)).toBe(false);

    // Second human allows legacy room to start
    const p2Join = rooms.joinRoom(room.joinCode, "player-2", "أحمد", room.roomKey);
    expect(p2Join.success).toBe(true);
    expect(rooms.canStart(room.roomId)).toBe(true);

    // Seat 0 leaving closes the legacy room
    expect(rooms.leaveRoom(room.roomId, "host-sock")).toBe(true);
    expect(rooms.getRoom(room.roomId)).toBeUndefined();
  });

  it("createLobbyRoom(public) leaves seats 1..3 open, allows canStart with 1 human, and blocks bots on reserved seats", () => {
    const rooms = new RoomManager();
    const pool = new SimulatedPlayerPool({ rng: makeDeterministicRng(7) });
    const room = rooms.createLobbyRoom({
      hostPlayerId: "human-host",
      hostName: "سامر",
      hostProfile: { avatarKey: "avatar-male-classic", gender: "male", level: 12, title: "صاحب طاولة" },
      title: "مجلس التجربة",
      visibility: "public",
      targetScore: 31,
    });

    expect(room.mode).toBe("lobby");
    expect(room.visibility).toBe("public");
    expect(room.seats[0]?.presence).toBe("human");
    expect(room.seats[0]?.isConnected).toBe(true);
    expect(room.seats[1]).toBeNull();
    expect(room.seats[2]).toBeNull();
    expect(room.seats[3]).toBeNull();
    expect(rooms.canStart(room.roomId)).toBe(true);

    // Host reserves seat 1 for a friend
    expect(rooms.setSeatReserved(room.roomId, "human-host", 1, true)).toEqual({ success: true });
    expect(room.seats[1]?.presence).toBe("reserved");

    // Non-host cannot reserve/unreserve seats
    expect(rooms.setSeatReserved(room.roomId, "intruder", 2, true).success).toBe(false);

    // Bots must never claim a reserved seat
    const bot1 = pool.acquire()!;
    expect(rooms.addBotToSeat(room.roomId, bot1, { seat: 1 })).toBeNull();
    expect(room.seats[1]?.presence).toBe("reserved");

    // Auto-fill without explicit seat skips reserved seat 1
    const claimedSeat = rooms.addBotToSeat(room.roomId, bot1);
    expect(claimedSeat).not.toBeNull();
    expect(claimedSeat).not.toBe(1);
    expect(claimedSeat).not.toBe(0);
    expect(room.seats[1]?.presence).toBe("reserved");

    // Unreserving reopens seat 1
    expect(rooms.setSeatReserved(room.roomId, "human-host", 1, false)).toEqual({ success: true });
    expect(room.seats[1]).toBeNull();
  });

  it("human joining a 4/4 waiting public room displaces a non-invited bot while sparing invited bots and humans", () => {
    const rooms = new RoomManager();
    const pool = new SimulatedPlayerPool({ rng: makeDeterministicRng(99) });
    const room = rooms.createLobbyRoom({
      hostPlayerId: "human-1",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 41,
    });

    // Seat 1: second human
    expect(
      rooms.joinLobbyRoom(room, { playerId: "human-2", name: "خالد" }, { bypassKeyForPublic: true }).success,
    ).toBe(true);

    // Seat 2: invited bot (must NOT be displaced)
    const invitedBot = pool.acquire()!;
    const invitedSeat = rooms.addBotToSeat(room.roomId, invitedBot, { seat: 2, invited: true });
    expect(invitedSeat).toBe(2);

    // Seat 3: non-invited auto-filled bot (MUST yield to joining human)
    const autoBot = pool.acquire()!;
    const autoSeat = rooms.addBotToSeat(room.roomId, autoBot, { seat: 3, invited: false });
    expect(autoSeat).toBe(3);

    // Human 3 joins full 4/4 waiting room
    const joinRes = rooms.joinLobbyRoom(
      room,
      { playerId: "human-3", name: "نور", gender: "female", level: 15 },
      { bypassKeyForPublic: true },
    );
    expect(joinRes.success).toBe(true);
    expect(joinRes.seat).toBe(3);
    expect(joinRes.displacedBotId).toBe(autoBot.publicId);

    // Humans and invited bot remain untouched
    expect(room.seats[0]?.playerId).toBe("human-1");
    expect(room.seats[1]?.playerId).toBe("human-2");
    expect(room.seats[2]?.playerId).toBe(invitedBot.publicId);
    expect(room.seats[3]?.playerId).toBe("human-3");

    // Now room has 3 humans + 1 invited bot: 4th human must NOT displace invited bot
    const rejected = rooms.joinLobbyRoom(
      room,
      { playerId: "human-4", name: "طارق" },
      { bypassKeyForPublic: true },
    );
    expect(rejected.success).toBe(false);
    expect(room.seats[2]?.playerId).toBe(invitedBot.publicId);
  });

  it("private lobby rooms require roomKey to join even if bypassKeyForPublic is passed", () => {
    const rooms = new RoomManager();
    const room = rooms.createLobbyRoom({
      hostPlayerId: "human-host",
      hostName: "يزن",
      visibility: "private",
      targetScore: 31,
    });

    const badJoin = rooms.joinLobbyRoom(
      room,
      { playerId: "human-2", name: "عمر" },
      { bypassKeyForPublic: true, key: "WRONG" },
    );
    expect(badJoin.success).toBe(false);

    const okJoin = rooms.joinLobbyRoom(
      room,
      { playerId: "human-2", name: "عمر" },
      { key: room.roomKey },
    );
    expect(okJoin.success).toBe(true);
  });

  it("host leaving a lobby room with another connected human migrates hostPlayerId instead of closing the room", () => {
    const rooms = new RoomManager();
    const pool = new SimulatedPlayerPool({ rng: makeDeterministicRng(13) });
    const room = rooms.createLobbyRoom({
      hostPlayerId: "host-a",
      hostName: "كريم",
      visibility: "public",
      targetScore: 31,
    });

    const bot = pool.acquire()!;
    rooms.addBotToSeat(room.roomId, bot, { seat: 1 });
    rooms.joinLobbyRoom(room, { playerId: "human-b", name: "طارق" }, { bypassKeyForPublic: true });

    const firstLeave = rooms.leaveLobbyRoom(room.roomId, "host-a");
    expect(firstLeave.removed).toBe(true);
    expect(firstLeave.roomClosed).toBe(false);
    expect(firstLeave.newHostId).toBe("human-b");
    expect(rooms.getRoom(room.roomId)?.hostPlayerId).toBe("human-b");
    expect(firstLeave.releasedBotIds).toEqual([]);

    // Last human leaving closes the room and reports bots to release
    const lastLeave = rooms.leaveLobbyRoom(room.roomId, "human-b");
    expect(lastLeave.removed).toBe(true);
    expect(lastLeave.roomClosed).toBe(true);
    expect(lastLeave.releasedBotIds).toContain(bot.publicId);
    expect(rooms.getRoom(room.roomId)).toBeUndefined();
  });
});

describe("LobbySimulator", () => {
  const activeSimulators: LobbySimulator[] = [];

  afterEach(() => {
    while (activeSimulators.length > 0) {
      activeSimulators.pop()!.stop();
    }
    vi.useRealTimers();
  });

  function createSim(seed = 123, overrides?: Partial<typeof DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation>) {
    const roomManager = new RoomManager();
    const playerPool = new SimulatedPlayerPool({ rng: makeDeterministicRng(seed) });
    const autoStarted: string[] = [];
    const sim = new LobbySimulator({
      roomManager,
      playerPool,
      rng: makeDeterministicRng(seed + 1),
      config: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        ...overrides,
      },
      onAutoStart: (room) => autoStarted.push(room.roomId),
    });
    activeSimulators.push(sim);
    return { sim, roomManager, playerPool, autoStarted };
  }

  it("maintains 4-7 in_game (4/4) rooms and 2-4 open (1/4-3/4) rooms with zero bot-leak", () => {
    const { sim } = createSim(101);
    const t0 = 1_700_000_000_000;
    sim.tick(t0);

    const rooms = sim.getPublicRooms();
    const inGame = rooms.filter((r) => r.status === "in_game");
    const open = rooms.filter((r) => r.status === "open");

    expect(inGame.length).toBeGreaterThanOrEqual(4);
    expect(inGame.length).toBeLessThanOrEqual(7);
    expect(inGame.every((r) => r.occupiedCount === 4 && !r.joinable)).toBe(true);

    expect(open.length).toBeGreaterThanOrEqual(2);
    expect(open.length).toBeLessThanOrEqual(4);
    expect(open.every((r) => r.occupiedCount >= 1 && r.occupiedCount <= 3 && r.joinable)).toBe(true);

    // Zero bot-leak invariant
    const json = JSON.stringify(rooms);
    expect(json).not.toContain("isVirtual");
    expect(json).not.toContain("personaId");
    expect(json).not.toContain("bot-");
    expect(json).not.toContain('"presence"');
  });

  it("progresses simulated in_game room scores/rounds arithmetically over 25-45s", () => {
    const { sim } = createSim(202);
    const t0 = 1_700_000_000_000;
    sim.tick(t0);

    const before = sim
      .getPublicRooms()
      .filter((r) => r.status === "in_game")
      .map((r) => ({ id: r.roomId, round: r.round, scores: [...r.scores] }));

    // Advance 50s so every room guaranteed to have progressed at least once
    sim.tick(t0 + 50_000);

    const after = sim.getPublicRooms().filter((r) => r.status === "in_game");
    let changedCount = 0;
    for (const prev of before) {
      const next = after.find((r) => r.roomId === prev.id);
      if (!next) {
        // Room reached targetScore and rotated to a fresh room
        changedCount += 1;
        continue;
      }
      if (next.round > prev.round || next.scores[0] !== prev.scores[0] || next.scores[1] !== prev.scores[1]) {
        changedCount += 1;
      }
    }
    expect(changedCount).toBeGreaterThan(0);
  });

  it("uses customRoomNames when spawning simulated rooms", () => {
    const customRoomNames = ["مجلس السلطان", "ديوان النخبة الملكي", "قعدة أهل الطرنيب"];
    const { sim } = createSim(303, { customRoomNames });
    sim.tick(1_700_000_000_000);

    const titles = sim.getPublicRooms().map((r) => r.title);
    for (const name of customRoomNames) {
      expect(titles).toContain(name);
    }
  });

  it("upgrades an open simulated room into a real GameRoom preserving roomId and identities", () => {
    const { sim, roomManager, playerPool } = createSim(404);
    const t0 = 1_700_000_000_000;
    sim.tick(t0);

    const openSim = sim.getPublicRooms().find((r) => r.status === "open")!;
    expect(openSim).toBeDefined();
    const initialOccupied = openSim.occupiedCount;
    const activeBefore = playerPool.activeCount;

    const upgraded = sim.upgradeSimulatedRoomForHuman(openSim.roomId, {
      playerId: "real-human-1",
      name: "وليد",
      gender: "male",
      level: 20,
    });
    expect(upgraded).not.toBeNull();
    expect(upgraded!.room.roomId).toBe(openSim.roomId);
    expect(upgraded!.room.mode).toBe("lobby");
    expect(upgraded!.room.visibility).toBe("public");
    expect(upgraded!.seat).toBe(0);
    expect(upgraded!.room.seats[0]?.playerId).toBe("real-human-1");
    expect(upgraded!.room.hostPlayerId).toBe("real-human-1");

    // Pool ownership transferred (not prematurely released)
    expect(playerPool.activeCount).toBe(activeBefore);
    // Stored inside RoomManager
    expect(roomManager.getRoom(openSim.roomId)).toBe(upgraded!.room);
    // No longer listed as admin simulated room
    expect(sim.listAdminSimulatedRooms().some((r) => r.id === openSim.roomId)).toBe(false);

    // Occupied count in real room equals previous simulated occupancy + 1 human
    const realOccupied = ([0, 1, 2, 3] as const).filter((s) => upgraded!.room.seats[s] !== null).length;
    expect(realOccupied).toBe(initialOccupied + 1);
  });

  it("runs deterministic autoFillGraceSeconds (8s), autoFillStaggerSeconds (5s), and 3s auto-start countdown", () => {
    const { sim, roomManager, autoStarted } = createSim(505, {
      simulatedInGameRoomsMin: 0,
      simulatedInGameRoomsMax: 0,
      simulatedOpenRoomsMin: 0,
      simulatedOpenRoomsMax: 0,
      autoFillGraceSeconds: 8,
      autoFillStaggerSeconds: 5,
    });

    const t0 = 1_700_000_000_000;
    const room = roomManager.createLobbyRoom({
      hostPlayerId: "human-1",
      hostName: "المضيف",
      visibility: "public",
      targetScore: 31,
    });

    // t0: grace period scheduled for t0 + 8s
    sim.tick(t0);
    expect(room.seats[1]).toBeNull();
    expect(room.autoFillNextAt).toBe(t0 + 8_000);

    // t0 + 7.999s: still empty
    sim.tick(t0 + 7_999);
    expect([1, 2, 3].every((s) => room.seats[s as 1 | 2 | 3] === null)).toBe(true);

    // t0 + 8s: first bot fills, next scheduled at t0 + 13s
    sim.tick(t0 + 8_000);
    const filledAfterGrace = [1, 2, 3].filter((s) => room.seats[s as 1 | 2 | 3] !== null).length;
    expect(filledAfterGrace).toBe(1);
    expect(room.autoFillNextAt).toBe(t0 + 13_000);

    // t0 + 13s: second bot fills
    sim.tick(t0 + 13_000);
    expect([1, 2, 3].filter((s) => room.seats[s as 1 | 2 | 3] !== null).length).toBe(2);

    // t0 + 18s: third bot fills -> 4/4, starts 3s auto-start countdown
    sim.tick(t0 + 18_000);
    expect([1, 2, 3].filter((s) => room.seats[s as 1 | 2 | 3] !== null).length).toBe(3);
    expect(room.status).toBe("waiting");
    expect(room.autoStartAt).toBe(t0 + 21_000);
    expect(autoStarted).toEqual([]);

    // t0 + 20.999s: not yet started
    sim.tick(t0 + 20_999);
    expect(room.status).toBe("waiting");

    // t0 + 21s: auto-starts!
    sim.tick(t0 + 21_000);
    expect(room.status).toBe("in_game");
    expect(autoStarted).toEqual([room.roomId]);
  });

  it("clears all simulated rooms immediately when simulationEnabled is set to false while keeping human rooms intact", () => {
    const { sim, roomManager } = createSim(606);
    const humanRoom = roomManager.createLobbyRoom({
      hostPlayerId: "human-1",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 41,
    });

    sim.tick(1_700_000_000_000);
    expect(sim.listAdminSimulatedRooms().length).toBeGreaterThan(0);

    let updated = 0;
    const unsub = sim.onUpdate(() => {
      updated += 1;
    });

    sim.applyConfig({
      ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
      simulationEnabled: false,
    });

    expect(updated).toBeGreaterThan(0);
    expect(sim.listAdminSimulatedRooms()).toEqual([]);
    expect(sim.getAvailableSimulatedPlayers()).toEqual([]);
    // Only the real human room remains in public rooms
    const remaining = sim.getPublicRooms();
    expect(remaining.map((r) => r.roomId)).toEqual([humanRoom.roomId]);
    expect(roomManager.getRoom(humanRoom.roomId)).toBeDefined();

    unsub();
  });

  it("clears its interval timer cleanly on stop()", () => {
    vi.useFakeTimers();
    const { sim } = createSim(707);
    sim.start();
    expect(vi.getTimerCount()).toBe(1);
    sim.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("assigns unique avatars per room and realistic Tarneeb round/score progression on spawn", () => {
    for (const seed of [11, 29, 73, 149, 251]) {
      const { sim } = createSim(seed);
      sim.tick(1_700_000_000_000);
      const rooms = sim.getPublicRooms();
      expect(rooms.length).toBeGreaterThan(0);

      for (const room of rooms) {
        const avatarKeys = room.seats
          .filter((seat) => seat.seatState === "occupied" && typeof seat.avatarKey === "string")
          .map((seat) => seat.avatarKey!);
        expect(new Set(avatarKeys).size, `${room.roomId} avatars`).toBe(avatarKeys.length);

        if (room.status === "in_game") {
          expect(room.round).toBeGreaterThanOrEqual(1);
          expect(Math.max(room.scores[0], room.scores[1])).toBeLessThan(room.targetScore);
          const completedHands = room.round - 1;
          if (completedHands === 0) {
            expect(room.scores).toEqual([0, 0]);
          } else {
            // Maximum achievable points in Tarneeb per hand is 13; never impossible round 1 -> 40-32
            expect(room.scores[0]).toBeLessThanOrEqual(completedHands * 13);
            expect(room.scores[1]).toBeLessThanOrEqual(completedHands * 13);
            expect(room.scores[0] + room.scores[1]).toBeLessThanOrEqual(completedHands * 13);
          }
        }
      }
    }
  });

  it("notifies onRoomStateChanged on auto-fill/autoStartAt and pauses auto-fill while invites are pending", () => {
    const roomManager = new RoomManager();
    const playerPool = new SimulatedPlayerPool({ rng: makeDeterministicRng(909) });
    const stateNotifications: string[] = [];
    let pendingInvite = true;

    const sim = new LobbySimulator({
      roomManager,
      playerPool,
      rng: makeDeterministicRng(910),
      config: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        simulatedInGameRoomsMin: 0,
        simulatedInGameRoomsMax: 0,
        simulatedOpenRoomsMin: 0,
        simulatedOpenRoomsMax: 0,
        autoFillGraceSeconds: 8,
        autoFillStaggerSeconds: 5,
      },
      onRoomStateChanged: (roomId) => stateNotifications.push(roomId),
      hasPendingInvites: () => pendingInvite,
    });
    activeSimulators.push(sim);

    const t0 = 1_700_000_000_000;
    const room = roomManager.createLobbyRoom({
      hostPlayerId: "human-1",
      hostName: "المضيف",
      hostProfile: { avatarKey: "avatar-majlis-male-courtyard", gender: "male", level: 10 },
      visibility: "public",
      targetScore: 31,
    });

    // While invite is pending, auto-fill does not steal seats even after grace + stagger
    sim.tick(t0);
    sim.tick(t0 + 20_000);
    expect([1, 2, 3].every((s) => room.seats[s as 1 | 2 | 3] === null)).toBe(true);
    expect(stateNotifications).toEqual([]);

    // Once invite resolves, auto-fill resumes and pushes online_room_state with unique avatars
    pendingInvite = false;
    sim.tick(t0 + 25_000);
    expect(stateNotifications).toContain(room.roomId);
    const seatedAvatars = ([0, 1, 2, 3] as const)
      .map((s) => room.seats[s]?.avatarKey)
      .filter((k): k is string => Boolean(k));
    expect(new Set(seatedAvatars).size).toBe(seatedAvatars.length);
  });
});
