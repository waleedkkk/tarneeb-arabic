/**
 * اختبارات الدفعة 3 — LiveOps V3 (§5 من الخطة):
 * مراقبة الغرف المباشرة وحدودها وضبط دردشة الأصدقاء.
 *
 * التغطية:
 * - normalizeArabicForFilter / filterBlockedChatWords (تشكيل، تطويل،
 *   تبديل أ/إ/آ وة/ه وى/ي، وبلا إنذارات خاطئة على كلمات نظيفة).
 * - مخطط limits/moderation والتطبيع (رفض/تثبيت القيم خارج النطاق).
 * - listActiveRooms / forceCloseRoom في المخازن الثلاثة (بلا تسريب
 *   reconnectToken/IP/أسرار) + تجميع admin-db + عدّ الغرف والحد.
 * - closeActiveRoom: NOT_FOUND بلا قاعدة بيانات، ونجاح مع تدقيق
 *   `room.closed` عبر قاعدة تدقيق وهمية صغيرة، ورفض السبب الفارغ.
 * - إجراءات tRPC: FORBIDDEN لغير المشرفين؛ وlistActiveRooms للمشرف
 *   بلا قاعدة بيانات (قوائم فارغة عند غياب البنية الحية).
 * - فلتر الدردشة في RoomSession (مضيف يرفض رسالة محظورة من ضيف،
 *   ويمرر النظيفة؛ وsendChat يرفض المحظورة).
 * - ShortCodeDirectory.codeForRoomId.
 */
import { describe, expect, it } from "vitest";

import {
  DEFAULT_GAME_ADMIN_CONFIG,
  gameAdminConfigSchema,
  normalizeGameAdminConfig,
} from "../shared/game-admin-config";
import {
  CHAT_BLOCKED_MESSAGE,
  filterBlockedChatWords,
  normalizeArabicForFilter,
  resolveChatModeration,
} from "../lib/tarneeb/room-chat";
import { RoomManager } from "../server/game/room-manager";
import { LanRoomStore } from "../server/game/lan-room-gateway";
import { RtcSignalingStore } from "../server/game/rtc-signaling-server";
import { ShortCodeDirectory } from "../server/game/short-code-directory";
import {
  ROOM_CLOSED_MESSAGE,
  isRoomLimitReached,
} from "../server/game/active-rooms";
import {
  closeActiveRoom,
  countActiveRooms,
  listActiveRooms,
} from "../server/admin-db";
import type { DbClient } from "../server/db";
import type { TrpcContext } from "../server/_core/context";
import { appRouter } from "../server/routers";
import { createRoomSession } from "../lib/tarneeb/network/room-session";
import { makeRoomEnvelope, type RoomEnvelope } from "../lib/tarneeb/network/protocol-v2";
import type { RoomTransport, RoomTransportHandlers } from "../lib/tarneeb/network/room-transport";
import type { Seat } from "../lib/tarneeb/types";

const BLOCKED = ["كلب", "غبي"] as const;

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

/** قاعدة تدقيق وهمية صغيرة: تدعم المعاملة + insert(adminAuditLogs).values فقط. */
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

