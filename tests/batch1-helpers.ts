// Phase 3 helpers — test-only code, lives OUTSIDE the repo (never imported by it).
// Builds fully consistent MatchStates through the real engine, an exact
// full-information minimax oracle for small endgames, and a test-only
// reference copy of the shipped endgame Monte-Carlo with corrected trick
// sequencing (used to attribute decision differences to the sim bugs).
import { createDeck, legalCards, cardBeats, teamOf, resolveTrick, createRound, createHomeState, submitBid, selectTrump, playCard, advanceTrick } from "../lib/tarneeb/engine";
import { solveEndgame } from "../lib/tarneeb/ai-endgame";
import { getPartnerDiscardSignals, type PartnerDiscardSignals } from "../lib/tarneeb/ai-knowledge";
import type { SimulationResult } from "../lib/tarneeb/ai-endgame";
import type { Card, MatchState, Rank, Seat, Suit, Team, Trick } from "../lib/tarneeb/types";
import { SUITS } from "../lib/tarneeb/types";

export const REPO = "/home/hatch/workspace/tarneeb-dynamic-audit/repo";

export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let v = s;
    v = Math.imul(v ^ (v >>> 15), v | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

export function card(suit: Suit, rank: Rank): Card {
  return { id: `${suit}-${rank}`, suit, rank };
}

export const cardKey = (c: Card): string => `${c.suit}-${c.rank}`;
export const cardLabel = (c: Card): string => `${c.suit}:${c.rank}`;

export interface FailureRecord {
  test: string;
  seed: number | string;
  input: unknown;
  expected: unknown;
  actual: unknown;
  stack?: string;
}

export function makeFailures() {
  const list: FailureRecord[] = [];
  return {
    list,
    record(test: string, seed: number | string, input: unknown, expected: unknown, actual: unknown, stack?: string) {
      list.push({ test, seed, input, expected, actual, stack });
    },
  };
}

/** Build a MatchState from explicit hands. Ids are deck-style so unseen-card math is exact. */
export function makeState(opts: {
  hands: Record<Seat, Card[]>;
  trump: Suit;
  bidder: Seat;
  bid?: number;
  leader: Seat;
  plays?: Array<{ playerId: Seat; card: Card }>;
  logTricks?: Array<{ plays: Array<{ playerId: Seat; card: Card }> }>;
  tricksWon?: Record<Team, number>;
  round?: number;
  sequence?: number;
  matchId?: string;
}): MatchState {
  const hands = opts.hands;
  const players = ([0, 1, 2, 3] as Seat[]).map((seat) => ({
    id: seat,
    name: `p${seat}`,
    seat,
    team: (seat % 2) as Team,
    hand: hands[seat],
    handCount: hands[seat].length,
    isHuman: seat === 0,
    personaId: undefined,
  }));
  const plays = opts.plays ?? [];
  const leadSuit = plays.length > 0 ? plays[0].card.suit : null;
  return {
    matchId: opts.matchId ?? "phase3",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round: opts.round ?? 1,
    players,
    bidding: {
      currentPlayer: opts.bidder,
      highestBid: opts.bid ?? 10,
      highestBidder: opts.bidder,
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [
        { playerId: 0 as Seat, bid: null },
        { playerId: opts.bidder, bid: opts.bid ?? 10 },
        { playerId: 2 as Seat, bid: null },
        { playerId: 3 as Seat, bid: null },
      ],
      trumpSuit: opts.trump,
    },
    trick: { leaderId: opts.leader, leadSuit, plays },
    lastTrick: null,
    tricksWon: opts.tricksWon ?? ({ 0: 0, 1: 0 } as Record<Team, number>),
    scores: { 0: 0, 1: 0 } as Record<Team, number>,
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: opts.sequence ?? 1,
    roundSummary: null,
    matchLog: {
      bids: [],
      tricks: (opts.logTricks ?? []).map((t, i) => ({
        trickNumber: i + 1,
        winnerId: 0 as Seat,
        winnerName: "p0",
        plays: t.plays.map((p) => ({ ...p, playerName: `p${p.playerId}` })),
      })),
    } as never,
  };
}

/** Who acts next in the current trick (engine rule). */
export function nextToAct(state: MatchState): Seat {
  if (state.trick.plays.length === 0) return state.trick.leaderId;
  return ((state.trick.plays[state.trick.plays.length - 1].playerId + 1) % 4) as Seat;
}

/**
 * Generate a genuine reachable endgame state: deal + bid + play random legal
 * cards with a seeded RNG until the next actor is `aiSeat`, the AI hand has
 * <= maxHand cards and >= 2 playable cards. Returns null if not reached.
 */
export function genEndgameState(seed: number, aiSeat: Seat, maxHand = 4): { state: MatchState; seed: number } | null {
  const rng = mulberry32(seed);
  const home = createHomeState();
  let state = createRound(home, false, undefined, { rng });
  // bidding: seat 0 passes, seat 1 bids 8, others pass; bidder 1 picks trump = its longest suit
  state = submitBid(state, 0, null);
  state = submitBid(state, 1, 8);
  state = submitBid(state, 2, null);
  state = submitBid(state, 3, null);
  if (state.phase !== "trump") return null;
  const hand1 = state.players[1].hand;
  const trump = (["spades", "hearts", "clubs", "diamonds"] as Suit[]).sort(
    (a, b) => hand1.filter((c) => c.suit === b).length - hand1.filter((c) => c.suit === a).length,
  )[0];
  state = selectTrump(state, 1, trump);
  if (state.phase !== "playing") return null;
  let guard = 0;
  while (guard < 200) {
    guard += 1;
    if (state.phase === "roundResult") return null;
    if (state.phase === "trickResult") {
      state = advanceTrick(state);
      continue;
    }
    const actor = nextToAct(state);
    const aiHand = state.players[aiSeat].hand;
    if (actor === aiSeat && aiHand.length <= maxHand && aiHand.length >= 2) {
      const playable = legalCards(aiHand, state.trick);
      if (playable.length >= 2) return { state, seed };
    }
    // random legal play by whoever acts
    const actorHand = state.players[actor].hand;
    const legal = legalCards(actorHand, state.trick);
    if (legal.length === 0) return null;
    const pick = legal[Math.floor(rng() * legal.length)];
    const before = state.sequence;
    state = playCard(state, actor, pick.id);
    if (state.sequence === before) return null; // engine rejected: inconsistent
  }
  return null;
}

// ---------------------------------------------------------------------------
// Exact full-information minimax oracle (test-only). Value = future trick
// difference (AI team tricks minus opponent tricks) from this position on,
// assuming optimal play by every seat for its team. Only valid for small
// remaining hands (memoized; use <= 4 cards per seat).
// ---------------------------------------------------------------------------
export interface OracleResult {
  /** best achievable future trick-diff for the AI team */
  value: number;
  /** per first-card value, keyed by card id */
  firstCardValues: Record<string, number>;
  bestCards: string[];
}

export function oracleSolve(state: MatchState, aiSeat: Seat): OracleResult {
  const trump = state.bidding.trumpSuit!;
  const aiTeam = teamOf(aiSeat);
  const memo = new Map<string, number>();

  const keyOf = (hands: Record<Seat, Card[]>, trick: Trick): string => {
    const h = ([0, 1, 2, 3] as Seat[]).map((s) => hands[s].map((c) => c.id).sort().join(",")).join("|");
    const t = `${trick.leaderId}:${trick.leadSuit ?? "-"}:${trick.plays.map((p) => `${p.playerId}=${p.card.id}`).join(",")}`;
    return `${h}#${t}`;
  };

  // value of the position with `hands` and partial `trick`; next actor derived.
  // NOTE (2026-12-30, comprehensive fix): a complete trick MUST be scored
  // before the `total === 0` check. Previously the empty-hands check came
  // first, so the final trick of the round was silently dropped: every
  // oracle value was off by the last trick's ±1 (a 1-trick position scored
  // 0 instead of ±1, and all battery values had the wrong parity). A
  // complete trick with empty hands is resolved here; only a mid-trick
  // position with no cards left (an inconsistent state) returns 0.
  function value(hands: Record<Seat, Card[]>, trick: Trick): number {
    const key = keyOf(hands, trick);
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    let result: number;
    if (trick.plays.length === 4) {
      const resolved = resolveTrick(trick, trump);
      const diff = teamOf(resolved.winnerId) === aiTeam ? 1 : -1;
      const next: Trick = { leaderId: resolved.winnerId, leadSuit: null, plays: [] };
      result = diff + value(hands, next);
    } else {
      const total = hands[0].length + hands[1].length + hands[2].length + hands[3].length;
      if (total === 0) return 0;
      const actor: Seat = trick.plays.length === 0 ? trick.leaderId : ((trick.plays[trick.plays.length - 1].playerId + 1) % 4) as Seat;
      const legal = legalCards(hands[actor], trick);
      const isAiTeam = teamOf(actor) === aiTeam;
      let best = isAiTeam ? -Infinity : Infinity;
      for (const c of legal) {
        const nextHands = { ...hands, [actor]: hands[actor].filter((x) => x.id !== c.id) } as Record<Seat, Card[]>;
        const nextTrick: Trick = { leaderId: trick.leaderId, leadSuit: trick.leadSuit ?? c.suit, plays: [...trick.plays, { playerId: actor, card: c }] };
        const v = value(nextHands, nextTrick);
        best = isAiTeam ? Math.max(best, v) : Math.min(best, v);
      }
      result = best;
    }
    memo.set(key, result);
    return result;
  }

  const hands = { 0: [...state.players[0].hand], 1: [...state.players[1].hand], 2: [...state.players[2].hand], 3: [...state.players[3].hand] } as Record<Seat, Card[]>;
  const trick: Trick = { leaderId: state.trick.leaderId, leadSuit: state.trick.leadSuit, plays: [...state.trick.plays] };
  const legal = legalCards(hands[aiSeat], trick);
  const firstCardValues: Record<string, number> = {};
  for (const c of legal) {
    const nextHands = { ...hands, [aiSeat]: hands[aiSeat].filter((x) => x.id !== c.id) } as Record<Seat, Card[]>;
    const nextTrick: Trick = { leaderId: trick.leaderId, leadSuit: trick.leadSuit ?? c.suit, plays: [...trick.plays, { playerId: aiSeat, card: c }] };
    firstCardValues[c.id] = value(nextHands, nextTrick);
  }
  const bestValue = Math.max(...Object.values(firstCardValues));
  return { value: bestValue, firstCardValues, bestCards: Object.entries(firstCardValues).filter(([, v]) => v === bestValue).map(([id]) => id) };
}

// ---------------------------------------------------------------------------
// Test-only reference copy of solveEndgame with corrected trick sequencing.
// Mirrors the shipped algorithm (same sampling seeds, same opponent model,
// same scoring weights) except:
//  - fixOrder=true: a partial trick is completed only by the seats that have
//    not played yet, in order; each later trick is led by its actual winner.
//  - fixWinnerTeam=true: simulateOpponentResponse keys the "current winner"
//    checks on the actual winning play, not on plays[0] (the leader).
// With both flags false this must reproduce the shipped decision exactly
// (sanity check for the copy); with flags true it is the corrected solver.
// ---------------------------------------------------------------------------
const SEATS: Seat[] = [0, 1, 2, 3];

function refMakeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let v = s;
    v = Math.imul(v ^ (v >>> 15), v | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}
function refShuffle<T>(items: T[], rngSeed?: number): T[] {
  const shuffled = [...items];
  const random = rngSeed !== undefined ? refMakeRng(rngSeed) : () => Math.random();
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
const byLow = (a: Card, b: Card) => a.rank - b.rank || a.suit.localeCompare(b.suit);
const byHigh = (a: Card, b: Card) => b.rank - a.rank || a.suit.localeCompare(b.suit);

interface SimHands { hands: Record<Seat, Card[]>; }

/**
 * نسخة مرجعية من extractVoidConstraints — تنفيذ مستقل لنفس قواعد التحقق
 * الموحدة (ترتيب لعب موثوق فقط؛ لمّة مكتملة = 4 لعبات؛ بلا مقعد مكرر؛ بلا
 * تعارض نوع قيادة؛ بلا ورقة مكررة على مستوى السجل كله؛ بيانات اللمّة
 * الجارية إلزامية عند وجود لعبات). تُحدَّث مع القواعد لا مع التنفيذ،
 * فيبقى اتفاقها مع النسخة المشحونة دليلًا على صحة التنفيذ لا على القواعد.
 */
export function refExtractVoids(state: MatchState, includeCurrentTrick = true): Record<Seat, Set<Suit>> {
  const voids: Record<Seat, Set<Suit>> = { 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() };
  // Pass 1 — whole-log duplicate scan (same spec as the shipped validator):
  // a key seen twice anywhere bars every trick containing it from inference.
  const keyCounts = new Map<string, number>();
  const trickKeySets: Array<Set<string>> = [];
  const collect = (plays: Array<{ playerId: Seat; card: Card }>): void => {
    const keys = new Set<string>();
    for (const p of plays) {
      const key = cardKey(p.card);
      keys.add(key);
      keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
    }
    trickKeySets.push(keys);
  };
  state.matchLog.tricks.forEach((entry) => collect(entry.plays));
  if (includeCurrentTrick) collect(state.trick.plays);
  const duplicatedKeys = new Set<string>();
  for (const [key, count] of keyCounts) if (count > 1) duplicatedKeys.add(key);

  const register = (plays: Array<{ playerId: Seat; card: Card }>, leaderId: Seat | null, declaredLeadSuit: Suit | null, expectedPlayCount: 4 | null, keys: Set<string>): void => {
    if (plays.length === 0) return;
    let valid = true;
    // Current-trick metadata is mandatory when plays exist (expectedPlayCount
    // null marks the current trick); completed tricks carry no independent
    // metadata, so null there stays fine.
    if (expectedPlayCount === null) {
      if (leaderId === null) valid = false;
      if (declaredLeadSuit === null) valid = false;
    }
    if (plays.length > 4) valid = false;
    else if (expectedPlayCount !== null && plays.length < expectedPlayCount) valid = false;
    const seats = new Set<Seat>();
    for (const p of plays) {
      if (seats.has(p.playerId)) { valid = false; break; }
      seats.add(p.playerId);
    }
    if (leaderId !== null && plays[0].playerId !== leaderId) valid = false;
    for (let i = 1; i < plays.length; i += 1) {
      if (plays[i].playerId !== ((plays[i - 1].playerId + 1) % 4) as Seat) { valid = false; break; }
    }
    const leadSuit = plays[0].card.suit;
    if (declaredLeadSuit !== null && declaredLeadSuit !== leadSuit) valid = false;
    for (const key of keys) if (duplicatedKeys.has(key)) valid = false;
    if (!valid) return;
    for (let i = 1; i < plays.length; i += 1) {
      if (plays[i].card.suit !== leadSuit) voids[plays[i].playerId].add(leadSuit);
    }
  };
  let trickIndex = 0;
  state.matchLog.tricks.forEach((entry) => {
    register(entry.plays, null, null, 4, trickKeySets[trickIndex]);
    trickIndex += 1;
  });
  if (includeCurrentTrick) register(state.trick.plays, state.trick.leaderId, state.trick.leadSuit, null, trickKeySets[trickIndex]);
  return voids;
}

/**
 * نسخة مرجعية من sampleHands بعد إصلاح الدفعة الشاملة وتحصين المرحلة 2:
 * أحجام أيدٍ دقيقة (بلا تقسيم نسبي)، وتحقق كامل من المدخلات قبل أي إرجاع
 * مبكر (تكرار، تعارض، أحجام، فراغات)، وجدوى دقيقة بشرط هول، وتوزيع موحد
 * بأخذ عينات بالرفض يحترم الفراغات. يجب أن تطابق النسخة المشحونة على كل
 * عينة وبذرة. فحص الجدوى هنا مكتوب بصيغة مستقلة (اتحاد الأنواع المسموحة
 * لكل مجموعة فرعية) عن النسخة المشحونة (تقاطع الفراغات) — نفس الشرط.
 */
function refSampleHands(
  state: MatchState, playerId: Seat, aiHand: Card[], unseen: Card[],
  voids: Record<Seat, Set<Suit>>, rngSeed = 0,
): { hands: SimHands | null; reason: string | null; attempts: number } {
  const others = SEATS.filter((s) => s !== playerId);
  const cardKey = (c: Card): string => `${c.suit}-${c.rank}`;
  if (!voids || typeof voids !== "object") return { hands: null, reason: "invalid-voids", attempts: 0 };
  for (const seat of SEATS) {
    if (!(voids[seat] instanceof Set)) return { hands: null, reason: "invalid-voids", attempts: 0 };
  }
  if (!Array.isArray(state.players)) return { hands: null, reason: "invalid-hand-count", attempts: 0 };
  const expectedSizes = new Map<Seat, number>();
  let othersTotal = 0;
  for (const seat of others) {
    const record = state.players[seat];
    if (!record) return { hands: null, reason: "invalid-hand-count", attempts: 0 };
    const hc = record.handCount;
    if (hc < 0) return { hands: null, reason: "negative-hand-count", attempts: 0 };
    if (!Number.isInteger(hc)) return { hands: null, reason: "invalid-hand-count", attempts: 0 };
    expectedSizes.set(seat, hc);
    othersTotal += hc;
  }
  const playerRecord = state.players[playerId];
  if (!playerRecord) return { hands: null, reason: "ai-hand-size-mismatch", attempts: 0 };
  if (playerRecord.handCount < 0) return { hands: null, reason: "negative-hand-count", attempts: 0 };
  if (!Number.isInteger(playerRecord.handCount)) return { hands: null, reason: "invalid-hand-count", attempts: 0 };
  if (!Array.isArray(aiHand)) return { hands: null, reason: "ai-hand-size-mismatch", attempts: 0 };
  if (aiHand.length !== playerRecord.handCount) return { hands: null, reason: "ai-hand-size-mismatch", attempts: 0 };
  if (!Array.isArray(playerRecord.hand) || playerRecord.hand.length !== playerRecord.handCount) {
    return { hands: null, reason: "ai-hand-size-mismatch", attempts: 0 };
  }
  const aiKeys = new Set<string>();
  for (const c of aiHand) {
    if (aiKeys.has(cardKey(c))) return { hands: null, reason: "duplicate-card", attempts: 0 };
    aiKeys.add(cardKey(c));
  }
  if (!Array.isArray(unseen)) return { hands: null, reason: "invalid-input", attempts: 0 };
  const unseenKeys = new Set<string>();
  for (const c of unseen) {
    if (unseenKeys.has(cardKey(c))) return { hands: null, reason: "duplicate-card", attempts: 0 };
    unseenKeys.add(cardKey(c));
  }
  const playedKeys = new Set<string>();
  const playedCards: Card[] = [];
  state.matchLog.tricks.forEach((e) => e.plays.forEach((p) => playedCards.push(p.card)));
  state.trick.plays.forEach((p) => playedCards.push(p.card));
  for (const c of playedCards) {
    if (playedKeys.has(cardKey(c))) return { hands: null, reason: "duplicate-card", attempts: 0 };
    playedKeys.add(cardKey(c));
  }
  for (const key of unseenKeys) {
    if (aiKeys.has(key) || playedKeys.has(key)) return { hands: null, reason: "visible-card-conflict", attempts: 0 };
  }
  for (const key of aiKeys) {
    if (playedKeys.has(key)) return { hands: null, reason: "visible-card-conflict", attempts: 0 };
  }
  for (const c of aiHand) {
    if (voids[playerId].has(c.suit)) return { hands: null, reason: "void-conflict", attempts: 0 };
  }
  if (unseen.length === 0) {
    if (othersTotal === 0) {
      const hands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
      hands[playerId] = aiHand;
      return { hands: { hands }, reason: null, attempts: 0 };
    }
    return { hands: null, reason: "unseen-empty", attempts: 0 };
  }
  if (unseen.length < othersTotal) return { hands: null, reason: "hand-count-mismatch", attempts: 0 };
  // جدوى هول بصيغة مستقلة: لكل مجموعة فرعية من المقاعد، الأنواع المسموحة
  // هي اتحاد (الأنواع كلها ناقص فراغات كل مقعد)؛ والطلب لا يتجاوز عدد
  // الأوراق غير المرئية من تلك الأنواع.
  const subsetCount = 1 << others.length;
  for (let mask = 1; mask < subsetCount; mask += 1) {
    let demand = 0;
    const allowedSuits = new Set<Suit>();
    for (let i = 0; i < others.length; i += 1) {
      if (mask & (1 << i)) {
        demand += expectedSizes.get(others[i]) ?? 0;
        for (const suit of SUITS) if (!voids[others[i]].has(suit)) allowedSuits.add(suit);
      }
    }
    if (demand === 0) continue;
    const allowed = unseen.filter((c) => allowedSuits.has(c.suit)).length;
    if (demand > allowed) return { hands: null, reason: "no-legal-deal", attempts: 0 };
  }
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const shuffled = refShuffle(unseen, (rngSeed + attempt * 7919) >>> 0);
    const picked = shuffled.slice(0, othersTotal);
    const hands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
    hands[playerId] = aiHand;
    let offset = 0;
    let ok = true;
    for (const seat of others) {
      const size = expectedSizes.get(seat) ?? 0;
      const seatCards = picked.slice(offset, offset + size);
      offset += size;
      for (const c of seatCards) {
        if (voids[seat].has(c.suit)) { ok = false; break; }
      }
      if (!ok) break;
      hands[seat] = [...seatCards].sort(byLow);
    }
    if (!ok) continue;
    for (const seat of others) {
      if (hands[seat].length !== (expectedSizes.get(seat) ?? 0)) {
        return { hands: null, reason: "hand-count-mismatch", attempts: attempt + 1 };
      }
    }
    return { hands: { hands }, reason: null, attempts: attempt + 1 };
  }
  return { hands: null, reason: "deal-attempts-exhausted", attempts: 1000 };
}

/** Exposes the reference sampleHands for agreement tests (same spec, independent code). */
export function sampleHandsReference(
  state: MatchState, playerId: Seat, aiHand: Card[], unseen: Card[],
  voids: Record<Seat, Set<Suit>>, rngSeed = 0,
): { hands: SimHands | null; reason: string | null; attempts: number } {
  return refSampleHands(state, playerId, aiHand, unseen, voids, rngSeed);
}

/**
 * نسخة مرجعية من sampleHands قبل إصلاح الدفعة الشاملة (HEAD): توزيع نسبي
 * بـ Math.round دون قيود فراغ ودون تحقق. تُستخدم فقط لمقارنة A/B في اختبار
 * scratch: هل غيّر التوزيع المحترم للفراغات جودة القرارات؟ في الحالات
 * المتسقة (unseen.length === مجموع handCount) تعطي أحجام أيدٍ دقيقة مثل
 * الجديدة؛ الفرق الوحيد حينها هو فلتر الفراغات.
 */
function refSampleHandsOld(
  state: MatchState, playerId: Seat, aiHand: Card[], unseen: Card[], rngSeed = 0,
): { hands: SimHands | null } {
  const hands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  hands[playerId] = aiHand;
  const others = SEATS.filter((seat) => seat !== playerId);
  let othersTotal = 0;
  others.forEach((seat) => { othersTotal += Math.max(0, state.players[seat].handCount); });
  if (unseen.length === 0) return { hands: null };
  const unseenCopy = refShuffle(unseen, rngSeed);
  let assigned = 0;
  if (othersTotal === 0) {
    others.forEach((seat, seatIndex) => {
      const count = seatIndex === others.length - 1 ? unseen.length - assigned : Math.floor(unseen.length / others.length);
      hands[seat] = unseenCopy.slice(assigned, assigned + count).sort(byLow);
      assigned += count;
    });
  } else {
    others.forEach((seat, seatIndex) => {
      const fractional = (unseen.length * Math.max(0, state.players[seat].handCount)) / othersTotal;
      const count = seatIndex === others.length - 1 ? unseen.length - assigned : Math.round(fractional);
      const clamped = Math.max(0, Math.min(count, unseen.length - assigned));
      hands[seat] = unseenCopy.slice(assigned, assigned + clamped).sort(byLow);
      assigned += clamped;
    });
  }
  return { hands: { hands } };
}

function refOpponentResponse(simHands: SimHands, seat: Seat, trick: Trick, trumpSuit: Suit, rngSeed: number, partnerTeam: Team | null, fixWinnerTeam: boolean): Card | null {
  const hand = simHands.hands[seat];
  const playable = legalCards(hand, trick);
  if (playable.length === 0) return null;
  const isAlly = partnerTeam !== null && teamOf(seat) === partnerTeam;
  let currentWinner: Card | null = null;
  let winnerSeat: Seat | null = null;
  if (trick.plays.length > 0) {
    let best = trick.plays[0];
    for (const p of trick.plays.slice(1)) {
      if (cardBeats(p.card, best.card, trick.plays[0].card.suit, trumpSuit)) best = p;
    }
    currentWinner = best.card;
    winnerSeat = best.playerId as Seat;
  }
  // fixWinnerTeam=false: يعيد سلوك ما قبل الإصلاح (الفريق المسيطر من plays[0]
  // + اختيار أول ورقتين بالمؤشر). fixWinnerTeam=true: يطابق الكود المشحون
  // بعد إصلاح المرحلة 3 (مالك الورقة الرابحة + اختيار موحد على كل المرشحين).
  const refSeat = fixWinnerTeam ? winnerSeat : (trick.plays[0]?.playerId as Seat | undefined);
  let candidates = [...playable].sort(byLow);
  if (isAlly) {
    if (currentWinner && refSeat != null && teamOf(refSeat) === partnerTeam) {
      candidates = candidates.filter((c) => c.rank <= 10);
    }
  } else if (currentWinner && refSeat != null && teamOf(refSeat) !== teamOf(seat)) {
    const stealing = candidates.filter((c) => cardBeats(c, currentWinner!, trick.plays[0].card.suit, trumpSuit));
    if (stealing.length > 0) candidates = [...stealing].sort(byLow);
  }
  if (candidates.length === 0) candidates = [...playable].sort(byLow);
  if (!fixWinnerTeam) {
    const jitter = rngSeed % Math.max(1, playable.length);
    return candidates[jitter % Math.min(2, candidates.length)] ?? candidates[0] ?? null;
  }
  return candidates[Math.floor(refMakeRng(rngSeed)() * candidates.length)] ?? null;
}

function refSimulateFromCard(
  simHands: SimHands, state: MatchState, playerId: Seat, firstCard: Card, rngBase: number,
  maxTricks: number | undefined, fixOrder: boolean, fixWinnerTeam: boolean,
): SimulationResult {
  const trumpSuit = state.bidding.trumpSuit!;
  const team = teamOf(playerId);
  const hands: Record<Seat, Card[]> = {
    0: simHands.hands[0].map((c) => ({ ...c })),
    1: simHands.hands[1].map((c) => ({ ...c })),
    2: simHands.hands[2].map((c) => ({ ...c })),
    3: simHands.hands[3].map((c) => ({ ...c })),
  };
  const trickPlays = [...state.trick.plays];
  const currentLeader = state.trick.leaderId;
  const currentLeadSuit: Suit | null = trickPlays.length > 0 ? trickPlays[0].card.suit : null;

  if (!fixOrder) {
    // ---- verbatim shipped logic (for copy-fidelity check) ----
    let winningPlay: { seat: Seat; card: Card } | null = null;
    let winningCardRef: Card | null = null;
    const playedIds = new Set<string>();
    trickPlays.forEach((play) => {
      playedIds.add(`${play.card.suit}-${play.card.rank}`);
      if (winningPlay === null) { winningPlay = { seat: play.playerId as Seat, card: play.card }; winningCardRef = play.card; }
      else if (currentLeadSuit && winningCardRef !== null && cardBeats(play.card, winningCardRef, currentLeadSuit, trumpSuit)) {
        winningPlay = { seat: play.playerId as Seat, card: play.card }; winningCardRef = play.card;
      }
    });
    trickPlays.forEach((play) => {
      const seat = play.playerId as Seat;
      hands[seat] = hands[seat].filter((hc) => hc.suit !== play.card.suit || hc.rank !== play.card.rank);
    });
    if (!playedIds.has(`${firstCard.suit}-${firstCard.rank}`)) {
      playedIds.add(`${firstCard.suit}-${firstCard.rank}`);
      hands[playerId] = hands[playerId].filter((hc) => hc.suit !== firstCard.suit || hc.rank !== firstCard.rank);
      if (winningPlay === null || (currentLeadSuit && winningCardRef !== null && cardBeats(firstCard, winningCardRef, currentLeadSuit, trumpSuit))) {
        winningPlay = { seat: playerId, card: firstCard }; winningCardRef = firstCard;
      }
    } else {
      const seenOnce = hands[playerId].find((hc) => hc.suit === firstCard.suit && hc.rank === firstCard.rank);
      if (seenOnce) hands[playerId] = hands[playerId].filter((hc) => hc.id !== seenOnce.id);
    }
    const fullRounds = Math.max(simHands.hands[playerId].length, Math.max(state.players[0].handCount, state.players[1].handCount, state.players[2].handCount, state.players[3].handCount));
    const remainingRounds = maxTricks !== undefined ? Math.min(fullRounds, maxTricks) : fullRounds;
    let tricksDiff = 0;
    let leader: Seat = winningPlay ? winningPlay.seat : currentLeader;
    let simTricks = 0;
    while (simTricks < remainingRounds && hands[0].length + hands[1].length + hands[2].length + hands[3].length > 0) {
      let leadSuit: Suit | null = null;
      let currentWinner: { seat: Seat; card: Card } | null = null;
      const plays: { seat: Seat; card: Card }[] = [];
      let firstPlayerIndex = 0;
      if (simTricks === 0 && winningPlay) {
        firstPlayerIndex = (winningPlay.seat - currentLeader + 4) % 4;
        leadSuit = currentLeadSuit;
      }
      for (let i = 0; i < 4; i += 1) {
        const seat = SEATS[(currentLeader + firstPlayerIndex + i) % 4] as Seat;
        const trick: Trick = { leaderId: currentLeader, leadSuit, plays: plays.map((p) => ({ playerId: p.seat, card: p.card })) };
        const playable = legalCards(hands[seat], trick).length > 0 ? legalCards(hands[seat], trick) : hands[seat].length > 0 ? [...hands[seat]].sort(byLow) : [];
        let card: Card | null | undefined;
        if (seat === playerId) {
          if (playable.length !== 0) {
            let chosen = [...playable].sort(byLow)[0];
            if (currentWinner !== null && leadSuit !== null) {
              const wins = playable.filter((cand) => cardBeats(cand, currentWinner!.card, leadSuit!, trumpSuit));
              if (wins.length > 0) chosen = [...wins].sort(byLow)[0];
            }
            card = chosen;
          }
        } else if (playable.length > 0) {
          card = refOpponentResponse({ hands }, seat, trick, trumpSuit, rngBase + simTricks * 7 + i, team, fixWinnerTeam);
        }
        if (!card) continue;
        if (leadSuit === null) leadSuit = card.suit;
        plays.push({ seat, card });
        if (currentWinner === null || (leadSuit && cardBeats(card, currentWinner.card, leadSuit, trumpSuit))) currentWinner = { seat, card };
        hands[seat] = hands[seat].filter((hc) => hc.id !== card.id);
      }
      const finalWinner = currentWinner ?? winningPlay;
      if (finalWinner && teamOf(finalWinner.seat) === team) tricksDiff += 1; else tricksDiff -= 1;
      leader = finalWinner?.seat ?? currentLeader;
      void leader;
      winningPlay = null;
      simTricks += 1;
    }
    // فرع تاريخي فقط: يعيد منطق ما قبل الإصلاح حرفيًا، لكن نتيجته الجزئية
    // تُوسم الآن بعدم الصلاحية إن توقفت قبل الأفق المخطط (هذا الفرع لم يعد
    // يطابق أي كود مشحون؛ checkReferenceFidelity الذي كان يستخدمه ميت).
    const complete = simTricks === remainingRounds;
    return {
      valid: complete,
      tricksDiff,
      completedTricks: simTricks,
      failureReason: complete ? null : "round-count-mismatch",
    };
  }

  // ---- corrected sequencing (mirrors the shipped Phase 2 logic) ----
  // Battery states always have the AI next to act, so the AI has not played
  // in the current trick yet. The current (partial) trick is completed only
  // by the seats that have not played, in seat order; every later trick is
  // led by its actual winner. The AI's candidate card is played exactly
  // once, at the AI's turn in the first simulated trick.
  if (trickPlays.some((pl) => pl.playerId === playerId)) {
    return { valid: false, tricksDiff: 0, completedTricks: 0, failureReason: "player-already-played" };
  }
  trickPlays.forEach((play) => {
    const seat = play.playerId as Seat;
    hands[seat] = hands[seat].filter((hc) => hc.suit !== play.card.suit || hc.rank !== play.card.rank);
  });
  if (!hands[playerId].some((hc) => hc.id === firstCard.id)) {
    return { valid: false, tricksDiff: 0, completedTricks: 0, failureReason: "first-card-illegal" };
  }
  let curPlays: { seat: Seat; card: Card }[] = trickPlays.map((pl) => ({ seat: pl.playerId as Seat, card: pl.card }));
  let curLeadSuit: Suit | null = currentLeadSuit;
  let curLeader: Seat = currentLeader;
  let firstCardSpent = false;
  const expectedTricks = hands[playerId].length;
  const remainingRounds = maxTricks !== undefined ? Math.min(expectedTricks, maxTricks) : expectedTricks;
  const genericAiPick = (seatHand: Card[], trick: Trick, plays: { seat: Seat; card: Card }[], lead: Suit | null): Card | undefined => {
    const playable = legalCards(seatHand, trick);
    if (playable.length === 0) return undefined;
    let chosen = [...playable].sort(byLow)[0];
    if (plays.length > 0 && lead !== null) {
      const curWinner = plays.reduce((best, pl) => (cardBeats(pl.card, best.card, lead, trumpSuit) ? pl : best));
      const wins = playable.filter((cand) => cardBeats(cand, curWinner.card, lead, trumpSuit));
      if (wins.length > 0) chosen = [...wins].sort(byLow)[0];
    }
    return chosen;
  };
  let tricksDiff = 0;
  let simTricks = 0;
  while (simTricks < remainingRounds) {
    const totalLeft = hands[0].length + hands[1].length + hands[2].length + hands[3].length;
    if (totalLeft === 0 && curPlays.length === 0) {
      return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "round-count-mismatch" };
    }
    while (curPlays.length < 4) {
      const nextSeat: Seat = curPlays.length === 0
        ? curLeader
        : ((curPlays[curPlays.length - 1].seat + 1) % 4) as Seat;
      const trick: Trick = { leaderId: curLeader, leadSuit: curLeadSuit, plays: curPlays.map((pl) => ({ playerId: pl.seat, card: pl.card })) };
      let card: Card | null | undefined;
      if (nextSeat === playerId) {
        if (simTricks === 0 && !firstCardSpent) {
          const legal = legalCards(hands[playerId], trick);
          if (!legal.some((c) => c.id === firstCard.id)) {
            return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "first-card-illegal" };
          }
          card = firstCard;
          firstCardSpent = true;
        } else {
          card = genericAiPick(hands[playerId], trick, curPlays, curLeadSuit);
          if (!card) {
            return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "no-legal-card" };
          }
        }
      } else {
        if (hands[nextSeat].length === 0) {
          return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "card-shortage" };
        }
        const playable = legalCards(hands[nextSeat], trick);
        if (playable.length === 0) {
          return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "card-shortage" };
        }
        card = refOpponentResponse({ hands }, nextSeat, trick, trumpSuit, rngBase + simTricks * 7 + curPlays.length, team, fixWinnerTeam);
      }
      if (!card) {
        return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "trick-incomplete" };
      }
      if (curLeadSuit === null) curLeadSuit = card.suit;
      curPlays.push({ seat: nextSeat, card });
      hands[nextSeat] = hands[nextSeat].filter((hc) => hc.id !== card.id);
    }
    if (curPlays.length < 4) {
      return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "trick-incomplete" };
    }
    const resolved = resolveTrick(
      { leaderId: curLeader, leadSuit: curLeadSuit, plays: curPlays.map((pl) => ({ playerId: pl.seat, card: pl.card })) },
      trumpSuit,
    );
    if (teamOf(resolved.winnerId) === team) tricksDiff += 1; else tricksDiff -= 1;
    curLeader = resolved.winnerId;
    curPlays = [];
    curLeadSuit = null;
    simTricks += 1;
  }
  return { valid: true, tricksDiff, completedTricks: simTricks, failureReason: null };
}

