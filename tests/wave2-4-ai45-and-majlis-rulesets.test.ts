import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  chooseAiBid,
  chooseAiCard,
  chooseAiTrumpOrSun,
  chooseSignalingDiscard,
  computeScoreAwareBidAdjustment,
  evaluateSunHandTricks,
} from "../lib/tarneeb/ai";
import {
  canClaimRemainingTricks,
  createHomeState,
  createRound,
  DEFAULT_SETTINGS,
  legalCards,
  playCard,
  advanceTrick,
  selectTrump,
  submitBid,
} from "../lib/tarneeb/engine";
import { MatchStateSchema } from "../lib/tarneeb/network-protocol";
import {
  detectPartnerSignalFollowUp,
  getPartnerSignalComment,
} from "../lib/tarneeb/partner-signal-comments";
import {
  getWeightedPartnerCandidate,
  type PartnershipLedger,
} from "../lib/tarneeb/partnership-ledger";
import { randomizeOpponentPersonas } from "../lib/tarneeb/personas";
import { roundEventFromState } from "../lib/tarneeb/progression/events";
import { ADMIN_LOCKED_SETTING_KEYS } from "../lib/tarneeb/remote-config-store";
import { determineRoundOutcome } from "../lib/tarneeb/round-outcome";
import {
  CLASSIC_MAJLIS_RULES,
  computeRoundScore,
  FULL_MAJLIS_RULES,
  getRulesetPresetId,
  MAX_CONSECUTIVE_MISDEALS,
  normalizeMajlisRules,
  resolveMajlisRules,
} from "../lib/tarneeb/rulesets";
import { resolveStateTransitionSounds } from "../lib/tarneeb/sound-events";
import { analyzeRoundTactics } from "../lib/tarneeb/tactical-coach";
import type { AiPersonaId, Card, MatchState, Rank, ResolvedTrick, Seat, Suit, TrickLogEntry } from "../lib/tarneeb/types";

