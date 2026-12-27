/**
 * اختيار الجمل: الترجيح المرجح، النيات، فئات الرد، والأسماء —
 * مع بيانات الخيوط (الفئات القابلة للرد وخريطة الرد).
 */
import { getPersonaLibrary, getPersonalityProfile } from "../persona-dialogue";
import type { DialogueCategory, DialogueIntent, DialogueLine, DialogueMood, DialogueTarget } from "../chat-types";
import type { MatchState, Suit } from "../types";
import { linePassesStance, type ContractStance } from "./context";
import { CHAT_TUNING, crossPraiseLeft, memory, syncLifecycle, type DirectorRng } from "./state";

export interface LineSelection {
  personaId: string;
  category: DialogueCategory;
  mood: DialogueMood;
  importance: number;
  recentTexts: string[];
  rng?: DirectorRng;
  /**
   * نية الرد المطلوبة: تُقصي كل سطر بلا نفس النية، وتشترط replyTo يطابق
   * replyToCategory. غيابها (حدث لعب) يُقصي خطوط الرد السياقية.
   */
  intent?: DialogueIntent | null;
  replyToCategory?: DialogueCategory | null;
  /**
   * اسم المخاطَب للتعويض في "{name}": سطر يحمل القالب بلا اسم متاح يُستبعد.
   */
  speakerName?: string | null;
  /**
   * الأهداف التي يطابقها اسم البشري (مثل partner أو opponent أو table).
   * يمنع نداء الخصم باسم الشريك البشري ويتيح نداء البشري في سطور opponent.
   */
  allowedNameTargets?: readonly DialogueTarget[] | null;
  /**
   * تفعيل خطوط الاستدعاء (callback): سطر isCallback يُختار فقط عند نشاط
   * ذاكرة الموضوع — وإلا يُستبعد كأي سطر سياقي.
   */
  callbackActive?: boolean;
  /**
   * منظور العقد للسطور الموسومة (طلبك/طلبهم): المتكلم والمخاطَب والموقف.
   * سطر موسوم بلا سياق (null) يُستبعد — لا تخمين للضمير أبدًا.
   */
  stanceCtx?: { stance: ContractStance | null; speaker: number | null; target: number | null } | null;
  /**
   * حقائق اللطشة الحالية (مسار الافتتاحية فقط): تُفرض بها شروط requires.
   * غيابها (ردود/اجتماعي/إيموجي) يعني تخطي الشروط — لا ادعاء بلا سياق أصلًا.
   */
  trickFacts?: {
    wasTrumpCut: boolean;
    speakerWon: boolean;
    notablePlay: boolean;
    trumpSuit?: Suit | null;
  } | null;
  /**
   * حقائق حالة الجولة (العقد الحي واللطوش المتبقية): تُفرض بها شروط
   * contractLive و minTricksRemaining لمنع وعود التعويض بعد حسم الجولة.
   */
  roundFacts?: {
    contractLive: boolean;
    tricksRemaining: number;
  } | null;
  /**
   * الجولة الحالية + نافذة منع تكرار سطر (بالجولات): سطر قيل في جولة
   * قريبة يُستبعد حتى لو انزلق خارج `recentTexts`. تُمرَّر من لحظات
   * المزايدة ونهاية الجولة/المباراة — غيابها = بلا قيد (توافق خلفي).
   */
  round?: number | null;
  minRoundsSinceRepeat?: number | null;
  /**
   * أمزجة مسموحة حصرًا (مسار الإيموجي للحزين/الغاضب): سطر بمزاج خارجها
   * يُستبعد — لا ضحك ولا سخرية على 😭/😡 أبدًا (الصمت البديل المشروع).
   * غيابها = كل الأمزجة (توافق خلفي).
   */
  allowedMoods?: DialogueMood[] | null;
  /**
   * جمهور اجتماعي (مسار الإيموجي): مستجيب من فريق الخصم لا يلتقط سطرًا
   * مخصصًا للشريك (معك يا وحش للخصم ممنوعة). غيابه = بلا قيد (توافق).
   */
  socialCtx?: { responderTeam: 0 | 1; senderTeam: 0 | 1 } | null;
}

/**
 * بوابة حالة الجولة: تمنع سطور «لسه الجولة طويلة/بنعوضها باللطشات الجاية»
 * بعد حسم العقد أو عند قلة اللطوش المتبقية.
 */
