import type { AiPersonaId, MatchState, ResolvedTrick, Seat } from "./types";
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

const PERSONA_LINES: Record<string, {
  trumpWin: string[];
  partnerCheer: string[];
  highCardWin: string[];
  breakContract: string[];
  opponentCutReaction: string[];
  highBid: string[];
  generalCheer: string[];
  losingTrick: string[];
  losingPartnerCheer: string[];
  crisisCheer: string[];
}> = {
  walid: {
    trumpWin: ["كفو يا فريقنا!", "طرنيب على أصوله!", "اللطشة بالجيبة!"],
    partnerCheer: ["أحلى لعب يا شريك!", "كفو والله، معك للآخر!", "ملعوبة بالمسطرة يا بطل!"],
    highCardWin: ["حكم من أول يد!", "كبير يا فريقنا!", "الساحة إلنا"],
    breakContract: ["انكسر طلبهم، الحمد لله!", "قلت لك ما بتمشي علينا!", "التركيز جاب نتيجة!"],
    opponentCutReaction: ["معوضة يا شريك، الجايات أكتر!", "ولا يهمك، عنا غيرها!"],
    highBid: ["قدها وقدود يا شريكنا!", "معك وسندك!"],
    generalCheer: ["اللعب ماشي صح", "يعطيكو العافية!"],
    losingTrick: ["الطلب راح، بس بنكمل للآخر.", "ع الأقل نقلل الفارق.", "معوضة بالجايات، المهم ما نستسلم.", "مش مشكلة، الجاية إلنا."],
    losingPartnerCheer: ["معوضة بالجايات يا شريك، ما قصرت.", "ع الأقل نقلل الخسارة يا بطل.", "ولا يهمك يا شريك، الجاية إلنا."],
    crisisCheer: ["الوضع صعب، كل ورقة بحسابها!", "ما في مجال للغلط هسا!", "ركز يا شريك، بدنا كل لطشة!"]
  },
  jihad: {
    trumpWin: ["هات اللي عندك!", "الساحة إلنا اليوم!", "ما في تراجع!"],
    partnerCheer: ["كفو يا وحش!", "اضغط وما عليك!", "هاد اللعب اللي بيفرّح!"],
    highCardWin: ["ضربة معلم!", "الورقة العالية بتحكم!", "من الأول ضغط!"],
    breakContract: ["كسرنا طلبهم بالضغط!", "قلتلكو ما بتفوزوا!", "الطرنيب لعبتنا!"],
    opponentCutReaction: ["عادي، الحساب باللطشة الجاية!", "ما بتخوفونا!"],
    highBid: ["هاد الطلب اللي بيرفع الراس!", "مغامرة بتستاهل!"],
    generalCheer: ["الضغط مستمر!", "يلا ع اللطشة الجاية!"],
    losingTrick: ["الخسارة بتقهر! بس ما بنستسلم.", "راحت هالجولة، بس الحساب بالجاية!", "خطفنا لطشة متأخرة، معوضة!", "الجاية الرد رح يكون قاسي!"],
    losingPartnerCheer: ["كفو يا وحش، المهم ما يشمتوا فينا!", "خلص وقت التعويض، بس بنردها!", "ولا يهمك يا شريك، الوعد بالجاية!"],
    crisisCheer: ["لازم نوكل كل اللطشات الجاية غصب!", "قاتل على كل ورقة، ما في تراجع!", "الضغط للآخر نفس!"]
  },
  layaan: {
    trumpWin: ["محسوبة بالملّي.", "الهدوء بيكسب.", "كل ورقة بمكانها."],
    partnerCheer: ["لعب هادي وذكي.", "اختيار موفق يا شريك.", "شوي شوي نحو الهدف."],
    highCardWin: ["حسبة دقيقة.", "المضمون أول.", "زي ما توقعت."],
    breakContract: ["انكسر عقدهم، بس الحذر واجب.", "الخطة زبطت تمام."],
    opponentCutReaction: ["عادي، لسه بأمان.", "الورق الباقي بيكفي."],
    highBid: ["طلب محسوب، ركز منيح."],
    generalCheer: ["الثبات أهم شي.", "منيح، بنكمل هيك."],
    losingTrick: ["خلصت ضدهم، بننهي بهدوء.", "الحسابات خذلتنا هالجولة.", "بنركز ع تقليص الفارق.", "غلطة تقدير كلفتنا كتير."],
    losingPartnerCheer: ["لعبت اللي عليك يا شريك، الحسبة ما كملت.", "تقليص الخسارة قرار صح.", "بنشوف الغلط للجاية."],
    crisisCheer: ["ما في مجال للغلط، كل ورقة مصيرية.", "تركيز كامل، أي هفوة بتكلفنا.", "الحسبة هلأ ع الشعرة."]
  },
  hassan: {
    trumpWin: ["مش متوقعة صح؟", "المفاجآت لسه ما خلصت!", "الخطة ماشية تمام."],
    partnerCheer: ["حركة لعيب يا شريك!", "لخبطت حساباتهم صح!", "يسلم إيديك!"],
    highCardWin: ["مباغتة ع السريع!", "بقرا ورقكو ورقة ورقة.", "ما انتبهتولها؟"],
    breakContract: ["ضاع الطلب من بين إيديكو!", "فخ مرتب وناجح!"],
    opponentCutReaction: ["حلوة، بس الجاي أصعب!", "لسه في ورق متخبي."],
    highBid: ["جريئة وفيها خبث!", "بنشوف كيف رح تمشي."],
    generalCheer: ["الخطة شغالة مية بالمية", "اللعبة صارت أحلى!"],
    losingTrick: ["راحت! بس ما بنطلع بإيد فاضية.", "صادونا هالمرة، بس اللعبة ما خلصت!", "كسرونا، بس الجاية غير!", "ع الأقل خطفنا كم ورقة منهم!"],
    losingPartnerCheer: ["حلوة ولو متأخرة يا شريك!", "يلا معوضة، ضيعنا الطلب بس ما ضيعنا الروح!", "المرة الجاية بنسحبهم ع فخ أكبر!"],
    crisisCheer: ["اللعبة ع الحافة! وقت المفاجآت.", "فخ أخير أو بتضيع الجولة!", "يلا نقلب الطاولة عليهم!"]
  },
  rania: {
    trumpWin: ["وقعتوا بالفخ!", "الصبر مفتاح اللطشة.", "كنت بستنى هاللحظة."],
    partnerCheer: ["صبرك جاب نتيجة يا شريك!", "ملعوبة بذكاء وهدوء.", "اختيار موفق!"],
    highCardWin: ["استدراج نظيف.", "الورقة بالوقت الصح.", "الانتظار جاب فايدة."],
    breakContract: ["انكسر طلبهم زي ما خططنا.", "الصياد بيعرف وينتا يرمي شبكته."],
    opponentCutReaction: ["استعجلوا بورقهم، هاد لصالحنا."],
    highBid: ["مزايدة ذكية، مع بعض للآخر."],
    generalCheer: ["الهدوء بيجيب اللطشات.", "خطوة موفقة."],
    losingTrick: ["صعبة هالجولة، الحظ ما كان معنا.", "خلص وقت التعويض، بنركز بالجاي.", "بنحاول ننقذ اللي بنقدر عليه.", "الجاية بدها حذر أكتر."],
    losingPartnerCheer: ["ما قصرت يا شريك، الجايات أكتر.", "صبرنا ما كفى هالمرة، معوضة.", "بنتعلم للجولة الجاية."],
    crisisCheer: ["لحظة حاسمة، خلص الانتظار والتركيز مية بالمية.", "كل ورقة محسوبة بدقة الصائغ.", "ما في مجال لأي تردد!"]
  },
  abdulsalam: {
    trumpWin: ["كل شي تحت السيطرة.", "الطاولة مكشوفة قدامي.", "ورقة بوقتها المناسب."],
    partnerCheer: ["قراءة صحيحة للطاولة يا شريك.", "تقدير سليم.", "لعب رزين وموزون."],
    highCardWin: ["مسيطر ع مسار اللعب.", "مع الحسبة الدقيقة ما في مفاجآت."],
    breakContract: ["الأرقام ما بتكذب، انكسر الطلب.", "انحسمت بتدبير منيح."],
    opponentCutReaction: ["حركة متوقعة، وعنا البديل."],
    highBid: ["طلب مبني ع أساس متين."],
    generalCheer: ["المباراة ماشية زي ما رسمناها.", "المهم نكمل هيك."],
    losingTrick: ["الحسبة ما كانت لصالحنا هالجولة.", "خلص وقت التصحيح، العبرة بالجاي.", "فوز مستحق إلهم، وعلينا نراجع الخطة.", "هلأ الهدف تقليل الخسارة."],
    losingPartnerCheer: ["حاولت منيح يا شريك، بس الحظوظ خلصت.", "المهم نحافظ ع التوازن رغم الخسارة.", "درس منيح للجولة الجاية."],
    crisisCheer: ["الموقف صعب كتير، الأرقام ضاغطتنا.", "الحسبة ما بتحتمل تهاون هلأ.", "تركيز كامل لننقذ العقد."]
  },
  humam: {
    trumpWin: ["يا طرنيب يا بلاش!", "مين بيتحادنا؟", "الساحة بدها أهلها!"],
    partnerCheer: ["كفووو يا بطل!", "هيك اللعب ولا بلاش!", "طايرين للهدف!"],
    highCardWin: ["ضربة قاضية!", "كبير من يومك يا فريقنا!", "القمة إلنا!"],
    breakContract: ["كبسناهم كبسة العمر!", "انكسر طلبهم ع الآخر!"],
    opponentCutReaction: ["خليهم يفرحوا شوي، الضربة الجاية أقوى!"],
    highBid: ["هاد اللعب الحماسي اللي بيعجبني!", "رايحين نكبسهم إن شاء الله!"],
    generalCheer: ["الحماس ع الآخر!", "ما بنرحم ع الطاولة!"],
    losingTrick: ["يا حسافة! طار الطلب من إيدينا!", "خسارة بتقهر، بس راجعينلهم!", "ما توقعتها تضيع هيك! معوضة.", "راحت الجولة، بس الحرب ما خلصت!"],
    losingPartnerCheer: ["وحش يا شريك ولو فات الأوان!", "راحت علينا هالجولة، بس معوضينها بالجايات!", "ولا يهمك يا بطل، راسك مرفوع!"],
    crisisCheer: ["يا لطيف! ع الحافة تمام، شدوا الحيل!", "كلنا فدا اللطشة الجاية!", "مغامرة الموت أو النصر، يلااا!"]
  },
};

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function getPersonaLines(personaId?: AiPersonaId | string) {
  const key = personaId ? String(personaId).toLowerCase() : "walid";
  return PERSONA_LINES[key] ?? PERSONA_LINES.walid;
}

