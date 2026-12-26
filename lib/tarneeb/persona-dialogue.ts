import type { AiPersonaId, MatchState } from "./types";
import { teamOf } from "./engine";
import { getCustomPersona, resolveCustomPartnerGender } from "./personas";
import type {
  DialogueCategory,
  DialogueLine,
  DialogueMood,
  DialogueTarget,
  PersonalityProfile,
} from "./chat-types";

export interface PersonaReaction {
  playerId: number;
  text: string;
  emoji?: string;
  /** مُعرّف متزايد يضمن تجديد مؤقت الإخفاء عند تكرار نفس النص السريع. */
  nonce?: number;
}

export interface RoundTeamStatus {
  isContractBroken: boolean;
  isContractFulfilled: boolean;
  isTeamLosingRound: boolean;
  isTeamInCrisis: boolean;
}

export function getRoundTeamStatus(state: MatchState, team: 0 | 1): RoundTeamStatus {
  const highestBid = state.bidding.highestBid ?? 7;
  const bidderSeat = state.bidding.highestBidder;
  const bidderTeam = bidderSeat !== null ? teamOf(bidderSeat) : null;
  const defendingTeam = bidderTeam !== null ? (bidderTeam === 0 ? 1 : 0) : null;

  const teamTricks = state.tricksWon[team] ?? 0;
  const oppTeam = team === 0 ? 1 : 0;
  const oppTricks = state.tricksWon[oppTeam] ?? 0;
  const tricksRemaining = 13 - (teamTricks + oppTricks);

  let isContractBroken = false;
  let isContractFulfilled = false;
  let isTeamLosingRound = false;
  let isTeamInCrisis = false;

  if (bidderTeam !== null) {
    const neededToBreak = 14 - highestBid;
    isContractBroken = (state.tricksWon[defendingTeam!] ?? 0) >= neededToBreak;
    isContractFulfilled = (state.tricksWon[bidderTeam] ?? 0) >= highestBid;

    if (team === bidderTeam) {
      // فريق الطلب: إذا انكسر العقد أو حسابياً لا يمكن إكماله، فالجولة خاسرة
      if (isContractBroken || (teamTricks + tricksRemaining < highestBid)) {
        isTeamLosingRound = true;
      } else if (teamTricks + tricksRemaining === highestBid && tricksRemaining > 1) {
        isTeamInCrisis = true;
      }
    } else {
      // الفريق المدافع: إذا حقق الخصم طلبه فالجولة خاسرة للمدافعين
      if (isContractFulfilled) {
        isTeamLosingRound = true;
      }
    }
  }

  return {
    isContractBroken,
    isContractFulfilled,
    isTeamLosingRound,
    isTeamInCrisis,
  };
}

/* Phase G: أُزيل النظام العشوائي القديم (PERSONA_LINES/getTrickComment/
 * getBiddingComment) نهائيًا من التشغيل — المخرج يختار حصرًا من المكتبة
 * السياقية الجديدة أدناه، والصمت أفضل من سطر قديم غير مناسب. */

/* =====================================================================
 * المكتبة السياقية الجديدة — المصدر الوحيد للمخرج (Phase E/G).
 * كل سطر: فئة + مزاج + نطاق أهمية + هدف (+ نية/رد للخطوط الحوارية).
 * ===================================================================== */

