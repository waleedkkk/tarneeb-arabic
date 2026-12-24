import { chooseAiBid, chooseAiCard, chooseAiTrump } from "./ai";
import { createSeededRng, withAiMetricsSuppressed } from "./ai-runtime";
import { advanceTrick, createHomeState, createRound, playCard, selectTrump, submitBid, teamOf } from "./engine";
import { AI_PERSONAS, DEFAULT_OPPONENT_PERSONAS, clampGenome, genomeFromPersona, type AiPersona, type PersonaGenome } from "./personas";
import type { AiLevel, AiPersonaId, AiStyle, MatchState, PersonaRef, Seat } from "./types";

export interface TrainingSparringSetup {
  seat: Seat;
  genome: PersonaGenome;
  subjectSeat: Seat;
}

/** الحد الأدنى من وصف الشريك اللازم لبناء profile داخل المحاكاة؛ لا يعتمد على storage. */
export interface TrainingPersonaTemplate {
  id: string;
  name: string;
  templateId?: string;
}

export interface TrainingSimulationInput {
  subjectId: PersonaRef;
  candidateGenome: PersonaGenome;
  seatPersonas: Record<Seat, PersonaRef>;
  seed: number;
  sparring?: TrainingSparringSetup | null;
  customTemplate?: TrainingPersonaTemplate;
  level: AiLevel;
  style: AiStyle;
}

function asAnchorPersona(personaId: PersonaRef): AiPersona {
  return typeof personaId === "string" && personaId in AI_PERSONAS
    ? AI_PERSONAS[personaId as AiPersonaId]
    : AI_PERSONAS.walid;
}

function subjectPersona(input: TrainingSimulationInput): AiPersona {
  if (!input.customTemplate) {
    return {
      ...asAnchorPersona(input.subjectId),
      id: input.subjectId as AiPersonaId,
      ...clampGenome(input.candidateGenome),
    };
  }

  const templateId = input.customTemplate.templateId;
  const anchor = templateId && templateId in AI_PERSONAS
    ? AI_PERSONAS[templateId as AiPersonaId]
    : AI_PERSONAS.walid;
  return {
    ...anchor,
    id: input.customTemplate.id as AiPersonaId,
    name: input.customTemplate.name,
    ...clampGenome(input.candidateGenome),
  };
}

function seatPersonaProfiles(input: TrainingSimulationInput): Record<Seat, AiPersona> {
  const subjectSeat = input.sparring?.subjectSeat ?? 1;
  const subject = subjectPersona(input);
  const profiles = {} as Record<Seat, AiPersona>;

  for (const seat of [0, 1, 2, 3] as const) {
    const reference = input.seatPersonas[seat];
    const base = seat === subjectSeat ? subject : asAnchorPersona(reference);
    const genome = seat === subjectSeat
      ? input.candidateGenome
      : input.sparring?.seat === seat
        ? input.sparring.genome
        : genomeFromPersona(base);
    profiles[seat] = { ...base, id: (seat === subjectSeat ? input.subjectId : reference) as AiPersonaId, ...clampGenome(genome) };
  }

  return profiles;
}

function stableState(state: MatchState): MatchState {
  // التوقيت واجهة تشغيلية وليس جزءًا من نتيجة المحاكاة؛ نثبته لتظل النتيجة حتمية.
  return { ...state, turnStartedAt: 0, turnDeadline: null };
}

/**
 * يحسب لياقة اليد من فرق النقاط الفعلي في الطرنيب (النطاق [-26, +26]) مدمجًا بحصة اللمم.
 * الناتج دائمًا مقصور ضمن [0, 1].
 */
export function computeTarneebHandFitness(
  summary: NonNullable<MatchState["roundSummary"]>,
  subjectTeam: 0 | 1,
): number {
  const otherTeam = subjectTeam === 0 ? 1 : 0;
  const pointSwing = (summary.scoreChange[subjectTeam] ?? 0) - (summary.scoreChange[otherTeam] ?? 0);
  const normalizedSwing = Math.max(0, Math.min(1, (pointSwing + 26) / 52));
  const trickShare = Math.max(0, Math.min(1, (summary.roundTricks[subjectTeam] ?? 0) / 13));
  return 0.75 * normalizedSwing + 0.25 * trickShare;
}

/**
 * يحاكي يدًا كاملة ويعيد درجة أداء الفريق المستهدف.
 * المدخلات صريحة، العشوائية مشتقة من seed، ولا يُعدّل سجلات personas أو ذاكرة AI العامة.
 */
function simulateTrainingHandCore(input: TrainingSimulationInput): number | null {
  try {
    const profiles = seatPersonaProfiles(input);
    const rng = createSeededRng(input.seed);
    let state = createRound(
      createHomeState({ matchId: "training-simulation" }),
      true,
      DEFAULT_OPPONENT_PERSONAS,
      {
        rng,
        turnStartedAt: 0,
        playerNames: { 1: "محاكاة", 2: "محاكاة", 3: "محاكاة" },
      },
    );
    state = stableState({
      ...state,
      players: state.players.map((player) => ({
        ...player,
        isHuman: false,
        personaId: profiles[player.id as Seat].id,
      })),
    });

    let guard = 0;
    while (state.phase === "bidding" && guard++ < 24) {
      const seat = state.bidding.currentPlayer;
      const profile = profiles[seat];
      const bid = chooseAiBid(
        state.players[seat].hand,
        state.bidding.highestBid,
        input.level,
        input.style,
        profile.id,
        {
          personaOverride: profile,
          recordDecision: false,
          recordMetrics: false,
          seat,
          highestBidder: state.bidding.highestBidder,
        },
      );
      const next = submitBid(state, seat, bid);
      if (next === state) return null;
      state = stableState(next);
    }

    if (state.phase !== "trump" || state.bidding.highestBidder === null) return null;
    const bidder = state.bidding.highestBidder;
    const bidderProfile = profiles[bidder];
    const trump = chooseAiTrump(
      state.players[bidder].hand,
      input.level,
      input.style,
      bidderProfile.id,
      { personaOverride: bidderProfile, recordDecision: false, recordMetrics: false },
    );
    state = stableState(selectTrump(state, bidder, trump));
    if (state.phase !== "playing") return null;

    guard = 0;
    while (state.phase !== "roundResult" && guard++ < 260) {
      if (state.phase === "playing") {
        const seat: Seat = state.trick.plays.length === 0
          ? state.trick.leaderId
          : (((state.trick.plays.at(-1)!.playerId + 1) % 4) as Seat);
        const profile = profiles[seat];
        const card = chooseAiCard(
          state,
          seat as 1 | 2 | 3,
          input.level,
          input.style,
          profile.id,
          { rng, personaOverride: profile, recordDecision: false, recordMetrics: false },
        );
        const next = playCard(state, seat, card.id);
        if (next === state) return null;
        state = stableState(next);
      } else if (state.phase === "trickResult") {
        state = stableState(advanceTrick(state));
      } else {
        return null;
      }
    }

    const summary = state.phase === "roundResult" ? state.roundSummary : null;
    if (!summary || state.bidding.highestBid === null) return null;
    const subjectSeat = input.sparring?.subjectSeat ?? 1;
    const subjectTeam = teamOf(subjectSeat);
    return computeTarneebHandFitness(summary, subjectTeam);
  } catch {
    return null;
  }
}

export function simulateTrainingHand(input: TrainingSimulationInput): number | null {
  return withAiMetricsSuppressed(() => simulateTrainingHandCore(input));
}
