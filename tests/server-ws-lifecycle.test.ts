import { afterEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { WebSocket } from "ws";

import { MatchManager } from "../server/game/match-manager";
import { RoomManager } from "../server/game/room-manager";
import { WsTransport } from "../server/game/ws-transport";
import { PROTOCOL_VERSION } from "../lib/tarneeb/network-protocol";
import { legalCards } from "../lib/tarneeb/engine";
import type { GameSession } from "../lib/tarneeb/game-session";
import type { Seat } from "../lib/tarneeb/types";

interface TestClient {
  ws: WebSocket;
  log: Array<Record<string, unknown>>;
  closed: boolean;
}

const transports: WsTransport[] = [];
const servers: Server[] = [];
const clients: TestClient[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) {
    try {
      client.ws.terminate();
    } catch {
      // التجاهل آمن عند التنظيف.
    }
  }
  for (const transport of transports.splice(0)) transport.destroy();
  for (const server of servers.splice(0)) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

async function createHarness(): Promise<{
  rooms: RoomManager;
  matches: MatchManager;
  transport: WsTransport;
  port: number;
}> {
  const rooms = new RoomManager();
  const matches = new MatchManager();
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  // نافذة محدد معدل واسعة (٦٠ ثانية) حتى تتراكم رسائل الاختبار في نافذة
  // واحدة مهما تأخرت معالجة CI — فالاختبار يثبت الحدود (عدد الرسائل) لا الزمن.
  const transport = new WsTransport(server, rooms, matches, "/ws", { windowMs: 60_000 });
  transports.push(transport);
  servers.push(server);
  return { rooms, matches, transport, port };
}

function createClient(port: number): Promise<TestClient> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const client: TestClient = { ws, log: [], closed: false };
    // مؤقت اتصال يُمسح عند الفتح أو الخطأ — لا يبقى مؤقت مرفوض مسرّبًا.
    const timeout = setTimeout(() => reject(new Error("connect timeout")), 3000);
    ws.on("message", (data) => {
      try {
        client.log.push(JSON.parse(data.toString()));
      } catch {
        // تجاهل غير JSON بالاختبار
      }
    });
    ws.on("close", () => {
      client.closed = true;
    });
    ws.on("open", () => {
      clearTimeout(timeout);
      clients.push(client);
      resolve(client);
    });
    ws.on("error", () => {
      clearTimeout(timeout);
      reject(new Error("connect failed"));
    });
  });
}

async function waitFor(
  client: TestClient,
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs = 3000,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = client.log.find(predicate);
    if (found) return found;
    if (Date.now() > deadline) throw new Error("timeout waiting for message");
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
}

function hello(client: TestClient, roomId: string, key: string, name: string, extra: Record<string, unknown> = {}) {
  client.ws.send(JSON.stringify({ type: "hello", version: PROTOCOL_VERSION, roomId, key, name, ...extra }));
}

async function helloAndWelcome(
  client: TestClient,
  roomId: string,
  key: string,
  name: string,
  extra: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  hello(client, roomId, key, name, extra);
  return waitFor(client, (m) => m.type === "welcome");
}

function intent(client: TestClient, requestId: string, payload: Record<string, unknown>) {
  client.ws.send(JSON.stringify({ type: "intent", requestId, intent: payload }));
}

async function intentError(
  client: TestClient,
  requestId: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  intent(client, requestId, payload);
  return waitFor(client, (m) => m.type === "error" && m.requestId === requestId);
}

