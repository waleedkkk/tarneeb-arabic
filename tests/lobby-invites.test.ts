import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  StyleSheet: { create: <T,>(styles: T) => styles },
  Text: () => null,
  TouchableOpacity: () => null,
  View: () => null,
  Platform: { OS: "web" },
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: () => null },
  Easing: { out: (fn: unknown) => fn, cubic: (x: number) => x, quad: (x: number) => x },
  useAnimatedStyle: () => ({}),
  useSharedValue: (v: number) => ({ value: v }),
  withTiming: (v: number) => v,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock("@/components/ui/section-card", () => ({
  useReduceMotion: () => true,
}));
vi.mock("@/lib/rtl-style", () => ({
  arabicRow: () => "row-reverse",
  rtlTextAlign: () => "right",
}));
vi.mock("@/lib/tarneeb/app-themes", () => ({
  useAppTheme: () => ({
    colors: { cream: "#fff", mint: "#ccc", gold: "#da2", goldPale: "#fe9", night: "#111" },
    surfaces: { cardSurface: "#123", cardSurfaceElevated: "#234", pillSurface: "#345", accentBorder: "#456", pillBorder: "#567" },
    style: { styleFamily: "luxury" },
  }),
}));
vi.mock("@/lib/tarneeb/online-lobby-context", () => ({
  useOnlineLobby: () => ({ incomingInvite: null, respondToInvite: vi.fn() }),
  useOnlineRoom: () => ({ incomingInvite: null, respondToInvite: vi.fn() }),
}));
vi.mock("@/lib/tarneeb/theme-tokens", () => ({
  APP_FONTS: { regular: "sans", bold: "sans", extraBold: "sans" },
  SPACING: { sm: 8, md: 12 },
  TOUCH_SLOP: 8,
}));

import {
  DEFAULT_BOT_INVITE_ACCEPT_RATE_PCT,
  INVITE_DECLINE_COOLDOWN_MS,
  INVITE_RATE_LIMIT_MAX,
  INVITE_RATE_LIMIT_WINDOW_MS,
  INVITE_TTL_MS,
  LobbyInviteManager,
  SIM_INVITE_DELAY_MAX_MS,
  SIM_INVITE_DELAY_MIN_MS,
} from "../server/game/lobby-invites";
import { LobbySimulator } from "../server/game/lobby-simulator";
import { RoomManager } from "../server/game/room-manager";
import { SimulatedPlayerPool } from "../server/game/simulated-player-pool";
import {
  isActiveMatchPhase,
  shouldShowLobbyInviteToast,
} from "../components/tarneeb/lobby-invite-toast";
import type { GamePhase } from "../lib/tarneeb/types";
import type { IncomingLobbyInvite } from "../lib/tarneeb/online-lobby-context";

const ROOT = process.cwd();
const AVAILABLE_PLAYERS_PATH = join(ROOT, "components/tarneeb/lobby-available-players.tsx");
const INVITE_TOAST_PATH = join(ROOT, "components/tarneeb/lobby-invite-toast.tsx");
const SHEET_PATH = join(ROOT, "components/tarneeb/online-lobby-sheet.tsx");
const INDEX_PATH = join(ROOT, "app/(tabs)/index.tsx");