/**
 * يحلل اللطش المحسوم للتو ويحدد ما إذا كان يستحق رداً أو تعليقاً حوارياً من اللاعب الفائز أو شريكه.
 */
export function getTrickComment(
  state: MatchState,
  lastTrick: ResolvedTrick
): PersonaReaction | null {
  const winnerId = lastTrick.winnerId;
  const winnerPlayer = state.players[winnerId];
  if (!winnerPlayer) return null;

  const winnerTeam = teamOf(winnerId);
  const trump = state.bidding.trumpSuit;
  const winningPlay = lastTrick.plays.find((p) => p.playerId === winnerId);
  if (!winningPlay) return null;

  const wasTrumped = trump && winningPlay.card.suit === trump && lastTrick.leadSuit !== trump;
  const isHighAce = winningPlay.card.rank === 14;

  const status = getRoundTeamStatus(state, winnerTeam);

  // هل كُسر طلب الخصم بهذه اللطش تحديداً؟
  const bidderTeam = state.bidding.highestBidder !== null ? teamOf(state.bidding.highestBidder) : null;
  const neededToBreak = 14 - (state.bidding.highestBid ?? 7);
  const isJustBroken =
    bidderTeam !== null &&
    winnerTeam !== bidderTeam &&
    state.tricksWon[winnerTeam] === neededToBreak;

  // إذا فاز لاعب الذكاء الاصطناعي باللطش
  if (winnerPlayer.personaId) {
    const lines = getPersonaLines(winnerPlayer.personaId);

    // أ) إذا كُسر العقد للتو
    if (isJustBroken) {
      return { playerId: winnerId, text: pickRandom(lines.breakContract), emoji: "🎯" };
    }

    // ب) إذا كان فريق اللاعب في وضع خسارة محقق (عقدهم مكسور أو الخصم حقق طلبه)
    // لا يظهر فقاعات حماسية أو وكأنه مسيطر، بل تعليق واقعي يناسب وضع الخسارة
    if (status.isTeamLosingRound) {
      if (Math.random() < 0.75) {
        return { playerId: winnerId, text: pickRandom(lines.losingTrick), emoji: "💔" };
      }
      return null;
    }

    // ج) إذا كان الفريق في وضع حرج (أزمة)
    if (status.isTeamInCrisis) {
      if (Math.random() < 0.7) {
        return { playerId: winnerId, text: pickRandom(lines.crisisCheer), emoji: "⚡" };
      }
      return null;
    }

    // د) في الوضع الطبيعي أو الفائز:
    if (wasTrumped) {
      return { playerId: winnerId, text: pickRandom(lines.trumpWin), emoji: "🔥" };
    }
    if (isHighAce) {
      return { playerId: winnerId, text: pickRandom(lines.highCardWin), emoji: "👑" };
    }
    // فرصة 40% لتعليق عام عند الفوز
    if (Math.random() < 0.4) {
      return { playerId: winnerId, text: pickRandom(lines.generalCheer), emoji: "👏" };
    }
  }

  // إذا كان الفائز هو اللاعب البشري (seat 0)، فإن شريكه (seat 2) يعلق:
  if (winnerId === 0) {
    const partner = state.players[2];
    if (partner && partner.personaId) {
      const partnerLines = getPersonaLines(partner.personaId);
      if (status.isTeamLosingRound) {
        if (Math.random() < 0.6) {
          return { playerId: 2, text: pickRandom(partnerLines.losingPartnerCheer), emoji: "🤝" };
        }
      } else if (status.isTeamInCrisis) {
        if (Math.random() < 0.65) {
          return { playerId: 2, text: pickRandom(partnerLines.crisisCheer), emoji: "⚡" };
        }
      } else if (wasTrumped || isHighAce || Math.random() < 0.35) {
        return { playerId: 2, text: pickRandom(partnerLines.partnerCheer), emoji: "👏" };
      }
    }
  }

  // إذا كان اللطش قاطعاً بالطرنيب ضد الفريق الآخر، فرصة لرد فعل سريع من الخصم
  if (wasTrumped && Math.random() < 0.25) {
    const opponentSeat = winnerTeam === 0 ? (Math.random() < 0.5 ? 1 : 3) : 2;
    const opponent = state.players[opponentSeat];
    if (opponent && opponent.personaId) {
      const oppStatus = getRoundTeamStatus(state, teamOf(opponentSeat));
      const opponentLines = getPersonaLines(opponent.personaId);
      if (oppStatus.isTeamLosingRound) {
        return { playerId: opponentSeat, text: pickRandom(opponentLines.losingTrick), emoji: "😓" };
      }
      return { playerId: opponentSeat, text: pickRandom(opponentLines.opponentCutReaction), emoji: "👀" };
    }
  }

  return null;
}

