import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";

vi.mock("react-native", () => ({
  Platform: { OS: "web" },
}));

vi.mock("expo-linking", () => ({
  createURL: (path: string) => `tarneeb://${path}`,
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock("../lib/_core/auth", () => ({
  getSessionToken: vi.fn(async () => null),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
    removeItem: vi.fn(async () => undefined),
  },
}));

import {
  canClaimRemainingTricks,
  claimRemainingTricks,
  createHomeState,
  createRound,
} from "../lib/tarneeb/engine";
import { GameSession } from "../lib/tarneeb/game-session";
import { PROTOCOL_VERSION } from "../lib/tarneeb/network-protocol";
import {
  parseJoinDeepLinkFromUrl,
  pickQuickPlayRoom,
  type PublicLobbyRoomSummary,
} from "../lib/tarneeb/online-lobby-context";
import { resolveTapAction } from "../lib/tarneeb/tap-select";
import type { Card, MatchState, Rank, Seat, Suit } from "../lib/tarneeb/types";
import { MatchManager } from "../server/game/match-manager";
import { RoomManager } from "../server/game/room-manager";
import { ServerMatchRunner } from "../server/game/server-match-runner";
import type { SimulatedIdentity } from "../server/game/simulated-player-pool";
import { WsTransport } from "../server/game/ws-transport";

const SUITS: readonly Suit[] = ["spades", "hearts", "diamonds", "clubs"];
const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const FORBIDDEN_LEAK_TOKENS = ["isVirtual", "personaId", "bot-", "lobbySimulation"] as const;

function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function assertNoBotLeak(payload: unknown, label: string): void {
  const raw = JSON.stringify(payload);
  for (const token of FORBIDDEN_LEAK_TOKENS) {
    expect(raw, `${label} leaked "${token}"`).not.toContain(token);
  }
}

/**
 * يبني حالة لعب نظامية في الجولة مع سجل لطوش يحتوي على كل ورقة ليست ضمن
 * الأيدي المحددة (حتى يكون مجموع اللطوش + اليد == 13 تمامًا).
 */
function makeClaimState(opts: {
  leaderId?: Seat;
  trumpSuit?: Suit;
  myHand: Card[];
  otherHands?: Partial<Record<Seat, Card[]>>;
  unseenOverrides?: Card[];
  inProgressPlays?: { playerId: Seat; card: Card }[];
}): MatchState {
  const base = createRound(createHomeState({ targetScore: 31, matchId: "claim-test" }), true);
  const leaderId = opts.leaderId ?? 0;
  const trumpSuit = opts.trumpSuit ?? "spades";
  const myHand = opts.myHand;
  const remaining = myHand.length;
  const playedTricksCount = 13 - remaining;

  const heldKeys = new Set<string>(myHand.map((c) => `${c.suit}:${c.rank}`));
  for (const c of opts.unseenOverrides ?? []) {
    heldKeys.add(`${c.suit}:${c.rank}`);
  }
  const pool: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      if (!heldKeys.has(`${suit}:${rank}`)) {
        pool.push(card(suit, rank));
      }
    }
  }

  const tricks = Array.from({ length: playedTricksCount }, (_, idx) => {
    const chunk = pool.slice(idx * 4, idx * 4 + 4);
    return {
      trickNumber: idx + 1,
      winnerId: 0 as Seat,
      winnerName: "أنت",
      plays: chunk.map((c, playIdx) => ({
        playerId: playIdx as Seat,
        playerName: `لاعب ${playIdx + 1}`,
        card: c,
      })),
    };
  });

  const extraLeftover = pool.slice(playedTricksCount * 4);
  const defaultOpponentCards = [...(opts.unseenOverrides ?? []), ...extraLeftover];
  const players = base.players.map((p) => {
    if (p.id === 0) {
      return { ...p, hand: myHand, handCount: myHand.length };
    }
    const assigned = opts.otherHands?.[p.id] ?? defaultOpponentCards.slice((p.id - 1) * remaining, p.id * remaining);
    return { ...p, hand: assigned, handCount: assigned.length };
  });

  return {
    ...base,
    phase: "playing",
    status: "active",
    players,
    bidding: {
      currentPlayer: leaderId,
      highestBid: 7,
      highestBidder: 0,
      activeSeats: { 0: true, 1: false, 2: false, 3: false },
      bids: [],
      trumpSuit,
    },
    trick: {
      leaderId,
      leadSuit: opts.inProgressPlays?.[0]?.card.suit ?? null,
      plays: opts.inProgressPlays ?? [],
    },
    lastTrick: null,
    tricksWon: { 0: Math.min(playedTricksCount, 7), 1: Math.max(0, playedTricksCount - 7) },
    matchLog: { bids: [], tricks },
  };
}

