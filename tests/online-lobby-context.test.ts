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

interface FakeSocket {
  url: string;
  readyState: number;
  sent: Array<Record<string, unknown>>;
  closed: boolean;
  closeCalls: number;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event?: { code?: number; reason?: string }) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  triggerOpen(): void;
  triggerMessage(payload: unknown): void;
  triggerClose(code?: number, reason?: string): void;
}

function createFakeSocket(url: string): FakeSocket {
  const socket: FakeSocket = {
    url,
    readyState: 0,
    sent: [],
    closed: false,
    closeCalls: 0,
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    send(data: string) {
      socket.sent.push(JSON.parse(data) as Record<string, unknown>);
    },
    close() {
      socket.closed = true;
      socket.closeCalls += 1;
      socket.readyState = 3;
    },
    triggerOpen() {
      socket.readyState = 1;
      socket.onopen?.({});
    },
    triggerMessage(payload: unknown) {
      socket.onmessage?.({ data: typeof payload === "string" ? payload : JSON.stringify(payload) });
    },
    triggerClose(code?: number, reason?: string) {
      socket.readyState = 3;
      socket.onclose?.(code !== undefined || reason !== undefined ? { code, reason } : undefined);
    },
  };
  return socket;
}

function depsChanged(prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined): boolean {
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  return next.some((item, idx) => !Object.is(item, prev[idx]));
}

async function mountProviderWithHooks<TContext>(opts: {
  apiBaseUrl: string;
  autoConnect?: boolean;
  isAuthenticated?: boolean;
  socketFactory: (url: string) => FakeSocket;
  storageGetItem?: (key: string) => Promise<string | null>;
}) {
  vi.resetModules();

  const states: unknown[] = [];
  const refs: Array<{ current: unknown }> = [];
  const memos: Array<{ deps?: readonly unknown[]; value: unknown }> = [];
  const callbacks: Array<{ deps?: readonly unknown[]; fn: (...args: never[]) => unknown }> = [];
  const effects: Array<{
    deps?: readonly unknown[];
    fn: () => void | (() => void);
    cleanup?: (() => void) | void;
    pending: boolean;
  }> = [];

  let stateIdx = 0;
  let refIdx = 0;
  let memoIdx = 0;
  let cbIdx = 0;
  let effectIdx = 0;
  let lastContextValue: TContext | null = null;
  let dirty = false;
  let flushing = false;

  const mockReact = {
    createContext: <T,>(defaultValue: T) => ({
      _defaultValue: defaultValue,
      Provider: ({ value }: { value: T; children?: unknown }) => {
        lastContextValue = value as unknown as TContext;
        return null;
      },
    }),
    useContext: <T,>(ctx: { _defaultValue: T }) =>
      (lastContextValue !== null ? lastContextValue : ctx._defaultValue) as T,
    useState: <T,>(init: T | (() => T)) => {
      const idx = stateIdx++;
      if (!(idx in states)) {
        states[idx] = typeof init === "function" ? (init as () => T)() : init;
      }
      const setState = (updater: T | ((prev: T) => T)) => {
        const prev = states[idx] as T;
        const next = typeof updater === "function" ? (updater as (p: T) => T)(prev) : updater;
        if (!Object.is(prev, next)) {
          states[idx] = next;
          dirty = true;
          if (!flushing) renderAndRunEffects();
        }
      };
      return [states[idx] as T, setState] as const;
    },
    useRef: <T,>(init: T) => {
      const idx = refIdx++;
      if (!(idx in refs)) {
        refs[idx] = { current: init };
      }
      return refs[idx] as { current: T };
    },
    useMemo: <T,>(factory: () => T, deps?: readonly unknown[]) => {
      const idx = memoIdx++;
      const prev = memos[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        const value = factory();
        memos[idx] = { deps, value };
        return value;
      }
      return prev.value as T;
    },
    useCallback: <T extends (...args: never[]) => unknown>(fn: T, deps?: readonly unknown[]) => {
      const idx = cbIdx++;
      const prev = callbacks[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        callbacks[idx] = { deps, fn };
        return fn;
      }
      return prev.fn as T;
    },
    useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
      const idx = effectIdx++;
      const prev = effects[idx];
      if (!prev || depsChanged(prev.deps, deps)) {
        effects[idx] = {
          deps,
          fn,
          cleanup: prev?.cleanup,
          pending: true,
        };
      }
    },
    createElement: (type: unknown, props: Record<string, unknown> | null) => ({ type, props }),
  };

  vi.doMock("react", () => ({
    ...mockReact,
    default: mockReact,
  }));

  vi.doMock("@react-native-async-storage/async-storage", () => ({
    default: {
      getItem: vi.fn(async (key: string) =>
        opts.storageGetItem ? opts.storageGetItem(key) : (memoryStorage.get(key) ?? null),
      ),
      setItem: vi.fn(async (key: string, value: string) => {
        memoryStorage.set(key, value);
      }),
      removeItem: vi.fn(async (key: string) => {
        memoryStorage.delete(key);
      }),
    },
  }));

  const mod = await import("../lib/tarneeb/online-lobby-context");

  function renderAndRunEffects() {
    flushing = true;
    try {
      let guard = 0;
      do {
        dirty = false;
        stateIdx = 0;
        refIdx = 0;
        memoIdx = 0;
        cbIdx = 0;
        effectIdx = 0;

        const el = mod.OnlineLobbyProvider({
          children: null,
          apiBaseUrl: opts.apiBaseUrl,
          autoConnect: opts.autoConnect,
          isAuthenticated: opts.isAuthenticated,
          socketFactory: opts.socketFactory,
        }) as unknown as { type: (p: Record<string, unknown>) => unknown; props: Record<string, unknown> };
        el.type(el.props);

        for (const eff of effects) {
          if (eff.pending) {
            eff.pending = false;
            if (typeof eff.cleanup === "function") {
              eff.cleanup();
            }
            eff.cleanup = eff.fn();
          }
        }
        guard += 1;
      } while (dirty && guard < 10);
    } finally {
      flushing = false;
    }
  }

  renderAndRunEffects();

  return {
    getValue: () => lastContextValue as TContext,
    flush: renderAndRunEffects,
    unmount: () => {
      for (let i = effects.length - 1; i >= 0; i -= 1) {
        const cleanup = effects[i]?.cleanup;
        if (typeof cleanup === "function") {
          cleanup();
          effects[i].cleanup = undefined;
        }
      }
    },
  };
}

