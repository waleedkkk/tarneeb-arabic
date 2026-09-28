import { describe, expect, it } from "vitest";

import { aiTurnDelayMs } from "../lib/tarneeb/ai";

describe("مهلات أدوار البوتات", () => {
  it("رمي الورق أسرع من المزايدة", () => {
    expect(aiTurnDelayMs("play", "متوازن", "متوازنة")).toBe(400);
  });

  it("يتأنى الخبير أكثر والمبتدئ أسرع (نفس ترتيب السابق)", () => {
    expect(aiTurnDelayMs("play", "خبير", "متوازنة")).toBe(450);
    expect(aiTurnDelayMs("play", "متوازن", "متوازنة")).toBe(400);
    expect(aiTurnDelayMs("play", "مبتدئ", "متوازنة")).toBe(350);
  });

  it("مهلات المزايدة والطرنيب أطول قليلًا للقراءة", () => {
    expect(aiTurnDelayMs("bid", "خبير", "متوازنة")).toBe(600);
    expect(aiTurnDelayMs("bid", "متوازن", "متوازنة")).toBe(550);
    expect(aiTurnDelayMs("bid", "مبتدئ", "متوازنة")).toBe(400);
  });

  it("السرعة السريعة تنصّف المهلة والهادئة تطيلها", () => {
    expect(aiTurnDelayMs("play", "متوازن", "سريعة")).toBe(200);
    expect(aiTurnDelayMs("play", "متوازن", "هادئة")).toBe(Math.round(400 * 1.24));
    expect(aiTurnDelayMs("bid", "خبير", "سريعة")).toBe(300);
  });
});
