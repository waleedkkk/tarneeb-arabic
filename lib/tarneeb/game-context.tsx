import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { AppState, InteractionManager, Platform } from "react-native";
import { getApiBaseUrl } from "@/constants/oauth";
import { getSessionToken, getUserInfo } from "@/lib/_core/auth";
import { aiTurnDelayMs } from "./ai-timing";
import { loadMatchAiBundle } from "./match-ai-loader";
import { createSyncTransport, pushEvolvedPersonasToCloud, pushPartnerToCloud, pushRoundStatsToCloud } from "./account-sync";
import { TRUMP_REVEAL_DELAY_MS, type PendingTrumpChoice } from "./trump-reveal";
import { advanceTrick, claimRemainingTricks, createHomeState, createNetworkRound, createRound, DEFAULT_SETTINGS, playCard, selectTrump, submitBid } from "./engine";
import { haptic } from "@/lib/haptics";
import type { AiPersonaId, Card, GameSettings, MatchState, NetworkPlayerConfig, OpponentPersonaAssignments, RoundRecord, Seat, Suit, TurnTimerSeconds } from "./types";
import { appendRoundRecord, clearAllGameData, clearCustomPartnerTrainingProgress, loadCustomPartnerTrainingProgress, loadCustomPartners, loadEvolvedPersonas, loadPlayerLearning, loadPlayerProfile, loadStoredMatch, loadStoredSettings, loadStoredStats, saveCustomPartnerTrainingProgress, saveCustomPartnersChecked, saveEvolvedPersonas, savePlayerLearning, saveStoredMatch, saveStoredSettings, type EvolvedPersonaMap } from "./storage";
import { applyStoredGenomesToRegistry, EVOLUTION_CONFIG } from "./persona-evolution-config";
import { buildEvolutionQueue, isEvolutionWarmupRound } from "./evolution-queue";
import { computeHumanFingerprint, shadowGenomeFromFingerprint } from "./human-fingerprint";
import { extractRoundLearningObservation } from "./live-learning-observer";
import { createPlayerLearningSummary, observeLearningEvent, type PlayerLearningSummary } from "./player-learning";
import { clearAdaptiveReports, recordLearningSummary } from "./adaptive-memory";
import { formatRoundTimings } from "./perf-format";
import { loadPartnershipLedger, getWeightedPartnerCandidate, recordPartnershipRound, type PartnershipLedger } from "./partnership-ledger";
import { CLASSIC_MAJLIS_RULES, resolveMajlisRules, type MajlisRulesConfig } from "./rulesets";
import { analyzeHumanDecision, appendPlayStyleDecision, clearPendingPlayStyleDecisions, flushPlayStyleMemory, loadPlayStyleMemory, summarizePlayStyle } from "./play-style-memory";
import { clearCustomPersonas, clearPersonaGenomeOverrides, currentSoloPersonas, getCustomPersona, loadCustomPersonasIntoRegistry, randomizeOpponentPersonas, registerCustomPersona, selectSoloPersonas, toStrictPersonaId, type PersonaGenome } from "./personas";
import { recordDiagnostic } from "./diagnostics";
import { trackTelemetryMilestone } from "./telemetry";
import { useGameSounds } from "./use-game-sounds";
import { useBackgroundMusic } from "./use-background-music";
import { isHighTensionMatchState } from "./music";
import { resolveStateTransitionSounds } from "./sound-events";
import { getContractMilestone, isContractDecisiveTrick } from "./contract-milestone";
import { networkPartnerId, partnerSeat } from "./local-room-plan";
import { cancelTrainingSimulation, runTrainingSimulation } from "./training-executor";
import { TrainingSimulationCancelledError } from "./training-executor-errors";
import { createMatchId, matchEventFromState, roundEventFromState } from "./progression/events";
import { useProgression } from "./progression/progression-context";
import { usePuzzles } from "./puzzles/puzzle-context";
import { useCampaign } from "./campaign/campaign-context";
import { useRemoteGameConfig } from "./remote-config";
import { usePlayerAccountLive } from "./player-account-live";
import { resolveEffectiveActivePartnerId } from "./member-perks";
import { getEffectiveCampaignStage, type CampaignStageId } from "./campaign/stages";
import type { CampaignMatchOutcome } from "./campaign/state";
import { setChatDensity } from "./chat/density";

type Action =
  | { type: "START_MATCH"; personas: OpponentPersonaAssignments; targetScore: 31 | 41 | 61; majlisRules: MajlisRulesConfig }
  | { type: "BID"; playerId: Seat; bid: number | null }
  | { type: "TRUMP"; playerId: Seat; suit: Suit | null }
  | { type: "PLAY"; playerId: Seat; cardId: string }
  | { type: "CLAIM_REMAINING"; playerId: Seat }
  | { type: "NEXT_TRICK" }
  | { type: "NEXT_ROUND"; personas: OpponentPersonaAssignments }
  | { type: "START_NETWORK_MATCH"; playerConfig: Record<Seat, NetworkPlayerConfig>; targetScore: 31 | 41 | 61; majlisRules: MajlisRulesConfig }
  | { type: "NEXT_NETWORK_ROUND" }
  | { type: "NETWORK_STATE"; state: MatchState }
  | { type: "EXIT" }
  | { type: "HYDRATE"; state: MatchState };

interface TurnTimerState {
  durationSeconds: TurnTimerSeconds;
  remainingSeconds: number;
  isActive: boolean;
  isExpired: boolean;
}

function reducer(state: MatchState, action: Action): MatchState {
  switch (action.type) {
    case "START_MATCH":
      return createRound(createHomeState({ targetScore: action.targetScore, matchId: createMatchId(), majlisRules: action.majlisRules }), true, action.personas);
    case "BID":
      return submitBid(state, action.playerId, action.bid);
    case "TRUMP":
      return selectTrump(state, action.playerId, action.suit);
    case "PLAY":
      return playCard(state, action.playerId, action.cardId);
    case "CLAIM_REMAINING":
      return claimRemainingTricks(state, action.playerId);
    case "NEXT_TRICK":
      return advanceTrick(state);
    case "NEXT_ROUND":
      return createRound(state, false, action.personas);
    case "START_NETWORK_MATCH":
      return createNetworkRound(createHomeState({ targetScore: action.targetScore, matchId: createMatchId(), majlisRules: action.majlisRules }), action.playerConfig, true);
    case "NEXT_NETWORK_ROUND": {
      // تُحفَظ الشخصيات كما هي — بما فيها الشركاء المخصصون المسجلون على
      // المضيف — فالتضييق للثابتة فقط كان يُسقط الشريك المخصص من الجولة الثانية.
      const playerConfig = state.players.reduce<Record<Seat, NetworkPlayerConfig>>((config, player) => {
        config[player.id] = { name: player.name, isHuman: player.isHuman, personaId: player.personaId };
        return config;
      }, {} as Record<Seat, NetworkPlayerConfig>);
      return createNetworkRound(state, playerConfig);
    }
    case "NETWORK_STATE":
      return action.state;
    case "EXIT":
      return createHomeState();
    case "HYDRATE":
      return action.state;
    default:
      return state;
  }
}

