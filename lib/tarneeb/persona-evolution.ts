import { advanceTrick, createHomeState, createRound, playCard, selectTrump, submitBid, teamOf } from "./engine";
import { chooseAiBid, chooseAiCard, chooseAiTrump } from "./ai";
import {
  AI_PERSONAS,
  AVAILABLE_AI_PERSONA_IDS,
  EVOLVABLE_PERSONA_IDS,
  clampGenome,
  genomeFromPersona,
  registerCustomPersona,
  setPersonaGenomeOverride,
  unregisterCustomPersona,
  type PersonaGenome,
} from "./personas";
import type { CustomPartnerData, EvolvedPersonaMap, EvolvedPersonaRecord } from "./storage";
import { describeGenomeShift } from "./evolution-display";
import type { AiLevel, AiPersonaId, AiStyle, MatchState, PersonaRef, Seat } from "./types";

/**
 * نظام التطور الذاتي للشخصيات (self-play): بعد كل مباراة حقيقية تتطور
 * أوزان الجينوم القابلة للتطور لكل شخصية عبر طفرات تُقيَّم بمحاكاة بوت-ضد-بوت
 * أمام المرجع الثابت (anchor) لمنع الانجراف الذاتي.
 *
 * حدود صارمة: لا يمس طبقة AI 4.0 الحتمية إطلاقًا — التطور يغيّر فقط
 * الجينومات المقروءة عبر getAiPersona، ومنطق القرار نفسه ثابت.
 * بلا أي واجهة: يعمل بصمت في الخلفية. (انظر notes/persona-evolution.md)
 */
export const EVOLUTION_CONFIG = {
  mutationsPerGeneration: 3,
  /** أيدي المحاكاة للمشاركين الفعليين في المباراة. */
  fullRateHands: 30,
  /** نسبة التحوير ±10% بحد أدنى مطلق للحقول القريبة من الصفر. */
  mutationRate: 0.1,
  minAbsStep: 0.02,
  booleanFlipProbability: 0.25,
  /** أجيال الركود المتتالية قبل التجميد المؤقت. */
  stagnantLimit: 3,
  /** الفاصل الأدنى بين جيلين لنفس الشخصية (تطور بطيء: جيل لكل جلسة طويلة تقريبًا). */
  minGenerationIntervalMs: 45 * 60 * 1000,
  /** الشريك المخصص يتدرب بوتيرة أوضح، لكن بمحاكاة أقصر لتقليل حمل الهاتف. */
  customPartnerMinGenerationIntervalMs: 10 * 60 * 1000,
  customPartnerHands: 12,
  customPartnerMutationsPerGeneration: 2,
  /** مستوى المحاكاة ثابت: يمرّن الأوزان دون مسارات مونت كارلو الثقيلة. */
  simLevel: "متوازن" as AiLevel,
  simStyle: "متوازن" as AiStyle,
  /** مقعد الاختبار الثابت في كل الأيدي الوهمية. */
  testSeat: 1 as Seat,
} as const;

export type EvolutionRng = () => number;

const EPS = 1e-9;
const NUMERIC_GENOME_KEYS = [
  "bidBias", "trumpLengthBias", "trumpHonorBias", "leadRankBias",
  "trumpControlBias", "partnerSupportBias", "cutRiskBias",
  "contractSuccessBias", "trickDiffBias", "trumpWasteBias",
] as const;

export function mutateGenome(genome: PersonaGenome, rng: EvolutionRng = Math.random): PersonaGenome {
  const mutated: PersonaGenome = { ...clampGenome(genome) };
  for (const key of NUMERIC_GENOME_KEYS) {
    const value = mutated[key] ?? 0.5;
    const magnitude = Math.max(Math.abs(value) * EVOLUTION_CONFIG.mutationRate, EVOLUTION_CONFIG.minAbsStep);
    mutated[key] = value + (rng() * 2 - 1) * magnitude;
  }
  if (rng() < EVOLUTION_CONFIG.booleanFlipProbability) mutated.preserveTrump = !mutated.preserveTrump;
  if (rng() < EVOLUTION_CONFIG.booleanFlipProbability) mutated.preferWinningPressure = !mutated.preferWinningPressure;
  return clampGenome(mutated);
}

