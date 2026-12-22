/**
 * محاكاة جولة طرنيب كاملة وحقيقية عبر المحرك نفسه (توزيع + مزايدة AI +
 * حكم + 13 لمّة بلعب AI) مع تشغيل المخرج الحواري على كل حدث — كما تفعل table.tsx.
 * التشغيل: npx tsx scripts/simulate-full-round.ts [seed]
 * ملاحظة: المقعد 0 بشري الاسم "كريم" لكن قرارات ورقه آلية (تبسيط محاكاة معلن).
 */
import {
  buildTrickContext,
  calculateImportance,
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
} from "../lib/tarneeb/chat";
import { chooseAiBid, chooseAiCard, chooseAiTrump } from "../lib/tarneeb/ai";
import {
  advanceTrick,
  createHomeState,
  createRound,
  legalCards,
  playCard,
  selectTrump,
  submitBid,
} from "../lib/tarneeb/engine";
import { getAiPersona } from "../lib/tarneeb/personas";
import type { MatchState, Seat } from "../lib/tarneeb/types";

const seed = Number(process.argv[2] ?? 7);
const ROUNDS = Number(process.argv[3] ?? 3);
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

function nameOf(state: MatchState, seat: number): string {
  if (seat === 0) return HUMAN;
  return getAiPersona(String(state.players[seat]?.personaId)).name;
}

let state: MatchState = createRound(createHomeState(), true, { 1: "hassan", 2: "walid", 3: "jihad" } as never, { matchId: `sim-full-${seed}` });
state.players[0].name = HUMAN;

let bubbles = 0;
let threads = 0;
let maxDepth = 1;
let nameUses = 0;
const byCategory: Record<string, number> = {};
const bySpeaker: Record<string, number> = {};
const transcriptTexts: string[] = [];

function showBubble(speaker: number, target: number | null, text: string, tag: string): void {
  bubbles++;
  if (text.includes(HUMAN)) nameUses++;
  byCategory[tag.split(" ")[0]] = (byCategory[tag.split(" ")[0]] ?? 0) + 1;
  bySpeaker[nameOf(state, speaker)] = (bySpeaker[nameOf(state, speaker)] ?? 0) + 1;
  transcriptTexts.push(text);
  seenTexts.set(text, (seenTexts.get(text) ?? 0) + 1);
  const to = target === null ? "عام" : nameOf(state, target);
  console.log(`   🗨️  ${nameOf(state, speaker)} ← ${to}: "${text}"  ${tag}`);
}

function followUps(tag: string): void {
  for (let i = 0; i < 4; i++) {
    const ticket: BanterTicket | null = scheduleBanterReply({ state }, rng);
    if (!ticket) break;
    if (!revalidateBanterTicket(ticket, state)) break;
    commitBanterReply(ticket);
    maxDepth = Math.max(maxDepth, ticket.depth + 1);
    showBubble(ticket.speaker, ticket.target, ticket.text, `${tag} رد#${ticket.depth} [${ticket.category}/${ticket.intent}]`);
  }
}

function emitGameBubble(d: DirectorResult, label: string): void {
  if (!d.shouldSpeak || d.speaker === null || d.category === null || !d.text) {
    console.log(`   … صمت (${label} ${d.importance})`);
    return;
  }
  registerSpokenTurn(d.speaker, d.category, d.target, d.intent, d.importance, state);
  showBubble(d.speaker, d.target, d.text, `${label} ${d.importance} [${d.category}]`);
  const before = bubbles;
  followUps(label);
  if (bubbles > before + 1) {
    threads++;
    console.log(`   🧵 خيط (${bubbles - before - 1} ردود)`);
  }
}

function humanEmoji(e: string, note: string): void {
  console.log(`   ${HUMAN} ${e}: ${note}`);
  const ticket = scheduleEmojiReaction({ state, emoji: e, senderId: 0 as Seat, humanName: HUMAN }, rng);
  if (!ticket) {
    console.log(`   … صمت (لا رد)`);
    return;
  }
  if (!revalidateEmojiTicket(ticket, state)) {
    console.log(`   🚫 ملغي`);
    return;
  }
  commitSpokenLine(ticket.speaker, ticket.category, ticket.text, state.round);
  registerSpokenTurn(ticket.speaker, ticket.category, 0, ticket.intent, ticket.importance, state);
  showBubble(ticket.speaker, 0, ticket.text, `إيموجي`);
  const before = bubbles;
  followUps("إيموجي");
  if (bubbles > before + 1) {
    threads++;
    console.log(`   🧵 خيط بعد إيموجي (${bubbles - before - 1} ردود)`);
  }
}

resetChatDirector();
console.log(`=== ${ROUNDS} جولات حقيقية (seed ${seed}) — كريم + حسن/وليد/جهاد ===`);

const seenTexts = new Map<string, number>();
const roundBubbles: number[] = [];

