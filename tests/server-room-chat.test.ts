import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";

import { getChatDensity, memory as globalChatMemory, resetChatDirector } from "../lib/tarneeb/chat/state";
import { PROTOCOL_VERSION, type ServerMessage } from "../lib/tarneeb/network-protocol";
import { MatchManager } from "../server/game/match-manager";
import { RoomManager } from "../server/game/room-manager";
import {
  ROOM_CHAT_BOT_DELAY_MAX_MS,
  ROOM_CHAT_BOT_DELAY_MIN_MS,
  ROOM_CHAT_MAX_LENGTH,
  ROOM_CHAT_RATE_LIMIT_MAX,
  ROOM_CHAT_RATE_LIMIT_WINDOW_MS,
  ServerRoomChatCoordinator,
  type BotSeatDescriptor,
} from "../server/game/server-room-chat";
import { WsTransport } from "../server/game/ws-transport";

const ROOT = process.cwd();

const SAMPLE_BOTS: readonly BotSeatDescriptor[] = [
  { seat: 1, name: "جهاد الحسن", personaId: "jihad" },
  { seat: 2, name: "ليان يوسف", personaId: "layaan" },
  { seat: 3, name: "وليد الخطيب", personaId: "walid" },
];

function snapshotGlobalChatState(): string {
  return JSON.stringify({
    density: getChatDensity(),
    clock: globalChatMemory.clock,
    lastGlobalBubble: globalChatMemory.lastGlobalBubble,
    lastSocialReplyClock: globalChatMemory.lastSocialReplyClock,
    recentTexts: globalChatMemory.recentTexts,
    matchId: globalChatMemory.matchId,
    roundNo: globalChatMemory.roundNo,
    crossPraiseUsed: globalChatMemory.crossPraiseUsed,
  });
}

function assertNoBotLeak(payload: unknown): void {
  const obj = payload as Record<string, unknown>;
  expect(obj).not.toHaveProperty("isVirtual");
  expect(obj).not.toHaveProperty("personaId");
  expect(obj).not.toHaveProperty("presence");
  expect(obj).not.toHaveProperty("invitedBot");
  const serialized = JSON.stringify(payload);
  expect(serialized).not.toMatch(/\bbot-/i);
  expect(serialized).not.toMatch(/"isVirtual"/);
  expect(serialized).not.toMatch(/"personaId"/);
}

function extractTextInputTags(src: string): string[] {
  const tags: string[] = [];
  let cursor = 0;
  while (cursor < src.length) {
    const start = src.indexOf("<TextInput", cursor);
    if (start < 0) break;
    let i = start + "<TextInput".length;
    let braceDepth = 0;
    let inString: string | null = null;
    for (; i < src.length; i += 1) {
      const ch = src[i];
      if (inString) {
        if (ch === "\\") {
          i += 1;
          continue;
        }
        if (ch === inString) inString = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        inString = ch;
        continue;
      }
      if (ch === "{") braceDepth += 1;
      else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === ">" && braceDepth === 0) {
        tags.push(src.slice(start, i + 1));
        cursor = i + 1;
        break;
      }
    }
    if (i >= src.length) break;
  }
  return tags;
}