export function createMutations(genome: PersonaGenome, count: number, rng: EvolutionRng = Math.random): PersonaGenome[] {
  return Array.from({ length: Math.max(0, count) }, () => mutateGenome(genome, rng));
}

function restoreRegistryOverride(personaId: AiPersonaId, stored: EvolvedPersonaMap): void {
  const record = stored[personaId];
  setPersonaGenomeOverride(personaId, record ? { ...record.genome } : null);
}

/** يطبق الجينومات المخزنة على السجل الحي لتستخدمها المباريات الحقيقية. */
export function applyStoredGenomesToRegistry(stored: EvolvedPersonaMap): void {
  for (const personaId of EVOLVABLE_PERSONA_IDS) restoreRegistryOverride(personaId, stored);
}

function personaOfSeat(seat: Seat, subjectId: PersonaRef, seatPersonas: Record<Seat, PersonaRef>, subjectSeat: Seat): PersonaRef {
  return seat === subjectSeat ? subjectId : seatPersonas[seat];
}

/** إعداد المبارزة: الظل-الإنسان على مقعده (0) بجينوم ظله، والذات على مقعد السيناريو. */
export interface SparringSetup {
  seat: Seat;
  genome: import("./personas").PersonaGenome;
  subjectSeat: Seat;
}

/** يد وهمية كاملة (توزيع + مزايدة + طرنيب + 13 لمّة) ببوتات فقط، بلا UI. */
function simulateHand(subjectId: PersonaRef, seatPersonas: Record<Seat, PersonaRef>, sparring: SparringSetup | null = null): number | null {
  try {
    const subjectSeat = sparring?.subjectSeat ?? EVOLUTION_CONFIG.testSeat;
    let state: MatchState = createRound(createHomeState(), true, {
      1: seatPersonas[1],
      2: seatPersonas[2],
      3: seatPersonas[3],
    });
    state = {
      ...state,
      players: state.players.map((player) => ({
        ...player,
        isHuman: false,
        personaId: player.id === subjectSeat ? subjectId : seatPersonas[player.id as Seat],
      })),
    };

    let guard = 0;
    while (state.phase === "bidding" && guard++ < 24) {
      const seat = state.bidding.currentPlayer;
      const hand = state.players[seat].hand;
      const bid = chooseAiBid(hand, state.bidding.highestBid, EVOLUTION_CONFIG.simLevel, EVOLUTION_CONFIG.simStyle, personaOfSeat(seat, subjectId, seatPersonas, subjectSeat));
      const next = submitBid(state, seat, bid);
      if (next === state) return null;
      state = next;
    }
    if (state.phase !== "trump" || state.bidding.highestBidder === null) return null;
    const bidder = state.bidding.highestBidder;
    const trump = chooseAiTrump(state.players[bidder].hand, EVOLUTION_CONFIG.simLevel, EVOLUTION_CONFIG.simStyle, personaOfSeat(bidder, subjectId, seatPersonas, subjectSeat));
    state = selectTrump(state, bidder, trump);
    if (state.phase !== "playing") return null;

    guard = 0;
    while (state.phase !== "roundResult" && guard++ < 260) {
      if (state.phase === "playing") {
        const seat: Seat = state.trick.plays.length === 0
          ? state.trick.leaderId
          : (((state.trick.plays.at(-1)!.playerId + 1) % 4) as Seat);
        const card = chooseAiCard(state, seat as 1 | 2 | 3, EVOLUTION_CONFIG.simLevel, EVOLUTION_CONFIG.simStyle, personaOfSeat(seat, subjectId, seatPersonas, subjectSeat));
        const next = playCard(state, seat, card.id);
        if (next === state) return null;
        state = next;
      } else if (state.phase === "trickResult") {
        state = advanceTrick(state);
      } else {
        return null;
      }
    }
    const summary = state.phase === "roundResult" ? state.roundSummary : null;
    if (!summary || state.bidding.highestBid === null) return null;
    const myTeam = teamOf(subjectSeat);
    const trickShare = (state.tricksWon[myTeam] ?? 0) / 13;
    const contractAccuracy = summary.bidderTeam === myTeam
      ? (summary.madeContract ? 1 : 0)
      : (summary.madeContract ? 0 : 1);
    return 0.5 * trickShare + 0.5 * contractAccuracy;
  } catch {
    return null;
  }
}

export interface CandidateEvaluation {
  fitness: number;
  handsPlayed: number;
}

