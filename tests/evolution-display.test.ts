import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

import { formatEvolutionSummary } from "../lib/tarneeb/evolution-display";
import type { EvolvedPersonaRecord } from "../lib/tarneeb/storage";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

function record(overrides: Partial<EvolvedPersonaRecord> = {}): EvolvedPersonaRecord {
  return {
    genome: {
      bidBias: 0,
      trumpLengthBias: 0.5,
      trumpHonorBias: 0.4,
      leadRankBias: 0,
      preserveTrump: true,
      preferWinningPressure: false,
    },
    generation: 0,
    lastFitness: 0,
    stagnantGenerations: 0,
    stabilizedAtGeneration: null,
    updatedAt: 0,
    ...overrides,
  };
}

describe("عرض تطور الشخصيات في بطاقة التعريف", () => {
  it("بلا سجل: رسالة عدم بدء التطور فقط", () => {
    expect(formatEvolutionSummary(null)).toEqual({
      generationLine: "لم يبدأ التطور بعد",
      fitnessLine: null,
      statusLine: null,
      noteLine: null,
    });
  });

  it("الجيل الأول المتطور يعرض الجيل واللياقة وحالة التطور", () => {
    expect(formatEvolutionSummary(record({ generation: 1, lastFitness: 0.625 }))).toEqual({
      generationLine: "الجيل 1",
      fitnessLine: "اللياقة 63%",
      statusLine: "يتطور 🌱",
      noteLine: null,
    });
  });

  it("الشخصية المجمدة تعرض الاستقرار منذ جيله", () => {
    const summary = formatEvolutionSummary(
      record({ generation: 5, lastFitness: 0.71, stagnantGenerations: 3, stabilizedAtGeneration: 5 }),
    );
    expect(summary.generationLine).toBe("الجيل 5");
    expect(summary.statusLine).toBe("مستقر ❄️ منذ الجيل 5");
  });

  it("لياقة صفرية أو غير صالحة تُعرض صفرًا دون انهيار", () => {
    expect(formatEvolutionSummary(record({ lastFitness: 0 })).fitnessLine).toBe("اللياقة 0%");
    expect(formatEvolutionSummary(record({ lastFitness: NaN })).fitnessLine).toBe("اللياقة 0%");
  });

  it("بطاقة التعريف تحمّل السجل وتعرض قسم التطور", () => {
    const content = source("components/tarneeb/table.tsx");
    expect(content).toContain("loadEvolvedPersonas");
    expect(content).toContain("formatEvolutionSummary");
    expect(content).toContain("evolutionSection");
    expect(content).toContain("التطور الذاتي");
  });
});

describe("شرح التغيّر الجينومي (describeGenomeShift)", () => {
  const base = {
    bidBias: 0,
    trumpLengthBias: 0.5,
    trumpHonorBias: 0.4,
    leadRankBias: 0,
    preserveTrump: true,
    preferWinningPressure: false,
  };

  it("جرأة المزايدة صعودًا وهبوطًا مع سياق الظل", async () => {
    const { describeGenomeShift } = await import("../lib/tarneeb/evolution-display");
    expect(describeGenomeShift(base, { ...base, bidBias: 0.4 }, true)).toBe("بعد التدرب على أسلوبك: تزايد بجرأة أكبر");
    expect(describeGenomeShift(base, { ...base, bidBias: -0.3 }, false)).toBe("بعد جولة المحاكاة: أصبحت أحذر في المزايدة");
  });

  it("التغيّرات المنطقية أولًا", async () => {
    const { describeGenomeShift } = await import("../lib/tarneeb/evolution-display");
    expect(describeGenomeShift(base, { ...base, preserveTrump: false, bidBias: 0.5 }, true))
      .toBe("بعد التدرب على أسلوبك: تخلت عن الحفاظ على الطرنيب");
    expect(describeGenomeShift(base, { ...base, preferWinningPressure: true }, false))
      .toBe("بعد جولة المحاكاة: زاد ميلها للضغط من أجل الفوز");
  });

  it("بلا تغيّر بارز: null", async () => {
    const { describeGenomeShift } = await import("../lib/tarneeb/evolution-display");
    expect(describeGenomeShift(base, { ...base }, true)).toBeNull();
    expect(describeGenomeShift(base, { ...base, bidBias: 0.01 }, false)).toBeNull();
  });

  it("الملخص يعرض سطر الملاحظة عند وجوده فقط", async () => {
    const { formatEvolutionSummary } = await import("../lib/tarneeb/evolution-display");
    expect(formatEvolutionSummary(record()).noteLine).toBeNull();
    expect(formatEvolutionSummary(record({ lastNote: "بعد التدرب على أسلوبك: تزايد بجرأة أكبر" })).noteLine)
      .toBe("بعد التدرب على أسلوبك: تزايد بجرأة أكبر");
  });

  it("يصف أوزان المرحلة الثانية الستة صعودًا وهبوطًا", async () => {
    const { describeGenomeShift } = await import("../lib/tarneeb/evolution-display");
    const cases: Array<{ key: "trumpControlBias" | "partnerSupportBias" | "cutRiskBias" | "contractSuccessBias" | "trickDiffBias" | "trumpWasteBias"; up: string; down: string }> = [
      { key: "trumpControlBias", up: "تضبط إيقاع الطرنيب", down: "تخفف ضغطها بالطرنيب" },
      { key: "partnerSupportBias", up: "تدعم شريكها بشكل أوضح", down: "تعتمد على أوراقها" },
      { key: "cutRiskBias", up: "تتحوّط أكثر من القطع", down: "تجازف أكثر أمام احتمالات القطع" },
      { key: "contractSuccessBias", up: "تأمين العقد", down: "منافسة أوسع فوق العقد" },
      { key: "trickDiffBias", up: "تعظيم فارق اللمم", down: "فارق اللمم" },
      { key: "trumpWasteBias", up: "تتجنب هدر الطرنيب", down: "مرونة في صرف الطرنيب" },
    ];
    for (const item of cases) {
      expect(describeGenomeShift(base, { ...base, [item.key]: 0.9 }, true)).toContain(item.up);
      expect(describeGenomeShift(base, { ...base, [item.key]: 0.1 }, false)).toContain(item.down);
    }
  });
});

