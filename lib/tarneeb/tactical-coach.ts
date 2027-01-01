import { getActiveBossCard } from "./ai-knowledge";
import { cardBeats, cardLabel, legalCards, resolveTrick, suitName, suitSymbol, teamOf } from "./engine";
import { SUITS, type Card, type MatchState, type Play, type Seat, type Suit, type Team } from "./types";

export const DEFAULT_TACTICAL_SHARE_URL = "https://tarneb.duckdns.org";

export type TacticalMomentTone = "lesson" | "highlight" | "turning-point";
export type TacticalMomentTag =
  | "overcut-partner"
  | "missed-win"
  | "wasted-high-card"
  | "unsafe-lead-into-void"
  | "clutch-win"
  | "decisive-trick";

export type TacticalPlayEntry = Play & { playerName: string };

export interface TacticalMoment {
  id: string;
  trickNumber: number;
  tone: TacticalMomentTone;
  tag: TacticalMomentTag;
  impactScore: number;
  title: string;
  summary: string;
  advice: string;
  leadSuit: Suit;
  trumpSuit: Suit | null;
  seat: Seat;
  playedCard: Card;
  suggestedCard: Card;
  legalOptions: Card[];
  plays: TacticalPlayEntry[];
  playsBeforeSeat: TacticalPlayEntry[];
  actualWinnerId: Seat;
  actualWinnerName: string;
  teamWonTrick: boolean;
  tricksBefore: Record<Team, number>;
}

export interface TrickReplayOutcome {
  chosenCard: Card;
  isLegal: boolean;
  projectedWinnerId: Seat;
  projectedWinnerName: string;
  teamWinsTrick: boolean;
  matchesSuggested: boolean;
  matchesActual: boolean;
  verdict: "optimal" | "better" | "same" | "worse";
  headline: string;
  explanation: string;
}

export interface RoundTacticalReport {
  round: number;
  bid: number;
  bidderName: string;
  bidderTeam: Team;
  trumpSuit: Suit | null;
  madeContract: boolean;
  roundTricks: Record<Team, number>;
  scores: Record<Team, number>;
  scoreChange: Record<Team, number>;
  isMatchVictory: boolean;
  accuracyScore: number;
  decisionCount: number;
  lessonCount: number;
  headline: string;
  moments: TacticalMoment[];
  turningPoint: TacticalMoment;
}

export interface TurningPointShareInput {
  round: number;
  bid: number;
  bidderName: string;
  bidderTeam: Team;
  trumpSuit: Suit | null;
  madeContract: boolean;
  isMatchVictory: boolean;
  scores: readonly [number, number];
  roundTricks: readonly [number, number];
  accuracyScore: number;
  turningPointTrick: number;
  turningPointTitle: string;
  turningPointSummary: string;
  playedCardLabel: string;
  suggestedCardLabel?: string | null;
}

interface CandidateEvaluation {
  tone: TacticalMomentTone;
  tag: TacticalMomentTag;
  impactScore: number;
  title: string;
  summary: string;
  advice: string;
  suggestedCard: Card;
}

const SEATS: Seat[] = [0, 1, 2, 3];

function sortAscByRank(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => a.rank - b.rank);
}

function sortDescByRank(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => b.rank - a.rank);
}

function pickLowestDisposable(options: Card[], trumpSuit: Suit | null): Card {
  const nonTrumps = trumpSuit ? options.filter((card) => card.suit !== trumpSuit) : options;
  const pool = nonTrumps.length > 0 ? nonTrumps : options;
  return sortAscByRank(pool)[0];
}

function pickCheapestWinner(
  winningOptions: Card[],
  leadSuit: Suit,
  trumpSuit: Suit | null,
  isFourthSeat: boolean,
  seenCardsBefore: Card[],
): Card {
  const nonTrumpWinners = trumpSuit ? winningOptions.filter((card) => card.suit !== trumpSuit) : winningOptions;
  if (nonTrumpWinners.length > 0) {
    if (!isFourthSeat) {
      const bossRank = getActiveBossCard(seenCardsBefore, leadSuit);
      const bossCard = nonTrumpWinners.find((card) => card.suit === leadSuit && card.rank === bossRank);
      if (bossCard) return bossCard;
    }
    return sortAscByRank(nonTrumpWinners)[0];
  }
  return sortAscByRank(winningOptions)[0];
}

function currentWinningPlay(playsBefore: TacticalPlayEntry[], leadSuit: Suit, trumpSuit: Suit | null): TacticalPlayEntry {
  let winner = playsBefore[0];
  for (let i = 1; i < playsBefore.length; i += 1) {
    if (cardBeats(playsBefore[i].card, winner.card, leadSuit, trumpSuit)) {
      winner = playsBefore[i];
    }
  }
  return winner;
}