describe("الدفعة 3 — تطبيع عربي للفلتر", () => {
  it("يزيل التشكيل والتطويل ويوحّد أ/إ/آ وة/ه وى/ي", () => {
    expect(normalizeArabicForFilter("كَلْـب")).toBe("كلب");
    expect(normalizeArabicForFilter("إِسْلَام")).toBe("اسلام");
    expect(normalizeArabicForFilter("حَيَاة")).toBe("حياه");
    expect(normalizeArabicForFilter("مُوسَى")).toBe("موسي");
    expect(normalizeArabicForFilter("آمنة")).toBe("امنه");
    expect(normalizeArabicForFilter("Hello")).toBe("hello");
    expect(normalizeArabicForFilter("")).toBe("");
  });

  it("يلتقط الكلمات المحظورة مع التشكيل والتطويل وتبديل الحروف", () => {
    expect(filterBlockedChatWords("يا كَلْـب", BLOCKED).allowed).toBe(false);
    expect(filterBlockedChatWords("يا كلب", BLOCKED).matchedWord).toBe("كلب");
    expect(filterBlockedChatWords("أنت غَبِيّ", BLOCKED).allowed).toBe(false);
    expect(filterBlockedChatWords("يا غبي", ["غبى"]).allowed).toBe(false);
    expect(filterBlockedChatWords("هذه حياة جميلة", ["حياه"]).allowed).toBe(false);
  });

  it("لا يطلق إنذارات خاطئة على كلمات نظيفة أو أجزاء كلمات", () => {
    expect(filterBlockedChatWords("السلام عليكم", BLOCKED).allowed).toBe(true);
    expect(filterBlockedChatWords("كفو والله!", BLOCKED).allowed).toBe(true);
    expect(filterBlockedChatWords("هلا بالجميع", []).allowed).toBe(true);
    // "كلب" جزء من كلمة أطول — لا تُرفض.
    expect(filterBlockedChatWords("كلبشة", BLOCKED).allowed).toBe(true);
  });

  it("يطابق العبارات متعددة الكلمات كسلسلة كاملة", () => {
    expect(filterBlockedChatWords("أنت ولد سيء", ["ولد سيء"]).allowed).toBe(false);
    expect(filterBlockedChatWords("ولد طيب", ["ولد سيء"]).allowed).toBe(true);
  });

  it("يعقّم النص المسموح ويعيد رسالة الرفض الموحدة", () => {
    const ok = filterBlockedChatWords("  هلا   والله  ", BLOCKED);
    expect(ok.allowed).toBe(true);
    expect(ok.sanitized).toBe("هلا والله");
    expect(CHAT_BLOCKED_MESSAGE).toBe("الرسالة تحتوي على عبارة غير مسموحة.");
    expect(filterBlockedChatWords("   ", BLOCKED).allowed).toBe(false);
  });

  it("resolveChatModeration يثبّت القيم خارج النطاق ولا يرمي", () => {
    const resolved = resolveChatModeration({
      blockedWords: ["  كلب  ", "", "x".repeat(50), 42],
      friendChatMinIntervalMs: 100,
      friendChatMaxPerWindow: 99,
    });
    expect(resolved.blockedWords).toEqual(["كلب"]);
    expect(resolved.friendChatMinIntervalMs).toBe(500);
    expect(resolved.friendChatMaxPerWindow).toBe(20);
    expect(resolveChatModeration(null)).toEqual({
      blockedWords: [],
      friendChatMinIntervalMs: 1500,
      friendChatMaxPerWindow: 5,
    });
    expect(resolveChatModeration("garbage")).toEqual({
      blockedWords: [],
      friendChatMinIntervalMs: 1500,
      friendChatMaxPerWindow: 5,
    });
  });
});

