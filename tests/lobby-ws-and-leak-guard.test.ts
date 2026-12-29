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

async function createLobbyHarness(
  initialConfig?: Partial<GameAdminConfig>,
  opts?: {
    simInviteAcceptDelayMs?: readonly [number, number];
    getBotInviteAcceptRatePct?: () => number | Promise<number>;
    authenticateHeader?: (authHeader: string | undefined) => { id: string; name: string } | null;
  },
): Promise<Harness> {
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
  const matchRunner = new ServerMatchRunner({
    rng: () => 0.5,
    onSessionReplaced: (roomId, newSession) => {
      matchManager.replaceSession(roomId, newSession);
    },
  });

  const authenticateUpgrade = async (req: { headers: { authorization?: string } }) =>
    opts?.authenticateHeader ? opts.authenticateHeader(req.headers.authorization) : null;

  let lobbyWsRef: LobbyWsServer | null = null;
  let wsTransportRef: WsTransport | null = null;
  const wsTransport = new WsTransport(server, roomManager, matchManager, "/ws", {
    windowMs: 60_000,
    matchRunner,
    guestSecret: "test-guest-secret-12345",
    authenticateUpgrade,
    getLobbyGates: () => ({
      livingLobbyEnabled: config.features.livingLobbyEnabled,
      allowGuestLobby: config.lobbySimulation.allowGuestLobby,
    }),
    onRoomUpdated: () => lobbyWsRef?.broadcastSnapshot(),
    onBotReleased: (ids) => ids.forEach((id) => playerPool.release(id)),
    acquireBotForSeat: (room) => {
      const usedAvatars = new Set<string>();
      for (const seat of [0, 1, 2, 3] as const) {
        const av = room.seats[seat]?.avatarKey;
        if (av) usedAvatars.add(av);
      }
      return playerPool.acquire({ excludeAvatarKeys: usedAvatars });
    },
  });
  wsTransportRef = wsTransport;

  const lobbySimulator = new LobbySimulator({
    roomManager,
    playerPool,
    config: config.lobbySimulation,
    onAutoStart: (room) => wsTransport.startLobbyMatch(room.roomId),
    onRoomStateChanged: (roomId) => wsTransport.notifyRoomState(roomId),
    hasPendingInvites: (roomId) => lobbyWsRef?.hasPendingInvites(roomId) ?? false,
  });
  lobbySimulator.tick(Date.now());

  const lobbyWs = new LobbyWsServer(server, {
    roomManager,
    lobbySimulator,
    playerPool,
    path: LOBBY_WS_PATH,
    guestSecret: "test-guest-secret-12345",
    simInviteAcceptDelayMs: opts?.simInviteAcceptDelayMs ?? [20, 40],
    getBotInviteAcceptRatePct: opts?.getBotInviteAcceptRatePct,
    getLobbyGates: () => ({
      livingLobbyEnabled: config.features.livingLobbyEnabled,
      allowGuestLobby: config.lobbySimulation.allowGuestLobby,
    }),
    authenticateUpgrade,
    onRoomStateChanged: (roomId) => wsTransportRef?.notifyRoomState(roomId),
  });
  lobbyWsRef = lobbyWs;

  registerLobbyHttpRoutes(app, {
    roomManager,
    lobbySimulator,
    playerPool,
    lobbyWs,
    getAdminConfig: async () => config,
    countRealActiveRooms: () => roomManager.roomCount,
    authenticateUser: async (req) =>
      opts?.authenticateHeader ? opts.authenticateHeader(req.headers.authorization) : null,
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

function connectWs(
  url: string,
  headers?: Record<string, string>,
): Promise<{ ws: WebSocket; log: Array<Record<string, unknown>> }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, headers ? { headers } : undefined);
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

  it("blocks lobby_hello playerId spoofing and enforces host check on invite_player for both real and simulated targets", async () => {
    const h = await createLobbyHarness();
    const { token: hostToken, identity: hostId } = mintGuestToken({ name: "المضيف" }, "test-guest-secret-12345");
    const { token: targetToken, identity: targetId } = mintGuestToken({ name: "الهدف" }, "test-guest-secret-12345");
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: hostId.playerId,
      hostName: hostId.name,
      visibility: "public",
      targetScore: 31,
    });

    const realTarget = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    realTarget.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: targetToken }));
    await waitForMsg(realTarget.log, (m) => m.type === "lobby_snapshot");

    // Attacker sends unauthenticated lobby_hello claiming host's playerId
    const attacker = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    attacker.ws.send(JSON.stringify({
      type: "lobby_hello",
      playerId: hostId.playerId,
      name: "محتال",
    }));
    await waitForMsg(attacker.log, (m) => m.type === "lobby_snapshot");

    // Cannot invite real player
    attacker.ws.send(JSON.stringify({
      type: "invite_player",
      roomId: room.roomId,
      targetPlayerId: targetId.playerId,
    }));
    const realErr = await waitForMsg(attacker.log, (m) => m.type === "error" && m.code === "NOT_HOST");
    expect(realErr.code).toBe("NOT_HOST");
    expect(realTarget.log.some((m) => m.type === "invite_received")).toBe(false);

    // Cannot invite simulated player
    const simPlayer = h.lobbySimulator.getAvailableSimulatedPlayers()[0];
    attacker.ws.send(JSON.stringify({
      type: "invite_player",
      roomId: room.roomId,
      targetPlayerId: simPlayer.publicId,
    }));
    await new Promise((r) => setTimeout(r, 80));
    expect(attacker.log.filter((m) => m.type === "error" && m.code === "NOT_HOST").length).toBeGreaterThanOrEqual(2);

    // Real host CAN invite real target
    const hostClient = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    hostClient.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: hostToken }));
    await waitForMsg(hostClient.log, (m) => m.type === "lobby_snapshot");
    hostClient.ws.send(JSON.stringify({
      type: "invite_player",
      roomId: room.roomId,
      targetPlayerId: targetId.playerId,
    }));
    const received = await waitForMsg(realTarget.log, (m) => m.type === "invite_received");
    expect(received.roomId).toBe(room.roomId);
  });

  it("lets authenticated user (u_<id>) reclaim seat 0 as host over /ws while blocking spoofed unauthenticated socket", async () => {
    const h = await createLobbyHarness(undefined, {
      authenticateHeader: (authHeader) =>
        authHeader === "Bearer valid-user-42" ? { id: "u_42", name: "سامي" } : null,
    });

    const createRes = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-42" },
      body: JSON.stringify({ title: "مجلس سامي", visibility: "private", targetScore: 31 }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();

    // Unauthenticated spoofed socket cannot claim seat 0 or start match
    const intruder = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    intruder.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: created.joinCode,
      key: created.roomKey,
      name: "دخيل",
    }));
    const intruderWelcome = await waitForMsg(intruder.log, (m) => m.type === "welcome");
    expect(intruderWelcome.seat).not.toBe(0);
    expect(intruderWelcome.playerId).not.toBe("u_42");
    intruder.ws.send(JSON.stringify({ type: "intent", requestId: "spoof-start", intent: { type: "ready" } }));
    const spoofErr = await waitForMsg(intruder.log, (m) => m.type === "error" && m.requestId === "spoof-start");
    expect(spoofErr.code).toBe("NOT_HOST");

    // Authenticated user reclaims seat 0 and starts match
    const owner = await connectWs(`ws://127.0.0.1:${h.port}/ws`, {
      Authorization: "Bearer valid-user-42",
    });
    owner.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: created.joinCode,
      key: created.roomKey,
      name: "سامي",
    }));
    const ownerWelcome = await waitForMsg(owner.log, (m) => m.type === "welcome");
    expect(ownerWelcome.seat).toBe(0);
    expect(ownerWelcome.playerId).toBe("u_42");

    owner.ws.send(JSON.stringify({ type: "intent", requestId: "owner-start", intent: { type: "ready" } }));
    const stateMsg = await waitForMsg(owner.log, (m) => m.type === "game_state");
    expect(stateMsg.type).toBe("game_state");
  });

  it("consumes invited simulated player from availablePlayers (no double-invite) and pushes online_room_state to /ws", async () => {
    const h = await createLobbyHarness(undefined, {
      simInviteAcceptDelayMs: [15, 25],
      getBotInviteAcceptRatePct: () => 100,
    });
    const { token: token1, identity: id1 } = mintGuestToken({ name: "مضيف ١" }, "test-guest-secret-12345");
    const { token: token2 } = mintGuestToken({ name: "مضيف ٢" }, "test-guest-secret-12345");

    const r1 = h.roomManager.createLobbyRoom({ hostPlayerId: id1.playerId, hostName: id1.name, visibility: "public", targetScore: 31 });
    const r2Res = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token2}` },
      body: JSON.stringify({ title: "غرفة ثانية", visibility: "public", targetScore: 31 }),
    });
    const r2 = await r2Res.json();

    const hostGameWs = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    hostGameWs.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: r1.joinCode,
      key: r1.roomKey,
      name: id1.name,
      guestToken: token1,
    }));
    await waitForMsg(hostGameWs.log, (m) => m.type === "online_room_state");
    const initialRoomMsgCount = hostGameWs.log.filter((m) => m.type === "online_room_state").length;

    const host1Lobby = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    host1Lobby.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: token1 }));
    await waitForMsg(host1Lobby.log, (m) => m.type === "lobby_snapshot");

    const host2Lobby = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    host2Lobby.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: token2 }));
    await waitForMsg(host2Lobby.log, (m) => m.type === "lobby_snapshot");

    const targetBot = h.lobbySimulator.getAvailableSimulatedPlayers()[0];
    host1Lobby.ws.send(JSON.stringify({ type: "invite_player", roomId: r1.roomId, targetPlayerId: targetBot.publicId }));
    host2Lobby.ws.send(JSON.stringify({ type: "invite_player", roomId: r2.roomId, targetPlayerId: targetBot.publicId }));

    const r2Resp = await waitForMsg(host2Lobby.log, (m) => m.type === "invite_response" && m.roomId === r2.roomId);
    expect(r2Resp.accepted).toBe(false);

    const r1Resp = await waitForMsg(host1Lobby.log, (m) => m.type === "invite_response" && m.roomId === r1.roomId);
    expect(r1Resp.accepted).toBe(true);

    // Waiting host on /ws receives updated online_room_state showing the invited player
    await waitForMsg(
      hostGameWs.log,
      (m) =>
        m.type === "online_room_state" &&
        hostGameWs.log.filter((x) => x.type === "online_room_state").length > initialRoomMsgCount,
    );
    const latestRoomState = hostGameWs.log.filter((m) => m.type === "online_room_state").at(-1)!;
    const occupied = (latestRoomState.members as Array<{ seatState: string; name: string }>).filter(
      (m) => m.seatState === "occupied",
    );
    expect(occupied.some((m) => m.name === targetBot.name)).toBe(true);
    assertNoBotLeak(latestRoomState, "online_room_state after invite");
  });

  it("enforces host check on rematch, updates room.status to finished on completion, and sends fresh reconnectToken on rematch", async () => {
    const h = await createLobbyHarness();
    const { token: hostToken } = mintGuestToken({ name: "المضيف" }, "test-guest-secret-12345");
    const { token: guestToken } = mintGuestToken({ name: "الضيف" }, "test-guest-secret-12345");

    const createRes = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ title: "مجلس إعادة", visibility: "public", targetScore: 31 }),
    });
    const created = await createRes.json();

    const hostWs = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    hostWs.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: created.joinCode,
      key: created.roomKey,
      name: "المضيف",
      guestToken: hostToken,
    }));
    const hostWelcome1 = await waitForMsg(hostWs.log, (m) => m.type === "welcome");

    const guestWs = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    guestWs.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: created.joinCode,
      key: created.roomKey,
      name: "الضيف",
      guestToken: guestToken,
    }));
    await waitForMsg(guestWs.log, (m) => m.type === "welcome");

    hostWs.ws.send(JSON.stringify({ type: "intent", requestId: "r-start", intent: { type: "ready" } }));
    await waitForMsg(hostWs.log, (m) => m.type === "game_state");

    const session = h.matchManager.getSession(created.roomId)!;
    // Simulate completion and trigger notifyLobbyStateChange
    session.state.status = "completed";
    session.state.phase = "roundResult";
    h.wsTransport.notifyLobbyStateChange(created.roomId, session.state);

    const roomAfterFinish = h.roomManager.getRoom(created.roomId)!;
    expect(roomAfterFinish.status).toBe("finished");
    expect(h.lobbySimulator.getPublicRooms().some((r) => r.roomId === created.roomId)).toBe(false);

    // Non-host cannot trigger rematch
    guestWs.ws.send(JSON.stringify({ type: "intent", requestId: "g-rematch", intent: { type: "rematch" } }));
    const rematchErr = await waitForMsg(guestWs.log, (m) => m.type === "error" && m.requestId === "g-rematch");
    expect(rematchErr.code).toBe("NOT_HOST");

    // Host triggers rematch -> resets status to in_game and pushes fresh welcome with new reconnectToken
    hostWs.ws.send(JSON.stringify({ type: "intent", requestId: "h-rematch", intent: { type: "rematch" } }));
    const hostWelcome2 = await waitForMsg(
      hostWs.log,
      (m) => m.type === "welcome" && m.reconnectToken !== hostWelcome1.reconnectToken,
    );
    expect(hostWelcome2.reconnectToken).toBeTruthy();
    expect(h.roomManager.getRoom(created.roomId)!.status).toBe("in_game");
    expect(h.matchManager.getSession(created.roomId)!.matchId).not.toBe(session.matchId);
  });

  it("GET /api/lobby/resolve/:code returns 503 when livingLobbyEnabled is false", async () => {
    const h = await createLobbyHarness({
      features: {
        ...DEFAULT_GAME_ADMIN_CONFIG.features,
        livingLobbyEnabled: false,
      },
    });
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "g_001122334455",
      hostName: "وليد",
      visibility: "public",
      targetScore: 31,
    });
    const res = await fetch(`${h.baseUrl}/api/lobby/resolve/${room.joinCode}`);
    expect(res.status).toBe(503);
  });

  it("rejects unsolicited invite_response without inviteId and never relays it to toPlayerId", async () => {
    const h = await createLobbyHarness();
    const { token: victimToken, identity: victimId } = mintGuestToken(
      { name: "ضحية" },
      "test-guest-secret-12345",
    );
    const { token: senderToken } = mintGuestToken(
      { name: "مرسل" },
      "test-guest-secret-12345",
    );

    const victim = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    victim.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: victimToken }));
    await waitForMsg(victim.log, (m) => m.type === "lobby_snapshot");

    const sender = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    sender.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: senderToken }));
    await waitForMsg(sender.log, (m) => m.type === "lobby_snapshot");

    sender.ws.send(JSON.stringify({
      type: "invite_response",
      toPlayerId: victimId.playerId,
      roomId: "room-spoof",
      accepted: true,
    }));

    const err = await waitForMsg(sender.log, (m) => m.type === "error" && m.code === "INVALID_INVITE");
    expect(err.code).toBe("INVALID_INVITE");
    await new Promise((r) => setTimeout(r, 40));
    expect(victim.log.some((m) => m.type === "invite_response")).toBe(false);
  });

  it("does not schedule an invite timer when async getBotInviteAcceptRatePct resolves after destroy()", async () => {
    let resolveRate!: (rate: number) => void;
    const ratePromise = new Promise<number>((resolve) => {
      resolveRate = resolve;
    });
    const h = await createLobbyHarness(undefined, {
      simInviteAcceptDelayMs: [10, 20],
      getBotInviteAcceptRatePct: () => ratePromise,
    });
    const { token, identity } = mintGuestToken({ name: "مضيف" }, "test-guest-secret-12345");
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: identity.playerId,
      hostName: identity.name,
      visibility: "public",
      targetScore: 31,
    });
    const simPlayer = h.lobbySimulator.getAvailableSimulatedPlayers()[0];
    const hostWs = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    hostWs.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: token }));
    await waitForMsg(hostWs.log, (m) => m.type === "lobby_snapshot");

    hostWs.ws.send(JSON.stringify({
      type: "invite_player",
      roomId: room.roomId,
      targetPlayerId: simPlayer.publicId,
    }));
    await new Promise((r) => setTimeout(r, 20));

    h.lobbyWs.destroy();
    resolveRate(100);
    await new Promise((r) => setTimeout(r, 60));

    expect(
      ([1, 2, 3] as const).every((seat) => room.seats[seat] === null),
    ).toBe(true);
  });

  it("rejects reconnect with RECONNECT_FAILED when a waiting-room seat was vacated by leaveLobbyRoom", async () => {
    const h = await createLobbyHarness();
    const { token: hostToken } = mintGuestToken({ name: "المضيف" }, "test-guest-secret-12345");
    const { token: guestToken, identity: guestId } = mintGuestToken(
      { name: "الضيف" },
      "test-guest-secret-12345",
    );

    const createRes = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${hostToken}` },
      body: JSON.stringify({ title: "مجلس انتظار", visibility: "public", targetScore: 31 }),
    });
    const created = await createRes.json();

    const hostWs = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    hostWs.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: created.joinCode,
      key: created.roomKey,
      name: "المضيف",
      guestToken: hostToken,
    }));
    await waitForMsg(hostWs.log, (m) => m.type === "welcome");

    const guestWs = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    guestWs.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: created.joinCode,
      key: created.roomKey,
      name: "الضيف",
      guestToken: guestToken,
    }));
    const guestWelcome = await waitForMsg(guestWs.log, (m) => m.type === "welcome");
    const guestSeat = guestWelcome.seat as Seat;

    // Close guest socket while room is still waiting -> leaveLobbyRoom vacates guest seat
    const closed = new Promise<void>((resolve) => guestWs.ws.once("close", () => resolve()));
    guestWs.ws.close();
    await closed;
    await new Promise((r) => setTimeout(r, 30));

    const room = h.roomManager.getRoom(created.roomId)!;
    expect(room.seats[guestSeat]).toBeNull();

    // Attempt reconnect with the old playerId + reconnectToken
    const reconnectWs = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    reconnectWs.ws.send(JSON.stringify({
      type: "reconnect",
      roomId: created.roomId,
      playerId: guestId.playerId,
      reconnectToken: guestWelcome.reconnectToken,
    }));

    const err = await waitForMsg(reconnectWs.log, (m) => m.type === "error");
    expect(err.code).toBe("RECONNECT_FAILED");
    await new Promise((r) => setTimeout(r, 40));
    expect(reconnectWs.log.some((m) => m.type === "game_state")).toBe(false);
    expect(room.seats[guestSeat]).toBeNull();
  });

  it("RoomManager.joinLobbyRoom never lets a human match a virtual bot playerId during rejoin check", () => {
    const rooms = new RoomManager();
    const bot = {
      publicId: "p_bot_collision",
      name: "بوت",
      avatarKey: "male_1",
      gender: "male" as const,
      level: 10,
      title: "لاعب",
      personaId: "hassan" as const,
    };
    const room = rooms.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "المضيف",
      visibility: "public",
      targetScore: 31,
      prefillBots: [bot],
    });
    expect(room.seats[1]?.playerId).toBe(bot.publicId);
    expect(room.seats[1]?.isVirtual).toBe(true);

    const joined = rooms.joinLobbyRoom(
      room,
      { playerId: bot.publicId, name: "لاعب حقيقي" },
      { bypassKeyForPublic: true },
    );
    expect(joined.success).toBe(true);
    expect(joined.seat).not.toBe(1);
    expect(room.seats[1]?.isVirtual).toBe(true);
    expect(room.seats[joined.seat!]?.isVirtual).toBe(false);
  });

  it("enforces LOBBY_DISABLED and GUESTS_DISABLED on /ws/lobby and /ws for lobby rooms", async () => {
    const h = await createLobbyHarness({
      features: {
        ...DEFAULT_GAME_ADMIN_CONFIG.features,
        livingLobbyEnabled: false,
      },
    });
    const { token } = mintGuestToken({ name: "ضيف" }, "test-guest-secret-12345");
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "u_1",
      hostName: "مضيف",
      visibility: "public",
      targetScore: 31,
    });

    // Lobby WS rejects when livingLobbyEnabled=false
    const lobbyDisabled = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    const lobbyDisabledClosed = new Promise<number>((resolve) =>
      lobbyDisabled.ws.once("close", (code) => resolve(code)),
    );
    lobbyDisabled.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: token }));
    const lobbyDisabledErr = await waitForMsg(lobbyDisabled.log, (m) => m.type === "error");
    expect(lobbyDisabledErr.code).toBe("LOBBY_DISABLED");
    expect(await lobbyDisabledClosed).toBe(1008);

    // Game WS rejects lobby room hello when livingLobbyEnabled=false
    const gameDisabled = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    const gameDisabledClosed = new Promise<number>((resolve) =>
      gameDisabled.ws.once("close", (code) => resolve(code)),
    );
    gameDisabled.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: room.joinCode,
      key: room.roomKey,
      name: "ضيف",
      guestToken: token,
    }));
    const gameDisabledErr = await waitForMsg(gameDisabled.log, (m) => m.type === "error");
    expect(gameDisabledErr.code).toBe("LOBBY_DISABLED");
    expect(await gameDisabledClosed).toBe(1008);

    // Flip livingLobbyEnabled=true, allowGuestLobby=false
    h.setConfig({
      features: { ...DEFAULT_GAME_ADMIN_CONFIG.features, livingLobbyEnabled: true },
      lobbySimulation: { ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation, allowGuestLobby: false },
    });

    const lobbyGuestDenied = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    const lobbyGuestClosed = new Promise<number>((resolve) =>
      lobbyGuestDenied.ws.once("close", (code) => resolve(code)),
    );
    lobbyGuestDenied.ws.send(JSON.stringify({ type: "lobby_hello", guestToken: token }));
    const lobbyGuestErr = await waitForMsg(lobbyGuestDenied.log, (m) => m.type === "error");
    expect(lobbyGuestErr.code).toBe("GUESTS_DISABLED");
    expect(await lobbyGuestClosed).toBe(1008);

    const gameGuestDenied = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    const gameGuestClosed = new Promise<number>((resolve) =>
      gameGuestDenied.ws.once("close", (code) => resolve(code)),
    );
    gameGuestDenied.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: room.joinCode,
      key: room.roomKey,
      name: "ضيف",
      guestToken: token,
    }));
    const gameGuestErr = await waitForMsg(gameGuestDenied.log, (m) => m.type === "error");
    expect(gameGuestErr.code).toBe("GUESTS_DISABLED");
    expect(await gameGuestClosed).toBe(1008);
  });

  it("clamps guest level to 1..100, ignores auth user client level override, and rate-limits room join", async () => {
    const h = await createLobbyHarness(undefined, {
      authenticateHeader: (authHeader) =>
        authHeader === "Bearer user-level-test" ? { id: "u_lvl", name: "سامر" } : null,
    });
    const { token: guestToken } = mintGuestToken({ name: "ضيف" }, "test-guest-secret-12345");

    // Guest level clamped to 100
    const guestCreate = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${guestToken}` },
      body: JSON.stringify({ title: "مستوى", visibility: "public", targetScore: 31, level: 9999 }),
    });
    expect(guestCreate.status).toBe(201);
    const guestBody = await guestCreate.json();
    expect(h.roomManager.getRoom(guestBody.roomId)?.seats[0]?.level).toBe(100);

    // Authenticated user client level override ignored
    const authCreate = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer user-level-test" },
      body: JSON.stringify({ title: "مستوى ٢", visibility: "public", targetScore: 31, level: 88 }),
    });
    expect(authCreate.status).toBe(201);
    const authBody = await authCreate.json();
    expect(h.roomManager.getRoom(authBody.roomId)?.seats[0]?.level).toBeUndefined();

    // Join endpoint rate-limits after 20 requests/min from same IP
    let lastStatus = 0;
    for (let i = 0; i < 21; i += 1) {
      const res = await fetch(`${h.baseUrl}/api/lobby/rooms/${guestBody.roomId}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${guestToken}` },
        body: JSON.stringify({}),
      });
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });

  it("excludes seated host from availablePlayers and fills empty seats with realistic unique-avatar players on early start", async () => {
    const h = await createLobbyHarness();
    const { token: guestToken, identity } = mintGuestToken(
      { name: "مضيف الاختبار", avatarKey: "avatar-majlis-male-courtyard" },
      "test-guest-secret-12345",
    );

    const lobbyClient = await connectWs(`ws://127.0.0.1:${h.port}${LOBBY_WS_PATH}`);
    lobbyClient.ws.send(JSON.stringify({ type: "lobby_hello", guestToken, name: identity.name }));
    const beforeSnap = await waitForMsg(lobbyClient.log, (m) => m.type === "lobby_snapshot");
    expect((beforeSnap.availablePlayers as Array<{ id: string }>).some((p) => p.id === identity.playerId)).toBe(true);

    // Create a private room as the guest -> host must no longer appear in availablePlayers
    const createRes = await fetch(`${h.baseUrl}/api/lobby/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${guestToken}` },
      body: JSON.stringify({ title: "مجلس خاص", visibility: "private", targetScore: 31 }),
    });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();

    const afterCreateSnap = await fetch(`${h.baseUrl}/api/lobby/snapshot`).then((r) => r.json());
    expect(
      (afterCreateSnap.availablePlayers as Array<{ id: string }>).some((p) => p.id === identity.playerId),
    ).toBe(false);

    // Connect host to /ws and start immediately at 1/4 seats -> seats 1..3 get real Arabic identities + unique avatars
    const gameClient = await connectWs(`ws://127.0.0.1:${h.port}/ws`);
    gameClient.ws.send(JSON.stringify({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: created.roomId,
      key: created.roomKey,
      name: identity.name,
      guestToken,
    }));
    await waitForMsg(gameClient.log, (m) => m.type === "welcome");

    gameClient.ws.send(JSON.stringify({
      type: "intent",
      requestId: "start-early-1",
      intent: { type: "ready" },
    }));
    const gameMsg = await waitForMsg(
      gameClient.log,
      (m) => m.type === "game_state" && (m.state as { phase?: string })?.phase !== "home",
    );
    const players = (gameMsg.state as { players: Array<{ name: string; avatarKey?: string }> }).players;
    expect(players).toHaveLength(4);
    for (const p of players) {
      expect(p.name).not.toMatch(/^لاعب [234]$/);
      expect(typeof p.avatarKey).toBe("string");
      expect(p.avatarKey!.length).toBeGreaterThan(0);
    }
    const avatarKeys = players.map((p) => p.avatarKey!);
    expect(new Set(avatarKeys).size).toBe(4);
  });
});

