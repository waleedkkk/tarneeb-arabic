/**
 * بنك الردود الفلسطينية السياقية على رسائل الدردشة المخصصة للشخصيات الـ 7.
 * مفصول عن CONTEXTUAL_DIALOGUE_LINES حتى لا تختلط الردود المباشرة بتعليقات اللعب التلقائية.
 */
import type { DialogueMood } from "../chat-types";
import { resolveDialogueVoiceKey } from "../persona-dialogue";
import type { FreeTextIntent } from "./free-text";
import type { DirectorRng } from "./state";

export type FreeTextAudience = "partner" | "opponent" | "any";
export type FreeTextScoreContext = "ahead" | "behind_or_tied" | "any";

export interface FreeTextReplyLine {
  text: string;
  intent: FreeTextIntent;
  audience: FreeTextAudience;
  scoreContext?: FreeTextScoreContext;
  mood: DialogueMood;
  emoji?: string;
}

export const FREE_TEXT_REPLIES: Record<string, readonly FreeTextReplyLine[]> = {
  walid: [
    { text: "تلمذتك يا {name} 👏", intent: "praise", audience: "partner", mood: "happy", emoji: "👏" },
    { text: "بوجودك بنبدع عالطاولة 👏", intent: "praise", audience: "partner", mood: "happy", emoji: "👏" },
    { text: "روح رياضية طيبة 🤝", intent: "praise", audience: "opponent", mood: "calm", emoji: "🤝" },
    { text: "مركّز معك يا {name}، اطمئن 🤝", intent: "focus", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "عيني عالورق، لا تقلق 🤝", intent: "focus", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "النتيجة عالطاولة بتحكي 😉", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "confident", emoji: "😉" },
    { text: "العبرة بآخر الجولة، بنشوف 😉", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "calm", emoji: "😉" },
    { text: "فداك يا {name}، الجاي إلنا 🤝", intent: "apology", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "بسيطة، بنعوّضها باللطشات الجاي 🤝", intent: "apology", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "يا هلا يا {name}، نوّرت الطاولة ☕", intent: "greeting", audience: "any", mood: "happy", emoji: "☕" },
    { text: "أهلين، طاولة عامرة بوجودكو ☕", intent: "greeting", audience: "any", mood: "happy", emoji: "☕" },
    { text: "ثواني ونازل بالورقة 👌", intent: "hurry", audience: "any", mood: "calm", emoji: "👌" },
    { text: "يلا، الدور ماشي بهدوء 👌", intent: "hurry", audience: "any", mood: "calm", emoji: "👌" },
    { text: "دوم الضحكة يا {name} 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه يسعد هالضحكة 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "خلّي اللعب عليّ، حاسبها 👌", intent: "tactical", audience: "partner", mood: "confident", emoji: "👌" },
    { text: "شايف الطاولة، ثق بشريكك 🤝", intent: "tactical", audience: "partner", mood: "calm", emoji: "🤝" },
    { text: "خلّينا بالورق هسا يا {name} 😉", intent: "fallback", audience: "any", mood: "playful", emoji: "😉" },
    { text: "ركّز باللطشة وبعدها بنسولف ☕", intent: "fallback", audience: "any", mood: "calm", emoji: "☕" },
  ],
  jihad: [
    { text: "كفو يا {name}، شغل نار! 🔥", intent: "praise", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "إحنا قدّها عالطاولة! 🔥", intent: "praise", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "تسلم، بس لا تطمّن كثير! 😏", intent: "praise", audience: "opponent", mood: "teasing", emoji: "😏" },
    { text: "صاحي معك يا {name}، شدّ حيلك! 🔥", intent: "focus", audience: "partner", mood: "confident", emoji: "🔥" },
    { text: "مفتّح عيوني معك وبنحسمها! 💪", intent: "focus", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "طلّع عالنقاط قبل ما تحكي! 🔥", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "🔥" },
    { text: "هسا بتشوف الرد بالورق! 🔥", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "excited", emoji: "🔥" },
    { text: "انسَ اللي راح يا {name}، بنردّها! 💪", intent: "apology", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "ولا يهمك، اللطشة الجاي إلنا! 🔥", intent: "apology", audience: "partner", mood: "confident", emoji: "🔥" },
    { text: "هلا والله يا {name}! جاهزين؟ 🔥", intent: "greeting", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "يا مرحب، خلّونا نشعل الطاولة! 🔥", intent: "greeting", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "نازل فورًا، استعدّوا! ⚡", intent: "hurry", audience: "any", mood: "excited", emoji: "⚡" },
    { text: "ماشي اللعب، لا تستعجلوا! ⚡", intent: "hurry", audience: "any", mood: "confident", emoji: "⚡" },
    { text: "ههههه، الجو مولّع اليوم! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "اضحك هسا، اللعب الجد جاي! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "عندي خطة عالطاولة، اصبر عليّ! 🔥", intent: "tactical", audience: "partner", mood: "confident", emoji: "🔥" },
    { text: "قارئ الورق مليح، لا تشغل بالك! 💪", intent: "tactical", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "عيونك عالورق هسا يا {name}! ⚡", intent: "fallback", audience: "any", mood: "playful", emoji: "⚡" },
    { text: "خلّي السوالف لبعد ما نكسب! 🔥", intent: "fallback", audience: "any", mood: "excited", emoji: "🔥" },
  ],
  layaan: [
    { text: "شكرًا يا {name}، نكمّل بهدوء.", intent: "praise", audience: "partner", mood: "calm" },
    { text: "واجبنا، المهم نثبّت العقد.", intent: "praise", audience: "partner", mood: "serious" },
    { text: "شكرًا، اللعب لسا مستمر.", intent: "praise", audience: "opponent", mood: "calm" },
    { text: "مركّزة تمامًا يا {name}.", intent: "focus", audience: "partner", mood: "serious" },
    { text: "منتبِهة لكل ورقة، اطمئن.", intent: "focus", audience: "partner", mood: "calm" },
    { text: "النتيجة قدّامك بترد بهدوء.", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "serious" },
    { text: "الحكي سهل، العبرة بالخواتيم.", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "serious" },
    { text: "بتصير يا {name}، نكمّل بحذر.", intent: "apology", audience: "partner", mood: "calm" },
    { text: "بسيطة، التركيز بالباقي أهم.", intent: "apology", audience: "partner", mood: "calm" },
    { text: "أهلاً يا {name}، بالتوفيق.", intent: "greeting", audience: "any", mood: "calm" },
    { text: "مرحبًا بالجميع على الطاولة.", intent: "greeting", audience: "any", mood: "calm" },
    { text: "تأنّي ثانية بيجيب اللطشة.", intent: "hurry", audience: "any", mood: "serious" },
    { text: "دوري محسوب، حالاً بلعب.", intent: "hurry", audience: "any", mood: "calm" },
    { text: "ابتسامة لطيفة، نرجع للورق.", intent: "laugh", audience: "any", mood: "calm" },
    { text: "مليح، خلّوا التركيز حاضر.", intent: "laugh", audience: "any", mood: "serious" },
    { text: "حاسبتها بطريقتي، لا تقلق.", intent: "tactical", audience: "partner", mood: "serious" },
    { text: "قراءتي للطاولة واضحة، اطمئن.", intent: "tactical", audience: "partner", mood: "calm" },
    { text: "خلّي الكلام لبعد الجولة يا {name}.", intent: "fallback", audience: "any", mood: "calm" },
    { text: "الأولوية للورق حاليًا.", intent: "fallback", audience: "any", mood: "serious" },
  ],
  hassan: [
    { text: "يا عيني عليك يا {name}، بذوقك! 😉", intent: "praise", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "لسا ما شفت باقي المفاجآت! 😉", intent: "praise", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "شهادة من خصم؟ مقبولة! 😏", intent: "praise", audience: "opponent", mood: "teasing", emoji: "😏" },
    { text: "مفتّح عيوني الثنتين يا {name} 😉", intent: "focus", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "لا تخاف، راسم للّطشة صح 😏", intent: "focus", audience: "partner", mood: "confident", emoji: "😏" },
    { text: "إحنا ضعاف؟ شوفوا النتيجة بالأول! 😂", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "😂" },
    { text: "اصبروا لآخر الجولة وبنتحاسب! 😏", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "teasing", emoji: "😏" },
    { text: "عادي يا {name}، بنقلبها بحيلة! 😉", intent: "apology", audience: "partner", mood: "playful", emoji: "😉" },
    { text: "فداك، اللطشة الجاي من نصيبنا 👌", intent: "apology", audience: "partner", mood: "calm", emoji: "👌" },
    { text: "يا هلا يا {name}، شرّفت القعدة ☕", intent: "greeting", audience: "any", mood: "happy", emoji: "☕" },
    { text: "مراحب، جاهزين للمناورة؟ 😉", intent: "greeting", audience: "any", mood: "playful", emoji: "😉" },
    { text: "بهدّي عشان أنزّل الورقة الصح 😉", intent: "hurry", audience: "any", mood: "playful", emoji: "😉" },
    { text: "هيني نازل، لا تستعجل عرزقك 😂", intent: "hurry", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه، عجبتني هاي يا {name}! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه القعدة معكو ما بتنمّل! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "عندي لعبة أذكى عالطاولة، راقب 😉", intent: "tactical", audience: "partner", mood: "confident", emoji: "😉" },
    { text: "اترك التكتيك عليّ هالمرة 😏", intent: "tactical", audience: "partner", mood: "confident", emoji: "😏" },
    { text: "شو دخل هاد بالطرنيب يا {name}؟ 😂", intent: "fallback", audience: "any", mood: "playful", emoji: "😂" },
    { text: "هههه نخلّص اللطشة وبنفتح السيرة 😉", intent: "fallback", audience: "any", mood: "playful", emoji: "😉" },
  ],
  rania: [
    { text: "يسلم ذوقك يا {name} ✨", intent: "praise", audience: "partner", mood: "happy", emoji: "✨" },
    { text: "مع بعض بنلعب أحلى ورق 👏", intent: "praise", audience: "partner", mood: "happy", emoji: "👏" },
    { text: "لطيفة منك، بس الطاولة بيننا 😉", intent: "praise", audience: "opponent", mood: "playful", emoji: "😉" },
    { text: "صاحية معك يا {name}، خذ نفس 😌", intent: "focus", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "مركّزة ومرتّبة أوراقي، اطمئن 😌", intent: "focus", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "الأرقام بتحكي مين اللي بيلعب 😌", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "confident", emoji: "😌" },
    { text: "لا تفرحوا بدري، الجولة طويلة 😉", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "teasing", emoji: "😉" },
    { text: "ولا يهمك يا {name}، بتتعوّض 😌", intent: "apology", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "بسيطة، المهم اللطشات الجاي ✨", intent: "apology", audience: "partner", mood: "calm", emoji: "✨" },
    { text: "أهلاً يا {name}، يسعد هالمسا ✨", intent: "greeting", audience: "any", mood: "happy", emoji: "✨" },
    { text: "يا هلا بالكل، طاولة ممتعة ☕", intent: "greeting", audience: "any", mood: "happy", emoji: "☕" },
    { text: "ثانية تفكير بتفرِق باللطشة 😌", intent: "hurry", audience: "any", mood: "calm", emoji: "😌" },
    { text: "جاهزة، هيني بلعب الورقة 👌", intent: "hurry", audience: "any", mood: "calm", emoji: "👌" },
    { text: "ههههه حلوة منك يا {name} 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه جوّ الطاولة لطيف اليوم 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "فاهمة قصدك، خلّي الخطة تمشي 😉", intent: "tactical", audience: "partner", mood: "confident", emoji: "😉" },
    { text: "شايفة الورق مليح، ثق بقراري 😌", intent: "tactical", audience: "partner", mood: "calm", emoji: "😌" },
    { text: "نحكي فيها بعد الجولة يا {name} 😉", intent: "fallback", audience: "any", mood: "playful", emoji: "😉" },
    { text: "خلّينا نكسب اللطشة بالأول ✨", intent: "fallback", audience: "any", mood: "calm", emoji: "✨" },
  ],
  abdulsalam: [
    { text: "تقديرك بمحلّه يا {name}.", intent: "praise", audience: "partner", mood: "calm" },
    { text: "الأداء الجماعي هو الأساس.", intent: "praise", audience: "partner", mood: "serious" },
    { text: "أشكرك، المنافسة المحترمة بتسعدني.", intent: "praise", audience: "opponent", mood: "calm" },
    { text: "حساباتي دقيقة معك يا {name}.", intent: "focus", audience: "partner", mood: "serious" },
    { text: "كل ورقة نازلة بميزان، اطمئن.", intent: "focus", audience: "partner", mood: "calm" },
    { text: "فارق النقاط كافي للرد.", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "serious" },
    { text: "الحسم عند عدّ اللطشات، لا بالكلام.", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "serious" },
    { text: "لا بأس يا {name}، نعدّل المسار.", intent: "apology", audience: "partner", mood: "calm" },
    { text: "الخطأ وارد، المهم قراءة الباقي.", intent: "apology", audience: "partner", mood: "calm" },
    { text: "أهلاً بك يا {name} على الطاولة.", intent: "greeting", audience: "any", mood: "calm" },
    { text: "تحية طيبة للجميع، جولة موفقة.", intent: "greeting", audience: "any", mood: "calm" },
    { text: "العجلة بتضيع الحساب، لحظة.", intent: "hurry", audience: "any", mood: "serious" },
    { text: "الورقة جاهزة في وقتها.", intent: "hurry", audience: "any", mood: "calm" },
    { text: "طاولة طيبة بروحها المرحة.", intent: "laugh", audience: "any", mood: "calm" },
    { text: "جميل، نعود لحسابات الجولة.", intent: "laugh", audience: "any", mood: "serious" },
    { text: "توزيع الأوراق يفرض الخيار الأنسب.", intent: "tactical", audience: "partner", mood: "serious" },
    { text: "قراءتي للمّة واضحة، اترك القرار لي.", intent: "tactical", audience: "partner", mood: "calm" },
    { text: "نؤجّل الحديث لما بعد الجولة يا {name}.", intent: "fallback", audience: "any", mood: "calm" },
    { text: "التركيز على الطاولة أولى الآن.", intent: "fallback", audience: "any", mood: "serious" },
  ],
  humam: [
    { text: "وحش يا {name}! بنكتسح الطاولة! 🔥", intent: "praise", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "هاد اللعب اللي بيرفع الراس! 💪", intent: "praise", audience: "partner", mood: "excited", emoji: "💪" },
    { text: "كلك ذوق، بس برضو حنغلبكو! 🔥", intent: "praise", audience: "opponent", mood: "teasing", emoji: "🔥" },
    { text: "اهدى عليّ يا {name}، داخل بقوة! 🔥", intent: "focus", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "صاحي ومجهّز ضربة قاضية! 💪", intent: "focus", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "ضعاف مين؟ شوفوا السكور يا شطار! 🔥", intent: "taunt", audience: "opponent", scoreContext: "ahead", mood: "teasing", emoji: "🔥" },
    { text: "تحدّيتوني؟ هسا بفرجيكو اللعب الصح! 🔥", intent: "taunt", audience: "opponent", scoreContext: "behind_or_tied", mood: "excited", emoji: "🔥" },
    { text: "فدا راسك يا {name}، بنسحقها بالجاي! 🔥", intent: "apology", audience: "partner", mood: "excited", emoji: "🔥" },
    { text: "انسَ، رح نجيبها بقوة! 💪", intent: "apology", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "يا هلا بـ {name}! يلا عالتحدي! 🔥", intent: "greeting", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "حيّ الله الجميع، استعدّوا للحماس! 🔥", intent: "greeting", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "يلا يلا، نازل بالثقيل! 🔥", intent: "hurry", audience: "any", mood: "excited", emoji: "🔥" },
    { text: "هيني رميت، ورّونا شطارتكو! ⚡", intent: "hurry", audience: "any", mood: "teasing", emoji: "⚡" },
    { text: "هههههه يسعد جوّك يا {name}! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "ههههه والله قعدة نار! 😂", intent: "laugh", audience: "any", mood: "playful", emoji: "😂" },
    { text: "اترك الهجوم عليّ، عارف شو بعمل! 🔥", intent: "tactical", audience: "partner", mood: "confident", emoji: "🔥" },
    { text: "خطتي جاهزة عالطاولة، لا تشيل هم! 💪", intent: "tactical", audience: "partner", mood: "confident", emoji: "💪" },
    { text: "شو هالسيرة هسا يا {name}؟ ركّز بالورق! 😂", intent: "fallback", audience: "any", mood: "playful", emoji: "😂" },
    { text: "خلّونا بالمعركة عالطاولة أول! 🔥", intent: "fallback", audience: "any", mood: "excited", emoji: "🔥" },
  ],
};

export interface SelectFreeTextReplyInput {
  personaId?: string;
  intent: FreeTextIntent;
  isPartner: boolean;
  responderAhead: boolean;
  speakerName: string | null;
  recentTexts: readonly string[];
  rng?: DirectorRng;
}

function renderReply(
  line: FreeTextReplyLine,
  speakerName: string | null,
): { text: string; mood: DialogueMood; emoji?: string } {
  const text =
    speakerName !== null && line.text.includes("{name}")
      ? line.text.replace("{name}", speakerName)
      : line.text;
  return line.emoji !== undefined
    ? { text, mood: line.mood, emoji: line.emoji }
    : { text, mood: line.mood };
}

/**
 * اختيار الرد الأنسب على رسالة اللاعب الحرة حسب صوت الشخصية، الجمهور (شريك/خصم)،
 * وحالة التقدم بالنتيجة، مع تفادي التكرار القريب وتعويض الاسم الأول عند توفره.
 */
export function selectFreeTextReply(
  input: SelectFreeTextReplyInput,
): { text: string; mood: DialogueMood; emoji?: string } | null {
  const rng = input.rng ?? Math.random;
  const voiceKey = resolveDialogueVoiceKey(input.personaId);
  const bank = FREE_TEXT_REPLIES[voiceKey] ?? FREE_TEXT_REPLIES.walid;
  const targetAudience: "partner" | "opponent" = input.isPartner ? "partner" : "opponent";
  const desiredScore: "ahead" | "behind_or_tied" = input.responderAhead ? "ahead" : "behind_or_tied";

  // إذا وجّه اللاعب نية خاصة بالشريك (مثل «ركز يا همام») لخصم بالاسم، يحوّلها الخصم لتحدٍّ أو رد طاولة
  const effectiveIntent: FreeTextIntent =
    !input.isPartner && (input.intent === "focus" || input.intent === "tactical")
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
    return true;
  };

  let candidates = bank.filter(
    (line) =>
      matchesBase(line, effectiveIntent) &&
      (line.scoreContext === undefined ||
        line.scoreContext === "any" ||
        line.scoreContext === desiredScore),
  );

  // تفضيل السطور المطابقة لحالة النتيجة صراحةً عند وجودها (مثل taunt ahead vs behind)
  const exactScoreMatches = candidates.filter((line) => line.scoreContext === desiredScore);
  if (exactScoreMatches.length > 0) {
    candidates = exactScoreMatches;
  }

  if (candidates.length === 0 && effectiveIntent !== "fallback") {
    candidates = bank.filter((line) => matchesBase(line, "fallback"));
  }
  if (candidates.length === 0) return null;

  const recentSet = new Set(input.recentTexts);
  const fresh = candidates.filter(
    (line) => !recentSet.has(renderReply(line, input.speakerName).text),
  );
  const pool = fresh.length > 0 ? fresh : candidates;

  // إن توفّر الاسم الأول، نعطي أفضلية معتدلة للسطر الحامل لـ {name} إن كان ضمن المرشحين
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
  return renderReply(pool[index], input.speakerName);
}
