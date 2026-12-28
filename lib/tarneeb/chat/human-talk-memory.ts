/**
 * ذاكرة محادثة قصيرة داخل المباراة الحالية فقط (الخطوة 3 من خارطة تعلّم الدردشة).
 *
 * دوال نقية تتبع آخر 6 نوايا كتبها اللاعب، وسلاسل الاستفزاز والمدح، وآخر اعتذار،
 * وآخر خطأ/أكلة خاسرة للفريق، لتتدرّج ردود البوتات بشكل طبيعي ومحسوب
 * ثم تُمسح تلقائيًا عند بداية مباراة جديدة ولا تغادر الجهاز أبدًا.
 */
import type { Seat } from "../types";
import type { FreeTextAddressee, FreeTextIntent } from "./free-text";

export const HUMAN_TALK_MAX_INTENTS = 6;
/** عدد أحداث اللعب بلا استفزاز/مدح قبل تصفير السلسلة. */
export const HUMAN_TALK_DECAY_GAME_TICKS = 4;
/** نافذة الاعتذار بعد خطأ الفريق (بأحداث اللعب). */
export const HUMAN_TALK_MISTAKE_WINDOW_TICKS = 2;

export type HumanTalkTarget = "partner" | "opponents" | "table" | Seat;
export type HumanTalkStreak = "first" | "repeat" | "escalated";
export type HumanTalkReplyContext = "after_mistake";

export interface HumanTalkEntry {
  intent: FreeTextIntent;
  clock: number;
  target: HumanTalkTarget;
}

export interface HumanTalkMemory {
  /** آخر 6 نوايا كتبها اللاعب البشري في المباراة الحالية. */
  lastIntents: readonly HumanTalkEntry[];
  /** عدّاد الاستفزازات المتتالية (يُصفَّر بعد 4 أحداث لعب دون استفزاز). */
  tauntStreak: number;
  /** عدّاد المدح المتتالي (يُصفَّر بعد 4 أحداث لعب دون مدح). */
  praiseStreak: number;
  /** عدد أحداث اللعب المنقضية منذ آخر استفزاز. */
  gameTicksSinceTaunt: number;
  /** عدد أحداث اللعب المنقضية منذ آخر مدح. */
  gameTicksSincePraise: number;
  /** ساعة المخرج عند آخر اعتذار. */
  lastApologyClock: number | null;
  /** ساعة المخرج عند آخر خطأ/أكلة خاسرة للفريق. */
  lastMistakeClock: number | null;
  /** عدّاد أحداث اللعب داخل المباراة لحساب نافذة الاعتذار بدقة. */
  gameTick: number;
  lastMistakeGameTick: number | null;
  lastMistakeTeam: 0 | 1 | null;
}

export function createFreshHumanTalkMemory(): HumanTalkMemory {
  return {
    lastIntents: [],
    tauntStreak: 0,
    praiseStreak: 0,
    gameTicksSinceTaunt: 0,
    gameTicksSincePraise: 0,
    lastApologyClock: null,
    lastMistakeClock: null,
    gameTick: 0,
    lastMistakeGameTick: null,
    lastMistakeTeam: null,
  };
}

export function addresseeToTalkTarget(addressee: FreeTextAddressee): HumanTalkTarget {
  return addressee.kind === "seat" ? addressee.seat : addressee.kind;
}

export interface RecordHumanIntentInput {
  intent: FreeTextIntent;
  clock: number;
  target: HumanTalkTarget;
}