/**
 * تعليق شريك أو خصم عند تقديم مزايدة عالية في بداية الجولة.
 */
export function getBiddingComment(
  bidderId: Seat,
  bid: number,
  state: MatchState
): PersonaReaction | null {
  if (bid < 9) return null;
  const bidderTeam = teamOf(bidderId);
  // شريك الطالب يعلق
  const partnerSeat = bidderTeam === 0 ? (bidderId === 0 ? 2 : 0) : (bidderId === 1 ? 3 : 1);
  const partner = state.players[partnerSeat];
  if (partner && partner.personaId) {
    const lines = getPersonaLines(partner.personaId);
    return { playerId: partnerSeat, text: pickRandom(lines.highBid), emoji: "💪" };
  }
  return null;
}

/* =====================================================================
 * Phase D — طبقة البيانات الوصفية فوق المكتبة الأصلية.
 * النصوص الأصلية أعلاه لم تُمس إطلاقًا (تُستخدم كما هي + تبقى دوال
 * getTrickComment/getBiddingComment للتوافق). هنا نغلّف كل سطر قديم
 * ببيانات وصفية ونضيف خطوطًا جديدة للأصناف الغائبة (مرح، مشاكسة،
 * مفاجأة، اعتذار، banter) — كل شخصية بصوتها الخاص، بلا تكرار بينها.
 * ===================================================================== */

