import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameSession } from "../lib/tarneeb/game-session";
import { legalCards } from "../lib/tarneeb/engine";
import { ServerMatchRunner } from "../server/game/server-match-runner";
import type { MatchState, NetworkPlayerConfig, Seat } from "../lib/tarneeb/types";

function makePlayers(humanSeat: Seat | null = 0): Record<Seat, NetworkPlayerConfig> {
  return {
    0: { name: humanSeat === 0 ? "وليد" : "أبو طارق", isHuman: humanSeat === 0, personaId: humanSeat === 0 ? undefined : "hassan" },
    1: { name: humanSeat === 1 ? "وليد" : "سارة", isHuman: humanSeat === 1, personaId: humanSeat === 1 ? undefined : "layaan" },
    2: { name: humanSeat === 2 ? "وليد" : "كريم", isHuman: humanSeat === 2, personaId: humanSeat === 2 ? undefined : "jihad" },
    3: { name: humanSeat === 3 ? "وليد" : "رنا", isHuman: humanSeat === 3, personaId: humanSeat === 3 ? undefined : "rania" },
  };
}

function currentPlayingSeat(state: MatchState): Seat {
  return state.trick.plays.length === 0
    ? state.trick.leaderId
    : (((state.trick.plays.at(-1)!.playerId + 1) % 4) as Seat);
}

function createRoomSession(roomId: string, opts: { targetScore?: 31 | 41 | 61; humanSeat?: Seat | null } = {}) {
  const humanSeat = opts.humanSeat === undefined ? (0 as Seat) : opts.humanSeat;
  const players = makePlayers(humanSeat);
  let runnerRef: ServerMatchRunner | null = null;
  const session = new GameSession({
    matchId: `match-${roomId}-1`,
    roomId,
    targetScore: opts.targetScore ?? 31,
    ruleset: `tarneeb${opts.targetScore ?? 31}` as "tarneeb31" | "tarneeb41" | "tarneeb61",
    onStateChange: (state) => {
      runnerRef?.onStateChange(roomId, state);
    },
  });
  ([0, 1, 2, 3] as Seat[]).forEach((seat) => {
    session.joinSeat(seat, players[seat].name, `player-${seat}`);
  });
  session.startMatch(players);
  return {
    session,
    bindRunner: (runner: ServerMatchRunner) => {
      runnerRef = runner;
      runner.attachRoom(roomId, session);
    },
  };
}

function actAsHumanIfNeeded(session: GameSession, humanSeat: Seat = 0): boolean {
  const s = session.state;
  if (s.phase === "bidding" && s.bidding.currentPlayer === humanSeat) {
    const bid = s.bidding.highestBid === null ? 7 : null;
    return session.handleIntent(humanSeat, { type: "bid", bid }, `h-bid-${s.sequence}`).success;
  }
  if (s.phase === "trump" && s.bidding.highestBidder === humanSeat) {
    return session.handleIntent(humanSeat, { type: "trump", suit: "spades" }, `h-trump-${s.sequence}`).success;
  }
  if (s.phase === "playing" && currentPlayingSeat(s) === humanSeat) {
    const hand = s.players[humanSeat].hand;
    const valid = legalCards(hand, s.trick);
    if (valid.length > 0) {
      return session.handleIntent(humanSeat, { type: "playCard", cardId: valid[0].id }, `h-play-${s.sequence}`).success;
    }
  }
  return false;
}

