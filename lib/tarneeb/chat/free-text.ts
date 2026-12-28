/**
 * محلل الرسائل الحرة العربية الموسّع (Free-Text Intent & Addressee Engine).
 * يعمل محليًا بالكامل في O(1) (< 1ms) بلا اتصال شبكي وبلا تأثير على قرارات اللعب.
 */
import { getAiPersona } from "../personas";
import type { MatchState, Seat } from "../types";
import type { CompiledChatLexicon } from "./lexicon";
import { extractSpokenFirstName } from "./lines";

export type FreeTextIntent =
  | "praise"
  | "focus"
  | "taunt"
  | "apology"
  | "greeting"
  | "hurry"
  | "laugh"
  | "tactical"
  | "luck"
  | "shock"
  | "cheer"
  | "game_query"
  | "hospitality"
  | "good_game"
  | "fallback";

export type FreeTextQueryTopic = "trump" | "contract" | "score" | "turn" | "remaining";

export type FreeTextAddressee =
  | { kind: "seat"; seat: Seat }
  | { kind: "partner" }
  | { kind: "opponents" }
  | { kind: "table" };

export interface FreeTextAnalysis {
  normalized: string;
  intent: FreeTextIntent;
  addressee: FreeTextAddressee;
  /** موضوع السؤال المباشر عن حالة الجولة عند intent === "game_query". */
  queryTopic?: FreeTextQueryTopic;
  /** درجة الثقة (0..1) — تتيح ربط طبقة هجينة مستقبلاً عند الثقة المنخفضة دون إعادة هيكلة. */
  confidence: number;
  embeddedEmoji: string | null;
  /** صحيح عندما جاءت النية من معجم لوحة الإدارة لا من المعجم المدمج. */
  fromLexicon?: boolean;
}

/** المخاطَب الافتراضي لكل نية عند مطابقة عبارة من معجم لوحة الإدارة. */
const LEXICON_DEFAULT_ADDRESSEE: Record<string, "partner" | "opponents" | "table"> = {
  praise: "partner",
  focus: "partner",
  tactical: "partner",
  apology: "partner",
  hurry: "partner",
  taunt: "opponents",
};

const PRESERVED_WA_ENDINGS = new Set(["عفوا", "ايوا", "اهوا"]);

const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

const EMOJI_EXTRACT_RE =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2764}]/u;

/** استخراج أول إيموجي مضمّن داخل الرسالة الحرة إن وُجد. */
export function extractEmbeddedEmoji(raw: string): string | null {
  if (typeof raw !== "string" || raw.length === 0) return null;
  const match = raw.match(EMOJI_EXTRACT_RE);
  return match ? match[0] : null;
}

/**
 * تطبيع النص العربي الحر للدردشة:
 * - إزالة التشكيل والتطويل وعلامات الترقيم العربية (؟ ، ؛) وتوحيد الهمزات والتاء المربوطة والألف المقصورة
 * - توحيد الحروف المستعارة والأرقام الهندية (ڤ→ف، گ→ك، پ→ب، چ→ج، ٠-٩→0-9)
 * - طيّ الضحك المتكرر العربي واللاتيني (هههههه ← هه، hahahahaha ← hahaha، loooool ← lol)
 * - طيّ مدّ الحروف البشري (لعيييب ← لعيب، انتووو ضعاااف ← انتو ضعاف)
 *   دون إفساد الحروف المشددة الطبيعية في كلمات مثل (اللعب، والله، ممتاز)
 * - توحيد واو الجماعة المنتهية بألف التفريق (تعلموا ← تعلمو، بتعرفوا ← بتعرفو)
 */
export function normalizeArabicChatInput(raw: string): string {
  if (typeof raw !== "string") return "";
  const base = raw
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ڤ/g, "ف")
    .replace(/پ/g, "ب")
    .replace(/گ/g, "ك")
    .replace(/چ/g, "ج")
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)))
    .toLowerCase()
    .replace(/[^a-z0-9\u0621-\u063A\u0641-\u064A]+/g, " ")
    .trim();

  if (!base) return "";

  const normalizedTokens = base.split(/\s+/).filter(Boolean).map((token) => {
    if (/^ه{2,}$/.test(token)) return "هه";
    if (/^(?:ha){2,}h?$/.test(token)) return "hahaha";
    if (/^lo+l$/.test(token)) return "lol";
    // 1) أي حرف مكرر 3 مرات فأكثر يُطوى لحرف واحد (لعيييب -> لعيب، معلممم -> معلم)
    let word = token.replace(/(.)\1{2,}/g, "$1");
    // 2) حروف المد العربية (ا، و، ي) المكررة مرتين فأكثر تُطوى (فناان -> فنان، ضعااف -> ضعاف)
    // بينما الحروف الصحيحة المزدوجة طبيعيًا (لل في اللعب/والله، مم في ممتاز) تبقى سليمة
    word = word.replace(/([اوي])\1+/g, "$1");
    // 3) توحيد ألف التفريق بعد واو الجماعة في الكلمات الطويلة (تعلموا -> تعلمو، انتوا -> انتو)
    if (word.length >= 4 && word.endsWith("وا") && !PRESERVED_WA_ENDINGS.has(word)) {
      word = word.slice(0, -1);
    }
    return word;
  });

  return normalizedTokens.join(" ");
}

function normSet(items: Iterable<string>): ReadonlySet<string> {
  const out = new Set<string>();
  for (const item of items) {
    const n = normalizeArabicChatInput(item);
    if (n) out.add(n);
  }
  return out;
}

function normPhrases(items: readonly string[]): readonly string[] {
  const out: string[] = [];
  for (const item of items) {
    const n = normalizeArabicChatInput(item);
    if (n) out.push(n);
  }
  return out;
}

