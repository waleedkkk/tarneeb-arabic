import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AiPersonaId, GameSettings, MatchState, RoundRecord } from "./types";
import { CARD_BACK_KEYS, THEME_PACKS, type ThemePackId } from "./themes";
import { isAvatarFrameId } from "./progression/cosmetics";
import { AI_PERSONAS, AVAILABLE_AI_PERSONA_IDS, avatarUriForKey, clampGenome, DEFAULT_OPPONENT_PERSONAS, genomeFromPersona, isValidAvatarKey, isValidCustomAvatarUri, type PersonaGenome } from "./personas";
import { hasCompletePlayerSeats } from "./engine";
import { APP_THEME_IDS, type AppThemeId } from "../../shared/game-admin-runtime";
import { ONBOARDING_HINTS_KEY } from "./onboarding-hints";
import { TELEMETRY_STATE_KEY } from "../../shared/telemetry-runtime";
import {
  CAREER_LIFETIME_KEY,
  applyRoundToLifetimeCareer,
  mergeLifetimeCareerWithRecords,
  sanitizeLifetimeCareer,
  seedLifetimeCareerFromRecords,
  type LifetimeCareerState,
} from "./career-stats";
import type { WelcomeGateChoice } from "./welcome-gate";
import {
  DEFAULT_MUSIC_AUTO_DUCK,
  DEFAULT_MUSIC_ENABLED,
  normalizeMusicPlacement,
  normalizeMusicTrack,
  normalizeMusicVolume,
} from "./music";
import { normalizeMajlisRules } from "./rulesets";

const MATCH_KEY = "tarneeb.match.v1";
const SETTINGS_KEY = "tarneeb.settings.v1";
export const STATS_KEY = "tarneeb.stats.v1";
export const EVOLVED_PERSONAS_KEY = "tarneeb.evolvedPersonas.v1";
const PROFILE_KEY = "tarneeb.playerProfile.v1";
const CUSTOM_PARTNERS_KEY = "tarneeb.customPartners.v1";
const CUSTOM_PARTNER_TRAINING_KEY = "tarneeb.customPartnerTrainingProgress.v1";
export const PROGRESSION_KEY = "tarneeb.progression.v1";
export const CAMPAIGN_KEY = "tarneeb.campaign.v1";
export const PUZZLES_KEY = "tarneeb.puzzles.v1";
export const PLAYER_LEARNING_KEY = "tarneeb.playerLearning.v1";
export const WELCOME_GATE_KEY = "tarneeb.welcomeGate.v1";
export { CAREER_LIFETIME_KEY, ONBOARDING_HINTS_KEY, TELEMETRY_STATE_KEY };
export const LOCAL_GAME_DATA_KEYS = [
  MATCH_KEY,
  SETTINGS_KEY,
  STATS_KEY,
  CAREER_LIFETIME_KEY,
  EVOLVED_PERSONAS_KEY,
  "tarneeb.diagnostics.v1",
  "tarneeb.playStyleMemory.v1",
  "tarneeb.partnershipLedger.v1",
  PROFILE_KEY,
  CUSTOM_PARTNERS_KEY,
  CUSTOM_PARTNER_TRAINING_KEY,
  PROGRESSION_KEY,
  CAMPAIGN_KEY,
  PUZZLES_KEY,
  PLAYER_LEARNING_KEY,
  WELCOME_GATE_KEY,
  ONBOARDING_HINTS_KEY,
  TELEMETRY_STATE_KEY,
  "tarneeb.recentPlaymates.v1",
  "tarneeb.syncOutbox.v1",
  "tarneeb.partnerTombstones.v1",
  "tarneeb.syncVersion.v1",
] as const;

