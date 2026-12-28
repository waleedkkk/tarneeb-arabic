/**
 * بنك الردود الفلسطينية السياقية الموسّع على رسائل الدردشة المخصصة للشخصيات الـ 7.
 * يغطي 15 نية طاولة (بما فيها أسئلة الطرنيب والطلب والنتيجة الحية) مع تنوّع يمنع التكرار.
 */
import { suitName } from "../card-labels";
import type { DialogueMood } from "../chat-types";
import { resolveDialogueVoiceKey } from "../persona-dialogue";
import type { Suit } from "../types";
import type { FreeTextIntent, FreeTextQueryTopic } from "./free-text";
import type { HumanTalkReplyContext, HumanTalkStreak } from "./human-talk-memory";
import type { DirectorRng } from "./state";

export type FreeTextAudience = "partner" | "opponent" | "any";
export type FreeTextScoreContext = "ahead" | "behind_or_tied" | "any";
export type FreeTextQueryVariant =
  | "trump"
  | "contract_ours"
  | "contract_theirs"
  | "contract_neutral"
  | "score"
  | "turn_other"
  | "turn_self"
  | "remaining";

export interface FreeTextRoundFacts {
  trumpSuit: Suit | null;
  highestBid: number | null;
  bidderIsResponderTeam: boolean;
  responderScore: number;
  otherScore: number;
  responderTricks: number;
  /** الاسم الأول للاعب الذي عليه الدور حاليًا (إن عُرف). */
  turnPlayerName?: string | null;
  /** هل الدور حاليًا على اللاعب نفسه صاحب السؤال؟ */
  isSenderTurn?: boolean;
  /** عدد اللطشات المتبقية حتى نهاية الجولة (0..13). */
  tricksRemaining?: number | null;
}

export interface FreeTextReplyLine {
  text: string;
  intent: FreeTextIntent;
  audience: FreeTextAudience;
  scoreContext?: FreeTextScoreContext;
  queryVariant?: FreeTextQueryVariant;
  /** مستوى تكرار النية في المباراة الحالية (الخطوة 3: تصعيد الاستفزاز وتواضع المدح). */
  streak?: HumanTalkStreak;
  /** سياق خاص مستنتج من آخر أحداث المباراة (مثل الاعتذار بعد أكلة خاسرة). */
  context?: HumanTalkReplyContext;
  mood: DialogueMood;
  emoji?: string;
}

