import type { AiPersonaId, MatchState } from "./types";
import { teamOf } from "./engine";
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
    { text: "{name}، هيك بعرفك 👏", category: "partner", mood: "happy", minImportance: 30, maxImportance: 60, emoji: "👏", target: "partner", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "خلص، إلك هاي 😅", category: "teasing", mood: "playful", minImportance: 15, maxImportance: 60, emoji: "😅", target: "opponent", intent: "DEFEND", replyTo: ["teasing", "opponent"] },
    { text: "لعيب والله 👏", category: "partner", mood: "happy", minImportance: 30, maxImportance: 70, emoji: "👏", target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
    { text: "ولا يهمك، بنعوضها.", category: "partner", mood: "calm", minImportance: 15, maxImportance: 60, target: "partner", intent: "ENCOURAGE", replyTo: ["failure", "mistake"] },
    { text: "شفت كيف؟ قلتلك.", category: "humor", mood: "playful", minImportance: 40, maxImportance: 70, target: "table", isCallback: true },
    { text: "لطشة حلوة.", category: "trick", mood: "happy", minImportance: 20, maxImportance: 55, target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "شغل مرتب 👏", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "👏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
    { text: "شغل مرتب يا {name} 👏", category: "success", mood: "happy", minImportance: 45, maxImportance: 80, emoji: "👏", target: "table", requires: { winnerTeam: true }, allowCrossTeamGrace: true },
  ],
  jihad: [
    { text: "يا رجل!", category: "humor", mood: "excited", minImportance: 20, maxImportance: 50, target: "table" },
    { text: "مفكرها سهلة؟", category: "teasing", mood: "teasing", minImportance: 40, maxImportance: 70, target: "opponent" },
    { text: "شايف حالك اليوم؟ 😂", category: "teasing", mood: "playful", minImportance: 45, maxImportance: 75, emoji: "😂", target: "opponent" },
    { text: "شايف حالك اليوم يا {name}؟ 😂", category: "teasing", mood: "playful", minImportance: 45, maxImportance: 75, emoji: "😂", target: "opponent" },
    { text: "أنقذتنا.", category: "partner", mood: "happy", minImportance: 40, maxImportance: 70, target: "partner" },
    { text: "أنا شو عملت؟ 😂", category: "mistake", mood: "surprised", minImportance: 20, maxImportance: 55, emoji: "😂", target: "self" },
    { text: "يا ساتر!", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 70, target: "table" },
    { text: "هيك اللعب!", category: "success", mood: "excited", minImportance: 55, maxImportance: 85, target: "table" },
    { text: "يا خسارة.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "لطشة نظيفة!", category: "trick", mood: "confident", minImportance: 20, maxImportance: 55, target: "table" },
    { text: "الكبة إلنا!", category: "trump", mood: "excited", minImportance: 30, maxImportance: 65, target: "table", requires: { winnerTeam: true } },
    { text: "طلب رجال! 💪", category: "contract", mood: "excited", minImportance: 30, maxImportance: 65, emoji: "💪", target: "partner", stance: "bidder-live" },
    { text: "كسرناه غصب! 💪", category: "contract", mood: "excited", minImportance: 65, maxImportance: 95, emoji: "💪", target: "opponent", stance: "defender-broken" },
    { text: "شكلك ما حسبتها.", category: "opponent", mood: "sarcastic", minImportance: 40, maxImportance: 70, target: "opponent" },
    { text: "إنت اللي محظوظ، مش أنا 😂", category: "teasing", mood: "teasing", minImportance: 20, maxImportance: 75, emoji: "😂", target: "opponent", intent: "TEASE_BACK", replyTo: ["teasing", "opponent"] },
    { text: "استنى الدور الجاي 😏", category: "teasing", mood: "confident", minImportance: 30, maxImportance: 75, emoji: "😏", target: "opponent", intent: "CHALLENGE", replyTo: ["teasing", "opponent", "surprise"] },
    { text: "لعيب! كمل هيك.", category: "partner", mood: "excited", minImportance: 20, maxImportance: 70, target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
    { text: "شفت؟ قلتلك 😂", category: "humor", mood: "playful", minImportance: 40, maxImportance: 70, emoji: "😂", target: "table", isCallback: true },
    { text: "نظيفة!", category: "trick", mood: "confident", minImportance: 20, maxImportance: 55, target: "table" },
    { text: "كمل هيك يا وحش!", category: "partner", mood: "excited", minImportance: 30, maxImportance: 65, target: "partner" },
    { text: "مين قدنا؟!", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, target: "table" },
    { text: "هههه، وصلت 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "هههه يا رجل 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "خلص خلص، ركز 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "partner" },
  ],
  layaan: [
    { text: "هه، حلوة.", category: "humor", mood: "calm", minImportance: 15, maxImportance: 40, target: "table" },
    { text: "لا تتحمس كتير.", category: "teasing", mood: "calm", minImportance: 30, maxImportance: 55, target: "opponent" },
    { text: "كنت بستناها منك.", category: "partner", mood: "calm", minImportance: 35, maxImportance: 65, target: "partner" },
    { text: "ما كان لازم.", category: "mistake", mood: "serious", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "معقول؟", category: "surprise", mood: "surprised", minImportance: 35, maxImportance: 60, target: "table" },
    { text: "حلوة!", category: "success", mood: "calm", minImportance: 45, maxImportance: 75, target: "table" },
    { text: "مش لصالحنا.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "تمام.", category: "trick", mood: "calm", minImportance: 15, maxImportance: 50, target: "table" },
    { text: "قص محسوب.", category: "trump", mood: "calm", minImportance: 30, maxImportance: 65, target: "table" },
    { text: "طلب مدروس.", category: "contract", mood: "calm", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-live" },
    { text: "انتهى عقدهم.", category: "contract", mood: "calm", minImportance: 65, maxImportance: 95, target: "opponent", stance: "defender-broken" },
    { text: "واضح إنك كنت مخبيها.", category: "opponent", mood: "calm", minImportance: 40, maxImportance: 65, target: "opponent" },
    { text: "هه، ماشي.", category: "humor", mood: "calm", minImportance: 10, maxImportance: 60, target: "table", intent: "AGREE", replyTo: ["humor", "surprise", "social"] },
    { text: "صح.", category: "partner", mood: "calm", minImportance: 10, maxImportance: 70, target: "partner", intent: "AGREE", replyTo: ["success", "partner", "contract"] },
    { text: "ماشي الحال.", category: "trick", mood: "calm", minImportance: 15, maxImportance: 50, target: "table" },
    { text: "منيح منك.", category: "partner", mood: "calm", minImportance: 25, maxImportance: 60, target: "partner" },
    { text: "نتيجة مستحقة.", category: "success", mood: "calm", minImportance: 45, maxImportance: 75, target: "table" },
    { text: "مضحكة.", category: "humor", mood: "calm", minImportance: 15, maxImportance: 45, target: "table" },
    { text: "همم.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "هه.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "ماشي.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "partner" },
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
    { text: "خلصناها.", category: "success", mood: "confident", minImportance: 50, maxImportance: 80, target: "table" },
    { text: "هاي وجعت.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "خطفناها 😏", category: "trick", mood: "playful", minImportance: 20, maxImportance: 55, emoji: "😏", target: "table" },
    { text: "انقصّت 😏", category: "trump", mood: "playful", minImportance: 30, maxImportance: 65, emoji: "😏", target: "table", requires: { trumpCut: true, loserTeam: true } },
    { text: "طلب فيه لعب 😏", category: "contract", mood: "playful", minImportance: 30, maxImportance: 65, emoji: "😏", target: "partner", stance: "bidder-live" },
    { text: "راح الطلب 😂", category: "contract", mood: "playful", minImportance: 65, maxImportance: 95, emoji: "😂", target: "opponent", stance: "defender-broken" },
    { text: "هههههه 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "يا ساتر عليك يا {name} 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "partner" },
    { text: "يا ساتر عليك 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "partner" },
    { text: "محظوظ؟ شوف ورقك الأول 😏", category: "teasing", mood: "teasing", minImportance: 20, maxImportance: 75, emoji: "😏", target: "opponent", intent: "TEASE_BACK", replyTo: ["teasing", "opponent"] },
    { text: "هههه، قوية 😂", category: "humor", mood: "playful", minImportance: 15, maxImportance: 60, emoji: "😂", target: "table", intent: "LAUGH", replyTo: ["humor", "surprise", "social", "success", "contract"] },
    { text: "كفو، كمّل هيك 😂", category: "partner", mood: "playful", minImportance: 25, maxImportance: 70, emoji: "😂", target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
    { text: "مش قلتلك استنى؟ 😏", category: "humor", mood: "playful", minImportance: 40, maxImportance: 70, emoji: "😏", target: "table", isCallback: true },
    { text: "انخطفت 😏", category: "trick", mood: "playful", minImportance: 20, maxImportance: 55, emoji: "😏", target: "table" },
    { text: "عجبتني 😂", category: "partner", mood: "playful", minImportance: 25, maxImportance: 60, emoji: "😂", target: "partner" },
    { text: "قلتلكو 😏", category: "success", mood: "playful", minImportance: 45, maxImportance: 80, emoji: "😏", target: "table" },
  ],
  rania: [
    { text: "هاي ضحكتني 😂", category: "humor", mood: "playful", minImportance: 20, maxImportance: 50, emoji: "😂", target: "table" },
    { text: "ههه، لعيب!", category: "humor", mood: "playful", minImportance: 20, maxImportance: 45, target: "table" },
    { text: "استنيت للوقت الصح؟", category: "teasing", mood: "teasing", minImportance: 35, maxImportance: 60, target: "opponent" },
    { text: "كنت واثقة فيك.", category: "partner", mood: "confident", minImportance: 35, maxImportance: 65, target: "partner" },
    { text: "آه... لا تسأل.", category: "mistake", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "ما توقعتها!", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 70, target: "table" },
    { text: "يا عيني! 😄", category: "success", mood: "happy", minImportance: 50, maxImportance: 80, emoji: "😄", target: "table" },
    { text: "ضاعت من إيدينا.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "بالوقت المناسب.", category: "trick", mood: "calm", minImportance: 20, maxImportance: 55, target: "table" },
    { text: "أجت بوقتها.", category: "trump", mood: "confident", minImportance: 30, maxImportance: 65, target: "table" },
    { text: "واثقة فيك.", category: "contract", mood: "confident", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-live" },
    { text: "خلصت الحكاية.", category: "contract", mood: "calm", minImportance: 65, maxImportance: 95, target: "opponent", stance: "defender-broken" },
    { text: "حلوة 😄", category: "partner", mood: "happy", minImportance: 20, maxImportance: 70, emoji: "😄", target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
    { text: "أكيد.", category: "contract", mood: "calm", minImportance: 10, maxImportance: 70, target: "table", intent: "AGREE", replyTo: ["contract", "success"] },
    { text: "ههه، فاهمة عليك 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "زي ما بدي.", category: "trick", mood: "calm", minImportance: 20, maxImportance: 55, target: "table" },
    { text: "برافو عليك.", category: "partner", mood: "calm", minImportance: 30, maxImportance: 65, target: "partner" },
    { text: "هيك اللعب الصح.", category: "success", mood: "calm", minImportance: 45, maxImportance: 75, target: "table" },
    { text: "غلطتوا هالمرة.", category: "opponent", mood: "calm", minImportance: 40, maxImportance: 65, target: "opponent" },
    { text: "هههه حلوة 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "تمام تمام 😌", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, emoji: "😌", target: "partner" },
  ],
  abdulsalam: [
    { text: "همم، شي مثير للاهتمام.", category: "humor", mood: "calm", minImportance: 15, maxImportance: 40, target: "table" },
    { text: "الأرقام حسمتها.", category: "opponent", mood: "sarcastic", minImportance: 60, maxImportance: 85, target: "opponent" },
    { text: "قراءة سليمة منك.", category: "partner", mood: "calm", minImportance: 30, maxImportance: 55, target: "partner" },
    { text: "غلط بالحسبة.", category: "mistake", mood: "serious", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "غير متوقع.", category: "surprise", mood: "calm", minImportance: 35, maxImportance: 60, target: "table" },
    { text: "نتيجة منطقية.", category: "success", mood: "calm", minImportance: 45, maxImportance: 70, target: "table" },
    { text: "الواقع يفرض نفسه.", category: "failure", mood: "serious", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "متوقعة.", category: "trick", mood: "calm", minImportance: 15, maxImportance: 50, target: "table" },
    { text: "القص كان ضروري.", category: "trump", mood: "calm", minImportance: 30, maxImportance: 65, target: "table" },
    { text: "الحسبة بتسمح.", category: "contract", mood: "calm", minImportance: 30, maxImportance: 65, target: "partner", stance: "bidder-live" },
    { text: "الحسابات حسمتها.", category: "contract", mood: "serious", minImportance: 65, maxImportance: 95, target: "opponent", stance: "defender-broken" },
    { text: "صحيح.", category: "humor", mood: "calm", minImportance: 10, maxImportance: 70, target: "table", intent: "AGREE", replyTo: ["humor", "surprise", "social", "success", "partner", "contract"] },
    { text: "الحظ للضعفاء.", category: "opponent", mood: "serious", minImportance: 15, maxImportance: 60, target: "opponent", intent: "DEFEND", replyTo: ["teasing", "opponent"] },
    { text: "واضح.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "ملاحَظ.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "طيب.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "partner" },
    { text: "متوقعة بالضبط.", category: "trick", mood: "calm", minImportance: 15, maxImportance: 50, target: "table" },
    { text: "تصرف سليم.", category: "partner", mood: "calm", minImportance: 25, maxImportance: 60, target: "partner" },
    { text: "وفق الخطة.", category: "success", mood: "calm", minImportance: 45, maxImportance: 75, target: "table" },
    { text: "طريفة.", category: "humor", mood: "calm", minImportance: 15, maxImportance: 45, target: "table" },
    { text: "الحظ ما بيدوم.", category: "teasing", mood: "sarcastic", minImportance: 30, maxImportance: 60, target: "opponent" },
  ],
  humam: [
    { text: "{name}، قتلتني ضحك 😂", category: "humor", mood: "playful", minImportance: 15, maxImportance: 50, emoji: "😂", target: "partner" },
    { text: "والله قوية! 😂", category: "humor", mood: "excited", minImportance: 25, maxImportance: 55, emoji: "😂", target: "table" },
    { text: "أوف أوف أوف!", category: "humor", mood: "excited", minImportance: 20, maxImportance: 50, target: "table" },
    { text: "مفكر حالك فزت؟ 😂", category: "teasing", mood: "teasing", minImportance: 45, maxImportance: 75, emoji: "😂", target: "opponent" },
    { text: "إنت قدها!", category: "partner", mood: "excited", minImportance: 40, maxImportance: 70, target: "partner" },
    { text: "غلطتي، عليّ!", category: "mistake", mood: "frustrated", minImportance: 25, maxImportance: 55, target: "self" },
    { text: "أيووووه!", category: "surprise", mood: "excited", minImportance: 45, maxImportance: 75, target: "table" },
    { text: "النصر إلنا!", category: "success", mood: "excited", minImportance: 55, maxImportance: 85, target: "table" },
    { text: "وحش يا {name}! 🔥", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "🔥", target: "table" },
    { text: "راحت علينا!", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "هيك بنلعب! 🔥", category: "trick", mood: "excited", minImportance: 20, maxImportance: 60, emoji: "🔥", target: "table" },
    { text: "كبة ولا أروع! 🔥", category: "trump", mood: "excited", minImportance: 30, maxImportance: 65, emoji: "🔥", target: "table" },
    { text: "قدها يا بطل! 💪", category: "contract", mood: "excited", minImportance: 30, maxImportance: 65, emoji: "💪", target: "partner", stance: "bidder-live" },
    { text: "انكسر! 🔥", category: "contract", mood: "excited", minImportance: 65, maxImportance: 95, emoji: "🔥", target: "opponent", stance: "defender-broken" },
    { text: "راحت عليكو.", category: "opponent", mood: "teasing", minImportance: 55, maxImportance: 80, target: "opponent" },
    { text: "هههه يا {name} 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "ههههه والله 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "هيك الشغل! 🔥", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "🔥", target: "partner" },
    { text: "قدها يا {name}! 🔥", category: "partner", mood: "excited", minImportance: 30, maxImportance: 70, emoji: "🔥", target: "partner" },
    { text: "مين المحظوظ هسا؟ 😂", category: "teasing", mood: "teasing", minImportance: 20, maxImportance: 75, emoji: "😂", target: "opponent", intent: "TEASE_BACK", replyTo: ["teasing", "opponent"] },
    { text: "ههههه قوية 😂", category: "humor", mood: "playful", minImportance: 15, maxImportance: 60, emoji: "😂", target: "table", intent: "LAUGH", replyTo: ["humor", "teasing", "surprise", "success", "contract"] },
    { text: "وحش! 🔥", category: "partner", mood: "excited", minImportance: 30, maxImportance: 75, emoji: "🔥", target: "partner", intent: "PRAISE", replyTo: ["success", "partner"] },
    { text: "ولا يهمك يا وحش!", category: "partner", mood: "excited", minImportance: 20, maxImportance: 60, target: "partner", intent: "ENCOURAGE", replyTo: ["failure", "mistake"] },
    { text: "قلتلك رح تصير! 😂", category: "humor", mood: "excited", minImportance: 40, maxImportance: 70, emoji: "😂", target: "table", isCallback: true },
    { text: "ولا أحلى! 🔥", category: "trick", mood: "excited", minImportance: 20, maxImportance: 60, emoji: "🔥", target: "table" },
    { text: "محدش قدنا! 🔥", category: "success", mood: "excited", minImportance: 50, maxImportance: 85, emoji: "🔥", target: "table" },
  ],
};

/**
 * مكتبة الشخصية الكاملة — السياقية الجديدة فقط (Phase G: بلا قديم).
 * invariant: لا سطر قديم يصل للمخرج عبر هذه الدالة أبدًا.
 */
export function getPersonaLibrary(personaId?: AiPersonaId | string): DialogueLine[] {
  const key = personaId ? String(personaId).toLowerCase() : "walid";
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
  const key = personaId ? String(personaId).toLowerCase() : "walid";
  return PERSONALITY_PROFILES[key] ?? PERSONALITY_PROFILES.walid;
}

/** عتبة الكلام من تردد الشخصية: الثرثار يتكلم بسهولة، المتحفظ يحتاج حدثًا أكبر. */
export function speechThresholdFor(profile: PersonalityProfile): number {
  return 44 - profile.chatFrequency * 2;
}