type LegacyCategory =
  | "trumpWin"
  | "partnerCheer"
  | "highCardWin"
  | "breakContract"
  | "opponentCutReaction"
  | "highBid"
  | "generalCheer"
  | "losingTrick"
  | "losingPartnerCheer"
  | "crisisCheer";

interface LegacyCategoryMeta {
  category: DialogueCategory;
  defaultMood: DialogueMood;
  minImportance: number;
  maxImportance: number;
  emoji?: string;
  target: DialogueTarget;
}

const LEGACY_CATEGORY_META: Record<LegacyCategory, LegacyCategoryMeta> = {
  trumpWin: { category: "trump", defaultMood: "excited", minImportance: 30, maxImportance: 65, emoji: "🔥", target: "table" },
  partnerCheer: { category: "partner", defaultMood: "happy", minImportance: 20, maxImportance: 55, emoji: "👏", target: "partner" },
  highCardWin: { category: "trick", defaultMood: "confident", minImportance: 20, maxImportance: 50, emoji: "👑", target: "table" },
  breakContract: { category: "contract", defaultMood: "excited", minImportance: 70, maxImportance: 95, emoji: "🎯", target: "opponent" },
  opponentCutReaction: { category: "opponent", defaultMood: "calm", minImportance: 25, maxImportance: 55, emoji: "👀", target: "opponent" },
  highBid: { category: "contract", defaultMood: "confident", minImportance: 30, maxImportance: 60, emoji: "💪", target: "partner" },
  generalCheer: { category: "success", defaultMood: "happy", minImportance: 10, maxImportance: 40, emoji: "👏", target: "table" },
  losingTrick: { category: "failure", defaultMood: "frustrated", minImportance: 20, maxImportance: 60, emoji: "💔", target: "self" },
  losingPartnerCheer: { category: "partner", defaultMood: "calm", minImportance: 20, maxImportance: 55, emoji: "🤝", target: "partner" },
  crisisCheer: { category: "contract", defaultMood: "serious", minImportance: 55, maxImportance: 85, emoji: "⚡", target: "partner" },
};