export interface RefEndgameOptions {
  fixOrder?: boolean; fixWinnerTeam?: boolean; useOldDealing?: boolean;
  /** استبعاد وزن واحد من التقييم (لاختبار الاستبعاد في المرحلة 4 فقط). */
  disableVoidPenalty?: boolean;
  disableContractSignal?: boolean;
  disableTrumpWaste?: boolean;
  /**
   * P2-1 experiment only (Phase 5, B-4): partner-signal variant applied
   * after the weighted-score sort. Default: none (current behavior — the
   * solver decides, the signal is never consulted). Mirrors the
   * `disableVoidPenalty` precedent: a test-harness toggle, production
   * defaults unchanged.
   */
  signalVariant?: "tiebreak" | "override";
  /** Variant C only: override margin M in tricks (raw expectedDiff units). */
  signalMarginM?: number;
  /** Return per-card detail (raw expectedDiff, SE, weighted score) for the experiment. */
  returnDetail?: boolean;
}

/** Per-card solver detail (experiment only). */
export interface RefEndgameCardDetail {
  card: Card;
  /** raw Monte-Carlo mean of tricksDiff over valid samples */
  expectedDiff: number;
  /** standard error of expectedDiff (sample SD, n−1 denominator, / √n); NaN when validSamples < 2 */
  se: number;
  validSamples: number;
  /** the solver's deciding score (expectedDiff·1.0 + contractSignal·0.175 − penalty − waste·0.5) */
  weightedScore: number;
}

