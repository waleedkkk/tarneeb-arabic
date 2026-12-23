/**
 * اختيار المتكلم: المرشحون حسب الدور، والتنقيط بالشخصية والعلاقة والحداثة.
 */
import { teamOf } from "../engine";
import type {
  ChatContext,
  ConversationThread,
  DialogueCategory,
  DialogueLine,
  DialogueMood,
} from "../chat-types";
import type { MatchState, Seat } from "../types";
import { memory } from "./state";
import { contractPressureBonus } from "./context";

type SpeakerRole = "winner" | "partner" | "opponent" | "social" | "mistake";

export interface SpeakerCandidate {
  seat: number;
  role: SpeakerRole;
}

const ROLE_TARGETS: Record<SpeakerRole, DialogueLine["target"][]> = {
  winner: ["table", "self", "opponent"],
  partner: ["partner", "table"],
  opponent: ["opponent", "table"],
  social: ["table", "partner"],
  mistake: ["self", "table"],
};

/**
 * ملاءمة سمات الشخصية للفئة: الساخر يفوز بلحظات المشاكسة، المرح بلحظات
 * الضحك، العاطفي بلحظات الخطأ/الفشل. صفر للفئات المحايدة.
 */
export function traitRelevanceFor(
  profile: { humor: number; teasing: number; emotionality: number },
  category: DialogueCategory,
): number {
  if (category === "teasing" || category === "opponent") return profile.teasing * 0.4;
  if (category === "humor" || category === "social" || category === "surprise") {
    return profile.humor * 0.3;
  }
  if (category === "mistake" || category === "failure") return profile.emotionality * 0.3;
  return 0;
}

/**
 * عقوبة المتكلم الأخير: من تكلم للتو يُخصم بقوة حتى لو ثرثار —
 * تمنع الهيمنة دون تناوب آلي (round-robin ممنوع).
 */
export function recencyPenaltyFor(speakerRest: number): number {
  if (speakerRest >= 6) return 0;
  return (6 - speakerRest) * 1.5;
}

/** مرشحو الكلام للحظة (مقاعد AI فقط — البشري لا يتكلم تلقائيًا أبدًا). */
export function candidateSpeakers(ctx: ChatContext, state: MatchState): SpeakerCandidate[] {
  const candidates: SpeakerCandidate[] = [];
  const isAi = (seat: number) => !state.players[seat]?.isHuman;
  if (isAi(ctx.trick.winnerSeat)) {
    candidates.push({ seat: ctx.trick.winnerSeat, role: "winner" });
  } else {
    const partnerSeat = ((ctx.trick.winnerSeat + 2) % 4) as Seat;
    if (isAi(partnerSeat)) candidates.push({ seat: partnerSeat, role: "partner" });
  }
  // خطأ وقائعي ملموس لـ AI خاسر باللطشة — يُضاف بدور mistake قبل دور opponent العام.
  const mistakeSeat = ctx.trick.mistakeSeat;
  if (
    mistakeSeat !== null &&
    mistakeSeat !== undefined &&
    isAi(mistakeSeat) &&
    !candidates.some((c) => c.seat === mistakeSeat)
  ) {
    candidates.push({ seat: mistakeSeat, role: "mistake" });
  }
  if (ctx.trick.wasTrumpCut) {
    const winnerTeam = teamOf(ctx.trick.winnerSeat);
    for (const seat of [0, 1, 2, 3]) {
      if (teamOf(seat as Seat) !== winnerTeam && isAi(seat) && !candidates.some((c) => c.seat === seat)) {
        candidates.push({ seat, role: "opponent" });
      }
    }
  }
  // لعبة بشرية قوية مرصودة (ورقة عالية) تستحق وخزة خصم — بفرصة مخفضة.
  if (ctx.trick.winnerIsHuman && ctx.trick.highCardCaptured) {
    const winnerTeam = teamOf(ctx.trick.winnerSeat);
    for (const seat of [0, 1, 2, 3]) {
      if (teamOf(seat as Seat) !== winnerTeam && isAi(seat) && !candidates.some((c) => c.seat === seat)) {
        candidates.push({ seat, role: "opponent" });
      }
    }
  }
  return candidates.slice(0, 3);
}

/**
 * مكافأة الحدث الاجتماعي للمرشح — لمن صنع اللعبة أو استفاد أو خسر:
 * التباهي للفائز القوي، الثناء للشريك، الانقضاض للمشاكس، والتوتر لفريق العقد.
 */