/** مزاج كل شخصية لكل فئة قديمة — يحفظ الجادين جادين والمرحين مرحين. */
const PERSONA_MOOD_STYLE: Record<string, Partial<Record<LegacyCategory, DialogueMood>>> = {
  walid: { crisisCheer: "serious" },
  jihad: { partnerCheer: "excited", generalCheer: "excited", opponentCutReaction: "confident", crisisCheer: "excited" },
  layaan: {
    trumpWin: "calm", partnerCheer: "calm", highCardWin: "calm", breakContract: "calm",
    generalCheer: "calm", losingTrick: "serious", losingPartnerCheer: "calm", crisisCheer: "serious",
  },
  hassan: { trumpWin: "playful", partnerCheer: "playful", opponentCutReaction: "playful", generalCheer: "playful" },
  rania: { trumpWin: "confident", partnerCheer: "calm", generalCheer: "calm", crisisCheer: "serious" },
  abdulsalam: {
    trumpWin: "calm", partnerCheer: "calm", highCardWin: "calm", breakContract: "serious",
    generalCheer: "calm", losingTrick: "serious", losingPartnerCheer: "calm", crisisCheer: "serious",
  },
  humam: { partnerCheer: "excited", generalCheer: "excited", opponentCutReaction: "excited", highBid: "excited" },
};