describe("الدفعة 3 — مخطط limits/moderation والتطبيع", () => {
  it("يقبل القيم الصالحة ويرفض خارج النطاق والحقول الزائدة", () => {
    const good = normalizeGameAdminConfig({
      limits: { maxConcurrentRooms: 50, shortCodeTtlMinutes: 60 },
      moderation: { blockedWords: ["كلب"], friendChatMinIntervalMs: 2000, friendChatMaxPerWindow: 3 },
    });
    expect(gameAdminConfigSchema.safeParse(good).success).toBe(true);
    expect(good.limits.maxConcurrentRooms).toBe(50);
    expect(good.moderation.blockedWords).toEqual(["كلب"]);

    const base = { ...DEFAULT_GAME_ADMIN_CONFIG };
    expect(gameAdminConfigSchema.safeParse({ ...base, limits: { maxConcurrentRooms: 0, shortCodeTtlMinutes: 30 } }).success).toBe(false);
    expect(gameAdminConfigSchema.safeParse({ ...base, limits: { maxConcurrentRooms: 1001, shortCodeTtlMinutes: 30 } }).success).toBe(false);
    expect(gameAdminConfigSchema.safeParse({ ...base, limits: { maxConcurrentRooms: 10, shortCodeTtlMinutes: 4 } }).success).toBe(false);
    expect(gameAdminConfigSchema.safeParse({ ...base, limits: { maxConcurrentRooms: 10, shortCodeTtlMinutes: 181 } }).success).toBe(false);
    expect(
      gameAdminConfigSchema.safeParse({
        ...base,
        moderation: { blockedWords: Array.from({ length: 201 }, (_, i) => `w${i}`), friendChatMinIntervalMs: 1500, friendChatMaxPerWindow: 5 },
      }).success,
    ).toBe(false);
    expect(
      gameAdminConfigSchema.safeParse({
        ...base,
        moderation: { blockedWords: [], friendChatMinIntervalMs: 499, friendChatMaxPerWindow: 5 },
      }).success,
    ).toBe(false);
    expect(
      gameAdminConfigSchema.safeParse({
        ...base,
        moderation: { blockedWords: [], friendChatMinIntervalMs: 1500, friendChatMaxPerWindow: 0 },
      }).success,
    ).toBe(false);
    expect(gameAdminConfigSchema.safeParse({ ...base, limits: { maxConcurrentRooms: 10, shortCodeTtlMinutes: 30, extra: 1 } }).success).toBe(false);
  });

  it("normalize يكمّل إعدادات قديمة بلا limits/moderation ويثبّت التالف", () => {
    const normalized = normalizeGameAdminConfig({ features: {}, defaults: {} });
    expect(normalized.limits).toEqual(DEFAULT_GAME_ADMIN_CONFIG.limits);
    expect(normalized.moderation).toEqual(DEFAULT_GAME_ADMIN_CONFIG.moderation);
    expect(gameAdminConfigSchema.safeParse(normalized).success).toBe(true);

    const clamped = normalizeGameAdminConfig({
      limits: { maxConcurrentRooms: 5000, shortCodeTtlMinutes: 1 },
      moderation: { blockedWords: ["a", "b".repeat(50)], friendChatMinIntervalMs: 1, friendChatMaxPerWindow: 100 },
    });
    expect(clamped.limits.maxConcurrentRooms).toBe(1000);
    expect(clamped.limits.shortCodeTtlMinutes).toBe(5);
    expect(clamped.moderation.blockedWords).toEqual(["a"]);
    expect(clamped.moderation.friendChatMinIntervalMs).toBe(500);
    expect(clamped.moderation.friendChatMaxPerWindow).toBe(20);
  });
});

