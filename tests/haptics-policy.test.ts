import { describe, expect, it } from "vitest";
import { resolveContractHapticsStrength } from "../lib/tarneeb/haptics-policy";

describe("سياسة تخفيض قوة Haptic", () => {
  it("تحافظ على اختيار اللاعب فوق 30%", () => {
    expect(resolveContractHapticsStrength("بارزة", { level: 0.8, lowPowerMode: false })).toBe("بارزة");
  });

  it("تخفض المستوى واحدًا بين 15% و30%", () => {
    expect(resolveContractHapticsStrength("بارزة", { level: 0.2, lowPowerMode: false })).toBe("متوازنة");
    expect(resolveContractHapticsStrength("متوازنة", { level: 0.2, lowPowerMode: false })).toBe("هادئة");
    expect(resolveContractHapticsStrength("هادئة", { level: 0.2, lowPowerMode: false })).toBe("هادئة");
  });

  it("تستخدم القوة الهادئة تحت 15% أو في وضع توفير الطاقة", () => {
    expect(resolveContractHapticsStrength("بارزة", { level: 0.14, lowPowerMode: false })).toBe("هادئة");
    expect(resolveContractHapticsStrength("بارزة", { level: 0.8, lowPowerMode: true })).toBe("هادئة");
  });

  it("تستخدم اختيار اللاعب عند تعذر قراءة البطارية", () => {
    expect(resolveContractHapticsStrength("بارزة", { level: null, lowPowerMode: false })).toBe("بارزة");
  });
});
