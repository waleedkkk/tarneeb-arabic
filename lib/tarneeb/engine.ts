import type {
  BiddingState,
  Card,
  GameSettings,
  MatchState,
  NetworkPlayerConfig,
  Player,
  Rank,
  ResolvedTrick,
  Seat,
  Suit,
  TarneebRuleset,
  Team,
  Trick,
} from "./types";
import { SUITS } from "./types";
import { cardLabel, rankLabel, suitName, suitSymbol } from "./card-labels";
export { cardLabel, rankLabel, suitName, suitSymbol };
import { DEFAULT_OPPONENT_PERSONAS, getAiPersona } from "./personas";
import {
  DEFAULT_MUSIC_AUTO_DUCK,
  DEFAULT_MUSIC_ENABLED,
  DEFAULT_MUSIC_PLACEMENT,
  DEFAULT_MUSIC_TRACK,
  DEFAULT_MUSIC_VOLUME,
} from "./music";
import {
  CLASSIC_MAJLIS_RULES,
  MAX_CONSECUTIVE_MISDEALS,
  computeRoundScore,
  resolveMajlisRules,
  type MajlisRulesConfig,
} from "./rulesets";

const RANKS: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const SEATS: Seat[] = [0, 1, 2, 3];
const SUIT_ORDER: Record<Suit, number> = { spades: 0, hearts: 1, clubs: 2, diamonds: 3 };
const HIGH_CARD_WEIGHTS: Partial<Record<Rank, number>> = { 10: 1, 11: 2, 12: 3, 13: 4, 14: 5 };

/** يتحقق من أن الحالة القابلة للعب تملك المقاعد الأربعة وأيديها قبل عرض الطاولة. */
export function hasCompletePlayerSeats(state: Pick<MatchState, "players">): boolean {
  return SEATS.every((seat) => {
    const player = state.players?.[seat];
    return player?.id === seat && Array.isArray(player.hand);
  });
}

export const DEFAULT_SETTINGS: GameSettings = {
  targetScore: 31,
  majlisRules: CLASSIC_MAJLIS_RULES,
  aiLevel: "متوازن",
  aiStyle: "متوازن",
  opponentSelectionMode: "random",
  opponentPersonas: DEFAULT_OPPONENT_PERSONAS,
  appTheme: "emerald",
  appThemeCustomized: false,
  themePack: "classic",
  themePackCustomized: false,
  cardFaceColor: "ivory",
  cardFaceStyle: "auto",
  fourColorDeck: false,
  cardBackOverride: null,
  avatarFrame: null,
  cardPipSize: "medium",
  cardEmblemSize: "medium",
  soundProfile: "متوازنة",
  animationSpeed: "متوازنة",
  reduceMotion: false,
  hapticsEnabled: true,
  contractHapticsEnabled: true,
  contractHapticsStrength: "متوازنة",
  soundEnabled: true,
  ambientAudioEnabled: false,
  musicEnabled: DEFAULT_MUSIC_ENABLED,
  musicVolume: DEFAULT_MUSIC_VOLUME,
  musicTrack: DEFAULT_MUSIC_TRACK,
  musicPlacement: DEFAULT_MUSIC_PLACEMENT,
  musicAutoDuck: DEFAULT_MUSIC_AUTO_DUCK,
  chatMuted: false,
  chatDensity: "متوازن",
  dynamicBubblePlacement: false,
  showStrengthIndicator: false,
  showOpponentProfileCards: true,
  showTranscriptButton: false,
  showTrickAdvanceNotice: false,
  quickForcedPlay: true,
  cardFanCurve: "balanced",
  fontTheme: "plex-cairo",
  tableTextSize: "normal",
  opponentCardDensity: "balanced",
  turnTimerSeconds: 0,
  activePartnerId: null,
};

export function teamOf(seat: Seat): Team {
  return seat % 2 === 0 ? 0 : 1;
}

export function nextSeat(seat: Seat): Seat {
  return ((seat + 1) % 4) as Seat;
}

