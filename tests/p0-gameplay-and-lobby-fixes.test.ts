import { createServer, type IncomingMessage } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";

import { deriveAdaptiveProfile } from "../lib/tarneeb/adaptation-policy";
import type { CareerSummary } from "../lib/tarneeb/career-stats";
import { createHomeState, createRound, legalCards, submitBid } from "../lib/tarneeb/engine";
import { GameSession } from "../lib/tarneeb/game-session";
import { PROTOCOL_VERSION, type ServerMessage } from "../lib/tarneeb/network-protocol";
import { createPlayerLearningSummary, type PlayerLearningSummary } from "../lib/tarneeb/player-learning";
import { computeTitleProgress } from "../lib/tarneeb/player-titles";
import { getStreakShieldStatus, weekKey } from "../lib/tarneeb/progression/streak";
import { DEFAULT_GAME_ADMIN_CONFIG } from "../shared/game-admin-config";
import { LobbySimulator } from "../server/game/lobby-simulator";
import { MatchManager } from "../server/game/match-manager";
import { RoomManager } from "../server/game/room-manager";
import { ServerRoomChatCoordinator } from "../server/game/server-room-chat";
import { SimulatedPlayerPool } from "../server/game/simulated-player-pool";
import { WsTransport, type VerifiedWsUser } from "../server/game/ws-transport";

function emptyCareer(): CareerSummary {
  return {
    totalRounds: 0,
    roundWins: 0,
    roundWinRate: 0,
    ownContractAttempts: 0,
    ownContractsMade: 0,
    ownContractRate: 0,
    opponentBreaks: 0,
    kabwaCount: 0,
    bestBidMade: 0,
    favoriteTrump: null,
    favoriteTrumpCount: 0,
    bestSingleRoundScore: 0,
    longestWinStreak: 0,
    currentWinStreak: 0,
  };
}

describe("P0 gameplay, AI adaptation, streak shield, and title progress fixes", () => {
  it("keeps adaptive profiles active past initial window at 15 and 50 roundsObserved", () => {
    const base: PlayerLearningSummary = {
      ...createPlayerLearningSummary("player-1"),
      observations: 40,
      contractsObserved: 15,
      aggressiveBidRate: 0.72,
      conservativeBidRate: 0.1,
      trumpUsageRate: 0.4,
      partnerCooperationRate: 0.7,
      contractSuccessRate: 0.6,
      lastUpdatedAt: Date.now(),
      lastObservationAt: Date.now(),
    };

    for (const roundsObserved of [15, 50]) {
      const decision = deriveAdaptiveProfile({ ...base, roundsObserved }, "متوازن");
      expect(decision.profile.expiresAfterRounds).toBeGreaterThan(roundsObserved);
    }
  });

  it("rotates opening bidding seat across consecutive rounds and resets opener/scores on new match", () => {
    let state = createRound(createHomeState(), true);
    expect(state.round).toBe(1);
    expect(state.bidding.currentPlayer).toBe(0);

    state = createRound(state, false);
    expect(state.round).toBe(2);
    expect(state.bidding.currentPlayer).toBe(1);

    state = createRound(state, false);
    expect(state.round).toBe(3);
    expect(state.bidding.currentPlayer).toBe(2);

    state = createRound(state, false);
    expect(state.round).toBe(4);
    expect(state.bidding.currentPlayer).toBe(3);

    state = createRound(state, false);
    expect(state.round).toBe(5);
    expect(state.bidding.currentPlayer).toBe(0);

    state = createRound({ ...state, scores: { 0: 18, 1: 12 } }, true);
    expect(state.bidding.currentPlayer).toBe(0);
    expect(state.scores).toEqual({ 0: 0, 1: 0 });
  });

  it("uses 120s default reconnect grace and fair AI decisions on turn timeout", () => {
    const session = new GameSession({ matchId: "m-timeout", roomId: "r-timeout", targetScore: 31 });
    expect(session.reconnectGraceMs).toBeGreaterThanOrEqual(120_000);

    session.startMatch({
      0: { name: "لاعب 1", isHuman: true },
      1: { name: "لاعب 2", isHuman: true },
      2: { name: "لاعب 3", isHuman: true },
      3: { name: "لاعب 4", isHuman: true },
    });

    // Drive bidding to trump phase for seat 0 (pass is null).
    const next = submitBid(submitBid(submitBid(submitBid(session.state, 0, 7), 1, null), 2, null), 3, null);
    (session as unknown as { _state: typeof next })._state = next;
    expect(session.state.phase).toBe("trump");

    // Trigger timeout for trump selection.
    (session as unknown as { handleTurnTimeout: () => void }).handleTurnTimeout();
    expect(session.state.phase).toBe("playing");
    expect(session.state.bidding.trumpSuit).not.toBeNull();

    const activeSeat = session.state.trick.leaderId;
    const legalBefore = legalCards(session.state.players[activeSeat].hand, session.state.trick).map((c) => c.id);
    expect(legalBefore.length).toBeGreaterThan(0);

    (session as unknown as { handleTurnTimeout: () => void }).handleTurnTimeout();
    expect(session.state.trick.plays.length).toBe(1);
    expect(legalBefore).toContain(session.state.trick.plays[0]!.card.id);
    session.destroy();
  });

  it("reports weekly streak shield availability and locked council-champion progress accurately", () => {
    const now = new Date("2026-12-31T12:00:00Z");
    const thisWeek = weekKey(now);

    expect(getStreakShieldStatus({ streak: 4, freezeWeek: null }, now)).toEqual({
      available: true,
      usedThisWeek: false,
    });
    expect(getStreakShieldStatus({ streak: 4, freezeWeek: thisWeek }, now)).toEqual({
      available: false,
      usedThisWeek: true,
    });

    expect(
      computeTitleProgress("council-champion", emptyCareer(), 1, {
        unlocked: false,
        campaignCompletedStages: 3,
        totalCampaignStages: 10,
      }),
    ).toBe(30);
    expect(
      computeTitleProgress("council-champion", emptyCareer(), 1, {
        unlocked: false,
        campaignCompletedStages: 0,
        totalCampaignStages: 10,
      }),
    ).toBe(0);
    expect(
      computeTitleProgress("council-champion", emptyCareer(), 1, {
        unlocked: true,
        campaignCompletedStages: 10,
        totalCampaignStages: 10,
      }),
    ).toBe(100);
  });

  it("exposes live match progress for real non-waiting rooms in LobbySimulator snapshots", () => {
    const rooms = new RoomManager();
    const pool = new SimulatedPlayerPool();
    const room = rooms.createLobbyRoom({
      hostPlayerId: "host-1",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 41,
    });
    room.status = "in_game";

    const simulator = new LobbySimulator({
      roomManager: rooms,
      playerPool: pool,
      config: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        simulationEnabled: false,
      },
      getLiveMatchProgress: (roomId) => (roomId === room.roomId ? { round: 4, scores: [22, 13] } : null),
    });

    const summary = simulator.getPublicRooms().find((r) => r.roomId === room.roomId);
    expect(summary).toBeDefined();
    expect(summary?.round).toBe(4);
    expect(summary?.scores).toEqual([22, 13]);
  });
});

