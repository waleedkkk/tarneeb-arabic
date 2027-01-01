import { cardBeats, createDeck, legalCards, resolveTrick, teamOf } from "./engine";
import { aiPartnerSeat } from "./ai-probability";
import { extractVoidConstraints, getPartnerDiscardSignals } from "./ai-knowledge";
import type { AiLevel, Card, MatchState, Seat, Suit, Team, Trick } from "./types";

/** المصدر الوحيد لاستخراج الفراغات هو ai-knowledge.ts (تحقق موحد من السجل)؛
 *  يُعاد تصديره هنا لتوافق الاستيرادات الحالية دون اشتقاق ثانٍ. */
export { extractVoidConstraints };
export type { VoidConstraints, LogIssue, LogIssueKind, ValidatedPlayLog } from "./ai-knowledge";

const SEATS: Seat[] = [0, 1, 2, 3];

/**
 * المقعد التالي للعب في اللمّة الحالية: القائد إن كانت اللمّة فارغة،
 * وإلا المقعد الذي يلي آخر لاعب. فحص دفاعي داخلي فقط؛ لا يغيّر منطق
 * دور المحرك ولا يُستدعى إلا لحماية الحلّ من الاستدعاء في غير دور اللاعب.
 */
export function nextPlayerSeat(state: MatchState): Seat {
  if (state.trick.plays.length === 0) return state.trick.leaderId;
  return ((state.trick.plays[state.trick.plays.length - 1].playerId + 1) % 4) as Seat;
}

/**
 * AI 3.0 — حلّ نهاية الجولة.
 *
 * عندما يتبقى لدى الذكاء الاصطناعي 4 أوراق أو أقل، يحسب هذا المحرك أفضل ورقة
 * يلعبها الآن عبر محاكاة مونت كارلو: يوزّع الأوراق غير المرئية على الخصوم
 * والشريك بآلاف التوزيعات العادلة الممكنة (وفق handCount فقط، دون قراءة أيدي
 * الخصوم المخفية)، ثم يجرّب لكل ورقة مرشّحة تسلسل اللعب الكامل حتى نهاية الجولة
 * باستجابة تقليدية مبسطة من بقية المقاعد، ويرتب الخيارات بحسب فرق اللمم
 * المتوقع لفريقه.
 *
 * لا يقرأ هذا الملف أيدي المقاعد الأخرى إطلاقًا؛ يعتمد على
 * estimateAiDistribution العادلة من ai-probability.ts فقط.
 */

export interface EndgameDecision {
  card: Card;
  /** فرق اللمم المتوقع لفريق الذكاء من هذا الاختيار (قيمة أعلى أفضل). */
  expectedTricksDiff: number;
  /** تشخيص العينات: عددها وأسباب رفضها — رخيص (عدّادات فقط). */
  diagnostics?: EndgameDiagnostics;
}

/** تشخيص قرار نهاية الجولة: ما طُلب وقُبل ورُفض من العينات، وأسباب الرفض. */
export interface EndgameDiagnostics {
  /** عدد العينات المطلوبة عبر كل الأوراق المرشحة. */
  samplesRequested: number;
  /** عدد التوزيعات المقبولة عبر كل الأوراق المرشحة. */
  dealsAccepted: number;
  /** عدد المحاكاة المكتملة (توزيع مقبول + محاكاة صالحة) عبر كل الأوراق المرشحة. */
  simulationsCompleted: number;
  /** عدد العينات المرفوضة (توزيعًا أو محاكاةً) عبر كل الأوراق المرشحة. */
  samplesRejected: number;
  /** أسباب الرفض وعدد كل منها. */
  rejections: Partial<Record<SampleRejectionReason | SimulationFailureReason, number>>;
  /** مجموع محاولات خلط التوزيع المستهلكة. */
  dealAttempts: number;
  /** أقل عدد عينات صالحة لأي ورقة مرشحة. */
  minValidSamples: number;
}

function makeRng(seed: number): () => number {
  // مولّد mulberry32 حتمي — نفس البذرة تعطي نفس التسلسل دائمًا.
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rngSeed?: number): T[] {
  const shuffled = [...items];
  const random = rngSeed !== undefined ? makeRng(rngSeed) : () => Math.random();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  return shuffled;
}

function cardsOfSuit(hand: Card[], suit: Suit): Card[] {
  return hand.filter((card) => card.suit === suit);
}

function byLowestRank(left: Card, right: Card): number {
  return left.rank - right.rank || left.suit.localeCompare(right.suit);
}

function byHighestRank(left: Card, right: Card): number {
  return right.rank - left.rank || left.suit.localeCompare(right.suit);
}

export interface SimHands {
  /** الأوراق المتبقية لكل مقعد داخل المحاكاة، مُرتبة. */
  hands: Record<Seat, Card[]>;
}

/**
 * أقصى محاولات الخلط لقبول توزيع يحترم الفراغات (أخذ عينات بالرفض).
 * 1000 لا 100: في الحالات شبه المقيدة (مثل البذرة 1007: 6 توزيعات قانونية
 * فقط من 1680، أي 0.36%) كانت 100 محاولة تنجح في ~30% فقط من العينات
 * فينخفض عدد العينات المكتملة دون الحد الأدنى ويرفض الحلّ القرار؛ بـ 1000
 * محاولة تنجح ~97% من العينات. التكلفة محدودة: الخلط رخيص (≤ 50 ورقة)
 * والحالات العادية تُقبل من المحاولة الأولى أو الثانية.
 */
const MAX_DEAL_ATTEMPTS = 1000;

/** أسباب رفض عينة توزيع أو محاكاة — تُجمَّع في التشخيص ولا تُخفى. */
export type SampleRejectionReason =
  | "unseen-empty"
  | "hand-count-mismatch"
  | "negative-hand-count"
  | "invalid-hand-count"
  | "ai-hand-size-mismatch"
  | "duplicate-card"
  | "visible-card-conflict"
  | "void-conflict"
  | "invalid-voids"
  | "invalid-input"
  | "no-legal-deal"
  | "deal-attempts-exhausted";

/** نتيجة محاولة توزيع واحدة: الأيدي عند النجاح، والسبب عند الرفض. */
export interface SampleDealResult {
  hands: SimHands | null;
  reason: SampleRejectionReason | null;
  /** عدد محاولات الخلط المستهلكة (1 عند القبول من أول محاولة). */
  attempts: number;
}

