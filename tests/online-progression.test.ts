import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createHomeState, createNetworkRound } from "../lib/tarneeb/engine";
import {
  nextOnlineProgressionEvents,
  onlineRoundRecordKey,
  type OnlineProgressionTracker,
} from "../lib/tarneeb/progression/events";
import {
  applyMatch,
  applyRound,
  createInitialProgression,
} from "../lib/tarneeb/progression/state";
import type { MatchState } from "../lib/tarneeb/types";

function makeOnlineRoundResultState(overrides?: Partial<MatchState>): MatchState {
  const base = createNetworkRound(
    createHomeState({ targetScore: 31, matchId: "online-match-1" }),
    {
      0: { name: "وليد", isHuman: true },
      1: { name: "ريم", isHuman: true },
      2: { name: "سالم", isHuman: true },
      3: { name: "طارق", isHuman: true },
    },
    true,
  );
  return {
    ...base,
    matchMode: "onlineRoom",
    phase: "roundResult",
    round: 1,
    scores: [8, 0],
    status: "active",
    bidding: {
      ...base.bidding,
      highestBidder: 0,
      highestBid: 8,
      trumpSuit: "spades",
    },
    roundSummary: {
      bid: 8,
      bidderTeam: 0,
      madeContract: true,
      roundTricks: [9, 4],
      scoreChange: [8, 0],
    },
    ...overrides,
  };
}

describe("OnlineProgressionBridge & onlineRoom XP events", () => {
  it("emits deduplicated room-mode round and match XP events for onlineRoom transitions", () => {
    const tracker: OnlineProgressionTracker = { lastRoundKey: null, lastMatchId: null };
    const at = 1_735_500_000_000;

    // Non-roundResult phases emit nothing
    const playingState = makeOnlineRoundResultState({ phase: "playing" });
    expect(nextOnlineProgressionEvents(playingState, tracker, at)).toEqual({
      roundEvent: null,
      matchEvent: null,
    });

    // Solo matches are ignored by the online bridge
    const soloState = makeOnlineRoundResultState({ matchMode: "solo" });
    expect(nextOnlineProgressionEvents(soloState, tracker, at)).toEqual({
      roundEvent: null,
      matchEvent: null,
    });

    // Round 1 completion emits a "room" roundEvent with aiLevel: null
    const r1 = makeOnlineRoundResultState();
    const firstEmit = nextOnlineProgressionEvents(r1, tracker, at);
    expect(firstEmit.roundEvent).toMatchObject({
      key: onlineRoundRecordKey(r1),
      mode: "room",
      aiLevel: null,
      bid: 8,
      bidderTeam: 0,
      madeContract: true,
      tricksTeam0: 9,
      trump: "spades",
      at,
    });
    expect(firstEmit.matchEvent).toBeNull();

    // Duplicate WS game_state snapshot for the same round does not re-emit
    expect(nextOnlineProgressionEvents({ ...r1 }, tracker, at + 500)).toEqual({
      roundEvent: null,
      matchEvent: null,
    });

    // Verify XP actually applies and deduplicates inside progression state
    let prog = createInitialProgression();
    const roundRes1 = applyRound(prog, firstEmit.roundEvent!);
    expect(roundRes1.state.totalXp).toBeGreaterThan(0);
    expect(roundRes1.gains.some((g) => g.kind === "round")).toBe(true);
    prog = roundRes1.state;
    const roundResDup = applyRound(prog, firstEmit.roundEvent!);
    expect(roundResDup.state.totalXp).toBe(prog.totalXp);

    // Transition to completed match emits both round 2 and match event once
    const completed = makeOnlineRoundResultState({
      round: 2,
      scores: [33, 12],
      status: "completed",
    });
    const finalEmit = nextOnlineProgressionEvents(completed, tracker, at + 5_000);
    expect(finalEmit.roundEvent).toMatchObject({
      mode: "room",
      aiLevel: null,
      key: onlineRoundRecordKey(completed),
    });
    expect(finalEmit.matchEvent).toMatchObject({
      matchId: "online-match-1",
      won: true,
      mode: "room",
      aiLevel: null,
      at: at + 5_000,
    });

    const roundRes2 = applyRound(prog, finalEmit.roundEvent!);
    prog = roundRes2.state;
    const matchRes1 = applyMatch(prog, finalEmit.matchEvent!);
    expect(matchRes1.state.totalXp).toBeGreaterThan(prog.totalXp);
    expect(matchRes1.gains.some((g) => g.kind === "match")).toBe(true);
    prog = matchRes1.state;

    // Repeated completed snapshot emits nothing
    expect(nextOnlineProgressionEvents({ ...completed }, tracker, at + 6_000)).toEqual({
      roundEvent: null,
      matchEvent: null,
    });

    // Leaving room resets tracker, but progression state still deduplicates matchId
    expect(nextOnlineProgressionEvents(null, tracker, at + 7_000)).toEqual({
      roundEvent: null,
      matchEvent: null,
    });
    const matchResDup = applyMatch(prog, finalEmit.matchEvent!);
    expect(matchResDup.state.totalXp).toBe(prog.totalXp);
  });

  it("mounts OnlineProgressionBridge inside OnlineLobbyProvider in app/_layout.tsx", () => {
    const layout = readFileSync(join(process.cwd(), "app/_layout.tsx"), "utf8");
    expect(layout).toContain("import { OnlineProgressionBridge }");
    expect(layout).toMatch(/<OnlineLobbyProvider[^>]*>[\s\S]*?<OnlineProgressionBridge\s*\/>[\s\S]*?<\/OnlineLobbyProvider>/);
  });
});
