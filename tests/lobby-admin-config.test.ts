import { readFileSync } from "fs";
import { join } from "path";
import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_GAME_ADMIN_CONFIG,
  gameAdminConfigSchema,
  lobbySimulationConfigSchema,
  normalizeGameAdminConfig,
  stripPrivateConfigForPublic,
  summarizeConfigDiff,
  type GameAdminConfig,
  type LobbySimulationConfig,
} from "../shared/game-admin-config";
import {
  invalidateGameAdminConfigCache,
  setGameAdminConfigCacheForTests,
} from "../server/admin-db";
import type { TrpcContext } from "../server/_core/context";
import { appRouter } from "../server/routers";

function makePublicContext(): TrpcContext {
  return {
    user: null,
    req: { protocol: "https", secure: true, headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

afterEach(() => {
  invalidateGameAdminConfigCache();
});

describe("lobbySimulation admin config schema & defaults", () => {
  it("exposes expected defaults for livingLobbyEnabled and lobbySimulation", () => {
    expect(DEFAULT_GAME_ADMIN_CONFIG.features.livingLobbyEnabled).toBe(true);

    const expected: LobbySimulationConfig = {
      simulationEnabled: true,
      botChatEnabled: true,
      allowGuestLobby: true,
      simulatedInGameRoomsMin: 4,
      simulatedInGameRoomsMax: 7,
      simulatedOpenRoomsMin: 2,
      simulatedOpenRoomsMax: 4,
      simulatedAvailablePlayersMin: 6,
      simulatedAvailablePlayersMax: 10,
      autoFillGraceSeconds: 8,
      autoFillStaggerSeconds: 5,
      botInviteAcceptRatePct: 85,
      customRoomNames: [],
      customBotNames: [],
    };

    expect(DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation).toEqual(expected);
    expect(lobbySimulationConfigSchema.safeParse(expected).success).toBe(true);
    expect(gameAdminConfigSchema.safeParse(DEFAULT_GAME_ADMIN_CONFIG).success).toBe(true);
  });

  it("rejects invalid lobbySimulation values in strict Zod schema", () => {
    const base = DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation;

    expect(lobbySimulationConfigSchema.safeParse({ ...base, extra: true }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, simulatedInGameRoomsMin: -1 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, simulatedInGameRoomsMax: 16 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, simulatedOpenRoomsMin: -1 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, simulatedOpenRoomsMax: 9 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, simulatedAvailablePlayersMin: -1 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, simulatedAvailablePlayersMax: 21 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, autoFillGraceSeconds: 1 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, autoFillGraceSeconds: 61 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, autoFillStaggerSeconds: 1 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, autoFillStaggerSeconds: 31 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, botInviteAcceptRatePct: -1 }).success).toBe(false);
    expect(lobbySimulationConfigSchema.safeParse({ ...base, botInviteAcceptRatePct: 101 }).success).toBe(false);
    expect(
      lobbySimulationConfigSchema.safeParse({
        ...base,
        simulatedInGameRoomsMin: 10,
        simulatedInGameRoomsMax: 2,
      }).success,
    ).toBe(false);
    expect(
      lobbySimulationConfigSchema.safeParse({
        ...base,
        simulatedOpenRoomsMin: 5,
        simulatedOpenRoomsMax: 4,
      }).success,
    ).toBe(false);
    expect(
      lobbySimulationConfigSchema.safeParse({
        ...base,
        simulatedAvailablePlayersMin: 12,
        simulatedAvailablePlayersMax: 11,
      }).success,
    ).toBe(false);
    expect(
      lobbySimulationConfigSchema.safeParse({
        ...base,
        simulatedInGameRoomsMin: 5,
        simulatedInGameRoomsMax: 5,
        simulatedOpenRoomsMin: 3,
        simulatedOpenRoomsMax: 3,
        simulatedAvailablePlayersMin: 8,
        simulatedAvailablePlayersMax: 8,
      }).success,
    ).toBe(true);
    expect(
      lobbySimulationConfigSchema.safeParse({ ...base, customRoomNames: [""] }).success,
    ).toBe(false);
    expect(
      lobbySimulationConfigSchema.safeParse({
        ...base,
        customRoomNames: Array.from({ length: 41 }, (_, i) => `غرفة ${i}`),
      }).success,
    ).toBe(false);
    expect(
      lobbySimulationConfigSchema.safeParse({
        ...base,
        customRoomNames: ["ا".repeat(31)],
      }).success,
    ).toBe(false);
    expect(
      lobbySimulationConfigSchema.safeParse({
        ...base,
        customBotNames: Array.from({ length: 61 }, (_, i) => `لاعب ${i}`),
      }).success,
    ).toBe(false);
    expect(
      lobbySimulationConfigSchema.safeParse({
        ...base,
        customBotNames: ["ب".repeat(25)],
      }).success,
    ).toBe(false);
  });

  it("normalizes out-of-range numbers, enforces max >= min, and sanitizes custom lists", () => {
    const raw = {
      features: {
        livingLobbyEnabled: false,
      },
      lobbySimulation: {
        simulationEnabled: false,
        botChatEnabled: "yes",
        allowGuestLobby: false,
        simulatedInGameRoomsMin: 12,
        simulatedInGameRoomsMax: 5,
        simulatedOpenRoomsMin: 99,
        simulatedOpenRoomsMax: -2,
        simulatedAvailablePlayersMin: 18,
        simulatedAvailablePlayersMax: 4,
        autoFillGraceSeconds: 999,
        autoFillStaggerSeconds: 0,
        botInviteAcceptRatePct: 140,
        customRoomNames: [
          "  مجلس القدس  ",
          "",
          "   ",
          "مجلس القدس",
          42,
          "ا".repeat(45),
          ...Array.from({ length: 50 }, (_, i) => `طاولة ${i}`),
        ],
        customBotNames: [
          "  أبو كريم  ",
          "أبو كريم",
          "",
          null,
          "ب".repeat(35),
          ...Array.from({ length: 70 }, (_, i) => `لاعب ${i}`),
        ],
      },
    };

    const normalized = normalizeGameAdminConfig(raw);
    expect(normalized.features.livingLobbyEnabled).toBe(false);
    expect(normalized.lobbySimulation.simulationEnabled).toBe(false);
    expect(normalized.lobbySimulation.botChatEnabled).toBe(true);
    expect(normalized.lobbySimulation.allowGuestLobby).toBe(false);

    // min/max clamping & max >= min enforcement
    expect(normalized.lobbySimulation.simulatedInGameRoomsMin).toBe(12);
    expect(normalized.lobbySimulation.simulatedInGameRoomsMax).toBe(12);
    expect(normalized.lobbySimulation.simulatedOpenRoomsMin).toBe(8);
    expect(normalized.lobbySimulation.simulatedOpenRoomsMax).toBe(8);
    expect(normalized.lobbySimulation.simulatedAvailablePlayersMin).toBe(18);
    expect(normalized.lobbySimulation.simulatedAvailablePlayersMax).toBe(18);

    // timing & accept rate clamping
    expect(normalized.lobbySimulation.autoFillGraceSeconds).toBe(60);
    expect(normalized.lobbySimulation.autoFillStaggerSeconds).toBe(2);
    expect(normalized.lobbySimulation.botInviteAcceptRatePct).toBe(100);

    // customRoomNames: trimmed, deduped, truncated to 30 chars, capped at 40
    const rooms = normalized.lobbySimulation.customRoomNames;
    expect(rooms.length).toBe(40);
    expect(rooms[0]).toBe("مجلس القدس");
    expect(rooms[1]).toBe("ا".repeat(30));
    expect(new Set(rooms).size).toBe(rooms.length);
    expect(rooms.every((name) => name.length >= 1 && name.length <= 30 && name === name.trim())).toBe(true);

    // customBotNames: trimmed, deduped, truncated to 24 chars, capped at 60
    const bots = normalized.lobbySimulation.customBotNames;
    expect(bots.length).toBe(60);
    expect(bots[0]).toBe("أبو كريم");
    expect(bots[1]).toBe("ب".repeat(24));
    expect(new Set(bots).size).toBe(bots.length);
    expect(bots.every((name) => name.length >= 1 && name.length <= 24 && name === name.trim())).toBe(true);
  });

  it("clamps lower bounds and fills missing lobbySimulation with defaults", () => {
    const low = normalizeGameAdminConfig({
      lobbySimulation: {
        simulatedInGameRoomsMin: -5,
        simulatedInGameRoomsMax: -1,
        simulatedOpenRoomsMin: -3,
        simulatedOpenRoomsMax: 2,
        simulatedAvailablePlayersMin: -10,
        simulatedAvailablePlayersMax: 0,
        autoFillGraceSeconds: -1,
        autoFillStaggerSeconds: 1,
        botInviteAcceptRatePct: -20,
      },
    });
    expect(low.lobbySimulation.simulatedInGameRoomsMin).toBe(0);
    expect(low.lobbySimulation.simulatedInGameRoomsMax).toBe(0);
    expect(low.lobbySimulation.simulatedOpenRoomsMin).toBe(0);
    expect(low.lobbySimulation.simulatedOpenRoomsMax).toBe(2);
    expect(low.lobbySimulation.simulatedAvailablePlayersMin).toBe(0);
    expect(low.lobbySimulation.simulatedAvailablePlayersMax).toBe(0);
    expect(low.lobbySimulation.autoFillGraceSeconds).toBe(2);
    expect(low.lobbySimulation.autoFillStaggerSeconds).toBe(2);
    expect(low.lobbySimulation.botInviteAcceptRatePct).toBe(0);

    const legacy = normalizeGameAdminConfig({});
    expect(legacy.features.livingLobbyEnabled).toBe(true);
    expect(legacy.lobbySimulation).toEqual(DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation);
  });

  it("includes lobbySimulation changes in summarizeConfigDiff", () => {
    const next: GameAdminConfig = {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      lobbySimulation: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        botInviteAcceptRatePct: 50,
      },
    };
    expect(summarizeConfigDiff(DEFAULT_GAME_ADMIN_CONFIG, next)).toContain("الردهة");
  });
});

describe("stripPrivateConfigForPublic & getPublicConfig redaction", () => {
  it("omits lobbySimulation while preserving features.livingLobbyEnabled and other keys", () => {
    const config: GameAdminConfig = {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      lobbySimulation: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        customBotNames: ["بوت سري"],
        customRoomNames: ["غرفة سرية"],
      },
    };

    const stripped = stripPrivateConfigForPublic(config);
    expect("lobbySimulation" in stripped).toBe(false);
    expect(stripped.features.livingLobbyEnabled).toBe(true);
    expect(stripped.defaults).toEqual(config.defaults);
    expect(stripped.maintenance).toEqual(config.maintenance);
    // Original object untouched
    expect("lobbySimulation" in config).toBe(true);
    expect(config.lobbySimulation.customBotNames).toEqual(["بوت سري"]);
  });

  it("server/routers.ts getPublicConfig calls stripPrivateConfigForPublic(config)", () => {
    const src = readFileSync(join(process.cwd(), "server/routers.ts"), "utf8");
    const match = src.match(/getPublicConfig:\s*publicProcedure\.query\(async \(\) => \{([\s\S]*?)\n\s*\}\),/);
    expect(match).not.toBeNull();
    const body = match![1];
    expect(body).toContain("stripPrivateConfigForPublic(config)");
    expect(body).not.toMatch(/\.\.\.config\b/);
    expect(body).not.toContain("lobbySimulation");
  });

  it("tarneeb.getPublicConfig redacts lobbySimulation at runtime while keeping features.livingLobbyEnabled", async () => {
    const config: GameAdminConfig = {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      features: {
        ...DEFAULT_GAME_ADMIN_CONFIG.features,
        livingLobbyEnabled: false,
      },
      lobbySimulation: {
        ...DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
        customRoomNames: ["سرّي"],
        customBotNames: ["بوت خاص"],
        botInviteAcceptRatePct: 12,
      },
    };
    setGameAdminConfigCacheForTests(config, 42);

    const caller = appRouter.createCaller(makePublicContext());
    const res = await caller.tarneeb.getPublicConfig();

    expect(res.version).toBe(42);
    expect(res.features.livingLobbyEnabled).toBe(false);
    expect("lobbySimulation" in res).toBe(false);
    expect(JSON.stringify(res)).not.toContain("customBotNames");
    expect(JSON.stringify(res)).not.toContain("botInviteAcceptRatePct");
    expect(JSON.stringify(res)).not.toContain("بوت خاص");
  });
});