function countUnseenCardsInSuit(suit: Suit, seenCardsBefore: Card[], myRemainingHand: Card[]): number {
  const seenKeys = new Set<string>();
  for (const card of seenCardsBefore) {
    if (card.suit === suit) seenKeys.add(`${card.suit}-${card.rank}`);
  }
  for (const card of myRemainingHand) {
    if (card.suit === suit) seenKeys.add(`${card.suit}-${card.rank}`);
  }
  return Math.max(0, 13 - seenKeys.size);
}

function playerDisplayName(state: MatchState, seat: Seat): string {
  return state.players.find((player) => player.id === seat)?.name ?? (seat === 0 ? "أنت" : `اللاعب ${seat + 1}`);
}

function isContractStillOpen(tricksBefore: Record<Team, number>, bid: number, bidderTeam: Team): boolean {
  const oppTeam: Team = bidderTeam === 0 ? 1 : 0;
  return tricksBefore[bidderTeam] < bid && tricksBefore[oppTeam] < 14 - bid;
}

function isThresholdTrick(tricksBefore: Record<Team, number>, bid: number, bidderTeam: Team, myTeam: Team): boolean {
  if (myTeam === bidderTeam) {
    return tricksBefore[myTeam] + 1 === bid;
  }
  return tricksBefore[myTeam] + 1 === 14 - bid;
}

/**
 * تقييم عادل تمامًا لقرار لاعب واحد في لطشة: يعتمد حصرًا على الأوراق الظاهرة
 * قبل دوره، والفراغات المستنتجة حتى تلك اللحظة، ويده المتبقية فقط — لا يقرأ
 * أي ورقة لُعبت بعده في نفس اللطشة أو في لطشات لاحقة للخصوم.
 */
