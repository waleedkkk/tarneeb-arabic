import { beforeEach, describe, expect, it, vi } from "vitest";
import AsyncStorageMock from "@react-native-async-storage/async-storage";
import { AI_PERSONAS, genomeFromPersona } from "../lib/tarneeb/personas";
import {
  createCustomPartnerTrainingProgress,
  runCustomPartnerTrainingBatch,
} from "../lib/tarneeb/persona-evolution";
import {
  clearAllGameData,
  clearCustomPartnerTrainingProgress,
  loadCustomPartnerTrainingProgress,
  saveCustomPartnerTrainingProgress,
  type CustomPartnerData,
} from "../lib/tarneeb/storage";

vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: vi.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
      setItem: vi.fn((key: string, value: string) => { store.set(key, value); return Promise.resolve(); }),
      removeItem: vi.fn((key: string) => { store.delete(key); return Promise.resolve(); }),
      multiRemove: vi.fn((keys: string[]) => { keys.forEach((key) => store.delete(key)); return Promise.resolve(); }),
      __clear: () => store.clear(),
    },
  };
});

function seededRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let result = state;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

const partner: CustomPartnerData = {
  id: "resume-partner",
  name: "شريكي",
  avatarKey: "male",
  genome: genomeFromPersona(AI_PERSONAS.walid),
  generation: 2,
  stagnantGenerations: 0,
  createdAt: 1,
  updatedAt: 10,
};

const storageMock = AsyncStorageMock as unknown as { __clear: () => void };

beforeEach(() => storageMock.__clear());

describe("استئناف دفعات تدريب الشريك المخصص", () => {
  it("يحفظ التقدم بعد كل يد ويستعيده بعد إعادة تحميل التخزين دون تغيير نتيجة التقييم", async () => {
    const options = {
      mutations: 1,
      hands: 2,
      rng: seededRng(23),
      shadow: genomeFromPersona(AI_PERSONAS.layaan),
    };
    let progress = createCustomPartnerTrainingProgress(partner, options);
    expect(await saveCustomPartnerTrainingProgress(progress)).toBe(true);

    let resumedOutcome;
    let result;
    do {
      result = await runCustomPartnerTrainingBatch(partner, {}, progress, { batchHands: 1 });
      progress = result.progress;
      expect(await saveCustomPartnerTrainingProgress(progress)).toBe(true);
      progress = (await loadCustomPartnerTrainingProgress())!;
      expect(progress.step).toBe(result.progress.step);
      if (result.completed) resumedOutcome = result.outcome;
    } while (!result.completed);

    const fullProgress = createCustomPartnerTrainingProgress(partner, {
      ...options,
      rng: seededRng(23),
    });
    const fullRun = await runCustomPartnerTrainingBatch(partner, {}, fullProgress, { batchHands: 100 });
    expect(fullRun.completed).toBe(true);
    expect(resumedOutcome?.parentFitness).toBe(fullRun.outcome?.parentFitness);
    expect(resumedOutcome?.bestFitness).toBe(fullRun.outcome?.bestFitness);
    expect(resumedOutcome?.partner.genome).toEqual(fullRun.outcome?.partner.genome);
  }, 30000);

  it("يتوقف عند إشارة بدء اللعب بعد دفعة قصيرة ويترك checkpoint صالحًا", async () => {
    const progress = createCustomPartnerTrainingProgress(partner, {
      mutations: 1,
      hands: 2,
      rng: seededRng(31),
      shadow: genomeFromPersona(AI_PERSONAS.layaan),
    });
    let checks = 0;
    const batch = await runCustomPartnerTrainingBatch(partner, {}, progress, {
      batchHands: 4,
      shouldPause: () => ++checks > 1,
    });
    expect(batch.completed).toBe(false);
    expect(batch.progress.step).toBe(1);
    expect(await saveCustomPartnerTrainingProgress(batch.progress)).toBe(true);
    expect((await loadCustomPartnerTrainingProgress())?.step).toBe(1);
  }, 30000);

  it("يفوض محاكاة كل يد إلى executor مع تمرير قالب الشريك والسيناريو", async () => {
    const progress = createCustomPartnerTrainingProgress(partner, {
      mutations: 1,
      hands: 2,
      rng: seededRng(41),
      shadow: genomeFromPersona(AI_PERSONAS.layaan),
    });
    const runSimulation = vi.fn(async (input) => {
      expect(input.customTemplate?.id).toBe(`__training_${partner.id}`);
      expect(input.sparring?.genome).toEqual(progress.shadow);
      return 0.75;
    });

    const batch = await runCustomPartnerTrainingBatch(partner, {}, progress, {
      batchHands: 1,
      runSimulation,
    });

    expect(runSimulation).toHaveBeenCalledOnce();
    expect(batch.progress.step).toBe(1);
    expect(batch.progress.handsPlayed[0][0]).toBe(1);
    expect(batch.progress.scoreSums[0][0]).toBe(0.75);
  });

  it("يمسح checkpoint بعد الانتهاء أو تصفير بيانات اللعب المحلية", async () => {
    const progress = createCustomPartnerTrainingProgress(partner, {
      mutations: 1,
      hands: 2,
      rng: seededRng(5),
      shadow: genomeFromPersona(AI_PERSONAS.layaan),
    });
    await saveCustomPartnerTrainingProgress(progress);
    await clearAllGameData();
    expect(await loadCustomPartnerTrainingProgress()).toBeNull();
    await saveCustomPartnerTrainingProgress(progress);
    await clearCustomPartnerTrainingProgress();
    expect(await loadCustomPartnerTrainingProgress()).toBeNull();
  });

  it("يحفظ lastFitness وlastNote عند اكتمال التدريب ويعيدهما عبر تخزين الشركاء", async () => {
    const { loadCustomPartners, saveCustomPartners } = await import("../lib/tarneeb/storage");
    const progress = createCustomPartnerTrainingProgress(partner, {
      mutations: 1,
      hands: 1,
      rng: seededRng(17),
      shadow: genomeFromPersona(AI_PERSONAS.layaan),
    });
    const run = await runCustomPartnerTrainingBatch(partner, {}, progress, {
      batchHands: 20,
      runSimulation: async () => 0.62,
    });
    expect(run.completed).toBe(true);
    expect(run.outcome?.partner.lastTrainedAt).toBeTypeOf("number");
    expect(run.outcome?.partner.lastFitness).toBeCloseTo(0.62, 5);

    const savedPartner = { ...run.outcome!.partner, lastNote: "بعد التدرب على أسلوبك: تزايد بجرأة أكبر" };
    await saveCustomPartners([savedPartner]);
    const loaded = await loadCustomPartners();
    expect(loaded[0]?.lastFitness).toBeCloseTo(0.62, 5);
    expect(loaded[0]?.lastNote).toBe("بعد التدرب على أسلوبك: تزايد بجرأة أكبر");
  });
});
