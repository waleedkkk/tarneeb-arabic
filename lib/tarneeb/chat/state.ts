/**
 * حالة المخرج المركزي للحوارات: الذاكرة المشتركة ودورة الحياة والضبط.
 * كل وحدات chat/ تقرأ وتكتب هنا — لا نسخ مكررة للحالة.
 */
import type {
  ChatDecision,
  ChatLevel,
  ConversationThread,
  DialogueCategory,
} from "../chat-types";
import type { ChatDensity, MatchState } from "../types";
import { createFreshHumanTalkMemory, type HumanTalkMemory } from "./human-talk-memory";
import { createFreshRelationship, type MatchRelationshipMemory } from "./relationship";

export type DirectorRng = () => number;

export const CHAT_TUNING = {
  /** حدث ملحمي يتجاوز تبريد الطاولة والفئة (لا تبريد المتكلم — متحدث واحد فقط). */
  epicImportance: 90,
  /** أحداث يجب مرورها بعد أي فقاعة عادية قبل التالية. */
  globalCooldownEvents: 2,
  /** أحداث قبل أن يعود نفس المتكلم. */
  speakerCooldownEvents: 4,
  /** أحداث قبل تكرار نفس الفئة. */
  categoryCooldownEvents: 3,
  /** طول سجل النصوص لمنع التكرار المباشر. */
  historySize: 12,
  /** أقصى فقاعات في خيط محادثة واحد (افتتاحية + ردود). */
  maxThreadDepth: 3,
  /** عمر الخيط بالأحداث من الافتتاحية. */
  threadTtlClocks: 8,
  /** أحداث قبل مخاطبة نفس اللاعب باسمه مجددًا. */
  nameCooldownClocks: 8,
  /** عمر ذاكرة الموضوع (للـcallback) بالأحداث. */
  callbackTtlClocks: 6,
} as const;

export interface EffectiveChatTuning {
  globalCooldownEvents: number;
  speakerCooldownEvents: number;
  categoryCooldownEvents: number;
  /** إزاحة عتبة الكلام (موجب = أهدأ/أقل كلامًا، سالب = أكثر حيوية). */
  thresholdDelta: number;
  /** معامل فرصة الرد المتبادل داخل الخيط (1 = متوازن). */
  banterChanceScale: number;
}

export const CHAT_DENSITY_PRESETS: Record<ChatDensity, EffectiveChatTuning> = {
  "هادئ": {
    globalCooldownEvents: 4,
    speakerCooldownEvents: 6,
    categoryCooldownEvents: 5,
    thresholdDelta: 10,
    banterChanceScale: 0.55,
  },
  "متوازن": {
    globalCooldownEvents: CHAT_TUNING.globalCooldownEvents,
    speakerCooldownEvents: CHAT_TUNING.speakerCooldownEvents,
    categoryCooldownEvents: CHAT_TUNING.categoryCooldownEvents,
    thresholdDelta: 0,
    banterChanceScale: 1,
  },
  "حيوي": {
    globalCooldownEvents: 1,
    speakerCooldownEvents: 2,
    categoryCooldownEvents: 2,
    thresholdDelta: -8,
    banterChanceScale: 1.25,
  },
};

let activeChatDensity: ChatDensity = "متوازن";

export function setChatDensity(density: ChatDensity): void {
  activeChatDensity = density in CHAT_DENSITY_PRESETS ? density : "متوازن";
}

export function getChatDensity(): ChatDensity {
  return activeChatDensity;
}

export function effectiveChatTuning(density: ChatDensity = activeChatDensity): EffectiveChatTuning {
  return CHAT_DENSITY_PRESETS[density] ?? CHAT_DENSITY_PRESETS["متوازن"];
}

export interface DirectorResult extends ChatDecision {
  text: string | null;
  emoji?: string;
}