function evaluateTurnFairly(params: {
  playedCard: Card;
  legalOptions: Card[];
  playsBeforeSeat: TacticalPlayEntry[];
  leadSuit: Suit;
  trumpSuit: Suit | null;
  seat: Seat;
  myTeam: Team;
  bid: number;
  bidderTeam: Team;
  seenCardsBefore: Card[];
  voidsBefore: Record<Seat, Set<Suit>>;
  myRemainingHand: Card[];
  tricksBefore: Record<Team, number>;
}): CandidateEvaluation | null {
  const {
    playedCard,
    legalOptions,
    playsBeforeSeat,
    leadSuit,
    trumpSuit,
    seat,
    myTeam,
    bid,
    bidderTeam,
    seenCardsBefore,
    voidsBefore,
    myRemainingHand,
    tricksBefore,
  } = params;

  const isLead = playsBeforeSeat.length === 0;
  const isFourthSeat = playsBeforeSeat.length === 3;
  const openBonus = isContractStillOpen(tricksBefore, bid, bidderTeam) ? 14 : 0;
  const thresholdBonus = isThresholdTrick(tricksBefore, bid, bidderTeam, myTeam) ? 20 : 0;
  const unseenTrumps = trumpSuit ? countUnseenCardsInSuit(trumpSuit, seenCardsBefore, myRemainingHand) : 0;
  const myTrumps = trumpSuit ? legalOptions.filter((card) => card.suit === trumpSuit) : [];
  const oppSeats = SEATS.filter((candidate) => teamOf(candidate) !== myTeam);

  if (isLead) {
    if (trumpSuit && playedCard.suit !== trumpSuit) {
      const oppVoidInLead = oppSeats.some(
        (opp) => voidsBefore[opp].has(playedCard.suit) && !voidsBefore[opp].has(trumpSuit),
      );
      if (oppVoidInLead && unseenTrumps > 0) {
        const safeSuits = SUITS.filter(
          (suit) =>
            suit !== playedCard.suit &&
            suit !== trumpSuit &&
            !oppSeats.some((opp) => voidsBefore[opp].has(suit) && !voidsBefore[opp].has(trumpSuit)),
        );
        const safeOptions = legalOptions.filter((card) => safeSuits.includes(card.suit));
        const trumpPullOptions = legalOptions.filter((card) => card.suit === trumpSuit);
        const alternatives = safeOptions.length > 0 ? safeOptions : trumpPullOptions;
        if (alternatives.length > 0) {
          const bossAlternative = alternatives.find(
            (card) => card.rank === getActiveBossCard(seenCardsBefore, card.suit),
          );
          const suggestedCard = bossAlternative ?? sortDescByRank(alternatives)[0];
          return {
            tone: "lesson",
            tag: "unsafe-lead-into-void",
            impactScore: 68 + openBonus + thresholdBonus,
            title: "قيادة في نوع يقطعه الخصم",
            summary: `بدأت بـ ${cardLabel(playedCard)} رغم ظهور نفاد «${suitName(playedCard.suit)}» عند أحد الخصوم مع بقاء الطرنيب باللعب.`,
            advice: `القيادة بـ ${cardLabel(suggestedCard)} كانت أكثر أمانًا وتمنع الخصم من كسب اللطشة بقطع رخيص.`,
            suggestedCard,
          };
        }
      }
    }

    const activeBoss = getActiveBossCard(seenCardsBefore, playedCard.suit);
    if (playedCard.rank === activeBoss && (thresholdBonus > 0 || playedCard.suit === trumpSuit)) {
      return {
        tone: "highlight",
        tag: "clutch-win",
        impactScore: 44 + openBonus + thresholdBonus,
        title: "قيادة آمرة حاسمة",
        summary: `بدأت اللطشة بأعلى ورقة ظاهرة متبقية (${cardLabel(playedCard)}) في توقيت مؤثّر على مجرى الطلب.`,
        advice: "مواصلة الضغط بالأوراق الآمرة عندما تتراجع فرص القطع يثبّت السيطرة على اللطوش.",
        suggestedCard: playedCard,
      };
    }
    return null;
  }

  const currWinner = currentWinningPlay(playsBeforeSeat, leadSuit, trumpSuit);
  const partnerLeading = currWinner.playerId !== seat && teamOf(currWinner.playerId) === myTeam;
  const playedBeatsCurrent = cardBeats(playedCard, currWinner.card, leadSuit, trumpSuit);
  const lowestDisposable = pickLowestDisposable(legalOptions, trumpSuit);
  const winningOptions = legalOptions.filter((card) => cardBeats(card, currWinner.card, leadSuit, trumpSuit));

  if (partnerLeading && playedBeatsCurrent) {
    const partnerPlayingTrump = trumpSuit !== null && currWinner.card.suit === trumpSuit;
    const partnerBoss =
      currWinner.card.suit === leadSuit &&
      currWinner.card.rank === getActiveBossCard(seenCardsBefore, leadSuit);
    const overcutWithTrump =
      trumpSuit !== null &&
      playedCard.suit === trumpSuit &&
      leadSuit !== trumpSuit &&
      lowestDisposable.suit !== trumpSuit &&
      (partnerPlayingTrump || partnerBoss || isFourthSeat);
    const overplayOnFourthSeat =
      isFourthSeat &&
      (lowestDisposable.id !== playedCard.id) &&
      !cardBeats(lowestDisposable, currWinner.card, leadSuit, trumpSuit);

    if (overcutWithTrump || overplayOnFourthSeat) {
      return {
        tone: "lesson",
        tag: "overcut-partner",
        impactScore: (overcutWithTrump ? 86 : 74) + openBonus + thresholdBonus,
        title: "قطع لطشة شريكك الفائزة",
        summary: `كان شريكك متقدمًا بـ ${cardLabel(currWinner.card)}، وتجاوزته بورقة ${cardLabel(playedCard)} دون حاجة.`,
        advice: overcutWithTrump
          ? `رمي ${cardLabel(lowestDisposable)} يحفظ ورقة الطرنيب للجولات الحاسمة.`
          : `بما أنك آخر لاعب، كان رمي ${cardLabel(lowestDisposable)} يُبقي اللطشة لفريقك بأقل كلفة.`,
        suggestedCard: lowestDisposable,
      };
    }
  }

  if (!partnerLeading && !playedBeatsCurrent && winningOptions.length > 0) {
    const onlySingletonTrumpAce =
      trumpSuit !== null &&
      playsBeforeSeat.length === 1 &&
      leadSuit !== trumpSuit &&
      myTrumps.length === 1 &&
      winningOptions.every((card) => card.suit === trumpSuit && card.rank === 14) &&
      unseenTrumps > 0;
    const shouldContest =
      !onlySingletonTrumpAce &&
      (isFourthSeat || isContractStillOpen(tricksBefore, bid, bidderTeam));

    if (shouldContest) {
      const suggestedCard = pickCheapestWinner(
        winningOptions,
        leadSuit,
        trumpSuit,
        isFourthSeat,
        seenCardsBefore,
      );
      return {
        tone: "lesson",
        tag: "missed-win",
        impactScore: (isFourthSeat ? 88 : 66) + openBonus + thresholdBonus,
        title: isFourthSeat ? "تفويت لطشة مضمونة" : "فرصة ضائعة لكسب اللطشة",
        summary: `تقدّم الخصم بـ ${cardLabel(currWinner.card)}، بينما رميت ${cardLabel(playedCard)} وتركت فرصة الفوز متاحة.`,
        advice: isFourthSeat
          ? `كنت آخر من يلعب؛ ورقة ${cardLabel(suggestedCard)} كانت تحسم اللطشة لفريقك فورًا.`
          : `ورقة ${cardLabel(suggestedCard)} كانت تضع فريقك في الصدارة وتزيد الضغط على الخصم.`,
        suggestedCard,
      };
    }
  }

  if (isFourthSeat && playedBeatsCurrent && winningOptions.length >= 2) {
    const cheapestWinner = pickCheapestWinner(winningOptions, leadSuit, trumpSuit, true, seenCardsBefore);
    const wastedTrump = trumpSuit !== null && playedCard.suit === trumpSuit && cheapestWinner.suit !== trumpSuit;
    const wastedHighRank =
      playedCard.suit === cheapestWinner.suit &&
      playedCard.rank >= 11 &&
      playedCard.rank - cheapestWinner.rank >= 2;

    if (wastedTrump || wastedHighRank) {
      return {
        tone: "lesson",
        tag: "wasted-high-card",
        impactScore: (wastedTrump ? 80 : 62) + openBonus + thresholdBonus,
        title: wastedTrump ? "استهلاك طرنيب بلا داعٍ" : "صرف ورقة عالية زائدة",
        summary: `كسبت اللطشة بـ ${cardLabel(playedCard)} رغم كفاية ${cardLabel(cheapestWinner)} للفوز بها.`,
        advice: wastedTrump
          ? `كسبها بـ ${cardLabel(cheapestWinner)} يوفّر لك الطرنيب للّطوش الأصعب.`
          : `لعب ${cardLabel(cheapestWinner)} يحقق نفس الفوز مع إبقاء ${cardLabel(playedCard)} بيدك.`,
        suggestedCard: cheapestWinner,
      };
    }
  }

  if (!playedBeatsCurrent) {
    const discardedTrump =
      trumpSuit !== null &&
      playedCard.suit === trumpSuit &&
      leadSuit !== trumpSuit &&
      lowestDisposable.suit !== trumpSuit;
    const dumpedHighCard =
      playedCard.suit === lowestDisposable.suit &&
      playedCard.rank >= 11 &&
      playedCard.rank - lowestDisposable.rank >= 3;
    const crossSuitHighDump =
      playedCard.suit !== leadSuit &&
      (trumpSuit === null || (playedCard.suit !== trumpSuit && lowestDisposable.suit !== trumpSuit)) &&
      playedCard.rank >= 11 &&
      playedCard.rank - lowestDisposable.rank >= 3;

    if (discardedTrump || dumpedHighCard || crossSuitHighDump) {
      return {
        tone: "lesson",
        tag: "wasted-high-card",
        impactScore: (discardedTrump ? 72 : 56) + openBonus + thresholdBonus,
        title: discardedTrump ? "التضحية بورقة طرنيب" : "التخلّص من ورقة عالية",
        summary: `خسرت اللطشة مع رمي ${cardLabel(playedCard)} بينما كانت ${cardLabel(lowestDisposable)} خيارًا أخف.`,
        advice: `في اللطوش غير المكسوبة، رمي ${cardLabel(lowestDisposable)} يحفظ أوراقك القوية للّطوش الحاسمة.`,
        suggestedCard: lowestDisposable,
      };
    }
  }

  if (!partnerLeading && playedBeatsCurrent) {
    const cutHonorWithTrump =
      trumpSuit !== null &&
      leadSuit !== trumpSuit &&
      playedCard.suit === trumpSuit &&
      currWinner.card.suit !== trumpSuit &&
      currWinner.card.rank >= 12;
    const cleanCheapestFourthWin =
      isFourthSeat &&
      winningOptions.length >= 2 &&
      pickCheapestWinner(winningOptions, leadSuit, trumpSuit, true, seenCardsBefore).id === playedCard.id;
    const bossOnThreshold =
      thresholdBonus > 0 &&
      playedCard.rank === getActiveBossCard(seenCardsBefore, playedCard.suit);

    if (cutHonorWithTrump || bossOnThreshold || cleanCheapestFourthWin) {
      const title = cutHonorWithTrump
        ? "قطع حاسم بورقة طرنيب"
        : bossOnThreshold
          ? "لطشة الحسم في توقيتها"
          : "فوز اقتصادي ذكي";
      const summary = cutHonorWithTrump
        ? `قطعت ورقة الخصم الكبيرة ${cardLabel(currWinner.card)} بـ ${cardLabel(playedCard)} وحوّلت مسار اللطشة.`
        : bossOnThreshold
          ? `أحكمت القبضة على اللطشة بـ ${cardLabel(playedCard)} في لحظة فارقة للطلب.`
          : `فزت باللطشة الرابعة بأرخص ورقة كافية (${cardLabel(playedCard)}) وحافظت على بقية أوراقك.`;
      return {
        tone: "highlight",
        tag: "clutch-win",
        impactScore: (cutHonorWithTrump ? 58 : bossOnThreshold ? 64 : 46) + openBonus + thresholdBonus,
        title,
        summary,
        advice: "قرار متوازن يجمع بين كسب اللطشة وحفظ القوة المتبقية في اليد.",
        suggestedCard: playedCard,
      };
    }
  }

  return null;
}

