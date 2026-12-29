import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_GAME_ADMIN_CONFIG, type GameAdminConfig } from "../shared/game-admin-config";
import { isRoomLimitReached } from "../server/game/active-rooms";
import { LanRoomStore } from "../server/game/lan-room-gateway";
import { LobbySimulator } from "../server/game/lobby-simulator";
import { RoomManager } from "../server/game/room-manager";
import {
  liveRoomInfrastructure,
  registerLiveRoomInfrastructure,
  resetLiveRoomInfrastructureForTests,
} from "../server/game/room-registry";
import { RtcSignalingStore } from "../server/game/rtc-signaling-server";
import { SimulatedPlayerPool } from "../server/game/simulated-player-pool";
import {
  closeActiveRoom,
  countActiveRooms,
  listActiveRooms,
  updateGameAdminConfig,
} from "../server/admin-db";
import * as serverDb from "../server/db";
import type { DbClient } from "../server/db";
import { RoomsTab } from "../admin-web/src/tabs/RoomsTab";
import type { ActiveRoomsData, GameConfigWithMeta } from "../admin-web/src/lib/trpc";

const require = createRequire(import.meta.url);
(globalThis as { React?: typeof React }).React = React;
const { renderToStaticMarkup } = require("react-dom/server") as {
  renderToStaticMarkup: (element: React.ReactElement) => string;
};

function makeFakeConfigDb(initialConfig: GameAdminConfig = DEFAULT_GAME_ADMIN_CONFIG) {
  let storedRow = {
    id: 1,
    configJson: JSON.stringify(initialConfig),
    configVersion: 1,
    networkRoomsEnabled: Number(initialConfig.features.networkRoomsEnabled),
    customPartnerSyncEnabled: Number(initialConfig.features.customPartnerSyncEnabled),
    customPartnerTrainingEnabled: Number(initialConfig.features.customPartnerTrainingEnabled),
    defaultTargetScore: initialConfig.defaults.targetScore,
    defaultTurnTimerSeconds: initialConfig.defaults.turnTimerSeconds,
    updatedAt: new Date("2026-12-29T12:00:00.000Z"),
    updatedBy: 1,
  };
  const auditRows: Array<Record<string, unknown>> = [];

  const makeSelectChain = () => ({
    from: () => ({
      where: () => ({
        limit: () => {
          const promise = Promise.resolve([storedRow]);
          return Object.assign(promise, {
            for: async () => [storedRow],
          });
        },
        for: async () => [storedRow],
      }),
      orderBy: () => ({
        limit: async () => [],
      }),
    }),
  });

  const db = {
    select: () => makeSelectChain(),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        insert: () => ({
          values: (values: Record<string, unknown>) => {
            if ("action" in values) {
              auditRows.push(values);
            }
            const promise = Promise.resolve([]);
            return Object.assign(promise, {
              onDuplicateKeyUpdate: async () => [],
            });
          },
        }),
        select: () => makeSelectChain(),
        update: () => ({
          set: (patch: Record<string, unknown>) => ({
            where: async () => {
              storedRow = {
                ...storedRow,
                ...(typeof patch.configJson === "string" ? { configJson: patch.configJson } : {}),
                configVersion: storedRow.configVersion + 1,
                updatedAt: new Date("2026-12-29T12:05:00.000Z"),
              };
              return [];
            },
          }),
        }),
        delete: () => ({
          where: async () => [],
        }),
      }),
  } as unknown as DbClient;

  return { db, auditRows };
}

function makeFakeAuditDb() {
  const auditRows: Array<Record<string, unknown>> = [];
  const db = {
    transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        insert: () => ({
          values: async (values: Record<string, unknown>) => {
            auditRows.push(values);
            return [];
          },
        }),
      }),
  } as unknown as DbClient;
  return { db, auditRows };
}

afterEach(() => {
  resetLiveRoomInfrastructureForTests();
  vi.restoreAllMocks();
});