describe("عرض تطور الشريك المخصص والخصم المدمج (PersonaEvolutionView)", () => {
  const basePartner = {
    id: "custom-1",
    name: "احمد",
    avatarKey: "jihad",
    templateId: "jihad" as const,
    genome: {
      bidBias: 0.6,
      trumpLengthBias: 0.8,
      trumpHonorBias: 0.25,
      leadRankBias: 0.18,
      preserveTrump: false,
      preferWinningPressure: true,
    },
    generation: 0,
    stagnantGenerations: 0,
    createdAt: 1,
    updatedAt: 1,
  };

  it("formatStandardPersonaEvolutionView يعرض تلميح الجولة الثانية عند غياب السجل وبيانات الجيل عند وجوده", async () => {
    const { formatStandardPersonaEvolutionView } = await import("../lib/tarneeb/evolution-display");
    const idle = formatStandardPersonaEvolutionView(null);
    expect(idle.statusTone).toBe("idle");
    expect(idle.generationLine).toBe("لم يبدأ التطور بعد");
    expect(idle.hintLine).toContain("الجولة الثانية");

    const evolving = formatStandardPersonaEvolutionView(record({ generation: 4, lastFitness: 0.51 }));
    expect(evolving.statusTone).toBe("evolving");
    expect(evolving.generationLine).toBe("الجيل 4");
    expect(evolving.fitnessPercent).toBe(51);
    expect(evolving.fitnessLine).toBe("اللياقة 51%");
  });

  it("formatCustomPartnerEvolutionView يغطي الحالات الأربع (خامل، قيد التدريب، متطور، مستقر)", async () => {
    const { formatCustomPartnerEvolutionView } = await import("../lib/tarneeb/evolution-display");

    const idle = formatCustomPartnerEvolutionView(basePartner, null);
    expect(idle.statusTone).toBe("idle");
    expect(idle.generationLine).toBe("لم يبدأ التطور بعد");
    expect(idle.hintLine).toContain("10 دقائق");

    const training = formatCustomPartnerEvolutionView(basePartner, {
      version: 1,
      partnerId: "custom-1",
      partnerUpdatedAt: 1,
      startedAt: 2,
      seed: 9,
      candidates: [basePartner.genome, basePartner.genome, basePartner.genome],
      shadow: basePartner.genome,
      handsPerScenario: 6,
      step: 12,
      scoreSums: [[0, 0], [0, 0], [0, 0]],
      handsPlayed: [[0, 0], [0, 0], [0, 0]],
    });
    expect(training.statusTone).toBe("training");
    expect(training.trainingProgress).toEqual({ completedSteps: 12, totalSteps: 36, percent: 33 });

    const evolved = formatCustomPartnerEvolutionView({
      ...basePartner,
      generation: 2,
      lastTrainedAt: 500,
      lastFitness: 0.64,
      lastNote: "بعد التدرب على أسلوبك: تزايد بجرأة أكبر",
    }, null);
    expect(evolved.statusTone).toBe("evolving");
    expect(evolved.generationLine).toBe("الجيل 2");
    expect(evolved.fitnessLine).toBe("اللياقة 64%");
    expect(evolved.noteLine).toBe("بعد التدرب على أسلوبك: تزايد بجرأة أكبر");

    const stabilized = formatCustomPartnerEvolutionView({
      ...basePartner,
      generation: 3,
      stagnantGenerations: 3,
      lastTrainedAt: 900,
      lastFitness: 0.58,
    }, null);
    expect(stabilized.statusTone).toBe("stabilized");
    expect(stabilized.statusLabel).toBe("متوازن على أسلوبك");
  });

  it("PersonaInfoCard يحمّل بيانات الشريك المخصص والـ checkpoint والتناغم ويثبّت RTL صحيحًا", () => {
    const tableSrc = source("components/tarneeb/table.tsx");
    expect(tableSrc).toContain("loadCustomPartners");
    expect(tableSrc).toContain("loadCustomPartnerTrainingProgress");
    expect(tableSrc).toContain("loadPartnershipLedger");
    expect(tableSrc).toContain("شريكك المخصص");
    expect(tableSrc).toContain("شريكك في الطاولة");
    expect(tableSrc).toContain("ملف الخصم");
    expect(tableSrc).toMatch(/personaModal:\s*\{[^}]*direction:\s*"ltr"/);
    expect(tableSrc).toMatch(/personaCardHeader:\s*\{[^}]*arabicRow\(\)/);
    expect(tableSrc).not.toContain("🏆");
  });

  it("يدعم زر التدريب السريع وشريط التقدم الحي في بطاقة الشريك وشاشة حسابي", () => {
    const accountSrc = source("components/account/account-management-section.tsx");
    const tableSrc = source("components/tarneeb/table.tsx");
    expect(accountSrc).toContain("تدريب سريع");
    expect(accountSrc).toContain("startQuickTrainPartner");
    expect(accountSrc).toContain("quickTrainTrack");
    expect(accountSrc).toContain("arabicRow()");
    expect(tableSrc).toContain("جلسة تدريب سريعة");
    expect(tableSrc).toContain("quickTrainingState");
    expect(tableSrc).toContain("التدريب السريع متاح بين الجولات أو من شاشة حسابي.");
  });
});