export function sortHand(hand: Card[]): Card[] {
  return [...hand].sort((a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || b.rank - a.rank);
}

export function suitStrength(hand: Card[], suit: Suit) {
  const cards = hand.filter((card) => card.suit === suit);
  const highCards = cards.filter((card) => card.rank >= 10);
  const highCardScore = highCards.reduce((total, card) => total + (HIGH_CARD_WEIGHTS[card.rank] ?? 0), 0);
  const lengthBonus = cards.length >= 7 ? 4 : cards.length >= 5 ? 2 : 0;
  const score = cards.length * 2 + highCardScore + lengthBonus;
  const bars = cards.length === 0 ? 0 : Math.min(5, Math.max(1, Math.ceil(score / 5)));
  const label = score >= 18 ? "قوي" : score >= 10 ? "متوسط" : "محدود";
  return { suit, count: cards.length, highCount: highCards.length, score, bars, label };
}

/**
 * قوة الأنواع الأربع ليد ثابتة المرجع: نتيجة مخزنة بمفتاح مرجع المصفوفة
 * نفسه، لأن أوراق اللاعب لا تتغير أثناء المزايدة — فيُعاد استخدام نفس
 * الكائن عبر كل re-render بدل إعادة الحساب والترتيب.
 */
const handStrengthsCache = new WeakMap<Card[], ReturnType<typeof suitStrength>[]>();

export function getHandStrengths(hand: Card[]): ReturnType<typeof suitStrength>[] {
  const cached = handStrengthsCache.get(hand);
  if (cached) return cached;
  const strengths = SUITS.map((suit) => suitStrength(hand, suit));
  handStrengthsCache.set(hand, strengths);
  return strengths;
}

export function createDeck(): Card[] {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ id: `${suit}-${rank}`, suit, rank })));
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(rng() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  return shuffled;
}

function dealPlayers(
  personas = DEFAULT_OPPONENT_PERSONAS,
  rng: () => number = Math.random,
  playerNames?: Partial<Record<Seat, string>>,
): Player[] {
  const deck = shuffle(createDeck(), rng);
  return SEATS.map((seat) => ({
    id: seat,
    name: seat === 0 ? "أنت" : playerNames?.[seat] ?? getAiPersona(personas[seat as 1 | 2 | 3]).name,
    seat,
    team: teamOf(seat),
    hand: sortHand(deck.slice(seat * 13, seat * 13 + 13)),
    handCount: 13,
    isHuman: seat === 0,
    personaId: seat === 0 ? undefined : personas[seat as 1 | 2 | 3],
  }));
}

function emptyBidding(openingSeat: Seat = 0): BiddingState {
  return {
    currentPlayer: openingSeat,
    highestBid: null,
    highestBidder: null,
    activeSeats: { 0: true, 1: true, 2: true, 3: true },
    bids: [],
    trumpSuit: null,
  };
}

function emptyTrick(leaderId: Seat): Trick {
  return { leaderId, leadSuit: null, plays: [] };
}

export function createHomeState(options?: {
  targetScore?: 31 | 41 | 61;
  ruleset?: TarneebRuleset;
  matchId?: string;
  majlisRules?: MajlisRulesConfig;
}): MatchState {
  const targetScore = options?.targetScore ?? 31;
  const ruleset = options?.ruleset ?? (`tarneeb${targetScore}` as TarneebRuleset);
  return {
    matchId: options?.matchId ?? "match-home",
    matchMode: "solo",
    phase: "home",
    status: "waiting",
    round: 0,
    players: [],
    bidding: emptyBidding(0),
    trick: emptyTrick(0),
    lastTrick: null,
    tricksWon: { 0: 0, 1: 0 },
    scores: { 0: 0, 1: 0 },
    targetScore,
    ruleset,
    ...(options?.majlisRules ? { majlisRules: options.majlisRules } : {}),
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 0,
    roundSummary: null,
    matchLog: { bids: [], tricks: [] },
  };
}