export function linePassesRoundFacts(
  line: DialogueLine,
  roundFacts: LineSelection["roundFacts"],
): boolean {
  if (!roundFacts || !line.requires) return true;
  if (line.requires.contractLive === true && !roundFacts.contractLive) return false;
  if (
    line.requires.minTricksRemaining !== undefined &&
    roundFacts.tricksRemaining < line.requires.minTricksRemaining
  ) {
    return false;
  }
  return true;
}

/** يزيل الإيموجي المكرر من نهاية النص عندما يُعرض كأيقونة منفصلة بجانبه. */
export function stripTrailingEmoji(text: string, emoji?: string): string {
  const trimmed = text.trimEnd();
  if (!emoji) return trimmed;
  if (!trimmed.endsWith(emoji)) return trimmed;
  return trimmed.slice(0, trimmed.length - emoji.length).trimEnd();
}

/**
 * بوابة الوقائع: سطر مشروط (requires) بلا حقائق مطابقة يُستبعد (صمت).
 * تُفرض فقط عند توفر trickFacts (مسار الافتتاحية) — غيابها (ردود/اجتماعي)
 * يعني تخطي الشروط (الردود استدعائية لماضٍ محقق، لا ادعاء عن الحاضر).
 * الروح الرياضية النادرة: سطر موسوم allowCrossTeamGrace يُقبل من الخاسر
 * فقط للعبة مميزة فعلًا وبميزانية (تُستهلك عند النطق لا هنا — قراءة فقط).
 */
export function linePassesTrickFacts(
  line: DialogueLine,
  trickFacts: NonNullable<LineSelection["trickFacts"]> | null | undefined,
): boolean {
  if (!trickFacts || !line.requires) return true;
  const req = line.requires;
  if (req.trumpCut === true && trickFacts.wasTrumpCut !== true) return false;
  if (req.trumpSuit !== undefined && trickFacts.trumpSuit !== undefined && trickFacts.trumpSuit !== req.trumpSuit) {
    return false;
  }
  if (req.loserTeam === true && trickFacts.speakerWon !== false) return false;
  if (req.winnerTeam === true && trickFacts.speakerWon !== true) {
    const grace =
      line.allowCrossTeamGrace === true &&
      trickFacts.notablePlay === true &&
      crossPraiseLeft() > 0;
    if (!grace) return false;
  }
  return true;
}

/**
 * بوابة الجمهور: مستجيب خصم لا يلتقط سطرًا مخصصًا للشريك
 * (معك يا وحش من الخصم ممنوعة). بلا socialCtx (غير اجتماعي) = سماح.
 */
export function linePassesAudience(
  line: DialogueLine,
  socialCtx: LineSelection["socialCtx"],
): boolean {
  if (!socialCtx) return true;
  if (line.target !== "partner") return true;
  return socialCtx.responderTeam === socialCtx.senderTeam;
}

/**
 * بوابة المزاج: للحزين/الغاضب تُقبل الهادئة/الجادة فقط (مواساة رصينة)،
 * فيُستبعد المرح/السعيد/المتحمس (لا ضحك ولا سخرية ولا احتفال على حزن).
 * بلا allowedMoods = كل الأمزجة (توافق خلفي).
 */
export function linePassesMoods(
  line: DialogueLine,
  allowedMoods: LineSelection["allowedMoods"],
): boolean {
  if (!allowedMoods || allowedMoods.length === 0) return true;
  return allowedMoods.includes(line.mood);
}

