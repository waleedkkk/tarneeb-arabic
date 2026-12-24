import type { BiddingState, Seat } from "./types";

export type SeatBidBadgeKind = "highest" | "bid" | "passed" | "thinking" | "waiting";

export interface SeatBidBadge {
  seat: Seat;
  kind: SeatBidBadgeKind;
  text: string;
  isActive: boolean;
}

export interface CompactSuitDockMetrics {
  buttonWidth: number;
  buttonHeight: number;
  gap: number;
}

const COMPACT_SUIT_COUNT = 4;
const COMPACT_SUIT_DOCK_HORIZONTAL_INSET = 24;
const COMPACT_SUIT_DOCK_GAP = 8;
const COMPACT_SUIT_DOCK_BUTTON_HEIGHT = 58;
const COMPACT_SUIT_DOCK_MAX_BUTTON_WIDTH = 104;

/**
 * يستنتج شارة حالة المزايدة لمقعد واحد على بساط الطاولة الموحّدة.
 * الأولوية: تمرير ← الدور الحالي ← أعلى مزايد ← آخر مزايدة رقمية ← انتظار.
 */
export function getSeatBidBadge(bidding: BiddingState, seat: Seat, isFemale = false): SeatBidBadge {
  if (!bidding.activeSeats[seat]) {
    return {
      seat,
      kind: "passed",
      text: isFemale ? "مرّرت" : "مرّر",
      isActive: false,
    };
  }

  if (bidding.currentPlayer === seat) {
    return {
      seat,
      kind: "thinking",
      text: seat === 0 ? "دورك!" : isFemale ? "تفكّر…" : "يفكّر…",
      isActive: true,
    };
  }

  if (bidding.highestBidder === seat && bidding.highestBid !== null) {
    return {
      seat,
      kind: "highest",
      text: `${isFemale ? "طلبت" : "طلب"} ${bidding.highestBid} ★`,
      isActive: false,
    };
  }

  for (let i = bidding.bids.length - 1; i >= 0; i -= 1) {
    const entry = bidding.bids[i];
    if (entry.playerId === seat && entry.bid !== null) {
      return {
        seat,
        kind: "bid",
        text: `${isFemale ? "طلبت" : "طلب"} ${entry.bid}`,
        isActive: false,
      };
    }
  }

  return {
    seat,
    kind: "waiting",
    text: "انتظار",
    isActive: false,
  };
}

/**
 * يحسب مقاسات صف أزرار اختيار الطرنيب الأربعة داخل الحوض السفلي الموحّد
 * بحيث تلائم العرض المتاح (`screenWidth - 24`) بصف واحد وهدف لمس مريح.
 */
export function getCompactSuitDockMetrics(screenWidth: number): CompactSuitDockMetrics {
  const safeWidth = Number.isFinite(screenWidth) ? screenWidth : 0;
  const availableWidth = Math.max(0, safeWidth - COMPACT_SUIT_DOCK_HORIZONTAL_INSET);
  const totalGapWidth = COMPACT_SUIT_DOCK_GAP * (COMPACT_SUIT_COUNT - 1);
  const rawButtonWidth = Math.floor((availableWidth - totalGapWidth) / COMPACT_SUIT_COUNT);
  const buttonWidth = Math.min(COMPACT_SUIT_DOCK_MAX_BUTTON_WIDTH, Math.max(0, rawButtonWidth));

  return {
    buttonWidth,
    buttonHeight: COMPACT_SUIT_DOCK_BUTTON_HEIGHT,
    gap: COMPACT_SUIT_DOCK_GAP,
  };
}
