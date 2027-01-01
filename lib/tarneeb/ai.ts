import { cardBeats, legalCards, teamOf } from "./engine";
import { analyzePartnerSignals } from "./partner-signals";
import { buildAiVisibleKnowledge, countShownVoids, getAiContractPosture, getPartnerDiscardSignals, isBossCard, isKnownSuitControl } from "./ai-knowledge";
import { estimateAiDistribution, estimateOpponentTrumpRisk, estimatePartnerSuitSupport, inferBiddingConstraints } from "./ai-probability";
import { solveEndgame, solveMidgameRollout } from "./ai-endgame";
import { chooseAiPlan, scoreLeadPlan, scorePartnerCardInterest } from "./ai-planning";
import { recordAiBidDecision, recordAiCardDecision, recordAiTrumpDecision } from "./ai-analysis";
import { getAiPersona, type AiPersona } from "./personas";
import type { AiLevel, AiPersonaId, AiStyle, AnimationSpeed, Card, MatchState, Seat, Suit, Team } from "./types";
import { SUITS } from "./types";
import { measureAiDecision, resolveAiRng, type AiDecisionOptions, type AiRandom } from "./ai-runtime";
import { getAdaptiveAdjustments, type AdaptiveProfile } from "./adaptive-profile";
import { resolveAdaptiveProfile } from "./adaptation-policy";
import type { PlayerLearningSummary } from "./player-learning";

const HIGH_CARD_POINTS: Partial<Record<Card["rank"], number>> = { 10: 0.5, 11: 0.9, 12: 1.25, 13: 2, 14: 3.25 };

/**
 * يعدّل عدوانية المزايدة وفق نتيجة المباراة الحالية وهدفها (معلومات عامة فقط).
 */
export function computeScoreAwareBidAdjustment(input: {
  scores?: Record<Team, number>;
  targetScore?: number;
  seat?: Seat;
  highestBid: number | null;
  highestBidder?: Seat | null;
  level: AiLevel;
}): { rawOffset: number; closeoutCap: number | null } {
  if (input.level === "مبتدئ" || !input.scores || !input.targetScore || input.seat === undefined) {
    return { rawOffset: 0, closeoutCap: null };
  }
  const myTeam = teamOf(input.seat);
  const oppTeam: Team = myTeam === 0 ? 1 : 0;
  const myNeed = input.targetScore - input.scores[myTeam];
  const oppNeed = input.targetScore - input.scores[oppTeam];

  let rawOffset = 0;
  let closeoutCap: number | null = null;

  if (myNeed > 0 && myNeed <= 9 && myNeed <= oppNeed) {
    rawOffset += 0.35;
    closeoutCap = Math.max(7, myNeed);
  }
  const oppHoldsOrOpen =
    input.highestBidder === undefined ||
    input.highestBidder === null ||
    teamOf(input.highestBidder) !== myTeam;
  if (oppNeed > 0 && oppNeed <= 8 && myNeed > oppNeed + 5 && oppHoldsOrOpen) {
    rawOffset += input.level === "خبير" ? 0.45 : 0.3;
  }
  if (myNeed <= 12 && oppNeed >= myNeed + 12 && input.highestBid !== null && input.highestBid >= 9) {
    rawOffset -= 0.25;
  }
  return { rawOffset, closeoutCap };
}

/** يقدّر عدد اللمم المتوقعة ليد كاملة عند لعب جولة «صن» (بلا طرنيب). */
export function evaluateSunHandTricks(hand: Card[]): number {
  let tricks = 0;
  let maxLen = 0;
  let hasVoid = false;

  for (const suit of SUITS) {
    const suitCards = cardsOfSuit(hand, suit);
    const len = suitCards.length;
    if (len === 0) hasVoid = true;
    if (len > maxLen) maxLen = len;
    const hasAce = suitCards.some((card) => card.rank === 14);
    const hasKing = suitCards.some((card) => card.rank === 13);
    const hasQueen = suitCards.some((card) => card.rank === 12);
    const hasJack = suitCards.some((card) => card.rank === 11);
    const hasTen = suitCards.some((card) => card.rank === 10);

    if (hasAce) tricks += 1.0;
    if (hasKing && len >= 2) tricks += 0.75;
    if (hasQueen && len >= 3 && (hasAce || hasKing)) tricks += 0.45;
    if (hasAce && hasKing && (hasTen || hasJack)) tricks += 0.25;
  }

  if (!hasVoid && maxLen <= 4) {
    tricks += 0.45;
  }
  return tricks;
}

function byLowestRank(left: Card, right: Card) {
  return left.rank - right.rank || left.suit.localeCompare(right.suit);
}

function byHighestRank(left: Card, right: Card) {
  return right.rank - left.rank || left.suit.localeCompare(right.suit);
}

function cardsOfSuit(hand: Card[], suit: Suit) {
  return hand.filter((card) => card.suit === suit);
}

/** يقدّر متانة النوع من طوله والأوراق العالية التي تتحكم فيه. */
export function aiSuitStrength(hand: Card[], suit: Suit): number {
  const cards = cardsOfSuit(hand, suit);
  const highPoints = cards.reduce((total, card) => total + (HIGH_CARD_POINTS[card.rank] ?? 0), 0);
  const lengthBonus = cards.length >= 7 ? 2.3 : cards.length >= 6 ? 1.25 : cards.length >= 5 ? 0.55 : 0;
  return cards.length * 1.15 + highPoints + lengthBonus;
}

export { aiTurnDelayMs } from "./ai-timing";

/** يقدّر عدد اللمم المتوقعة من اليد وحدها إذا كان `suit` هو الطرنيب (من اليد الخاصة فقط). */
function evaluateTrumpSuitTricks(hand: Card[], suit: Suit): number {
  const trumpCards = cardsOfSuit(hand, suit);
  const len = trumpCards.length;
  const hasRank = (cards: Card[], rank: number) => cards.some((card) => card.rank === rank);

  let trumpTricks = 0;
  if (hasRank(trumpCards, 14)) trumpTricks += 1.0;
  if (hasRank(trumpCards, 13)) trumpTricks += len >= 2 ? 0.85 : 0.25;
  if (hasRank(trumpCards, 12)) trumpTricks += len >= 3 ? 0.6 : len === 2 ? 0.2 : 0;
  if (hasRank(trumpCards, 11)) trumpTricks += len >= 4 ? 0.35 : 0;
  if (hasRank(trumpCards, 10)) trumpTricks += len >= 5 ? 0.15 : 0;

  // طول الطرنيب يمنح لمم سيطرة وتقطيع بعد استنزاف طرنيب الخصوم
  if (len === 4) trumpTricks += 0.88;
  else if (len === 5) trumpTricks += 1.92;
  else if (len === 6) trumpTricks += 3.05;
  else if (len >= 7) trumpTricks += 3.05 + (len - 6) * 0.98;

  let sideWinners = 0;
  let ruffBonus = 0;
  const isFullBiddingHand = hand.length >= 11;

  for (const otherSuit of SUITS) {
    if (otherSuit === suit) continue;
    const otherCards = cardsOfSuit(hand, otherSuit);
    const otherLen = otherCards.length;
    const hasAce = hasRank(otherCards, 14);
    const hasKing = hasRank(otherCards, 13);
    if (hasAce) sideWinners += 0.95;
    if (hasKing) sideWinners += otherLen >= 2 ? 0.57 : 0.14;
    if (hasRank(otherCards, 12) && otherLen >= 3 && (hasAce || hasKing)) sideWinners += 0.31;

    // قيمة التقطيع للألوان القصيرة (فراغ أو ورقة واحدة) في اليد الكاملة فقط مع طرنيب كافٍ
    if (isFullBiddingHand && len >= 4) {
      if (otherLen === 0) ruffBonus += 0.72;
      else if (otherLen === 1 && !hasAce) ruffBonus += 0.33;
    }
  }

  const cappedRuff = Math.min(ruffBonus, Math.max(0, len - 3) * 0.62);
  return trumpTricks + sideWinners + cappedRuff;
}