export interface QuickTrainingState {
  partnerId: string;
  completedSteps: number;
  totalSteps: number;
  percent: number;
}

export interface QuickTrainResult {
  started: boolean;
  reason?: "busy" | "in_match" | "not_found" | "disabled";
  usedShadow?: boolean;
}

interface GameContextValue {
  state: MatchState;
  settings: GameSettings;
  hydrated: boolean;
  activeCampaignStageId: CampaignStageId | null;
  lastCampaignOutcome: CampaignMatchOutcome | null;
  quickTrainingState: QuickTrainingState | null;
  evolutionRevision: number;
  startQuickTrainPartner: (partnerId: string) => Promise<QuickTrainResult>;
  startMatch: () => void;
  startCampaignMatch: (stageId: CampaignStageId) => void;
  submitHumanBid: (bid: number | null) => void;
  selectHumanTrump: (suit: Suit | null) => void;
  /** اختيار البوت المعلن قبل إرساله (لإبرازه على الشاشة)، أو null. */
  pendingTrump: PendingTrumpChoice | null;
  playHumanCard: (card: Card) => void;
  claimHumanRemaining: () => void;
  nextTrick: () => void;
  nextRound: () => void;
  exitMatch: () => void;
  updateSettings: (patch: Partial<GameSettings>) => void;
  resetLocalData: () => Promise<void>;
  startNetworkMatch: (playerConfig: Record<Seat, NetworkPlayerConfig>) => void;
  submitNetworkBid: (playerId: Seat, bid: number | null) => void;
  selectNetworkTrump: (playerId: Seat, suit: Suit | null) => void;
  playNetworkCard: (playerId: Seat, cardId: string) => void;
  nextNetworkTrick: () => void;
  nextNetworkRound: () => void;
  applyNetworkState: (state: MatchState, persist?: boolean) => void;
  /** يربط حالة مباراة الغرفة المباشرة (onlineRoom) بنظام المؤثرات والموسيقى دون تكرار المشغّلات. */
  setExternalAudioState: (state: MatchState | null) => void;
  playBubblePop: () => void;
  playLevelUp: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

type EvolutionQueueItem =
  | { kind: "persona"; id: AiPersonaId; hands: number }
  | { kind: "customPartner"; id: string; hands: number; force?: boolean };

function customPartnerUsedByState(state: MatchState, activePartnerId: string | null): string | null {
  if (!activePartnerId) return null;
  if (state.matchMode === "solo") {
    const partner = state.players.find((player) => player.id === 2);
    return partner && !partner.isHuman && partner.personaId === activePartnerId ? activePartnerId : null;
  }
  for (const partner of state.players) {
    if (partner.isHuman || !partner.personaId) continue;
    const ownerSeat = partnerSeat(partner.id);
    const owner = state.players.find((player) => player.id === ownerSeat);
    if (owner?.isHuman && partner.personaId === networkPartnerId(ownerSeat, activePartnerId)) return activePartnerId;
  }
  return null;
}
const TurnTimerContext = createContext<TurnTimerState>({ durationSeconds: 0, remainingSeconds: 0, isActive: false, isExpired: false });

function sameTurnTimer(left: TurnTimerState, right: TurnTimerState) {
  return left.durationSeconds === right.durationSeconds
    && left.remainingSeconds === right.remainingSeconds
    && left.isActive === right.isActive
    && left.isExpired === right.isExpired;
}

function isAppForeground(): boolean {
  return AppState.currentState !== "background" && AppState.currentState !== "inactive";
}

function isEvolutionIdlePhase(state: MatchState): boolean {
  return state.phase === "home" || state.phase === "roundResult";
}

export function GameProvider({ children }: { children: React.ReactNode }) {
  const { recordRound, recordMatch, reset: resetProgression, level: progressionLevel } = useProgression();
  const { reset: resetPuzzles } = usePuzzles();
  const { recordStageMatch, reset: resetCampaign } = useCampaign();
  const remoteConfig = useRemoteGameConfig();
  const { userRole } = usePlayerAccountLive();
  const remoteConfigRef = useRef(remoteConfig);
  remoteConfigRef.current = remoteConfig;
  const [state, dispatch] = useReducer(reducer, undefined, createHomeState);
  const [externalAudioState, setExternalAudioState] = useState<MatchState | null>(null);
  const effectiveAudioState = externalAudioState ?? state;
  const [settings, setSettings] = useReducer(
    (current: GameSettings, patch: Partial<GameSettings>) => ({ ...current, ...patch }),
    DEFAULT_SETTINGS,
  );
  // الشريك المخصص ميزة حصرية للأعضاء المسجّلين: نحتفظ بالقيمة المحفوظة محليًا
  // ونعطّل تفعيلها على الطاولة فقط أثناء وضع الضيف.
  const effectiveActivePartnerId = resolveEffectiveActivePartnerId(settings.activePartnerId, userRole);
  const [hydrated, setHydrated] = useState(false);
  const shouldPersistSettingsRef = useRef(false);
  const [activeCampaignStageId, setActiveCampaignStageId] = useState<CampaignStageId | null>(null);
  const [lastCampaignOutcome, setLastCampaignOutcome] = useState<CampaignMatchOutcome | null>(null);
  const [quickTrainingState, setQuickTrainingState] = useState<QuickTrainingState | null>(null);
  const [evolutionRevision, setEvolutionRevision] = useState(0);
  const activeCampaignStage = useMemo(
    () => (activeCampaignStageId ? getEffectiveCampaignStage(activeCampaignStageId, remoteConfig.config.content.campaign) : null),
    [activeCampaignStageId, remoteConfig.config.content.campaign],
  );
  const effectiveAiLevel = activeCampaignStage?.aiLevel ?? settings.aiLevel;
  const effectiveAiStyle = activeCampaignStage?.aiStyle ?? settings.aiStyle;
  const [pendingTrump, setPendingTrump] = useState<PendingTrumpChoice | null>(null);
  const [turnTimer, setTurnTimer] = useState<TurnTimerState>({ durationSeconds: 0, remainingSeconds: 0, isActive: false, isExpired: false });
  const sounds = useGameSounds(
    settings.soundEnabled,
    settings.soundProfile,
    settings.ambientAudioEnabled && !settings.musicEnabled,
    remoteConfig.config.audio,
  );
  const soundsRef = useRef(sounds);
  soundsRef.current = sounds;
  const music = useBackgroundMusic({
    enabled: settings.musicEnabled,
    volumePercent: settings.musicVolume,
    track: settings.musicTrack,
    placement: settings.musicPlacement,
    autoDuck: settings.musicAutoDuck,
    phase: effectiveAudioState.phase,
    isHighTension: isHighTensionMatchState(effectiveAudioState),
    catalog: remoteConfig.musicCatalog,
    audioConfig: remoteConfig.config.audio,
    playerLevel: progressionLevel.level,
  });
  const musicRef = useRef(music);
  musicRef.current = music;
  const contractTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearContractTimer = useCallback(() => {
    if (contractTimerRef.current) {
      clearTimeout(contractTimerRef.current);
      contractTimerRef.current = null;
    }
  }, []);
  const prevAudioStateRef = useRef<MatchState | null>(null);
  const prevPendingTrumpRef = useRef<Suit | "sun" | null>(null);
  const lastRevealedRoundKeyRef = useRef<string | null>(null);
  const recordedRoundKey = useRef<string | null>(null);
  const readyToRecordStats = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const evoQueueRef = useRef<EvolutionQueueItem[]>([]);
  const evoQueueRoundRef = useRef<string | null>(null);
  const evoShadowRef = useRef<{ key: string; shadow: PersonaGenome | null } | null>(null);
  const learningSummaryRef = useRef<PlayerLearningSummary>(createPlayerLearningSummary("human-seat-0"));
  const partnershipLedgerRef = useRef<PartnershipLedger>({});
  const quickTrainingPartnerRef = useRef<string | null>(null);
  const customTrainingRoundRef = useRef<string | null>(null);
  const evoTimingsRef = useRef<{ round: number; timings: { name: string; ms: number }[] } | null>(null);
  const pumpingRef = useRef(false);
  const persistencePausedRef = useRef(false);
  const networkPersistenceRef = useRef(true);
  const drainEvolutionQueueRef = useRef<() => void>(() => undefined);
  const syncTransportRef = useRef<ReturnType<typeof createSyncTransport> | null>(null);
  const getSyncTransport = useCallback(() => {
    if (!syncTransportRef.current) {
      syncTransportRef.current = createSyncTransport({
        apiBaseUrl: getApiBaseUrl(),
        getToken: () => getSessionToken().catch(() => null),
        webCookieAuth: Platform.OS === "web",
      });
    }
    return syncTransportRef.current;
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.all([loadStoredMatch(), loadStoredSettings(), loadCustomPartners()]).then(([storedMatch, storedSettings, storedPartners]) => {
      if (!mounted) return;
      loadCustomPersonasIntoRegistry(storedPartners);
      if (storedMatch) dispatch({ type: "HYDRATE", state: storedMatch });
      if (storedSettings) {
        shouldPersistSettingsRef.current = true;
        const activePartnerId = storedSettings.activePartnerId && getCustomPersona(storedSettings.activePartnerId)
          ? storedSettings.activePartnerId
          : null;
        setSettings({ ...storedSettings, activePartnerId });
      }
      setHydrated(true);
    });
    void loadEvolvedPersonas().then((stored) => applyStoredGenomesToRegistry(stored));
    void loadPlayerLearning().then((summary) => {
      if (mounted) learningSummaryRef.current = summary;
    });
    void loadPartnershipLedger().then((ledger) => {
      if (mounted) partnershipLedgerRef.current = ledger;
    }).catch(() => undefined);
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    // حفظ مرتد (debounce): الحالة الكاملة تُسلسل وتُكتب مع كل حركة،
    // فالكتابة الفورية المتتالية تحجب الخيط الرئيسي (خصوصًا localStorage
    // على الويب). التأخير 2s يجمع الحركات المتتابعة في كتابة واحدة مع
    // بقاء الاستئناف سليمًا — والخروج يمسح المفتاح (phase home).
    if (!hydrated || persistencePausedRef.current || !networkPersistenceRef.current) return;
    const timer = setTimeout(() => {
      void saveStoredMatch(state);
    }, 2000);
    return () => clearTimeout(timer);
  }, [hydrated, state]);

  useEffect(() => {
    setChatDensity(settings.chatDensity);
  }, [settings.chatDensity]);

  useEffect(() => {
    if (!hydrated || persistencePausedRef.current || !shouldPersistSettingsRef.current) return;
    void saveStoredSettings(settings);
  }, [hydrated, settings]);

  useEffect(() => {
    if (!hydrated) return;
    if (!readyToRecordStats.current) {
      readyToRecordStats.current = true;
      if (state.phase === "roundResult") {
        recordedRoundKey.current = `${state.matchId}-${state.round}-${state.scores[0]}-${state.scores[1]}`;
      }
      return;
    }
    if (state.phase !== "roundResult") {
      recordedRoundKey.current = null;
      customTrainingRoundRef.current = null;
      return;
    }
    if (!state.roundSummary || state.bidding.highestBidder === null || (!state.bidding.trumpSuit && !state.bidding.isSun)) return;

    const recordKey = `${state.matchId}-${state.round}-${state.scores[0]}-${state.scores[1]}`;
    const eventAt = Date.now();
    const recordProgressionEvents = () => {
      const roundEvent = roundEventFromState(state, { key: recordKey, aiLevel: effectiveAiLevel, at: eventAt });
      if (roundEvent) {
        recordRound(roundEvent);
        void trackTelemetryMilestone("first_round_completed");
      }
      const matchEvent = matchEventFromState(state, { aiLevel: effectiveAiLevel, at: eventAt });
      if (matchEvent) {
        recordMatch(matchEvent);
        void trackTelemetryMilestone("first_match_completed");
      }
      if (activeCampaignStage && state.matchMode === "solo" && state.status === "completed") {
        const outcome = recordStageMatch({
          stageId: activeCampaignStage.id,
          matchId: state.matchId,
          scoreTeam0: state.scores[0],
          scoreTeam1: state.scores[1],
          targetScore: state.targetScore,
          at: eventAt,
        });
        setLastCampaignOutcome(outcome);
      }
    };
    const customPartnerId = customPartnerUsedByState(state, effectiveActivePartnerId);
    if (state.matchMode === "localRoom") {
      recordProgressionEvents();
      if (customPartnerId && customTrainingRoundRef.current !== recordKey) {
        customTrainingRoundRef.current = recordKey;
        void (async () => {
          await flushPlayStyleMemory();
          drainEvolutionQueueRef.current();
        })();
      }
      return;
    }
    if (recordedRoundKey.current === recordKey) return;
    const bidder = state.players.find((player) => player.id === state.bidding.highestBidder);
    const record: RoundRecord = {
      roundNumber: state.round,
      bid: state.roundSummary.bid,
      bidderName: bidder?.name ?? `اللاعب ${(state.bidding.highestBidder ?? 0) + 1}`,
      bidderTeam: state.roundSummary.bidderTeam,
      trump: state.bidding.trumpSuit ?? "spades",
      ...(state.bidding.isSun ? { isSun: true } : {}),
      ...(state.roundSummary.kaboot ? { kaboot: true } : {}),
      madeContract: state.roundSummary.madeContract,
      tricksTeam0: state.roundSummary.roundTricks[0],
      tricksTeam1: state.roundSummary.roundTricks[1],
      scoreChange0: state.roundSummary.scoreChange[0],
      scoreChange1: state.roundSummary.scoreChange[1],
      timestamp: eventAt,
    };
    recordedRoundKey.current = recordKey;
    recordProgressionEvents();

    // تسجيل كيمياء الشراكة مع الشريك الحالي (مقعد 2)
    const partnerId = state.players[2]?.personaId;
    if (partnerId) {
      const isWin = (record.bidderTeam === 0 && record.madeContract) || (record.bidderTeam === 1 && !record.madeContract);
      void recordPartnershipRound(partnerId, isWin).then((updated) => {
        partnershipLedgerRef.current = updated;
      }).catch(() => undefined);
    }
    const roundObservation = extractRoundLearningObservation(state);
    learningSummaryRef.current = observeLearningEvent(learningSummaryRef.current, roundObservation, { now: eventAt });
    recordLearningSummary(learningSummaryRef.current, effectiveAiLevel, eventAt);
    void savePlayerLearning(learningSummaryRef.current);
    // جيل تطوري واحد بصمت بعد كل جولة حقيقية (مُعايَر ببصمة أسلوبك).
    // الاستنزاف عبر طابور نوافذ الخمول: شخصية لكل استدعاء، بلا حجب طويل وبلا إلغاء.
    void (async () => {
      try {
        const started = Date.now();
        await appendRoundRecord(record);
        void (async () => {
          const user = await getUserInfo().catch(() => null);
          if (!user) return;
          const sessionToken = await getSessionToken().catch(() => null);
          if (!sessionToken && Platform.OS !== "web") return;
          const latestRecords = await loadStoredStats().catch(() => []);
          if (latestRecords.length === 0) return;
          await pushRoundStatsToCloud(
            { sessionToken, allowCookieAuth: Platform.OS === "web", transport: getSyncTransport() },
            latestRecords,
          ).catch(() => undefined);
        })();
        evoTimingsRef.current = { round: state.round, timings: [{ name: "حفظ السجل", ms: Date.now() - started }] };
        void recordDiagnostic({ kind: "state", message: `حفظ سجل الجولة ${state.round}: ${Date.now() - started}ms` });
      } catch {
        evoTimingsRef.current = { round: state.round, timings: [] };
      }
      await flushPlayStyleMemory();
      if (!pumpingRef.current && evoQueueRef.current.length === 0) {
        evoQueueRoundRef.current = null;
      }
      drainEvolutionQueueRef.current();
    })();
  }, [activeCampaignStage, effectiveAiLevel, getSyncTransport, hydrated, recordMatch, recordRound, recordStageMatch, effectiveActivePartnerId, state]);

  const ensureEvoShadow = useCallback(async (round: number, matchId: string): Promise<PersonaGenome | null> => {
    const key = `${matchId}:${round}`;
    if (evoShadowRef.current?.key === key && evoShadowRef.current.shadow !== null) return evoShadowRef.current.shadow;
    try {
      const started = Date.now();
      const [stats, profile, decisions] = await Promise.all([
        loadStoredStats().catch(() => []),
        loadPlayerProfile().catch(() => null),
        loadPlayStyleMemory().catch(() => []),
      ]);
      const style = summarizePlayStyle(decisions);
      const seat0Name = stateRef.current.players.find((p) => p.id === 0)?.name?.trim() || "أنت";
      const primaryName = profile?.name?.trim() || seat0Name;
      const aliasNames = [...new Set(["أنت", seat0Name].filter((n) => n && n !== primaryName))];
      const shadow = shadowGenomeFromFingerprint(
        computeHumanFingerprint(stats, primaryName, { aliasNames }),
        style,
      );
      if (shadow) evoShadowRef.current = { key, shadow };
      const ms = Date.now() - started;
      if (evoTimingsRef.current?.round === round) evoTimingsRef.current.timings.push({ name: "البصمة والظل", ms });
      void recordDiagnostic({ kind: "state", message: `البصمة والظل (الجولة ${round}): ${ms}ms` });
      return shadow;
    } catch {
      return null;
    }
  }, []);

  const finishEvolutionTimings = useCallback((round: number) => {
    const current = evoTimingsRef.current;
    if (!current || current.round !== round || current.timings.some((timing) => timing.name === "التطور الكلي")) return;
    const total = current.timings
      .filter((timing) => timing.name.startsWith("تطور:") || timing.name.startsWith("تدريب:"))
      .reduce((sum, timing) => sum + timing.ms, 0);
    current.timings.push({ name: "التطور الكلي", ms: total });
    void recordDiagnostic({ kind: "state", message: formatRoundTimings(round, current.timings) });
  }, []);

  const drainEvolutionQueue = useCallback(() => {
    if (pumpingRef.current) return;
    pumpingRef.current = true;
    void (async () => {
      let deferDrain = false;
      try {
        const st = stateRef.current;
        if (!isEvolutionIdlePhase(st)) return;
        const queueKey = `${st.matchId}:${st.round}:${st.phase}`;
        if (evoQueueRoundRef.current !== queueKey) {
          const [stored, partners, savedProgress] = await Promise.all([
            loadEvolvedPersonas().catch(() => ({} as EvolvedPersonaMap)),
            loadCustomPartners().catch(() => []),
            loadCustomPartnerTrainingProgress().catch(() => null),
          ]);
          let progress = savedProgress;
          if (progress) {
            const progressPartner = partners.find((entry) => entry.id === progress!.partnerId);
            const alreadyCommitted = progressPartner?.lastTrainedAt !== undefined
              && progressPartner.lastTrainedAt >= progress.startedAt;
            if (!progressPartner || progressPartner.updatedAt !== progress.partnerUpdatedAt || alreadyCommitted) {
              await clearCustomPartnerTrainingProgress();
              progress = null;
            }
          }
          const tableIds = st.phase === "roundResult" && st.matchMode === "solo" && !isEvolutionWarmupRound(st.round)
            ? ([1, 2, 3] as const)
              .map((seat) => toStrictPersonaId(st.players.find((p) => p.id === seat)?.personaId))
              .filter((id): id is AiPersonaId => id !== undefined)
            : [];
          const customPartnerId = progress?.partnerId ?? customPartnerUsedByState(st, effectiveActivePartnerId);
          const shadow = (tableIds.length > 0 || customPartnerId)
            ? (progress?.shadow ?? await ensureEvoShadow(st.round, st.matchId))
            : null;
          const queue: EvolutionQueueItem[] = buildEvolutionQueue(
            tableIds,
            stored,
            EVOLUTION_CONFIG.fullRateHands,
            Date.now(),
            shadow,
          ).map((item) => ({ ...item, kind: "persona" as const }));
          if (customPartnerId) {
            const partner = partners.find((entry) => entry.id === customPartnerId);
            const lastTrainedAt = partner?.lastTrainedAt;
            const isDue = partner && (progress?.partnerId === customPartnerId || lastTrainedAt === undefined || Date.now() - lastTrainedAt >= EVOLUTION_CONFIG.customPartnerMinGenerationIntervalMs);
            if (partner && isDue && (shadow || progress?.partnerId === customPartnerId)) {
              queue.unshift({ kind: "customPartner", id: customPartnerId, hands: EVOLUTION_CONFIG.customPartnerHands });
            }
          }
          evoQueueRef.current = queue;
          evoQueueRoundRef.current = queueKey;
        }
        const item = evoQueueRef.current.shift();
        if (!item) {
          finishEvolutionTimings(st.round);
          return;
        }
        const started = Date.now();
        const stored = await loadEvolvedPersonas().catch(() => ({} as EvolvedPersonaMap));
        if (item.kind === "customPartner") {
          const partners = await loadCustomPartners().catch(() => []);
          const current = partners.find((entry) => entry.id === item.id);
          if (current) {
            const savedProgress = await loadCustomPartnerTrainingProgress();
            const aiBundle = await loadMatchAiBundle();
            let progress = savedProgress?.partnerId === current.id && savedProgress.partnerUpdatedAt === current.updatedAt
              ? savedProgress
              : null;
            if (!progress) {
              const shadow = await ensureEvoShadow(st.round, st.matchId);
              if (!shadow && !item.force) return;
              progress = aiBundle.createCustomPartnerTrainingProgress(current, {
                hands: item.hands,
                mutations: EVOLUTION_CONFIG.customPartnerMutationsPerGeneration,
                shadow: shadow ?? null,
              });
              if (!await saveCustomPartnerTrainingProgress(progress)) {
                void recordDiagnostic({ kind: "state", message: `تعذر حفظ checkpoint تدريب الشريك ${item.id}` });
                if (quickTrainingPartnerRef.current === item.id) {
                  quickTrainingPartnerRef.current = null;
                  setQuickTrainingState(null);
                }
                evoQueueRoundRef.current = null;
                deferDrain = true;
                return;
              }
            }
            const totalSteps = progress.candidates.length * (progress.shadow ? 2 : 1) * progress.handsPerScenario;
            let batch: Awaited<ReturnType<typeof aiBundle.runCustomPartnerTrainingBatch>>;
            try {
              batch = await aiBundle.runCustomPartnerTrainingBatch(current, stored, progress, {
                batchHands: EVOLUTION_CONFIG.customPartnerBatchHands,
                shouldPause: () => !isAppForeground() || !isEvolutionIdlePhase(stateRef.current),
                runSimulation: runTrainingSimulation,
              });
            } catch (error) {
              const checkpointSaved = await saveCustomPartnerTrainingProgress(progress);
              void recordDiagnostic({
                kind: "state",
                message: `توقف عامل تدريب الشريك ${item.id}${checkpointSaved ? " مع حفظ التقدم" : " وتعذر حفظ التقدم"}: ${error instanceof Error ? error.message : String(error)}`,
              });
              if (quickTrainingPartnerRef.current === item.id) {
                quickTrainingPartnerRef.current = null;
                setQuickTrainingState(null);
              }
              evoQueueRef.current.unshift(item);
              deferDrain = true;
              return;
            }
            const checkpointSaved = await saveCustomPartnerTrainingProgress(batch.progress);
            if (!checkpointSaved) {
              void recordDiagnostic({ kind: "state", message: `تعذر حفظ تقدم تدريب الشريك ${item.id}` });
              if (quickTrainingPartnerRef.current === item.id) {
                quickTrainingPartnerRef.current = null;
                setQuickTrainingState(null);
              }
              evoQueueRoundRef.current = null;
              deferDrain = true;
              return;
            }
            if (quickTrainingPartnerRef.current === item.id) {
              const completedSteps = Math.min(batch.progress.step, totalSteps);
              setQuickTrainingState({
                partnerId: item.id,
                completedSteps,
                totalSteps,
                percent: totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0,
              });
            }
            if (!batch.completed || !batch.outcome) {
              if (!isAppForeground() || !isEvolutionIdlePhase(stateRef.current)) {
                if (quickTrainingPartnerRef.current === item.id) {
                  quickTrainingPartnerRef.current = null;
                  setQuickTrainingState(null);
                }
              }
              evoQueueRef.current.unshift(item);
              return;
            }
            const savedPartner = await saveCustomPartnersChecked(partners.map((entry) => entry.id === item.id ? batch.outcome!.partner : entry));
            if (!savedPartner) {
              if (quickTrainingPartnerRef.current === item.id) {
                quickTrainingPartnerRef.current = null;
                setQuickTrainingState(null);
              }
              evoQueueRoundRef.current = null;
              deferDrain = true;
              return;
            }
            await clearCustomPartnerTrainingProgress();
            registerCustomPersona(batch.outcome.partner);
            if (quickTrainingPartnerRef.current === item.id) {
              quickTrainingPartnerRef.current = null;
              setQuickTrainingState(null);
            }
            setEvolutionRevision((rev) => rev + 1);
            void (async () => {
              const user = await getUserInfo().catch(() => null);
              if (!user) return;
              const sessionToken = await getSessionToken().catch(() => null);
              if (!sessionToken && Platform.OS !== "web") return;
              await pushPartnerToCloud(
                { sessionToken, allowCookieAuth: Platform.OS === "web", transport: getSyncTransport() },
                batch.outcome!.partner,
              ).catch(() => undefined);
            })();
            const ms = Date.now() - started;
            if (evoTimingsRef.current?.round === st.round) {
              evoTimingsRef.current.timings.push({ name: `تدريب:${item.id}`, ms });
            }
            void recordDiagnostic({ kind: "state", message: `تدريب الشريك المخصص ${item.id}: جيل ${batch.outcome.partner.generation}${batch.outcome.adopted ? " (تحسن)" : " (ثبات)"}، ${ms}ms` });
          } else if (quickTrainingPartnerRef.current === item.id) {
            quickTrainingPartnerRef.current = null;
            setQuickTrainingState(null);
          }
        } else {
          const shadow = await ensureEvoShadow(st.round, st.matchId);
          const aiBundle = await loadMatchAiBundle();
          let outcome: Awaited<ReturnType<typeof aiBundle.evolveOnePersona>>;
          try {
            outcome = await aiBundle.evolveOnePersona(item.id, stored[item.id] ?? null, stored, {
              hands: item.hands,
              shadow,
              runSimulation: runTrainingSimulation,
              shouldPause: () => !isAppForeground() || !isEvolutionIdlePhase(stateRef.current),
            });
          } catch (error) {
            const reason = error instanceof TrainingSimulationCancelledError
              ? "إلغاء مؤقت أثناء الانتقال للعب"
              : (error instanceof Error ? error.message : String(error));
            void recordDiagnostic({ kind: "state", message: `توقف تطور ${item.id}: ${reason}` });
            evoQueueRef.current.unshift(item);
            deferDrain = true;
            return;
          }
          stored[item.id] = outcome.record;
          await saveEvolvedPersonas(stored);
          applyStoredGenomesToRegistry(stored);
          setEvolutionRevision((rev) => rev + 1);
          void (async () => {
            const user = await getUserInfo().catch(() => null);
            if (!user) return;
            const sessionToken = await getSessionToken().catch(() => null);
            if (!sessionToken && Platform.OS !== "web") return;
            await pushEvolvedPersonasToCloud(
              { sessionToken, allowCookieAuth: Platform.OS === "web", transport: getSyncTransport() },
              stored,
            ).catch(() => undefined);
          })();
          const ms = Date.now() - started;
          if (evoTimingsRef.current?.round === st.round) {
            evoTimingsRef.current.timings.push({ name: `تطور:${item.id}`, ms });
          }
          void recordDiagnostic({ kind: "state", message: `تطور ${item.id}: ${ms}ms (الجولة ${st.round})` });
        }
      } finally {
        pumpingRef.current = false;
        const current = stateRef.current;
        if (!deferDrain && evoQueueRef.current.length > 0 && isEvolutionIdlePhase(current) && isAppForeground()) {
          InteractionManager.runAfterInteractions(drainEvolutionQueue);
        }
      }
    })();
  }, [ensureEvoShadow, finishEvolutionTimings, getSyncTransport, effectiveActivePartnerId]);
  drainEvolutionQueueRef.current = drainEvolutionQueue;

  const startQuickTrainPartner = useCallback(async (partnerId: string): Promise<QuickTrainResult> => {
    if (!remoteConfigRef.current.config.features.customPartnerTrainingEnabled) {
      return { started: false, reason: "disabled" };
    }
    const st = stateRef.current;
    if (!isEvolutionIdlePhase(st)) return { started: false, reason: "in_match" };
    if (pumpingRef.current) return { started: false, reason: "busy" };
    const partners = await loadCustomPartners().catch(() => []);
    const partner = partners.find((entry) => entry.id === partnerId);
    if (!partner) return { started: false, reason: "not_found" };
    await flushPlayStyleMemory();
    const shadow = await ensureEvoShadow(st.round, st.matchId);
    const { createCustomPartnerTrainingProgress } = await loadMatchAiBundle();
    const progress = createCustomPartnerTrainingProgress(partner, {
      hands: EVOLUTION_CONFIG.customPartnerHands,
      mutations: EVOLUTION_CONFIG.customPartnerMutationsPerGeneration,
      shadow: shadow ?? null,
    });
    const saved = await saveCustomPartnerTrainingProgress(progress);
    if (!saved) return { started: false, reason: "busy" };
    const totalSteps = progress.candidates.length * (progress.shadow ? 2 : 1) * progress.handsPerScenario;
    const queueKey = `${st.matchId}:${st.round}:${st.phase}`;
    quickTrainingPartnerRef.current = partnerId;
    setQuickTrainingState({ partnerId, completedSteps: 0, totalSteps, percent: 0 });
    evoQueueRoundRef.current = queueKey;
    evoQueueRef.current = [
      { kind: "customPartner", id: partnerId, hands: EVOLUTION_CONFIG.customPartnerHands, force: true },
      ...evoQueueRef.current.filter((entry) => !(entry.kind === "customPartner" && entry.id === partnerId)),
    ];
    drainEvolutionQueueRef.current();
    return { started: true, usedShadow: shadow !== null };
  }, [ensureEvoShadow]);

  useEffect(() => {
    if (!hydrated || !isEvolutionIdlePhase(state)) return;
    let cancelled = false;
    void (async () => {
      await flushPlayStyleMemory();
      const progress = await loadCustomPartnerTrainingProgress();
      const completedRoundUsedPartner = customPartnerUsedByState(state, effectiveActivePartnerId);
      if (!cancelled && (progress || completedRoundUsedPartner)) {
        drainEvolutionQueueRef.current();
      }
    })();
    return () => { cancelled = true; };
  }, [hydrated, effectiveActivePartnerId, state]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") cancelTrainingSimulation();
      if (nextState === "active" && isEvolutionIdlePhase(stateRef.current)) {
        drainEvolutionQueueRef.current();
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!isEvolutionIdlePhase(state)) cancelTrainingSimulation();
  }, [state.phase]);

