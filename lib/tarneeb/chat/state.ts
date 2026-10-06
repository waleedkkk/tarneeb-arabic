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
import type { MatchState } from "../types";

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

export interface DirectorResult extends ChatDecision {
  text: string | null;
  emoji?: string;
}

interface DirectorMemory {
  clock: number;
  lastGlobalBubble: number;
  lastSpeakerEvent: Record<number, number>;
  lastCategoryEvent: Record<string, number>;
  recentTexts: string[];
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
  matchId: string | null;
  roundNo: number | null;
}

/** سقف الروح الرياضية: مديحان عابران للفريق في المباراة كاملة — نادر فعلًا. */
export const CROSS_PRAISE_MATCH_CAP = 2;

function freshMemory(): DirectorMemory {
  return {
    clock: 0,
    lastGlobalBubble: -1000,
    lastSpeakerEvent: {},
    lastCategoryEvent: {},
    recentTexts: [],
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
    matchId: null,
    roundNo: null,
  };
}

export let memory: DirectorMemory = freshMemory();

/** تصفير ذاكرة المخرج — للاختبارات وبداية المباريات فقط. */
export function resetChatDirector(): void {
  memory = freshMemory();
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