/** هامش التقريب عند تحويل تقدير اللمم المستمر إلى سقف طلب صحيح (7–13). */
function bidRoundingOffset(level: AiLevel): number {
  return level === "مبتدئ" ? 0.15 : 0.25;
}

/** يعيد تقديرًا مستمرًا غير مقصوص لعدد اللمم المتوقع للفريق (تُستخدم لاتخاذ قرار التمرير أو المزايدة). */
function estimateRawBidTricks(
  hand: Card[],
  level: AiLevel,
  style: AiStyle,
  personaId?: AiPersonaId | string,
  personaOverride?: AiPersona,
): { rawTricks: number; bestSuitLength: number; aceCount: number } {
  const persona = personaOverride ?? getAiPersona(personaId);
  const bestOwnTricks = Math.max(...SUITS.map((suit) => evaluateTrumpSuitTricks(hand, suit)));
  const bestSuitLength = Math.max(...SUITS.map((suit) => cardsOfSuit(hand, suit).length));
  const aceCount = hand.filter((card) => card.rank === 14).length;

  // مساهمة الشريك تتناسب مع ~34.5% مما تبقى من اللمم الـ 13 عندما يسيطر الفريق على الطرنيب
  const partnerTricks = Math.max(0.5, (13 - Math.min(13, bestOwnTricks)) * 0.345);
  const skillOffset = level === "خبير" ? 0.18 : level === "مبتدئ" ? -0.25 : 0.02;
  const styleMod = style === "مبادر" ? 0.46 : style === "حذر" ? -0.34 : 0;
  const contractConfidence = persona.contractSuccessBias ?? 0.5;
  const personaMod = persona.bidBias * 0.66 + (contractConfidence - 0.5) * 0.5;

  return {
    rawTricks: bestOwnTricks + partnerTricks + skillOffset + styleMod + personaMod,
    bestSuitLength,
    aceCount,
  };
}

/** يعيد تقديرًا مُقيَّدًا من 7 إلى 13 قبل مقارنته بالطلب الحالي. */
export function estimateAiBid(hand: Card[], level: AiLevel, style: AiStyle, personaId?: AiPersonaId | string, personaOverride?: AiPersona): number {
  const { rawTricks } = estimateRawBidTricks(hand, level, style, personaId, personaOverride);
  return Math.max(7, Math.min(13, Math.floor(rawTricks + bidRoundingOffset(level))));
}

function chooseAiBidImpl(
  hand: Card[],
  highestBid: number | null,
  level: AiLevel,
  style: AiStyle,
  personaId?: AiPersonaId | string,
  adaptiveProfile?: AdaptiveProfile,
  personaOverride?: AiPersona,
  seat?: Seat,
  highestBidder?: Seat | null,
  scores?: Record<Team, number>,
  targetScore?: number,
): number | null {
  const persona = personaOverride ?? getAiPersona(personaId);
  const isBoldPersona = persona.bidBias >= 0.4 || style === "مبادر";
  const adjustment = getAdaptiveAdjustments(adaptiveProfile).bidAggression;
  const { rawTricks: baseRawTricks, bestSuitLength, aceCount } = estimateRawBidTricks(
    hand,
    level,
    style,
    personaId,
    personaOverride,
  );
  const scoreAdj = computeScoreAwareBidAdjustment({
    scores,
    targetScore,
    seat,
    highestBid,
    highestBidder,
    level,
  });
  const rawTricks = baseRawTricks + adjustment * 1.5 + scoreAdj.rawOffset;
  const rounding = bidRoundingOffset(level);
  const maxBid = Math.max(7, Math.min(13, Math.floor(rawTricks + rounding)));

  // تجنّب المزايدة فوق الشريك عندما يحمل الشريك أعلى طلب (معلومة ظاهرة للجميع)
  const partnerHoldsBid = seat !== undefined
    && highestBidder !== undefined
    && highestBidder !== null
    && teamOf(highestBidder) === teamOf(seat);
  if (partnerHoldsBid && highestBid !== null) {
    const slamTakeover = maxBid >= highestBid + 4 && maxBid >= 11 && bestSuitLength >= 7;
    if (!slamTakeover) return null;
  }

  if (highestBid === null) {
    // لا يفتح البوت المزايدة بيد ضعيفة بلا طول طرنيب أو آصات كافية
    const openThreshold = level === "مبتدئ" ? 7.3 : level === "خبير" ? 6.75 : 6.9;
    const hasTrumpShape = hand.length < 11 || bestSuitLength >= 4 || (aceCount >= 2 && rawTricks >= 7.2);
    if (rawTricks < openThreshold || !hasTrumpShape) return null;
    // فتح حيوي ومنضبط: الأيدي القوية تفتح 8–10 بدل التكدس عند 7 دائمًا
    let opening = 7;
    if (maxBid >= 11) opening = Math.min(maxBid, 10);
    else if (maxBid >= 10) opening = 9;
    else if (maxBid >= 9) opening = isBoldPersona ? 9 : 8;
    else if (maxBid >= 8 && (rawTricks >= 8.25 || (isBoldPersona && rawTricks >= 7.95))) opening = 8;
    if (scoreAdj.closeoutCap !== null) {
      opening = Math.min(opening, scoreAdj.closeoutCap);
    }
    return opening;
  }

  // دافع تنافسي معتدل للتعلية على طلب 7 الرخيص أو منافسة 8 للشخصيات الجريئة
  const competitivePush = !partnerHoldsBid && level !== "مبتدئ" && style !== "حذر"
    ? (highestBid === 7 && persona.bidBias >= 0 ? 0.16 : 0)
      + (highestBid <= 8 && isBoldPersona ? 0.14 : 0)
    : 0;
  const effectiveMaxBid = Math.max(7, Math.min(13, Math.floor(rawTricks + competitivePush + rounding)));
  const requiredMargin = level === "مبتدئ" ? 2 : 1;
  if (effectiveMaxBid < highestBid + requiredMargin) return null;
  // المزايدة التدريجية (+1 فوق الطلب الحالي) بدل القفز مباشرة إلى السقف الأقصى
  return Math.min(13, highestBid + 1);
}

