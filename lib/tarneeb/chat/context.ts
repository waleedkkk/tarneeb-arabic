/**
 * تحليل السياق: بناء سياق اللحظة من الحالة الموثوقة (قراءة فقط) وحساب الأهمية.
 */
import { teamOf } from "../engine";
import { getRoundTeamStatus } from "../persona-dialogue";
import type { ChatContext, DialogueCategory } from "../chat-types";
import type { MatchState, ResolvedTrick, Seat } from "../types";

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
  // انتقالية الكسر: قارن حالة ما قبل اللمّة (بخصم مساهمتها) بما بعدها.
  // مرة واحدة فقط — اللمم التالية (مكسور→مكسور) ليست انتقالًا.
  const winnerIsDefender = contract !== null && winnerTeam !== contract.bidderTeam;
  const prevDefenderTricks =
    (contract?.defenderTricks ?? 0) - (winnerIsDefender ? 1 : 0);
  const wasBrokenBefore =
    contract !== null && prevDefenderTricks >= 14 - (contract?.target ?? 14);
  const justBroken = (contract?.broken ?? false) && !wasBrokenBefore;

  // رصد خطأ وقائعي حقيقي لخصم/شريك AI خسر اللطشة:
  // 1) رمى آص/شايب من لون الافتتاح فانقصّ عليه بالطرنيب، أو
  // 2) رمى طرنيبًا عاليًا (ولد/بنت/شايب) وخسره أمام طرنيب أعلى من الفريق المنافس.
  let mistakeSeat: Seat | null = null;
  for (const play of lastTrick.plays) {
    if (teamOf(play.playerId) === winnerTeam) continue;
    if (state.players[play.playerId]?.isHuman) continue;
    const lostHighLeadToCut =
      wasTrumpCut &&
      lastTrick.leadSuit !== null &&
      play.card.suit === lastTrick.leadSuit &&
      play.card.rank >= 13;
    const wastedHighTrump =
      Boolean(trump) &&
      isTrumpCard &&
      play.card.suit === trump &&
      play.card.rank >= 11 &&
      (winningCard?.rank ?? 0) > play.card.rank;
    if (lostHighLeadToCut || wastedHighTrump) {
      mistakeSeat = play.playerId;
      break;
    }
  }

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
      justBroken,
      mistakeSeat,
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
export function contractPressureBonus(contract: ChatContext["contract"]): number {  if (!contract || contract.broken || contract.fulfilled) return 0;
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
  // خطأ وقائعي ملموس (خسارة ورقة كبيرة بالقص أو هدر حكم عالٍ) يرفع أهمية اللحظة.
  if (ctx.trick.mistakeSeat !== null && ctx.trick.mistakeSeat !== undefined) score += 8;
  // صلة اجتماعية: فوز البشري يستحق تعليق الشريك — يسمع اللاعب ردًا على لعبه.
  if (ctx.trick.winnerIsHuman) score += 8;
  // الكسر حدث انتقالي (+60 لمرة الانتقال فقط) لا حالة مستمرة —
  // اللمم التالية (مكسور قديم) تعود لأهمية عادية (لا EPIC من قديم).
  if (ctx.trick.justBroken === true) {
    score += 60;
  } else {
    score += contractPressureBonus(ctx.contract);
  }
  if (ctx.roundEvent === "losing") score += 8;
  return Math.max(0, Math.min(100, Math.round(score)));
}

/** مفتاح اللمّة الحالية للكشف عن التقدم (لمّة جديدة = إلغاء المعلق). */
export function trickKeyOf(state: MatchState): string | null {
  const last = state.lastTrick;
  if (!last) return null;
  return `${last.winnerId}-${last.plays.map((play) => play.card.id).join("-")}`;
}

/** موقف العقد للمخاطبة: من صاحبه، وهل حي (غير مكسور) أم مكسور. */
export interface ContractStance {
  bidderSeat: Seat;
  bidderTeam: 0 | 1;
  broken: boolean;
}

/** يستخرج موقف العقد من الحالة — null قبل أي طلب (لا عقد بعد). */
export function contractStanceOf(state: MatchState): ContractStance | null {
  const bidderSeat = state.bidding.highestBidder;
  const target = state.bidding.highestBid;
  if (bidderSeat === null || target === null) return null;
  const bidderTeam = teamOf(bidderSeat) as 0 | 1;
  const defenderTricks = state.tricksWon[bidderTeam === 0 ? 1 : 0] ?? 0;
  // مكسور = استحالة حسابية (المدافع بلغ 14-الهدف) — وهذا يكافئ عدم الحيوية.
  const broken = defenderTricks >= 14 - target;
  return { bidderSeat, bidderTeam, broken };
}

/** هل يصلح سطر موسوم بالمنظور لهذا الموقف؟ غير الموسوم صالح دائمًا. */
export function linePassesStance(
  stance: ContractStance | null,
  speakerSeat: number | null,
  targetSeat: number | null,
  lineStance: "bidder-live" | "bidder-target-live" | "defender-broken" | undefined,
): boolean {
  if (lineStance === undefined) return true;
  if (stance === null || speakerSeat === null) return false;
  if (lineStance === "bidder-live") {
    return teamOf(speakerSeat as Seat) === stance.bidderTeam && !stance.broken;
  }
  if (lineStance === "bidder-target-live") {
    return targetSeat === stance.bidderSeat && !stance.broken;
  }
  // defender-broken: شماتة المدافعين بعقد مكسور فقط.
  return teamOf(speakerSeat as Seat) !== stance.bidderTeam && stance.broken;
}

/**
 * هل يجوز رد المديح (PRAISE) في سلسلة مزاح؟ المديح يتبع الفائز:
 * مسموح فقط عندما فاز فريق المستجيب بآخر لمّة (أو بلا لمّة بعد)،
 * وفي خيوط العقد يُشترط أيضًا عقد حي لفريق المستجيب نفسه.
 */
export function praiseReplyAllowed(
  state: MatchState,
  responderSeat: number,
  threadCategory: DialogueCategory,
): boolean {
  // أثناء المزايدة/الحكم لا لمّة حالية — لا حكم على الفائز (قد تكون stale).
  if (state.phase === "playing" || state.phase === "trickResult" || state.phase === "roundResult") {
    const winner = state.lastTrick?.winnerId;
    if (winner !== undefined && winner !== null && teamOf(winner) !== teamOf(responderSeat as Seat)) {
      return false;
    }
    // الجولة محسومة ضد المستجيب: لا احتفال (مدافع بعد تحقق الخصم،
    // أو طالب بعد كسره) — أسف أو صمت فقط. الفائز بالجولة يحتفل مشروعًا.
    const bidder = state.bidding.highestBidder;
    const target = state.bidding.highestBid;
    if (bidder !== null && target !== null) {
      const bidderTeam = teamOf(bidder);
      const responderTeam = teamOf(responderSeat as Seat);
      const bidderTricks = state.tricksWon[bidderTeam] ?? 0;
      const defenderTricks = state.tricksWon[bidderTeam === 0 ? 1 : 0] ?? 0;
      const fulfilled = bidderTricks >= target;
      const broken = defenderTricks >= 14 - target;
      if ((fulfilled && responderTeam !== bidderTeam) || (broken && responderTeam === bidderTeam)) {
        return false;
      }
    }
  }
  if (threadCategory === "contract") {
    const stance = contractStanceOf(state);
    if (!stance || stance.broken || teamOf(responderSeat as Seat) !== stance.bidderTeam) {
      return false;
    }
  }
  return true;
}
