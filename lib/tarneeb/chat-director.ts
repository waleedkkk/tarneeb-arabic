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
  DialogueCategory,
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
}

function freshMemory(): DirectorMemory {
  return {
    clock: 0,
    lastGlobalBubble: -1000,
    lastSpeakerEvent: {},
    lastCategoryEvent: {},
    recentTexts: [],
  };
}

let memory: DirectorMemory = freshMemory();

/** تصفير ذاكرة المخرج — للاختبارات وبداية المباريات فقط. */
export function resetChatDirector(): void {
  memory = freshMemory();
}

export function levelForImportance(importance: number): ChatLevel {
  if (importance >= CHAT_TUNING.epicImportance) return "EPIC";
  if (importance >= 60) return "HIGH";
  if (importance >= 30) return "NORMAL";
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

/** أهمية الموقف 0-100 من عوامل مرجحة قابلة للضبط (انظر CHAT_TUNING والثوابت). */
export function calculateImportance(ctx: ChatContext): number {
  let score =
    ctx.trickNumber >= 13 ? 35 : ctx.trickNumber >= 10 ? 20 : ctx.trickNumber >= 5 ? 10 : 5;
  if (ctx.trick.wasTrumpCut) score += 25;
  if (ctx.trick.wasUnexpectedCut) score += 15;
  if (ctx.trick.highCardCaptured) score += 10;
  if (ctx.roundEvent === "contract-broken") {
    score += 60;
  } else if (ctx.contract && !ctx.contract.broken && !ctx.contract.fulfilled) {
    const remaining = 13 - (ctx.contract.bidderTricks + ctx.contract.defenderTricks);
    if (remaining > 0 && ctx.contract.target - ctx.contract.bidderTricks === remaining) {
      score += 25; // ضغط العقد: يجب الفوز بكل المتبقي
    } else if (remaining > 0 && ctx.contract.target - ctx.contract.bidderTricks <= 2) {
      score += 12; // يقترب من تحقيق العقد
    }
  }
  if (ctx.roundEvent === "losing") score += 8;
  return Math.max(0, Math.min(100, Math.round(score)));
}

type SpeakerRole = "winner" | "partner" | "opponent";

export interface SpeakerCandidate {
  seat: number;
  role: SpeakerRole;
}

const ROLE_TARGETS: Record<SpeakerRole, DialogueLine["target"][]> = {
  winner: ["table", "self", "opponent"],
  partner: ["partner", "table"],
  opponent: ["opponent", "table"],
};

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
  return candidates.slice(0, 3);
}

/** الفئة الأساسية للحظة حسب الدور — يضبطها المزاج والشخصية لاحقًا. */
export function primaryCategoryFor(ctx: ChatContext, role: SpeakerRole): DialogueCategory {
  if (ctx.roundEvent === "contract-broken") return role === "winner" ? "contract" : "partner";
  if (ctx.trick.wasUnexpectedCut) return "surprise";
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
}

