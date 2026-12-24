import {
  AI_PERSONAS,
  AVAILABLE_AI_PERSONA_IDS,
  EVOLVABLE_PERSONA_IDS,
  clampGenome,
  genomeFromPersona,
  setPersonaGenomeOverride,
  type PersonaGenome,
} from "./personas";
import { simulateTrainingHand, type TrainingSimulationInput, type TrainingSparringSetup } from "./training-simulation-core";
import { TrainingSimulationCancelledError } from "./training-executor-errors";
import type { CustomPartnerData, CustomPartnerTrainingProgress, EvolvedPersonaMap, EvolvedPersonaRecord } from "./storage";
import { describeGenomeShift } from "./evolution-display";
import type { AiLevel, AiPersonaId, AiStyle, PersonaRef, Seat } from "./types";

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
  /** هامش التحسن الأدنى المطلوب لتبنّي الطفرة لتفادي ضجيج الصفقات. */
  minAdoptionMargin: 0.025,
  /** أجيال الركود المتتالية قبل التجميد المؤقت. */
  stagnantLimit: 3,
  /** الفاصل الأدنى بين جيلين لنفس الشخصية (تطور بطيء: جيل لكل جلسة طويلة تقريبًا). */
  minGenerationIntervalMs: 45 * 60 * 1000,
  /** إعادة إيقاظ الشخصيات المستقرة بعد 7 أيام أو تغيّر ملموس في ظل اللاعب. */
  reawakenCooldownMs: 7 * 24 * 60 * 60 * 1000,
  shadowDriftThreshold: 0.35,
  /** الشريك المخصص يتدرب بوتيرة أوضح وبأيدٍ تعاونية في مقعد الشريك. */
  customPartnerMinGenerationIntervalMs: 10 * 60 * 1000,
  customPartnerHands: 18,
  customPartnerMutationsPerGeneration: 2,
  /** يد واحدة ثم yield وحفظ checkpoint؛ لا يبدأ تنفيذ اليد التالية قبل فحص حالة اللعبة. */
  customPartnerBatchHands: 1,
  /** مستوى المحاكاة ثابت: يمرّن الأوزان دون مسارات مونت كارلو الثقيلة. */
  simLevel: "متوازن" as AiLevel,
  simStyle: "متوازن" as AiStyle,
  /** مقعد الاختبار الثابت في كل الأيدي الوهمية. */
  testSeat: 1 as Seat,
} as const;

export type EvolutionRng = () => number;

const EPS = 1e-9;
const PARTNER_OPPONENT_PAIRS: readonly [readonly [AiPersonaId, AiPersonaId], readonly [AiPersonaId, AiPersonaId]] = [
  ["layaan", "jihad"],
  ["humam", "abdulsalam"],
];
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

