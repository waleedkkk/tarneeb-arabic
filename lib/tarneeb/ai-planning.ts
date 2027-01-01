import { cardBeats, teamOf } from "./engine";
import { buildAiVisibleKnowledge, getAiContractPosture, getPartnerDiscardSignals, countShownVoids, type FingerprintCacheEntry } from "./ai-knowledge";
import { estimateAiDistribution, estimatePartnerSuitSupport, estimateOpponentTrumpRisk, distributionFingerprint } from "./ai-probability";
import type { Card, MatchState, Seat, Suit } from "./types";
import { SUITS } from "./types";
import { getLearningConfidence, type PlayerLearningSummary } from "./player-learning";

// ذاكرة معتقدات الشريك (B-5): بمفتاح (كائن الحالة، المقعد)، وبصمة التوزيع
// (تغطي كل مدخلات المعتقدات: المعرفة والإشارات والتوزيع والطرنيب).
// النتيجة مجمدة (مصفوفة + كل معتقد). تُستدعى عشرات المرات في القرار
// الواحد (عبر scoreLeadPlan وscorePartnerCardInterest وchooseAiPlan).
let partnerBeliefsCache = new WeakMap<object, Map<Seat, FingerprintCacheEntry<PartnerBelief[]>>>();

export type AiPlanGoal = "make-contract" | "set-contract" | "draw-trump" | "deliver-lead" | "preserve-control";

export interface PartnerBelief {
  suit: Suit;
  probabilityOfVoid: number;
  probabilityOfControl: number;
  probabilityOfTrumpSupport: number;
  preferredLead: number;
  confidence: number;
}

export interface AiShortPlan {
  goal: AiPlanGoal;
  depth: 1 | 2;
  confidence: number;
  nextSuit: Suit | null;
}