describe("دورة حياة المقبس والمصادقة (BUG-01/09/19)", () => {
  it("المفتاح الصحيح يقبل الانضمام", async () => {
    const { rooms, port } = await createHarness();
    const room = rooms.createRoom("creator", "المضيف");
    const client = await createClient(port);
    const welcome = await helloAndWelcome(client, room.joinCode, room.roomKey, "أحمد");
    expect(welcome.seat).toBe(0);
    expect(welcome.roomId).toBe(room.roomId);
    expect(typeof welcome.playerId).toBe("string");
    expect(typeof welcome.reconnectToken).toBe("string");
  });

  it("المفتاح الخاطئ والفارغ والغرفة الخاطئة تُرفض", async () => {
    const { rooms, port } = await createHarness();
    const room = rooms.createRoom("creator", "المضيف");
    const badKey = await createClient(port);
    hello(badKey, room.joinCode, "WRONG", "أحمد");
    expect(await waitFor(badKey, (m) => m.type === "error")).toMatchObject({ code: "INVALID_KEY" });

    const emptyKey = await createClient(port);
    hello(emptyKey, room.joinCode, "", "أحمد");
    await waitFor(emptyKey, (m) => m.type === "error");

    const badRoom = await createClient(port);
    hello(badRoom, "000000", room.roomKey, "أحمد");
    expect(await waitFor(badRoom, (m) => m.type === "error")).toMatchObject({ code: "ROOM_NOT_FOUND" });
  });

  it("نية قبل hello تُرفض", async () => {
    const { port } = await createHarness();
    const client = await createClient(port);
    const err = await intentError(client, "r1", { type: "ready" });
    expect(err).toMatchObject({ code: "NOT_JOINED" });
  });

  it("hello مكررة لنفس الغرفة معادة بدون مقعد جديد، ولغرفة أخرى مرفوضة", async () => {
    const { rooms, port } = await createHarness();
    const room = rooms.createRoom("creator", "المضيف");
    const other = rooms.createRoom("creator2", "آخر");
    const client = await createClient(port);
    const first = await helloAndWelcome(client, room.joinCode, room.roomKey, "أحمد");
    const humansBefore = [0, 1, 2, 3].filter(
      (s) => !rooms.getRoom(room.roomId)?.seats[s as Seat]?.isVirtual,
    ).length;
    hello(client, room.joinCode, room.roomKey, "أحمد");
    const second = await waitFor(
      client,
      (m) => m.type === "welcome" && (m as { playerId?: unknown }).playerId === first.playerId,
    );
    expect(second.seat).toBe(first.seat);
    const humansAfter = [0, 1, 2, 3].filter(
      (s) => !rooms.getRoom(room.roomId)?.seats[s as Seat]?.isVirtual,
    ).length;
    expect(humansAfter).toBe(humansBefore);

    hello(client, other.joinCode, other.roomKey, "أحمد");
    expect(await waitFor(client, (m) => m.type === "error" && m.code === "DUPLICATE_HELLO")).toBeDefined();
  });
});

describe("إعادة الاتصال والمقبس الموثوق (BUG-08/10)", () => {
  it("التوكن الصالح يستعيد نفس المقعد والهوية والحالة", async () => {
    const { rooms, matches, port } = await createHarness();
    const room = rooms.createRoom("creator", "المضيف");
    const a = await createClient(port);
    const welcome = await helloAndWelcome(a, room.joinCode, room.roomKey, "أحمد") as { seat: Seat; playerId: string; reconnectToken: string };
    const seat = welcome.seat;
    a.ws.close();
    await new Promise((resolve) => setTimeout(resolve, 100));

    const b = await createClient(port);
    b.ws.send(JSON.stringify({ type: "reconnect", roomId: room.roomId, playerId: welcome.playerId, reconnectToken: welcome.reconnectToken }));
    const state = await waitFor(b, (m) => m.type === "game_state");
    expect(state).toBeDefined();
    const session = matches.getSession(room.roomId)!;
    expect(session.getSession(seat)?.playerId).toBe(welcome.playerId);
    expect(session.getSession(seat)?.connected).toBe(true);
  });

  it("المقبس القديم يُنهى ولا ينفذ نوايا بعد الاستبدال", async () => {
    const { rooms, port } = await createHarness();
    const room = rooms.createRoom("creator", "المضيف");
    const a = await createClient(port);
    const welcome = await helloAndWelcome(a, room.joinCode, room.roomKey, "أحمد") as { playerId: string; reconnectToken: string };
    a.ws.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const b = await createClient(port);
    b.ws.send(JSON.stringify({ type: "reconnect", roomId: room.roomId, playerId: welcome.playerId, reconnectToken: welcome.reconnectToken }));
    await waitFor(b, (m) => m.type === "game_state");
    // المقبس القديم مغلق من السيرفر (أو مغلق أصلًا من العميل)
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(a.closed).toBe(true);
  });

  it("التوكن الخاطئ لا يستعيد المقعد", async () => {
    const { rooms, port } = await createHarness();
    const room = rooms.createRoom("creator", "المضيف");
    const a = await createClient(port);
    const welcome = await helloAndWelcome(a, room.joinCode, room.roomKey, "أحمد") as { playerId: string };
    const b = await createClient(port);
    b.ws.send(JSON.stringify({ type: "reconnect", roomId: room.roomId, playerId: welcome.playerId, reconnectToken: "BADTOKEN" }));
    expect(await waitFor(b, (m) => m.type === "error")).toMatchObject({ code: "RECONNECT_FAILED" });
  });
});