function buildDecisiveFallbackMoment(params: {
  state: MatchState;
  seat: Seat;
  myTeam: Team;
  bid: number;
  bidderTeam: Team;
  trumpSuit: Suit | null;
}): TacticalMoment | null {
  const { state, seat, myTeam, bid, bidderTeam, trumpSuit } = params;
  const tricks = state.matchLog.tricks;
  if (tricks.length === 0) return null;

  const running: Record<Team, number> = { 0: 0, 1: 0 };
  let pickedIndex = tricks.length - 1;
  let pickedTricksBefore: Record<Team, number> = { 0: 0, 1: 0 };

  for (let i = 0; i < tricks.length; i += 1) {
    const entry = tricks[i];
    const before = { 0: running[0], 1: running[1] };
    const winTeam = teamOf(entry.winnerId);
    running[winTeam] += 1;
    const hitBidderTarget = winTeam === bidderTeam && running[bidderTeam] === bid;
    const hitBreakTarget = winTeam !== bidderTeam && running[winTeam] === 14 - bid;
    if (hitBidderTarget || hitBreakTarget) {
      pickedIndex = i;
      pickedTricksBefore = before;
      break;
    }
    if (i === tricks.length - 1) {
      pickedTricksBefore = before;
    }
  }

  const entry = tricks[pickedIndex];
  const seatPlayIndex = entry.plays.findIndex((play) => play.playerId === seat);
  const seatPlay = seatPlayIndex >= 0 ? entry.plays[seatPlayIndex] : entry.plays[0];
  const playsBeforeSeat = seatPlayIndex >= 0 ? entry.plays.slice(0, seatPlayIndex) : [];
  const leadSuit = entry.plays[0]?.card.suit ?? trumpSuit ?? "spades";
  const myRemainingHand = tricks
    .slice(pickedIndex)
    .map((trick) => trick.plays.find((play) => play.playerId === seat)?.card)
    .filter((card): card is Card => Boolean(card));
  const legalOptions =
    seatPlayIndex >= 0
      ? legalCards(myRemainingHand, {
          leaderId: entry.plays[0].playerId,
          leadSuit: playsBeforeSeat.length > 0 ? leadSuit : null,
          plays: playsBeforeSeat,
        })
      : [seatPlay.card];
  const teamWonTrick = teamOf(entry.winnerId) === myTeam;
  const playedCard = seatPlay.card;

  return {
    id: `trick-${entry.trickNumber}-decisive`,
    trickNumber: entry.trickNumber,
    tone: "turning-point",
    tag: "decisive-trick",
    impactScore: 50,
    title: teamWonTrick ? "لطشة حسم الجولة" : "لطشة تحوّل الكفة",
    summary: teamWonTrick
      ? `حسم ${entry.winnerName} اللطشة ${entry.trickNumber} بـ ${cardLabel(entry.plays.find((p) => p.playerId === entry.winnerId)?.card ?? playedCard)} وثبّت مسار فريقك نحو النتيجة.`
      : `انتزع ${entry.winnerName} اللطشة ${entry.trickNumber} وكانت المحطة الأبرز في تحوّل نتيجة الجولة.`,
    advice: "أداء منضبط إجمالًا! جرّب إعادة لعب هذه اللطشة لرؤية كيف تتبدّل نتيجتها مع بقية أوراقك.",
    leadSuit,
    trumpSuit,
    seat,
    playedCard,
    suggestedCard: playedCard,
    legalOptions: legalOptions.length > 0 ? legalOptions : [playedCard],
    plays: entry.plays,
    playsBeforeSeat,
    actualWinnerId: entry.winnerId,
    actualWinnerName: entry.winnerName,
    teamWonTrick,
    tricksBefore: pickedTricksBefore,
  };
}