interface DirectorMemory {
  clock: number;
  lastGlobalBubble: number;
  /** آخر فقاعة كبرى (نهاية جولة/مباراة أو ملحمية) — وحدها تُلغي رد الإيموجي المجدول. */
  lastMajorBubbleClock: number;
  /** آخر رد اجتماعي (إيموجي/رسالة لاعب) — للحفاظ على تبريد الردود الاجتماعية المتتالية. */
  lastSocialReplyClock: number;
  lastSpeakerEvent: Record<number, number>;
  lastCategoryEvent: Record<string, number>;
  recentTexts: string[];
  /**
   * آخر جولة قيل فيها كل نص (مفتاحه النص نفسه) — لمنع إعادة سطر
   * `contract` في جولات متقاربة بعد انزلاقه خارج `recentTexts`
   * (نافذة 12 نصاً تغطي ~جولة واحدة لا مباراة كاملة).
   */
  lastSpokenRound: Record<string, number>;
  /** آخر حدث لعب قيّمناه (لمّة/مزايدة، تكلم أم صمت) — الاجتماعي لا يعلو عليه. */
  lastGameEvent: { clock: number; importance: number };
  /**
   * ساعة حدث اللعب عند آخر إيموجي قيّمناه — إيموجي بلا حدث لعب بينه وبين
   * سابقه ينهار (الأحدث يلغي الأقدم): رد واحد مهما توالى الإرسال.
   */
  lastEmojiGameClock: number;
  emojiTicketSeq: number;
  latestEmojiTicketId: number;
  /** خيط المحادثة المفتوح (مزاح متبادل قصير) أو null. */
  thread: ConversationThread | null;
  threadSeq: number;
  /** آخر مخاطبة بالاسم (ساعة) — لمنع التكرار المصطنع. */
  lastNamedClock: number;
  banterTicketSeq: number;
  latestBanterTicketId: number;
  /** آخر موضوع منطوق (للـcallback القصير) أو null. */
  lastTopic: { category: DialogueCategory; clock: number; round: number } | null;
  /** مديح الخصم النادر المستهلَك هذه المباراة (سقف CROSS_PRAISE_MATCH_CAP). */
  crossPraiseUsed: number;
  /** ذاكرة العلاقات عبر الجولات داخل نفس المباراة (تُصفَّر مع مباراة جديدة فقط). */
  relationship: MatchRelationshipMemory;
  /** ذاكرة المحادثة القصيرة للاعب البشري (تصعيد الاستفزاز/المدح وتذكّر الخطأ قبل الاعتذار). */
  humanTalk: HumanTalkMemory;
  matchId: string | null;
  roundNo: number | null;
}

/** سقف الروح الرياضية: مديحان عابران للفريق في المباراة كاملة — نادر فعلًا. */
export const CROSS_PRAISE_MATCH_CAP = 2;

function freshMemory(): DirectorMemory {
  return {
    clock: 0,
    lastGlobalBubble: -1000,
    lastMajorBubbleClock: -1000,
    lastSocialReplyClock: -1000,
    lastSpeakerEvent: {},
    lastCategoryEvent: {},
    recentTexts: [],
    lastSpokenRound: {},
    lastGameEvent: { clock: -1000, importance: 0 },
    lastEmojiGameClock: -1,
    emojiTicketSeq: 0,
    latestEmojiTicketId: 0,
    thread: null,
    threadSeq: 0,
    lastNamedClock: -1000,
    banterTicketSeq: 0,
    latestBanterTicketId: 0,
    lastTopic: null,
    crossPraiseUsed: 0,
    relationship: createFreshRelationship(),
    humanTalk: createFreshHumanTalkMemory(),
    matchId: null,
    roundNo: null,
  };
}

export let memory: DirectorMemory = freshMemory();

/** تصفير ذاكرة المخرج — للاختبارات وبداية المباريات فقط. */
export function resetChatDirector(): void {
  memory = freshMemory();
  activeChatDensity = "متوازن";
}

/** المتبقي من ميزانية مديح الخصم النادر (قراءة بلا أثر — للمرشح). */
export function crossPraiseLeft(): number {
  return Math.max(0, CROSS_PRAISE_MATCH_CAP - memory.crossPraiseUsed);
}

/** استهلاك وحدة عند نطق مديح عابر فعلًا (false إن نفدت — يمنع spam). */
export function consumeCrossPraise(): boolean {
  if (memory.crossPraiseUsed >= CROSS_PRAISE_MATCH_CAP) return false;
  memory.crossPraiseUsed += 1;
  return true;
}

/**
 * مزامنة دورة الحياة: مباراة جديدة تصفّر كل شيء، وجولة جديدة تُسقط
 * السياق الاجتماعي (الخيوط والمواضيع) مع بقاء مكافحة السبام والسجل.
 * تُستدعى أول كل تقييم — بلا حاجة للمس ملفات اللعب.
 */
export function syncLifecycle(state: MatchState): void {
  if (memory.matchId !== state.matchId) {
    const roundNo = state.round;
    memory = freshMemory();
    memory.matchId = state.matchId;
    memory.roundNo = roundNo;
    return;
  }
  if (memory.roundNo !== state.round) {
    memory.roundNo = state.round;
    memory.thread = null;
    memory.lastTopic = null;
    memory.lastGameEvent = { clock: -1000, importance: 0 };
  }
}

export function levelForImportance(importance: number): ChatLevel {
  if (importance >= CHAT_TUNING.epicImportance) return "EPIC";
  if (importance >= 60) return "HIGH";
  if (importance >= 25) return "NORMAL";
  return "LOW";
}

export function playerPersonaOf(state: MatchState, seat: number): string {
  return String(state.players[seat]?.personaId ?? "walid");
}
