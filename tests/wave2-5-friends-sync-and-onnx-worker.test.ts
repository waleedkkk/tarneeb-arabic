import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";

import {
  canonicalFriendPair,
  MAX_RECENT_PLAYMATES,
  parseRegisteredUserIdFromLobbyPlayerId,
} from "../shared/friends-runtime";
import {
  computeCrashFingerprint,
  CRASH_MAX_BATCH,
  extractTopStackFrame,
  redactCrashText,
} from "../shared/crash-telemetry-runtime";
import { CrashReportBatchSchema } from "../shared/crash-telemetry";
import { escapeSqlLikePattern } from "../server/friends-db";
import { mergeRecentPlaymates } from "../lib/tarneeb/recent-playmates";
import {
  computeOutboxBackoffMs,
  drainOutboxQueue,
  MAX_OUTBOX_ATTEMPTS,
  MAX_TOMBSTONES,
  mergePartnerTombstones,
  outboxKeyForPayload,
  upsertOutboxQueue,
  type SyncOutboxItem,
} from "../lib/tarneeb/sync-outbox";
import {
  mergePartners,
  pullBootstrapFromCloud,
  type RemotePartnerRecord,
  type SyncTransport,
} from "../lib/tarneeb/account-sync";
import { createOnnxWorkerClient } from "../server/chat-semantic-worker-client";
import { createSemanticChatClassifier } from "../server/chat-semantic-classifier";
import { LobbyWsServer } from "../server/game/lobby-ws";
import { RoomManager } from "../server/game/room-manager";
import { SimulatedPlayerPool } from "../server/game/simulated-player-pool";
import { LobbySimulator } from "../server/game/lobby-simulator";
import { DEFAULT_GAME_ADMIN_CONFIG } from "../shared/game-admin-config";
import type { CustomPartnerData, PlayerProfileData } from "../lib/tarneeb/storage";

const ROOT = process.cwd();
const readRepo = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const baseGenome = {
  bidBias: 0,
  trumpLengthBias: 0.4,
  trumpHonorBias: 0.3,
  leadRankBias: 0.1,
  preserveTrump: true,
  preferWinningPressure: false,
};

function makePartner(id: string, name: string, updatedAt: number): CustomPartnerData {
  return {
    id,
    name,
    avatarKey: "male",
    genome: baseGenome,
    generation: 1,
    stagnantGenerations: 0,
    createdAt: 1000,
    updatedAt,
  };
}

function makeRemotePartner(id: string, name: string, updatedAt: number): RemotePartnerRecord {
  return {
    id,
    name,
    avatarKey: "male",
    genome: JSON.stringify(baseGenome),
    generation: 1,
    stagnantGenerations: 0,
    createdAt: 1000,
    updatedAt,
  };
}

function makeMockTransport(overrides: Partial<SyncTransport> = {}): SyncTransport {
  return {
    logout: async () => undefined,
    deletePartner: async () => undefined,
    getProfile: async () => null,
    listPartners: async () => [],
    saveProfile: async () => undefined,
    savePartner: async () => undefined,
    ...overrides,
  };
}

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function createTempWorkerScript(code: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tarneeb-onnx-worker-"));
  tempDirs.push(dir);
  const filePath = path.join(dir, "mock-worker.mjs");
  fs.writeFileSync(filePath, code, "utf8");
  return filePath;
}