/**
 * شرط هول الدقيق لجدوى التوزيع (b-matching): توزيع قانوني موجود ⟺ لكل
 * مجموعة فرعية غير فارغة S من المقاعد، مجموع أحجام أيديها لا يتجاوز عدد
 * الأوراق غير المرئية التي يسمح بها مقعد واحد على الأقل من S — أي التي
 * نوعها ليس فراغًا عند كل مقاعد S معًا. بثلاثة مقاعد توجد 7 مجموعات فقط،
 * فالفحص رخيص وحتمي.
 *
 * يستبدل فحصي الجدوى التقريبيين السابقين (سعة النوع؛ الأوراق المسموحة
 * للمقعد) — كلاهما حالة خاصة منه: الأول شرط هول على مكمّلة مجموعة مقاعد
 * الفراغ في النوع، والثاني شرط هول على مقعد واحد. وخلافهما هو أيضًا كافٍ،
 * فـ "no-legal-deal" لا يُقال بعد اليوم إلا عن استحالة مثبتة رياضيًا،
 * و"deal-attempts-exhausted" لا يعني إلا أن توزيعًا قانونيًا موجود لكن لم
 * يُعثر عليه خلال حد المحاولات. الأوراق الفائضة لا تحتاج معالجة خاصة:
 * بطاقات Y غير المطابقة تبقى ببساطة خارج التوزيع.
 */
function isDealFeasible(
  unseen: Card[],
  others: Seat[],
  expectedSizes: Map<Seat, number>,
  voids: Record<Seat, Set<Suit>>,
): boolean {
  const subsetCount = 1 << others.length;
  for (let mask = 1; mask < subsetCount; mask += 1) {
    let demand = 0;
    for (let i = 0; i < others.length; i += 1) {
      if (mask & (1 << i)) demand += expectedSizes.get(others[i]) ?? 0;
    }
    if (demand === 0) continue;
    // النوع محظور على المجموعة فقط إن كان فراغًا عند كل مقاعدها معًا.
    let allowed = 0;
    for (const card of unseen) {
      let blocked = true;
      for (let i = 0; i < others.length; i += 1) {
        if ((mask & (1 << i)) && !voids[others[i]].has(card.suit)) { blocked = false; break; }
      }
      if (!blocked) allowed += 1;
    }
    if (demand > allowed) return false;
  }
  return true;
}

/**
 * يوزّع الأوراق غير المرئية على بقية المقاعد بأحجام أيديهم الفعلية بالضبط.
 *
 * القواعد:
 * - لا يُخترع حجم يد أبدًا: كل مقعد يأخذ `handCount` ورقة بالضبط.
 * - نقص الأوراق (`unseen.length < مجموع handCount`) مرفوض كعينة مستحيلة.
 * - فائض الأوراق (`unseen.length > مجموع handCount`) يُترك خارج التوزيع:
 *   أوراق خرجت من الجولة دون سجل؛ في اللعب الحي لا يحدث ذلك أبدًا لأن
 *   `unseen.length` يساوي مجموع `handCount` دائمًا (كل ورقة خارجة مسجلة).
 * - التوزيع موحد: خلط عشوائي موحد للمجموعة ثم تقسيم بأحجام ثابتة يعطي كل
 *   توزيع (بأحجام ثابتة) الاحتمال نفسه؛ ورفض التوزيعات المخالفة للفراغات
 *   (أخذ عينات بالرفض) يبقي التوزيع موحدًا على التوزيعات القانونية، بلا
 *   أي أفضلية لمقعد بحسب ترتيبه. لا تقسيم نسبي ولا `Math.round`.
 * - التحقق من المدخلات أولًا، قبل أي إرجاع مبكر: كل فحوصات الفساد
 *   (تكرار، تعارض، أحجام أيدٍ، فراغات) تجري قبل فرع `unseen` الفارغة
 *   وقبل فحص النقص — فلا إرجاع ناجح ولا سبب مضلل يمكن أن يخفي مدخلات
 *   فاسدة، وكل رفض يحمل سببه الحقيقي.
 * - الجدوى دقيقة (شرط هول، `isDealFeasible`) قبل أي خلط: "no-legal-deal"
 *   لا يُقال إلا عن استحالة مثبتة، و"deal-attempts-exhausted" لا يعني إلا
 *   أن توزيعًا قانونيًا موجود لكن لم يُعثر عليه خلال حد المحاولات.
 */
/** مدخلات عينة موزعة بعد التحقق (B-5): تُحسب مرة واحدة لكل استدعاء
 *  solveEndgame/solveMidgameRollout، ثم تُستعمل لكل عينة. */
interface ValidatedSampleInputs {
  /** المقاعد غير AI، بالترتيب. */
  others: Seat[];
  /** أحجام الأيدي المتوقعة لكل مقعد غير AI. */
  expectedSizes: Map<Seat, number>;
  /** مجموع أحجام أيدي المقاعد غير AI. */
  othersTotal: number;
  /** توزيع جاهز بلا خلط عندما تكون الأوراق غير المرئية والأيدي كلها فارغة (الخطوة 6). */
  emptyDeal: SimHands | null;
}

/**
 * فحوصات sampleHands (الخطوات 0–7) وحدها: شكل الفراغات، أحجام الأيدي،
 * يد الذكاء، التكرار، التعارض، فراغات يد الذكاء، فراغ/نقص الأوراق غير
 * المرئية، وجدوى هول الدقيقة. مدخلاتها متطابقة عبر كل عينات استدعاء
 * واحد (نفس الحالة واليد والأوراق غير المرئية والفراغات)، فتُحسب مرة
 * واحدة في solveEndgame/solveMidgameRollout بدل مرة لكل عينة (B-5).
 * ترجع سبب الرفض عند الفشل، أو المدخلات المُحقَّقة عند النجاح.
 */