export function createRound(
  previous: MatchState,
  resetScores = false,
  personas = DEFAULT_OPPONENT_PERSONAS,
  options?: {
    targetScore?: 31 | 41 | 61;
    ruleset?: TarneebRuleset;
    matchId?: string;
    roomId?: string;
    rng?: () => number;
    turnStartedAt?: number;
    playerNames?: Partial<Record<Seat, string>>;
    majlisRules?: MajlisRulesConfig;
  },
): MatchState {
  const targetScore = options?.targetScore ?? previous.targetScore ?? 31;
  const ruleset = options?.ruleset ?? previous.ruleset ?? (`tarneeb${targetScore}` as TarneebRuleset);
  const majlisRules = options?.majlisRules ?? previous.majlisRules;
  const openingSeat: Seat = resetScores ? 0 : ((previous.round % 4) as Seat);
  return {
    matchId: options?.matchId ?? previous.matchId ?? `match-${Date.now()}`,
    roomId: options?.roomId ?? previous.roomId,
    matchMode: previous.matchMode ?? "solo",
    phase: "bidding",
    status: "active",
    round: previous.round + 1,
    players: dealPlayers(personas, options?.rng, options?.playerNames),
    bidding: emptyBidding(openingSeat),
    trick: emptyTrick(openingSeat),
    lastTrick: null,
    tricksWon: { 0: 0, 1: 0 },
    scores: resetScores ? { 0: 0, 1: 0 } : previous.scores,
    targetScore,
    ruleset,
    ...(majlisRules ? { majlisRules } : {}),
    turnStartedAt: options?.turnStartedAt ?? Date.now(),
    turnDeadline: null,
    sequence: (previous.sequence ?? 0) + 1,
    roundSummary: null,
    matchLog: { bids: [], tricks: [] },
  };
}

/** ينشئ جولة شبكة محلية مع الإبقاء على توزيع وحسم القواعد داخل المحرك نفسه. */
export function createNetworkRound(
  previous: MatchState,
  playerConfig: Record<Seat, NetworkPlayerConfig>,
  resetScores = false,
  options?: {
    targetScore?: 31 | 41 | 61;
    ruleset?: TarneebRuleset;
    matchId?: string;
    roomId?: string;
    majlisRules?: MajlisRulesConfig;
  },
): MatchState {
  const round = createRound(previous, resetScores, DEFAULT_OPPONENT_PERSONAS, options);
  return {
    ...round,
    matchMode: "localRoom",
    roomId: options?.roomId ?? previous.roomId,
    players: round.players.map((player) => ({
      ...player,
      name: playerConfig[player.id].name,
      isHuman: playerConfig[player.id].isHuman,
      personaId: playerConfig[player.id].personaId,
    })),
  };
}

function activeCount(bidding: BiddingState): number {
  return SEATS.filter((seat) => bidding.activeSeats[seat]).length;
}

function nextActiveSeat(bidding: BiddingState, fromSeat: Seat): Seat {
  let candidate = nextSeat(fromSeat);
  while (!bidding.activeSeats[candidate]) candidate = nextSeat(candidate);
  return candidate;
}

export function legalCards(hand: Card[], trick: Trick): Card[] {
  if (!trick.leadSuit) return hand;
  const followingSuit = hand.filter((card) => card.suit === trick.leadSuit);
  return followingSuit.length > 0 ? followingSuit : hand;
}

export function cardBeats(candidate: Card, current: Card, leadSuit: Suit, trumpSuit: Suit | null): boolean {
  if (candidate.suit === current.suit) return candidate.rank > current.rank;
  if (trumpSuit !== null) {
    if (candidate.suit === trumpSuit && current.suit !== trumpSuit) return true;
    if (current.suit === trumpSuit) return false;
  }
  return candidate.suit === leadSuit && current.suit !== leadSuit;
}

export function isWinningTrumpCutPlay(
  plays: ReadonlyArray<{ card: Card }>,
  playIndex: number,
  trumpSuit: Suit | null,
): boolean {
  if (!trumpSuit || playIndex <= 0 || playIndex >= plays.length) return false;
  const leadSuit = plays[0]?.card.suit ?? null;
  if (!leadSuit || leadSuit === trumpSuit) return false;
  const candidate = plays[playIndex].card;
  if (candidate.suit !== trumpSuit) return false;
  let currentWinner = plays[0].card;
  for (let i = 1; i < playIndex; i += 1) {
    const played = plays[i].card;
    if (cardBeats(played, currentWinner, leadSuit, trumpSuit)) {
      currentWinner = played;
    }
  }
  return cardBeats(candidate, currentWinner, leadSuit, trumpSuit);
}

