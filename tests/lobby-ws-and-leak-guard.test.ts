import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { WebSocket } from "ws";

import {
  OnlineRoomMemberSchema,
  PROTOCOL_VERSION,
  ServerMessageSchema,
  sanitizeOnlineMatchState,
  sanitizeOnlineRoomMembers,
} from "../lib/tarneeb/network-protocol";
import { createHomeState, createNetworkRound } from "../lib/tarneeb/engine";
import { DEFAULT_GAME_ADMIN_CONFIG, type GameAdminConfig } from "../shared/game-admin-config";
import { RoomManager } from "../server/game/room-manager";
import { MatchManager } from "../server/game/match-manager";
import { WsTransport } from "../server/game/ws-transport";
import { SimulatedPlayerPool } from "../server/game/simulated-player-pool";
import { LobbySimulator } from "../server/game/lobby-simulator";
import { ServerMatchRunner } from "../server/game/server-match-runner";
import { LOBBY_WS_PATH, LobbyWsServer, registerLobbyHttpRoutes } from "../server/game/lobby-ws";
import { mintGuestToken } from "../server/game/guest-token";
import type { Seat } from "../lib/tarneeb/types";

const FORBIDDEN_LEAK_TOKENS = ["isVirtual", "personaId", "bot-", "lobbySimulation"] as const;

function assertNoBotLeak(payload: unknown, label: string): void {
  const raw = JSON.stringify(payload);
  for (const token of FORBIDDEN_LEAK_TOKENS) {
    expect(raw, `${label} leaked "${token}"`).not.toContain(token);
  }
}

interface Harness {
  baseUrl: string;
  port: number;
  server: Server;
  roomManager: RoomManager;
  matchManager: MatchManager;
  wsTransport: WsTransport;
  matchRunner: ServerMatchRunner;
  playerPool: SimulatedPlayerPool;
  lobbySimulator: LobbySimulator;
  lobbyWs: LobbyWsServer;
  setConfig: (patch: Partial<GameAdminConfig>) => void;
  close: () => Promise<void>;
}

const activeHarnesses: Harness[] = [];

afterEach(async () => {
  for (const h of activeHarnesses.splice(0)) {
    await h.close();
  }
});