/** اختيار مرجح من المؤهلين (فئة + نطاق أهمية + خارج السجل) بتفضيل الشخصية. */
export function selectDialogueLine(selection: LineSelection): DialogueLine | null {
  const {
    personaId,
    category,
    mood,
    importance,
    recentTexts,
    rng = Math.random,
    intent = null,
    replyToCategory = null,
    speakerName = null,
    allowedNameTargets = null,
    callbackActive = false,
    stanceCtx = null,
  } = selection;
  const profile = getPersonalityProfile(personaId);
  const normalizedSpeakerName = extractSpokenFirstName(speakerName);
  // التحقق من تبريد الاسم قبل التصفية يمنع تسرّب "{name}" خامًا عند اختيار سطر اسم أثناء التبريد.
  const effectiveName =
    normalizedSpeakerName !== null && memory.clock - memory.lastNamedClock >= CHAT_TUNING.nameCooldownClocks
      ? normalizedSpeakerName
      : null;
  const lineAllowsName = (line: DialogueLine): boolean => {
    if (!line.text.includes("{name}")) return true;
    if (effectiveName === null) return false;
    if (allowedNameTargets && !allowedNameTargets.includes(line.target)) return false;
    return true;
  };
  // النص المخزن في السجل مُعوَّض — قارن بالصيغتين لمنع تكرار سطر الاسم.
  const isRecent = (line: DialogueLine): boolean =>
    recentTexts.includes(line.text) ||
    (effectiveName !== null && recentTexts.includes(line.text.replace("{name}", effectiveName)));
  // تكرار عبر الجولات (فئات contract/round/match): سطر قيل في جولة قريبة
  // يُستبعد حتى بعد انزلاقه خارج recentTexts — نافذة 12 نصاً لا تغطي
  // مباراة. سطور نهاية الجولة كانت خارج القيد فتكررت حرفياً بين جولتين
  // (مباراة التحقق الثانية: «راحت الجولة من إيدينا.» في الجولتين 1 و4).
  const isRoundRepeat = (line: DialogueLine): boolean => {
    if (category !== "contract" && category !== "round" && category !== "match") return false;
    if (selection.round === undefined || selection.round === null) return false;
    if (selection.minRoundsSinceRepeat === undefined || selection.minRoundsSinceRepeat === null) return false;
    const lastRound = memory.lastSpokenRound[line.text];
    if (lastRound === undefined) return false;
    return selection.round - lastRound <= selection.minRoundsSinceRepeat;
  };
  const eligible = getPersonaLibrary(personaId).filter((line) => {
    if (line.category !== category) return false;
    if (importance < line.minImportance || importance > line.maxImportance) return false;
    if (isRecent(line)) return false;
    if (isRoundRepeat(line)) return false;
    if (intent !== null) {
      // مسار الرد: نية مطابقة + سياق سابق معلن فقط — لا تخمين.
      if (line.intent !== intent) return false;
      if (!line.replyTo || replyToCategory === null || !line.replyTo.includes(replyToCategory)) {
        return false;
      }
    } else if (line.intent !== undefined) {
      // مسار اللعب: خطوط الرد السياقية لا تصلح تعليقًا مباشرًا.
      return false;
    }
    if (line.isCallback === true && !callbackActive) return false;
    if (!lineAllowsName(line)) return false;
    if (!linePassesStance(stanceCtx?.stance ?? null, stanceCtx?.speaker ?? null, stanceCtx?.target ?? null, line.stance)) return false;
    if (!linePassesTrickFacts(line, selection.trickFacts)) return false;
    if (!linePassesRoundFacts(line, selection.roundFacts)) return false;
    if (!linePassesAudience(line, selection.socialCtx)) return false;
    if (!linePassesMoods(line, selection.allowedMoods)) return false;
    return true;
  });
  const pool =
    eligible.length > 0
      ? eligible
      : getPersonaLibrary(personaId).filter((line) => {
          if (line.category !== category) return false;
          if (isRecent(line)) return false;
          if (isRoundRepeat(line)) return false;
          // الاحتياطي لا يتجاوز الحد الأدنى للموسومة بمنظور أو العالية (≥65) —
          // دردشة الواطئ (min منخفض بلا stance) وحدها تتجاوزه عند الحاجة.
          if ((line.stance !== undefined || line.minImportance >= 65) && importance < line.minImportance) {
            return false;
          }
          if (intent !== null) {
            if (line.intent !== intent) return false;
            if (!line.replyTo || replyToCategory === null || !line.replyTo.includes(replyToCategory)) {
              return false;
            }
          } else if (line.intent !== undefined) {
            return false;
          }
          if (line.isCallback === true && !callbackActive) return false;
          if (!lineAllowsName(line)) return false;
          if (!linePassesStance(stanceCtx?.stance ?? null, stanceCtx?.speaker ?? null, stanceCtx?.target ?? null, line.stance)) return false;
          if (!linePassesTrickFacts(line, selection.trickFacts)) return false;
          if (!linePassesRoundFacts(line, selection.roundFacts)) return false;
          if (!linePassesAudience(line, selection.socialCtx)) return false;
          if (!linePassesMoods(line, selection.allowedMoods)) return false;
          return true;
        });
  if (pool.length === 0) return null;
  const weights = pool.map(
    (line) =>
      1 +
      (profile.preferredCategories.includes(line.category) ? 1.5 : 0) +
      (line.mood === mood ? 1 : 0),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return substituteName(pool[i], effectiveName);
  }
  return substituteName(pool[pool.length - 1], effectiveName);
}