/**
 * محلّل المدرّب التكتيكي بعد نهاية الجولة.
 * ضمان العدالة التامة: لا يقرأ `state.players[*].hand` أبدًا، ويستنتج كل توصية
 * من الأوراق الظاهرة قبل دور اللاعب والفراغات المثبتة والورق الذي لعبه اللاعب نفسه فقط.
 */
export function analyzeRoundTactics(state: MatchState, seat: Seat = 0): RoundTacticalReport | null {
  const summary = state.roundSummary;
  const trumpSuit = state.bidding.trumpSuit;
  const bid = state.bidding.highestBid;
  const bidderSeat = state.bidding.highestBidder;
  if (!summary || (!trumpSuit && !state.bidding.isSun) || bid === null || bidderSeat === null) return null;
  if (!state.matchLog?.tricks || state.matchLog.tricks.length === 0) return null;

  const myTeam = teamOf(seat);
  const tricks = state.matchLog.tricks;
  const seenCardsBefore: Card[] = [];
  const voidsBefore: Record<Seat, Set<Suit>> = { 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() };
  const tricksRunning: Record<Team, number> = { 0: 0, 1: 0 };

  const candidates: TacticalMoment[] = [];
  let decisionCount = 0;
  let lessonCount = 0;

  for (let i = 0; i < tricks.length; i += 1) {
    const entry = tricks[i];
    if (!entry.plays || entry.plays.length === 0) continue;

    const leadSuit = entry.plays[0].card.suit;
    const seatPlayIndex = entry.plays.findIndex((play) => play.playerId === seat);
    const tricksBefore: Record<Team, number> = { 0: tricksRunning[0], 1: tricksRunning[1] };

    if (seatPlayIndex >= 0) {
      const playsBeforeSeat = entry.plays.slice(0, seatPlayIndex);
      const seatPlay = entry.plays[seatPlayIndex];
      const seenAtTurn = [...seenCardsBefore];
      const voidsAtTurn: Record<Seat, Set<Suit>> = {
        0: new Set(voidsBefore[0]),
        1: new Set(voidsBefore[1]),
        2: new Set(voidsBefore[2]),
        3: new Set(voidsBefore[3]),
      };

      for (let j = 0; j < playsBeforeSeat.length; j += 1) {
        const prior = playsBeforeSeat[j];
        seenAtTurn.push(prior.card);
        if (j > 0 && prior.card.suit !== leadSuit) {
          voidsAtTurn[prior.playerId].add(leadSuit);
        }
      }

      // أوراق اللاعب المتبقية قبل دوره في اللطشة i هي حصرًا الأوراق التي لعبها هو من i حتى نهاية الجولة.
      const myRemainingHand: Card[] = [];
      for (let k = i; k < tricks.length; k += 1) {
        const mine = tricks[k].plays.find((play) => play.playerId === seat);
        if (mine) myRemainingHand.push(mine.card);
      }

      const legalOptions = legalCards(myRemainingHand, {
        leaderId: entry.plays[0].playerId,
        leadSuit: playsBeforeSeat.length > 0 ? leadSuit : null,
        plays: playsBeforeSeat,
      });

      if (legalOptions.length >= 2) {
        decisionCount += 1;
        const evaluation = evaluateTurnFairly({
          playedCard: seatPlay.card,
          legalOptions,
          playsBeforeSeat,
          leadSuit,
          trumpSuit,
          seat,
          myTeam,
          bid,
          bidderTeam: summary.bidderTeam,
          seenCardsBefore: seenAtTurn,
          voidsBefore: voidsAtTurn,
          myRemainingHand,
          tricksBefore,
        });

        if (evaluation) {
          if (evaluation.tone === "lesson") lessonCount += 1;
          candidates.push({
            id: `trick-${entry.trickNumber}-${evaluation.tag}`,
            trickNumber: entry.trickNumber,
            tone: evaluation.tone,
            tag: evaluation.tag,
            impactScore: evaluation.impactScore,
            title: evaluation.title,
            summary: evaluation.summary,
            advice: evaluation.advice,
            leadSuit,
            trumpSuit,
            seat,
            playedCard: seatPlay.card,
            suggestedCard: evaluation.suggestedCard,
            legalOptions,
            plays: entry.plays,
            playsBeforeSeat,
            actualWinnerId: entry.winnerId,
            actualWinnerName: entry.winnerName,
            teamWonTrick: teamOf(entry.winnerId) === myTeam,
            tricksBefore,
          });
        }
      }
    }

    for (let p = 0; p < entry.plays.length; p += 1) {
      const play = entry.plays[p];
      seenCardsBefore.push(play.card);
      if (p > 0 && play.card.suit !== leadSuit) {
        voidsBefore[play.playerId].add(leadSuit);
      }
    }
    tricksRunning[teamOf(entry.winnerId)] += 1;
  }

  const accuracyScore =
    decisionCount === 0
      ? 100
      : Math.max(25, Math.min(100, Math.round(((decisionCount - lessonCount * 0.85) / decisionCount) * 100)));

  let turningPoint: TacticalMoment | null = null;
  let selected: TacticalMoment[] = [];

  if (candidates.length > 0) {
    const ranked = [...candidates].sort((a, b) => {
      if (b.impactScore !== a.impactScore) return b.impactScore - a.impactScore;
      const aDist = Math.abs(a.tricksBefore[summary.bidderTeam] + 1 - bid);
      const bDist = Math.abs(b.tricksBefore[summary.bidderTeam] + 1 - bid);
      return aDist - bDist;
    });
    turningPoint = ranked[0];

    const lessons = ranked.filter((item) => item.tone === "lesson");
    const highlights = ranked.filter((item) => item.tone !== "lesson");
    const picked = new Map<string, TacticalMoment>();

    for (const item of lessons.slice(0, 2)) picked.set(item.id, item);
    for (const item of highlights.slice(0, 1)) picked.set(item.id, item);
    for (const item of ranked) {
      if (picked.size >= 3) break;
      picked.set(item.id, item);
    }
    picked.set(turningPoint.id, turningPoint);
    selected = [...picked.values()].sort((a, b) => a.trickNumber - b.trickNumber);
  } else {
    const fallback = buildDecisiveFallbackMoment({
      state,
      seat,
      myTeam,
      bid,
      bidderTeam: summary.bidderTeam,
      trumpSuit,
    });
    if (!fallback) return null;
    turningPoint = fallback;
    selected = [fallback];
  }

  const bidderName = playerDisplayName(state, bidderSeat);
  const myTeamWonRound =
    (summary.bidderTeam === myTeam && summary.madeContract) ||
    (summary.bidderTeam !== myTeam && !summary.madeContract);
  const isMatchVictory = state.scores[myTeam] >= (state.targetScore ?? 31) && state.scores[myTeam] > state.scores[myTeam === 0 ? 1 : 0];

  const headline =
    lessonCount === 0
      ? "جولة متزنة جدًا دون هفوات ظاهرة"
      : myTeamWonRound
        ? `فوز جميل مع ${lessonCount === 1 ? "فرصة تكتيكية واحدة" : `${lessonCount} فرص تكتيكية`} للتحسين`
        : lessonCount === 1
          ? "لحظة مفصلية واحدة غيّرت إيقاع الجولة"
          : `رُصدت ${lessonCount} لحظات يمكن أن ترفع نسبة فوزك`;

  return {
    round: state.round,
    bid,
    bidderName,
    bidderTeam: summary.bidderTeam,
    trumpSuit,
    madeContract: summary.madeContract,
    roundTricks: summary.roundTricks,
    scores: state.scores,
    scoreChange: summary.scoreChange,
    isMatchVictory,
    accuracyScore,
    decisionCount,
    lessonCount,
    headline,
    moments: selected,
    turningPoint,
  };
}