export function resolveTrick(trick: Trick, trumpSuit: Suit | null): ResolvedTrick {
  const leadSuit = trick.leadSuit;
  if (!leadSuit || trick.plays.length !== 4) throw new Error("لا يمكن حسم لمّة غير مكتملة");
  let winningPlay = trick.plays[0];
  trick.plays.slice(1).forEach((play) => {
    if (cardBeats(play.card, winningPlay.card, leadSuit, trumpSuit)) winningPlay = play;
  });
  return { ...trick, winnerId: winningPlay.playerId };
}

export function submitBid(
  state: MatchState,
  playerId: Seat,
  proposedBid: number | null,
  rng: () => number = Math.random,
): MatchState {
  if (state.phase !== "bidding" || state.bidding.currentPlayer !== playerId || !state.bidding.activeSeats[playerId]) return state;

  const isLastActive = activeCount(state.bidding) === 1;
  const minBid = (state.bidding.highestBid ?? 6) + 1;
  if (proposedBid === null && isLastActive && state.bidding.highestBidder === null) {
    const rules = resolveMajlisRules(state);
    const currentMisdeals = state.bidding.misdealCount ?? 0;
    if (rules.misdealOnAllPass && currentMisdeals < MAX_CONSECUTIVE_MISDEALS) {
      const deck = shuffle(createDeck(), rng);
      const nextOpening = nextSeat(state.bidding.bids[0]?.playerId ?? state.trick.leaderId);
      const redealtPlayers = state.players.map((player, idx) => ({
        ...player,
        hand: sortHand(deck.slice(idx * 13, idx * 13 + 13)),
        handCount: 13,
      }));
      return {
        ...state,
        phase: "bidding",
        players: redealtPlayers,
        bidding: {
          ...emptyBidding(nextOpening),
          misdealCount: currentMisdeals + 1,
        },
        trick: emptyTrick(nextOpening),
        lastTrick: null,
        tricksWon: { 0: 0, 1: 0 },
        matchLog: { bids: [], tricks: [] },
        sequence: (state.sequence ?? 0) + 1,
        turnStartedAt: Date.now(),
      };
    }
  }
  const bid = proposedBid === null && isLastActive && state.bidding.highestBidder === null ? 7 : proposedBid;
  if (bid !== null && (bid < minBid || bid > 13)) return state;

  const bidding: BiddingState = {
    ...state.bidding,
    activeSeats: { ...state.bidding.activeSeats },
    bids: [...state.bidding.bids, { playerId, bid }],
  };
  const playerName = state.players.find((player) => player.id === playerId)?.name ?? `اللاعب ${playerId + 1}`;
  const matchLog = {
    ...state.matchLog,
    bids: [...state.matchLog.bids, { playerId, playerName, bid }],
  };

  if (bid === null) {
    bidding.activeSeats[playerId] = false;
  } else {
    bidding.highestBid = bid;
    bidding.highestBidder = playerId;
  }

  if (bidding.highestBidder !== null && activeCount(bidding) === 1) {
    return { ...state, phase: "trump", bidding, matchLog, sequence: (state.sequence ?? 0) + 1, turnStartedAt: Date.now() };
  }

  bidding.currentPlayer = nextActiveSeat(bidding, playerId);
  return { ...state, bidding, matchLog, sequence: (state.sequence ?? 0) + 1, turnStartedAt: Date.now() };
}

export function selectTrump(state: MatchState, playerId: Seat, trumpSuit: Suit | null): MatchState {
  if (state.phase !== "trump" || state.bidding.highestBidder !== playerId) return state;
  if (trumpSuit === null && !resolveMajlisRules(state).allowSun) return state;
  const bidding: BiddingState = trumpSuit === null
    ? { ...state.bidding, trumpSuit: null, isSun: true }
    : { ...state.bidding, trumpSuit };
  return {
    ...state,
    phase: "playing",
    bidding,
    trick: emptyTrick(playerId),
    lastTrick: null,
    sequence: (state.sequence ?? 0) + 1,
    turnStartedAt: Date.now(),
  };
}

