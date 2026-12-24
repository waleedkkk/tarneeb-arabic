/**
 * الأنواع المشتركة لنظام الحوار (Chat Director).
 * طبقة خالصة بلا اعتماديات تشغيل — تعمل محليًا بالكامل.
 */

import type { Seat, Suit } from "./types";

export type DialogueCategory =
  | "greeting"
  | "bid"
  | "trick"
  | "trump"
  | "success"
  | "failure"
  | "surprise"
  | "teasing"
  | "humor"
  | "partner"
  | "opponent"
  | "mistake"
  | "contract"
  | "round"
  | "match"
  | "social";

export type DialogueMood =
  | "calm"
  | "happy"
  | "excited"
  | "surprised"
  | "teasing"
  | "sarcastic"
  | "frustrated"
  | "confident"
  | "playful"
  | "serious";

export type DialogueTarget = "self" | "partner" | "opponent" | "table" | "none";

/** نية الرد — كيف يرد المتكلم على الكلام السابق (يُشتق حتميًا، بلا تخمين). */
export type DialogueIntent =
  | "TEASE"
  | "TEASE_BACK"
  | "LAUGH"
  | "PRAISE"
  | "CHALLENGE"
  | "DEFEND"
  | "AGREE"
  | "REMARK"
  | "ENCOURAGE"
  | "IGNORE";

export interface DialogueLine {
  text: string;
  category: DialogueCategory;
  mood: DialogueMood;
  /** نطاق الأهمية الذي تصلح له الجملة (0-100). */
  minImportance: number;
  maxImportance: number;
  emoji?: string;
  target: DialogueTarget;
  /**
   * نية السطر (لخطوط الرد فقط). سطر بنية محددة لا يُختار أبدًا كتعليق
   * لعب مباشر — فقط كرد سياقي — وسطر بلا نية لا يُختار كرد أبدًا.
   */
  intent?: DialogueIntent;
  /** فئات الكلام السابق التي يصلح هذا السطر ردًا عليها (مع intent). */
  replyTo?: DialogueCategory[];
  /**
   * سطر استدعاء (callback): لا يُختار إلا وذاكرة موضوع حديثة نشطة —
   * إحساس بأن البوتات تتذكر الكلام القريب.
   */
  isCallback?: true;
  /**
   * منظور العقد (اختياري — لسطور الضمائر فقط مثل «طلبك/طلبهم»):
   * - bidder-live: المتكلم من فريق الطالب والعقد حي (يُحتفل بطلبنا).
   * - bidder-target-live: المخاطَب هو صاحب الطلب والعقد حي (يُحيَّا طلبه).
   * - defender-broken: المتكلم من الفريق المدافع والعقد مكسور (شماتة مستحقة).
   * سطر موسوم بلا سياق مطابق يُستبعد دائمًا — لا تخمين للضمير.
   */
  stance?: "bidder-live" | "bidder-target-live" | "defender-broken";
  /**
   * شروط وقائعية للسطر (تُفرض عند توفر حقائق اللطشة فقط — مسار الافتتاحية):
   * - trumpCut: يدعي قطعًا بالحكم (قطعناها/انقصّت) — يتطلب قطعًا فعليًا.
   * - winnerTeam: يدعي الفوز/الملكية (هاي إلنا/الكبة إلنا/مديح) — للفائز فقط.
   * - loserTeam: صوت الضحية (انقصّت) — للخاسر بالقطع فقط.
   * سطر مشروط بلا حقائق مطابقة يُستبعد (صمت) — لا ادعاء كاذب.
   */
  requires?: {
    trumpCut?: boolean;
    trumpSuit?: Suit;
    winnerTeam?: boolean;
    loserTeam?: boolean;
    /** يتطلب عقدًا حيًا (غير مكسور وغير محقق بعد) للوعود المتعلقة ببقية الجولة. */
    contractLive?: boolean;
    /** الحد الأدنى للطشات المتبقية لتصديق سطر يعد بالتعويض أو بداية الجولة. */
    minTricksRemaining?: number;
  };
  /**
   * سماح نادر للروح الرياضية: مديح يُقال للخصم عند لعبة استثنائية فعلًا
   * فقط (notablePlay) وبميزانية مباراة محدودة — لا spam. بلا الميزانية
   * يُشترط requires.winnerTeam بصرامة.
   */
  allowCrossTeamGrace?: boolean;
}