async function flushMicrotasks(turns = 8): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
}

describe("OnlineLobbyProvider runtime fake-socket lifecycle", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    memoryStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    vi.doUnmock("react");
    vi.doUnmock("@react-native-async-storage/async-storage");
    vi.restoreAllMocks();
  });

  it("re-announces lobby_hello with stored guestToken when hydration finishes after autoConnect socket opens", async () => {
    const sockets: FakeSocket[] = [];
    const deferred = new Map<string, (value: string | null) => void>();

    const harness = await mountProviderWithHooks<ReturnType<typeof useOnlineLobby>>({
      apiBaseUrl: "http://localhost:3000",
      autoConnect: true,
      isAuthenticated: false,
      socketFactory: (url) => {
        const ws = createFakeSocket(url);
        sockets.push(ws);
        return ws;
      },
      storageGetItem: (key) =>
        new Promise<string | null>((resolve) => {
          deferred.set(key, resolve);
        }),
    });

    expect(sockets).toHaveLength(1);
    expect(sockets[0].url).toBe("ws://localhost:3000/ws/lobby");

    // Socket opens BEFORE AsyncStorage resolves
    sockets[0].triggerOpen();
    expect(sockets[0].sent).toHaveLength(1);
    expect(sockets[0].sent[0]).toMatchObject({ type: "lobby_hello" });
    expect(sockets[0].sent[0].guestToken).toBeUndefined();

    // Now AsyncStorage resolves with a stored guest session
    deferred.get(GUEST_TOKEN_STORAGE_KEY)?.("gst-persisted-123");
    deferred.get("tarneeb_lobby_guest_player_v1")?.(
      JSON.stringify({ id: "g_1", name: "خالد", issuedAt: 100 }),
    );
    await flushMicrotasks();

    expect(sockets[0].sent).toHaveLength(2);
    expect(sockets[0].sent[1]).toEqual({
      type: "lobby_hello",
      guestToken: "gst-persisted-123",
      name: "خالد",
    });

    harness.unmount();
    expect(sockets[0].closed).toBe(true);
  });

  it("does not re-send guestToken after hydration when user is authenticated", async () => {
    const sockets: FakeSocket[] = [];
    const deferred = new Map<string, (value: string | null) => void>();

    const harness = await mountProviderWithHooks<ReturnType<typeof useOnlineLobby>>({
      apiBaseUrl: "http://localhost:3000",
      autoConnect: true,
      isAuthenticated: true,
      socketFactory: (url) => {
        const ws = createFakeSocket(url);
        sockets.push(ws);
        return ws;
      },
      storageGetItem: (key) =>
        new Promise<string | null>((resolve) => {
          deferred.set(key, resolve);
        }),
    });

    sockets[0].triggerOpen();
    expect(sockets[0].sent).toHaveLength(1);

    deferred.get(GUEST_TOKEN_STORAGE_KEY)?.("gst-stale-999");
    deferred.get("tarneeb_lobby_guest_player_v1")?.(
      JSON.stringify({ id: "g_9", name: "قديم", issuedAt: 100 }),
    );
    await flushMicrotasks();

    expect(sockets[0].sent).toHaveLength(1);
    harness.unmount();
  });

  it("does not reconnect on fatal close codes 1008 (lobby) or 4000 (room), but reconnects on transient 1006", async () => {
    const sockets: FakeSocket[] = [];
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        roomId: "room-42",
        joinCode: "XY99",
        roomKey: "secret-key",
        wsPath: "/ws",
        title: "مجلس تجريبي",
        visibility: "public",
        targetScore: 31,
        status: "waiting",
      }),
    })) as unknown as typeof fetch;

    const harness = await mountProviderWithHooks<ReturnType<typeof useOnlineLobby>>({
      apiBaseUrl: "https://tarneeb.test",
      autoConnect: true,
      socketFactory: (url) => {
        const ws = createFakeSocket(url);
        sockets.push(ws);
        return ws;
      },
    });
    await Promise.resolve();

    // Lobby fatal close 1008 -> no reconnect timer scheduled
    const lobbyWs = sockets[0];
    lobbyWs.triggerOpen();
    lobbyWs.triggerClose(1008, "ROOM_CLOSED");
    expect(harness.getValue().lobbyStatus).toBe("closed");
    vi.advanceTimersByTime(30_000);
    expect(sockets).toHaveLength(1);

    // Join room and verify transient close 1006 reconnects using reconnectToken
    await harness.getValue().createRoom({ title: "اختبار" });
    expect(sockets).toHaveLength(2);
    const roomWs1 = sockets[1];
    roomWs1.triggerOpen();
    roomWs1.triggerMessage({
      type: "welcome",
      sequence: 0,
      seat: 0,
      playerId: "p-1",
      reconnectToken: "rtok-1",
      roomId: "room-42",
    });

    roomWs1.triggerClose(1006, "network drop");
    expect(harness.getValue().roomStatus).toBe("reconnecting");
    vi.advanceTimersByTime(2_000);
    expect(sockets).toHaveLength(3);
    const roomWs2 = sockets[2];
    roomWs2.triggerOpen();
    expect(roomWs2.sent[0]).toEqual({
      type: "reconnect",
      roomId: "room-42",
      playerId: "p-1",
      reconnectToken: "rtok-1",
    });

    // Fatal close 4000 (seat replaced) -> stops reconnecting completely
    roomWs2.triggerClose(4000, "seat replaced");
    expect(harness.getValue().roomStatus).toBe("closed");
    vi.advanceTimersByTime(30_000);
    expect(sockets).toHaveLength(3);

    harness.unmount();
  });

  it.each(["ROOM_CLOSED", "RECONNECT_FAILED", "SESSION_NOT_FOUND"] as const)(
    "clears reconnect credentials and stops reconnecting on terminal error code %s",
    async (errorCode) => {
      const sockets: FakeSocket[] = [];
      globalThis.fetch = vi.fn(async () => ({
        ok: true,
        json: async () => ({
          roomId: "room-term",
          joinCode: "TM01",
          roomKey: "k-term",
          wsPath: "/ws",
          title: "مجلس",
          visibility: "public",
          targetScore: 31,
          status: "waiting",
        }),
      })) as unknown as typeof fetch;

      const harness = await mountProviderWithHooks<ReturnType<typeof useOnlineLobby>>({
        apiBaseUrl: "http://localhost:3000",
        autoConnect: false,
        socketFactory: (url) => {
          const ws = createFakeSocket(url);
          sockets.push(ws);
          return ws;
        },
      });
      await Promise.resolve();

      await harness.getValue().createRoom({ title: "مجلس" });
      expect(sockets).toHaveLength(1);
      const roomWs = sockets[0];
      roomWs.triggerOpen();
      roomWs.triggerMessage({
        type: "welcome",
        sequence: 0,
        seat: 0,
        playerId: "p-term",
        reconnectToken: "rtok-term",
        roomId: "room-term",
      });

      roomWs.triggerMessage({
        type: "error",
        code: errorCode,
        message: `خطأ نهائي: ${errorCode}`,
      });

      expect(harness.getValue().error).toBe(`خطأ نهائي: ${errorCode}`);
      expect(harness.getValue().roomStatus).toBe("closed");
      expect(roomWs.closed).toBe(true);

      // Even if a late close event fires or timers advance, no reconnect socket is opened
      roomWs.triggerClose(1006);
      vi.advanceTimersByTime(30_000);
      expect(sockets).toHaveLength(1);

      // Re-entering starts fresh with hello (no stale reconnectToken)
      await harness.getValue().joinRoom("room-term");
      expect(sockets).toHaveLength(2);
      sockets[1].triggerOpen();
      expect(sockets[1].sent[0]).toMatchObject({
        type: "hello",
        roomId: "room-term",
      });

      harness.unmount();
      expect(sockets[1].closed).toBe(true);
    },
  );
});