/**
 * محاكاة تفاعلية لإعادة لعب لطشة مفصلية بأي ورقة قانونية من يد اللاعب،
 * ومقارنتها باللعب الفعلي وبالاقتراح العادل على نفس سياق الطاولة الظاهر.
 */
export function simulateTrickReplay(moment: TacticalMoment, chosenCardId: string): TrickReplayOutcome {
  const chosenCard = moment.legalOptions.find((card) => card.id === chosenCardId);
  if (!chosenCard) {
    return {
      chosenCard: moment.playedCard,
      isLegal: false,
      projectedWinnerId: moment.actualWinnerId,
      projectedWinnerName: moment.actualWinnerName,
      teamWinsTrick: moment.teamWonTrick,
      matchesSuggested: false,
      matchesActual: false,
      verdict: "worse",
      headline: "ورقة غير قانونية في هذه اللطشة",
      explanation: "يجب الالتزام بنوع القيادة المتاح في يدك عند إعادة لعب هذه اللطشة.",
    };
  }

  const simulatedPlays = moment.plays.map((play) =>
    play.playerId === moment.seat ? { ...play, card: chosenCard } : play,
  );
  const simulatedLeadSuit = simulatedPlays[0]?.card.suit ?? moment.leadSuit;
  const resolved = resolveTrick(
    {
      leaderId: simulatedPlays[0].playerId,
      leadSuit: simulatedLeadSuit,
      plays: simulatedPlays,
    },
    moment.trumpSuit,
  );
  const projectedWinnerName =
    simulatedPlays.find((play) => play.playerId === resolved.winnerId)?.playerName ?? `اللاعب ${resolved.winnerId + 1}`;
  const myTeam = teamOf(moment.seat);
  const teamWinsTrick = teamOf(resolved.winnerId) === myTeam;
  const matchesSuggested = chosenCard.id === moment.suggestedCard.id;
  const matchesActual = chosenCard.id === moment.playedCard.id;

  const savedTrump =
    teamWinsTrick === moment.teamWonTrick &&
    moment.playedCard.suit === moment.trumpSuit &&
    chosenCard.suit !== moment.trumpSuit;
  const savedRank =
    teamWinsTrick === moment.teamWonTrick &&
    chosenCard.suit === moment.playedCard.suit &&
    chosenCard.rank < moment.playedCard.rank &&
    moment.playedCard.rank >= 10;

  if (matchesSuggested && moment.tone === "lesson") {
    return {
      chosenCard,
      isLegal: true,
      projectedWinnerId: resolved.winnerId,
      projectedWinnerName,
      teamWinsTrick,
      matchesSuggested,
      matchesActual,
      verdict: "optimal",
      headline: `اختيار ممتاز: ${cardLabel(chosenCard)}`,
      explanation:
        teamWinsTrick && !moment.teamWonTrick
          ? `بهذه الورقة يكسب ${projectedWinnerName} اللطشة لصالح فريقك بدل ذهابها للخصم.`
          : savedTrump
            ? `تبقى النتيجة نفسها (${projectedWinnerName}) لكنك تحتفظ بورقة طرنيب ثمينة.`
            : savedRank
              ? `تبقى النتيجة نفسها (${projectedWinnerName}) مع توفير ورقة أعلى من يدك.`
              : `هذا هو الخيار العادل الأنسب في هذا السياق (${projectedWinnerName}).`,
    };
  }

  if (teamWinsTrick && !moment.teamWonTrick) {
    return {
      chosenCard,
      isLegal: true,
      projectedWinnerId: resolved.winnerId,
      projectedWinnerName,
      teamWinsTrick,
      matchesSuggested,
      matchesActual,
      verdict: "better",
      headline: `قلبت اللطشة لصالح فريقك!`,
      explanation: `لعب ${cardLabel(chosenCard)} يمنح اللطشة لـ ${projectedWinnerName} بدل خسارتها لصالح الخصم.`,
    };
  }

  if (!teamWinsTrick && moment.teamWonTrick) {
    return {
      chosenCard,
      isLegal: true,
      projectedWinnerId: resolved.winnerId,
      projectedWinnerName,
      teamWinsTrick,
      matchesSuggested,
      matchesActual,
      verdict: "worse",
      headline: `تفقد اللطشة لـ ${projectedWinnerName}`,
      explanation: `اختيار ${cardLabel(chosenCard)} كان سيُسلّم اللطشة للفريق المنافس بدل كسبها.`,
    };
  }

  if (savedTrump || savedRank) {
    return {
      chosenCard,
      isLegal: true,
      projectedWinnerId: resolved.winnerId,
      projectedWinnerName,
      teamWinsTrick,
      matchesSuggested,
      matchesActual,
      verdict: "better",
      headline: savedTrump ? "نتيجة مماثلة مع توفير طرنيب" : "نتيجة مماثلة بأقل كلفة",
      explanation: `يفوز ${projectedWinnerName} باللطشة نفسها، وتحتفظ بورقة ${cardLabel(moment.playedCard)} في يدك.`,
    };
  }

  if (matchesActual) {
    return {
      chosenCard,
      isLegal: true,
      projectedWinnerId: resolved.winnerId,
      projectedWinnerName,
      teamWinsTrick,
      matchesSuggested,
      matchesActual,
      verdict: moment.tone === "lesson" ? "same" : "optimal",
      headline: moment.tone === "lesson" ? "هذا هو لعبك الفعلي في الجولة" : "أحسنت — هذا هو اختيارك الفعلي",
      explanation: moment.tone === "lesson"
        ? `فاز ${projectedWinnerName} باللطشة. جرّب ${cardLabel(moment.suggestedCard)} لترى الفرق.`
        : `كان ${cardLabel(chosenCard)} خيارًا موفقًا مع فوز ${projectedWinnerName} باللطشة.`,
    };
  }

  return {
    chosenCard,
    isLegal: true,
    projectedWinnerId: resolved.winnerId,
    projectedWinnerName,
    teamWinsTrick,
    matchesSuggested,
    matchesActual,
    verdict: "same",
    headline: `نفس الفائز: ${projectedWinnerName}`,
    explanation: `لعب ${cardLabel(chosenCard)} يبقي اللطشة عند ${projectedWinnerName} دون تغيير في صاحبها.`,
  };
}

