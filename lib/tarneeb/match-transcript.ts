/**
 * مسجل سير المباراة للتطوير فقط (DEV): مزايدات + حكم + لمّات + فقاعات حوار.
 * يُستخدم بزر "نسخ سجل المباراة" المؤقت في شاشة نهاية المباراة لتحليل الحوار.
 * لا يؤثر على اللعب إطلاقًا — تجميع نصوص فقط، ويُصفَّر مع كل مباراة جديدة.
 */
import { cardLabel, suitName } from "./engine";
import type { MatchState, Suit } from "./types";

export interface TranscriptBubble {
  matchId: string;
  round: number;
  speakerSeat: number;
  speakerName: string;
  speakerHuman: boolean;
  targetName: string | null;
  text: string;
  category: string | null;
  intent: string | null;
  importance: number | null;
}

interface TranscriptSnapshot {
  matchId: string;
  round: number;
  bids: number;
  tricks: number;
  trump: Suit | null;
  summarySeen: boolean;
}

let lines: string[] = [];
let snap: TranscriptSnapshot | null = null;

function ensureMatch(matchId: string): void {
  if (snap?.matchId !== matchId) {
    lines = [];
    snap = null;
  }
}

/** مزامنة أحداث اللعب من الحالة (تُستدعى مع كل تحديث — المقارنة بعدّادات O(1)). */
export function syncTranscriptGame(state: MatchState): void {
  ensureMatch(state.matchId);
  if (snap === null || snap.round !== state.round) {
    lines.push(`—— الجولة ${state.round} (النقاط ${state.scores[0]} : ${state.scores[1]}) ——`);
    snap = { matchId: state.matchId, round: state.round, bids: 0, tricks: 0, trump: null, summarySeen: false };
  }
  const snapshot = snap;
  const bids = state.matchLog?.bids ?? [];
  while (snapshot.bids < bids.length) {
    const entry = bids[snapshot.bids++];
    lines.push(`💰 ${entry.playerName}: ${entry.bid === null ? "تمرير" : `طلب ${entry.bid}`}`);
  }
  const trump = state.bidding.trumpSuit;
  if (trump !== null && snapshot.trump !== trump) {
    snapshot.trump = trump;
    const bidder =
      state.bidding.highestBidder === null
        ? null
        : (state.players.find((p) => p.id === state.bidding.highestBidder)?.name ?? null);
    lines.push(
      `♥ الحكم: ${suitName(trump)} · الطلب ${state.bidding.highestBid ?? "?"} لـ${bidder ?? "؟"}`,
    );
  }
  const tricks = state.matchLog?.tricks ?? [];
  while (snapshot.tricks < tricks.length) {
    const entry = tricks[snapshot.tricks++];
    const plays = entry.plays.map((play) => `${play.playerName}:${cardLabel(play.card)}`).join(" ");
    lines.push(`#${entry.trickNumber} فاز ${entry.winnerName} — ${plays}`);
  }
  if (state.roundSummary !== null && !snapshot.summarySeen) {
    snapshot.summarySeen = true;
    const summary = state.roundSummary;
    lines.push(
      `🏁 نهاية الجولة: الطلب ${summary.bid} ${summary.madeContract ? "تحقق" : "انكسر"} ` +
        `· لمم فريقك ${summary.roundTricks[0]} مقابل ${summary.roundTricks[1]}`,
    );
  }
}

/** توثيق فقاعة معروضة (بوت أو بشري) — تُستدعى من بوابة الإظهار المركزية. */
export function recordTranscriptBubble(bubble: TranscriptBubble): void {
  ensureMatch(bubble.matchId);
  const who = bubble.speakerHuman ? `${bubble.speakerName} (بشري)` : bubble.speakerName;
  const to = bubble.targetName ? ` ← ${bubble.targetName}` : "";
  const meta = bubble.category ? ` [${bubble.category}${bubble.intent ? `/${bubble.intent}` : ""}]` : "";
  lines.push(`🗨️ ${who}${to}: "${bubble.text}"${meta}`);
}

export function transcriptLineCount(): number {
  return lines.length;
}

/** مفتاح التفعيل اليدوي لزر السجل (إنتاج: عبر ?transcript=1 مرة واحدة). */
export const TRANSCRIPT_FLAG_KEY = "tarneeb_dev_transcript";

/** قرار نقي قابل للاختبار: هل يظهر زر السجل؟ */
export function shouldShowTranscriptButton(
  isDevBuild: boolean,
  urlSearch: string | null,
  storedFlag: string | null,
): boolean {
  if (isDevBuild) return true;
  if (storedFlag === "1") return true;
  if (urlSearch !== null && urlSearch.includes("transcript=1")) return true;
  return false;
}

/** فحص المتصفح (آمن SSR) + حفظ التفعيل اليدوي للمستقبل. */
export function isTranscriptEnabled(): boolean {
  if (typeof __DEV__ !== "undefined" && __DEV__) return true;
  if (typeof window === "undefined") return false;
  try {
    const search: string | null =
      typeof window.location?.search === "string" ? window.location.search : null;
    const stored = window.localStorage.getItem(TRANSCRIPT_FLAG_KEY);
    const enabled = shouldShowTranscriptButton(false, search, stored);
    if (enabled && stored !== "1") {
      window.localStorage.setItem(TRANSCRIPT_FLAG_KEY, "1");
    }
    return enabled;
  } catch {
    return false;
  }
}

/** نص السجل الكامل للنسخ — مع ترويسة المباراة واللاعبين والنتيجة. */
export function exportTranscript(state: MatchState): string {
  const players = state.players
    .map((p) => `${p.name}${p.isHuman ? " (بشري)" : ` (${String(p.personaId ?? "?")})`}`)
    .join("، ");
  const header = [
    `سجل مباراة طرنيب — ${new Date().toLocaleString("ar")}`,
    `اللاعبون: ${players}`,
    `النتيجة النهائية: فريقك ${state.scores[0]} — الخصم ${state.scores[1]}`,
    `عدد الأسطر: ${lines.length}`,
    "",
  ];
  return [...header, ...lines].join("\n");
}