function makeRoomSummary(overrides: Partial<PublicLobbyRoomSummary> & { roomId: string }): PublicLobbyRoomSummary {
  return {
    title: "مجلس",
    targetScore: 31,
    status: "open",
    occupiedCount: 2,
    round: 0,
    scores: [0, 0],
    seats: [
      { seat: 0, seatState: "occupied", connected: true, name: "سالم" },
      { seat: 1, seatState: "occupied", connected: true, name: "رامي" },
      { seat: 2, seatState: "open", connected: false },
      { seat: 3, seatState: "open", connected: false },
    ],
    createdAt: 1000,
    joinable: true,
    ...overrides,
  };
}

function makeBot(id: string, name: string): SimulatedIdentity {
  return {
    publicId: id,
    name,
    personaId: "hassan",
    avatarKey: "avatar-1",
    gender: "male",
    level: 3,
    title: "ضيف المجلس",
  };
}

interface WsMsg {
  type: string;
  [key: string]: unknown;
}

class WsClient {
  readonly ws: WebSocket;
  readonly messages: WsMsg[] = [];
  closeCode: number | null = null;
  private waiters: Array<(msg: WsMsg) => boolean> = [];

  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on("message", (raw) => {
      const parsed = JSON.parse(raw.toString()) as WsMsg;
      this.messages.push(parsed);
      this.waiters = this.waiters.filter((fn) => !fn(parsed));
    });
    ws.on("close", (code) => {
      this.closeCode = code;
    });
  }

  send(payload: Record<string, unknown>): void {
    this.ws.send(JSON.stringify(payload));
  }

  waitFor(predicate: (msg: WsMsg) => boolean, timeoutMs = 2500): Promise<WsMsg> {
    const existing = this.messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for WS message. Seen: ${JSON.stringify(this.messages)}`));
      }, timeoutMs);
      this.waiters.push((msg) => {
        if (!predicate(msg)) return false;
        clearTimeout(timer);
        resolve(msg);
        return true;
      });
    });
  }

  waitForNext(startIndex: number, predicate: (msg: WsMsg) => boolean, timeoutMs = 2500): Promise<WsMsg> {
    for (let i = startIndex; i < this.messages.length; i += 1) {
      if (predicate(this.messages[i])) return Promise.resolve(this.messages[i]);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for next WS message from index ${startIndex}. Seen: ${JSON.stringify(this.messages.slice(startIndex))}`));
      }, timeoutMs);
      this.waiters.push((msg) => {
        if (!predicate(msg)) return false;
        clearTimeout(timer);
        resolve(msg);
        return true;
      });
    });
  }

  waitClose(timeoutMs = 2500): Promise<number> {
    if (this.closeCode !== null) return Promise.resolve(this.closeCode);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Timed out waiting for WS close")), timeoutMs);
      this.ws.once("close", (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      // Ignore already-closed sockets
    }
  }
}

async function connectClient(port: number, userId: string, name: string): Promise<WsClient> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
    headers: { "x-user-id": userId, "x-user-name": encodeURIComponent(name) },
  });
  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
  return new WsClient(ws);
}

const cleanupFns: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const fn of cleanupFns.splice(0).reverse()) {
    await fn();
  }
});