export async function loadStoredMatch(): Promise<MatchState | null> {
  try {
    const raw = await AsyncStorage.getItem(MATCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MatchState;
    if (!parsed || typeof parsed.phase !== "string" || !Array.isArray(parsed.players)) return null;
    // لا يمكن استئناف غرفة شبكة بعد إغلاق التطبيق، لأن المضيف والاتصال لا يعودان صالحين.
    if (parsed.matchMode === "localRoom") return null;
    if (parsed.phase !== "home" && !hasCompletePlayerSeats(parsed)) {
      await AsyncStorage.removeItem(MATCH_KEY);
      return null;
    }
    const players = parsed.players.map((player) => ({
      ...player,
      handCount: typeof player.handCount === "number" ? player.handCount : player.hand.length,
      // تُقبل المعرفات المخصصة (uuid الشركاء) كما هي؛ الفارغ فقط يعود للافتراضي.
      personaId: player.isHuman
        ? undefined
        : (typeof player.personaId === "string" && player.personaId.length > 0
          ? player.personaId
          : DEFAULT_OPPONENT_PERSONAS[player.id as 1 | 2 | 3]),
    }));
    const legacyBids = parsed.bidding?.bids?.map((entry) => ({
      ...entry,
      playerName: players.find((player) => player.id === entry.playerId)?.name ?? `اللاعب ${entry.playerId + 1}`,
    })) ?? [];
    return {
      ...parsed,
      matchMode: "solo",
      players,
      matchLog: {
        bids: Array.isArray(parsed.matchLog?.bids) ? parsed.matchLog.bids : legacyBids,
        tricks: Array.isArray(parsed.matchLog?.tricks) ? parsed.matchLog.tricks : [],
      },
    };
  } catch {
    return null;
  }
}

export async function saveStoredMatch(state: MatchState): Promise<void> {
  try {
    if (state.phase === "home") {
      await AsyncStorage.removeItem(MATCH_KEY);
      return;
    }
    await AsyncStorage.setItem(MATCH_KEY, JSON.stringify(state));
  } catch {
    // فشل التخزين لا يوقف مسار اللعب المحلي.
  }
}

export async function loadStoredSettings(): Promise<Partial<GameSettings> | null> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Omit<Partial<GameSettings>, "aiLevel"> & {
      aiLevel?: GameSettings["aiLevel"] | "هادئ" | "جريء";
      /** مفاتيح ما قبل نظام الحزم — تُقرأ للهجرة فقط. */
      tableTheme?: unknown;
      cardFaceTheme?: unknown;
      cardBackPattern?: unknown;
    };
    const { tableTheme: legacyTableTheme, cardFaceTheme: _legacyCardFaceTheme, cardBackPattern: _legacyCardBackPattern, ...rest } = parsed;
    // تحافظ النسخ السابقة على أسلوبها عند الانتقال من خيار واحد إلى مستوى + أسلوب.
    const legacyStyle = parsed.aiLevel === "هادئ" ? "حذر" : parsed.aiLevel === "جريء" ? "مبادر" : undefined;
    const aiLevel = parsed.aiLevel === "مبتدئ" || parsed.aiLevel === "متوازن" || parsed.aiLevel === "خبير"
      ? parsed.aiLevel
      : "متوازن";
    const aiStyle = parsed.aiStyle === "حذر" || parsed.aiStyle === "متوازن" || parsed.aiStyle === "مبادر"
      ? parsed.aiStyle
      : legacyStyle ?? "متوازن";
    const appTheme: AppThemeId =
      typeof parsed.appTheme === "string" && (APP_THEME_IDS as readonly string[]).includes(parsed.appTheme)
        ? (parsed.appTheme as AppThemeId)
        : "emerald";
    const appThemeCustomized =
      typeof parsed.appThemeCustomized === "boolean"
        ? parsed.appThemeCustomized
        : appTheme !== "emerald";
    const rawThemePack = rest.themePack;
    const themePack: ThemePackId =
      typeof rawThemePack === "string" && Object.hasOwn(THEME_PACKS, rawThemePack)
        ? (rawThemePack as ThemePackId)
        : legacyTableTheme === "midnight" ? "midnight" : legacyTableTheme === "sand" ? "cafe" : "classic";
    const themePackCustomized =
      typeof parsed.themePackCustomized === "boolean"
        ? parsed.themePackCustomized
        : themePack !== "classic" && themePack !== "midnight" && themePack !== "ishraqa";
    const soundProfile = parsed.soundProfile === "هادئة" || parsed.soundProfile === "متوازنة" || parsed.soundProfile === "بارزة" ? parsed.soundProfile : "متوازنة";
    const animationSpeed = parsed.animationSpeed === "هادئة" || parsed.animationSpeed === "متوازنة" || parsed.animationSpeed === "سريعة" ? parsed.animationSpeed : "متوازنة";
    const reduceMotion = typeof parsed.reduceMotion === "boolean" ? parsed.reduceMotion : false;
    const showOpponentProfileCards = typeof parsed.showOpponentProfileCards === "boolean" ? parsed.showOpponentProfileCards : true;
    const showTranscriptButton = typeof parsed.showTranscriptButton === "boolean" ? parsed.showTranscriptButton : false;
    const showTrickAdvanceNotice = typeof parsed.showTrickAdvanceNotice === "boolean" ? parsed.showTrickAdvanceNotice : false;
    const quickForcedPlay = typeof parsed.quickForcedPlay === "boolean" ? parsed.quickForcedPlay : true;
    const storedPersonas = parsed.opponentPersonas;
    const personaFor = (seat: 1 | 2 | 3) => storedPersonas?.[seat] && storedPersonas[seat] in AI_PERSONAS ? storedPersonas[seat] : DEFAULT_OPPONENT_PERSONAS[seat];
    const opponentPersonas = { 1: personaFor(1), 2: personaFor(2), 3: personaFor(3) };
    const targetScore = parsed.targetScore === 41 || parsed.targetScore === 61 ? parsed.targetScore : 31;
    const majlisRules = normalizeMajlisRules((parsed as { majlisRules?: unknown }).majlisRules);
    const hapticsEnabled = typeof parsed.hapticsEnabled === "boolean" ? parsed.hapticsEnabled : true;
    const contractHapticsEnabled = typeof parsed.contractHapticsEnabled === "boolean" ? parsed.contractHapticsEnabled : true;
    const contractHapticsStrength = parsed.contractHapticsStrength === "هادئة" || parsed.contractHapticsStrength === "بارزة" ? parsed.contractHapticsStrength : "متوازنة";
    const soundEnabled = typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : true;
    const ambientAudioEnabled = typeof parsed.ambientAudioEnabled === "boolean" ? parsed.ambientAudioEnabled : false;
    const musicEnabled = typeof parsed.musicEnabled === "boolean" ? parsed.musicEnabled : DEFAULT_MUSIC_ENABLED;
    const musicVolume = normalizeMusicVolume(parsed.musicVolume);
    const musicTrack = normalizeMusicTrack(parsed.musicTrack);
    const musicPlacement = normalizeMusicPlacement(parsed.musicPlacement);
    const musicAutoDuck = typeof parsed.musicAutoDuck === "boolean" ? parsed.musicAutoDuck : DEFAULT_MUSIC_AUTO_DUCK;
    const chatMuted = typeof parsed.chatMuted === "boolean" ? parsed.chatMuted : false;
    const chatDensity = parsed.chatDensity === "هادئ" || parsed.chatDensity === "حيوي" ? parsed.chatDensity : "متوازن";
    const dynamicBubblePlacement = typeof parsed.dynamicBubblePlacement === "boolean" ? parsed.dynamicBubblePlacement : false;
    const showStrengthIndicator = typeof parsed.showStrengthIndicator === "boolean" ? parsed.showStrengthIndicator : false;
    const cardFanCurve = parsed.cardFanCurve === "gentle" || parsed.cardFanCurve === "deep" ? parsed.cardFanCurve : "balanced";
    const fontTheme = parsed.fontTheme === "plex" || parsed.fontTheme === "noto" || parsed.fontTheme === "plex-cairo" ? parsed.fontTheme : "plex-cairo";
    /* مفتاح cardBackPattern القديم يُهاجر إلى themePack ولا يُعاد تصديره. */
    const tableTextSize = parsed.tableTextSize === "large" ? parsed.tableTextSize : "normal";
    const opponentCardDensity = parsed.opponentCardDensity === "compact" || parsed.opponentCardDensity === "spacious" ? parsed.opponentCardDensity : "balanced";
    const turnTimerSeconds = parsed.turnTimerSeconds === 30 || parsed.turnTimerSeconds === 45 || parsed.turnTimerSeconds === 60 ? parsed.turnTimerSeconds : 0;
    const activePartnerId = typeof parsed.activePartnerId === "string" && parsed.activePartnerId.length > 0
      ? parsed.activePartnerId
      : null;
    const opponentSelectionMode = parsed.opponentSelectionMode === "custom" ? "custom" : "random";
    const cardFaceColor = parsed.cardFaceColor === "white" ? "white" : "ivory";
    const cardFaceStyle =
      parsed.cardFaceStyle === "majlis" || parsed.cardFaceStyle === "illustrated"
        ? parsed.cardFaceStyle
        : "auto";
    const fourColorDeck = typeof parsed.fourColorDeck === "boolean" ? parsed.fourColorDeck : false;
    /* الشكل فقط هنا؛ قفل المستوى يفرضه CosmeticsGuard بعد ترطيب التقدّم. */
    const cardBackOverride = typeof parsed.cardBackOverride === "string" && (CARD_BACK_KEYS as readonly string[]).includes(parsed.cardBackOverride)
      ? parsed.cardBackOverride
      : null;
    const avatarFrame = isAvatarFrameId(parsed.avatarFrame) ? parsed.avatarFrame : null;
    const cardPipSize = parsed.cardPipSize === "small" || parsed.cardPipSize === "large" ? parsed.cardPipSize : "medium";
    const cardEmblemSize = parsed.cardEmblemSize === "small" || parsed.cardEmblemSize === "large" ? parsed.cardEmblemSize : "medium";
    return {
      ...rest,
      appTheme,
      appThemeCustomized,
      themePack,
      themePackCustomized,
      targetScore,
      majlisRules,
      aiLevel,
      aiStyle,
      hapticsEnabled,
      contractHapticsEnabled,
      contractHapticsStrength,
      soundEnabled,
      ambientAudioEnabled,
      musicEnabled,
      musicVolume,
      musicTrack,
      musicPlacement,
      musicAutoDuck,
      chatMuted,
      chatDensity,
      dynamicBubblePlacement,
      showStrengthIndicator,
      cardFanCurve,
      fontTheme,
      tableTextSize,
      opponentCardDensity,
      turnTimerSeconds,
      soundProfile,
      animationSpeed,
      reduceMotion,
      showOpponentProfileCards,
      showTranscriptButton,
      showTrickAdvanceNotice,
      quickForcedPlay,
      opponentPersonas,
      activePartnerId,
      opponentSelectionMode,
      cardFaceColor,
      cardFaceStyle,
      fourColorDeck,
      cardBackOverride,
      avatarFrame,
      cardPipSize,
      cardEmblemSize,
    };
  } catch {
    return null;
  }
}