function scoreRound(state: MatchState, nextTricks: Record<Team, number>): MatchState {
  const bidder = state.bidding.highestBidder;
  const bid = state.bidding.highestBid;
  if (bidder === null || bid === null) return state;
  const bidderTeam = teamOf(bidder);
  const { madeContract, scoreChange, kaboot, kabootBonus } = computeRoundScore({
    bid,
    bidderTeam,
    nextTricks,
    rules: resolveMajlisRules(state),
  });
  const newScores = {
    0: state.scores[0] + scoreChange[0],
    1: state.scores[1] + scoreChange[1],
  };
  const target = state.targetScore ?? 31;
  const matchCompleted = newScores[0] >= target || newScores[1] >= target;

  return {
    ...state,
    phase: "roundResult",
    status: matchCompleted ? "completed" : "roundResult",
    tricksWon: nextTricks,
    scores: newScores,
    sequence: (state.sequence ?? 0) + 1,
    roundSummary: {
      bid,
      bidderTeam,
      madeContract,
      roundTricks: nextTricks,
      scoreChange,
      ...(kaboot ? { kaboot: true, kabootBonus } : {}),
      ...(state.bidding.isSun ? { isSun: true } : {}),
    },
  };
}

export function playCard(state: MatchState, playerId: Seat, cardId: string): MatchState {
  if (state.phase !== "playing" || state.trick.plays.length >= 4) return state;
  if (state.trick.plays.length > 0 && state.trick.plays.some((play) => play.playerId === playerId)) return state;
  const expectedPlayer = state.trick.plays.length === 0 ? state.trick.leaderId : nextSeat(state.trick.plays.at(-1)!.playerId);
  if (expectedPlayer !== playerId) return state;
  const player = state.players[playerId];
  const card = player.hand.find((item) => item.id === cardId);
  if (!card || !legalCards(player.hand, state.trick).some((item) => item.id === card.id)) return state;

  const players = state.players.map((item) =>
    item.id === playerId
      ? { ...item, hand: item.hand.filter((handCard) => handCard.id !== card.id), handCount: Math.max(0, item.handCount - 1) }
      : item,
  );
  const trick: Trick = {
    ...state.trick,
    leadSuit: state.trick.leadSuit ?? card.suit,
    plays: [...state.trick.plays, { playerId, card }],
  };

  if (trick.plays.length < 4) {
    return { ...state, players, trick, sequence: (state.sequence ?? 0) + 1, turnStartedAt: Date.now() };
  }

  const resolved = resolveTrick(trick, state.bidding.trumpSuit);
  const winnerTeam = teamOf(resolved.winnerId);
  const nextTricks: Record<Team, number> = { ...state.tricksWon, [winnerTeam]: state.tricksWon[winnerTeam] + 1 };
  const completed = state.tricksWon[0] + state.tricksWon[1] + 1;
  const winnerName = players.find((player) => player.id === resolved.winnerId)?.name ?? `اللاعب ${resolved.winnerId + 1}`;
  const trickEntry = {
    trickNumber: completed,
    winnerId: resolved.winnerId,
    winnerName,
    plays: resolved.plays.map((play) => ({
      ...play,
      playerName: players.find((player) => player.id === play.playerId)?.name ?? `اللاعب ${play.playerId + 1}`,
    })),
  };
  const withResult: MatchState = {
    ...state,
    players,
    phase: "trickResult",
    trick,
    lastTrick: resolved,
    tricksWon: nextTricks,
    sequence: (state.sequence ?? 0) + 1,
    matchLog: { ...state.matchLog, tricks: [...state.matchLog.tricks, trickEntry] },
  };
  // حتى اللطشة الأخيرة (13) تمر بطور trickResult ليرى اللاعب كرت الحسم
  // وتوهجه — إكمال الجولة يتم في advanceTrick عند التقدم.
  return withResult;
}

export function advanceTrick(state: MatchState): MatchState {
  if (state.phase !== "trickResult" || !state.lastTrick) return state;
  // اكتمال اللطوش الـ13: التقدم من هنا يُحسم الجولة (scoreRound) بدل لمّة جديدة.
  if (state.tricksWon[0] + state.tricksWon[1] >= 13) {
    return scoreRound(state, state.tricksWon);
  }
  return {
    ...state,
    phase: "playing",
    trick: emptyTrick(state.lastTrick.winnerId),
    lastTrick: null,
    sequence: (state.sequence ?? 0) + 1,
    turnStartedAt: Date.now(),
  };
}

