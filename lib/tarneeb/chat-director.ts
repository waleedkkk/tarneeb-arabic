/**
 * المخرج المركزي للحوارات (Chat Director).
 * القرار: حدث → سياق → أهمية → شخصية → هل يتكلم؟ → فئة → متكلم → سطر.
 * يعمل محليًا بالكامل (مكتبة + قواعد، بلا LLM)، وخفيف (حسابات O(1)).
 *
 * قواعد الصمت مقدسة: الأحداث العادية لا تنتج فقاعات. التبريد يُقاس
 * بعدد الأحداث (حتمي وقابل للاختبار)، لا بالزمن.
 */
import { teamOf } from "./engine";
import {
  getPersonaLibrary,
  getPersonalityProfile,
  getRoundTeamStatus,
  speechThresholdFor,
} from "./persona-dialogue";
import type {
  ChatContext,
  ChatDecision,
  ChatLevel,
  ConversationThread,
  DialogueCategory,
  DialogueIntent,
  DialogueLine,
  DialogueMood,
} from "./chat-types";
import type { MatchState, ResolvedTrick, Seat } from "./types";

export type DirectorRng = () => number;

export const CHAT_TUNING = {
  /** حدث ملحمي يتجاوز تبريد الطاولة والفئة (لا تبريد المتكلم — متحدث واحد فقط). */
  epicImportance: 90,
  /** أحداث يجب مرورها بعد أي فقاعة عادية قبل التالية. */
  globalCooldownEvents: 2,
  /** أحداث قبل أن يعود نفس المتكلم. */
  speakerCooldownEvents: 4,
  /** أحداث قبل تكرار نفس الفئة. */
  categoryCooldownEvents: 3,
  /** طول سجل النصوص لمنع التكرار المباشر. */
  historySize: 12,
  /** أقصى فقاعات في خيط محادثة واحد (افتتاحية + ردود). */
  maxThreadDepth: 3,
  /** عمر الخيط بالأحداث من الافتتاحية. */
  threadTtlClocks: 8,
  /** أحداث قبل مخاطبة نفس اللاعب باسمه مجددًا. */
  nameCooldownClocks: 8,
  /** عمر ذاكرة الموضوع (للـcallback) بالأحداث. */
  callbackTtlClocks: 6,
} as const;

export interface DirectorResult extends ChatDecision {
  text: string | null;
  emoji?: string;
}

interface DirectorMemory {
  clock: number;
  lastGlobalBubble: number;
  lastSpeakerEvent: Record<number, number>;
  lastCategoryEvent: Record<string, number>;
  recentTexts: string[];
  /** آخر حدث لعب قيّمناه (لمّة/مزايدة، تكلم أم صمت) — الاجتماعي لا يعلو عليه. */
  lastGameEvent: { clock: number; importance: number };
  /**
   * ساعة حدث اللعب عند آخر إيموجي قيّمناه — إيموجي بلا حدث لعب بينه وبين
   * سابقه ينهار (الأحدث يلغي الأقدم): رد واحد مهما توالى الإرسال.
   */
  lastEmojiGameClock: number;
  emojiTicketSeq: number;
  latestEmojiTicketId: number;
  /** خيط المحادثة المفتوح (مزاح متبادل قصير) أو null. */
  thread: ConversationThread | null;
  threadSeq: number;
  /** آخر مخاطبة بالاسم (ساعة) — لمنع التكرار المصطنع. */
  lastNamedClock: number;
  banterTicketSeq: number;
  latestBanterTicketId: number;
  /** آخر موضوع منطوق (للـcallback القصير) أو null. */
  lastTopic: { category: DialogueCategory; clock: number; round: number } | null;
  matchId: string | null;
  roundNo: number | null;
}

function freshMemory(): DirectorMemory {
  return {
    clock: 0,
    lastGlobalBubble: -1000,
    lastSpeakerEvent: {},
    lastCategoryEvent: {},
    recentTexts: [],
    lastGameEvent: { clock: -1000, importance: 0 },
    lastEmojiGameClock: -1,
    emojiTicketSeq: 0,
    latestEmojiTicketId: 0,
    thread: null,
    threadSeq: 0,
    lastNamedClock: -1000,
    banterTicketSeq: 0,
    latestBanterTicketId: 0,
    lastTopic: null,
    matchId: null,
    roundNo: null,
  };
}

let memory: DirectorMemory = freshMemory();

/** تصفير ذاكرة المخرج — للاختبارات وبداية المباريات فقط. */
export function resetChatDirector(): void {
  memory = freshMemory();
}

/**
 * مزامنة دورة الحياة: مباراة جديدة تصفّر كل شيء، وجولة جديدة تُسقط
 * السياق الاجتماعي (الخيوط والمواضيع) مع بقاء مكافحة السبام والسجل.
 * تُستدعى أول كل تقييم — بلا حاجة للمس ملفات اللعب.
 */
function syncLifecycle(state: MatchState): void {
  if (memory.matchId !== state.matchId) {
    const roundNo = state.round;
    memory = freshMemory();
    memory.matchId = state.matchId;
    memory.roundNo = roundNo;
    return;
  }
  if (memory.roundNo !== state.round) {
    memory.roundNo = state.round;
    memory.thread = null;
    memory.lastTopic = null;
    memory.lastGameEvent = { clock: -1000, importance: 0 };
  }
}

export function levelForImportance(importance: number): ChatLevel {
  if (importance >= CHAT_TUNING.epicImportance) return "EPIC";
  if (importance >= 60) return "HIGH";
  if (importance >= 25) return "NORMAL";
  return "LOW";
}