describe("Wave 2.5 — Schema & Zero-PII Guards", () => {
  it("places userFriendships and userSyncMeta before dailyTelemetryRollups and keeps dailyCrashRollups zero-PII", () => {
    const schemaSrc = readRepo("drizzle/schema.ts");
    const telemetryIdx = schemaSrc.indexOf("export const dailyTelemetryRollups");
    const friendshipsIdx = schemaSrc.indexOf("export const userFriendships");
    const syncMetaIdx = schemaSrc.indexOf("export const userSyncMeta");
    const crashIdx = schemaSrc.indexOf("export const dailyCrashRollups");

    expect(telemetryIdx).toBeGreaterThan(-1);
    expect(friendshipsIdx).toBeGreaterThan(-1);
    expect(friendshipsIdx).toBeLessThan(telemetryIdx);
    expect(syncMetaIdx).toBeGreaterThan(-1);
    expect(syncMetaIdx).toBeLessThan(telemetryIdx);
    expect(crashIdx).toBeGreaterThan(telemetryIdx);

    const telemetryToEof = schemaSrc.slice(telemetryIdx);
    expect(telemetryToEof).not.toContain("userId");
    expect(telemetryToEof).not.toContain("remoteAddress");

    const migrationSql = readRepo("drizzle/0017_wave2_5_friends_sync_crashes.sql");
    expect(migrationSql).toContain("CREATE TABLE IF NOT EXISTS `user_friendships`");
    expect(migrationSql).toContain("CREATE TABLE IF NOT EXISTS `user_sync_meta`");
    expect(migrationSql).toContain("CREATE TABLE IF NOT EXISTS `daily_crash_rollups`");

    const journal = JSON.parse(readRepo("drizzle/meta/_journal.json")) as {
      entries: Array<{ idx: number; tag: string }>;
    };
    expect(
      journal.entries.some(
        (entry) => entry.idx === 17 && entry.tag === "0017_wave2_5_friends_sync_crashes",
      ),
    ).toBe(true);
  });

  it("never selects PII or bot fields in server/friends-db.ts", () => {
    const friendsDbSrc = readRepo("server/friends-db.ts");
    expect(friendsDbSrc).not.toContain("users.email");
    expect(friendsDbSrc).not.toContain("users.phone");
    expect(friendsDbSrc).not.toContain("users.passwordHash");
    expect(friendsDbSrc).not.toContain("users.openId");
    expect(friendsDbSrc).not.toContain("isVirtual");
  });
});

describe("Wave 2.5 — Pillar A: Friends, Playmates & Presence", () => {
  it("normalizes canonical friend pairs and parses registered user IDs only", () => {
    expect(canonicalFriendPair(42, 7)).toEqual([7, 42]);
    expect(canonicalFriendPair(3, 19)).toEqual([3, 19]);

    expect(parseRegisteredUserIdFromLobbyPlayerId("u_42")).toBe(42);
    expect(parseRegisteredUserIdFromLobbyPlayerId("u_1")).toBe(1);
    expect(parseRegisteredUserIdFromLobbyPlayerId("u_0")).toBeNull();
    expect(parseRegisteredUserIdFromLobbyPlayerId("g_abc123")).toBeNull();
    expect(parseRegisteredUserIdFromLobbyPlayerId("bot_77")).toBeNull();
    expect(parseRegisteredUserIdFromLobbyPlayerId("sim_10")).toBeNull();
    expect(parseRegisteredUserIdFromLobbyPlayerId(null)).toBeNull();
  });

  it("escapes SQL LIKE wildcards safely", () => {
    expect(escapeSqlLikePattern("100%_test\\name")).toBe("100\\%\\_test\\\\name");
  });

  it("deduplicates, increments match count, and caps recent playmates at 20 with zero bot metadata", () => {
    const initial = mergeRecentPlaymates(
      [],
      [
        { playerKey: "name:طارق", userId: null, name: "طارق", avatarKey: "male", level: 4, lastPlayedAt: 100 },
        { playerKey: "name:ريم", userId: null, name: "ريم", avatarKey: "female", lastPlayedAt: 200 },
      ],
      300,
    );
    expect(initial).toHaveLength(2);
    expect(initial[0].name).toBe("ريم");

    const updated = mergeRecentPlaymates(
      initial,
      [{ playerKey: "name:طارق", userId: null, name: "طارق", avatarKey: "male", lastPlayedAt: 500 }],
      500,
    );
    expect(updated[0].name).toBe("طارق");
    expect(updated[0].matchesTogether).toBe(2);
    expect(JSON.stringify(updated)).not.toContain("isVirtual");
    expect(JSON.stringify(updated)).not.toContain("personaId");

    const flood = Array.from({ length: MAX_RECENT_PLAYMATES + 10 }, (_, idx) => ({
      playerKey: `name:لاعب-${idx}`,
      userId: null,
      name: `لاعب-${idx}`,
      avatarKey: "guest_default",
      lastPlayedAt: 1000 + idx,
    }));
    const capped = mergeRecentPlaymates([], flood, 2000);
    expect(capped).toHaveLength(MAX_RECENT_PLAYMATES);
  });

  it("returns only registered online user IDs from LobbyWsServer.getConnectedUserIds()", () => {
    const httpServer = createServer();
    const roomManager = new RoomManager();
    const playerPool = new SimulatedPlayerPool();
    const lobbySimulator = new LobbySimulator({
      roomManager,
      playerPool,
      config: DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation,
    });
    const lobbyWs = new LobbyWsServer(httpServer, {
      roomManager,
      lobbySimulator,
      playerPool,
    });

    const internal = lobbyWs as unknown as { playerSockets: Map<string, Set<string>> };
    internal.playerSockets.set("u_12", new Set(["s1"]));
    internal.playerSockets.set("u_99", new Set(["s2", "s3"]));
    internal.playerSockets.set("u_55", new Set());
    internal.playerSockets.set("g_guest99", new Set(["s4"]));
    internal.playerSockets.set("sim_bot1", new Set(["s5"]));

    expect([...lobbyWs.getConnectedUserIds()].sort((a, b) => a - b)).toEqual([12, 99]);

    lobbyWs.destroy();
    lobbySimulator.stop();
  });
});