/**
 * يتحقق بشكل عادل (بالاعتماد على الأوراق الظاهرة في السجل ويد اللاعب فقط)
 * مما إذا كان صاحب قيادة اللطشة يضمن الفوز بجميع اللطوش المتبقية (لطشتان فأكثر)
 * في أسوأ توزيع ممكن بين الخصوم.
 */
export function canClaimRemainingTricks(state: MatchState, seat: Seat): boolean {
  if (state.phase !== "playing") return false;
  if (state.trick.plays.length !== 0) return false;
  if (state.trick.leaderId !== seat) return false;
  const trump = state.bidding.trumpSuit;
  const isSun = state.bidding.isSun === true;
  if (!trump && !isSun) return false;
  const player = state.players[seat];
  if (!player || !Array.isArray(player.hand)) return false;
  const hand = player.hand;
  const remaining = hand.length;
  if (remaining < 2) return false;
  if (state.tricksWon[0] + state.tricksWon[1] + remaining !== 13) return false;

  const seen = new Set<string>();
  for (const trick of state.matchLog.tricks) {
    for (const play of trick.plays) {
      seen.add(`${play.card.suit}:${play.card.rank}`);
    }
  }
  for (const card of hand) {
    seen.add(`${card.suit}:${card.rank}`);
  }

  const maxUnseenBySuit: Record<Suit, number> = {
    spades: 0,
    hearts: 0,
    diamonds: 0,
    clubs: 0,
  };
  let unseenTrumpCount = 0;
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      if (!seen.has(`${suit}:${rank}`)) {
        if (trump && suit === trump) unseenTrumpCount += 1;
        if (rank > maxUnseenBySuit[suit]) maxUnseenBySuit[suit] = rank;
      }
    }
  }

  if (isSun || !trump) {
    return hand.every((card) => card.rank > maxUnseenBySuit[card.suit]);
  }

  const myTrumps = hand.filter((card) => card.suit === trump);
  const myNonTrumps = hand.filter((card) => card.suit !== trump);
  const maxUnseenTrump = maxUnseenBySuit[trump];

  // يد كاملة من الطرنيب: أصغر ورقة لدينا يجب أن تتجاوز أعلى طرنيب غير مرئي.
  if (myNonTrumps.length === 0) {
    if (unseenTrumpCount === 0) return true;
    const lowestMyTrump = myTrumps.reduce((min, card) => (card.rank < min ? card.rank : min), 15);
    return lowestMyTrump > maxUnseenTrump;
  }

  // يد مختلطة: نحتاج طرنيبات قاطعة تكفي لسحب كل طرنيب غير مرئي،
  // ثم يجب أن تكون كل ورقة غير طرنيب أعلى من أعلى ورقة غير مرئية في نوعها.
  const topTrumps = myTrumps.filter((card) => unseenTrumpCount === 0 || card.rank > maxUnseenTrump);
  if (topTrumps.length < unseenTrumpCount) return false;

  return myNonTrumps.every((card) => card.rank > maxUnseenBySuit[card.suit]);
}

/**
 * ينهي الجولة مباشرةً بإسناد جميع اللطوش المتبقية لفريق صاحب اللمّ المضمون
 * وحساب النقاط عبر scoreRound دون كسر السجل.
 */
export function claimRemainingTricks(state: MatchState, seat: Seat): MatchState {
  if (!canClaimRemainingTricks(state, seat)) return state;
  const remaining = state.players[seat].hand.length;
  const claimerTeam = teamOf(seat);
  const nextTricks: Record<Team, number> = {
    ...state.tricksWon,
    [claimerTeam]: state.tricksWon[claimerTeam] + remaining,
  };
  const clearedState: MatchState = {
    ...state,
    players: state.players.map((player) => ({
      ...player,
      hand: [],
      handCount: 0,
    })),
    trick: emptyTrick(seat),
    lastTrick: null,
  };
  return scoreRound(clearedState, nextTricks);
}