const NEGATION_TOKENS = normSet(["ما", "مش", "مو", "لا", "بلاش", "بدون", "بطلت", "بطلتو"]);

/** عبارات مدح عربية أصيلة تحتوي «ما» أو «لا» غير النافية للمهارة — تُستثنى قبل فحص النفي. */
const NON_NEGATING_PRAISE_IDIOMS = normPhrases([
  "ما شاء الله",
  "ماشاء الله",
  "ما شالله",
  "ماشالله",
  "ما قصرت",
  "ما قصرتي",
  "ما قصرتو",
  "لا يعلي عليك",
  "لا يعلي عليكي",
  "لا قوه الا بالله",
  "ما في مثلك",
  "ما في زيك",
  "لا كلام بعدك",
  "بلا شك",
]);

/** النفي الفعلي الفلسطيني بلاحقة «-ش» (بتعرفش، مبتعرفش، بتعرفوش، بتلعبوش، بتفهمش...). */
const PALESTINIAN_SH_SKILL_RE = /^(?:ما)?م?ب?[تني]?(?:عرف|فهم|لعب|قدر|شوف|فلح)(?:ي|و)?ش$/;

const PARTNER_CUE_TOKENS = normSet([
  "شريك",
  "شريكي",
  "شريكتي",
  "زميل",
  "زميلي",
  "صاحبي",
  "خوي",
  "اخوي",
  "رفيقي",
]);

const OPPONENT_CUE_TOKENS = normSet([
  "انتو",
  "انتم",
  "انتن",
  "خصم",
  "خصمي",
  "خصوم",
  "الخصم",
  "الخصوم",
  "فريقكم",
  "فريقكو",
]);

const PLURAL_OPPONENT_VERB_TOKENS = normSet([
  "انتو",
  "انتم",
  "بتعرفو",
  "تعرفو",
  "بتلعبو",
  "تلعبو",
  "بتفهمو",
  "تفهمو",
  "تعلمو",
  "عملتو",
  "سويتو",
  "استسلمو",
  "انسحبو",
  "ضعاف",
  "غشم",
  "سهلين",
  "خسرانين",
  "فاشلين",
  "مساكين",
  "مبتدئين",
  "محظوظين",
]);

const GAME_QUERY_TRUMP_PHRASES = normPhrases([
  "شو الطرنيب",
  "ايش الطرنيب",
  "شو هو الطرنيب",
  "الطرنيب شو",
  "الطرنيب ايش",
  "شو الحكم",
  "ايش الحكم",
  "الحكم شو",
  "الحكم ايش",
  "شو نوع الطرنيب",
  "شو نوع الحكم",
  "ايش نوع الحكم",
  "نسيت الطرنيب",
  "نسيت الحكم",
  "ذكرني بالطرنيب",
  "ذكرني بالحكم",
]);

const GAME_QUERY_CONTRACT_PHRASES = normPhrases([
  "كم الطلب",
  "قديش الطلب",
  "شو الطلب",
  "ايش الطلب",
  "الطلب كم",
  "الطلب قديش",
  "مين طالب",
  "مين الطالب",
  "مين اللي طلب",
  "علي مين الطلب",
  "عمين الطلب",
  "ع مين الطلب",
  "كم طالبين",
  "قديش طالبين",
  "كم العقد",
  "قديش العقد",
  "شو العقد",
  "علي مين العقد",
]);

const GAME_QUERY_SCORE_PHRASES = normPhrases([
  "كم النتيجه",
  "قديش النتيجه",
  "قديش صارت النتيجه",
  "كم صارت النتيجه",
  "صارت النتيجه",
  "شو النتيجه",
  "النتيجه كم",
  "النتيجه قديش",
  "كم السكور",
  "قديش السكور",
  "كم صار السكور",
  "قديش صار السكور",
  "شو السكور",
  "السكور كم",
  "السكور قديش",
  "كم النقاط",
  "قديش النقاط",
  "كم لطشه معنا",
  "كم لمه معنا",
  "كم لطشه النا",
  "كم لمه النا",
  "كم اكلنا",
  "قديش اكلنا",
  "كم صرنا",
  "قديش صرنا",
  "كم مجموعنا",
]);

const GAME_QUERY_TURN_PHRASES = normPhrases([
  "مين عليه الدور",
  "على مين الدور",
  "علي مين الدور",
  "ع مين الدور",
  "عمين الدور",
  "دور مين",
  "الدور على مين",
  "الدور علي مين",
  "الدور ع مين",
  "الدور عمين",
  "الدور لمين",
  "مين بيلعب",
  "مين يلعب",
  "هسا دور مين",
  "مين الدور",
]);

const GAME_QUERY_REMAINING_PHRASES = normPhrases([
  "كم اكله ضايل",
  "كم لطشه ضايل",
  "كم لمه ضايل",
  "كم اكله باقي",
  "كم لطشه باقي",
  "كم لمه باقي",
  "كم ورقه ضايل",
  "كم ورقه باقي",
  "قديش ضايل",
  "قديش باقي",
  "كم ضايل",
  "كم باقي",
  "ضايل كم اكله",
  "ضايل كم لطشه",
  "باقي كم اكله",
  "باقي كم لطشه",
]);

const TACTICAL_CARD_NOUNS = normSet([
  "بستوني",
  "البستوني",
  "كبه",
  "الكبه",
  "سباتي",
  "السباتي",
  "ديناري",
  "الديناري",
  "طرنيب",
  "الطرنيب",
  "حكم",
  "الحكم",
  "اكه",
  "الاكه",
  "اص",
  "الاص",
  "شيخ",
  "الشيخ",
  "شايب",
  "الشايب",
  "بنت",
  "البنت",
  "ولد",
  "الولد",
]);