export type ChatLevel = "LOW" | "NORMAL" | "HIGH" | "EPIC";

export interface PersonalityProfile {
  humor: number;
  teasing: number;
  seriousness: number;
  excitement: number;
  sarcasm: number;
  emotionality: number;
  /** 0-10: كلما ارتفع انخفضت عتبة الكلام. */
  chatFrequency: number;
  preferredCategories: DialogueCategory[];
}

export interface ChatContext {
  trickNumber: number;
  totalTricksWon: number;
  tricksRemaining: number;
  scores: { team0: number; team1: number };
  contract: {
    bidderTeam: 0 | 1;
    target: number;
    bidderTricks: number;
    defenderTricks: number;
    broken: boolean;
    fulfilled: boolean;
  } | null;
  trick: {
    winnerSeat: Seat;
    wasTrumpCut: boolean;
    wasUnexpectedCut: boolean;
    highCardCaptured: boolean;
    winnerIsHuman: boolean;
    /** قطع الخصم لعقد الطالب — حقيقة مرصودة من الحالة، لا استنتاج نية. */
    stolenByOpponent?: boolean;
    /**
     * انتقالية الكسر (حدث لا حالة): ص true فقط في لمّة الانتقال
     * (قبلها غير مكسور، بعدها مكسور). تُحسب من فرق اللمّة الأخيرة —
     * بلا ذاكرة، حتمية. للمكافأة لمرة واحدة (لا +60 مستمر).
     */
    justBroken?: boolean;
    /** مقعد AI ارتكب خطأً وقائعيًا باللطشة (خسارة آص/شايب بالقص أو هدر حكم عالٍ). */
    mistakeSeat?: Seat | null;
  };
  /**
   * حدث اجتماعي (إيموجي اللاعب) — مستقل عن اللمّة. يُملأ فقط في هذا المسار،
   * وأهميته تُحسب بدالة خاصة (دائمًا أدنى من أحداث اللعب المهمة).
   */
  social?: {
    emoji: string;
    senderSeat: Seat;
    senderIsHuman: boolean;
    senderTeam: 0 | 1;
  };
  gamePhase: "early" | "mid" | "late" | "decisive";
  relationship: {
    speaker: number;
    isPartnerOfWinner: boolean;
    isOpponentOfWinner: boolean;
  };
  /** حدث الجولة الأخيرة (فوز/خسارة عقد) إن وُجد — يُبنى من getRoundTeamStatus. */
  roundEvent: "none" | "contract-broken" | "contract-fulfilled" | "losing" | "crisis";
}

export interface ChatDecision {
  shouldSpeak: boolean;
  importance: number;
  level: ChatLevel;
  category: DialogueCategory | null;
  mood: DialogueMood | null;
  speaker: number | null;
  /** المخاطَب (مقعد) — بشري أو بوت — أو null لكلام الطاولة العام. */
  target: number | null;
  /** نية السطر المختار (لفتح/متابعة الخيوط) أو null. */
  intent: DialogueIntent | null;
}

/** خيط محادثة قصير: مزاح متبادل بعمق وعمر محدودين. */
export interface ConversationThread {
  id: number;
  /** 1 عند الافتتاحية، +1 لكل رد — الحد الأقصى MAX_THREAD_DEPTH. */
  depth: number;
  topicCategory: DialogueCategory;
  lastCategory: DialogueCategory;
  lastSpeaker: number;
  /**
   * التالي المرشح للرد — بوت أو بشري. البشري لا يُجبر على الرد أبدًا:
   * بوت آخر قد يلتقط الخيط (Bot A → Human → Bot B) أو يبقى الصمت.
   */
  targetSeat: number;
  lastIntent: DialogueIntent | null;
  importance: number;
  startedClock: number;
  round: number;
  /** ساعة فقاعة الافتتاحية — أي فقاعة بعدها تمنع جدولة رد جديد. */
  openedBubbleClock: number;
}
