import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { FEEDBACK_EVENTS } from "../lib/tarneeb/game-feedback";

const root = process.cwd();
const soundHook = readFileSync(join(root, "lib/tarneeb/use-game-sounds.ts"), "utf8");
const trickSound = join(root, "assets/sounds/trick-win.mp3");
const cardSound = join(root, "assets/sounds/card-place.mp3");

/** الحدود الكبيرة بالبايت (Spec §5). */
const CRITICAL_MAX = 40_000;
const MID_MAX = 60_000;
const STINGER_MAX = 200_000;
const CRITICAL_IDS = new Set(["cardPlayed", "opponentPlayed", "buttonPress", "illegalMove", "bidPlaced", "trumpSelected"]);
const MID_IDS = new Set(["trickWon", "trickLost", "roundWon", "roundLost"]);
const STINGER_IDS = new Set(["matchWon", "matchLost"]);
/** الملفات القديمة المعاد استخدامها مستثناة من حدود الحجم. */
const REUSED = new Set<string>(["timer-alert.mp3", "card-shuffle.mp3"]);

describe("مؤثرات صوت اللعبة", () => {
  it("يربط حسم اللمّة بملف مستقل وقابل للتشغيل عن صوت رمي البطاقة", () => {
    expect(soundHook).toContain('const trickSource = require("../../assets/sounds/trick-win.mp3")');
    expect(soundHook).toContain('const cardSource = require("../../assets/sounds/card-place.mp3")');
    expect(soundHook).toContain("const playTrick = useCallback(() => replay(trickPlayer, enabled, profile)");
    expect(existsSync(trickSound)).toBe(true);
    expect(statSync(trickSound).size).toBeGreaterThan(1024);
    expect(trickSound).not.toBe(cardSound);
  });

  it("كل حدث صوتي يشير إلى ملف موجود على القرص", () => {
    for (const [id, def] of Object.entries(FEEDBACK_EVENTS)) {
      expect(existsSync(join(root, "assets/sounds", def.sound)), `${id}: ${def.sound}`).toBe(true);
    }
  });

  it("أحجام الملفات ضمن السقوف المحددة (الحرجة ≤40KB، الوسط ≤60KB، الستينغرات ≤200KB)", () => {
    for (const [id, def] of Object.entries(FEEDBACK_EVENTS)) {
      if (REUSED.has(def.sound)) continue;
      const size = statSync(join(root, "assets/sounds", def.sound)).size;
      if (CRITICAL_IDS.has(id)) expect(size, `${id} (${size})`).toBeLessThanOrEqual(CRITICAL_MAX);
      if (MID_IDS.has(id)) expect(size, `${id} (${size})`).toBeLessThanOrEqual(MID_MAX);
      if (STINGER_IDS.has(id)) expect(size, `${id} (${size})`).toBeLessThanOrEqual(STINGER_MAX);
    }
  });
});