for (let round = 1; round <= ROUNDS; round++) {
  if (round > 1) {
    state = createRound(state, false, { 1: "hassan", 2: "walid", 3: "jihad" } as never, {});
    state.players[0].name = HUMAN;
    console.log(`\n############ الجولة ${round} ############`);
  }
  const bubblesBefore = bubbles;
  console.log(`يد كريم: ${state.players[0].hand.map((c) => `${c.suit}${c.rank}`).join(" ")}`);

// --- المزايدة ---
let guard = 0;
while (state.phase === "bidding" && guard++ < 12) {
  const seat = state.bidding.currentPlayer;
  const hand = state.players[seat].hand;
  const persona = seat === 0 ? "walid" : String(state.players[seat].personaId);
  const bid = chooseAiBid(hand, state.bidding.highestBid, "مبتدئ", "متوازن", persona, {
    seat,
    highestBidder: state.bidding.highestBidder,
  });
  state = submitBid(state, seat, bid);
  console.log(`💰 ${nameOf(state, seat)}: ${bid === null ? "تمرير" : `يطلب ${bid}`}`);
  if (bid !== null && bid >= 7) {
    emitGameBubble(evaluateBidMoment({ state, bidderId: seat, bid, humanName: HUMAN }, rng), "مزايدة");
  }
}
// --- الحكم ---
if (state.phase === "trump") {
  const bidder = state.bidding.highestBidder!;
  const hand = state.players[bidder].hand;
  const persona = bidder === 0 ? "walid" : String(state.players[bidder].personaId);
  const trump = chooseAiTrump(hand, "مبتدئ", "متوازن", persona);
  state = selectTrump(state, bidder, trump);
  const names: Record<string, string> = { spades: "بستوني", hearts: "كبة", clubs: "سباتي", diamonds: "ديناري" };
  console.log(`\n♥ الطلب ${state.bidding.highestBid} لـ${nameOf(state, bidder)} — الحكم: ${names[trump]}`);
}
// --- 13 لمّة ---
let trickNo = 0;
guard = 0;
while (guard++ < 60) {
  if (state.phase === "roundResult" || state.phase === "bidding") break;
  const order = [0, 1, 2, 3].map((k) => ((state.trick.leaderId + k) % 4) as Seat);
  for (const seat of order) {
    if (state.trick.plays.length >= 4) break;
    let cardId: string;
    if (seat === 0) {
      const legal = legalCards(state.players[0].hand, state.trick);
      cardId = legal[Math.floor(rng() * legal.length)].id;
    } else {
      const persona = String(state.players[seat].personaId);
      cardId = chooseAiCard(state, seat as 1 | 2 | 3, "مبتدئ", "متوازن", persona).id;
    }
    state = playCard(state, seat, cardId);
  }
  if (state.phase !== "trickResult" && state.phase !== "roundResult") break;
  if (!state.lastTrick) break;
  trickNo++;
  const t = state.lastTrick;
  const desc = t.plays.map((p) => `${nameOf(state, p.playerId)}:${p.card.suit}${p.card.rank}`).join(" ");
  console.log(`\n#${trickNo} فاز ${nameOf(state, t.winnerId)} — ${desc}`);
  if (process.env.SIM_DEBUG) {
    const ctx = buildTrickContext(state, t);
    console.log(`   [ctx n=${ctx.trickNumber} cut=${ctx.trick.wasTrumpCut} unexp=${ctx.trick.wasUnexpectedCut} high=${ctx.trick.highCardCaptured} event=${ctx.roundEvent} contract=${JSON.stringify(ctx.contract)} imp=${calculateImportance(ctx)}]`);
  }
  emitGameBubble(evaluateTrickMoment({ state, lastTrick: t, humanName: HUMAN }, rng), "لمّة");
  if (trickNo === 3) humanEmoji("😂", "هههه حلوة");
  if (trickNo === 7) humanEmoji("🔥", "نار يا حبيبي نار");
  if (trickNo === 10) {
    humanEmoji("😂", "هههه");
    humanEmoji("😂", "مرة ثانية");
    humanEmoji("❤️", "حبايب");
  }
  if (state.phase === "roundResult") {
    console.log(`\n🏁 نهاية الجولة — ${JSON.stringify(state.tricksWon)}`);
    humanEmoji("👏", "جولة حلوة");
    break;
  }
  state = advanceTrick(state);
}
console.log(`\n=== نهاية الجولة: لمّات ${JSON.stringify(state.tricksWon)} ===`);
roundBubbles.push(bubbles - roundBubbles.reduce((a, b) => a + b, 0));
} // end rounds loop
console.log(`\n=== فقاعات البوت: ${bubbles} | خيوط: ${threads} | أقصى عمق: ${maxDepth} | مخاطبة بالاسم: ${nameUses} ===`);
console.log(`=== حسب الفئة: ${JSON.stringify(byCategory)} ===`);
const repeats = [...seenTexts.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]);
console.log(`=== فقاعات/جولة: ${roundBubbles.join(", ")} | نصوص متكررة عبر الجولات: ${repeats.length} ===`);
for (const [text, n] of repeats.slice(0, 12)) console.log(`   ×${n} "${text}"`);
console.log(`=== حسب المتكلم: ${JSON.stringify(bySpeaker)} ===`);
