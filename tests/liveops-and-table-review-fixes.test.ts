import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseBlockedWordsDraft,
  parseDraftIntInRange,
} from "../shared/game-admin-config";
import {
  createInitialProgression,
  mergeProgression,
  type ProgressionState,
} from "../lib/tarneeb/progression/state";
import { ProgressionStateSchema } from "../lib/tarneeb/progression/schema";
import { normalizeProgression } from "../lib/tarneeb/progression/storage";
import { adjustProgressionState, closeActiveRoom } from "../server/admin-db";
import { ShortCodeDirectory } from "../server/game/short-code-directory";
import { createLanRoomRegistration, LanRoomStore } from "../server/game/lan-room-gateway";
import { createRtcRoomRegistration, RtcSignalingServer, RtcSignalingStore } from "../server/game/rtc-signaling-server";
import { appRouter } from "../server/routers";
import * as db from "../server/db";
import type { DbClient } from "../server/db";
import type { TrpcContext } from "../server/_core/context";

const ROOT = resolve(__dirname, "..");

function readRepoFile(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), "utf8");
}

function makeAuthCtx(userId = 7): TrpcContext {
  return {
    user: {
      id: userId,
      openId: `open-${userId}`,
      username: `u${userId}`,
      email: `u${userId}@example.com`,
      name: `Player ${userId}`,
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
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

function makeProgression(patch: Partial<ProgressionState> = {}): ProgressionState {
  return {
    ...createInitialProgression(),
    totalXp: 500,
    seededAt: 1_700_000_000_000,
    lastActiveDay: "2026-12-25",
    streak: 2,
    bestStreak: 4,
    day: {
      key: "2026-12-25",
      xp: 90,
      challenges: [{ id: "play-3", progress: 2, completed: false }],
    },
    week: {
      key: "W-2026-12-19",
      challenge: { id: "w-win-3", progress: 1, completed: false },
    },
    countedRoundKeys: ["r1"],
    countedMatchIds: ["m1"],
    bests: {
      bestBidMade: 9,
      bestRoundWinStreak: 3,
      currentRoundWinStreak: 1,
      mostXpInDay: 90,
    },
    ...patch,
  };
}

function makeFakeAuditDb() {
  const auditRows: Array<Record<string, unknown>> = [];
  const fakeDb = {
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
  return { db: fakeDb, auditRows };
}

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.EXPOSE_TRPC_STACK;
});

describe("Review fixes — clean non-cluttered table and round result", () => {
  it("shows turnHint in every human turn (not only empty table) and keeps the table uncluttered", () => {
    // القيد القديم `plays.length === 0 && humanTurn` جعل لافتة الدور تغيب
    // في دور متابعة (ج1 لمّة 8 في المباراة 4) رغم أن الدور دور اللاعب —
    // اللافتة الآن نص نقي من الحالة في كل دور بشري، داخل حزمة سفلية
    // مشتركة مع الإشعار، دون أي عنصر من عناصر الازدحام المزالة.
    const src = readRepoFile("components/tarneeb/table.tsx");
    expect(src).toContain("const turnHint = getHumanTurnHint(state);");
    expect(src).toContain("{turnHint ? (");
    expect(src).not.toContain("state.trick.plays.length === 0 && humanTurn");
    expect(src).toContain("styles.tableBottomBannerStack");
    expect(src).not.toContain("prevTrickCaption");
    expect(src).not.toContain("trickNumberPill");
    expect(src).not.toContain("humanTurnPill");
    expect(src).not.toContain("highlightedCardIds");

    const turnStyle = src.match(/turnHintFar:\s*\{[^}]+\}/)?.[0] ?? "";
    const noticeStyle = src.match(/trickAdvanceNotice:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(turnStyle).not.toContain('position: "absolute"');
    expect(noticeStyle).not.toContain('position: "absolute"');

    const cardSrc = readRepoFile("components/tarneeb/card.tsx");
    expect(cardSrc).not.toContain("highlightedCard");

    const indexSrc = readRepoFile("app/(tabs)/index.tsx");
    expect(indexSrc).not.toContain("roundBubbleCard");
  });
});

describe("Review fixes — admin draft parsing helpers", () => {
  it("parses blocked words across newlines, English commas, Arabic commas, and multi-word phrases", () => {
    const raw = "كلمة أولى,\n  كلمة ثانية ، عبارة من كلمتين  \n\n\n";
    expect(parseBlockedWordsDraft(raw)).toEqual([
      "كلمة أولى",
      "كلمة ثانية",
      "عبارة من كلمتين",
    ]);

    const overlong = "أ".repeat(41);
    expect(parseBlockedWordsDraft(`صالح\n${overlong}`)).toEqual(["صالح"]);

    const many = Array.from({ length: 230 }, (_, i) => `كلمة${i}`).join("\n");
    expect(parseBlockedWordsDraft(many)).toHaveLength(200);
  });

  it("parses bounded ints strictly without silent clamping", () => {
    expect(parseDraftIntInRange("1500", 500, 15_000)).toBe(1500);
    expect(parseDraftIntInRange(" 500 ", 500, 15_000)).toBe(500);
    expect(parseDraftIntInRange("150", 500, 15_000)).toBeNull();
    expect(parseDraftIntInRange("20000", 500, 15_000)).toBeNull();
    expect(parseDraftIntInRange("", 1, 1000)).toBeNull();
    expect(parseDraftIntInRange("12.5", 1, 1000)).toBeNull();
    expect(parseDraftIntInRange("abc", 1, 1000)).toBeNull();
  });

  it("binds admin numeric and blocked-words inputs to draft states", () => {
    const src = readRepoFile("admin-web/src/tabs/GameConfigTab.tsx");
    expect(src).toContain("value={blockedWordsDraft}");
    expect(src).toContain("value={maxRoomsDraft}");
    expect(src).toContain("value={shortCodeTtlDraft}");
    expect(src).toContain("value={chatMinIntervalDraft}");
    expect(src).toContain("value={chatMaxWindowDraft}");
    expect(src).toContain("يُطبَّق عمر الرمز الجديد فورًا على كل غرفة جديدة تُنشأ.");
    expect(src).not.toContain("updateLimitNumber(");
    expect(src).not.toContain("updateBlockedWordsText(");
  });
});

describe("Review fixes — progression adminRevision sync guard", () => {
  it("increments adminRevision only on reset and downward set_xp", () => {
    const base = makeProgression({ totalXp: 500 });

    const granted = adjustProgressionState(base, "grant_xp", 100);
    expect(granted.afterXp).toBe(600);
    expect(granted.state.adminRevision).toBeUndefined();

    const raised = adjustProgressionState(base, "set_xp", 800);
    expect(raised.afterXp).toBe(800);
    expect(raised.state.adminRevision).toBeUndefined();

    const lowered = adjustProgressionState(base, "set_xp", 150);
    expect(lowered.afterXp).toBe(150);
    expect(lowered.state.adminRevision).toBe(1);

    const reset = adjustProgressionState(lowered.state, "reset");
    expect(reset.afterXp).toBe(0);
    expect(reset.state.adminRevision).toBe(2);
  });

  it("honors higher adminRevision over higher totalXp in mergeProgression", () => {
    const staleClient = makeProgression({ totalXp: 900, countedRoundKeys: ["old"] });
    const adminReset = makeProgression({
      totalXp: 0,
      day: { key: "2026-12-25", xp: 0, challenges: [{ id: "play-3", progress: 0, completed: false }] },
      bests: { bestBidMade: 0, bestRoundWinStreak: 0, currentRoundWinStreak: 0, mostXpInDay: 0 },
      countedRoundKeys: [],
      adminRevision: 1,
    });

    const mergedPull = mergeProgression(staleClient, adminReset);
    expect(mergedPull.totalXp).toBe(0);
    expect(mergedPull.adminRevision).toBe(1);

    const mergedPush = mergeProgression(staleClient, adminReset);
    expect(mergedPush.totalXp).toBe(0);
    expect(mergedPush.adminRevision).toBe(1);

    const sameRevA = makeProgression({ totalXp: 120, adminRevision: 2 });
    const sameRevB = makeProgression({ totalXp: 240, adminRevision: 2 });
    const mergedSame = mergeProgression(sameRevA, sameRevB);
    expect(mergedSame.totalXp).toBe(240);
    expect(mergedSame.adminRevision).toBe(2);
  });

  it("validates and preserves adminRevision through schema and storage normalization", () => {
    const withRev = makeProgression({ adminRevision: 3 });
    expect(ProgressionStateSchema.safeParse(withRev).success).toBe(true);
    expect(normalizeProgression(withRev)?.adminRevision).toBe(3);

    const zeroRev = makeProgression({ adminRevision: 0 });
    expect(normalizeProgression(zeroRev)?.adminRevision).toBeUndefined();
  });

  it("caps spoofed client adminRevision in tarneeb.saveProgress and preserves admin reset", async () => {
    const serverReset = makeProgression({ totalXp: 0, adminRevision: 1 });
    vi.spyOn(db, "getPlayerProgress").mockResolvedValue({
      userId: 7,
      data: JSON.stringify(serverReset),
      totalXp: 0,
      updatedAt: new Date(),
    });
    let savedPayload: ProgressionState | null = null;
    vi.spyOn(db, "upsertPlayerProgress").mockImplementation(async (input) => {
      savedPayload = JSON.parse(input.data) as ProgressionState;
    });

    const caller = appRouter.createCaller(makeAuthCtx(7));
    const spoofed = makeProgression({ totalXp: 9999, adminRevision: 99 });
    const result = await caller.tarneeb.saveProgress({ data: JSON.stringify(spoofed) });

    expect(result.totalXp).toBe(0);
    expect(savedPayload).not.toBeNull();
    expect(savedPayload!.totalXp).toBe(0);
    expect(savedPayload!.adminRevision).toBe(1);
  });

  it("strips client-invented adminRevision when no existing server row exists", async () => {
    vi.spyOn(db, "getPlayerProgress").mockResolvedValue(undefined);
    let savedPayload: ProgressionState | null = null;
    vi.spyOn(db, "upsertPlayerProgress").mockImplementation(async (input) => {
      savedPayload = JSON.parse(input.data) as ProgressionState;
    });

    const caller = appRouter.createCaller(makeAuthCtx(8));
    const invented = makeProgression({ totalXp: 350, adminRevision: 5 });
    const result = await caller.tarneeb.saveProgress({ data: JSON.stringify(invented) });

    expect(result.totalXp).toBe(350);
    expect(savedPayload).not.toBeNull();
    expect(savedPayload!.adminRevision).toBeUndefined();
  });
});

describe("Review fixes — MaintenanceGate, LevelUpModal, leaderboard, Banner, parity, and tRPC stack", () => {
  it("guards MaintenanceGate against flash and provides an admin sign-in modal escape hatch", () => {
    const src = readRepoFile("components/tarneeb/maintenance-gate.tsx");
    expect(src).toContain('pathname !== "/admin" && isAdmin === null');
    expect(src).toContain("ActivityIndicator");
    expect(src).toContain("دخول المشرف");
    expect(src).toContain("AdminMaintenanceAuthModal");
    expect(src).toContain('registrationEnabled={false}');
    expect(src).toContain("هذا الحساب لا يملك صلاحية المشرف.");
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("mounts LevelUpModal on Home and Bidding, but not on RoundResult", () => {
    const src = readRepoFile("app/(tabs)/index.tsx");
    const homeSlice = src.slice(src.indexOf('if (state.phase === "home")'), src.indexOf('if (state.phase === "bidding")'));
    const biddingSlice = src.slice(src.indexOf('if (state.phase === "bidding")'), src.indexOf('if (state.phase === "trump")'));
    const resultSlice = src.slice(src.indexOf('function RoundResult('), src.indexOf("function CardFan"));

    expect(homeSlice).toContain("<LevelUpModal />");
    expect(biddingSlice).toContain("<LevelUpModal />");
    expect(resultSlice).not.toContain("<LevelUpModal />");
  });

  it("applies leaderboardVisibilityCondition() to the myEntry fallback query in server/db.ts", () => {
    const src = readRepoFile("server/db.ts");
    const myEntryBlock = src.slice(src.indexOf("if (!myEntry && currentUserId"), src.indexOf("if (mine.length > 0)"));
    expect(myEntryBlock).toContain("leaderboardVisibilityCondition()");
  });

  it("supports live shortCodeTtlMinutes override and revokes short codes in closeActiveRoom", async () => {
    let now = 1_000_000;
    const dir = new ShortCodeDirectory({ ttlMs: 30 * 60_000, now: () => now });
    const lanStore = new LanRoomStore({ now: () => now });
    const lanReg = createLanRoomRegistration(lanStore, {
      gatewayUrl: "wss://example.com/ws/lan/v2",
      shortCodes: dir,
      shortCodeTtlMs: 5 * 60_000,
    });
    expect(lanReg.joinCode).toBeTruthy();
    expect(dir.resolve(lanReg.joinCode!)).not.toBeNull();
    now += 6 * 60_000;
    expect(dir.resolve(lanReg.joinCode!)).toBeNull();

    // Active LAN room + code revoked on closeActiveRoom
    const lanDir = new ShortCodeDirectory({ now: () => now });
    const activeLan = createLanRoomRegistration(lanStore, {
      gatewayUrl: "wss://example.com/ws/lan/v2",
      shortCodes: lanDir,
    });
    expect(activeLan.joinCode).toBeTruthy();
    const { db: fakeDb } = makeFakeAuditDb();
    await closeActiveRoom(1, { kind: "lan", roomId: activeLan.roomId, reason: "مراجعة" }, fakeDb, {
      lanRoomStore: lanStore,
      lanShortCodes: lanDir,
    });
    expect(lanDir.resolve(activeLan.joinCode!)).toBeNull();

    // Active RTC room + code revoked on closeActiveRoom
    const rtcStore = new RtcSignalingStore({ now: () => now });
    rtcStore.join("rtc-room-1", "host-1", "host", "secret-1234567890", "sock-1");
    const rtcDir = new ShortCodeDirectory({ now: () => now });
    const rtcReg = createRtcRoomRegistration({
      signalingUrl: "wss://example.com/ws/rtc/v2",
      roomId: "rtc-room-1",
      hostPeerId: "host-1",
      secret: "secret-1234567890",
      directory: rtcDir,
    });
    expect(rtcReg.joinCode).toBeTruthy();
    const fakeRtcServer = {
      listActiveRooms: () => rtcStore.listActiveRooms(),
      forceCloseRoom: (id: string, msg: string) => rtcStore.forceCloseRoom(id, msg),
      roomCount: rtcStore.roomCount,
    } as unknown as RtcSignalingServer;
    await closeActiveRoom(1, { kind: "rtc", roomId: "rtc-room-1", reason: "مراجعة" }, fakeDb, {
      rtcServer: fakeRtcServer,
      rtcShortCodes: rtcDir,
    });
    expect(rtcDir.resolve(rtcReg.joinCode!)).toBeNull();
  });

  it("ignores saved dismissedId when announcement.dismissible is false", () => {
    const src = readRepoFile("components/tarneeb/announcement-banner.tsx");
    expect(src).toContain("if (announcement.dismissible && dismissedId === announcement.id) return null;");
  });

  it("passes registrationEnabled through account.tsx and MembershipCard", () => {
    const src = readRepoFile("app/(tabs)/account.tsx");
    expect(src).toContain("useRemoteGameConfig()");
    expect(src).toContain("registrationEnabled={registrationEnabled}");
    expect(src).toContain("التسجيل موقوف مؤقتًا من الإدارة");
  });

  it("tracks live chat moderation limits inside legacy LAN chat limiter", () => {
    const src = readRepoFile("lib/tarneeb/local-room-context.tsx");
    expect(src).toContain("getLegacyChatLimiter");
    expect(src).toContain("legacyChatLimiterKeyRef");
    expect(src).not.toContain("legacyChatLimiterRef.current.allow(");
  });

  it("strips stack traces in tRPC errorFormatter by default", () => {
    const src = readRepoFile("server/_core/trpc.ts");
    expect(src).toContain("errorFormatter(");
    expect(src).toContain("EXPOSE_TRPC_STACK");
    expect(src).toContain("stack: _omittedStack");
  });
});
