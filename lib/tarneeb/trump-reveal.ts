import type { Seat, Suit } from "./types";

/**
 * إظهار اختيار الخصم للحكم (نقي — بلا React).
 *
 * اختيار البوت للحكم يُحسب أولًا ويُعرض على الشاشة، ثم يُرسل بعد
 * TRUMP_REVEAL_DELAY_MS — نفس القرار ونفس البروتوكول، مجرد إظهار مبكر
 * ليتمكن اللاعب من رؤية النوع المختار قبل انتقال الطور.
 */

/** مدة إظهار اختيار الخصم للحكم قبل إرساله — الثابت الوحيد للتحكم بالمدة. */
export const TRUMP_REVEAL_DELAY_MS = 1000;

export interface PendingTrumpChoice {
  suit: Suit | null;
  isSun?: boolean;
  playerId: Seat;
}