describe("ServerRoomChatCoordinator", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("isolates cooldowns and chat histories across concurrent rooms without touching global chat state", () => {
    resetChatDirector();
    const beforeGlobal = snapshotGlobalChatState();

    let now = 1_000_000;
    const coord = new ServerRoomChatCoordinator({ now: () => now, rng: () => 0.4 });

    // Send 3 messages in Room A (reaches rate limit for seat 0 in Room A)
    const a1 = coord.handleHumanMessage("room-a", 0, "أحمد", "السلام عليكم", undefined, SAMPLE_BOTS, true);
    now += 100;
    const a2 = coord.handleHumanMessage("room-a", 0, "أحمد", "يا شباب جاهزين", undefined, SAMPLE_BOTS, true);
    now += 100;
    const a3 = coord.handleHumanMessage("room-a", 0, "أحمد", "يلا نبلش", undefined, SAMPLE_BOTS, true);
    now += 100;
    const a4 = coord.handleHumanMessage("room-a", 0, "أحمد", "رسالة رابعة", undefined, SAMPLE_BOTS, true);

    expect(a1.broadcast).not.toBeNull();
    expect(a1.scheduledBotReply).toBeDefined();
    expect(a2.broadcast).not.toBeNull();
    expect(a3.broadcast).not.toBeNull();
    expect(a4.broadcast).toBeNull();
    expect(a4.errorCode).toBe("CHAT_RATE_LIMITED");

    // Room B is completely unaffected — same seat 0 can send and immediately get a bot reply
    const b1 = coord.handleHumanMessage("room-b", 0, "سعيد", "مرحبا جميعا", undefined, SAMPLE_BOTS, true);
    expect(b1.broadcast).not.toBeNull();
    expect(b1.broadcast?.text).toBe("مرحبا جميعا");
    expect(b1.scheduledBotReply).toBeDefined();

    // Room A moment cooldown does not suppress Room B moment
    const ma = coord.handleMatchMoment("room-a", "round_win", SAMPLE_BOTS, true);
    const mb = coord.handleMatchMoment("room-b", "round_win", SAMPLE_BOTS, true);
    const maDup = coord.handleMatchMoment("room-a", "round_win", SAMPLE_BOTS, true);
    expect(ma).not.toBeNull();
    expect(mb).not.toBeNull();
    expect(maDup).toBeNull();

    // Histories are strictly isolated
    const histA = coord.getRoomHistory("room-a");
    const histB = coord.getRoomHistory("room-b");
    expect(histA.some((m) => m.text === "السلام عليكم")).toBe(true);
    expect(histA.some((m) => m.text === "مرحبا جميعا")).toBe(false);
    expect(histB.some((m) => m.text === "مرحبا جميعا")).toBe(true);
    expect(histB.some((m) => m.text === "السلام عليكم")).toBe(false);

    // Destroying Room A leaves Room B intact
    coord.destroyRoom("room-a");
    expect(coord.getRoomHistory("room-a")).toHaveLength(0);
    expect(coord.getRoomHistory("room-b")).toHaveLength(1);

    // Global singleton in lib/tarneeb/chat/state.ts is completely untouched
    expect(snapshotGlobalChatState()).toBe(beforeGlobal);

    coord.destroy();
  });

  it("broadcasts human messages while scheduling 0 bot replies when botChatEnabled is false", () => {
    const coord = new ServerRoomChatCoordinator({ now: () => 50_000, rng: () => 0.5 });

    const res = coord.handleHumanMessage("room-off", 0, "سامي", "كفو يا شريك!", undefined, SAMPLE_BOTS, false);
    expect(res.broadcast).not.toBeNull();
    expect(res.broadcast?.text).toBe("كفو يا شريك!");
    expect(res.scheduledBotReply).toBeUndefined();
    assertNoBotLeak(res.broadcast);

    const momentReply = coord.handleMatchMoment("room-off", "contract_made", SAMPLE_BOTS, false);
    expect(momentReply).toBeNull();

    coord.destroy();
  });

  it("enforces 3 msgs / 10s per player rate limit, <= 160 chars, blocked words, and senderName sanitization", () => {
    let now = 200_000;
    const coord = new ServerRoomChatCoordinator({
      now: () => now,
      rng: () => 0.25,
      getBlockedWords: () => ["شتيمة", "كلمة محظورة"],
    });

    // 160 chars accepted
    const exact160 = "أ".repeat(ROOM_CHAT_MAX_LENGTH);
    const ok160 = coord.handleHumanMessage("room-r", 0, "bot-secret", exact160, undefined, SAMPLE_BOTS, false);
    expect(ok160.broadcast).not.toBeNull();
    expect([...(ok160.broadcast?.text ?? "")].length).toBe(ROOM_CHAT_MAX_LENGTH);
    expect(ok160.broadcast?.senderName).not.toMatch(/^bot-/i);
    assertNoBotLeak(ok160.broadcast);

    // 161 chars rejected safely
    const over160 = "ب".repeat(ROOM_CHAT_MAX_LENGTH + 1);
    const rejectedLen = coord.handleHumanMessage("room-r", 0, "خالد", over160, undefined, SAMPLE_BOTS, false);
    expect(rejectedLen.broadcast).toBeNull();
    expect(rejectedLen.errorCode).toBe("CHAT_TOO_LONG");

    // Blocked word rejected after Arabic normalization
    const blocked = coord.handleHumanMessage("room-r", 1, "عمر", "هاي شتيمه يا جماعة", undefined, SAMPLE_BOTS, false);
    expect(blocked.broadcast).toBeNull();
    expect(blocked.errorCode).toBe("CHAT_BLOCKED");

    // Empty / control-only rejected
    const empty = coord.handleHumanMessage("room-r", 1, "عمر", "  \u202E\n\t  ", undefined, SAMPLE_BOTS, false);
    expect(empty.broadcast).toBeNull();
    expect(empty.errorCode).toBe("CHAT_EMPTY");

    // Seat 0 sent 1 accepted message so far (exact160). Send 2 more -> total 3 in window.
    now += 500;
    expect(
      coord.handleHumanMessage("room-r", 0, "خالد", "ثانية", undefined, SAMPLE_BOTS, false).broadcast,
    ).not.toBeNull();
    now += 500;
    expect(
      coord.handleHumanMessage("room-r", 0, "خالد", "ثالثة", undefined, SAMPLE_BOTS, false).broadcast,
    ).not.toBeNull();

    // 4th message within 10s -> rate limited
    now += 500;
    const fourth = coord.handleHumanMessage("room-r", 0, "خالد", "رابعة", undefined, SAMPLE_BOTS, false);
    expect(fourth.broadcast).toBeNull();
    expect(fourth.errorCode).toBe("CHAT_RATE_LIMITED");
    expect(fourth.retryAfterMs).toBeGreaterThan(0);

    // Seat 1 is unaffected by Seat 0's rate limit
    expect(
      coord.handleHumanMessage("room-r", 1, "عمر", "دوري عادي", undefined, SAMPLE_BOTS, false).broadcast,
    ).not.toBeNull();

    // After 10s window expires, Seat 0 can send again
    now += ROOM_CHAT_RATE_LIMIT_WINDOW_MS + 1;
    const afterWindow = coord.handleHumanMessage("room-r", 0, "خالد", "بعد الانتظار", undefined, SAMPLE_BOTS, false);
    expect(afterWindow.broadcast).not.toBeNull();
    expect(ROOM_CHAT_RATE_LIMIT_MAX).toBe(3);

    coord.destroy();
  });

  it("schedules bot replies with 1.2–3.0s delay, zero bot-leak fields, and cancels timers on destroyRoom", () => {
    vi.useFakeTimers();
    for (const r of [0, 0.5, 0.9999]) {
      const coord = new ServerRoomChatCoordinator({ now: () => 10_000, rng: () => r });
      const res = coord.handleHumanMessage("room-d", 0, "يوسف", "السلام عليكم", undefined, SAMPLE_BOTS, true);
      expect(res.scheduledBotReply).toBeDefined();
      const reply = res.scheduledBotReply!;
      expect(reply.delayMs).toBeGreaterThanOrEqual(ROOM_CHAT_BOT_DELAY_MIN_MS);
      expect(reply.delayMs).toBeLessThanOrEqual(ROOM_CHAT_BOT_DELAY_MAX_MS);
      assertNoBotLeak(reply.message);
      expect(reply.message.senderName.length).toBeGreaterThan(0);
      expect(reply.message.text?.length).toBeGreaterThan(0);

      const moment = coord.handleMatchMoment("room-d", "trump_cut", SAMPLE_BOTS, true);
      expect(moment).not.toBeNull();
      expect(moment!.delayMs).toBeGreaterThanOrEqual(ROOM_CHAT_BOT_DELAY_MIN_MS);
      expect(moment!.delayMs).toBeLessThanOrEqual(ROOM_CHAT_BOT_DELAY_MAX_MS);
      assertNoBotLeak(moment!.message);

      coord.destroy();
    }

    // Timer firing + cancellation on destroyRoom
    const coord = new ServerRoomChatCoordinator({ now: () => 10_000, rng: () => 0 });
    const fired: ServerMessage[] = [];
    const rA = coord.handleHumanMessage("room-fire", 0, "رامي", "هلا شباب", undefined, SAMPLE_BOTS, true);
    const rB = coord.handleHumanMessage("room-cancel", 0, "فادي", "هلا شباب", undefined, SAMPLE_BOTS, true);

    coord.scheduleReply("room-fire", rA.scheduledBotReply!, (m) => fired.push(m));
    coord.scheduleReply("room-cancel", rB.scheduledBotReply!, (m) => fired.push(m));

    coord.destroyRoom("room-cancel");
    // Recreating the room with the same id must NOT let the stale timer fire into it
    coord.handleHumanMessage("room-cancel", 0, "فادي", "رسالة جديدة", undefined, SAMPLE_BOTS, false);
    vi.advanceTimersByTime(ROOM_CHAT_BOT_DELAY_MAX_MS + 100);

    expect(fired).toHaveLength(1);
    expect(coord.getRoomHistory("room-cancel")).toHaveLength(1);
    assertNoBotLeak(fired[0]);
    coord.destroy();
  });
});