export function chooseAiBid(hand: Card[], highestBid: number | null, level: AiLevel, style: AiStyle, personaId?: AiPersonaId | string, _options?: AiDecisionOptions): number | null {
  const decide = () => {
    const profile = resolveAdaptiveProfile(_options?.learningSummary, level, _options?.adaptiveProfile);
    return chooseAiBidImpl(
      hand,
      highestBid,
      level,
      style,
      personaId,
      profile,
      _options?.personaOverride,
      _options?.seat,
      _options?.highestBidder,
      _options?.scores,
      _options?.targetScore,
    );
  };
  const bid = _options?.recordMetrics === false ? decide() : measureAiDecision("bid", decide);
  if (_options?.recordDecision !== false) recordAiBidDecision(hand, highestBid, bid);
  return bid;
}

function chooseAiTrumpImpl(hand: Card[], level: AiLevel, style: AiStyle, personaId?: AiPersonaId | string, adaptiveProfile?: AdaptiveProfile, personaOverride?: AiPersona): Suit {
  const persona = personaOverride ?? getAiPersona(personaId);
  const adaptive = getAdaptiveAdjustments(adaptiveProfile);
  return [...SUITS].sort((left, right) => {
    const leftCards = cardsOfSuit(hand, left);
    const rightCards = cardsOfSuit(hand, right);
    const levelWeight = level === "مبتدئ" ? 0.2 : level === "خبير" ? 1.2 : 0.7;
    const controlBias = persona.trumpControlBias ?? 0.5;
    const leftPreserveBonus = persona.preserveTrump
      ? (leftCards.some((c) => c.rank === 14) ? 0.25 : 0) + (leftCards.some((c) => c.rank === 13) ? 0.15 : 0)
      : leftCards.length * 0.08;
    const rightPreserveBonus = persona.preserveTrump
      ? (rightCards.some((c) => c.rank === 14) ? 0.25 : 0) + (rightCards.some((c) => c.rank === 13) ? 0.15 : 0)
      : rightCards.length * 0.08;
    const leftScore = leftCards.length * (1.1 + levelWeight + persona.trumpLengthBias * 0.45) + aiSuitStrength(hand, left) * (1 + persona.trumpHonorBias * 0.08) + leftCards.filter((card) => card.rank >= 12).length * controlBias * 0.12 + leftPreserveBonus + (style === "مبادر" && leftCards.some((card) => card.rank === 14) ? 0.4 : 0) - leftCards.length * adaptive.trumpPreservation * 0.2;
    const rightScore = rightCards.length * (1.1 + levelWeight + persona.trumpLengthBias * 0.45) + aiSuitStrength(hand, right) * (1 + persona.trumpHonorBias * 0.08) + rightCards.filter((card) => card.rank >= 12).length * controlBias * 0.12 + rightPreserveBonus + (style === "مبادر" && rightCards.some((card) => card.rank === 14) ? 0.4 : 0) - rightCards.length * adaptive.trumpPreservation * 0.2;
    return rightScore - leftScore || rightCards.length - leftCards.length || left.localeCompare(right);
  })[0];
}

export function chooseAiTrump(hand: Card[], level: AiLevel, style: AiStyle, personaId?: AiPersonaId | string, _options?: AiDecisionOptions): Suit {
  const decide = () => {
    const profile = resolveAdaptiveProfile(_options?.learningSummary, level, _options?.adaptiveProfile);
    return chooseAiTrumpImpl(hand, level, style, personaId, profile, _options?.personaOverride);
  };
  const trump = _options?.recordMetrics === false ? decide() : measureAiDecision("trump", decide);
  if (_options?.recordDecision !== false) recordAiTrumpDecision(hand, trump);
  return trump;
}

/**
 * يختار الطرنيب أو «صن» (null) عندما تكون قاعدة «صن» مفعّلة وكانت اليد
 * متوازنة وغنية بالآصات وتتفوق بوضوح بلا طرنيب.
 */
export function chooseAiTrumpOrSun(
  hand: Card[],
  level: AiLevel,
  style: AiStyle,
  personaId?: AiPersonaId | string,
  options?: AiDecisionOptions,
): Suit | null {
  const bestSuit = chooseAiTrump(hand, level, style, personaId, options);
  if (!options?.allowSun || level === "مبتدئ") return bestSuit;
  const bestTrumpTricks = evaluateTrumpSuitTricks(hand, bestSuit);
  const sunTricks = evaluateSunHandTricks(hand);
  const bestSuitLen = cardsOfSuit(hand, bestSuit).length;
  const aceCount = hand.filter((card) => card.rank === 14).length;
  if (bestSuitLen <= 4 && aceCount >= 3 && sunTricks >= bestTrumpTricks + 0.4) {
    return null;
  }
  return bestSuit;
}

function currentWinningPlay(state: MatchState) {
  const leadSuit = state.trick.leadSuit!;
  const trumpSuit = state.bidding.trumpSuit;
  return state.trick.plays.reduce((winner, play) => cardBeats(play.card, winner.card, leadSuit, trumpSuit) ? play : winner);
}

/** موقع اللاعب في اللمّة الجارية: 1 قائد، 2 ثانٍ، 3 ثالث، 4 رابع. */
export type TrickSeatPosition = 1 | 2 | 3 | 4;

export function seatPositionInTrick(state: MatchState): TrickSeatPosition {
  return Math.min(4, Math.max(1, state.trick.plays.length + 1)) as TrickSeatPosition;
}

/** مقاعد اللمّة بالترتيب من القائد، لتحديد من سيتصرف بعد اللاعب الحالي. */
function trickOrderSeats(state: MatchState): Seat[] {
  const order: Seat[] = [state.trick.leaderId];
  for (let step = 1; step < 4; step += 1) {
    order.push(((order[step - 1] + 1) % 4) as Seat);
  }
  return order;
}

/** هل صاحب الطلب سيتصرف بعد اللاعب الحالي في هذه اللمّة؟ (فخ الاستدراج ممكن) */
export function bidderActsAfter(state: MatchState, playerId: Seat): boolean {
  const bidder = state.bidding.highestBidder ?? inferBiddingConstraints(state).bidder;
  if (bidder === null || bidder === playerId) return false;
  const order = trickOrderSeats(state);
  const currentIndex = order.indexOf(playerId);
  if (currentIndex < 0) return false;
  return order.slice(currentIndex + 1).includes(bidder);
}

/**
 * اليد الثانية تلعب واطي (AI 4.0 المرحلة 2):
 * عندما يكون الذكاء ثاني من يتصرف ولا يحتاج لحسم فوري، يتجنب إهدار الآص أو
 * الورقة الآمرة إذا كان يملك ورقة خاسرة صغيرة، ليترك الفرصة للشريك (اليد الرابعة)
 * أو يجبر اليد الثالثة على استهلاك ورقتها الرابحة.
 * يعتمد فقط على المعرفة الظاهرة (isBossCard) فلا يكشف أي يد مخفية.
 * يرجع الورقة الواطية المقترحة أو null عندما لا ينطبق التكتيك.
 */
export function secondHandLowCard(
  state: MatchState,
  playerId: Seat,
  playable: Card[],
  winningOptions: Card[],
): Card | null {
  if (seatPositionInTrick(state) !== 2 || winningOptions.length === 0) return null;
  const losingOptions = playable.filter((card) => !winningOptions.some((win) => win.id === card.id));
  if (losingOptions.length === 0) return null;
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const cheapestWin = [...winningOptions].sort(byLowestRank)[0];
  const costsHighOrBoss = cheapestWin.rank >= 11 || isBossCard(cheapestWin, knowledge) || isKnownSuitControl(cheapestWin, knowledge);
  if (!costsHighOrBoss && !bidderActsAfter(state, playerId)) return null;
  return [...losingOptions].sort(byLowestRank)[0];
}

