/**
 * المسار الاجتماعي: إيموجي اللاعب → قرار مركزي (لا مسار جانبي).
 * القواعد: أهمية محدودة (أدنى من أحداث اللعب)، تبريد عام/متكلم/فئة واحد،
 * انهيار الاندفاع، وأولوية حدث اللعب الأخير المهم على الاجتماعي.
 */
import { teamOf } from "../engine";
import { getPersonalityProfile, getRoundTeamStatus, speechThresholdFor } from "../persona-dialogue";
import type { ChatContext, DialogueCategory, DialogueMood } from "../chat-types";
import type { MatchState, Seat } from "../types";
import {
  effectiveChatTuning,
  levelForImportance,
  memory,
  playerPersonaOf,
  syncLifecycle,
  type DirectorResult,
  type DirectorRng,
} from "./state";
import { pickMoodFor, recencyPenaltyFor, type SpeakerCandidate } from "./speakers";
import { eligibleSpeakerName, extractSpokenFirstName, openerIntentFor, selectDialogueLine } from "./lines";
import { contractStanceOf } from "./context";
import { analyzeFreeTextMessage, type FreeTextIntent } from "./free-text";
import { selectFreeTextReply } from "./free-text-replies";
import {
  addresseeToTalkTarget,
  deriveReplyContext,
  deriveStreak,
  recordHumanIntent,
} from "./human-talk-memory";
import type { CompiledChatLexicon } from "./lexicon";
import { isCallbackActive } from "./moments";

export interface EmojiMomentInput {
  state: MatchState;
  emoji: string;
  text?: string;
  senderId: Seat;
  humanName?: string;
  /** رسالة نصية حرة كتبها اللاعب في درج الدردشة (تتجاوز طيّ الإيموجي وعتبة الشخصيات المتحفظة). */
  isCustomText?: boolean;
  /** معجم لوحة الإدارة المحوَّل (عبارات + ردود إضافية) — اختياري، وغيابه يعني المعجم المدمج فقط. */
  lexicon?: CompiledChatLexicon;
}

