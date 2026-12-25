import { TRPCError } from "@trpc/server";
import { drizzle } from "drizzle-orm/mysql2";
import type { Pool } from "mysql2";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { InsertCustomPartner } from "../drizzle/schema";
import type { TrpcContext } from "../server/_core/context";
import * as db from "../server/db";
import { appRouter } from "../server/routers";

type StoredPartnerRow = {
  id: string;
  userId: number;
  name: string;
  avatarKey: string;
  genome: string;
  generation: number;
  stagnantGenerations: number;
};

type QueryObject = {
  sql: string;
  rowsAsArray?: boolean;
};

function validGenomeObject() {
  return {
    bidBias: 0.2,
    trumpLengthBias: 0.5,
    trumpHonorBias: 0.4,
    leadRankBias: -0.1,
    preserveTrump: true,
    preferWinningPressure: false,
  };
}

function createAuthContext(userId: number): TrpcContext {
  return {
    user: {
      id: userId,
      openId: `user-${userId}`,
      username: null,
      email: `user-${userId}@example.com`,
      name: `Player ${userId}`,
      phone: null,
      phoneCountryCode: null,
      passwordHash: null,
      loginMethod: "manus",
      role: "user",
      status: "active",
      leaderboardHidden: 0,
      suspendedAt: null,
      tokenVersion: 1,
      suspendedUntil: null,
      suspensionReason: null,
      chatMutedUntil: null,
      chatMuteReason: null,
      adminNotes: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: {
      protocol: "https",
      secure: true,
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: () => undefined,
    } as unknown as TrpcContext["res"],
  };
}

function createPartnerInput(overrides: Partial<InsertCustomPartner> = {}): InsertCustomPartner {
  return {
    id: "partner-1",
    userId: 1,
    name: "شريك أول",
    avatarKey: "male",
    genome: JSON.stringify(validGenomeObject()),
    generation: 1,
    stagnantGenerations: 0,
    ...overrides,
  };
}

/**
 * In-memory fake mysql2 promise client that executes compiled Drizzle SQL
 * for custom_partners faithfully (SELECT by id, INSERT without upsert,
 * UPDATE scoped by id + userId).
 */
function createFakeCustomPartnersDb(options?: { hideFirstSelectForId?: string }) {
  const rows = new Map<string, StoredPartnerRow>();
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  let hiddenSelectUsed = false;

  const client = {
    async query(queryInput: QueryObject | string, params: unknown[] = []) {
      const sql = typeof queryInput === "string" ? queryInput : queryInput.sql;
      const normalized = sql.replace(/\s+/g, " ").trim().toLowerCase();
      queries.push({ sql, params });

      if (normalized.startsWith("select ")) {
        const tableMatch = sql.match(/from\s+`custom_partners`/i);
        const whereIdMatch = sql.match(/where\s+(?:`custom_partners`\.)?`id`\s*=\s*\?/i);
        if (!tableMatch || !whereIdMatch) {
          throw new Error(`Unsupported SELECT query in fake DB: ${sql}`);
        }
        const id = String(params[0]);
        if (options?.hideFirstSelectForId === id && !hiddenSelectUsed) {
          hiddenSelectUsed = true;
          return [[]];
        }
        const row = rows.get(id);
        if (!row) return [[]];
        if (normalized.includes("select `userid` from")) {
          return [[[row.userId]]];
        }
        return [[
          [
            row.id,
            row.userId,
            row.name,
            row.avatarKey,
            row.genome,
            row.generation,
            row.stagnantGenerations,
          ],
        ]];
      }

      if (normalized.startsWith("insert into `custom_partners`")) {
        if (normalized.includes("on duplicate key update")) {
          throw new Error(`Forbidden ON DUPLICATE KEY UPDATE in INSERT: ${sql}`);
        }
        const colsMatch = sql.match(/insert into\s+`custom_partners`\s*\(([^)]+)\)\s*values\s*\(([^)]+)\)/i);
        if (!colsMatch) {
          throw new Error(`Unsupported INSERT query in fake DB: ${sql}`);
        }
        const cols = colsMatch[1].split(",").map((col) => col.replace(/[`\s]/g, ""));
        const valueTokens = colsMatch[2].split(",").map((tok) => tok.trim().toLowerCase());
        const record: Record<string, unknown> = {};
        let paramIndex = 0;
        for (let i = 0; i < cols.length; i += 1) {
          const token = valueTokens[i];
          if (token === "?") {
            record[cols[i]] = params[paramIndex++];
          }
        }
        const id = String(record.id);
        if (rows.has(id)) {
          const err = Object.assign(new Error(`Duplicate entry '${id}' for key 'PRIMARY'`), {
            code: "ER_DUP_ENTRY",
            errno: 1062,
          });
          throw err;
        }
        rows.set(id, {
          id,
          userId: Number(record.userId),
          name: String(record.name),
          avatarKey: String(record.avatarKey),
          genome: String(record.genome),
          generation: Number(record.generation ?? 0),
          stagnantGenerations: Number(record.stagnantGenerations ?? 0),
        });
        return [{ insertId: 0, affectedRows: 1 }];
      }

      if (normalized.startsWith("update `custom_partners` set ")) {
        const updateMatch = sql.match(
          /update\s+`custom_partners`\s+set\s+(.+?)\s+where\s+\(?`custom_partners`\.`id`\s*=\s*\?\s+and\s+`custom_partners`\.`userId`\s*=\s*\?\)?$/i,
        );
        if (!updateMatch) {
          throw new Error(`Unsupported UPDATE query in fake DB: ${sql}`);
        }
        const assignments = updateMatch[1].split(",").map((part) => part.trim());
        const updates: Record<string, unknown> = {};
        let paramIndex = 0;
        for (const assignment of assignments) {
          const match = assignment.match(/^`([^`]+)`\s*=\s*\?$/);
          if (!match) {
            throw new Error(`Unsupported SET clause in fake DB: ${assignment}`);
          }
          updates[match[1]] = params[paramIndex++];
        }
        const whereId = String(params[paramIndex++]);
        const whereUserId = Number(params[paramIndex++]);
        const existing = rows.get(whereId);
        if (!existing || existing.userId !== whereUserId) {
          return [{ insertId: 0, affectedRows: 0 }];
        }
        rows.set(whereId, {
          ...existing,
          name: updates.name !== undefined ? String(updates.name) : existing.name,
          avatarKey: updates.avatarKey !== undefined ? String(updates.avatarKey) : existing.avatarKey,
          genome: updates.genome !== undefined ? String(updates.genome) : existing.genome,
          generation: updates.generation !== undefined ? Number(updates.generation) : existing.generation,
          stagnantGenerations:
            updates.stagnantGenerations !== undefined
              ? Number(updates.stagnantGenerations)
              : existing.stagnantGenerations,
        });
        return [{ insertId: 0, affectedRows: 1 }];
      }

      throw new Error(`Unsupported SQL query in fake DB: ${sql}`);
    },
  };

  const drizzleDb = drizzle(client as unknown as Pool);
  return { drizzleDb, rows, queries };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("tarneeb.saveCustomPartner genome bounds and schema validation", () => {
  it("rejects genome strings longer than 4096 characters with BAD_REQUEST", async () => {
    const spy = vi.spyOn(db, "upsertCustomPartner").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createAuthContext(1));
    const oversized = JSON.stringify({ ...validGenomeObject(), pad: "a".repeat(4096) });

    await expect(
      caller.tarneeb.saveCustomPartner({
        id: "partner-big",
        name: "شريك",
        avatarKey: "male",
        genome: oversized,
        generation: 0,
        stagnantGenerations: 0,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("rejects multi-byte UTF-8 genome payloads exceeding 4096 bytes even under 4096 characters", async () => {
    const spy = vi.spyOn(db, "upsertCustomPartner").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createAuthContext(1));
    const multiByte = JSON.stringify({ ...validGenomeObject(), pad: "أ".repeat(2050) });
    expect(multiByte.length).toBeLessThanOrEqual(4096);
    expect(Buffer.byteLength(multiByte, "utf8")).toBeGreaterThan(4096);

    await expect(
      caller.tarneeb.saveCustomPartner({
        id: "partner-utf8",
        name: "شريك",
        avatarKey: "male",
        genome: multiByte,
        generation: 0,
        stagnantGenerations: 0,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(spy).not.toHaveBeenCalled();
  });

  it.each(["not-json", "{}", "[]", "123", JSON.stringify({ bidBias: "bad" })])(
    "rejects invalid or non-PersonaGenome payload %s with BAD_REQUEST",
    async (genome) => {
      const spy = vi.spyOn(db, "upsertCustomPartner").mockResolvedValue(undefined);
      const caller = appRouter.createCaller(createAuthContext(1));

      await expect(
        caller.tarneeb.saveCustomPartner({
          id: "partner-invalid",
          name: "شريك",
          avatarKey: "male",
          genome,
          generation: 0,
          stagnantGenerations: 0,
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(spy).not.toHaveBeenCalled();
    },
  );

  it("accepts a valid serialized PersonaGenome", async () => {
    const spy = vi.spyOn(db, "upsertCustomPartner").mockResolvedValue(undefined);
    const caller = appRouter.createCaller(createAuthContext(1));
    const genome = JSON.stringify(validGenomeObject());

    await expect(
      caller.tarneeb.saveCustomPartner({
        id: "partner-ok",
        name: "شريك صالح",
        avatarKey: "male",
        genome,
        generation: 2,
        stagnantGenerations: 1,
      }),
    ).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledWith({
      userId: 1,
      id: "partner-ok",
      name: "شريك صالح",
      avatarKey: "male",
      genome,
      generation: 2,
      stagnantGenerations: 1,
    });
  });

  it("maps CustomPartnerOwnershipError to TRPC FORBIDDEN", async () => {
    const OwnershipError = db.CustomPartnerOwnershipError;
    expect(OwnershipError).toBeDefined();
    vi.spyOn(db, "upsertCustomPartner").mockRejectedValueOnce(new OwnershipError());
    const caller = appRouter.createCaller(createAuthContext(2));

    let caught: unknown;
    try {
      await caller.tarneeb.saveCustomPartner({
        id: "partner-1",
        name: "مهاجم",
        avatarKey: "female",
        genome: JSON.stringify(validGenomeObject()),
        generation: 99,
        stagnantGenerations: 0,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(TRPCError);
    expect((caught as TRPCError).code).toBe("FORBIDDEN");
  });
});

describe("upsertCustomPartner ownership enforcement", () => {
  it("inserts a new partner for user 1 and allows user 1 to update it", async () => {
    const { drizzleDb, rows, queries } = createFakeCustomPartnersDb();
    const initial = createPartnerInput({ id: "partner-1", userId: 1, name: "أول", generation: 1 });
    await db.upsertCustomPartner(initial, drizzleDb);

    expect(rows.get("partner-1")).toMatchObject({
      id: "partner-1",
      userId: 1,
      name: "أول",
      generation: 1,
    });
    expect(queries.some((q) => q.sql.toLowerCase().includes("on duplicate key update"))).toBe(false);

    const updatedGenome = JSON.stringify({ ...validGenomeObject(), bidBias: 0.9 });
    await db.upsertCustomPartner(
      createPartnerInput({
        id: "partner-1",
        userId: 1,
        name: "محدث",
        avatarKey: "female",
        genome: updatedGenome,
        generation: 4,
        stagnantGenerations: 2,
      }),
      drizzleDb,
    );

    expect(rows.get("partner-1")).toEqual({
      id: "partner-1",
      userId: 1,
      name: "محدث",
      avatarKey: "female",
      genome: updatedGenome,
      generation: 4,
      stagnantGenerations: 2,
    });
  });

  it("rejects cross-user overwrite with CustomPartnerOwnershipError and leaves owner row intact", async () => {
    const { drizzleDb, rows } = createFakeCustomPartnersDb();
    const ownerRow = createPartnerInput({ id: "partner-1", userId: 1, name: "المالك", generation: 3 });
    await db.upsertCustomPartner(ownerRow, drizzleDb);

    await expect(
      db.upsertCustomPartner(
        createPartnerInput({ id: "partner-1", userId: 2, name: "مستخدم آخر", generation: 99 }),
        drizzleDb,
      ),
    ).rejects.toBeInstanceOf(db.CustomPartnerOwnershipError);

    expect(rows.get("partner-1")).toMatchObject({
      id: "partner-1",
      userId: 1,
      name: "المالك",
      generation: 3,
    });
  });

  it("handles concurrent ER_DUP_ENTRY race for a different user by rejecting without modifying owner row", async () => {
    const { drizzleDb, rows } = createFakeCustomPartnersDb({ hideFirstSelectForId: "partner-race" });
    rows.set("partner-race", {
      id: "partner-race",
      userId: 1,
      name: "المالك الأصلي",
      avatarKey: "male",
      genome: JSON.stringify(validGenomeObject()),
      generation: 5,
      stagnantGenerations: 1,
    });

    await expect(
      db.upsertCustomPartner(
        createPartnerInput({ id: "partner-race", userId: 2, name: "سباق مهاجم", generation: 77 }),
        drizzleDb,
      ),
    ).rejects.toBeInstanceOf(db.CustomPartnerOwnershipError);

    expect(rows.get("partner-race")).toMatchObject({
      userId: 1,
      name: "المالك الأصلي",
      generation: 5,
    });
  });

  it("handles concurrent ER_DUP_ENTRY race for the same user by retrying scoped UPDATE", async () => {
    const { drizzleDb, rows } = createFakeCustomPartnersDb({ hideFirstSelectForId: "partner-self-race" });
    rows.set("partner-self-race", {
      id: "partner-self-race",
      userId: 1,
      name: "النسخة السابقة",
      avatarKey: "male",
      genome: JSON.stringify(validGenomeObject()),
      generation: 1,
      stagnantGenerations: 0,
    });

    const newGenome = JSON.stringify({ ...validGenomeObject(), leadRankBias: 0.4 });
    await db.upsertCustomPartner(
      createPartnerInput({
        id: "partner-self-race",
        userId: 1,
        name: "النسخة الجديدة",
        avatarKey: "female",
        genome: newGenome,
        generation: 2,
        stagnantGenerations: 1,
      }),
      drizzleDb,
    );

    expect(rows.get("partner-self-race")).toEqual({
      id: "partner-self-race",
      userId: 1,
      name: "النسخة الجديدة",
      avatarKey: "female",
      genome: newGenome,
      generation: 2,
      stagnantGenerations: 1,
    });
  });

  it("returns undefined safely when no DB is configured and no override is provided", async () => {
    const previousUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      await expect(db.upsertCustomPartner(createPartnerInput())).resolves.toBeUndefined();
    } finally {
      if (previousUrl !== undefined) process.env.DATABASE_URL = previousUrl;
    }
  });
});
