/**
 * محلل الرسائل الحرة العربية (Free-Text Intent & Addressee Engine).
 * يعمل محليًا بالكامل في O(1) (< 1ms) بلا اتصال شبكي وبلا تأثير على قرارات اللعب.
 */
import { getAiPersona } from "../personas";
import type { MatchState, Seat } from "../types";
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
  | "fallback";

export type FreeTextAddressee =
  | { kind: "seat"; seat: Seat }
  | { kind: "partner" }
  | { kind: "opponents" }
  | { kind: "table" };

export interface FreeTextAnalysis {
  normalized: string;
  intent: FreeTextIntent;
  addressee: FreeTextAddressee;
  /** درجة الثقة (0..1) — تتيح ربط طبقة هجينة مستقبلاً عند الثقة المنخفضة دون إعادة هيكلة. */
  confidence: number;
  embeddedEmoji: string | null;
}

const PRESERVED_WA_ENDINGS = new Set(["عفوا", "ايوا", "اهوا"]);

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
 * - إزالة التشكيل والتطويل وتوحيد الهمزات والتاء المربوطة والألف المقصورة
 * - طيّ الضحك المتكرر (هههههه ← هه)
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
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, " ")
    .trim();

  if (!base) return "";

  const normalizedTokens = base.split(/\s+/).filter(Boolean).map((token) => {
    if (/^ه{2,}$/.test(token)) return "هه";
    // 1) أي حرف مكرر 3 مرات فأكثر يُطوى لحرف واحد (لعيييب -> لعيب، معلممم -> معلم)
    let word = token.replace(/(.)\1{2,}/g, "$1");
    // 2) حروف المد (ا، و، ي) المكررة مرتين فأكثر تُطوى (فناان -> فنان، ضعااف -> ضعاف)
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

const NEGATION_TOKENS = new Set(["ما", "مش", "مو", "لا", "بلاش", "بدون", "بطلت", "بطلتو"]);

/** عبارات مدح عربية أصيلة تحتوي «ما» أو «لا» غير النافية للمهارة — تُستثنى قبل فحص النفي. */
const NON_NEGATING_PRAISE_IDIOMS = [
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
  "بلا شك",
];

/** النفي الفعلي الفلسطيني بلاحقة «-ش» (بتعرفش، مبتعرفش، بتعرفوش، بتلعبوش، بتفهمش...). */
const PALESTINIAN_SH_SKILL_RE = /^(?:ما)?م?ب?[تني]?(?:عرف|فهم|لعب|قدر|شوف)(?:ي|و)?ش$/;

const PARTNER_CUE_TOKENS = new Set([
  "شريك",
  "شريكي",
  "شريكتي",
  "زميل",
  "زميلي",
  "صاحبي",
  "خوي",
  "اخوي",
]);

const OPPONENT_CUE_TOKENS = new Set([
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

const PLURAL_OPPONENT_VERB_TOKENS = new Set([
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
  "ضعاف",
  "غشم",
  "سهلين",
  "خسرانين",
  "فاشلين",
  "مساكين",
]);

const TACTICAL_CARD_NOUNS = new Set([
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

const TACTICAL_VERBS = new Set([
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
  "معي",
  "معاي",
  "عندي",
]);

const GREETING_PHRASES = [
  "السلام عليكم",
  "سلام عليكم",
  "وعليكم السلام",
  "صباح الخير",
  "مساء الخير",
  "مسا الخير",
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
  "يعطيكم العافيه",
  "يعطيكو العافيه",
  "حي الله",
  "شو الاخبار",
];

const GREETING_TOKENS = new Set([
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
]);

const TAUNT_PHRASES = [
  "ما بتعرفو",
  "ما تعرفو",
  "مش عارفين",
  "مو عارفين",
  "ما بتفهمو",
  "تعلمو اللعب",
  "شو بتلعبو",
  "شو عملتو",
  "شو سويتو",
  "حرام عليكم",
  "حرام عليكو",
  "راحت عليكم",
  "راحت عليكو",
  "ولا اشي",
  "علي الفاضي",
  "عالفاضي",
  "جهزو حالكم",
  "جهزو حالكو",
  "ما الكم امل",
  "ما الكو امل",
];

const TAUNT_TOKENS = new Set([
  "ضعاف",
  "غشم",
  "غشيم",
  "سهلين",
  "خسرانين",
  "مهزومين",
  "فاشلين",
  "مساكين",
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

const FOCUS_PHRASES = [
  "ركز معي",
  "ركزي معي",
  "صحصح معي",
  "صحصحي معي",
  "فتح عينك",
  "فتحي عينك",
  "شد حيلك",
  "شدي حيلك",
  "هدي اللعب",
  "شو بتلعب",
  "شو بتلعبي",
  "شو هاللعب",
  "شو عملت",
  "شو عملتي",
  "شو سويت",
  "شو سويتي",
  "ليش هيك",
  "حرام عليك",
  "ما بتعرف تلعب",
  "ما بتعرفي تلعبي",
  "مش عارف تلعب",
];

const FOCUS_TOKENS = new Set([
  "ركز",
  "ركزي",
  "صحصح",
  "صحصحي",
  "انتبه",
  "انتبهي",
  "اصحي",
  "اصحا",
  "تسرعت",
  "تسرعتي",
  "ضيعنا",
  "ضيعتنا",
  "غلطت",
  "غلطتيش",
]);

const PRAISE_PHRASES = [
  "صح عليك",
  "صح عليكي",
  "برافو عليك",
  "الله عليك",
  "يسلم ايديك",
  "تسلم ايدك",
  "يا عيني عليك",
  "شغل نظيف",
  "شغل معلمين",
  "ما شاء الله",
  "ماشاء الله",
  "ما شالله",
  "ما قصرت",
  "ما قصرتي",
  "ما قصرتو",
  "لا يعلي عليك",
  "لا يعلي عليكي",
];

const PRAISE_TOKENS = new Set([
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

const SKILL_WORDS_SENSITIVE_TO_NEGATION = new Set([
  ...PRAISE_TOKENS,
  "بتعرف",
  "تعرف",
  "بتعرفي",
  "بتعرفو",
  "تعرفو",
  "بتفهم",
  "بتفهمو",
]);

const APOLOGY_PHRASES = [
  "راحت علي",
  "راحت مني",
  "ما انتبهت",
  "غصب عني",
  "حقك علي",
  "لا تواخذني",
];

const APOLOGY_TOKENS = new Set([
  "اسف",
  "اسفه",
  "اعتذر",
  "بعتذر",
  "غلطتي",
  "ذنبي",
  "سامحني",
  "سامحيني",
  "عفوا",
  "معليش",
  "معلش",
  "بسيطه",
  "نسيت",
  "تورطت",
]);

const HURRY_PHRASES = ["شو صاير", "ليش التاخير", "خلصونا عاد"];

const HURRY_TOKENS = new Set([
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
]);

const LAUGH_TOKENS = new Set([
  "هه",
  "هاها",
  "هيهي",
  "ضحكتني",
  "ضحكتوني",
  "بتضحك",
  "حلوه",
  "نكته",
  "فرطت",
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

/** تحليل رسالة اللاعب الحرة إلى (نية + مخاطَب + درجة ثقة + إيموجي مضمّن). */
export function analyzeFreeTextMessage(
  raw: string,
  state: MatchState,
  senderId: Seat = 0,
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

  // 1) التوجيه التكتيكي بالورق والأنواع (يفحص قبل الاستعجال حتى لا تلتبس «العب كبة» مع «العب»)
  const hasTacticalNoun = hasTacticalCardNoun(tokens);
  const hasTacticalVerb = hasAnyToken(tokens, TACTICAL_VERBS);
  if (hasTacticalNoun && (hasTacticalVerb || tokens.length <= 3)) {
    return {
      normalized,
      intent: "tactical",
      addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "partner" },
      confidence: 0.92,
      embeddedEmoji,
    };
  }

  // 2) التحية والسلام
  if (isGreeting && !hasAnyPhrase(padded, TAUNT_PHRASES) && !hasAnyToken(tokens, TAUNT_TOKENS)) {
    return {
      normalized,
      intent: "greeting",
      addressee: resolveAddressee("table"),
      confidence: 0.92,
      embeddedEmoji,
    };
  }

  // 3) مدح منفي أو نفي مهارة بلاحقة -ش (مثل «مش لعيب»، «بتعرفش تلعب»، «بتعرفوش تلعبوا») — Review Focus #1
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

  // 4) استفزاز وتحدّي الخصوم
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

  // 5) طلب التركيز أو معاتبة الشريك (وإن اقترن بضمير جمع/خصوم بلا شريك يتجه للاستفزاز)
  if (hasAnyPhrase(padded, FOCUS_PHRASES) || hasAnyToken(tokens, FOCUS_TOKENS)) {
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

  // 6) المدح والإشادة (فقط بلا نفي)
  if (!hasNegation && (hasAnyPhrase(padded, PRAISE_PHRASES) || hasAnyToken(tokens, PRAISE_TOKENS))) {
    return {
      normalized,
      intent: "praise",
      addressee: resolveAddressee("partner"),
      confidence: 0.92,
      embeddedEmoji,
    };
  }

  // 7) الاعتذار والتحسّر
  if (hasAnyPhrase(padded, APOLOGY_PHRASES) || hasAnyToken(tokens, APOLOGY_TOKENS)) {
    return {
      normalized,
      intent: "apology",
      addressee: namedSeat !== null ? { kind: "seat", seat: namedSeat } : { kind: "partner" },
      confidence: 0.88,
      embeddedEmoji,
    };
  }

  // 8) الاستعجال
  if (hasAnyPhrase(padded, HURRY_PHRASES) || hasAnyToken(tokens, HURRY_TOKENS)) {
    return {
      normalized,
      intent: "hurry",
      addressee: resolveAddressee("table"),
      confidence: 0.86,
      embeddedEmoji,
    };
  }

  // 9) الضحك والمزاح
  if (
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

  // 10) استنتاج احتياطي من الإيموجي المضمّن إن لم يطابق النص أي معجم
  if (embeddedEmoji !== null) {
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