function categoryForFreeTextIntent(intent: FreeTextIntent, isPartner: boolean): DialogueCategory {
  switch (intent) {
    case "praise":
      return isPartner ? "partner" : "social";
    case "focus":
    case "tactical":
    case "game_query":
      return "contract";
    case "taunt":
      return "teasing";
    case "apology":
      return "partner";
    case "luck":
      return isPartner ? "partner" : "teasing";
    case "shock":
      return "surprise";
    case "cheer":
      return isPartner ? "success" : "teasing";
    case "greeting":
      return "greeting";
    case "laugh":
      return "humor";
    case "hurry":
    case "hospitality":
    case "good_game":
    case "fallback":
    default:
      return "social";
  }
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
 * أهمية اجتماعية 34-42: تسمح للشخصيات المتوازنة (عتبة 34) والحيوية بالرد
 * مبكرًا بينما يبقى الهادئ (38) صامتًا على طاولة مبكرة محايدة، وتظل دائمًا أدنى
 * من أحداث اللعب المهمة (60+).
 */
export function calculateEmojiImportance(ctx: ChatContext): number {
  let score = 34;
  if (ctx.roundEvent === "losing" || ctx.roundEvent === "crisis") score += 6;
  if (ctx.gamePhase === "late" || ctx.gamePhase === "decisive") score += 4;
  return Math.max(0, Math.min(42, Math.round(score)));
}

/** تصنيف الإيموجي لحالات مفهومة (يؤثر فعليًا في الفئة والمزاج).
 * بلا تصنيف كانت كل الإيموجي ترد اجتماعيًا مرحًا — بما فيها الحزين والغاضب. */
export type EmojiKind = "laugh" | "sad" | "angry" | "comfort" | "surprise" | "celebrate" | "neutral";

export function classifyEmoji(emoji: string): EmojiKind {
  if (!emoji) return "neutral";
  const first = [...emoji][0] ?? "";
  if (["😂", "🤣", "😹", "😆"].includes(first)) return "laugh";
  if (["😭", "😢", "🥲", "😞", "😔"].includes(first)) return "sad";
  if (["😡", "🤬", "😠", "👿", "😤"].includes(first)) return "angry";
  if (["😅", "😓", "😬", "😌"].includes(first)) return "comfort";
  if (["😳", "😮", "😱", "🤯"].includes(first)) return "surprise";
  if (["🎉", "👏", "🔥", "💪", "🎊", "🥳", "👍", "🎯", "☕", "🤝", "🌟", "👑", "🏆", "✨", "💎", "⚡"].includes(first)) return "celebrate";
  return "neutral";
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

  const isCustom = Boolean(
    (input.isCustomText === true || input.emoji === "💬") &&
      typeof input.text === "string" &&
      input.text.trim().length > 0,
  );

  if (isCustom) {
    memory.clock += 1;
    const ctx = buildEmojiContext(input.state, input.emoji, input.senderId);
    const importance = Math.max(calculateEmojiImportance(ctx), 44);
    const recentGame = memory.lastGameEvent;
    if (recentGame.importance >= 90 && memory.clock - recentGame.clock <= 1) {
      return silent(importance);
    }

    const senderSeat = input.senderId;
    const senderTeam = teamOf(senderSeat) as 0 | 1;
    const partnerSeat = ((senderSeat + 2) % 4) as Seat;
    const analysis = analyzeFreeTextMessage(input.text!, input.state, senderSeat, input.lexicon);
    const isAiSeat = (seat: number): seat is Seat =>
      seat >= 0 &&
      seat < (input.state.players?.length ?? 0) &&
      seat !== senderSeat &&
      !input.state.players[seat]?.isHuman;

    let eligibleSeats: Seat[];
    if (analysis.addressee.kind === "seat") {
      eligibleSeats = isAiSeat(analysis.addressee.seat) ? [analysis.addressee.seat] : [];
    } else if (analysis.addressee.kind === "partner") {
      eligibleSeats = isAiSeat(partnerSeat) ? [partnerSeat] : [];
    } else if (analysis.addressee.kind === "opponents") {
      eligibleSeats = ([0, 1, 2, 3] as const).filter(
        (seat) => isAiSeat(seat) && (teamOf(seat) as 0 | 1) !== senderTeam,
      );
    } else {
      eligibleSeats = ([0, 1, 2, 3] as const).filter((seat) => isAiSeat(seat));
    }

    if (eligibleSeats.length === 0) {
      return silent(importance);
    }

    const currentTurnSeat: Seat | null =
      input.state.phase === "playing" && (input.state.trick?.plays?.length ?? 0) < 4
        ? (((input.state.trick.leaderId + input.state.trick.plays.length) % 4) as Seat)
        : input.state.phase === "bidding"
          ? input.state.bidding.currentPlayer
          : input.state.phase === "trump"
            ? input.state.bidding.highestBidder
            : null;

    const lastTrickWinner = input.state.lastTrick?.winnerId ?? null;

    const scoredCustom = eligibleSeats
      .map((seat) => {
        const profile = getPersonalityProfile(playerPersonaOf(input.state, seat));
        const speakerCool = memory.clock - (memory.lastSpeakerEvent[seat] ?? -1000);
        const isPartner = seat === partnerSeat;
        const thread = memory.thread;
        const continuesThread =
          thread !== null &&
          thread.targetSeat === senderSeat &&
          seat === thread.lastSpeaker;
        const shockOpponentWinnerBonus =
          analysis.intent === "shock" && !isPartner && lastTrickWinner === seat ? 3.5 : 0;
        const score =
          analysis.addressee.kind === "opponents" || analysis.intent === "taunt"
            ? profile.chatFrequency +
              profile.teasing * 0.5 +
              profile.excitement * 0.3 +
              (continuesThread ? 2 : 0) -
              recencyPenaltyFor(speakerCool)
            : profile.chatFrequency +
              (isPartner ? 3 : 0) +
              (continuesThread ? 2 : 0) +
              (currentTurnSeat === seat && analysis.intent === "hurry" ? 2.5 : 0) +
              shockOpponentWinnerBonus +
              profile.humor * 0.2 -
              recencyPenaltyFor(speakerCool);
        return { seat, isPartner, score };
      })
      .sort((a, b) => b.score - a.score || a.seat - b.seat);

    const chosenCustom = scoredCustom[0];
    if (!chosenCustom) return silent(importance);

    const responderTeam = teamOf(chosenCustom.seat) as 0 | 1;
    const otherTeam = (responderTeam === 0 ? 1 : 0) as 0 | 1;
    const senderScore = input.state.scores[senderTeam] ?? 0;
    const responderScore = input.state.scores[responderTeam] ?? 0;
    const senderTricks = input.state.tricksWon[senderTeam] ?? 0;
    const responderTricks = input.state.tricksWon[responderTeam] ?? 0;
    const responderAhead =
      responderScore > senderScore ||
      (responderScore === senderScore && responderTricks > senderTricks);
    const bidderSeat = input.state.bidding.highestBidder;
    const bidderIsResponderTeam =
      bidderSeat !== null && (teamOf(bidderSeat) as 0 | 1) === responderTeam;

    const rawTurnName = currentTurnSeat !== null ? input.state.players[currentTurnSeat]?.name : null;
    const turnPlayerName = rawTurnName ? extractSpokenFirstName(rawTurnName) ?? rawTurnName.trim() : null;
    const isSenderTurn = currentTurnSeat !== null && currentTurnSeat === senderSeat;
    const tricksPlayed = (input.state.tricksWon[0] ?? 0) + (input.state.tricksWon[1] ?? 0);
    const tricksRemaining =
      input.state.phase === "playing" || input.state.phase === "trickResult"
        ? Math.max(0, 13 - tricksPlayed)
        : null;

    const isTargetHuman = input.state.players[senderSeat]?.isHuman === true;
    const rawHumanName = input.humanName ?? input.state.players[senderSeat]?.name;
    const speakerName = eligibleSpeakerName(isTargetHuman, rawHumanName, rng, 0.55);
    const personaId = playerPersonaOf(input.state, chosenCustom.seat);
    memory.humanTalk = recordHumanIntent(memory.humanTalk, {
      intent: analysis.intent,
      clock: memory.clock,
      target: addresseeToTalkTarget(analysis.addressee),
    });
    const streak = deriveStreak(memory.humanTalk, analysis.intent);
    const replyContext = deriveReplyContext(memory.humanTalk, analysis.intent, senderTeam);
    const reply = selectFreeTextReply({
      personaId,
      intent: analysis.intent,
      queryTopic: analysis.queryTopic,
      roundFacts: {
        trumpSuit: input.state.bidding.trumpSuit,
        highestBid: input.state.bidding.highestBid,
        bidderIsResponderTeam,
        responderScore,
        otherScore: input.state.scores[otherTeam] ?? 0,
        responderTricks,
        turnPlayerName,
        isSenderTurn,
        tricksRemaining,
      },
      isPartner: chosenCustom.isPartner,
      responderAhead,
      speakerName,
      recentTexts: memory.recentTexts,
      rng,
      extraLinesByVoice: input.lexicon?.repliesByVoice,
      streak,
      replyContext,
    });
    if (!reply) return silent(importance);

    if (speakerName !== null && reply.text.includes(speakerName)) {
      memory.lastNamedClock = memory.clock;
    }

    const category = categoryForFreeTextIntent(analysis.intent, chosenCustom.isPartner);
    return {
      shouldSpeak: true,
      importance,
      level: levelForImportance(importance),
      category,
      mood: reply.mood,
      speaker: chosenCustom.seat,
      target: senderSeat,
      intent: openerIntentFor(category),
      text: reply.text,
      emoji: reply.emoji,
    };
  }

  // انهيار الاندفاع: بلا حدث لعب بين الإيموجي وسابقه = نفس الدفقة → يُطوى.
  // لا يستهلك ساعة (حدث غير مستقل)، والأحدث دائمًا هو المرشح.
  if (memory.lastGameEvent.clock === memory.lastEmojiGameClock) return silent(0);
  memory.clock += 1;
  memory.lastEmojiGameClock = memory.lastGameEvent.clock;

  const ctx = buildEmojiContext(input.state, input.emoji, input.senderId);
  const importance = calculateEmojiImportance(ctx);
  // أولوية اللعب: حدث لعب حاسم للتو (مثل كسر عقد، أهمية >= 75) يُسكت الاجتماعي مؤقتًا.
  const recentGame = memory.lastGameEvent;
  if (recentGame.importance >= 75 && memory.clock - recentGame.clock <= 1) {
    return silent(importance);
  }
  const tuning = effectiveChatTuning();
  // تعليق لمّة عادي من بوت لا يُسكت رسالة اللاعب المباشرة — التبريد الاجتماعي
  // والفقاعات الكبرى فقط هما الحد (مكافحة تكرار الردود الاجتماعية).
  if (
    memory.clock - memory.lastSocialReplyClock < tuning.globalCooldownEvents ||
    memory.clock - memory.lastMajorBubbleClock < tuning.globalCooldownEvents
  ) {
    return silent(importance);
  }

  const kind = classifyEmoji(input.emoji);
  const senderSeat = ctx.social!.senderSeat;
  const partnerSeat = (senderSeat + 2) % 4;
  const isAddressedToPartner = Boolean(
    input.text && (input.text.includes("يا شريك") || input.text.includes("شريك")),
  );
  // الحزين/الغاضب/المواساة: رد هادئ رصين حصرًا (لا ضحك ولا سخرية) — وإلا صمت مشروع.
  const isCalmOnly = kind === "sad" || kind === "angry" || kind === "comfort";
  const baseCandidates = candidateSpeakersForEmoji(ctx, input.state);
  const eligibleCandidates = isAddressedToPartner
    ? baseCandidates.filter((candidate) => candidate.seat === partnerSeat)
    : baseCandidates;
  const scored = eligibleCandidates
    .map((candidate) => {
      const profile = getPersonalityProfile(playerPersonaOf(input.state, candidate.seat));
      const threshold = Math.max(15, speechThresholdFor(profile) + tuning.thresholdDelta);
      const speakerCool = memory.clock - (memory.lastSpeakerEvent[candidate.seat] ?? -1000);
      const isPartner = candidate.seat === partnerSeat;
      const responderTeam = teamOf(candidate.seat as Seat) as 0 | 1;
      const responderContractLost = Boolean(
        (ctx.contract?.fulfilled && responderTeam !== ctx.contract.bidderTeam) ||
        (ctx.contract?.broken && responderTeam === ctx.contract.bidderTeam),
      );
      let category: DialogueCategory;
      let candidateAllowedMoods: DialogueMood[] | null = isCalmOnly ? ["calm"] : null;
      if (kind === "laugh") {
        category = "humor";
      } else if (kind === "surprise") {
        category = "surprise";
      } else if (kind === "celebrate") {
        if (isPartner) {
          category = "partner";
        } else if (profile.teasing >= 4) {
          category = "teasing";
        } else {
          category = "social";
          candidateAllowedMoods = ["calm"];
        }
      } else {
        category = "social";
      }
      const categoryCool = memory.clock - (memory.lastCategoryEvent[category] ?? -1000);
      // استمرارية بشرية: الإيموجي رد على خطاب موجه للمرسل → صاحبه أولى بالرد.
      const thread = memory.thread;
      const continuesThread =
        thread !== null &&
        thread.targetSeat === senderSeat &&
        candidate.seat === thread.lastSpeaker;
      const blockedByLostContract =
        !isPartner && responderContractLost && (kind === "celebrate" || kind === "laugh");
      const passes =
        !blockedByLostContract &&
        importance >= threshold &&
        speakerCool >= tuning.speakerCooldownEvents &&
        categoryCool >= tuning.categoryCooldownEvents;
      return {
        candidate,
        profile,
        category,
        candidateAllowedMoods,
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

  const category = chosen.category;
  const personaId = playerPersonaOf(input.state, chosen.candidate.seat);
  const allowedMoods = chosen.candidateAllowedMoods;
  // الحزين/الغاضب/المواساة أو رد الخصم الرصين: مزاج هادئ مثبت مع allowedMoods الحاسمة.
  const mood =
    allowedMoods && allowedMoods.length === 1 && allowedMoods[0] === "calm"
      ? "calm"
      : pickMoodFor(chosen.profile, category, importance);
  // المخاطَب هو المرسل نفسه (بشريًا غالبًا) — يُنادى باسمه عند توفره.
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
    stanceCtx: {
      stance: contractStanceOf(input.state),
      speaker: chosen.candidate.seat,
      target: senderSeat,
    },
    roundFacts: {
      contractLive: !(ctx.contract?.broken || ctx.contract?.fulfilled),
      tricksRemaining: ctx.tricksRemaining,
    },
    trickFacts: input.state.lastTrick
      ? {
          wasTrumpCut: false,
          speakerWon: teamOf(chosen.candidate.seat as Seat) === teamOf(input.state.lastTrick.winnerId),
          notablePlay: false,
          trumpSuit: input.state.bidding.trumpSuit,
        }
      : null,
    allowedMoods,
    socialCtx: {
      responderTeam: teamOf(chosen.candidate.seat as Seat) as 0 | 1,
      senderTeam: ctx.social!.senderTeam,
    },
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

/**
 * ترقية رد احتياطي (fallback) محليًا عند وصول تصنيف دلالي عالي الثقة قبل موعد الفقاعة (1200ms).
 * لا يغيّر ساعة المخرج ولا يسمح لبوت بانتحال مقعد بشري، والرد يبقى 100% من البنك الفلسطيني المحلي.
 */
export function upgradeFallbackReplyWithSemanticIntent(
  input: Pick<EmojiMomentInput, "state" | "senderId" | "humanName" | "lexicon">,
  semanticIntent: Exclude<FreeTextIntent, "fallback" | "game_query">,
  rng: DirectorRng = Math.random,
): {
  speaker: Seat;
  category: DialogueCategory;
  intent: ReturnType<typeof openerIntentFor>;
  text: string;
  emoji?: string;
} | null {
  const senderSeat = input.senderId;
  const senderTeam = teamOf(senderSeat) as 0 | 1;
  const partnerSeat = ((senderSeat + 2) % 4) as Seat;

  const isAiSeat = (seat: number): seat is Seat =>
    seat >= 0 &&
    seat < (input.state.players?.length ?? 0) &&
    seat !== senderSeat &&
    !input.state.players[seat]?.isHuman;

  let eligibleSeats: Seat[];
  if (
    semanticIntent === "praise" ||
    semanticIntent === "focus" ||
    semanticIntent === "tactical" ||
    semanticIntent === "apology"
  ) {
    eligibleSeats = isAiSeat(partnerSeat) ? [partnerSeat] : [];
  } else if (semanticIntent === "taunt") {
    eligibleSeats = ([0, 1, 2, 3] as const).filter(
      (seat) => isAiSeat(seat) && (teamOf(seat) as 0 | 1) !== senderTeam,
    );
  } else {
    eligibleSeats = ([0, 1, 2, 3] as const).filter((seat) => isAiSeat(seat));
  }
  if (eligibleSeats.length === 0) return null;

  const scored = eligibleSeats
    .map((seat) => {
      const profile = getPersonalityProfile(playerPersonaOf(input.state, seat));
      const speakerCool = memory.clock - (memory.lastSpeakerEvent[seat] ?? -1000);
      const isPartner = seat === partnerSeat;
      const score =
        semanticIntent === "taunt"
          ? profile.chatFrequency + profile.teasing * 0.5 - recencyPenaltyFor(speakerCool)
          : profile.chatFrequency + (isPartner ? 3 : 0) - recencyPenaltyFor(speakerCool);
      return { seat, isPartner, score };
    })
    .sort((a, b) => b.score - a.score || a.seat - b.seat);

  const chosen = scored[0];
  if (!chosen) return null;

  const responderTeam = teamOf(chosen.seat) as 0 | 1;
  const otherTeam = (responderTeam === 0 ? 1 : 0) as 0 | 1;
  const senderScore = input.state.scores[senderTeam] ?? 0;
  const responderScore = input.state.scores[responderTeam] ?? 0;
  const senderTricks = input.state.tricksWon[senderTeam] ?? 0;
  const responderTricks = input.state.tricksWon[responderTeam] ?? 0;
  const responderAhead =
    responderScore > senderScore ||
    (responderScore === senderScore && responderTricks > senderTricks);
  const bidderSeat = input.state.bidding.highestBidder;
  const bidderIsResponderTeam =
    bidderSeat !== null && (teamOf(bidderSeat) as 0 | 1) === responderTeam;

  const isTargetHuman = input.state.players[senderSeat]?.isHuman === true;
  const rawHumanName = input.humanName ?? input.state.players[senderSeat]?.name;
  const speakerName = eligibleSpeakerName(isTargetHuman, rawHumanName, rng, 0.55);
  const personaId = playerPersonaOf(input.state, chosen.seat);
  const streak = deriveStreak(memory.humanTalk, semanticIntent);
  const replyContext = deriveReplyContext(memory.humanTalk, semanticIntent, senderTeam);

  const reply = selectFreeTextReply({
    personaId,
    intent: semanticIntent,
    roundFacts: {
      trumpSuit: input.state.bidding.trumpSuit,
      highestBid: input.state.bidding.highestBid,
      bidderIsResponderTeam,
      responderScore,
      otherScore: input.state.scores[otherTeam] ?? 0,
      responderTricks,
    },
    isPartner: chosen.isPartner,
    responderAhead,
    speakerName,
    recentTexts: memory.recentTexts,
    rng,
    extraLinesByVoice: input.lexicon?.repliesByVoice,
    streak,
    replyContext,
  });
  if (!reply) return null;

  const category = categoryForFreeTextIntent(semanticIntent, chosen.isPartner);
  return {
    speaker: chosen.seat,
    category,
    intent: openerIntentFor(category),
    text: reply.text,
    emoji: reply.emoji,
  };
}