function validateSampleInputs(
  state: MatchState,
  playerId: Seat,
  aiHand: Card[],
  unseen: Card[],
  voids: Record<Seat, Set<Suit>>,
): { reason: SampleRejectionReason | null; validated: ValidatedSampleInputs | null } {
  const others = SEATS.filter((seat) => seat !== playerId);
  const cardKey = (card: Card): string => `${card.suit}-${card.rank}`;
  const fail = (reason: SampleRejectionReason): { reason: SampleRejectionReason | null; validated: ValidatedSampleInputs | null } =>
    ({ reason, validated: null });

  // ---- 0. شكل قيود الفراغات: تُستعمل في كل فحص لاحق، فتُتحقق أولًا. ----
  if (!voids || typeof voids !== "object") {
    return fail("invalid-voids");
  }
  for (const seat of SEATS) {
    if (!(voids[seat] instanceof Set)) {
      return fail("invalid-voids");
    }
  }

  // ---- 1. أحجام الأيدي: عدد صحيح محدود غير سالب، وسجل لاعب موجود. ----
  // سجل مفقود أو `players` ليست مصفوفة يعني أن العدد لا يمكن تحديده أصلًا.
  if (!Array.isArray(state.players)) {
    return fail("invalid-hand-count");
  }
  const expectedSizes = new Map<Seat, number>();
  let othersTotal = 0;
  for (const seat of others) {
    const record = state.players[seat];
    if (!record) return fail("invalid-hand-count");
    const handCount = record.handCount;
    if (handCount < 0) return fail("negative-hand-count");
    if (!Number.isInteger(handCount)) return fail("invalid-hand-count");
    expectedSizes.set(seat, handCount);
    othersTotal += handCount;
  }
  const playerRecord = state.players[playerId];
  if (!playerRecord) return fail("ai-hand-size-mismatch");
  if (playerRecord.handCount < 0) return fail("negative-hand-count");
  if (!Number.isInteger(playerRecord.handCount)) {
    return fail("invalid-hand-count");
  }

  // ---- 2. يد الذكاء: مصفوفة بحجم يطابق الحالة تمامًا. ----
  // المحرك يحافظ على `hand.length === handCount` (الإنشاء 13/13؛ `playCard`
  // يصفّي اليد وينقص العدد معًا)، فأي اختلاف هنا يعني حالة غير متسقة.
  if (!Array.isArray(aiHand)) return fail("ai-hand-size-mismatch");
  if (aiHand.length !== playerRecord.handCount) {
    return fail("ai-hand-size-mismatch");
  }
  if (!Array.isArray(playerRecord.hand) || playerRecord.hand.length !== playerRecord.handCount) {
    return fail("ai-hand-size-mismatch");
  }

  // ---- 3. التكرار داخل كل مجموعة ظاهرة على حدة. ----
  const aiKeys = new Set<string>();
  for (const card of aiHand) {
    const key = cardKey(card);
    if (aiKeys.has(key)) return fail("duplicate-card");
    aiKeys.add(key);
  }
  if (!Array.isArray(unseen)) return fail("invalid-input");
  const unseenKeys = new Set<string>();
  for (const card of unseen) {
    const key = cardKey(card);
    if (unseenKeys.has(key)) return fail("duplicate-card");
    unseenKeys.add(key);
  }
  // الأوراق الملعوبة من المصدرين معًا (السجل + اللمّة الجارية): تكرارها
  // عبرهما تكرار أيضًا، لا يُخفى بإزالة التكرار الصامتة في `Set`.
  const playedKeys = new Set<string>();
  const playedCards: Card[] = [];
  state.matchLog.tricks.forEach((entry) => entry.plays.forEach((play) => playedCards.push(play.card)));
  state.trick.plays.forEach((play) => playedCards.push(play.card));
  for (const card of playedCards) {
    const key = cardKey(card);
    if (playedKeys.has(key)) return fail("duplicate-card");
    playedKeys.add(key);
  }

  // ---- 4. التعارض بين المجموعات الظاهرة: لا ورقة في مجموعتين. ----
  for (const key of unseenKeys) {
    if (aiKeys.has(key) || playedKeys.has(key)) {
      return fail("visible-card-conflict");
    }
  }
  for (const key of aiKeys) {
    if (playedKeys.has(key)) return fail("visible-card-conflict");
  }

  // ---- 5. يد الذكاء ضد فراغاته المستنتجة: من ثبت فراغه في نوع لا يملكه. ----
  // الأيدي تتقلص فقط أثناء الجولة: من رمى نوعًا آخر بعد قيادة نوع ما لم
  // يكن يملكه حينها، فلا يمكن أن يملكه الآن. (الفراغات هنا من المتصل؛ في
  // اللعب الحي تأتي من `extractVoidConstraints` فلا تشمل لمّة مختلة.)
  for (const card of aiHand) {
    if (voids[playerId].has(card.suit)) {
      return fail("void-conflict");
    }
  }

  // ---- 6. فراغ/نقص الأوراق غير المرئية — بعد التحقق الكامل أعلاه فقط. ----
  if (unseen.length === 0) {
    // لا أوراق غير مرئية: التوزيع الوحيد الصالح هو الأيدي الفارغة.
    if (othersTotal === 0) {
      const hands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
      hands[playerId] = aiHand;
      return { reason: null, validated: { others, expectedSizes, othersTotal, emptyDeal: { hands } } };
    }
    return fail("unseen-empty");
  }
  if (unseen.length < othersTotal) return fail("hand-count-mismatch");

  // ---- 7. الجدوى الدقيقة (شرط هول) قبل أي خلط. ----
  if (!isDealFeasible(unseen, others, expectedSizes, voids)) {
    return fail("no-legal-deal");
  }

  return { reason: null, validated: { others, expectedSizes, othersTotal, emptyDeal: null } };
}

/**
 * أخذ عينات بالرفض وحده (الخطوة 8) على مدخلات مُحقَّقة سلفًا: نفس الخلط
 * والتقسيم والرفض حرفيًا — بنفس البذور يعطي نفس التوزيعات تمامًا.
 */
function sampleValidatedDeal(
  unseen: Card[],
  validated: ValidatedSampleInputs,
  voids: Record<Seat, Set<Suit>>,
  aiHand: Card[],
  playerId: Seat,
  rngSeed: number,
): SampleDealResult {
  if (validated.emptyDeal) {
    return { hands: validated.emptyDeal, reason: null, attempts: 0 };
  }
  const { others, expectedSizes, othersTotal } = validated;
  for (let attempt = 0; attempt < MAX_DEAL_ATTEMPTS; attempt += 1) {
    const shuffled = shuffle(unseen, (rngSeed + attempt * 7919) >>> 0);
    const picked = shuffled.slice(0, othersTotal);
    const hands: Record<Seat, Card[]> = { 0: [], 1: [], 2: [], 3: [] };
    hands[playerId] = aiHand;
    let offset = 0;
    let ok = true;
    for (const seat of others) {
      const size = expectedSizes.get(seat) ?? 0;
      const seatCards = picked.slice(offset, offset + size);
      offset += size;
      for (const card of seatCards) {
        if (voids[seat].has(card.suit)) { ok = false; break; }
      }
      if (!ok) break;
      hands[seat] = [...seatCards].sort(byLowestRank);
    }
    if (!ok) continue;
    for (const seat of others) {
      if (hands[seat].length !== (expectedSizes.get(seat) ?? 0)) {
        return { hands: null, reason: "hand-count-mismatch", attempts: attempt + 1 };
      }
    }
    return { hands: { hands }, reason: null, attempts: attempt + 1 };
  }
  return { hands: null, reason: "deal-attempts-exhausted", attempts: MAX_DEAL_ATTEMPTS };
}

export function sampleHands(
  state: MatchState,
  playerId: Seat,
  aiHand: Card[],
  unseen: Card[],
  voids: Record<Seat, Set<Suit>>,
  rngSeed = 0,
): SampleDealResult {
  // تركيبة تحقق + عينة (B-5): السلوك مطابق تمامًا للنسخة السابقة — نفس
  // الفحوصات بنفس الترتيب ونفس الأسباب ونفس عدد المحاولات؛ الفصل فقط
  // ليسمح لـ solveEndgame/solveMidgameRollout بالتحقق مرة واحدة لكل
  // استدعاء بدل مرة لكل عينة.
  const { reason, validated } = validateSampleInputs(state, playerId, aiHand, unseen, voids);
  if (reason !== null || validated === null) {
    return { hands: null, reason: reason ?? "hand-count-mismatch", attempts: 0 };
  }
  return sampleValidatedDeal(unseen, validated, voids, aiHand, playerId, rngSeed);
}