const TACTICAL_PHRASES = normPhrases([
  "لا تقص",
  "اوعي تقص",
  "بلاش تقص",
  "معك قص",
  "عندك قص",
  "معكي قص",
  "عندكي قص",
  "معك طرنيب",
  "عندك طرنيب",
  "في قص",
  "ناشف من",
  "فاضي من",
  "ارمي صغير",
  "ارمي واطي",
  "ارمي عالي",
  "عيد النوع",
  "ارجع لنوعي",
  "شوف نوعي",
  "وفر الطرنيب",
  "خلي الطرنيب",
  "نظف الطرنيب",
  "احرق الطرنيب",
  "اسحب حكم",
  "اسحب الطرنيب",
  "شيل الاكه",
  "انزل بالاص",
  "شوف شو فتحت",
  "قاطع كبه",
  "قاطع بستوني",
  "قاطع سباتي",
  "قاطع ديناري",
]);

const TACTICAL_VERBS = normSet([
  "العب",
  "العبي",
  "تلعب",
  "تلعبي",
  "اسحب",
  "اسحبي",
  "تسحب",
  "تسحبي",
  "قص",
  "قصي",
  "تقص",
  "تقصي",
  "اقطع",
  "اقطعي",
  "تقطع",
  "تقطعي",
  "افتح",
  "افتحي",
  "تفتح",
  "تفتحي",
  "ارمي",
  "ترمي",
  "نزلي",
  "نزل",
  "تنزل",
  "تنزلي",
  "اعطي",
  "هات",
  "هاتي",
  "خلي",
  "وفر",
  "وفري",
  "نظف",
  "شحط",
  "معي",
  "معاي",
  "عندي",
  "قاطع",
  "مقطوع",
]);

const GOOD_GAME_PHRASES = normPhrases([
  "لعبه حلوه",
  "جوله حلوه",
  "مباراه حلوه",
  "جيم حلو",
  "شكرا عاللعب",
  "يسلمو عاللعب",
  "شكرا علي اللعب",
  "فرصه سعيده",
  "تصبحو علي خير",
  "تصبحو عخير",
  "مع السلامه",
  "استمتعت معكم",
  "استمتعت معكو",
  "تشرفنا فيكم",
  "تشرفنا فيكو",
  "نلعب كمان جوله",
  "جوله ثانيه",
  "good game",
  "well played",
]);

const GOOD_GAME_TOKENS = normSet([
  "تشرفنا",
  "استمتعت",
  "استمتعنا",
  "وداعا",
  "gg",
  "wp",
]);

const HOSPITALITY_PHRASES = normPhrases([
  "وين القهوه",
  "بدنا قهوه",
  "فنجان قهوه",
  "صب القهوه",
  "صبو القهوه",
  "وين الشاي",
  "بدنا شاي",
  "كاسه شاي",
  "بدنا كاسه شاي",
  "كاس شاي",
  "شو الضيافه",
  "وين الضيافه",
  "احلي سهره",
  "احلي قعده",
  "قعده رايقه",
  "سهره حلوه",
]);

const HOSPITALITY_TOKENS = normSet([
  "قهوه",
  "القهوه",
  "شاي",
  "الشاي",
  "ضيفونا",
  "الضيافه",
  "اركيله",
  "نرجيله",
]);

const GREETING_PHRASES = normPhrases([
  "السلام عليكم",
  "سلام عليكم",
  "وعليكم السلام",
  "صباح الخير",
  "صباح الورد",
  "صباح النور",
  "مساء الخير",
  "مسا الخير",
  "مساء الورد",
  "مسا الورد",
  "مساء النور",
  "يسعد صباح",
  "يسعد صباحك",
  "يسعد صباحكم",
  "يسعد صباحكو",
  "يسعد مسا",
  "يسعد مساك",
  "يسعد مساكم",
  "يسعد مساكو",
  "يسعد اوقاتكم",
  "يسعد اوقاتكو",
  "يسعد هالوجوه",
  "يعطيكم العافيه",
  "يعطيكو العافيه",
  "حي الله",
  "شو الاخبار",
  "كيف الحال",
  "كيف الشباب",
  "كيف الصبايا",
  "طمنوني عنكم",
  "طمنوني عنكو",
  "يا ميه هلا",
  "ميه ورده",
]);

const GREETING_TOKENS = normSet([
  "مرحبا",
  "مراحب",
  "اهلا",
  "اهلين",
  "هلا",
  "منور",
  "منوره",
  "منورين",
  "كيفكم",
  "كيفكو",
  "شلونكم",
  "شلونكو",
  "تحياتي",
  "سلامات",
]);

const LUCK_SELF_PHRASES = normPhrases([
  "ورقي ميت",
  "ورق ميت",
  "ورقي زفت",
  "ورقي تعبان",
  "ورقي ضعيف",
  "ورقي سيئ",
  "ما معي ورق",
  "معيش ورق",
  "ولا ورقه معي",
  "ما معي ولا",
  "معيش ولا",
  "شو هالحظ",
  "حظي زفت",
  "حظي تعبان",
  "حظي سيئ",
  "حظي عاثر",
  "ما في حظ",
  "مفيش حظ",
  "الورق معاند",
  "التوزيعه ظالمه",
  "شو هالتوزيعه",
  "شو هالورق",
]);

const LUCK_OPPONENT_PHRASES = normPhrases([
  "حظكم نار",
  "حظكو نار",
  "حظكم قوي",
  "حظكو قوي",
  "حظكم حلو",
  "حظكو حلو",
  "ماشيه معكم",
  "ماشيه معكو",
  "بالحظ فايزين",
  "فايزين بالحظ",
  "الورق كله معكم",
  "الورق كله معكو",
  "التوزيعه معكم",
  "التوزيعه معكو",
]);

