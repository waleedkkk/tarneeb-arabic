import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  formatLobbyRoomScore,
  reconcileLobbyPlayers,
  reconcileLobbyRooms,
  type OnlineLobbyContextValue,
  type OnlineRoomContextValue,
  type PublicLobbyPlayer,
  type PublicLobbyRoomSummary,
} from "../lib/tarneeb/online-lobby-context";
import {
  DEFAULT_AI_BID_DELAY_MS,
  DEFAULT_AI_PLAY_DELAY_MS,
  DEFAULT_TRICK_ADVANCE_MS,
} from "../server/game/server-match-runner";

const ROOT = process.cwd();
const LRI = "\u2066";
const PDI = "\u2069";

function readSource(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

function makeRoom(overrides: Partial<PublicLobbyRoomSummary> = {}): PublicLobbyRoomSummary {
  return {
    roomId: "room-1",
    title: "ديوان المودة",
    targetScore: 31,
    status: "open",
    occupiedCount: 2,
    seats: [
      { seat: 0, seatState: "occupied", connected: true, name: "أحمد", avatarKey: "avatar_1", gender: "male", level: 3, title: "لاعب" },
      { seat: 1, seatState: "occupied", connected: true, name: "ليلى", avatarKey: "avatar_2", gender: "female", level: 2, title: "لاعبة" },
      { seat: 2, seatState: "open", connected: false },
      { seat: 3, seatState: "open", connected: false },
    ],
    round: 1,
    scores: [0, 0],
    createdAt: 1_700_000_000_000,
    joinable: true,
    ...overrides,
  };
}

function makePlayer(overrides: Partial<PublicLobbyPlayer> = {}): PublicLobbyPlayer {
  return {
    id: "player-1",
    name: "سالم",
    avatarKey: "avatar_3",
    gender: "male",
    level: 4,
    title: "أستاذ",
    status: "available",
    ...overrides,
  };
}

interface FakeSocket {
  url: string;
  readyState: number;
  sent: Array<Record<string, unknown>>;
  onopen: ((event?: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event?: unknown) => void) | null;
  onclose: ((event?: { code?: number; reason?: string }) => void) | null;
  send: (data: string) => void;
  close: () => void;
  triggerOpen: () => void;
  triggerMessage: (payload: unknown) => void;
}

function createFakeSocket(url: string): FakeSocket {
  const socket: FakeSocket = {
    url,
    readyState: 0,
    sent: [],
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    send(data: string) {
      socket.sent.push(JSON.parse(data) as Record<string, unknown>);
    },
    close() {
      socket.readyState = 3;
    },
    triggerOpen() {
      socket.readyState = 1;
      socket.onopen?.({});
    },
    triggerMessage(payload: unknown) {
      socket.onmessage?.({ data: typeof payload === "string" ? payload : JSON.stringify(payload) });
    },
  };
  return socket;
}

function depsChanged(prev: readonly unknown[] | undefined, next: readonly unknown[] | undefined): boolean {
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  return next.some((item, idx) => !Object.is(item, prev[idx]));
}

async function mountSplitContextHarness(socketFactory: (url: string) => FakeSocket) {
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
  let contextCounter = 0;
  let dirty = false;
  let flushing = false;
  const contextValues = new Map<number, unknown>();

  const mockReact = {
    createContext: <T,>(defaultValue: T) => {
      const id = contextCounter++;
      return {
        _id: id,
        _defaultValue: defaultValue,
        Provider: ({ value, children }: { value: T; children?: unknown }) => {
          contextValues.set(id, value);
          return children ?? null;
        },
      };
    },
    useContext: <T,>(ctx: { _id: number; _defaultValue: T }) =>
      (contextValues.has(ctx._id) ? contextValues.get(ctx._id) : ctx._defaultValue) as T,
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
      if (!(idx in refs)) refs[idx] = { current: init };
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
        effects[idx] = { deps, fn, cleanup: prev?.cleanup, pending: true };
      }
    },
    createElement: (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]) => ({
      type,
      props: {
        ...(props ?? {}),
        ...(children.length === 1 ? { children: children[0] } : children.length > 1 ? { children } : {}),
      },
    }),
  };

  vi.doMock("react", () => ({ ...mockReact, default: mockReact }));
  vi.doMock("@react-native-async-storage/async-storage", () => ({
    default: {
      getItem: vi.fn(async () => null),
      setItem: vi.fn(async () => undefined),
      removeItem: vi.fn(async () => undefined),
    },
  }));

  const mod = await import("../lib/tarneeb/online-lobby-context");

  function walkElement(node: unknown) {
    if (!node || typeof node !== "object") return;
    const candidate = node as { type?: unknown; props?: Record<string, unknown> };
    if (typeof candidate.type === "function") {
      const next = (candidate.type as (p: Record<string, unknown>) => unknown)(candidate.props ?? {});
      walkElement(next);
    }
  }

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

        const rootEl = mod.OnlineLobbyProvider({
          children: null,
          apiBaseUrl: "http://127.0.0.1:4174",
          autoConnect: false,
          socketFactory,
        });
        walkElement(rootEl);

        for (const eff of effects) {
          if (eff.pending) {
            eff.pending = false;
            if (typeof eff.cleanup === "function") eff.cleanup();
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
    getLobbyValue: () => contextValues.get(0) as OnlineLobbyContextValue,
    getRoomValue: () => contextValues.get(1) as OnlineRoomContextValue,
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

describe("formatLobbyRoomScore BiDi isolation", () => {
  it("wraps score pairs and negative numbers in Unicode LRI/PDI isolates", () => {
    expect(formatLobbyRoomScore(22, 7)).toBe(`${LRI}${LRI}22${PDI} – ${LRI}7${PDI}${PDI}`);
    expect(formatLobbyRoomScore(0, 0)).toBe(`${LRI}${LRI}0${PDI} – ${LRI}0${PDI}${PDI}`);
    expect(formatLobbyRoomScore(-7, 31)).toBe(`${LRI}${LRI}-7${PDI} – ${LRI}31${PDI}${PDI}`);
    expect(formatLobbyRoomScore(20, -9)).toBe(`${LRI}${LRI}20${PDI} – ${LRI}-9${PDI}${PDI}`);
    expect(formatLobbyRoomScore(-20, -20)).toBe(`${LRI}${LRI}-20${PDI} – ${LRI}-20${PDI}${PDI}`);
  });
});

describe("structural sharing reconciliation for lobby snapshots", () => {
  it("returns exact same rooms array reference when snapshot is identical", () => {
    const r1 = makeRoom({ roomId: "r1", title: "مجلس 1" });
    const r2 = makeRoom({ roomId: "r2", title: "مجلس 2", scores: [12, -5] });
    const prev = [r1, r2];
    const next = [
      makeRoom({ roomId: "r1", title: "مجلس 1" }),
      makeRoom({ roomId: "r2", title: "مجلس 2", scores: [12, -5] }),
    ];

    expect(reconcileLobbyRooms(prev, next)).toBe(prev);
  });

  it("preserves unchanged room object references when only one room mutates", () => {
    const r1 = makeRoom({ roomId: "r1", title: "مجلس 1", round: 2 });
    const r2 = makeRoom({ roomId: "r2", title: "مجلس 2", round: 4 });
    const prev = [r1, r2];
    const next = [
      makeRoom({ roomId: "r1", title: "مجلس 1", round: 2 }),
      makeRoom({ roomId: "r2", title: "مجلس 2", round: 5 }),
    ];

    const reconciled = reconcileLobbyRooms(prev, next);
    expect(reconciled).not.toBe(prev);
    expect(reconciled[0]).toBe(r1);
    expect(reconciled[1]).not.toBe(r2);
    expect(reconciled[1].round).toBe(5);
  });

  it("reconciles lobby players with identical and single-item updates", () => {
    const p1 = makePlayer({ id: "p1", name: "خالد" });
    const p2 = makePlayer({ id: "p2", name: "منى", status: "available", level: 2 });
    const prev = [p1, p2];

    expect(reconcileLobbyPlayers(prev, [makePlayer({ id: "p1", name: "خالد" }), makePlayer({ id: "p2", name: "منى", status: "available", level: 2 })])).toBe(prev);

    const updated = reconcileLobbyPlayers(prev, [
      makePlayer({ id: "p1", name: "خالد" }),
      makePlayer({ id: "p2", name: "منى", status: "available", level: 5 }),
    ]);
    expect(updated).not.toBe(prev);
    expect(updated[0]).toBe(p1);
    expect(updated[1]).not.toBe(p2);
    expect(updated[1].level).toBe(5);
  });
});

describe("OnlineLobbyProvider context split isolation", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ token: "guest-tok", player: { id: "g1", name: "ضيف", avatarKey: "avatar_1" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    vi.doUnmock("react");
    vi.doUnmock("@react-native-async-storage/async-storage");
    vi.restoreAllMocks();
  });

  it("updates OnlineLobbyContext on lobby_snapshot while keeping OnlineRoomContext Object.is-identical", async () => {
    const sockets: FakeSocket[] = [];
    const harness = await mountSplitContextHarness((url) => {
      const sock = createFakeSocket(url);
      sockets.push(sock);
      return sock;
    });

    try {
      harness.getLobbyValue().connectLobby("ضيف");
      await vi.runOnlyPendingTimersAsync();

      const lobbySocket = sockets.find((s) => s.url.includes("/ws/lobby"));
      expect(lobbySocket).toBeDefined();
      lobbySocket!.triggerOpen();

      const roomBefore = harness.getRoomValue();
      const firstRoom = makeRoom({ roomId: "r-alpha", scores: [-7, 31], round: 3 });

      lobbySocket!.triggerMessage({
        type: "lobby_snapshot",
        timestamp: 1000,
        onlineCount: 12,
        rooms: [firstRoom],
        availablePlayers: [makePlayer({ id: "p-1" })],
      });

      const lobbyAfterFirst = harness.getLobbyValue();
      const roomAfterFirst = harness.getRoomValue();

      expect(lobbyAfterFirst.onlineCount).toBe(12);
      expect(lobbyAfterFirst.rooms).toHaveLength(1);
      expect(Object.is(roomAfterFirst, roomBefore)).toBe(true);

      const roomsRefAfterFirst = lobbyAfterFirst.rooms;

      lobbySocket!.triggerMessage({
        type: "lobby_snapshot",
        timestamp: 5000,
        onlineCount: 12,
        rooms: [makeRoom({ roomId: "r-alpha", scores: [-7, 31], round: 3 })],
        availablePlayers: [makePlayer({ id: "p-1" })],
      });

      expect(harness.getLobbyValue().rooms).toBe(roomsRefAfterFirst);
      expect(Object.is(harness.getRoomValue(), roomBefore)).toBe(true);
    } finally {
      harness.unmount();
    }
  });
});