export function eventBonusFor(
  seat: number,
  role: SpeakerRole,
  ctx: ChatContext,
  profile: { teasing: number },
): number {
  const strongPlay = ctx.trick.highCardCaptured || ctx.trick.wasUnexpectedCut;
  let bonus = 0;
  if (strongPlay && seat === ctx.trick.winnerSeat) bonus += 1.5;
  if (strongPlay && role === "partner") bonus += 1;
  if (strongPlay && role === "opponent" && profile.teasing >= 5) bonus += 1;
  if (role === "mistake") bonus += 1.2;
  if (contractPressureBonus(ctx.contract) > 0 && ctx.contract) {
    if (teamOf(seat as Seat) === ctx.contract.bidderTeam) bonus += 1;
  }
  return bonus;
}

/** الفئة الأساسية للحظة حسب الدور — يضبطها المزاج والشخصية لاحقًا. */
export function primaryCategoryFor(ctx: ChatContext, role: SpeakerRole, speakerSeat: number): DialogueCategory {
  // العقد المكسور: الحسرة لفريق الطالب (سطور failure الهادئة)، وفي لحظة الكسر
  // الانتقالية بالذات ينطق المدافع سطور الكسر (defender-broken)، ثم success بعدها.
  if (ctx.roundEvent === "contract-broken" && ctx.contract) {
    if (teamOf(speakerSeat as Seat) === ctx.contract.bidderTeam) return "failure";
    return ctx.trick.justBroken === true ? "contract" : "success";
  }
  if (role === "mistake") return "mistake";
  if (ctx.trick.wasUnexpectedCut) {
    // الدهشة لمن فوجئ بفعل الخصم فقط — الفائز بقطعه المفاجئ يحتفل لا يندهش
    // (يا ساتر بعد فوزه الخاص غير منطقية). لكن إن حُسمت الجولة ضد المتكلم
    // (تحقق الخصم/كسر طلبه) فالمرارة أولى باللطشة — لا احتفال بعد الحسم.
    const speakerTeam = teamOf(speakerSeat as Seat);
    const decidedAgainst =
      (ctx.contract?.fulfilled === true && speakerTeam !== ctx.contract.bidderTeam) ||
      (ctx.contract?.broken === true && speakerTeam === ctx.contract.bidderTeam);
    if (decidedAgainst) return "failure";
    return speakerTeam === teamOf(ctx.trick.winnerSeat) ? "success" : "surprise";
  }
  // اللمّة المسروقة من عقد الطالب: لحظة المشاكس — الساخر يتفوق هنا.
  if (ctx.trick.stolenByOpponent) return role === "opponent" ? "teasing" : "trump";
  if (ctx.trick.wasTrumpCut) return role === "opponent" ? "opponent" : "trump";
  if (ctx.trick.highCardCaptured) {
    // مديح اللطشة المميزة للفائز فقط — الخاسر يأسف لطشة الخصم (لطشة حلوة
    // بعد فوز الخصم غير منطقية)، إلا ارتياح العقد المحقق فيُحتفل بالجولة.
    const speakerTeam = teamOf(speakerSeat as Seat);
    if (speakerTeam === teamOf(ctx.trick.winnerSeat)) return "trick";
    const relieved =
      ctx.roundEvent === "contract-fulfilled" && ctx.contract?.bidderTeam === speakerTeam;
    return relieved ? "success" : "failure";
  }
  if (ctx.roundEvent === "losing") return "failure";
  if (ctx.roundEvent === "crisis") return "contract";
  if (ctx.roundEvent === "contract-fulfilled") {
    // تحقق العقد يفرح صاحبه فقط — المدافع الفائز بلمّة بعد تحقق الخصم
    // يأسف (لا success أبدًا) أو يصمت. (الخاسر المرتاح يُعالج ببديله.)
    if (ctx.contract && teamOf(speakerSeat as Seat) === ctx.contract.bidderTeam) {
      return "success";
    }
    return "failure";
  }
  if (role === "partner") return "partner";
  if (role === "opponent") return "opponent";
  return "success";
}

/**
 * توجيه المخاطَب من target السطر نفسه (لا الشريك دائمًا):
 * - partner → الشريك. opponent → الأكثر صلة: الفائز الخصم (مخاطبة الفاعل:
 *   تحدّي السارق لا بريء)، وإلا البشري الخصم (إشراك اللاعب)، وإلا أول بوت خصم.
 * - table/self/none → null (كلام طاولة بلا استهداف — لا "←" مضلل في السجل).
 */