  useEffect(() => () => {
    clearContractTimer();
  }, [clearContractTimer]);

  useEffect(() => {
    if (!hydrated) return;
    const prev = prevAudioStateRef.current;
    const prevPendingTrumpSuit = prevPendingTrumpRef.current;
    const nextPendingTrumpSuit = effectiveAudioState.matchMode === "onlineRoom"
      ? null
      : pendingTrump
        ? (pendingTrump.suit ?? "sun")
        : null;

    // عند بدء جولة جديدة في غرفة مباشرة (onlineRoom) نشغّل صوت التوزيع والخلط.
    if (
      effectiveAudioState.matchMode === "onlineRoom"
      && effectiveAudioState.phase === "bidding"
      && (!prev || prev.phase === "home" || prev.matchId !== effectiveAudioState.matchId || prev.round !== effectiveAudioState.round)
    ) {
      sounds.playShuffle();
    }

    const { cues, nextRevealedRoundKey } = resolveStateTransitionSounds(prev, effectiveAudioState, {
      hydrated,
      prevPendingTrumpSuit,
      nextPendingTrumpSuit,
      lastRevealedRoundKey: lastRevealedRoundKeyRef.current,
    });

    prevAudioStateRef.current = effectiveAudioState;
    prevPendingTrumpRef.current = nextPendingTrumpSuit;
    lastRevealedRoundKeyRef.current = nextRevealedRoundKey;

    if (cues.length === 0) return;

    let hasTrumpCut = false;
    let hasNewTrickResult = false;
    for (const cue of cues) {
      switch (cue.type) {
        case "bidRaise":
          sounds.playBidRaise(cue.bid);
          break;
        case "bidPass":
          sounds.playBidPass();
          break;
        case "trumpReveal":
          musicRef.current.duckForSfx(950);
          sounds.playTrumpReveal();
          break;
        case "cardPlay":
          sounds.playCard();
          break;
        case "cardSlam":
          sounds.playCardSlam();
          break;
        case "trumpCut":
          hasTrumpCut = true;
          sounds.playTrumpCut();
          break;
        case "trickWin":
          hasNewTrickResult = true;
          sounds.playTrick();
          break;
        case "trickLoss":
          hasNewTrickResult = true;
          sounds.playTrickLoss();
          break;
        case "matchVictory":
          musicRef.current.duckForSfx(1450);
          sounds.playMatchVictory();
          break;
        case "matchDefeat":
          musicRef.current.duckForSfx(1450);
          sounds.playMatchDefeat();
          break;
      }
    }

    if (hasNewTrickResult && effectiveAudioState.phase === "trickResult" && effectiveAudioState.lastTrick) {
      const bidderTeam = effectiveAudioState.bidding.highestBidder === null ? null : (effectiveAudioState.bidding.highestBidder % 2 === 0 ? 0 : 1);
      if (isContractDecisiveTrick({ bidderTeam, bid: effectiveAudioState.bidding.highestBid, tricksWon: effectiveAudioState.tricksWon, trick: effectiveAudioState.lastTrick })) {
        const milestone = getContractMilestone({ bidderTeam, bid: effectiveAudioState.bidding.highestBid, tricksWon: effectiveAudioState.tricksWon });
        if (milestone) {
          if (settings.contractHapticsEnabled) void haptic.contract(settings.contractHapticsStrength);
          const playMilestoneSound = () => {
            musicRef.current.duckForSfx(1450);
            if (milestone.isGood) soundsRef.current.playContractSuccess();
            else soundsRef.current.playContractFailure();
          };
          if (hasTrumpCut) {
            clearContractTimer();
            contractTimerRef.current = setTimeout(() => {
              contractTimerRef.current = null;
              playMilestoneSound();
            }, 180);
          } else {
            playMilestoneSound();
          }
        }
      }
    }
  }, [clearContractTimer, effectiveAudioState, hydrated, pendingTrump, settings.contractHapticsEnabled, settings.contractHapticsStrength, sounds]);

