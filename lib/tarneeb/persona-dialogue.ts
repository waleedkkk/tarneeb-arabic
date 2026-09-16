import type { AiPersonaId, MatchState, ResolvedTrick, Seat } from "./types";
import { teamOf } from "./engine";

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
    trumpWin: ["كفو يا فريقنا!", "طرنيب على أصوله!", "اللطش في الجيب!"],
    partnerCheer: ["عاش اللعب يا شريك!", "كفو والله، معك للآخر!", "ملعوبة بالمسطرة يا بطل!"],
    highCardWin: ["حكم من أول يد!", "كبير يا فريقنا!", "الساحة مفتوحة لنا"],
    breakContract: ["انكسر طلبهم، الحمد لله!", "قلت لك ما تمشي علينا!", "التركيز جاب نتيجة!"],
    opponentCutReaction: ["معوضة يا شريك، الجايات أكثر!", "ولا يهمك، عندنا غيرها!"],
    highBid: ["قدها وقدود يا شريكنا!", "معك وسندك في الطاولة!"],
    generalCheer: ["اللعب ماشي صح", "عاش الفريق!"],
    losingTrick: ["الطلب راح، لكن نكمل للنهاية بشرف.", "على الأقل نقلل الفارق.", "معوضة بالجايات، المهم ما نستسلم.", "نحفظ ماء الوجه في هالجولة."],
    losingPartnerCheer: ["معوضة بالجايات يا شريك، ما قصرت.", "على الأقل نقلل الخسارة يا بطل.", "نحفظ ماء الوجه يا شريك، الجولة الجاية لنا."],
    crisisCheer: ["الوضع حرج، لازم كل ورقة بحسابها!", "ما في مجال لأي غلطة الآن!", "ركز يا شريك، نحتاج كل لطش!"]
  },
  jihad: {
    trumpWin: ["هات اللي عندك!", "الساحة لنا اليوم!", "ما في تراجع!"],
    partnerCheer: ["كفو يا وحش!", "اضغط وما عليك!", "هذا اللعب اللي يفرّح!"],
    highCardWin: ["هجوم كاسح!", "الورقة العالية تحكم!", "من البداية ضغط!"],
    breakContract: ["كسرنا طلبهم بالضغط!", "قلت لكم ما تفوزوا!", "الطرنيب لعبتنا!"],
    opponentCutReaction: ["عادي، الحساب في اللطش الجاي!", "ما تخوفنا!"],
    highBid: ["هذا الطلب اللي يرفع الراس!", "مغامرة تستاهل!"],
    generalCheer: ["الضغط مستمر!", "يلا على اللطش التالي!"],
    losingTrick: ["الخسارة تقهر! بس ما بنستسلم.", "راحت هالجولة، لكن الحساب بالجولة الجاية!", "أخذنا لطش متأخر، معوضة!", "الجولة الجاية الرد بيكون حاسم!"],
    losingPartnerCheer: ["كفو يا وحش، المهم ما يشمتوا فينا!", "فات أوان التعويض، لكن بنردها لهم!", "ما عليه يا شريك، الوعد بالجولة الجاية!"],
    crisisCheer: ["لازم نأكل كل اللطوش الجاية غصب!", "قاتل على كل ورقة، ما في تراجع!", "الضغط مستمر للرمق الأخير!"]
  },
  layaan: {
    trumpWin: ["محسوبة بالملّي.", "الهدوء سر الفوز.", "كل ورقة بمكانها."],
    partnerCheer: ["لعب هادئ وذكي.", "اختيار ممتاز يا شريك.", "خطوة خطوة نحو الهدف."],
    highCardWin: ["حسبة دقيقة.", "الأوراق المضمونة أولاً.", "كما كان متوقعاً."],
    breakContract: ["انكسر عقدهم، الحذر واجب.", "الخطة نجحت تماماً."],
    opponentCutReaction: ["لا بأس، لازلنا في أمان.", "الأوراق المتبقية كافية."],
    highBid: ["طلب محسوب، لنركز جيداً."],
    generalCheer: ["الثبات هو الأهم.", "ممتاز، لنكمل بنفس الطريقة."],
    losingTrick: ["حُسمت النتيجة ضدهم، ننهي بهدوء.", "الحسابات خذلتنا في هذه الجولة.", "نركز على تقليص فارق النقاط.", "خطأ في التقدير كلفنا الكثير."],
    losingPartnerCheer: ["لعبت ما بوسعك يا شريك، الحسابات لم تكتمل.", "تقليص الخسائر قرار صائب.", "نحلل الخلل للجولة القادمة."],
    crisisCheer: ["هامش الخطأ صفر، كل ورقة مصيرية.", "تركيز تام، أي هفوة تعني الخسارة.", "الحسابات الآن في أضيق نطاق."]
  },
  hassan: {
    trumpWin: ["غير متوقعة صح؟", "المفاجآت لسه ما خلصت!", "الخطة ماشية تمام."],
    partnerCheer: ["حركة معلّم يا شريك!", "لخبطت حساباتهم صح!", "عاشت اليد اللي رمتها!"],
    highCardWin: ["مباغتة سريعة!", "أقرأ أوراقكم ورقة ورقة.", "ما انتبهتوا لها؟"],
    breakContract: ["ضاع الطلب من بين إيديكم!", "فخ تكتيكي ناجح!"],
    opponentCutReaction: ["حلوة، بس القادم أصعب!", "لسه في أوراق مخبية."],
    highBid: ["جريئة بس فيها دهاء!", "نشوف كيف حتمشي."],
    generalCheer: ["التكتيك شغال 100%", "اللعبة صارت أحلى!"],
    losingTrick: ["فات الفوت! بس ما نطلع بإيد فاضية.", "صادونا هالمرة، لكن اللعبة ما خلصت!", "كسرونا، بس الجولة الجاية غير!", "على الأقل أخذنا كم ورقة منهم!"],
    losingPartnerCheer: ["حركة حلوة ولو إنها متأخرة يا شريك!", "يلا معوضة، ضيعنا الطلب بس ما ضيعنا الروح!", "المرة الجاية نسحبهم فخ أكبر!"],
    crisisCheer: ["اللعبة على الحافة! وقت المفاجآت الكبيرة.", "فخ أخير أو تضيع الجولة!", "يلا نقلب الطاولة عليهم!"]
  },
  rania: {
    trumpWin: ["وقعتوا بالفخ!", "الصبر مفتاح اللطش.", "كنت أنتظر هاللحظة."],
    partnerCheer: ["صبرك جاب نتيجة يا شريك!", "ملعوبة بذكاء وهدوء.", "أحسنت الاختيار!"],
    highCardWin: ["استدراج نظيف.", "الورقة بالوقت الصح.", "الانتظار كان بفايدة."],
    breakContract: ["انكسر طلبهم كما خططنا.", "الصياد يعرف متى يرمي شبكته."],
    opponentCutReaction: ["استعجلوا بأوراقهم، هذا لصالحنا."],
    highBid: ["مزايدة ذكية، معاً حتى النهاية."],
    generalCheer: ["الهدوء يجيب اللطوش.", "خطوة ممتازة."],
    losingTrick: ["صعبة هالجولة، الحظ ما كان معنا.", "فات أوان التعويض، نركز بالقادم.", "نحاول إنقاذ ما يمكن إنقاذه.", "الجولة الجاية تحتاج حذر أكبر."],
    losingPartnerCheer: ["ما قصرت يا شريك، الجايات أكثر.", "صبرنا ما كفى هالمرة، معوضة.", "نستفيد من الدرس للجولة القادمة."],
    crisisCheer: ["لحظة حاسمة، الانتظار انتهى والتركيز 100%.", "كل ورقة محسوبة بدقة الصائغ.", "ما في مجال لأي تردد!"]
  },
  abdulsalam: {
    trumpWin: ["كل شيء تحت السيطرة.", "الطاولة مكشوفة أمامي.", "ورقة في وقتها المناسب."],
    partnerCheer: ["قراءة صحيحة للطاولة يا شريك.", "أحسنت التقدير.", "لعب رزين وموزون."],
    highCardWin: ["التحكم الكامل بمسار اللعب.", "لا مفاجآت مع الحساب الدقيق."],
    breakContract: ["الأرقام لا تكذب، انكسر الطلب.", "حُسمت بحسن التدبير."],
    opponentCutReaction: ["حركة متوقعة، ولدينا البديل."],
    highBid: ["طلب مبني على أساس متين."],
    generalCheer: ["المباراة تسير كما رُسم لها.", "المهم الاستمرار."],
    losingTrick: ["الحسابات لم تكن في صالحنا هذه الجولة.", "فات أوان تصحيح الموقف، العبرة بالقادم.", "خسارة مستحقة لهم، وعلينا مراجعة الخطة.", "تقليل الخسارة هو الهدف الآن."],
    losingPartnerCheer: ["أحسنت المحاولة يا شريك، ولكن الحظوظ نفدت.", "المحافظة على التوازن رغم الخسارة.", "درس تكتيكي للجولة القادمة."],
    crisisCheer: ["الموقف حرج للغاية، الأرقام تضغطنا.", "لا تحتمل الحسابات أي تهاون الآن.", "تركيز مطلق لإنقاذ العقد."]
  },
  humam: {
    trumpWin: ["يا طرنيب يا بلاش!", "مين يتحدانا؟", "الساحة تطلب أهلها!"],
    partnerCheer: ["كفووو يا بطل!", "هيك اللعب ولا بلاش!", "طايرين للهدف!"],
    highCardWin: ["ضربة قاضية!", "كبير من يومك يا فريقنا!", "القمة لنا!"],
    breakContract: ["كبسناهم كبسة العمر!", "انكسر طلبهم بالكامل!"],
    opponentCutReaction: ["خليهم يفرحوا شوي، الضربة الجاية أقوى!"],
    highBid: ["هذا اللعب الحماسي اللي يعجبني!", "رايحين للكبوت إن شاء الله!"],
    generalCheer: ["الحماس في أقصاه!", "ما نرحم على الطاولة!"],
    losingTrick: ["يا حسافة! طار الطلب من إيدينا!", "خسارة تقهر، لكن راجعين لهم!", "ما توقعتها تضيع كذا! معوضة.", "راحت الجولة، لكن الحرب ما انتهت!"],
    losingPartnerCheer: ["وحش يا شريك ولو إنه فات الأوان!", "راحت علينا هالجولة، بس معوضينها بالجايات!", "ولا يهمك يا بطل، راسك مرفوع!"],
    crisisCheer: ["يا لطيف! على الحافة تماماً، شدوا الحيل!", "كلنا فدا اللطش الجاي!", "مغامرة الموت أو النصر، يلااا!"]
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