/** يبني سياق لحظة لمّة محسومة من الحالة الموثوقة (قراءة فقط). */
export function buildTrickContext(
  state: MatchState,
  lastTrick: ResolvedTrick,
  speakerSeat?: number,
): ChatContext {
  const tricks = state.matchLog?.tricks ?? [];
  const trickNumber = tricks.length;
  const winnerSeat = lastTrick.winnerId;
  const trump = state.bidding.trumpSuit;
  const winningPlay = lastTrick.plays.find((p) => p.playerId === winnerSeat);
  const winningCard = winningPlay?.card;
  const isTrumpCard = !!trump && winningCard?.suit === trump;
  const wasTrumpCut = isTrumpCard && lastTrick.leadSuit !== null && lastTrick.leadSuit !== trump;
  const wasUnexpectedCut = wasTrumpCut && (winningCard?.rank ?? 14) <= 10;
  const highCardCaptured = (winningCard?.rank ?? 0) === 14 || (isTrumpCard && (winningCard?.rank ?? 0) >= 13);

  const highestBid = state.bidding.highestBid;
  const bidderSeat = state.bidding.highestBidder;
  const contract =
    highestBid !== null && bidderSeat !== null
      ? {
          bidderTeam: teamOf(bidderSeat) as 0 | 1,
          target: highestBid,
          bidderTricks: state.tricksWon[teamOf(bidderSeat)] ?? 0,
          defenderTricks: state.tricksWon[teamOf(bidderSeat) === 0 ? 1 : 0] ?? 0,
          broken: false,
          fulfilled: false,
        }
      : null;
  if (contract) {
    contract.broken = contract.defenderTricks >= 14 - contract.target;
    contract.fulfilled = contract.bidderTricks >= contract.target;
  }

  const winnerTeam = teamOf(winnerSeat);
  const status = getRoundTeamStatus(state, winnerTeam);
  const roundEvent: ChatContext["roundEvent"] = status.isContractBroken
    ? "contract-broken"
    : status.isContractFulfilled
      ? "contract-fulfilled"
      : status.isTeamLosingRound
        ? "losing"
        : status.isTeamInCrisis
          ? "crisis"
          : "none";

  const speaker = speakerSeat ?? winnerSeat;
  // قطع مرصود لعقد الطالب: حقيقة من الحالة (الفائز ≠ فريق الطالب)، لا استنتاج نية.
  const stolenByOpponent =
    wasTrumpCut && contract !== null && winnerTeam !== contract.bidderTeam;
  return {
    trickNumber,
    totalTricksWon: state.tricksWon[winnerTeam] ?? 0,
    tricksRemaining: Math.max(0, 13 - trickNumber),
    scores: { team0: state.scores[0] ?? 0, team1: state.scores[1] ?? 0 },
    contract,
    trick: {
      winnerSeat,
      wasTrumpCut,
      wasUnexpectedCut,
      highCardCaptured,
      winnerIsHuman: state.players[winnerSeat]?.isHuman ?? winnerSeat === 0,
      stolenByOpponent,
    },
    gamePhase: trickNumber <= 4 ? "early" : trickNumber <= 9 ? "mid" : trickNumber <= 12 ? "late" : "decisive",
    relationship: {
      speaker,
      isPartnerOfWinner: speaker !== winnerSeat && teamOf(speaker as Seat) === winnerTeam,
      isOpponentOfWinner: teamOf(speaker as Seat) !== winnerTeam,
    },
    roundEvent,
  };
}

/** ضغط العقد (25/12/0) — يُستخدم في الأهمية واختيار المتكلم معًا. */
export function contractPressureBonus(contract: ChatContext["contract"]): number {
  if (!contract || contract.broken || contract.fulfilled) return 0;
  const remaining = 13 - (contract.bidderTricks + contract.defenderTricks);
  if (remaining > 0 && contract.target - contract.bidderTricks === remaining) {
    return 25; // ضغط العقد: يجب الفوز بكل المتبقي
  }
  if (remaining > 0 && contract.target - contract.bidderTricks <= 2) {
    return 12; // يقترب من تحقيق العقد
  }
  return 0;
}

/** أهمية الموقف 0-100 من عوامل مرجحة قابلة للضبط (انظر CHAT_TUNING والثوابت). */
export function calculateImportance(ctx: ChatContext): number {
  let score =
    ctx.trickNumber >= 13 ? 35 : ctx.trickNumber >= 10 ? 20 : ctx.trickNumber >= 5 ? 10 : 5;
  if (ctx.trick.wasTrumpCut) score += 25;
  if (ctx.trick.wasUnexpectedCut) score += 15;
  if (ctx.trick.highCardCaptured) score += 10;
  // صلة اجتماعية: فوز البشري يستحق تعليق الشريك — يسمع اللاعب ردًا على لعبه.
  if (ctx.trick.winnerIsHuman) score += 8;
  if (ctx.roundEvent === "contract-broken") {
    score += 60;
  } else {
    score += contractPressureBonus(ctx.contract);
  }
  if (ctx.roundEvent === "losing") score += 8;
  return Math.max(0, Math.min(100, Math.round(score)));
}

type SpeakerRole = "winner" | "partner" | "opponent" | "social";

export interface SpeakerCandidate {
  seat: number;
  role: SpeakerRole;
}

const ROLE_TARGETS: Record<SpeakerRole, DialogueLine["target"][]> = {
  winner: ["table", "self", "opponent"],
  partner: ["partner", "table"],
  opponent: ["opponent", "table"],
  social: ["table", "partner"],
};

/**
 * ملاءمة سمات الشخصية للفئة: الساخر يفوز بلحظات المشاكسة، المرح بلحظات
 * الضحك، العاطفي بلحظات الخطأ/الفشل. صفر للفئات المحايدة.
 */
export function traitRelevanceFor(
  profile: { humor: number; teasing: number; emotionality: number },
  category: DialogueCategory,
): number {
  if (category === "teasing" || category === "opponent") return profile.teasing * 0.4;
  if (category === "humor" || category === "social" || category === "surprise") {
    return profile.humor * 0.3;
  }
  if (category === "mistake" || category === "failure") return profile.emotionality * 0.3;
  return 0;
}

/**
 * عقوبة المتكلم الأخير: من تكلم للتو يُخصم بقوة حتى لو ثرثار —
 * تمنع الهيمنة دون تناوب آلي (round-robin ممنوع).
 */
export function recencyPenaltyFor(speakerRest: number): number {
  if (speakerRest >= 6) return 0;
  return (6 - speakerRest) * 1.5;
}

/** مرشحو الكلام للحظة (مقاعد AI فقط — البشري لا يتكلم تلقائيًا أبدًا). */
export function candidateSpeakers(ctx: ChatContext, state: MatchState): SpeakerCandidate[] {
  const candidates: SpeakerCandidate[] = [];
  const isAi = (seat: number) => !state.players[seat]?.isHuman;
  if (isAi(ctx.trick.winnerSeat)) {
    candidates.push({ seat: ctx.trick.winnerSeat, role: "winner" });
  } else {
    const partnerSeat = ((ctx.trick.winnerSeat + 2) % 4) as Seat;
    if (isAi(partnerSeat)) candidates.push({ seat: partnerSeat, role: "partner" });
  }
  if (ctx.trick.wasTrumpCut) {
    const winnerTeam = teamOf(ctx.trick.winnerSeat);
    const victim = [0, 1, 2, 3].find((seat) => teamOf(seat as Seat) !== winnerTeam && isAi(seat));
    if (victim !== undefined && !candidates.some((c) => c.seat === victim)) {
      candidates.push({ seat: victim, role: "opponent" });
    }
  }
  // لعبة بشرية قوية مرصودة (ورقة عالية) تستحق وخزة خصم — بفرصة مخفضة.
  if (ctx.trick.winnerIsHuman && ctx.trick.highCardCaptured) {
    const winnerTeam = teamOf(ctx.trick.winnerSeat);
    const teaser = [0, 1, 2, 3].find((seat) => teamOf(seat as Seat) !== winnerTeam && isAi(seat));
    if (teaser !== undefined && !candidates.some((c) => c.seat === teaser)) {
      candidates.push({ seat: teaser, role: "opponent" });
    }
  }
  return candidates.slice(0, 3);
}

/**
 * مكافأة الحدث الاجتماعي للمرشح — لمن صنع اللعبة أو استفاد أو خسر:
 * التباهي للفائز القوي، الثناء للشريك، الانقضاض للمشاكس، والتوتر لفريق العقد.
 */