  const humanSoloTurn = state.matchMode === "solo" && (
    (state.phase === "bidding" && state.bidding.currentPlayer === 0)
    || (state.phase === "trump" && state.bidding.highestBidder === 0)
    || (state.phase === "playing" && (state.trick.plays.length === 0
      ? state.trick.leaderId === 0
      : state.trick.plays.at(-1)?.playerId === 3))
  );
  const timerTurnKey = `${state.round}-${state.phase}-${state.bidding.currentPlayer}-${state.bidding.highestBidder ?? "none"}-${state.trick.leaderId}-${state.trick.plays.map((play) => play.card.id).join("-")}`;

  useEffect(() => {
    const durationSeconds = settings.turnTimerSeconds;
    if (!humanSoloTurn || durationSeconds === 0) {
      const nextTimer = { durationSeconds, remainingSeconds: 0, isActive: false, isExpired: false };
      setTurnTimer((current) => sameTurnTimer(current, nextTimer) ? current : nextTimer);
      return;
    }

    const startedAt = Date.now();
    let alertPlayed = false;
    const updateRemainingTime = () => {
      const elapsedSeconds = Math.floor((Date.now() - startedAt) / 1000);
      const remainingSeconds = Math.max(0, durationSeconds - elapsedSeconds);
      if (!alertPlayed && remainingSeconds <= 5) {
        alertPlayed = true;
        sounds.playTimerAlert();
      }
      const nextTimer = {
        durationSeconds,
        remainingSeconds,
        isActive: remainingSeconds > 0,
        isExpired: remainingSeconds === 0,
      };
      setTurnTimer((current) => sameTurnTimer(current, nextTimer) ? current : nextTimer);
    };

    updateRemainingTime();
    const interval = setInterval(updateRemainingTime, 1000);
    return () => clearInterval(interval);
  }, [humanSoloTurn, settings.turnTimerSeconds, sounds.playTimerAlert, timerTurnKey]);