export interface RefEndgameDetailedResult {
  card: Card;
  expectedTricksDiff: number;
  perCard: RefEndgameCardDetail[];
  signals: PartnerDiscardSignals;
  /** which variant (if any) changed the pick vs the solver's top card */
  variantApplied: "tiebreak" | "override" | "none";
  swapped: boolean;
}

export function solveEndgameReference(state: MatchState, playerId: Seat, options: RefEndgameOptions & { returnDetail: true }): RefEndgameDetailedResult | null;
export function solveEndgameReference(state: MatchState, playerId: Seat, options?: RefEndgameOptions): { card: Card; expectedTricksDiff: number } | null;
export function solveEndgameReference(
  state: MatchState, playerId: Seat, options: RefEndgameOptions = {},
): { card: Card; expectedTricksDiff: number } | RefEndgameDetailedResult | null {
  const { fixOrder = true, fixWinnerTeam = false, useOldDealing = false } = options;
  // Mirror the shipped gating/scoring exactly (copied from ai-endgame.ts).
  if (state.phase !== "playing" || !state.bidding.trumpSuit) return null;
  if (state.players[playerId].hand.length > 4) return null;
  // فحص الدور (المرحلة 4): الحلّ يعمل فقط عندما يكون اللاعب هو التالي.
  if (nextToAct(state) !== playerId) return null;
  const hand = state.players[playerId].hand;
  const playable = legalCards(hand, state.trick);
  if (playable.length <= 1) return null;
  const hasVisibleHistory =
    state.matchLog.tricks.length > 0 || state.trick.plays.length > 0 ||
    state.players.some((p, i) => i !== playerId && p.handCount < hand.length);
  if (!hasVisibleHistory) return null;
  const knownKeys = new Set(hand.map((c) => `${c.suit}-${c.rank}`));
  state.matchLog.tricks.forEach((e) => e.plays.forEach((p) => knownKeys.add(`${p.card.suit}-${p.card.rank}`)));
  state.trick.plays.forEach((p) => knownKeys.add(`${p.card.suit}-${p.card.rank}`));
  const unseen = createDeck().filter((c) => !knownKeys.has(`${c.suit}-${c.rank}`));
  const handSize = hand.length;
  const sampleCount = handSize <= 2 ? 28 : handSize <= 3 ? 20 : 16;
  const trumpSuit = state.bidding.trumpSuit!;
  const team = teamOf(playerId);
  const sceneKey = [state.round, state.trick.leaderId, state.bidding.highestBid ?? 0].join(",");
  const sceneHash = Array.from(sceneKey).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 2654435761);
  const penaltyVoids = refExtractVoids(state, false);
  const dealVoids = refExtractVoids(state, true);
  let minValidSamples = sampleCount;
  const scores = playable.map((card) => {
    let totalDiff = 0;
    let validSamples = 0;
    // Per-card sample values (experiment only): the raw tricksDiff of each
    // valid simulation, for the standard error of expectedDiff. Collecting
    // them does not change any total or pick on the default path.
    const samples: number[] = [];
    for (let sample = 0; sample < sampleCount; sample += 1) {
      const deal = useOldDealing
        ? refSampleHandsOld(state, playerId, hand, unseen, (sceneHash * 37 + sample * 137) >>> 0)
        : refSampleHands(state, playerId, hand, unseen, dealVoids, (sceneHash * 37 + sample * 137) >>> 0);
      if (deal.hands === null) continue;
      const sim = refSimulateFromCard(deal.hands, state, playerId, card, (sceneHash * 73 + sample * 211) >>> 0, undefined, fixOrder, fixWinnerTeam);
      if (!sim.valid) continue;
      validSamples += 1;
      totalDiff += sim.tricksDiff;
      samples.push(sim.tricksDiff);
    }
    minValidSamples = Math.min(minValidSamples, validSamples);
    if (validSamples === 0) return { card, expectedTricksDiff: -Infinity, expectedDiff: NaN, se: NaN, validSamples: 0 };
    // certaintyBoost = 0 (أُزيل في المرحلة 4؛ انظر التعليق في ai-endgame.ts).
    const certaintyBoost = 0;
    const exposedVoidPenalty = options.disableVoidPenalty ? 0 : (() => {
      if (card.suit === trumpSuit) return 0;
      // حارس القطع المستحيل (B-4، بنطاق اللمّة الجديدة): لمّة جديدة فقط
      // (الإنتاج لا ينادي الحلّ إلا على لمّة فارغة — ai.ts:587-605)، وكلا
      // الخصمين مؤكداً فراغهما من الطرنيب، فلا قطع ممكناً.
      if (state.trick.plays.length === 0) {
        const opponents = ([0, 1, 2, 3] as Seat[]).filter(
          (seatNumber) => seatNumber !== playerId && teamOf(seatNumber) !== teamOf(playerId),
        );
        if (opponents.every((seatNumber) => penaltyVoids[seatNumber].has(trumpSuit))) return 0;
      }
      let penalty = 0;
      ([0, 1, 2, 3] as Seat[]).forEach((seatNumber) => {
        if (seatNumber === playerId) return;
        if (teamOf(seatNumber) === teamOf(playerId)) return;
        if (penaltyVoids[seatNumber].has(card.suit)) penalty += 4;
      });
      return penalty;
    })();
    const expectedDiff = totalDiff / validSamples;
    const contractWeight = 0.5, trickWeight = 0.5, wasteWeight = 0.5;
    const bidderTeam = state.bidding.highestBidder === null ? null : teamOf(state.bidding.highestBidder);
    const contractSignal = options.disableContractSignal ? 0 : bidderTeam === null ? 0 : team === bidderTeam ? (expectedDiff >= 0 ? 1 : -1) : (expectedDiff < 0 ? 1 : -1);
    const trumpWaste = options.disableTrumpWaste ? 0 : card.suit === trumpSuit && card.rank <= 10 ? 0.12 : 0;
    const weightedScore = expectedDiff * (0.7 + trickWeight * 0.6) + contractSignal * contractWeight * 0.35 + certaintyBoost - exposedVoidPenalty - trumpWaste * wasteWeight;
    // Standard error of the raw mean (n−1 sample SD / √n); NaN when n < 2.
    let se = NaN;
    if (validSamples >= 2) {
      const mean = expectedDiff;
      const variance = samples.reduce((acc, x) => acc + (x - mean) * (x - mean), 0) / (validSamples - 1);
      se = Math.sqrt(variance / validSamples);
    }
    return { card, expectedTricksDiff: weightedScore, expectedDiff, se, validSamples };
  });
  scores.sort((l, r) => r.expectedTricksDiff - l.expectedTricksDiff || r.card.rank - l.card.rank);
  if (scores[0].expectedTricksDiff === -Infinity) return null;
  // نفس قاعدة الحد الأدنى للعينات المكتملة كما في الكود المشحون.
  if (minValidSamples < Math.max(4, Math.ceil(sampleCount / 2))) return null;
  // P2-1 experiment only (Phase 5): partner-signal variants, applied AFTER
  // the sort and AFTER every null gate. Default path (no signalVariant):
  // nothing below runs, pick unchanged. See the Phase 5 report §2.3 for the
  // pre-registered definitions.
  const signals = getPartnerDiscardSignals(state, playerId);
  let variantApplied: "tiebreak" | "override" | "none" = "none";
  let swapped = false;
  if (options.signalVariant === "tiebreak" && scores.length >= 2) {
    const top = scores[0];
    const second = scores[1];
    // Margin on the weighted score (the ranking that decides the pick);
    // ε from the raw expectedDiff SEs — the noise of the weighted margin
    // equals the noise of the raw margin (expectedDiff coefficient is 1.0,
    // other terms are deterministic per card). Unpaired, z = 2.
    const margin = top.expectedTricksDiff - second.expectedTricksDiff;
    const eps = 2 * Math.sqrt(top.se * top.se + second.se * second.se);
    const topEnc = signals.bySuit[top.card.suit] === "encourage";
    const secondEnc = signals.bySuit[second.card.suit] === "encourage";
    if (!topEnc && secondEnc && Number.isFinite(margin) && Number.isFinite(eps) && margin <= eps) {
      scores[0] = second;
      scores[1] = top;
      variantApplied = "tiebreak";
      swapped = true;
    }
  } else if (options.signalVariant === "override" && scores.length >= 2) {
    const top = scores[0];
    const M = options.signalMarginM ?? 1.0;
    if (signals.bySuit[top.card.suit] !== "encourage") {
      // Highest-weighted encouraged card (scores are sorted desc).
      const signalled = scores.find((e) => signals.bySuit[e.card.suit] === "encourage");
      if (signalled) {
        const rawMargin = top.expectedDiff - signalled.expectedDiff;
        if (rawMargin <= M) {
          const idx = scores.indexOf(signalled);
          scores.splice(idx, 1);
          scores.unshift(signalled);
          variantApplied = "override";
          swapped = true;
        }
      }
    }
  }
  const picked = scores[0];
  if (options.returnDetail) {
    return {
      card: picked.card,
      expectedTricksDiff: picked.expectedTricksDiff,
      perCard: scores.map((e) => ({ card: e.card, expectedDiff: e.expectedDiff, se: e.se, validSamples: e.validSamples, weightedScore: e.expectedTricksDiff })),
      signals,
      variantApplied,
      swapped,
    };
  }
  return { card: picked.card, expectedTricksDiff: picked.expectedTricksDiff };
}

