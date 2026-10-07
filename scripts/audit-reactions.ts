/**
 * تدقيق واقعي لردود الفوز/الخسارة (قبل/بعد) — 400 جولة ببذور ثابتة.
 * تقود المخرج (evaluateTrickMoment/Emoji) بحيل اصطناعية مضبوطة (لا محرك لعب)،
 * فتحسب A-E نفسها قبل الإصلاح وبعده (نفس البذور ⇒ فرق ذو معنى).
 * التشغيل: ./node_modules/.bin/tsx scripts/audit-reactions.ts
 */
import {
  evaluateEmojiMoment,
  evaluateTrickMoment,
  resetChatDirector,
  type DirectorRng,
} from "../lib/tarneeb/chat";
import { buildTrickContext } from "../lib/tarneeb/chat/context";
import { teamOf } from "../lib/tarneeb/engine";
import { getPersonaLibrary, getRoundTeamStatus } from "../lib/tarneeb/persona-dialogue";
import type { MatchState, Rank, Seat, Suit } from "../lib/tarneeb/types";

const ROUNDS = 400;
const SEED_BASE = 7000;

function mulberry32(seed: number): DirectorRng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PERSONAS = ["walid", "hassan", "jihad", "rania", "humam", "abdulsalam", "layaan", "faris"];

function baseState(round: number, rng: DirectorRng): MatchState {
  const personas = [null, PERSONAS[Math.floor(rng() * PERSONAS.length)], PERSONAS[Math.floor(rng() * PERSONAS.length)], PERSONAS[Math.floor(rng() * PERSONAS.length)]];
  return {
    matchId: "audit",
    matchMode: "solo",
    phase: "playing",
    status: "active",
    round,
    players: [0, 1, 2, 3].map((id) => ({
      id: id as Seat,
      name: `p${id}`,
      seat: id as Seat,
      team: (id % 2) as 0 | 1,
      hand: [],
      handCount: 0,
      isHuman: id === 0,
      personaId: personas[id] ?? undefined,
    })),
    bidding: {
      currentPlayer: 0 as Seat,
      highestBid: 7 + Math.floor(rng() * 5),
      highestBidder: ([1, 2, 3] as Seat[])[Math.floor(rng() * 3)],
      activeSeats: { 0: true, 1: true, 2: true, 3: true },
      bids: [],
      trumpSuit: (["spades", "hearts", "diamonds", "clubs"] as const)[Math.floor(rng() * 4)],
    },
    trick: { leaderId: 0 as Seat, leadSuit: null, plays: [] },
    lastTrick: null,
    tricksWon: { 0: 0, 1: 0 },
    scores: { 0: 0, 1: 0 },
    targetScore: 31,
    ruleset: "tarneeb31",
    turnStartedAt: null,
    turnDeadline: null,
    sequence: 1,
    roundSummary: null,
    matchLog: { bids: [], tricks: [] },
  };
}

interface PlayCard {
  playerId: Seat;
  card: { id: string; suit: Suit; rank: Rank };
  playerName: string;
}

