import { afterEach, describe, expect, it } from "vitest";

import {
  AI_PERSONAS,
  clearPersonaGenomeOverrides,
  EVOLVABLE_PERSONA_IDS,
  GENOME_BOUNDS,
  genomeFromPersona,
  getAiPersona,
  getEffectivePersona,
  setPersonaGenomeOverride,
} from "../lib/tarneeb/personas";
import {
  createMutations,
  evaluateCandidate,
  evolveOnePersona,
  runEvolutionGeneration,
} from "../lib/tarneeb/persona-evolution";
import type { EvolvedPersonaMap } from "../lib/tarneeb/storage";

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

function memStore(initial: EvolvedPersonaMap = {}) {
  let data: EvolvedPersonaMap = JSON.parse(JSON.stringify(initial));
  return {
    load: async (): Promise<EvolvedPersonaMap> => JSON.parse(JSON.stringify(data)),
    save: async (next: EvolvedPersonaMap): Promise<void> => {
      data = JSON.parse(JSON.stringify(next));
    },
    snapshot: (): EvolvedPersonaMap => JSON.parse(JSON.stringify(data)),
  };
}

afterEach(() => {
  clearPersonaGenomeOverrides();
});

describe("التطور الذاتي للشخصيات", () => {
  it("الجينوم المتطور يبقى داخل النطاقات الآمنة ولا قيم متطرفة", () => {
    for (const personaId of EVOLVABLE_PERSONA_IDS) {
      const base = genomeFromPersona(AI_PERSONAS[personaId]);
      for (let attempt = 0; attempt < 60; attempt++) {
        const mutated = createMutations(base, 1, seededRng(attempt * 31 + 7))[0];
        expect(mutated.bidBias).toBeGreaterThanOrEqual(GENOME_BOUNDS.bidBias.min);
        expect(mutated.bidBias).toBeLessThanOrEqual(GENOME_BOUNDS.bidBias.max);
        expect(mutated.trumpLengthBias).toBeGreaterThanOrEqual(GENOME_BOUNDS.trumpLengthBias.min);
        expect(mutated.trumpLengthBias).toBeLessThanOrEqual(GENOME_BOUNDS.trumpLengthBias.max);
        expect(mutated.trumpHonorBias).toBeGreaterThanOrEqual(GENOME_BOUNDS.trumpHonorBias.min);
        expect(mutated.trumpHonorBias).toBeLessThanOrEqual(GENOME_BOUNDS.trumpHonorBias.max);
        expect(mutated.leadRankBias).toBeGreaterThanOrEqual(GENOME_BOUNDS.leadRankBias.min);
        expect(mutated.leadRankBias).toBeLessThanOrEqual(GENOME_BOUNDS.leadRankBias.max);
        expect(typeof mutated.preserveTrump).toBe("boolean");
        expect(typeof mutated.preferWinningPressure).toBe("boolean");
      }
    }
  });

  it("التطور تراكمي: كل جيل يُبنى على المحفوظ لا على الأصل مباشرة", async () => {
    const store = memStore();
    const first = await runEvolutionGeneration({
      tablePersonaIds: [],
      load: store.load,
      save: store.save,
      handsFull: 2,
      handsHalf: 2,
      mutations: 1,
      rng: seededRng(7),
    });
    // الجيل الأول انطلق من المرجع الثابت (لا محفوظ قبله)
    expect(first.layaan?.adoptedFrom).toEqual(genomeFromPersona(AI_PERSONAS.layaan));
    const savedAfterFirst = store.snapshot().layaan;
    expect(savedAfterFirst).toBeDefined();

    // تقادم السجل (البوابة 45 دقيقة) ليسمح بالجيل الثاني فعليًا
    const aged = store.snapshot();
    for (const key of Object.keys(aged) as (keyof typeof aged)[]) {
      const rec = aged[key];
      if (rec) rec.updatedAt = Date.now() - 60 * 60 * 1000;
    }
    await store.save(aged);

    const second = await runEvolutionGeneration({
      tablePersonaIds: [],
      load: store.load,
      save: store.save,
      handsFull: 2,
      handsHalf: 2,
      mutations: 1,
      rng: seededRng(7),
    });
    // الجيل الثاني انطلق من محفوظ الجيل الأول — تراكمي فعليًا
    expect(second.layaan?.adoptedFrom).toEqual(savedAfterFirst?.genome);
  });

  it("المرجع الثابت لا يتغير أبدًا مهما تكرر التطور", async () => {
    const before = JSON.stringify({ personas: AI_PERSONAS });
    const store = memStore();
    await runEvolutionGeneration({
      tablePersonaIds: ["layaan", "jihad", "humam"],
      load: store.load,
      save: store.save,
      handsFull: 3,
      handsHalf: 2,
      mutations: 2,
      rng: seededRng(99),
    });
    await evolveOnePersona("walid", null, {}, { mutations: 2, hands: 3, rng: seededRng(5) });
    expect(JSON.stringify({ personas: AI_PERSONAS })).toBe(before);
  });

  it("الأسماء المستعارة خارج نظام التطور وتقرأ من المرجع مباشرة", async () => {
    expect(EVOLVABLE_PERSONA_IDS).not.toContain("faris");
    expect(EVOLVABLE_PERSONA_IDS).not.toContain("samar");
    expect(EVOLVABLE_PERSONA_IDS).not.toContain("nader");

    const store = memStore();
    await runEvolutionGeneration({
      tablePersonaIds: ["layaan", "walid", "jihad"],
      load: store.load,
      save: store.save,
      handsFull: 2,
      handsHalf: 2,
      mutations: 1,
      rng: seededRng(3),
    });
    const saved = store.snapshot();
    expect(saved.faris).toBeUndefined();
    expect(saved.samar).toBeUndefined();
    expect(saved.nader).toBeUndefined();

    // تجاوز الأصل لا يسرب للمستعار: faris يبقى مطابقًا للثابت
    setPersonaGenomeOverride("walid", { ...genomeFromPersona(AI_PERSONAS.walid), bidBias: 1.2 });
    expect(getEffectivePersona("faris").bidBias).toBe(AI_PERSONAS.faris.bidBias);
    expect(getEffectivePersona("samar")).toEqual(getAiPersona("samar"));
  });

  it("الشخصية الفعالة تدمج الجينوم المتطور مع الهوية المرئية الثابتة", () => {
    const genome = { ...genomeFromPersona(AI_PERSONAS.hassan), bidBias: 0.9, preserveTrump: false };
    setPersonaGenomeOverride("hassan", genome);
    const effective = getAiPersona("hassan");
    expect(effective.bidBias).toBe(0.9);
    expect(effective.preserveTrump).toBe(false);
    expect(effective.name).toBe(AI_PERSONAS.hassan.name);
    expect(effective.avatarUri).toBe(AI_PERSONAS.hassan.avatarUri);
    expect(effective.description).toBe(AI_PERSONAS.hassan.description);
    clearPersonaGenomeOverrides();
    expect(getAiPersona("hassan").bidBias).toBe(AI_PERSONAS.hassan.bidBias);
  });

  it("جيل تطوري كامل يكتمل بزمن معقول لجوال", async () => {
    const started = Date.now();
    const store = memStore();
    const results = await runEvolutionGeneration({
      tablePersonaIds: ["layaan", "walid", "jihad"],
      load: store.load,
      save: store.save,
      handsFull: 3,
      handsHalf: 2,
      mutations: 1,
      rng: seededRng(11),
    });
    expect(Date.now() - started).toBeLessThan(20000);
    for (const personaId of EVOLVABLE_PERSONA_IDS) {
      expect(results[personaId]?.record).toBeDefined();
    }
    const probe = await evaluateCandidate(
      genomeFromPersona(AI_PERSONAS.rania),
      "rania",
      {},
      3,
      // rng افتراضي هنا عمدًا: التقييم يعمل بلا حقن
    );
    expect(probe.handsPlayed).toBeGreaterThan(0);
  }, 30000);
});