/** يقيّم مرشحًا بعدد من الأيدي على طاولة مرجعية ثابتة (anchor) لمنع الانجراف. */
export async function evaluateCandidate(
  genome: PersonaGenome,
  subjectId: PersonaRef,
  stored: EvolvedPersonaMap,
  hands: number,
  sparring: SparringSetup | null = null,
  customTemplate?: CustomPartnerData,
): Promise<CandidateEvaluation> {
  const fillers = AVAILABLE_AI_PERSONA_IDS.filter((id) => id !== subjectId).slice(0, 3);
  const seatPersonas: Record<Seat, PersonaRef> = {
    0: fillers[0],
    1: subjectId,
    2: fillers[1],
    3: fillers[2],
  };
  const sparringPersona = sparring ? seatPersonas[sparring.seat] : null;
  let total = 0;
  let played = 0;
  try {
    if (customTemplate) {
      registerCustomPersona({ ...customTemplate, id: subjectId, genome: { ...genome } });
    } else {
      setPersonaGenomeOverride(subjectId as AiPersonaId, genome);
    }
    for (const filler of fillers) {
      setPersonaGenomeOverride(filler, genomeFromPersona(AI_PERSONAS[filler]));
    }
    // الظل-الإنسان يحل محل جينوم شاغل مقعده أثناء المحاكاة فقط
    if (sparring && sparringPersona) setPersonaGenomeOverride(sparringPersona as AiPersonaId, sparring.genome);
    for (let hand = 0; hand < hands; hand++) {
      const fitness = simulateHand(subjectId, seatPersonas, sparring);
      if (fitness !== null) {
        total += fitness;
        played++;
      }
      // تنازل تعاوني متقارب جدًا (كل يدين) حتى لا تتجمد الواجهة:
      // أسوأ حجب متواصل ~0.2s على الهاتف — نقرات المستخدم تُعالَج بين الشرائح.
      if (hand % 2 === 1) await yieldToUI();
    }
  } finally {
    if (customTemplate) unregisterCustomPersona(subjectId);
    else restoreRegistryOverride(subjectId as AiPersonaId, stored);
    for (const filler of fillers) restoreRegistryOverride(filler, stored);
  }
  return { fitness: played > 0 ? total / played : 0, handsPlayed: played };
}

export interface SinglePersonaResult {
  record: EvolvedPersonaRecord;
  adopted: boolean;
  adoptedFrom: PersonaGenome;
  parentFitness: number;
  bestFitness: number;
}

const yieldToUI = () => new Promise<void>((resolve) => {
  const scheduler = (globalThis as { setImmediate?: (fn: () => void) => void }).setImmediate;
  if (typeof scheduler === "function") scheduler(resolve);
  else setTimeout(resolve, 0);
});

const now = () => Date.now();