/**
 * اليد الثالثة تلعب عالي (AI 4.0 المرحلة 2):
 * عندما يكون الذكاء ثالث من يتصرف واللمّة ليست محسومة لشريكه، يضغط بأعلى ورقة
 * مناسبة من النوع المقاد لضمان اللمّة لفريقه أو لإجبار اليد الرابعة على دفع أكبر.
 * عند القطع بالطرنيب يكتفي بأقل طرنيب رابح حفاظًا على الطرنيب العالي.
 * يرجع الورقة العالية المقترحة أو null عندما لا ينطبق التكتيك.
 */
export function thirdHandHighCard(
  state: MatchState,
  playable: Card[],
  winningOptions: Card[],
  partnerIsWinning: boolean,
  mustSecureThisTrick: boolean,
): Card | null {
  if (seatPositionInTrick(state) !== 3 || partnerIsWinning || mustSecureThisTrick || winningOptions.length === 0) return null;
  const leadSuit = state.trick.leadSuit!;
  const leadWins = winningOptions.filter((card) => card.suit === leadSuit);
  if (leadWins.length > 0) return [...leadWins].sort(byHighestRank)[0];
  void playable;
  return [...winningOptions].sort(byLowestRank)[0];
}

function chooseLeadCard(state: MatchState, playerId: Seat, playable: Card[], level: AiLevel, style: AiStyle, personaId?: AiPersonaId | string, rng: AiRandom = Math.random, adaptiveProfile?: AdaptiveProfile, personaOverride?: AiPersona) {
  const persona = personaOverride ?? getAiPersona(personaId);
  const adaptive = getAdaptiveAdjustments(adaptiveProfile);
  if (level === "مبتدئ") return [...playable].sort(persona.leadRankBias > 0.1 ? byHighestRank : byLowestRank)[0];
  const trump = state.bidding.trumpSuit;
  const team = teamOf(playerId);
  const opposingTeam = team === 0 ? 1 : 0;
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const posture = getAiContractPosture(state, playerId);
  const distribution = estimateAiDistribution(state, playerId);
  const isBidder = state.bidding.highestBidder === playerId;
  const partnerSeat = team === 0 ? (playerId === 0 ? 2 : 0) : (playerId === 1 ? 3 : 1);
  const partnerIsBidder = state.bidding.highestBidder === partnerSeat;
  const opponentIsBidder = !isBidder && !partnerIsBidder;
  const trumpsInHand = trump ? playable.filter((card) => card.suit === trump) : [];
  const nonTrumpCandidates = trump ? playable.filter((card) => card.suit !== trump) : playable;
  const opponentsHaveCards = state.players.filter((p) => teamOf(p.id) !== team).some((p) => p.handCount > 0);
  const opponentTrumpVoids = trump ? countShownVoids(knowledge, opposingTeam, trump) : 2;

  // 1. صاحب الطلب (المزايد): يسحب طرنيب الخصوم بأعلى ورقة طرنيب لديه لضمان استنزاف طرنيبهم،
  // بشرط ألا يكون كلا الخصمين قد فرغا من الطرنيب بالفعل!
  if (isBidder && trumpsInHand.length > 0 && opponentsHaveCards) {
    const highestTrump = [...trumpsInHand].sort(byHighestRank)[0];
    if (opponentTrumpVoids < 2 && (highestTrump.rank >= 12 || trumpsInHand.length >= 4 || persona.tendency === "مغامرة")) {
      return highestTrump;
    }
  }

  // 2. فحص إمكانية تسليم اللعب للشريك صاحب الطلب عبر الألوان الجانبية:
  // الشريك يسلّم اللعب لصاحب الطلب بورقة جانبية (سواء ورقة عالية رابحة كالآص، أو لون يستطيع الشريك قطعه بالطرنيب، أو لون يدعمه الشريك)
  let canDeliverToPartnerOnSideSuit = false;
  if (partnerIsBidder && nonTrumpCandidates.length > 0) {
    const deliverableCards = nonTrumpCandidates.filter((card) => {
      // ورقة عالية رابحة مباشرة
      if (card.rank === 14) return true;
      // إذا كان الشريك صاحب الطلب خالياً من هذا اللون ويملك طرنيباً، فيستطيع قطعه وتولي القيادة
      const partnerVoid = knowledge.voidSuitsBySeat[partnerSeat]?.includes(card.suit);
      if (partnerVoid) return true;
      // لون لا يتربص فيه الخصوم بالقطع ويحتمل وجوده لدى الشريك
      const oppVoidCount = countShownVoids(knowledge, opposingTeam, card.suit);
      const partnerSupport = distribution ? estimatePartnerSuitSupport(state, playerId, card.suit, distribution) : 0.5;
      return oppVoidCount < 2 && partnerSupport > 0.2;
    });

    canDeliverToPartnerOnSideSuit = deliverableCards.length > 0;

    // إذا كان خبيراً ويملك الآص المضمون في الطرنيب، يمكن أن يقوده لمساعدة شريكه بسحب دورة آمنة
    if (canDeliverToPartnerOnSideSuit) {
      const masterTrump = trumpsInHand.find((c) => c.rank === 14);
      if (masterTrump && level === "خبير" && rng() < 0.35) {
        return masterTrump;
      }
    }
  }

  // 3. تحديد الأوراق المؤهلة للقيادة (Candidates Pool):
  // - تكتيك احترافي: إذا كان كلا الخصمين خاليين من الطرنيب (opponentTrumpVoids === 2)، يتوقف البوت فوراً
  //   عن قيادة الطرنيب حتى لا يسحب طرنيب شريكه ويهدر قوة فريقه، ما دامت هناك أوراق جانبية في اليد.
  let candidates: Card[];
  if (opponentTrumpVoids === 2 && nonTrumpCandidates.length > 0) {
    candidates = nonTrumpCandidates;
  } else if (opponentIsBidder) {
    candidates = nonTrumpCandidates.length > 0 ? nonTrumpCandidates : playable;
  } else if (partnerIsBidder) {
    if (canDeliverToPartnerOnSideSuit) {
      candidates = nonTrumpCandidates;
    } else {
      // استثناء وحيد: لا توجد ألوان جانبية صالحة لتسليمه اللعب، فيقود طرنيباً صغيراً لتسليم اليد لشريكه
      candidates = playable;
    }
  } else {
    candidates = nonTrumpCandidates.length > 0 ? nonTrumpCandidates : playable;
  }

  // مباغتة: حسن يفضّل قيادة نوع غير متوقع (الأضعف) لخلط حسابات الخصوم
  if (persona.tendency === "مباغتة" && candidates.length > 1) {
    const suitStrengths = [...new Set(candidates.map((card) => card.suit))].map((suit) => ({
      suit,
      strength: aiSuitStrength(state.players[playerId].hand, suit),
      count: cardsOfSuit(state.players[playerId].hand, suit).length,
    }));
    const weakest = suitStrengths.filter((entry) => entry.count > 0).sort((left, right) => left.strength - right.strength)[0];
    if (weakest) {
      const surpriseCandidates = candidates.filter((card) => card.suit === weakest.suit);
      if (surpriseCandidates.length > 0) return [...surpriseCandidates].sort(byLowestRank)[0];
    }
  }
  const pool = candidates.length > 0 ? candidates : playable;
  // AI 4.0 المرحلة 3 — إشارات الشريك عند التطفيش (من سجل اللمم العام فقط):
  // شجّع قيادة نوع طفّش فيه الشريك بورقة عالية (يملك تحكمًا)، وتجنّب نوع
  // طفّش فيه بورقة منخفضة جدًا (ضعيف ولا يريد قيادته له).
  // (المبتدئ عاد مبكرًا أعلاه، فالمستوى هنا متوازن أو خبير دائمًا.)
  const partnerSignals = getPartnerDiscardSignals(state, playerId);
  const humanLeadSignal = playerId === 2 ? analyzePartnerSignals(state, 2).humanPreferredLeadSuit : null;
  const isHumanPartner = playerId === 2;
  const isOpponentOfHuman = playerId === 1 || playerId === 3;
  // B-5 (P3-2): خطر القطع ومتانة النوع يعتمدان على (النوع، الطرنيب) فقط،
  // لا على الورقة — فيُحسبان مرة لكل نوع داخل هذا الاستدعاء بدل مرة
  // لكل ورقة مرشحة. خريطتان محليتان لعمر الاستدعاء فقط؛ لا خطر قِدَم.
  const riskBySuit = new Map<Suit, number>();
  const riskFor = (suit: Suit): number => {
    const cachedRisk = riskBySuit.get(suit);
    if (cachedRisk !== undefined) return cachedRisk;
    const risk = distribution && trump !== null && suit !== trump
      ? estimateOpponentTrumpRisk(state, playerId, suit, trump, distribution)
      : 0;
    riskBySuit.set(suit, risk);
    return risk;
  };
  const strengthBySuit = new Map<Suit, number>();
  const strengthFor = (suit: Suit): number => {
    const cachedStrength = strengthBySuit.get(suit);
    if (cachedStrength !== undefined) return cachedStrength;
    const strength = aiSuitStrength(state.players[playerId].hand, suit);
    strengthBySuit.set(suit, strength);
    return strength;
  };
  const scored = pool.map((card) => {
    const suitCards = cardsOfSuit(state.players[playerId].hand, card.suit);
    const opponentVoidCount = countShownVoids(knowledge, opposingTeam, card.suit);
    // لا يقود الخبير نوعًا ثبت أن خصومه خالون منه إلا عند الضرورة؛ فقد يتحول إلى فرصة ترنيب لهم.
    const exposedVoidPenalty = level === "خبير" && card.suit !== trump ? opponentVoidCount * (4 + (persona.tendency === "تحكّم" ? 1.2 : persona.tendency === "مباغتة" ? -1.5 : 0)) : 0;
    const controlBonus = isKnownSuitControl(card, knowledge)
      ? posture === "urgent-attack" || posture === "make-contract" ? 2.6 : 1.1
      : 0;
    // AI 2.1: يقود نوعاً يُرجح أن شريكه يستطيع اتباعه، ويقيّم احتمال القطع بالطرنيب
    // استناداً إلى فراغات الأنواع التي ظهرت فعلياً، لا إلى أيدي الخصوم المخفية.
    const partnerSupport = distribution && card.suit !== trump
      ? estimatePartnerSuitSupport(state, playerId, card.suit, distribution)
      : 0;
    // خطر القطع لكل نوع مرة واحدة (B-5، P3-2) عبر riskFor أعلاه — كان
    // يُعاد حسابه لكل ورقة مرشحة رغم أنه يعتمد على (النوع، الطرنيب) فقط.
    const trumpRisk = riskFor(card.suit);
    const partnershipWeight = (posture === "make-contract" || posture === "urgent-attack" ? 1.8 : 1.15) * (0.75 + (persona.partnerSupportBias ?? 0.5) * 0.5);
    const rankIntent = (style === "مبادر" ? card.rank * 0.12 : style === "حذر" ? -card.rank * 0.04 : 0) + card.rank * persona.leadRankBias;
    // تسليم اللعب للشريك صاحب الطلب: أفضلية لقيادة لون يملكه الشريك أو لون خالٍ منه يستطيع قطعه بطرنيبه
    const deliverToPartnerBonus = partnerIsBidder && card.suit !== trump
      ? (card.rank === 14 ? 3.2 : (partnerSupport > 0.5 ? 1.8 : 0))
      : 0;
    const partnerVoidCutBonus = partnerIsBidder && card.suit !== trump && knowledge.voidSuitsBySeat[partnerSeat]?.includes(card.suit)
      ? 2.6
      : 0;
    // إشارة التطفيش (المرحلة 3): تشجيع +5.5 للتحكم لجعلها أولوية قيادية شبه قطعية، وتجنّب -3.5 للضعف (غير الطرنيب فقط).
    const discardSignalBonus = card.suit !== trump
      ? partnerSignals.bySuit[card.suit] === "encourage" ? 5.5 : partnerSignals.bySuit[card.suit] === "avoid" ? -3.5 : 0
      : 0;
    // تفضيل الشريك لسوت افتتحه سابقًا — داخل التقييم بحيث لا يتجاوز سحب الطرنيب أو حظر القطع.
    const humanPreferredBonus =
      isHumanPartner &&
      humanLeadSignal === card.suit &&
      card.suit !== trump &&
      trumpRisk < 0.45 &&
      !knowledge.voidSuitsBySeat[0]?.includes(card.suit)
        ? 2.8 + Math.max(0, adaptive.partnerReliance) * 2
        : 0;
    const defensiveRiskScale =
      isOpponentOfHuman && (opponentIsBidder || !isBidder)
        ? 1 + Math.max(0, adaptive.defensive) * 2.5
        : 1;
    const opponentRepeatedLeadPenalty =
      isOpponentOfHuman && adaptive.opponentPressure > 0 && adaptiveProfile?.leadSuitCounts?.[card.suit]
        ? Math.min(0.6, adaptive.opponentPressure * 2)
        : 0;

    return {
      card,
      score: strengthFor(card.suit)
        + suitCards.length * 0.35
        + rankIntent
        + controlBonus
        + partnerSupport * partnershipWeight
        + deliverToPartnerBonus
        + partnerVoidCutBonus
        + discardSignalBonus
        + humanPreferredBonus
        + (isHumanPartner ? partnerSupport * Math.max(0, adaptive.partnerReliance) : 0)
        // ضغط الخصم (P3-4): يطبّق للخصمين (1 و3) فقط مقابل مقعد اللاعب.
        + (isOpponentOfHuman && opponentIsBidder ? trumpRisk * adaptive.opponentPressure : 0)
        - opponentRepeatedLeadPenalty
        - (card.suit === trump ? adaptive.trumpPreservation * 0.2 + (persona.preserveTrump ? 1.1 : 0) : 0)
        // وزن الخطر 3.2 هنا مقابل 0.08 في scoreLeadPlan (ai-planning.ts)
        // عمدًا (P3-7) — انظر التعليق هناك؛ الخطة كاسر تعادل فقط.
        - trumpRisk * 3.2 * (0.75 + (persona.cutRiskBias ?? 0.5) * 0.5) * defensiveRiskScale
        - (trumpRisk === 0 ? 0 : exposedVoidPenalty),
    };
  });
  const bestScore = Math.max(...scored.map((entry) => entry.score));
  // المرحلة الثالثة: لا تتجاوز الخطة التكتيك الأساسي؛ تُستخدم فقط عند تقارب
  // أفضل مرشحين، وبذلك يبقى السلوك القديم ثابتًا في القرارات الواضحة.
  const plan = chooseAiPlan(state, playerId);
  const rankedByStaticScore = [...scored].sort((left, right) => right.score - left.score);
  const planIsRelevant = rankedByStaticScore.length > 1
    && rankedByStaticScore[0].score - rankedByStaticScore[1].score <= 0.45;
  // B-5 (P3-2): ترجيح الخطة نقي في (الحالة، المقعد، الورقة، الخطة) —
  // فيُحسب مرة لكل ورقة بدل مرتين لكل مقارنة في الـ reduce أدناه.
  // riskBySuit تُمرَّر فلا يعيد scoreLeadPlan حساب DP لكل ورقة.
  const planScoreByCard = planIsRelevant
    ? new Map(rankedByStaticScore.map((entry) => [entry.card, scoreLeadPlan(state, playerId, entry.card, plan, riskBySuit)]))
    : null;
  const plannedBest = planIsRelevant
    ? rankedByStaticScore.reduce((best, entry) => {
      const entryScore = entry.score + (planScoreByCard?.get(entry.card) ?? 0);
      const bestScoreWithPlan = best.score + (planScoreByCard?.get(best.card) ?? 0);
      return entryScore > bestScoreWithPlan ? entry : best;
    })
    : null;
  // المرحلة 3 — لفة PIMC للأدوار المتوسطة: عند تقارب أفضل المرشحين (ضمن 1.2)
  // من اللمّة 6 فصاعدًا، تحسم اللفة الإحصائية التعادل بدل التخمين.
  if (level === "خبير" && scored.length >= 2 && state.matchLog.tricks.length >= 5) {
    const ranked = [...scored].sort((left, right) => right.score - left.score);
    if (ranked[0].score - ranked[1].score <= 1.2) {
      const rollout = solveMidgameRollout(
        state,
        playerId,
        ranked.slice(0, 3).map((entry) => entry.card),
        level,
      );
      if (rollout && pool.some((card) => card.id === rollout.card.id)) return rollout.card;
    }
  }
  const bestSuitCards = plannedBest
    ? [plannedBest.card]
    : scored.filter((entry) => entry.score === bestScore).map((entry) => entry.card);

  // تكتيك استدراج الآص لحماية الشايب/البنت (Under-leading to flush honors):
  // إذا كان السوت المختار للقيادة ليس طرنيباً، ويملك البوت فيه ورقة شرف (K أو Q)،
  // والآص (A) لم يظهر بعد وليس في يده، ولديه ورقة صغيرة (<= 9):
  // يقود الورقة الصغيرة لاستدراج الآص بدلاً من المجازفة بورقة الشرف.
  if (bestSuitCards.length > 0 && bestSuitCards[0].suit !== trump) {
    const chosenSuit = bestSuitCards[0].suit;
    const suitCardsInHand = cardsOfSuit(state.players[playerId].hand, chosenSuit);
    const hasAce = suitCardsInHand.some((c) => c.rank === 14);
    const hasKingOrQueen = suitCardsInHand.some((c) => c.rank === 13 || c.rank === 12);
    const aceIsKnownPlayed = knowledge.knownCards.some((c) => c.suit === chosenSuit && c.rank === 14);

    if (!hasAce && hasKingOrQueen && !aceIsKnownPlayed) {
      const lowCards = suitCardsInHand.filter((c) => c.rank <= 9);
      if (lowCards.length > 0) {
        return [...lowCards].sort(byLowestRank)[0];
      }
    }
  }

  return [...bestSuitCards].sort(style === "مبادر" || persona.preferWinningPressure ? byHighestRank : byLowestRank)[0];
}