/** إعداد المبارزة: الظل-الإنسان على مقعده بجينومه، والذات على مقعد السيناريو. */
export type SparringSetup = TrainingSparringSetup;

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
  rng: EvolutionRng = Math.random,
  runSimulation?: (input: TrainingSimulationInput) => Promise<number | null>,
  options?: { shouldPause?: () => boolean; opponentPair?: readonly [AiPersonaId, AiPersonaId] },
): Promise<CandidateEvaluation> {
  // يبقى الوسيط للتوافق مع المستدعين الحاليين؛ النواة لا تقرأ سجل الجينومات.
  void stored;
  const fillers = AVAILABLE_AI_PERSONA_IDS.filter((id) => id !== subjectId).slice(0, 3);
  const usePartnerOpponents = sparring?.subjectSeat === 2 && options?.opponentPair;
  const seatPersonas: Record<Seat, PersonaRef> = usePartnerOpponents
    ? {
      0: fillers[0],
      1: options.opponentPair![0],
      2: subjectId,
      3: options.opponentPair![1],
    }
    : {
      0: fillers[0],
      1: subjectId,
      2: fillers[1],
      3: fillers[2],
    };
  let total = 0;
  let played = 0;
  for (let hand = 0; hand < hands; hand++) {
    if (options?.shouldPause?.()) break;
    const seed = Math.floor(rng() * 0x1_0000_0000) >>> 0;
    const input: TrainingSimulationInput = {
      subjectId,
      candidateGenome: genome,
      seatPersonas,
      seed,
      sparring,
      customTemplate: customTemplate
        ? { id: customTemplate.id, name: customTemplate.name, templateId: customTemplate.templateId }
        : undefined,
      level: EVOLUTION_CONFIG.simLevel,
      style: EVOLUTION_CONFIG.simStyle,
    };
    const fitness = runSimulation ? await runSimulation(input) : simulateTrainingHand(input);
    if (fitness !== null) {
      total += fitness;
      played++;
    }
    // تبقى جدولة الاستجابة في الطبقة المنسقة، لا داخل نواة المحاكاة.
    if (hand % 2 === 1) await yieldToUI();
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
  options?: {
    mutations?: number;
    hands?: number;
    rng?: EvolutionRng;
    shadow?: PersonaGenome | null;
    runSimulation?: (input: TrainingSimulationInput) => Promise<number | null>;
    shouldPause?: () => boolean;
    minAdoptionMargin?: number;
  },
): Promise<SinglePersonaResult> {
  const rng = options?.rng ?? Math.random;
  const parentGenome: PersonaGenome = current ? { ...current.genome } : genomeFromPersona(AI_PERSONAS[personaId]);
  const parentGeneration = current ? current.generation : 0;
  const candidates = [parentGenome, ...createMutations(parentGenome, options?.mutations ?? EVOLUTION_CONFIG.mutationsPerGeneration, rng)];
  const hands = options?.hands ?? EVOLUTION_CONFIG.fullRateHands;
  const shadow = options?.shadow ?? null;
  const minMargin = options?.minAdoptionMargin ?? EVOLUTION_CONFIG.minAdoptionMargin;
  // بذرة أساسية واحدة لكل الجيل (Common Random Numbers) كي تقارن جميع الطفرات
  // نفس توزيعات الأوراق بالضبط بدل الانخداع بضجيج الحظ.
  const baseSeed = Math.floor(rng() * 0x1_0000_0000) >>> 0;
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
    if (options?.shouldPause?.()) throw new TrainingSimulationCancelledError();
    let fitness: number;
    if (scenarios.length === 0) {
      const result = await evaluateCandidate(
        candidates[index],
        personaId,
        stored,
        hands,
        null,
        undefined,
        seededTrainingRng(baseSeed),
        options?.runSimulation,
        { shouldPause: options?.shouldPause },
      );
      if (options?.shouldPause?.()) throw new TrainingSimulationCancelledError();
      fitness = result.fitness;
    } else {
      let combined = 0;
      for (let scenarioIndex = 0; scenarioIndex < scenarios.length; scenarioIndex++) {
        const scenarioSeed = (baseSeed ^ Math.imul(scenarioIndex + 1, 0x9e3779b1)) >>> 0;
        const result = await evaluateCandidate(
          candidates[index],
          personaId,
          stored,
          scenarioHands,
          scenarios[scenarioIndex],
          undefined,
          seededTrainingRng(scenarioSeed),
          options?.runSimulation,
          { shouldPause: options?.shouldPause },
        );
        if (options?.shouldPause?.()) throw new TrainingSimulationCancelledError();
        combined += result.fitness;
      }
      fitness = combined / scenarios.length;
    }
    if (index === 0) parentFitness = fitness;
    if (fitness > bestFitness + EPS) {
      bestFitness = fitness;
      bestIndex = index;
    }
  }

  const adopted = bestIndex > 0 && bestFitness >= parentFitness + minMargin;
  const wasStabilized = current?.stabilizedAtGeneration !== null && current?.stabilizedAtGeneration !== undefined;
  const stagnantGenerations = adopted ? 0 : (current?.stagnantGenerations ?? 0) + 1;
  const stabilizedAtGeneration = adopted
    ? null
    : wasStabilized
      ? current!.stabilizedAtGeneration
      : (stagnantGenerations >= EVOLUTION_CONFIG.stagnantLimit ? parentGeneration : null);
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
      lastShadowGenome: shadow ? clampGenome(shadow) : (current?.lastShadowGenome ?? null),
    },
    adopted,
    adoptedFrom: parentGenome,
    parentFitness,
    bestFitness,
  };
}

