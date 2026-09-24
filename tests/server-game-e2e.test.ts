import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { WebSocket } from "ws";

import { MatchManager } from "../server/game/match-manager";
import { RoomManager } from "../server/game/room-manager";
import { WsTransport } from "../server/game/ws-transport";
import { normalizeServerMessage, PROTOCOL_VERSION } from "../lib/tarneeb/network-protocol";
import { currentSeatOf, expectedLastTrickWinner, firstLegalCardId, longestSuitFor, seededRandom } from "./server-driver";
import type { GameSession } from "../lib/tarneeb/game-session";
import type { Seat } from "../lib/tarneeb/types";

interface TestClient {
  ws: WebSocket;
  log: Array<Record<string, unknown>>;
}

const transports: WsTransport[] = [];
const servers: Server[] = [];
const clients: WebSocket[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const client of clients.splice(0)) {
    try {
      client.terminate();
    } catch {
      // التجاهل آمن عند التنظيف.
    }
  }
  for (const transport of transports.splice(0)) transport.destroy();
  for (const server of servers.splice(0)) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

async function createHarness() {
  const rooms = new RoomManager();
  const matches = new MatchManager();
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const transport = new WsTransport(server, rooms, matches);
  transports.push(transport);
  servers.push(server);
  return { rooms, matches, port };
}

function createClient(port: number): Promise<TestClient> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const client: TestClient = { ws, log: [] };
    ws.on("message", (data) => {
      try {
        client.log.push(JSON.parse(data.toString()));
      } catch {
        // تجاهل غير JSON بالاختبار
      }
    });
    ws.on("open", () => {
      clients.push(ws);
      resolve(client);
    });
    ws.on("error", () => reject(new Error("connect failed")));
    setTimeout(() => reject(new Error("connect timeout")), 3000);
  });
}

async function waitState(
  matches: MatchManager,
  roomId: string,
  predicate: () => boolean,
  timeoutMs = 5000,
): Promise<void> {
  void matches;
  void roomId;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (predicate()) return;
    if (Date.now() > deadline) throw new Error("timeout waiting for session state");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function joinFour(port: number, rooms: RoomManager) {
  const room = rooms.createRoom("creator", "المضيف");
  const seats: TestClient[] = [];
  const welcomes: Array<Record<string, unknown>> = [];
  for (const name of ["المضيف", "أول", "ثان", "ثالث"]) {
    const client = await createClient(port);
    client.ws.send(JSON.stringify({ type: "hello", version: PROTOCOL_VERSION, roomId: room.joinCode, key: room.roomKey, name }));
    const welcome = await waitForMessage(client, (m) => m.type === "welcome");
    seats.push(client);
    welcomes.push(welcome);
  }
  expect(welcomes.map((w) => w.seat).sort()).toEqual([0, 1, 2, 3]);
  return { room, seats, welcomes };
}

async function waitForMessage(
  client: TestClient,
  predicate: (msg: Record<string, unknown>) => boolean,
  timeoutMs = 5000,
): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = client.log.find(predicate);
    if (found) return found;
    if (Date.now() > deadline) throw new Error("timeout waiting for message");
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
}

let requestCounter = 0;
function sendIntent(client: TestClient, intent: Record<string, unknown>): string {
  const requestId = `e2e-${++requestCounter}`;
  client.ws.send(JSON.stringify({ type: "intent", requestId, intent }));
  return requestId;
}

type SessionOf = () => GameSession;