export async function saveStoredSettings(settings: GameSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // تظل الإعدادات الحالية قابلة للاستخدام إن تعذر التخزين.
  }
}

/** يعيد سجل نتائج اللعب الفردي المحفوظ على الجهاز، من الأحدث إلى الأقدم. */
export async function loadStoredStats(): Promise<RoundRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(STATS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((record): record is RoundRecord => typeof record?.roundNumber === "number" && typeof record?.timestamp === "number")
      : [];
  } catch {
    return [];
  }
}

/** يقرأ سجل المسيرة الدائم من التخزين المحلي مع ترحيل تلقائي من آخر 100 جولة عند غيابه. */
export async function loadLifetimeCareer(fallbackRecords?: RoundRecord[]): Promise<LifetimeCareerState> {
  try {
    const raw = await AsyncStorage.getItem(CAREER_LIFETIME_KEY);
    const stored = raw ? sanitizeLifetimeCareer(JSON.parse(raw)) : null;
    const records = fallbackRecords ?? (await loadStoredStats());
    const merged = mergeLifetimeCareerWithRecords(stored, records);
    if (!stored || merged.totalRounds !== stored.totalRounds || merged.updatedAt !== stored.updatedAt) {
      await AsyncStorage.setItem(CAREER_LIFETIME_KEY, JSON.stringify(merged));
    }
    return merged;
  } catch {
    return seedLifetimeCareerFromRecords(fallbackRecords ?? []);
  }
}

