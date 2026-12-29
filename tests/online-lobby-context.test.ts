import { createRequire } from "node:module";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHomeState } from "../lib/tarneeb/engine";
import { matchEventFromState, roundEventFromState } from "../lib/tarneeb/progression/events";
import type { MatchState, Seat } from "../lib/tarneeb/types";

const require = createRequire(import.meta.url);
const { renderToStaticMarkup } = require("react-dom/server") as {
  renderToStaticMarkup: (element: React.ReactElement) => string;
};

const memoryStorage = new Map<string, string>();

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
    getItem: vi.fn(async (key: string) => memoryStorage.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      memoryStorage.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      memoryStorage.delete(key);
    }),
  },
}));

import {
  GUEST_TOKEN_STORAGE_KEY,
  OnlineLobbyProvider,
  buildLobbyWsUrl,
  parseGameServerMessage,
  parseLobbyServerMessage,
  parseOnlineMatchState,
  useOnlineLobby,
} from "../lib/tarneeb/online-lobby-context";

function makeRoundState(overrides: Partial<MatchState> = {}): MatchState {
  const base = createHomeState({ matchId: "online-m1", targetScore: 31 });
  return {
    ...base,
    matchMode: "onlineRoom",
    roomId: "room-abc",
    phase: "roundResult",
    status: "roundResult",
    round: 2,
    scores: { 0: 14, 1: 7 },
    players: [
      {
        id: 0,
        seat: 0,
        name: "أنت",
        team: 0,
        hand: [],
        handCount: 0,
        isHuman: true,
        avatarKey: "avatar-1",
        gender: "male",
        level: 6,
        title: "مخضرم",
      },
      {
        id: 1,
        seat: 1,
        name: "سامي",
        team: 1,
        hand: [],
        handCount: 0,
        isHuman: false,
        avatarKey: "avatar-2",
        gender: "male",
        level: 4,
        title: "هاوٍ",
      },
      {
        id: 2,
        seat: 2,
        name: "ليلى",
        team: 0,
        hand: [],
        handCount: 0,
        isHuman: false,
        avatarKey: "avatar-3",
        gender: "female",
        level: 8,
        title: "فارس الطاولة",
      },
      {
        id: 3,
        seat: 3,
        name: "طارق",
        team: 1,
        hand: [],
        handCount: 0,
        isHuman: false,
        avatarKey: "avatar-4",
        gender: "male",
        level: 5,
      },
    ],
    bidding: {
      currentPlayer: 0,
      highestBid: 8,
      highestBidder: 0,
      trumpSuit: "spades",
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
    },
    roundSummary: {
      bidderTeam: 0,
      bid: 8,
      madeContract: true,
      roundTricks: { 0: 8, 1: 5 },
      scoreChange: { 0: 8, 1: 0 },
    },
    ...overrides,
  };
}

describe("uniform room XP for onlineRoom mode", () => {
  it("awards mode='room' and aiLevel=null for onlineRoom even when only seat 0 is human", () => {
    const state = makeRoundState({ matchMode: "onlineRoom" });

    const roundEvent = roundEventFromState(state, { key: "onl-r1", aiLevel: "خبير", at: 1000 });
    expect(roundEvent).toMatchObject({
      mode: "room",
      aiLevel: null,
      bid: 8,
      madeContract: true,
      trump: "spades",
    });

    const matchWon = makeRoundState({
      matchMode: "onlineRoom",
      status: "completed",
      scores: { 0: 32, 1: 18 },
    });
    expect(matchEventFromState(matchWon, { aiLevel: "مبتدئ", at: 2000 })).toEqual({
      matchId: "online-m1",
      won: true,
      mode: "room",
      aiLevel: null,
      at: 2000,
    });

    const matchLost = makeRoundState({
      matchMode: "onlineRoom",
      status: "completed",
      scores: { 0: 14, 1: 31 },
    });
    expect(matchEventFromState(matchLost, { aiLevel: "خبير", at: 3000 })).toEqual({
      matchId: "online-m1",
      won: false,
      mode: "room",
      aiLevel: null,
      at: 3000,
    });
  });

  it("awards mode='room' and aiLevel=null for onlineRoom when all 4 seats are human", () => {
    const allHumans = makeRoundState({
      matchMode: "onlineRoom",
      status: "completed",
      scores: { 0: 31, 1: 20 },
      players: makeRoundState().players.map((p) => ({ ...p, isHuman: true })),
    });

    expect(roundEventFromState(allHumans, { key: "onl-r2", aiLevel: "متوازن", at: 1100 })).toMatchObject({
      mode: "room",
      aiLevel: null,
    });
    expect(matchEventFromState(allHumans, { aiLevel: "متوازن", at: 1200 })).toMatchObject({
      mode: "room",
      aiLevel: null,
    });
  });

  it("keeps mode='solo' for solo matches and 1-human localRoom matches", () => {
    const solo = makeRoundState({ matchMode: "solo" });
    expect(roundEventFromState(solo, { key: "s-r1", aiLevel: "خبير", at: 500 })).toMatchObject({
      mode: "solo",
      aiLevel: "خبير",
    });
    expect(
      matchEventFromState(makeRoundState({ matchMode: "solo", status: "completed" }), {
        aiLevel: "متوازن",
        at: 600,
      }),
    ).toMatchObject({
      mode: "solo",
      aiLevel: "متوازن",
    });

    const localSingleHuman = makeRoundState({ matchMode: "localRoom" });
    expect(roundEventFromState(localSingleHuman, { key: "l-r1", aiLevel: "مبتدئ", at: 700 })).toMatchObject({
      mode: "solo",
      aiLevel: "مبتدئ",
    });
    expect(
      matchEventFromState(makeRoundState({ matchMode: "localRoom", status: "completed" }), {
        aiLevel: "مبتدئ",
        at: 800,
      }),
    ).toMatchObject({
      mode: "solo",
      aiLevel: "مبتدئ",
    });
  });
});