describe("ServerMatchRunner", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("plays a full round automatically with 1 human + 3 bots using fair AI", () => {
    const runner = new ServerMatchRunner({ rng: () => 0.5 });
    const { session, bindRunner } = createRoomSession("room-auto-round", { targetScore: 31, humanSeat: 0 });
    bindRunner(runner);

    let guard = 0;
    while (session.state.phase !== "roundResult" && guard++ < 250) {
      if (actAsHumanIfNeeded(session, 0)) {
        continue;
      }
      vi.advanceTimersByTime(2500);
    }

    expect(session.state.phase).toBe("roundResult");
    expect(session.state.matchLog.tricks).toHaveLength(13);
    expect(session.state.roundSummary).not.toBeNull();
    runner.destroy();
  });

  it("auto-advances trickResult after 1150ms and roundResult after 5000ms", () => {
    const runner = new ServerMatchRunner({ rng: () => 0.5 });
    const { session, bindRunner } = createRoomSession("room-timers", { targetScore: 61, humanSeat: 0 });
    bindRunner(runner);

    // Advance event-by-event to land on the exact millisecond trickResult starts
    let trickResultSeen = false;
    let guard = 0;
    while (!trickResultSeen && guard++ < 100) {
      if (session.state.phase === "trickResult") {
        trickResultSeen = true;
        break;
      }
      if (actAsHumanIfNeeded(session, 0)) continue;
      vi.advanceTimersToNextTimer();
    }

    expect(session.state.phase).toBe("trickResult");
    vi.advanceTimersByTime(1149);
    expect(session.state.phase).toBe("trickResult");
    vi.advanceTimersByTime(1);
    expect(session.state.phase).toBe("playing");

    // Finish the rest of the round, landing on the exact ms roundResult starts
    guard = 0;
    while (session.state.phase !== "roundResult" && guard++ < 250) {
      if (actAsHumanIfNeeded(session, 0)) continue;
      vi.advanceTimersToNextTimer();
    }

    expect(session.state.phase).toBe("roundResult");
    expect(session.state.status).not.toBe("completed");
    expect(session.state.round).toBe(1);

    vi.advanceTimersByTime(4999);
    expect(session.state.phase).toBe("roundResult");
    vi.advanceTimersByTime(1);
    expect(session.state.phase).toBe("bidding");
    expect(session.state.round).toBe(2);

    runner.destroy();
  });

  it("advances roundResult immediately when all connected humans send readyNextRound", () => {
    const runner = new ServerMatchRunner({ rng: () => 0.5 });
    const { session, bindRunner } = createRoomSession("room-ready-next", { targetScore: 61, humanSeat: 0 });
    bindRunner(runner);

    let guard = 0;
    while (session.state.phase !== "roundResult" && guard++ < 250) {
      if (actAsHumanIfNeeded(session, 0)) continue;
      vi.advanceTimersByTime(2500);
    }

    expect(session.state.phase).toBe("roundResult");
    expect(session.state.round).toBe(1);

    runner.markHumanReadyNextRound("room-ready-next", 0);
    expect(session.state.phase).toBe("bidding");
    expect(session.state.round).toBe(2);

    runner.destroy();
  });

  it("cleans up timers after 30s idle cleanup and detachRoom leaves zero pending timers", () => {
    const onIdleCleanup = vi.fn();
    const runner = new ServerMatchRunner({ rng: () => 0.5, onIdleCleanup });
    const { bindRunner } = createRoomSession("room-cleanup", { targetScore: 31, humanSeat: 0 });
    bindRunner(runner);

    runner.scheduleIdleCleanup("room-cleanup", 30_000);
    vi.advanceTimersByTime(30_000);
    expect(onIdleCleanup).toHaveBeenCalledWith("room-cleanup");
    expect(vi.getTimerCount()).toBe(0);

    // detachRoom directly clears all pending timers
    const { bindRunner: bindRunner2 } = createRoomSession("room-detach", { targetScore: 31, humanSeat: 1 });
    bindRunner2(runner);
    runner.scheduleIdleCleanup("room-detach", 30_000);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    runner.detachRoom("room-detach");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rematch spawns a new GameSession with fresh matchId while previous completed session rejects nextRound (BUG-06)", () => {
    const onSessionReplaced = vi.fn();
    const runner = new ServerMatchRunner({ rng: () => 0.5, onSessionReplaced });
    const { session: oldSession, bindRunner } = createRoomSession("room-rematch", { targetScore: 31, humanSeat: 0 });
    bindRunner(runner);

    let guard = 0;
    while (oldSession.state.status !== "completed" && guard++ < 1200) {
      if (oldSession.state.phase === "roundResult") {
        runner.markHumanReadyNextRound("room-rematch", 0);
        continue;
      }
      if (actAsHumanIfNeeded(oldSession, 0)) continue;
      vi.advanceTimersByTime(2500);
    }

    expect(oldSession.state.status).toBe("completed");
    const oldNext = oldSession.handleIntent(0, { type: "nextRound" }, "blocked-next", { hostSeat: 0 });
    expect(oldNext.success).toBe(false);

    const freshSession = runner.rematch("room-rematch");
    expect(freshSession).not.toBeNull();
    expect(freshSession).not.toBe(oldSession);
    expect(freshSession!.matchId).not.toBe(oldSession.matchId);
    expect(freshSession!.state.round).toBe(1);
    expect(freshSession!.state.scores).toEqual({ 0: 0, 1: 0 });
    expect(onSessionReplaced).toHaveBeenCalledWith("room-rematch", freshSession, oldSession);

    // Completed session stays permanently frozen
    const oldNextAgain = oldSession.handleIntent(0, { type: "nextRound" }, "blocked-next-2", { hostSeat: 0 });
    expect(oldNextAgain.success).toBe(false);
    expect(oldSession.state.status).toBe("completed");

    runner.destroy();
  });

  it("rematch calls onSessionReplaced before newSession.startMatch emits onStateChange", () => {
    const order: string[] = [];
    const runner = new ServerMatchRunner({
      rng: () => 0.5,
      createSession: (roomId, prev) =>
        new GameSession({
          matchId: `fresh-${roomId}`,
          roomId,
          targetScore: prev.targetScore,
          ruleset: prev.ruleset,
          onStateChange: () => {
            order.push("state_change");
          },
        }),
      onSessionReplaced: () => {
        order.push("session_replaced");
      },
    });
    const { session: oldSession, bindRunner } = createRoomSession("room-rematch-order", { targetScore: 31, humanSeat: 0 });
    bindRunner(runner);

    let guard = 0;
    while (oldSession.state.status !== "completed" && guard++ < 1200) {
      if (oldSession.state.phase === "roundResult") {
        runner.markHumanReadyNextRound("room-rematch-order", 0);
        continue;
      }
      if (actAsHumanIfNeeded(oldSession, 0)) continue;
      vi.advanceTimersByTime(2500);
    }

    expect(oldSession.state.status).toBe("completed");
    order.length = 0;
    runner.rematch("room-rematch-order");
    expect(order[0]).toBe("session_replaced");
    expect(order[1]).toBe("state_change");
    runner.destroy();
  });
});