/** الخطوط الجديدة: مرصودة للأصناف الغائبة، بصوت كل شخصية، بلا تكرار بينها. */
const CONTEXTUAL_DIALOGUE_LINES: Record<string, DialogueLine[]> = {
  walid: [
    { text: "هههه، ما توقعتها منك 😂", category: "humor", mood: "playful", minImportance: 20, maxImportance: 50, emoji: "😂", target: "table" },
    { text: "على مهلك يا بطل 😂", category: "teasing", mood: "playful", minImportance: 25, maxImportance: 55, emoji: "😂", target: "opponent" },
    { text: "هيك بعرفك.", category: "partner", mood: "happy", minImportance: 30, maxImportance: 60, target: "partner", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "تمام عليك.", category: "partner", mood: "calm", minImportance: 15, maxImportance: 45, target: "partner" },
    { text: "حلوة هاللطشة 👏", category: "trick", mood: "happy", minImportance: 20, maxImportance: 55, emoji: "👏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "قطعناها صح 🔥", category: "trump", mood: "happy", minImportance: 30, maxImportance: 65, emoji: "🔥", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "طلبك بمكانه 👏", category: "contract", mood: "happy", minImportance: 30, maxImportance: 65, emoji: "👏", target: "partner", stance: "bidder-target-live" },
    { text: "طار طلبهم!", category: "contract", mood: "happy", minImportance: 65, maxImportance: 95, target: "opponent", stance: "defender-broken" },
    { text: "ما انتبهتلها.", category: "mistake", mood: "calm", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "أوووه 😳", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 70, emoji: "😳", target: "table" },
    { text: "يا سلام 😄", category: "success", mood: "happy", minImportance: 50, maxImportance: 80, emoji: "😄", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "ما توفقنا.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "هاي إلنا 😏", category: "opponent", mood: "teasing", minImportance: 40, maxImportance: 70, emoji: "😏", target: "opponent", requires: { winnerTeam: true } },
    { text: "هههه، ضحكتني 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "معك يا {name} 👏", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "👏", target: "partner" },
    { text: "معك يا وحش 👏", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "👏", target: "partner" },
    { text: "ولا يهمك، الجاي أحلى.", category: "social", mood: "calm", minImportance: 10, maxImportance: 45, target: "partner" },
    { text: "يسعد قلبك عهاللطشة 👏", category: "partner", mood: "happy", minImportance: 30, maxImportance: 70, emoji: "👏", target: "partner", requires: { winnerTeam: true } },
    { text: "إحنا إيد وحدة اليوم.", category: "partner", mood: "calm", minImportance: 25, maxImportance: 65, target: "partner" },
    { text: "{name}، هيك بعرفك 👏", category: "partner", mood: "happy", minImportance: 30, maxImportance: 60, emoji: "👏", target: "partner", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "خلص، إلك هاي 😅", category: "teasing", mood: "playful", minImportance: 15, maxImportance: 60, emoji: "😅", target: "opponent", intent: "DEFEND", replyTo: ["teasing", "opponent"] },
    { text: "لعيب والله 👏", category: "partner", mood: "happy", minImportance: 30, maxImportance: 70, emoji: "👏", target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
    { text: "ولا يهمك، بنعوضها.", category: "partner", mood: "calm", minImportance: 15, maxImportance: 60, target: "partner", intent: "ENCOURAGE", replyTo: ["failure", "mistake"] },
    { text: "شفت كيف؟ قلتلك.", category: "humor", mood: "playful", minImportance: 40, maxImportance: 70, target: "table", isCallback: true },
    { text: "لطشة حلوة.", category: "trick", mood: "happy", minImportance: 20, maxImportance: 55, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "شغل مرتب 👏", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "👏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "شغل مرتب يا {name} 👏", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "👏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "راحت مني هالمرة، آسف.", category: "mistake", mood: "calm", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "كان لازم أستنى شوي.", category: "mistake", mood: "calm", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "قص في محله تمامًا 🔥", category: "trump", mood: "happy", minImportance: 30, maxImportance: 70, emoji: "🔥", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "طرنيبنا حاضر وقت الجد.", category: "trump", mood: "confident", minImportance: 30, maxImportance: 70, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "ورقة نضيفة ومرتبة 👏", category: "trick", mood: "happy", minImportance: 20, maxImportance: 60, emoji: "👏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "برافو، أخذناها بهدوء.", category: "trick", mood: "calm", minImportance: 20, maxImportance: 60, target: "table", requires: { winnerTeam: true } },
    { text: "طلبك قدها بإذن الله.", category: "contract", mood: "confident", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-target-live" },
    { text: "كسرنا العقد بشطارة 👏", category: "contract", mood: "happy", minImportance: 65, maxImportance: 95, emoji: "👏", target: "opponent", stance: "defender-broken" },
    { text: "شو هالمفاجأة الحلوة! 😄", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😄", target: "table" },
    { text: "دير بالك، لسه ما خلصنا 😏", category: "opponent", mood: "teasing", minImportance: 35, maxImportance: 70, emoji: "😏", target: "opponent", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "ضحكتني والله، يسعد جوك 😂", category: "humor", mood: "playful", minImportance: 20, maxImportance: 55, emoji: "😂", target: "table" },
    { text: "بنعوضها باللطشات الجاية.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 60, target: "self", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "على راسي يا {name} 👏", category: "social", mood: "happy", minImportance: 10, maxImportance: 45, emoji: "👏", target: "partner" },
    { text: "لسه متذكر الجولة الماضية 😏", category: "teasing", mood: "playful", minImportance: 30, maxImportance: 72, emoji: "😏", target: "opponent", isCallback: true },
    { text: "ما زبطت معي هالمرة.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, target: "self", requires: { loserTeam: true } },
    { text: "ضاعت مني هاللطشة.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, target: "self", requires: { loserTeam: true } },
    { text: "الجاي أحسن بإذن الله.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 60, target: "self", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "غلطت بالحسبة هالمرة.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 55, target: "self", requires: { loserTeam: true } },
    { text: "ما توفقت بهالورقة.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 55, target: "self", requires: { loserTeam: true } },
    { text: "يا سلام عهاللعب 👏", category: "success", mood: "happy", minImportance: 50, maxImportance: 80, emoji: "👏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "إحنا قدها وقدود 👏", category: "success", mood: "confident", minImportance: 50, maxImportance: 85, emoji: "👏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "لطشة بتجنن 😄", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "😄", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "هيك اللعب ولا بلاش 😂", category: "success", mood: "playful", minImportance: 50, maxImportance: 85, emoji: "😂", target: "table", requires: { winnerTeam: true } },
    { text: "شغل نظيف يا شباب 👏", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "👏", target: "table", requires: { winnerTeam: true } },
    { text: "شو هاد اللي صار؟! 😳", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "ما توقعتها بالمرة 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "والله فاجأتني 😄", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😄", target: "table" },
    { text: "من وين إجت هاي؟ 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, emoji: "😳", target: "table" },
    { text: "يا رجل، شو صار؟! 😳", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "الجولة إلنا يا شباب 👏", category: "round", mood: "happy", minImportance: 45, maxImportance: 85, emoji: "👏", target: "table", requires: { winnerTeam: true } },
    { text: "حسمناها بذكاء 😄", category: "round", mood: "happy", minImportance: 50, maxImportance: 85, emoji: "😄", target: "table", requires: { winnerTeam: true } },
    { text: "راحت الجولة، بنعوضها.", category: "round", mood: "calm", minImportance: 45, maxImportance: 80, target: "self", requires: { loserTeam: true } },
    { text: "المباراة إلنا! 👏", category: "match", mood: "happy", minImportance: 55, maxImportance: 95, emoji: "👏", target: "table", requires: { winnerTeam: true } },
    { text: "فزنا يا جماعة! 😄", category: "match", mood: "happy", minImportance: 60, maxImportance: 95, emoji: "😄", target: "table", requires: { winnerTeam: true } },
    { text: "خسرنا المباراة، الجاي إلنا.", category: "match", mood: "calm", minImportance: 55, maxImportance: 95, target: "self", requires: { loserTeam: true } },
  ],
  jihad: [
    { text: "يا رجل!", category: "humor", mood: "excited", minImportance: 20, maxImportance: 50, target: "table" },
    { text: "مفكرها سهلة؟", category: "teasing", mood: "teasing", minImportance: 40, maxImportance: 70, target: "opponent" },
    { text: "شايف حالك اليوم؟ 😂", category: "teasing", mood: "playful", minImportance: 45, maxImportance: 75, emoji: "😂", target: "opponent" },
    { text: "شايف حالك اليوم يا {name}؟ 😂", category: "teasing", mood: "playful", minImportance: 45, maxImportance: 75, emoji: "😂", target: "opponent" },
    { text: "أنقذتنا.", category: "partner", mood: "happy", minImportance: 40, maxImportance: 70, target: "partner", requires: { winnerTeam: true } },
    { text: "أنا شو عملت؟ 😂", category: "mistake", mood: "surprised", minImportance: 20, maxImportance: 55, emoji: "😂", target: "self" },
    { text: "يا ساتر!", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 70, target: "table" },
    { text: "هيك اللعب!", category: "success", mood: "excited", minImportance: 55, maxImportance: 85, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "يا خسارة.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "لطشة نظيفة!", category: "trick", mood: "confident", minImportance: 20, maxImportance: 55, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "الكبة إلنا!", category: "trump", mood: "excited", minImportance: 30, maxImportance: 65, target: "table", requires: { winnerTeam: true, trumpSuit: "hearts" } },
    { text: "قص بالوقت الصح!", category: "trump", mood: "excited", minImportance: 30, maxImportance: 65, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "طلب رجال! 💪", category: "contract", mood: "excited", minImportance: 30, maxImportance: 65, emoji: "💪", target: "partner", stance: "bidder-live" },
    { text: "كسرناه غصب! 💪", category: "contract", mood: "excited", minImportance: 65, maxImportance: 95, emoji: "💪", target: "opponent", stance: "defender-broken" },
    { text: "شكلك ما حسبتها.", category: "opponent", mood: "sarcastic", minImportance: 40, maxImportance: 70, target: "opponent" },
    { text: "إنت اللي محظوظ، مش أنا 😂", category: "teasing", mood: "teasing", minImportance: 20, maxImportance: 75, emoji: "😂", target: "opponent", intent: "TEASE_BACK", replyTo: ["teasing", "opponent"] },
    { text: "استنى الدور الجاي 😏", category: "teasing", mood: "confident", minImportance: 30, maxImportance: 75, emoji: "😏", target: "opponent", intent: "CHALLENGE", replyTo: ["teasing", "opponent", "surprise"] },
    { text: "لعيب! كمل هيك.", category: "partner", mood: "excited", minImportance: 20, maxImportance: 70, target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
    { text: "شفت؟ قلتلك 😂", category: "humor", mood: "playful", minImportance: 40, maxImportance: 70, emoji: "😂", target: "table", isCallback: true },
    { text: "نظيفة!", category: "trick", mood: "confident", minImportance: 20, maxImportance: 55, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "كمل هيك يا وحش!", category: "partner", mood: "excited", minImportance: 30, maxImportance: 65, target: "partner" },
    { text: "مين قدنا؟!", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "هههه، وصلت 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "هههه يا رجل 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "خلص خلص، ركز 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "partner" },
    { text: "بسيطة، الجاي أحسن.", category: "social", mood: "calm", minImportance: 10, maxImportance: 45, target: "table" },
    { text: "انضحك عليّ بهالورقة!", category: "mistake", mood: "frustrated", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "تسرعت فيها، بسيطة.", category: "mistake", mood: "calm", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "ضربة معلم بالطرنيب! 🔥", category: "trump", mood: "excited", minImportance: 30, maxImportance: 70, emoji: "🔥", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "قصيناها من نص الطاولة!", category: "trump", mood: "confident", minImportance: 30, maxImportance: 70, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "أخذتها عنوة! 💪", category: "trick", mood: "excited", minImportance: 25, maxImportance: 65, emoji: "💪", target: "table", requires: { winnerTeam: true } },
    { text: "شغل ثقيل يا شريك!", category: "partner", mood: "excited", minImportance: 30, maxImportance: 70, target: "partner", requires: { winnerTeam: true } },
    { text: "إنت سندي بالطاولة 💪", category: "partner", mood: "happy", minImportance: 25, maxImportance: 65, emoji: "💪", target: "partner" },
    { text: "طلبنا ماشي عالسكّة!", category: "contract", mood: "confident", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-live" },
    { text: "طلبنا قوي، شدّ حيلك! 💪", category: "contract", mood: "confident", minImportance: 30, maxImportance: 65, emoji: "💪", target: "partner", stance: "bidder-live" },
    { text: "عقدنا مضمون، كمّل عليه!", category: "contract", mood: "confident", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-live" },
    { text: "فرطنا طلبهم فرط! 🔥", category: "contract", mood: "excited", minImportance: 65, maxImportance: 95, emoji: "🔥", target: "opponent", stance: "defender-broken" },
    { text: "لا تلعب بالنار قدامي 😏", category: "teasing", mood: "teasing", minImportance: 35, maxImportance: 70, emoji: "😏", target: "opponent" },
    { text: "شو هالطلعة الفجائية؟!", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, target: "table" },
    { text: "خسارة هاللطشة، بس راجعين.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 60, target: "self", requires: { loserTeam: true } },
    { text: "هيبة الطاولة إلنا اليوم!", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "ورقنا بحكي لحاله 😏", category: "opponent", mood: "confident", minImportance: 35, maxImportance: 70, emoji: "😏", target: "opponent", requires: { winnerTeam: true } },
    { text: "يسعدلي هالضحكة 😂", category: "humor", mood: "playful", minImportance: 15, maxImportance: 55, emoji: "😂", target: "table" },
    { text: "ردّينا الدين من الجولة اللي فاتت! 🔥", category: "teasing", mood: "excited", minImportance: 35, maxImportance: 74, emoji: "🔥", target: "opponent", isCallback: true },
    { text: "يا خسارة يا رجل.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "ضاعت من إيدي!", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 55, target: "self", requires: { loserTeam: true } },
    { text: "غلطتي، بتحملها.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 55, target: "self", requires: { loserTeam: true } },
    { text: "ما مشيت معي.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, target: "self", requires: { loserTeam: true } },
    { text: "بنرجع أقوى بالجاية.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 60, target: "self", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "هيك اللعب يا رجال! 💪", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "💪", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "مين قدنا اليوم؟! 💪", category: "success", mood: "excited", minImportance: 55, maxImportance: 85, emoji: "💪", target: "table", requires: { winnerTeam: true } },
    { text: "لطشة نار! 🔥", category: "success", mood: "excited", minImportance: 45, maxImportance: 80, emoji: "🔥", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "إحنا الأقوى! 💪", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "💪", target: "table", requires: { winnerTeam: true } },
    { text: "يا سلام عهاللطشة! 😂", category: "success", mood: "excited", minImportance: 45, maxImportance: 80, emoji: "😂", target: "table", requires: { winnerTeam: true } },
    { text: "شو هاد يا رجل؟! 😳", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "ما صدقت عيني! 😂", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😂", target: "table" },
    { text: "يا ساتر، شو هاي؟! 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "من وين طلعت؟! 😂", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, emoji: "😂", target: "table" },
    { text: "أوف، ما توقعتها! 😂", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😂", target: "table" },
    { text: "الجولة إلنا يا رجال! 💪", category: "round", mood: "excited", minImportance: 45, maxImportance: 85, emoji: "💪", target: "table", requires: { winnerTeam: true } },
    { text: "حسمنا الجولة! 🔥", category: "round", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "راحت الجولة من إيدينا.", category: "round", mood: "frustrated", minImportance: 45, maxImportance: 80, target: "self", requires: { loserTeam: true } },
    { text: "فزنا بالمباراة! 💪", category: "match", mood: "excited", minImportance: 55, maxImportance: 95, emoji: "💪", target: "table", requires: { winnerTeam: true } },
    { text: "إحنا الأبطال! 🔥", category: "match", mood: "excited", minImportance: 60, maxImportance: 95, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "خسرنا، بس بنرجع أقوى.", category: "match", mood: "frustrated", minImportance: 55, maxImportance: 95, target: "self", requires: { loserTeam: true } },
  ],
  layaan: [
    { text: "هه، حلوة.", category: "humor", mood: "calm", minImportance: 15, maxImportance: 40, target: "table" },
    { text: "لا تتحمس كتير.", category: "teasing", mood: "calm", minImportance: 30, maxImportance: 55, target: "opponent" },
    { text: "كنت بستناها منك.", category: "partner", mood: "calm", minImportance: 35, maxImportance: 65, target: "partner", requires: { winnerTeam: true } },
    { text: "ما كان لازم.", category: "mistake", mood: "serious", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "معقول؟", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 60, target: "table" },
    { text: "حلوة!", category: "success", mood: "calm", minImportance: 45, maxImportance: 75, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "مش لصالحنا.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "تمام.", category: "trick", mood: "calm", minImportance: 15, maxImportance: 50, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "قص محسوب.", category: "trump", mood: "calm", minImportance: 30, maxImportance: 65, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "طلب مدروس.", category: "contract", mood: "calm", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-live" },
    { text: "انتهى عقدهم.", category: "contract", mood: "calm", minImportance: 65, maxImportance: 95, target: "opponent", stance: "defender-broken" },
    { text: "واضح إنك كنت مخبيها.", category: "opponent", mood: "calm", minImportance: 40, maxImportance: 65, target: "opponent" },
    { text: "هه، ماشي.", category: "humor", mood: "calm", minImportance: 10, maxImportance: 60, target: "table", intent: "AGREE", replyTo: ["humor", "surprise", "social"] },
    { text: "صح.", category: "partner", mood: "calm", minImportance: 10, maxImportance: 70, target: "partner", intent: "AGREE", replyTo: ["success", "partner", "contract"] },
    { text: "ماشي الحال.", category: "trick", mood: "calm", minImportance: 15, maxImportance: 50, target: "table" },
    { text: "منيح منك.", category: "partner", mood: "calm", minImportance: 25, maxImportance: 60, target: "partner" },
    { text: "نتيجة مستحقة.", category: "success", mood: "calm", minImportance: 45, maxImportance: 75, target: "table", requires: { winnerTeam: true } },
    { text: "مضحكة.", category: "humor", mood: "calm", minImportance: 15, maxImportance: 45, target: "table" },
    { text: "همم.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "هه.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "ماشي.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "partner" },
    { text: "حسابي خانني هالمرة.", category: "mistake", mood: "serious", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "استعجلت بهالورقة.", category: "mistake", mood: "serious", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "القص بوقته.", category: "trump", mood: "calm", minImportance: 30, maxImportance: 70, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "الحكم حسمها.", category: "trump", mood: "calm", minImportance: 30, maxImportance: 70, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "لعب متزن.", category: "trick", mood: "calm", minImportance: 20, maxImportance: 60, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "اختيار موفق.", category: "partner", mood: "calm", minImportance: 25, maxImportance: 65, target: "partner", requires: { winnerTeam: true } },
    { text: "كمّل بنفس الهدوء.", category: "partner", mood: "calm", minImportance: 25, maxImportance: 65, target: "partner" },
    { text: "طلبك متوازن.", category: "contract", mood: "calm", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-target-live" },
    { text: "سقط طلبهم.", category: "contract", mood: "serious", minImportance: 65, maxImportance: 95, target: "opponent", stance: "defender-broken" },
    { text: "ما حسبت هالورقة.", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, target: "table" },
    { text: "بنرتّب أوراقنا.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 60, target: "self" },
    { text: "بهدوء بنحسمها.", category: "success", mood: "calm", minImportance: 45, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "ما تغامر زيادة.", category: "teasing", mood: "calm", minImportance: 30, maxImportance: 65, target: "opponent" },
    { text: "قريت حركتك.", category: "opponent", mood: "calm", minImportance: 35, maxImportance: 70, target: "opponent" },
    { text: "بسيطة، ركّز.", category: "social", mood: "calm", minImportance: 10, maxImportance: 45, target: "partner" },
    { text: "تعلّمنا من الجولة الماضية.", category: "contract", mood: "calm", minImportance: 30, maxImportance: 72, target: "table", isCallback: true },
    { text: "ما زبطت.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "غلط بالتقدير.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, target: "self", requires: { loserTeam: true } },
    { text: "ضاعت الورقة.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, target: "self", requires: { loserTeam: true } },
    { text: "نعيد الحساب.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 60, target: "self", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "الجاي أدق.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 55, target: "self" },
    { text: "لعب محسوب.", category: "success", mood: "confident", minImportance: 45, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "ممتازة.", category: "success", mood: "calm", minImportance: 50, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "بالوقت الصح.", category: "success", mood: "calm", minImportance: 45, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "قرار سليم.", category: "success", mood: "confident", minImportance: 50, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "تستاهل.", category: "success", mood: "calm", minImportance: 45, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "غير متوقعة.", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, target: "table" },
    { text: "ملاحظة غريبة.", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, target: "table" },
    { text: "ما حسبتها.", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, target: "table" },
    { text: "مفاجئة فعلًا.", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, target: "table" },
    { text: "توزيع غريب.", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, target: "table" },
    { text: "الجولة محسومة.", category: "round", mood: "calm", minImportance: 45, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "حسمناها بهدوء.", category: "round", mood: "calm", minImportance: 50, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "خسرنا الجولة.", category: "round", mood: "calm", minImportance: 45, maxImportance: 80, target: "self", requires: { loserTeam: true } },
    { text: "فوز محسوب.", category: "match", mood: "calm", minImportance: 55, maxImportance: 95, target: "table", requires: { winnerTeam: true } },
    { text: "فزنا بهدوء.", category: "match", mood: "calm", minImportance: 60, maxImportance: 95, target: "table", requires: { winnerTeam: true } },
    { text: "خسرنا المباراة.", category: "match", mood: "calm", minImportance: 55, maxImportance: 95, target: "self", requires: { loserTeam: true } },
  ],
  hassan: [
    { text: "ههههه شو عملت؟ 😂", category: "humor", mood: "playful", minImportance: 25, maxImportance: 60, emoji: "😂", target: "table" },
    { text: "لاااا 😂", category: "humor", mood: "playful", minImportance: 30, maxImportance: 60, emoji: "😂", target: "table" },
    { text: "وين رايح؟ 😏", category: "teasing", mood: "teasing", minImportance: 40, maxImportance: 70, emoji: "😏", target: "opponent" },
    { text: "طلب كبير... نتيجة صغيرة 😏", category: "opponent", mood: "sarcastic", minImportance: 60, maxImportance: 85, emoji: "😏", target: "opponent" },
    { text: "حلوة منك.", category: "partner", mood: "playful", minImportance: 25, maxImportance: 55, target: "partner" },
    { text: "هاي مش محسوبة.", category: "mistake", mood: "playful", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "من وين طلعت هاي؟ 😂", category: "surprise", mood: "surprised", minImportance: 45, maxImportance: 75, emoji: "😂", target: "table" },
    { text: "من وين طلعت هاي يا {name}؟ 😂", category: "surprise", mood: "surprised", minImportance: 45, maxImportance: 75, emoji: "😂", target: "table" },
    { text: "خلصناها.", category: "success", mood: "confident", minImportance: 50, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "هاي وجعت.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self", requires: { loserTeam: true } },
    { text: "خطفناها 😏", category: "trick", mood: "playful", minImportance: 20, maxImportance: 55, emoji: "😏", target: "table", requires: { winnerTeam: true } },
    { text: "انقصّت 😏", category: "trump", mood: "playful", minImportance: 30, maxImportance: 65, emoji: "😏", target: "table", requires: { trumpCut: true, loserTeam: true } },
    { text: "قصيناها صح 😏", category: "trump", mood: "playful", minImportance: 30, maxImportance: 65, emoji: "😏", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "طلب فيه لعب 😏", category: "contract", mood: "playful", minImportance: 30, maxImportance: 65, emoji: "😏", target: "partner", stance: "bidder-live" },
    { text: "راح الطلب 😂", category: "contract", mood: "playful", minImportance: 65, maxImportance: 95, emoji: "😂", target: "opponent", stance: "defender-broken" },
    { text: "هههههه 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "يا ساتر عليك يا {name} 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "partner" },
    { text: "يا ساتر عليك 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "partner" },
    { text: "بسيطة، بتتعدل.", category: "social", mood: "calm", minImportance: 10, maxImportance: 45, target: "table" },
    { text: "محظوظ؟ شوف ورقك الأول 😏", category: "teasing", mood: "teasing", minImportance: 20, maxImportance: 75, emoji: "😏", target: "opponent", intent: "TEASE_BACK", replyTo: ["teasing", "opponent"] },
    { text: "هههه، قوية 😂", category: "humor", mood: "playful", minImportance: 15, maxImportance: 60, emoji: "😂", target: "table", intent: "LAUGH", replyTo: ["humor", "surprise", "social", "success", "contract"] },
    { text: "كفو، كمّل هيك 😂", category: "partner", mood: "playful", minImportance: 25, maxImportance: 70, emoji: "😂", target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
    { text: "مش قلتلك استنى؟ 😏", category: "humor", mood: "playful", minImportance: 40, maxImportance: 70, emoji: "😏", target: "table", isCallback: true },
    { text: "انخطفت منهم 😏", category: "trick", mood: "playful", minImportance: 20, maxImportance: 55, emoji: "😏", target: "table", requires: { winnerTeam: true } },
    { text: "عجبتني 😂", category: "partner", mood: "playful", minImportance: 25, maxImportance: 60, emoji: "😂", target: "partner" },
    { text: "قلتلكو 😏", category: "success", mood: "playful", minImportance: 45, maxImportance: 80, emoji: "😏", target: "table", requires: { winnerTeam: true } },
    { text: "وقعت بالفخ أنا 😂", category: "mistake", mood: "playful", minImportance: 20, maxImportance: 65, emoji: "😂", target: "self" },
    { text: "طارت الورقة من إيدي 😅", category: "mistake", mood: "calm", minImportance: 20, maxImportance: 65, emoji: "😅", target: "self" },
    { text: "مقص معتبر! 😏", category: "trump", mood: "playful", minImportance: 30, maxImportance: 70, emoji: "😏", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "نزل الحكم وحطّ النقطة 😏", category: "trump", mood: "confident", minImportance: 30, maxImportance: 70, emoji: "😏", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "لطشة عالماشي 😏", category: "trick", mood: "playful", minImportance: 20, maxImportance: 60, emoji: "😏", target: "table", requires: { winnerTeam: true } },
    { text: "شريكي فاهم الطبخة 😂", category: "partner", mood: "playful", minImportance: 30, maxImportance: 70, emoji: "😂", target: "partner", requires: { winnerTeam: true } },
    { text: "يعطيك العافية يا معلم 👏", category: "partner", mood: "happy", minImportance: 25, maxImportance: 65, emoji: "👏", target: "partner" },
    { text: "الطلب ماشي متل الساعة 😏", category: "contract", mood: "confident", minImportance: 30, maxImportance: 65, emoji: "😏", target: "partner", stance: "bidder-live" },
    { text: "انكسر وطار بالهوا 😂", category: "contract", mood: "playful", minImportance: 65, maxImportance: 95, emoji: "😂", target: "opponent", stance: "defender-broken" },
    { text: "شو القصة؟ من وين جبتها! 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "لا تزعل، اللعبة لسه بأولها 😏", category: "teasing", mood: "teasing", minImportance: 35, maxImportance: 70, emoji: "😏", target: "opponent", requires: { contractLive: true, minTricksRemaining: 5 } },
    { text: "احسبوها منيح المرة الجاية 😏", category: "opponent", mood: "sarcastic", minImportance: 40, maxImportance: 75, emoji: "😏", target: "opponent" },
    { text: "هاي راحت، غيرها إلنا.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 60, target: "self", requires: { loserTeam: true } },
    { text: "الجو مولّع اليوم 😂", category: "humor", mood: "playful", minImportance: 20, maxImportance: 55, emoji: "😂", target: "table" },
    { text: "والله إنك فنان يا {name} 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 45, emoji: "😂", target: "partner" },
    { text: "ما نسيتلكو الجولة الماضية 😏", category: "teasing", mood: "teasing", minImportance: 30, maxImportance: 72, emoji: "😏", target: "opponent", isCallback: true },
    { text: "هاي وجعتني 😅", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 55, emoji: "😅", target: "self", requires: { loserTeam: true } },
    { text: "وقعت فيها 😂", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 55, emoji: "😂", target: "self", requires: { loserTeam: true } },
    { text: "ما حسبتها صح 😏", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, emoji: "😏", target: "self", requires: { loserTeam: true } },
    { text: "راحت مني 😅", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, emoji: "😅", target: "self", requires: { loserTeam: true } },
    { text: "بنعوضها، ولا يهمك 😏", category: "failure", mood: "calm", minImportance: 20, maxImportance: 60, emoji: "😏", target: "self", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "هيك الشغل يا بطل 😏", category: "success", mood: "happy", minImportance: 50, maxImportance: 85, emoji: "😏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "لطشة فنانة 😂", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "😂", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "يا عيني عليكو 😂", category: "success", mood: "happy", minImportance: 50, maxImportance: 85, emoji: "😂", target: "table", requires: { winnerTeam: true } },
    { text: "شغل عالي 😏", category: "success", mood: "confident", minImportance: 45, maxImportance: 80, emoji: "😏", target: "table", requires: { winnerTeam: true } },
    { text: "إحنا فاهمين اللعبة 😂", category: "success", mood: "happy", minImportance: 50, maxImportance: 85, emoji: "😂", target: "table", requires: { winnerTeam: true } },
    { text: "شو هالقصة؟! 😳", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "من وين جبتها؟! 😂", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😂", target: "table" },
    { text: "ما توقعتها منك 😳", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "يا ساتر، شو صار؟ 😂", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😂", target: "table" },
    { text: "هاي جديدة عليّ 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, emoji: "😳", target: "table" },
    { text: "الجولة إلنا 😏", category: "round", mood: "happy", minImportance: 45, maxImportance: 85, emoji: "😏", target: "table", requires: { winnerTeam: true } },
    { text: "خلصناها بشطارة 😂", category: "round", mood: "happy", minImportance: 50, maxImportance: 85, emoji: "😂", target: "table", requires: { winnerTeam: true } },
    { text: "راحت الجولة 😅", category: "round", mood: "frustrated", minImportance: 45, maxImportance: 80, emoji: "😅", target: "self", requires: { loserTeam: true } },
    { text: "فزنا يا شباب 😂", category: "match", mood: "happy", minImportance: 55, maxImportance: 95, emoji: "😂", target: "table", requires: { winnerTeam: true } },
    { text: "المباراة إلنا 😏", category: "match", mood: "happy", minImportance: 60, maxImportance: 95, emoji: "😏", target: "table", requires: { winnerTeam: true } },
    { text: "خسرنا المباراة 😅", category: "match", mood: "frustrated", minImportance: 55, maxImportance: 95, emoji: "😅", target: "self", requires: { loserTeam: true } },
  ],
  rania: [
    { text: "هاي ضحكتني 😂", category: "humor", mood: "playful", minImportance: 20, maxImportance: 50, emoji: "😂", target: "table" },
    { text: "ههه، لعيب!", category: "humor", mood: "playful", minImportance: 20, maxImportance: 45, target: "table" },
    { text: "استنيت للوقت الصح؟", category: "teasing", mood: "teasing", minImportance: 35, maxImportance: 60, target: "opponent" },
    { text: "كنت واثقة فيك.", category: "partner", mood: "confident", minImportance: 35, maxImportance: 65, target: "partner", requires: { winnerTeam: true } },
    { text: "آه... لا تسأل.", category: "mistake", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "ما توقعتها!", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 70, target: "table" },
    { text: "يا عيني! 😄", category: "success", mood: "happy", minImportance: 50, maxImportance: 80, emoji: "😄", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "ضاعت من إيدينا.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self", requires: { loserTeam: true } },
    { text: "بالوقت المناسب.", category: "trick", mood: "calm", minImportance: 20, maxImportance: 55, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "أجت بوقتها.", category: "trump", mood: "confident", minImportance: 30, maxImportance: 65, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "واثقة فيك.", category: "contract", mood: "confident", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-live" },
    { text: "خلصت الحكاية.", category: "contract", mood: "calm", minImportance: 65, maxImportance: 95, target: "opponent", stance: "defender-broken" },
    { text: "حلوة 😄", category: "partner", mood: "happy", minImportance: 20, maxImportance: 70, emoji: "😄", target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
    { text: "أكيد.", category: "contract", mood: "calm", minImportance: 10, maxImportance: 70, target: "table", intent: "AGREE", replyTo: ["contract", "success"] },
    { text: "ههه، فاهمة عليك 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "زي ما بدي.", category: "trick", mood: "calm", minImportance: 20, maxImportance: 55, target: "table", requires: { winnerTeam: true } },
    { text: "برافو عليك.", category: "partner", mood: "calm", minImportance: 30, maxImportance: 65, target: "partner" },
    { text: "هيك اللعب الصح.", category: "success", mood: "calm", minImportance: 45, maxImportance: 75, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "غلطتوا هالمرة.", category: "opponent", mood: "calm", minImportance: 40, maxImportance: 65, target: "opponent" },
    { text: "هههه حلوة 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "تمام تمام 😌", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, emoji: "😌", target: "partner" },
    { text: "فاتتني هاي، غريب.", category: "mistake", mood: "calm", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "ما كان لازم أنزلها هسا.", category: "mistake", mood: "frustrated", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "قص نظيف ومرتّب 😏", category: "trump", mood: "confident", minImportance: 30, maxImportance: 70, emoji: "😏", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "الحكم طلع بالثانية الصح.", category: "trump", mood: "calm", minImportance: 30, maxImportance: 70, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "لطشة بذكاء 👏", category: "trick", mood: "happy", minImportance: 20, maxImportance: 60, emoji: "👏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "فاهمين بعض من نظرة.", category: "partner", mood: "confident", minImportance: 30, maxImportance: 70, target: "partner", requires: { winnerTeam: true } },
    { text: "لعبك اليوم رايق يا {name}.", category: "partner", mood: "happy", minImportance: 25, maxImportance: 65, target: "partner" },
    { text: "طلبك محسوب صح.", category: "contract", mood: "confident", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-target-live" },
    { text: "انكسر طلبهم ببساطة 😌", category: "contract", mood: "confident", minImportance: 65, maxImportance: 95, emoji: "😌", target: "opponent", stance: "defender-broken" },
    { text: "مفاجأة حلوة بصراحة 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "فكّرتها بتعدّي علينا؟ 😏", category: "teasing", mood: "teasing", minImportance: 35, maxImportance: 70, emoji: "😏", target: "opponent" },
    { text: "الفخ اشتغل تمام 😏", category: "opponent", mood: "teasing", minImportance: 40, maxImportance: 75, emoji: "😏", target: "opponent", requires: { winnerTeam: true } },
    { text: "ما بتفرق، الجاي إلنا.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 60, target: "self" },
    { text: "ممتاز، خطوة بثقة 😄", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "😄", target: "table", requires: { winnerTeam: true } },
    { text: "ولا يهمك، خذ نفس 😌", category: "social", mood: "calm", minImportance: 10, maxImportance: 45, emoji: "😌", target: "partner" },
    { text: "زي ما توقعت من الجولة اللي قبلها 😏", category: "humor", mood: "playful", minImportance: 30, maxImportance: 72, emoji: "😏", target: "table", isCallback: true },
    { text: "ما توفقت هالمرة 😌", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, emoji: "😌", target: "self" },
    { text: "ضاعت مني 😌", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, emoji: "😌", target: "self", requires: { loserTeam: true } },
    { text: "غلطة بسيطة، بتتعدل 😌", category: "failure", mood: "calm", minImportance: 20, maxImportance: 55, emoji: "😌", target: "self", requires: { loserTeam: true } },
    { text: "فاتتني هاي 😌", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, emoji: "😌", target: "self", requires: { loserTeam: true } },
    { text: "بنعوضها بالجاية 😄", category: "failure", mood: "calm", minImportance: 20, maxImportance: 60, emoji: "😄", target: "self", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "يا عيني عهاللعب 😄", category: "success", mood: "happy", minImportance: 50, maxImportance: 85, emoji: "😄", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "برافو، هيك اللعب 😄", category: "success", mood: "happy", minImportance: 50, maxImportance: 85, emoji: "😄", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "لطشة رايقة 😌", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "😌", target: "table", requires: { winnerTeam: true } },
    { text: "شغل حلو 😄", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "😄", target: "table", requires: { winnerTeam: true } },
    { text: "كنت واثقة فيكو 😄", category: "success", mood: "confident", minImportance: 50, maxImportance: 85, emoji: "😄", target: "table", requires: { winnerTeam: true } },
    { text: "شو هالمفاجأة؟! 😳", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "ما توقعتها أبدًا 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "من وين إجت؟! 😄", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, emoji: "😄", target: "table" },
    { text: "يا عيني، شو هاد؟! 😄", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😄", target: "table" },
    { text: "مفاجأة بتجنن 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "الجولة إلنا 😄", category: "round", mood: "happy", minImportance: 45, maxImportance: 85, emoji: "😄", target: "table", requires: { winnerTeam: true } },
    { text: "حسمناها بثقة 😌", category: "round", mood: "confident", minImportance: 50, maxImportance: 85, emoji: "😌", target: "table", requires: { winnerTeam: true } },
    { text: "راحت الجولة 😌", category: "round", mood: "calm", minImportance: 45, maxImportance: 80, emoji: "😌", target: "self", requires: { loserTeam: true } },
    { text: "فزنا بالمباراة 😄", category: "match", mood: "happy", minImportance: 55, maxImportance: 95, emoji: "😄", target: "table", requires: { winnerTeam: true } },
    { text: "المباراة إلنا 😌", category: "match", mood: "happy", minImportance: 60, maxImportance: 95, emoji: "😌", target: "table", requires: { winnerTeam: true } },
    { text: "خسرنا المباراة 😌", category: "match", mood: "calm", minImportance: 55, maxImportance: 95, emoji: "😌", target: "self", requires: { loserTeam: true } },
  ],
  abdulsalam: [
    { text: "همم، شي مثير للاهتمام.", category: "humor", mood: "calm", minImportance: 15, maxImportance: 40, target: "table" },
    { text: "الأرقام حسمتها.", category: "opponent", mood: "sarcastic", minImportance: 60, maxImportance: 85, target: "opponent" },
    { text: "قراءة سليمة منك.", category: "partner", mood: "calm", minImportance: 30, maxImportance: 55, target: "partner", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "غلط بالحسبة.", category: "mistake", mood: "serious", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "غير متوقع.", category: "surprise", mood: "calm", minImportance: 35, maxImportance: 60, target: "table" },
    { text: "نتيجة منطقية.", category: "success", mood: "calm", minImportance: 45, maxImportance: 70, target: "table", requires: { winnerTeam: true } },
    { text: "الواقع يفرض نفسه.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "متوقعة.", category: "trick", mood: "calm", minImportance: 15, maxImportance: 50, target: "table", requires: { winnerTeam: true } },
    { text: "القص كان ضروري.", category: "trump", mood: "calm", minImportance: 30, maxImportance: 65, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "الحسبة بتسمح.", category: "contract", mood: "calm", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-live" },
    { text: "الحسابات حسمتها.", category: "contract", mood: "serious", minImportance: 65, maxImportance: 95, target: "opponent", stance: "defender-broken" },
    { text: "صحيح.", category: "humor", mood: "calm", minImportance: 10, maxImportance: 70, target: "table", intent: "AGREE", replyTo: ["humor", "surprise", "social", "success", "partner", "contract"] },
    { text: "الحظ للضعفاء.", category: "opponent", mood: "serious", minImportance: 15, maxImportance: 60, target: "opponent", intent: "DEFEND", replyTo: ["teasing", "opponent"] },
    { text: "واضح.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "ملاحَظ.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "طيب.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "partner" },
    { text: "متوقعة بالضبط.", category: "trick", mood: "calm", minImportance: 15, maxImportance: 50, target: "table", requires: { winnerTeam: true } },
    { text: "تصرف سليم.", category: "partner", mood: "calm", minImportance: 25, maxImportance: 60, target: "partner" },
    { text: "وفق الخطة.", category: "success", mood: "calm", minImportance: 45, maxImportance: 75, target: "table", requires: { winnerTeam: true } },
    { text: "طريفة.", category: "humor", mood: "calm", minImportance: 15, maxImportance: 45, target: "table" },
    { text: "الحظ ما بيدوم.", category: "teasing", mood: "sarcastic", minImportance: 30, maxImportance: 60, target: "opponent" },
    { text: "تقدير خاطئ للورق.", category: "mistake", mood: "serious", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "خسرت ورقة ثمينة بلا داعي.", category: "mistake", mood: "serious", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "القص أربك حسابهم.", category: "trump", mood: "calm", minImportance: 30, maxImportance: 70, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "استعمال دقيق للطرنيب.", category: "trump", mood: "calm", minImportance: 30, maxImportance: 70, target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "تنفيذ منضبط.", category: "trick", mood: "calm", minImportance: 20, maxImportance: 60, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "شراكة منظّمة.", category: "partner", mood: "calm", minImportance: 25, maxImportance: 65, target: "partner", requires: { winnerTeam: true } },
    { text: "قرارك في مكانه.", category: "partner", mood: "calm", minImportance: 25, maxImportance: 65, target: "partner" },
    { text: "المعطيات تدعم الطلب.", category: "contract", mood: "calm", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-live" },
    { text: "عقدهم انهار بالحساب.", category: "contract", mood: "serious", minImportance: 65, maxImportance: 95, target: "opponent", stance: "defender-broken" },
    { text: "توزيع غير اعتيادي.", category: "surprise", mood: "calm", minImportance: 35, maxImportance: 70, target: "table" },
    { text: "مغامرة غير محسوبة.", category: "teasing", mood: "sarcastic", minImportance: 35, maxImportance: 70, target: "opponent" },
    { text: "الخطأ كلفهم اللطشة.", category: "opponent", mood: "serious", minImportance: 40, maxImportance: 75, target: "opponent" },
    { text: "نعيد الحساب من جديد.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 60, target: "self" },
    { text: "سيطرة كاملة عالطاولة.", category: "success", mood: "calm", minImportance: 45, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "بالمتابعة نكسبها.", category: "social", mood: "calm", minImportance: 10, maxImportance: 45, target: "partner" },
    { text: "نفس النمط من الجولة السابقة.", category: "opponent", mood: "serious", minImportance: 30, maxImportance: 72, target: "opponent", isCallback: true },
    { text: "خطأ بالتقدير.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 50, target: "self", requires: { loserTeam: true } },
    { text: "خسارة محسوبة.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "ضاعت ورقة مهمة.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 55, target: "self", requires: { loserTeam: true } },
    { text: "الحساب خانني.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 55, target: "self", requires: { loserTeam: true } },
    { text: "نراجع الخطة.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 60, target: "self", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "تنفيذ دقيق.", category: "success", mood: "serious", minImportance: 45, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "الخطة نجحت.", category: "success", mood: "serious", minImportance: 50, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "سيطرة واضحة.", category: "success", mood: "serious", minImportance: 50, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "قراءة صحيحة.", category: "success", mood: "serious", minImportance: 45, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "نتيجة متوقعة.", category: "success", mood: "serious", minImportance: 50, maxImportance: 80, target: "table", requires: { winnerTeam: true } },
    { text: "توزيع غير متوقع.", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, target: "table" },
    { text: "قرار غير محسوب.", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, target: "table" },
    { text: "مفاجأة بالحساب.", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, target: "table" },
    { text: "لم أتوقعها.", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, target: "table" },
    { text: "خارج التوقع.", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, target: "table" },
    { text: "الجولة محسومة بالحساب.", category: "round", mood: "serious", minImportance: 45, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "حسم منطقي.", category: "round", mood: "serious", minImportance: 50, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "خسرنا الجولة بالحساب.", category: "round", mood: "serious", minImportance: 45, maxImportance: 80, target: "self", requires: { loserTeam: true } },
    { text: "المباراة محسومة.", category: "match", mood: "serious", minImportance: 55, maxImportance: 95, target: "table", requires: { winnerTeam: true } },
    { text: "فوز بالحساب.", category: "match", mood: "serious", minImportance: 60, maxImportance: 95, target: "table", requires: { winnerTeam: true } },
    { text: "خسرنا المباراة بالحساب.", category: "match", mood: "serious", minImportance: 55, maxImportance: 95, target: "self", requires: { loserTeam: true } },
  ],
  humam: [
    { text: "{name}، قتلتني ضحك 😂", category: "humor", mood: "playful", minImportance: 15, maxImportance: 50, emoji: "😂", target: "partner" },
    { text: "والله قوية! 😂", category: "humor", mood: "excited", minImportance: 25, maxImportance: 55, emoji: "😂", target: "table" },
    { text: "أوف أوف أوف!", category: "humor", mood: "excited", minImportance: 20, maxImportance: 50, target: "table" },
    { text: "مفكر حالك فزت؟ 😂", category: "teasing", mood: "teasing", minImportance: 45, maxImportance: 75, emoji: "😂", target: "opponent" },
    { text: "إنت قدها!", category: "partner", mood: "excited", minImportance: 40, maxImportance: 70, target: "partner" },
    { text: "غلطتي، عليّ!", category: "mistake", mood: "frustrated", minImportance: 25, maxImportance: 55, target: "self" },
    { text: "أيووووه!", category: "surprise", mood: "excited", minImportance: 45, maxImportance: 75, target: "table" },
    { text: "النصر إلنا!", category: "success", mood: "excited", minImportance: 55, maxImportance: 85, target: "table", requires: { winnerTeam: true } },
    { text: "وحش يا {name}! 🔥", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "راحت علينا!", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "هيك بنلعب! 🔥", category: "trick", mood: "excited", minImportance: 20, maxImportance: 60, emoji: "🔥", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "كبة ولا أروع! 🔥", category: "trump", mood: "excited", minImportance: 30, maxImportance: 65, emoji: "🔥", target: "table", requires: { winnerTeam: true, trumpSuit: "hearts" } },
    { text: "قص نار! 🔥", category: "trump", mood: "excited", minImportance: 30, maxImportance: 65, emoji: "🔥", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "قدها يا بطل! 💪", category: "contract", mood: "excited", minImportance: 30, maxImportance: 65, emoji: "💪", target: "partner", stance: "bidder-live" },
    { text: "انكسر! 🔥", category: "contract", mood: "excited", minImportance: 65, maxImportance: 95, emoji: "🔥", target: "opponent", stance: "defender-broken" },
    { text: "راحت عليكو.", category: "opponent", mood: "teasing", minImportance: 55, maxImportance: 80, target: "opponent" },
    { text: "هههه يا {name} 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "ههههه والله 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "هيك الشغل! 🔥", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "🔥", target: "partner" },
    { text: "عادي، بنرجع أقوى.", category: "social", mood: "calm", minImportance: 10, maxImportance: 45, target: "partner" },
    { text: "قدها يا {name}! 🔥", category: "partner", mood: "excited", minImportance: 30, maxImportance: 70, emoji: "🔥", target: "partner" },
    { text: "مين المحظوظ هسا؟ 😂", category: "teasing", mood: "teasing", minImportance: 20, maxImportance: 75, emoji: "😂", target: "opponent", intent: "TEASE_BACK", replyTo: ["teasing", "opponent"] },
    { text: "ههههه قوية 😂", category: "humor", mood: "playful", minImportance: 15, maxImportance: 60, emoji: "😂", target: "table", intent: "LAUGH", replyTo: ["humor", "teasing", "surprise", "success", "contract"] },
    { text: "وحش! 🔥", category: "partner", mood: "excited", minImportance: 30, maxImportance: 75, emoji: "🔥", target: "partner", intent: "PRAISE", replyTo: ["success", "partner"] },
    { text: "ولا يهمك يا وحش!", category: "partner", mood: "excited", minImportance: 20, maxImportance: 60, target: "partner", intent: "ENCOURAGE", replyTo: ["failure", "mistake"] },
    { text: "قلتلك رح تصير! 😂", category: "humor", mood: "excited", minImportance: 40, maxImportance: 70, emoji: "😂", target: "table", isCallback: true },
    { text: "ولا أحلى! 🔥", category: "trick", mood: "excited", minImportance: 20, maxImportance: 60, emoji: "🔥", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "محدش قدنا! 🔥", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "آآخ، طارت مني! 😅", category: "mistake", mood: "frustrated", minImportance: 20, maxImportance: 65, emoji: "😅", target: "self" },
    { text: "تورّطت فيها، الجاي أحلى!", category: "mistake", mood: "playful", minImportance: 20, maxImportance: 65, target: "self" },
    { text: "حكمنا ولّع الطاولة! 🔥", category: "trump", mood: "excited", minImportance: 30, maxImportance: 70, emoji: "🔥", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "قص على أصوله! 💪", category: "trump", mood: "excited", minImportance: 30, maxImportance: 70, emoji: "💪", target: "table", requires: { trumpCut: true, winnerTeam: true } },
    { text: "شو هاللطشة الخرافية! 🔥", category: "trick", mood: "excited", minImportance: 20, maxImportance: 65, emoji: "🔥", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "ولّعها يا شريك! 🔥", category: "partner", mood: "excited", minImportance: 30, maxImportance: 70, emoji: "🔥", target: "partner", requires: { winnerTeam: true } },
    { text: "ثنائي ناري إحنا! 💪", category: "partner", mood: "excited", minImportance: 25, maxImportance: 65, emoji: "💪", target: "partner" },
    { text: "طلبنا رح يمشي غصب! 💪", category: "contract", mood: "excited", minImportance: 30, maxImportance: 65, emoji: "💪", target: "partner", stance: "bidder-live" },
    { text: "نسفنا طلبهم نسف! 🔥", category: "contract", mood: "excited", minImportance: 65, maxImportance: 95, emoji: "🔥", target: "opponent", stance: "defender-broken" },
    { text: "يا ويلي، شو صار؟! 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "شدّوا حيلكو يا جماعة! 😂", category: "teasing", mood: "teasing", minImportance: 35, maxImportance: 70, emoji: "😂", target: "opponent" },
    { text: "الطاولة إلنا الليلة! 🔥", category: "opponent", mood: "excited", minImportance: 40, maxImportance: 75, emoji: "🔥", target: "opponent", requires: { winnerTeam: true } },
    { text: "مو مشكلة، لسه بنقلبها!", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 60, target: "self", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "يسعدلي هالحماس! 🔥", category: "success", mood: "excited", minImportance: 45, maxImportance: 85, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "ولّعناها والله! 😂", category: "humor", mood: "excited", minImportance: 20, maxImportance: 55, emoji: "😂", target: "table" },
    { text: "رجعتلكو من الجولة الماضية! 🔥", category: "teasing", mood: "excited", minImportance: 35, maxImportance: 74, emoji: "🔥", target: "opponent", isCallback: true },
    { text: "آآخ، راحت! 😅", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 55, emoji: "😅", target: "self", requires: { loserTeam: true } },
    { text: "يا خسارة! 😅", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, emoji: "😅", target: "self" },
    { text: "غلطتي! بتحملها! 💪", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 55, emoji: "💪", target: "self", requires: { loserTeam: true } },
    { text: "ما زبطت! بنرجع! 🔥", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 60, emoji: "🔥", target: "self", requires: { contractLive: true, minTricksRemaining: 3 } },
    { text: "ضاعت مني! 😅", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 55, emoji: "😅", target: "self", requires: { loserTeam: true } },
    { text: "يا وحش! هيك اللعب! 🔥", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "🔥", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "لطشة خرافية! 🔥", category: "success", mood: "excited", minImportance: 45, maxImportance: 80, emoji: "🔥", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "إحنا نار! 🔥", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "ولا أروع! 🔥", category: "success", mood: "excited", minImportance: 45, maxImportance: 80, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "شغل جبار! 💪", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "💪", target: "table", requires: { winnerTeam: true } },
    { text: "شو هاد؟! 😳", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "يا ويلي! 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 75, emoji: "😳", target: "table" },
    { text: "ما صدقت! 😂", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😂", target: "table" },
    { text: "من وين إجت؟! 😳", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 70, emoji: "😳", target: "table" },
    { text: "أوف! شو هاي؟! 😂", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 75, emoji: "😂", target: "table" },
    { text: "الجولة إلنا! 🔥", category: "round", mood: "excited", minImportance: 45, maxImportance: 85, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "حسمناها! 🔥", category: "round", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "راحت الجولة! 😅", category: "round", mood: "frustrated", minImportance: 45, maxImportance: 80, emoji: "😅", target: "self", requires: { loserTeam: true } },
    { text: "فزنا! فزنا! 🔥", category: "match", mood: "excited", minImportance: 55, maxImportance: 95, emoji: "🔥", target: "table", requires: { winnerTeam: true } },
    { text: "المباراة إلنا! 💪", category: "match", mood: "excited", minImportance: 60, maxImportance: 95, emoji: "💪", target: "table", requires: { winnerTeam: true } },
    { text: "خسرنا المباراة! 😅", category: "match", mood: "frustrated", minImportance: 55, maxImportance: 95, emoji: "😅", target: "self", requires: { loserTeam: true } },
  ],
};

/** الأسماء المستعارة القديمة للشخصيات — تحافظ على أصواتها الأصلية بدل السقوط لـ walid. */
const LEGACY_VOICE_ALIASES: Record<string, string> = {
  faris: "walid",
  samar: "jihad",
  nader: "abdulsalam",
};

/**
 * يربط أي معرف شخصية (ثابتة، مستعارة قديمة، أو شريك مخصص) بأقرب صوت حواري:
 * الشريك المخصص يأخذ صوتًا يوافق جينومه (مغامر→همام/جهاد، متحفظ→ليان/عبد السلام، متوازن→رانيا/وليد).
 */
export function resolveDialogueVoiceKey(personaId?: AiPersonaId | string): string {
  if (!personaId) return "walid";
  const raw = String(personaId);
  const lower = raw.toLowerCase();
  if (lower in CONTEXTUAL_DIALOGUE_LINES) return lower;
  if (lower in LEGACY_VOICE_ALIASES) return LEGACY_VOICE_ALIASES[lower];
  const custom = getCustomPersona(raw);
  if (custom) {
    const g = custom.genome;
    const gender = resolveCustomPartnerGender(custom);
    if (gender === "female") {
      // مجموعة أصوات نسائية صارمة — لا يعود الشريك الأنثوي بصوت ذكر أبدًا.
      if (g.bidBias <= -0.15 && g.preserveTrump) return "layaan";
      return "rania";
    }
    // مجموعة أصوات ذكورية صارمة — لا يعود الشريك الذكر بصوت رانيا أو ليان أبدًا.
    if (g.bidBias >= 0.55 || (g.preferWinningPressure && !g.preserveTrump)) {
      return g.bidBias >= 0.65 ? "humam" : "jihad";
    }
    if (g.trumpHonorBias >= 0.65 && g.preserveTrump) return "abdulsalam";
    if (g.leadRankBias <= -0.05) return "hassan";
    return "walid";
  }
  return "walid";
}

/**
 * مكتبة الشخصية الكاملة — السياقية الجديدة فقط (Phase G: بلا قديم).
 * invariant: لا سطر قديم يصل للمخرج عبر هذه الدالة أبدًا.
 */
export function getPersonaLibrary(personaId?: AiPersonaId | string): DialogueLine[] {
  const key = resolveDialogueVoiceKey(personaId);
  const fresh = CONTEXTUAL_DIALOGUE_LINES[key] ?? CONTEXTUAL_DIALOGUE_LINES.walid ?? [];
  return fresh.map((line) => ({ ...line }));
}

/** بصمات الشخصيات الحوارية (0-10) — توجه الت threshold والمزاج والفئات. */
export const PERSONALITY_PROFILES: Record<string, PersonalityProfile> = {
  walid: { humor: 4, teasing: 2, seriousness: 6, excitement: 5, sarcasm: 2, emotionality: 6, chatFrequency: 5, preferredCategories: ["partner", "success", "contract"] },
  jihad: { humor: 5, teasing: 6, seriousness: 4, excitement: 8, sarcasm: 4, emotionality: 7, chatFrequency: 7, preferredCategories: ["success", "teasing", "trump"] },
  layaan: { humor: 2, teasing: 1, seriousness: 9, excitement: 2, sarcasm: 2, emotionality: 3, chatFrequency: 3, preferredCategories: ["contract", "trick"] },
  hassan: { humor: 7, teasing: 7, seriousness: 3, excitement: 7, sarcasm: 6, emotionality: 6, chatFrequency: 7, preferredCategories: ["surprise", "teasing", "humor"] },
  rania: { humor: 4, teasing: 4, seriousness: 6, excitement: 4, sarcasm: 5, emotionality: 5, chatFrequency: 5, preferredCategories: ["contract", "surprise", "partner"] },
  abdulsalam: { humor: 2, teasing: 2, seriousness: 9, excitement: 2, sarcasm: 4, emotionality: 3, chatFrequency: 3, preferredCategories: ["contract", "trick"] },
  humam: { humor: 8, teasing: 6, seriousness: 2, excitement: 9, sarcasm: 3, emotionality: 8, chatFrequency: 8, preferredCategories: ["success", "humor", "teasing"] },
};

export function getPersonalityProfile(personaId?: AiPersonaId | string): PersonalityProfile {
  const key = resolveDialogueVoiceKey(personaId);
  return PERSONALITY_PROFILES[key] ?? PERSONALITY_PROFILES.walid;
}

/** عتبة الكلام من تردد الشخصية: الثرثار يتكلم بسهولة، المتحفظ يحتاج حدثًا أكبر. */
export function speechThresholdFor(profile: PersonalityProfile): number {
  return 44 - profile.chatFrequency * 2;
}