describe("الدفعة 3 — مخازن الغرف: سرد وإغلاق بلا تسريب", () => {
  it("RoomManager يسرد الغرف بلا أسرار ويغلقها عبر الخطّاف", () => {
    const manager = new RoomManager();
    const room = manager.createRoom("host-1", "أحمد");
    const rooms = manager.listActiveRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({
      id: room.roomId,
      kind: "ws",
      playerCount: 0,
      phase: "waiting",
      shortCodeHint: room.joinCode,
    });
    expect(rooms[0]?.createdAt).toBeGreaterThan(0);
    expect(rooms[0]?.lastActivityAt).toBeGreaterThanOrEqual(rooms[0]?.createdAt ?? 0);
    // بلا أي حقل حساس في الملخص.
    expect(JSON.stringify(rooms)).not.toContain("reconnectToken");
    expect(JSON.stringify(rooms)).not.toContain("roomKey");
    expect(JSON.stringify(rooms)).not.toContain("secretHash");
    expect(JSON.stringify(rooms)).not.toContain("secret");

    const closed: Array<{ roomId: string; message: string }> = [];
    manager.setSocketCloser((closedRoomId, message) => closed.push({ roomId: closedRoomId, message }));
    expect(manager.forceCloseRoom(room.roomId, ROOM_CLOSED_MESSAGE)).toBe(true);
    expect(closed).toEqual([{ roomId: room.roomId, message: ROOM_CLOSED_MESSAGE }]);
    expect(manager.listActiveRooms()).toHaveLength(0);
    expect(manager.forceCloseRoom(room.roomId, ROOM_CLOSED_MESSAGE)).toBe(false);
    expect(manager.roomCount).toBe(0);
  });

  it("LanRoomStore يسرد ويغلق، ويحسب المشاركين والطور", () => {
    const store = new LanRoomStore({ now: () => 1_700_000_000_000 });
    const registered = store.register({ roomId: "room-lan-1", hostPeerId: "host-1", secret: "s3cr3t-lan-secret-value" });
    expect(registered.ok).toBe(true);
    const waiting = store.listActiveRooms();
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ id: "room-lan-1", kind: "lan", playerCount: 0, phase: "waiting" });
    expect(JSON.stringify(waiting)).not.toContain("secretHash");
    expect(JSON.stringify(waiting)).not.toContain("s3cr3t");

    const auth = store.authenticate("room-lan-1", "host-1", "host", "s3cr3t-lan-secret-value", "lan-1");
    expect(auth.ok).toBe(true);
    expect(store.listActiveRooms()[0]).toMatchObject({ playerCount: 1, phase: "active" });
    expect(store.roomCount).toBe(1);
    expect(store.forceCloseRoom("room-lan-1", ROOM_CLOSED_MESSAGE)).toBe(true);
    expect(store.listActiveRooms()).toHaveLength(0);
    expect(store.forceCloseRoom("room-lan-1", ROOM_CLOSED_MESSAGE)).toBe(false);
  });

  it("RtcSignalingStore يسرد ويغلق، والغرفة تُنشأ بانضمام المضيف", () => {
    const store = new RtcSignalingStore({ now: () => 1_700_000_000_000 });
    // ضيف بلا مضيف يُرفض — لا غرفة بعد.
    expect(store.join("room-rtc-1", "guest-1", "guest", "rtc-secret-value", "rtc-1").ok).toBe(false);
    expect(store.listActiveRooms()).toHaveLength(0);
    const joined = store.join("room-rtc-1", "host-1", "host", "rtc-secret-value", "rtc-2");
    expect(joined.ok).toBe(true);
    const rooms = store.listActiveRooms();
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({ id: "room-rtc-1", kind: "rtc", playerCount: 1, phase: "active" });
    expect(JSON.stringify(rooms)).not.toContain("secretHash");
    expect(JSON.stringify(rooms)).not.toContain("rtc-secret-value");
    expect(store.forceCloseRoom("room-rtc-1", ROOM_CLOSED_MESSAGE)).toBe(true);
    expect(store.listActiveRooms()).toHaveLength(0);
  });

  it("ShortCodeDirectory.codeForRoomId يجد الرمز ويحذفه مع الإبطال", () => {
    const directory = new ShortCodeDirectory({ now: () => 1_700_000_000_000 });
    const descriptor = {
      protocol: "tarneeb-room",
      version: 2,
      roomId: "room-code-1",
      signalingUrl: "wss://example.invalid/ws/rtc/v2",
      secret: "secret-value",
      hostPeerId: "host-1",
    } as const;
    const code = directory.issue(descriptor);
    expect(code).toMatch(/^\d{6}$/);
    expect(directory.codeForRoomId("room-code-1")).toBe(code);
    expect(directory.codeForRoomId("room-unknown")).toBeNull();
    directory.revokeByRoomId("room-code-1");
    expect(directory.codeForRoomId("room-code-1")).toBeNull();
  });
});

