import type { Suit } from "./types";

/**
 * تنبيه المزايدة (نقي وقابل للاختبار — بلا React).
 *
 * المبادئ:
 * - event-driven لا render-driven: الحدث هو امتداد صارم لمصفوفة المزايدات
 *   (نفس المحتوى + عنصر جديد)، لا كل render.
 * - يُعرض فقط مزايدات/تمريرات اللاعبين غير البشريين (اللاعب يعرف فعله).
 * - إعادة الاتصال/المزامنة التي تعيد نفس المحتوى لا تولّد حدثًا.
 * - أول مشاهدة (تركيب الشاشة أو انضمام متأخر) تعتمد التوقيع بصمت.
 */

/** مدة ظهور التنبيه — الثابت الوحيد للتحكم بالمدة. */
export const BID_FEEDBACK_DURATION_MS = 1200;

export interface BidLogEntry {
  playerId: number;
  bid: number | null;
}

export interface BidPlayerInfo {
  id: number;
  name: string;
  isHuman: boolean;
}

export interface BidFeedbackEvent {
  key: string;
  playerId: number;
  playerName: string;
  bid: number | null;
  trumpSuit: Suit | null;
}

/** بصمة محتوى المزايدات: هوية الجولة + تسلسل (لاعب:طلب). */
export function buildBidsSignature(matchId: string, round: number, bids: BidLogEntry[]): string {
  return `${matchId}|${round}|${bids.map((b) => `${b.playerId}:${b.bid === null ? "P" : b.bid}`).join(",")}`;
}

export interface BidFeedbackDerivation {
  signature: string;
  /** أحداث جديدة من لاعبين غير بشريين فقط، بالترتيب. */
  events: BidFeedbackEvent[];
}

/**
 * يستخرج أحداث التنبيه الجديدة: فقط إذا كان التوقيع الجديد امتدادًا صارمًا
 * للسابق (نفس البداية + عناصر إضافية). أي اختلاف آخر = مزامنة/إعادة اتصال
 * فيُعتمد التوقيع بصمت دون تنبيه.
 */
export function deriveBidFeedbackEvents(
  prevSignature: string,
  args: { matchId: string; round: number; bids: BidLogEntry[]; players: BidPlayerInfo[]; trumpSuit: Suit | null },
): BidFeedbackDerivation {
  const signature = buildBidsSignature(args.matchId, args.round, args.bids);
  if (prevSignature === "") return { signature, events: [] };
  if (signature === prevSignature) return { signature, events: [] };
  const prevPrefix = `${args.matchId}|${args.round}|`;
  if (!signature.startsWith(prevPrefix) || !prevSignature.startsWith(prevPrefix)) {
    return { signature, events: [] };
  }
  // امتداد صارم فقط: نفس العناصر السابقة بالترتيب + عناصر ملحقة.
  const prevParts = prevSignature.slice(prevPrefix.length);
  const prevEntries = prevParts === "" ? [] : prevParts.split(",");
  const nextEntries = args.bids.map((b) => `${b.playerId}:${b.bid === null ? "P" : b.bid}`);
  if (nextEntries.length <= prevEntries.length) return { signature, events: [] };
  for (let i = 0; i < prevEntries.length; i++) {
    if (nextEntries[i] !== prevEntries[i]) return { signature, events: [] };
  }
  const events: BidFeedbackEvent[] = [];
  args.bids.slice(prevEntries.length).forEach((entry, offset) => {
    const player = args.players.find((p) => p.id === entry.playerId);
    if (!player || player.isHuman) return;
    events.push({
      key: `${signature}#${prevEntries.length + offset}`,
      playerId: entry.playerId,
      playerName: player.name,
      bid: entry.bid,
      trumpSuit: args.trumpSuit,
    });
  });
  return { signature, events };
}

/** هل ما زال التنبيه المعروض ضمن مدته؟ */
export function isBidFeedbackVisible(shownAtMs: number, nowMs: number): boolean {
  return nowMs - shownAtMs < BID_FEEDBACK_DURATION_MS;
}