const LUCK_TOKENS = normSet([
  "حظي",
  "نحس",
  "منحوس",
  "منحوسه",
  "حظكم",
  "حظكو",
  "محظوظ",
  "محظوظين",
  "بالحظ",
]);

const LUCK_OPPONENT_MARKERS = normSet([
  "حظكم",
  "حظكو",
  "محظوظين",
  "بالحظ",
  "معكم",
  "معكو",
]);

const TAUNT_PHRASES = normPhrases([
  "ما بتعرفو",
  "ما تعرفو",
  "مش عارفين",
  "مو عارفين",
  "ما بتفهمو",
  "تعلمو اللعب",
  "تعلمو الطرنيب",
  "تعلم الطرنيب",
  "تعلمو طرنيب",
  "شو بتلعبو",
  "شو عملتو",
  "شو سويتو",
  "شو هالحكي الفاضي",
  "حكي فاضي",
  "كلام فاضي",
  "يا عمي ارحمنا",
  "ارحمنا شوي",
  "ارحمونا شوي",
  "شوف كيف بنلعب",
  "شوفو كيف بنلعب",
  "اتفرج كيف بنلعب",
  "اتفرجو كيف بنلعب",
  "هيك بنلعب",
  "حرام عليكم",
  "حرام عليكو",
  "راحت عليكم",
  "راحت عليكو",
  "خلصت عليكم",
  "خلصت عليكو",
  "ولا اشي",
  "علي الفاضي",
  "عالفاضي",
  "جهزو حالكم",
  "جهزو حالكو",
  "ما الكم امل",
  "ما الكو امل",
  "روحو نامو",
  "نامو احسن",
  "صفر عالشمال",
  "ولا لطشه",
  "جبنا خبركم",
  "جبنا خبركو",
  "شو هالمستوي",
  "مستواكم ضعيف",
  "مستواكو ضعيف",
  "مسحنا الطاوله",
  "سلمو الورق",
  "ارمو الورق",
  "ما في مهرب",
  "باي باي",
]);

const TAUNT_TOKENS = normSet([
  "ضعاف",
  "غشم",
  "غشيم",
  "سهلين",
  "خسرانين",
  "مهزومين",
  "فاشلين",
  "مساكين",
  "مبتدئين",
  "هواه",
  "استسلمو",
  "انسحبو",
  "عالبيت",
  "اكلتوها",
  "بلعتوها",
  "شطبناكم",
  "شطبناكو",
  "جايينكم",
  "جايينكو",
  "كبوت",
  "بنكسركم",
  "بنكسركو",
  "نكسركم",
  "نكسركو",
  "كسرناكم",
  "كسرناكو",
  "بنجيبكم",
  "بنجيبكو",
  "نهزمكم",
  "نهزمكو",
  "هزمناكم",
  "هزمناكو",
  "نغلبكم",
  "نغلبكو",
  "غلبناكم",
  "غلبناكو",
  "بتخسرو",
  "حتخسرو",
  "هتخسرو",
  "بتتحدو",
]);

const CHEER_PHRASES = normPhrases([
  "طار الطلب",
  "طار طلبهم",
  "انكسر الطلب",
  "الجوله النا",
  "المباراه النا",
  "الطاوله النا",
  "مبروك علينا",
  "ولعت الطاوله",
  "نار الطاوله",
  "هيك اللعب",
  "ايوا هيك",
  "يا سلام",
  "الله اكبر",
  "شدو الهمه",
  "شدو حيلكو",
  "شدو حيلكم",
  "شد حيلك",
  "شدي حيلك",
  "همتكو",
  "همتكم",
  "قربنا نفوز",
]);

const CHEER_TOKENS = normSet([
  "كسرناهم",
  "انكسرو",
  "جبناها",
  "حسمناها",
  "ولعت",
  "شعللت",
  "مسيطرين",
  "دعس",
  "فوزنا",
]);

const FOCUS_PHRASES = normPhrases([
  "ركز معي",
  "ركزي معي",
  "خليك معي",
  "خليكي معي",
  "اصحي معي",
  "اصحا معي",
  "صحصح معي",
  "صحصحي معي",
  "فتح عينك",
  "فتحي عينك",
  "شد حيلك",
  "شدي حيلك",
  "شد الهمه",
  "هدي اللعب",
  "هدي شوي",
  "شوي شوي",
  "علي مهلك",
  "بلاش تسرع",
  "لا تتسرع",
  "عد الورق",
  "احسب الورق",
  "عد الطرنيب",
  "فكر شوي",
  "فكر قبل",
  "وين مخك",
  "وين عقلك",
  "وين رايح",
  "مالك اليوم",
  "شو مالك",
  "شكلك نايم",
  "شو بتلعب",
  "شو بتلعبي",
  "شو هاللعب",
  "شو عملت",
  "شو عملتي",
  "شو سويت",
  "شو سويتي",
  "ليش هيك",
  "ليش قصيت",
  "ليش قصيتي",
  "ليش رميت",
  "ليش رميتي",
  "ليش ما قصيت",
  "خربت اللطشه",
  "راح الطلب",
  "حرام عليك",
  "ما بتعرف تلعب",
  "ما بتعرفي تلعبي",
  "مش عارف تلعب",
]);

const FOCUS_TOKENS = normSet([
  "ركز",
  "ركزي",
  "صحصح",
  "صحصحي",
  "انتبه",
  "انتبهي",
  "اصحي",
  "اصحا",
  "نايم",
  "نايمه",
  "نعسان",
  "عمهلك",
  "روق",
  "روقي",
  "تسرعت",
  "تسرعتي",
  "ضيعنا",
  "ضيعتنا",
  "غلطت",
  "غلطتيش",
]);

