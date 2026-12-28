/**
 * لحظات اللعب: تقييم اللمّة والمزايدة عبر البوابة المركزية الكاملة.
 */
import { teamOf } from "../engine";
import { getPersonalityProfile, getRoundTeamStatus, speechThresholdFor } from "../persona-dialogue";
import type { CampaignStageId } from "../campaign/stages";
import type { ChatLevel, DialogueCategory } from "../chat-types";
import type { MatchState, ResolvedTrick, Seat } from "../types";
import {
  CHAT_TUNING,
  consumeCrossPraise,
  crossPraiseLeft,
  effectiveChatTuning,
  levelForImportance,
  memory,
  playerPersonaOf,
  syncLifecycle,
  type DirectorResult,
  type DirectorRng,
} from "./state";
import { buildTrickContext, calculateImportance, contractStanceOf } from "./context";
import {
  candidateSpeakers,
  eventBonusFor,
  pickMoodFor,
  primaryCategoryFor,
  recencyPenaltyFor,
  resolveTargetSeat,
  traitRelevanceFor,
} from "./speakers";
import { eligibleSpeakerName, openerIntentFor, selectDialogueLine } from "./lines";
import {
  isRivalryCallbackActive,
  recordTrickRelationship,
  relationshipImportanceBonus,
} from "./relationship";
import { campaignBossSpeakerBonus } from "./campaign-lines";
import { recordGameTick } from "./human-talk-memory";

export interface TrickMomentInput {
  state: MatchState;
  lastTrick: ResolvedTrick;
  /** اسم حساب البشري (اختياري) — للمخاطبة عند استهدافه، وإلا يُستبعد سطر الاسم. */
  humanName?: string;
  /** مرحلة «رحلة المجلس» النشطة إن وُجدت (لتعزيز حضور الزعيم). */
  campaignStageId?: CampaignStageId | null;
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
  const relBonus = relationshipImportanceBonus(memory.relationship, ctx);
  const importance = Math.min(100, calculateImportance(ctx) + relBonus);
  recordTrickRelationship(memory.relationship, input.state, ctx);
  const level = levelForImportance(importance);
  memory.lastGameEvent = { clock: memory.clock, importance };
  const losingTeam: 0 | 1 = teamOf(input.lastTrick.winnerId) === 0 ? 1 : 0;
  memory.humanTalk = recordGameTick(memory.humanTalk, {
    clock: memory.clock,
    mistakeForTeam: losingTeam,
  });
  closeThreadOnBigEvent(level);
  if (level === "LOW") return silent(importance, level);

  const tuning = effectiveChatTuning();
  const isEpic = level === "EPIC";
  if (!isEpic && memory.clock - memory.lastGlobalBubble < tuning.globalCooldownEvents) {
    return silent(importance, level);
  }