export function eventBonusFor(
  seat: number,
  role: SpeakerRole,
  ctx: ChatContext,
  profile: { teasing: number },
): number {
  const strongPlay = ctx.trick.highCardCaptured || ctx.trick.wasUnexpectedCut;
  let bonus = 0;
  if (strongPlay && seat === ctx.trick.winnerSeat) bonus += 1.5;
  if (strongPlay && role === "partner") bonus += 1;
  if (strongPlay && role === "opponent" && profile.teasing >= 5) bonus += 1;
  if (contractPressureBonus(ctx.contract) > 0 && ctx.contract) {
    if (teamOf(seat as Seat) === ctx.contract.bidderTeam) bonus += 1;
  }
  return bonus;
}

/** الفئة الأساسية للحظة حسب الدور — يضبطها المزاج والشخصية لاحقًا. */
export function primaryCategoryFor(ctx: ChatContext, role: SpeakerRole): DialogueCategory {
  if (ctx.roundEvent === "contract-broken") return role === "winner" ? "contract" : "partner";
  if (ctx.trick.wasUnexpectedCut) return "surprise";
  // اللمّة المسروقة من عقد الطالب: لحظة المشاكس — الساخر يتفوق هنا.
  if (ctx.trick.stolenByOpponent) return role === "opponent" ? "teasing" : "trump";
  if (ctx.trick.wasTrumpCut) return role === "opponent" ? "opponent" : "trump";
  if (ctx.trick.highCardCaptured) return "trick";
  if (ctx.roundEvent === "losing") return "failure";
  if (ctx.roundEvent === "crisis") return "contract";
  if (ctx.roundEvent === "contract-fulfilled") return "success";
  if (role === "partner") return "partner";
  if (role === "opponent") return "opponent";
  return "success";
}

/** المزاج الأنسب للفئة حسب بصمة الشخصية — الجاد يبقى جادًا. */
export function pickMoodFor(
  profile: { seriousness: number; excitement: number; emotionality: number; sarcasm: number; teasing: number },
  category: DialogueCategory,
  importance: number,
): DialogueMood {
  switch (category) {
    case "teasing":
      if (profile.teasing >= 5) return "teasing";
      return profile.sarcasm >= 5 ? "sarcastic" : "playful";
    case "surprise":
      return "surprised";
    case "mistake":
      if (profile.seriousness >= 7) return "serious";
      return profile.emotionality >= 6 ? "frustrated" : "calm";
    case "failure":
      return profile.seriousness >= 7 ? "serious" : "frustrated";
    case "success":
      if (profile.seriousness >= 8) return "calm";
      return importance >= 75 ? "excited" : "happy";
    case "partner":
      return profile.seriousness >= 8 ? "calm" : "happy";
    case "contract":
      if (importance >= 70) return profile.excitement >= 7 ? "excited" : "serious";
      return profile.seriousness >= 6 ? "serious" : "confident";
    case "trump":
      if (profile.excitement >= 7) return "excited";
      return profile.seriousness >= 6 ? "calm" : "confident";
    case "humor":
      return profile.seriousness >= 8 ? "calm" : "playful";
    case "social":
      // الرد الاجتماعي قصير وخفيف — الجاد يبقى مقتضبًا.
      return profile.seriousness >= 8 ? "calm" : "playful";
    case "opponent":
      if (profile.teasing >= 5) return "teasing";
      return profile.sarcasm >= 5 ? "sarcastic" : "calm";
    default:
      return "calm";
  }
}

export interface LineSelection {
  personaId: string;
  category: DialogueCategory;
  mood: DialogueMood;
  importance: number;
  recentTexts: string[];
  rng?: DirectorRng;
  /**
   * نية الرد المطلوبة: تُقصي كل سطر بلا نفس النية، وتشترط replyTo يطابق
   * replyToCategory. غيابها (حدث لعب) يُقصي خطوط الرد السياقية.
   */
  intent?: DialogueIntent | null;
  replyToCategory?: DialogueCategory | null;
  /**
   * اسم المخاطَب للتعويض في "{name}": سطر يحمل القالب بلا اسم متاح يُستبعد.
   */
  speakerName?: string | null;
  /**
   * تفعيل خطوط الاستدعاء (callback): سطر isCallback يُختار فقط عند نشاط
   * ذاكرة الموضوع — وإلا يُستبعد كأي سطر سياقي.
   */
  callbackActive?: boolean;
}

/** اختيار مرجح من المؤهلين (فئة + نطاق أهمية + خارج السجل) بتفضيل الشخصية. */
export function selectDialogueLine(selection: LineSelection): DialogueLine | null {
  const {
    personaId,
    category,
    mood,
    importance,
    recentTexts,
    rng = Math.random,
    intent = null,
    replyToCategory = null,
    speakerName = null,
    callbackActive = false,
  } = selection;
  const profile = getPersonalityProfile(personaId);
  // النص المخزن في السجل مُعوَّض — قارن بالصيغتين لمنع تكرار سطر الاسم.
  const isRecent = (line: DialogueLine): boolean =>
    recentTexts.includes(line.text) ||
    (speakerName !== null && recentTexts.includes(line.text.replace("{name}", speakerName)));
  const eligible = getPersonaLibrary(personaId).filter((line) => {
    if (line.category !== category) return false;
    if (importance < line.minImportance || importance > line.maxImportance) return false;
    if (isRecent(line)) return false;
    if (intent !== null) {
      // مسار الرد: نية مطابقة + سياق سابق معلن فقط — لا تخمين.
      if (line.intent !== intent) return false;
      if (!line.replyTo || replyToCategory === null || !line.replyTo.includes(replyToCategory)) {
        return false;
      }
    } else if (line.intent !== undefined) {
      // مسار اللعب: خطوط الرد السياقية لا تصلح تعليقًا مباشرًا.
      return false;
    }
    if (line.isCallback === true && !callbackActive) return false;
    if (line.text.includes("{name}") && speakerName === null) return false;
    return true;
  });
  const pool =
    eligible.length > 0
      ? eligible
      : getPersonaLibrary(personaId).filter((line) => {
          if (line.category !== category) return false;
          if (isRecent(line)) return false;
          if (intent !== null) {
            if (line.intent !== intent) return false;
            if (!line.replyTo || replyToCategory === null || !line.replyTo.includes(replyToCategory)) {
              return false;
            }
          } else if (line.intent !== undefined) {
            return false;
          }
          if (line.isCallback === true && !callbackActive) return false;
          if (line.text.includes("{name}") && speakerName === null) return false;
          return true;
        });
  if (pool.length === 0) return null;
  const weights = pool.map(
    (line) =>
      1 +
      (profile.preferredCategories.includes(line.category) ? 1.5 : 0) +
      (line.mood === mood ? 1 : 0),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return substituteName(pool[i], speakerName);
  }
  return substituteName(pool[pool.length - 1], speakerName);
}

/** تعويض "{name}" باسم المخاطَب الحقيقي (لا أسماء ثابتة في الكود أبدًا). */
function substituteName(line: DialogueLine, speakerName: string | null): DialogueLine {
  if (speakerName === null || !line.text.includes("{name}")) return line;
  if (memory.clock - memory.lastNamedClock < CHAT_TUNING.nameCooldownClocks) return line;
  memory.lastNamedClock = memory.clock;
  return { ...line, text: line.text.replace("{name}", speakerName) };
}

export interface TrickMomentInput {
  state: MatchState;
  lastTrick: ResolvedTrick;
  /** اسم حساب البشري (اختياري) — للمخاطبة عند استهدافه، وإلا يُستبعد سطر الاسم. */
  humanName?: string;
}