/**
 * تاريخي فقط، وغير مستخدم: المرجع مع كلا الإصلاحين OFF كان يطابق الكود
 * المشحون قبل الدفعة الأولى؛ بعد إصلاحات الدفعة الشاملة لم يعد يطابقه.
 * يُبقى كسجل لسلوك ما قبل الإصلاح، لا كفحص صلاحية.
 */
export function checkReferenceFidelity(state: MatchState, playerId: Seat): boolean {
  const shipped = solveEndgame(state, playerId, "خبير", { allowPureEndgame: true });
  const ref = solveEndgameReference(state, playerId, { fixOrder: false, fixWinnerTeam: false });
  if (shipped === null || ref === null) return shipped === ref;
  return shipped.card.id === ref.card.id;
}

/** --- B-3 probability-fix helpers: random-deal simulation + full-deal states --- */

/** A simulated full deal: 4 hands of 13 + the log of legally played tricks. */
export interface SimulatedDeal {
  hands: Record<Seat, Card[]>;
  logTricks: { plays: { playerId: Seat; card: Card }[] }[];
  trump: Suit;
  bidder: Seat;
}

/**
 * Simulate a random full deal and `tricksPlayed` tricks of legal play
 * (follow suit when possible, otherwise discard at random). The log tricks
 * are in consecutive seat order, so `validatePlayLog` infers exactly the
 * voids the simulated play produced. Deterministic for a fixed seed.
 */