describe("P0 WsTransport waiting-host grace, host migration, chat mute, replay, and semantic fallback", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  async function startTransport(options: {
    waitingHostGraceMs?: number;
    authenticateUpgrade?: (req: IncomingMessage) => Promise<VerifiedWsUser | null>;
    chatCoordinator?: ServerRoomChatCoordinator;
  }) {
    const httpServer = createServer();
    const rooms = new RoomManager();
    const matches = new MatchManager();
    const transport = new WsTransport(httpServer, rooms, matches, "/ws", {
      maxMessages: 100,
      waitingHostGraceMs: options.waitingHostGraceMs ?? 250,
      authenticateUpgrade: options.authenticateUpgrade,
      chatCoordinator: options.chatCoordinator,
      getBotChatEnabled: () => true,
    });

    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const addr = httpServer.address();
    if (!addr || typeof addr === "string") throw new Error("Expected TCP address");
    const url = `ws://127.0.0.1:${addr.port}/ws`;

    cleanups.push(async () => {
      transport.destroy();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    });

    return { url, rooms, matches, transport };
  }

  async function connectHello(
    url: string,
    roomId: string,
    key: string,
    name: string,
    userId?: string,
  ) {
    const ws = userId ? new WebSocket(url, { headers: { "x-test-user": userId } }) : new WebSocket(url);
    const messages: ServerMessage[] = [];
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    ws.on("message", (data) => {
      messages.push(JSON.parse(data.toString()) as ServerMessage);
    });
    ws.send(JSON.stringify({ type: "hello", version: PROTOCOL_VERSION, roomId, key, name }));
    await vi.waitFor(() => {
      expect(messages.some((m) => m.type === "welcome")).toBe(true);
    });
    return { ws, messages };
  }

  const headerAuth = async (req: IncomingMessage): Promise<VerifiedWsUser | null> => {
    const raw = req.headers["x-test-user"];
    const id = Array.isArray(raw) ? raw[0] : raw;
    return id ? { id } : null;
  };

  it("keeps a waiting-room host seated during brief disconnect grace and replays chat history on rejoin", async () => {
    const { url, rooms } = await startTransport({
      waitingHostGraceMs: 400,
      authenticateUpgrade: headerAuth,
    });
    const room = rooms.createLobbyRoom({
      hostPlayerId: "host-grace",
      hostName: "سامي",
      visibility: "public",
      targetScore: 31,
    });

    const first = await connectHello(url, room.roomId, room.roomKey, "سامي", "host-grace");
    first.ws.send(JSON.stringify({ type: "chat_send", requestId: "hist-1", text: "أهلا بالجميع" }));
    await vi.waitFor(() => {
      expect(first.messages.some((m) => m.type === "chat_message" && m.text === "أهلا بالجميع")).toBe(true);
    });

    first.ws.close();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(rooms.getRoom(room.roomId)).toBeDefined();
    expect(rooms.getRoom(room.roomId)?.seats[0]?.name).toBe("سامي");

    const rejoined = await connectHello(url, room.roomId, room.roomKey, "سامي", "host-grace");
    try {
      await vi.waitFor(() => {
        expect(rejoined.messages.some((m) => m.type === "chat_message" && m.text === "أهلا بالجميع")).toBe(true);
      });
    } finally {
      rejoined.ws.close();
    }
  });

  it("migrates host to a connected player when the host disconnects in-game", async () => {
    const { url, rooms } = await startTransport({
      authenticateUpgrade: headerAuth,
    });
    const room = rooms.createLobbyRoom({
      hostPlayerId: "u-host",
      hostName: "الأول",
      visibility: "public",
      targetScore: 31,
    });
    const hostConn = await connectHello(url, room.roomId, room.roomKey, "الأول", "u-host");
    const guestConn = await connectHello(url, room.roomId, room.roomKey, "الثاني", "u-guest");
    room.status = "in_game";

    expect(rooms.getRoom(room.roomId)?.hostPlayerId).toBe("u-host");
    expect(rooms.getRoom(room.roomId)?.seats[0]?.playerId).toBe("u-host");
    expect(rooms.getRoom(room.roomId)?.seats[1]?.playerId).toBe("u-guest");

    hostConn.ws.close();
    try {
      await vi.waitFor(() => {
        expect(rooms.getRoom(room.roomId)?.hostPlayerId).toBe("u-guest");
      });
    } finally {
      guestConn.ws.close();
    }
  });

  it("rejects chat_send with CHAT_MUTED for muted verified users", async () => {
    const mutedUntil = new Date(Date.now() + 60_000);
    const { url, rooms } = await startTransport({
      authenticateUpgrade: async () => ({
        id: "muted-user",
        name: "لاعب موقوف",
        chatMutedUntil: mutedUntil,
        chatMuteReason: "مخالفة",
      }),
    });
    const room = rooms.createLobbyRoom({
      hostPlayerId: "muted-user",
      hostName: "لاعب موقوف",
      visibility: "public",
      targetScore: 31,
    });
    const conn = await connectHello(url, room.roomId, room.roomKey, "لاعب موقوف");
    try {
      conn.ws.send(JSON.stringify({ type: "chat_send", requestId: "mute-1", text: "مرحبا" }));
      await vi.waitFor(() => {
        expect(conn.messages.some((m) => m.type === "error" && m.code === "CHAT_MUTED")).toBe(true);
      });
    } finally {
      conn.ws.close();
    }
  });

  it("uses async semantic fallback classifier to replace pending fallback reply", async () => {
    const classify = vi.fn(async () => ({
      matched: true,
      intent: "greeting" as const,
      confidence: 0.92,
      source: "semantic" as const,
      latencyMs: 5,
    }));
    const chatCoordinator = new ServerRoomChatCoordinator({
      rng: () => 0.1,
      semanticClassifier: { classify },
      getSemanticConfig: () => ({
        semanticFallbackEnabled: true,
        semanticDailyLimit: 100,
        extraPhrases: {},
      }),
    });
    const { url, rooms } = await startTransport({
      chatCoordinator,
      authenticateUpgrade: headerAuth,
    });
    const room = rooms.createLobbyRoom({
      hostPlayerId: "u-sem",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 31,
    });
    rooms.addBotToSeat(room.roomId, {
      publicId: "bot-sem-1",
      name: "جهاد الحسن",
      personaId: "jihad",
      avatarKey: "avatar_1",
      gender: "male",
      level: 8,
      title: "متحدّي",
    });

    const conn = await connectHello(url, room.roomId, room.roomKey, "أحمد", "u-sem");
    try {
      // Unmatched phrase for the keyword analyzer, picked up by the mocked semantic classifier.
      conn.ws.send(JSON.stringify({ type: "chat_send", requestId: "sem-1", text: "زقزق بطيخ بنفسجي" }));
      await vi.waitFor(
        () => {
          expect(classify).toHaveBeenCalledTimes(1);
          const botReplies = conn.messages.filter(
            (m) => m.type === "chat_message" && m.seat === 1,
          );
          expect(botReplies.length).toBe(1);
        },
        { timeout: 6000 },
      );
    } finally {
      conn.ws.close();
    }
  });
});
