import type { Card, Rank, Suit } from "./types";

export function suitSymbol(suit: Suit): string {
  return { clubs: "♣", diamonds: "♦", hearts: "♥", spades: "♠" }[suit];
}

export function suitName(suit: Suit): string {
  return { clubs: "سباتي", diamonds: "ديناري", hearts: "كبة", spades: "بستوني" }[suit];
}

export function rankLabel(rank: Rank): string {
  return ({ 11: "J", 12: "Q", 13: "K", 14: "A" } as Record<number, string>)[rank] ?? String(rank);
}

export function cardLabel(card: Card): string {
  return `${rankLabel(card.rank)}${suitSymbol(card.suit)}`;
}