export function simulateRandomDeal(seed: number, tricksPlayed: number): SimulatedDeal {
  const rng = mulberry32(seed);
  const deck = createDeck();
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const hands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
  deck.forEach((c, i) => { hands[(i % 4) as Seat].push(c); });
  const trump = SUITS[Math.floor(rng() * 4)];
  const bidder = Math.floor(rng() * 4) as Seat;
  const logTricks: SimulatedDeal["logTricks"] = [];
  let leader = Math.floor(rng() * 4) as Seat;
  const pickFromHand = (seat: Seat, suit: Suit | null): Card => {
    const hand = hands[seat];
    const matching = hand.map((c, i) => (suit === null || c.suit === suit ? i : -1)).filter((i) => i >= 0);
    const pool = matching.length > 0 ? matching : hand.map((_, i) => i);
    return hand.splice(pool[Math.floor(rng() * pool.length)], 1)[0];
  };
  for (let t = 0; t < tricksPlayed; t += 1) {
    const leadCard = pickFromHand(leader, null);
    const plays: { playerId: Seat; card: Card }[] = [{ playerId: leader, card: leadCard }];
    for (let k = 1; k < 4; k += 1) {
      const seat = ((leader + k) % 4) as Seat;
      plays.push({ playerId: seat, card: pickFromHand(seat, leadCard.suit) });
    }
    logTricks.push({ plays });
    const resolved = resolveTrick(
      { leaderId: leader, leadSuit: leadCard.suit, plays } as Trick,
      trump,
    );
    leader = resolved.winnerId;
  }
  return { hands, logTricks, trump, bidder };
}

