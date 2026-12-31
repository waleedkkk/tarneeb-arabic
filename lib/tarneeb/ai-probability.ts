import { createDeck, teamOf } from "./engine";
import { buildAiVisibleKnowledge, knowledgeFingerprint, type FingerprintCacheEntry } from "./ai-knowledge";
import type { Card, MatchState, Seat, Suit } from "./types";
import { SUITS } from "./types";
import { noteAiCache } from "./ai-runtime";

const SEATS: Seat[] = [0, 1, 2, 3];
// ذاكرة توزيع بمفتاح كائن الحالة (P3-9، B-5): كل مدخل يحمل بصمة محتوى
// تُتحقق عند كل إصابة؛ والنتائج مجمدة فلا يستطيع أي مستدعٍ تعديل القيم
// المخزنة. صلاحية النتيجة = مساواة البصمة فقط، لا هوية الكائن وحدها.
let distributionCache = new WeakMap<object, Map<Seat, FingerprintCacheEntry<AiDistributionEstimate>>>();

/** بصمة مدخلات estimateAiDistribution بالضبط: بصمة المعرفة (السجل + اليد)
 *  + أحجام أيدي كل المقاعد + المزايدة (سجل المزايدة الدائم وحالة الطاولة
 *  وصاحب أعلى طلب والطرنيب). المعرفة نفسها تُتحقق ببصمتها داخل
 *  buildAiVisibleKnowledge عند الحساب، لكن الإصابة هنا لا تناديها أصلًا،
 *  فتغطي هذه البصمة مدخلاتها أيضًا. مصدَّرة لـ buildPartnerBeliefs
 *  (ai-planning.ts): المعتقدات تقرأ المعرفة والإشارات والتوزيع والطرنيب
 *  فقط — وكلها مغطاة هنا. */
export function distributionFingerprint(state: MatchState, playerId: Seat): string {
  const handCounts = SEATS.map((seat) => state.players[seat]?.handCount ?? -1).join(",");
  const logBids = state.matchLog.bids.map((entry) => `${entry.playerId}:${entry.bid ?? "x"}`).join(",");
  const tableBids = state.bidding.bids.map((entry) => `${entry.playerId}:${entry.bid ?? "x"}`).join(",");
  return `${knowledgeFingerprint(state, playerId)}#C${handCounts}`
    + `#B${logBids}#T${tableBids}`
    + `#${state.bidding.highestBidder ?? "x"}:${state.bidding.highestBid ?? "x"}:${state.bidding.trumpSuit ?? "x"}`;
}

/** يجمد نتيجة توزيع مخزنة (السجلات والمصفوفات)، بلا تجميد أوراق اللعب
 *  نفسها (مشتركة مع الحالة — لا تُعدَّل أبدًا في lib/). */
function freezeDistributionResult(result: AiDistributionEstimate): void {
  Object.freeze(result);
  Object.freeze(result.unseenCards);
  Object.freeze(result.suitPresenceBySeat);
  Object.freeze(result.expectedSuitCardsBySeat);
  Object.freeze(result.acePresenceBySeat);
  SEATS.forEach((seat) => {
    Object.freeze(result.suitPresenceBySeat[seat]);
    Object.freeze(result.expectedSuitCardsBySeat[seat]);
    Object.freeze(result.acePresenceBySeat[seat]);
  });
}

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

/** معاملات ثنائية C(n,k) حتى 52 (مثلث باسكال؛ كل قيمة صحيحة < 2^53 فدقيقة تمامًا). */
const BINOMIALS: number[][] = (() => {
  const table: number[][] = [[1]];
  for (let n = 1; n <= 52; n += 1) {
    const row: number[] = [1];
    for (let k = 1; k < n; k += 1) row.push(table[n - 1][k - 1] + table[n - 1][k]);
    row.push(1);
    table.push(row);
  }
  return table;
})();

function binom(n: number, k: number): number {
  if (n < 0 || k < 0 || k > n) return 0;
  return BINOMIALS[n][k];
}

/**
 * يعدد كل تقسيمات `n` ورقة على 3 مقاعد بسعات `caps` وأهلية `eligible`
 * (المقعد غير المؤهل يأخذ 0 حتمًا)، ويستدعي `fn` لكل تقسيم (k0, k1, k2).
 */