describe("الدفعة 3 — تجميع admin-db للغرف والحد", () => {
  function makeInfra() {
    const roomManager = new RoomManager();
    const wsRoom = roomManager.createRoom("host-ws", "مضيف الويب");
    const lanStore = new LanRoomStore({ now: () => 1_700_000_000_000 });
    lanStore.register({ roomId: "room-lan-9", hostPeerId: "host-lan", secret: "lan-secret-value" });
    lanStore.authenticate("room-lan-9", "host-lan", "host", "lan-secret-value", "lan-9");
    const rtcStore = new RtcSignalingStore({ now: () => 1_700_000_000_000 });
    rtcStore.join("room-rtc-9", "host-rtc", "host", "rtc-secret-value", "rtc-9");
    const rtcServer = {
      listActiveRooms: () => rtcStore.listActiveRooms(),
      forceCloseRoom: (roomId: string, message: string) => rtcStore.forceCloseRoom(roomId, message),
      roomCount: rtcStore.roomCount,
    };
    return { roomManager, wsRoom, lanStore, rtcStore, rtcServer };
  }

  it("listActiveRooms يجمع الأنواع الثلاثة مع الإجماليات وتلميح الرمز", () => {
    const { roomManager, lanStore, rtcServer } = makeInfra();
    const directory = new ShortCodeDirectory({ now: () => 1_700_000_000_000 });
    const code = directory.issue({
      protocol: "tarneeb-room",
      version: 2,
      roomId: "room-lan-9",
      signalingUrl: "wss://example.invalid/ws/lan/v2",
      secret: "lan-secret-value",
      hostPeerId: "host-lan",
    } as const);
    const result = listActiveRooms({
      roomManager,
      lanRoomStore: lanStore,
      rtcServer: rtcServer as never,
      lanShortCodes: directory,
    });
    expect(result.totals).toEqual({ ws: 1, lan: 1, rtc: 1, simulated: 0, total: 3 });
    const lan = result.rooms.find((room) => room.kind === "lan");
    expect(lan?.shortCodeHint).toBe(code);
    expect(JSON.stringify(result)).not.toContain("reconnectToken");
    expect(JSON.stringify(result)).not.toContain("secretHash");
    expect(JSON.stringify(result)).not.toContain("lan-secret-value");
  });

  it("listActiveRooms بلا بنية حية يعيد قوائم فارغة", () => {
    const result = listActiveRooms({ roomManager: null, lanRoomStore: null, rtcServer: null });
    // مخزن LAN الافتراضي (المفردة) فارغ في بيئة الاختبار، ولا سيرفر حي.
    expect(result.rooms).toHaveLength(0);
    expect(result.totals).toEqual({ ws: 0, lan: 0, rtc: 0, simulated: 0, total: 0 });
  });

  it("countActiveRooms وisRoomLimitReached يطبقان الحد عند المساواة", () => {
    const { roomManager, lanStore, rtcServer } = makeInfra();
    const total = countActiveRooms({
      roomManager,
      lanRoomStore: lanStore,
      rtcServer: rtcServer as never,
    });
    expect(total).toBe(3);
    expect(isRoomLimitReached(2, 3)).toBe(false);
    expect(isRoomLimitReached(3, 3)).toBe(true);
    expect(isRoomLimitReached(4, 3)).toBe(true);
    expect(isRoomLimitReached(0, 1)).toBe(false);
  });

  it("closeActiveRoom يرفض الغائب بلا قاعدة بيانات ويرفض السبب الفارغ", async () => {
    const { roomManager } = makeInfra();
    const { db } = makeFakeAuditDb();
    await expect(
      closeActiveRoom(10, { kind: "ws", roomId: "room-missing", reason: "اختبار" }, db, { roomManager }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      closeActiveRoom(10, { kind: "ws", roomId: "room-missing", reason: "   " }, db, { roomManager }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("closeActiveRoom يغلق الغرفة ويسجّل room.closed مع السبب", async () => {
    const { roomManager, wsRoom, lanStore } = makeInfra();
    const { db, auditRows } = makeFakeAuditDb();
    const result = await closeActiveRoom(
      10,
      { kind: "ws", roomId: wsRoom.roomId, reason: "سلوك مسيء" },
      db,
      { roomManager, lanRoomStore: lanStore },
    );
    expect(result).toEqual({ kind: "ws", roomId: wsRoom.roomId, closed: true });
    expect(roomManager.getRoom(wsRoom.roomId)).toBeUndefined();
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]?.action).toBe("room.closed");
    expect(auditRows[0]?.actorUserId).toBe(10);
    expect(auditRows[0]?.targetUserId).toBeNull();
    const details = JSON.parse(String(auditRows[0]?.details));
    expect(details).toEqual({ kind: "ws", roomId: wsRoom.roomId, reason: "سلوك مسيء" });

    // إغلاق غرفة LAN بالطريقة نفسها.
    const lanResult = await closeActiveRoom(
      10,
      { kind: "lan", roomId: "room-lan-9", reason: "اختبار" },
      db,
      { roomManager, lanRoomStore: lanStore },
    );
    expect(lanResult.closed).toBe(true);
    expect(lanStore.listActiveRooms()).toHaveLength(0);
    expect(auditRows).toHaveLength(2);
  });
});

describe("الدفعة 3 — إجراءات tRPC للغرف", () => {
  it("listActiveRooms وcloseActiveRoom يرفضان غير المشرفين بـ FORBIDDEN", async () => {
    const caller = appRouter.createCaller(makeContext("user"));
    await expect(caller.admin.listActiveRooms()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller.admin.closeActiveRoom({ kind: "ws", roomId: "room-1", reason: "اختبار" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const anon = appRouter.createCaller(makeContext(null));
    await expect(anon.admin.listActiveRooms()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("listActiveRooms للمشرف تعمل بلا قاعدة بيانات وتعيد الإجماليات", async () => {
    const caller = appRouter.createCaller(makeContext("admin"));
    const result = await caller.admin.listActiveRooms();
    expect(result.totals.total).toBe(result.rooms.length);
    expect(result.totals.ws + result.totals.lan + result.totals.rtc).toBe(result.totals.total);
  });

  it("closeActiveRoom يرفض المدخلات غير الصالحة قبل الوصول لقاعدة البيانات", async () => {
    const caller = appRouter.createCaller(makeContext("admin"));
    await expect(
      caller.admin.closeActiveRoom({ kind: "ws", roomId: "   ", reason: "اختبار" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.admin.closeActiveRoom({ kind: "ws", roomId: "room-1", reason: "" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("الدفعة 3 — فلتر الدردشة في RoomSession", () => {
  const ROOM_ID = "room-chat-filter-test";
  const HOST_PEER = "host-1";
  const GUEST_PEER = "guest-1";

  function stubTransport() {
    let handlers: RoomTransportHandlers | null = null;
    const sent: RoomEnvelope[] = [];
    const transport: RoomTransport = {
      roomId: ROOM_ID,
      peerId: HOST_PEER,
      role: "host",
      status: "ready",
      setHandlers(next) {
        handlers = next;
      },
      async connect() {},
      close() {},
      send(envelope) {
        sent.push(envelope);
        return true;
      },
      sendTo(_peerId, envelope) {
        sent.push(envelope);
        return true;
      },
      getPeers() {
        return [];
      },
    };
    return { transport, sent, handlers: () => handlers };
  }

  async function hostWithGuest(onChatMessage?: (message: { speakerSeat: Seat; text: string; emoji: string }) => void) {
    const { transport, sent, handlers } = stubTransport();
    const session = createRoomSession({
      roomId: ROOM_ID,
      peerId: HOST_PEER,
      role: "host",
      playerName: "أحمد",
      transport,
      onChatMessage,
      getChatModeration: () => ({
        blockedWords: ["كلب"],
        friendChatMinIntervalMs: 1500,
        friendChatMaxPerWindow: 5,
      }),
    });
    await session.connect();
    const onMessage = handlers()?.onMessage;
    expect(onMessage).toBeTruthy();
    let seq = 0;
    const guestSend = (message: Parameters<typeof makeRoomEnvelope>[3]) => {
      onMessage!(makeRoomEnvelope(ROOM_ID, GUEST_PEER, seq++, message));
    };
    guestSend({ type: "hello", role: "guest", name: "سارة", peerId: GUEST_PEER });
    return { session, sent, guestSend };
  }

  it("المضيف يرفض رسالة ضيف محظورة ولا يبثّها، ويمرر النظيفة", async () => {
    const received: Array<{ speakerSeat: Seat; text: string; emoji: string }> = [];
    const { guestSend } = await hostWithGuest((message) => received.push(message));
    guestSend({ type: "chat", text: "يا كلب", emoji: "💬", speakerSeat: 1 });
    expect(received).toHaveLength(0);
    guestSend({ type: "chat", text: "هلا والله", emoji: "💬", speakerSeat: 1 });
    expect(received).toHaveLength(1);
    expect(received[0]?.text).toBe("هلا والله");
  });

  it("sendChat على المضيف يرفض المحظورة ويسمح بالنظيفة", async () => {
    const received: Array<{ speakerSeat: Seat; text: string; emoji: string }> = [];
    const { session, sent } = await hostWithGuest((message) => received.push(message));
    expect(session.sendChat("يا كلب", "💬")).toBe(false);
    expect(session.sendChat("هلا بالجميع", "💬")).toBe(true);
    // رسالة المضيف نفسه لا تعود عبر onChatMessage (الصدى المحلي في الواجهة)،
    // بل تُبثّ للأقران عبر النقل — نتحقق من المغلف المرسول.
    expect(received).toHaveLength(0);
    const chatEnvelopes = sent.filter((envelope) => envelope.message.type === "chat");
    expect(chatEnvelopes).toHaveLength(1);
    expect(chatEnvelopes[0]?.message).toMatchObject({ type: "chat", text: "هلا بالجميع", emoji: "💬" });
  });
});