/** يحفظ سجل المسيرة الدائم محليًا بعد التحقق منه. */
export async function saveLifetimeCareer(career: LifetimeCareerState): Promise<void> {
  try {
    const sanitized = sanitizeLifetimeCareer(career);
    if (!sanitized) return;
    await AsyncStorage.setItem(CAREER_LIFETIME_KEY, JSON.stringify(sanitized));
  } catch {
    // تعذر الحفظ المحلي لا يوقف اللعب.
  }
}

/** يضيف نتيجة الجولة المكتملة مع الاحتفاظ بأحدث مئة جولة في السجل التفصيلي وتراكم المسيرة الدائمة. */
export async function appendRoundRecord(record: RoundRecord): Promise<void> {
  try {
    const current = await loadStoredStats();
    await AsyncStorage.setItem(STATS_KEY, JSON.stringify([record, ...current].slice(0, 100)));
    const baseCareer = await loadLifetimeCareer(current);
    const nextCareer = applyRoundToLifetimeCareer(baseCareer, record);
    await AsyncStorage.setItem(CAREER_LIFETIME_KEY, JSON.stringify(nextCareer));
  } catch {
    // تبقى نتيجة الجولة ظاهرة حتى إن تعذر حفظ الإحصاءات على الجهاز.
  }
}