export interface BidMomentInput {
  state: MatchState;
  bidderId: Seat;
  bid: number;
  humanName?: string;
}

/** تقييم لحظة لمّة: القرار الكامل (صمت افتراضيًا، كلام للمهم فقط). */
export function evaluateTrickMoment(input: TrickMomentInput, rng: DirectorRng = Math.random): DirectorResult {
  syncLifecycle(input.state);
  memory.clock += 1;
  const silent = (importance: number, level: ChatLevel): DirectorResult => ({
    shouldSpeak: false,
    importance,
    level,
    category: null,
    mood: null,
    speaker: null,
    target: null,
    intent: null,
    text: null,
  });

  const ctx = buildTrickContext(input.state, input.lastTrick);
  const importance = calculateImportance(ctx);
  const level = levelForImportance(importance);
  memory.lastGameEvent = { clock: memory.clock, importance };
  closeThreadOnBigEvent(level);
  if (level === "LOW") return silent(importance, level);

  const isEpic = level === "EPIC";
  if (!isEpic && memory.clock - memory.lastGlobalBubble < CHAT_TUNING.globalCooldownEvents) {
    return silent(importance, level);
  }

  const scored = candidateSpeakers(ctx, input.state)
    .map((candidate) => {
      const profile = getPersonalityProfile(playerPersonaOf(input.state, candidate.seat));
      const threshold = speechThresholdFor(profile);
      const category = primaryCategoryFor(ctx, candidate.role);
      const speakerCool = memory.clock - (memory.lastSpeakerEvent[candidate.seat] ?? -1000);
      const categoryCool = memory.clock - (memory.lastCategoryEvent[category] ?? -1000);
      const passes =
        importance >= threshold &&
        (isEpic || speakerCool >= CHAT_TUNING.speakerCooldownEvents) &&
        (isEpic || categoryCool >= CHAT_TUNING.categoryCooldownEvents);
      return {
        candidate,
        profile,
        category,
        passes,
        score:
          profile.chatFrequency +
          (profile.preferredCategories.includes(category) ? 2 : 0) +
          traitRelevanceFor(profile, category) +
          eventBonusFor(candidate.seat, candidate.role, ctx, profile) -
          // وخزة الخصم على لعبة بشرية بفرصة مخفضة — الشريك أولًا دائمًا.
          (candidate.role === "opponent" && ctx.trick.winnerIsHuman ? 1.5 : 0) -
          recencyPenaltyFor(speakerCool),
        rest: speakerCool,
      };
    })
    .filter((entry) => entry.passes)
    .sort((a, b) => b.score - a.score || a.candidate.seat - b.candidate.seat);

  let chosen = scored[0];
  if (!chosen && isEpic) {
    // الملحمي يختار الأقل حداثة ممن يجتاز العتبة (لا يكسر تناوب المتكلمين).
    const fallback = candidateSpeakers(ctx, input.state)
      .map((candidate) => {
        const profile = getPersonalityProfile(playerPersonaOf(input.state, candidate.seat));
        return {
          candidate,
          profile,
          category: primaryCategoryFor(ctx, candidate.role),
          score: profile.chatFrequency,
          rest: memory.clock - (memory.lastSpeakerEvent[candidate.seat] ?? -1000),
        };
      })
      .filter((entry) => importance >= speechThresholdFor(entry.profile))
      .sort((a, b) => b.rest - a.rest || a.candidate.seat - b.candidate.seat)[0];
    if (fallback) chosen = { ...fallback, passes: true };
  }
  if (!chosen) return silent(importance, level);

  const personaId = playerPersonaOf(input.state, chosen.candidate.seat);
  const mood = pickMoodFor(chosen.profile, chosen.category, importance);
  // المخاطَب الافتراضي: الشريك (بشريًا كان أو بوتًا) — كلام الطاولة ودي.
  const targetSeat = ((chosen.candidate.seat + 2) % 4) as Seat;
  const isTargetHuman = input.state.players[targetSeat]?.isHuman === true;
  const speakerName = eligibleSpeakerName(isTargetHuman, input.humanName, rng, 0.35);
  const line = selectDialogueLine({
    personaId,
    category: chosen.category,
    mood,
    importance,
    recentTexts: memory.recentTexts,
    rng,
    speakerName,
    callbackActive: isCallbackActive(input.state, importance),
  });
  if (!line) return silent(importance, level);

  commitSpokenLine(chosen.candidate.seat, chosen.category, line.text, input.state.round);
  return {
    shouldSpeak: true,
    importance,
    level,
    category: chosen.category,
    mood,
    speaker: chosen.candidate.seat,
    target: targetSeat,
    intent: openerIntentFor(chosen.category),
    text: line.text,
    emoji: line.emoji,
  };
}

/** تقييم لحظة مزايدة عالية: شريك الطالب يعلق فقط. */
export function evaluateBidMoment(input: BidMomentInput, rng: DirectorRng = Math.random): DirectorResult {
  syncLifecycle(input.state);
  memory.clock += 1;
  const silent: DirectorResult = {
    shouldSpeak: false,
    importance: 0,
    level: "LOW",
    category: null,
    mood: null,
    speaker: null,
    target: null,
    intent: null,
    text: null,
  };
  const silentWith = (value: number): DirectorResult => ({ ...silent, importance: value });
  if (input.bid < 9) {
    memory.lastGameEvent = { clock: memory.clock, importance: 0 };
    return silentWith(0);
  }
  const importance = input.bid >= 12 ? 60 : input.bid >= 10 ? 45 : 35;
  memory.lastGameEvent = { clock: memory.clock, importance };
  closeThreadOnBigEvent(levelForImportance(importance));
  const bidderTeam = teamOf(input.bidderId);
  const partnerSeat = bidderTeam === 0 ? (input.bidderId === 0 ? 2 : 0) : input.bidderId === 1 ? 3 : 1;
  const partner = input.state.players[partnerSeat];
  if (!partner || partner.isHuman || !partner.personaId) return silentWith(importance);
  const personaId = String(partner.personaId);
  const profile = getPersonalityProfile(personaId);
  if (importance < speechThresholdFor(profile)) return silentWith(importance);
  const isEpic = importance >= CHAT_TUNING.epicImportance;
  if (!isEpic && memory.clock - memory.lastGlobalBubble < CHAT_TUNING.globalCooldownEvents) return silentWith(importance);
  if (memory.clock - (memory.lastSpeakerEvent[partnerSeat] ?? -1000) < CHAT_TUNING.speakerCooldownEvents && !isEpic) {
    return silentWith(importance);
  }
  const mood = pickMoodFor(profile, "contract", importance);
  const isTargetHuman = input.state.players[input.bidderId]?.isHuman === true;
  const speakerName = eligibleSpeakerName(isTargetHuman, input.humanName, rng, 0.35);
  const line = selectDialogueLine({ personaId, category: "contract", mood, importance, recentTexts: memory.recentTexts, rng, speakerName, callbackActive: isCallbackActive(input.state, importance) });
  if (!line) return silentWith(importance);
  commitSpokenLine(partnerSeat, "contract", line.text, input.state.round);
  return {
    shouldSpeak: true,
    importance,
    level: levelForImportance(importance),
    category: "contract",
    mood,
    speaker: partnerSeat,
    target: input.bidderId,
    intent: openerIntentFor("contract"),
    text: line.text,
    emoji: line.emoji,
  };
}

