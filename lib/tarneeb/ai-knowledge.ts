import { teamOf } from "./engine";
import type { Card, MatchState, Seat, Suit, Team } from "./types";
import { SUITS } from "./types";
import { noteAiCache } from "./ai-runtime";

const SEATS: Seat[] = [0, 1, 2, 3];
let knowledgeCache = new WeakMap<object, Map<Seat, AiVisibleKnowledge>>();

/**
 * معرفة الخصم المسموح بها فقط: أوراقه، الأوراق الظاهرة على الطاولة،
 * والاستنتاجات الحتمية من عدم اتباع النوع. لا تُقرأ أي يد خصم مخفية.
 */
export interface AiVisibleKnowledge {
  /** أوراق خرجت بالفعل وظهرت لجميع اللاعبين. */
  seenCards: Card[];
  /** أوراق الخصم نفسه إضافة إلى الأوراق الظاهرة؛ تستعمل لمعرفة السيطرة على نوع. */
  knownCards: Card[];
  /** الأنواع التي ثبت أن كل مقعد خالٍ منها. */
  voidSuitsBySeat: Record<Seat, Suit[]>;
}

export type AiContractPosture = "neutral" | "secure" | "make-contract" | "urgent-attack" | "measured-defence" | "set-pressure";

function emptyVoids(): Record<Seat, Suit[]> {
  return { 0: [], 1: [], 2: [], 3: [] };
}

function uniqueCards(cards: Card[]): Card[] {
  return [...new Map(cards.map((card) => [card.id, card])).values()];
}

function registerVoids(voidSuitsBySeat: Record<Seat, Suit[]>, plays: Array<{ playerId: Seat; card: Card }>, leadSuit: Suit | null) {
  if (!leadSuit) return;
  plays.slice(1).forEach((play) => {
    if (play.card.suit !== leadSuit && !voidSuitsBySeat[play.playerId].includes(leadSuit)) {
      voidSuitsBySeat[play.playerId].push(leadSuit);
    }
  });
}

/** يبني معرفة الخصم من السجل العام واللمّة الجارية، مع يده الخاصة فقط. */
export function buildAiVisibleKnowledge(state: MatchState, playerId: Seat): AiVisibleKnowledge {
  const cachedBySeat = knowledgeCache.get(state as object);
  const cached = cachedBySeat?.get(playerId);
  if (cached) {
    noteAiCache(true);
    return cached;
  }
  noteAiCache(false);
  const voidSuitsBySeat = emptyVoids();
  const completedPlays = state.matchLog.tricks.flatMap((trick) => {
    registerVoids(voidSuitsBySeat, trick.plays, trick.plays[0]?.card.suit ?? null);
    return trick.plays;
  });
  registerVoids(voidSuitsBySeat, state.trick.plays, state.trick.leadSuit ?? state.trick.plays[0]?.card.suit ?? null);

  const seenCards = uniqueCards([...completedPlays.map((play) => play.card), ...state.trick.plays.map((play) => play.card)]);
  const ownHand = state.players[playerId]?.hand ?? [];
  const result = { seenCards, knownCards: uniqueCards([...ownHand, ...seenCards]), voidSuitsBySeat };
  (cachedBySeat ?? new Map<Seat, AiVisibleKnowledge>()).set(playerId, result);
  if (!cachedBySeat) knowledgeCache.set(state as object, new Map([[playerId, result]]));
  return result;
}

export function clearAiKnowledgeCache(): void {
  knowledgeCache = new WeakMap<object, Map<Seat, AiVisibleKnowledge>>();
}

/** هل كل الأوراق الأعلى من الورقة معروفة للخصم بأنها خرجت أو في يده؟ */
export function isKnownSuitControl(card: Card, knowledge: AiVisibleKnowledge): boolean {
  const knownRanks = new Set(knowledge.knownCards.filter((known) => known.suit === card.suit).map((known) => known.rank));
  for (let rank = card.rank + 1; rank <= 14; rank += 1) {
    if (!knownRanks.has(rank as Card["rank"])) return false;
  }
  return true;
}

/** عدد لاعبي الفريق المقابل الذين ثبت أنهم خالون من نوع ما. */
export function countShownVoids(knowledge: AiVisibleKnowledge, team: Team, suit: Suit): number {
  return SEATS.filter((seat) => teamOf(seat) === team && knowledge.voidSuitsBySeat[seat].includes(suit)).length;
}

/**
 * يحدد أولوية الفريق من حالة العقد الحالية. هذه الأولوية لا تحتاج إلى أي ورقة مخفية.
 */
export function getAiContractPosture(state: MatchState, playerId: Seat): AiContractPosture {
  const bidder = state.bidding.highestBidder;
  const bid = state.bidding.highestBid;
  if (bidder === null || bid === null) return "neutral";

  const bidderTeam = teamOf(bidder);
  const aiTeam = teamOf(playerId);
  const completed = state.tricksWon[0] + state.tricksWon[1];
  const remaining = Math.max(0, 13 - completed);
  const contractTricksNeeded = Math.max(0, bid - state.tricksWon[bidderTeam]);

  if (aiTeam === bidderTeam) {
    if (contractTricksNeeded === 0) return "secure";
    return contractTricksNeeded / Math.max(1, remaining) >= 0.7 ? "urgent-attack" : "make-contract";
  }

  // لإسقاط العقد، يحتاج الفريق المدافع لترك الفريق الطالب دون الرقم المطلوب.
  const defensiveTricksNeeded = Math.max(0, remaining - contractTricksNeeded + 1);
  if (contractTricksNeeded > remaining || defensiveTricksNeeded === 0) return "secure";
  return defensiveTricksNeeded <= 2 ? "set-pressure" : "measured-defence";
}

