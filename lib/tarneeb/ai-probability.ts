import { createDeck, teamOf } from "./engine";
import { buildAiVisibleKnowledge } from "./ai-knowledge";
import type { Card, MatchState, Seat, Suit } from "./types";
import { SUITS } from "./types";
import { noteAiCache } from "./ai-runtime";

const SEATS: Seat[] = [0, 1, 2, 3];
let distributionCache = new WeakMap<object, Map<Seat, AiDistributionEstimate>>();

export interface AiDistributionEstimate {
  /** الأوراق التي لا يملك AI معلومات مؤكدة عنها؛ لا تُستمد من أيدي الخصوم. */
  unseenCards: Card[];
  /** احتمال أن يملك مقعد ما ورقة واحدة على الأقل من النوع. */
  suitPresenceBySeat: Record<Seat, Record<Suit, number>>;
  /** العدد المتوقع من أوراق كل نوع لدى المقعد، بعد تطبيق قيود الفراغ المعروفة. */
  expectedSuitCardsBySeat: Record<Seat, Record<Suit, number>>;
  /** احتمال أن يملك المقعد آص النوع (عندما لم يظهر بعد)، بعد دمج استدلال المزايدة. */
  acePresenceBySeat: Record<Seat, Record<Suit, number>>;
}

/** استدلال المزايدة الظاهر: صاحب أعلى طلب والممررون، من السجل العام فقط. */
export interface AiBiddingInference {
  bidder: Seat | null;
  highestBid: number | null;
  trumpSuit: Suit | null;
  passers: Seat[];
}

/** أقل طول طرنيب يُفترض في يد صاحب الطلب عند المزايدة (بأيدٍ كاملة). */
const MIN_BIDDER_TRUMP_FULL_HAND = 5;
/** أوزان استدلال الآصات: طرنيب صاحب الطلب، آص خارجي له، والممررين. */
const BIDDER_TRUMP_ACE_WEIGHT = 1.6;
const BIDDER_OUTSIDE_ACE_WEIGHT = 1.25;
const PASSER_ACE_WEIGHT = 0.5;

function emptySuitRecord(): Record<Suit, number> {
  return Object.fromEntries(SUITS.map((suit) => [suit, 0])) as Record<Suit, number>;
}

function emptySeatSuitRecord(): Record<Seat, Record<Suit, number>> {
  return { 0: emptySuitRecord(), 1: emptySuitRecord(), 2: emptySuitRecord(), 3: emptySuitRecord() };
}