/**
 * Build a MatchState from explicit hands + log tricks, validating that
 * hands + log partition the full 52-card deck exactly once (a consistent
 * game state). Throws otherwise.
 */
export function fullDealState(opts: {
  hands: Record<Seat, Card[]>;
  logTricks: { plays: { playerId: Seat; card: Card }[] }[];
  trump: Suit;
  bidder: Seat;
  bid?: number;
  leader: Seat;
  tricksWon?: Record<Team, number>;
}): MatchState {
  const all = [
    ...([0, 1, 2, 3] as Seat[]).flatMap((s) => opts.hands[s]),
    ...opts.logTricks.flatMap((t) => t.plays.map((p) => p.card)),
  ];
  if (all.length !== 52 || new Set(all.map((c) => c.id)).size !== 52) {
    throw new Error(`fullDealState: hands+log must partition the full deck (got ${all.length} cards, ${new Set(all.map((c) => c.id)).size} unique)`);
  }
  return makeState({
    hands: opts.hands,
    trump: opts.trump,
    bidder: opts.bidder,
    bid: opts.bid ?? 9,
    leader: opts.leader,
    logTricks: opts.logTricks,
    tricksWon: opts.tricksWon ?? { 0: 0, 1: 0 },
  });
}

/** A MatchState from a simulated random deal (see simulateRandomDeal). */
export function randomDealState(seed: number, tricksPlayed: number, aiSeat: Seat): MatchState {
  const deal = simulateRandomDeal(seed, tricksPlayed);
  return fullDealState({
    hands: deal.hands,
    logTricks: deal.logTricks,
    trump: deal.trump,
    bidder: deal.bidder,
    leader: aiSeat,
  });
}