/** اختيار مرجح من المؤهلين (فئة + نطاق أهمية + خارج السجل) بتفضيل الشخصية. */
export function selectDialogueLine(selection: LineSelection): DialogueLine | null {
  const { personaId, category, mood, importance, recentTexts, rng = Math.random } = selection;
  const profile = getPersonalityProfile(personaId);
  const eligible = getPersonaLibrary(personaId).filter(
    (line) =>
      line.category === category &&
      importance >= line.minImportance &&
      importance <= line.maxImportance &&
      !recentTexts.includes(line.text),
  );
  const pool =
    eligible.length > 0
      ? eligible
      : getPersonaLibrary(personaId).filter(
          (line) => line.category === category && !recentTexts.includes(line.text),
        );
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
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

export interface TrickMomentInput {
  state: MatchState;
  lastTrick: ResolvedTrick;
}

export interface BidMomentInput {
  state: MatchState;
  bidderId: Seat;
  bid: number;
}

/** تقييم لحظة لمّة: القرار الكامل (صمت افتراضيًا، كلام للمهم فقط). */
export function evaluateTrickMoment(input: TrickMomentInput, rng: DirectorRng = Math.random): DirectorResult {
  memory.clock += 1;
  const silent = (importance: number, level: ChatLevel): DirectorResult => ({
    shouldSpeak: false,
    importance,
    level,
    category: null,
    mood: null,
    speaker: null,
    text: null,
  });

  const ctx = buildTrickContext(input.state, input.lastTrick);
  const importance = calculateImportance(ctx);
  const level = levelForImportance(importance);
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
        score: profile.chatFrequency + (profile.preferredCategories.includes(category) ? 2 : 0),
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
  const line = selectDialogueLine({
    personaId,
    category: chosen.category,
    mood,
    importance,
    recentTexts: memory.recentTexts,
    rng,
  });
  if (!line) return silent(importance, level);

  memory.lastGlobalBubble = memory.clock;
  memory.lastSpeakerEvent[chosen.candidate.seat] = memory.clock;
  memory.lastCategoryEvent[chosen.category] = memory.clock;
  memory.recentTexts.push(line.text);
  if (memory.recentTexts.length > CHAT_TUNING.historySize) {
    memory.recentTexts.splice(0, memory.recentTexts.length - CHAT_TUNING.historySize);
  }
  return {
    shouldSpeak: true,
    importance,
    level,
    category: chosen.category,
    mood,
    speaker: chosen.candidate.seat,
    text: line.text,
    emoji: line.emoji,
  };
}

/** تقييم لحظة مزايدة عالية: شريك الطالب يعلق فقط. */
export function evaluateBidMoment(input: BidMomentInput, rng: DirectorRng = Math.random): DirectorResult {
  memory.clock += 1;
  const silent: DirectorResult = {
    shouldSpeak: false,
    importance: 0,
    level: "LOW",
    category: null,
    mood: null,
    speaker: null,
    text: null,
  };
  if (input.bid < 9) return silent;
  const importance = input.bid >= 12 ? 60 : input.bid >= 10 ? 45 : 35;
  const bidderTeam = teamOf(input.bidderId);
  const partnerSeat = bidderTeam === 0 ? (input.bidderId === 0 ? 2 : 0) : input.bidderId === 1 ? 3 : 1;
  const partner = input.state.players[partnerSeat];
  if (!partner || partner.isHuman || !partner.personaId) return silent;
  const personaId = String(partner.personaId);
  const profile = getPersonalityProfile(personaId);
  if (importance < speechThresholdFor(profile)) return silent;
  const isEpic = importance >= CHAT_TUNING.epicImportance;
  if (!isEpic && memory.clock - memory.lastGlobalBubble < CHAT_TUNING.globalCooldownEvents) return silent;
  if (memory.clock - (memory.lastSpeakerEvent[partnerSeat] ?? -1000) < CHAT_TUNING.speakerCooldownEvents && !isEpic) {
    return silent;
  }
  const mood = pickMoodFor(profile, "contract", importance);
  const line = selectDialogueLine({ personaId, category: "contract", mood, importance, recentTexts: memory.recentTexts, rng });
  if (!line) return silent;
  memory.lastGlobalBubble = memory.clock;
  memory.lastSpeakerEvent[partnerSeat] = memory.clock;
  memory.lastCategoryEvent.contract = memory.clock;
  memory.recentTexts.push(line.text);
  if (memory.recentTexts.length > CHAT_TUNING.historySize) {
    memory.recentTexts.splice(0, memory.recentTexts.length - CHAT_TUNING.historySize);
  }
  return {
    shouldSpeak: true,
    importance,
    level: levelForImportance(importance),
    category: "contract",
    mood,
    speaker: partnerSeat,
    text: line.text,
    emoji: line.emoji,
  };
}

function playerPersonaOf(state: MatchState, seat: number): string {
  return String(state.players[seat]?.personaId ?? "walid");
}