/**
 * تنسيق بطاقة نقطة التحوّل للمشاركة (نص عربي مختصر مع السياق والرابط العام).
 */
export function formatTurningPointShareText(
  input: TurningPointShareInput,
  publicUrl = DEFAULT_TACTICAL_SHARE_URL,
): string {
  const trump = input.trumpSuit ? ` ${suitSymbol(input.trumpSuit)}` : " صن ☀";
  const contractLead = input.bidderName === "أنت" ? "طلبت" : `طلب ${input.bidderName}`;
  const headline = input.isMatchVictory
    ? `🏆 لقطة الفوز في طرنيب (${input.scores[0]}–${input.scores[1]})`
    : `✨ لقطة التحوّل · الجولة ${input.round} في طرنيب`;
  const contractLine = `العقد: ${contractLead} ${input.bid}${trump} (${input.madeContract ? "تحقّق" : "انكسر"}) · اللطوش ${input.roundTricks[0]}–${input.roundTricks[1]} · النتيجة ${input.scores[0]}–${input.scores[1]}`;
  const tipLine = input.suggestedCardLabel && input.suggestedCardLabel !== input.playedCardLabel
    ? `اللطشة ${input.turningPointTrick}: ${input.turningPointTitle} (لعبتي ${input.playedCardLabel} · المقترح ${input.suggestedCardLabel})`
    : `اللطشة ${input.turningPointTrick}: ${input.turningPointTitle} (${input.playedCardLabel})`;
  return `${headline}\n${contractLine}\n${tipLine}\nدقة التكتيك: ${input.accuracyScore}%\nالعب طرنيب الآن: ${publicUrl}`;
}
