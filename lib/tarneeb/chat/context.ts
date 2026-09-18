/**
 * تحليل السياق: بناء سياق اللحظة من الحالة الموثوقة (قراءة فقط) وحساب الأهمية.
 */
import { teamOf } from "../engine";
import { getRoundTeamStatus } from "../persona-dialogue";
import type { ChatContext } from "../chat-types";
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

/** مفتاح اللمّة الحالية للكشف عن التقدم (لمّة جديدة = إلغاء المعلق). */
export function trickKeyOf(state: MatchState): string | null {
  const last = state.lastTrick;
  if (!last) return null;
  return `${last.winnerId}-${last.plays.map((play) => play.card.id).join("-")}`;
}