function playerPersonaOf(state: MatchState, seat: number): string {
  return String(state.players[seat]?.personaId ?? "walid");
}

/**
 * توثيق فقاعة صادرة: تبريد عام/متكلم/فئة + سجل النصوص + ذاكرة الموضوع.
 * تذاكر الإيموجي توثّق لحظة الإظهار (لا لحظة القرار) حتى لا تكبح أحداث اللعب.
 */
export function commitSpokenLine(
  speaker: number,
  category: string,
  text: string,
  round?: number | null,
): void {
  memory.lastGlobalBubble = memory.clock;
  memory.lastSpeakerEvent[speaker] = memory.clock;
  memory.lastCategoryEvent[category] = memory.clock;
  memory.recentTexts.push(text);
  if (memory.recentTexts.length > CHAT_TUNING.historySize) {
    memory.recentTexts.splice(0, memory.recentTexts.length - CHAT_TUNING.historySize);
  }
  if (round !== undefined && round !== null) {
    memory.lastTopic = { category: category as DialogueCategory, clock: memory.clock, round };
  }
}

/** هل ذاكرة الموضوع حية؟ (نفس الجولة + حديثة + لحظة تستحق الاستدعاء). */
export function isCallbackActive(state: MatchState, importance: number): boolean {
  const topic = memory.lastTopic;
  if (!topic || importance >= 60) return false;
  if (topic.round !== state.round) return false;
  return memory.clock - topic.clock <= CHAT_TUNING.callbackTtlClocks;
}

/* =====================================================================
 * Phase E — محادثة سياقية: خيوط مزاح قصيرة + مخاطبة بالاسم.
 * القواعد: الرد اختياري دائمًا، العمق ≤3، العمر ≤8 أحداث، حدث HIGH/EPIC
 * يقطع الخيط، والبشري مشارك سياقي (يرد بإيموجي/لعب، وقد يلتقط بوت آخر
 * الخيط) لكنه لا يُجبر على الرد أبدًا.
 * ===================================================================== */

/** فئات تصلح افتتاحية خيط (قابلة للرد عليها) — الجاد الحاسم ليس منها. */
const REPLYABLE_CATEGORIES: ReadonlySet<DialogueCategory> = new Set([
  "teasing",
  "opponent",
  "humor",
  "surprise",
  "social",
  "success",
  "partner",
  "contract",
  "failure",
]);

/** فئات الرد المناسبة لكل فئة سابقة — بالترتيب، أول المتاح يفوز. */
const REPLY_CATEGORY_MAP: Record<string, DialogueCategory[]> = {
  teasing: ["teasing", "humor"],
  opponent: ["teasing", "humor"],
  humor: ["humor", "teasing"],
  surprise: ["humor", "teasing"],
  social: ["humor", "teasing"],
  success: ["partner", "humor"],
  partner: ["partner", "humor"],
  contract: ["contract", "partner"],
  failure: ["partner", "humor"],
  mistake: ["partner", "humor"],
};

/** نية الافتتاحية من فئتها (للخيط فقط — الرد يُشتق من الشخصيتين). */
export function openerIntentFor(category: DialogueCategory): DialogueIntent {
  switch (category) {
    case "teasing":
      return "TEASE";
    case "opponent":
    case "trump":
    case "bid":
      return "CHALLENGE";
    case "humor":
    case "surprise":
    case "social":
      return "LAUGH";
    case "success":
    case "partner":
      return "PRAISE";
    case "mistake":
      return "DEFEND";
    default:
      return "REMARK";
  }
}

/**
 * نية الرد من الفئة السابقة وشخصيتي الطرفين — حتمية، بلا تخمين:
 * المستفز يرد الاستفزاز، المرح يضحك، العاطفي يدافع، الجاد يوافق باقتضاب،
 * والهدف المستفز (teasing≥7) يستدرج المشاكسة. null = لا رد مناسب = صمت.
 */
export function deriveReplyIntent(
  prevCategory: DialogueCategory,
  responder: { teasing: number; humor: number; emotionality: number; seriousness: number },
  target: { teasing: number; seriousness: number; sameTeam?: boolean },
): DialogueIntent | null {
  const ranked = deriveReplyIntents(prevCategory, responder, target);
  return ranked.length > 0 ? ranked[0] : null;
}

/**
 * نوايا الرد مرتبة (أساسية + بدائل): تُجرَّب بالترتيب، وأول نية لها سطر
 * مناسب تفوز — وإلا صمت. البدائل تمنع موت المحادثة لانعدام سطر واحد.
 */
export function deriveReplyIntents(
  prevCategory: DialogueCategory,
  responder: { teasing: number; humor: number; emotionality: number; seriousness: number },
  target: { teasing: number; seriousness: number; sameTeam?: boolean },
): DialogueIntent[] {
  const after = (primary: DialogueIntent | null, fallbacks: DialogueIntent[]): DialogueIntent[] =>
    primary === null ? [] : [primary, ...fallbacks.filter((intent) => intent !== primary)];
  switch (prevCategory) {
    case "teasing":
    case "opponent":
      // هدف مستفز يستدرج التحدي؛ وإلا حسب طبع المستجيب.
      if (target.teasing >= 7 && responder.teasing >= 4) {
        return ["CHALLENGE", "TEASE_BACK", "LAUGH", "DEFEND"];
      }
      if (responder.teasing >= 5) return after("TEASE_BACK", ["LAUGH", "DEFEND"]);
      if (responder.humor >= 5) return after("LAUGH", ["DEFEND"]);
      if (responder.emotionality >= 6) return after("DEFEND", []);
      return [];
    case "humor":
    case "surprise":
    case "social":
      if (responder.humor >= 5) return after("LAUGH", ["AGREE"]);
      if (responder.seriousness >= 7) return after("AGREE", []);
      return [];
    case "success":
    case "partner":
      if (responder.emotionality >= 4) return after("PRAISE", ["AGREE", "LAUGH"]);
      return after("AGREE", ["LAUGH"]);
    case "contract":
      if (responder.seriousness >= 6) return after("AGREE", ["PRAISE", "LAUGH"]);
      if (responder.humor >= 5) return after("LAUGH", ["PRAISE"]);
      return [];
    case "failure":
    case "mistake":
      // الشريك المتعاطف يشجع؛ وإلا دفاع جاد أو ضحكة مستفزة — أو صمت.
      if (target.sameTeam === true && responder.emotionality >= 4) {
        return after("ENCOURAGE", ["DEFEND", "LAUGH"]);
      }
      if (responder.emotionality >= 6) return after("DEFEND", ["PRAISE"]);
      if (responder.teasing >= 6) return after("LAUGH", []);
      return [];
    default:
      return after("LAUGH", ["AGREE"]);
  }
}

/**
 * اسم المخاطَب للتعويض: بشري + اسم حساب حقيقي + مهلة + فرصة — وإلا null
 * (فيُستبعد أي سطر يحتاج اسمًا بدل كسره). لا أسماء ثابتة هنا أبدًا.
 */
