import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AiPersonaId, GameSettings, MatchState, RoundRecord } from "./types";
import { THEME_PACKS, type ThemePackId } from "./themes";
import { AI_PERSONAS, AVAILABLE_AI_PERSONA_IDS, avatarUriForKey, clampGenome, DEFAULT_OPPONENT_PERSONAS, genomeFromPersona, isValidAvatarKey, isValidCustomAvatarUri, type PersonaGenome } from "./personas";
import { hasCompletePlayerSeats } from "./engine";

const MATCH_KEY = "tarneeb.match.v1";
const SETTINGS_KEY = "tarneeb.settings.v1";
export const STATS_KEY = "tarneeb.stats.v1";
export const EVOLVED_PERSONAS_KEY = "tarneeb.evolvedPersonas.v1";
const PROFILE_KEY = "tarneeb.playerProfile.v1";
const CUSTOM_PARTNERS_KEY = "tarneeb.customPartners.v1";
const CUSTOM_PARTNER_DELETIONS_KEY = "tarneeb.customPartnerDeletions.v1";
const CUSTOM_PARTNER_TRAINING_KEY = "tarneeb.customPartnerTrainingProgress.v1";
export const LOCAL_GAME_DATA_KEYS = [
  MATCH_KEY,
  SETTINGS_KEY,
  STATS_KEY,
  EVOLVED_PERSONAS_KEY,
  "tarneeb.diagnostics.v1",
  "tarneeb.playStyleMemory.v1",
  "tarneeb.partnershipLedger.v1",
  PROFILE_KEY,
  CUSTOM_PARTNERS_KEY,
  CUSTOM_PARTNER_DELETIONS_KEY,
  CUSTOM_PARTNER_TRAINING_KEY,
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
    const rawThemePack = rest.themePack;
    const themePack: ThemePackId =
      typeof rawThemePack === "string" && Object.hasOwn(THEME_PACKS, rawThemePack)
        ? (rawThemePack as ThemePackId)
        : legacyTableTheme === "midnight" ? "midnight" : legacyTableTheme === "sand" ? "cafe" : "classic";
    const soundProfile = parsed.soundProfile === "هادئة" || parsed.soundProfile === "متوازنة" || parsed.soundProfile === "بارزة" ? parsed.soundProfile : "متوازنة";
    const animationSpeed = parsed.animationSpeed === "هادئة" || parsed.animationSpeed === "متوازنة" || parsed.animationSpeed === "سريعة" ? parsed.animationSpeed : "متوازنة";
    const showOpponentProfileCards = typeof parsed.showOpponentProfileCards === "boolean" ? parsed.showOpponentProfileCards : true;
    const showTranscriptButton = typeof parsed.showTranscriptButton === "boolean" ? parsed.showTranscriptButton : false;
    const showTrickAdvanceNotice = typeof parsed.showTrickAdvanceNotice === "boolean" ? parsed.showTrickAdvanceNotice : false;
    const storedPersonas = parsed.opponentPersonas;
    const personaFor = (seat: 1 | 2 | 3) => storedPersonas?.[seat] && storedPersonas[seat] in AI_PERSONAS ? storedPersonas[seat] : DEFAULT_OPPONENT_PERSONAS[seat];
    const opponentPersonas = { 1: personaFor(1), 2: personaFor(2), 3: personaFor(3) };
    const targetScore = parsed.targetScore === 41 || parsed.targetScore === 61 ? parsed.targetScore : 31;
    const hapticsEnabled = typeof parsed.hapticsEnabled === "boolean" ? parsed.hapticsEnabled : true;
    const soundEnabled = typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : true;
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
    const cardPipSize = parsed.cardPipSize === "small" || parsed.cardPipSize === "large" ? parsed.cardPipSize : "medium";
    const cardEmblemSize = parsed.cardEmblemSize === "small" || parsed.cardEmblemSize === "large" ? parsed.cardEmblemSize : "medium";
    return {
      ...rest,
      themePack,
      targetScore,
      aiLevel,
      aiStyle,
      hapticsEnabled,
      soundEnabled,
      showStrengthIndicator,
      cardFanCurve,
      fontTheme,
      tableTextSize,
      opponentCardDensity,
      turnTimerSeconds,
      soundProfile,
      animationSpeed,
      showOpponentProfileCards,
      showTranscriptButton,
      showTrickAdvanceNotice,
      opponentPersonas,
      activePartnerId,
      opponentSelectionMode,
      cardFaceColor,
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

/** يضيف نتيجة الجولة المكتملة مع الاحتفاظ بأحدث مئة جولة فقط. */
export async function appendRoundRecord(record: RoundRecord): Promise<void> {
  try {
    const current = await loadStoredStats();
    await AsyncStorage.setItem(STATS_KEY, JSON.stringify([record, ...current].slice(0, 100)));
  } catch {
    // تبقى نتيجة الجولة ظاهرة حتى إن تعذر حفظ الإحصاءات على الجهاز.
  }
}

export async function clearStoredStats(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STATS_KEY);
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

export interface PartnerSyncBase {
  version: number;
  name: string;
  avatarKey: string;
  genome: PersonaGenome;
  generation: number;
  stagnantGenerations: number;
  updatedAt: number;
}

export interface CustomPartnerData {
  id: string;
  name: string;
  avatarKey: string;
  avatarUri?: string;
  /** قالب الأسلوب الأصلي (للوصف والميول) — اختياري للتوافق الرجعي. */
  templateId?: AiPersonaId;
  genome: PersonaGenome;
  generation: number;
  stagnantGenerations: number;
  /** آخر إصدار أكده الخادم؛ 0 يعني أن الشريك لم يُرفع بعد. */
  serverVersion?: number;
  /** آخر نسخة خادمية مؤكدة، تستخدم كقاعدة لدمج تعديلات الأجهزة. */
  syncBase?: PartnerSyncBase;
  /** آخر تدريب ناجح/محاولة محلية، لمنع محاكاة متكررة لكل جولة؛ لا يلزم للبيانات القديمة. */
  lastTrainedAt?: number;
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
    avatarKey: isValidAvatarKey(profile.avatarKey) || profile.avatarKey === "male" || profile.avatarKey === "female" ? String(profile.avatarKey) : "male",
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
  const rawSyncBase = partner.syncBase;
  let syncBase: PartnerSyncBase | undefined;
  if (rawSyncBase && typeof rawSyncBase === "object") {
    const base = rawSyncBase as Record<string, unknown>;
    const baseGenome = sanitizeTrainingGenome(base.genome);
    if (
      baseGenome &&
      Number.isInteger(base.version) && (base.version as number) >= 1 &&
      typeof base.name === "string" && base.name.trim().length > 0 && base.name.length <= 30 &&
      typeof base.avatarKey === "string" && base.avatarKey.length > 0 && base.avatarKey.length <= 64 &&
      typeof base.generation === "number" && Number.isInteger(base.generation) && base.generation >= 0 &&
      typeof base.stagnantGenerations === "number" && Number.isInteger(base.stagnantGenerations) && base.stagnantGenerations >= 0 &&
      typeof base.updatedAt === "number" && Number.isFinite(base.updatedAt)
    ) {
      syncBase = {
        version: base.version as number,
        name: base.name.trim(),
        avatarKey: base.avatarKey,
        genome: baseGenome,
        generation: base.generation,
        stagnantGenerations: base.stagnantGenerations,
        updatedAt: base.updatedAt,
      };
    }
  }
  const serverVersion = Number.isInteger(partner.serverVersion) && (partner.serverVersion as number) >= 0
    ? partner.serverVersion as number
    : undefined;
  return {
    id: partner.id,
    name: partner.name.trim(),
    avatarKey: isValidAvatarKey(partner.avatarKey) || partner.avatarKey === "male" || partner.avatarKey === "female" ? String(partner.avatarKey) : "male",
    avatarUri: sanitizeAvatarUri(partner.avatarUri),
    templateId: typeof partner.templateId === "string" && (AVAILABLE_AI_PERSONA_IDS as readonly string[]).includes(partner.templateId)
      ? (partner.templateId as AiPersonaId)
      : undefined,
    genome,
    generation: Math.max(0, Math.floor(partner.generation)),
    stagnantGenerations: Math.max(0, Math.floor(partner.stagnantGenerations)),
    ...(serverVersion !== undefined ? { serverVersion } : {}),
    ...(syncBase ? { syncBase } : {}),
    lastTrainedAt: typeof partner.lastTrainedAt === "number" ? partner.lastTrainedAt : undefined,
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

export async function loadPendingPartnerDeletions(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(CUSTOM_PARTNER_DELETIONS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 36))].slice(0, 1000);
  } catch {
    return [];
  }
}

export async function savePendingPartnerDeletions(ids: string[]): Promise<boolean> {
  try {
    const safeIds = [...new Set(ids.filter((id) => typeof id === "string" && id.length > 0 && id.length <= 36))];
    if (safeIds.length > 1000) return false;
    await AsyncStorage.setItem(CUSTOM_PARTNER_DELETIONS_KEY, JSON.stringify(safeIds));
    return true;
  } catch {
    return false;
  }
}

export async function queuePendingPartnerDeletion(id: string): Promise<boolean> {
  const current = await loadPendingPartnerDeletions();
  if (current.includes(id)) return true;
  return savePendingPartnerDeletions([...current, id]);
}

export async function clearPendingPartnerDeletion(id: string): Promise<boolean> {
  const current = await loadPendingPartnerDeletions();
  return savePendingPartnerDeletions(current.filter((entry) => entry !== id));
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
        result[personaId] = {
          ...record,
          genome: clampGenome({ ...genomeFromPersona(AI_PERSONAS[personaId]), ...record.genome }),
          lastNote: typeof record.lastNote === "string" && record.lastNote.length > 0
            ? record.lastNote.slice(0, 120)
            : null,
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
