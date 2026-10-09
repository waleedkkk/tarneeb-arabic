import { afterEach, describe, expect, it } from "vitest";

import { buildEvolutionQueue, isEvolutionWarmupRound } from "../lib/tarneeb/evolution-queue";
import {
  AI_PERSONAS,
  clampGenome,
  clearPersonaGenomeOverrides,
  clearCustomPersonas,
  EVOLVABLE_PERSONA_IDS,
  genomeFromPersona,
  getCustomPersona,
  getEffectivePersona,
  setPersonaGenomeOverride,
} from "../lib/tarneeb/personas";
import {
  createMutations,
  evaluateCandidate,
  evolveCustomPartner,
  evolveOnePersona,
} from "../lib/tarneeb/persona-evolution";
import type { CustomPartnerData, EvolvedPersonaMap, EvolvedPersonaRecord } from "../lib/tarneeb/storage";

function seededRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function record(personaId: keyof typeof AI_PERSONAS, updatedAt: number, overrides: Partial<EvolvedPersonaRecord> = {}): EvolvedPersonaRecord {
  return {
    genome: genomeFromPersona(AI_PERSONAS[personaId]),
    generation: 1,
    lastFitness: 0.5,
    stagnantGenerations: 0,
    stabilizedAtGeneration: null,
    updatedAt,
    ...overrides,
  };
}

afterEach(() => {
  clearPersonaGenomeOverrides();
  clearCustomPersonas();
});

describe("تطور الشخصية الواحدة", () => {
  it("يبني سجلًا صالحًا من جينوم مرجعي", async () => {
    const outcome = await evolveOnePersona("layaan", null, {}, {
      mutations: 1,
      hands: 1,
      rng: seededRng(7),
    });

    expect(outcome.record.generation).toBeGreaterThanOrEqual(0);
    expect(outcome.record.updatedAt).toBeGreaterThan(0);
    expect(outcome.record.stabilizedAtGeneration).toBeNull();
    expect(outcome.record.genome).toEqual(expect.objectContaining({
      bidBias: expect.any(Number),
      trumpLengthBias: expect.any(Number),
      trumpHonorBias: expect.any(Number),
      leadRankBias: expect.any(Number),
      preserveTrump: expect.any(Boolean),
      preferWinningPressure: expect.any(Boolean),
      trumpControlBias: expect.any(Number),
      partnerSupportBias: expect.any(Number),
      contractSuccessBias: expect.any(Number),
      trickDiffBias: expect.any(Number),
    }));
  }, 30000);

  it("يملأ أوزان المرحلة الثانية عند قراءة جينوم قديم دون تغيير سلوكه الأساسي", () => {
    const legacy = genomeFromPersona(AI_PERSONAS.layaan);
    delete legacy.trumpControlBias;
    delete legacy.partnerSupportBias;
    delete legacy.cutRiskBias;
    delete legacy.contractSuccessBias;
    delete legacy.trickDiffBias;
    delete legacy.trumpWasteBias;
    const normalized = clampGenome(legacy);
    expect(normalized.trumpControlBias).toBe(0.5);
    expect(normalized.partnerSupportBias).toBe(0.5);
    expect(normalized.contractSuccessBias).toBe(0.5);
    expect(normalized.preserveTrump).toBe(legacy.preserveTrump);
    expect(normalized.preferWinningPressure).toBe(legacy.preferWinningPressure);
  });

  it("لا يغيّر المرجع الثابت", async () => {
    const before = JSON.stringify({ personas: AI_PERSONAS });
    await evolveOnePersona("walid", null, {}, {
      mutations: 2,
      hands: 1,
      rng: seededRng(5),
    });
    expect(JSON.stringify({ personas: AI_PERSONAS })).toBe(before);
  });

  it("يطبق الجينوم المتطور على الهوية الفعلية", async () => {
    const genome = { ...genomeFromPersona(AI_PERSONAS.hassan), bidBias: 0.9, preserveTrump: false };
    setPersonaGenomeOverride("hassan", genome);
    const effective = getEffectivePersona("hassan");
    expect(effective.bidBias).toBe(0.9);
    expect(effective.preserveTrump).toBe(false);
    expect(effective.name).toBe(AI_PERSONAS.hassan.name);
    expect(effective.avatarUri).toBe(AI_PERSONAS.hassan.avatarUri);
  });

  it("يدرّب الشريك المخصص بمحاكاة أسلوب اللاعب ويحفظ تقدمه محليًا", async () => {
    const partner: CustomPartnerData = {
      id: "partner-test",
      name: "شريكي",
      avatarKey: "male",
      genome: genomeFromPersona(AI_PERSONAS.walid),
      generation: 0,
      stagnantGenerations: 0,
      createdAt: 1,
      updatedAt: 1,
    };
    const outcome = await evolveCustomPartner(partner, {}, {
      mutations: 1,
      hands: 2,
      rng: seededRng(19),
      shadow: genomeFromPersona(AI_PERSONAS.layaan),
    });

    expect(outcome.partner.lastTrainedAt).toBeGreaterThan(0);
    expect(outcome.partner.updatedAt).toBe(outcome.partner.lastTrainedAt);
    expect(outcome.partner.generation).toBeGreaterThanOrEqual(partner.generation);
    expect(getCustomPersona("__training_partner-test")).toBeUndefined();
  }, 30000);
});