/** يحفظ سجل الجولات المدمج محليًا مع الاحتفاظ بأحدث مئة جولة فقط ودمجها بالمسيرة الدائمة دون تكرار. */
export async function saveStoredStats(records: RoundRecord[]): Promise<void> {
  try {
    await AsyncStorage.setItem(STATS_KEY, JSON.stringify(records.slice(0, 100)));
    const raw = await AsyncStorage.getItem(CAREER_LIFETIME_KEY);
    const existing = raw ? sanitizeLifetimeCareer(JSON.parse(raw)) : null;
    const merged = mergeLifetimeCareerWithRecords(existing, records);
    await AsyncStorage.setItem(CAREER_LIFETIME_KEY, JSON.stringify(merged));
  } catch {
    // تعذر الحفظ المحلي لا يوقف اللعب.
  }
}

export async function clearStoredStats(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([STATS_KEY, CAREER_LIFETIME_KEY]);
  } catch {
    // لا نعرض خطأ يقطع شاشة الإحصاءات عند تعذر مسح التخزين.
  }
}

/** تصفير شامل: كل بيانات اللعب المحلية، مع إبقاء الحساب والسحابة. */
export async function clearAllGameData(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([...LOCAL_GAME_DATA_KEYS]);
  } catch {
    // يُبلَّغ الفشل من الواجهة عند الحاجة بدل كتمه هنا.
    throw new Error("clearAllGameData failed");
  }
}

export interface PlayerProfileData {
  name: string;
  avatarKey: string;
  /** صورة مخصصة محلية (لا تُزامن سحابيًا) — اختيارية. */
  avatarUri?: string;
  /** لقب اللاعب المختار من الألقاب المفتوحة — اختياري. */
  titleKey?: string;
  updatedAt: number;
}

export interface CustomPartnerData {
  id: string;
  name: string;
  avatarKey: string;
  avatarUri?: string;
  /** جنس الشريك الصريح (يضبط صيغة حديثه في الدردشة والمزايدة). */
  gender?: "male" | "female";
  /** قالب الأسلوب الأصلي (للوصف والميول) — اختياري للتوافق الرجعي. */
  templateId?: AiPersonaId;
  genome: PersonaGenome;
  generation: number;
  stagnantGenerations: number;
  /** آخر تدريب ناجح/محاولة محلية، لمنع محاكاة متكررة لكل جولة؛ لا يلزم للبيانات القديمة. */
  lastTrainedAt?: number;
  /** آخر لياقة مقاسة خلال محاكاة تدريب الشريك (0..1) — اختيارية للتوافق الرجعي. */
  lastFitness?: number;
  /** آخر ملاحظة عربية تفسيرية لتطور الشريك — اختيارية للتوافق الرجعي. */
  lastNote?: string | null;
  createdAt: number;
  updatedAt: number;
}

/** Checkpoint محلي؛ لا يخزن قرارات أو أوراق خامًا، بل الجينومات ومجاميع اللياقة فقط. */
export interface CustomPartnerTrainingProgress {
  version: 1;
  partnerId: string;
  partnerUpdatedAt: number;
  startedAt: number;
  seed: number;
  candidates: PersonaGenome[];
  shadow: PersonaGenome | null;
  handsPerScenario: number;
  step: number;
  scoreSums: number[][];
  handsPlayed: number[][];
}

function sanitizeAvatarUri(value: unknown): string | undefined {
  return isValidCustomAvatarUri(value) ? value : undefined;
}

function sanitizeProfile(value: unknown): PlayerProfileData | null {
  if (!value || typeof value !== "object") return null;
  const profile = value as Record<string, unknown>;
  if (typeof profile.name !== "string" || profile.name.trim().length === 0 || profile.name.length > 30) return null;
  if (typeof profile.updatedAt !== "number") return null;
  const titleKey = typeof profile.titleKey === "string" && profile.titleKey.length > 0 && profile.titleKey.length <= 24 ? profile.titleKey : undefined;
  return {
    name: profile.name.trim(),
    avatarKey: isValidAvatarKey(profile.avatarKey) ? String(profile.avatarKey) : "male",
    avatarUri: sanitizeAvatarUri(profile.avatarUri),
    ...(titleKey ? { titleKey } : {}),
    updatedAt: profile.updatedAt,
  };
}

