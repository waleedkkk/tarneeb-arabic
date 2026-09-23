import type { Card, MatchState, Seat, Suit } from "./types";
import { legalCards, teamOf } from "./engine";

export interface PartnerSignalRead {
  /** هل رمى الشريك (الإنسان عادة مقعد 0) ورقة أدنى من رابح اللطش رغم امتلاكه للنوع؟ (تفويت مقصود) */
  humanDuckedLead: boolean;
  /** نوع اللطش الذي فوّته الشريك */
  duckedSuit: Suit | null;
  /** السوت الافتتاحي للشريك في اللطوش السابقة (نوعه المفضل/المطلوب إرجاعه) */
  humanPreferredLeadSuit: Suit | null;
  /** هل قطع الشريك اللطش بالطرنيب بالفعل؟ */
  partnerAlreadyCutWithTrump: boolean;
}

/**
 * تحليل قراءة إشارات الشريك (مقعد 0 بالنسبة للمقعد 2) من اللطش الحالية والسابقة
 * بالمعلومات المرئية فقط دون أي غش أو اطلاع على الأوراق الخفية.
 */
export function analyzePartnerSignals(state: MatchState, aiSeat: Seat): PartnerSignalRead {
  const partnerSeat: Seat = ((aiSeat + 2) % 4) as Seat;
  const leadSuit = state.trick.plays[0]?.card.suit ?? null;
  const trump = state.bidding.trumpSuit;

  // هل لعب الشريك في هذه اللطشة قبل هذا البوت؟
  const partnerPlay = state.trick.plays.find((p) => p.playerId === partnerSeat);
  let humanDuckedLead = false;
  let duckedSuit: Suit | null = null;
  let partnerAlreadyCutWithTrump = false;

  if (partnerPlay && leadSuit) {
    if (trump && partnerPlay.card.suit === trump && leadSuit !== trump) {
      partnerAlreadyCutWithTrump = true;
    } else if (partnerPlay.card.suit === leadSuit) {
      // إذا لعب من نفس النوع لكن برتبة أدنى من 10 مثلًا، فهذا تفويت مقصود لتسليم اللطشة
      if (partnerPlay.card.rank <= 9) {
        humanDuckedLead = true;
        duckedSuit = leadSuit;
      }
    }
  }

  // ما هو السوت الذي افتتح به الشريك سابقًا ويريدنا أن نعيده له؟
  let humanPreferredLeadSuit: Suit | null = null;
  const previousTricks = state.matchLog?.tricks ?? [];
  for (let i = previousTricks.length - 1; i >= 0; i--) {
    const trick = previousTricks[i];
    if (trick.plays.length > 0 && trick.plays[0].playerId === partnerSeat) {
      const suit = trick.plays[0].card.suit;
      // لا نعيد له الطرنيب إلا إذا كان هو طلبه، بل نعيد السوت العادي الذي فتحه
      if (suit !== trump) {
        humanPreferredLeadSuit = suit;
        break;
      }
    }
  }

  return {
    humanDuckedLead,
    duckedSuit,
    humanPreferredLeadSuit,
    partnerAlreadyCutWithTrump,
  };
}
