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
    });
  });

  it("الجيل الأول المتطور يعرض الجيل واللياقة وحالة التطور", () => {
    expect(formatEvolutionSummary(record({ generation: 1, lastFitness: 0.625 }))).toEqual({
      generationLine: "الجيل 1",
      fitnessLine: "اللياقة 63%",
      statusLine: "يتطور 🌱",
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