const PRAISE_PHRASES = normPhrases([
  "صح عليك",
  "صح عليكي",
  "برافو عليك",
  "الله عليك",
  "الله محييك",
  "يسلم ايديك",
  "تسلم ايدك",
  "تسلم ايديك",
  "عاشت ايدك",
  "يسعد قلبك",
  "يسعد دينك",
  "يسعد روحك",
  "بيضت الوجه",
  "رفعت راسنا",
  "قدها وقدود",
  "وحش الطاوله",
  "سيد الطاوله",
  "كفو عليك",
  "كفو عليكم",
  "كفو عليكو",
  "يا عيني عليك",
  "شغل نظيف",
  "شغل معلمين",
  "شغل مرتب",
  "ما شاء الله",
  "ماشاء الله",
  "ما شالله",
  "ما قصرت",
  "ما قصرتي",
  "ما قصرتو",
  "لا يعلي عليك",
  "لا يعلي عليكي",
  "علي راسي",
  "على راسي",
  "عراسي",
  "يسلم راسك",
  "يا غالي",
  "كلك ذوق",
]);

const PRAISE_TOKENS = normSet([
  "لعيب",
  "لعيبه",
  "فنان",
  "فنانه",
  "فنانين",
  "فنانات",
  "معلم",
  "معلمه",
  "معلمين",
  "معلمات",
  "وحش",
  "وحوش",
  "كفو",
  "بطل",
  "بطله",
  "ابطال",
  "ملك",
  "ملكه",
  "ملوك",
  "برنس",
  "دكتور",
  "دكتوره",
  "حريف",
  "حريفه",
  "حريفين",
  "عالمي",
  "عالميه",
  "عبقري",
  "عبقريه",
  "سبع",
  "ذيب",
  "ديب",
  "صقر",
  "حوت",
  "كينج",
  "رايق",
  "رايقه",
  "قدها",
  "مرتب",
  "نجم",
  "نجوم",
  "بيضتها",
  "عشت",
  "ممتاز",
  "ممتازه",
  "رهيب",
  "رهيبه",
  "اسطوره",
  "اسطوري",
  "اساطير",
  "رائع",
  "رائعه",
  "مبدع",
  "مبدعه",
  "مبدعين",
  "شاطر",
  "شاطره",
  "شاطرين",
  "شاطرات",
  "ذكي",
  "ذكيه",
  "برافو",
  "عاش",
  "عاشت",
  "ملعوبه",
  "تسلم",
  "تسلمي",
  "يسلمو",
  "كبير",
  "كبار",
  "فخم",
  "ابدعت",
  "ابدعتي",
  "ماشالله",
]);

const SKILL_WORDS_SENSITIVE_TO_NEGATION = normSet([
  ...PRAISE_TOKENS,
  "بتعرف",
  "تعرف",
  "بتعرفي",
  "بتعرفو",
  "تعرفو",
  "بتفهم",
  "بتفهمو",
]);

const APOLOGY_PHRASES = normPhrases([
  "راحت علي",
  "راحت مني",
  "راحت من ايدي",
  "ما انتبهت",
  "غصب عني",
  "حقك علي",
  "حقكم علي",
  "حقكو علي",
  "لا تواخذني",
  "لا تواخذوني",
  "ما كان معي غيرها",
  "ما كان عندي غيرها",
  "ما معي غيرها",
  "العتب عالنظر",
  "ما عديت الورق",
]);

const APOLOGY_TOKENS = normSet([
  "اسف",
  "اسفه",
  "اعتذر",
  "بعتذر",
  "غلطتي",
  "ذنبي",
  "سامحني",
  "سامحيني",
  "سامحوني",
  "عفوا",
  "معليش",
  "معلش",
  "بسيطه",
  "نسيت",
  "تورطت",
  "انجبرت",
  "مضطر",
  "مضطره",
  "خربطت",
  "تلخبطت",
  "سهيت",
]);

const SHOCK_PHRASES = normPhrases([
  "مش معقول",
  "مو معقول",
  "غير معقول",
  "شو هاد",
  "ايش هاد",
  "كيف هيك",
  "كيف قصها",
  "كيف قصيتها",
  "كيف انقصت",
  "انقصت الاكه",
  "راحت الاكه",
  "من وين جبتها",
  "من وين طلعت",
  "من وين طلع",
  "يا ساتر",
  "يا لطيف",
  "يا ويلي",
  "نهار ابيض",
  "يخرب بيت",
  "يخرب بيتك",
  "شو هالقصه",
  "اخدتني بالغدر",
  "اخذتني بالغدر",
  "بالغدر",
]);

const SHOCK_TOKENS = normSet([
  "اوف",
  "اف",
  "مستحيل",
  "معقول",
  "صدمه",
  "مصدوم",
  "انقصت",
  "بلعناها",
  "ول",
  "احا",
  "واو",
  "غدر",
  "غدرني",
  "غدرتني",
]);

const HURRY_PHRASES = normPhrases([
  "شو صاير",
  "ليش التاخير",
  "خلصونا عاد",
  "ارمي عاد",
  "نزل ورقه",
  "دور مين",
  "دورك العب",
  "سنه بترمي",
  "مشان الله العب",
]);

const HURRY_TOKENS = normSet([
  "يلا",
  "يللا",
  "العب",
  "العبي",
  "العبو",
  "بسرعه",
  "سريع",
  "استعجل",
  "استعجلي",
  "استعجلو",
  "خلصنا",
  "خلصونا",
  "تحرك",
  "تحركو",
  "وينك",
  "وينكم",
  "وينكو",
  "نمت",
  "نمتي",
  "نمتو",
  "نامو",
  "نمنا",
  "زهقنا",
  "ملينا",
  "طولت",
  "طولتي",
  "طولتو",
]);

const LAUGH_PHRASES = normPhrases([
  "متت ضحك",
  "فرطت ضحك",
  "فطست ضحك",
  "يقطع شرك",
  "يقطع شركم",
  "يقطع شركو",
  "دمك خفيف",
]);

