import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { InteractionManager } from "react-native";
import { chooseAiBid, chooseAiCard, chooseAiTrump } from "./ai";
import { TRUMP_REVEAL_DELAY_MS, type PendingTrumpChoice } from "./trump-reveal";
import { advanceTrick, createHomeState, createNetworkRound, createRound, DEFAULT_SETTINGS, playCard, selectTrump, submitBid } from "./engine";
import { haptic } from "@/lib/haptics";
import type { AiPersonaId, Card, GameSettings, MatchState, NetworkPlayerConfig, OpponentPersonaAssignments, RoundRecord, Seat, Suit, TurnTimerSeconds } from "./types";
import { appendRoundRecord, loadCustomPartners, loadEvolvedPersonas, loadPlayerProfile, loadStoredMatch, loadStoredSettings, loadStoredStats, saveEvolvedPersonas, saveStoredMatch, saveStoredSettings } from "./storage";
import { applyStoredGenomesToRegistry, runEvolutionGeneration } from "./persona-evolution";
import { computeHumanFingerprint, shadowGenomeFromFingerprint } from "./human-fingerprint";
import { formatRoundTimings } from "./perf-format";
import { recordPartnershipRound } from "./partnership-ledger";
import { analyzeHumanDecision, appendPlayStyleDecision } from "./play-style-memory";
import { composeMatchPersonas, loadCustomPersonasIntoRegistry, randomizeOpponentPersonas, toStrictPersonaId, type PersonaGenome } from "./personas";
import { recordDiagnostic } from "./diagnostics";
import { useGameSounds } from "./use-game-sounds";

