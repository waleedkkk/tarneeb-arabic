/**
 * ثوابت ودوال معجم الدردشة الخالصة (بلا zod) لمسار إقلاع العميل السريع.
 * المخططات التحققية الكاملة تبقى في `shared/chat-lexicon.ts` للخادم ولوحة الإدارة.
 */

/** النوايا التي يمكن ربط عبارات جديدة بها (بلا game_query لأنه يحتاج موضوع سؤال، وبلا fallback). */
export const CHAT_LEXICON_INTENTS = [
  "praise",
  "focus",
  "taunt",
  "apology",
  "greeting",
  "hurry",
  "laugh",
  "tactical",
  "luck",
  "shock",
  "cheer",
  "hospitality",
  "good_game",
] as const;
export type ChatLexiconIntent = (typeof CHAT_LEXICON_INTENTS)[number];

/** نوايا الردود المخصصة: نفس نوايا العبارات + ردود «لم أفهم» الاحتياطية. */
export const CHAT_LEXICON_REPLY_INTENTS = [...CHAT_LEXICON_INTENTS, "fallback"] as const;
export type ChatLexiconReplyIntent = (typeof CHAT_LEXICON_REPLY_INTENTS)[number];

export const CHAT_LEXICON_VOICES = [
  "walid",
  "jihad",
  "layaan",
  "hassan",
  "rania",
  "abdulsalam",
  "humam",
] as const;
export type ChatLexiconVoice = (typeof CHAT_LEXICON_VOICES)[number];

export const CHAT_LEXICON_AUDIENCES = ["partner", "opponent", "any"] as const;
export type ChatLexiconAudience = (typeof CHAT_LEXICON_AUDIENCES)[number];

export const CHAT_LEXICON_PHRASE_MAX = 40;
export const CHAT_LEXICON_PHRASE_MIN_NORMALIZED = 3;
export const CHAT_LEXICON_PHRASES_PER_INTENT_MAX = 60;
export const CHAT_LEXICON_REPLIES_MAX = 300;
/** الحد الأقصى لطول الرد بعد تعويض المتغيرات بأسوأ قيم ممكنة (نفس حد البنك المدمج). */
export const CHAT_REPLY_RENDERED_MAX = 50;
export const CHAT_REPLY_RAW_MAX = 64;

export const CHAT_REPLY_PLACEHOLDERS = [
  "{name}",
  "{trump}",
  "{bid}",
  "{myScore}",
  "{theirScore}",
  "{myTricks}",
] as const;

/** قيم المعاينة الأسوأ طولًا — تطابق اختبارات البنك المدمج. */
export const CHAT_REPLY_WORST_CASE_SAMPLES: Readonly<Record<(typeof CHAT_REPLY_PLACEHOLDERS)[number], string>> = {
  "{name}": "عبد الرحمن",
  "{trump}": "بستوني",
  "{bid}": "13",
  "{myScore}": "29",
  "{theirScore}": "28",
  "{myTricks}": "11",
};

export const CHAT_LEXICON_INTENT_LABELS: Record<ChatLexiconReplyIntent, string> = {
  praise: "مدح",
  focus: "تركيز",
  taunt: "مناكفة",
  apology: "اعتذار",
  greeting: "تحية",
  hurry: "استعجال",
  laugh: "ضحك",
  tactical: "تكتيك",
  luck: "حظ",
  shock: "صدمة",
  cheer: "تشجيع",
  hospitality: "ضيافة",
  good_game: "لعبة حلوة",
  fallback: "لم أفهم (احتياطي)",
};

export const CHAT_LEXICON_VOICE_LABELS: Record<ChatLexiconVoice, string> = {
  walid: "وليد",
  jihad: "جهاد",
  layaan: "ليان",
  hassan: "حسن",
  rania: "رانيا",
  abdulsalam: "عبد السلام",
  humam: "همام",
};

export const CHAT_LEXICON_AUDIENCE_LABELS: Record<ChatLexiconAudience, string> = {
  partner: "للشريك",
  opponent: "للخصوم",
  any: "للجميع",
};