const LAUGH_TOKENS = normSet([
  "هه",
  "هاها",
  "هيهي",
  "ضحكتني",
  "ضحكتوني",
  "بتضحك",
  "حلوه",
  "نكته",
  "فرطت",
  "فطست",
  "نهفه",
  "مسخره",
  "لوول",
  "lol",
  "lmao",
  "haha",
  "hahaha",
]);

function hasAnyToken(tokens: readonly string[], set: ReadonlySet<string>): boolean {
  for (const token of tokens) {
    if (set.has(token)) return true;
  }
  return false;
}

function hasAnyPhrase(padded: string, phrases: readonly string[]): boolean {
  for (const phrase of phrases) {
    if (padded.includes(` ${phrase} `)) {
      return true;
    }
  }
  return false;
}

/** أطول عبارة من معجم لوحة الإدارة مطابقة (العبارات مرتبة الأطول أولًا عند التحويل). */
function matchLexiconPhrase(padded: string, lexicon: CompiledChatLexicon | undefined) {
  if (!lexicon) return null;
  for (const entry of lexicon.phrases) {
    if (padded.includes(` ${entry.phrase} `)) return entry;
  }
  return null;
}

/** مطابقة أسماء الأوراق والأنواع حتى مع اتصال حروف الجر (بالكبة، بالطرنيب، عالبستوني، للطرنيب). */
function hasTacticalCardNoun(tokens: readonly string[]): boolean {
  for (const token of tokens) {
    if (TACTICAL_CARD_NOUNS.has(token)) return true;
    const withoutCompoundPrep = token.replace(/^(?:بال|عال|فال|لل)/, "");
    if (withoutCompoundPrep !== token && TACTICAL_CARD_NOUNS.has(withoutCompoundPrep)) {
      return true;
    }
    if (token.length >= 4 && /^[بعفل]/.test(token) && TACTICAL_CARD_NOUNS.has(token.slice(1))) {
      return true;
    }
  }
  return false;
}

function detectGameQueryTopic(padded: string): FreeTextQueryTopic | null {
  if (hasAnyPhrase(padded, GAME_QUERY_TRUMP_PHRASES)) return "trump";
  if (hasAnyPhrase(padded, GAME_QUERY_CONTRACT_PHRASES)) return "contract";
  if (hasAnyPhrase(padded, GAME_QUERY_SCORE_PHRASES)) return "score";
  if (hasAnyPhrase(padded, GAME_QUERY_TURN_PHRASES)) return "turn";
  if (hasAnyPhrase(padded, GAME_QUERY_REMAINING_PHRASES)) return "remaining";
  return null;
}

/** إزالة عبارات المدح الاصطلاحية التي تحتوي «ما/لا» قبل فحص رموز النفي. */
function stripNonNegatingPraiseIdioms(padded: string): string {
  let cleaned = padded;
  for (const idiom of NON_NEGATING_PRAISE_IDIOMS) {
    cleaned = cleaned.split(` ${idiom} `).join(" ");
  }
  return cleaned;
}

/** اكتشاف مناداة لاعب محدد بالاسم (اسم المقعد الكامل، الاسم الأول، أو اسم الشخصية). */
function detectNamedSeat(padded: string, state: MatchState, senderId: Seat): Seat | null {
  const genericNames = new Set(["انت", "اللاعب", "لاعب", "ضيف", "شريك"]);
  let bestSeat: Seat | null = null;
  let bestLength = 0;

  for (const player of state.players ?? []) {
    if (!player || player.seat === senderId) continue;
    const candidates = new Set<string>();
    const fullNorm = normalizeArabicChatInput(player.name ?? "");
    if (fullNorm.length >= 2 && !genericNames.has(fullNorm)) {
      candidates.add(fullNorm);
    }
    const firstSpoken = extractSpokenFirstName(player.name);
    if (firstSpoken) {
      const firstNorm = normalizeArabicChatInput(firstSpoken);
      if (firstNorm.length >= 2 && !genericNames.has(firstNorm)) {
        candidates.add(firstNorm);
      }
    }
    if (player.personaId) {
      try {
        const personaName = normalizeArabicChatInput(getAiPersona(player.personaId)?.name ?? "");
        if (personaName.length >= 2 && !genericNames.has(personaName)) {
          candidates.add(personaName);
        }
      } catch {
        // ignore unknown persona ids
      }
    }

    for (const candidate of candidates) {
      const matched =
        padded.includes(` ${candidate} `) ||
        padded.includes(` يا${candidate} `);
      if (matched && candidate.length > bestLength) {
        bestLength = candidate.length;
        bestSeat = player.seat;
      }
    }
  }
  return bestSeat;
}