const BINARY_THEME_CHECK_RE = /===?\s*["'](?:emerald|sapphire|ishraqa)["']|!==?\s*["'](?:emerald|sapphire|ishraqa)["']/;
const BOT_WORD_AR_RE = /بوت/;
const BOT_WORD_EN_RE = /\bbot\b/i;

function createManagerHarness(opts?: {
  rng?: () => number;
  onlineIds?: Set<string>;
  simInviteAcceptDelayMs?: readonly [number, number];
}) {
  const roomManager = new RoomManager();
  const playerPool = new SimulatedPlayerPool();
  const lobbySimulator = new LobbySimulator({
    roomManager,
    playerPool,
    rng: () => 0.25,
  });
  lobbySimulator.tick(Date.now());

  const onlineIds = opts?.onlineIds ?? new Set<string>();
  const humanInvites: Array<{ targetPlayerId: string; payload: Record<string, unknown> }> = [];
  const inviteResponses: Array<{ fromPlayerId: string; payload: Record<string, unknown> }> = [];
  const greetings: Array<{ roomId: string; seat: number; botId: string; botName: string; greeting: string }> = [];
  const botJoins: Array<{ roomId: string; seat: number; botId: string }> = [];
  let snapshotDirtyCalls = 0;

  const manager = new LobbyInviteManager({
    roomManager,
    lobbySimulator,
    playerPool,
    isHumanOnline: (id) => onlineIds.has(id),
    onHumanInviteReceived: (targetPlayerId, payload) => {
      humanInvites.push({ targetPlayerId, payload: payload as unknown as Record<string, unknown> });
    },
    onInviteResponse: (fromPlayerId, payload) => {
      inviteResponses.push({ fromPlayerId, payload: payload as unknown as Record<string, unknown> });
    },
    onBotJoinedRoom: (roomId, seat, identity) => {
      botJoins.push({ roomId, seat, botId: identity.publicId });
    },
    onBotJoinedGreeting: (event) => {
      greetings.push(event);
    },
    onSnapshotDirty: () => {
      snapshotDirtyCalls += 1;
    },
    rng: opts?.rng,
    simInviteAcceptDelayMs: opts?.simInviteAcceptDelayMs,
  });

  return {
    roomManager,
    playerPool,
    lobbySimulator,
    onlineIds,
    humanInvites,
    inviteResponses,
    greetings,
    botJoins,
    getSnapshotDirtyCalls: () => snapshotDirtyCalls,
    manager,
  };
}

describe("LobbyInviteManager", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("exports the expected protocol constants", () => {
    expect(INVITE_TTL_MS).toBe(25_000);
    expect(INVITE_RATE_LIMIT_MAX).toBe(8);
    expect(INVITE_RATE_LIMIT_WINDOW_MS).toBe(60_000);
    expect(INVITE_DECLINE_COOLDOWN_MS).toBe(30_000);
    expect(SIM_INVITE_DELAY_MIN_MS).toBe(1_800);
    expect(SIM_INVITE_DELAY_MAX_MS).toBe(4_500);
    expect(DEFAULT_BOT_INVITE_ACCEPT_RATE_PCT).toBe(85);
  });

  it("pushes invite_received with 25s expiry to a real human and returns a valid joinTicket on accept (including private rooms)", () => {
    const h = createManagerHarness({ onlineIds: new Set(["u_target"]) });
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "أحمد",
      title: "مجلس خاص",
      visibility: "private",
      targetScore: 41,
    });

    const sentAt = Date.now();
    const sendRes = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: "u_target",
    });

    expect(sendRes.ok).toBe(true);
    expect(sendRes.inviteId).toBeTruthy();
    expect(h.humanInvites).toHaveLength(1);
    expect(h.humanInvites[0].targetPlayerId).toBe("u_target");
    expect(h.humanInvites[0].payload).toMatchObject({
      inviteId: sendRes.inviteId,
      roomId: room.roomId,
      joinCode: room.joinCode,
      roomTitle: "مجلس خاص",
      targetScore: 41,
      fromPlayerId: "u_host",
      fromName: "أحمد",
      expiresAt: sentAt + 25_000,
    });

    const acceptRes = h.manager.respondInvite({
      inviteId: sendRes.inviteId!,
      targetPlayerId: "u_target",
      accept: true,
      targetName: "خالد",
    });

    expect(acceptRes.ok).toBe(true);
    expect(acceptRes.joinTicket).toEqual({
      roomId: room.roomId,
      joinKey: room.roomKey,
    });
    expect(h.inviteResponses).toHaveLength(1);
    expect(h.inviteResponses[0].fromPlayerId).toBe("u_host");
    expect(h.inviteResponses[0].payload).toMatchObject({
      inviteId: sendRes.inviteId,
      targetPlayerId: "u_target",
      roomId: room.roomId,
      accepted: true,
      name: "خالد",
    });
    h.manager.destroy();
  });

  it("rejects human accept with ROOM_FULL when waiting room has no empty seat or displaceable bot", () => {
    const h = createManagerHarness({ onlineIds: new Set(["u_target"]) });
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "أحمد",
      visibility: "private",
      targetScore: 31,
    });

    const sendRes = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: "u_target",
    });
    expect(sendRes.ok).toBe(true);

    // Fill all remaining seats with non-displaceable invited bots / humans / reserved seats
    const b1 = h.playerPool.acquire()!;
    const b2 = h.playerPool.acquire()!;
    h.roomManager.addBotToSeat(room.roomId, b1, { seat: 1, invited: true });
    h.roomManager.addBotToSeat(room.roomId, b2, { seat: 2, invited: true });
    h.roomManager.setSeatReserved(room.roomId, "u_host", 3, true);

    const fullRes = h.manager.respondInvite({
      inviteId: sendRes.inviteId!,
      targetPlayerId: "u_target",
      accept: true,
      targetName: "خالد",
    });
    expect(fullRes.ok).toBe(false);
    expect(fullRes.code).toBe("ROOM_FULL");
    expect(fullRes.joinTicket).toBeUndefined();
    expect(h.inviteResponses).toHaveLength(0);
    h.manager.destroy();
  });

  it("imposes a 30s cooldown after a human declines before re-inviting the same player", () => {
    const h = createManagerHarness({ onlineIds: new Set(["u_target"]) });
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 31,
    });

    const first = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: "u_target",
    });
    expect(first.ok).toBe(true);

    const declined = h.manager.respondInvite({
      inviteId: first.inviteId!,
      targetPlayerId: "u_target",
      accept: false,
      targetName: "سالم",
    });
    expect(declined.ok).toBe(true);
    expect(declined.joinTicket).toBeUndefined();

    // Immediately re-inviting is blocked by 30s cooldown
    const blocked = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: "u_target",
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.code).toBe("COOLDOWN");

    // Still blocked at 29s
    vi.advanceTimersByTime(29_000);
    const stillBlocked = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: "u_target",
    });
    expect(stillBlocked.ok).toBe(false);
    expect(stillBlocked.code).toBe("COOLDOWN");

    // Allowed after 30s
    vi.advanceTimersByTime(1_001);
    const retry = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: "u_target",
    });
    expect(retry.ok).toBe(true);
    h.manager.destroy();
  });

  it("expires unanswered human invites after 25s", () => {
    const h = createManagerHarness({ onlineIds: new Set(["u_target"]) });
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 31,
    });

    const sendRes = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: "u_target",
    });
    expect(sendRes.ok).toBe(true);

    vi.advanceTimersByTime(25_001);
    const lateAccept = h.manager.respondInvite({
      inviteId: sendRes.inviteId!,
      targetPlayerId: "u_target",
      accept: true,
    });
    expect(lateAccept.ok).toBe(false);
    expect(lateAccept.joinTicket).toBeUndefined();
    h.manager.destroy();
  });

  it("resolves simulated player accept within 1.8–4.5s, marks seat invitedBot: true, and triggers greeting", () => {
    // rng = 0.2 -> delay = 1800 + floor(0.2 * 2701) = 2340ms; 0.2 < 0.85 -> accept
    const h = createManagerHarness({ rng: () => 0.2 });
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 31,
    });
    const simPlayer = h.lobbySimulator.getAvailableSimulatedPlayers()[0];
    expect(simPlayer).toBeTruthy();

    const sendRes = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: simPlayer.publicId,
      acceptRatePct: 85,
    });
    expect(sendRes.ok).toBe(true);

    // Must not resolve before 1.8s
    vi.advanceTimersByTime(1_799);
    expect(h.inviteResponses).toHaveLength(0);

    // Must resolve by 4.5s
    vi.advanceTimersByTime(2_701);
    expect(h.inviteResponses).toHaveLength(1);
    expect(h.inviteResponses[0].payload).toMatchObject({
      inviteId: sendRes.inviteId,
      targetPlayerId: simPlayer.publicId,
      roomId: room.roomId,
      accepted: true,
      name: simPlayer.name,
    });

    const seatNum = h.inviteResponses[0].payload.seat as 0 | 1 | 2 | 3;
    expect(room.seats[seatNum]?.invitedBot).toBe(true);
    expect(room.seats[seatNum]?.playerId).toBe(simPlayer.publicId);
    expect(h.botJoins).toHaveLength(1);
    expect(h.greetings).toHaveLength(1);
    expect(h.greetings[0].roomId).toBe(room.roomId);
    expect(h.greetings[0].greeting.trim().length).toBeGreaterThan(0);
    expect(h.getSnapshotDirtyCalls()).toBeGreaterThanOrEqual(1);
    h.manager.destroy();
  });

  it("declines simulated player invite politely when rng >= acceptRatePct/100 and imposes 30s cooldown", () => {
    // rng = 0.9 -> >= 0.85 -> polite decline
    const h = createManagerHarness({ rng: () => 0.9 });
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 31,
    });
    const simPlayer = h.lobbySimulator.getAvailableSimulatedPlayers()[0];

    const sendRes = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: simPlayer.publicId,
      acceptRatePct: 85,
    });
    expect(sendRes.ok).toBe(true);

    vi.advanceTimersByTime(4_500);
    expect(h.inviteResponses).toHaveLength(1);
    expect(h.inviteResponses[0].payload.inviteId).toBe(sendRes.inviteId);
    expect(h.inviteResponses[0].payload.accepted).toBe(false);
    expect(typeof h.inviteResponses[0].payload.message).toBe("string");
    expect((h.inviteResponses[0].payload.message as string).length).toBeGreaterThan(0);
    expect(h.greetings).toHaveLength(0);
    expect(h.botJoins).toHaveLength(0);

    // Cooldown prevents immediate re-invite
    expect(h.manager.getCooldownRemainingMs("u_host", simPlayer.publicId)).toBeGreaterThan(29_000);
    h.manager.destroy();
  });

  it("clears pending timers, releases consumed simulated players, and blocks new invites on destroy()", () => {
    const h = createManagerHarness({ rng: () => 0.1 });
    const releaseSpy = vi.spyOn(h.playerPool, "release");
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 31,
    });
    const simPlayer = h.lobbySimulator.getAvailableSimulatedPlayers()[0];

    const sendRes = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: simPlayer.publicId,
    });
    expect(sendRes.ok).toBe(true);

    h.manager.destroy();
    expect(releaseSpy).toHaveBeenCalledWith(simPlayer.publicId);

    // Advancing past max delay must NOT fire any callback or join the room
    vi.advanceTimersByTime(30_000);
    expect(h.inviteResponses).toHaveLength(0);
    expect(h.botJoins).toHaveLength(0);

    // Post-destroy sendInvite is rejected cleanly
    const afterDestroy = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: simPlayer.publicId,
    });
    expect(afterDestroy.ok).toBe(false);
  });

  it("rate-limits the 9th invite within 60 seconds and allows invites again after the window", () => {
    const onlineIds = new Set(Array.from({ length: 10 }, (_, i) => `u_t${i}`));
    const h = createManagerHarness({ onlineIds });
    const room = h.roomManager.createLobbyRoom({
      hostPlayerId: "u_host",
      hostName: "أحمد",
      visibility: "public",
      targetScore: 31,
    });

    for (let i = 0; i < 8; i += 1) {
      const res = h.manager.sendInvite({
        fromPlayer: { playerId: "u_host", name: "أحمد" },
        room,
        targetPlayerId: `u_t${i}`,
      });
      expect(res.ok, `invite #${i + 1} should succeed`).toBe(true);
    }

    const ninth = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: "u_t8",
    });
    expect(ninth.ok).toBe(false);
    expect(ninth.code).toBe("RATE_LIMITED");

    vi.advanceTimersByTime(60_001);
    const afterWindow = h.manager.sendInvite({
      fromPlayer: { playerId: "u_host", name: "أحمد" },
      room,
      targetPlayerId: "u_t8",
    });
    expect(afterWindow.ok).toBe(true);
    h.manager.destroy();
  });
});