/**
 * استجابة تقليدية مبسطة لمقعد محاكى: يلعب ورقة قانونية من خيارات مرشحة
 * باحتمال موحد (بذرة حتمية)، دون تفضيل غير مبرر للأوراق المنخفضة.
 *
 * - الفريق المسيطر هو فريق مالك الورقة الرابحة حاليًا (تُتتبع الورقة
 *   ومقعدها معًا)، لا فريق قائد اللمّة (`plays[0]`) تلقائيًا.
 * - الشريك لا يرمي ورقة رابحة على لمّة يسودها فريقه (يقتصر على رتبة ≤ 10)؛
 *   والخصم يحاول خطف لمّة يسودها فريق الذكاء بأقل ورقة رابحة. إن لم يوجد
 *   مرشح بعد الترشيح، يعود الاختيار للقائمة القانونية الكاملة.
 * - الاختيار موحد على القائمة المرشحة كلها بعد الترشيح (لا قصر على أول
 *   ورقتين، ولا حساب للمؤشر قبل الترشيح).
 * - يد فارغة (لا ورقة قانونية) تعيد null صراحة؛ لا undefined أبدًا.
 */
export function simulateOpponentResponse(
  simHands: SimHands,
  seat: Seat,
  trick: Trick,
  trumpSuit: Suit | null,
  rngSeed: number,
  partnerTeam: Team | null = null,
): Card | null {
  const hand = simHands.hands[seat];
  const playable = legalCards(hand, trick);
  if (playable.length === 0) { return null; }
  const isAlly = partnerTeam !== null && teamOf(seat) === partnerTeam;
  // الورقة الرابحة حاليًا داخل اللمّة ومقعد مالكها.
  let currentWinner: Card | null = null;
  let winnerSeat: Seat | null = null;
  if (trick.plays.length > 0) {
    const leadSuit = trick.plays[0].card.suit;
    let best = trick.plays[0];
    for (const play of trick.plays.slice(1)) {
      if (cardBeats(play.card, best.card, leadSuit, trumpSuit)) { best = play; }
    }
    currentWinner = best.card;
    winnerSeat = best.playerId as Seat;
  }

  let candidates = [...playable].sort(byLowestRank);
  if (isAlly) {
    // الشريك لا يرمي أوراقًا رابحة على لمّة يسودها فريق الذكاء، ولا يقود
    // أنواعًا تحتوي أوراقًا قوية يملكها الذكاء؛ يلعب ورقة منخفضة آمنة.
    if (currentWinner && winnerSeat !== null && teamOf(winnerSeat) === partnerTeam) {
      candidates = candidates.filter((card) => card.rank <= 10);
    }
  } else if (currentWinner && winnerSeat !== null && teamOf(winnerSeat) !== teamOf(seat)) {
    // الخصم يحاول خطف اللمّة عند توفر ورقة رابحة.
    const stealing = candidates.filter((candidate) =>
      cardBeats(candidate, currentWinner, trick.plays[0].card.suit, trumpSuit),
    );
    if (stealing.length > 0) { candidates = [...stealing].sort(byLowestRank); }
  }
  if (candidates.length === 0) { candidates = [...playable].sort(byLowestRank); }
  // اختيار موحد ببذرة حتمية على القائمة المرشحة كلها — بعد الترشيح.
  const random = makeRng(rngSeed);
  return candidates[Math.floor(random() * candidates.length)] ?? null;
}

/** أسباب فشل محاكاة واحدة — تُجمَّع في التشخيص ولا تُخفى. */
export type SimulationFailureReason =
  | "player-already-played"
  | "first-card-illegal"
  | "card-shortage"
  | "no-legal-card"
  | "trick-incomplete"
  | "round-count-mismatch";

/**
 * نتيجة محاكاة واحدة من ورقة أولى.
 *
 * `valid` صحيحة فقط عند إكمال الأفق المخطط كاملًا (كل اللمم المتبقية، أو
 * `maxTricks` في اللفة التكتيكية). أي توقف مبكر يجعل النتيجة غير صالحة
 * ويجب ألا يدخل `tricksDiff` في أي متوسط — اللمم الجزئية لا تُحتسب.
 */
export interface SimulationResult {
  valid: boolean;
  /** فرق اللمم لفريق الذكاء عبر اللمم المكتملة فقط (0 عند الفشل). */
  tricksDiff: number;
  /** عدد اللمم المكتملة فعلًا. */
  completedTricks: number;
  /** سبب الفشل عند `valid === false`، وإلا null. */
  failureReason: SimulationFailureReason | null;
}

/**
 * يجرّب تسلسل اللعب الكامل من ورقة الذكاء الأولى ويعيد فرق اللمم لفريقه حتى نهاية الجولة.
 *
 * ترتيب اللعب صحيح: اللمّة الحالية (وقد تكون جزئية) تُستكمل فقط بالمقاعد
 * التي لم تلعب فيها بعد، بالترتيب الحقيقي للمقاعد؛ وكل لمّة تالية يقودها
 * الفائز باللمّة السابقة. ورقة الذكاء الأولى تُلعب مرة واحدة بالضبط، في
 * دوره هو داخل اللمّة الأولى، ولا تُحتسب مرتين؛ ولا يلعب أي مقعد مرتين في
 * اللمّة الواحدة. الفائز بكل لمّة يُحسم عبر `resolveTrick` من المحرك نفسه.
 *
 * الصلاحية: النتيجة صالحة فقط إذا أكملت المحاكاة أفقها المخطط —
 * عدد لمم يساوي عدد أوراق الذكاء المتبقية (أو `maxTricks` إن حُدد).
 * - لعب الذكاء في اللمّة الحالية أصلًا: مرفوضة (`player-already-played`)،
 *   لأن فرضية «العب الورقة الأولى الآن» كاذبة حينها.
 * - الورقة الأولى ليست في يد الذكاء أو غير قانونية في دوره: مرفوضة
 *   (`first-card-illegal`)؛ لا بديل عام عن ورقة مرشحة غير قانونية.
 * - مقعد بلا أوراق في دوره قبل نهاية الأفق: مرفوضة (`card-shortage`).
 * - لا ورقة قانونية للذكاء في دوره: مرفوضة (`no-legal-card`).
 * - لمّة لم تكتمل لأي سبب آخر: مرفوضة (`trick-incomplete`).
 * - نفاد كل الأوراق قبل الأفق: مرفوضة (`round-count-mismatch`).
 * أوراق الخصوم الزائدة بعد أفق الذكاء (أيدٍ غير متساوية) مقبولة: الأفق
 * يُشتق من يد الذكاء وحدها، لا من `Math.max` على كل الأيدي.
 */