function sanitizePartner(value: unknown): CustomPartnerData | null {
  if (!value || typeof value !== "object") return null;
  const partner = value as Record<string, unknown>;
  if (typeof partner.id !== "string" || partner.id.length === 0 || partner.id.length > 36) return null;
  if (typeof partner.name !== "string" || partner.name.trim().length === 0 || partner.name.length > 30) return null;
  if (typeof partner.createdAt !== "number" || typeof partner.updatedAt !== "number") return null;
  if (typeof partner.generation !== "number" || typeof partner.stagnantGenerations !== "number") return null;
  let genome: PersonaGenome;
  try {
    const parsed = typeof partner.genome === "string" ? JSON.parse(partner.genome) : partner.genome;
    genome = clampGenome({ ...genomeFromPersona(AI_PERSONAS.walid), ...(parsed as object) });
  } catch {
    return null;
  }
  const lastFitness = typeof partner.lastFitness === "number" && Number.isFinite(partner.lastFitness)
    ? Math.min(1, Math.max(0, partner.lastFitness))
    : undefined;
  const lastNote = typeof partner.lastNote === "string" && partner.lastNote.trim().length > 0
    ? partner.lastNote.trim().slice(0, 120)
    : undefined;
  const gender = partner.gender === "female" || partner.gender === "male" ? partner.gender : undefined;
  return {
    id: partner.id,
    name: partner.name.trim(),
    avatarKey: isValidAvatarKey(partner.avatarKey) ? String(partner.avatarKey) : "male",
    avatarUri: sanitizeAvatarUri(partner.avatarUri),
    ...(gender ? { gender } : {}),
    templateId: typeof partner.templateId === "string" && (AVAILABLE_AI_PERSONA_IDS as readonly string[]).includes(partner.templateId)
      ? (partner.templateId as AiPersonaId)
      : undefined,
    genome,
    generation: Math.max(0, Math.floor(partner.generation)),
    stagnantGenerations: Math.max(0, Math.floor(partner.stagnantGenerations)),
    lastTrainedAt: typeof partner.lastTrainedAt === "number" ? partner.lastTrainedAt : undefined,
    ...(lastFitness !== undefined ? { lastFitness } : {}),
    ...(lastNote !== undefined ? { lastNote } : {}),
    createdAt: partner.createdAt,
    updatedAt: partner.updatedAt,
  };
}

export async function loadPlayerProfile(): Promise<PlayerProfileData | null> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_KEY);
    return raw ? sanitizeProfile(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export async function savePlayerProfile(profile: PlayerProfileData): Promise<void> {
  try {
    const sanitized = sanitizeProfile(profile);
    if (!sanitized) return;
    await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(sanitized));
  } catch {
    // فشل الحفظ لا يوقف الواجهة.
  }
}