async function createLobbyHarness(initialConfig?: Partial<GameAdminConfig>): Promise<Harness> {
  let config: GameAdminConfig = {
    ...DEFAULT_GAME_ADMIN_CONFIG,
    features: {
      ...DEFAULT_GAME_ADMIN_CONFIG.features,
      livingLobbyEnabled: true,
      ...(initialConfig?.features ?? {}),
    },
    lobbySimulation: {
      ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
      simulationEnabled: true,
      allowGuestLobby: true,
      simulatedInGameRoomsMin: 2,
      simulatedInGameRoomsMax: 2,
      simulatedOpenRoomsMin: 2,
      simulatedOpenRoomsMax: 2,
      simulatedAvailablePlayersMin: 3,
      simulatedAvailablePlayersMax: 3,
      ...(initialConfig?.lobbySimulation ?? {}),
    },
    limits: {
      ...DEFAULT_GAME_ADMIN_CONFIG.limits,
      ...(initialConfig?.limits ?? {}),
    },
  };

  const app = express();
  app.use(express.json());
  const server = createServer(app);
  const roomManager = new RoomManager();
  const matchManager = new MatchManager();
  const playerPool = new SimulatedPlayerPool();
  const matchRunner = new ServerMatchRunner({ rng: () => 0.5 });

  let lobbyWsRef: LobbyWsServer | null = null;
  const wsTransport = new WsTransport(server, roomManager, matchManager, "/ws", {
    windowMs: 60_000,
    matchRunner,
    guestSecret: "test-guest-secret-12345",
    onRoomUpdated: () => lobbyWsRef?.broadcastSnapshot(),
    onBotReleased: (ids) => ids.forEach((id) => playerPool.release(id)),
  });

  const lobbySimulator = new LobbySimulator({
    roomManager,
    playerPool,
    config: config.lobbySimulation,
    onAutoStart: (room) => wsTransport.startLobbyMatch(room.roomId),
  });
  lobbySimulator.tick(Date.now());

  const lobbyWs = new LobbyWsServer(server, {
    roomManager,
    lobbySimulator,
    playerPool,
    path: LOBBY_WS_PATH,
    guestSecret: "test-guest-secret-12345",
  });
  lobbyWsRef = lobbyWs;

  registerLobbyHttpRoutes(app, {
    roomManager,
    lobbySimulator,
    playerPool,
    lobbyWs,
    getAdminConfig: async () => config,
    countRealActiveRooms: () => roomManager.roomCount,
    authenticateUser: async () => null,
    guestSecret: "test-guest-secret-12345",
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const harness: Harness = {
    baseUrl: `http://127.0.0.1:${port}`,
    port,
    server,
    roomManager,
    matchManager,
    wsTransport,
    matchRunner,
    playerPool,
    lobbySimulator,
    lobbyWs,
    setConfig: (patch) => {
      config = {
        ...config,
        ...patch,
        features: { ...config.features, ...(patch.features ?? {}) },
        lobbySimulation: { ...config.lobbySimulation, ...(patch.lobbySimulation ?? {}) },
        limits: { ...config.limits, ...(patch.limits ?? {}) },
      };
    },
    close: async () => {
      for (const sock of trackedClients.splice(0)) {
        try {
          sock.terminate();
        } catch {
          // ignore
        }
      }
      lobbySimulator.stop();
      lobbyWs.destroy();
      wsTransport.destroy();
      matchRunner.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
  activeHarnesses.push(harness);
  return harness;
}

const trackedClients: WebSocket[] = [];

function connectWs(url: string): Promise<{ ws: WebSocket; log: Array<Record<string, unknown>> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    trackedClients.push(ws);
    const log: Array<Record<string, unknown>> = [];
    const timer = setTimeout(() => reject(new Error("ws timeout")), 3000);
    ws.on("message", (data) => {
      log.push(JSON.parse(data.toString()));
    });
    ws.on("open", () => {
      clearTimeout(timer);
      resolve({ ws, log });
    });
    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function waitForMsg(
  log: Array<Record<string, unknown>>,
  predicate: (m: Record<string, unknown>) => boolean,
  timeoutMs = 3000,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = log.find(predicate);
    if (found) return found;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error(`timeout waiting for ws message; got: ${JSON.stringify(log.map((m) => m.type))}`);
}

describe("Zero Bot-Leak sanitization helpers", () => {
  it("sanitizeOnlineMatchState and sanitizeOnlineRoomMembers strip bot metadata and preserve neutral profile fields", () => {
    const rooms = new RoomManager();
    const bot = {
      publicId: "p_11223344",
      name: "سارة",
      avatarKey: "avatar-female-classic",
      gender: "female" as const,
      level: 19,
      title: "صاحبة المجلس",
      personaId: "layaan" as const,
    };
    const room = rooms.createLobbyRoom({
      hostPlayerId: "g_aabbccddeeff",
      hostName: "وليد",
      hostProfile: {
        avatarKey: "avatar-male-royal",
        gender: "male",
        level: 25,
        title: "شيخ الطرنيب",
      },
      title: "مجلس الهدوء",
      visibility: "public",
      targetScore: 31,
      prefillBots: [bot],
    });

    const sanitizedMembers = sanitizeOnlineRoomMembers(room);
    expect(sanitizedMembers).toHaveLength(4);
    for (const m of sanitizedMembers) {
      expect(OnlineRoomMemberSchema.safeParse(m).success).toBe(true);
    }
    expect(sanitizedMembers[0]).toMatchObject({
      seat: 0,
      name: "وليد",
      seatState: "occupied",
      connected: true,
      avatarKey: "avatar-male-royal",
      gender: "male",
      level: 25,
      title: "شيخ الطرنيب",
    });
    expect(sanitizedMembers[1]).toMatchObject({
      seat: 1,
      name: "سارة",
      seatState: "occupied",
      connected: true,
      avatarKey: "avatar-female-classic",
      gender: "female",
      level: 19,
      title: "صاحبة المجلس",
    });
    expect(sanitizedMembers[2]).toMatchObject({ seat: 2, seatState: "open", connected: false });
    assertNoBotLeak(sanitizedMembers, "sanitizeOnlineRoomMembers");

    const rawState = createNetworkRound(
      createHomeState({ targetScore: 31, matchId: "m-1" }),
      {
        0: { name: "وليد", isHuman: true },
        1: { name: "سارة", isHuman: false, personaId: "layaan" },
        2: { name: "bot-2", isHuman: false, personaId: "hassan" },
        3: { name: "bot-3", isHuman: false, personaId: "jihad" },
      },
      true,
    );
    const sanitizedState = sanitizeOnlineMatchState(rawState, room.seats);
    expect(sanitizedState.matchMode).toBe("onlineRoom");
    for (const player of sanitizedState.players) {
      expect(player.isHuman).toBe(true);
      expect("personaId" in player).toBe(false);
    }
    expect(sanitizedState.players[1]).toMatchObject({
      name: "سارة",
      avatarKey: "avatar-female-classic",
      gender: "female",
      level: 19,
      title: "صاحبة المجلس",
    });
    assertNoBotLeak(sanitizedState, "sanitizeOnlineMatchState");
  });
});

describe("Lobby HTTP endpoints & Zero Bot-Leak Guard", () => {
  it("GET /api/lobby/resolve/:code protects private rooms with BUG-01 requiresKey", async () => {
    const h = await createLobbyHarness();
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "g_001122334455",
      hostName: "وليد",
      title: "مجلس خاص",
      visibility: "private",
      targetScore: 41,
    });

    const missingKeyRes = await fetch(`${h.baseUrl}/api/lobby/resolve/${room.joinCode}`);
    expect(missingKeyRes.status).toBe(200);
    const missingBody = await missingKeyRes.json();
    expect(missingBody.requiresKey).toBe(true);
    expect(missingBody.roomKey).toBeUndefined();
    expect(missingBody.seats).toBeUndefined();

    const wrongKeyRes = await fetch(`${h.baseUrl}/api/lobby/resolve/${room.joinCode}?k=WRONGKEY`);
    const wrongBody = await wrongKeyRes.json();
    expect(wrongBody.requiresKey).toBe(true);
    expect(wrongBody.roomKey).toBeUndefined();

    const validKeyRes = await fetch(`${h.baseUrl}/api/lobby/resolve/${room.joinCode}?k=${room.roomKey}`);
    const validBody = await validKeyRes.json();
    expect(validBody.requiresKey).toBe(false);
    expect(validBody.roomId).toBe(room.roomId);
    expect(validBody.roomKey).toBe(room.roomKey);
    assertNoBotLeak(validBody, "resolve private room");
  });

  it("POST /api/lobby/rooms enforces allowGuestLobby (403 when false, 200/201 when true)", async () => {
    const h = await createLobbyHarness({
      lobbySimulation: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        allowGuestLobby: false,
      },
    });
    const { token } = mintGuestToken({ name: "ضيف" }, "test-guest-secret-12345");

    const denied = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ title: "مجلس ضيف", visibility: "public", targetScore: 31 }),
    });
    expect(denied.status).toBe(403);

    h.setConfig({
      lobbySimulation: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        allowGuestLobby: true,
      },
    });

    const allowed = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ title: "مجلس ضيف", visibility: "public", targetScore: 31 }),
    });
    expect(allowed.ok).toBe(true);
    const created = await allowed.json();
    expect(created.roomId).toBeTruthy();
    expect(created.roomKey).toBeTruthy();
    assertNoBotLeak(created, "POST /api/lobby/rooms");
  });

  it("end-to-end JSON payload sweep over /api/lobby/snapshot, online_room_state, and game_state leaks zero bot fields", async () => {
    const h = await createLobbyHarness();
    const { token } = mintGuestToken({ name: "وليد" }, "test-guest-secret-12345");

    // 1. Snapshot HTTP sweep
    const snapRes = await fetch(`${h.baseUrl}/api/lobby/snapshot`);
    expect(snapRes.status).toBe(200);
    const snapBody = await snapRes.json();
    expect(snapBody.rooms.length).toBeGreaterThanOrEqual(4);
    assertNoBotLeak(snapBody, "GET /api/lobby/snapshot");

    // 2. Create a public lobby room with prefilled simulated bots
    const createRes = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ title: "مجلس النظافة", visibility: "public", targetScore: 31 }),
    });
    const created = await createRes.json();
    const bot = h.playerPool.acquire()!;
    h.roomManager.addBotToSeat(created.roomId, bot, { invited: false });

    // 3. Connect to /ws/lobby and sweep lobby_snapshot
    const lobbyClient = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    lobbyClient.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: token }));
    const wsSnap = await waitForMsg(lobbyClient.log, (m) => m.type === "lobby_snapshot");
    assertNoBotLeak(wsSnap, "WS lobby_snapshot");
    lobbyClient.ws.close();

    // 4. Connect to /ws, verify online_room_state (Ruling #1) and game_state
    const gameClient = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    gameClient.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: created.joinCode,
      key: created.roomKey,
      name: "وليد",
      guestToken: token,
    }));
    const roomStateMsg = await waitForMsg(gameClient.log, (m) => m.type === "online_room_state");
    expect(ServerMessageSchema.safeParse(roomStateMsg).success).toBe(true);
    assertNoBotLeak(roomStateMsg, "WS online_room_state");

    gameClient.ws.send(JSON.stringify({ type: "intent", requestId: "start-1", intent: { type: "ready" } }));
    const gameStateMsg = await waitForMsg(gameClient.log, (m) => m.type === "game_state");
    expect(ServerMessageSchema.safeParse(gameStateMsg).success).toBe(true);
    const state = gameStateMsg.state as { matchMode: string; players: Array<{ isHuman: boolean; seat: Seat }> };
    expect(state.matchMode).toBe("onlineRoom");
    expect(state.players.every((p) => p.isHuman === true)).toBe(true);
    assertNoBotLeak(gameStateMsg, "WS game_state");

    gameClient.ws.close();
  });
});