type Action =
  | { type: "START_MATCH"; personas: OpponentPersonaAssignments }
  | { type: "BID"; playerId: Seat; bid: number | null }
  | { type: "TRUMP"; playerId: Seat; suit: Suit }
  | { type: "PLAY"; playerId: Seat; cardId: string }
  | { type: "NEXT_TRICK" }
  | { type: "NEXT_ROUND"; personas: OpponentPersonaAssignments }
  | { type: "START_NETWORK_MATCH"; playerConfig: Record<Seat, NetworkPlayerConfig> }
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
      return createRound(createHomeState(), true, action.personas);
    case "BID":
      return submitBid(state, action.playerId, action.bid);
    case "TRUMP":
      return selectTrump(state, action.playerId, action.suit);
    case "PLAY":
      return playCard(state, action.playerId, action.cardId);
    case "NEXT_TRICK":
      return advanceTrick(state);
    case "NEXT_ROUND":
      return createRound(state, false, action.personas);
    case "START_NETWORK_MATCH":
      return createNetworkRound(createHomeState(), action.playerConfig, true);
    case "NEXT_NETWORK_ROUND": {
      const playerConfig = state.players.reduce<Record<Seat, NetworkPlayerConfig>>((config, player) => {
        config[player.id] = { name: player.name, isHuman: player.isHuman, personaId: toStrictPersonaId(player.personaId) };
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

interface GameContextValue {
  state: MatchState;
  settings: GameSettings;
  startMatch: () => void;
  submitHumanBid: (bid: number | null) => void;
  selectHumanTrump: (suit: Suit) => void;
  /** اختيار البوت المعلن قبل إرساله (لإبرازه على الشاشة)، أو null. */
  pendingTrump: PendingTrumpChoice | null;
  playHumanCard: (card: Card) => void;
  nextTrick: () => void;
  nextRound: () => void;
  exitMatch: () => void;
  updateSettings: (patch: Partial<GameSettings>) => void;
  startNetworkMatch: (playerConfig: Record<Seat, NetworkPlayerConfig>) => void;
  submitNetworkBid: (playerId: Seat, bid: number | null) => void;
  selectNetworkTrump: (playerId: Seat, suit: Suit) => void;
  playNetworkCard: (playerId: Seat, cardId: string) => void;
  nextNetworkTrick: () => void;
  nextNetworkRound: () => void;
  applyNetworkState: (state: MatchState) => void;
}

const GameContext = createContext<GameContextValue | null>(null);
const TurnTimerContext = createContext<TurnTimerState>({ durationSeconds: 0, remainingSeconds: 0, isActive: false, isExpired: false });

function sameTurnTimer(left: TurnTimerState, right: TurnTimerState) {
  return left.durationSeconds === right.durationSeconds
    && left.remainingSeconds === right.remainingSeconds
    && left.isActive === right.isActive
    && left.isExpired === right.isExpired;
}

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, createHomeState);
  const [settings, setSettings] = useReducer(
    (current: GameSettings, patch: Partial<GameSettings>) => ({ ...current, ...patch }),
    DEFAULT_SETTINGS,
  );
  const [hydrated, setHydrated] = useState(false);
  const [pendingTrump, setPendingTrump] = useState<PendingTrumpChoice | null>(null);
  const [turnTimer, setTurnTimer] = useState<TurnTimerState>({ durationSeconds: 0, remainingSeconds: 0, isActive: false, isExpired: false });
  const sounds = useGameSounds(settings.soundEnabled, settings.soundProfile);
  const previousTrick = useRef<string | null>(null);
  const recordedRoundKey = useRef<string | null>(null);
  const readyToRecordStats = useRef(false);

  useEffect(() => {
    let mounted = true;
    Promise.all([loadStoredMatch(), loadStoredSettings()]).then(([storedMatch, storedSettings]) => {
      if (!mounted) return;
      if (storedMatch) dispatch({ type: "HYDRATE", state: storedMatch });
      if (storedSettings) setSettings(storedSettings);
      setHydrated(true);
    });
    // الجينومات المتطورة والشركاء المخصصون للذاكرة لتعمل بهم المباريات فورًا.
    void loadEvolvedPersonas().then((stored) => applyStoredGenomesToRegistry(stored));
    void loadCustomPartners().then((partners) => loadCustomPersonasIntoRegistry(partners));
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    // حفظ مرتد (debounce): الحالة الكاملة تُسلسل وتُكتب مع كل حركة،
    // فالكتابة الفورية المتتالية تحجب الخيط الرئيسي (خصوصًا localStorage
    // على الويب). التأخير 2s يجمع الحركات المتتابعة في كتابة واحدة مع
    // بقاء الاستئناف سليمًا — والخروج يمسح المفتاح (phase home).
    if (!hydrated) return;
    const timer = setTimeout(() => {
      void saveStoredMatch(state);
    }, 2000);
    return () => clearTimeout(timer);
  }, [hydrated, state]);

  useEffect(() => {
    if (hydrated) saveStoredSettings(settings);
  }, [hydrated, settings]);

  useEffect(() => {
    if (!hydrated) return;
    if (!readyToRecordStats.current) {
      readyToRecordStats.current = true;
      if (state.phase === "roundResult") {
        recordedRoundKey.current = `${state.round}-${state.scores[0]}-${state.scores[1]}`;
      }
      return;
    }
    if (state.phase !== "roundResult" || state.matchMode !== "solo" || !state.roundSummary || state.bidding.highestBidder === null || !state.bidding.trumpSuit) {
      if (state.phase !== "roundResult") recordedRoundKey.current = null;
      return;
    }

    const recordKey = `${state.round}-${state.scores[0]}-${state.scores[1]}`;
    if (recordedRoundKey.current === recordKey) return;
    const bidder = state.players.find((player) => player.id === state.bidding.highestBidder);
    const record: RoundRecord = {
      roundNumber: state.round,
      bid: state.roundSummary.bid,
      bidderName: bidder?.name ?? `اللاعب ${(state.bidding.highestBidder ?? 0) + 1}`,
      bidderTeam: state.roundSummary.bidderTeam,
      trump: state.bidding.trumpSuit,
      madeContract: state.roundSummary.madeContract,
      tricksTeam0: state.roundSummary.roundTricks[0],
      tricksTeam1: state.roundSummary.roundTricks[1],
      scoreChange0: state.roundSummary.scoreChange[0],
      scoreChange1: state.roundSummary.scoreChange[1],
      timestamp: Date.now(),
    };
    recordedRoundKey.current = recordKey;
    void appendRoundRecord(record);

    // تسجيل كيمياء الشراكة مع الشريك الحالي (مقعد 2)
    const partnerId = state.players[2]?.personaId;
    if (partnerId) {
      const isWin = (record.bidderTeam === 0 && record.madeContract) || (record.bidderTeam === 1 && !record.madeContract);
      void recordPartnershipRound(partnerId, isWin);
    }
    // جيل تطوري واحد بصمت بعد كل جولة حقيقية (مُعايَر ببصمة أسلوبك أدناه).
    const tablePersonaIds = ([1, 2, 3] as const)
      .map((seat) => state.players.find((player) => player.id === seat)?.personaId)
      .filter((personaId): personaId is AiPersonaId => typeof personaId === "string");
    // التطور يعمل فور نهاية الجولة ولا يُلغى أبدًا. لا حاجة لأي تأجيل:
    // البوابة الزمنية (45 دقيقة) تتخطى الغالبية العظمى في ميلي ثوانٍ،
    // والأيدي منصّفة، والتقطيع كل 5 أيدٍ يمنع الحجب الطويل في الجيل النادر.
    // البصمة من سجلاتك الحقيقية → الظل → الخصوم ضده والشريك معه.
    InteractionManager.runAfterInteractions(() => {
      void (async () => {
        try {
          const round = state.round;
          const timings: { name: string; ms: number }[] = [];
          const timed = async <T,>(name: string, task: () => Promise<T>): Promise<T> => {
            const started = Date.now();
            try {
              return await task();
            } finally {
              timings.push({ name, ms: Date.now() - started });
            }
          };
          await timed("حفظ السجل", () => appendRoundRecord(record));
          const [stats, profile] = await Promise.all([
            loadStoredStats().catch(() => []),
            loadPlayerProfile().catch(() => null),
          ]);
          let shadow: PersonaGenome | null = null;
          await timed("البصمة والظل", async () => {
            shadow = shadowGenomeFromFingerprint(computeHumanFingerprint(stats, profile?.name ?? null));
          });
          await timed("التطور الكلي", () =>
            runEvolutionGeneration({
              tablePersonaIds,
              load: loadEvolvedPersonas,
              save: saveEvolvedPersonas,
              shadow,
              onPersonaDone: (personaId, ms) => {
                timings.push({ name: `تطور:${personaId}`, ms });
              },
            }),
          );
          // سطر واحد في سجل التشخيص القائم (يُرى في الإعدادات مع النسخ/المشاركة)
          void recordDiagnostic({ kind: "state", message: formatRoundTimings(round, timings) });
        } catch {
          // فشل التطور الصامت لا يوقف مسار اللعب إطلاقًا.
        }
      })();
    });
  }, [hydrated, state]);

  useEffect(() => {
    const signature = state.lastTrick
      ? `${state.lastTrick.winnerId}-${state.lastTrick.plays.map((play) => play.card.id).join("-")}`
      : null;
    if (signature && signature !== previousTrick.current) sounds.playTrick();
    previousTrick.current = signature;
  }, [sounds, state.lastTrick]);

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

  useEffect(() => {
    const hasAiOpponent = state.matchMode === "solo" && state.players.some((player) => !player.isHuman);
    if (!hasAiOpponent) return;
    const isAiBidTurn = state.phase === "bidding" && state.bidding.currentPlayer !== 0;
    const isAiTrumpTurn = state.phase === "trump" && state.bidding.highestBidder !== 0;
    const isAiPlayTurn = state.phase === "playing" && state.trick.plays.length > 0
      ? ((state.trick.plays.at(-1)!.playerId + 1) % 4 !== 0)
      : state.phase === "playing" && state.trick.leaderId !== 0;

    if (!isAiBidTurn && !isAiTrumpTurn && !isAiPlayTurn) return;
    // اختيار البوت للحكم يُحسب ويُعلن أولًا، ثم يُرسل بعد مهلة قصيرة
    // ليراه اللاعب مظللًا على الشاشة — نفس القرار، بلا أي تغيير شبكي.
    if (isAiTrumpTurn) {
      const playerId = state.bidding.highestBidder as 1 | 2 | 3;
      const suit = chooseAiTrump(state.players[playerId].hand, settings.aiLevel, settings.aiStyle, state.players[playerId].personaId);
      setPendingTrump({ suit, playerId });
      const speedFactor = settings.animationSpeed === "هادئة" ? 1.24 : settings.animationSpeed === "سريعة" ? 0.74 : 1;
      const revealTimer = setTimeout(() => {
        setPendingTrump(null);
        dispatch({ type: "TRUMP", playerId, suit });
      }, TRUMP_REVEAL_DELAY_MS * speedFactor);
      return () => {
        clearTimeout(revealTimer);
        setPendingTrump(null);
      };
    }
    const timeout = setTimeout(() => {
      if (isAiBidTurn) {
        const playerId = state.bidding.currentPlayer as 1 | 2 | 3;
        const bid = chooseAiBid(state.players[playerId].hand, state.bidding.highestBid, settings.aiLevel, settings.aiStyle, state.players[playerId].personaId);
        dispatch({ type: "BID", playerId, bid });
      }
      if (isAiPlayTurn) {
        const lastPlayer = state.trick.plays.length > 0 ? state.trick.plays.at(-1)!.playerId : state.trick.leaderId;
        const playerId = ((lastPlayer + (state.trick.plays.length > 0 ? 1 : 0)) % 4) as 1 | 2 | 3;
        const card = chooseAiCard(state, playerId, settings.aiLevel, settings.aiStyle, state.players[playerId].personaId);
        sounds.playCard();
        dispatch({ type: "PLAY", playerId, cardId: card.id });
      }
    }, (isAiPlayTurn ? (settings.aiLevel === "خبير" ? 760 : settings.aiLevel === "مبتدئ" ? 520 : 650) : (settings.aiLevel === "خبير" ? 920 : settings.aiLevel === "مبتدئ" ? 620 : 800)) * (settings.animationSpeed === "هادئة" ? 1.24 : settings.animationSpeed === "سريعة" ? 0.74 : 1));
    return () => clearTimeout(timeout);
  }, [settings.aiLevel, settings.aiStyle, settings.animationSpeed, sounds, state]);

  const value = useMemo<GameContextValue>(
    () => ({
      state,
      settings,
      pendingTrump,
      startMatch: () => {
        feedback();
        sounds.playShuffle();
        // إذا لم يختر اللاعب شريكاً أو خصوماً يدوياً → شخصيات عشوائية في كل مباراة
        const personas = settings.activePartnerId
          ? composeMatchPersonas(settings.opponentPersonas, settings.activePartnerId)
          : randomizeOpponentPersonas();
        dispatch({ type: "START_MATCH", personas });
      },
      submitHumanBid: (bid) => {
        feedback();
        dispatch({ type: "BID", playerId: 0, bid });
      },
      selectHumanTrump: (suit) => {
        feedback();
        dispatch({ type: "TRUMP", playerId: 0, suit });
      },
      playHumanCard: (card) => {
        feedback();
        sounds.playCard();
        // تسجيل ذاكرة أسلوب اللعب الورقي للإنسان
        const decision = analyzeHumanDecision(card, state, state.players[0].hand);
        void appendPlayStyleDecision(decision);
        dispatch({ type: "PLAY", playerId: 0, cardId: card.id });
      },
      nextTrick: () => {
        feedback("success");
        dispatch({ type: "NEXT_TRICK" });
      },
      nextRound: () => {
        feedback("success");
        sounds.playShuffle();
        // الجولة التالية تحافظ على نفس الشركاء والخصوم — لا إعادة عشوائية بين الجولات
        dispatch({ type: "NEXT_ROUND", personas: composeMatchPersonas(settings.opponentPersonas, settings.activePartnerId) });
      },
      exitMatch: () => dispatch({ type: "EXIT" }),
      updateSettings: (patch) => {
        feedback();
        setSettings(patch);
      },
      startNetworkMatch: (playerConfig) => {
        feedback("success");
        sounds.playShuffle();
        dispatch({ type: "START_NETWORK_MATCH", playerConfig });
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
        sounds.playCard();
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
      applyNetworkState: (nextState) => dispatch({ type: "NETWORK_STATE", state: nextState }),
    }),
    [feedback, settings, sounds, state, pendingTrump],
  );

  return <GameContext.Provider value={value}><TurnTimerContext.Provider value={turnTimer}>{children}</TurnTimerContext.Provider></GameContext.Provider>;
}

export function useGame() {
  const context = useContext(GameContext);
  if (!context) throw new Error("يجب استخدام useGame داخل GameProvider");
  return context;
}

export function useTurnTimer() {
  return useContext(TurnTimerContext);
}
