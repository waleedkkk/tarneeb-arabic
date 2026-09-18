import type { Suit } from "./types";

/**
 * تنبيه اختيار الحكم (نقي وقابل للاختبار — بلا React).
 *
 * السياق المعماري: اختيار الخصم للحكم يبدّل الطور فورًا (حكم ← لعب)،
 * فالتنبيه يعيش فوق مبدّل الأطوار في GameScreen ليبقى مرئيًا عبر الانتقال.
 *
 * المبادئ:
 * - event-driven لا render-driven: الحدث هو انتقال الحكم من غير معروف
 *   إلى نوع يختاره لاعب غير بشري — لا كل render.
 * - اختيار البشري نفسه لا يولّد حدثًا (يعرف ما اختار).
 * - إعادة الاتصال/المزامنة بنفس القيمة لا تولّد حدثًا.
 * - أول مشاهدة (تركيب/انضمام متأخر والحكم معروف أصلًا) صامتة.
 */

/** مدة ظهور التنبيه — الثابت الوحيد للتحكم بالمدة. */
export const TRUMP_FEEDBACK_DURATION_MS = 1500;

export interface TrumpBidderInfo {
  id: number;
  name: string;
  isHuman: boolean;
}

export interface TrumpFeedbackEvent {
  key: string;
  playerId: number;
  playerName: string;
  trumpSuit: Suit;
}

type SeenTrump = Suit | "unseen";

export interface TrumpFeedbackSeen {
  seen: SeenTrump;
  matchId: string;
  round: number;
}

export interface TrumpFeedbackDerivation {
  seen: TrumpFeedbackSeen;
  event: TrumpFeedbackEvent | null;
}

/**
 * يستخرج حدث التنبيه: فقط عند التطابق التام للجولة/المباراة الحالية مع
 * انتقال من غير معروف إلى نوع مختار من غير بشري. أول مشاهدة صامتة دائمًا
 * (تركيب/انضمام متأخر)، وتغيّر الجولة/المباراة يعيد التسليح بصمت — فيُطلق
 * اختيار الجولة الجديدة حدثه حتى لو كان نفس النوع السابق.
 */
export function deriveTrumpFeedbackEvent(
  prev: TrumpFeedbackSeen | null,
  args: { matchId: string; round: number; trumpSuit: Suit | null; bidder: TrumpBidderInfo | null },
): TrumpFeedbackDerivation {
  const here = { matchId: args.matchId, round: args.round };
  if (prev === null) {
    return { seen: { seen: args.trumpSuit ?? "unseen", ...here }, event: null };
  }
  if (prev.matchId !== args.matchId || prev.round !== args.round) {
    return { seen: { seen: args.trumpSuit ?? "unseen", ...here }, event: null };
  }
  if (args.trumpSuit === null || args.trumpSuit === prev.seen) {
    return { seen: prev, event: null };
  }
  if (!args.bidder || args.bidder.isHuman) {
    return { seen: { seen: args.trumpSuit, ...here }, event: null };
  }
  return {
    seen: { seen: args.trumpSuit, ...here },
    event: {
      key: `${args.matchId}|${args.round}|${args.trumpSuit}`,
      playerId: args.bidder.id,
      playerName: args.bidder.name,
      trumpSuit: args.trumpSuit,
    },
  };
}

/** هل ما زال التنبيه المعروض ضمن مدته؟ */
export function isTrumpFeedbackVisible(shownAtMs: number, nowMs: number): boolean {
  return nowMs - shownAtMs < TRUMP_FEEDBACK_DURATION_MS;
}