  const feedback = useCallback(
    (kind: "light" | "success" | "error" = "light") => {
      if (settings.hapticsEnabled) haptic[kind]();
    },
    [settings.hapticsEnabled],
  );

  const resetLocalData = useCallback(async () => {
    persistencePausedRef.current = true;
    try {
      await clearAllGameData();
    } catch (error) {
      persistencePausedRef.current = false;
      throw error;
    }
    await resetProgression();
    await resetPuzzles();
    await resetCampaign();
    setActiveCampaignStageId(null);
    setLastCampaignOutcome(null);
    clearPersonaGenomeOverrides();
    clearCustomPersonas();
    clearPendingPlayStyleDecisions();
    clearAdaptiveReports();
    learningSummaryRef.current = createPlayerLearningSummary("human-seat-0");
    partnershipLedgerRef.current = {};
    quickTrainingPartnerRef.current = null;
    setQuickTrainingState(null);
    clearContractTimer();
    prevAudioStateRef.current = null;
    prevPendingTrumpRef.current = null;
    lastRevealedRoundKeyRef.current = null;
    recordedRoundKey.current = null;
    readyToRecordStats.current = false;
    pumpingRef.current = false;
    evoQueueRef.current = [];
    evoQueueRoundRef.current = null;
    evoShadowRef.current = null;
    evoTimingsRef.current = null;
    dispatch({ type: "EXIT" });
    shouldPersistSettingsRef.current = false;
    setSettings({ ...DEFAULT_SETTINGS });
    setTimeout(() => {
      persistencePausedRef.current = false;
    }, 0);
  }, [clearContractTimer, resetCampaign, resetProgression, resetPuzzles]);