function c(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

function buildBalancedSunHand(): Card[] {
  return [
    c("spades", 14), c("spades", 13), c("spades", 10), c("spades", 2),
    c("hearts", 14), c("hearts", 13), c("hearts", 10),
    c("clubs", 14), c("clubs", 13), c("clubs", 10),
    c("diamonds", 14), c("diamonds", 13), c("diamonds", 10),
  ];
}

function buildFourAllPassRound(rules = CLASSIC_MAJLIS_RULES): MatchState {
  const home = createHomeState({ targetScore: 31, majlisRules: rules });
  return createRound(home, true);
}

function buildPlayableSunState(bid = 7): MatchState {
  const home = createHomeState({ targetScore: 41, majlisRules: FULL_MAJLIS_RULES });
  let state = createRound(home, true);
  const opener = state.bidding.currentPlayer;
  state = submitBid(state, opener, bid);
  for (let i = 1; i < 4; i += 1) {
    state = submitBid(state, ((opener + i) % 4) as Seat, null);
  }
  state = selectTrump(state, opener, null);
  return state;
}

describe("Wave 2.4 — AI 4.5 score-aware bidding", () => {
  it("returns neutral zero offset when scores/targetScore/seat are omitted or beginner level", () => {
    expect(computeScoreAwareBidAdjustment({ highestBid: null, level: "خبير" })).toEqual({
      rawOffset: 0,
      closeoutCap: null,
    });
    expect(
      computeScoreAwareBidAdjustment({
        scores: { 0: 10, 1: 28 },
        targetScore: 31,
        seat: 0,
        highestBid: 7,
        highestBidder: 1,
        level: "مبتدئ",
      }),
    ).toEqual({ rawOffset: 0, closeoutCap: null });
  });

  it("applies closeout boost/cap when team is close to winning and trailing boost when opponent is near target", () => {
    const closeout = computeScoreAwareBidAdjustment({
      scores: { 0: 24, 1: 12 },
      targetScore: 31,
      seat: 0,
      highestBid: null,
      level: "خبير",
    });
    expect(closeout.rawOffset).toBeGreaterThan(0);
    expect(closeout.closeoutCap).toBe(7);

    const trailing = computeScoreAwareBidAdjustment({
      scores: { 0: 12, 1: 26 },
      targetScore: 31,
      seat: 0,
      highestBid: 7,
      highestBidder: 1,
      level: "خبير",
    });
    expect(trailing.rawOffset).toBeGreaterThan(0);

    const cautious = computeScoreAwareBidAdjustment({
      scores: { 0: 20, 1: 8 },
      targetScore: 31,
      seat: 0,
      highestBid: 9,
      highestBidder: 1,
      level: "خبير",
    });
    expect(cautious.rawOffset).toBeLessThan(0);
  });

  it("keeps chooseAiBid backward-compatible and caps bids cleanly in closeout situations", () => {
    const strongHand = [
      c("spades", 14), c("spades", 13), c("spades", 12), c("spades", 11), c("spades", 10),
      c("hearts", 14), c("hearts", 13), c("hearts", 12),
      c("clubs", 14), c("clubs", 13),
      c("diamonds", 14), c("diamonds", 2), c("diamonds", 3),
    ];
    const normalBid = chooseAiBid(strongHand, null, "خبير", "متوازن");
    const cappedBid = chooseAiBid(strongHand, null, "خبير", "متوازن", undefined, {
      seat: 0,
      scores: { 0: 24, 1: 10 },
      targetScore: 31,
    });
    expect(normalBid === null || (normalBid >= 7 && normalBid <= 13)).toBe(true);
    expect(cappedBid).toBe(7);
  });
});

describe("Wave 2.4 — Follow-phase endgame solver, Sun mode, and fairness", () => {
  it("plays legal cards and never peeks at hidden opponent hands in late follow tricks", () => {
    let state = buildPlayableSunState(7);
    // Advance through 10 full tricks using deterministic first legal card
    for (let t = 0; t < 10; t += 1) {
      for (let p = 0; p < 4; p += 1) {
        const last = state.trick.plays.at(-1)?.playerId;
        const turnSeat: Seat = last === undefined ? state.trick.leaderId : (((last + 1) % 4) as Seat);
        const card = legalCards(state.players[turnSeat].hand, state.trick)[0];
        state = playCard(state, turnSeat, card.id);
      }
      state = advanceTrick(state);
    }

    // Play lead card (and 2nd card if followerSeat would be 0) so an AI seat (1|2|3) follows with tricks.length === 10
    const leadSeat = state.trick.leaderId;
    const leadCard = legalCards(state.players[leadSeat].hand, state.trick)[0];
    state = playCard(state, leadSeat, leadCard.id);

    let candidateSeat: Seat = ((leadSeat + 1) % 4) as Seat;
    if (candidateSeat === 0) {
      const zeroCard = legalCards(state.players[0].hand, state.trick)[0];
      state = playCard(state, 0, zeroCard.id);
      candidateSeat = 1;
    }
    const followerSeat = candidateSeat as 1 | 2 | 3;
    const oppA = ((followerSeat + 1) % 4) as Seat;
    const oppB = ((followerSeat + 3) % 4) as Seat;
    const baseChoice = chooseAiCard(state, followerSeat, "خبير", "متوازن");
    expect(legalCards(state.players[followerSeat].hand, state.trick).some((card) => card.id === baseChoice.id)).toBe(true);

    // Scramble hidden cards between opponent & partner seats — fair AI must pick the exact same card.
    const scrambled = structuredClone(state);
    const pool = [...scrambled.players[oppA].hand, ...scrambled.players[oppB].hand];
    const half = scrambled.players[oppA].hand.length;
    scrambled.players[oppA].hand = pool.slice(half);
    scrambled.players[oppB].hand = pool.slice(0, half);

    const scrambledChoice = chooseAiCard(scrambled, followerSeat, "خبير", "متوازن");
    expect(scrambledChoice.id).toBe(baseChoice.id);
  });
});

describe("Wave 2.4 — Partner signaling and chemistry", () => {
  it("encourages with 10/11 on strong side suit and avoids with 2-4 on weak side suit", () => {
    const base = buildPlayableSunState(7);
    const state: MatchState = {
      ...base,
      trick: {
        leaderId: 1,
        leadSuit: "diamonds",
        plays: [{ playerId: 1, card: c("diamonds", 14) }],
      },
    };
    const encouragePool = [c("spades", 14), c("spades", 10), c("clubs", 2), c("clubs", 5)];
    const encourageHandState: MatchState = {
      ...state,
      players: state.players.map((p) => (p.id === 2 ? { ...p, hand: encouragePool, handCount: encouragePool.length } : p)),
    };
    expect(chooseSignalingDiscard(encourageHandState, 2, encouragePool, "خبير", "متوازن", null)?.id).toBe("spades-10");

    const avoidPool = [c("hearts", 3), c("hearts", 7), c("clubs", 8), c("clubs", 6)];
    const avoidHandState: MatchState = {
      ...state,
      players: state.players.map((p) => (p.id === 2 ? { ...p, hand: avoidPool, handCount: avoidPool.length } : p)),
    };
    expect(chooseSignalingDiscard(avoidHandState, 2, avoidPool, "خبير", "متوازن", null)?.id).toBe("hearts-3");
  });

  it("detects followed-encourage, returned-preferred, and covered-duck follow-ups fairly", () => {
    const base = buildPlayableSunState(7);
    const mkEntry = (trickNumber: number, plays: { playerId: Seat; card: Card }[], winnerId: Seat): TrickLogEntry => ({
      trickNumber,
      winnerId,
      winnerName: base.players[winnerId].name,
      plays: plays.map((p) => ({ ...p, playerName: base.players[p.playerId].name })),
    });
    const mkResolved = (leaderId: Seat, plays: { playerId: Seat; card: Card }[], winnerId: Seat): ResolvedTrick => ({
      leaderId,
      leadSuit: plays[0].card.suit,
      winnerId,
      plays,
    });

    const encouragePlays1 = [
      { playerId: 1 as Seat, card: c("diamonds", 14) },
      { playerId: 2 as Seat, card: c("diamonds", 2) },
      { playerId: 3 as Seat, card: c("diamonds", 3) },
      { playerId: 0 as Seat, card: c("spades", 11) },
    ];
    const encouragePlays2 = [
      { playerId: 2 as Seat, card: c("spades", 8) },
      { playerId: 3 as Seat, card: c("spades", 3) },
      { playerId: 0 as Seat, card: c("spades", 14) },
      { playerId: 1 as Seat, card: c("spades", 4) },
    ];
    const encourageState: MatchState = {
      ...base,
      matchLog: {
        ...base.matchLog,
        tricks: [mkEntry(1, encouragePlays1, 1), mkEntry(2, encouragePlays2, 0)],
      },
    };
    expect(detectPartnerSignalFollowUp(encourageState, mkResolved(2, encouragePlays2, 0))).toBe("followed-encourage");

    const preferredPlays1 = [
      { playerId: 0 as Seat, card: c("hearts", 9) },
      { playerId: 1 as Seat, card: c("hearts", 4) },
      { playerId: 2 as Seat, card: c("hearts", 12) },
      { playerId: 3 as Seat, card: c("hearts", 5) },
    ];
    const preferredPlays2 = [
      { playerId: 2 as Seat, card: c("hearts", 10) },
      { playerId: 3 as Seat, card: c("hearts", 3) },
      { playerId: 0 as Seat, card: c("hearts", 14) },
      { playerId: 1 as Seat, card: c("hearts", 2) },
    ];
    const preferredState: MatchState = {
      ...base,
      matchLog: {
        ...base.matchLog,
        tricks: [mkEntry(1, preferredPlays1, 2), mkEntry(2, preferredPlays2, 0)],
      },
    };
    expect(detectPartnerSignalFollowUp(preferredState, mkResolved(2, preferredPlays2, 0))).toBe("returned-preferred");

    const duckPlays = [
      { playerId: 1 as Seat, card: c("clubs", 10) },
      { playerId: 2 as Seat, card: c("clubs", 13) },
      { playerId: 3 as Seat, card: c("clubs", 2) },
      { playerId: 0 as Seat, card: c("clubs", 5) },
    ];
    const duckState: MatchState = {
      ...base,
      matchLog: {
        ...base.matchLog,
        tricks: [mkEntry(1, encouragePlays1, 1), mkEntry(2, duckPlays, 2)],
      },
    };
    expect(detectPartnerSignalFollowUp(duckState, mkResolved(1, duckPlays, 2))).toBe("covered-duck");

    expect(getPartnerSignalComment().length).toBeGreaterThan(0);
    expect(getPartnerSignalComment("covered-duck", () => 0).length).toBeGreaterThan(0);
  });

  it("uses weighted partner picker in randomizeOpponentPersonas without duplicates", () => {
    const ledger: PartnershipLedger = {
      walid: { rounds: 10, wins: 8, winRate: 80 },
    };
    let capturedPool: AiPersonaId[] = [];
    const assigned = randomizeOpponentPersonas((pool) => {
      capturedPool = pool;
      return getWeightedPartnerCandidate(ledger, pool, () => 0.12);
    });
    expect(capturedPool.length).toBeGreaterThanOrEqual(3);
    const chosen = new Set([assigned[1], assigned[2], assigned[3]]);
    expect(chosen.size).toBe(3);

    const picked = randomizeOpponentPersonas(() => "walid");
    expect(picked[2]).toBe("walid");
    expect(picked[1]).not.toBe("walid");
    expect(picked[3]).not.toBe("walid");
  });
});

describe("Wave 2.4 — Majlis Rulesets: Classic defaults, Kaboot, Misdeal, and Sun", () => {
  it("preserves Classic defaults and normalization behavior", () => {
    expect(DEFAULT_SETTINGS.majlisRules).toEqual(CLASSIC_MAJLIS_RULES);
    expect(getRulesetPresetId(CLASSIC_MAJLIS_RULES)).toBe("classic");
    expect(getRulesetPresetId(FULL_MAJLIS_RULES)).toBe("majlis");
    expect(getRulesetPresetId({ ...CLASSIC_MAJLIS_RULES, allowSun: true })).toBe("custom");
    expect(normalizeMajlisRules(null)).toEqual(CLASSIC_MAJLIS_RULES);
    expect(resolveMajlisRules(undefined)).toEqual(CLASSIC_MAJLIS_RULES);

    const classicResult = computeRoundScore({
      bid: 7,
      bidderTeam: 0,
      nextTricks: { 0: 13, 1: 0 },
      rules: CLASSIC_MAJLIS_RULES,
    });
    expect(classicResult).toEqual({
      madeContract: true,
      scoreChange: { 0: 13, 1: 0 },
      kaboot: false,
      kabootBonus: 0,
    });

    // Classic forces 7 on 4 passes and rejects null trump
    let state = buildFourAllPassRound(CLASSIC_MAJLIS_RULES);
    for (let i = 0; i < 4; i += 1) {
      state = submitBid(state, state.bidding.currentPlayer, null);
    }
    expect(state.phase).toBe("trump");
    expect(state.bidding.highestBid).toBe(7);
    const rejectedSun = selectTrump(state, state.bidding.highestBidder!, null);
    expect(rejectedSun.phase).toBe("trump");
    expect(rejectedSun.bidding.isSun).toBeFalsy();
  });

  it("scores Kaboot 13/13 (+16 natural, +26 declared 13, defender -bid/+16) and returns Kaboot copy", () => {
    const natural = computeRoundScore({
      bid: 9,
      bidderTeam: 0,
      nextTricks: { 0: 13, 1: 0 },
      rules: FULL_MAJLIS_RULES,
    });
    expect(natural).toEqual({
      madeContract: true,
      scoreChange: { 0: 16, 1: 0 },
      kaboot: true,
      kabootBonus: 3,
    });

    const declared = computeRoundScore({
      bid: 13,
      bidderTeam: 0,
      nextTricks: { 0: 13, 1: 0 },
      rules: FULL_MAJLIS_RULES,
    });
    expect(declared).toEqual({
      madeContract: true,
      scoreChange: { 0: 26, 1: 0 },
      kaboot: true,
      kabootBonus: 13,
    });

    const defender = computeRoundScore({
      bid: 8,
      bidderTeam: 0,
      nextTricks: { 0: 0, 1: 13 },
      rules: FULL_MAJLIS_RULES,
    });
    expect(defender).toEqual({
      madeContract: false,
      scoreChange: { 0: -8, 1: 16 },
      kaboot: true,
      kabootBonus: 3,
    });

    const outcome = determineRoundOutcome({
      bidderTeam: 0,
      madeContract: true,
      bid: 13,
      roundTricks: { 0: 13, 1: 0 },
      scoreChange: { 0: 26, 1: 0 },
      matchWinner: null,
      kaboot: true,
      kabootBonus: 13,
      isSun: true,
    });
    expect(outcome.title).toContain("كبوت 13/13");
    expect(outcome.title).toContain("صن");
    expect(outcome.badgeText).toBe("كبوت +13");
  });

  it("redeals on all-pass when misdealOnAllPass is true and caps at MAX_CONSECUTIVE_MISDEALS", () => {
    let state = buildFourAllPassRound(FULL_MAJLIS_RULES);
    let prevOpener = state.bidding.currentPlayer;

    for (let m = 1; m <= MAX_CONSECUTIVE_MISDEALS; m += 1) {
      for (let i = 0; i < 4; i += 1) {
        state = submitBid(state, state.bidding.currentPlayer, null);
      }
      expect(state.phase).toBe("bidding");
      expect(state.bidding.misdealCount).toBe(m);
      expect(state.bidding.currentPlayer).toBe((prevOpener + 1) % 4);
      expect(state.trick.leaderId).toBe(state.bidding.currentPlayer);
      prevOpener = state.bidding.currentPlayer;
    }

    // 4th all-pass hits cap and falls back to forced 7
    for (let i = 0; i < 4; i += 1) {
      state = submitBid(state, state.bidding.currentPlayer, null);
    }
    expect(state.phase).toBe("trump");
    expect(state.bidding.highestBid).toBe(7);
  });

  it("runs a full 13-trick Sun round through AI, claim check, coach, events, audio, and schema", () => {
    const sunHand = buildBalancedSunHand();
    expect(evaluateSunHandTricks(sunHand)).toBeGreaterThan(5);
    expect(chooseAiTrumpOrSun(sunHand, "خبير", "متوازن", undefined, { allowSun: true })).toBeNull();
    expect(chooseAiTrumpOrSun(sunHand, "خبير", "متوازن", undefined, { allowSun: false })).not.toBeNull();

    const prevState = buildFourAllPassRound(FULL_MAJLIS_RULES);
    const opener = prevState.bidding.currentPlayer;
    let state = submitBid(prevState, opener, 7);
    for (let i = 1; i < 4; i += 1) {
      state = submitBid(state, ((opener + i) % 4) as Seat, null);
    }
    const trumpPhaseState = state;
    state = selectTrump(state, opener, null);
    expect(state.phase).toBe("playing");
    expect(state.bidding.isSun).toBe(true);
    expect(state.bidding.trumpSuit).toBeNull();
    expect(MatchStateSchema.safeParse(state).success).toBe(true);

    const soundResult = resolveStateTransitionSounds(trumpPhaseState, state, {
      hydrated: true,
      prevPendingTrumpSuit: "sun",
      nextPendingTrumpSuit: null,
      lastRevealedRoundKey: null,
    });
    expect(soundResult.cues.some((cue) => cue.type === "trumpReveal")).toBe(true);

    // Ensure canClaimRemainingTricks runs safely in Sun mode
    const claimProbe = structuredClone(state);
    claimProbe.tricksWon = { 0: 6, 1: 5 };
    claimProbe.players[0].hand = [c("spades", 14), c("spades", 13)];
    claimProbe.players[1].hand = [c("spades", 2), c("spades", 3)];
    claimProbe.players[2].hand = [c("spades", 4), c("spades", 5)];
    claimProbe.players[3].hand = [c("spades", 6), c("spades", 7)];
    claimProbe.trick = { leaderId: 0, leadSuit: null, plays: [] };
    expect(canClaimRemainingTricks(claimProbe, 0)).toBe(true);

    // Play full 13 tricks (legal first card for human seat 0, AI for seats 1-3)
    for (let t = 0; t < 13; t += 1) {
      for (let p = 0; p < 4; p += 1) {
        const last = state.trick.plays.at(-1)?.playerId;
        const seat: Seat = last === undefined ? state.trick.leaderId : (((last + 1) % 4) as Seat);
        const card = seat === 0
          ? legalCards(state.players[0].hand, state.trick)[0]
          : chooseAiCard(state, seat, "خبير", "متوازن");
        state = playCard(state, seat, card.id);
      }
      state = advanceTrick(state);
    }
    expect(state.phase).toBe("roundResult");
    expect(state.roundSummary?.isSun).toBe(true);

    const report = analyzeRoundTactics(state, 0);
    expect(report).not.toBeNull();
    expect(report?.trumpSuit).toBeNull();

    const roundEvent = roundEventFromState(state, { key: "sun-test", aiLevel: "خبير", at: Date.now() });
    expect(roundEvent).not.toBeNull();
    expect(roundEvent?.trump).toBeNull();
  });
});

describe("Wave 2.4 — Static wiring guards", () => {
  it("exposes Majlis ruleset UI in settings, stage, table, and leaves majlisRules unlocked for players", () => {
    const settingsSrc = readRepoFile("app/(tabs)/settings.tsx");
    expect(settingsSrc).toContain("قواعد المجلس");
    expect(settingsSrc).toContain("مكافأة الكبوت (13/13)");
    expect(settingsSrc).toContain("إعادة التوزيع عند التمرير");
    expect(settingsSrc).toContain("اللعب بلا طرنيب (صن ☀)");

    const stageSrc = readRepoFile("components/tarneeb/bidding-table-stage.tsx");
    expect(stageSrc).toContain("صن ☀ — بلا طرنيب");
    expect(stageSrc).toContain("إعادة توزيع تلقائية");

    const tableSrc = readRepoFile("components/tarneeb/table.tsx");
    expect(tableSrc).toContain("detectPartnerSignalFollowUp");
    expect(tableSrc).toContain("isSun={isSun}");

    expect(ADMIN_LOCKED_SETTING_KEYS).not.toContain("majlisRules");
  });
});