function forEachSplit(
  n: number,
  caps: readonly [number, number, number],
  eligible: readonly [boolean, boolean, boolean],
  fn: (k0: number, k1: number, k2: number) => void,
): void {
  const k0Min = eligible[0] ? Math.max(0, n - caps[1] - caps[2]) : 0;
  const k0Max = eligible[0] ? Math.min(n, caps[0]) : 0;
  for (let k0 = k0Min; k0 <= k0Max; k0 += 1) {
    const rest1 = n - k0;
    const k1Min = eligible[1] ? Math.max(0, rest1 - caps[2]) : 0;
    const k1Max = eligible[1] ? Math.min(rest1, caps[1]) : 0;
    for (let k1 = k1Min; k1 <= k1Max; k1 += 1) {
      const k2 = rest1 - k1;
      if (k2 < 0 || k2 > caps[2]) continue;
      if (!eligible[2] && k2 !== 0) continue;
      fn(k0, k1, k2);
    }
  }
}

/**
 * احتمال الحضور الدقيق فوق الهندسي (B-3، P1-3 الطبقة 1): احتمال أن يملك مقعد
 * ورقة واحدة على الأقل من نوع ما، عندما تنتشر أوراق النوع غير المرئية بانتظام
 * على الحصص المؤهلة لذلك النوع. P = 1 − C(E−h, K)/C(E, K) حيث E الحصص
 * المؤهلة، وh حجم يد المقعد، وK أوراق النوع غير المرئية — محسوبة عبر
 * probZeroOfKind المثبت دقته (Batch 1، المرحلة 5).
 *
 * ملاحظة تسمية: صيغة المهمة «1 − C(E−h, K)/C(E, K)» مع E الحصص المؤهلة
 * هي نفسها O4 في تقرير التدقيق (§3.4)؛ وبالتناظر فوق الهندسي لا يغيّر
 * تبديل h وK القيمة. أما قراءة E على أنه «كل الأوراق غير المرئية المؤهلة
 * للمقعد» (نموذج مختلف: يد المقعد عينة عشوائية من الأوراق المؤهلة) فهي
 * مرفوضة رياضيًا: تفشل في حالة المقعد المؤهل الوحيد (تعطي 0.25 بينما
 * الحقيقة 1.0 لأن الورقة لا تستطيع الذهاب لغيره) — وهذه الحالة بالذات
 * اختبار انحدار إلزامي في المهمة. انظر تقرير الإصلاح §2.3.
 *
 * الحالات الحدية: E ≤ 0 أو h ≤ 0 أو K ≤ 0 ← 0؛ وK > E حالة مستحيلة
 * (أوراق النوع تتجاوز الحصص المؤهلة) ← 1 لأن كل حصة مؤهلة تحمل ورقة نوع.
 */
function exactSuitPresence(eligibleSlots: number, handCount: number, unseenSuitCount: number): number {
  if (eligibleSlots <= 0 || handCount <= 0 || unseenSuitCount <= 0) return 0;
  if (unseenSuitCount > eligibleSlots) return 1;
  return clampProbability(1 - probZeroOfKind(eligibleSlots, handCount, unseenSuitCount));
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
  // B-5: النتيجة مخزنة ببصمة محتوى تُتحقق عند كل إصابة؛ أي تعديل موضعي
  // للحالة بعد التخزين يُكتشف فيُعاد الحساب. والنتيجة مجمدة.
  const fingerprint = distributionFingerprint(state, playerId);
  const cachedBySeat = distributionCache.get(state as object);
  const cachedEntry = cachedBySeat?.get(playerId);
  if (cachedEntry && cachedEntry.fingerprint === fingerprint) {
    noteAiCache(true);
    return cachedEntry.result;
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
      // احتمال الحضور الدقيق فوق الهندسي (B-3، P1-3 الطبقة 1): 1 − C(E−h,K)/C(E,K)
      // بدل تقريب بواسون 1 − exp(−expected) الذي كان يعطي 0.6321 بدل 1.0
      // للمقعد المؤهل الوحيد. يبقى `expected` للعدد المتوقع وأوزان الآصات.
      suitPresenceBySeat[seat][suit] = exactSuitPresence(eligibleSlots, handCount, unseenSuitCount);
    });
  });

  applyBidderTrumpDensity(state, playerId, knowledge, unseenCards, expectedSuitCardsBySeat);
  const acePresenceBySeat = estimateAcePresence(state, playerId, knowledge, unseenCards, expectedSuitCardsBySeat);

  const result = { unseenCards, suitPresenceBySeat, expectedSuitCardsBySeat, acePresenceBySeat };
  // B-5: تجميد النتيجة قبل التخزين، وتخزين بخريطة واحدة لا خريطتين
  // مؤقتتين كما كان (نفس السلوك، بلا قمامة).
  freezeDistributionResult(result);
  let bySeat = cachedBySeat;
  if (!bySeat) {
    bySeat = new Map<Seat, FingerprintCacheEntry<AiDistributionEstimate>>();
    distributionCache.set(state as object, bySeat);
  }
  bySeat.set(playerId, { result, fingerprint });
  return result;
}