/** تحليل رسالة اللاعب الحرة إلى (نية + مخاطَب + موضوع سؤال إن وجد + درجة ثقة + إيموجي مضمّن). */
export function analyzeFreeTextMessage(
  raw: string,
  state: MatchState,
  senderId: Seat = 0,
  lexicon?: CompiledChatLexicon,
): FreeTextAnalysis {
  const embeddedEmoji = extractEmbeddedEmoji(raw);
  const normalized = normalizeArabicChatInput(raw);
  const tokens = normalized ? normalized.split(" ") : [];
  const padded = ` ${normalized} `;

  const namedSeat = normalized ? detectNamedSeat(padded, state, senderId) : null;
  const hasPartnerCue =
    hasAnyToken(tokens, PARTNER_CUE_TOKENS) ||
    tokens.some((t) => t.startsWith("ياشريك"));
  const isGreeting =
    hasAnyPhrase(padded, GREETING_PHRASES) || hasAnyToken(tokens, GREETING_TOKENS);
  const hasShSkillNegation = tokens.some((t) => PALESTINIAN_SH_SKILL_RE.test(t));
  const hasPluralShNegation = tokens.some(
    (t) => PALESTINIAN_SH_SKILL_RE.test(t) && t.endsWith("وش"),
  );
  const hasOpponentCue =
    !isGreeting &&
    (hasAnyToken(tokens, OPPONENT_CUE_TOKENS) ||
      hasAnyToken(tokens, PLURAL_OPPONENT_VERB_TOKENS) ||
      hasPluralShNegation);
  const negationScanTokens = stripNonNegatingPraiseIdioms(padded)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const hasNegation =
    hasAnyToken(negationScanTokens, NEGATION_TOKENS) || hasShSkillNegation;

  const resolveAddressee = (defaultKind: "partner" | "opponents" | "table"): FreeTextAddressee => {
    if (namedSeat !== null) return { kind: "seat", seat: namedSeat };
    if (hasPartnerCue) return { kind: "partner" };
    if (hasOpponentCue) return { kind: "opponents" };
    if (defaultKind === "partner") return { kind: "partner" };
    if (defaultKind === "opponents") return { kind: "opponents" };
    return { kind: "table" };
  };

  // 1) أسئلة حالة الجولة المباشرة (الطرنيب / الطلب / النتيجة) — تفحص قبل التكتيك
  const queryTopic = detectGameQueryTopic(padded);
  if (queryTopic !== null) {
    return {
      normalized,
      intent: "game_query",
      queryTopic,
      addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "partner" },
      confidence: 0.95,
      embeddedEmoji,
    };
  }

  const hasShockCue =
    hasAnyPhrase(padded, SHOCK_PHRASES) || hasAnyToken(tokens, SHOCK_TOKENS);
  const hasLuckCue =
    hasAnyPhrase(padded, LUCK_SELF_PHRASES) ||
    hasAnyPhrase(padded, LUCK_OPPONENT_PHRASES) ||
    hasAnyToken(tokens, LUCK_TOKENS);

  // 2) التوجيه التكتيكي بالورق والأنواع (يفحص قبل الاستعجال، مع استثناء صرخات الصدمة وشكاوى الحظ)
  const hasTacticalNoun = hasTacticalCardNoun(tokens);
  const hasTacticalVerb = hasAnyToken(tokens, TACTICAL_VERBS);
  if (
    hasAnyPhrase(padded, TACTICAL_PHRASES) ||
    (hasTacticalNoun && !hasShockCue && !hasLuckCue && (hasTacticalVerb || tokens.length <= 2))
  ) {
    return {
      normalized,
      intent: "tactical",
      addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "partner" },
      confidence: 0.92,
      embeddedEmoji,
    };
  }

  // 3) الروح الرياضية والختام والوداع (لعبة حلوة، فرصة سعيدة، تصبحوا على خير، gg)
  if (hasAnyPhrase(padded, GOOD_GAME_PHRASES) || hasAnyToken(tokens, GOOD_GAME_TOKENS)) {
    return {
      normalized,
      intent: "good_game",
      addressee: resolveAddressee("table"),
      confidence: 0.92,
      embeddedEmoji,
    };
  }

  // 4) أجواء المجلس والضيافة (قهوة، شاي، سهرة)
  if (hasAnyPhrase(padded, HOSPITALITY_PHRASES) || hasAnyToken(tokens, HOSPITALITY_TOKENS)) {
    return {
      normalized,
      intent: "hospitality",
      addressee: resolveAddressee("table"),
      confidence: 0.9,
      embeddedEmoji,
    };
  }

  // 5) التحية والسلام
  if (isGreeting && !hasAnyPhrase(padded, TAUNT_PHRASES) && !hasAnyToken(tokens, TAUNT_TOKENS)) {
    return {
      normalized,
      intent: "greeting",
      addressee: resolveAddressee("table"),
      confidence: 0.92,
      embeddedEmoji,
    };
  }

  // 6) الشكوى من الحظ/الورق الميت أو اتهام الخصوم بالحظ
  if (hasLuckCue) {
    const isOpponentLuck =
      hasAnyPhrase(padded, LUCK_OPPONENT_PHRASES) ||
      hasAnyToken(tokens, LUCK_OPPONENT_MARKERS) ||
      (hasOpponentCue && !hasAnyPhrase(padded, LUCK_SELF_PHRASES));
    return {
      normalized,
      intent: "luck",
      addressee:
        namedSeat !== null
          ? { kind: "seat", seat: namedSeat }
          : isOpponentLuck && !hasPartnerCue
            ? { kind: "opponents" }
            : { kind: "partner" },
      confidence: 0.9,
      embeddedEmoji,
    };
  }

  // 7) مدح منفي أو نفي مهارة بلاحقة -ش (مثل «مش لعيب»، «بتعرفش تلعب»، «بتعرفوش تلعبوا»)
  if (
    hasNegation &&
    (hasShSkillNegation || hasAnyToken(tokens, SKILL_WORDS_SENSITIVE_TO_NEGATION))
  ) {
    const isPluralOrOpponent =
      hasPluralShNegation ||
      hasAnyToken(tokens, PLURAL_OPPONENT_VERB_TOKENS) ||
      hasAnyToken(tokens, OPPONENT_CUE_TOKENS);
    if (isPluralOrOpponent && !hasPartnerCue) {
      return {
        normalized,
        intent: "taunt",
        addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "opponents" },
        confidence: 0.9,
        embeddedEmoji,
      };
    }
    return {
      normalized,
      intent: "focus",
      addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "partner" },
      confidence: 0.88,
      embeddedEmoji,
    };
  }

  // 8) استفزاز وتحدّي الخصوم
  if (hasAnyPhrase(padded, TAUNT_PHRASES) || hasAnyToken(tokens, TAUNT_TOKENS)) {
    const partnerSeat = ((senderId + 2) % 4) as Seat;
    if (namedSeat === partnerSeat || hasPartnerCue) {
      return {
        normalized,
        intent: "focus",
        addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "partner" },
        confidence: 0.85,
        embeddedEmoji,
      };
    }
    return {
      normalized,
      intent: "taunt",
      addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "opponents" },
      confidence: 0.92,
      embeddedEmoji,
    };
  }

  // 9) حماس الفريق والاحتفال بكسر الطلب أو السيطرة (كسرناهم، جبناها، الجولة إلنا، ولعت)
  if (hasAnyPhrase(padded, CHEER_PHRASES) || hasAnyToken(tokens, CHEER_TOKENS)) {
    return {
      normalized,
      intent: "cheer",
      addressee: resolveAddressee("partner"),
      confidence: 0.9,
      embeddedEmoji,
    };
  }

  const hasApologyCue =
    hasAnyPhrase(padded, APOLOGY_PHRASES) || hasAnyToken(tokens, APOLOGY_TOKENS);

  // 10) طلب التركيز أو معاتبة الشريك (وإن اقترن بضمير جمع/خصوم بلا شريك يتجه للاستفزاز)
  // نستثني الاعتذار الصريح («آسف غلطت»، «سامحني ما انتبهت») حتى لا يُعامَل كمعاتبة للشريك
  if (!hasApologyCue && (hasAnyPhrase(padded, FOCUS_PHRASES) || hasAnyToken(tokens, FOCUS_TOKENS))) {
    if (hasOpponentCue && !hasPartnerCue && namedSeat === null) {
      return {
        normalized,
        intent: "taunt",
        addressee: { kind: "opponents" },
        confidence: 0.88,
        embeddedEmoji,
      };
    }
    return {
      normalized,
      intent: "focus",
      addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "partner" },
      confidence: 0.9,
      embeddedEmoji,
    };
  }

  // 11) المدح والإشادة (فقط بلا نفي)
  if (!hasNegation && (hasAnyPhrase(padded, PRAISE_PHRASES) || hasAnyToken(tokens, PRAISE_TOKENS))) {
    return {
      normalized,
      intent: "praise",
      addressee: resolveAddressee("partner"),
      confidence: 0.92,
      embeddedEmoji,
    };
  }

  // 12) الاعتذار والتحسّر
  if (hasApologyCue) {
    return {
      normalized,
      intent: "apology",
      addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "partner" },
      confidence: 0.88,
      embeddedEmoji,
    };
  }

  // 13) الصدمة والذهول والتعجب من حركة أو قصّة
  if (
    hasShockCue ||
    (embeddedEmoji !== null && ["😱", "🤯", "😳", "😮"].includes(embeddedEmoji))
  ) {
    return {
      normalized,
      intent: "shock",
      addressee: resolveAddressee("table"),
      confidence: 0.88,
      embeddedEmoji,
    };
  }

  // 14) الاستعجال
  if (hasAnyPhrase(padded, HURRY_PHRASES) || hasAnyToken(tokens, HURRY_TOKENS)) {
    return {
      normalized,
      intent: "hurry",
      addressee: resolveAddressee("table"),
      confidence: 0.86,
      embeddedEmoji,
    };
  }

  // 15) الضحك والمزاح
  if (
    hasAnyPhrase(padded, LAUGH_PHRASES) ||
    hasAnyToken(tokens, LAUGH_TOKENS) ||
    (embeddedEmoji !== null && ["😂", "🤣", "😹", "😆"].includes(embeddedEmoji))
  ) {
    return {
      normalized,
      intent: "laugh",
      addressee: resolveAddressee("table"),
      confidence: 0.85,
      embeddedEmoji,
    };
  }

  // 15.5) معجم لوحة الإدارة: عبارات تعلّمناها من رسائل اللاعبين — بعد المعجم المدمج وقبل التخمين بالإيموجي
  const lexiconMatch = normalized ? matchLexiconPhrase(padded, lexicon) : null;
  if (lexiconMatch) {
    return {
      normalized,
      intent: lexiconMatch.intent,
      addressee: resolveAddressee(LEXICON_DEFAULT_ADDRESSEE[lexiconMatch.intent] ?? "table"),
      confidence: 0.7,
      embeddedEmoji,
      fromLexicon: true,
    };
  }

  // 16) استنتاج احتياطي من الإيموجي المضمّن إن لم يطابق النص أي معجم
  if (embeddedEmoji !== null) {
    if (embeddedEmoji === "☕") {
      return {
        normalized,
        intent: "hospitality",
        addressee: resolveAddressee("table"),
        confidence: 0.8,
        embeddedEmoji,
      };
    }
    if (["👏", "🔥", "💪", "👑", "🏆", "🌟", "🎯", "👍", "✨", "💎"].includes(embeddedEmoji)) {
      return {
        normalized,
        intent: "praise",
        addressee: resolveAddressee("partner"),
        confidence: 0.78,
        embeddedEmoji,
      };
    }
    if (["😭", "😢", "🥲", "😔", "😅", "😓"].includes(embeddedEmoji)) {
      return {
        normalized,
        intent: "apology",
        addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "partner" },
        confidence: 0.76,
        embeddedEmoji,
      };
    }
    if (["😡", "🤬", "😠", "😤", "😏"].includes(embeddedEmoji)) {
      return {
        normalized,
        intent: hasOpponentCue ? "taunt" : "focus",
        addressee: hasOpponentCue ? { kind: "opponents" } : resolveAddressee("partner"),
        confidence: 0.75,
        embeddedEmoji,
      };
    }
  }

  return {
    normalized,
    intent: "fallback",
    addressee: resolveAddressee("table"),
    confidence: 0.25,
    embeddedEmoji,
  };
}