  const scored = candidateSpeakers(ctx, input.state)
    .map((candidate) => {
      const personaId = playerPersonaOf(input.state, candidate.seat);
      const profile = getPersonalityProfile(personaId);
      const threshold = Math.max(15, speechThresholdFor(profile) + tuning.thresholdDelta);
      const category = primaryCategoryFor(ctx, candidate.role, candidate.seat);
      const speakerCool = memory.clock - (memory.lastSpeakerEvent[candidate.seat] ?? -1000);
      const categoryCool = memory.clock - (memory.lastCategoryEvent[category] ?? -1000);
      const passes =
        importance >= threshold &&
        (isEpic || speakerCool >= tuning.speakerCooldownEvents) &&
        (isEpic || categoryCool >= tuning.categoryCooldownEvents);
      return {
        candidate,
        profile,
        category,
        passes,
        score:
          profile.chatFrequency +
          (profile.preferredCategories.includes(category) ? 2 : 0) +
          traitRelevanceFor(profile, category) +
          eventBonusFor(candidate.seat, candidate.role, ctx, profile) +
          campaignBossSpeakerBonus(input.campaignStageId, personaId) -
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
          category: primaryCategoryFor(ctx, candidate.role, candidate.seat),
          score: profile.chatFrequency,
          rest: memory.clock - (memory.lastSpeakerEvent[candidate.seat] ?? -1000),
        };
      })
      .filter((entry) => importance >= Math.max(15, speechThresholdFor(entry.profile) + tuning.thresholdDelta))
      .sort((a, b) => b.rest - a.rest || a.candidate.seat - b.candidate.seat)[0];
    if (fallback) chosen = { ...fallback, passes: true };
  }
  if (!chosen) return silent(importance, level);

  const personaId = playerPersonaOf(input.state, chosen.candidate.seat);
  const mood = pickMoodFor(chosen.profile, chosen.category, importance);
  // المخاطَب الافتراضي: الشريك، مع احتساب هدف الخصم لضبط تعويض {name} بدقة.
  const partnerTargetSeat = ((chosen.candidate.seat + 2) % 4) as Seat;
  const opponentTargetSeat = resolveTargetSeat(
    "opponent",
    chosen.candidate.seat,
    input.state,
    ctx.trick.winnerSeat,
  );
  const partnerIsHuman = input.state.players[partnerTargetSeat]?.isHuman === true;
  const opponentIsHuman =
    opponentTargetSeat !== null && input.state.players[opponentTargetSeat]?.isHuman === true;
  const allowedNameTargets: import("../chat-types").DialogueTarget[] = [];
  if (partnerIsHuman) allowedNameTargets.push("partner", "table");
  if (opponentIsHuman) allowedNameTargets.push("opponent");
  if (ctx.trick.winnerIsHuman && !allowedNameTargets.includes("table")) {
    allowedNameTargets.push("table");
  }
  const speakerName = eligibleSpeakerName(allowedNameTargets.length > 0, input.humanName, rng, 0.35);
  // حقائق اللطشة لفرض شروط requires (لا ادعاء كاذب) — وميزانية الروح النادرة.
  const speakerWon =
    teamOf(chosen.candidate.seat as Seat) === teamOf(ctx.trick.winnerSeat as Seat);
  const trickFacts = {
    wasTrumpCut: ctx.trick.wasTrumpCut,
    speakerWon,
    notablePlay: ctx.trick.highCardCaptured || ctx.trick.wasUnexpectedCut,
    trumpSuit: input.state.bidding.trumpSuit,
    crossPraiseLeft: crossPraiseLeft(),
  };
  const line = selectDialogueLine({
    personaId,
    category: chosen.category,
    mood,
    importance,
    recentTexts: memory.recentTexts,
    rng,
    speakerName,
    allowedNameTargets,
    callbackActive: isCallbackActive(input.state, importance),
    stanceCtx: {
      stance: contractStanceOf(input.state),
      speaker: chosen.candidate.seat,
      target: partnerTargetSeat,
    },
    trickFacts,
    roundFacts: {
      contractLive: !(ctx.contract?.broken || ctx.contract?.fulfilled),
      tricksRemaining: ctx.tricksRemaining,
    },
  });
  if (!line) return silent(importance, level);

  // استهلاك الروح النادرة عند النطق فعلًا (لا في المرشح — لتفادي الخصم المزدوج).
  if (line.allowCrossTeamGrace === true && !speakerWon && trickFacts.notablePlay) {
    consumeCrossPraise();
  }
  // توجيه المخاطَب من السطر نفسه (تحدي الخصم للخصم — لا للشريك دائمًا).
  const routedTarget = resolveTargetSeat(
    line.target,
    chosen.candidate.seat,
    input.state,
    ctx.trick.winnerSeat,
  );
  return {
    shouldSpeak: true,
    importance,
    level,
    category: chosen.category,
    mood,
    speaker: chosen.candidate.seat,
    target: routedTarget,
    intent: openerIntentFor(chosen.category),
    text: line.text,
    emoji: line.emoji,
  };
}