/**
 * يختار إشارة تطفيش عادلة (بالمعلومات الظاهرة واليد الخاصة فقط) عند العجز عن
 * اتباع النوع المقاد:
 * - تشجيع (10 أو 11): عند امتلاك ورقة أعلى آمرة/آص من نفس النوع مع بطاقتين على الأقل.
 * - تجنّب (2–4): في نوع جانبي بلا أي ورقة عالية (أعلى رتبة ≤ 9).
 */
export function chooseSignalingDiscard(
  state: MatchState,
  playerId: Seat,
  discardPool: Card[],
  level: AiLevel,
  style: AiStyle,
  trumpSuit: Suit | null,
): Card | null {
  if (level === "مبتدئ" || discardPool.length < 2 || !state.trick.leadSuit) return null;
  const leadSuit = state.trick.leadSuit;
  if (discardPool.some((card) => card.suit === leadSuit)) return null;
  const nonTrump = trumpSuit ? discardPool.filter((card) => card.suit !== trumpSuit) : discardPool;
  if (nonTrump.length < 2) return null;
  void style;

  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const hand = state.players[playerId]?.hand ?? [];

  const encourageCandidates = nonTrump.filter((card) => {
    if (card.rank !== 10 && card.rank !== 11) return false;
    if (isBossCard(card, knowledge)) return false;
    const suitCardsInHand = hand.filter((c) => c.suit === card.suit);
    if (suitCardsInHand.length < 2) return false;
    return suitCardsInHand.some(
      (c) => c.id !== card.id && c.rank > card.rank && (c.rank === 14 || isBossCard(c, knowledge)),
    );
  });
  if (encourageCandidates.length > 0) {
    return [...encourageCandidates].sort(byLowestRank)[0];
  }

  const avoidCandidates = nonTrump.filter((card) => {
    if (card.rank > 4) return false;
    const suitCardsInHand = hand.filter((c) => c.suit === card.suit);
    return suitCardsInHand.every((c) => c.rank <= 9);
  });
  if (avoidCandidates.length > 0) {
    return [...avoidCandidates].sort(byLowestRank)[0];
  }

  return null;
}

