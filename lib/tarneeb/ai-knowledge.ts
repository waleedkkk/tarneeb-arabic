import { teamOf } from "./engine";
import type { Card, MatchState, Seat, Suit, Team } from "./types";
import { SUITS } from "./types";
import { noteAiCache } from "./ai-runtime";

const SEATS: Seat[] = [0, 1, 2, 3];
// رمز نوع من حرف واحد لبصمات المحتوى (spades ‏s، وhearts ‏h، وclubs ‏c، وdiamonds ‏d).
const SUIT_CODE: Record<Suit, string> = { spades: "s", hearts: "h", clubs: "c", diamonds: "d" };

/**
 * مدخل ذاكرة مؤقتة يتحقق ببصمة محتوى (B-5): النتيجة تُرجَع فقط عندما تطابق
 * بصمة المدخلات الحالية البصمةَ المسجلة وقت الحساب؛ أي تغيير في الحالة
 * (لمّة جديدة، فراغ جديد، يد جديدة) يغيّر البصمة فيُعاد الحساب. البصمة
 * سلسلة دقيقة (مساواة نصية كاملة)، لا تجزئة رقمية — فلا تصادم ممكن.
 * هذا هو «المفتاح الدفاعي» الذي أوصى به تدقيق B-3 (P3-4) بدل ثابت عدم
 * التعديل غير المفروض: المحرك يعيد كائنات جديدة، لكن الذاكرة لا تعتمد
 * على ذلك بعد اليوم — أي تعديل موضعي يُكتشف بإعادة الحساب لا بنتيجة قديمة.
 */
export interface FingerprintCacheEntry<T> {
  result: T;
  fingerprint: string;
}

/** بصمة مدخلات validatePlayLog بالضبط: سجل اللمم + اللمّة الجارية + قائدها ونوعها. */
export function logFingerprint(state: MatchState): string {
  const parts: string[] = [
    `${state.trick.leaderId}${state.trick.leadSuit ? SUIT_CODE[state.trick.leadSuit] : "x"}`,
  ];
  for (const entry of state.matchLog.tricks) {
    for (const play of entry.plays) parts.push(`${play.playerId}${SUIT_CODE[play.card.suit]}${play.card.rank}`);
  }
  parts.push("#");
  for (const play of state.trick.plays) parts.push(`${play.playerId}${SUIT_CODE[play.card.suit]}${play.card.rank}`);
  return parts.join("|");
}

/** بصمة مدخلات buildAiVisibleKnowledge بالضبط: بصمة السجل + اليد الخاصة. */
export function knowledgeFingerprint(state: MatchState, playerId: Seat): string {
  const hand = state.players[playerId]?.hand ?? [];
  return `${logFingerprint(state)}#H${hand.map((card) => `${SUIT_CODE[card.suit]}${card.rank}`).join(",")}`;
}

/** يجمد حاوية نتيجة مخزنة (السجلات والمصفوفات)، بلا تجميد أوراق اللعب نفسها
 *  (مشتركة مع الحالة — لا تُعدَّل أبدًا في lib/، والقراءة وحدها مسموحة). */
function freezeKnowledgeResult(result: AiVisibleKnowledge): void {
  Object.freeze(result);
  Object.freeze(result.seenCards);
  Object.freeze(result.knownCards);
  Object.freeze(result.voidSuitsBySeat);
  SEATS.forEach((seat) => Object.freeze(result.voidSuitsBySeat[seat]));
  if (result.logIssues) Object.freeze(result.logIssues);
  if (result.duplicateCards) Object.freeze(result.duplicateCards);
}

// ذاكرة معرفة بمفتاح كائن الحالة (P3-9، B-5): كل مدخل يحمل بصمة محتوى
// تُتحقق عند كل إصابة؛ والنتائج مجمدة فلا يستطيع أي مستدعٍ تعديل القيم
// المخزنة. صلاحية النتيجة = مساواة البصمة فقط، لا هوية الكائن وحدها.
let knowledgeCache = new WeakMap<object, Map<Seat, FingerprintCacheEntry<AiVisibleKnowledge>>>();

// ذاكرة التحقق الموحد من السجل (B-5): بمفتاح (كائن الحالة، شمول اللمّة
// الجارية)، وبصمة السجل نفسها. تشاركها buildAiVisibleKnowledge و
// extractVoidConstraints (بنوعيها) وsolveEndgame وsolveMidgameRollout،
// فلا يُعاد فحص السجل كاملًا إلا عند تغير محتواه فعلًا.
let validatedLogCache = new WeakMap<object, Map<boolean, FingerprintCacheEntry<ValidatedPlayLog>>>();