function clampProbability(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** مقعد الشريك ثابت في لعبة الفرق ذات المقاعد الأربعة. */
export function aiPartnerSeat(playerId: Seat): Seat {
  return ((playerId + 2) % 4) as Seat;
}

/**
 * يستنتج قيود المزايدة من السجل العام فقط: صاحب أعلى طلب والمقاعد التي مررت.
 * المصدر الأساسي سجل المزايدة الدائم (`matchLog.bids`) لأنه يبقى متاحًا أثناء اللعب،
 * مع رجوع لحالة المزايدة الجارية عندما لا يوجد سجل بعد. لا يقرأ أي يد مخفية.
 */
export function inferBiddingConstraints(state: MatchState): AiBiddingInference {
  const trumpSuit = state.bidding.trumpSuit;
  const tableEntries = state.bidding.bids.map((entry) => ({ playerId: entry.playerId, bid: entry.bid }));
  const entries = state.matchLog.bids.length > 0 ? state.matchLog.bids : tableEntries;

  let bidder: Seat | null = null;
  let highestBid: number | null = null;
  const bidSeats = new Set<Seat>();
  const passSeats = new Set<Seat>();
  entries.forEach((entry) => {
    if (entry.bid === null) {
      passSeats.add(entry.playerId);
    } else {
      bidSeats.add(entry.playerId);
      if (highestBid === null || entry.bid > highestBid) {
        highestBid = entry.bid;
        bidder = entry.playerId;
      }
    }
  });
  if (bidder === null && state.bidding.highestBidder !== null) {
    bidder = state.bidding.highestBidder;
    highestBid = state.bidding.highestBid;
  }
  const passers = SEATS.filter((seat) => passSeats.has(seat) && !bidSeats.has(seat));
  return { bidder, highestBid, trumpSuit, passers };
}

/**
 * يقدر توزيع الأوراق غير المرئية عبر اليد الخاصة، سجل اللمم، وعدد أوراق المقاعد فقط.
 * لا يقرأ هذا الملف `hand` لأي مقعد آخر، لذلك يبقى عادلاً حتى عندما تكون أيدي الخصوم موجودة
 * محلياً في حالة محرك اللعبة.
 *
 * يدمج استدلال المزايدة (AI 4.0 المرحلة 1): صاحب الطلب يُفترض أنه يملك كثافة طرنيب
 * لا تقل عن طول المزايدة النموذجي (5 بأيدٍ كاملة، يتناسب مع الأوراق المتبقية)،
 * والممررون تُخفض احتمالية امتلاكهم للآصات.
 */
export function estimateAiDistribution(state: MatchState, playerId: Seat): AiDistributionEstimate {
  const cachedBySeat = distributionCache.get(state as object);
  const cached = cachedBySeat?.get(playerId);
  if (cached) {
    noteAiCache(true);
    return cached;
  }
  noteAiCache(false);
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const knownIds = new Set(knowledge.knownCards.map((card) => card.id));
  const unseenCards = createDeck().filter((card) => !knownIds.has(card.id));
  const suitPresenceBySeat = emptySeatSuitRecord();
  const expectedSuitCardsBySeat = emptySeatSuitRecord();

  SUITS.forEach((suit) => {
    const unseenSuitCount = unseenCards.filter((card) => card.suit === suit).length;
    const eligibleSeats = SEATS.filter((seat) =>
      seat !== playerId
      && state.players[seat]?.handCount > 0
      && !knowledge.voidSuitsBySeat[seat].includes(suit),
    );
    const eligibleSlots = eligibleSeats.reduce<number>((total, seat) => total + state.players[seat].handCount, 0);

    eligibleSeats.forEach((seat) => {
      const handCount = state.players[seat].handCount;
      const expected = eligibleSlots === 0 ? 0 : unseenSuitCount * handCount / eligibleSlots;
      expectedSuitCardsBySeat[seat][suit] = expected;
      // تقريب بواسون ثابت: تحويل العدد المتوقع إلى احتمال امتلاك ورقة واحدة على الأقل.
      suitPresenceBySeat[seat][suit] = clampProbability(1 - Math.exp(-expected));
    });
  });

  applyBidderTrumpDensity(state, playerId, knowledge, unseenCards, suitPresenceBySeat, expectedSuitCardsBySeat);
  const acePresenceBySeat = estimateAcePresence(state, playerId, knowledge, unseenCards, expectedSuitCardsBySeat);

  const result = { unseenCards, suitPresenceBySeat, expectedSuitCardsBySeat, acePresenceBySeat };
  (cachedBySeat ?? new Map<Seat, AiDistributionEstimate>()).set(playerId, result);
  if (!cachedBySeat) distributionCache.set(state as object, new Map([[playerId, result]]));
  return result;
}

export function clearAiDistributionCache(): void {
  distributionCache = new WeakMap<object, Map<Seat, AiDistributionEstimate>>();
}

/**
 * كثافة طرنيب صاحب الطلب: يرفع العدد المتوقع لطرنيب صاحب الطلب إلى حد أدنى
 * يتناسب مع أوراقه المتبقية، ثم يعيد توزيع باقي الطرنيب غير المرئي على المقاعد
 * المؤهلة الأخرى حفاظًا على مجموع النوع. يستعمل الطرنيب المعلن وسجل المزايدة فقط.
 */
function applyBidderTrumpDensity(
  state: MatchState,
  playerId: Seat,
  knowledge: ReturnType<typeof buildAiVisibleKnowledge>,
  unseenCards: Card[],
  suitPresenceBySeat: Record<Seat, Record<Suit, number>>,
  expectedSuitCardsBySeat: Record<Seat, Record<Suit, number>>,
): void {
  const inference = inferBiddingConstraints(state);
  const bidder = inference.bidder;
  const trump = inference.trumpSuit;
  if (bidder === null || trump === null || bidder === playerId) return;
  const bidderHandCount = state.players[bidder]?.handCount ?? 0;
  if (bidderHandCount <= 0 || knowledge.voidSuitsBySeat[bidder].includes(trump)) return;

  const unseenTrump = unseenCards.filter((card) => card.suit === trump).length;
  const floor = Math.min(unseenTrump, bidderHandCount, MIN_BIDDER_TRUMP_FULL_HAND * bidderHandCount / 13);
  if (floor <= expectedSuitCardsBySeat[bidder][trump]) return;

  expectedSuitCardsBySeat[bidder][trump] = floor;
  suitPresenceBySeat[bidder][trump] = clampProbability(1 - Math.exp(-floor));

  const others = SEATS.filter((seat) =>
    seat !== playerId
    && seat !== bidder
    && (state.players[seat]?.handCount ?? 0) > 0
    && !knowledge.voidSuitsBySeat[seat].includes(trump),
  );
  const otherSlots = others.reduce<number>((total, seat) => total + state.players[seat].handCount, 0);
  const remaining = Math.max(0, unseenTrump - floor);
  others.forEach((seat) => {
    const expected = otherSlots === 0 ? 0 : remaining * state.players[seat].handCount / otherSlots;
    expectedSuitCardsBySeat[seat][trump] = expected;
    suitPresenceBySeat[seat][trump] = clampProbability(1 - Math.exp(-expected));
  });
}

/**
 * احتمال امتلاك كل مقعد لآص كل نوع لم يظهر بعد. يوزع الآص غير المرئي بين المقاعد
 * المؤهلة بنسبة أعدادها المتوقعة، مع ترجيح صاحب الطلب (آص الطرنيب ثم الخارجي)
 * وتخفيض الممررين. الآص الظاهر (في اليد أو على الطاولة) احتمال صفر للجميع.
 */
function estimateAcePresence(
  state: MatchState,
  playerId: Seat,
  knowledge: ReturnType<typeof buildAiVisibleKnowledge>,
  unseenCards: Card[],
  expectedSuitCardsBySeat: Record<Seat, Record<Suit, number>>,
): Record<Seat, Record<Suit, number>> {
  const acePresenceBySeat = emptySeatSuitRecord();
  const inference = inferBiddingConstraints(state);
  const passerSet = new Set<Seat>(inference.passers);
  const unseenIds = new Set(unseenCards.map((card) => card.id));

  SUITS.forEach((suit) => {
    if (!unseenIds.has(`${suit}-14`)) return;
    const weights: Record<Seat, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
    SEATS.forEach((seat) => {
      if (seat === playerId || (state.players[seat]?.handCount ?? 0) <= 0) return;
      if (knowledge.voidSuitsBySeat[seat].includes(suit)) return;
      let weight = expectedSuitCardsBySeat[seat][suit];
      if (passerSet.has(seat)) weight *= PASSER_ACE_WEIGHT;
      if (inference.bidder === seat && inference.trumpSuit !== null) {
        weight *= suit === inference.trumpSuit ? BIDDER_TRUMP_ACE_WEIGHT : BIDDER_OUTSIDE_ACE_WEIGHT;
      }
      weights[seat] = weight;
    });
    const total = SEATS.reduce<number>((sum, seat) => sum + weights[seat], 0);
    if (total <= 0) return;
    SEATS.forEach((seat) => {
      acePresenceBySeat[seat][suit] = clampProbability(weights[seat] / total);
    });
  });

  return acePresenceBySeat;
}

/** احتمال أن يستطيع خصم واحد أو أكثر قطع قيادة من نوع آخر بالطرنيب. */
export function estimateOpponentTrumpRisk(
  state: MatchState,
  playerId: Seat,
  leadSuit: Suit,
  trumpSuit: Suit,
  estimate = estimateAiDistribution(state, playerId),
): number {
  if (leadSuit === trumpSuit) return 0;
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const opposingTeam = teamOf(playerId) === 0 ? 1 : 0;
  const voidOpponents = SEATS.filter((seat) =>
    teamOf(seat) === opposingTeam && knowledge.voidSuitsBySeat[seat].includes(leadSuit),
  );
  return clampProbability(1 - voidOpponents.reduce<number>(
    (noTrumpChance, seat) => noTrumpChance * (1 - estimate.suitPresenceBySeat[seat][trumpSuit]),
    1,
  ));
}

/** مقدار ثقة AI بأن شريكه يستطيع اتباع نوع القيادة والمشاركة في اللمّة. */
export function estimatePartnerSuitSupport(
  state: MatchState,
  playerId: Seat,
  suit: Suit,
  estimate = estimateAiDistribution(state, playerId),
): number {
  return estimate.suitPresenceBySeat[aiPartnerSeat(playerId)][suit];
}