function moodFor(personaId: string, legacy: LegacyCategory): DialogueMood {
  return PERSONA_MOOD_STYLE[personaId]?.[legacy] ?? LEGACY_CATEGORY_META[legacy].defaultMood;
}

/** الخطوط الجديدة: مرصودة للأصناف الغائبة، بصوت كل شخصية، بلا تكرار بينها. */
const NEW_DIALOGUE_LINES: Record<string, DialogueLine[]> = {
  walid: [
    { text: "هههه، ما توقعتها منك 😂", category: "humor", mood: "playful", minImportance: 20, maxImportance: 50, emoji: "😂", target: "table" },
    { text: "على مهلك يا بطل 😂", category: "teasing", mood: "playful", minImportance: 25, maxImportance: 55, emoji: "😂", target: "opponent" },
    { text: "هيك بعرفك.", category: "partner", mood: "happy", minImportance: 30, maxImportance: 60, target: "partner" },
    { text: "تمام عليك.", category: "partner", mood: "calm", minImportance: 15, maxImportance: 45, target: "partner" },
    { text: "ما انتبهتلها.", category: "mistake", mood: "calm", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "أوووه 😳", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 70, emoji: "😳", target: "table" },
    { text: "يا سلام 😄", category: "success", mood: "happy", minImportance: 50, maxImportance: 80, emoji: "😄", target: "table" },
    { text: "ما توفقنا.", category: "failure", mood: "calm", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "هاي إلنا 😏", category: "opponent", mood: "teasing", minImportance: 40, maxImportance: 70, emoji: "😏", target: "opponent" },
    { text: "هههه، ضحكتني 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "معك يا {name} 👏", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "👏", target: "partner" },
    { text: "معك يا وحش 👏", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "👏", target: "partner" },
    { text: "{name}، هيك بعرفك 👏", category: "partner", mood: "happy", minImportance: 30, maxImportance: 60, emoji: "👏", target: "partner" },
    { text: "خلص، إلك هاي 😅", category: "teasing", mood: "playful", minImportance: 15, maxImportance: 60, emoji: "😅", target: "opponent", intent: "DEFEND", replyTo: ["teasing", "opponent"] },
    { text: "لعيب والله 👏", category: "partner", mood: "happy", minImportance: 30, maxImportance: 70, emoji: "👏", target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
  ],
  jihad: [
    { text: "يا رجل!", category: "humor", mood: "excited", minImportance: 20, maxImportance: 50, target: "table" },
    { text: "مفكرها سهلة؟", category: "teasing", mood: "teasing", minImportance: 40, maxImportance: 70, target: "opponent" },
    { text: "شايف حالك اليوم؟ 😂", category: "teasing", mood: "playful", minImportance: 45, maxImportance: 75, emoji: "😂", target: "opponent" },
    { text: "أنقذتنا.", category: "partner", mood: "happy", minImportance: 40, maxImportance: 70, target: "partner" },
    { text: "أنا شو عملت؟ 😂", category: "mistake", mood: "surprised", minImportance: 20, maxImportance: 55, emoji: "😂", target: "self" },
    { text: "يا ساتر!", category: "surprise", mood: "surprised", minImportance: 40, maxImportance: 70, target: "table" },
    { text: "هيك اللعب!", category: "success", mood: "excited", minImportance: 55, maxImportance: 85, target: "table" },
    { text: "يا خسارة.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "شكلك ما حسبتها.", category: "opponent", mood: "sarcastic", minImportance: 40, maxImportance: 70, target: "opponent" },
    { text: "إنت اللي محظوظ، مش أنا 😂", category: "teasing", mood: "teasing", minImportance: 20, maxImportance: 75, emoji: "😂", target: "opponent", intent: "TEASE_BACK", replyTo: ["teasing", "opponent"] },
    { text: "استنى الدور الجاي 😏", category: "teasing", mood: "confident", minImportance: 30, maxImportance: 75, emoji: "😏", target: "opponent", intent: "CHALLENGE", replyTo: ["teasing", "opponent", "surprise"] },
    { text: "لعيب! كمل هيك.", category: "partner", mood: "excited", minImportance: 20, maxImportance: 70, target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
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
    { text: "واضح إنك كنت مخبيها.", category: "opponent", mood: "calm", minImportance: 40, maxImportance: 65, target: "opponent" },
    { text: "هه، ماشي.", category: "humor", mood: "calm", minImportance: 10, maxImportance: 60, target: "table", intent: "AGREE", replyTo: ["humor", "surprise", "social"] },
    { text: "صح.", category: "partner", mood: "calm", minImportance: 10, maxImportance: 70, target: "partner", intent: "AGREE", replyTo: ["success", "partner", "contract"] },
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
    { text: "خلصناها.", category: "success", mood: "confident", minImportance: 50, maxImportance: 80, target: "table" },
    { text: "هاي وجعت.", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "هههههه 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "يا ساتر عليك يا {name} 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "partner" },
    { text: "يا ساتر عليك 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "partner" },
    { text: "محظوظ؟ شوف ورقك الأول 😏", category: "teasing", mood: "teasing", minImportance: 20, maxImportance: 75, emoji: "😏", target: "opponent", intent: "TEASE_BACK", replyTo: ["teasing", "opponent"] },
    { text: "هههه، قوية 😂", category: "humor", mood: "playful", minImportance: 15, maxImportance: 60, emoji: "😂", target: "table", intent: "LAUGH", replyTo: ["humor", "surprise", "social", "success", "contract"] },
    { text: "كفو، كمّل هيك 😂", category: "partner", mood: "playful", minImportance: 25, maxImportance: 70, emoji: "😂", target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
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
    { text: "حلوة 😄", category: "partner", mood: "happy", minImportance: 20, maxImportance: 70, emoji: "😄", target: "partner", intent: "PRAISE", replyTo: ["success", "partner", "contract"] },
    { text: "تمام.", category: "contract", mood: "calm", minImportance: 10, maxImportance: 70, target: "table", intent: "AGREE", replyTo: ["contract", "success"] },
    { text: "ههه، فاهمة عليك 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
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
    { text: "صحيح.", category: "humor", mood: "calm", minImportance: 10, maxImportance: 70, target: "table", intent: "AGREE", replyTo: ["humor", "surprise", "social", "success", "partner", "contract"] },
    { text: "الحظ للضعفاء.", category: "opponent", mood: "serious", minImportance: 15, maxImportance: 60, target: "opponent", intent: "DEFEND", replyTo: ["teasing", "opponent"] },
    { text: "واضح.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "ملاحَظ.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "table" },
    { text: "طيب.", category: "social", mood: "calm", minImportance: 10, maxImportance: 40, target: "partner" },
  ],
  humam: [
    { text: "والله قوية! 😂", category: "humor", mood: "excited", minImportance: 25, maxImportance: 55, emoji: "😂", target: "table" },
    { text: "أوف أوف أوف!", category: "humor", mood: "excited", minImportance: 20, maxImportance: 50, target: "table" },
    { text: "مفكر حالك فزت؟ 😂", category: "teasing", mood: "teasing", minImportance: 45, maxImportance: 75, emoji: "😂", target: "opponent" },
    { text: "إنت قدها!", category: "partner", mood: "excited", minImportance: 40, maxImportance: 70, target: "partner" },
    { text: "غلطتي، عليّ!", category: "mistake", mood: "frustrated", minImportance: 25, maxImportance: 55, target: "self" },
    { text: "أيووووه!", category: "surprise", mood: "excited", minImportance: 45, maxImportance: 75, target: "table" },
    { text: "النصر إلنا!", category: "success", mood: "excited", minImportance: 55, maxImportance: 85, target: "table" },
    { text: "راحت علينا!", category: "failure", mood: "frustrated", minImportance: 20, maxImportance: 50, target: "self" },
    { text: "راحت عليكو.", category: "opponent", mood: "teasing", minImportance: 55, maxImportance: 80, target: "opponent" },
    { text: "هههه يا {name} 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "ههههه والله 😂", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "😂", target: "table" },
    { text: "هيك الشغل! 🔥", category: "social", mood: "playful", minImportance: 10, maxImportance: 40, emoji: "🔥", target: "partner" },
    { text: "قدها يا {name}! 🔥", category: "partner", mood: "excited", minImportance: 30, maxImportance: 70, emoji: "🔥", target: "partner" },
    { text: "مين المحظوظ هسا؟ 😂", category: "teasing", mood: "teasing", minImportance: 20, maxImportance: 75, emoji: "😂", target: "opponent", intent: "TEASE_BACK", replyTo: ["teasing", "opponent"] },
    { text: "ههههه قوية 😂", category: "humor", mood: "playful", minImportance: 15, maxImportance: 60, emoji: "😂", target: "table", intent: "LAUGH", replyTo: ["humor", "teasing", "surprise", "success", "contract"] },
    { text: "وحش! 🔥", category: "partner", mood: "excited", minImportance: 30, maxImportance: 75, emoji: "🔥", target: "partner", intent: "PRAISE", replyTo: ["success", "partner"] },
  ],
};

/**
 * مكتبة الشخصية الكاملة: كل سطر قديم ببياناته + الخطوط الجديدة.
 * النصوص القديمة مطابقة حرفيًا للأصل — التغيير فقط في الغلاف.
 */
export function getPersonaLibrary(personaId?: AiPersonaId | string): DialogueLine[] {
  const key = personaId ? String(personaId).toLowerCase() : "walid";
  const raw = getPersonaLines(key);
  const library: DialogueLine[] = [];
  (Object.keys(LEGACY_CATEGORY_META) as LegacyCategory[]).forEach((legacy) => {
    const meta = LEGACY_CATEGORY_META[legacy];
    const mood = moodFor(key, legacy);
    const texts = (raw as unknown as Record<string, string[]>)[legacy] ?? [];
    texts.forEach((text) => {
      library.push({
        text,
        category: meta.category,
        mood,
        minImportance: meta.minImportance,
        maxImportance: meta.maxImportance,
        // الانضباط: الهادئ والجاد بلا إيموجي.
        emoji: mood === "calm" || mood === "serious" ? undefined : meta.emoji,
        target: meta.target,
      });
    });
  });
  const fresh = NEW_DIALOGUE_LINES[key] ?? [];
  fresh.forEach((line) => library.push({ ...line }));
  return library;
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
  return 46 - profile.chatFrequency * 2;
}