describe("Wave 2.5 — Pillar B: Offline Sync Outbox, Tombstones, Bootstrap & Crash Telemetry", () => {
  it("deduplicates outbox ops (delete supersedes save and vice versa) and computes bounded backoff", () => {
    const partner = makePartner("p-1", "شادي", 1000);
    let q = upsertOutboxQueue([], { kind: "partner-save", partner }, 100);
    expect(q).toHaveLength(1);
    expect(outboxKeyForPayload({ kind: "partner-delete", partnerId: "p-1", deletedAt: 200 })).toBe(
      "partner:p-1",
    );

    q = upsertOutboxQueue(q, { kind: "partner-delete", partnerId: "p-1", deletedAt: 200 }, 200);
    expect(q).toHaveLength(1);
    expect(q[0].payload.kind).toBe("partner-delete");

    q = upsertOutboxQueue(q, { kind: "partner-save", partner: makePartner("p-1", "شادي 2", 300) }, 300);
    expect(q).toHaveLength(1);
    expect(q[0].payload.kind).toBe("partner-save");

    expect(computeOutboxBackoffMs(0)).toBe(2000);
    expect(computeOutboxBackoffMs(1)).toBe(4000);
    expect(computeOutboxBackoffMs(20)).toBe(15 * 60_000);
  });

  it("drains succeeding outbox ops, backs off failing ops, and drops after MAX_OUTBOX_ATTEMPTS", async () => {
    const queue: SyncOutboxItem[] = [
      {
        key: "profile",
        payload: { kind: "profile", profile: { name: "رامي", avatarKey: "male", updatedAt: 1 } },
        enqueuedAt: 100,
        attempts: 0,
        nextRetryAt: 100,
      },
      {
        key: "partner:fail",
        payload: { kind: "partner-delete", partnerId: "fail", deletedAt: 100 },
        enqueuedAt: 100,
        attempts: 0,
        nextRetryAt: 100,
      },
      {
        key: "partner:exhausted",
        payload: { kind: "partner-delete", partnerId: "exhausted", deletedAt: 100 },
        enqueuedAt: 100,
        attempts: MAX_OUTBOX_ATTEMPTS - 1,
        nextRetryAt: 100,
      },
      {
        key: "partner:future",
        payload: { kind: "partner-delete", partnerId: "future", deletedAt: 100 },
        enqueuedAt: 100,
        attempts: 1,
        nextRetryAt: 99_999,
      },
    ];

    const res = await drainOutboxQueue(
      queue,
      async (payload) => payload.kind === "profile",
      1_000,
    );
    expect(res.flushed).toBe(1);
    expect(res.failed).toBe(2);
    expect(res.remaining.map((item) => item.key)).toEqual(["partner:fail", "partner:future"]);
    expect(res.remaining[0].attempts).toBe(1);
    expect(res.remaining[0].nextRetryAt).toBe(1_000 + computeOutboxBackoffMs(1));
  });

  it("prevents deleted partners from being resurrected via tombstones and allows re-save if newer", () => {
    const deletedLocal = mergePartners(
      [makePartner("p-del", "محذوف", 500)],
      [makeRemotePartner("p-del", "محذوف", 600), makeRemotePartner("p-keep", "موجود", 600)],
      { "p-del": 700 },
    );
    expect(deletedLocal.partners.map((p) => p.id)).toEqual(["p-keep"]);
    expect(deletedLocal.toUpload).toEqual([]);
    expect(deletedLocal.toDeleteRemote).toEqual(["p-del"]);

    const recreatedNewer = mergePartners(
      [makePartner("p-del", "جديد", 900)],
      [makeRemotePartner("p-del", "قديم", 600)],
      { "p-del": 700 },
    );
    expect(recreatedNewer.partners.map((p) => p.id)).toEqual(["p-del"]);
    expect(recreatedNewer.toUpload.map((p) => p.id)).toEqual(["p-del"]);

    const bigMap: Record<string, number> = {};
    for (let i = 0; i < MAX_TOMBSTONES + 25; i += 1) bigMap[`p-${i}`] = 1000 + i;
    const pruned = mergePartnerTombstones({}, bigMap);
    expect(Object.keys(pruned)).toHaveLength(MAX_TOMBSTONES);
  });

  it("supports unchanged fast-path and full single-call merge in pullBootstrapFromCloud", async () => {
    let savedVersion = 0;
    let savedProfile: PlayerProfileData | null = null;
    let savedPartners: CustomPartnerData[] = [];

    const unchangedRes = await pullBootstrapFromCloud({
      sessionToken: "tok",
      transport: makeMockTransport({
        syncBootstrap: async ({ sinceVersion } = {}) => {
          expect(sinceVersion).toBe(5);
          return { unchanged: true, syncVersion: 5, deletedPartners: { "p-old": 1000 } };
        },
      }),
      sinceVersion: 5,
      loadProfile: async () => null,
      saveProfile: async (p) => {
        savedProfile = p;
      },
      loadPartners: async () => [],
      savePartners: async (p) => {
        savedPartners = p;
      },
      saveLastSyncVersion: async (v) => {
        savedVersion = v;
      },
    });
    expect(unchangedRes.unchanged).toBe(true);
    expect(unchangedRes.pulled).toBe(true);
    expect(savedProfile).toBeNull();
    expect(savedVersion).toBe(5);

    const deletedCalls: string[] = [];
    let savedProfileFull: PlayerProfileData | null = null;
    const fullRes = await pullBootstrapFromCloud({
      sessionToken: "tok",
      transport: makeMockTransport({
        deletePartner: async (id) => {
          deletedCalls.push(id);
        },
        syncBootstrap: async () => ({
          unchanged: false,
          syncVersion: 8,
          deletedPartners: { "p-gone": 500 },
          profile: { name: "وسيم", avatarKey: "male", updatedAt: 900 },
          partners: [makeRemotePartner("p-gone", "قديم", 400), makeRemotePartner("p-live", "حي", 700)],
          progress: null,
          evolvedPersonas: null,
          campaign: null,
          puzzles: null,
          roundStats: null,
        }),
      }),
      loadProfile: async () => null,
      saveProfile: async (p) => {
        savedProfileFull = p;
      },
      loadPartners: async () => [],
      savePartners: async (p) => {
        savedPartners = p;
      },
      saveLastSyncVersion: async (v) => {
        savedVersion = v;
      },
    });
    expect(fullRes.pulled).toBe(true);
    expect(fullRes.unchanged).toBe(false);
    expect(savedVersion).toBe(8);
    expect(savedProfileFull).toMatchObject({ name: "وسيم" });
    expect(savedPartners.map((p) => p.id)).toEqual(["p-live"]);
    expect(deletedCalls).toEqual(["p-gone"]);
  });

  it("redacts PII, generates deterministic crash fingerprints, and enforces batch bounds", () => {
    const raw =
      "Failed for user@example.com phone +970-599-123456 Bearer secretTokenXYZ at /home/alice/app.js https://tarneb.duckdns.org/room?k=roomSecret99";
    const redacted = redactCrashText(raw);
    expect(redacted).not.toContain("user@example.com");
    expect(redacted).not.toContain("599-123456");
    expect(redacted).not.toContain("secretTokenXYZ");
    expect(redacted).not.toContain("/home/alice");
    expect(redacted).not.toContain("roomSecret99");

    const frame = extractTopStackFrame("Error: boom\n  at playCard (/home/alice/table.tsx:120:4)\n  at render (/home/alice/app.tsx:10:2)");
    expect(frame).not.toContain("/home/alice");
    expect(frame).not.toContain(":120:4");

    const fp1 = computeCrashFingerprint("react", "boom at line 12", frame);
    const fp2 = computeCrashFingerprint("react", "boom at line 99", frame);
    expect(fp1).toBe(fp2);
    expect(fp1).toHaveLength(16);

    const oversized = Array.from({ length: CRASH_MAX_BATCH + 1 }, () => ({
      platform: "web" as const,
      appVersion: "1.0.47",
      kind: "javascript" as const,
      fatal: false,
      message: "err",
    }));
    expect(CrashReportBatchSchema.safeParse({ items: oversized }).success).toBe(false);
    expect(CrashReportBatchSchema.safeParse({ items: oversized.slice(0, CRASH_MAX_BATCH) }).success).toBe(true);
  });
});