async function driveBiddingAndTrumpWS(sessionOf: SessionOf, roomId: string, seats: TestClient[]): Promise<void> {
  let guard = 0;
  while (sessionOf().state.phase === "bidding" && guard++ < 24) {
    const live = sessionOf();
    const seat = live.state.bidding.currentPlayer;
    const bidsBefore = live.state.bidding.bids.length;
    sendIntent(seats[seat], { type: "bid", bid: seat === 0 && live.state.bidding.highestBid === null ? 7 : null });
    await waitForSessionPredicate(
      sessionOf,
      () => sessionOf().state.bidding.bids.length > bidsBefore || sessionOf().state.phase !== "bidding",
    );
  }
  const afterBidding = sessionOf();
  if (afterBidding.state.phase !== "trump") throw new Error(`expected trump, got ${afterBidding.state.phase}`);
  const bidder = afterBidding.state.bidding.highestBidder!;
  sendIntent(seats[bidder], { type: "trump", suit: longestSuitFor(afterBidding, bidder) });
  await waitForSessionPhase(sessionOf, roomId, "playing");
}

async function waitForSessionPredicate(sessionOf: SessionOf, predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  void sessionOf;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (predicate()) return;
    if (Date.now() > deadline) throw new Error("timeout waiting for session state");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function waitForSessionPhase(sessionOf: SessionOf, roomId: string, phase: string, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if ((sessionOf().state.phase as string) === phase) return;
    if (Date.now() > deadline) throw new Error(`timeout waiting for phase ${phase}, now ${sessionOf().state.phase}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  void roomId;
}

describe("رحلة مباراة كاملة عبر الشبكة (E2E حتمية)", () => {
  it("إنشاء وجلوس وبدء ومزايدة وطرنيب و13 لمّة ونتيجة وجولة ثانية وإكمال", async () => {
    vi.spyOn(Math, "random").mockImplementation(seededRandom(20240517));
    const { rooms, matches, port } = await createHarness();
    const { room, seats } = await joinFour(port, rooms);
    const sessionOf = () => matches.getSession(room.roomId)!;

    // بدء المضيف (المقعد 0)
    seats[0].ws.send(JSON.stringify({ type: "intent", requestId: "e2e-ready", intent: { type: "ready" } }));
    await waitState(matches, room.roomId, () => sessionOf().state.phase === "bidding");
    expect(sessionOf().state.round).toBe(1);

    let roundsPlayed = 0;
    // سياسة حتمية: المقعد 0 يطلب 7 أول فرصة، البقية تمرر؛ الأطول طرنيب؛ أول ورقة قانونية.
    while (sessionOf().state.status !== "completed" && roundsPlayed < 15) {
      const session = sessionOf();
      expect(session.state.phase).toBe("bidding");
      let guard = 0;
      while (sessionOf().state.phase === "bidding" && guard++ < 24) {
        const live = sessionOf();
        const seat = live.state.bidding.currentPlayer;
        const bidsBefore = live.state.bidding.bids.length;
        sendIntent(seats[seat], { type: "bid", bid: seat === 0 && live.state.bidding.highestBid === null ? 7 : null });
        await waitState(
          matches,
          room.roomId,
          () => sessionOf().state.bidding.bids.length > bidsBefore || sessionOf().state.phase !== "bidding",
        );
        // إيقاع هادئ يحترم حد المعدل (30/ث للمقبس) — يحاكي لاعبين حقيقيين.
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      const afterBidding = sessionOf();
      expect(afterBidding.state.phase).toBe("trump");
      const bidder = afterBidding.state.bidding.highestBidder!;
      sendIntent(seats[bidder], { type: "trump", suit: longestSuitFor(afterBidding, bidder) });
      await waitState(matches, room.roomId, () => sessionOf().state.phase === "playing");

      for (let trick = 0; trick < 13; trick++) {
        let plays = 0;
        let playGuard = 0;
        while (sessionOf().state.phase === "playing" && sessionOf().state.trick.plays.length < 4 && playGuard++ < 8) {
          const live = sessionOf();
          const seat = currentSeatOf(live);
          const before = live.state.trick.plays.length;
          sendIntent(seats[seat], { type: "playCard", cardId: firstLegalCardId(live, seat) });
          await waitState(
            matches,
            room.roomId,
            () => sessionOf().state.trick.plays.length > before || sessionOf().state.phase !== "playing",
          );
          plays++;
        }
        expect(plays).toBe(4);
        // كل اللطوش بما فيها 13 تمر trickResult (وقفة رؤية)، والإكمال في nextTrick.
        expect(sessionOf().state.phase).toBe("trickResult");
        const logged = sessionOf().state.matchLog.tricks.at(-1)!;
        expect(logged.trickNumber).toBe(trick + 1);
        expect(logged.winnerId).toBe(expectedLastTrickWinner(sessionOf()));
        sendIntent(seats[0], { type: "nextTrick" });
        await waitState(matches, room.roomId, () => sessionOf().state.phase !== "trickResult");
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      expect(sessionOf().state.phase).toBe("roundResult");
      roundsPlayed++;
      expect(sessionOf().state.round).toBe(roundsPlayed);
      if (sessionOf().state.status !== "completed") {
        sendIntent(seats[0], { type: "nextRound" });
        await waitState(matches, room.roomId, () => sessionOf().state.phase === "bidding");
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    }

    const final = sessionOf();
    expect(final.state.status).toBe("completed");
    expect(roundsPlayed).toBeGreaterThanOrEqual(2);

    // النهائية الطرفية: رفض + تجميد + بلا توزيع
    const frozen = JSON.stringify({
      scores: final.state.scores,
      round: final.state.round,
      tricks: final.state.matchLog.tricks.length,
      hands: final.state.players.map((p) => p.hand.length),
    });
    const winner = final.state.scores[0] >= final.state.scores[1] ? 0 : 1;
    sendIntent(seats[0], { type: "nextRound" });
    await new Promise((resolve) => setTimeout(resolve, 250));
    const after = sessionOf();
    expect(after.state.status).toBe("completed");
    expect(
      JSON.stringify({
        scores: after.state.scores,
        round: after.state.round,
        tricks: after.state.matchLog.tricks.length,
        hands: after.state.players.map((p) => p.hand.length),
      }),
    ).toBe(frozen);
    expect(after.state.scores[0] >= after.state.scores[1] ? 0 : 1).toBe(winner);
  }, 120000);

  it("انقطاع وإعادة اتصال أثناء اللعب بنفس المقعد والحالة", async () => {
    vi.spyOn(Math, "random").mockImplementation(seededRandom(77));
    const { rooms, matches, port } = await createHarness();
    const { room, seats } = await joinFour(port, rooms);
    const sessionOf = () => matches.getSession(room.roomId)!;
    seats[0].ws.send(JSON.stringify({ type: "intent", requestId: "e2e-r", intent: { type: "ready" } }));
    await waitState(matches, room.roomId, () => sessionOf().state.phase === "bidding");
    await driveBiddingAndTrumpWS(sessionOf, room.roomId, seats);

    // لعب ورقتين من اللمة الأولى ثم قطع المقعد 2
    for (let i = 0; i < 2; i++) {
      const live = sessionOf();
      const seat = currentSeatOf(live);
      sendIntent(seats[seat], { type: "playCard", cardId: firstLegalCardId(live, seat) });
      const before = live.state.trick.plays.length;
      await waitState(matches, room.roomId, () => sessionOf().state.trick.plays.length > before);
    }
    const handBefore = [...sessionOf().state.players[2].hand.map((c) => c.id)];
    const scoreBefore = JSON.stringify(sessionOf().state.scores);

    // إغلاق مقبس المقعد 2 ثم عودة بنفس الهوية
    const oldSocket = seats[2].ws;
    const helloLog = (
      await (async () => {
        // استخراج التوكن من آخر welcome للمقعد 2 عبر جلسة مباشرة (نفس العملية)
        const ps = sessionOf().getSession(2)!;
        return { playerId: ps.playerId, token: ps.reconnectToken };
      })()
    );
    oldSocket.terminate();
    await waitState(matches, room.roomId, () => sessionOf().getSession(2)?.connected === false);

    const newcomer = await createClient(port);
    newcomer.ws.send(
      JSON.stringify({ type: "reconnect", roomId: room.roomId, playerId: helloLog.playerId, reconnectToken: helloLog.token }),
    );
    const restored = await waitForMessage(newcomer, (m) => m.type === "game_state");
    expect(restored).toBeDefined();
    expect(sessionOf().getSession(2)?.playerId).toBe(helloLog.playerId);
    expect(sessionOf().getSession(2)?.connected).toBe(true);
    expect(sessionOf().state.players[2].hand.map((c) => c.id)).toEqual(handBefore);
    expect(JSON.stringify(sessionOf().state.scores)).toBe(scoreBefore);

    // إكمال اللمة يثبت استمرار اللعب
    const live = sessionOf();
    const seat = currentSeatOf(live);
    const seatClient = seat === 2 ? newcomer : seats[seat];
    sendIntent(seatClient, { type: "playCard", cardId: firstLegalCardId(live, seat) });
    await waitState(matches, room.roomId, () => sessionOf().state.trick.plays.length === 3);
  }, 60000);

  it("عمليات عدائية مرفوضة: مفتاح خاطئ وتكرار وready نشط وجولة بعد الاكتمال وحالة مشوهة", async () => {
    vi.spyOn(Math, "random").mockImplementation(seededRandom(913));
    const { rooms, matches, port } = await createHarness();
    const { room, seats } = await joinFour(port, rooms);
    const sessionOf = () => matches.getSession(room.roomId)!;

    // مفتاح خاطئ بمقبس جديد
    const intruder = await createClient(port);
    intruder.ws.send(JSON.stringify({ type: "hello", version: PROTOCOL_VERSION, roomId: room.joinCode, key: "WRONG", name: "دخيل" }));
    const keyError = await waitForMessage(intruder, (m) => m.type === "error");
    expect(keyError.code).toBe("INVALID_KEY");

    seats[0].ws.send(JSON.stringify({ type: "intent", requestId: "e2e-r", intent: { type: "ready" } }));
    await waitState(matches, room.roomId, () => sessionOf().state.phase === "bidding");

    // ready أثناء النشاط مرفوض
    seats[0].ws.send(JSON.stringify({ type: "intent", requestId: "e2e-r2", intent: { type: "ready" } }));
    const readyError = await waitForMessage(seats[0], (m) => m.type === "error" && m.requestId === "e2e-r2");
    expect(readyError.code).toBe("NOT_STARTABLE");

    // غير المضيف nextTrick مرفوض برمز صريح
    await driveBiddingAndTrumpWS(sessionOf, room.roomId, seats);
    for (let i = 0; i < 4; i++) {
      const live = sessionOf();
      const seat = currentSeatOf(live);
      const before = live.state.trick.plays.length;
      sendIntent(seats[seat], { type: "playCard", cardId: firstLegalCardId(live, seat) });
      await waitState(matches, room.roomId, () => sessionOf().state.trick.plays.length > before || sessionOf().state.phase !== "playing");
    }
    seats[2].ws.send(JSON.stringify({ type: "intent", requestId: "e2e-evil", intent: { type: "nextTrick" } }));
    const evilError = await waitForMessage(seats[2], (m) => m.type === "error" && m.requestId === "e2e-evil");
    expect(evilError.code).toBe("NOT_HOST");

    // تكرار نفس الطلب (نفس المعرف) لا يقدم مرتين
    const tricksBefore = sessionOf().state.matchLog.tricks.length;
    const dupId = "e2e-dup-next";
    seats[0].ws.send(JSON.stringify({ type: "intent", requestId: dupId, intent: { type: "nextTrick" } }));
    seats[0].ws.send(JSON.stringify({ type: "intent", requestId: dupId, intent: { type: "nextTrick" } }));
    await waitState(matches, room.roomId, () => sessionOf().state.phase === "playing");
    expect(sessionOf().state.matchLog.tricks.length).toBe(tricksBefore);

    // حالة مشوهة لا تصل لمعالج الحالة
    expect(normalizeServerMessage({ type: "state", state: { nope: true } })).toBeNull();
  }, 60000);
});