function main(): void {
  resetChatDirector();
  let postBreakBubbles = 0;
  let unjustPostBreak = 0;
  let totalBubbles = 0;
  let unjustSuccessFromLoser = 0;
  let defenderWinnerSuccess = 0;
  let unjustWinnerFailure = 0;
  let speakBrokenState = 0;
  let brokenStateTricks = 0;
  let speakFulfilledState = 0;
  let fulfilledStateTricks = 0;

  for (let r = 1; r <= ROUNDS; r++) {
    const rng = mulberry32(SEED_BASE + r);
    const state = baseState(r, rng);
    const target = state.bidding.highestBid!;
    const bidderTeam = teamOf(state.bidding.highestBidder!);
    const defenderTeam = (bidderTeam === 0 ? 1 : 0) as 0 | 1;
    let brokeAt = -1;
    let fulfilledAt = -1;

    for (let t = 1; t <= 13; t++) {
      const winnerTeam = (rng() < 0.5 ? 0 : 1) as 0 | 1;
      const winner: Seat = (winnerTeam === 0 ? (rng() < 0.5 ? 0 : 2) : rng() < 0.5 ? 1 : 3) as Seat;
      const cut = rng() < 0.18;
      const high = !cut && rng() < 0.25;
      const leadSuit = (cut ? "spades" : state.bidding.trumpSuit!) as Suit;
      const winSuit = (cut ? (state.bidding.trumpSuit! as Suit) : leadSuit) as Suit;
      const winRank = (high ? 14 : cut ? 2 + Math.floor(rng() * 9) : 7 + Math.floor(rng() * 7)) as Rank;
      const loserSuit = (cut ? leadSuit : winSuit) as Suit;
      const plays: PlayCard[] = [
        { playerId: ((winner + 1) % 4) as Seat, card: { id: `r${r}t${t}a`, suit: loserSuit, rank: 5 as Rank }, playerName: "pa" },
        { playerId: winner, card: { id: `r${r}t${t}b`, suit: winSuit, rank: winRank }, playerName: "pb" },
      ];
      const lastTrick = {
        leaderId: ((winner + 1) % 4) as Seat,
        leadSuit,
        plays,
        winnerId: winner,
      };
      state.tricksWon[winnerTeam] = (state.tricksWon[winnerTeam] ?? 0) + 1;
      state.matchLog!.tricks.push({ trickNumber: t, winnerId: winner, winnerName: `p${winner}`, plays: [] });

      const bidderTricks = state.tricksWon[bidderTeam]!;
      const defenderTricks = state.tricksWon[defenderTeam]!;
      const broken = defenderTricks >= 14 - target;
      const fulfilled = bidderTricks >= target;
      const justBroken = broken && brokeAt < 0;
      const justFulfilled = fulfilled && fulfilledAt < 0;
      if (justBroken) brokeAt = t;
      if (justFulfilled) fulfilledAt = t;
      // D sustained totals (all tricks in state, spoken or silent).
      if (broken && !justBroken) brokenStateTricks++;
      if (fulfilled && !justFulfilled) fulfilledStateTricks++;

      const res = evaluateTrickMoment({ state, lastTrick }, rng);
      if (!res.shouldSpeak || res.speaker === null || res.category === null) continue;
      totalBubbles++;
      const speakerTeam = teamOf(res.speaker as Seat);
      const speakerWonTrick = speakerTeam === winnerTeam;
      const isBidder = speakerTeam === bidderTeam;

      if (broken && !justBroken) {
        postBreakBubbles++;
        speakBrokenState++;
        // غير المشروع فقط: عادية (لا قطع/عالية) مبكرة/وسطى تتكلم بلا سبب
        // (القطع/العالية/المتأخرة بعد الكسر مشروعة — حدث يستحق بذاته).
        if (!cut && !high && t <= 9) unjustPostBreak++;
      }
      if (fulfilled && !justFulfilled) {
        speakFulfilledState++;
      }
      // B2 (Defect 2 spec): defender wins trick AFTER opp fulfilled → success = violation.
      if (speakerWonTrick && !isBidder && fulfilled && res.category === "success") {
        defenderWinnerSuccess++;
        if (defenderWinnerSuccess <= 3) {
          const dbg = buildTrickContext(state, lastTrick);
          console.log(`B2-HIT r=${r} t=${t} spk=${res.speaker}(team${speakerTeam}) win=${winner} bid=${state.bidding.highestBidder} tw=${JSON.stringify(state.tricksWon)} roundEvent=${dbg.roundEvent} cut=${dbg.trick.wasTrumpCut} unexp=${dbg.trick.wasUnexpectedCut} high=${dbg.trick.highCardCaptured} stolen=${dbg.trick.stolenByOpponent} cat=${res.category} text=${(res.text ?? "").slice(0, 28)}`);
        }
      }
      // B: نجاح من خاسر بلا مبرر (لا ارتياح تحقق لفريقه).
      const relieved =
        (state.tricksWon[bidderTeam]! >= target && isBidder) ||
        (broken && !isBidder);
      if (!speakerWonTrick && !relieved && (res.category === "success" || res.category === "partner")) {
        unjustSuccessFromLoser++;
      }
      // C: أسف من فائز بلا مبرر (جولة محايدة تمامًا لفريقه — لا كسر/خسارة/أزمة).
      // المرارة عند كسر/خسارة الجولة مشروعة ومحفوظة (ليست عيبًا).
      const winnerStatus = getRoundTeamStatus(state, winnerTeam);
      const roundNeutral =
        !winnerStatus.isContractBroken &&
        !winnerStatus.isContractFulfilled &&
        !winnerStatus.isTeamLosingRound &&
        !winnerStatus.isTeamInCrisis;
      if (speakerWonTrick && res.category === "failure" && roundNeutral) {
        unjustWinnerFailure++;
      }
    }
  }

  // E: ردود الإيموجي (منفصلة لتفادي تداخل التبريد).
  const emojiStats: Record<string, { total: number; badLaugh: number; oppPartnerLine: number; top: Map<string, number> }> = {};
  for (const emoji of ["🎉", "😭", "😡", "👏"]) {
    emojiStats[emoji] = { total: 0, badLaugh: 0, oppPartnerLine: 0, top: new Map() };
    for (let k = 0; k < 60; k++) {
      resetChatDirector();
      const rng = mulberry32(SEED_BASE + 9000 + k);
      const state = baseState(1, rng);
      const sender: Seat = ([1, 2, 3] as Seat[])[k % 3];
      const res = evaluateEmojiMoment({ state, emoji, senderId: sender }, rng);
      if (!res.shouldSpeak || !res.text || res.speaker === null) continue;
      const st = emojiStats[emoji];
      st.total++;
      // ضحك على حزين/غاضب: نص يحمل هههه/😂 أو مزاج مرح.
      const laughText = /هههه|😂|🤣/.test(res.text);
      if ((emoji === "😭" || emoji === "😡") && laughText) st.badLaugh++;
      // جمهور: خصم المرسل يلتقط سطرًا مخصصًا للشريك.
      const personaId = String(state.players[res.speaker]?.personaId ?? "");
      const line = getPersonaLibrary(personaId).find((l) => l.text === res.text);
      const senderTeam = teamOf(sender);
      const speakerTeam = teamOf(res.speaker as Seat);
      if (speakerTeam !== senderTeam && line?.target === "partner") st.oppPartnerLine++;
      st.top.set(res.text, (st.top.get(res.text) ?? 0) + 1);
    }
  }

  console.log("=== AUDIT-REACTIONS (400 rounds, seeds 7000+) ===");
  console.log(`A postBreakBubbles=${postBreakBubbles} total=${totalBubbles} pct=${((postBreakBubbles / Math.max(1, totalBubbles)) * 100).toFixed(1)}% | unjust-plain=${unjustPostBreak} (target unjust≈0; raw<10% يتطلب إسكات أحداث مشروعة)`);
  console.log(`B unjustSuccessFromLoser=${unjustSuccessFromLoser} (target 0)`);
  console.log(`B2 defenderWinnerSuccessPostFulfill=${defenderWinnerSuccess} (target 0)`);
  console.log(`C unjustWinnerFailure=${unjustWinnerFailure} (target 0)`);
  const pB = brokenStateTricks ? (speakBrokenState / brokenStateTricks) * 100 : 0;
  const pF = fulfilledStateTricks ? (speakFulfilledState / fulfilledStateTricks) * 100 : 0;
  console.log(`D speak@broken-state=${pB.toFixed(1)}% (n=${brokenStateTricks}) speak@fulfilled-state=${pF.toFixed(1)}% (n=${fulfilledStateTricks}) gap=${Math.abs(pB - pF).toFixed(1)}pp (target <15pp)`);
  for (const [emoji, st] of Object.entries(emojiStats)) {
    const top = [...st.top.entries()].sort((a, b) => b[1] - a[1])[0];
    console.log(`E ${emoji}: responses=${st.total} badLaugh=${st.badLaugh} oppPartnerLine=${st.oppPartnerLine} top=${top ? `"${top[0].slice(0, 24)}"×${top[1]}` : "-"}`);
  }
}

main();