/** تعويض "{name}" باسم المخاطَب الحقيقي (لا أسماء ثابتة في الكود أبدًا). */
function substituteName(line: DialogueLine, speakerName: string | null): DialogueLine {
  if (speakerName === null || !line.text.includes("{name}")) return line;
  memory.lastNamedClock = memory.clock;
  return { ...line, text: line.text.replace("{name}", speakerName) };
}

/** فئات تصلح افتتاحية خيط (قابلة للرد عليها) — الجاد الحاسم ليس منها. */
export const REPLYABLE_CATEGORIES: ReadonlySet<DialogueCategory> = new Set([
  "teasing",
  "opponent",
  "humor",
  "surprise",
  "social",
  "success",
  "partner",
  "contract",
  "failure",
  "mistake",
]);

/** فئات الرد المناسبة لكل فئة سابقة — بالترتيب، أول المتاح يفوز. */
export const REPLY_CATEGORY_MAP: Record<string, DialogueCategory[]> = {
  teasing: ["teasing", "humor"],
  opponent: ["teasing", "humor"],
  humor: ["humor", "teasing"],
  surprise: ["humor", "teasing"],
  social: ["humor", "teasing"],
  success: ["partner", "humor"],
  partner: ["partner", "humor"],
  contract: ["contract", "partner"],
  failure: ["partner", "humor"],
  mistake: ["partner", "humor"],
};

/** نية الافتتاحية من فئتها (للخيط فقط — الرد يُشتق من الشخصيتين). */
export function openerIntentFor(category: DialogueCategory): DialogueIntent {
  switch (category) {
    case "teasing":
      return "TEASE";
    case "opponent":
    case "trump":
    case "bid":
      return "CHALLENGE";
    case "humor":
    case "surprise":
    case "social":
      return "LAUGH";
    case "success":
    case "partner":
      return "PRAISE";
    case "mistake":
      return "DEFEND";
    default:
      return "REMARK";
  }
}

/**
 * نية الرد من الفئة السابقة وشخصيتي الطرفين — حتمية، بلا تخمين:
 * المستفز يرد الاستفزاز، المرح يضحك، العاطفي يدافع، الجاد يوافق باقتضاب،
 * والهدف المستفز (teasing≥7) يستدرج المشاكسة. null = لا رد مناسب = صمت.
 */
export function deriveReplyIntent(
  prevCategory: DialogueCategory,
  responder: { teasing: number; humor: number; emotionality: number; seriousness: number },
  target: { teasing: number; seriousness: number; sameTeam?: boolean },
): DialogueIntent | null {
  const ranked = deriveReplyIntents(prevCategory, responder, target);
  return ranked.length > 0 ? ranked[0] : null;
}

/**
 * نوايا الرد مرتبة (أساسية + بدائل): تُجرَّب بالترتيب، وأول نية لها سطر
 * مناسب تفوز — وإلا صمت. البدائل تمنع موت المحادثة لانعدام سطر واحد.
 */