// ذاكرة إشارات الشريك (B-5): بمفتاح (كائن الحالة، المقعد)، وبصمة السجل +
// الطرنيب (المدخلان الوحيدان اللذان تقرأهما الإشارات). النتيجة مجمدة.
let partnerSignalsCache = new WeakMap<object, Map<Seat, FingerprintCacheEntry<PartnerDiscardSignals>>>();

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
  /** تشخيص سجل اللعب الذي بُنيت منه المعرفة (لمم مختلة، أوراق مكررة...). */
  logIssues?: LogIssue[];
  /** مفاتيح (نوع-رتبة) الأوراق المكررة: داخل السجل، أو بين اليد والسجل. */
  duplicateCards?: string[];
}

export type AiContractPosture = "neutral" | "secure" | "make-contract" | "urgent-attack" | "measured-defence" | "set-pressure";

function uniqueCards(cards: Card[]): Card[] {
  return [...new Map(cards.map((card) => [card.id, card])).values()];
}

const cardKey = (card: Card): string => `${card.suit}-${card.rank}`;

/** أنواع خلل سجل اللعب التي تمنع استنتاج فراغات موثوقة من لمّة ما. */
export type LogIssueKind =
  | "wrong-order"
  | "repeated-seat"
  | "too-many-plays"
  | "too-few-plays"
  | "duplicate-card"
  | "lead-suit-conflict"
  | "leader-mismatch"
  | "missing-leader"
  | "missing-lead-suit";

export interface LogIssue {
  kind: LogIssueKind;
  /** رقم اللمّة في matchLog.tricks، أو "current" للّمة الجارية. */
  trick: number | "current";
  detail: string;
}

/**
 * قيود الفراغات المستنتجة من سجل لمم موثوق الترتيب — المصدر الوحيد المشترك
 * لكل من buildAiVisibleKnowledge وextractVoidConstraints (المعاد تصديره من
 * ai-endgame.ts)، فلا يمكن أن يختلفا على السجل نفسه.
 */
export interface VoidConstraints {
  /** الأنواع التي ثبت أن كل مقعد خالٍ منها. */
  voids: Record<Seat, Set<Suit>>;
  /** عدد اللمم التي تُخطّيت لخلل فيها (لا يُستنتج منها أي فراغ). */
  malformedTricks: number;
  /** تشخيص منظم لكل خلل (النوع والموضع). */
  issues: LogIssue[];
  /** مفاتيح (نوع-رتبة) الأوراق التي ظهرت أكثر من مرة في السجل. */
  duplicateCards: string[];
}

/** نتيجة التحقق الكاملة من سجل اللعب: الفراغات + الأوراق الظاهرة + التشخيص. */
export interface ValidatedPlayLog extends VoidConstraints {
  /** كل الأوراق الملعوبة الظاهرة (مرة واحدة لكل ورقة، بعد فحص التكرار). */
  seenCards: Card[];
}

/**
 * التحقق الموحد من سجل اللعب واستخراج الفراغات.
 *
 * ضمانات المحرك المعتمدة (lib/tarneeb/engine.ts، playCard — قراءة فقط):
 * اللعب فقط في الدور (القائد ثم المقعد التالي)، بلا تكرار مقعد في اللمّة،
 * بحد أقصى 4 لعبات، وورقة قانونية من يد اللاعب؛ وسجل اللمم يُبنى فقط عند
 * اكتمال لمّة من 4 لعبات بالترتيب. أي سجل يخالف ذلك مستحيل في اللعب الحي،
 * فتُتخطى لمّته ولا يُستنتج منها فراغ، وتُسجَّل في التشخيص بدل إخفائها.
 *
 * ملاحظتان صريحتان:
 * - سجل اللمّة المكتملة (TrickLogEntry) لا يحمل قائدًا مستقلًا ولا نوع
 *   قيادة؛ القائد تعريفيًا هو صاحب أول لعبة ببناء المحرك، والفحص التسلسلي
 *   (+1) هو ما يتحقق من بقية المقاعد. أما اللمّة الجارية فلها قائد ونوع
 *   قيادة مستقلان في state.trick فيُفحصان فعلًا.
 * - «الظهور» و«الاستنتاج» عتبتان مختلفتان: أوراق لمّة مختلة تبقى ظاهرة
 *   (لُعبت على الطاولة فعلًا) فتدخل seenCards، لكن لا يُستنتج منها أي
 *   فراغ. وتكرار الورقة يُفحص قبل أي إزالة تكرار، فلا يخفيه uniqueCards.
 * - التكرار يُحكم على مستوى السجل كله قبل أي استنتاج: ورقة ظهرت مرتين
 *   تجعل ظهورها الصحيح غير مؤكد، فتُستبعد كل لمّة تحويها من الاستنتاج —
 *   بما فيها لمّة الظهور الأول. والظهور نفسه يبقى ممثلًا مرة واحدة.
 * - بيانات اللمّة الجارية (القائد ونوع القيادة) إلزامية عند وجود لعبات:
 *   غيابها خلل مسجَّل (missing-leader / missing-lead-suit)، لا غياب
 *   اختياري للفحص. أما اللمم المكتملة فلا تحمل بيانات مستقلة أصلًا،
 *   فيبقى null فيها مقبولًا؛ واللمّة الجارية الفارغة لا فحص عليها.
 */