/** يعيد فريق صاحب العقد إن وُجد، لتقييم مخاطر الفراغات أثناء القيادة. */
export function contractTeamOf(state: MatchState): Team | null {
  return state.bidding.highestBidder === null ? null : teamOf(state.bidding.highestBidder);
}

/** نسخة ثابتة للاختبارات وللتأكد من أن كل الأنواع ممثلة في النتيجة. */
export function emptySuitMemory(): Record<Suit, number> {
  return Object.fromEntries(SUITS.map((suit) => [suit, 0])) as Record<Suit, number>;
}

/**
 * الورقة الآمرة الحية لنوع ما: أعلى رتبة لم تظهر بعد على الطاولة.
 * تُبنى من الأوراق الظاهرة فقط (سجل اللمم واللمّة الجارية)، فتبقى عادلة
 * ولا تكشف أي يد مخفية. ترجع 1 عندما تكون كل أوراق النوع قد لُعبت.
 */
export function getActiveBossCard(seenCards: Card[], suit: Suit): number {
  const seenRanks = new Set(seenCards.filter((seen) => seen.suit === suit).map((seen) => seen.rank));
  for (let rank = 14; rank >= 2; rank -= 1) {
    if (!seenRanks.has(rank as Card["rank"])) return rank;
  }
  return 1;
}

/** الورقة الآمرة الحية لكل نوع دفعة واحدة، للاستعمال في تقييم القيادة. */
export function getActiveBossCards(seenCards: Card[]): Record<Suit, number> {
  return Object.fromEntries(SUITS.map((suit) => [suit, getActiveBossCard(seenCards, suit)])) as Record<Suit, number>;
}

/**
 * هل الورقة هي الأعلى المتبقية في نوعها من منظور الخصم؟
 * تتحقق فقط مما يعرفه الخصم: كل رتبة أعلى إما خرجت (ظاهرة للجميع)
 * أو في يده الخاصة. لا تقرأ أي يد مخفية.
 */
export function isBossCard(card: Card, knowledge: AiVisibleKnowledge): boolean {
  return isKnownSuitControl(card, knowledge);
}

/** إشارة الشريك من التطفيش في نوع واحد: تشجيع على القيادة أو تجنبها أو حياد. */
export type PartnerSuitSignal = "encourage" | "avoid" | "neutral";

export interface PartnerDiscardSignals {
  /** أنواع رمى فيها الشريك ورقة متوسطة/عالية (يملك تحكمًا — شجّع القيادة له). */
  encourage: Suit[];
  /** أنواع رمى فيها الشريك ورقة منخفضة جدًا (ضعيف — تجنّب القيادة له). */
  avoid: Suit[];
  /** الإشارة لكل نوع دفعة واحدة. */
  bySuit: Record<Suit, PartnerSuitSignal>;
}

/**
 * قراءة إشارات الشريك عند التطفيش (AI 4.0 المرحلة 3):
 * عندما يعجز الشريك عن اتباع النوع المقاد ولا يقطع بالطرنيب، بل يرمي ورقة من
 * نوع آخر، تُقرأ نيته من رتبتها: ورقة منخفضة جدًا (2-4) تعني ضعفًا في ذلك
 * النوع وعدم رغبة في قيادته له، وورقة متوسطة/عالية (10+) تعني تحكمًا فيه.
 * تُبنى من سجل اللمم العام والطرنيب المعلن فقط — لا تكشف أي يد مخفية.
 * عند تعدد التطفيش في النوع نفسه، تُعتمد الأحدث (النية الأخيرة).
 */
export function getPartnerDiscardSignals(state: MatchState, playerId: Seat): PartnerDiscardSignals {
  const partner = ((playerId + 2) % 4) as Seat;
  const trump = state.bidding.trumpSuit;
  const lastDiscardRankBySuit = new Map<Suit, number>();

  state.matchLog.tricks.forEach((entry) => {
    const leadSuit = entry.plays[0]?.card.suit ?? null;
    if (!leadSuit) return;
    const partnerPlay = entry.plays.find((play) => play.playerId === partner);
    if (!partnerPlay) return;
    const discard = partnerPlay.card;
    // التطفيش فقط: لا اتباع للنوع المقاد ولا قطع بالطرنيب.
    if (discard.suit === leadSuit) return;
    if (trump !== null && discard.suit === trump) return;
    lastDiscardRankBySuit.set(discard.suit, discard.rank);
  });

  const bySuit = Object.fromEntries(SUITS.map((suit) => {
    const rank = lastDiscardRankBySuit.get(suit);
    const signal: PartnerSuitSignal = rank === undefined ? "neutral" : rank <= 4 ? "avoid" : rank >= 10 ? "encourage" : "neutral";
    return [suit, signal];
  })) as Record<Suit, PartnerSuitSignal>;

  return {
    encourage: SUITS.filter((suit) => bySuit[suit] === "encourage"),
    avoid: SUITS.filter((suit) => bySuit[suit] === "avoid"),
    bySuit,
  };
}
