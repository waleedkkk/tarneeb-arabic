/**
 * التذاكر المؤجلة: قرار جاف الآن، إعادة تحقق صارمة قبل الإظهار —
 * أي سياق أحدث يُلغي بصمت. تذكرة واحدة حية لكل نوع.
 */
import { teamOf } from "../engine";
import { getPersonaLibrary, getPersonalityProfile, speechThresholdFor } from "../persona-dialogue";
import type { DialogueCategory, DialogueIntent, DialogueLine } from "../chat-types";
import type { MatchState, Seat } from "../types";
import { CHAT_TUNING, effectiveChatTuning, memory, syncLifecycle, type DirectorRng } from "./state";
import { trickKeyOf, contractStanceOf, linePassesStance, praiseReplyAllowed } from "./context";
import { banterReasonScore, pickMoodFor } from "./speakers";
import { deriveReplyIntents, linePassesRoundFacts, REPLY_CATEGORY_MAP, selectDialogueLine } from "./lines";
import { commitSpokenLine } from "./moments";
import { evaluateEmojiMoment, type EmojiMomentInput } from "./social";

export interface EmojiTicket {
  id: number;
  /** ساعة القرار — أي فقاعة بعدها تُبطل التذكرة. */
  clock: number;
  trickKey: string | null;
  /** عدد اللطوش المحسومة لحظة الجدولة — يكشف إتمام لطشة جديدة أثناء الانتظار. */
  trickCount: number;
  phase: MatchState["phase"];
  round: number;
  speaker: number;
  text: string;
  emoji?: string;
  category: DialogueCategory;
  intent: DialogueIntent | null;
  importance: number;
}

/**
 * هل ما زلنا في نافذة اللعب ذاتها؟ (تذاكر المزاح فقط — تذاكر الإيموجي
 * لها قاعدتها المخففة في revalidateEmojiTicket.)
 * يسمح بالانتقال الطبيعي trickResult → playing (تقدم تلقائي بعد 1250ms قبل
 * أن تنتهي مهلة الرد 2200ms) ما دام عدد اللطوش ثابتًا ولم تُحسم لمّة جديدة،
 * ويرفض أي طور آخر (trump/bidding/roundResult) أو لمّة جديدة أو تغيير جولة.
 */
function isSamePlayWindow(
  ticket: { phase: MatchState["phase"]; round: number; trickKey: string | null; trickCount: number },
  state: MatchState,
): boolean {
  if (state.round !== ticket.round) return false;
  const currentTrickCount = state.matchLog?.tricks?.length ?? 0;
  if (currentTrickCount !== ticket.trickCount) return false;
  const samePhase = state.phase === ticket.phase;
  const naturalAdvance = ticket.phase === "trickResult" && state.phase === "playing";
  if (!samePhase && !naturalAdvance) return false;
  if (state.lastTrick !== null && trickKeyOf(state) !== ticket.trickKey) return false;
  if (samePhase && !naturalAdvance && trickKeyOf(state) !== ticket.trickKey) return false;
  return true;
}

/**
 * جدولة رد الإيموجي المؤجل (تأخير ~1200ms — انظر table.tsx):
 * يمر بالبوابة الكاملة الآن، ويعيد التحقق قبل الإظهار.
 * إيموجي جديد يُبطل تذكرة السابق (الأحدث فقط يبقى).
 */
export function scheduleEmojiReaction(
  input: EmojiMomentInput,
  rng: DirectorRng = Math.random,
): EmojiTicket | null {
  const decision = evaluateEmojiMoment(input, rng);
  if (!decision.shouldSpeak || decision.speaker === null || !decision.text) return null;
  memory.emojiTicketSeq += 1;
  memory.latestEmojiTicketId = memory.emojiTicketSeq;
  return {
    id: memory.emojiTicketSeq,
    clock: memory.clock,
    trickKey: trickKeyOf(input.state),
    trickCount: input.state.matchLog?.tricks?.length ?? 0,
    phase: input.state.phase,
    round: input.state.round,
    speaker: decision.speaker,
    text: decision.text,
    emoji: decision.emoji,
    category: decision.category ?? "social",
    intent: decision.intent,
    importance: decision.importance,
  };
}