export function eligibleSpeakerName(
  isTargetHuman: boolean,
  humanName: string | undefined,
  rng: DirectorRng,
  chance: number,
): string | null {
  const name = humanName?.trim();
  if (!isTargetHuman || !name) return null;
  if (memory.clock - memory.lastNamedClock < CHAT_TUNING.nameCooldownClocks) return null;
  return rng() < chance ? name : null;
}

/**
 * تسجيل دور منطوق لفتح/إغلاق الخيوط — تُستدعى بعد كل فقاعة بوت.
 * تفتح خيطًا لكلام خفيف (أهمية <60) موجه لمقعد محدد — بشريًا كان أو بوتًا:
 * البشري مشارك سياقي (قد يرد بإيموجي/لعب، وقد يلتقط بوت آخر الخيط).
 */
export function registerSpokenTurn(
  speaker: number,
  category: DialogueCategory,
  displayTarget: number | null,
  intent: DialogueIntent | null,
  importance: number,
  state: MatchState,
): void {
  syncLifecycle(state);
  if (!REPLYABLE_CATEGORIES.has(category)) return;
  if (importance >= 60) return;
  if (displayTarget === null || displayTarget === speaker) return;
  memory.threadSeq += 1;
  memory.thread = {
    id: memory.threadSeq,
    depth: 1,
    topicCategory: category,
    lastCategory: category,
    lastSpeaker: speaker,
    targetSeat: displayTarget,
    lastIntent: intent,
    importance,
    startedClock: memory.clock,
    round: state.round,
    openedBubbleClock: memory.lastGlobalBubble,
  };
}

/** حدث لعب كبير يقطع أي مزاح مفتوح — اللعب أولًا دائمًا. */
function closeThreadOnBigEvent(level: ChatLevel): void {
  if ((level === "HIGH" || level === "EPIC") && memory.thread !== null) {
    memory.thread = null;
  }
}

/* =====================================================================
 * المسار الاجتماعي: إيموجي اللاعب → قرار مركزي (لا مسار جانبي).
 * القواعد: أهمية محدودة (أدنى من أحداث اللعب)، تبريد عام/متكلم/فئة واحد،
 * انهيار الاندفاع، وأولوية حدث اللعب الأخير المهم على الاجتماعي.
 * ===================================================================== */

export interface EmojiMomentInput {
  state: MatchState;
  emoji: string;
  senderId: Seat;
  humanName?: string;
}

/** سياق الإيموجي: حقيقة اللعبة الحالية + كتلة اجتماعية مستقلة عن اللمّة. */
export function buildEmojiContext(state: MatchState, emoji: string, senderId: Seat): ChatContext {
  const tricks = state.matchLog?.tricks ?? [];
  const trickNumber = tricks.length;
  const sender = state.players[senderId];
  const senderTeam = sender ? (teamOf(senderId) as 0 | 1) : ((senderId % 2) as 0 | 1);
  const highestBid = state.bidding.highestBid;
  const bidderSeat = state.bidding.highestBidder;
  const contract =
    highestBid !== null && bidderSeat !== null
      ? {
          bidderTeam: teamOf(bidderSeat) as 0 | 1,
          target: highestBid,
          bidderTricks: state.tricksWon[teamOf(bidderSeat)] ?? 0,
          defenderTricks: state.tricksWon[teamOf(bidderSeat) === 0 ? 1 : 0] ?? 0,
          broken: false,
          fulfilled: false,
        }
      : null;
  if (contract) {
    contract.broken = contract.defenderTricks >= 14 - contract.target;
    contract.fulfilled = contract.bidderTricks >= contract.target;
  }
  const status = getRoundTeamStatus(state, senderTeam);
  // منظور المرسل (لا منظور الفائز): تحقيق الخصم لعقده = خسارة لنا،
  // وكسرنا لعقده = خبر سار هادئ لا حدث مفصلي.
  const roundEvent: ChatContext["roundEvent"] = status.isContractBroken
    ? senderTeam === contract?.bidderTeam
      ? "contract-broken"
      : "none"
    : status.isContractFulfilled
      ? senderTeam === contract?.bidderTeam
        ? "contract-fulfilled"
        : "losing"
      : status.isTeamLosingRound
        ? "losing"
        : status.isTeamInCrisis
          ? "crisis"
          : "none";
  return {
    trickNumber,
    totalTricksWon: 0,
    tricksRemaining: Math.max(0, 13 - trickNumber),
    scores: { team0: state.scores[0] ?? 0, team1: state.scores[1] ?? 0 },
    contract,
    trick: {
      winnerSeat: senderId,
      wasTrumpCut: false,
      wasUnexpectedCut: false,
      highCardCaptured: false,
      winnerIsHuman: sender?.isHuman ?? senderId === 0,
    },
    gamePhase: trickNumber <= 4 ? "early" : trickNumber <= 9 ? "mid" : trickNumber <= 12 ? "late" : "decisive",
    relationship: { speaker: senderId, isPartnerOfWinner: false, isOpponentOfWinner: false },
    roundEvent,
    social: {
      emoji,
      senderSeat: senderId,
      senderIsHuman: sender?.isHuman ?? senderId === 0,
      senderTeam,
    },
  };
}

/**
 * أهمية اجتماعية 28-42: حدث اللعب المهم (60+) يعلوها دائمًا، لكن منحنى
 * الاستجابة متدرج — المرح يرد مبكرًا، الدافئ عند الخسارة، والجاد (38)
 * فقط في أقسى لحظة. +8 لتعاطف الخسارة، +6 للمراحل المتأخرة.
 */
export function calculateEmojiImportance(ctx: ChatContext): number {
  let score = 28;
  if (ctx.roundEvent === "losing" || ctx.roundEvent === "crisis") score += 8;
  if (ctx.gamePhase === "late" || ctx.gamePhase === "decisive") score += 6;
  return Math.max(0, Math.min(42, Math.round(score)));
}

/** مرشحو الرد الاجتماعي: شريك المرسل أولًا، ثم بقية مقاعد AI (لا رد ذاتي). */
export function candidateSpeakersForEmoji(ctx: ChatContext, state: MatchState): SpeakerCandidate[] {
  const sender = ctx.social?.senderSeat ?? 0;
  const isAi = (seat: number) => seat !== sender && !state.players[seat]?.isHuman;
  const seats = [0, 1, 2, 3].filter(isAi);
  seats.sort((a, b) => {
    const aPartner = a === (sender + 2) % 4 ? 0 : 1;
    const bPartner = b === (sender + 2) % 4 ? 0 : 1;
    return aPartner - bPartner || a - b;
  });
  return seats.slice(0, 3).map((seat) => ({ seat, role: "social" as const }));
}