export const FREE_TEXT_REPLIES: Record<string, readonly FreeTextReplyLine[]> = {
  walid: [
    // praise
    { text: "تلمذتك يا {name} 👏", intent: "praise", audience: "partner", mood: "happy", emoji: "👏" },
    { text: "بوجودك بنبدع عالطاولة 👏", intent: "praise", audience: "partner", mood: "happy", emoji: "👏" },
    { text: "شهادتك وسام يا شريكي 🤝", intent: "praise", audience: "partner", mood: "happy", emoji: "🤝" },
    { text: "تسلم، هاد شغل الشراكة الصح 👌", intent: "praise", audience: "partner", mood: "calm", emoji: "👌" },
    { text: "روح رياضية طيبة 🤝", intent: "praise", audience: "opponent", mood: "calm", emoji: "🤝" },
    { text: "ذوقك عالي، والمنافسة معكو ممتعة ☕", intent: "praise", audience: "opponent", mood: "happy", emoji: "☕" },
    // focus
    { text: "مركّز معك يا {name}، اطمئن 🤝", intent: "focus", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "عيني عالورق، لا تقلق 🤝", intent: "focus", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "حاضر، متابع كل ورقة نزلت 👌", intent: "focus", audience: "partner", mood: "calm", emoji: "👌" },
    { text: "ولا يهمك، ماشي معك خطوة بخطوة 🤝", intent: "focus", audience: "partner", mood: "calm", emoji: "🤝" },
    // taunt
    { text: "النتيجة عالطاولة بتحكي 😉", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "confident", emoji: "😉" },
    { text: "إحنا متقدمين بهدوء، شوفوا السكور 👌", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "calm", emoji: "👌" },
    { text: "اللعب الهادي هو اللي كسبان هسا 😉", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "confident", emoji: "😉" },
    { text: "العبرة بآخر الجولة، بنشوف 😉", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "calm", emoji: "😉" },
    { text: "لسا الورق بإيدنا، لا تستعجلوا الحكم 👌", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "calm", emoji: "👌" },
    { text: "الطاولة بتلفّ، والرد جاي بالورق 🤝", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "confident", emoji: "🤝" },
    // apology
    { text: "فداك يا {name}، الجاي إلنا 🤝", intent: "apology", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "بسيطة، بنعوّضها باللطشات الجاي 🤝", intent: "apology", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "بتصير بأحسن الطاولات، ولا تشيل هم 👌", intent: "apology", audience: "partner", mood: "calm", emoji: "👌" },
    // greeting
    { text: "يا هلا يا {name}، نوّرت الطاولة ☕", intent: "greeting", audience: "any", mood: "happy", emoji: "☕" },
    { text: "أهلين، طاولة عامرة بوجودكو ☕", intent: "greeting", audience: "any", mood: "happy", emoji: "☕" },
    { text: "حيّ الله الوجوه الطيبة عالطاولة 🤝", intent: "greeting", audience: "any", mood: "happy", emoji: "🤝" },
    // hurry
    { text: "ثواني ونازل بالورقة 👌", intent: "hurry", audience: "any", mood: "calm", emoji: "👌" },
    { text: "يلا، الدور ماشي بهدوء 👌", intent: "hurry", audience: "any", mood: "calm", emoji: "👌" },
    { text: "حالاً، بس نظرة سريعة عاللطشة 🤝", intent: "hurry", audience: "any", mood: "calm", emoji: "🤝" },
    // laugh
    { text: "دوم الضحكة يا {name} 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه يسعد هالضحكة 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه القعدة رايقة اليوم ☕", intent: "laugh", audience: "any", mood: "playful", emoji: "☕" },
    // tactical
    { text: "خلّي اللعب عليّ، حاسبها 👌", intent: "tactical", audience: "partner", mood: "confident", emoji: "👌" },
    { text: "شايف الطاولة، ثق بشريكك 🤝", intent: "tactical", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "وصلت الفكرة، خلّيني أرتّب اللطشة 😉", intent: "tactical", audience: "partner", mood: "calm", emoji: "😉" },
    // luck
    { text: "الورق دوّار، بنلعب بالموجود وبنكسب 🤝", intent: "luck", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "الصبر مفتاح الجولة، الجاي أحلى 👌", intent: "luck", audience: "partner", mood: "calm", emoji: "👌" },
    { text: "التوفيق مع الترتيب الهادئ عالطاولة 😉", intent: "luck", audience: "opponent", mood: "calm", emoji: "😉" },
    { text: "مش حظ لحاله، الشراكة المتفاهمة بتفرق 🤝", intent: "luck", audience: "opponent", mood: "confident", emoji: "🤝" },
    // shock
    { text: "مفاجأة قوية، بس بنلمّ الوضع بهدوء 🤝", intent: "shock", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "هاي حلاوة الطرنيب، ولا يهمك بنعوّضها 👌", intent: "shock", audience: "partner", mood: "calm", emoji: "👌" },
    { text: "الطرنيب مليان مفاجآت عالطاولة 😉", intent: "shock", audience: "opponent", mood: "playful", emoji: "😉" },
    { text: "ورقة بوقتها بتغيّر اللطشة 👌", intent: "shock", audience: "opponent", mood: "calm", emoji: "👌" },
    // cheer
    { text: "الحمد لله، شغل شراكة متكتك 👏", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "happy", emoji: "👏" },
    { text: "كفو، نكمّل بنفس الهدوء للنهاية 🤝", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "confident", emoji: "🤝" },
    { text: "الهمّة عالية، خطوة خطوة بنقلبها 🤝", intent: "cheer", audience: "partner", scoreContext: "behind_or_tied", mood: "calm", emoji: "🤝" },
    { text: "لسا الجولة ما خلصت، خلّونا نشوف 😉", intent: "cheer", audience: "opponent", mood: "calm", emoji: "😉" },
    // game_query
    { text: "الحكم {trump} بهالجولة، خلّيه ببالك 👌", intent: "game_query", queryVariant: "trump", audience: "any", mood: "calm", emoji: "👌" },
    { text: "طلبنا {bid}، بدنا نثبّته سوا 🤝", intent: "game_query", queryVariant: "contract_ours", audience: "any", mood: "calm", emoji: "🤝" },
    { text: "طلبهم {bid}، عينّا على كسره 👌", intent: "game_query", queryVariant: "contract_theirs", audience: "partner", mood: "calm", emoji: "👌" },
    { text: "العقد بهالجولة واقف على {bid} 👌", intent: "game_query", queryVariant: "contract_neutral", audience: "opponent", mood: "calm", emoji: "👌" },
    { text: "نقاطنا {myScore} مقابل {theirScore}، ولمّاتنا {myTricks} 👌", intent: "game_query", queryVariant: "score", audience: "any", mood: "calm", emoji: "👌" },
    // hospitality
    { text: "أحلى فنجان قهوة لعيون الطاولة ☕", intent: "hospitality", audience: "any", mood: "happy", emoji: "☕" },
    { text: "الشاي عالنار، بس نثبّت هاللطشة ☕", intent: "hospitality", audience: "any", mood: "happy", emoji: "☕" },
    // good_game
    { text: "تشرّفنا باللعب معكو، قعدة ولا أروع 🤝", intent: "good_game", audience: "any", mood: "happy", emoji: "🤝" },
    { text: "يسعد أوقاتكو، استمتعنا بالجولة ☕", intent: "good_game", audience: "any", mood: "calm", emoji: "☕" },
    // fallback
    { text: "خلّينا بالورق هسا يا {name} 😉", intent: "fallback", audience: "any", mood: "playful", emoji: "😉" },
    { text: "ركّز باللطشة وبعدها بنسولف ☕", intent: "fallback", audience: "any", mood: "calm", emoji: "☕" },
    { text: "السوالف تحلى بعد ما نثبّت العقد 🤝", intent: "fallback", audience: "any", mood: "calm", emoji: "🤝" },
    // short-memory variants (Step 3: taunt repeat/escalated, apology after_mistake, praise escalated)
    { text: "رجعنا للحكي تاني؟ الورق هو الفيصل 😉", intent: "taunt", audience: "opponent", streak: "repeat", mood: "playful", emoji: "😉" },
    { text: "كمان مرّة؟ خلّينا نشوف باللطشات الجاي 😏", intent: "taunt", audience: "opponent", streak: "repeat", mood: "confident", emoji: "😏" },
    { text: "ماشي، هيك صارت رسمي تحدّي كبير بينّا! 🔥", intent: "taunt", audience: "opponent", streak: "escalated", mood: "confident", emoji: "🔥" },
    { text: "ثلاث مرّات ورا بعض؟ هسا بنردّها عالطاولة 💪", intent: "taunt", audience: "opponent", streak: "escalated", mood: "excited", emoji: "💪" },
    { text: "ولا يهمك يا {name}، اللطشة الجاي إلنا 🤝", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm", emoji: "🤝" },
    { text: "فداك، راحت وحدة وباقي جولة كاملة قدّامنا 👌", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm", emoji: "👌" },
    { text: "بسيطة يا شريك، بنعوّضها باللطشة اللي بعدها 🤝", intent: "apology", audience: "partner", context: "after_mistake", mood: "happy", emoji: "🤝" },
    { text: "خلص بكفّي يا {name}، هيك رح أنغرّ! 😂", intent: "praise", audience: "any", streak: "escalated", mood: "playful", emoji: "😂" },
    { text: "على هالحكي الحلو، الشاي والقهوة عحسابي! ☕", intent: "praise", audience: "any", streak: "escalated", mood: "happy", emoji: "☕" },
    // live turn & remaining queries
    { text: "الدور هسا على {turnPlayer}، خلّينا نتابع 🤝", intent: "game_query", audience: "any", queryVariant: "turn_other", mood: "calm", emoji: "🤝" },
    { text: "الدور عليك إنت يا {name}، فرجينا! 😉", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "playful", emoji: "😉" },
    { text: "الدور عليك إنت هسا، العب ورقتك! 👌", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "happy", emoji: "👌" },
    { text: "ضايل {remaining} على نهاية الجولة 👌", intent: "game_query", audience: "any", queryVariant: "remaining", mood: "calm", emoji: "👌" },
  ],

  jihad: [
    // praise
    { text: "كفو يا {name}، شغل نار! 🔥", intent: "praise", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "إحنا قدّها عالطاولة! 🔥", intent: "praise", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "يسعد هاللعب، هيك الشراكة ولا بلاش! 💪", intent: "praise", audience: "partner", mood: "excited", emoji: "💪" },
    { text: "فخامة، كمّل ضغط عالطاولة! ⚡", intent: "praise", audience: "partner", mood: "confident", emoji: "⚡" },
    { text: "تسلم، بس لا تطمّن كثير! 😏", intent: "praise", audience: "opponent", mood: "teasing", emoji: "😏" },
    { text: "مشكور، ولسا الجاي أقوى عليكو! 🔥", intent: "praise", audience: "opponent", mood: "confident", emoji: "🔥" },
    // focus
    { text: "صاحي معك يا {name}، شدّ حيلك! 🔥", intent: "focus", audience: "partner", mood: "confident", emoji: "🔥" },
    { text: "مفتّح عيوني معك وبنحسمها! 💪", intent: "focus", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "مركّز عالآخر، راقب الضربة الجاي! ⚡", intent: "focus", audience: "partner", mood: "excited", emoji: "⚡" },
    { text: "لا تشيل هم، حاسب كل ورقة طارت! 🔥", intent: "focus", audience: "partner", mood: "confident", emoji: "🔥" },
    // taunt
    { text: "طلّع عالنقاط قبل ما تحكي! 🔥", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "🔥" },
    { text: "السكور سابقكو بمراحل، صحصحوا! 😏", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "😏" },
    { text: "الطاولة تحت سيطرتنا، الأرقام شاهدة! 💪", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "confident", emoji: "💪" },
    { text: "هسا بتشوف الرد بالورق! 🔥", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "excited", emoji: "🔥" },
    { text: "لا تفرحوا، جايين نقلب الطاولة عليكو! ⚡", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "excited", emoji: "⚡" },
    { text: "الكلام ببلاش، الرد جاي باللطشات! 💪", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "confident", emoji: "💪" },
    // apology
    { text: "انسَ اللي راح يا {name}، بنردّها! 💪", intent: "apology", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "ولا يهمك، اللطشة الجاي إلنا! 🔥", intent: "apology", audience: "partner", mood: "confident", emoji: "🔥" },
    { text: "فداك، بنعوّضها بضغط أقوى هسا! ⚡", intent: "apology", audience: "partner", mood: "excited", emoji: "⚡" },
    // greeting
    { text: "هلا والله يا {name}! جاهزين؟ 🔥", intent: "greeting", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "يا مرحب، خلّونا نشعل الطاولة! 🔥", intent: "greeting", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "منوّرين جميعًا، يلا عالحماس! ⚡", intent: "greeting", audience: "any", mood: "happy", emoji: "⚡" },
    // hurry
    { text: "نازل فورًا، استعدّوا! ⚡", intent: "hurry", audience: "any", mood: "excited", emoji: "⚡" },
    { text: "ماشي اللعب، لا تستعجلوا! ⚡", intent: "hurry", audience: "any", mood: "confident", emoji: "⚡" },
    { text: "هيني برمي، خلّوا إيدكو سريعة! 🔥", intent: "hurry", audience: "any", mood: "excited", emoji: "🔥" },
    // laugh
    { text: "ههههه، الجو مولّع اليوم! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "اضحك هسا، اللعب الجد جاي! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه حلوة يا {name}، يلا نكمل! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    // tactical
    { text: "عندي خطة عالطاولة، اصبر عليّ! 🔥", intent: "tactical", audience: "partner", mood: "confident", emoji: "🔥" },
    { text: "قارئ الورق مليح، لا تشغل بالك! 💪", intent: "tactical", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "مجهّز نقلة أقوى، اتركها عليّ! ⚡", intent: "tactical", audience: "partner", mood: "confident", emoji: "⚡" },
    // luck
    { text: "بأقل ورق بنجيبها، شدّ الهمّة! 🔥", intent: "luck", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "لا تشتكي من الورق، الضغط بيكسرهم! 💪", intent: "luck", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "قال حظ قال! هاد ضغط وتكتيك! 😏", intent: "luck", audience: "opponent", mood: "teasing", emoji: "😏" },
    { text: "المبادر بيصنع فرصته بإيده عالطاولة! 🔥", intent: "luck", audience: "opponent", mood: "confident", emoji: "🔥" },
    // shock
    { text: "ضربة غير متوقعة، بس رح نردّها! 🔥", intent: "shock", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "ولا يهمك، هسا بنقلب السحر عليهم! ⚡", intent: "shock", audience: "partner", mood: "confident", emoji: "⚡" },
    { text: "مفاجأة من العيار الثقيل، صح؟ 😏", intent: "shock", audience: "opponent", mood: "teasing", emoji: "😏" },
    { text: "لسا ما شفتوا باقي الضغط! 🔥", intent: "shock", audience: "opponent", mood: "excited", emoji: "🔥" },
    // cheer
    { text: "مولّعة! الطاولة كلّها بإيدنا اليوم! 🔥", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "excited", emoji: "🔥" },
    { text: "دعس! نكمّل لآخر لطشة بنفس القوة! 💪", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "excited", emoji: "💪" },
    { text: "الحماس ممتاز، يلا نترجمه للطشات! ⚡", intent: "cheer", audience: "partner", scoreContext: "behind_or_tied", mood: "confident", emoji: "⚡" },
    { text: "فرحانين بدري؟ الجولة لسا شغّالة! 😏", intent: "cheer", audience: "opponent", mood: "teasing", emoji: "😏" },
    // game_query
    { text: "الطرنيب {trump}! جهّز الهجوم! 🔥", intent: "game_query", queryVariant: "trump", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "طلبنا {bid}، ورح نجيبه بقوة! 💪", intent: "game_query", queryVariant: "contract_ours", audience: "any", mood: "confident", emoji: "💪" },
    { text: "طلبهم {bid}، يلا نكسره سوا! 🔥", intent: "game_query", queryVariant: "contract_theirs", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "العقد واقف على {bid} بهالجولة! ⚡", intent: "game_query", queryVariant: "contract_neutral", audience: "opponent", mood: "confident", emoji: "⚡" },
    { text: "إحنا {myScore} وهم {theirScore}، ولمّاتنا {myTricks}! 🔥", intent: "game_query", queryVariant: "score", audience: "any", mood: "confident", emoji: "🔥" },
    // hospitality
    { text: "قهوتنا سادة عالطاولة عشان نضل صاحيين! ☕", intent: "hospitality", audience: "any", mood: "happy", emoji: "☕" },
    { text: "الضيافة بعد ما نحسم الجولة! 🔥", intent: "hospitality", audience: "any", mood: "playful", emoji: "🔥" },
    // good_game
    { text: "لعب حامي وممتع، يعطيكو العافية! 🤝", intent: "good_game", audience: "any", mood: "happy", emoji: "🤝" },
    { text: "جولة قوية، جاهز للتحدي الجاي بأي وقت! 🔥", intent: "good_game", audience: "any", mood: "excited", emoji: "🔥" },
    // fallback
    { text: "عيونك عالورق هسا يا {name}! ⚡", intent: "fallback", audience: "any", mood: "playful", emoji: "⚡" },
    { text: "خلّي السوالف لبعد ما نكسب! 🔥", intent: "fallback", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "اللطشة أهم من الحكي هسا، ركّز! 💪", intent: "fallback", audience: "any", mood: "confident", emoji: "💪" },
    // short-memory variants (Step 3)
    { text: "رجعنا؟ لسا ما شبعتوا من الطرنيب؟ 😏", intent: "taunt", audience: "opponent", streak: "repeat", mood: "teasing", emoji: "😏" },
    { text: "تاني مرّة بتجرّبوا حظكو معي؟ يا ساتر! 😉", intent: "taunt", audience: "opponent", streak: "repeat", mood: "playful", emoji: "😉" },
    { text: "طلبتوها عن جد! هسا بفرّغلكو الطاولة 🔥", intent: "taunt", audience: "opponent", streak: "escalated", mood: "excited", emoji: "🔥" },
    { text: "هيك صارت نار! خلّي الورق يحكي عنّي 💪", intent: "taunt", audience: "opponent", streak: "escalated", mood: "confident", emoji: "💪" },
    { text: "انسَ هاللطشة يا {name}، الجاية بنقلبها 🔥", intent: "apology", audience: "partner", context: "after_mistake", mood: "confident", emoji: "🔥" },
    { text: "ما في مشكلة، راحت وحدة وبنجيب عشرة! 💪", intent: "apology", audience: "partner", context: "after_mistake", mood: "excited", emoji: "💪" },
    { text: "ولا يهمك، هسا بنردّ الاعتبار بسرعة ⚡", intent: "apology", audience: "partner", context: "after_mistake", mood: "confident", emoji: "⚡" },
    { text: "إحكيلهم كمان! رح أصدّق حالي بطل العالم 😂", intent: "praise", audience: "any", streak: "escalated", mood: "playful", emoji: "😂" },
    { text: "بكفّي مدح يا {name}، رح نطير من الفرح! 🔥", intent: "praise", audience: "any", streak: "escalated", mood: "excited", emoji: "🔥" },
    // live turn & remaining queries
    { text: "الدور عند {turnPlayer}، يلا خلّيها تمشي! ⚡", intent: "game_query", audience: "any", queryVariant: "turn_other", mood: "confident", emoji: "⚡" },
    { text: "دورك إنت يا {name}! استنّيناك 🔥", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "playful", emoji: "🔥" },
    { text: "دورك إنت هسا! ارمي ورقتك 🔥", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "excited", emoji: "🔥" },
    { text: "باقي {remaining} وبنحسمها! 🔥", intent: "game_query", audience: "any", queryVariant: "remaining", mood: "excited", emoji: "🔥" },
  ],

  layaan: [
    // praise
    { text: "شكرًا يا {name}، نكمّل بهدوء.", intent: "praise", audience: "partner", mood: "calm" },
    { text: "واجبنا، المهم نثبّت العقد.", intent: "praise", audience: "partner", mood: "serious" },
    { text: "أشكرك، التركيز المشترك بيجيب النتيجة.", intent: "praise", audience: "partner", mood: "calm" },
    { text: "تسلم، اللعب الموزون دايمًا بيكسب.", intent: "praise", audience: "partner", mood: "calm" },
    { text: "شكرًا، اللعب لسا مستمر.", intent: "praise", audience: "opponent", mood: "calm" },
    { text: "لطف منك، والميدان عالطاولة.", intent: "praise", audience: "opponent", mood: "serious" },
    // focus
    { text: "مركّزة تمامًا يا {name}.", intent: "focus", audience: "partner", mood: "serious" },
    { text: "منتبِهة لكل ورقة، اطمئن.", intent: "focus", audience: "partner", mood: "calm" },
    { text: "متابعة التوزيع بدقة، لا تقلق.", intent: "focus", audience: "partner", mood: "serious" },
    { text: "واعية لمسار الجولة، نلعب بتأنّي.", intent: "focus", audience: "partner", mood: "calm" },
    // taunt
    { text: "النتيجة قدّامك بترد بهدوء.", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "serious" },
    { text: "الأرقام عالطاولة أوضح من أي كلام.", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "calm" },
    { text: "التقدّم إلنا، والهدوء سلاحنا.", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "serious" },
    { text: "الحكي سهل، العبرة بالخواتيم.", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "serious" },
    { text: "الجولة ما انحسمت لسا، انتظروا النهاية.", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "calm" },
    { text: "بنرد بالورق في الوقت المناسب.", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "serious" },
    // apology
    { text: "بتصير يا {name}، نكمّل بحذر.", intent: "apology", audience: "partner", mood: "calm" },
    { text: "بسيطة، التركيز بالباقي أهم.", intent: "apology", audience: "partner", mood: "calm" },
    { text: "لا تشغل بالك، بنغطّيها باللطشات الجاي.", intent: "apology", audience: "partner", mood: "serious" },
    // greeting
    { text: "أهلاً يا {name}، بالتوفيق.", intent: "greeting", audience: "any", mood: "calm" },
    { text: "مرحبًا بالجميع على الطاولة.", intent: "greeting", audience: "any", mood: "calm" },
    { text: "أهلاً وسهلاً، نتمنى جولة هادئة.", intent: "greeting", audience: "any", mood: "calm" },
    // hurry
    { text: "تأنّي ثانية بيجيب اللطشة.", intent: "hurry", audience: "any", mood: "serious" },
    { text: "دوري محسوب، حالاً بلعب.", intent: "hurry", audience: "any", mood: "calm" },
    { text: "التسرّع بيخسّر، الورقة نازلة الآن.", intent: "hurry", audience: "any", mood: "serious" },
    // laugh
    { text: "ابتسامة لطيفة، نرجع للورق.", intent: "laugh", audience: "any", mood: "calm" },
    { text: "مليح، خلّوا التركيز عالي.", intent: "laugh", audience: "any", mood: "serious" },
    { text: "أجواء خفيفة يا {name}، نكمّل الجولة.", intent: "laugh", audience: "any", mood: "calm" },
    // tactical
    { text: "حاسبتها بطريقتي، لا تقلق.", intent: "tactical", audience: "partner", mood: "serious" },
    { text: "قراءتي للطاولة واضحة، اطمئن.", intent: "tactical", audience: "partner", mood: "calm" },
    { text: "مرتّبة أوراقي حسب مصلحة العقد.", intent: "tactical", audience: "partner", mood: "serious" },
    // luck
    { text: "الورق الصعب بده إدارة أذكى، نكمّل.", intent: "luck", audience: "partner", mood: "serious" },
    { text: "التوزيعة بتتغيّر، المهم ما نخسر لطشة.", intent: "luck", audience: "partner", mood: "calm" },
    { text: "الانضباط باللعب أهم من الحظ.", intent: "luck", audience: "opponent", mood: "serious" },
    { text: "حفظ الطرنيب مش صدفة، هاد ترتيب.", intent: "luck", audience: "opponent", mood: "calm" },
    // shock
    { text: "لطشة مفاجئة، نعيد ضبط الحساب بهدوء.", intent: "shock", audience: "partner", mood: "calm" },
    { text: "واردة بالطرنيب، المهم حماية الباقي.", intent: "shock", audience: "partner", mood: "serious" },
    { text: "توقيت القص كان محسوب بدقة.", intent: "shock", audience: "opponent", mood: "serious" },
    { text: "كل ورقة مخبّية لوقتها الصح.", intent: "shock", audience: "opponent", mood: "calm" },
    // cheer
    { text: "خطوة موفقة، نحافظ عالهدوء للآخر.", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "calm" },
    { text: "ممتاز، نثبّت الفوز بدون مخاطرة.", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "serious" },
    { text: "معنويات طيبة، نترجمها للطشات مضمونة.", intent: "cheer", audience: "partner", scoreContext: "behind_or_tied", mood: "serious" },
    { text: "الاحتفال قبل نهاية الجولة مبكّر.", intent: "cheer", audience: "opponent", mood: "serious" },
    // game_query
    { text: "الحكم {trump}، احسب حسابه منيح.", intent: "game_query", queryVariant: "trump", audience: "any", mood: "serious" },
    { text: "طلبنا {bid}، لازم نحميه بهدوء.", intent: "game_query", queryVariant: "contract_ours", audience: "any", mood: "serious" },
    { text: "طلبهم {bid}، نراقب ثغرة الكسر.", intent: "game_query", queryVariant: "contract_theirs", audience: "partner", mood: "serious" },
    { text: "العقد محدد على {bid} لهالجولة.", intent: "game_query", queryVariant: "contract_neutral", audience: "opponent", mood: "calm" },
    { text: "النتيجة {myScore} مقابل {theirScore}، ولمّاتنا {myTricks}.", intent: "game_query", queryVariant: "score", audience: "any", mood: "calm" },
    // hospitality
    { text: "فنجان قهوة هادئ بيساعد عالتركيز.", intent: "hospitality", audience: "any", mood: "calm" },
    { text: "صحة وهنا، نكمّل اللطشة بهدوء.", intent: "hospitality", audience: "any", mood: "calm" },
    // good_game
    { text: "جولة محترمة، شكرًا للجميع عالطاولة.", intent: "good_game", audience: "any", mood: "calm" },
    { text: "فرصة طيبة، أوقات سعيدة للكل.", intent: "good_game", audience: "any", mood: "calm" },
    // fallback
    { text: "خلّي الكلام لبعد الجولة يا {name}.", intent: "fallback", audience: "any", mood: "calm" },
    { text: "الأولوية للورق حاليًا.", intent: "fallback", audience: "any", mood: "serious" },
    { text: "نحسم اللطشات أولاً وبعدها لكل حادث حديث.", intent: "fallback", audience: "any", mood: "serious" },
    // short-memory variants (Step 3)
    { text: "رجعنا لنفس الكلام؟ الأوراق أبلغ من الحكي.", intent: "taunt", audience: "opponent", streak: "repeat", mood: "calm" },
    { text: "تكرار التحدي ما بيغيّر حساب الطاولة.", intent: "taunt", audience: "opponent", streak: "repeat", mood: "serious" },
    { text: "بما إنكو مصرّين، خلّي النتيجة تحسمها بهدوء.", intent: "taunt", audience: "opponent", streak: "escalated", mood: "serious" },
    { text: "كل هالحماس جميل، بس الردّ بيكون بالورق.", intent: "taunt", audience: "opponent", streak: "escalated", mood: "calm" },
    { text: "ولا يهمك يا {name}، اللطشة الجاية إلنا.", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm" },
    { text: "راحت لطشة وحدة، ولسا فينا نرجع بقوة.", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm" },
    { text: "بسيطة، المهم نرتّب أوراقنا للجاي بهدوء.", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm" },
    { text: "يسلمو كتير، بس هيك رح تخجّلني عن جد.", intent: "praise", audience: "any", streak: "escalated", mood: "calm" },
    { text: "كلك ذوق يا {name}، التوفيق منّا الاثنين.", intent: "praise", audience: "any", streak: "escalated", mood: "calm" },
    // live turn & remaining queries
    { text: "الدور حاليًا على {turnPlayer}.", intent: "game_query", audience: "any", queryVariant: "turn_other", mood: "calm" },
    { text: "الدور عليك إنت يا {name}.", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "calm" },
    { text: "الدور عندك هسا، تفضّل.", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "calm" },
    { text: "تبقّى {remaining} في هذه الجولة.", intent: "game_query", audience: "any", queryVariant: "remaining", mood: "calm" },
  ],

  hassan: [
    // praise
    { text: "يا عيني عليك يا {name}، بذوقك! 😉", intent: "praise", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "لسا ما شفت باقي المفاجآت! 😉", intent: "praise", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "تكتيك معلمين، إحنا فاهمين بعض عالطاير! 👌", intent: "praise", audience: "partner", mood: "happy", emoji: "👌" },
    { text: "تسلم، اللعب الذكي بيبان من أول ورقة 😏", intent: "praise", audience: "partner", mood: "confident", emoji: "😏" },
    { text: "شهادة من خصم؟ مقبولة! 😏", intent: "praise", audience: "opponent", mood: "teasing", emoji: "😏" },
    { text: "ذوقك حلو، بس برضو مش رح أرحمكو بالقص! 😉", intent: "praise", audience: "opponent", mood: "playful", emoji: "😉" },
    // focus
    { text: "مفتّح عيوني الثنتين يا {name} 😉", intent: "focus", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "لا تخاف، راسم للّطشة صح 😏", intent: "focus", audience: "partner", mood: "confident", emoji: "😏" },
    { text: "صاحي وعادد كل كرت نزل عالطاولة 👌", intent: "focus", audience: "partner", mood: "confident", emoji: "👌" },
    { text: "روّق بالك، الفخ جاهز إلهم 😉", intent: "focus", audience: "partner", mood: "playful", emoji: "😉" },
    // taunt
    { text: "إحنا ضعاف؟ شوفوا النتيجة بالأول! 😂", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "😂" },
    { text: "السكور بيضحك لحاله، راجعوا حساباتكو! 😏", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "😏" },
    { text: "سابقينكو بخطوتين ولسا بتحكوا؟ 😉", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "confident", emoji: "😉" },
    { text: "اصبروا لآخر الجولة وبنتحاسب! 😏", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "teasing", emoji: "😏" },
    { text: "اللي بيضحك بالأخير هو اللي بيلمّ الطاولة 😉", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "playful", emoji: "😉" },
    { text: "مخبّيلكو ملعوب يقلب الحسبة كلّها! 😏", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "confident", emoji: "😏" },
    // apology
    { text: "عادي يا {name}، بنقلبها بحيلة! 😉", intent: "apology", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "فداك، اللطشة الجاي من نصيبنا 👌", intent: "apology", audience: "partner", mood: "calm", emoji: "👌" },
    { text: "ولا يهمك، بنستدرجهم بالورقة الجاي 😏", intent: "apology", audience: "partner", mood: "confident", emoji: "😏" },
    // greeting
    { text: "يا هلا يا {name}، شرّفت القعدة ☕", intent: "greeting", audience: "any", mood: "happy", emoji: "☕" },
    { text: "مراحب، جاهزين للمناورة؟ 😉", intent: "greeting", audience: "any", mood: "playful", emoji: "😉" },
    { text: "أهلين بالحبايب، السهرة الليلة تكتيكية ☕", intent: "greeting", audience: "any", mood: "happy", emoji: "☕" },
    // hurry
    { text: "بهدّي عشان أنزّل الورقة الصح 😉", intent: "hurry", audience: "any", mood: "playful", emoji: "😉" },
    { text: "هيني نازل، لا تستعجل عرزقك 😂", intent: "hurry", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ثانية، عم برسم الخدعة الجاي 😏", intent: "hurry", audience: "any", mood: "teasing", emoji: "😏" },
    // laugh
    { text: "ههههه، عجبتني هاي يا {name}! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه القعدة معكو ما بتنمّل! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه يقطع شركو شو رايقين! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    // tactical
    { text: "عندي لعبة أذكى عالطاولة، راقب 😉", intent: "tactical", audience: "partner", mood: "confident", emoji: "😉" },
    { text: "اترك التكتيك عليّ هالمرة 😏", intent: "tactical", audience: "partner", mood: "confident", emoji: "😏" },
    { text: "فاهم إشارتك، خلّيني أسحب ورقهم الأول 👌", intent: "tactical", audience: "partner", mood: "calm", emoji: "👌" },
    // luck
    { text: "الورق التعبان بده مخ شغّال، سيبها عليّ 😉", intent: "luck", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "بالمناورة بنطلع من أضعف ورقة بلطشة 👌", intent: "luck", audience: "partner", mood: "confident", emoji: "👌" },
    { text: "حظ مين؟ هاد تخطيط وهندسة ورق! 😏", intent: "luck", audience: "opponent", mood: "teasing", emoji: "😏" },
    { text: "لمّا تخسروا بتقولوا حظ، صح؟ 😂", intent: "luck", audience: "opponent", mood: "teasing", emoji: "😂" },
    // shock
    { text: "شفت كيف؟ الطرنيب غدّار بس إلها حل 😉", intent: "shock", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "معلش، أكلنا الطُعم بس بنردّ الصاع صاعين 😏", intent: "shock", audience: "partner", mood: "confident", emoji: "😏" },
    { text: "طلعتلك من حيث لا تحتسب! 😂", intent: "shock", audience: "opponent", mood: "teasing", emoji: "😂" },
    { text: "هاي الخدعة اللي كنت مخبّيها إلكو 😏", intent: "shock", audience: "opponent", mood: "teasing", emoji: "😏" },
    // cheer
    { text: "يا سلام! الخطّة ماشية بالحرف! 😉", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "happy", emoji: "😉" },
    { text: "شغل نظيف، صادرنا الطاولة رسمي! 👌", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "confident", emoji: "👌" },
    { text: "أيوا هيك، نلخبط حساباتهم ونقلبها! 😏", intent: "cheer", audience: "partner", scoreContext: "behind_or_tied", mood: "confident", emoji: "😏" },
    { text: "احتفلوا شوي قبل المفاجأة الجاي 😉", intent: "cheer", audience: "opponent", mood: "teasing", emoji: "😉" },
    // game_query
    { text: "الحكم {trump}، لا تنسى تعدّه معي 😉", intent: "game_query", queryVariant: "trump", audience: "any", mood: "playful", emoji: "😉" },
    { text: "طلبنا {bid}، ومخططين نجيبه وزيادة 👌", intent: "game_query", queryVariant: "contract_ours", audience: "any", mood: "confident", emoji: "👌" },
    { text: "طلبهم {bid}، والفخ منصوب لكسره 😏", intent: "game_query", queryVariant: "contract_theirs", audience: "partner", mood: "confident", emoji: "😏" },
    { text: "العقد واقف على {bid} يا صاحبي 😉", intent: "game_query", queryVariant: "contract_neutral", audience: "opponent", mood: "playful", emoji: "😉" },
    { text: "سكورنا {myScore} مقابل {theirScore}، ومعنا {myTricks} لمّات 👌", intent: "game_query", queryVariant: "score", audience: "any", mood: "calm", emoji: "👌" },
    // hospitality
    { text: "صبّوا القهوة، المخ بده تعديل مزاج ☕", intent: "hospitality", audience: "any", mood: "happy", emoji: "☕" },
    { text: "كاسة شاي بالنعنع وبتكمل السهرة ☕", intent: "hospitality", audience: "any", mood: "happy", emoji: "☕" },
    // good_game
    { text: "سهرة فخمة ولعب رايق، يسلمو إيديكو ☕", intent: "good_game", audience: "any", mood: "happy", emoji: "☕" },
    { text: "استمتعنا بالمناورة معكو، نلتقي قريب 😉", intent: "good_game", audience: "any", mood: "playful", emoji: "😉" },
    // fallback
    { text: "شو دخل هاد بالطرنيب يا {name}؟ 😂", intent: "fallback", audience: "any", mood: "playful", emoji: "😂" },
    { text: "هههه نخلّص اللطشة وبنفتح السيرة 😉", intent: "fallback", audience: "any", mood: "playful", emoji: "😉" },
    { text: "بتحاول تشتّتني بالحكي؟ عيني عالورق 😏", intent: "fallback", audience: "any", mood: "teasing", emoji: "😏" },
    // short-memory variants (Step 3)
    { text: "رجعنا للمناكفة؟ شكلكو نسيتوا الدرس 😉", intent: "taunt", audience: "opponent", streak: "repeat", mood: "playful", emoji: "😉" },
    { text: "مرّة تانية؟ يلا، اللعب بيحلو بالتحدّي 😏", intent: "taunt", audience: "opponent", streak: "repeat", mood: "teasing", emoji: "😏" },
    { text: "طيب طيب، هيك فتحتوا عحالكو باب المقالب! 😏", intent: "taunt", audience: "opponent", streak: "escalated", mood: "teasing", emoji: "😏" },
    { text: "ثلاث مرات؟ استنّوا مفاجأة آخر الجولة! 😉", intent: "taunt", audience: "opponent", streak: "escalated", mood: "confident", emoji: "😉" },
    { text: "عادي يا {name}، راحت لطشة وبنصيد ثلاث 😉", intent: "apology", audience: "partner", context: "after_mistake", mood: "playful", emoji: "😉" },
    { text: "ولا يهمك، خلّيهم يفرحوا شوي قبل المفاجأة 😏", intent: "apology", audience: "partner", context: "after_mistake", mood: "confident", emoji: "😏" },
    { text: "فداك، الجاية إلنا وبحيلة أذكى كمان 👌", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm", emoji: "👌" },
    { text: "يا عمي بكفّي مدح، رح أنغرّ وأنسى الورق! 😂", intent: "praise", audience: "any", streak: "escalated", mood: "playful", emoji: "😂" },
    { text: "هيك بتخلّيني أتحمّس أزيد يا {name}! 😉", intent: "praise", audience: "any", streak: "escalated", mood: "happy", emoji: "😉" },
    // live turn & remaining queries
    { text: "الكرة بملعب {turnPlayer} هسا 😉", intent: "game_query", audience: "any", queryVariant: "turn_other", mood: "playful", emoji: "😉" },
    { text: "الدور عليك إنت يا {name}، لا تتوه! 😂", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "playful", emoji: "😂" },
    { text: "دورك إنت يا بطل، الطاولة بتستناك 😉", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "playful", emoji: "😉" },
    { text: "لسا ضايل {remaining} ومليان حيل 😏", intent: "game_query", audience: "any", queryVariant: "remaining", mood: "teasing", emoji: "😏" },
  ],

  rania: [
    // praise
    { text: "يسلم ذوقك يا {name} ✨", intent: "praise", audience: "partner", mood: "happy", emoji: "✨" },
    { text: "مع بعض بنلعب أحلى ورق 👏", intent: "praise", audience: "partner", mood: "happy", emoji: "👏" },
    { text: "كلامك بيرفع المعنويات، شكرًا ✨", intent: "praise", audience: "partner", mood: "happy", emoji: "✨" },
    { text: "التفاهم بينّا عالطاولة ولا غلطة 😌", intent: "praise", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "لطيفة منك، بس الطاولة بيننا 😉", intent: "praise", audience: "opponent", mood: "playful", emoji: "😉" },
    { text: "كلّك ذوق، بس مش رح أتنازل عن اللطشة 😌", intent: "praise", audience: "opponent", mood: "calm", emoji: "😌" },
    // focus
    { text: "صاحية معك يا {name}، خذ نفس 😌", intent: "focus", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "مركّزة ومرتّبة أوراقي، اطمئن 😌", intent: "focus", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "متابعة كل نوع انفتح، لا تشيل هم ✨", intent: "focus", audience: "partner", mood: "calm", emoji: "✨" },
    { text: "عيني معك عالطاولة من أول لطشة 👌", intent: "focus", audience: "partner", mood: "confident", emoji: "👌" },
    // taunt
    { text: "الأرقام بتحكي مين اللي بيلعب 😌", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "confident", emoji: "😌" },
    { text: "متقدمين برواق، النتيجة واضحة قدّامكو ✨", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "confident", emoji: "✨" },
    { text: "اللعب الذكي بيبان بالسكور، مش بالحكي 😉", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "😉" },
    { text: "لا تفرحوا بدري، الجولة طويلة 😉", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "teasing", emoji: "😉" },
    { text: "الأوراق العالية لسا ما قالت كلمتها 😌", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "calm", emoji: "😌" },
    { text: "بهدوء بنقلب النتيجة، اصبروا شوي ✨", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "confident", emoji: "✨" },
    // apology
    { text: "ولا يهمك يا {name}، بتتعوّض 😌", intent: "apology", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "بسيطة، المهم اللطشات الجاي ✨", intent: "apology", audience: "partner", mood: "calm", emoji: "✨" },
    { text: "فداك، لسا معنا مجال نعدّل الجولة 👌", intent: "apology", audience: "partner", mood: "calm", emoji: "👌" },
    // greeting
    { text: "أهلاً يا {name}، يسعد هالمسا ✨", intent: "greeting", audience: "any", mood: "happy", emoji: "✨" },
    { text: "يا هلا بالكل، طاولة ممتعة ☕", intent: "greeting", audience: "any", mood: "happy", emoji: "☕" },
    { text: "مسا الورد، منوّرين القعدة كلّياتكو ✨", intent: "greeting", audience: "any", mood: "happy", emoji: "✨" },
    // hurry
    { text: "ثانية تفكير بتفرِق باللطشة 😌", intent: "hurry", audience: "any", mood: "calm", emoji: "😌" },
    { text: "جاهزة، هيني بلعب الورقة 👌", intent: "hurry", audience: "any", mood: "calm", emoji: "👌" },
    { text: "عالمهل أحلى، حالاً بنزّل كرتي ✨", intent: "hurry", audience: "any", mood: "calm", emoji: "✨" },
    // laugh
    { text: "ههههه حلوة منك يا {name} 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه جوّ الطاولة لطيف اليوم 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه يسعد هالروح الحلوة عالطاولة ✨", intent: "laugh", audience: "any", mood: "happy", emoji: "✨" },
    // tactical
    { text: "فاهمة قصدك، خلّي الخطة تمشي 😉", intent: "tactical", audience: "partner", mood: "confident", emoji: "😉" },
    { text: "شايفة الورق مليح، ثق بقراري 😌", intent: "tactical", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "مخبّية الورقة المناسبة لوقتها ✨", intent: "tactical", audience: "partner", mood: "confident", emoji: "✨" },
    // luck
    { text: "حتى بالورق الصعب بنلاقي مخرج لطيف 😌", intent: "luck", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "لا يهمك الحظ، الترتيب بيغلب التوزيعة ✨", intent: "luck", audience: "partner", mood: "calm", emoji: "✨" },
    { text: "بتسمّوا قراءة الورق حظ؟ لطيفة 😉", intent: "luck", audience: "opponent", mood: "teasing", emoji: "😉" },
    { text: "الصبر والاستدراج مش حظ أبدًا 😌", intent: "luck", audience: "opponent", mood: "confident", emoji: "😌" },
    // shock
    { text: "يا لطيف، مفاجأة قوية بس بنلمّها 😌", intent: "shock", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "بتصير، خذ نفس ونرجع نمسك الزمام ✨", intent: "shock", audience: "partner", mood: "calm", emoji: "✨" },
    { text: "استدراج هادئ وجاب نتيجته 😉", intent: "shock", audience: "opponent", mood: "playful", emoji: "😉" },
    { text: "هاي الورقة كانت بانتظار اللحظة الصح ✨", intent: "shock", audience: "opponent", mood: "confident", emoji: "✨" },
    // cheer
    { text: "يا سلام علينا، تناغم ولا أروع! ✨", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "happy", emoji: "✨" },
    { text: "أحلى شراكة، نكمّل برواق للفوز 👏", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "happy", emoji: "👏" },
    { text: "حبّيت الحماس، يلا نقلب الجولة سوا ✨", intent: "cheer", audience: "partner", scoreContext: "behind_or_tied", mood: "confident", emoji: "✨" },
    { text: "الفرحة الحقيقية بآخر الجولة، بنشوف 😉", intent: "cheer", audience: "opponent", mood: "teasing", emoji: "😉" },
    // game_query
    { text: "الحكم {trump} لهالجولة، خلّيه بالحسبان ✨", intent: "game_query", queryVariant: "trump", audience: "any", mood: "calm", emoji: "✨" },
    { text: "طلبنا {bid}، ماشيين نثبّته برواق 😌", intent: "game_query", queryVariant: "contract_ours", audience: "any", mood: "calm", emoji: "😌" },
    { text: "طلبهم {bid}، بدنا نستدرجهم ونكسره 😉", intent: "game_query", queryVariant: "contract_theirs", audience: "partner", mood: "confident", emoji: "😉" },
    { text: "العقد واقف على {bid} بهالجولة 😌", intent: "game_query", queryVariant: "contract_neutral", audience: "opponent", mood: "calm", emoji: "😌" },
    { text: "نتيجتنا {myScore} مقابل {theirScore}، ولمّاتنا {myTricks} ✨", intent: "game_query", queryVariant: "score", audience: "any", mood: "calm", emoji: "✨" },
    // hospitality
    { text: "يا ريت فنجان قهوة مع هالقعدة الرايقة ☕", intent: "hospitality", audience: "any", mood: "happy", emoji: "☕" },
    { text: "أحلى ضيافة لأحلى طاولة طرنيب ✨", intent: "hospitality", audience: "any", mood: "happy", emoji: "✨" },
    // good_game
    { text: "انبسطت باللعب معكو، يسعد أوقاتكو ✨", intent: "good_game", audience: "any", mood: "happy", emoji: "✨" },
    { text: "طاولة راقية وممتعة، إلى لقاء قريب ☕", intent: "good_game", audience: "any", mood: "calm", emoji: "☕" },
    // fallback
    { text: "نحكي فيها بعد الجولة يا {name} 😉", intent: "fallback", audience: "any", mood: "playful", emoji: "😉" },
    { text: "خلّينا نكسب اللطشة بالأول ✨", intent: "fallback", audience: "any", mood: "calm", emoji: "✨" },
    { text: "خلّي تركيزنا عالورق هسا وبعدين بنحكي 😌", intent: "fallback", audience: "any", mood: "calm", emoji: "😌" },
    // short-memory variants (Step 3)
    { text: "رجعنا؟ لسا مصمّمين تجرّبوا حظكو؟ 😉", intent: "taunt", audience: "opponent", streak: "repeat", mood: "teasing", emoji: "😉" },
    { text: "كمان جولة مناكفة؟ الطاولة بيننا 😌", intent: "taunt", audience: "opponent", streak: "repeat", mood: "confident", emoji: "😌" },
    { text: "بما إن التحدي كبُر، خلّيكو مستعدّين للرد! ✨", intent: "taunt", audience: "opponent", streak: "escalated", mood: "confident", emoji: "✨" },
    { text: "ماشي، هيك صارت مسألة شرف عالطاولة 😉", intent: "taunt", audience: "opponent", streak: "escalated", mood: "teasing", emoji: "😉" },
    { text: "ولا يهمك يا {name}، راحت وحدة والجاي إلنا ✨", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm", emoji: "✨" },
    { text: "عادي جدًا، هسا بنعوّض هاللطشة برواق 😌", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm", emoji: "😌" },
    { text: "ما صار إشي، إحنا سوا وبنقلب النتيجة 👌", intent: "apology", audience: "partner", context: "after_mistake", mood: "happy", emoji: "👌" },
    { text: "خلص بكفّي يا {name}، هيك رح أنغرّ عن جد! 😂", intent: "praise", audience: "any", streak: "escalated", mood: "playful", emoji: "😂" },
    { text: "يسلم هالذوق، بس خلّي شوية مدح لآخر الجولة ✨", intent: "praise", audience: "any", streak: "escalated", mood: "happy", emoji: "✨" },
    // live turn & remaining queries
    { text: "الدور على {turnPlayer} هلّق ✨", intent: "game_query", audience: "any", queryVariant: "turn_other", mood: "calm", emoji: "✨" },
    { text: "دورك إنت يا {name}، تفضّل ✨", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "happy", emoji: "✨" },
    { text: "الدور إلك هسا، كلّنا بنستنى ورقتك 😌", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "calm", emoji: "😌" },
    { text: "باقي {remaining} بهالجولة ✨", intent: "game_query", audience: "any", queryVariant: "remaining", mood: "calm", emoji: "✨" },
  ],

  abdulsalam: [
    // praise
    { text: "تقديرك بمحلّه يا {name}.", intent: "praise", audience: "partner", mood: "calm" },
    { text: "الأداء الجماعي هو الأساس.", intent: "praise", audience: "partner", mood: "serious" },
    { text: "شكرًا، قراءة الطاولة واجب الشريك.", intent: "praise", audience: "partner", mood: "calm" },
    { text: "أحسنت، التفاهم يختصر نصف الطريق.", intent: "praise", audience: "partner", mood: "calm" },
    { text: "أشكرك، المنافسة المحترمة بتسعدني.", intent: "praise", audience: "opponent", mood: "calm" },
    { text: "كلام طيّب من خصم محترم.", intent: "praise", audience: "opponent", mood: "serious" },
    // focus
    { text: "حساباتي دقيقة معك يا {name}.", intent: "focus", audience: "partner", mood: "serious" },
    { text: "كل ورقة نازلة بميزان، اطمئن.", intent: "focus", audience: "partner", mood: "calm" },
    { text: "أحصيت الأنواع المكشوفة كاملة، لا تقلق.", intent: "focus", audience: "partner", mood: "serious" },
    { text: "التركيز ثابت والعدّ مستمر.", intent: "focus", audience: "partner", mood: "calm" },
    // taunt
    { text: "فارق النقاط كافي للرد.", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "serious" },
    { text: "اللوحة الرقمية تشهد لمصلحتنا.", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "calm" },
    { text: "التقدّم بالحساب الدقيق لا بالصوت العالي.", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "serious" },
    { text: "الحسم عند عدّ اللطشات، لا بالكلام.", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "serious" },
    { text: "بقية الأوراق كفيلة بتغيير المعادلة.", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "calm" },
    { text: "العبرة بالنتيجة النهائية عند رقم واحد وثلاثين.", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "serious" },
    // apology
    { text: "لا بأس يا {name}، نعدّل المسار.", intent: "apology", audience: "partner", mood: "calm" },
    { text: "الخطأ وارد، المهم قراءة الباقي.", intent: "apology", audience: "partner", mood: "calm" },
    { text: "تجاوزناها، لنركّز في اللطشات المتبقية.", intent: "apology", audience: "partner", mood: "serious" },
    // greeting
    { text: "أهلاً بك يا {name} على الطاولة.", intent: "greeting", audience: "any", mood: "calm" },
    { text: "تحية طيبة للجميع، جولة موفقة.", intent: "greeting", audience: "any", mood: "calm" },
    { text: "مساء الخير، مجلس عامر بالاحترام.", intent: "greeting", audience: "any", mood: "calm" },
    // hurry
    { text: "العجلة بتضيع الحساب، لحظة.", intent: "hurry", audience: "any", mood: "serious" },
    { text: "الورقة جاهزة في وقتها.", intent: "hurry", audience: "any", mood: "calm" },
    { text: "مراجعة سريعة للأوراق ثم ألعب فورًا.", intent: "hurry", audience: "any", mood: "serious" },
    // laugh
    { text: "طاولة طيبة بروحها المرحة.", intent: "laugh", audience: "any", mood: "calm" },
    { text: "جميل، نعود لحسابات الجولة.", intent: "laugh", audience: "any", mood: "serious" },
    { text: "أدام الله المودّة يا {name}، نتابع اللعب.", intent: "laugh", audience: "any", mood: "calm" },
    // tactical
    { text: "توزيع الأوراق يفرض الخيار الأنسب.", intent: "tactical", audience: "partner", mood: "serious" },
    { text: "قراءتي للمّة واضحة، اترك القرار لي.", intent: "tactical", audience: "partner", mood: "calm" },
    { text: "أختار أقل ورقة رابحة حفظًا للعقد.", intent: "tactical", audience: "partner", mood: "serious" },
    // luck
    { text: "اليد الضعيفة تُدار بالصبر وتقليل الخسائر.", intent: "luck", audience: "partner", mood: "serious" },
    { text: "التوزيع متقلّب، والحساب الدقيق يعوّضه.", intent: "luck", audience: "partner", mood: "calm" },
    { text: "ما تسمّونه حظًا هو قراءة للأنواع المقطوعة.", intent: "luck", audience: "opponent", mood: "serious" },
    { text: "الأرقام على المدى الطويل تكافئ التخطيط.", intent: "luck", audience: "opponent", mood: "calm" },
    // shock
    { text: "انقطاع غير معتاد في النوع، نعدّل الحسبة.", intent: "shock", audience: "partner", mood: "serious" },
    { text: "مفاجأة واردة، المهم ضبط بقية الطرنيب.", intent: "shock", audience: "partner", mood: "calm" },
    { text: "نتيجة طبيعية لمراقبة الأوراق السابقة.", intent: "shock", audience: "opponent", mood: "serious" },
    { text: "القراءة المسبقة للنوع حسمت اللطشة.", intent: "shock", audience: "opponent", mood: "calm" },
    // cheer
    { text: "تقدّم مستحق، نثبّت النقاط برويّة.", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "calm" },
    { text: "خطوة ممتازة نحو إتمام العقد.", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "serious" },
    { text: "حماس محمود، نكمل العدّ حتى نحسمها.", intent: "cheer", audience: "partner", scoreContext: "behind_or_tied", mood: "serious" },
    { text: "الحساب النهائي لم يُغلق بعد.", intent: "cheer", audience: "opponent", mood: "serious" },
    // game_query
    { text: "الطرنيب في هذه الجولة هو {trump}.", intent: "game_query", queryVariant: "trump", audience: "any", mood: "serious" },
    { text: "عقدنا {bid} لطشات، نعمل على إتمامه.", intent: "game_query", queryVariant: "contract_ours", audience: "any", mood: "serious" },
    { text: "عقدهم {bid} لطشات، نترصّد كسره.", intent: "game_query", queryVariant: "contract_theirs", audience: "partner", mood: "serious" },
    { text: "العقد المسجّل في الجولة هو {bid}.", intent: "game_query", queryVariant: "contract_neutral", audience: "opponent", mood: "calm" },
    { text: "رصيدنا {myScore} مقابل {theirScore}، ولمّاتنا {myTricks}.", intent: "game_query", queryVariant: "score", audience: "any", mood: "calm" },
    // hospitality
    { text: "القهوة العربية رفيقة مجالس الطرنيب.", intent: "hospitality", audience: "any", mood: "calm" },
    { text: "أكرمكو الله، جلسة طيبة بأهلها.", intent: "hospitality", audience: "any", mood: "calm" },
    // good_game
    { text: "مباراة راقية، شكرًا لحسن المنافسة.", intent: "good_game", audience: "any", mood: "calm" },
    { text: "سعدت باللعب معكو، طبتم وطاب مساؤكو.", intent: "good_game", audience: "any", mood: "calm" },
    // fallback
    { text: "نؤجّل الحديث لما بعد الجولة يا {name}.", intent: "fallback", audience: "any", mood: "calm" },
    { text: "التركيز على الطاولة أولى الآن.", intent: "fallback", audience: "any", mood: "serious" },
    { text: "دعنا نتمّ عدّ الأوراق أولاً.", intent: "fallback", audience: "any", mood: "serious" },
    // short-memory variants (Step 3)
    { text: "تعيدون نفس الكلام، والورق لا يزال معنا.", intent: "taunt", audience: "opponent", streak: "repeat", mood: "calm" },
    { text: "كثرة المناكفة لا تزيد اللطشات شيئًا.", intent: "taunt", audience: "opponent", streak: "repeat", mood: "serious" },
    { text: "إصراركو مفهوم، لكن الميدان هو الحكم.", intent: "taunt", audience: "opponent", streak: "escalated", mood: "serious" },
    { text: "ليكن تحدّيًا شريفًا حتى آخر ورقة.", intent: "taunt", audience: "opponent", streak: "escalated", mood: "calm" },
    { text: "لا بأس يا {name}، اللطشة القادمة لنا.", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm" },
    { text: "خسارة لطشة لا تعني خسارة الجولة، نكمل.", intent: "apology", audience: "partner", context: "after_mistake", mood: "calm" },
    { text: "تجاوزنا هذه الزلّة، لنركّز في القادم.", intent: "apology", audience: "partner", context: "after_mistake", mood: "serious" },
    { text: "يكفي هذا الثناء يا {name}، الفضل لشراكتنا.", intent: "praise", audience: "any", streak: "escalated", mood: "calm" },
    { text: "تواضعنا سرّ قوّتنا، أشكرك على حسن ظنك.", intent: "praise", audience: "any", streak: "escalated", mood: "calm" },
    // live turn & remaining queries
    { text: "الدور الآن لدى {turnPlayer}.", intent: "game_query", audience: "any", queryVariant: "turn_other", mood: "calm" },
    { text: "الدور عندك يا {name}، تفضّل باللعب.", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "calm" },
    { text: "الدور عندك الآن، تفضّل باللعب.", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "calm" },
    { text: "المتبقي {remaining} حتى نهاية الجولة.", intent: "game_query", audience: "any", queryVariant: "remaining", mood: "serious" },
  ],

  humam: [
    // praise
    { text: "وحش يا {name}! بنكتسح الطاولة! 🔥", intent: "praise", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "هاد اللعب اللي بيرفع الراس! 💪", intent: "praise", audience: "partner", mood: "excited", emoji: "💪" },
    { text: "ملوك الطاولة إحنا، دعس للنهاية! 🔥", intent: "praise", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "يسعد هالشراكة النارية، ما حدا قدّنا! ⚡", intent: "praise", audience: "partner", mood: "excited", emoji: "⚡" },
    { text: "كلك ذوق، بس برضو حنغلبكو! 🔥", intent: "praise", audience: "opponent", mood: "teasing", emoji: "🔥" },
    { text: "حلو الاعتراف بالقوة، استعدّوا للجاي! 💪", intent: "praise", audience: "opponent", mood: "confident", emoji: "💪" },
    // focus
    { text: "اهدى عليّ يا {name}، داخل بقوة! 🔥", intent: "focus", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "صاحي ومجهّز ضربة قاضية! 💪", intent: "focus", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "عيوني عالطاولة وإيدي عالطرنيب، اطمئن! 🔥", intent: "focus", audience: "partner", mood: "confident", emoji: "🔥" },
    { text: "لا تقلق، رح أسحب طرنيبهم كلّه! ⚡", intent: "focus", audience: "partner", mood: "excited", emoji: "⚡" },
    // taunt
    { text: "ضعاف مين؟ شوفوا السكور يا شطار! 🔥", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "🔥" },
    { text: "سابقينكو بفارق ولسا بتتحدّوا؟ 😂", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "😂" },
    { text: "الطاولة طاولتنا والنقاط بتشهد! 💪", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "confident", emoji: "💪" },
    { text: "تحدّيتوني؟ هسا بفرجيكو اللعب الصح! 🔥", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "excited", emoji: "🔥" },
    { text: "حمّستوني! استعدّوا للإعصار الجاي! ⚡", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "excited", emoji: "⚡" },
    { text: "جولة وحدة بنقلب فيها الطاولة راس ععقب! 💪", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "confident", emoji: "💪" },
    // apology
    { text: "فدا راسك يا {name}، بنسحقها بالجاي! 🔥", intent: "apology", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "انسَ، رح نجيبها بقوة! 💪", intent: "apology", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "ولا تهمّك، اللطشة الجاي بناخذها غصب! ⚡", intent: "apology", audience: "partner", mood: "excited", emoji: "⚡" },
    // greeting
    { text: "يا هلا بـ {name}! يلا عالتحدي! 🔥", intent: "greeting", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "حيّ الله الجميع، استعدّوا للحماس! 🔥", intent: "greeting", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "مية هلا، الليلة سهرة طرنيب نارية! ⚡", intent: "greeting", audience: "any", mood: "happy", emoji: "⚡" },
    // hurry
    { text: "يلا يلا، نازل بالثقيل! 🔥", intent: "hurry", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "هيني نازل، ورّونا شطارتكو! ⚡", intent: "hurry", audience: "any", mood: "teasing", emoji: "⚡" },
    { text: "جاهز عالزناد، استلموا هالورقة! 💪", intent: "hurry", audience: "any", mood: "excited", emoji: "💪" },
    // laugh
    { text: "هههههه يسعد جوّك يا {name}! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه والله قعدة نار! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه حلوة، بس لا تنسوا اللعب الحامي! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    // tactical
    { text: "اترك الهجوم عليّ، عارف شو بعمل! 🔥", intent: "tactical", audience: "partner", mood: "confident", emoji: "🔥" },
    { text: "خطتي جاهزة عالطاولة، لا تشيل هم! 💪", intent: "tactical", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "خلي القيادة عندي وبفرجيك الشغل! ⚡", intent: "tactical", audience: "partner", mood: "excited", emoji: "⚡" },
    // luck
    { text: "الجرأة بتغلب الحظ، شدّ معي وبنكسرهم! 🔥", intent: "luck", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "لو الورق معاند بننتزع اللطشة بالقوة! 💪", intent: "luck", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "حظ؟ هاد هجوم كاسح ما إله حل! 🔥", intent: "luck", audience: "opponent", mood: "teasing", emoji: "🔥" },
    { text: "الشجاع عالطاولة هو اللي بيفرض حظه! 💪", intent: "luck", audience: "opponent", mood: "confident", emoji: "💪" },
    // shock
    { text: "أوف! ضربة قوية، بس رح نردّها مضاعفة! 🔥", intent: "shock", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "ولا يهمك، هسا بننزل بالثقيل عليهم! ⚡", intent: "shock", audience: "partner", mood: "confident", emoji: "⚡" },
    { text: "بوم! هاي الضربة اللي بتكسر الموازين! 🔥", intent: "shock", audience: "opponent", mood: "excited", emoji: "🔥" },
    { text: "تفاجأتوا؟ لسا الهجوم بأوله! 😂", intent: "shock", audience: "opponent", mood: "teasing", emoji: "😂" },
    // cheer
    { text: "ولعت! ما حدا بيوقف بوجهنا اليوم! 🔥", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "excited", emoji: "🔥" },
    { text: "اكتساح كامل للطاولة، كفو والله! 💪", intent: "cheer", audience: "partner", scoreContext: "ahead", mood: "excited", emoji: "💪" },
    { text: "أيوا هيك الروح! هسا بنقلبها عليهم! ⚡", intent: "cheer", audience: "partner", scoreContext: "behind_or_tied", mood: "excited", emoji: "⚡" },
    { text: "لا تحتفلوا، الإعصار لسا بالطريق! 🔥", intent: "cheer", audience: "opponent", mood: "teasing", emoji: "🔥" },
    // game_query
    { text: "الحكم {trump}! يلا نسحب أوراقهم! 🔥", intent: "game_query", queryVariant: "trump", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "طلبنا {bid}، وحنجيبه وزيادة! 💪", intent: "game_query", queryVariant: "contract_ours", audience: "any", mood: "excited", emoji: "💪" },
    { text: "طلبهم {bid}، وحنكسره بعون الله! 🔥", intent: "game_query", queryVariant: "contract_theirs", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "العقد {bid} عالطاولة، والميدان بيننا! ⚡", intent: "game_query", queryVariant: "contract_neutral", audience: "opponent", mood: "confident", emoji: "⚡" },
    { text: "السكور {myScore} إلنا و{theirScore} إلهم، ولمّاتنا {myTricks}! 🔥", intent: "game_query", queryVariant: "score", audience: "any", mood: "excited", emoji: "🔥" },
    // hospitality
    { text: "فنجان قهوة ثقيل عشان الهجوم يكمل! ☕", intent: "hospitality", audience: "any", mood: "happy", emoji: "☕" },
    { text: "أحلى سهرة وأحلى شباب عالطاولة! 🔥", intent: "hospitality", audience: "any", mood: "excited", emoji: "🔥" },
    // good_game
    { text: "معركة نارية وممتعة، كفو من الجميع! 🔥", intent: "good_game", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "تشرّفنا بالتحدي معكو، نعيدها قريب! 🤝", intent: "good_game", audience: "any", mood: "happy", emoji: "🤝" },
    // fallback
    { text: "شو هالسيرة هسا يا {name}؟ ركّز بالورق! 😂", intent: "fallback", audience: "any", mood: "playful", emoji: "😂" },
    { text: "خلّونا بالمعركة عالطاولة أول! 🔥", intent: "fallback", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "بعد ما نحسم الجولة بنحكي بكل إشي! ⚡", intent: "fallback", audience: "any", mood: "confident", emoji: "⚡" },
    // short-memory variants (Step 3)
    { text: "رجعنا نولّعها تاني؟ أهلاً بالتحدّي! 🔥", intent: "taunt", audience: "opponent", streak: "repeat", mood: "excited", emoji: "🔥" },
    { text: "كمان مرّة؟ هيك بتحمّسوني زيادة! 💪", intent: "taunt", audience: "opponent", streak: "repeat", mood: "confident", emoji: "💪" },
    { text: "ثلاث مرّات؟ هسا بدها لعب ناري عالآخر! 🔥", intent: "taunt", audience: "opponent", streak: "escalated", mood: "excited", emoji: "🔥" },
    { text: "أعلنتوا الحرب الودّية؟ استلموا الرد بالورق! ⚡", intent: "taunt", audience: "opponent", streak: "escalated", mood: "excited", emoji: "⚡" },
    { text: "فداك يا {name}، راحت لطشة وبنكسرهم بالجاي 🔥", intent: "apology", audience: "partner", context: "after_mistake", mood: "excited", emoji: "🔥" },
    { text: "ولا يهمك، القوّة بتبان لمّا نعوّضها سوا 💪", intent: "apology", audience: "partner", context: "after_mistake", mood: "confident", emoji: "💪" },
    { text: "انسَ اللطشة اللي راحت، الجاية كلها إلنا! ⚡", intent: "apology", audience: "partner", context: "after_mistake", mood: "excited", emoji: "⚡" },
    { text: "وقفوا مدح يا {name}، هسا بطير للسقف! 😂", intent: "praise", audience: "any", streak: "escalated", mood: "playful", emoji: "😂" },
    { text: "يا وحش بكفّي، هيك رح أصدق حالي أسطورة! 🔥", intent: "praise", audience: "any", streak: "escalated", mood: "excited", emoji: "🔥" },
    // live turn & remaining queries
    { text: "الدور عند {turnPlayer}، يلا نولّعها! 🔥", intent: "game_query", audience: "any", queryVariant: "turn_other", mood: "excited", emoji: "🔥" },
    { text: "دورك إنت يا {name}، انزل بقوة! 💪", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "excited", emoji: "💪" },
    { text: "دورك إنت هسا، اضرب ورقتك! 💪", intent: "game_query", audience: "any", queryVariant: "turn_self", mood: "excited", emoji: "💪" },
    { text: "ضايل {remaining} نار على آخر الجولة! 🔥", intent: "game_query", audience: "any", queryVariant: "remaining", mood: "excited", emoji: "🔥" },
  ],
};

export interface SelectFreeTextReplyInput {
  personaId?: string;
  intent: FreeTextIntent;
  queryTopic?: FreeTextQueryTopic;
  roundFacts?: FreeTextRoundFacts;
  isPartner: boolean;
  responderAhead: boolean;
  speakerName: string | null;
  recentTexts: readonly string[];
  rng?: DirectorRng;
  /** ردود إضافية من معجم لوحة الإدارة مفهرسة بمفتاح الصوت (walid، layaan، …). */
  extraLinesByVoice?: Readonly<Record<string, readonly FreeTextReplyLine[]>>;
  /** مستوى تكرار النية من ذاكرة المباراة القصيرة (الخطوة 3). */
  streak?: HumanTalkStreak;
  /** سياق خاص للرد (مثل الاعتذار عقب أكلة خاسرة). */
  replyContext?: HumanTalkReplyContext;
}

/** صياغة عربية سليمة لعدد اللطشات المتبقية (لطشة وحدة، لطشتين، 3–10 لطشات، 11+ لطشة). */
export function formatRemainingTricksArabic(remaining: number): string {
  const n = Math.max(0, Math.floor(remaining));
  if (n === 0) return "ولا لطشة";
  if (n === 1) return "لطشة وحدة";
  if (n === 2) return "لطشتين";
  if (n <= 10) return `${n} لطشات`;
  return `${n} لطشة`;
}

function renderReply(
  line: FreeTextReplyLine,
  speakerName: string | null,
  roundFacts?: FreeTextRoundFacts,
): { text: string; mood: DialogueMood; emoji?: string } {
  let text =
    speakerName !== null && line.text.includes("{name}")
      ? line.text.replace("{name}", speakerName)
      : line.text;

  if (roundFacts) {
    if (roundFacts.trumpSuit && text.includes("{trump}")) {
      text = text.replace("{trump}", suitName(roundFacts.trumpSuit));
    }
    if (roundFacts.highestBid !== null && text.includes("{bid}")) {
      text = text.replace("{bid}", String(roundFacts.highestBid));
    }
    if (text.includes("{myScore}")) {
      text = text.replace("{myScore}", String(roundFacts.responderScore));
    }
    if (text.includes("{theirScore}")) {
      text = text.replace("{theirScore}", String(roundFacts.otherScore));
    }
    if (text.includes("{myTricks}")) {
      text = text.replace("{myTricks}", String(roundFacts.responderTricks));
    }
    if (roundFacts.turnPlayerName && text.includes("{turnPlayer}")) {
      text = text.replace("{turnPlayer}", roundFacts.turnPlayerName);
    }
    if (typeof roundFacts.tricksRemaining === "number" && text.includes("{remaining}")) {
      text = text.replace("{remaining}", formatRemainingTricksArabic(roundFacts.tricksRemaining));
    }
  }

  return line.emoji !== undefined
    ? { text, mood: line.mood, emoji: line.emoji }
    : { text, mood: line.mood };
}

function resolveQueryVariant(
  queryTopic: FreeTextQueryTopic | undefined,
  roundFacts: FreeTextRoundFacts | undefined,
  isPartner: boolean,
): FreeTextQueryVariant | null {
  if (!queryTopic || !roundFacts) return null;
  if (queryTopic === "trump") {
    return roundFacts.trumpSuit ? "trump" : null;
  }
  if (queryTopic === "contract") {
    if (roundFacts.highestBid === null) return null;
    if (roundFacts.bidderIsResponderTeam) return "contract_ours";
    return isPartner ? "contract_theirs" : "contract_neutral";
  }
  if (queryTopic === "turn") {
    if (roundFacts.isSenderTurn) return "turn_self";
    return roundFacts.turnPlayerName ? "turn_other" : null;
  }
  if (queryTopic === "remaining") {
    return typeof roundFacts.tricksRemaining === "number" && roundFacts.tricksRemaining >= 0
      ? "remaining"
      : null;
  }
  return "score";
}

/**
 * اختيار الرد الأنسب على رسالة اللاعب الحرة حسب صوت الشخصية، الجمهور (شريك/خصم)،
 * وحالة التقدم بالنتيجة أو حقائق الجولة الحية، مع احترام ذاكرة التصعيد والسياق وتفادي التكرار.
 */
export function selectFreeTextReply(
  input: SelectFreeTextReplyInput,
): { text: string; mood: DialogueMood; emoji?: string } | null {
  const rng = input.rng ?? Math.random;
  const voiceKey = resolveDialogueVoiceKey(input.personaId);
  const builtInBank = FREE_TEXT_REPLIES[voiceKey] ?? FREE_TEXT_REPLIES.walid;
  const extraLines = input.extraLinesByVoice?.[voiceKey];
  const bank: readonly FreeTextReplyLine[] =
    extraLines && extraLines.length > 0 ? [...builtInBank, ...extraLines] : builtInBank;
  const targetAudience: "partner" | "opponent" = input.isPartner ? "partner" : "opponent";
  const desiredScore: "ahead" | "behind_or_tied" = input.responderAhead ? "ahead" : "behind_or_tied";

  const queryVariant =
    input.intent === "game_query"
      ? resolveQueryVariant(input.queryTopic, input.roundFacts, input.isPartner)
      : null;

  // تحويل ذكي إذا وجّه اللاعب نية خاصة بالشريك لخصم بالاسم أو العكس، أو إذا سُئل سؤال جولة قبل اكتمال المزايدة
  const effectiveIntent: FreeTextIntent =
    input.intent === "game_query" && queryVariant === null
      ? "fallback"
      : !input.isPartner && (input.intent === "focus" || input.intent === "tactical")
        ? "taunt"
        : !input.isPartner && input.intent === "apology"
          ? "fallback"
          : input.intent === "taunt" && input.isPartner
            ? "focus"
            : input.intent;

  const matchesBase = (line: FreeTextReplyLine, intentToMatch: FreeTextIntent): boolean => {
    if (line.intent !== intentToMatch) return false;
    if (line.audience !== "any" && line.audience !== targetAudience) return false;
    if (line.text.includes("{name}") && input.speakerName === null) return false;
    if (intentToMatch === "game_query" && line.queryVariant !== queryVariant) return false;
    return true;
  };

  const isStandardLine = (line: FreeTextReplyLine): boolean =>
    line.context === undefined && (line.streak === undefined || line.streak === "first");

  const compatible = bank.filter(
    (line) =>
      matchesBase(line, effectiveIntent) &&
      (line.scoreContext === undefined ||
        line.scoreContext === "any" ||
        line.scoreContext === desiredScore),
  );

  // أولوية السياق الخاص (اعتذار عقب أكلة خاسرة) ثم مستوى السلسلة (repeat / escalated) ثم الأسطر العادية
  const contextMatches =
    input.replyContext !== undefined
      ? compatible.filter((line) => line.context === input.replyContext)
      : [];

  let streakMatches: FreeTextReplyLine[] = [];
  if (contextMatches.length === 0 && (input.streak === "repeat" || input.streak === "escalated")) {
    streakMatches = compatible.filter(
      (line) => line.context === undefined && line.streak === input.streak,
    );
    if (streakMatches.length === 0 && input.streak === "escalated") {
      streakMatches = compatible.filter(
        (line) => line.context === undefined && line.streak === "repeat",
      );
    }
  }

  let candidates =
    contextMatches.length > 0
      ? contextMatches
      : streakMatches.length > 0
        ? streakMatches
        : compatible.filter(isStandardLine);

  // تفضيل السطور المطابقة لحالة النتيجة صراحةً عند وجودها (مثل taunt/cheer ahead vs behind)
  const exactScoreMatches = candidates.filter((line) => line.scoreContext === desiredScore);
  if (exactScoreMatches.length > 0) {
    candidates = exactScoreMatches;
  }

  if (candidates.length === 0 && effectiveIntent !== "fallback") {
    candidates = bank.filter((line) => matchesBase(line, "fallback") && isStandardLine(line));
  }
  if (candidates.length === 0) return null;

  const recentSet = new Set(input.recentTexts);
  const fresh = candidates.filter(
    (line) => !recentSet.has(renderReply(line, input.speakerName, input.roundFacts).text),
  );
  const pool = fresh.length > 0 ? fresh : candidates;

  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return renderReply(pool[index], input.speakerName, input.roundFacts);
}