/**
 * يختار آمن ورقة خاسرة للرمي فوق لمّة يربحها الشريك:
 * - يحافظ على الطرنيب دائمًا إن توفرت أوراق غير طرنيب.
 * - يحافظ على الأوراق العالية/الآمرة (الآص والشايب) عند وجود أوراق أقل.
 * - يكسر التعادل وفق مصلحة الشريك ثم أدنى رتبة.
 */
function pickSafePartnerDiscard(
  state: MatchState,
  playerId: Seat,
  losingOptions: Card[],
  trumpSuit: Suit | null,
  learningSummary?: PlayerLearningSummary,
): Card {
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const nonTrump = trumpSuit ? losingOptions.filter((card) => card.suit !== trumpSuit) : losingOptions;
  const pool = nonTrump.length > 0 ? nonTrump : losingOptions;
  const nonControlLow = pool.filter(
    (card) => card.rank <= 12 && !isBossCard(card, knowledge) && !isKnownSuitControl(card, knowledge),
  );
  const safePool = nonControlLow.length > 0 ? nonControlLow : pool;
  return [...safePool].sort((left, right) => {
    const interestDelta = scorePartnerCardInterest(state, playerId, right, learningSummary).score
      - scorePartnerCardInterest(state, playerId, left, learningSummary).score;
    return interestDelta !== 0 ? interestDelta : byLowestRank(left, right);
  })[0];
}