describe("Task 10 — capacity isolation & zero-secret active rooms monitor", () => {
  it("excludes simulated rooms from countActiveRooms() so maxConcurrentRooms counts real rooms only", () => {
    const roomManager = new RoomManager();
    const realLobbyRoom = roomManager.createLobbyRoom({
      hostPlayerId: "u_101",
      hostName: "رامي",
      title: "مجلس رامي",
      visibility: "public",
      targetScore: 31,
      prefillBots: [
        {
          publicId: "sim-prefill-1",
          name: "سعيد",
          avatarKey: "male_1",
          gender: "male",
          level: 12,
          title: "لاعب نشيط",
          personaId: "hassan",
        },
      ],
    });
    expect(realLobbyRoom.roomId).toBeTruthy();

    const lanStore = new LanRoomStore({ now: () => 1_700_000_000_000 });
    lanStore.register({ roomId: "room-lan-real", hostPeerId: "host-lan", secret: "lan-super-secret" });

    const rtcStore = new RtcSignalingStore({ now: () => 1_700_000_000_000 });
    rtcStore.join("room-rtc-real", "host-rtc", "host", "rtc-super-secret", "sock-1");
    const rtcServer = {
      listActiveRooms: () => rtcStore.listActiveRooms(),
      forceCloseRoom: (roomId: string, message: string) => rtcStore.forceCloseRoom(roomId, message),
      roomCount: rtcStore.roomCount,
    };

    const playerPool = new SimulatedPlayerPool();
    const lobbySimulator = new LobbySimulator({
      roomManager,
      playerPool,
      rng: () => 0.1,
      config: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        simulationEnabled: true,
        simulatedInGameRoomsMin: 4,
        simulatedInGameRoomsMax: 4,
        simulatedOpenRoomsMin: 3,
        simulatedOpenRoomsMax: 3,
        simulatedAvailablePlayersMin: 2,
        simulatedAvailablePlayersMax: 2,
      },
    });
    lobbySimulator.tick(1_700_000_000_000);
    expect(lobbySimulator.listAdminSimulatedRooms().length).toBeGreaterThanOrEqual(4);

    // Even if a room inside RoomManager is flagged isSimulated, countActiveRooms must exclude it.
    const taggedSim = roomManager.createRoom("sim-host", "محاكاة");
    taggedSim.isSimulated = true;

    const realCount = countActiveRooms({
      roomManager,
      lanRoomStore: lanStore,
      rtcServer: rtcServer as never,
      lobbySimulator,
    });

    expect(realCount).toBe(3); // 1 real WS + 1 LAN + 1 RTC
    expect(isRoomLimitReached(realCount, 4)).toBe(false);
    expect(isRoomLimitReached(realCount, 3)).toBe(true);
  });

  it("listActiveRooms() includes real rooms with humanCount/botCount and simulated rooms marked isSimulated with zero secrets", () => {
    const roomManager = new RoomManager();
    const pool = new SimulatedPlayerPool();
    const prefillBot = pool.acquire()!;
    const realRoom = roomManager.createLobbyRoom({
      hostPlayerId: "u_202",
      hostName: "طارق",
      title: "سهرة الأصدقاء",
      visibility: "private",
      targetScore: 41,
      prefillBots: [prefillBot],
    });

    const lobbySimulator = new LobbySimulator({
      roomManager,
      playerPool: pool,
      rng: () => 0.25,
      config: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        simulationEnabled: true,
        simulatedInGameRoomsMin: 2,
        simulatedInGameRoomsMax: 2,
        simulatedOpenRoomsMin: 1,
        simulatedOpenRoomsMax: 1,
        simulatedAvailablePlayersMin: 0,
        simulatedAvailablePlayersMax: 0,
      },
    });
    lobbySimulator.tick(1_700_000_010_000);

    const result = listActiveRooms({
      roomManager,
      lanRoomStore: new LanRoomStore(),
      rtcServer: null,
      lobbySimulator,
    });

    expect(result.totals.ws).toBe(1);
    expect(result.totals.lan).toBe(0);
    expect(result.totals.rtc).toBe(0);
    expect(result.totals.total).toBe(1);
    expect(result.totals.simulated).toBe(3);

    const realSummary = result.rooms.find((r) => r.id === realRoom.roomId);
    expect(realSummary).toMatchObject({
      id: realRoom.roomId,
      kind: "ws",
      isSimulated: false,
      humanCount: 1,
      botCount: 1,
      visibility: "private",
      title: "سهرة الأصدقاء",
      playerCount: 1,
    });

    const simRooms = result.rooms.filter((r) => r.isSimulated);
    expect(simRooms).toHaveLength(3);
    for (const sim of simRooms) {
      expect(sim.isSimulated).toBe(true);
      expect(sim.humanCount).toBe(0);
      expect(sim.botCount).toBeGreaterThanOrEqual(1);
      expect(sim.title).toBeTruthy();
      expect(sim.visibility).toBe("public");
    }

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(realRoom.roomKey);
    expect(serialized).not.toContain("roomKey");
    expect(serialized).not.toContain("reconnectToken");
    expect(serialized).not.toContain('"ip"');
    expect(serialized).not.toContain("secretHash");
  });

  it("closeActiveRoom() refuses to manually close simulated rooms", async () => {
    const roomManager = new RoomManager();
    const lobbySimulator = new LobbySimulator({
      roomManager,
      playerPool: new SimulatedPlayerPool(),
      rng: () => 0.1,
      config: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        simulationEnabled: true,
        simulatedInGameRoomsMin: 1,
        simulatedInGameRoomsMax: 1,
        simulatedOpenRoomsMin: 0,
        simulatedOpenRoomsMax: 0,
        simulatedAvailablePlayersMin: 0,
        simulatedAvailablePlayersMax: 0,
      },
    });
    lobbySimulator.tick(1_700_000_000_000);
    const simRoom = lobbySimulator.listAdminSimulatedRooms()[0];
    expect(simRoom).toBeTruthy();

    const { db } = makeFakeAuditDb();
    await expect(
      closeActiveRoom(
        1,
        { kind: "ws", roomId: simRoom.id, reason: "تجربة" },
        db,
        { roomManager, lanRoomStore: new LanRoomStore(), lobbySimulator },
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});

describe("Task 10 — live hot-reload from updateGameAdminConfig", () => {
  it("invokes lobbySimulator.applyConfig and onLobbyConfigUpdated immediately without restart", async () => {
    const { db } = makeFakeConfigDb(DEFAULT_GAME_ADMIN_CONFIG);
    vi.spyOn(serverDb, "getDb").mockResolvedValue(db);

    const applyConfig = vi.fn();
    const start = vi.fn();
    const stop = vi.fn();
    const onLobbyConfigUpdated = vi.fn();

    registerLiveRoomInfrastructure({
      lobbySimulator: { applyConfig, start, stop } as unknown as LobbySimulator,
      onLobbyConfigUpdated,
    });

    expect(liveRoomInfrastructure.lobbySimulator).toBeTruthy();

    const nextConfig: GameAdminConfig = {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      features: {
        ...DEFAULT_GAME_ADMIN_CONFIG.features,
        livingLobbyEnabled: false,
      },
      lobbySimulation: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        simulationEnabled: false,
        botChatEnabled: false,
        allowGuestLobby: false,
        botInviteAcceptRatePct: 40,
        simulatedInGameRoomsMin: 1,
        simulatedInGameRoomsMax: 2,
        customRoomNames: ["مجلس التحديث الحي"],
        customBotNames: ["باسل"],
      },
    };

    const saved = await updateGameAdminConfig(7, nextConfig);
    expect(saved.lobbySimulation.simulationEnabled).toBe(false);
    expect(applyConfig).toHaveBeenCalledTimes(1);
    expect(applyConfig).toHaveBeenCalledWith(nextConfig.lobbySimulation);
    expect(onLobbyConfigUpdated).toHaveBeenCalledTimes(1);
    expect(onLobbyConfigUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        lobbySimulation: nextConfig.lobbySimulation,
      }),
    );
    expect(stop).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });

  it("clears all simulated rooms and available players when livingLobbyEnabled flips to false even while simulationEnabled stays true", async () => {
    const roomManager = new RoomManager();
    const playerPool = new SimulatedPlayerPool();
    const simulator = new LobbySimulator({
      roomManager,
      playerPool,
      rng: () => 0.1,
      config: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        simulationEnabled: true,
        simulatedInGameRoomsMin: 2,
        simulatedInGameRoomsMax: 2,
        simulatedOpenRoomsMin: 1,
        simulatedOpenRoomsMax: 1,
        simulatedAvailablePlayersMin: 3,
        simulatedAvailablePlayersMax: 3,
      },
    });
    const onUpdate = vi.fn();
    simulator.onUpdate(onUpdate);
    simulator.tick(1_700_000_000_000);

    expect(
      listActiveRooms({ roomManager, lanRoomStore: new LanRoomStore(), lobbySimulator: simulator })
        .totals.simulated,
    ).toBe(3);
    expect(simulator.getAvailableSimulatedPlayers()).toHaveLength(3);
    onUpdate.mockClear();

    const { db } = makeFakeConfigDb(DEFAULT_GAME_ADMIN_CONFIG);
    vi.spyOn(serverDb, "getDb").mockResolvedValue(db);
    registerLiveRoomInfrastructure({
      roomManager,
      lobbySimulator: simulator,
    });

    await updateGameAdminConfig(7, {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      features: {
        ...DEFAULT_GAME_ADMIN_CONFIG.features,
        livingLobbyEnabled: false,
      },
      lobbySimulation: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        simulationEnabled: true,
        simulatedInGameRoomsMin: 2,
        simulatedInGameRoomsMax: 2,
        simulatedOpenRoomsMin: 1,
        simulatedOpenRoomsMax: 1,
        simulatedAvailablePlayersMin: 3,
        simulatedAvailablePlayersMax: 3,
      },
    });

    const after = listActiveRooms({
      roomManager,
      lanRoomStore: new LanRoomStore(),
      lobbySimulator: simulator,
    });
    expect(after.totals.simulated).toBe(0);
    expect(simulator.listAdminSimulatedRooms()).toEqual([]);
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("wires lobbySimulator, onLobbyConfigUpdated, and live config getters in server/_core/index.ts", () => {
    const indexSrc = readFileSync(join(process.cwd(), "server/_core/index.ts"), "utf8");
    expect(indexSrc).toContain("lobbySimulator,");
    expect(indexSrc).toContain("onLobbyConfigUpdated");
    expect(indexSrc).toContain("getBotChatEnabled");
    expect(indexSrc).toContain("getBlockedWords: () => liveLobbyConfig.moderation.blockedWords");
    expect(indexSrc).toContain("getLobbyGates");
    expect(indexSrc).toContain("getBotInviteAcceptRatePct");
    expect(indexSrc).toContain("onBotJoinedGreeting");
  });

  it("syncs RoomsTab config saves back into App.tsx config + savedConfigSnapshot and gates edits to super admins", () => {
    const appSrc = readFileSync(join(process.cwd(), "admin-web/src/App.tsx"), "utf8");
    expect(appSrc).toContain("applyLobbyConfigSaved");
    expect(appSrc).toContain("config={roomsConfigProp}");
    expect(appSrc).toContain("canEditLobby={isSuperAdmin}");
    expect(appSrc).toContain("onConfigUpdated={applyLobbyConfigSaved}");
    expect(appSrc).toContain('invalidateScopes(["history", "audit"])');
    expect(appSrc).toMatch(
      /const roomsConfigProp = useMemo<GameConfigWithMeta \| undefined>\(\(\) => \{\s*if \(!savedConfigSnapshot\) return undefined;\s*return \{\s*\.\.\.savedConfigSnapshot,/,
    );
  });
});

describe("Task 10 — Admin RoomsTab.tsx UI rendering", () => {
  it("renders simulation controls section, all 4 toggles, all numeric inputs, custom name editors, and real-vs-simulated badges", () => {
    const activeRooms: ActiveRoomsData = {
      rooms: [
        {
          id: "room-real-1",
          kind: "ws",
          playerCount: 2,
          phase: "waiting",
          createdAt: 1_700_000_000_000,
          lastActivityAt: 1_700_000_050_000,
          shortCodeHint: "ABC123",
          isSimulated: false,
          humanCount: 2,
          botCount: 1,
          visibility: "public",
          title: "مجلس الأبطال",
        },
        {
          id: "room-sim-1",
          kind: "ws",
          playerCount: 4,
          phase: "in_game",
          createdAt: 1_700_000_000_000,
          lastActivityAt: 1_700_000_050_000,
          isSimulated: true,
          humanCount: 0,
          botCount: 4,
          visibility: "public",
          title: "ديوان المحاكاة",
        },
      ],
      totals: {
        ws: 1,
        lan: 0,
        rtc: 0,
        simulated: 1,
        total: 1,
      },
    };

    const config: GameConfigWithMeta = {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      lobbySimulation: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        customRoomNames: ["مجلس خاص"],
        customBotNames: ["ليث"],
      },
      version: 3,
      updatedAt: new Date("2026-12-29T12:00:00.000Z"),
    };

    const html = renderToStaticMarkup(
      React.createElement(RoomsTab, {
        activeRooms,
        config,
        busy: false,
        onRefresh: () => undefined,
        onRunAction: async () => undefined,
      }),
    );

    // Section title
    expect(html).toContain("إعدادات الردهة الحيّة والمحاكاة");

    // All 4 toggles rendered
    expect(html).toContain("livingLobbyEnabled");
    expect(html).toContain("simulationEnabled");
    expect(html).toContain("botChatEnabled");
    expect(html).toContain("allowGuestLobby");

    // All numeric fields rendered
    for (const fieldName of [
      "simulatedInGameRoomsMin",
      "simulatedInGameRoomsMax",
      "simulatedOpenRoomsMin",
      "simulatedOpenRoomsMax",
      "simulatedAvailablePlayersMin",
      "simulatedAvailablePlayersMax",
      "autoFillGraceSeconds",
      "autoFillStaggerSeconds",
      "botInviteAcceptRatePct",
    ]) {
      expect(html).toContain(fieldName);
    }

    // Editable textareas for custom names
    expect(html).toContain("customRoomNames");
    expect(html).toContain("customBotNames");
    expect(html).toContain("مجلس خاص");
    expect(html).toContain("ليث");

    // Real vs simulated count tile and badges
    expect(html).toContain("غرف محاكاة");
    expect(html).toContain("حقيقية · 2 بشر / 1 بوت");
    expect(html).toContain("محاكاة");

    // Exactly one force-close button (real room only, NOT simulated room)
    const closeMatches = html.match(/إغلاق الغرفة/g) ?? [];
    expect(closeMatches).toHaveLength(1);
  });

  it("renders read-only notice and disables save button when canEditLobby is false", () => {
    const config: GameConfigWithMeta = {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      version: 1,
      updatedAt: null,
    };

    const html = renderToStaticMarkup(
      React.createElement(RoomsTab, {
        activeRooms: {
          rooms: [],
          totals: { ws: 0, lan: 0, rtc: 0, simulated: 0, total: 0 },
        },
        config,
        canEditLobby: false,
        busy: false,
        onRefresh: () => undefined,
        onRunAction: async () => undefined,
      }),
    );

    expect(html).toContain("تعديل إعدادات الردهة الحيّة والمحاكاة متاح للمشرف العام فقط");
    expect(html).toMatch(/disabled=""[^>]*>حفظ إعدادات الردهة/);
  });
});
