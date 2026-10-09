import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const soundHook = readFileSync(join(root, "lib/tarneeb/use-game-sounds.ts"), "utf8");
const trickSound = join(root, "assets/sounds/trick-win.mp3");
const cardSound = join(root, "assets/sounds/card-place.mp3");
const contractSuccessSound = join(root, "assets/sounds/contract-success-glass.mp3");
const contractFailureSound = join(root, "assets/sounds/contract-failure-glass.mp3");

describe("مؤثرات صوت اللعبة", () => {
  it("يربط حسم اللمّة بملف مستقل وقابل للتشغيل عن صوت رمي البطاقة", () => {
    expect(soundHook).toContain('const trickSource = require("../../assets/sounds/trick-win.mp3")');
    expect(soundHook).toContain('const cardSource = require("../../assets/sounds/card-place.mp3")');
    expect(soundHook).toContain("const playTrick = useCallback(() => replay(trickPlayer, enabled, profile)");
    expect(existsSync(trickSound)).toBe(true);
    expect(statSync(trickSound).size).toBeGreaterThan(1024);
    expect(trickSound).not.toBe(cardSound);
  });

  it("يربط نجاح وكسر العقد بصوتي Glass مستقلين", () => {
    expect(soundHook).toContain('const contractSuccessSource = require("../../assets/sounds/contract-success-glass.mp3")');
    expect(soundHook).toContain('const contractFailureSource = require("../../assets/sounds/contract-failure-glass.mp3")');
    expect(soundHook).toContain("playContractSuccess");
    expect(soundHook).toContain("playContractFailure");
    expect(existsSync(contractSuccessSound)).toBe(true);
    expect(existsSync(contractFailureSound)).toBe(true);
    expect(statSync(contractSuccessSound).size).toBeGreaterThan(1024);
    expect(statSync(contractFailureSound).size).toBeGreaterThan(1024);
  });
});