/**
 * قرار موحّد عندما يكون الشريك رابحًا حاليًا في اللمّة (كل المقاعد والشخصيات والمستويات):
 * - في اليد الرابعة: اللمّة محسومة 100% للفريق، فلا قطع ولا تجاوز أبدًا إن وُجد خيار خاسر؛
 *   وإن أُجبر على التجاوز يرمي أقل ورقة قانونية.
 * - في اليد الثالثة: لا يقطع فوق الشريك بالطرنيب أبدًا إن وُجدت ورقة جانبية خاسرة،
 *   ولا يتجاوز الشريك إذا كانت ورقة الشريك قوية (طرنيب أو ≥10 أو آمرة) أو كان الخصم الرابع خاليًا من النوع.
 */
function chooseCardWhenPartnerWinning(
  state: MatchState,
  playerId: Seat,
  playable: Card[],
  winningOptions: Card[],
  losingOptions: Card[],
  winner: { playerId: Seat; card: Card },
  level: AiLevel,
  learningSummary?: PlayerLearningSummary,
): Card | null {
  const leadSuit = state.trick.leadSuit!;
  const trumpSuit = state.bidding.trumpSuit;
  const position = seatPositionInTrick(state);

  // اليد الرابعة: لا أحد يلعب بعدنا؛ اللمّة محسومة للشريك بالكامل
  if (position === 4) {
    if (losingOptions.length > 0) {
      return pickSafePartnerDiscard(state, playerId, losingOptions, trumpSuit, learningSummary);
    }
    return [...playable].sort(byLowestRank)[0];
  }

  // اليد الثالثة: الشريك قاد أولًا ولعب الخصم الثاني أدنى منه، والخصم الرابع سيلعب بعدنا
  const followingLeadSuit = playable.some((card) => card.suit === leadSuit);
  // عند عدم اتباع النوع، لا نقطع فوق لمّة الشريك بالطرنيب ما دامت لدينا ورقة خاسرة
  if (!followingLeadSuit) {
    if (losingOptions.length > 0) {
      return pickSafePartnerDiscard(state, playerId, losingOptions, trumpSuit, learningSummary);
    }
    return [...playable].sort(byLowestRank)[0];
  }

  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const fourthSeat = trickOrderSeats(state)[3];
  const fourthSeatKnownVoid = knowledge.voidSuitsBySeat[fourthSeat]?.includes(leadSuit) ?? false;
  const partnerCardIsStrong = (trumpSuit !== null && winner.card.suit === trumpSuit)
    || winner.card.rank >= 10
    || isBossCard(winner.card, knowledge)
    || isKnownSuitControl(winner.card, knowledge);

  if (partnerCardIsStrong || fourthSeatKnownVoid || level === "مبتدئ" || winningOptions.length === 0) {
    if (losingOptions.length > 0) {
      return pickSafePartnerDiscard(state, playerId, losingOptions, trumpSuit, learningSummary);
    }
    return [...playable].sort(byLowestRank)[0];
  }

  // الشريك قاد ورقة منخفضة غير آمرة (≤9) والرابع غير معروف الفراغ:
  // نغطّي من نفس النوع فقط (دون طرنيب) لحماية اللمّة من خطف رخيص في اليد الرابعة
  const leadWins = winningOptions.filter((card) => card.suit === leadSuit);
  if (leadWins.length > 0) {
    return [...leadWins].sort(byHighestRank)[0];
  }
  return losingOptions.length > 0
    ? pickSafePartnerDiscard(state, playerId, losingOptions, trumpSuit, learningSummary)
    : [...playable].sort(byLowestRank)[0];
}