/**
 * إعادة التحقق قبل الإظهار: إيموجي أحدث أو فقاعة لعبة تدخلت أثناء
 * الانتظار أو جولة جديدة أو خروج من طور اللعب = إلغاء صامت.
 * الرد اجتماعي (على رسالة اللاعب لا على لمّة بعينها) فتقدّم لمّة
 * أثناء الانتظار لا يُبطله: التقدّم التلقائي 1250ms كان أقصر من مهلة
 * الرد فألغى الردود كلها تقريباً في اللعب الحي (مباراة التحقق الثانية:
 * رسالة «كفو والله!» بلا أي رد). تذاكر المزاح تبقى صارمة (انظر
 * revalidateBanterTicket) لأن ردودها مرتبطة بسياق لمّة محددة.
 */
export function revalidateEmojiTicket(ticket: EmojiTicket, state: MatchState): boolean {
  if (ticket.id !== memory.latestEmojiTicketId) return false;
  if (memory.lastGlobalBubble >= ticket.clock) return false;
  if (state.round !== ticket.round) return false;
  if (state.phase !== "playing" && state.phase !== "trickResult") return false;
  return true;
}

/* =====================================================================
 * تذاكر المحادثة المتبادلة (banter): رد اختياري واحد-لواحد داخل الخيط.
 * الرد معفى من تبريد الساعة (عمق/TTL/عتبة/سجل تكفي)، لكن حدث HIGH/EPIC
 * أو فقاعة أحدث أو لمّة جديدة تلغيه — اللعب أولًا دائمًا.
 * ===================================================================== */

export interface BanterTicket {
  id: number;
  threadId: number;
  depth: number;
  clock: number;
  trickKey: string | null;
  trickCount: number;
  phase: MatchState["phase"];
  round: number;
  speaker: number;
  /** المخاطَب = متكلم الدور السابق. */
  target: number;
  category: DialogueCategory;
  intent: DialogueIntent;
  text: string;
  emoji?: string;
}

/**
 * جدولة رد المحادثة: تقييم جاف (بلا توثيق) — الإظهار والتوثيق عند
 * commitBanterReply بعد إعادة التحقق. null = صمت (مقبول ومطلوب أحيانًا).
 * المستجيب: المخاطَب المباشر (بوت) أولًا، وإلا بوت آخر بسبب وجيه (عتبة
 * 2.5) — والبشري لا يُجبر على الرد أبدًا بل قد يلتقط بوت آخر الخيط.
 */
