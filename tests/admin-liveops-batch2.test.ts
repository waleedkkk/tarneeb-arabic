import { readFileSync } from "fs";
import { join } from "path";
import { drizzle } from "drizzle-orm/mysql2";
import type { Pool } from "mysql2";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_GAME_ADMIN_CONFIG,
  gameAdminConfigSchema,
  normalizeGameAdminConfig,
  resolveActiveXpMultiplier,
  type GameAdminEvents,
} from "../shared/game-admin-config";
import type { TrpcContext } from "../server/_core/context";
import {
  adjustProgressionState,
  adjustUserProgression,
  buildSeasonTopSnapshot,
  listLeaderboardSeasons,
  setUserLeaderboardHidden,
  startNewLeaderboardSeason,
} from "../server/admin-db";
import { getGlobalLeaderboard } from "../server/db";
import { appRouter } from "../server/routers";
import { createInitialProgression } from "../lib/tarneeb/progression/state";
import { clampEventMultiplier, matchXp, roundXp } from "../lib/tarneeb/progression/xp";
import type { MatchEvent, RoundEvent } from "../lib/tarneeb/progression/types";

function makeContext(role: "user" | "admin" | null): TrpcContext {
  return {
    user: role
      ? {
          id: 10,
          openId: "test-user",
          username: "player10",
          name: "Test Player",
          email: "test@example.com",
          phone: "+970599123456",
          phoneCountryCode: "PS",
          passwordHash: "scrypt$16384$8$1$secret$hash",
          loginMethod: "local",
          role,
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
        }
      : null,
    req: { protocol: "https", secure: true, headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

function makeRound(overrides: Partial<RoundEvent> = {}): RoundEvent {
  return {
    key: "m1-1-0-0",
    bid: 7,
    bidderTeam: 0,
    madeContract: true,
    tricksTeam0: 7,
    trump: "spades",
    mode: "solo",
    aiLevel: "متوازن",
    at: 1_700_000_000_000,
    ...overrides,
  };
}

function makeMatch(overrides: Partial<MatchEvent> = {}): MatchEvent {
  return {
    matchId: "m1",
    won: true,
    mode: "solo",
    aiLevel: "متوازن",
    at: 1_700_000_000_000,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// قاعدة بيانات MySQL وهمية في الذاكرة تنفّذ SQL المترجم من Drizzle فعلياً
// (النمط نفسه في tests/custom-partner-security.test.ts)، بما فيه المعاملات
// عبر getConnection/begin/commit. تفهم شرط ظهور المتصدرين من نص SQL نفسه:
// إن لم يحمل الاستعلام فلتر leaderboardHidden/status يرجع كل الصفوف،
/// فيفشل الاختبار — أي أن الاختبار يتحقق من الـ SQL لا من منطق JS جانبي.
// ---------------------------------------------------------------------------

type QueryObject = { sql: string; rowsAsArray?: boolean };

interface FakeUser {
  id: number;
  openId: string;
  username: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  phoneCountryCode: string | null;
  passwordHash: string | null;
  loginMethod: string | null;
  role: "user" | "moderator" | "admin";
  status: "active" | "suspended";
  tokenVersion: number;
  leaderboardHidden: number;
  suspendedAt: Date | null;
  suspendedUntil: Date | null;
  suspensionReason: string | null;
  chatMutedUntil: Date | null;
  chatMuteReason: string | null;
  adminNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastSignedIn: Date;
}

interface FakeProgress {
  userId: number;
  data: string;
  totalXp: number;
  updatedAt: number;
}

interface FakeProfile {
  userId: number;
  name: string;
  avatarKey: string;
}

interface FakeSeason {
  id: number;
  name: string;
  startedAt: Date;
  endedAt: Date | null;
  topSnapshotJson: string | null;
  createdBy: number | null;
}

interface FakeAudit {
  id: number;
  actorUserId: number;
  targetUserId: number | null;
  action: string;
  details: string | null;
  createdAt: Date;
}

const USER_COLUMNS = [
  "id",
  "openId",
  "username",
  "name",
  "email",
  "phone",
  "phoneCountryCode",
  "passwordHash",
  "loginMethod",
  "role",
  "status",
  "tokenVersion",
  "leaderboardHidden",
  "suspendedAt",
  "suspendedUntil",
  "suspensionReason",
  "chatMutedUntil",
  "chatMuteReason",
  "adminNotes",
  "createdAt",
  "updatedAt",
  "lastSignedIn",
];

function userToRecord(user: FakeUser): Record<string, unknown> {
  const record: Record<string, unknown> = {};
  for (const col of USER_COLUMNS) record[`users.${col}`] = user[col as keyof FakeUser] ?? null;
  return record;
}

function createFakeLiveOpsDb() {
  const users = new Map<number, FakeUser>();
  const progress = new Map<number, FakeProgress>();
  const profiles = new Map<number, FakeProfile>();
  const seasons: FakeSeason[] = [];
  const audit: FakeAudit[] = [];
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  let nextAuditId = 1;

  const baseUser = (overrides: Partial<FakeUser> & { id: number }): FakeUser => ({
    openId: `user-${overrides.id}`,
    username: `player${overrides.id}`,
    name: `لاعب ${overrides.id}`,
    email: `player${overrides.id}@example.com`,
    phone: null,
    phoneCountryCode: null,
    passwordHash: null,
    loginMethod: "local",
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
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    lastSignedIn: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  });

  users.set(1, baseUser({ id: 1, username: "ahmed1", name: "أحمد الأول" }));
  users.set(2, baseUser({ id: 2, username: "suspended2", name: "موقوف", status: "suspended" }));
  users.set(3, baseUser({ id: 3, username: "hidden3", name: "مخفي", leaderboardHidden: 1 }));
  users.set(4, baseUser({ id: 4, username: "fourth4", name: "رابع" }));
  profiles.set(1, { userId: 1, name: "أحمد", avatarKey: "male" });
  profiles.set(2, { userId: 2, name: "موقوف", avatarKey: "male" });
  profiles.set(3, { userId: 3, name: "مخفي", avatarKey: "male" });
  const progressRow = (userId: number, totalXp: number, updatedAt: number) => ({
    userId,
    data: JSON.stringify({ ...createInitialProgression(), totalXp }),
    totalXp,
    updatedAt,
  });
  progress.set(1, progressRow(1, 100, 1000));
  progress.set(2, progressRow(2, 500, 2000));
  progress.set(3, progressRow(3, 300, 3000));
  progress.set(4, progressRow(4, 50, 4000));
  progress.set(999, progressRow(999, 200, 5000)); // بلا صف مستخدم مطابق (LEFT JOIN)

  function joinedLeaderboardRows(): Array<Record<string, unknown>> {
    const rows: Array<Record<string, unknown>> = [];
    for (const row of progress.values()) {
      const user = users.get(row.userId);
      const profile = profiles.get(row.userId);
      rows.push({
        "player_progress.userId": row.userId,
        "player_progress.totalXp": row.totalXp,
        "player_progress.data": row.data,
        "player_progress.updatedAt": row.updatedAt,
        "player_profiles.name": profile?.name ?? null,
        "player_profiles.avatarKey": profile?.avatarKey ?? null,
        "users.name": user?.name ?? null,
        "users.id": user?.id ?? null,
        "users.status": user?.status ?? null,
        "users.leaderboardHidden": user?.leaderboardHidden ?? null,
      });
    }
    return rows;
  }

  function isVisible(row: Record<string, unknown>): boolean {
    if (row["users.id"] === null || row["users.id"] === undefined) return true;
    return row["users.status"] === "active" && Number(row["users.leaderboardHidden"] ?? 0) === 0;
  }

  /**
   * يحوّل قائمة أعمدة INSERT وقيمها إلى سجل، مستهلكاً بارامتراً واحداً
   * لكل رمز `?` فقط — فـ Drizzle يدرج `default` للأعمدة الافتراضية
   * (مثل `id` و`createdAt`) دون بارامتر مقابل.
   */
  function parseInsert(sql: string, params: unknown[]): Record<string, unknown> {
    const match = sql.match(/insert into\s+`[^`]+`\s*\(([^)]+)\)\s*values\s*\(([^)]+)\)/i);
    if (!match) throw new Error(`Cannot parse INSERT: ${sql}`);
    const cols = match[1].split(",").map((c) => c.replace(/[`\s]/g, ""));
    const tokens = match[2].split(",").map((t) => t.trim());
    const record: Record<string, unknown> = {};
    let paramIndex = 0;
    cols.forEach((col, i) => {
      if (tokens[i] === "?") {
        record[col] = params[paramIndex++] ?? null;
      }
    });
    return record;
  }

  function projectColumns(sql: string, records: Array<Record<string, unknown>>): unknown[][] {
    const match = sql.match(/select\s+(.+?)\s+from\s+/i);
    if (!match) throw new Error(`Cannot parse SELECT columns: ${sql}`);
    const fromMatch = sql.match(/from\s+`([^`]+)`/i);
    const fromTable = fromMatch ? fromMatch[1] : "";
    const columns = match[1].split(",").map((part) => {
      const cleaned = part.trim().replace(/\s+as\s+`[^`]+`$/i, "");
      const qualified = cleaned.match(/^`([^`]+)`\.`([^`]+)`$/);
      if (qualified) return `${qualified[1]}.${qualified[2]}`;
      // `.select()` بلا وسائط يولّد أسماء أعمدة عارية (`id`, `name`, ...)؛
      // تُحلّ نسبةً إلى جدول FROM.
      const bare = cleaned.match(/^`([^`]+)`$/);
      if (bare) return fromTable ? `${fromTable}.${bare[1]}` : bare[1];
      if (/^count\(\*\)$/i.test(cleaned)) return "__count__";
      throw new Error(`Unsupported SELECT column: ${part} in ${sql}`);
    });
    return records.map((record) =>
      columns.map((col) => (col === "__count__" ? records.length : (record[col] ?? null))),
    );
  }

  async function query(queryInput: QueryObject | string, params: unknown[] = []) {
    const sql = typeof queryInput === "string" ? queryInput : queryInput.sql;
    const normalized = sql.replace(/\s+/g, " ").trim().toLowerCase();
    queries.push({ sql, params });

    if (["begin", "commit", "rollback"].includes(normalized)) {
      return [{ insertId: 0, affectedRows: 0 }];
    }
    if (normalized.startsWith("savepoint") || normalized.startsWith("release savepoint") || normalized.startsWith("rollback to savepoint")) {
      return [{ insertId: 0, affectedRows: 0 }];
    }

    if (normalized.startsWith("select ")) {
      if (normalized.includes("from `admin_leaderboard_seasons`")) {
        const rows = [...seasons].sort((a, b) => b.id - a.id).slice(0, Number(params[params.length - 1] ?? 50));
        const records = rows.map((s) => ({
          "admin_leaderboard_seasons.id": s.id,
          "admin_leaderboard_seasons.name": s.name,
          "admin_leaderboard_seasons.startedAt": s.startedAt,
          "admin_leaderboard_seasons.endedAt": s.endedAt,
          "admin_leaderboard_seasons.topSnapshotJson": s.topSnapshotJson,
          "admin_leaderboard_seasons.createdBy": s.createdBy,
        }));
        return [projectColumns(sql, records)];
      }
      if (normalized.includes("from `users`")) {
        const id = Number(params[0]);
        const user = users.get(id);
        if (!user) return [[]];
        return [projectColumns(sql, [userToRecord(user)])];
      }
      if (normalized.includes("from `player_progress`")) {
        if (normalized.includes("count(*)")) {
          const threshold = Number(params[0]);
          let rows = joinedLeaderboardRows().filter((r) => Number(r["player_progress.totalXp"]) > threshold);
          if (normalized.includes("leaderboardhidden")) rows = rows.filter(isVisible);
          return [[[rows.length]]];
        }
        let rows = joinedLeaderboardRows();
        if (normalized.includes("`player_progress`.`userid` = ?")) {
          const userId = Number(params[0]);
          rows = rows.filter((r) => r["player_progress.userId"] === userId);
        } else if (normalized.includes("leaderboardhidden")) {
          rows = rows.filter(isVisible);
        }
        rows.sort((a, b) => {
          const xpDiff = Number(b["player_progress.totalXp"]) - Number(a["player_progress.totalXp"]);
          if (xpDiff !== 0) return xpDiff;
          return Number(a["player_progress.updatedAt"]) - Number(b["player_progress.updatedAt"]);
        });
        const limit = Number(params[params.length - 1] ?? rows.length);
        return [projectColumns(sql, rows.slice(0, limit))];
      }
      if (normalized.includes("from `admin_game_config`")) {
        return [[[1]]];
      }
      throw new Error(`Unsupported SELECT in fake DB: ${sql}`);
    }

    if (normalized.startsWith("insert into `admin_game_config`")) {
      return [{ insertId: 0, affectedRows: 1 }];
    }
    if (normalized.startsWith("insert into `admin_audit_logs`")) {
      const record = parseInsert(sql, params);
      audit.push({
        id: nextAuditId++,
        actorUserId: Number(record.actorUserId),
        targetUserId: record.targetUserId === null ? null : Number(record.targetUserId),
        action: String(record.action),
        details: record.details === null ? null : String(record.details),
        createdAt: new Date(),
      });
      return [{ insertId: nextAuditId - 1, affectedRows: 1 }];
    }
    if (normalized.startsWith("insert into `player_progress`")) {
      const record = parseInsert(sql, params);
      const userId = Number(record.userId);
      progress.set(userId, {
        userId,
        data: String(record.data),
        totalXp: Number(record.totalXp),
        updatedAt: Date.now(),
      });
      return [{ insertId: 0, affectedRows: 1 }];
    }
    if (normalized.startsWith("insert into `admin_leaderboard_seasons`")) {
      const record = parseInsert(sql, params);
      const id = seasons.length > 0 ? Math.max(...seasons.map((s) => s.id)) + 1 : 1;
      seasons.push({
        id,
        name: String(record.name),
        startedAt: (record.startedAt as Date) ?? new Date(),
        endedAt: (record.endedAt as Date | null) ?? null,
        topSnapshotJson: (record.topSnapshotJson as string | null) ?? null,
        createdBy: record.createdBy === null ? null : Number(record.createdBy),
      });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (normalized.startsWith("update `users` set ")) {
      const setMatch = sql.match(/update\s+`users`\s+set\s+`leaderboardhidden`\s*=\s*\?\s+where\s+`users`\.`id`\s*=\s*\?/i);
      if (!setMatch) throw new Error(`Unsupported users UPDATE: ${sql}`);
      const user = users.get(Number(params[1]));
      if (user) user.leaderboardHidden = Number(params[0]);
      return [{ insertId: 0, affectedRows: user ? 1 : 0 }];
    }
    if (normalized.startsWith("update `admin_leaderboard_seasons` set ")) {
      const endedAt = params[0] as Date;
      let affected = 0;
      for (const season of seasons) {
        if (season.endedAt === null) {
          season.endedAt = endedAt;
          affected += 1;
        }
      }
      return [{ insertId: 0, affectedRows: affected }];
    }

    throw new Error(`Unsupported SQL in fake DB: ${sql}`);
  }

  const connection = {
    query,
    execute: query,
    release: () => undefined,
  };
  const client = {
    query,
    execute: query,
    getConnection: async () => connection,
  };
  const drizzleDb = drizzle(client as unknown as Pool);
  return { drizzleDb, users, progress, profiles, seasons, audit, queries };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("LiveOps batch 2 — resolveActiveXpMultiplier", () => {
  const window: GameAdminEvents = {
    xpMultiplier: 2,
    label: "سهرة الجمعة",
    startsAt: "2026-12-25T18:00:00.000Z",
    endsAt: "2026-12-25T23:59:59.000Z",
  };
  const inside = Date.parse("2026-12-25T20:00:00.000Z");

  it("يعيد المضاعف والتسمية داخل النافذة الزمنية فقط", () => {
    expect(resolveActiveXpMultiplier(window, inside)).toEqual({
      multiplier: 2,
      label: "سهرة الجمعة",
      active: true,
    });
    expect(resolveActiveXpMultiplier(window, Date.parse("2026-12-25T17:59:59.000Z"))).toEqual({
      multiplier: 1,
      label: null,
      active: false,
    });
    expect(resolveActiveXpMultiplier(window, Date.parse("2026-12-26T00:00:00.000Z"))).toEqual({
      multiplier: 1,
      label: null,
      active: false,
    });
  });

  it("يعيد 1 عند xpMultiplier === 1 وبلا حدود زمنية، ويصمد أمام بيانات تالفة", () => {
    expect(
      resolveActiveXpMultiplier({ ...window, xpMultiplier: 1 }, inside).active,
    ).toBe(false);
    expect(
      resolveActiveXpMultiplier(
        { xpMultiplier: 1.5, label: "", startsAt: null, endsAt: null },
        inside,
      ),
    ).toEqual({ multiplier: 1.5, label: null, active: true });
    expect(resolveActiveXpMultiplier(null as unknown as GameAdminEvents, inside)).toEqual({
      multiplier: 1,
      label: null,
      active: false,
    });
    expect(
      resolveActiveXpMultiplier({ xpMultiplier: 3, label: "x", startsAt: null, endsAt: null } as unknown as GameAdminEvents, inside).multiplier,
    ).toBe(1);
  });
});

describe("LiveOps batch 2 — normalizeGameAdminConfig مع events", () => {
  it("يكمّل إعدادات قديمة بلا events بقيم آمنة ويقبله المخطط", () => {
    const legacy = { features: {}, defaults: {} };
    const normalized = normalizeGameAdminConfig(legacy);
    expect(normalized.events).toEqual(DEFAULT_GAME_ADMIN_CONFIG.events);
    expect(gameAdminConfigSchema.safeParse(normalized).success).toBe(true);
    expect(gameAdminConfigSchema.safeParse(DEFAULT_GAME_ADMIN_CONFIG).success).toBe(true);
  });

  it("يحافظ على فعالية صالحة ويصحح القيم غير الصالحة", () => {
    const normalized = normalizeGameAdminConfig({
      events: {
        xpMultiplier: 2,
        label: "  سهرة الجمعة  ",
        startsAt: "not-a-date",
        endsAt: "2026-12-25T23:59:59Z",
      },
    });
    expect(normalized.events.xpMultiplier).toBe(2);
    expect(normalized.events.label).toBe("سهرة الجمعة");
    expect(normalized.events.startsAt).toBeNull();
    expect(normalized.events.endsAt).toBe("2026-12-25T23:59:59.000Z");
    expect(gameAdminConfigSchema.safeParse(normalized).success).toBe(true);

    const bad = normalizeGameAdminConfig({ events: { xpMultiplier: 3, label: "x" } });
    expect(bad.events.xpMultiplier).toBe(1);
  });
});

describe("LiveOps batch 2 — roundXp و matchXp مع مضاعف الفعالية", () => {
  it("تحافظ على نتائجها السابقة تماماً عند eventMultiplier = 1", () => {
    expect(roundXp(makeRound({ bid: 7, bidderTeam: 0, madeContract: true, aiLevel: "متوازن" }))).toBe(25);
    expect(roundXp(makeRound({ bid: 13, bidderTeam: 0, madeContract: true, aiLevel: "خبير" }))).toBe(75);
    expect(matchXp(makeMatch({ won: true, aiLevel: "متوازن" }))).toBe(62);
    expect(matchXp(makeMatch({ won: false }))).toBe(0);
  });

  it("تضاعف بدقة عند ×2 وتثبّت المضاعف في [1, 2]", () => {
    expect(roundXp(makeRound({ bid: 7, bidderTeam: 0, madeContract: true, aiLevel: "متوازن" }), 2)).toBe(50);
    expect(matchXp(makeMatch({ won: true, aiLevel: "متوازن" }), 2)).toBe(125);
    expect(roundXp(makeRound(), 1.5)).toBe(37);
    expect(clampEventMultiplier(5)).toBe(2);
    expect(clampEventMultiplier(0.5)).toBe(1);
    expect(clampEventMultiplier(Number.NaN)).toBe(1);
    expect(clampEventMultiplier("x")).toBe(1);
    expect(roundXp(makeRound(), 99)).toBe(roundXp(makeRound(), 2));
  });
});

describe("LiveOps batch 2 — getGlobalLeaderboard يستبعد الموقوفين والمخفيين", () => {
  it("يعرض الظاهرين فقط مرتبين، ويبقي صفوفاً بلا حساب مستخدم", async () => {
    const fake = createFakeLiveOpsDb();
    const board = await getGlobalLeaderboard(25, null, fake.drizzleDb as never);
    expect(board.available).toBe(true);
    expect(board.entries.map((e) => e.totalXp)).toEqual([200, 100, 50]);
    expect(board.entries[0]?.displayName).toBe("لاعب طرنيب");
    expect(board.entries[1]?.displayName).toBe("أحمد");
    expect(board.entries[2]?.displayName).toBe("رابع");
    expect(board.entries.map((e) => e.rank)).toEqual([1, 2, 3]);
    // الـ SQL المرسل فعلاً يحمل فلتر الظهور (لولاه لظهر الموقوف والمخفي).
    expect(fake.queries.some((q) => q.sql.toLowerCase().includes("leaderboardhidden"))).toBe(true);
  });

  it("يحسب ترتيب اللاعب نفسه بين الظاهرين فقط", async () => {
    const fake = createFakeLiveOpsDb();
    const board = await getGlobalLeaderboard(25, 1, fake.drizzleDb as never);
    expect(board.myEntry?.rank).toBe(2);
    expect(board.myEntry?.totalXp).toBe(100);
  });
});

describe("LiveOps batch 2 — adjustProgressionState النقي", () => {
  it("يمنح ويعيّن ويصفّر دون مساس الأوسمة والإطارات", () => {
    const base = { ...createInitialProgression(), totalXp: 100, avatarFrame: "gold" as const };
    const granted = adjustProgressionState(base, "grant_xp", 50);
    expect(granted).toMatchObject({ beforeXp: 100, afterXp: 150 });
    expect(granted.state.totalXp).toBe(150);
    expect(granted.state.avatarFrame).toBe("gold");

    const set = adjustProgressionState(base, "set_xp", 777);
    expect(set).toMatchObject({ beforeXp: 100, afterXp: 777 });

    const reset = adjustProgressionState(
      { ...base, day: { key: "2026-12-24", xp: 40, challenges: [{ id: "play-3", progress: 1, completed: false }] } },
      "reset",
    );
    expect(reset).toMatchObject({ beforeXp: 100, afterXp: 0 });
    expect(reset.state.day?.xp).toBe(0);
    expect(reset.state.avatarFrame).toBe("gold");
    expect(reset.state.day?.challenges).toHaveLength(1);
  });

  it("يرفض المنح بلا قيمة ويثبّت عند سقف MAX_TOTAL_XP", () => {
    const base = { ...createInitialProgression(), totalXp: 9_999_999 };
    expect(() => adjustProgressionState(base, "grant_xp")).toThrow();
    expect(adjustProgressionState(base, "grant_xp", 100_000).afterXp).toBe(10_000_000);
  });
});

describe("LiveOps batch 2 — دوال الإدارة مع قاعدة بيانات وهمية", () => {
  it("setUserLeaderboardHidden يخفي ويعيد الإظهار مع تدقيق، ويتجاهل عدم التغيير", async () => {
    const fake = createFakeLiveOpsDb();
    const hidden = await setUserLeaderboardHidden(10, 1, true, fake.drizzleDb as never);
    expect(hidden).toEqual({ id: 1, leaderboardHidden: 1 });
    expect(fake.users.get(1)?.leaderboardHidden).toBe(1);
    expect(fake.audit).toHaveLength(1);
    expect(fake.audit[0]?.action).toBe("user.leaderboard_visibility_changed");
    expect(JSON.parse(fake.audit[0]?.details ?? "{}")).toMatchObject({ hidden: true });

    const noop = await setUserLeaderboardHidden(10, 1, true, fake.drizzleDb as never);
    expect(noop).toEqual({ id: 1, leaderboardHidden: 1 });
    expect(fake.audit).toHaveLength(1); // بلا صف تدقيق ثانٍ لعدم التغيير

    await setUserLeaderboardHidden(10, 1, false, fake.drizzleDb as never);
    expect(fake.users.get(1)?.leaderboardHidden).toBe(0);
    await expect(
      setUserLeaderboardHidden(10, 404, true, fake.drizzleDb as never),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("adjustUserProgression يمنح ويسجّل beforeXp/afterXp والسبب في التدقيق", async () => {
    const fake = createFakeLiveOpsDb();
    const res = await adjustUserProgression(
      10,
      { userId: 1, mode: "grant_xp", amount: 50, reason: "تعويض عن خطأ تقني" },
      fake.drizzleDb as never,
    );
    expect(res).toEqual({ id: 1, beforeXp: 100, afterXp: 150, totalXp: 150 });
    expect(fake.progress.get(1)?.totalXp).toBe(150);
    const details = JSON.parse(fake.audit[0]?.details ?? "{}");
    expect(fake.audit[0]?.action).toBe("user.progression_adjusted");
    expect(details).toMatchObject({ beforeXp: 100, afterXp: 150, reason: "تعويض عن خطأ تقني" });

    const reset = await adjustUserProgression(
      10,
      { userId: 1, mode: "reset", reason: "تصفير اختبار" },
      fake.drizzleDb as never,
    );
    expect(reset.afterXp).toBe(0);
    expect(fake.progress.get(1)?.totalXp).toBe(0);
    // التصفير لم يحذف صف التقدم ولا بياناته الأخرى.
    const parsed = JSON.parse(fake.progress.get(1)?.data ?? "{}");
    expect(parsed.schemaVersion).toBe(1);
    await expect(
      adjustUserProgression(10, { userId: 404, mode: "grant_xp", amount: 10, reason: "x" }, fake.drizzleDb as never),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("adjustUserProgression ينشئ صف تقدم عند غيابه ويتجاوز بيانات تالفة", async () => {
    const fake = createFakeLiveOpsDb();
    fake.progress.delete(4);
    const created = await adjustUserProgression(
      10,
      { userId: 4, mode: "grant_xp", amount: 25, reason: "منح أول" },
      fake.drizzleDb as never,
    );
    expect(created).toMatchObject({ beforeXp: 0, afterXp: 25 });
    expect(fake.progress.get(4)?.totalXp).toBe(25);

    fake.progress.set(4, { userId: 4, data: "not-json", totalXp: 999, updatedAt: 1 });
    const recovered = await adjustUserProgression(
      10,
      { userId: 4, mode: "set_xp", amount: 40, reason: "إصلاح" },
      fake.drizzleDb as never,
    );
    expect(recovered).toMatchObject({ beforeXp: 0, afterXp: 40 });
  });

  it("startNewLeaderboardSeason يؤرشف أعلى 25 الظاهرين دون حذف أي تقدّم", async () => {
    const fake = createFakeLiveOpsDb();
    fake.seasons.push({
      id: 1,
      name: "الموسم الأول",
      startedAt: new Date("2026-12-01T00:00:00Z"),
      endedAt: null,
      topSnapshotJson: "[]",
      createdBy: 10,
    });
    const season = await startNewLeaderboardSeason(10, "موسم رمضان", fake.drizzleDb as never);
    expect(season.id).toBeGreaterThan(0);
    expect(season.name).toBe("موسم رمضان");
    expect(season.endedAt).toBeNull();
    expect(season.topSnapshot.map((e) => e.totalXp)).toEqual([200, 100, 50]);
    expect(season.topSnapshot[0]).toEqual({ rank: 1, displayName: "لاعب طرنيب", totalXp: 200 });
    // لا بريد ولا هاتف في اللقطة أبداً.
    expect(JSON.stringify(season.topSnapshot)).not.toContain("@example.com");
    // الموسم السابق أُغلق، والتقدم التراكمي لم يُمس.
    expect(fake.seasons.find((s) => s.id === 1)?.endedAt).not.toBeNull();
    expect(fake.progress.get(1)?.totalXp).toBe(100);
    expect(fake.progress.get(2)?.totalXp).toBe(500);
    expect(fake.audit.some((a) => a.action === "leaderboard.season_started")).toBe(true);

    const listed = await listLeaderboardSeasons(10, fake.drizzleDb as never);
    expect(listed[0]?.id).toBe(season.id);
    expect(listed[0]?.topSnapshot).toHaveLength(3);
    expect(listed.map((s) => s.id)).toEqual([season.id, 1]);
    expect(buildSeasonTopSnapshot([{ rank: 1, displayName: "أ", totalXp: 5 }])).toEqual([
      { rank: 1, displayName: "أ", totalXp: 5 },
    ]);
  });
});

describe("LiveOps batch 2 — إجراءات tRPC: الصلاحيات والتحقق", () => {
  it("يرفض المجهولين وغير المشرفين على كل إجراءات الدفعة 2", async () => {
    for (const caller of [
      appRouter.createCaller(makeContext("user")),
      appRouter.createCaller(makeContext(null)),
    ]) {
      await expect(
        caller.admin.setUserLeaderboardHidden({ userId: 2, hidden: true }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.admin.adjustUserProgression({ userId: 2, mode: "grant_xp", amount: 10, reason: "x" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(caller.admin.listLeaderboardSeasons({})).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.admin.startNewLeaderboardSeason({ name: "موسم" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("يرفض المدخلات غير الصالحة بـ BAD_REQUEST قبل لمس قاعدة البيانات", async () => {
    const caller = appRouter.createCaller(makeContext("admin"));
    await expect(
      caller.admin.adjustUserProgression({ userId: 2, mode: "grant_xp", amount: -5, reason: "x" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.admin.adjustUserProgression({ userId: 2, mode: "grant_xp", amount: 100_001, reason: "x" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.admin.adjustUserProgression({ userId: 2, mode: "grant_xp", reason: "x" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.admin.adjustUserProgression({ userId: 2, mode: "set_xp", amount: 10, reason: "   " }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.admin.startNewLeaderboardSeason({ name: "   " })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(
      caller.admin.startNewLeaderboardSeason({ name: "م".repeat(81) }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.admin.listLeaderboardSeasons({ limit: 0 })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });

  it("يعيد خطأ قاعدة بيانات غير متاحة عند غياب DATABASE_URL لمشرف", async () => {
    const caller = appRouter.createCaller(makeContext("admin"));
    await expect(caller.admin.listLeaderboardSeasons({})).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });
  });

  it("getPublicConfig يحافظ على features وdefaults ويضيف events في المستوى الأعلى", async () => {
    const { setGameAdminConfigCacheForTests, invalidateGameAdminConfigCache } = await import(
      "../server/admin-db"
    );
    const config = {
      ...DEFAULT_GAME_ADMIN_CONFIG,
      events: { xpMultiplier: 2 as const, label: "سهرة الجمعة", startsAt: null, endsAt: null },
    };
    setGameAdminConfigCacheForTests(config, 7);
    try {
      const caller = appRouter.createCaller(makeContext(null));
      const res = await caller.tarneeb.getPublicConfig();
      expect(res.features).toEqual(DEFAULT_GAME_ADMIN_CONFIG.features);
      expect(res.defaults).toEqual(DEFAULT_GAME_ADMIN_CONFIG.defaults);
      expect(res.events).toEqual(config.events);
      expect(res.version).toBe(7);
    } finally {
      invalidateGameAdminConfigCache();
    }
  });
});

describe("LiveOps batch 2 — الترحيل 0008 إضافي", () => {
  it("ينشئ جدول المواسم وعمود الإخفاء بلا أي DROP", () => {
    const sql = readFileSync(join(process.cwd(), "drizzle/0008_admin_liveops_seasons.sql"), "utf8");
    expect(sql).toContain("CREATE TABLE `admin_leaderboard_seasons`");
    expect(sql).toContain("ADD `leaderboardHidden`");
    expect(sql).not.toMatch(/DROP\s+TABLE/i);
    expect(sql).not.toMatch(/DROP\s+COLUMN/i);
    const journal = JSON.parse(
      readFileSync(join(process.cwd(), "drizzle/meta/_journal.json"), "utf8"),
    ) as { entries: Array<{ tag: string }> };
    expect(journal.entries.some((e) => e.tag === "0008_admin_liveops_seasons")).toBe(true);
  });

  it("مصدر بطاقة التقدم يعرض شارة الفعالية الذهبية من xpEvent", () => {
    const card = readFileSync(join(process.cwd(), "components/tarneeb/progression-card.tsx"), "utf8");
    expect(card).toContain("xpEvent");
    expect(card).toContain("مضاعف خبرة");
    expect(card).toContain("eventPill");
  });
});