export function validatePlayLog(state: MatchState, includeCurrentTrick = true): ValidatedPlayLog {
  // B-5: نتيجة التحقق مخزنة ببصمة السجل؛ أي تغيير في محتواه يعيد الحساب.
  // لا noteAiCache هنا — عدادات الأداء تبقى على ذاكرتي المعرفة والتوزيع
  // كما كانت، فيبقى معدل الإصابة قبل/بعد قابلًا للمقارنة.
  const fingerprint = logFingerprint(state);
  const cachedByFlag = validatedLogCache.get(state as object);
  const cachedEntry = cachedByFlag?.get(includeCurrentTrick);
  if (cachedEntry && cachedEntry.fingerprint === fingerprint) return cachedEntry.result;
  const voids: Record<Seat, Set<Suit>> = { 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() };
  const issues: LogIssue[] = [];
  const duplicateCards: string[] = [];
  const seenKeys = new Set<string>();
  const seenCards: Card[] = [];
  let malformedTricks = 0;

  // Pass 1 — whole-log scan, before any void inference. In log order:
  // every trick's card keys, a global count per key, and the visible cards
  // (first occurrence wins). A key seen twice anywhere in the log makes the
  // true appearance of that card uncertain, so EVERY trick containing it is
  // barred from void inference in pass 2 — not just the trick of the second
  // occurrence. Visibility is unaffected: each card stays visible once.
  const trickList: Array<{ plays: Array<{ playerId: Seat; card: Card }>; location: number | "current" }> = [];
  state.matchLog.tricks.forEach((entry, index) => trickList.push({ plays: entry.plays, location: index }));
  if (includeCurrentTrick) trickList.push({ plays: state.trick.plays, location: "current" });
  const keyCounts = new Map<string, number>();
  const trickKeySets: Array<Set<string>> = [];
  for (const { plays } of trickList) {
    const keys = new Set<string>();
    for (const play of plays) {
      const key = cardKey(play.card);
      keys.add(key);
      const count = (keyCounts.get(key) ?? 0) + 1;
      keyCounts.set(key, count);
      if (count === 2) duplicateCards.push(key);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        seenCards.push(play.card);
      }
    }
    trickKeySets.push(keys);
  }
  const duplicatedKeys = new Set<string>();
  for (const [key, count] of keyCounts) if (count > 1) duplicatedKeys.add(key);

  const processTrick = (
    plays: Array<{ playerId: Seat; card: Card }>,
    leaderId: Seat | null,
    declaredLeadSuit: Suit | null,
    expectedPlayCount: 4 | null,
    location: number | "current",
    trickKeys: Set<string>,
  ): void => {
    let valid = true;
    const flag = (kind: LogIssueKind, detail: string): void => {
      issues.push({ kind, trick: location, detail });
      valid = false;
    };
    if (plays.length === 0) {
      // لمّة جارية فارغة: طبيعية، لا استنتاج ولا تشخيص. أما لمّة مكتملة
      // بلا لعبات فمستحيلة (المحرك لا يسجل إلا لمّة من 4 لعبات).
      if (expectedPlayCount !== null) {
        issues.push({ kind: "too-few-plays", trick: location, detail: "completed trick with no plays" });
        malformedTricks += 1;
      }
      return;
    }
    if (location === "current") {
      // اللمّة الجارية تحمل بيانات مستقلة؛ وعند وجود لعبات يكون غياب
      // القائد أو نوع القيادة خللًا مسجَّلًا — لا يُمرَّر null كغياب
      // اختياري للفحص. (الفحصان التاليان — leader-mismatch و
      // lead-suit-conflict — لا يعملان إلا عند وجود القيمتين.)
      if (leaderId === null) flag("missing-leader", "current trick has plays but leaderId is null");
      if (declaredLeadSuit === null) flag("missing-lead-suit", "current trick has plays but leadSuit is null");
    }
    if (plays.length > 4) flag("too-many-plays", `${plays.length} plays in one trick`);
    else if (expectedPlayCount !== null && plays.length < expectedPlayCount) {
      flag("too-few-plays", `${plays.length} plays in a completed trick`);
    }
    const seats = new Set<Seat>();
    for (const play of plays) {
      if (seats.has(play.playerId)) {
        flag("repeated-seat", `seat ${play.playerId} plays twice in one trick`);
        break;
      }
      seats.add(play.playerId);
    }
    if (leaderId !== null && plays[0].playerId !== leaderId) {
      flag("leader-mismatch", `first play by seat ${plays[0].playerId}, leader is ${leaderId}`);
    }
    for (let i = 1; i < plays.length; i += 1) {
      if (plays[i].playerId !== ((plays[i - 1].playerId + 1) % 4) as Seat) {
        flag("wrong-order", `seat ${plays[i].playerId} follows seat ${plays[i - 1].playerId}`);
        break;
      }
    }
    const leadSuit = plays[0].card.suit;
    if (declaredLeadSuit !== null && declaredLeadSuit !== leadSuit) {
      flag("lead-suit-conflict", `declared lead ${declaredLeadSuit} but first card is ${leadSuit}`);
    }
    // تكرار على مستوى السجل كله: أي مفتاح مكرر في هذه اللمّة يمنع
    // الاستنتاج منها كلها — بما فيها لمّة الظهور الأول، التي لم يعد
    // يُوثق باستنتاجاتها بعد أن صار ظهور الورقة فيها غير مؤكد.
    for (const key of trickKeys) {
      if (duplicatedKeys.has(key)) flag("duplicate-card", `card ${key} played twice in the log`);
    }
    if (!valid) { malformedTricks += 1; return; }
    for (let i = 1; i < plays.length; i += 1) {
      if (plays[i].card.suit !== leadSuit) voids[plays[i].playerId].add(leadSuit);
    }
  };

  trickList.forEach(({ plays, location }, index) => {
    const isCurrent = location === "current";
    processTrick(
      plays,
      isCurrent ? state.trick.leaderId : null,
      isCurrent ? state.trick.leadSuit : null,
      isCurrent ? null : 4,
      location,
      trickKeySets[index],
    );
  });
  const result: ValidatedPlayLog = { voids, malformedTricks, issues, duplicateCards, seenCards };
  let byFlag = cachedByFlag;
  if (!byFlag) {
    byFlag = new Map<boolean, FingerprintCacheEntry<ValidatedPlayLog>>();
    validatedLogCache.set(state as object, byFlag);
  }
  byFlag.set(includeCurrentTrick, { result, fingerprint });
  return result;
}