  useEffect(() => {
    const hasAiOpponent = state.matchMode === "solo" && state.players.some((player) => !player.isHuman);
    if (!hasAiOpponent) return;
    const isAiBidTurn = state.phase === "bidding" && state.bidding.currentPlayer !== 0;
    const isAiTrumpTurn = state.phase === "trump" && state.bidding.highestBidder !== 0;
    const isAiPlayTurn = state.phase === "playing" && state.trick.plays.length > 0
      ? ((state.trick.plays.at(-1)!.playerId + 1) % 4 !== 0)
      : state.phase === "playing" && state.trick.leaderId !== 0;

    if (!isAiBidTurn && !isAiTrumpTurn && !isAiPlayTurn) {
      if (state.phase !== "home") {
        void loadMatchAiBundle().catch(() => undefined);
      }
      return;
    }
    let cancelled = false;
    const bundlePromise = loadMatchAiBundle();
    // اختيار البوت للحكم يُحسب ويُعلن أولًا، ثم يُرسل بعد مهلة قصيرة
    // ليراه اللاعب مظللًا على الشاشة — نفس القرار، بلا أي تغيير شبكي.
    if (isAiTrumpTurn) {
      const playerId = state.bidding.highestBidder as 1 | 2 | 3;
      let revealTimer: ReturnType<typeof setTimeout> | null = null;
      void bundlePromise.then(({ chooseAiTrumpOrSun }) => {
        if (cancelled) return;
        const suit = chooseAiTrumpOrSun(state.players[playerId].hand, effectiveAiLevel, effectiveAiStyle, state.players[playerId].personaId, {
          allowSun: resolveMajlisRules(state).allowSun,
          learningSummary: learningSummaryRef.current,
        });
        setPendingTrump({ suit, playerId });
        const speedFactor = settings.animationSpeed === "هادئة" ? 1.24 : settings.animationSpeed === "سريعة" ? 0.74 : 1;
        revealTimer = setTimeout(() => {
          setPendingTrump(null);
          dispatch({ type: "TRUMP", playerId, suit });
        }, TRUMP_REVEAL_DELAY_MS * speedFactor);
      });
      return () => {
        cancelled = true;
        if (revealTimer !== null) clearTimeout(revealTimer);
        setPendingTrump(null);
      };
    }
    const timeout = setTimeout(() => {
      void bundlePromise.then(({ chooseAiBid, chooseAiCard }) => {
        if (cancelled) return;
        if (isAiBidTurn) {
          const playerId = state.bidding.currentPlayer as 1 | 2 | 3;
          const bid = chooseAiBid(state.players[playerId].hand, state.bidding.highestBid, effectiveAiLevel, effectiveAiStyle, state.players[playerId].personaId, {
            seat: playerId,
            highestBidder: state.bidding.highestBidder,
            scores: state.scores,
            targetScore: state.targetScore,
            learningSummary: learningSummaryRef.current,
          });
          dispatch({ type: "BID", playerId, bid });
        }
        if (isAiPlayTurn) {
          const lastPlayer = state.trick.plays.length > 0 ? state.trick.plays.at(-1)!.playerId : state.trick.leaderId;
          const playerId = ((lastPlayer + (state.trick.plays.length > 0 ? 1 : 0)) % 4) as 1 | 2 | 3;
          const card = chooseAiCard(state, playerId, effectiveAiLevel, effectiveAiStyle, state.players[playerId].personaId, {
            learningSummary: learningSummaryRef.current,
          });
          dispatch({ type: "PLAY", playerId, cardId: card.id });
        }
      });
    }, aiTurnDelayMs(isAiPlayTurn ? "play" : "bid", effectiveAiLevel, settings.animationSpeed));
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [effectiveAiLevel, effectiveAiStyle, settings.animationSpeed, sounds, state]);

  const value = useMemo<GameContextValue>(
    () => ({
      state,
      settings,
      hydrated,
      activeCampaignStageId,
      lastCampaignOutcome,
      quickTrainingState,
      evolutionRevision,
      startQuickTrainPartner,
      pendingTrump,
       startMatch: () => {
         if (!hydrated) return;
         networkPersistenceRef.current = true;
         setActiveCampaignStageId(null);
         setLastCampaignOutcome(null);
         feedback();
        sounds.playShuffle();
        // البوتات عشوائية دائمًا — لا يُقرأ اختيار الإعدادات إطلاقًا
        // (حتى كاحتياطي: العشوائي هو الاحتياطي).
        // الشريك النشط (إن وُجد) يبقى في المقعد 2 عبر compose داخل selectSoloPersonas.
        const personas = selectSoloPersonas(
          "random",
          randomizeOpponentPersonas((pool) => getWeightedPartnerCandidate(partnershipLedgerRef.current, pool)),
          effectiveActivePartnerId,
        );
         dispatch({ type: "START_MATCH", personas, targetScore: settings.targetScore, majlisRules: settings.majlisRules });
         void trackTelemetryMilestone("first_round_started");
      },
      startCampaignMatch: (stageId) => {
        if (!hydrated) return;
        const stage = getEffectiveCampaignStage(stageId, remoteConfig.config.content.campaign);
        networkPersistenceRef.current = true;
        setActiveCampaignStageId(stage.id);
        setLastCampaignOutcome(null);
        feedback();
        sounds.playShuffle();
        dispatch({ type: "START_MATCH", personas: stage.personas, targetScore: stage.targetScore, majlisRules: CLASSIC_MAJLIS_RULES });
        void trackTelemetryMilestone("first_round_started");
      },
      submitHumanBid: (bid) => {
        feedback();
        appendPlayStyleDecision({ kind: "bid", bid, timestamp: Date.now() });
        dispatch({ type: "BID", playerId: 0, bid });
      },
      selectHumanTrump: (suit) => {
        feedback();
        if (suit !== null) {
          appendPlayStyleDecision({ kind: "trump", suit, timestamp: Date.now() });
        }
        dispatch({ type: "TRUMP", playerId: 0, suit });
      },
      playHumanCard: (card) => {
        feedback();
        // تسجيل ذاكرة أسلوب اللعب الورقي للإنسان (تجميع فقط — الكتابة دفعة نهاية الجولة)
        appendPlayStyleDecision(analyzeHumanDecision(card, state, state.players[0].hand));
        dispatch({ type: "PLAY", playerId: 0, cardId: card.id });
      },
      claimHumanRemaining: () => {
        feedback("success");
        dispatch({ type: "CLAIM_REMAINING", playerId: 0 });
      },
      nextTrick: () => {
        feedback("success");
        dispatch({ type: "NEXT_TRICK" });
      },
      nextRound: () => {
        feedback("success");
        sounds.playShuffle();
        void flushPlayStyleMemory();
        const personas = activeCampaignStage
          ? activeCampaignStage.personas
          : currentSoloPersonas(state.players, randomizeOpponentPersonas());
        dispatch({ type: "NEXT_ROUND", personas });
      },
      exitMatch: () => {
        clearContractTimer();
        networkPersistenceRef.current = true;
        setActiveCampaignStageId(null);
        setLastCampaignOutcome(null);
        dispatch({ type: "EXIT" });
      },
       updateSettings: (patch) => {
         feedback();
         shouldPersistSettingsRef.current = true;
         setSettings(patch);
       },
       resetLocalData,
       startNetworkMatch: (playerConfig) => {
         networkPersistenceRef.current = true;
         setActiveCampaignStageId(null);
         setLastCampaignOutcome(null);
         feedback("success");

        sounds.playShuffle();
         dispatch({ type: "START_NETWORK_MATCH", playerConfig, targetScore: settings.targetScore, majlisRules: settings.majlisRules });
      },
      submitNetworkBid: (playerId, bid) => {
        feedback();
        dispatch({ type: "BID", playerId, bid });
      },
      selectNetworkTrump: (playerId, suit) => {
        feedback();
        dispatch({ type: "TRUMP", playerId, suit });
      },
      playNetworkCard: (playerId, cardId) => {
        feedback();
        dispatch({ type: "PLAY", playerId, cardId });
      },
      nextNetworkTrick: () => {
        feedback("success");
        dispatch({ type: "NEXT_TRICK" });
      },
      nextNetworkRound: () => {
        feedback("success");
        sounds.playShuffle();
        dispatch({ type: "NEXT_NETWORK_ROUND" });
      },
       applyNetworkState: (nextState, persist = true) => {
         networkPersistenceRef.current = persist;
         dispatch({ type: "NETWORK_STATE", state: nextState });
       },
       setExternalAudioState,
       playBubblePop: sounds.playBubblePop,
       playLevelUp: () => {
         musicRef.current.duckForSfx(1450);
         sounds.playLevelUp();
       },

    }),
    [activeCampaignStage, activeCampaignStageId, clearContractTimer, effectiveActivePartnerId, evolutionRevision, feedback, hydrated, lastCampaignOutcome, pendingTrump, quickTrainingState, remoteConfig.config.content.campaign, resetLocalData, setExternalAudioState, settings, sounds, startQuickTrainPartner, state],
  );

  return <GameContext.Provider value={value}><TurnTimerContext.Provider value={turnTimer}>{children}</TurnTimerContext.Provider></GameContext.Provider>;
}

export function useGame() {
  const context = useContext(GameContext);
  if (!context) throw new Error("يجب استخدام useGame داخل GameProvider");
  return context;
}

export function useOptionalGame() {
  return useContext(GameContext);
}

export function useTurnTimer() {
  return useContext(TurnTimerContext);
}