describe("performance and visual distortion regression guards", () => {
  it("guards OnlineLobbySheet modal animation, quick-play sizing, memoization, and BiDi styling", () => {
    const src = readSource("components/tarneeb/online-lobby-sheet.tsx");
    expect(src).toContain("WEB_SAFE_MODAL_ANIMATION");
    expect(src).toContain("transparent");
    expect(src).toContain("styles.quickPlayBtn");
    expect(src).not.toMatch(/\bflex\s*:\s*0\b/);
    expect(src).toContain("memo(");
    expect(src).toContain("formatLobbyRoomScore(");
    expect(src).toMatch(/liveScoreText:\s*\{[^}]*direction:\s*"ltr"/s);
  });

  it("stops Home ambient animations behind open modals/hidden tabs and disconnects lobby during gameplay", () => {
    const indexSrc = readSource("app/(tabs)/index.tsx");
    expect(indexSrc).toContain("!anyModalOpen && isPageVisible");
    expect(indexSrc).toMatch(/if\s*\(\s*isGamePhase\(\s*state\.phase\s*\)\s*\)\s*\{\s*disconnectLobby\(\);/s);
  });

  it("disables CSS box-shadow on moving goldMote dots on web", () => {
    const stageSrc = readSource("components/tarneeb/home-majlis-stage.tsx");
    expect(stageSrc).toMatch(/goldMote:\s*\{[\s\S]*?Platform\.OS\s*!==\s*"web"/);
  });

  it("keeps ServerMatchRunner pacing brisk", () => {
    expect(DEFAULT_AI_BID_DELAY_MS[1]).toBeLessThanOrEqual(1200);
    expect(DEFAULT_AI_PLAY_DELAY_MS[1]).toBeLessThanOrEqual(1000);
    expect(DEFAULT_TRICK_ADVANCE_MS).toBeLessThanOrEqual(1200);
  });
});