export async function loadCustomPartners(): Promise<CustomPartnerData[]> {
  try {
    const raw = await AsyncStorage.getItem(CUSTOM_PARTNERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed
      .map((entry) => sanitizePartner(entry))
      .filter((entry): entry is CustomPartnerData => {
        if (!entry || seen.has(entry.id)) return false;
        seen.add(entry.id);
        return true;
      });
  } catch {
    return [];
  }
}

async function writeCustomPartners(partners: CustomPartnerData[]): Promise<boolean> {
  try {
    const sanitized = partners
      .map((entry) => sanitizePartner(entry))
      .filter((entry): entry is CustomPartnerData => entry !== null);
    await AsyncStorage.setItem(CUSTOM_PARTNERS_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    // فشل الحفظ لا يوقف الواجهة.
    return false;
  }
}

export async function saveCustomPartners(partners: CustomPartnerData[]): Promise<void> {
  await writeCustomPartners(partners);
}

export async function saveCustomPartnersChecked(partners: CustomPartnerData[]): Promise<boolean> {
  return writeCustomPartners(partners);
}

function sanitizeTrainingGenome(value: unknown): PersonaGenome | null {
  if (!value || typeof value !== "object") return null;
  const genome = value as Record<string, unknown>;
  for (const key of ["bidBias", "trumpLengthBias", "trumpHonorBias", "leadRankBias"] as const) {
    if (typeof genome[key] !== "number" || !Number.isFinite(genome[key])) return null;
  }
  if (typeof genome.preserveTrump !== "boolean" || typeof genome.preferWinningPressure !== "boolean") return null;
  return clampGenome({ ...genomeFromPersona(AI_PERSONAS.walid), ...genome } as PersonaGenome);
}

function sanitizeTrainingProgress(value: unknown): CustomPartnerTrainingProgress | null {
  if (!value || typeof value !== "object") return null;
  const progress = value as Record<string, unknown>;
  if (progress.version !== 1 || typeof progress.partnerId !== "string" || progress.partnerId.length === 0 || progress.partnerId.length > 36) return null;
  if (![progress.partnerUpdatedAt, progress.startedAt].every((item) => typeof item === "number" && Number.isFinite(item))) return null;
  if (typeof progress.seed !== "number" || !Number.isInteger(progress.seed) || progress.seed < 0 || progress.seed > 0xffffffff) return null;
  if (typeof progress.handsPerScenario !== "number" || !Number.isInteger(progress.handsPerScenario) || progress.handsPerScenario < 1 || progress.handsPerScenario > 30) return null;
  if (typeof progress.step !== "number" || !Number.isInteger(progress.step) || progress.step < 0) return null;
  if (!Array.isArray(progress.candidates) || progress.candidates.length < 2 || progress.candidates.length > 4) return null;
  const candidates = progress.candidates.map(sanitizeTrainingGenome);
  if (candidates.some((genome) => genome === null)) return null;
  const shadow = progress.shadow === null ? null : sanitizeTrainingGenome(progress.shadow);
  if (progress.shadow !== null && shadow === null) return null;
  const scenarioCount = shadow ? 2 : 1;
  const handsPerScenario = progress.handsPerScenario as number;
  const maxSteps = candidates.length * scenarioCount * handsPerScenario;
  if (progress.step > maxSteps || !Array.isArray(progress.scoreSums) || !Array.isArray(progress.handsPlayed)) return null;
  if (progress.scoreSums.length !== candidates.length || progress.handsPlayed.length !== candidates.length) return null;
  const scoreSums: number[][] = [];
  const handsPlayed: number[][] = [];
  for (let index = 0; index < candidates.length; index += 1) {
    const sums = progress.scoreSums[index];
    const played = progress.handsPlayed[index];
    if (!Array.isArray(sums) || !Array.isArray(played) || sums.length !== scenarioCount || played.length !== scenarioCount) return null;
    if (sums.some((item) => typeof item !== "number" || !Number.isFinite(item) || item < 0)) return null;
    if (played.some((item) => typeof item !== "number" || !Number.isInteger(item) || item < 0 || item > handsPerScenario)) return null;
    scoreSums.push(sums as number[]);
    handsPlayed.push(played as number[]);
  }
  return {
    version: 1,
    partnerId: progress.partnerId,
    partnerUpdatedAt: progress.partnerUpdatedAt as number,
    startedAt: progress.startedAt as number,
    seed: progress.seed,
    candidates: candidates as PersonaGenome[],
    shadow,
    handsPerScenario,
    step: progress.step,
    scoreSums,
    handsPlayed,
  };
}

/** يقرأ آخر نقطة حفظ محلية للتدريب، أو null إذا لم توجد/لم تجتز التحقق. */
export async function loadCustomPartnerTrainingProgress(): Promise<CustomPartnerTrainingProgress | null> {
  try {
    const raw = await AsyncStorage.getItem(CUSTOM_PARTNER_TRAINING_KEY);
    return raw ? sanitizeTrainingProgress(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** يحفظ checkpoint محليًا ويعيد false عند فشل الكتابة حتى لا يتقدم التدريب دون حفظ. */
export async function saveCustomPartnerTrainingProgress(progress: CustomPartnerTrainingProgress): Promise<boolean> {
  try {
    const sanitized = sanitizeTrainingProgress(progress);
    if (!sanitized) return false;
    await AsyncStorage.setItem(CUSTOM_PARTNER_TRAINING_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

export async function clearCustomPartnerTrainingProgress(): Promise<void> {
  try {
    await AsyncStorage.removeItem(CUSTOM_PARTNER_TRAINING_KEY);
  } catch {
    // إن تعذر حذف checkpoint قديم، سيُهمل عند اختلاف updatedAt للشريك.
  }
}

export { avatarUriForKey };

export interface EvolvedPersonaRecord {
  genome: PersonaGenome;
  generation: number;
  lastFitness: number;
  stagnantGenerations: number;
  stabilizedAtGeneration: number | null;
  updatedAt: number;
  /** سطر شرح عربي لآخر تبنٍّ (اختياري، يُعرض في قسم التطور). */
  lastNote?: string | null;
  /** آخر ظل إنسان جرى التطور أمامه (اختياري، لإعادة الإيقاظ عند تغيّر أسلوب اللاعب). */
  lastShadowGenome?: PersonaGenome | null;
}

export type EvolvedPersonaMap = Partial<Record<string, EvolvedPersonaRecord>>;

function isValidEvolvedRecord(value: unknown): value is EvolvedPersonaRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  const genome = record.genome as Record<string, unknown> | undefined;
  return (
    typeof record.generation === "number" &&
    typeof record.lastFitness === "number" &&
    typeof record.stagnantGenerations === "number" &&
    (record.stabilizedAtGeneration === null || typeof record.stabilizedAtGeneration === "number") &&
    typeof record.updatedAt === "number" &&
    !!genome &&
    typeof genome.bidBias === "number" &&
    typeof genome.trumpLengthBias === "number" &&
    typeof genome.trumpHonorBias === "number" &&
    typeof genome.leadRankBias === "number" &&
    typeof genome.preserveTrump === "boolean" &&
    typeof genome.preferWinningPressure === "boolean"
  );
}

/** يقرأ الجينومات المتطورة المحفوظة (للشخصيات المتاحة فقط)، أو كائنًا فارغًا. */
export async function loadEvolvedPersonas(): Promise<EvolvedPersonaMap> {
  try {
    const raw = await AsyncStorage.getItem(EVOLVED_PERSONAS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as EvolvedPersonaMap;
    if (!parsed || typeof parsed !== "object") return {};
    const result: EvolvedPersonaMap = {};
    for (const personaId of AVAILABLE_AI_PERSONA_IDS) {
      const record = parsed[personaId];
      if (isValidEvolvedRecord(record)) {
        const lastShadowGenome = sanitizeTrainingGenome(record.lastShadowGenome);
        result[personaId] = {
          ...record,
          genome: clampGenome({ ...genomeFromPersona(AI_PERSONAS[personaId]), ...record.genome }),
          lastNote: typeof record.lastNote === "string" && record.lastNote.length > 0
            ? record.lastNote.slice(0, 120)
            : null,
          ...(lastShadowGenome ? { lastShadowGenome } : {}),
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

export async function saveEvolvedPersonas(map: EvolvedPersonaMap): Promise<void> {
  try {
    const sanitized: EvolvedPersonaMap = {};
    for (const personaId of AVAILABLE_AI_PERSONA_IDS) {
      const record = map[personaId];
      if (isValidEvolvedRecord(record)) sanitized[personaId] = record;
    }
    await AsyncStorage.setItem(EVOLVED_PERSONAS_KEY, JSON.stringify(sanitized));
  } catch {
    // فشل حفظ التطور لا يوقف اللعب — يُعاد حسابه لاحقًا.
  }
}

export async function loadPlayerLearning(
  playerId = "human-seat-0",
): Promise<import("./player-learning").PlayerLearningSummary> {
  const { createPlayerLearningSummary, decayPlayerLearning, sanitizePlayerLearning } = await import("./player-learning");
  try {
    const raw = await AsyncStorage.getItem(PLAYER_LEARNING_KEY);
    if (!raw) return createPlayerLearningSummary(playerId);
    const parsed = JSON.parse(raw);
    return decayPlayerLearning(sanitizePlayerLearning(parsed, playerId));
  } catch {
    return createPlayerLearningSummary(playerId);
  }
}

export async function savePlayerLearning(
  summary: import("./player-learning").PlayerLearningSummary,
): Promise<void> {
  const { sanitizePlayerLearning } = await import("./player-learning");
  try {
    await AsyncStorage.setItem(PLAYER_LEARNING_KEY, JSON.stringify(sanitizePlayerLearning(summary, summary.playerId)));
  } catch {
    // فشل حفظ ذاكرة التكيف لا يوقف اللعب.
  }
}

export async function loadWelcomeGateChoice(): Promise<WelcomeGateChoice | null> {
  try {
    const raw = await AsyncStorage.getItem(WELCOME_GATE_KEY);
    return raw === "guest" || raw === "member" ? raw : null;
  } catch {
    return null;
  }
}

export async function saveWelcomeGateChoice(choice: WelcomeGateChoice): Promise<void> {
  try {
    await AsyncStorage.setItem(WELCOME_GATE_KEY, choice);
  } catch {
    // فشل حفظ قرار بوابة الترحيب لا يوقف الدخول للعبة.
  }
}

export async function clearWelcomeGateChoice(): Promise<void> {
  try {
    await AsyncStorage.removeItem(WELCOME_GATE_KEY);
  } catch {
    // تجاهل آمن عند تعذر مسح المفتاح.
  }
}