/** تقييم لحظة مزايدة عالية: شريك الطالب يعلق فقط. */
export function evaluateBidMoment(input: BidMomentInput, rng: DirectorRng = Math.random): DirectorResult {
  syncLifecycle(input.state);
  memory.clock += 1;
  memory.humanTalk = recordGameTick(memory.humanTalk, { clock: memory.clock });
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
  if (input.bid < 8) {
    memory.lastGameEvent = { clock: memory.clock, importance: 0 };
    return silentWith(0);
  }
  const importance = input.bid >= 12 ? 60 : input.bid >= 10 ? 45 : input.bid >= 9 ? 38 : 34;
  memory.lastGameEvent = { clock: memory.clock, importance };
  closeThreadOnBigEvent(levelForImportance(importance));
  const bidderTeam = teamOf(input.bidderId);
  const partnerSeat = bidderTeam === 0 ? (input.bidderId === 0 ? 2 : 0) : input.bidderId === 1 ? 3 : 1;
  const partner = input.state.players[partnerSeat];
  if (!partner || partner.isHuman || !partner.personaId) return silentWith(importance);
  const personaId = String(partner.personaId);
  const tuning = effectiveChatTuning();
  const profile = getPersonalityProfile(personaId);
  if (importance < Math.max(15, speechThresholdFor(profile) + tuning.thresholdDelta)) return silentWith(importance);
  const isEpic = importance >= CHAT_TUNING.epicImportance;
  if (!isEpic && memory.clock - memory.lastGlobalBubble < tuning.globalCooldownEvents) return silentWith(importance);
  if (memory.clock - (memory.lastSpeakerEvent[partnerSeat] ?? -1000) < tuning.speakerCooldownEvents && !isEpic) {
    return silentWith(importance);
  }
  const mood = pickMoodFor(profile, "contract", importance);
  const isTargetHuman = input.state.players[input.bidderId]?.isHuman === true;
  const speakerName = eligibleSpeakerName(isTargetHuman, input.humanName, rng, 0.35);
  // الموقف من الطلب نفسه عند غيابه عن الحالة (تقييم متأخر/اختبار) — العقد وليد لا مكسور.
  const stance = contractStanceOf(input.state) ?? {
    bidderSeat: input.bidderId,
    bidderTeam: teamOf(input.bidderId) as 0 | 1,
    broken: false,
  };
  const line = selectDialogueLine({ personaId, category: "contract", mood, importance, recentTexts: memory.recentTexts, rng, speakerName, callbackActive: isCallbackActive(input.state, importance), stanceCtx: { stance, speaker: partnerSeat, target: input.bidderId }, round: input.state.round, minRoundsSinceRepeat: 3 });
  if (!line) return silentWith(importance);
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

/**
 * تقييم لحظة نهاية جولة/مباراة: فئة `round` عند نهاية الجولة، و`match`
 * عند نهاية المباراة — بنفس هندسة الضبط (بوابات وقائع/منظور، تبريد،
 * صمت افتراضي). لا حوار بلا واقعة: صامت خارج طور `roundResult`،
 * وصامت إن لم يُحسم فائز بالجولة من الوقائع الظاهرة (لا أوراق مخفية).
 */
export interface RoundMomentInput {
  state: MatchState;
  /** اسم حساب البشري (اختياري) — أسطر الجولة/المباراة بلا {name}، فيُتجاهل عمليًا. */
  humanName?: string;
  /** مرحلة «رحلة المجلس» النشطة إن وُجدت (لتعزيز حضور الزعيم). */
  campaignStageId?: CampaignStageId | null;
}

export function evaluateRoundMoment(
  input: RoundMomentInput,
  rng: DirectorRng = Math.random,
  options?: { ignoreGlobalCooldown?: boolean },
): DirectorResult {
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

  if (input.state.phase !== "roundResult") {
    memory.lastGameEvent = { clock: memory.clock, importance: 0 };
    return silent(0, "LOW");
  }

  // فريق الفائز بالجولة من وقائع ظاهرة فقط: الطالب حقق طلبه، أو
  // المدافعون كسروا العقد — بلا فائز محسم يبقى الصمت.
  const bidderSeat = input.state.bidding.highestBidder;
  const bidderTeam = bidderSeat !== null ? teamOf(bidderSeat) : null;
  if (bidderTeam === null) {
    memory.lastGameEvent = { clock: memory.clock, importance: 0 };
    return silent(0, "LOW");
  }
  const roundStatus = getRoundTeamStatus(input.state, bidderTeam);
  const winnerTeam: 0 | 1 | null = roundStatus.isContractFulfilled
    ? bidderTeam
    : roundStatus.isContractBroken
      ? (bidderTeam === 0 ? 1 : 0)
      : null;
  if (winnerTeam === null) {
    memory.lastGameEvent = { clock: memory.clock, importance: 0 };
    return silent(0, "LOW");
  }

  // نهاية المباراة: الحالة completed أو بلوغ الهدف — لا ادعاء بلا واقعة.
  const isMatchEnd =
    input.state.status === "completed" ||
    input.state.scores[0] >= input.state.targetScore ||
    input.state.scores[1] >= input.state.targetScore;
  const category: DialogueCategory = isMatchEnd ? "match" : "round";
  // كسر العقد حدث درامي (70)؛ نهاية جولة عادية (55)؛ نهاية المباراة
  // ملحمية (92) — تتجاوز التبريد، مرة واحدة بالمباراة.
  const importance = isMatchEnd ? 92 : roundStatus.isContractBroken ? 70 : 55;
  const level = levelForImportance(importance);
  memory.lastGameEvent = { clock: memory.clock, importance };
  const roundLosingTeam: 0 | 1 = winnerTeam === 0 ? 1 : 0;
  memory.humanTalk = recordGameTick(memory.humanTalk, {
    clock: memory.clock,
    mistakeForTeam: roundLosingTeam,
  });
  closeThreadOnBigEvent(level);

  const tuning = effectiveChatTuning();
  const isEpic = level === "EPIC";
  // فقاعة نهاية الجولة تعيش على شاشة أخرى (RoundResult) بعد فقاعة اللمّة 13
  // بحدث واحد — تبريد الفقاعات داخل اللعب لا يصلح لإسكات ختام الجولة،
  // فمسار شاشة النتيجة وحده يتجاوزه (تبريدا المتكلم والفئة يبقيان).
  if (!isEpic && !options?.ignoreGlobalCooldown && memory.clock - memory.lastGlobalBubble < tuning.globalCooldownEvents) {
    return silent(importance, level);
  }

  // المتكلم: بوت من فريق الفائز أولًا (احتفال)؛ فإن لم يوجد بوت فائز
  // فبوت خاسر بأسطر الخسارة. الأعلى ترددًا أولًا، والأقل حداثة يكسر التعادل.
  const botSeats = ([0, 1, 2, 3] as Seat[]).filter((seat) => {
    const player = input.state.players[seat];
    return player && !player.isHuman && player.personaId;
  });
  const scored = botSeats
    .map((seat) => {
      const personaId = playerPersonaOf(input.state, seat);
      const profile = getPersonalityProfile(personaId);
      const speakerWon = teamOf(seat) === winnerTeam;
      const threshold = Math.max(15, speechThresholdFor(profile) + tuning.thresholdDelta);
      const speakerCool = memory.clock - (memory.lastSpeakerEvent[seat] ?? -1000);
      const categoryCool = memory.clock - (memory.lastCategoryEvent[category] ?? -1000);
      const passes =
        importance >= threshold &&
        (isEpic || speakerCool >= tuning.speakerCooldownEvents) &&
        (isEpic || categoryCool >= tuning.categoryCooldownEvents);
      return {
        seat,
        profile,
        speakerWon,
        passes,
        score:
          profile.chatFrequency +
          (speakerWon ? 3 : 0) -
          recencyPenaltyFor(speakerCool),
        rest: speakerCool,
      };
    })
    .filter((entry) => entry.passes)
    .sort((a, b) => b.score - a.score || b.rest - a.rest || a.seat - b.seat);
  let chosen = scored[0];
  if (!chosen && isEpic) {
    // الملحمي يختار الأقل حداثة ممن يجتاز العتبة (لا يكسر تناوب المتكلمين).
    const fallback = botSeats
      .map((seat) => {
        const profile = getPersonalityProfile(playerPersonaOf(input.state, seat));
        return {
          seat,
          profile,
          speakerWon: teamOf(seat) === winnerTeam,
          rest: memory.clock - (memory.lastSpeakerEvent[seat] ?? -1000),
        };
      })
      .filter((entry) => importance >= Math.max(15, speechThresholdFor(entry.profile) + tuning.thresholdDelta))
      .sort((a, b) => b.rest - a.rest || a.seat - b.seat)[0];
    if (fallback) chosen = { ...fallback, passes: true, score: fallback.profile.chatFrequency };
  }
  // لحظة نهاية الجولة/المباراة حدث رفيع (مرة بالجولة) — لا تصمت لمجرد
  // أن بركة المتكلم الأعلى نقاطًا فارغة (سطر وحيد مستعمل حديثًا مثلًا):
  // جرّب المتكلمين المرشحين بالترتيب حتى يجد أحدهم سطرًا متاحًا.
  // (الجولة 5 من مباراة التحقق الثانية صمتت لهذا السبب: الشريك الفائز
  // كان في تبريد المتكلم، والخاسر الأول بركته سطر واحد مستعمل بالجولة 4.)
  const candidates = chosen ? [chosen] : [];
  // المرشحون الذين اجتازوا البوابات لكنهم دون الأول — بالترتيب نفسه.
  for (const entry of scored) {
    if (!candidates.some((candidate) => candidate.seat === entry.seat)) {
      candidates.push(entry);
    }
  }
  for (const candidate of candidates) {
    const candidatePersonaId = playerPersonaOf(input.state, candidate.seat);
    const candidateMood = pickMoodFor(candidate.profile, category, importance);
    // أسطر الجولة/المباراة بلا {name}: لا مخاطبة بالاسم ولا استهداف بشري.
    // منع التكرار عبر الجولات (minRoundsSinceRepeat) يشمل فئتي round/match
    // كما يشمل contract — سطر نهاية جولة لا يتكرر في جولات متقاربة.
    const candidateLine = selectDialogueLine({
      personaId: candidatePersonaId,
      category,
      mood: candidateMood,
      importance,
      recentTexts: memory.recentTexts,
      rng,
      speakerName: null,
      allowedNameTargets: [],
      callbackActive: isCallbackActive(input.state, importance),
      trickFacts: {
        wasTrumpCut: false,
        speakerWon: candidate.speakerWon,
        notablePlay: false,
        trumpSuit: input.state.bidding.trumpSuit,
      },
      roundFacts: { contractLive: false, tricksRemaining: 0 },
      round: input.state.round,
      minRoundsSinceRepeat: 3,
    });
    if (!candidateLine) continue;
    // توجيه المخاطَب من السطر نفسه (طاولة/ذاتي هنا — بلا فائز لمّة).
    const routedTarget = resolveTargetSeat(candidateLine.target, candidate.seat, input.state);
    return {
      shouldSpeak: true,
      importance,
      level,
      category,
      mood: candidateMood,
      speaker: candidate.seat,
      target: routedTarget,
      intent: openerIntentFor(category),
      text: candidateLine.text,
      emoji: candidateLine.emoji,
    };
  }
  return silent(importance, level);
}

export interface CommitSpokenLineOptions {
  importance?: number;
  isSocialReply?: boolean;
}

export function isMajorBubble(category: string, importance?: number): boolean {
  return (
    category === "round" ||
    category === "match" ||
    (typeof importance === "number" && importance >= CHAT_TUNING.epicImportance)
  );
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
  options?: CommitSpokenLineOptions,
): void {
  memory.lastGlobalBubble = memory.clock;
  if (isMajorBubble(category, options?.importance)) {
    memory.lastMajorBubbleClock = memory.clock;
  }
  if (options?.isSocialReply || category === "social") {
    memory.lastSocialReplyClock = memory.clock;
  }
  memory.lastSpeakerEvent[speaker] = memory.clock;
  memory.lastCategoryEvent[category] = memory.clock;
  memory.recentTexts.push(text);
  if (round !== undefined && round !== null) {
    memory.lastSpokenRound[text] = round;
  }
  if (memory.recentTexts.length > CHAT_TUNING.historySize) {
    memory.recentTexts.splice(0, memory.recentTexts.length - CHAT_TUNING.historySize);
  }
  if (round !== undefined && round !== null) {
    memory.lastTopic = { category: category as DialogueCategory, clock: memory.clock, round };
  }
}

/** هل ذاكرة الموضوع أو حرارة التنافس عبر الجولات حية لتفعيل الـcallback؟ */
export function isCallbackActive(state: MatchState, importance: number): boolean {
  const topic = memory.lastTopic;
  if (topic && importance < 60 && topic.round === state.round && memory.clock - topic.clock <= CHAT_TUNING.callbackTtlClocks) {
    return true;
  }
  return isRivalryCallbackActive(memory.relationship, state, importance);
}

/** حدث لعب كبير يقطع أي مزاح مفتوح — اللعب أولًا دائمًا. */
function closeThreadOnBigEvent(level: ChatLevel): void {
  if ((level === "HIGH" || level === "EPIC") && memory.thread !== null) {
    memory.thread = null;
  }
}