/** تقييم لحظة إيموجي: نفس البوابة (تبريد عام/متكلم/فئة + سجل)، بلا ضمان رد. */
export function evaluateEmojiMoment(input: EmojiMomentInput, rng: DirectorRng = Math.random): DirectorResult {
  syncLifecycle(input.state);
  const silent = (importance: number): DirectorResult => ({
    shouldSpeak: false,
    importance,
    level: levelForImportance(importance),
    category: null,
    mood: null,
    speaker: null,
    target: null,
    intent: null,
    text: null,
  });

  // انهيار الاندفاع: بلا حدث لعب بين الإيموجي وسابقه = نفس الدفقة → يُطوى.
  // لا يستهلك ساعة (حدث غير مستقل)، والأحدث دائمًا هو المرشح.
  if (memory.lastGameEvent.clock === memory.lastEmojiGameClock) return silent(0);
  memory.clock += 1;
  memory.lastEmojiGameClock = memory.lastGameEvent.clock;

  const ctx = buildEmojiContext(input.state, input.emoji, input.senderId);
  const importance = calculateEmojiImportance(ctx);
  // أولوية اللعب: حدث لعب مهم للتو (HIGH+) يُسكت الاجتماعي مؤقتًا.
  const recentGame = memory.lastGameEvent;
  if (recentGame.importance >= 60 && memory.clock - recentGame.clock <= 2) {
    return silent(importance);
  }
  if (memory.clock - memory.lastGlobalBubble < CHAT_TUNING.globalCooldownEvents) {
    return silent(importance);
  }

  const category: DialogueCategory = "social";
  const scored = candidateSpeakersForEmoji(ctx, input.state)
    .map((candidate) => {
      const profile = getPersonalityProfile(playerPersonaOf(input.state, candidate.seat));
      const threshold = speechThresholdFor(profile);
      const speakerCool = memory.clock - (memory.lastSpeakerEvent[candidate.seat] ?? -1000);
      const categoryCool = memory.clock - (memory.lastCategoryEvent[category] ?? -1000);
      const isPartner = candidate.seat === (ctx.social!.senderSeat + 2) % 4;
      // استمرارية بشرية: الإيموجي رد على خطاب موجه للمرسل → صاحبه أولى بالرد.
      const thread = memory.thread;
      const continuesThread =
        thread !== null &&
        thread.targetSeat === ctx.social!.senderSeat &&
        candidate.seat === thread.lastSpeaker;
      const passes =
        importance >= threshold &&
        speakerCool >= CHAT_TUNING.speakerCooldownEvents &&
        categoryCool >= CHAT_TUNING.categoryCooldownEvents;
      return {
        candidate,
        profile,
        passes,
        score:
          profile.chatFrequency +
          (isPartner ? 2 : 0) +
          (continuesThread ? 2 : 0) +
          profile.humor * 0.3 +
          profile.excitement * 0.2 -
          recencyPenaltyFor(speakerCool),
      };
    })
    .filter((entry) => entry.passes)
    .sort((a, b) => b.score - a.score || a.candidate.seat - b.candidate.seat);
  const chosen = scored[0];
  if (!chosen) return silent(importance);

  const personaId = playerPersonaOf(input.state, chosen.candidate.seat);
  const mood = pickMoodFor(chosen.profile, category, importance);
  // المخاطَب هو المرسل نفسه (بشريًا غالبًا) — يُنادى باسمه عند توفره.
  const senderSeat = ctx.social!.senderSeat;
  const isTargetHuman = input.state.players[senderSeat]?.isHuman === true;
  const speakerName = eligibleSpeakerName(isTargetHuman, input.humanName, rng, 0.5);
  const line = selectDialogueLine({
    personaId,
    category,
    mood,
    importance,
    recentTexts: memory.recentTexts,
    rng,
    speakerName,
    callbackActive: isCallbackActive(input.state, importance),
  });
  if (!line) return silent(importance);

  // قرار جاف: التوثيق عند الإظهار عبر commitSpokenLine (انظر scheduleEmojiReaction).
  return {
    shouldSpeak: true,
    importance,
    level: levelForImportance(importance),
    category,
    mood,
    speaker: chosen.candidate.seat,
    target: senderSeat,
    intent: openerIntentFor(category),
    text: line.text,
    emoji: line.emoji,
  };
}

export interface EmojiTicket {
  id: number;
  /** ساعة القرار — أي فقاعة بعدها تُبطل التذكرة. */
  clock: number;
  trickKey: string | null;
  phase: MatchState["phase"];
  round: number;
  speaker: number;
  text: string;
  emoji?: string;
  category: DialogueCategory;
  intent: DialogueIntent | null;
  importance: number;
}

/** مفتاح اللمّة الحالية للكشف عن التقدم (لمّة جديدة = إلغاء المعلق). */
export function trickKeyOf(state: MatchState): string | null {
  const last = state.lastTrick;
  if (!last) return null;
  return `${last.winnerId}-${last.plays.map((play) => play.card.id).join("-")}`;
}

/**
 * جدولة رد الإيموجي المؤجل (يحافظ على تأخير ~1900ms الحالي):
 * يمر بالبوابة الكاملة الآن، ويعيد التحقق قبل الإظهار.
 * إيموجي جديد يُبطل تذكرة السابق (الأحدث فقط يبقى).
 */
export function scheduleEmojiReaction(
  input: EmojiMomentInput,
  rng: DirectorRng = Math.random,
): EmojiTicket | null {
  const decision = evaluateEmojiMoment(input, rng);
  if (!decision.shouldSpeak || decision.speaker === null || !decision.text) return null;
  memory.emojiTicketSeq += 1;
  memory.latestEmojiTicketId = memory.emojiTicketSeq;
  return {
    id: memory.emojiTicketSeq,
    clock: memory.clock,
    trickKey: trickKeyOf(input.state),
    phase: input.state.phase,
    round: input.state.round,
    speaker: decision.speaker,
    text: decision.text,
    emoji: decision.emoji,
    category: decision.category ?? "social",
    intent: decision.intent,
    importance: decision.importance,
  };
}

/** إعادة التحقق قبل الإظهار: أي فقاعة/لمّة/طور/جولة/إيموجي أحدث = إلغاء صامت. */
export function revalidateEmojiTicket(ticket: EmojiTicket, state: MatchState): boolean {
  if (ticket.id !== memory.latestEmojiTicketId) return false;
  if (memory.lastGlobalBubble >= ticket.clock) return false;
  if (state.phase !== ticket.phase) return false;
  if (state.round !== ticket.round) return false;
  if (trickKeyOf(state) !== ticket.trickKey) return false;
  return true;
}

/* =====================================================================
 * تذاكر المحادثة المتبادلة (banter): رد اختياري واحد-لواحد داخل الخيط.
 * الرد معفى من تبريد الساعة (عمق/TTL/عتبة/سجل تكفي)، لكن حدث HIGH/EPIC
 * أو فقاعة أحدث أو لمّة جديدة تلغيه — اللعب أولًا دائمًا.
 * ===================================================================== */

export interface BanterTicket {
  id: number;
  threadId: number;
  depth: number;
  clock: number;
  trickKey: string | null;
  phase: MatchState["phase"];
  round: number;
  speaker: number;
  /** المخاطَب = متكلم الدور السابق. */
  target: number;
  category: DialogueCategory;
  intent: DialogueIntent;
  text: string;
  emoji?: string;
}

/**
 * درجة سبب الرد لمرشح غير مخاطَب مباشرة: مشاركة الفريق للحظة، انقضاض
 * الخصم المشاكس، ملاءمة الطبع، ثرثرة عامة — مطروحًا منها حداثة الكلام.
 * العتبة 2.5: مشاركة فريق (2) + طبع/ثرثرة (~0.5+) تعبر، والفضولي يصمت.
 */