/** أصوات نسائية: يُمنع فيها التذكير في الحديث عن النفس. */
export const FEMALE_CHAT_VOICES: ReadonlySet<ChatLexiconVoice> = new Set(["layaan", "rania"]);
/** أصوات هادئة/رزينة: بلا إيموجي في الردود المخصصة. */
export const CALM_CHAT_VOICES: ReadonlySet<ChatLexiconVoice> = new Set(["layaan", "abdulsalam"]);

/**
 * كلمات شائعة جدًا (بصيغتها بعد التطبيع: بلا همزات، ة→ه، ى→ي) لا يجوز أن تصبح عبارة كاملة،
 * وإلا لابتلعت رسائل كثيرة غير مقصودة.
 */
export const CHAT_LEXICON_STOP_PHRASES: ReadonlySet<string> = new Set([
  "انا",
  "انت",
  "انتي",
  "انتو",
  "احنا",
  "هو",
  "هي",
  "هم",
  "في",
  "فيه",
  "على",
  "علي",
  "عن",
  "من",
  "مع",
  "الى",
  "الي",
  "يا",
  "شو",
  "ليش",
  "كيف",
  "وين",
  "اه",
  "اي",
  "ايش",
  "لا",
  "ما",
  "مش",
  "هاد",
  "هاي",
  "هذا",
  "هذه",
  "هيك",
  "والله",
  "بس",
  "كمان",
  "لسا",
  "هسا",
  "اللي",
  "يعني",
  "طيب",
  "اوك",
  "ok",
  "lol",
]);

export interface ChatLexiconReply {
  voice: ChatLexiconVoice;
  intent: ChatLexiconReplyIntent;
  audience: ChatLexiconAudience;
  text: string;
}

export const SEMANTIC_DAILY_LIMIT_MIN = 50;
export const SEMANTIC_DAILY_LIMIT_MAX = 50_000;
export const DEFAULT_SEMANTIC_DAILY_LIMIT = 2_000;

export interface ChatLexiconConfig {
  enabled: boolean;
  extraPhrases: Partial<Record<ChatLexiconIntent, string[]>>;
  extraReplies: ChatLexiconReply[];
  /** تفعيل المصنّف الدلالي المحلي (ONNX INT8) للرسائل منخفضة الثقة — معطّل افتراضيًا. */
  semanticFallbackEnabled: boolean;
  /** السقف اليومي لطلبات المصنّف الدلالي المحلي (يوقف الطبقة تلقائيًا عند بلوغه). */
  semanticDailyLimit: number;
}

export const DEFAULT_CHAT_LEXICON: ChatLexiconConfig = {
  enabled: true,
  extraPhrases: {},
  extraReplies: [],
  semanticFallbackEnabled: false,
  semanticDailyLimit: DEFAULT_SEMANTIC_DAILY_LIMIT,
};

const ALLOWED_REPLY_KEYS = new Set(["voice", "intent", "audience", "text"]);
const VOICE_SET: ReadonlySet<string> = new Set(CHAT_LEXICON_VOICES);
const REPLY_INTENT_SET: ReadonlySet<string> = new Set(CHAT_LEXICON_REPLY_INTENTS);
const AUDIENCE_SET: ReadonlySet<string> = new Set(CHAT_LEXICON_AUDIENCES);

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizePhrase(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > CHAT_LEXICON_PHRASE_MAX) return null;
  return trimmed;
}

function normalizeReply(raw: unknown): ChatLexiconReply | null {
  if (!isRecordValue(raw)) return null;
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_REPLY_KEYS.has(key)) return null;
  }
  if (typeof raw.voice !== "string" || !VOICE_SET.has(raw.voice)) return null;
  if (typeof raw.intent !== "string" || !REPLY_INTENT_SET.has(raw.intent)) return null;
  if (typeof raw.audience !== "string" || !AUDIENCE_SET.has(raw.audience)) return null;
  if (typeof raw.text !== "string") return null;
  const text = raw.text.trim();
  if (text.length < 2 || text.length > CHAT_REPLY_RAW_MAX) return null;
  const reply: ChatLexiconReply = {
    voice: raw.voice as ChatLexiconVoice,
    intent: raw.intent as ChatLexiconReplyIntent,
    audience: raw.audience as ChatLexiconAudience,
    text,
  };
  if (validateCustomReplyLine(reply).length > 0) return null;
  return reply;
}