/**
 * استخراج قيود الفراغات — غلاف رقيق فوق validatePlayLog (نفس القواعد).
 * malformedTricks وlogIssues للكتابة فقط في الإنتاج (P3-10): لا قرار
 * يقرأهما — اللمم المختلة تُستبعد من استنتاج الفراغات، لكن عددها لا يؤثر
 * في أي قرار؛ هل يجب أن يؤثر سجل مختل في القرار سؤال مفتوح لدامون (G6).
 * تُقرأ في الاختبارات فقط (tests/batch1-dealing.test.ts).
 */
export function extractVoidConstraints(state: MatchState, includeCurrentTrick = true): VoidConstraints {
  const validated = validatePlayLog(state, includeCurrentTrick);
  // B-5: نُسخ جديدة من المجموعات والمصفوفات في كل استدعاء — فلا يستطيع
  // أي مستدعٍ تعديل المجموعات المخزنة داخل نتيجة validatePlayLog.
  return {
    voids: {
      0: new Set(validated.voids[0]),
      1: new Set(validated.voids[1]),
      2: new Set(validated.voids[2]),
      3: new Set(validated.voids[3]),
    },
    malformedTricks: validated.malformedTricks,
    issues: [...validated.issues],
    duplicateCards: [...validated.duplicateCards],
  };
}

/** يبني معرفة الخصم من السجل العام واللمّة الجارية، مع يده الخاصة فقط.
 * النتيجة مخزنة ببصمة محتوى (B-5): تُرجَع فقط عندما تطابق بصمة اليد
 * والسجل الحالية البصمةَ المسجلة؛ أي تعديل موضعي للحالة بعد التخزين
 * يُكتشف فيُعاد الحساب. والنتيجة مجمدة فلا يستطيع أي مستدعٍ تعديلها. */