export function resolveTargetSeat(
  lineTarget: DialogueLine["target"],
  speakerSeat: number,
  state: MatchState,
  winnerSeat?: number,
): Seat | null {
  if (lineTarget === "partner") return ((speakerSeat + 2) % 4) as Seat;
  if (lineTarget === "opponent") {
    const seats = [0, 1, 2, 3];
    const isOpp = (seat: number) => teamOf(seat as Seat) !== teamOf(speakerSeat as Seat);
    // الفائز الخصم أولًا (مخاطبة الفاعل)، ثم البشري الخصم، ثم أول بوت خصم.
    if (winnerSeat !== undefined && isOpp(winnerSeat)) return winnerSeat as Seat;
    const humanOpp = seats.find((seat) => isOpp(seat) && state.players[seat]?.isHuman);
    if (humanOpp !== undefined) return humanOpp as Seat;
    const aiOpp = seats.find((seat) => isOpp(seat) && !state.players[seat]?.isHuman);
    return ((aiOpp ?? speakerSeat + 1) % 4) as Seat;
  }
  return null;
}

/** المزاج الأنسب للفئة حسب بصمة الشخصية — الجاد يبقى جادًا. */export function pickMoodFor(
  profile: { seriousness: number; excitement: number; emotionality: number; sarcasm: number; teasing: number },
  category: DialogueCategory,
  importance: number,
): DialogueMood {
  switch (category) {
    case "teasing":
      if (profile.teasing >= 5) return "teasing";
      return profile.sarcasm >= 5 ? "sarcastic" : "playful";
    case "surprise":
      return "surprised";
    case "mistake":
      if (profile.seriousness >= 7) return "serious";
      return profile.emotionality >= 6 ? "frustrated" : "calm";
    case "failure":
      return profile.seriousness >= 7 ? "serious" : "frustrated";
    case "success":
      if (profile.seriousness >= 8) return "calm";
      return importance >= 75 ? "excited" : "happy";
    case "partner":
      return profile.seriousness >= 8 ? "calm" : "happy";
    case "contract":
      if (importance >= 70) return profile.excitement >= 7 ? "excited" : "serious";
      return profile.seriousness >= 6 ? "serious" : "confident";
    case "trump":
      if (profile.excitement >= 7) return "excited";
      return profile.seriousness >= 6 ? "calm" : "confident";
    case "humor":
      return profile.seriousness >= 8 ? "calm" : "playful";
    case "social":
      // الرد الاجتماعي قصير وخفيف — الجاد يبقى مقتضبًا.
      return profile.seriousness >= 8 ? "calm" : "playful";
    case "opponent":
      if (profile.teasing >= 5) return "teasing";
      return profile.sarcasm >= 5 ? "sarcastic" : "calm";
    default:
      return "calm";
  }
}

/**
 * درجة سبب الرد لمرشح غير مخاطَب مباشرة: مشاركة الفريق للحظة، انقضاض
 * الخصم المشاكس، ملاءمة الطبع، ثرثرة عامة — مطروحًا منها حداثة الكلام.
 * العتبة 2.5: مشاركة فريق (2) + طبع/ثرثرة (~0.5+) تعبر، والفضولي يصمت.
 */
export function banterReasonScore(
  seat: number,
  profile: { chatFrequency: number; teasing: number; humor: number; emotionality: number },
  thread: ConversationThread,
  state: MatchState,
): number {
  if (seat === thread.targetSeat) return 99;
  const lastSpeaker = thread.lastSpeaker;
  let score = profile.chatFrequency * 0.2;
  if (
    teamOf(seat as Seat) === teamOf(lastSpeaker as Seat) &&
    ["success", "partner", "contract", "social"].includes(thread.lastCategory)
  ) {
    score += 2;
  }
  if (
    teamOf(seat as Seat) !== teamOf(lastSpeaker as Seat) &&
    ["teasing", "opponent", "success"].includes(thread.lastCategory) &&
    profile.teasing >= 5
  ) {
    score += 1.5;
  }
  score += traitRelevanceFor(profile, thread.lastCategory);
  const rest = memory.clock - (memory.lastSpeakerEvent[seat] ?? -1000);
  score -= recencyPenaltyFor(rest) * 0.3;
  return Math.round(score * 100) / 100;
}