describe("البوابة الزمنية للتطور البطيء (45 دقيقة)", () => {
  const tinyRun = (store: ReturnType<typeof memStore>) =>
    runEvolutionGeneration({
      tablePersonaIds: [],
      load: store.load,
      save: store.save,
      handsFull: 2,
      handsHalf: 2,
      mutations: 1,
      rng: seededRng(21),
    });

  it("السجل الحديث (منذ دقيقة) يُتخطى دون لمسه", async () => {
    const store = memStore();
    await tinyRun(store);
    const before = store.snapshot();
    const second = await tinyRun(store);
    for (const personaId of EVOLVABLE_PERSONA_IDS) {
      expect(second[personaId]?.skipped).toBe(true);
    }
    // السجل لم يُمس إطلاقًا (نفس updatedAt والجينوم)
    expect(store.snapshot()).toEqual(before);
  });

  it("السجل المتقادم (منذ ساعة) يعمل جيلًا جديدًا", async () => {
    const store = memStore();
    await tinyRun(store);
    const aged = store.snapshot();
    for (const key of Object.keys(aged) as (keyof typeof aged)[]) {
      const rec = aged[key];
      if (rec) rec.updatedAt = Date.now() - 60 * 60 * 1000;
    }
    await store.save(aged);
    const second = await tinyRun(store);
    for (const personaId of EVOLVABLE_PERSONA_IDS) {
      expect(second[personaId]?.skipped).toBe(false);
    }
  });

  it("بلا سجل سابق يُسمح بجيل التأسيس الأول دائمًا", async () => {
    const store = memStore();
    const first = await tinyRun(store);
    for (const personaId of EVOLVABLE_PERSONA_IDS) {
      expect(first[personaId]?.skipped).toBe(false);
      expect(first[personaId]?.record).toBeDefined();
    }
  });
});