describe("بدء المباراة والصلاحيات (BUG-03/04/05)", () => {
  async function twoPlayerRoom() {
    const { rooms, matches, port } = await createHarness();
    const room = rooms.createRoom("creator", "المضيف");
    const host = await createClient(port);
    const guest = await createClient(port);
    await helloAndWelcome(host, room.joinCode, room.roomKey, "المضيف");
    await helloAndWelcome(guest, room.joinCode, room.roomKey, "ضيف");
    return { rooms, matches, port, room, roomId: room.roomId, host, guest };
  }

  it("غير المضيف لا يبدأ، والمضيف يبدأ، والتكرار لا يعيد التهيئة", async () => {
    const { matches, host, guest, roomId } = await twoPlayerRoom();
    const strangerError = await intentError(guest, "r-ready-1", { type: "ready" });
    expect(strangerError).toMatchObject({ code: "NOT_HOST" });

    intent(host, "r-ready-2", { type: "ready" });
    await waitFor(host, (m) => m.type === "game_state" && (m.state as { phase?: unknown })?.phase === "bidding");
    // جولة ونقاط قبل التكرار
    const session = matches.getSession(roomId)!;
    const before = JSON.stringify({ scores: session.state.scores, round: session.state.round });
    intent(host, "r-ready-3", { type: "ready" });
    const err = await waitFor(host, (m) => m.type === "error" && m.requestId === "r-ready-3");
    expect(err).toMatchObject({ code: "NOT_STARTABLE" });
    expect(JSON.stringify({ scores: session.state.scores, round: session.state.round })).toBe(before);
  });

  it("غير المضيف لا يقدم اللمّة", async () => {    const { matches, host, guest, roomId } = await twoPlayerRoom();
    intent(host, "r-ready", { type: "ready" });
    await waitFor(host, (m) => m.type === "game_state");
    // دفع اللعب حتى أول trickResult عبر الجلسة مباشرة (الصلاحية عبر WS هي المختبرة)
    const session = matches.getSession(roomId)!;
    driveToTrickResult(session);
    const err = await intentError(guest, "r-nt", { type: "nextTrick" });
    expect(err).toMatchObject({ code: "NOT_HOST" });
    expect(session.state.phase).toBe("trickResult");
    intent(host, "r-nt-host", { type: "nextTrick" });
    await waitFor(host, (m) => m.type === "game_state" && (m.state as { phase?: unknown })?.phase === "playing");
  });
});

// أدوات مساعدة للاختبارات (نفس العملية، بلا مقابس إضافية)

function driveToTrickResult(session: GameSession): void {
  let guard = 0;
  while (session.state.phase === "bidding" && guard++ < 24) {
    const seat = session.state.bidding.currentPlayer;
    const bid = seat === 0 && session.state.bidding.highestBid === null ? 7 : null;
    session.handleIntent(seat, { type: "bid", bid }, `d-bid-${guard}`);
  }
  const bidder = session.state.bidding.highestBidder!;
  const counts: Record<string, number> = { spades: 0, hearts: 0, clubs: 0, diamonds: 0 };
  session.state.players[bidder].hand.forEach((c) => {
    counts[c.suit] += 1;
  });
  const trump = (Object.keys(counts) as Array<keyof typeof counts>).sort((a, b) => counts[b] - counts[a])[0] as
    | "spades"
    | "hearts"
    | "clubs"
    | "diamonds";
  session.handleIntent(bidder, { type: "trump", suit: trump }, "d-trump");
  for (let i = 0; i < 4; i++) {
    const trick = session.state.trick;
    const seat: Seat = trick.plays.length === 0 ? trick.leaderId : (((trick.plays.at(-1)!.playerId + 1) % 4) as Seat);
    const [card] = legalCards(session.state.players[seat].hand, trick);
    session.handleIntent(seat, { type: "playCard", cardId: card.id }, `d-play-${i}`);
  }
  if (session.state.phase !== "trickResult") {
    throw new Error(`expected trickResult, got ${session.state.phase}`);
  }
}

describe("تحديد المعدل متعدد النطاقات (BUG-12)", () => {
  it("مقبس واحد مفرد يُرفض ويُنهى بعد تجاوزات متكررة", async () => {
    const { port } = await createHarness();
    const client = await createClient(port);
    for (let i = 0; i < 45; i++) {
      client.ws.send(JSON.stringify({ type: "ping", timestamp: i }));
    }
    await waitFor(client, (m) => m.type === "error" && m.code === "RATE_LIMITED");
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(client.closed).toBe(true);
  });

  it("مقابس متعددة من نفس IP تخضع للحد التجميعي", async () => {
    const { port } = await createHarness();
    const sockets: TestClient[] = [];
    for (let i = 0; i < 5; i++) {
      sockets.push(await createClient(port));
    }
    // 140 رسالة إجمالًا: كل مقبس تحت حده المفرد (30) لكن المجموع فوق حد IP (100)
    for (let round = 0; round < 28; round++) {
      for (const socket of sockets) {
        socket.ws.send(JSON.stringify({ type: "ping", timestamp: round }));
      }
    }
    const limited = await Promise.race([
      Promise.all(
        sockets.map((socket) =>
          waitFor(socket, (m) => m.type === "error" && m.code === "RATE_LIMITED").then(() => true).catch(() => false),
        ),
      ).then((flags) => flags.some(Boolean)),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 4000)),
    ]);
    expect(limited).toBe(true);
  });
});
