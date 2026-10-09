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
  /** آخر تدريب ناجح/محاولة محلية، لمنع محاكاة متكررة لكل جولة؛ لا يلزم للبيانات القديمة. */
  lastTrainedAt?: number;
  createdAt: number;
  updatedAt: number;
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

export async function saveCustomPartners(partners: CustomPartnerData[]): Promise<void> {
  try {
    const sanitized = partners
      .map((entry) => sanitizePartner(entry))
      .filter((entry): entry is CustomPartnerData => entry !== null);
    await AsyncStorage.setItem(CUSTOM_PARTNERS_KEY, JSON.stringify(sanitized));
  } catch {
    // فشل الحفظ لا يوقف الواجهة.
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