export function banterReasonScore(
  seat: number,
  profile: { chatFrequency: number; teasing: number; humor: number; emotionality: number },
  thread: ConversationThread,
  state: MatchState,
): number {
  if (seat === thread.targetSeat) return 99;
  const lastSpeaker = thread.lastSpeaker;
  let score = profile.chatFrequency * 0.2;
  if (
    teamOf(seat as Seat) === teamOf(lastSpeaker as Seat) &&
    ["success", "partner", "contract", "social"].includes(thread.lastCategory)
  ) {
    score += 2;
  }
  if (
    teamOf(seat as Seat) !== teamOf(lastSpeaker as Seat) &&
    ["teasing", "opponent", "success"].includes(thread.lastCategory) &&
    profile.teasing >= 5
  ) {
    score += 1.5;
  }
  score += traitRelevanceFor(profile, thread.lastCategory);
  const rest = memory.clock - (memory.lastSpeakerEvent[seat] ?? -1000);
  score -= recencyPenaltyFor(rest) * 0.3;
  return Math.round(score * 100) / 100;
}

/**
 * جدولة رد المحادثة: تقييم جاف (بلا توثيق) — الإظهار والتوثيق عند
 * commitBanterReply بعد إعادة التحقق. null = صمت (مقبول ومطلوب أحيانًا).
 * المستجيب: المخاطَب المباشر (بوت) أولًا، وإلا بوت آخر بسبب وجيه (عتبة
 * 3.0) — والبشري لا يُجبر على الرد أبدًا بل قد يلتقط بوت آخر الخيط.
 */
export function scheduleBanterReply(
  input: { state: MatchState },
  rng: DirectorRng = Math.random,
): BanterTicket | null {
  syncLifecycle(input.state);
  const thread = memory.thread;
  if (!thread) return null;
  if (thread.round !== input.state.round) {
    memory.thread = null;
    return null;
  }
  if (thread.depth >= CHAT_TUNING.maxThreadDepth) {
    memory.thread = null;
    return null;
  }
  if (memory.clock - thread.startedClock > CHAT_TUNING.threadTtlClocks) {
    memory.thread = null;
    return null;
  }
  // الندرة: العمق الأعلى أندر (75% ثم 60%) — بلوغ الأقصى استثناء.
  if (rng() >= 0.75 - 0.15 * (thread.depth - 1)) {
    memory.thread = null;
    return null;
  }
  memory.clock += 1;
  // تجميع الأحداث: أي فقاعة غير فقاعة الافتتاحية منذ فتح الخيط تُميته —
  // حدث اللعب أهم من المزاح دائمًا.
  if (memory.lastGlobalBubble !== thread.openedBubbleClock) {
    memory.thread = null;
    return null;
  }

  const prevPlayer = input.state.players[thread.lastSpeaker];
  const prevProfile = getPersonalityProfile(String(prevPlayer?.personaId ?? ""));
  const seats = [0, 1, 2, 3].filter(
    (seat) => seat !== thread.lastSpeaker && !input.state.players[seat]?.isHuman,
  );
  // المخاطَب المباشر أولًا، ثم البقية حسب المقعد (الحسم بالنقاط والأحواض).
  seats.sort(
    (a, b) => (a === thread.targetSeat ? 0 : 1) - (b === thread.targetSeat ? 0 : 1) || a - b,
  );
  const order = REPLY_CATEGORY_MAP[thread.lastCategory] ?? ["humor"];
  const rankOf = (category: DialogueCategory): number => {
    const index = order.indexOf(category);
    return index === -1 ? 99 : index;
  };
  const isRecent = (text: string): boolean => memory.recentTexts.includes(text);
  for (const seat of seats) {
    const player = input.state.players[seat];
    if (!player?.personaId) continue;
    const profile = getPersonalityProfile(String(player.personaId));
    if (thread.importance < speechThresholdFor(profile)) continue;
    if (seat !== thread.targetSeat) {
      if (banterReasonScore(seat, profile, thread, input.state) < 2.5) continue;
    }
    const intents = deriveReplyIntents(thread.lastCategory, profile, {
      teasing: prevProfile.teasing,
      seriousness: prevProfile.seriousness,
      sameTeam: teamOf(seat as Seat) === teamOf(thread.lastSpeaker as Seat),
    });
    const lineWeight = (line: DialogueLine): number =>
      1 +
      (profile.preferredCategories.includes(line.category) ? 1.5 : 0) +
      (line.mood === pickMoodFor(profile, line.category, thread.importance) ? 1 : 0);
    for (const intent of intents) {
      const pool = getPersonaLibrary(String(player.personaId)).filter(
        (line) =>
          line.intent === intent &&
          !!line.replyTo &&
          line.replyTo.includes(thread.lastCategory) &&
          thread.importance >= line.minImportance &&
          thread.importance <= line.maxImportance &&
          !isRecent(line.text),
      );
      if (pool.length === 0) continue;
      pool.sort((a, b) => rankOf(a.category) - rankOf(b.category) || lineWeight(b) - lineWeight(a));
      const totalWeight = pool.reduce((sum, line) => sum + lineWeight(line), 0);
      let roll = rng() * totalWeight;
      let line = pool[pool.length - 1];
      for (const candidate of pool) {
        roll -= lineWeight(candidate);
        if (roll <= 0) {
          line = candidate;
          break;
        }
      }
      const mood = pickMoodFor(profile, line.category, thread.importance);
      memory.banterTicketSeq += 1;
      memory.latestBanterTicketId = memory.banterTicketSeq;
      return {
        id: memory.banterTicketSeq,
        threadId: thread.id,
        depth: thread.depth,
        clock: memory.clock,
        trickKey: trickKeyOf(input.state),
        phase: input.state.phase,
        round: input.state.round,
        speaker: seat,
        target: thread.lastSpeaker,
        category: line.category,
        intent,
        text: line.text,
        emoji: line.emoji,
      };
    }
  }
  memory.thread = null;
  return null;
}

/** إعادة التحقق قبل إظهار الرد: خيط مغلق/قديم أو سياق أحدث = إلغاء صامت. */
export function revalidateBanterTicket(ticket: BanterTicket, state: MatchState): boolean {
  if (ticket.id !== memory.latestBanterTicketId) return false;
  const thread = memory.thread;
  if (!thread || thread.id !== ticket.threadId) return false;
  if (memory.lastGlobalBubble >= ticket.clock) return false;
  if (state.phase !== ticket.phase) return false;
  if (state.round !== ticket.round) return false;
  if (trickKeyOf(state) !== ticket.trickKey) return false;
  return true;
}

/** توثيق رد معروض + تقدم الخيط (عمق+1، تبادل الأدوار). */
export function commitBanterReply(ticket: BanterTicket): void {
  commitSpokenLine(ticket.speaker, ticket.category, ticket.text, ticket.round);
  const thread = memory.thread;
  if (thread && thread.id === ticket.threadId) {
    memory.thread = {
      ...thread,
      depth: thread.depth + 1,
      lastCategory: ticket.category,
      lastSpeaker: ticket.speaker,
      targetSeat: ticket.target,
      lastIntent: ticket.intent,
      openedBubbleClock: memory.lastGlobalBubble,
    };
  }
}