describe("Wave 2.5 — Pillar C: ONNX worker_threads Isolation", () => {
  it("runs init and zero-copy Float32Array embed in a real worker thread, handles timeout, and recovers after crash", async () => {
    const scriptPath = createTempWorkerScript(`
      import { parentPort } from "node:worker_threads";
      parentPort.on("message", (msg) => {
        if (msg.type === "init") {
          parentPort.postMessage({ id: msg.id, ok: true, backend: "onnx-cpu" });
          return;
        }
        if (msg.type === "embed") {
          const text = msg.texts[0] || "";
          if (text.includes("HANG")) {
            return;
          }
          if (text.includes("CRASH")) {
            process.exit(1);
          }
          const dim = 4;
          const count = msg.texts.length;
          const data = new Float32Array(count * dim);
          for (let i = 0; i < count; i += 1) {
            data[i * dim] = 1;
          }
          parentPort.postMessage({ id: msg.id, ok: true, data, dim, count }, [data.buffer]);
        }
      });
    `);

    const client = createOnnxWorkerClient({
      workerScriptPath: scriptPath,
      modelId: "mock-model",
      cacheDir: os.tmpdir(),
      embedTimeoutMs: 180,
      maxRestarts: 3,
    });

    const backend = await client.init();
    expect(backend).toBe("onnx-cpu");

    const vectors = await client.embed(["hello", "world"]);
    expect(vectors).toHaveLength(2);
    expect(vectors[0]).toBeInstanceOf(Float32Array);
    expect(vectors[0][0]).toBeCloseTo(1, 5);

    await expect(client.embed(["HANG"])).rejects.toThrow("SEMANTIC_TIMEOUT");
    expect(client.getStats().restarts).toBe(1);

    await expect(client.embed(["CRASH"])).rejects.toThrow(/WORKER_EXIT_1/);
    expect(client.getStats().restarts).toBe(2);

    // Recovers automatically on next request
    const recovered = await client.embed(["recovered"]);
    expect(recovered).toHaveLength(1);
    expect(recovered[0][0]).toBeCloseTo(1, 5);

    await client.dispose();
    expect(client.getStats().alive).toBe(false);
  });

  it("reports workerIsolated: true from createSemanticChatClassifier when using workerScriptPath", async () => {
    const scriptPath = createTempWorkerScript(`
      import { parentPort } from "node:worker_threads";
      parentPort.on("message", (msg) => {
        if (msg.type === "init") {
          parentPort.postMessage({ id: msg.id, ok: true, backend: "onnx-cpu" });
          return;
        }
        if (msg.type === "embed") {
          const dim = 8;
          const count = msg.texts.length;
          const data = new Float32Array(count * dim);
          for (let i = 0; i < count; i += 1) {
            data[i * dim] = 1;
          }
          parentPort.postMessage({ id: msg.id, ok: true, data, dim, count }, [data.buffer]);
        }
      });
    `);

    const classifier = createSemanticChatClassifier({ workerScriptPath: scriptPath });
    await classifier.warmup();
    const status = classifier.getStatus();
    expect(status.status).toBe("ready");
    expect(status.backend).toBe("onnx-cpu");
    expect(status.workerIsolated).toBe(true);
    expect(status.workerRestarts).toBe(0);

    await classifier.dispose();
    expect(classifier.getStatus().workerIsolated).toBe(false);
  });
});