/**
 * يطوّر الشريك المخصص على نفس محاكاة الذات، بتدريب تعاوني كامل في مقعد الشريك (2)
 * مع ظلّ أسلوب شريكه البشري (مقعد 0) أمام زوجين مختلفين من الخصوم.
 * لا يغيّر AI_PERSONAS أو سجل الشريك الحي أثناء التقييم.
 */
export interface CustomPartnerTrainingOutcome {
  partner: CustomPartnerData;
  adopted: boolean;
  parentFitness: number;
  bestFitness: number;
}

function seededTrainingRng(seed: number): EvolutionRng {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

export function createCustomPartnerTrainingProgress(
  partner: CustomPartnerData,
  options?: { mutations?: number; hands?: number; rng?: EvolutionRng; shadow?: PersonaGenome | null },
): CustomPartnerTrainingProgress {
  const seed = Math.floor((options?.rng ?? Math.random)() * 0x1_0000_0000) >>> 0;
  const parentGenome = clampGenome(partner.genome);
  const candidates = [
    parentGenome,
    ...createMutations(
      parentGenome,
      options?.mutations ?? EVOLUTION_CONFIG.customPartnerMutationsPerGeneration,
      seededTrainingRng(seed ^ 0xa511e9b3),
    ),
  ];
  const shadow = options?.shadow ?? null;
  const requestedHands = Math.max(1, Math.floor(options?.hands ?? EVOLUTION_CONFIG.customPartnerHands));
  const handsPerScenario = shadow ? Math.max(1, Math.floor(requestedHands / 2)) : requestedHands;
  const scenarioCount = shadow ? 2 : 1;
  return {
    version: 1,
    partnerId: partner.id,
    partnerUpdatedAt: partner.updatedAt,
    startedAt: now(),
    seed,
    candidates,
    shadow: shadow ? clampGenome(shadow) : null,
    handsPerScenario,
    step: 0,
    scoreSums: candidates.map(() => Array.from({ length: scenarioCount }, () => 0)),
    handsPlayed: candidates.map(() => Array.from({ length: scenarioCount }, () => 0)),
  };
}

export async function runCustomPartnerTrainingBatch(
  partner: CustomPartnerData,
  stored: EvolvedPersonaMap,
  progress: CustomPartnerTrainingProgress,
  options?: {
    batchHands?: number;
    shouldPause?: () => boolean;
    runSimulation?: (input: TrainingSimulationInput) => Promise<number | null>;
    minAdoptionMargin?: number;
  },
): Promise<{ progress: CustomPartnerTrainingProgress; completed: boolean; outcome?: CustomPartnerTrainingOutcome }> {
  // تدريبان تعاونيان كاملان: الشريك المخصص دائمًا في مقعد الشريك (2) مع ظل اللاعب (0)
  // أمام زوجين متباينين من الخصوم، مع الحفاظ على scenarioCount=2 لتوافق نقاط الحفظ السابقة.
  const scenarios: SparringSetup[] = progress.shadow
    ? [
      { seat: 0, genome: progress.shadow, subjectSeat: 2 },
      { seat: 0, genome: progress.shadow, subjectSeat: 2 },
    ]
    : [];
  const scenarioCount = scenarios.length || 1;
  const totalSteps = progress.candidates.length * scenarioCount * progress.handsPerScenario;
  const batchHands = Math.max(1, Math.floor(options?.batchHands ?? 1));
  const simulationId = `__training_${partner.id}`;
  const simulationTemplate: CustomPartnerData = { ...partner, id: simulationId };
  let simulated = 0;

  while (progress.step < totalSteps && simulated < batchHands) {
    if (options?.shouldPause?.()) break;
    const candidateIndex = Math.floor(progress.step / (scenarioCount * progress.handsPerScenario));
    const withinCandidate = progress.step % (scenarioCount * progress.handsPerScenario);
    const scenarioIndex = Math.floor(withinCandidate / progress.handsPerScenario);
    const handIndex = withinCandidate % progress.handsPerScenario;
    const scenario = scenarios[scenarioIndex] ?? null;
    const opponentPair = scenario ? PARTNER_OPPONENT_PAIRS[scenarioIndex] : undefined;
    // البذرة تعتمد على السيناريو واليد فقط، لذا كل المرشحين يقارنون التوزيعات نفسها
    // وتظل اليد التالية قابلة لإعادة البناء بعد إغلاق التطبيق.
    const handSeed = (progress.seed ^ Math.imul(scenarioIndex + 1, 0x9e3779b1) ^ Math.imul(handIndex + 1, 0x85ebca6b)) >>> 0;
    const result = await evaluateCandidate(
      progress.candidates[candidateIndex],
      simulationId,
      stored,
      1,
      scenario,
      simulationTemplate,
      seededTrainingRng(handSeed),
      options?.runSimulation,
      opponentPair ? { opponentPair } : undefined,
    );
    if (result.handsPlayed > 0) {
      progress.scoreSums[candidateIndex][scenarioIndex] += result.fitness * result.handsPlayed;
      progress.handsPlayed[candidateIndex][scenarioIndex] += result.handsPlayed;
    }
    progress.step += 1;
    simulated += 1;
    await yieldToUI();
  }

  if (progress.step < totalSteps) return { progress, completed: false };

  const candidateFitness = progress.candidates.map((_, candidateIndex) => {
    const scenarioFitness = Array.from({ length: scenarioCount }, (_, scenarioIndex) => {
      const played = progress.handsPlayed[candidateIndex][scenarioIndex];
      return played > 0 ? progress.scoreSums[candidateIndex][scenarioIndex] / played : 0;
    });
    return scenarioFitness.reduce((sum, fitness) => sum + fitness, 0) / scenarioCount;
  });
  let bestIndex = 0;
  for (let index = 1; index < candidateFitness.length; index += 1) {
    if (candidateFitness[index] > candidateFitness[bestIndex] + EPS) bestIndex = index;
  }
  const minMargin = options?.minAdoptionMargin ?? EVOLUTION_CONFIG.minAdoptionMargin;
  const parentFitness = candidateFitness[0] ?? 0;
  const bestFitness = candidateFitness[bestIndex] ?? 0;
  const adopted = bestIndex > 0 && bestFitness >= parentFitness + minMargin;
  const lastFitness = Math.min(1, Math.max(0, adopted ? bestFitness : parentFitness));
  const lastNote = adopted
    ? describeGenomeShift(progress.candidates[0], progress.candidates[bestIndex], progress.shadow !== null)
    : (partner.lastNote ?? null);
  const updatedAt = now();
  const outcome: CustomPartnerTrainingOutcome = {
    partner: {
      ...partner,
      genome: adopted ? { ...progress.candidates[bestIndex] } : { ...progress.candidates[0] },
      generation: adopted ? partner.generation + 1 : partner.generation,
      stagnantGenerations: adopted ? 0 : partner.stagnantGenerations + 1,
      lastTrainedAt: updatedAt,
      lastFitness,
      lastNote,
      updatedAt,
    },
    adopted,
    parentFitness,
    bestFitness,
  };
  return { progress, completed: true, outcome };
}

/** واجهة التوافق للاختبارات/المستهلكين الذين يريدون إتمام التدريب في استدعاء واحد. */
export async function evolveCustomPartner(
  partner: CustomPartnerData,
  stored: EvolvedPersonaMap,
  options?: {
    mutations?: number;
    hands?: number;
    rng?: EvolutionRng;
    shadow?: PersonaGenome | null;
    minAdoptionMargin?: number;
  },
): Promise<CustomPartnerTrainingOutcome> {
  const progress = createCustomPartnerTrainingProgress(partner, options);
  const scenarioCount = progress.shadow ? 2 : 1;
  const totalSteps = progress.candidates.length * scenarioCount * progress.handsPerScenario;
  const result = await runCustomPartnerTrainingBatch(partner, stored, progress, {
    batchHands: totalSteps,
    minAdoptionMargin: options?.minAdoptionMargin,
  });
  if (!result.outcome) throw new Error("custom partner training did not complete");
  return result.outcome;
}