export function clearAiDistributionCache(): void {
  distributionCache = new WeakMap<object, Map<Seat, FingerprintCacheEntry<AiDistributionEstimate>>>();
}

/**
 * كثافة طرنيب صاحب الطلب: يرفع العدد المتوقع لطرنيب صاحب الطلب إلى حد أدنى
 * يتناسب مع أوراقه المتبقية، ثم يعيد توزيع باقي الطرنيب غير المرئي على المقاعد
 * المؤهلة الأخرى حفاظًا على مجموع النوع. يستعمل الطرنيب المعلن وسجل المزايدة فقط.
 *
 * ملاحظة (B-3): الحد الأدنى يضبط `expected` فقط (وأوزان الآصات عبره)؛ أما
 * احتمال الحضور فيبقى القيمة الدقيقة فوق الهندسية من الحلقة الرئيسية ولا
 * يُعاد ضبطه هنا — صيغة بواسون القديمة 1 − exp(−floor) كانت تخلط توقعًا
 * استدلاليًا (الحد الأدنى) باحتمال، فأُزيلت. حضور طرنيب صاحب الطلب الواعي
 * للمزايدة يحتاج نموذجًا شرطيًا مبدئيًا، وهو عمل لاحق لا هذه المرحلة.
 */
function applyBidderTrumpDensity(
  state: MatchState,
  playerId: Seat,
  knowledge: ReturnType<typeof buildAiVisibleKnowledge>,
  unseenCards: Card[],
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

/**
 * احتمال ألا تحتوي يد من `hand` ورقة مسحوبة من `total` ورقة غير مرئية على أي
 * ورقة من نوع يضم `kind` ورقة غير مرئية (توزيع فوق هندسي دقيق على الحصص
 * المتبقية، بلا تقريب بواسون). حاصل ضرب كسور متتالية مستقر عدديًا.
 * يعيد 1 عندما لا توجد أوراق من النوع أصلًا، و0 عندما تستحيل اليد بلا نوع.
 * مصدَّرة للاختبارات المباشرة (Batch 1، المرحلة 5)؛ الصيغة:
 * P(X=0) = C(total-kind, hand) / C(total, hand).
 * عقد الإدخال (P3-3): بلا تحقق — يد NaN تعيد 1 بصمت (الحلقة لا تدور)،
 * ويد كسرية 2.5 تدور 3 مرات (i=0,1,2)، ويد سالبة تعيد 1. كل المستدعين
 * الحاليين يمررون أعدادًا صحيحة (مُتحقق بالتدقيق)؛ الحراسة الدفاعية مؤجلة.
 */
export function probZeroOfKind(total: number, kind: number, hand: number): number {
  if (hand <= 0 || kind <= 0) { return 1; }
  if (total - kind < hand) { return 0; }
  let probability = 1;
  for (let i = 0; i < hand; i += 1) {
    probability *= (total - kind - i) / (total - i);
    if (probability === 0) { return 0; }
  }
  return probability;
}

/**
 * الحساب المشترك الدقيق لخطر القطع بالطرنيب (B-3، P1-1/P1-2).
 *
 * يعيد P(خصم واحد على الأقل يقطع القيادة بالطرنيب) مشروطًا بمصفوفة الفراغات
 * الكاملة (كل المقاعد × كل الأنواع) وبأحجام الأيدي المتبقية، بلا أي افتراض
 * استقلال: التوزيع المشترك لأوراق غير المرئية على المقاعد الثلاثة يُحسب
 * ببرمجة ديناميكية فوق هندسية متعددة المتغيرات — نفس توزيع DP المستقل في
 * tests/batch1-trump-risk.test.ts (المثبت مقابل تعداد حرفي على 9 حالات)،
 * معاد تنظيمه: خطوة مدمجة للقيادة+الطرنيب من الحالة الابتدائية الوحيدة،
 * ثم جمع الأعلام وحساب إكمال الأنواع المتبقية بقيمتين (بلا قطع / الكل).
 * خطوة الإكمال تُتخطى تمامًا عندما لا يقيّد أي فراغٍ الأنواع المتبقية
 * (كل إكمال صالح حينها، فالنسبة لا تتغير) — وهذا هو الحال الشائع.
 *
 * يعيد NaN عندما لا يوجد أي توزيع صالح (حالة مستحيلة: أوراق غير مرئية
 * أكثر من الحصص، أو نوع لا تستطيع أي حصص مؤهلة استيعابه)؛ عندها يرجع
 * المستدعي للتقريب القديم (انظر approximateOpponentTrumpRisk).
 *
 * التحقق: مقابل التعداد الحرفي أقصى فرق < 1e-9 على الحالات الصغيرة،
 * ومقابل DP المستقل أقصى فرق < 1e-6 على بطارية الحالات العشوائية —
 * انظر tests/batch1-probability-fixes.test.ts والتقرير.
 */
interface TrumpRiskDealInputs {
  /** عدد الأوراق غير المرئية لكل نوع. */
  unseenBySuit: Record<Suit, number>;
  /** الحصص المتبقية للمقاعد الثلاثة غير AI، بترتيب المقاعد. */
  slots: readonly [number, number, number];
  /** الفراغات المعروفة لكل مقعد من الثلاثة. */
  voids: readonly ReadonlySet<Suit>[];
  /** مؤشرا الخصمين داخل المقاعد الثلاثة. */
  opponentIdx: readonly [number, number];
  leadSuit: Suit;
  trumpSuit: Suit;
}

function exactOpponentTrumpRisk(inputs: TrumpRiskDealInputs): number {
  const { unseenBySuit, slots, voids, opponentIdx, leadSuit, trumpSuit } = inputs;
  const otherSuits = SUITS.filter((s) => s !== leadSuit && s !== trumpSuit);
  const totalSlots = slots[0] + slots[1] + slots[2];
  const totalUnseen = SUITS.reduce((sum, s) => sum + unseenBySuit[s], 0);
  if (totalSlots === 0) return totalUnseen === 0 ? 0 : NaN;
  if (totalUnseen > totalSlots) return NaN;
  // حراسة دفاعية لمفتاح أساس 14 (P3-8) وجدول BINOMIALS حتى 52:
  // في المحرك الحقيقي handCount ≤ 13 دائمًا، لكن أي حالة اصطناعية شاذة
  // تتجاوز ذلك تعود NaN فتسقط بأمان للتقريب البديل بدل تصادم المفاتيح أو خطأ فهرسة.
  if (totalSlots > 52 || slots[0] > 13 || slots[1] > 13 || slots[2] > 13) return NaN;
  const leadCount = unseenBySuit[leadSuit];
  const trumpCount = unseenBySuit[trumpSuit];
  const keyOf = (r0: number, r1: number, r2: number): number => (r0 * 14 + r1) * 14 + r2;
  const eligibleFor = (suit: Suit): [boolean, boolean, boolean] => [
    !voids[0].has(suit), !voids[1].has(suit), !voids[2].has(suit),
  ];
  // dp: مفتاح الحصص المتبقية -> [احتمال بلا قطع، احتمال كل التوزيعات]
  let dp = new Map<number, [number, number]>();
  const leadEligible = eligibleFor(leadSuit);
  const trumpEligible = eligibleFor(trumpSuit);
  forEachSplit(leadCount, slots, leadEligible, (l0, l1, l2) => {
    const wLead = (binom(slots[0], l0) * binom(slots[1], l1) * binom(slots[2], l2)) / binom(totalSlots, leadCount);
    if (wLead === 0) return;
    const afterLead: [number, number, number] = [slots[0] - l0, slots[1] - l1, slots[2] - l2];
    const totalAfterLead = totalSlots - leadCount;
    const leadGot = [l0, l1, l2];
    forEachSplit(trumpCount, afterLead, trumpEligible, (t0, t1, t2) => {
      const wTrump = (binom(afterLead[0], t0) * binom(afterLead[1], t1) * binom(afterLead[2], t2)) / binom(totalAfterLead, trumpCount);
      const w = wLead * wTrump;
      if (w === 0) return;
      const trumpGot = [t0, t1, t2];
      let noCut = true;
      for (const oi of opponentIdx) {
        if (leadGot[oi] === 0 && trumpGot[oi] > 0) { noCut = false; break; }
      }
      const key = keyOf(afterLead[0] - t0, afterLead[1] - t1, afterLead[2] - t2);
      const entry = dp.get(key) ?? [0, 0];
      entry[1] += w;
      if (noCut) entry[0] += w;
      dp.set(key, entry);
    });
  });
  if (dp.size === 0) return NaN;
  // إكمال الأنواع المتبقية يلزم فقط عندما يقيد فراغٌ إكمالًا ما؛ وإلا فكل
  // إكمال صالح والنسبة بعد القيادة+الطرنيب هي النتيجة النهائية.
  const needsCompletion = otherSuits.some(
    (suit) => unseenBySuit[suit] > 0 && slots.some((s, i) => s > 0 && voids[i].has(suit)),
  );
  if (needsCompletion) {
    for (const suit of otherSuits) {
      const u = unseenBySuit[suit];
      if (u === 0) continue;
      const eligible = eligibleFor(suit);
      const next = new Map<number, [number, number]>();
      for (const [key, pair] of dp) {
        const r2 = key % 14;
        const r1 = Math.floor(key / 14) % 14;
        const r0 = Math.floor(key / 196);
        const total = r0 + r1 + r2;
        forEachSplit(u, [r0, r1, r2], eligible, (k0, k1, k2) => {
          const w = (binom(r0, k0) * binom(r1, k1) * binom(r2, k2)) / binom(total, u);
          if (w === 0) return;
          const nk = keyOf(r0 - k0, r1 - k1, r2 - k2);
          const entry = next.get(nk) ?? [0, 0];
          entry[0] += pair[0] * w;
          entry[1] += pair[1] * w;
          next.set(nk, entry);
        });
      }
      dp = next;
      if (dp.size === 0) return NaN;
    }
  }
  let numerator = 0;
  let denominator = 0;
  for (const [pNoCut, pAll] of dp.values()) {
    numerator += pNoCut;
    denominator += pAll;
  }
  if (denominator === 0 || !Number.isFinite(denominator) || !Number.isFinite(numerator)) return NaN;
  return 1 - numerator / denominator;
}

/**
 * تقريب الاستقلال القديم لكل خصم على حدة (Batch 1): احتمال القطع =
 * احتمال الفراغ من نوع القيادة × احتمال امتلاك طرنيب بشرط ذلك الفراغ،
 * والخصمان يُجمعان بافتراض الاستقلال. يُستعمل فقط عندما يكون الحساب
 * الدقيق غير معرّف — أي عندما لا يوجد أي توزيع صالح يطابق الفراغات
 * المعروفة وأحجام الأيدي (حالة مستحيلة لا ينتجها المحرك). على كل حالة
 * متسقة يطبَّق الحساب الدقيق، لا هذا التقريب. يُبقى عمدًا لتبقى الدالة
 * ترجع عددًا منتهيًا على الحالات المستحيلة (تدقيق B-3، P3-3؛ قيمة
 * 0.0226 المثبتة في tests/tarneeb-ai.test.ts هي مخرجات هذا التقريب
 * على تلك الحالة) — لا يُستعمل كبديل عن الحساب الدقيق أبدًا.
 */
function approximateOpponentTrumpRisk(
  state: MatchState,
  playerId: Seat,
  knowledge: ReturnType<typeof buildAiVisibleKnowledge>,
  unseen: Card[],
  leadSuit: Suit,
  trumpSuit: Suit,
): number {
  const totalUnseen = unseen.length;
  const unseenLead = unseen.filter((card) => card.suit === leadSuit).length;
  const unseenTrump = unseen.filter((card) => card.suit === trumpSuit).length;
  const opposingTeam = teamOf(playerId) === 0 ? 1 : 0;
  let noCutChance = 1;
  SEATS.forEach((seat) => {
    if (teamOf(seat) !== opposingTeam) { return; }
    const handCount = state.players[seat]?.handCount ?? 0;
    if (handCount <= 0) { return; }
    // خصم ثبت فراغه من الطرنيب لا يمكنه القطع أبدًا.
    if (knowledge.voidSuitsBySeat[seat].includes(trumpSuit)) { return; }
    const voidInLead = knowledge.voidSuitsBySeat[seat].includes(leadSuit);
    const pVoidLead = voidInLead ? 1 : probZeroOfKind(totalUnseen, unseenLead, handCount);
    if (pVoidLead === 0) { return; }
    const pHasTrumpGivenVoid = 1 - probZeroOfKind(totalUnseen - unseenLead, unseenTrump, handCount);
    noCutChance *= (1 - pVoidLead * pHasTrumpGivenVoid);
  });
  return clampProbability(1 - noCutChance);
}

/**
 * احتمال أن يستطيع خصم واحد أو أكثر قطع قيادة من نوع آخر بالطرنيب.
 *
 * حساب مشترك دقيق (B-3) مشروط بمصفوفة الفراغات الكاملة — فراغات الشريك
 * وفراغات الأنواع الثالثة تدخل كلها، لا فراغات الخصمين في القيادة/الطرنيب
 * فقط. بلا افتراض استقلال بين حدثي القطع (كان خطأه المقاس 0.1981،
 * وادعاء «تقدير ناقص منهجي» وحد «≤ 0.09» في التعليق القديم كانا
 * خاطئين: فراغ الشريك في القيادة يقلب الإشارة إلى مبالغة 0.2275).
 * التكلفة المقاسة لكل استدعاء ~0.1–0.3ms بالحالات الشائعة (انظر تقرير
 * الإصلاح §8) — لا يقارن تقريبًا أرخص، لأن الحساب الدقيق بهذا الثمن.
 * الحالات المستحيلة (لا توزيع صالح) ترجع للتقريب القديم بعدد منتهٍ.
 */
export function estimateOpponentTrumpRisk(
  state: MatchState,
  playerId: Seat,
  leadSuit: Suit,
  trumpSuit: Suit,
  estimate = estimateAiDistribution(state, playerId),
): number {
  if (leadSuit === trumpSuit) return 0;
  const knowledge = buildAiVisibleKnowledge(state, playerId);
  const unseen = estimate.unseenCards;
  const unseenBySuit = Object.fromEntries(
    SUITS.map((suit) => [suit, unseen.filter((card) => card.suit === suit).length]),
  ) as Record<Suit, number>;
  if (unseenBySuit[trumpSuit] === 0) return 0;
  const otherSeats = SEATS.filter((seat) => seat !== playerId);
  // تعقيم دفاعي: أحجام أيدي غير منتهية أو سالبة أو كسرية لا ينتجها المحرك
  // أبدًا؛ تُعامل كصفر بدل أن تسمم مفتاح حالة DP بـ NaN.
  const sanitizeSlot = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const slots = otherSeats.map((seat) => sanitizeSlot(state.players[seat]?.handCount ?? 0)) as [number, number, number];
  const voids = otherSeats.map((seat) => new Set(knowledge.voidSuitsBySeat[seat]));
  const partner = aiPartnerSeat(playerId);
  const opponentIdx = otherSeats
    .map((seat, i) => (seat === partner ? -1 : i))
    .filter((i) => i >= 0) as [number, number];
  const exact = exactOpponentTrumpRisk({ unseenBySuit, slots, voids, opponentIdx, leadSuit, trumpSuit });
  if (Number.isFinite(exact)) return clampProbability(exact);
  return approximateOpponentTrumpRisk(state, playerId, knowledge, unseen, leadSuit, trumpSuit);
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
