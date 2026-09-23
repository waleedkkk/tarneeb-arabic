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
});