/** جيل واحد لشخصية واحدة: يُبنى حتمًا على الجينوم المحفوظ (تراكمي)، لا على الأصل. */
export async function evolveOnePersona(
  personaId: AiPersonaId,
  current: EvolvedPersonaRecord | null,
  stored: EvolvedPersonaMap,
  options?: { mutations?: number; hands?: number; rng?: EvolutionRng; shadow?: PersonaGenome | null },
): Promise<SinglePersonaResult> {
  const rng = options?.rng ?? Math.random;
  const parentGenome: PersonaGenome = current ? { ...current.genome } : genomeFromPersona(AI_PERSONAS[personaId]);
  const parentGeneration = current ? current.generation : 0;
  const candidates = [parentGenome, ...createMutations(parentGenome, options?.mutations ?? EVOLUTION_CONFIG.mutationsPerGeneration, rng)];
  const hands = options?.hands ?? EVOLUTION_CONFIG.fullRateHands;
  const shadow = options?.shadow ?? null;
  // مع الظل: سيناريوهان (عدائي مقعد 1 ضدك + تعاوني مقعد 2 معك) بنصف الأيدي
  // لكلٍّ منهما — نفس الميزانية الزمنية الإجمالية، بلا تكلفة إضافية.
  const scenarioHands = Math.max(1, Math.floor(hands / 2));
  const scenarios: SparringSetup[] = shadow
    ? [
      { seat: 0, genome: shadow, subjectSeat: 1 },
      { seat: 0, genome: shadow, subjectSeat: 2 },
    ]
    : [];

  let bestIndex = 0;
  let bestFitness = -Infinity;
  let parentFitness = 0;
  for (let index = 0; index < candidates.length; index++) {
    let fitness: number;
    if (scenarios.length === 0) {
      fitness = (await evaluateCandidate(candidates[index], personaId, stored, hands)).fitness;
    } else {
      let combined = 0;
      for (const scenario of scenarios) {
        combined += (await evaluateCandidate(candidates[index], personaId, stored, scenarioHands, scenario)).fitness;
      }
      fitness = combined / scenarios.length;
    }
    if (index === 0) parentFitness = fitness;
    if (fitness > bestFitness + EPS) {
      bestFitness = fitness;
      bestIndex = index;
    }
  }

  const adopted = bestIndex > 0;
  const stagnantGenerations = adopted ? 0 : (current?.stagnantGenerations ?? 0) + 1;
  const stabilizedAtGeneration = current?.stabilizedAtGeneration
    ?? (stagnantGenerations >= EVOLUTION_CONFIG.stagnantLimit ? parentGeneration : null);
  return {
    record: {
      genome: adopted ? { ...candidates[bestIndex] } : parentGenome,
      generation: adopted ? parentGeneration + 1 : parentGeneration,
      lastFitness: adopted ? bestFitness : parentFitness,
      stagnantGenerations,
      stabilizedAtGeneration,
      updatedAt: now(),
      lastNote: adopted
        ? describeGenomeShift(parentGenome, candidates[bestIndex], shadow !== null)
        : (current?.lastNote ?? null),
    },
    adopted,
    adoptedFrom: parentGenome,
    parentFitness,
    bestFitness,
  };
}

/**
 * يطوّر الشريك المخصص على نفس محاكاة الذات، مع اختبار توافقه مع ظلّ أسلوب
 * شريكه البشري وضده. لا يغيّر AI_PERSONAS أو سجل الشريك الحي أثناء التقييم.
 */
export async function evolveCustomPartner(
  partner: CustomPartnerData,
  stored: EvolvedPersonaMap,
  options?: { mutations?: number; hands?: number; rng?: EvolutionRng; shadow?: PersonaGenome | null },
): Promise<{ partner: CustomPartnerData; adopted: boolean; parentFitness: number; bestFitness: number }> {
  const rng = options?.rng ?? Math.random;
  const parentGenome = clampGenome(partner.genome);
  const candidates = [parentGenome, ...createMutations(parentGenome, options?.mutations ?? EVOLUTION_CONFIG.mutationsPerGeneration, rng)];
  const hands = options?.hands ?? EVOLUTION_CONFIG.fullRateHands;
  const shadow = options?.shadow ?? null;
  const scenarioHands = Math.max(1, Math.floor(hands / 2));
  const scenarios: SparringSetup[] = shadow
    ? [
      { seat: 0, genome: shadow, subjectSeat: 1 },
      { seat: 0, genome: shadow, subjectSeat: 2 },
    ]
    : [];
  const simulationId = `__training_${partner.id}`;
  const simulationTemplate: CustomPartnerData = { ...partner, id: simulationId };

  let bestIndex = 0;
  let bestFitness = -Infinity;
  let parentFitness = 0;
  for (let index = 0; index < candidates.length; index++) {
    let fitness: number;
    if (scenarios.length === 0) {
      fitness = (await evaluateCandidate(candidates[index], simulationId, stored, hands, null, simulationTemplate)).fitness;
    } else {
      let combined = 0;
      for (const scenario of scenarios) {
        combined += (await evaluateCandidate(candidates[index], simulationId, stored, scenarioHands, scenario, simulationTemplate)).fitness;
      }
      fitness = combined / scenarios.length;
    }
    if (index === 0) parentFitness = fitness;
    if (fitness > bestFitness + EPS) {
      bestFitness = fitness;
      bestIndex = index;
    }
  }

  const adopted = bestIndex > 0;
  const updatedAt = now();
  return {
    partner: {
      ...partner,
      genome: adopted ? { ...candidates[bestIndex] } : parentGenome,
      generation: adopted ? partner.generation + 1 : partner.generation,
      stagnantGenerations: adopted ? 0 : partner.stagnantGenerations + 1,
      lastTrainedAt: updatedAt,
      updatedAt,
    },
    adopted,
    parentFitness,
    bestFitness,
  };
}