describe("المبارزة ضد الظل (سيناريوهان عدائي وتعاوني)", () => {
  const makeShadow = async () => {
    const { computeHumanFingerprint, shadowGenomeFromFingerprint } = await import("../lib/tarneeb/human-fingerprint");
    const fp = computeHumanFingerprint([
      { roundNumber: 1, bid: 9, bidderName: "أنت", bidderTeam: 0, trump: "spades", madeContract: true, tricksTeam0: 9, tricksTeam1: 4, scoreChange0: 9, scoreChange1: 0, timestamp: 1 },
      { roundNumber: 2, bid: 8, bidderName: "أنت", bidderTeam: 0, trump: "hearts", madeContract: true, tricksTeam0: 8, tricksTeam1: 5, scoreChange0: 8, scoreChange1: 0, timestamp: 2 },
    ], "أنت");
    return shadowGenomeFromFingerprint(fp)!;
  };

  it("التقييم مع المبارزة يعمل بذات المقعدين ويرجع لياقة صالحة", async () => {
    const { evaluateCandidate } = await import("../lib/tarneeb/persona-evolution");
    const { genomeFromPersona, AI_PERSONAS } = await import("../lib/tarneeb/personas");
    const shadow = await makeShadow();
    for (const subjectSeat of [1, 2] as const) {
      const result = await evaluateCandidate(
        genomeFromPersona(AI_PERSONAS.layaan), "layaan", {}, 4,
        { seat: 0, genome: shadow, subjectSeat },
      );
      expect(result.handsPlayed).toBeGreaterThan(0);
      expect(result.fitness).toBeGreaterThanOrEqual(0);
      expect(result.fitness).toBeLessThanOrEqual(1);
    }
  });

  it("الجيل المزدوج السيناريو يبني سجلًا صالحًا بنفس ميزانية الأيدي", async () => {
    const shadow = await makeShadow();
    const store = memStore();
    const outcome = await evolveOnePersona("walid", null, {}, { mutations: 1, hands: 4, rng: seededRng(31), shadow });
    expect(outcome.record).toBeDefined();
    expect(outcome.record.generation).toBeGreaterThanOrEqual(0);
  });

  it("جيل كامل بالظل يكتمل لكل الشخصيات", async () => {
    const shadow = await makeShadow();
    const store = memStore();
    const results = await runEvolutionGeneration({
      tablePersonaIds: ["layaan"],
      load: store.load,
      save: store.save,
      handsFull: 2,
      handsHalf: 2,
      mutations: 1,
      rng: seededRng(33),
      shadow,
    });
    for (const personaId of EVOLVABLE_PERSONA_IDS) {
      expect(results[personaId]?.record).toBeDefined();
    }
  }, 60000);
});