export function scheduleBanterReply(
  input: { state: MatchState },
  rng: DirectorRng = Math.random,
): BanterTicket | null {
  syncLifecycle(input.state);
  const thread = memory.thread;
  if (!thread) return null;
  if (thread.round !== input.state.round) {
    memory.thread = null;
    return null;
  }
  if (thread.depth >= CHAT_TUNING.maxThreadDepth) {
    memory.thread = null;
    return null;
  }
  if (memory.clock - thread.startedClock > CHAT_TUNING.threadTtlClocks) {
    memory.thread = null;
    return null;
  }
  const tuning = effectiveChatTuning();
  // الندرة: العمق الأعلى أندر (75% ثم 60% في المتوازن، وتتكيف مع كثافة الحوار).
  const banterChance = Math.min(0.95, Math.max(0.15, (0.75 - 0.15 * (thread.depth - 1)) * tuning.banterChanceScale));
  if (rng() >= banterChance) {
    memory.thread = null;
    return null;
  }
  memory.clock += 1;
  // تجميع الأحداث: أي فقاعة غير فقاعة الافتتاحية منذ فتح الخيط تُميته —
  // حدث اللعب أهم من المزاح دائمًا.
  if (memory.lastGlobalBubble !== thread.openedBubbleClock) {
    memory.thread = null;
    return null;
  }

  const prevPlayer = input.state.players[thread.lastSpeaker];
  const prevProfile = getPersonalityProfile(String(prevPlayer?.personaId ?? ""));
  const seats = [0, 1, 2, 3].filter(
    (seat) => seat !== thread.lastSpeaker && !input.state.players[seat]?.isHuman,
  );
  // المخاطَب المباشر أولًا، ثم البقية حسب المقعد (الحسم بالنقاط والأحواض).
  seats.sort(
    (a, b) => (a === thread.targetSeat ? 0 : 1) - (b === thread.targetSeat ? 0 : 1) || a - b,
  );
  const order = REPLY_CATEGORY_MAP[thread.lastCategory] ?? ["humor"];
  const rankOf = (category: DialogueCategory): number => {
    const index = order.indexOf(category);
    return index === -1 ? 99 : index;
  };
  const isRecent = (text: string): boolean => memory.recentTexts.includes(text);
  for (const seat of seats) {
    const player = input.state.players[seat];
    if (!player?.personaId) continue;
    const profile = getPersonalityProfile(String(player.personaId));
    if (thread.importance < Math.max(15, speechThresholdFor(profile) + tuning.thresholdDelta)) continue;
    if (seat !== thread.targetSeat) {
      if (banterReasonScore(seat, profile, thread, input.state) < 2.5) continue;
    }
    const intents = deriveReplyIntents(thread.lastCategory, profile, {
      teasing: prevProfile.teasing,
      seriousness: prevProfile.seriousness,
      sameTeam: teamOf(seat as Seat) === teamOf(thread.lastSpeaker as Seat),
    });
    const lineWeight = (line: DialogueLine): number =>
      1 +
      (profile.preferredCategories.includes(line.category) ? 1.5 : 0) +
      (line.mood === pickMoodFor(profile, line.category, thread.importance) ? 1 : 0);
    for (const intent of intents) {
      // المديح يتبع الفائز: بلا مديح لحدث فاز به الفريق الآخر، وفي خيوط
      // العقد يُشترط عقد حي لفريق المستجيب نفسه.
      if (intent === "PRAISE" && !praiseReplyAllowed(input.state, seat, thread.lastCategory)) {
        continue;
      }
      const stance = contractStanceOf(input.state);
      const tricksPlayed = input.state.matchLog?.tricks?.length ?? 0;
      const highestBid = input.state.bidding.highestBid;
      const bidderSeat = input.state.bidding.highestBidder;
      const bidderTeam = bidderSeat !== null ? (teamOf(bidderSeat) as 0 | 1) : null;
      const contractFulfilled =
        highestBid !== null && bidderTeam !== null && (input.state.tricksWon[bidderTeam] ?? 0) >= highestBid;
      const contractLive = Boolean(stance && !stance.broken && !contractFulfilled);
      const roundFacts = {
        contractLive,
        tricksRemaining: Math.max(0, 13 - tricksPlayed),
      };
      const pool = getPersonaLibrary(String(player.personaId)).filter(
        (line) =>
          line.intent === intent &&
          !!line.replyTo &&
          line.replyTo.includes(thread.lastCategory) &&
          thread.importance >= line.minImportance &&
          thread.importance <= line.maxImportance &&
          !isRecent(line.text) &&
          linePassesStance(stance, seat, thread.lastSpeaker, line.stance) &&
          linePassesRoundFacts(line, roundFacts),
      );
      if (pool.length === 0) continue;
      pool.sort((a, b) => rankOf(a.category) - rankOf(b.category) || lineWeight(b) - lineWeight(a));
      const totalWeight = pool.reduce((sum, line) => sum + lineWeight(line), 0);
      let roll = rng() * totalWeight;
      let line = pool[pool.length - 1];
      for (const candidate of pool) {
        roll -= lineWeight(candidate);
        if (roll <= 0) {
          line = candidate;
          break;
        }
      }
      const mood = pickMoodFor(profile, line.category, thread.importance);
      memory.banterTicketSeq += 1;
      memory.latestBanterTicketId = memory.banterTicketSeq;
      return {
        id: memory.banterTicketSeq,
        threadId: thread.id,
        depth: thread.depth,
        clock: memory.clock,
        trickKey: trickKeyOf(input.state),
        trickCount: input.state.matchLog?.tricks?.length ?? 0,
        phase: input.state.phase,
        round: input.state.round,
        speaker: seat,
        target: thread.lastSpeaker,
        category: line.category,
        intent,
        text: line.text,
        emoji: line.emoji,
      };
    }
  }
  memory.thread = null;
  return null;
}

/** إعادة التحقق قبل إظهار الرد: خيط مغلق/قديم أو سياق أحدث = إلغاء صامت. */
export function revalidateBanterTicket(ticket: BanterTicket, state: MatchState): boolean {
  if (ticket.id !== memory.latestBanterTicketId) return false;
  const thread = memory.thread;
  if (!thread || thread.id !== ticket.threadId) return false;
  if (memory.lastGlobalBubble >= ticket.clock) return false;
  return isSamePlayWindow(ticket, state);
}

/** توثيق رد معروض + تقدم الخيط (عمق+1، تبادل الأدوار). */
export function commitBanterReply(ticket: BanterTicket): void {
  commitSpokenLine(ticket.speaker, ticket.category, ticket.text, ticket.round);
  const thread = memory.thread;
  if (thread && thread.id === ticket.threadId) {
    memory.thread = {
      ...thread,
      depth: thread.depth + 1,
      lastCategory: ticket.category,
      lastSpeaker: ticket.speaker,
      targetSeat: ticket.target,
      lastIntent: ticket.intent,
      openedBubbleClock: memory.lastGlobalBubble,
    };
  }
}