export interface PartnerCardInterest {
  /** قيمة موجبة تعني أن الورقة تخدم الشريك، وسالبة تعني أنها تضر بخطته. */
  score: number;
  protectsWinningPartner: boolean;
  avoidsUnnecessaryPartnerCut: boolean;
  deliversLead: boolean;
  preservesTrump: boolean;
  followsSignal: boolean;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function partnerSeatOf(playerId: Seat): Seat {
  return ((playerId + 2) % 4) as Seat;
}

/** يبني معتقدات احتمالية من السجل العام فقط؛ لا يقرأ يد الشريك المخفية.
 * النتيجة مخزنة ببصمة التوزيع (B-5): تُرجَع فقط عندما تطابق بصمة مدخلات
 * الحالة الحالية البصمةَ المسجلة؛ أي تغيير في الحالة يعيد الحساب.
 * والنتيجة مجمدة — والمتصلون يقرأونها فقط (chooseAiPlan ينسخ قبل الترتيب). */
export function buildPartnerBeliefs(state: MatchState, playerId: Seat): PartnerBelief[] {
  const fingerprint = distributionFingerprint(state, playerId);
  const cachedBySeat = partnerBeliefsCache.get(state as object);
  const cachedEntry = cachedBySeat?.get(playerId);
  if (cachedEntry && cachedEntry.fingerprint === fingerprint) return cachedEntry.result;
  const partner = partnerSeatOf(playerId);
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const signals = getPartnerDiscardSignals(state, playerId);
  const distribution = estimateAiDistribution(state, playerId);
  const trump = state.bidding.trumpSuit;
  const result = SUITS.map((suit) => {
    const knownVoid = knowledge.voidSuitsBySeat[partner].includes(suit);
    const signal = signals.bySuit[suit];
    const support = trump === null ? 0 : estimatePartnerSuitSupport(state, playerId, suit, distribution);
    const opponentVoids = countShownVoids(knowledge, teamOf(playerId) === 0 ? 1 : 0, suit);
    // معتقدات تقريبية (P3-6): 0.35 لتجنّب الشريك و0.08 افتراضيًا و1 لفراغ
    // مؤكد و0.78 لتحكم مشجَّع — ثوابت حدسية، غير مشتقة من الحضور الدقيق
    // exactSuitPresence (B-3). تُشتق منه عند المراجعة التالية للمعتقدات؛
    // قرار نمذجة مؤجل، لا إصلاح.
    const probabilityOfVoid = knownVoid ? 1 : signal === "avoid" ? 0.35 : 0.08;
    const probabilityOfControl = knownVoid ? 0 : signal === "encourage" ? 0.78 : clamp(0.25 + support * 0.55);
    const probabilityOfTrumpSupport = trump === null || suit === trump ? support : clamp(support * 0.8);
    const preferredLead = clamp(
      (signal === "encourage" ? 0.75 : signal === "avoid" ? 0.05 : 0.25)
      + (opponentVoids === 0 ? 0.08 : -0.08)
      + probabilityOfControl * 0.2,
    );
    const confidence = knownVoid || signal !== "neutral" ? 0.85 : 0.35;
    return { suit, probabilityOfVoid, probabilityOfControl, probabilityOfTrumpSupport, preferredLead, confidence };
  });
  Object.freeze(result);
  result.forEach((belief) => Object.freeze(belief));
  let bySeat = cachedBySeat;
  if (!bySeat) {
    bySeat = new Map<Seat, FingerprintCacheEntry<PartnerBelief[]>>();
    partnerBeliefsCache.set(state as object, bySeat);
  }
  bySeat.set(playerId, { result, fingerprint });
  return result;
}

export function clearAiPartnerBeliefsCache(): void {
  partnerBeliefsCache = new WeakMap<object, Map<Seat, FingerprintCacheEntry<PartnerBelief[]>>>();
}

/**
 * يقيس مصلحة الشريك للورقة الحالية من المعلومات الظاهرة فقط.
 * لا يقرر الورقة وحده؛ يستخدم كعامل مستقل وكاسر تعادل بعد القيود التكتيكية.
 */
export function scorePartnerCardInterest(state: MatchState, playerId: Seat, card: Card, learningSummary?: PlayerLearningSummary): PartnerCardInterest {
  const partner = partnerSeatOf(playerId);
  const partnerTeam = teamOf(partner);
  const trump = state.bidding.trumpSuit;
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const signals = getPartnerDiscardSignals(state, playerId);
  const belief = buildPartnerBeliefs(state, playerId).find((item) => item.suit === card.suit);
  const partnerIsBidder = state.bidding.highestBidder === partner;
  const signal = signals.bySuit[card.suit];
  const hasTrumpOrSun = trump !== null || state.bidding.isSun === true;
  const winner = state.trick.plays.length > 0 && state.trick.leadSuit && hasTrumpOrSun
    ? state.trick.plays.reduce((current, play) => cardBeats(play.card, current.card, state.trick.leadSuit!, trump) ? play : current)
    : null;
  const protectsWinningPartner = Boolean(winner && teamOf(winner.playerId) === partnerTeam && !cardBeats(card, winner.card, state.trick.leadSuit!, trump));
  const avoidsUnnecessaryPartnerCut = Boolean(winner && teamOf(winner.playerId) === partnerTeam && !protectsWinningPartner && trump !== null && card.suit === trump);
  const preservesTrump = Boolean(partnerIsBidder && trump && card.suit !== trump);
  const followsSignal = signal === "encourage";
  const partnerVoid = knowledge.voidSuitsBySeat[partner]?.includes(card.suit) ?? false;
  const isLeading = state.trick.plays.length === 0;
  const deliversLead = isLeading && partnerIsBidder && card.suit !== trump && (
    card.rank === 14
    || partnerVoid
    || (belief?.preferredLead ?? 0) >= 0.5
  );
  // المرحلة الرابعة: مكافأة تعلم online محدودة؛ تتأثر فقط بنتائج التعاون السابقة
  // ولا يمكنها تجاوز القيود القانونية أو قرار حماية لمّة رابحة.
  const learningConfidence = learningSummary ? getLearningConfidence(learningSummary) : 0;
  const learnedTrumpPreservationReward = learningSummary
    ? (0.35 + learningSummary.partnerTrumpPreservationRate * 0.65) * learningConfidence
    : 0;
  const learnedLeadDeliveryReward = learningSummary
    ? (0.25 + learningSummary.partnerLeadDeliveryRate * 0.45) * learningConfidence
    : 0;

  let score = 0;
  if (protectsWinningPartner) score += 2.4;
  if (avoidsUnnecessaryPartnerCut) score -= 3.2;
  if (preservesTrump) score += 0.45 + learnedTrumpPreservationReward;
  if (deliversLead) score += (card.rank === 14 ? 1.4 : 0.8) + learnedLeadDeliveryReward;
  if (belief) score += belief.preferredLead * 0.7 + belief.probabilityOfTrumpSupport * 0.25;
  if (partnerVoid && card.suit !== trump) score += 0.5;
  if (signal === "encourage") score += 1.2;
  if (signal === "avoid") score -= 1.4;
  if (winner && teamOf(winner.playerId) === partnerTeam && card.suit === trump) score -= 0.8;

  return { score, protectsWinningPartner, avoidsUnnecessaryPartnerCut, deliversLead, preservesTrump, followsSignal };
}

export function chooseAiPlan(state: MatchState, playerId: Seat): AiShortPlan {
  const posture = getAiContractPosture(state, playerId);
  const bidder = state.bidding.highestBidder;
  const team = teamOf(playerId);
  const trump = state.bidding.trumpSuit;
  const depth: 1 | 2 = state.players[playerId].hand.length <= 6 ? 2 : 1;
  let goal: AiPlanGoal;
  if (posture === "make-contract" || posture === "urgent-attack") goal = "make-contract";
  else if (posture === "set-pressure" || posture === "measured-defence") goal = "set-contract";
  else if (bidder !== null && teamOf(bidder) === team && trump !== null) goal = "draw-trump";
  else if (bidder !== null && teamOf(bidder) === team) goal = "deliver-lead";
  else goal = "preserve-control";

  const beliefs = buildPartnerBeliefs(state, playerId);
  const best = [...beliefs].sort((left, right) => right.preferredLead - left.preferredLead)[0];
  return {
    goal,
    depth,
    confidence: best?.confidence ?? 0.25,
    nextSuit: best?.suit ?? null,
  };
}

/** ترجيح صغير للخطة، يستعمل فقط لكسر التقارب ولا يتجاوز القرار التكتيكي الأساسي.
 * `riskBySuit` اختياري (B-5، P3-2): عندما يحسب المتصل خطر القطع لكل نوع
 * مرة واحدة (chooseLeadCard)، يُمرَّر هنا فلا يُعاد حساب DP لكل ورقة؛
 * وبدونه يُحسب الخطر كما كان — فالسلوك مطابق في الحالتين. */
export function scoreLeadPlan(
  state: MatchState,
  playerId: Seat,
  card: Card,
  plan = chooseAiPlan(state, playerId),
  riskBySuit?: ReadonlyMap<Suit, number>,
): number {
  const trump = state.bidding.trumpSuit;
  const beliefs = buildPartnerBeliefs(state, playerId);
  const belief = beliefs.find((item) => item.suit === card.suit)!;
  const team = teamOf(playerId);
  const opposingTeam = team === 0 ? 1 : 0;
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  // خطر القطع يعتمد على (النوع، الطرنيب) فقط (P3-2): المتصل chooseLeadCard
  // يحسبه مرة لكل نوع ويمرره عبر riskBySuit (B-5)؛ والاستدعاء المباشر
  // بلا خريطة يحسبه كما كان. التكلفة المقاسة ~0.33ms بالحالة الكثيفة
  // (تدقيق B-4 §10) قبل التخزين المؤقت.
  const opponentTrumpRisk = trump && card.suit !== trump
    ? (riskBySuit?.get(card.suit) ?? estimateOpponentTrumpRisk(state, playerId, card.suit, trump))
    : 0;

  switch (plan.goal) {
    case "make-contract":
      // وزن الخطر 0.08 هنا مقابل 3.2 في chooseLeadCard (40×) عمدًا (P3-7):
      // الخطة كاسر تعادل فقط (تُطبَّق فقط عند تقارب أفضل مرشحين ضمن 0.45)،
      // فالخطر فيها إشارة صغيرة لا عقوبة. لا تُساوى الأوزان بلا دليل.
      return belief.preferredLead * 0.16 + belief.probabilityOfControl * 0.12 - opponentTrumpRisk * 0.08;
    case "set-contract": {
      const opponentVoid = countShownVoids(knowledge, opposingTeam, card.suit);
      // إشارة معاكسة لعقوبة الفراغ الظاهر −4 في chooseLeadCard عمدًا (P3-1):
      // طبقتان تجيبان سؤالين مختلفين — العقوبة تحمي أوراقك الرابحة من القطع،
      // وهذا الفرع (هدف set-contract فقط، وفقط عند تقارب أفضل مرشحين ضمن
      // 0.45) يكافئ قيادة نوع يضطر الخصم لصرف طرنيب أو التخلص من ورقة.
      // العقوبة تهيمن (4–8 مقابل ≤0.18). لم تُوحَّد الإشارتان في B-4
      // (المرحلتان 1–2 قاستا العقوبة وأبقياها)؛ نموذج إشارة واحدة يبقى
      // قرار نمذجة مؤجلًا، لا تغيير أوزان هنا.
      return opponentVoid * 0.09 + (card.suit === trump ? -0.05 : 0) - belief.probabilityOfControl * 0.04;
    }
    case "draw-trump":
      return card.suit === trump ? 0.15 : -0.03;
    case "deliver-lead":
      return belief.preferredLead * 0.2 + belief.probabilityOfTrumpSupport * 0.05;
    case "preserve-control":
      return card.suit === trump ? -0.1 : (1 - opponentTrumpRisk) * 0.08;
  }
}