describe("online-lobby-context parsing and URL helpers", () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("exports a stable guest token storage key", () => {
    expect(typeof GUEST_TOKEN_STORAGE_KEY).toBe("string");
    expect(GUEST_TOKEN_STORAGE_KEY.length).toBeGreaterThan(0);
  });

  it("derives ws:// and wss:// URLs cleanly and returns empty string in SSR without base URL", () => {
    expect(buildLobbyWsUrl("http://localhost:3000", "/ws/lobby")).toBe("ws://localhost:3000/ws/lobby");
    expect(buildLobbyWsUrl("https://tarneeb.example.com/", "/ws")).toBe("wss://tarneeb.example.com/ws");
    expect(buildLobbyWsUrl("", "/ws/lobby")).toBe("");
  });

  it("parses valid onlineRoom MatchState with neutral display metadata", () => {
    const raw = makeRoundState({
      phase: "playing",
      status: "active",
      players: makeRoundState().players.map((p) => ({
        ...p,
        isHuman: true,
        hand: [{ id: `spades-${p.seat + 7}`, suit: "spades", rank: (p.seat + 7) as 7 | 8 | 9 | 10 }],
        handCount: 1,
      })),
    });

    const parsed = parseOnlineMatchState(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.matchMode).toBe("onlineRoom");
    expect(parsed?.players[2]).toMatchObject({
      name: "ليلى",
      avatarKey: "avatar-3",
      gender: "female",
      level: 8,
      title: "فارس الطاولة",
    });
  });

  it("rejects malformed, non-onlineRoom, and incomplete-seat MatchState payloads without throwing", () => {
    expect(parseOnlineMatchState(null)).toBeNull();
    expect(parseOnlineMatchState("bad")).toBeNull();
    expect(parseOnlineMatchState({ matchMode: "onlineRoom" })).toBeNull();
    expect(parseOnlineMatchState(makeRoundState({ matchMode: "solo" }))).toBeNull();

    const wrongSeats = makeRoundState({
      phase: "playing",
      status: "active",
      players: [
        { ...makeRoundState().players[0], id: 1 as Seat },
        makeRoundState().players[1],
        makeRoundState().players[2],
        makeRoundState().players[3],
      ],
    });
    expect(parseOnlineMatchState(wrongSeats)).toBeNull();
  });

  it("ignores malformed /ws/lobby and /ws payloads without throwing", () => {
    expect(parseLobbyServerMessage("{not-json")).toBeNull();
    expect(parseLobbyServerMessage(null)).toBeNull();
    expect(parseLobbyServerMessage(42)).toBeNull();
    expect(parseLobbyServerMessage({ type: "lobby_snapshot", rooms: "nope" })).toBeNull();
    expect(parseLobbyServerMessage({ type: "invite_received", roomId: "r1" })).toBeNull();
    expect(parseLobbyServerMessage({ type: "unknown_event" })).toBeNull();

    expect(parseGameServerMessage("{broken")).toBeNull();
    expect(parseGameServerMessage({ type: "game_state", sequence: 1, state: { bogus: true } })).toBeNull();
    expect(parseGameServerMessage({ type: "online_room_state", members: "bad" })).toBeNull();
    expect(parseGameServerMessage({ type: "chat_message", id: "c1" })).toBeNull();
  });

  it("parses valid lobby_snapshot, invite_received, invite_response, online_room_state, game_state, and chat_message", () => {
    const snapshot = parseLobbyServerMessage(
      JSON.stringify({
        type: "lobby_snapshot",
        rooms: [
          {
            roomId: "sim-1",
            title: "مجلس السهرة",
            targetScore: 31,
            status: "open",
            occupiedCount: 2,
            round: 0,
            scores: [0, 0],
            seats: [
              { seat: 0, seatState: "occupied", connected: true, name: "أحمد", level: 3 },
              { seat: 1, seatState: "occupied", connected: true, name: "نور", gender: "female" },
              { seat: 2, seatState: "open", connected: false },
              { seat: 3, seatState: "open", connected: false },
            ],
            createdAt: 1000,
            joinable: true,
          },
        ],
        availablePlayers: [
          { id: "p-1", name: "رامي", avatarKey: "a2", gender: "male", level: 7, status: "available" },
        ],
        onlineCount: 3,
        timestamp: 2000,
      }),
    );
    expect(snapshot?.type).toBe("lobby_snapshot");
    if (snapshot?.type === "lobby_snapshot") {
      expect(snapshot.rooms).toHaveLength(1);
      expect(snapshot.availablePlayers).toHaveLength(1);
      expect(snapshot.onlineCount).toBe(3);
    }

    const invite = parseLobbyServerMessage(
      JSON.stringify({
        type: "invite_received",
        roomId: "room-7",
        joinCode: "AB12",
        roomTitle: "ديوان الشباب",
        targetScore: 41,
        fromPlayerId: "u_99",
        fromName: "سعيد",
      }),
    );
    expect(invite).toEqual({
      type: "invite_received",
      inviteId: "room-7:u_99",
      roomId: "room-7",
      joinCode: "AB12",
      roomTitle: "ديوان الشباب",
      targetScore: 41,
      fromPlayerId: "u_99",
      fromName: "سعيد",
    });

    const inviteResp = parseLobbyServerMessage({
      type: "invite_response",
      targetPlayerId: "p-1",
      roomId: "room-7",
      accepted: true,
      name: "رامي",
      seat: 2,
    });
    expect(inviteResp).toMatchObject({
      type: "invite_response",
      targetPlayerId: "p-1",
      accepted: true,
      seat: 2,
    });

    const roomState = parseGameServerMessage({
      type: "online_room_state",
      sequence: 1,
      roomId: "room-7",
      title: "ديوان الشباب",
      visibility: "public",
      targetScore: 41,
      status: "waiting",
      hostSeat: 0,
      autoStartAt: null,
      members: [
        { seat: 0, name: "أنت", seatState: "occupied", connected: true, level: 5 },
        { seat: 1, name: "", seatState: "open", connected: false },
        { seat: 2, name: "", seatState: "reserved", connected: false },
        { seat: 3, name: "", seatState: "open", connected: false },
      ],
      canStart: true,
    });
    expect(roomState?.type).toBe("online_room_state");

    const chatMsg = parseGameServerMessage({
      type: "chat_message",
      id: "chat-1",
      seat: 1,
      senderName: "سامي",
      text: "أهلاً بالجميع",
      timestamp: 5000,
    });
    expect(chatMsg?.type).toBe("chat_message");

    const validGameState = parseGameServerMessage({
      type: "game_state",
      sequence: 4,
      state: makeRoundState(),
    });
    expect(validGameState?.type).toBe("game_state");
  });

  it("renders OnlineLobbyProvider cleanly under SSR and exposes full useOnlineLobby API", () => {
    let capturedKeys: string[] = [];
    let capturedSnapshot: {
      roomsLength: number;
      availableLength: number;
      chatLength: number;
      incomingInvite: unknown;
      lobbyStatus: string;
      roomStatus: string;
    } | null = null;

    function Consumer() {
      const ctx = useOnlineLobby();
      capturedKeys = Object.keys(ctx);
      capturedSnapshot = {
        roomsLength: ctx.rooms.length,
        availableLength: ctx.availablePlayers.length,
        chatLength: ctx.chatMessages.length,
        incomingInvite: ctx.incomingInvite,
        lobbyStatus: ctx.lobbyStatus,
        roomStatus: ctx.roomStatus,
      };
      return React.createElement("div", null, "ok");
    }

    const html = renderToStaticMarkup(
      React.createElement(OnlineLobbyProvider, {
        apiBaseUrl: "http://localhost:3000",
        children: React.createElement(Consumer),
      }),
    );
    expect(html).toContain("ok");
    expect(capturedSnapshot).toEqual({
      roomsLength: 0,
      availableLength: 0,
      chatLength: 0,
      incomingInvite: null,
      lobbyStatus: "idle",
      roomStatus: "idle",
    });

    const requiredMethods = [
      "createRoom",
      "joinRoom",
      "joinByCode",
      "leaveRoom",
      "toggleSeatReserve",
      "startNow",
      "sendBid",
      "chooseTrump",
      "playCard",
      "readyNextRound",
      "rematch",
      "sendChat",
      "sendInvite",
      "respondToInvite",
      "connectLobby",
      "disconnectLobby",
      "ensureGuestSession",
      "refreshSnapshot",
    ];
    for (const key of requiredMethods) {
      expect(capturedKeys).toContain(key);
    }
  });

  it("throws a clear error when useOnlineLobby is called outside OnlineLobbyProvider", () => {
    function BareConsumer() {
      useOnlineLobby();
      return null;
    }
    expect(() => renderToStaticMarkup(React.createElement(BareConsumer))).toThrow();
  });
});
