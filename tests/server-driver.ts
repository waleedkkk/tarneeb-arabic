import type { GameSession } from "../lib/tarneeb/game-session";
import { legalCards, resolveTrick } from "../lib/tarneeb/engine";
import type { Seat, Suit } from "../lib/tarneeb/types";

/** مولد عشوائي مزروع لحتمية التوزيع باختبارات E2E. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function longestSuitFor(session: GameSession, seat: Seat): Suit {
  const counts: Record<Suit, number> = { spades: 0, hearts: 0, clubs: 0, diamonds: 0 };
  session.state.players[seat].hand.forEach((card) => {
    counts[card.suit] += 1;
  });
  return (Object.keys(counts) as Suit[]).sort((a, b) => counts[b] - counts[a])[0];
}

export function currentSeatOf(session: GameSession): Seat {
  const trick = session.state.trick;
  return trick.plays.length === 0 ? trick.leaderId : (((trick.plays.at(-1)!.playerId + 1) % 4) as Seat);
}

/** يعيد حساب الفائز المتوقع لآخر لمّة مسجلة من أوراقها نفسها. */
export function expectedLastTrickWinner(session: GameSession): Seat {
  const entry = session.state.matchLog.tricks.at(-1)!;
  const resolved = resolveTrick(
    {
      leaderId: entry.plays[0].playerId,
      leadSuit: entry.plays[0].card.suit,
      plays: entry.plays.map((play) => ({ playerId: play.playerId, card: play.card })),
    },
    session.state.bidding.trumpSuit!,
  );
  return resolved.winnerId;
}

export function firstLegalCardId(session: GameSession, seat: Seat): string {
  return legalCards(session.state.players[seat].hand, session.state.trick)[0].id;
}