describe("WsTransport chat_send integration", () => {
  const servers: { close: () => Promise<void> }[] = [];

  afterEach(async () => {
    vi.useRealTimers();
    while (servers.length > 0) {
      await servers.pop()!.close();
    }
  });

  async function startServer(options: {
    getBotChatEnabled?: () => boolean;
    getBlockedWords?: () => readonly string[];
    chatCoordinator?: ServerRoomChatCoordinator;
  }) {
    const httpServer: Server = createServer();
    const rooms = new RoomManager();
    const matches = new MatchManager();
    const transport = new WsTransport(httpServer, rooms, matches, "/ws", {
      maxMessages: 100,
      getBotChatEnabled: options.getBotChatEnabled,
      getBlockedWords: options.getBlockedWords,
      chatCoordinator: options.chatCoordinator,
    });
    await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    const addr = httpServer.address();
    if (!addr || typeof addr === "string") throw new Error("Failed to bind");
    const url = `ws://127.0.0.1:${addr.port}/ws`;
    servers.push({
      close: async () => {
        transport.destroy();
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      },
    });
    return { url, rooms, transport };
  }

  async function connectAndJoin(url: string, roomId: string, key: string, name: string) {
    const ws = new WebSocket(url);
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

  it("enforces rate limit, blocked words, botChatEnabled toggle, zero bot-leak, and bot greetings", async () => {
    let botChatEnabled = true;
    const { url, rooms, transport } = await startServer({
      getBotChatEnabled: () => botChatEnabled,
      getBlockedWords: () => ["ممنوعة"],
    });

    const room = rooms.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 31,
    });
    // Seat a simulated player in seat 1
    rooms.addBotToSeat(room.roomId, {
      publicId: "bot-internal-1",
      name: "جهاد الحسن",
      personaId: "jihad",
      avatarKey: "avatar_1",
      gender: "male",
      level: 8,
      title: "متحدّي",
    });

    const { ws, messages } = await connectAndJoin(url, room.roomId, room.roomKey, "أحمد");
    try {
      // Blocked word rejected
      ws.send(JSON.stringify({ type: "chat_send", requestId: "c-blocked", text: "كلمة ممنوعة هنا" }));
      await vi.waitFor(() => {
        expect(messages.some((m) => m.type === "error" && m.code === "CHAT_BLOCKED")).toBe(true);
      });

      // Greeting from invited simulated player arrives cleanly with zero bot-leak
      const greeted = transport.sendBotGreeting(room.roomId, 1, "جهاد الحسن", "هلا والله، داخل معاكم!");
      expect(greeted).toBe(true);
      await vi.waitFor(() => {
        expect(messages.some((m) => m.type === "chat_message" && m.text === "هلا والله، داخل معاكم!")).toBe(true);
      });
      const greetingMsg = messages.find((m) => m.type === "chat_message" && m.text === "هلا والله، داخل معاكم!");
      assertNoBotLeak(greetingMsg);

      // Bot chat enabled -> human message triggers delayed bot reply
      ws.send(JSON.stringify({ type: "chat_send", requestId: "c1", text: "السلام عليكم" }));
      await vi.waitFor(() => {
        expect(messages.some((m) => m.type === "chat_message" && m.text === "السلام عليكم")).toBe(true);
      });
      await vi.waitFor(
        () => {
          const replies = messages.filter((m) => m.type === "chat_message" && m.seat === 1 && m.text !== "هلا والله، داخل معاكم!");
          expect(replies.length).toBeGreaterThanOrEqual(1);
        },
        { timeout: 4_500 },
      );
      for (const m of messages.filter((x) => x.type === "chat_message")) {
        assertNoBotLeak(m);
      }

      // Send 2 more -> hits 3/10s limit on the 4th
      botChatEnabled = false;
      ws.send(JSON.stringify({ type: "chat_send", requestId: "c2", text: "رسالة ٢" }));
      ws.send(JSON.stringify({ type: "chat_send", requestId: "c3", text: "رسالة ٣" }));
      ws.send(JSON.stringify({ type: "chat_send", requestId: "c4", text: "رسالة ٤" }));
      await vi.waitFor(() => {
        expect(messages.some((m) => m.type === "error" && m.code === "CHAT_RATE_LIMITED")).toBe(true);
      });
    } finally {
      ws.close();
    }
  });

  it("suppresses greetings, replies, and match moments when botChatEnabled is false, and clears state via cleanupRoomChat", async () => {
    let botChatEnabled = false;
    const fastCoord = new ServerRoomChatCoordinator({
      botDelayMinMs: 25,
      botDelayMaxMs: 35,
      botReplyCooldownMs: 0,
      momentCooldownMs: 0,
      getBlockedWords: () => [],
    });
    const { url, rooms, transport } = await startServer({
      getBotChatEnabled: () => botChatEnabled,
      chatCoordinator: fastCoord,
    });

    const room = rooms.createLobbyRoom({
      hostPlayerId: "u_host_2",
      hostName: "سامي",
      visibility: "public",
      targetScore: 31,
    });
    rooms.addBotToSeat(room.roomId, {
      publicId: "bot-internal-2",
      name: "وليد الخطيب",
      personaId: "walid",
      avatarKey: "avatar_2",
      gender: "male",
      level: 10,
      title: "حكيم",
    });

    const { ws, messages } = await connectAndJoin(url, room.roomId, room.roomKey, "سامي");
    try {
      // Disabled -> greeting suppressed completely
      expect(transport.sendBotGreeting(room.roomId, 1, "وليد الخطيب", "مرحبا!")).toBe(false);

      // Disabled -> human chat broadcasts cleanly, zero bot replies emitted
      ws.send(JSON.stringify({ type: "chat_send", requestId: "off-1", text: "مرحبا يا جماعة" }));
      await vi.waitFor(() => {
        expect(messages.some((m) => m.type === "chat_message" && m.text === "مرحبا يا جماعة")).toBe(true);
      });

      // Disabled -> match moment emits nothing
      transport.notifyLobbyStateChange(room.roomId, {
        matchId: "m-off",
        roomId: room.roomId,
        matchMode: "onlineRoom",
        phase: "roundResult",
        status: "roundResult",
        round: 1,
        players: [],
        bidding: {
          currentPlayer: 0,
          highestBid: 8,
          highestBidder: 1,
          activeSeats: { 0: true, 1: true, 2: true, 3: true },
          bids: [],
          trumpSuit: "spades",
        },
        trick: { leaderId: 0, leadSuit: null, plays: [] },
        lastTrick: null,
        tricksWon: { 0: 5, 1: 8 },
        scores: { 0: 0, 1: 8 },
        targetScore: 31,
        ruleset: "tarneeb31",
        turnStartedAt: null,
        turnDeadline: null,
        sequence: 1,
        roundSummary: {
          bid: 8,
          bidderTeam: 1,
          madeContract: true,
          roundTricks: { 0: 5, 1: 8 },
          scoreChange: { 0: 0, 1: 8 },
        },
        matchLog: { bids: [], tricks: [] },
      });

      await new Promise((resolve) => setTimeout(resolve, 120));
      expect(messages.filter((m) => m.type === "chat_message" && m.seat === 1)).toHaveLength(0);

      // Re-enable -> match moment fires once (deduplicated per round)
      botChatEnabled = true;
      const roundResultState = {
        matchId: "m-on",
        roomId: room.roomId,
        matchMode: "onlineRoom" as const,
        phase: "roundResult" as const,
        status: "roundResult" as const,
        round: 1,
        players: [],
        bidding: {
          currentPlayer: 0 as const,
          highestBid: 8,
          highestBidder: 1 as const,
          activeSeats: { 0: true, 1: true, 2: true, 3: true },
          bids: [],
          trumpSuit: "hearts" as const,
        },
        trick: { leaderId: 0 as const, leadSuit: null, plays: [] },
        lastTrick: null,
        tricksWon: { 0: 4, 1: 9 },
        scores: { 0: 0, 1: 9 },
        targetScore: 31 as const,
        ruleset: "tarneeb31" as const,
        turnStartedAt: null,
        turnDeadline: null,
        sequence: 2,
        roundSummary: {
          bid: 8,
          bidderTeam: 1 as const,
          madeContract: true,
          roundTricks: { 0: 4, 1: 9 },
          scoreChange: { 0: 0, 1: 9 },
        },
        matchLog: { bids: [], tricks: [] },
      };
      transport.notifyLobbyStateChange(room.roomId, roundResultState);
      transport.notifyLobbyStateChange(room.roomId, roundResultState);

      await vi.waitFor(() => {
        expect(messages.filter((m) => m.type === "chat_message" && m.seat === 1)).toHaveLength(1);
      });
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(messages.filter((m) => m.type === "chat_message" && m.seat === 1)).toHaveLength(1);
      assertNoBotLeak(messages.find((m) => m.type === "chat_message" && m.seat === 1));

      // cleanupRoomChat clears coordinator history for idle-closed rooms
      expect(fastCoord.getRoomHistory(room.roomId).length).toBeGreaterThan(0);
      transport.cleanupRoomChat(room.roomId);
      expect(fastCoord.getRoomHistory(room.roomId)).toHaveLength(0);
    } finally {
      ws.close();
    }
  });
});