export function buildAiVisibleKnowledge(state: MatchState, playerId: Seat): AiVisibleKnowledge {
  const fingerprint = knowledgeFingerprint(state, playerId);
  const cachedBySeat = knowledgeCache.get(state as object);
  const cachedEntry = cachedBySeat?.get(playerId);
  if (cachedEntry && cachedEntry.fingerprint === fingerprint) {
    noteAiCache(true);
    return cachedEntry.result;
  }
  noteAiCache(false);
  // الفراغات والأوراق الظاهرة من المصدر الموحد نفسه الذي يستخدمه
  // extractVoidConstraints — فلا يمكن أن يختلفا على السجل نفسه.
  const validated = validatePlayLog(state, true);
  const voidSuitsBySeat: Record<Seat, Suit[]> = { 0: [], 1: [], 2: [], 3: [] };
  SEATS.forEach((seat) => { voidSuitsBySeat[seat] = [...validated.voids[seat]]; });
  const seenCards = validated.seenCards;
  const ownHand = state.players[playerId]?.hand ?? [];
  // تضارب هوية: ورقة في اليد وفي السجل معًا مستحيلة فيزيائيًا؛ تُسجَّل في
  // التشخيص بدل أن يخفيها uniqueCards بصمت.
  const seenKeys = new Set(seenCards.map(cardKey));
  const handConflicts = ownHand
    .map(cardKey)
    .filter((key, index, keys) => seenKeys.has(key) && keys.indexOf(key) === index);
  const duplicateCards = [...validated.duplicateCards];
  for (const key of handConflicts) if (!duplicateCards.includes(key)) duplicateCards.push(key);
  const result: AiVisibleKnowledge = {
    seenCards,
    knownCards: uniqueCards([...ownHand, ...seenCards]),
    voidSuitsBySeat,
    logIssues: validated.issues,
    duplicateCards,
  };
  // B-5: تجميد النتيجة قبل التخزين (لا تعديل للقيم المخزنة)، وتخزين
  // بخريطة واحدة لا خريطتين مؤقتتين كما كان (كان الكود يبني خريطة
  // مؤقتة تُرمى ثم خريطة ثانية تُخزَّن — نفس السلوك، بلا قمامة).
  freezeKnowledgeResult(result);
  let bySeat = cachedBySeat;
  if (!bySeat) {
    bySeat = new Map<Seat, FingerprintCacheEntry<AiVisibleKnowledge>>();
    knowledgeCache.set(state as object, bySeat);
  }
  bySeat.set(playerId, { result, fingerprint });
  return result;
}

export function clearAiKnowledgeCache(): void {
  knowledgeCache = new WeakMap<object, Map<Seat, FingerprintCacheEntry<AiVisibleKnowledge>>>();
}

export function clearAiValidatedLogCache(): void {
  validatedLogCache = new WeakMap<object, Map<boolean, FingerprintCacheEntry<ValidatedPlayLog>>>();
}

export function clearAiPartnerSignalsCache(): void {
  partnerSignalsCache = new WeakMap<object, Map<Seat, FingerprintCacheEntry<PartnerDiscardSignals>>>();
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
  // B-5: الإشارات مخزنة ببصمة السجل + الطرنيب (المدخلان الوحيدان اللذان
  // تقرأهما)؛ النتيجة مجمدة. تُستدعى عشرات المرات في القرار الواحد
  // (عبر buildPartnerBeliefs وscoreLeadPlan)، فالتخزين هنا يغني عن
  // مسح السجل في كل مرة.
  const fingerprint = `${logFingerprint(state)}#T${state.bidding.trumpSuit ?? "x"}`;
  const cachedBySeat = partnerSignalsCache.get(state as object);
  const cachedEntry = cachedBySeat?.get(playerId);
  if (cachedEntry && cachedEntry.fingerprint === fingerprint) return cachedEntry.result;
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

  const result: PartnerDiscardSignals = {
    encourage: SUITS.filter((suit) => bySuit[suit] === "encourage"),
    avoid: SUITS.filter((suit) => bySuit[suit] === "avoid"),
    bySuit,
  };
  Object.freeze(result);
  Object.freeze(result.encourage);
  Object.freeze(result.avoid);
  Object.freeze(result.bySuit);
  let bySeat = cachedBySeat;
  if (!bySeat) {
    bySeat = new Map<Seat, FingerprintCacheEntry<PartnerDiscardSignals>>();
    partnerSignalsCache.set(state as object, bySeat);
  }
  bySeat.set(playerId, { result, fingerprint });
  return result;
}