function chooseAiCardImpl(state: MatchState, playerId: 1 | 2 | 3, level: AiLevel, style: AiStyle, personaId?: AiPersonaId | string, rng: AiRandom = Math.random, adaptiveProfile?: AdaptiveProfile, personaOverride?: AiPersona, learningSummary?: PlayerLearningSummary): Card {
  const persona = personaOverride ?? getAiPersona(personaId);
  const hand = state.players[playerId].hand;
  const playable = legalCards(hand, state.trick);
  const leadSuit = state.trick.leadSuit;
  const trumpSuit = state.bidding.trumpSuit;
  const posture = getAiContractPosture(state, playerId);
  if (!leadSuit || state.trick.plays.length === 0) {
    // تكتيك حظر قيادة الطرنيب عند خلو الخصمين منه:
    // إذا كان كلا الخصمين خاليين من الطرنيب ولديه كروت غير طرنيب، لا نقود طرنيب حتى لو رشحته نهاية الجولة
    const team = teamOf(playerId);
    const opposingTeam = team === 0 ? 1 : 0;
    const knowledge = buildAiVisibleKnowledge(state, playerId);
    const opponentTrumpVoids = trumpSuit ? countShownVoids(knowledge, opposingTeam, trumpSuit) : 2;
    const nonTrumpPlayable = trumpSuit ? playable.filter((c) => c.suit !== trumpSuit) : playable;

    // AI 3.0: عند قيادة لمّة جديدة في نهاية الجولة، يحسم حلّ نهاية الجولة الورقة
    // عبر محاكاة مونت كارلو لبقية الجولة، ويستخدم قيادتها كأول ورقة في المحاكاة.
    // الحلّ مقيّد بحارس معرفة ظاهرة داخل solveEndgame فلا يُفعّل عشوائيًا.
    const endgameLead = solveEndgame(state, playerId, level, {
      contractSuccessWeight: persona.contractSuccessBias ?? 0.5,
      trickDifferenceWeight: persona.trickDiffBias ?? 0.5,
      trumpWastePenalty: persona.trumpWasteBias ?? 0.5,
    });
    if (endgameLead) {
      if (!(trumpSuit && opponentTrumpVoids === 2 && nonTrumpPlayable.length > 0 && endgameLead.card.suit === trumpSuit)) {
        return endgameLead.card;
      }
    }

    return chooseLeadCard(state, playerId, playable, level, style, personaId, rng, adaptiveProfile, personaOverride);
  }

  const winner = currentWinningPlay(state);
  const winningOptions = playable.filter((card) => cardBeats(card, winner.card, leadSuit, trumpSuit));
  const partnerIsWinning = teamOf(winner.playerId) === teamOf(playerId);
  const losingOptions = playable.filter((card) => !winningOptions.some((option) => option.id === card.id));
  if (partnerIsWinning) {
    const partnerProtected = chooseCardWhenPartnerWinning(
      state,
      playerId,
      playable,
      winningOptions,
      losingOptions,
      winner,
      level,
      learningSummary,
    );
    if (partnerProtected) return partnerProtected;
  }
  // AI 4.5: تشغيل حلّ نهاية الجولة في مرحلة المتابعة أيضًا عند اللطشات الأخيرة
  if (
    !partnerIsWinning
    && playable.length >= 2
    && hand.length <= 4
    && state.matchLog.tricks.length >= 9
    && (level === "خبير" || (level === "متوازن" && hand.length <= 2))
  ) {
    const endgameFollow = solveEndgame(state, playerId, level, {
      contractSuccessWeight: persona.contractSuccessBias ?? 0.5,
      trickDifferenceWeight: persona.trickDiffBias ?? 0.5,
      trumpWastePenalty: persona.trumpWasteBias ?? 0.5,
    });
    if (endgameFollow && playable.some((c) => c.id === endgameFollow.card.id)) {
      return endgameFollow.card;
    }
  }
  if (winningOptions.length > 0) {
    // تكتيك استرداد اللطش بالقطع الفوقي (Over-trumping):
    // إذا كان الخصم يتقدم بلطش مقطوع بالطرنيب، واللاعب يملك طرنيباً أعلى، يقطع بأقل طرنيب رابح لاسترداد اللطش
    if (!partnerIsWinning && trumpSuit !== null && winner.card.suit === trumpSuit && leadSuit !== trumpSuit) {
      const overTrumpOptions = winningOptions.filter((card) => card.suit === trumpSuit);
      if (overTrumpOptions.length > 0) {
        return [...overTrumpOptions].sort(byLowestRank)[0];
      }
    }

    // عند الحاجة إلى العقد أو إسقاطه، يضمن اللمّة بأقل ورقة رابحة ممكنة ويحفظ السيطرة للجولات التالية.
    const mustSecureThisTrick = posture === "urgent-attack" || posture === "make-contract" || posture === "set-pressure";
    // AI 4.0 المرحلة 2 — تكتيكات موقعية من المعرفة الظاهرة فقط:
    if (level !== "مبتدئ" && !partnerIsWinning) {
      // اليد الثانية تلعب واطي: الشخصيات الضاغطة تستمر بالضغط العالي عادة،
      // لكن فخ الاستدراج خلف صاحب الطلب يتجاوز الضغط للحفاظ على الآمرة.
      if (seatPositionInTrick(state) === 2 && !mustSecureThisTrick) {
        if (
          persona.preserveTrump &&
          trumpSuit !== null &&
          losingOptions.length > 0 &&
          winner.card.suit !== trumpSuit &&
          winner.card.rank <= 9 &&
          winningOptions.every((c) => c.suit === trumpSuit)
        ) {
          const trumpsInHand = hand.filter((c) => c.suit === trumpSuit).length;
          const cheapestTrumpWin = [...winningOptions].sort(byLowestRank)[0];
          const nonTrumpLosing = losingOptions.filter((c) => c.suit !== trumpSuit);
          if (nonTrumpLosing.length > 0 && (trumpsInHand <= 2 || cheapestTrumpWin.rank >= 11)) {
            return [...nonTrumpLosing].sort(byLowestRank)[0];
          }
        }
        const isPressure = style === "مبادر" || persona.preferWinningPressure;
        if (!isPressure || bidderActsAfter(state, playerId)) {
          const duck = secondHandLowCard(state, playerId, playable, winningOptions);
          if (duck) return duck;
        }
      }
      // اليد الثالثة تلعب عالي: تضغط بالأعلى من النوع المقاد أو تجبر الرابعة على الدفع.
      const thirdHigh = thirdHandHighCard(state, playable, winningOptions, partnerIsWinning, mustSecureThisTrick);
      if (thirdHigh) return thirdHigh;
    }
    const preferHigh = !mustSecureThisTrick && ((style === "مبادر" && level !== "مبتدئ") || persona.preferWinningPressure);
    const ordered = [...winningOptions].sort((left, right) => {
      const rankDelta = preferHigh ? right.rank - left.rank : left.rank - right.rank;
      if (rankDelta !== 0) return rankDelta;
      // المرحلة الثانية: عند تساوي الكلفة التكتيكية، نفضّل الورقة الأكثر خدمة للشريك.
      return scorePartnerCardInterest(state, playerId, right, learningSummary).score - scorePartnerCardInterest(state, playerId, left, learningSummary).score;
    });
    return ordered[0];
  }
  if (level !== "مبتدئ") {
    const signalDiscard = chooseSignalingDiscard(state, playerId, playable, level, style, trumpSuit);
    if (signalDiscard) return signalDiscard;
  }
  const followsLeadSuit = playable.some((card) => card.suit === leadSuit);
  if (followsLeadSuit) {
    // عند اتباع النوع مع العجز عن الفوز، نرمي دائمًا أدنى ورقة قانونية (لا نحرق K/Q/J/10 تحت ورقة رابحة أعلى).
    return [...playable].sort(byLowestRank)[0];
  }
  const nonTrump = trumpSuit ? playable.filter((card) => card.suit !== trumpSuit) : playable;
  const pool = nonTrump.length > 0 ? nonTrump : playable;
  if (level === "خبير") {
    // عند التطفيش نحافظ على الطرنيب والأوراق الآمرة/العالية وحراس الشايب والبنت.
    const knowledge = buildAiVisibleKnowledge(state, playerId);
    const nonControlLow = pool.filter(
      (card) => card.rank <= 11 && !isBossCard(card, knowledge) && !isKnownSuitControl(card, knowledge),
    );
    const nonControl = pool.filter(
      (card) => !isBossCard(card, knowledge) && !isKnownSuitControl(card, knowledge),
    );
    const discardCards = nonControlLow.length > 0
      ? nonControlLow
      : nonControl.length > 0
        ? nonControl
        : pool;
    const unguardsHonor = (card: Card) => {
      if (card.rank >= 12) return 0;
      const suitCards = hand.filter((c) => c.suit === card.suit);
      return suitCards.length === 2 && suitCards.some((c) => c.id !== card.id && (c.rank === 12 || c.rank === 13)) ? 1 : 0;
    };
    return [...discardCards].sort((left, right) => {
      const guardDelta = unguardsHonor(left) - unguardsHonor(right);
      if (guardDelta !== 0) return guardDelta;
      const rankDelta = left.rank - right.rank;
      if (rankDelta !== 0) return rankDelta;
      const interestDelta = scorePartnerCardInterest(state, playerId, right, learningSummary).score
        - scorePartnerCardInterest(state, playerId, left, learningSummary).score;
      if (interestDelta !== 0) return interestDelta;
      return left.suit.localeCompare(right.suit);
    })[0];
  }
  const nonTrumpFallback = persona.preserveTrump && trumpSuit ? playable.filter((c) => c.suit !== trumpSuit) : [];
  const fallbackPool = nonTrumpFallback.length > 0 ? nonTrumpFallback : playable;
  return [...fallbackPool].sort(byLowestRank)[0];
}

export function chooseAiCard(state: MatchState, playerId: 1 | 2 | 3, level: AiLevel, style: AiStyle, personaId?: AiPersonaId | string, options?: AiDecisionOptions): Card {
  const decide = () => {
    const profile = resolveAdaptiveProfile(options?.learningSummary, level, options?.adaptiveProfile);
    return chooseAiCardImpl(state, playerId, level, style, personaId, resolveAiRng(state, playerId, "card", options), profile, options?.personaOverride, options?.learningSummary);
  };
  const card = options?.recordMetrics === false ? decide() : measureAiDecision("card", decide);
  if (options?.recordDecision !== false) recordAiCardDecision(state, playerId, card);
  return card;
}
