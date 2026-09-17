/**
 * محاكاة طاولة طرنيب كاملة للتحقق من نظام الحوار (قراءة بشرية).
 * يحاكي تدفق table.tsx حرفيًا: تقييم → توثيق → خيط → فقاعة → رد متابعة.
 * التشغيل: npx tsx scripts/simulate-dialogue.ts [seed]
 */
import {
  commitBanterReply,
  commitSpokenLine,
  evaluateBidMoment,
  evaluateTrickMoment,
  registerSpokenTurn,
  revalidateBanterTicket,
  revalidateEmojiTicket,
  resetChatDirector,
  scheduleBanterReply,
  scheduleEmojiReaction,
  type BanterTicket,
  type DirectorResult,
  type DirectorRng,
} from "../lib/tarneeb/chat-director";
import { getAiPersona } from "../lib/tarneeb/personas";
import type { MatchState, Rank, ResolvedTrick, Seat, Suit } from "../lib/tarneeb/types";

const seed = Number(process.argv[2] ?? 7);
function mulberry32(a: number): DirectorRng {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(seed);
const HUMAN = "كريم";

function card(id: string, suit: Suit, rank: Rank) {
  return { id, suit, rank };
}

const personas = ["humam", "hassan", "walid", "jihad"];
const state: MatchState = {
  matchId: "sim", matchMode: "solo", phase: "playing", status: "active", round: 1,
  players: [0, 1, 2, 3].map((id) => ({
    id: id as Seat, name: id === 0 ? HUMAN : getAiPersona(personas[id]).name,
    seat: id as Seat, team: (id % 2) as 0 | 1, hand: [], handCount: 0,
    isHuman: id === 0, personaId: personas[id],
  })),
  bidding: { currentPlayer: 0 as Seat, highestBid: null, highestBidder: null, activeSeats: { 0: true, 1: true, 2: true, 3: true }, bids: [], trumpSuit: null },
  trick: { leaderId: 0 as Seat, leadSuit: null, plays: [] },
  lastTrick: null, tricksWon: { 0: 0, 1: 0 }, scores: { 0: 0, 1: 0 },
  targetScore: 31, ruleset: "tarneeb31", turnStartedAt: null, turnDeadline: null,
  sequence: 1, roundSummary: null, matchLog: { bids: [], tricks: [] },
};
state.players[1].personaId = "hassan";
state.players[2].personaId = "walid";
state.players[3].personaId = "jihad";

function nameOf(seat: number): string {
  return seat === 0 ? HUMAN : getAiPersona(String(state.players[seat]?.personaId)).name;
}

let bubbles = 0;
let threads = 0;
let maxDepth = 1;
let lastThreadMark = "";
const seenThreadIds = new Set<number>();

function showBubble(speaker: number, target: number | null, text: string, tag: string): void {
  bubbles++;
  const to = target === null ? "عام" : target === 0 ? HUMAN : nameOf(target);
  console.log(`   🗨️  ${nameOf(speaker)} ← ${to}: "${text}"  ${tag}`);
}

function followUps(tag: string): number {
  let count = 0;
  for (let i = 0; i < 4; i++) {
    const ticket: BanterTicket | null = scheduleBanterReply({ state }, rng);
    if (!ticket) break;
    if (!revalidateBanterTicket(ticket, state)) {
      console.log(`   🚫 رد ملغي (سياق أحدث)`);
      break;
    }
    commitBanterReply(ticket);
    maxDepth = Math.max(maxDepth, ticket.depth + 1);
    count++;
    showBubble(ticket.speaker, ticket.target, ticket.text, `${tag} رد#${ticket.depth} [${ticket.category}/${ticket.intent}]`);
  }
  return count;
}

function emitGameBubble(d: DirectorResult, label: string): void {
  if (!d.shouldSpeak || d.speaker === null || d.category === null || !d.text) {
    console.log(`   … صمت (${label} أهمية ${d.importance})`);
    return;
  }
  // evaluateTrick/Bid وثّقا داخليًا؛ نسجل الدور ونعرض (مثل emitBotBubble).
  registerSpokenTurn(d.speaker, d.category, d.target, d.intent, d.importance, state);
  showBubble(d.speaker, d.target, d.text, `${label} أهمية ${d.importance}`);
  const replies = followUps(label);
  if (replies > 0) {
    threads++;
    console.log(`   🧵 خيط مكتمل (${replies} ردود)`);
  }
}

function trick(n: number, winner: Seat, desc: string, plays: ResolvedTrick["plays"], lead: ResolvedTrick["leadSuit"]): void {
  console.log(`\n#${n} — ${desc}`);
  state.lastTrick = { leaderId: 1 as Seat, leadSuit: lead, plays, winnerId: winner };
  state.tricksWon[winner % 2 === 0 ? 0 : 1]++;
  state.matchLog.tricks.push({ trickNumber: n, winnerId: winner, winnerName: nameOf(winner), plays: plays.map((p) => ({ ...p, playerName: nameOf(p.playerId) })) });
  emitGameBubble(evaluateTrickMoment({ state, lastTrick: state.lastTrick, humanName: HUMAN }, rng), "لمّة");
}

function bid(bidder: Seat, bid: number): void {
  console.log(`\n💰 ${nameOf(bidder)} يطلب ${bid}`);
  state.bidding.bids.push({ playerId: bidder, bid });
  state.bidding.highestBid = bid;
  state.bidding.highestBidder = bidder;
  state.bidding.currentPlayer = ((bidder + 1) % 4) as Seat;
  emitGameBubble(evaluateBidMoment({ state, bidderId: bidder, bid, humanName: HUMAN }, rng), "مزايدة");
}

function humanEmoji(e: string, note: string): void {
  console.log(`\n${e} ${HUMAN}: ${note}`);
  console.log(`   🗨️  ${HUMAN}: "${note}"`);
  const ticket = scheduleEmojiReaction({ state, emoji: e, senderId: 0 as Seat, humanName: HUMAN }, rng);
  if (!ticket) {
    console.log(`   … صمت (لا رد مستحق)`);
    return;
  }
  // محاكاة التأخير 1900ms: تحقق ثم إظهار (مثل table.tsx).
  if (!revalidateEmojiTicket(ticket, state)) {
    console.log(`   🚫 رد ملغي (سياق أحدث)`);
    return;
  }
  commitSpokenLine(ticket.speaker, ticket.category, ticket.text, state.round);
  registerSpokenTurn(ticket.speaker, ticket.category, 0, ticket.intent, ticket.importance, state);
  showBubble(ticket.speaker, 0, ticket.text, `إيموجي`);
  const replies = followUps("إيموجي");
  if (replies > 0) {
    threads++;
    console.log(`   🧵 خيط بعد إيموجي (${replies} ردود)`);
  }
}

resetChatDirector();
console.log(`=== محاكاة طاولة طرنيب (seed ${seed}) — كريم + حسن/وليد/جهاد ===`);

// --- المزايدة ---
bid(1 as Seat, 7);
bid(2 as Seat, 9);
bid(3 as Seat, 10);
bid(1 as Seat, 12);
state.bidding.trumpSuit = "hearts";
console.log("\n♥ الطرنيب: كبة — الطلب 12 لحسن وفريقه");

// --- اللمم ---
const S = (r: Rank) => r;
trick(1, 1 as Seat, "افتتاحية عادية", [
  { playerId: 0 as Seat, card: card("t1a", "spades", 5) },
  { playerId: 1 as Seat, card: card("t1b", "spades", 9) },
], "spades");
trick(2, 2 as Seat, "وليد يلم بآس", [
  { playerId: 2 as Seat, card: card("t2a", "clubs", 14) },
  { playerId: 3 as Seat, card: card("t2b", "clubs", 7) },
], "clubs");
trick(3, 0 as Seat, "كريم يلم", [
  { playerId: 0 as Seat, card: card("t3a", "diamonds", 14) },
  { playerId: 1 as Seat, card: card("t3b", "diamonds", 8) },
], "diamonds");
humanEmoji("😂", "هههه حلوة هاي");
trick(4, 3 as Seat, "جهاد يلم عادي", [
  { playerId: 3 as Seat, card: card("t4a", "spades", 11) },
  { playerId: 0 as Seat, card: card("t4b", "spades", 6) },
], "spades");
trick(5, 1 as Seat, "حسن يلم", [
  { playerId: 1 as Seat, card: card("t5a", "clubs", 10) },
  { playerId: 2 as Seat, card: card("t5b", "clubs", 6) },
], "clubs");
trick(6, 2 as Seat, "وليد يقطع بالكبة ضد عقد حسن!", [
  { playerId: 1 as Seat, card: card("t6a", "spades", 9) },
  { playerId: 2 as Seat, card: card("t6b", "hearts", 12) },
], "spades");
trick(7, 3 as Seat, "جهاد يلم", [
  { playerId: 3 as Seat, card: card("t7a", "diamonds", 11) },
  { playerId: 0 as Seat, card: card("t7b", "diamonds", 5) },
], "diamonds");
// اندفاع إيموجي
humanEmoji("😂", "هههه");
humanEmoji("😂", "هههه مرة ثانية");
humanEmoji("🔥", "نار");
trick(8, 1 as Seat, "حسن يلم متأخر", [
  { playerId: 0 as Seat, card: card("t8a", "clubs", 5) },
  { playerId: 1 as Seat, card: card("t8b", "clubs", 13) },
], "clubs");
// كسر العقد: المدافع (فريق كريم) يكمل المطلوب
state.tricksWon = { 0: 4, 1: 5 };
trick(9, 0 as Seat, "كريم يكسر العقد!", [
  { playerId: 2 as Seat, card: card("t9a", "spades", 7) },
  { playerId: 0 as Seat, card: card("t9b", "spades", 14) },
], "spades");
humanEmoji("🎉", "يسسس");
trick(10, 1 as Seat, "لمّة أخيرة عادية", [
  { playerId: 1 as Seat, card: card("t10a", "diamonds", 6) },
  { playerId: 2 as Seat, card: card("t10b", "diamonds", 5) },
], "diamonds");

// --- جولة متأخرة وفريق كريم خسران: اختبار رد الإيموجي والاسم ---
console.log("\n--- جولة متأخرة: عقد الخصم شبه محسوم وفريق كريم خسران ---");
state.bidding.highestBid = 7;
state.bidding.highestBidder = 1 as Seat;
state.tricksWon = { 0: 2, 1: 8 };
trick(11, 1 as Seat, "لمّة عادية للخصم", [
  { playerId: 1 as Seat, card: card("t11a", "spades", 10) },
  { playerId: 3 as Seat, card: card("t11b", "spades", 6) },
], "spades");
trick(12, 3 as Seat, "لمّة عادية أخرى", [
  { playerId: 1 as Seat, card: card("t12a", "spades", 10) },
  { playerId: 3 as Seat, card: card("t12b", "spades", 13) },
], "spades");
humanEmoji("😅", "معوضة خير");

// --- الجولة 2: سياق جديد (الخيوط القديمة ميتة) ---
console.log("\n--- الجولة 2: توزيع جديد ---");
state.round = 2;
state.tricksWon = { 0: 0, 1: 0 };
state.matchLog.tricks = [];
state.bidding.highestBid = 8;
state.bidding.highestBidder = 2 as Seat;
state.bidding.trumpSuit = "clubs";
trick(1, 2 as Seat, "وليد يفتتح بقص", [
  { playerId: 3 as Seat, card: card("r1a", "diamonds", 9) },
  { playerId: 2 as Seat, card: card("r1b", "clubs", 11) },
], "diamonds");
humanEmoji("👏", "كفو");

console.log(`\n=== الإحصاء: ${bubbles} فقاعة بوت (من ~15 حدثًا) | خيوط: ${threads} | أقصى عمق: ${maxDepth} ===`);