describe("تقييم المرشحين", () => {
  it("يبني طفرات داخل حدود الجينوم", () => {
    for (const personaId of EVOLVABLE_PERSONA_IDS) {
      const base = genomeFromPersona(AI_PERSONAS[personaId]);
      for (let attempt = 0; attempt < 10; attempt++) {
        const mutation = createMutations(base, 1, seededRng(attempt * 31 + 7))[0];
        expect(Number.isFinite(mutation.bidBias)).toBe(true);
        expect(Number.isFinite(mutation.trumpLengthBias)).toBe(true);
        expect(Number.isFinite(mutation.trumpHonorBias)).toBe(true);
        expect(Number.isFinite(mutation.leadRankBias)).toBe(true);
      }
    }
  });

  it("يعيد نتيجة صالحة عند التقييم", async () => {
    const result = await evaluateCandidate(
      genomeFromPersona(AI_PERSONAS.rania),
      "rania",
      {},
      1,
    );
    expect(result.handsPlayed).toBeGreaterThan(0);
    expect(result.fitness).toBeGreaterThanOrEqual(0);
    expect(result.fitness).toBeLessThanOrEqual(1);
  }, 30000);

  it("يدعم سيناريو الظل", async () => {
    const shadow = genomeFromPersona(AI_PERSONAS.layaan);
    const result = await evaluateCandidate(
      genomeFromPersona(AI_PERSONAS.rania),
      "rania",
      {},
      1,
      { seat: 0, genome: shadow, subjectSeat: 2 },
    );
    expect(result.handsPlayed).toBeGreaterThan(0);
    expect(result.fitness).toBeGreaterThanOrEqual(0);
  }, 30000);
});

describe("طابور التطور على الطاولة", () => {
  const now = 1_000_000_000;
  const interval = 45 * 60 * 1000;

  it("يضم المؤهلين على الطاولة بترتيب حتمي", () => {
    const stored: EvolvedPersonaMap = {
      layaan: record("layaan", now - interval - 1),
      walid: record("walid", now - interval - 1),
    };
    expect(buildEvolutionQueue(["hassan", "layaan", "walid"], stored, 30, now)).toEqual([
      { id: "hassan", hands: 30 },
      { id: "layaan", hands: 30 },
      { id: "walid", hands: 30 },
    ]);
  });

  it("يتخطى المجمّد والسجل الحديث", () => {
    const stored: EvolvedPersonaMap = {
      layaan: record("layaan", now, { stabilizedAtGeneration: 1 }),
      walid: record("walid", now - interval + 1),
    };
    expect(buildEvolutionQueue(["layaan", "walid"], stored, 30, now)).toEqual([]);
  });

  it("يؤسس السجلات الغائبة على الطاولة فقط", () => {
    expect(buildEvolutionQueue(["rania", "humam"], {}, 12, now)).toEqual([
      { id: "rania", hands: 12 },
      { id: "humam", hands: 12 },
    ]);
  });

  it("يوزع الأدوار دون معدل نصف للمتغيبين", () => {
    const stored: EvolvedPersonaMap = {
      layaan: record("layaan", now - interval - 1),
    };
    expect(buildEvolutionQueue(["layaan"], stored, 30, now)).toEqual([{ id: "layaan", hands: 30 }]);
  });

  it("الجولة الأولى إحماء: لا تطور أثناءها لتخفيف الحمل", () => {
    expect(isEvolutionWarmupRound(0)).toBe(true);
    expect(isEvolutionWarmupRound(1)).toBe(true);
    expect(isEvolutionWarmupRound(2)).toBe(false);
    expect(isEvolutionWarmupRound(3)).toBe(false);
  });
});