export function deriveReplyIntents(
  prevCategory: DialogueCategory,
  responder: { teasing: number; humor: number; emotionality: number; seriousness: number },
  target: { teasing: number; seriousness: number; sameTeam?: boolean },
): DialogueIntent[] {
  const after = (primary: DialogueIntent | null, fallbacks: DialogueIntent[]): DialogueIntent[] =>
    primary === null ? [] : [primary, ...fallbacks.filter((intent) => intent !== primary)];
  switch (prevCategory) {
    case "teasing":
    case "opponent":
      // هدف مستفز يستدرج التحدي؛ وإلا حسب طبع المستجيب.
      if (target.teasing >= 7 && responder.teasing >= 4) {
        return ["CHALLENGE", "TEASE_BACK", "LAUGH", "DEFEND"];
      }
      if (responder.teasing >= 5) return after("TEASE_BACK", ["LAUGH", "DEFEND"]);
      if (responder.humor >= 5) return after("LAUGH", ["DEFEND"]);
      if (responder.emotionality >= 6) return after("DEFEND", []);
      return [];
    case "humor":
    case "surprise":
    case "social":
      if (responder.humor >= 5) return after("LAUGH", ["AGREE"]);
      if (responder.seriousness >= 7) return after("AGREE", []);
      return [];
    case "success":
    case "partner":
      if (responder.emotionality >= 4) return after("PRAISE", ["AGREE", "LAUGH"]);
      return after("AGREE", ["LAUGH"]);
    case "contract":
      if (responder.seriousness >= 6) return after("AGREE", ["PRAISE", "LAUGH"]);
      if (responder.humor >= 5) return after("LAUGH", ["PRAISE"]);
      return [];
    case "failure":
    case "mistake":
      // الشريك المتعاطف يشجع؛ وإلا دفاع جاد أو ضحكة مستفزة — أو صمت.
      if (target.sameTeam === true && responder.emotionality >= 4) {
        return after("ENCOURAGE", ["DEFEND", "LAUGH"]);
      }
      if (responder.emotionality >= 6) return after("DEFEND", ["PRAISE"]);
      if (responder.teasing >= 6) return after("LAUGH", []);
      return [];
    default:
      return after("LAUGH", ["AGREE"]);
  }
}

const SPOKEN_NAME_PLACEHOLDERS = new Set(["أنت", "لاعب طرنيب", "ضيف"]);
const ARABIC_KUNYA_PREFIXES = new Set(["أبو", "ابو", "أبي", "ابي", "أم", "ام"]);

/** يستخلص اسم المناداة الأول من اسم اللاعب (مثل «وليد خالد» ← «وليد») مع الحفاظ على الكنى والأسماء المركّبة الشائعة. */
export function extractSpokenFirstName(rawName: string | undefined | null): string | null {
  const trimmed = rawName?.trim();
  if (!trimmed || SPOKEN_NAME_PLACEHOLDERS.has(trimmed)) return null;
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  const first = parts[0];
  if (SPOKEN_NAME_PLACEHOLDERS.has(first)) return null;
  if (parts.length >= 2) {
    const second = parts[1];
    if (
      ARABIC_KUNYA_PREFIXES.has(first) ||
      (first === "عبد" && /^(?:الله|ال.+)$/.test(second)) ||
      second === "الدين"
    ) {
      return `${first} ${second}`;
    }
  }
  return first;
}

/**
 * اسم المخاطَب للتعويض: بشري + اسم حساب حقيقي + مهلة + فرصة — وإلا null
 * (فيُستبعد أي سطر يحتاج اسمًا بدل كسره). لا أسماء ثابتة هنا أبدًا.
 */
export function eligibleSpeakerName(
  isTargetHuman: boolean,
  humanName: string | undefined,
  rng: DirectorRng,
  chance: number,
): string | null {
  const name = extractSpokenFirstName(humanName);
  if (!isTargetHuman || !name) return null;
  if (memory.clock - memory.lastNamedClock < CHAT_TUNING.nameCooldownClocks) return null;
  return rng() < chance ? name : null;
}

/**
 * تسجيل دور منطوق لفتح/إغلاق الخيوط — تُستدعى بعد كل فقاعة بوت.
 * تفتح خيطًا لكلام خفيف (أهمية <60) موجه لمقعد محدد — بشريًا كان أو بوتًا:
 * البشري مشارك سياقي (قد يرد بإيموجي/لعب، وقد يلتقط بوت آخر الخيط).
 */
export function registerSpokenTurn(
  speaker: number,
  category: DialogueCategory,
  displayTarget: number | null,
  intent: DialogueIntent | null,
  importance: number,
  state: MatchState,
): void {
  syncLifecycle(state);
  if (!REPLYABLE_CATEGORIES.has(category)) return;
  if (importance >= 60) return;
  if (displayTarget === null || displayTarget === speaker) return;
  memory.threadSeq += 1;
  memory.thread = {
    id: memory.threadSeq,
    depth: 1,
    topicCategory: category,
    lastCategory: category,
    lastSpeaker: speaker,
    targetSeat: displayTarget,
    lastIntent: intent,
    importance,
    startedClock: memory.clock,
    round: state.round,
    openedBubbleClock: memory.lastGlobalBubble,
  };
}