/** تطبيع دفاعي: يُسقط أي إدخال تالف بدل إسقاط الإعدادات كلها (للنسخ القديمة أو المعدلة يدويًا). */
export function normalizeChatLexiconConfig(raw: unknown): ChatLexiconConfig {
  if (!isRecordValue(raw)) {
    return {
      enabled: DEFAULT_CHAT_LEXICON.enabled,
      extraPhrases: {},
      extraReplies: [],
      semanticFallbackEnabled: DEFAULT_CHAT_LEXICON.semanticFallbackEnabled,
      semanticDailyLimit: DEFAULT_CHAT_LEXICON.semanticDailyLimit,
    };
  }
  const extraPhrases: ChatLexiconConfig["extraPhrases"] = {};
  const phrasesRaw = isRecordValue(raw.extraPhrases) ? raw.extraPhrases : {};
  for (const intent of CHAT_LEXICON_INTENTS) {
    const list = phrasesRaw[intent];
    if (!Array.isArray(list)) continue;
    const seen = new Set<string>();
    const picked: string[] = [];
    for (const item of list) {
      const normalized = normalizePhrase(item);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      picked.push(normalized);
      if (picked.length >= CHAT_LEXICON_PHRASES_PER_INTENT_MAX) break;
    }
    if (picked.length > 0) extraPhrases[intent] = picked;
  }
  const extraReplies: ChatLexiconReply[] = [];
  if (Array.isArray(raw.extraReplies)) {
    for (const item of raw.extraReplies) {
      const normalized = normalizeReply(item);
      if (normalized) extraReplies.push(normalized);
      if (extraReplies.length >= CHAT_LEXICON_REPLIES_MAX) break;
    }
  }
  const rawLimit =
    typeof raw.semanticDailyLimit === "number" && Number.isFinite(raw.semanticDailyLimit)
      ? Math.round(raw.semanticDailyLimit)
      : DEFAULT_SEMANTIC_DAILY_LIMIT;
  const semanticDailyLimit = Math.min(
    SEMANTIC_DAILY_LIMIT_MAX,
    Math.max(SEMANTIC_DAILY_LIMIT_MIN, rawLimit),
  );
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : DEFAULT_CHAT_LEXICON.enabled,
    extraPhrases,
    extraReplies,
    semanticFallbackEnabled:
      typeof raw.semanticFallbackEnabled === "boolean"
        ? raw.semanticFallbackEnabled
        : DEFAULT_CHAT_LEXICON.semanticFallbackEnabled,
    semanticDailyLimit,
  };
}

// ───────────────────────── حراسة الردود المخصصة ─────────────────────────

/** مفردات مصرية/غير فلسطينية ممنوعة (نفس قائمة اختبارات البنك المدمج). */
export const EGYPTIAN_REPLY_TOKENS: ReadonlySet<string> = new Set([
  "إنتو",
  "انتو",
  "عايز",
  "عايزة",
  "عاوز",
  "عاوزة",
  "ليه",
  "دلوقتي",
  "كده",
  "إيه",
  "ايه",
  "معلش",
  "يامعلم",
  "ياباشا",
  "باشا",
  "جامد",
  "بتاع",
  "بتاعت",
  "بتوع",
  "فاكر",
  "فاكرة",
  "كذا",
  "خلاص",
  "أهو",
  "مشاهدة",
]);

/** كلمات تنتهي بـ«كم» لكنها مصطلحات لعب لا ضمير جمع. */
export const KUM_SUFFIX_GAME_TERMS: ReadonlySet<string> = new Set([
  "كم",
  "حكم",
  "الحكم",
  "بتحكم",
  "يحكم",
  "تحكم",
  "نحكم",
  "بحكم",
]);

