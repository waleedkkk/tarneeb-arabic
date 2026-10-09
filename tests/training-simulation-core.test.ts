import { describe, expect, it, beforeEach } from "vitest";

import { getAiPerformanceSnapshot, resetAiPerformanceMetrics } from "../lib/tarneeb/ai-runtime";
import { AI_PERSONAS, clearCustomPersonas, clearPersonaGenomeOverrides, genomeFromPersona, getCustomPersona, getEffectivePersona, setPersonaGenomeOverride } from "../lib/tarneeb/personas";
import { simulateTrainingHand } from "../lib/tarneeb/training-simulation-core";
import type { PersonaGenome } from "../lib/tarneeb/personas";

const seatPersonas = { 0: "layaan", 1: "walid", 2: "jihad", 3: "hassan" } as const;

function input(seed: number, custom = false) {
  const genome = genomeFromPersona(AI_PERSONAS.walid);
  return {
    subjectId: custom ? "training-partner" : "walid",
    candidateGenome: genome,
    seatPersonas,
    seed,
    sparring: null,
    customTemplate: custom ? { id: "training-partner", name: "شريك التدريب", templateId: "walid" } : undefined,
    level: "متوازن" as const,
    style: "متوازن" as const,
  };
}

beforeEach(() => {
  clearCustomPersonas();
  clearPersonaGenomeOverrides();
  resetAiPerformanceMetrics();
});

describe("نواة محاكاة تدريب الشريك", () => {
  it("تعطي النتيجة نفسها للبذرة والمدخلات نفسيهما", () => {
    const args = input(0x1234);
    const first = simulateTrainingHand(args);
    expect(first).not.toBeNull();
    expect(first).toBe(simulateTrainingHand(args));
  });

  it("لا تسجل قرارات التدريب ضمن إحصاءات AI الحية", () => {
    const before = getAiPerformanceSnapshot();
    simulateTrainingHand(input(0x5678));
    expect(getAiPerformanceSnapshot()).toEqual(before);
  });

  it("لا تعدّل الجينوم الحي أو سجل الشريك عند تقييم شريك مخصص", () => {
    const liveGenome: PersonaGenome = { ...genomeFromPersona(AI_PERSONAS.walid), bidBias: 0.91 };
    setPersonaGenomeOverride("walid", liveGenome);
    const before = getEffectivePersona("walid");

    simulateTrainingHand(input(0x9abc, true));

    expect(getEffectivePersona("walid")).toEqual(before);
    expect(getCustomPersona("training-partner")).toBeUndefined();
  });
});