describe("LobbyInviteToast & LobbyAvailablePlayers", () => {
  const sampleInvite: IncomingLobbyInvite = {
    inviteId: "inv-1",
    roomId: "room-1",
    joinCode: "AB12CD",
    roomTitle: "مجلس النشامى",
    targetScore: 41,
    fromPlayerId: "u_sender",
    fromName: "سامي",
    expiresAt: 1_025_000,
  };

  it("hides LobbyInviteToast during every active gameplay phase and shows it on home before expiry", () => {
    const activePhases: GamePhase[] = ["bidding", "trump", "playing", "trickResult", "roundResult"];
    for (const phase of activePhases) {
      expect(isActiveMatchPhase(phase), phase).toBe(true);
      expect(shouldShowLobbyInviteToast(sampleInvite, phase, 1_005_000), phase).toBe(false);
    }

    expect(isActiveMatchPhase("home")).toBe(false);
    expect(shouldShowLobbyInviteToast(sampleInvite, "home", 1_005_000)).toBe(true);
    expect(shouldShowLobbyInviteToast(sampleInvite, "home", 1_025_000)).toBe(false);
    expect(shouldShowLobbyInviteToast(null, "home", 1_005_000)).toBe(false);
  });

  it("follows Theme, RTL, and zero bot-leak contracts across invite UI components", () => {
    for (const [label, path, expectedHook] of [
      ["lobby-available-players.tsx", AVAILABLE_PLAYERS_PATH, "useOnlineLobby("],
      ["lobby-invite-toast.tsx", INVITE_TOAST_PATH, "useOnlineRoom("],
    ] as const) {
      const src = readFileSync(path, "utf8");
      expect(src, `${label}: useAppTheme`).toContain("useAppTheme(");
      expect(src, `${label}: ${expectedHook}`).toContain(expectedHook);
      expect(src, `${label}: arabicRow`).toContain("arabicRow()");
      expect(src, `${label}: direction ltr`).toContain('direction: "ltr"');
      expect(src, `${label}: no binary theme check`).not.toMatch(BINARY_THEME_CHECK_RE);
      expect(src, `${label}: no Arabic bot label`).not.toMatch(BOT_WORD_AR_RE);
      expect(src, `${label}: no English bot label`).not.toMatch(BOT_WORD_EN_RE);
    }

    const sheetSrc = readFileSync(SHEET_PATH, "utf8");
    expect(sheetSrc).toContain("LobbyAvailablePlayers");

    const indexSrc = readFileSync(INDEX_PATH, "utf8");
    expect(indexSrc).toContain("LobbyInviteToast");
  });
});