export function simulateFromCard(
  simHands: SimHands,
  state: MatchState,
  playerId: Seat,
  firstCard: Card,
  rngBase: number,
  maxTricks?: number,
): SimulationResult {
  const trumpSuit = state.bidding.trumpSuit;
  const team = teamOf(playerId);
  const hands: Record<Seat, Card[]> = {
    0: simHands.hands[0].map((card) => ({ ...card })),
    1: simHands.hands[1].map((card) => ({ ...card })),
    2: simHands.hands[2].map((card) => ({ ...card })),
    3: simHands.hands[3].map((card) => ({ ...card })),
  };

  // ابدأ من وضع اللمّة الحالية الفعلي: الأوراق الملعوبة جزئيًا ونوع القيادة.
  // المقاعد التي لعبت بالفعل لا تعود إلى هذه اللمّة أبدًا.
  const trickPlays = [...state.trick.plays];
  const currentLeader = state.trick.leaderId;
  const currentLeadSuit: Suit | null = trickPlays.length > 0 ? trickPlays[0].card.suit : null;

  // إن كان الذكاء قد لعب في اللمّة الحالية أصلًا، ففرضية «العب الورقة الأولى
  // الآن» كاذبة: ارفض المحاكاة صراحة بدل تقييم الورقة كورقة عادية لاحقة.
  if (trickPlays.some((play) => play.playerId === playerId)) {
    return { valid: false, tricksDiff: 0, completedTricks: 0, failureReason: "player-already-played" };
  }

  // أزل من أيدي المحاكاة الأوراق الملعوبة في اللمّة الحالية (نوع + رتبة) لضمان عدم تكرارها.
  // لا أثر لهذا في الحالات المتسقة: العينات توزَّع من الأوراق غير المرئية فقط،
  // وهي تستثني أوراق اللمّة الحالية أصلًا.
  trickPlays.forEach((play) => {
    const seat = play.playerId as Seat;
    hands[seat] = hands[seat].filter(
      (handCard) => handCard.suit !== play.card.suit || handCard.rank !== play.card.rank,
    );
  });

  // الورقة الأولى يجب أن تكون في يد الذكاء (بالمعرّف نفسه الذي في يد المحاكاة).
  if (!hands[playerId].some((handCard) => handCard.id === firstCard.id)) {
    return { valid: false, tricksDiff: 0, completedTricks: 0, failureReason: "first-card-illegal" };
  }

  // ورقة الذكاء الأولى تُزال من يده عند لعبها فقط (في دوره داخل اللمّة
  // الأولى)، ولا تُحتسب فائزة مسبقًا؛ ولا تُزال مسبقًا ولا تُحتسب مرتين.
  let curPlays: { seat: Seat; card: Card }[] = trickPlays.map((play) => ({ seat: play.playerId as Seat, card: play.card }));
  let curLeadSuit: Suit | null = currentLeadSuit;
  let curLeader: Seat = currentLeader;
  let firstCardSpent = false;

  // أفق المحاكاة يُشتق من يد الذكاء وحدها: عدد اللمم التي سيلعب فيها هو
  // عدد أوراقه المتبقية (يلعب ورقة في كل لمّة). اللمّة الجزئية الحالية
  // تُحسب ضمنها: الذكاء لم يلعب فيها بعد (رُفضت الحالة أعلاه إن فعل).
  // أيدٍ أطول لدى الخصوم لا تمدد الأفق؛ وأيدٍ أقصر ترفض المحاكاة بنقص
  // الأوراق بدل اختراع لمم وهمية. `maxTricks` يحصر الأفق للفة التكتيكية.
  const expectedTricks = hands[playerId].length;
  const remainingRounds = maxTricks !== undefined ? Math.min(expectedTricks, maxTricks) : expectedTricks;

  // اختيار الذكاء العام داخل المحاكاة: أقل ورقة قانونية، مفضلًا أقل ورقة
  // رابحة حاليًا إن وجدت.
  const genericAiPick = (seatHand: Card[], trick: Trick): Card | undefined => {
    const playable = legalCards(seatHand, trick);
    if (playable.length === 0) { return undefined; }
    let chosen = [...playable].sort(byLowestRank)[0];
    if (trick.plays.length > 0 && trick.leadSuit !== null) {
      const leadSuit = trick.leadSuit;
      const currentWinner = trick.plays.reduce((best, play) =>
        (cardBeats(play.card, best.card, leadSuit, trumpSuit) ? play : best),
      );
      const winningOptions = playable.filter((candidate) =>
        cardBeats(candidate, currentWinner.card, leadSuit, trumpSuit),
      );
      if (winningOptions.length > 0) { chosen = [...winningOptions].sort(byLowestRank)[0]; }
    }
    return chosen;
  };

  let tricksDiff = 0;
  let simTricks = 0;

  while (simTricks < remainingRounds) {
    const totalLeft = hands[0].length + hands[1].length + hands[2].length + hands[3].length;
    // نفاد كل الأوراق قبل الأفق المخطط: أعداد أيدٍ غير متسقة، لا لمّة جزئية.
    if (totalLeft === 0 && curPlays.length === 0) {
      return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "round-count-mismatch" };
    }
    // أكمل اللمّة الحالية فقط بالمقاعد التي لم تلعب بعد، بالترتيب الحقيقي:
    // المقعد التالي هو دائمًا الذي يلي آخر لاعب، والقائد لا يقود إلا لمّة جديدة.
    while (curPlays.length < 4) {
      const nextSeat: Seat = curPlays.length === 0
        ? curLeader
        : ((curPlays[curPlays.length - 1].seat + 1) % 4) as Seat;
      const trick: Trick = { leaderId: curLeader, leadSuit: curLeadSuit, plays: curPlays.map((play) => ({ playerId: play.seat, card: play.card })) };
      let card: Card | null | undefined;
      if (nextSeat === playerId) {
        if (simTricks === 0 && !firstCardSpent) {
          const legal = legalCards(hands[playerId], trick);
          if (!legal.some((legalCard) => legalCard.id === firstCard.id)) {
            return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "first-card-illegal" };
          }
          card = firstCard;
          firstCardSpent = true;
        } else {
          card = genericAiPick(hands[playerId], trick);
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
        card = simulateOpponentResponse({ hands }, nextSeat, trick, trumpSuit, rngBase + simTricks * 7 + curPlays.length, team);
      }
      if (!card) {
        return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "trick-incomplete" };
      }
      if (curLeadSuit === null) { curLeadSuit = card.suit; }
      curPlays.push({ seat: nextSeat, card });
      hands[nextSeat] = hands[nextSeat].filter((handCard) => handCard.id !== card.id);
    }
    // لمّة لا يمكن إكمالها (أيدٍ معيّنة غير متسقة) لا تُحتسب؛ تتوقف المحاكاة
    // بدل اختراع فائز للّمة ناقصة.
    if (curPlays.length < 4) {
      return { valid: false, tricksDiff, completedTricks: simTricks, failureReason: "trick-incomplete" };
    }
    const resolved = resolveTrick(
      { leaderId: curLeader, leadSuit: curLeadSuit, plays: curPlays.map((play) => ({ playerId: play.seat, card: play.card })) },
      trumpSuit,
    );
    if (teamOf(resolved.winnerId) === team) { tricksDiff += 1; }
    else { tricksDiff -= 1; }
    // الفائز بهذه اللمّة يقود اللمّة التالية.
    curLeader = resolved.winnerId;
    curPlays = [];
    curLeadSuit = null;
    simTricks += 1;
  }
  return { valid: true, tricksDiff, completedTricks: simTricks, failureReason: null };
}

