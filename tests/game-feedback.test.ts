import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { FEEDBACK_EVENTS, shouldTriggerEvent, type FeedbackEventId } from "../lib/tarneeb/game-feedback";

const readFile = (file: string) => readFileSync(join(process.cwd(), file), "utf8");

const EXPECTED_IDS: FeedbackEventId[] = [
  "cardPlayed", "opponentPlayed", "cardDealt", "trickWon", "trickLost",
  "bidPlaced", "trumpSelected", "roundWon", "roundLost",
  "matchWon", "matchLost", "timerWarning", "illegalMove", "buttonPress",
];

describe("خريطة الأحداث الصوتية", () => {
  it("تعرّف الـ14 حدثًا المتفق عليه بالضبط", () => {
    expect(Object.keys(FEEDBACK_EVENTS)).toEqual(EXPECTED_IDS);
  });

  it("كل تعريف: حجم ضمن (0,1] وcooldown ≥ 80 وhaptic صالح", () => {
    for (const [id, def] of Object.entries(FEEDBACK_EVENTS)) {
      expect(def.volume, `${id}.volume`).toBeGreaterThan(0);
      expect(def.volume, `${id}.volume`).toBeLessThanOrEqual(1);
      expect(def.cooldownMs, `${id}.cooldownMs`).toBeGreaterThanOrEqual(80);
      if (def.haptic !== undefined) {
        expect(["light", "success", "error", "heavy"]).toContain(def.haptic);
      }
    }
  });

  it("كل ملف صوتي ينتهي بـ.mp3", () => {
    for (const def of Object.values(FEEDBACK_EVENTS)) {
      expect(def.sound).toMatch(/\.mp3$/);
    }
  });

  it("shouldTriggerEvent يمنع التكرار داخل cooldown", () => {
    const last = new Map<string, number>();
    expect(shouldTriggerEvent("cardPlayed", 1000, last)).toBe(true);
    last.set("cardPlayed", 1000);
    expect(shouldTriggerEvent("cardPlayed", 1010, last)).toBe(false); // 10ms < 90ms
    expect(shouldTriggerEvent("cardPlayed", 1150, last)).toBe(true);  // 150ms > 90ms
  });

  it("shouldTriggerEvent يعزل الأحداث المتزامنة", () => {
    const last = new Map<string, number>();
    last.set("cardPlayed", 1000);
    expect(shouldTriggerEvent("buttonPress", 1001, last)).toBe(true);  // حدث مختلف لا يتأثر
  });

  it("المشغّل الموحد يحترم الإعدادات والحواجز", () => {
    const playerSource = readFile("lib/tarneeb/use-game-feedback.ts");
    expect(playerSource).toContain("settings.soundEnabled");
    expect(playerSource).toContain("settings.hapticsEnabled");
    expect(playerSource).toContain("Platform.OS");
    expect(playerSource).toContain("shouldTriggerEvent");
  });

  it("المشغّل الموحد يغطي الأحداث الـ14 كلها بمشغلات مسبقة", () => {
    const playerSource = readFile("lib/tarneeb/use-game-feedback.ts");
    for (const [id, def] of Object.entries(FEEDBACK_EVENTS)) {
      expect(playerSource, `require for ${id}`).toContain(`require("../../assets/sounds/${def.sound}")`);
    }
    expect(playerSource).toContain("useAudioPlayer");
  });

  it("الواجهة القديمة تبقى façade تحوّل المسميات", () => {
    const facade = readFile("lib/tarneeb/use-game-sounds.ts");
    expect(facade).toContain("useGameFeedback");
  });
});