describe("OnlineRoomChat UI contracts & wiring", () => {
  it("complies with Theme Contract, RTL Contract, Zero Bot-Leak Contract, and wires into OnlineRoomStaging", () => {
    const chatPath = join(ROOT, "components/tarneeb/online-room-chat.tsx");
    const stagingPath = join(ROOT, "components/tarneeb/online-room-staging.tsx");
    const chatSrc = readFileSync(chatPath, "utf8");
    const stagingSrc = readFileSync(stagingPath, "utf8");

    expect(chatSrc).toContain("useOnlineLobby(");
    expect(chatSrc).toContain("useAppTheme(");
    expect(chatSrc).toContain("arabicRow()");
    expect(chatSrc).toContain('direction: "ltr"');
    expect(chatSrc).not.toMatch(/===?\s*["'](?:emerald|sapphire|ishraqa)["']|!==?\s*["'](?:emerald|sapphire|ishraqa)["']/);
    expect(chatSrc).not.toMatch(/بوت/);
    expect(chatSrc).not.toMatch(/\bbot\b/i);

    const inputs = extractTextInputTags(chatSrc);
    expect(inputs.length).toBeGreaterThanOrEqual(1);
    for (const tag of inputs) {
      expect(tag).toContain("placeholderTextColor={appTheme.colors.mint}");
    }

    expect(stagingSrc).toContain("OnlineRoomChat");
  });
});