/** تسجيل نية رسالة كتبها اللاعب وتحديث السلاسل (دالة نقية تعيد نسخة جديدة). */
export function recordHumanIntent(
  current: HumanTalkMemory,
  input: RecordHumanIntentInput,
): HumanTalkMemory {
  const nextIntents = [
    ...current.lastIntents,
    { intent: input.intent, clock: input.clock, target: input.target },
  ].slice(-HUMAN_TALK_MAX_INTENTS);

  return {
    ...current,
    lastIntents: nextIntents,
    tauntStreak: input.intent === "taunt" ? current.tauntStreak + 1 : current.tauntStreak,
    gameTicksSinceTaunt: input.intent === "taunt" ? 0 : current.gameTicksSinceTaunt,
    praiseStreak: input.intent === "praise" ? current.praiseStreak + 1 : current.praiseStreak,
    gameTicksSincePraise: input.intent === "praise" ? 0 : current.gameTicksSincePraise,
    lastApologyClock: input.intent === "apology" ? input.clock : current.lastApologyClock,
  };
}

export interface RecordGameTickInput {
  clock: number;
  /** الفريق الذي خسر الأكلة أو العقد في هذا الحدث (إن وُجد). */
  mistakeForTeam?: 0 | 1 | null;
}

/**
 * تسجيل حدث لعب (لمّة، مزايدة، نهاية جولة):
 * - يبرّد سلاسل الاستفزاز/المدح بعد 4 أحداث لعب دون تكرار.
 * - يحدّث آخر خطأ/أكلة خاسرة للفريق ليتعرّف الشريك على الاعتذار بعدها.
 */
export function recordGameTick(
  current: HumanTalkMemory,
  input: RecordGameTickInput,
): HumanTalkMemory {
  const nextGameTick = current.gameTick + 1;

  const nextTicksSinceTaunt = current.tauntStreak > 0 ? current.gameTicksSinceTaunt + 1 : 0;
  const tauntDecayed = current.tauntStreak > 0 && nextTicksSinceTaunt >= HUMAN_TALK_DECAY_GAME_TICKS;

  const nextTicksSincePraise = current.praiseStreak > 0 ? current.gameTicksSincePraise + 1 : 0;
  const praiseDecayed =
    current.praiseStreak > 0 && nextTicksSincePraise >= HUMAN_TALK_DECAY_GAME_TICKS;

  const hasMistake = input.mistakeForTeam === 0 || input.mistakeForTeam === 1;

  return {
    ...current,
    gameTick: nextGameTick,
    tauntStreak: tauntDecayed ? 0 : current.tauntStreak,
    gameTicksSinceTaunt: tauntDecayed ? 0 : nextTicksSinceTaunt,
    praiseStreak: praiseDecayed ? 0 : current.praiseStreak,
    gameTicksSincePraise: praiseDecayed ? 0 : nextTicksSincePraise,
    lastMistakeClock: hasMistake ? input.clock : current.lastMistakeClock,
    lastMistakeGameTick: hasMistake ? nextGameTick : current.lastMistakeGameTick,
    lastMistakeTeam: hasMistake ? input.mistakeForTeam! : current.lastMistakeTeam,
  };
}

/** اشتقاق مستوى السلسلة الحالي لنية محددة بعد تسجيلها. */
export function deriveStreak(memory: HumanTalkMemory, intent: FreeTextIntent): HumanTalkStreak {
  const count =
    intent === "taunt" ? memory.tauntStreak : intent === "praise" ? memory.praiseStreak : 0;
  if (count >= 3) return "escalated";
  if (count === 2) return "repeat";
  return "first";
}

/**
 * اشتقاق السياق الخاص للرد (مثل الاعتذار خلال حدثين من خسارة أكلة أو عقد لفريق اللاعب).
 */
export function deriveReplyContext(
  memory: HumanTalkMemory,
  intent: FreeTextIntent,
  senderTeam: 0 | 1,
): HumanTalkReplyContext | undefined {
  if (intent !== "apology") return undefined;
  if (
    memory.lastMistakeClock === null ||
    memory.lastMistakeGameTick === null ||
    memory.lastMistakeTeam !== senderTeam
  ) {
    return undefined;
  }
  const elapsed = memory.gameTick - memory.lastMistakeGameTick;
  if (elapsed >= 0 && elapsed <= HUMAN_TALK_MISTAKE_WINDOW_TICKS) {
    return "after_mistake";
  }
  return undefined;
}