/** صيغ مذكّرة للحديث عن النفس ممنوعة على الأصوات النسائية. */
export const MASCULINE_SELF_TOKENS: ReadonlySet<string> = new Set([
  "مركز",
  "مركّز",
  "جاهز",
  "حاضر",
  "صاحي",
  "فاهم",
  "منتبه",
  "منتبِه",
  "شايف",
  "حاسبها",
  "مفتح",
  "مفتّح",
  "نازل",
  "راسم",
  "قارئ",
  "مجهز",
  "مجهّز",
  "عارف",
]);

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2764}]/u;
const PLACEHOLDER_RE = /\{[^{}]*\}/g;

/** تعويض المتغيرات بأسوأ قيم طولًا — للمعاينة وحساب الطول. */
export function renderReplyPreview(text: string): string {
  let out = text;
  for (const placeholder of CHAT_REPLY_PLACEHOLDERS) {
    out = out.split(placeholder).join(CHAT_REPLY_WORST_CASE_SAMPLES[placeholder]);
  }
  return out;
}

/**
 * يتحقق من رد مخصص قبل قبوله، ويعيد أسباب الرفض بالعربية (مصفوفة فارغة = مقبول).
 * يطبّق نفس قواعد البنك المدمج: لهجة فلسطينية، ≤50 حرفًا بعد التعويض، لا تذكير للأصوات النسائية،
 * ولا إيموجي للأصوات الهادئة، ومتغيرات معروفة فقط.
 */
export function validateCustomReplyLine(line: { voice: ChatLexiconVoice; text: string }): string[] {
  const reasons: string[] = [];
  const text = typeof line.text === "string" ? line.text.trim() : "";
  if (text.length < 2) {
    reasons.push("الرد قصير جدًا.");
    return reasons;
  }

  const placeholders = text.match(PLACEHOLDER_RE) ?? [];
  const unknown = placeholders.filter(
    (token) => !(CHAT_REPLY_PLACEHOLDERS as readonly string[]).includes(token),
  );
  if (unknown.length > 0) {
    reasons.push(`متغيرات غير معروفة: ${[...new Set(unknown)].join(" ")}`);
  }
  if (/[{}]/.test(text.replace(PLACEHOLDER_RE, ""))) {
    reasons.push("أقواس { } غير مكتملة.");
  }

  const rendered = renderReplyPreview(text);
  if (rendered.length > CHAT_REPLY_RENDERED_MAX) {
    reasons.push(`الرد أطول من ${CHAT_REPLY_RENDERED_MAX} حرفًا بعد تعويض المتغيرات (${rendered.length}).`);
  }

  const tokens = text.match(/[\u0600-\u06FF]+/g) ?? [];
  const egyptian = tokens.filter((token) => EGYPTIAN_REPLY_TOKENS.has(token));
  if (egyptian.length > 0) {
    reasons.push(`مفردات غير فلسطينية: ${[...new Set(egyptian)].join("، ")}`);
  }
  const kum = tokens.filter(
    (token) => (token.endsWith("كم") || token.endsWith("يكم")) && !KUM_SUFFIX_GAME_TERMS.has(token),
  );
  if (kum.length > 0) {
    reasons.push(`استخدم «-كو» بدل «-كم»: ${[...new Set(kum)].join("، ")}`);
  }

  if (FEMALE_CHAT_VOICES.has(line.voice)) {
    const masculine = tokens.filter((token) => MASCULINE_SELF_TOKENS.has(token));
    if (masculine.length > 0) {
      reasons.push(`صيغة مذكّرة لصوت نسائي: ${[...new Set(masculine)].join("، ")}`);
    }
  }
  if (CALM_CHAT_VOICES.has(line.voice) && EMOJI_RE.test(text)) {
    reasons.push("هذا الصوت هادئ: احذف الإيموجي من الرد.");
  }
  if (/https?:|www\.|@/i.test(text)) {
    reasons.push("لا روابط أو حسابات داخل الردود.");
  }
  return reasons;
}