describe("Wave 1.2 — Friends rooms & table fluidity", () => {
  describe("canClaimRemainingTricks & claimRemainingTricks", () => {
    it("allows claim when holding only highest remaining trumps", () => {
      const state = makeClaimState({
        trumpSuit: "spades",
        myHand: [card("spades", 14), card("spades", 13), card("spades", 12)],
      });
      expect(canClaimRemainingTricks(state, 0)).toBe(true);

      const claimed = claimRemainingTricks(state, 0);
      expect(claimed.phase).toBe("roundResult");
      expect(claimed.tricksWon[0]).toBe(state.tricksWon[0] + 3);
      expect(claimed.scores[0]).toBe(claimed.tricksWon[0]);
      expect(claimed.players.every((p) => p.hand.length === 0 && p.handCount === 0)).toBe(true);
    });

    it("allows claim for mixed hand with enough top trumps and winning side cards", () => {
      // 1 unseen trump (spades 10), we hold spades 14 (beats 10), plus hearts 14 (only unseen hearts are lower)
      const state = makeClaimState({
        trumpSuit: "spades",
        myHand: [card("spades", 14), card("hearts", 14)],
        unseenOverrides: [card("spades", 10), card("hearts", 9)],
      });
      expect(canClaimRemainingTricks(state, 0)).toBe(true);
    });

    it("rejects claim when unseen higher trump exists, not leader, trick started, or fewer than 2 cards", () => {
      const unseenHigherTrump = makeClaimState({
        trumpSuit: "spades",
        myHand: [card("spades", 13), card("spades", 12)],
        unseenOverrides: [card("spades", 14)],
      });
      expect(canClaimRemainingTricks(unseenHigherTrump, 0)).toBe(false);

      const notLeader = makeClaimState({
        leaderId: 1,
        myHand: [card("spades", 14), card("spades", 13)],
      });
      expect(canClaimRemainingTricks(notLeader, 0)).toBe(false);

      const midTrick = makeClaimState({
        myHand: [card("spades", 14), card("spades", 13)],
        inProgressPlays: [{ playerId: 1, card: card("hearts", 2) }],
      });
      expect(canClaimRemainingTricks(midTrick, 0)).toBe(false);

      const singleCard = makeClaimState({
        myHand: [card("spades", 14)],
      });
      expect(canClaimRemainingTricks(singleCard, 0)).toBe(false);

      const insufficientTopTrumps = makeClaimState({
        trumpSuit: "spades",
        myHand: [card("spades", 14), card("hearts", 14), card("clubs", 14)],
        unseenOverrides: [card("spades", 10), card("spades", 9)],
      });
      expect(canClaimRemainingTricks(insufficientTopTrumps, 0)).toBe(false);
    });

    it("is strictly fair and ignores hidden opponent hands", () => {
      const stateA = makeClaimState({
        trumpSuit: "spades",
        myHand: [card("spades", 14), card("spades", 13)],
        otherHands: {
          1: [card("hearts", 2), card("hearts", 3)],
          2: [card("clubs", 2), card("clubs", 3)],
          3: [card("diamonds", 2), card("diamonds", 3)],
        },
      });
      const stateB = makeClaimState({
        trumpSuit: "spades",
        myHand: [card("spades", 14), card("spades", 13)],
        otherHands: {
          1: [card("spades", 11), card("spades", 10)],
          2: [card("hearts", 14), card("clubs", 14)],
          3: [card("diamonds", 14), card("diamonds", 13)],
        },
      });
      expect(canClaimRemainingTricks(stateA, 0)).toBe(true);
      expect(canClaimRemainingTricks(stateB, 0)).toBe(true);
    });
  });

  describe("resolveTapAction", () => {
    it("keeps two-tap behavior by default and supports one-tap forced card", () => {
      expect(resolveTapAction(null, "spades-14")).toBe("select");
      expect(resolveTapAction("spades-14", "spades-14")).toBe("play");
      expect(resolveTapAction(null, "spades-14", { singleLegalPlay: false })).toBe("select");
      expect(resolveTapAction(null, "spades-14", { singleLegalPlay: true })).toBe("play");
    });
  });

  describe("pickQuickPlayRoom", () => {
    it("prefers joinable open rooms with open seats, preferred targetScore, and higher occupancy", () => {
      const rooms: PublicLobbyRoomSummary[] = [
        makeRoomSummary({ roomId: "in-game", status: "in_game", occupiedCount: 4, joinable: false }),
        makeRoomSummary({
          roomId: "no-open-seat",
          targetScore: 41,
          occupiedCount: 3,
          seats: [
            { seat: 0, seatState: "occupied", connected: true, name: "أ" },
            { seat: 1, seatState: "occupied", connected: true, name: "ب" },
            { seat: 2, seatState: "occupied", connected: true, name: "ج" },
            { seat: 3, seatState: "reserved", connected: false },
          ],
        }),
        makeRoomSummary({ roomId: "t31-2", targetScore: 31, occupiedCount: 2, createdAt: 500 }),
        makeRoomSummary({ roomId: "t41-2", targetScore: 41, occupiedCount: 2, createdAt: 900 }),
        makeRoomSummary({ roomId: "t41-3", targetScore: 41, occupiedCount: 3, createdAt: 1200 }),
      ];

      expect(pickQuickPlayRoom(rooms, 41)?.roomId).toBe("t41-3");
      expect(pickQuickPlayRoom(rooms, 31)?.roomId).toBe("t31-2");
      expect(pickQuickPlayRoom([rooms[0]], 31)).toBeNull();
    });
  });

  describe("parseJoinDeepLinkFromUrl", () => {
    it("parses HTTPS App Links and custom schemes and strips hash fragments", () => {
      expect(parseJoinDeepLinkFromUrl("https://tarneb.duckdns.org/?join=abc123&k=sec#room")).toEqual({
        code: "ABC123",
        key: "sec",
      });
      expect(parseJoinDeepLinkFromUrl("tarneeb://?join=xyz789#top")).toEqual({
        code: "XYZ789",
        key: null,
      });
      expect(parseJoinDeepLinkFromUrl("https://tarneb.duckdns.org/settings")).toBeNull();
    });
  });

  describe("RoomManager swapLobbySeats & kickLobbySeat", () => {
    it("enforces host/guest permissions, updates reserved playerId, and releases kicked bots", () => {
      const rm = new RoomManager();
      const room = rm.createLobbyRoom({
        hostPlayerId: "host-1",
        hostName: "مضيف",
        visibility: "public",
        targetScore: 31,
        prefillBots: [makeBot("bot-alpha", "طارق")],
      });
      const guestJoin = rm.joinLobbyRoom(room, { playerId: "guest-1", name: "ليلى" }, { bypassKeyForPublic: true });
      expect(guestJoin.seat).toBe(2);
      expect(rm.setSeatReserved(room.roomId, "host-1", 3, true).success).toBe(true);

      // Guest cannot swap other seats or take reserved seat
      expect(rm.swapLobbySeats(room.roomId, "guest-1", 0, 1).success).toBe(false);
      expect(rm.swapLobbySeats(room.roomId, "guest-1", 2, 3).success).toBe(false);

      // Host swaps reserved seat 3 with bot seat 1 -> reserved playerId updates to reserved-1
      expect(rm.swapLobbySeats(room.roomId, "host-1", 1, 3).success).toBe(true);
      expect(room.seats[1]?.presence).toBe("reserved");
      expect(room.seats[1]?.playerId).toBe("reserved-1");
      expect(room.seats[3]?.playerId).toBe("bot-alpha");

      // Host unreserves seat 1, guest moves self into open seat 1
      expect(rm.setSeatReserved(room.roomId, "host-1", 1, false).success).toBe(true);
      expect(rm.swapLobbySeats(room.roomId, "guest-1", 2, 1).success).toBe(true);
      expect(room.seats[1]?.playerId).toBe("guest-1");
      expect(room.seats[2]).toBeNull();

      // Host cannot kick self or empty seat
      expect(rm.kickLobbySeat(room.roomId, "host-1", 0).success).toBe(false);
      expect(rm.kickLobbySeat(room.roomId, "host-1", 2).success).toBe(false);

      // Host kicks bot -> returns releasedBotIds
      const botKick = rm.kickLobbySeat(room.roomId, "host-1", 3);
      expect(botKick.success).toBe(true);
      expect(botKick.releasedBotIds).toEqual(["bot-alpha"]);

      // Host kicks human -> returns kickedPlayerId
      const humanKick = rm.kickLobbySeat(room.roomId, "host-1", 1);
      expect(humanKick.success).toBe(true);
      expect(humanKick.kickedPlayerId).toBe("guest-1");

      // Rejects kick once match started
      room.status = "in_game";
      expect(rm.kickLobbySeat(room.roomId, "host-1", 0).success).toBe(false);
    });
  });

  describe("WsTransport integration (swapSeat, kickSeat, rematchVote, claimRemaining)", () => {
    it("handles swapSeat, kickSeat (4001 KICKED), rematchVote auto-rematch, and claimRemaining", async () => {
      const server: Server = createServer();
      const rooms = new RoomManager();
      const matches = new MatchManager();
      const matchRunner = new ServerMatchRunner({
        rng: () => 0.5,
        aiBidDelayMs: [10_000, 10_000],
        aiPlayDelayMs: [10_000, 10_000],
        onSessionReplaced: (roomId, newSession) => matches.replaceSession(roomId, newSession),
      });
      const releasedBots: string[] = [];
      const transport = new WsTransport(server, rooms, matches, "/ws", {
        windowMs: 60_000,
        matchRunner,
        onBotReleased: (ids) => releasedBots.push(...ids),
        authenticateUpgrade: async (req) => {
          const id = req.headers["x-user-id"];
          const name = req.headers["x-user-name"];
          if (typeof id !== "string" || !id) return null;
          return { id, name: typeof name === "string" ? decodeURIComponent(name) : id };
        },
      });
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
      const port = (server.address() as AddressInfo).port;
      cleanupFns.push(async () => {
        matchRunner.destroy();
        transport.destroy();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      });

      const room = rooms.createLobbyRoom({
        hostPlayerId: "u-host",
        hostName: "المضيف",
        visibility: "public",
        targetScore: 31,
      });

      const host = await connectClient(port, "u-host", "المضيف");
      const guestA = await connectClient(port, "u-guest-a", "أحمد");
      const guestB = await connectClient(port, "u-guest-b", "سارة");
      cleanupFns.push(() => {
        host.close();
        guestA.close();
        guestB.close();
      });

      host.send({ type: "hello", version: PROTOCOL_VERSION, roomId: room.roomId, key: room.roomKey, name: "المضيف" });
      await host.waitFor((m) => m.type === "welcome");
      guestA.send({ type: "hello", version: PROTOCOL_VERSION, roomId: room.roomId, key: room.roomKey, name: "أحمد" });
      await guestA.waitFor((m) => m.type === "welcome");
      guestB.send({ type: "hello", version: PROTOCOL_VERSION, roomId: room.roomId, key: room.roomKey, name: "سارة" });
      await guestB.waitFor((m) => m.type === "welcome");

      // 1) swapSeat: host swaps seat 1 (guestA) and seat 2 (guestB)
      const gAStart = guestA.messages.length;
      const gBStart = guestB.messages.length;
      const hostSwapStart = host.messages.length;
      host.send({ type: "intent", requestId: "swap-1", intent: { type: "swapSeat", fromSeat: 1, toSeat: 2 } });
      const gAWelcome = await guestA.waitForNext(gAStart, (m) => m.type === "welcome");
      const gBWelcome = await guestB.waitForNext(gBStart, (m) => m.type === "welcome");
      const swapState = await host.waitForNext(hostSwapStart, (m) => m.type === "online_room_state");
      expect(gAWelcome.seat).toBe(2);
      expect(gBWelcome.seat).toBe(1);
      assertNoBotLeak(swapState, "swapSeat online_room_state");

      // 2) kickSeat: host kicks seat 1 (guestB) -> KICKED error + close code 4001
      const gBKickStart = guestB.messages.length;
      host.send({ type: "intent", requestId: "kick-1", intent: { type: "kickSeat", seat: 1 } });
      const kickError = await guestB.waitForNext(gBKickStart, (m) => m.type === "error");
      expect(kickError.code).toBe("KICKED");
      expect(await guestB.waitClose()).toBe(4001);
      expect(releasedBots).toEqual([]);

      // 3) Start match, verify claimRemaining rejected when invalid and accepted when guaranteed
      const gsStart = host.messages.length;
      expect(transport.startLobbyMatch(room.roomId)).toBe(true);
      await host.waitForNext(gsStart, (m) => m.type === "game_state");

      const session = matches.getSession(room.roomId)!;
      const badClaimStart = host.messages.length;
      host.send({ type: "intent", requestId: "claim-bad", intent: { type: "claimRemaining" } });
      const badClaimErr = await host.waitForNext(badClaimStart, (m) => m.type === "error" && m.requestId === "claim-bad");
      expect(badClaimErr.code).toBe("INVALID_INTENT");

      const validClaimState = makeClaimState({
        leaderId: 0,
        trumpSuit: "spades",
        myHand: [card("spades", 14), card("spades", 13)],
      });
      (session as unknown as { _state: MatchState })._state = validClaimState;
      const goodClaimStart = host.messages.length;
      host.send({ type: "intent", requestId: "claim-ok", intent: { type: "claimRemaining" } });
      const claimedMsg = await host.waitForNext(
        goodClaimStart,
        (m) => m.type === "game_state" && (m.state as MatchState).phase === "roundResult",
      );
      expect((claimedMsg.state as MatchState).phase).toBe("roundResult");

      // 4) Simulate finished match -> rematchVote tracks votes & auto-starts rematch when all humans vote true
      const finishedState: MatchState = {
        ...session.state,
        phase: "roundResult",
        status: "completed",
        scores: { 0: 35, 1: 12 },
      };
      (session as unknown as { _state: MatchState })._state = finishedState;
      transport.notifyLobbyStateChange(room.roomId, finishedState);

      const gAVoteStart = guestA.messages.length;
      guestA.send({ type: "intent", requestId: "vote-a", intent: { type: "rematchVote", vote: true } });
      const votedState = await guestA.waitForNext(
        gAVoteStart,
        (m) => m.type === "online_room_state" && Array.isArray(m.rematchVotes) && m.rematchVotes.includes(2),
      );
      expect(votedState.rematchVotes).toContain(2);

      const hostRematchStart = host.messages.length;
      host.send({ type: "intent", requestId: "vote-host", intent: { type: "rematchVote", vote: true } });
      const newWelcome = await host.waitForNext(hostRematchStart, (m) => m.type === "welcome");
      const newGame = await host.waitForNext(
        hostRematchStart,
        (m) => m.type === "game_state" && (m.state as MatchState).status === "active",
      );
      expect(newWelcome.seat).toBe(0);
      expect((newGame.state as MatchState).status).toBe("active");
    });

    it("rejects claimRemaining directly in GameSession when not guaranteed", () => {
      const session = new GameSession({ matchId: "direct-claim" });
      session.joinSeat(0, "أنت", "p0");
      session.startMatch({
        0: { name: "أنت", isHuman: true },
        1: { name: "س", isHuman: false },
        2: { name: "ص", isHuman: false },
        3: { name: "ع", isHuman: false },
      });
      const res = session.handleIntent(0, { type: "claimRemaining" }, "req-1");
      expect(res.success).toBe(false);
      session.destroy();
    });
  });

  describe("Static config & UI contracts", () => {
    it("keeps Android App Links and valid version/versionCode metadata", () => {
      const configSrc = readFileSync(join(process.cwd(), "app.config.ts"), "utf8");
      expect(configSrc).toContain('scheme: "https"');
      expect(configSrc).toContain('host: "tarneb.duckdns.org"');
      expect(configSrc).toMatch(/version:\s*"\d+\.\d+\.\d+"/);
      const vcMatch = configSrc.match(/versionCode:\s*(\d+)/);
      expect(vcMatch).not.toBeNull();
      expect(Number(vcMatch![1])).toBeGreaterThanOrEqual(10047);
    });

    it("activates DropTarget on UI thread using progress.value and useAppTheme", () => {
      const tableSrc = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
      const start = tableSrc.indexOf("function DropTarget(");
      expect(start).toBeGreaterThan(-1);
      const dropTargetSlice = tableSrc.slice(start, start + 1100);
      expect(dropTargetSlice).not.toContain("return null;");
      expect(dropTargetSlice).toContain("useAppTheme()");
      expect(dropTargetSlice).toContain("progress.value");
      expect(dropTargetSlice).toContain("styles.dropTarget");
    });
  });
});