/**
 * يقيّم ورقة الاختيار الأولى عبر محاكاة مونت كارلو لبقية الجولة، ويعيد
 * الأفضل بحسب فرق اللمم المتوقع. يعيد null عند عدم ملاءمة الحلّ
 * (مستوى غير خبير، أو يد طويلة، أو حالة غير مكتملة).
 */
export interface EndgameOptions {
  /**
   * يسمح للحلّ بالعمل في حالات نهاية الجولة الصافية دون سجل لمم ظاهر.
   * يُفعّل في الاختبارات المنعزلة فقط؛ في اللعب الفعلي يبقى معطلًا افتراضيًا
   * كي لا يطمس الحلّ العشوائي قرارات AI 2.x عند غياب المعرفة.
   */
  allowPureEndgame?: boolean;
  /** أوزان جينومية اختيارية؛ 0.5 تعني التقييم الافتراضي المتوازن. */
  contractSuccessWeight?: number;
  trickDifferenceWeight?: number;
  trumpWastePenalty?: number;
}

export function solveEndgame(
  state: MatchState,
  playerId: Seat,
  level: AiLevel,
  options: EndgameOptions = {},
): EndgameDecision | null {
  const isExpert = level === "خبير" || (level === "متوازن" && state.players[playerId].hand.length <= 2);
  if (!isExpert) { return null; }
  if (state.phase !== "playing" || (!state.bidding.trumpSuit && !state.bidding.isSun)) { return null; }
  if (state.players[playerId].hand.length > 4) { return null; }

  // فحص دفاعي: الحلّ يُستدعى فقط في دور اللاعب. في اللعب الحي يُستدعى
  // دائمًا في دوره (ai.ts يستدعيه في فرع القيادة فقط)؛ خارج الدور يعيد
  // null ليعود المتصل إلى AI الحالي بدل اتخاذ قرار في غير دوره.
  if (nextPlayerSeat(state) !== playerId) { return null; }

  const hand = state.players[playerId].hand;
  const playable = legalCards(hand, state.trick);
  if (playable.length <= 1) { return null; }

  // لا يُفعّل الحلّ عند غياب معرفة ظاهرة كافية: بدون سجل لمم أو فراغات مستنتجة
  // تتحول المحاكاة إلى تخمين عشوائي يطمس قرارات AI 2.x الأذكى (حفظ الطرنيب،
  // تمييز الشخصيات، ضغط العقد). المعرفة المرئية تشمل اللمم المكتملة الظاهرة
  // في سجل المباراة والأوراق الملعوبة جزئيًا في اللمّة الحالية.
  const hasVisibleHistory =
    state.matchLog.tricks.length > 0 ||
    state.trick.plays.length > 0 ||
    state.players.some((player, index) => index !== playerId && player.handCount < hand.length);
  if (!hasVisibleHistory && !options.allowPureEndgame) { return null; }

  // الأوراق المؤكدة الظاهرة (اليد + اللمم المكتملة + الأوراق الملعوبة في اللمّة الحالية).
  // نطابق عبر النوع والرتبة لا المعرف، لتتوافق المعرفة مع أيدي الاختبار المختلفة المعرّفات.
  const knownKeys = new Set(
    hand.map((card) => `${card.suit}-${card.rank}`),
  );
  state.matchLog.tricks.forEach((entry) =>
    entry.plays.forEach((play) => knownKeys.add(`${play.card.suit}-${play.card.rank}`)),
  );
  state.trick.plays.forEach((play) => knownKeys.add(`${play.card.suit}-${play.card.rank}`));
  const unseen = createDeck().filter((card) => !knownKeys.has(`${card.suit}-${card.rank}`));

  // عدد التوزيعات يوازي عمق اليد؛ اليد القصيرة جدًا تُحاكى بدقة أكبر.
  const handSize = hand.length;
  const sampleCount = handSize <= 2 ? 28 : handSize <= 3 ? 20 : 16;

  const trumpSuit = state.bidding.trumpSuit;
  const team = teamOf(playerId);
  // تُولَّد عينات التوزيع بنفس البذور عبر الأوراق كلها حتى تُوازن ظروف اللعب
  // بين البدائل (يغيّر سلوك الخصوم داخل العينة نفسها، لا توزيعها)، ويُثبَّت
  // بذرة كل عينة بهوية حالة الطاولة المرئية فقط فلا يتحيز القرار لورقة محددة.
  const sceneKey = [state.round, state.trick.leaderId, state.bidding.highestBid ?? 0].join(",");
  const sceneHash = Array.from(sceneKey).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 2654435761);
  // فراغات الأنواع الظاهرة من سجل اللمم: مقعدٌ رمى نوعًا آخر بعد قيادة نوعٍ ما.
  // تُستخرج بتحقق من ترتيب اللعب؛ نسخة اللمم المكتملة فقط تُستعمل لعقوبة
  // الفراغ الظاهر، ونسخة اللمم المكتملة + الجارية تُمرَّر للتوزيع فلا يحصل
  // مقعد على ورقة من نوع ثبت فراغه منه.
  // النسختان تتطابقان على لمّة فارغة (P3-5) — والإنتاج لا ينادي الحلّ إلا
  // عليها (ai.ts:587)، فالتمييز كامن لا حي؛ وحارس القطع المستحيل أدناه
  // يعتمد على penaltyVoids (المكتملة فقط) لنفس السبب: مقعد لم يلعب بعد
  // في اللمّة الجارية لم يُظهر فراغًا. توحيدهما على استخراج واحد خطأ —
  // التوزيع يحتاج اللمّة الجارية (أوراقها معروفة)، والعقوبة لا تحتملها.
  const penaltyVoids = extractVoidConstraints(state, false).voids;
  const { voids: dealVoids } = extractVoidConstraints(state, true);

  const diagnostics: EndgameDiagnostics = {
    samplesRequested: sampleCount * playable.length,
    dealsAccepted: 0,
    simulationsCompleted: 0,
    samplesRejected: 0,
    rejections: {},
    dealAttempts: 0,
    minValidSamples: sampleCount,
  };

  // B-5: التحقق من مدخلات العينة مرة واحدة لكل استدعاء — مدخلاته متطابقة
  // عبر كل العينات والأوراق (نفس الحالة واليد والأوراق غير المرئية
  // والفراغات). عند الفشل تُحتسب كل عينة مرفوضة بالسبب نفسه كما كان
  // تمامًا (نفس عدد المرفوضات ونفس الأسباب ونفس attempts=0)؛ وعند
  // النجاح تُؤخذ العينات بنفس البذور فتطابق التوزيعات السابقة حرفيًا.
  const sampleValidation = validateSampleInputs(state, playerId, hand, unseen, dealVoids);
  const takeSample = (sample: number): SampleDealResult => {
    if (sampleValidation.reason !== null || sampleValidation.validated === null) {
      return { hands: null, reason: sampleValidation.reason ?? "hand-count-mismatch", attempts: 0 };
    }
    return sampleValidatedDeal(unseen, sampleValidation.validated, dealVoids, hand, playerId, (sceneHash * 37 + sample * 137) >>> 0);
  };

  const scores = playable.map((card) => {
    let totalDiff = 0;
    let validSamples = 0;
    // قيم العينات الخام لكل ورقة (لخطأ المعاينة فقط): جمعها لا يغيّر أي
    // مجموع أو اختيار على المسار الافتراضي — انظر المرجع
    // solveEndgameReference (tests/batch1-helpers.ts)، نفس الصيغة.
    const samples: number[] = [];
    for (let sample = 0; sample < sampleCount; sample += 1) {
      const deal = takeSample(sample);
      diagnostics.dealAttempts += deal.attempts;
      if (deal.hands === null) {
        diagnostics.samplesRejected += 1;
        const reason = deal.reason ?? "hand-count-mismatch";
        diagnostics.rejections[reason] = (diagnostics.rejections[reason] ?? 0) + 1;
        continue;
      }
      diagnostics.dealsAccepted += 1;
      // بذرة سلوك الخصوم داخل العينة ثابتة عبر الأوراق؛ الفرق الوحيد المقارَن
      // هو ورقة الاختيار الأولى للذكاء.
      // عينة صالحة فقط عند اكتمال المحاكاة: محاكاة جزئية لا تدخل المتوسط أبدًا.
      const sim = simulateFromCard(deal.hands, state, playerId, card, (sceneHash * 73 + sample * 211) >>> 0);
      if (!sim.valid) {
        diagnostics.samplesRejected += 1;
        const reason = sim.failureReason ?? "trick-incomplete";
        diagnostics.rejections[reason] = (diagnostics.rejections[reason] ?? 0) + 1;
        continue;
      }
      diagnostics.simulationsCompleted += 1;
      validSamples += 1;
      // فرق اللمم لفريق الذكاء مقابل خصمه في هذه المحاكاة.
      totalDiff += sim.tricksDiff;
      samples.push(sim.tricksDiff);
    }
    diagnostics.minValidSamples = Math.min(diagnostics.minValidSamples, validSamples);
    if (validSamples === 0) { return { card, expectedTricksDiff: -Infinity, expectedDiff: NaN, se: NaN, validSamples: 0 }; }
    // لا إضافة مرجحة للآص/الصور (certaintyBoost سابقًا +0.5 للآص): اختبار
    // الاستبعاد (المرحلة 4، 429 سيناريو) أظهر أن الإضافة تكلّف قرارات
    // صحيحة — المحاكاة نفسها تسعّر أمان الآص (يفوز بلمّته)، فالإضافة
    // تكرر العدّ وتقلب قيادة الورقة المنخفضة الصحيحة إلى قيادة الآص
    // (البذور 1009، 1020، 1125: خسارة لمّتين لكل منها). إزالتها حسّنت
    // الخسارة المتوسطة مقابل الأوراكل من 0.1725 إلى 0.1585 دون أي قرار
    // متدهور (3 محسّنة، 0 متدهورة، 11 متعادلة). الأوزان الأخرى بقيت.
    const certaintyBoost = 0;
    // يعاقب قيادة نوع عرف خصم فراغًا ظاهرًا فيه (مطابقة لذكاء AI 2.1):
    // خصمٌ رمى نوعًا آخر بعد قيادة هذا النوع ثم بقيت أوراق منه تعني أن
    // الخصم سيفرغه بالطرنيب فور قيادتها.
    const exposedVoidPenalty = (() => {
      if (!trumpSuit || card.suit === trumpSuit) return 0;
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
    // خطأ معاينة المتوسط الخام (انحراف معياري للعينة، مقام n−1، / √n)؛
    // NaN عند أقل من عينتين صالحتين. نفس صيغة المرجع بالضبط.
    let se = NaN;
    if (validSamples >= 2) {
      const mean = expectedDiff;
      const variance = samples.reduce((acc, x) => acc + (x - mean) * (x - mean), 0) / (validSamples - 1);
      se = Math.sqrt(variance / validSamples);
    }
    const contractWeight = options.contractSuccessWeight ?? 0.5;
    const trickWeight = options.trickDifferenceWeight ?? 0.5;
    const wasteWeight = options.trumpWastePenalty ?? 0.5;
    const bidderTeam = state.bidding.highestBidder === null ? null : teamOf(state.bidding.highestBidder);
    const contractSignal = bidderTeam === null
      ? 0
      : team === bidderTeam ? (expectedDiff >= 0 ? 1 : -1) : (expectedDiff < 0 ? 1 : -1);
    const trumpWaste = trumpSuit !== null && card.suit === trumpSuit && card.rank <= 10 ? 0.12 : 0;
    const weightedScore = expectedDiff * (0.7 + trickWeight * 0.6)
      + contractSignal * contractWeight * 0.35
      + certaintyBoost
      - exposedVoidPenalty
      - trumpWaste * wasteWeight;
    return { card, expectedTricksDiff: weightedScore, expectedDiff, se, validSamples };
  });

  scores.sort((left, right) => right.expectedTricksDiff - left.expectedTricksDiff || right.card.rank - left.card.rank);
  if (scores[0].expectedTricksDiff === -Infinity) { return null; }
  // لا قرار على عينات قليلة: أقل عدد عينات مكتملة لأي ورقة مرشحة يجب أن
  // يبلغ نصف العينات المطلوبة على الأقل (وبحد أدنى مطلق 4 عينات). دون
  // ذلك يعود المتصل إلى AI الحالي بدل قرار مبني على عينة أو عينتين —
  // والمتوسط على عينات قليلة مضلل أكثر منه مفيدًا.
  const minCompletedSamples = Math.max(4, Math.ceil(sampleCount / 2));
  if (diagnostics.minValidSamples < minCompletedSamples) { return null; }
  // B-4 (المرحلة 5، المتغير B — نازل بقرار Damon): كسر تعادل بإشارة الشريك.
  // عندما لا يستطيع الحلّ التمييز بين أعلى ورقتين (هامش النتيجة المرجحة
  // ضمن نطاق ضجيج مونت كارلو المقاس ε)، يُتَّبع تشجيع الشريك العام بدل
  // ضجيج المحاكاة: تُبدَّل الورقتان فقط عندما تكون الثانية في نوع مشجَّع
  // والأولى ليست كذلك. يُستشار `encourage` فقط؛ ويُتجاهل `avoid`.
  // التقييد هو المجتمع الذي قاسته التجربة: يد ≤ ورقتين، ولمّة جديدة
  // (قيادة)، وإشارة غير محايدة (مستتبعة من شرط التبديل). يد الخبير من
  // 3–4 أوراق مستثناة عمدًا — غير مقاسة. الهامش على النتيجة المرجحة
  // (لا الخام): فجوة عقوبة حتمية حتى 8 ليست «تعادلًا» بأي معنى يعرفه
  // الحلّ؛ وضجيج هامش المرجحة يساوي ضجيج الهامش الخام (معامل
  // expectedDiff هو 1.0، والحدود الأخرى حتمية لكل ورقة).
  if (hand.length <= 2 && state.trick.plays.length === 0 && scores.length >= 2) {
    const signals = getPartnerDiscardSignals(state, playerId);
    const top = scores[0];
    const second = scores[1];
    const margin = top.expectedTricksDiff - second.expectedTricksDiff;
    const eps = 2 * Math.sqrt(top.se * top.se + second.se * second.se);
    const topEnc = signals.bySuit[top.card.suit] === "encourage";
    const secondEnc = signals.bySuit[second.card.suit] === "encourage";
    if (!topEnc && secondEnc && Number.isFinite(margin) && Number.isFinite(eps) && margin <= eps) {
      scores[0] = second;
      scores[1] = top;
    }
  }
  return { card: scores[0].card, expectedTricksDiff: scores[0].expectedTricksDiff, diagnostics };
}

export interface MidgameRolloutOptions {
  /** عدد التوزيعات الافتراضية المتسقة (15-25 افتراضيًا 16 للأداء). */
  sampleCount?: number;
  /** عمق اللفة التكتيكية باللمم (افتراضي 3). */
  maxDepth?: number;
}

/**
 * AI 4.0 المرحلة 3 — لفة مونت كارلو للأدوار المتوسطة (PIMC مخفف).
 *
 * من اللمّة 6 فصاعدًا، عندما يقود الخبير ولا يحسم التقييم الساكن الفارق بين
 * أفضل المرشحين، يولّد 15-25 توزيعة افتراضية متسقة مع كل ما ظهر على الطاولة
 * (اليد الخاصة + سجل اللمم + عدد أوراق المقاعد فقط — دون قراءة أي يد مخفية)
 * ويختار الورقة ذات أعلى متوسط فوز إحصائي في لفة قصيرة (3 لمم).
 * يعيد null خارج شروطه (غير خبير، ليس قائدًا، مبكرًا، أو يد خارج 5-8).
 */
export function solveMidgameRollout(
  state: MatchState,
  playerId: Seat,
  candidates: Card[],
  level: AiLevel,
  options: MidgameRolloutOptions = {},
): EndgameDecision | null {
  if (level !== "خبير") return null;
  if (state.phase !== "playing" || (!state.bidding.trumpSuit && !state.bidding.isSun)) return null;
  if (state.trick.plays.length !== 0) return null;
  // اللمّة فارغة: التالي هو القائد، فيجب أن يكون اللاعب هو القائد.
  if (state.trick.leaderId !== playerId) return null;
  if (state.matchLog.tricks.length < 5) return null;
  const hand = state.players[playerId].hand;
  if (hand.length < 5 || hand.length > 8) return null;
  const playableIds = new Set(legalCards(hand, state.trick).map((card) => card.id));
  const valid = candidates.filter((card) => playableIds.has(card.id));
  if (valid.length < 2) return null;

  const sampleCount = options.sampleCount ?? 16;
  const maxDepth = options.maxDepth ?? 3;
  const knownKeys = new Set(hand.map((card) => `${card.suit}-${card.rank}`));
  state.matchLog.tricks.forEach((entry) =>
    entry.plays.forEach((play) => knownKeys.add(`${play.card.suit}-${play.card.rank}`)),
  );
  const unseen = createDeck().filter((card) => !knownKeys.has(`${card.suit}-${card.rank}`));

  const sceneKey = ["mid", state.round, state.matchLog.tricks.length, state.bidding.highestBid ?? 0].join(",");
  const sceneHash = Array.from(sceneKey).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 2654435761);
  const { voids: dealVoids } = extractVoidConstraints(state, true);

  const diagnostics: EndgameDiagnostics = {
    samplesRequested: sampleCount * valid.length,
    dealsAccepted: 0,
    simulationsCompleted: 0,
    samplesRejected: 0,
    rejections: {},
    dealAttempts: 0,
    minValidSamples: sampleCount,
  };

  // B-5: التحقق من مدخلات العينة مرة واحدة لكل استدعاء (كما في solveEndgame
  // أعلاه) — نفس البذور ونفس عدّ المرفوضات عند الفشل.
  const sampleValidation = validateSampleInputs(state, playerId, hand, unseen, dealVoids);
  const takeSample = (sample: number): SampleDealResult => {
    if (sampleValidation.reason !== null || sampleValidation.validated === null) {
      return { hands: null, reason: sampleValidation.reason ?? "hand-count-mismatch", attempts: 0 };
    }
    return sampleValidatedDeal(unseen, sampleValidation.validated, dealVoids, hand, playerId, (sceneHash * 37 + sample * 137) >>> 0);
  };

  const scores = valid.map((card) => {
    let totalDiff = 0;
    let validSamples = 0;
    for (let sample = 0; sample < sampleCount; sample += 1) {
      const deal = takeSample(sample);
      diagnostics.dealAttempts += deal.attempts;
      if (deal.hands === null) {
        diagnostics.samplesRejected += 1;
        const reason = deal.reason ?? "hand-count-mismatch";
        diagnostics.rejections[reason] = (diagnostics.rejections[reason] ?? 0) + 1;
        continue;
      }
      diagnostics.dealsAccepted += 1;
      const sim = simulateFromCard(deal.hands, state, playerId, card, (sceneHash * 73 + sample * 211) >>> 0, maxDepth);
      if (!sim.valid) {
        diagnostics.samplesRejected += 1;
        const reason = sim.failureReason ?? "trick-incomplete";
        diagnostics.rejections[reason] = (diagnostics.rejections[reason] ?? 0) + 1;
        continue;
      }
      diagnostics.simulationsCompleted += 1;
      validSamples += 1;
      totalDiff += sim.tricksDiff;
    }
    diagnostics.minValidSamples = Math.min(diagnostics.minValidSamples, validSamples);
    if (validSamples === 0) return { card, expectedTricksDiff: -Infinity };
    return { card, expectedTricksDiff: totalDiff / validSamples };
  });

  scores.sort((left, right) => right.expectedTricksDiff - left.expectedTricksDiff || right.card.rank - left.card.rank);
  if (scores[0].expectedTricksDiff === -Infinity) return null;
  // نفس قاعدة الحد الأدنى للعينات المكتملة كما في solveEndgame.
  const minCompletedSamples = Math.max(4, Math.ceil(sampleCount / 2));
  if (diagnostics.minValidSamples < minCompletedSamples) return null;
  return { card: scores[0].card, expectedTricksDiff: scores[0].expectedTricksDiff, diagnostics };
}
